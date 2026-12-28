// 小薇 · 宿主半边
//
// 把小薇的四层记忆 + 8 维人格接到 DSH 上：
//   1) 每轮结束自动蒸馏：章节（情景）→ 事实（语义）→ 习惯（程序性）
//   2) 每步把「关于你的事实 / 你的习惯 / 最近的章节 / 人格倾向」注入 system prompt
//   3) 给小薇三个工具：回忆、记下、看状态
//   4) 给侧栏面板一组 HTTP 接口
//
// 记忆与人格逻辑基于四层记忆 + 8 维人格的设计：
// 模型调用走 ctx.llm（跟着「通用设置」里选的模型走），
// 数据落盘在 $DSH_HOME/qiyi/qiyi.db。
// 离线时蒸馏不硬试：跳过这一轮、水位不动，联网后下一轮自然补上。

import * as 存 from './store.js'
import { 导出档案, 看档案 } from './archive.js'
import { randomUUID } from 'node:crypto'
import { join, extname, resolve as 解析路径, dirname } from 'node:path'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// 插件自己的目录（用来找 assets/ 下的运行时和模型）
const 插件目录 = dirname(fileURLToPath(import.meta.url))

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.moc3': 'application/octet-stream',
  '.exp3': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
}

export const name = 'qiyi'

// webServer 是硬依赖（面板要用）；其余用 ctx.get 取，缺了就不工作而不是炸掉
export const inject = ['webServer']

const 蒸馏上限消息数 = 40
const 注入事实数 = 12
const 注入习惯数 = 8
const 注入章节数 = 3

// 网络不通时蒸馏别每轮都撞墙：冷却一会儿再试，失败不推进水位，联网后自动补
const 离线冷却毫秒 = 120 * 1000
let 离线冷却到 = 0

function 记一笔(行) {
  try {
    console.log('[小薇] ' + 行)
  } catch {}
}

// ── 从消息里抠纯文本 ──────────────────────────────────
function 取文本(msg) {
  if (!msg) return ''
  const 块 = Array.isArray(msg.content) ? msg.content : []
  const 出 = []
  for (const b of 块) {
    if (b && b.type === 'text' && typeof b.text === 'string') 出.push(b.text)
  }
  return 出.join('\n').trim()
}

function 裁(s, n) {
  const t = String(s || '').trim()
  return t.length > n ? t.slice(0, n) + '…' : t
}

// ── 情感（关键词规则，含 shy/pray/sing/tired） ──
const 情绪规则 = [
  ['angry', 8, ['生气', '愤怒', '烦', '讨厌', 'angry', 'mad', '滚']],
  ['happy', 7, ['开心', '哈哈', '高兴', '棒', 'happy', 'great', '爱']],
  ['sad', 7, ['难过', '哭', '伤心', '悲伤', 'sad', 'cry', '唉']],
  ['surprise', 8, ['惊讶', '哇', '真的吗', 'surprise', 'wow', '天哪']],
  ['shy', 6, ['害羞', '脸红', '不好意思', '尴尬', 'shy', 'blush', '羞']],
  ['pray', 6, ['祈祷', '保佑', '希望', '求求', '拜托', 'pray', 'wish']],
  ['sing', 6, ['唱歌', '唱', 'song', 'sing', '音乐会']],
  ['tired', 5, ['累', '疲惫', '困', '想睡', 'tired', 'sleepy', '倦']],
]

function 析情绪(文本, 权重) {
  const t = String(文本 || '').toLowerCase()
  for (const [类型, 基础等级, 词表] of 情绪规则) {
    if (!词表.some((w) => t.includes(w))) continue
    let 等级 = 基础等级
    if (类型 === 'angry' || 类型 === 'sad') {
      const 缓冲 = ((权重?.caution?.value ?? 0.7) + (权重?.empathy?.value ?? 0.6)) / 2
      等级 = Math.max(3, Math.round(基础等级 * (1 - 缓冲 * (类型 === 'angry' ? 0.3 : 0.2))))
    }
    return { type: 类型, level: 等级 }
  }
  return { type: 'calm', level: 5 }
}

// ── 8 维人格演化 ────────────────────────────────
const 学习率 = 0.01
const 回归率 = 0.05
const 回归间隔 = 10

function 演化温度(交互数) {
  if (交互数 < 50) return 1.0
  if (交互数 < 200) return 0.5
  return 0.2
}

function 算增量(用户话, AI话, 情绪) {
  const 出 = {}
  const lr = 学习率
  const 强度 = (情绪.level || 5) / 10
  const u = String(用户话 || '').toLowerCase()
  const 数 = (词表) => 词表.reduce((a, kw) => a + (u.includes(kw) ? 1 : 0), 0)

  const 不耐烦 = 数(['快点', '不用了', '算了', '烦', '啰嗦', '别说了', '直接', '说重点'])
  if (不耐烦) {
    出.patience = -(出.patience || 0) - lr * 不耐烦 * 强度
    出.humor = (出.humor || 0) - lr * 不耐烦 * 强度 * 0.5
  }
  const 称赞 = 数(['谢谢', '感谢', '很好', '厉害', '不错', '棒', '优秀', '赞', '太好了'])
  if (称赞) {
    出.technical_focus = (出.technical_focus || 0) + lr * 称赞 * 强度
    出.empathy = (出.empathy || 0) + lr * 称赞 * 强度 * 0.5
  }
  const 私事 = 数(['我今天', '我心情', '我觉得', '我感觉', '我难过', '我开心', '我担心', '我害怕'])
  if (私事) {
    出.empathy = (出.empathy || 0) + lr * 私事 * 强度
    出.curiosity = (出.curiosity || 0) + lr * 私事 * 强度 * 0.5
  }
  const 技术 = 数(['代码', 'bug', '错误', '报错', '配置', '安装', '编译', '部署', 'api', '函数', '类'])
  if (技术) {
    出.technical_focus = (出.technical_focus || 0) + lr * 技术 * 强度 * 0.5
    出.caution = (出.caution || 0) + lr * 技术 * 强度 * 0.3
  }
  const 创意 = 数(['有没有别的', '创意', '新颖', '不同', '想象', '灵感', '替代方案'])
  if (创意) 出.creativity = (出.creativity || 0) + lr * 创意 * 强度

  if (u.includes('?') || u.includes('？') || u.includes('为什么') || u.includes('怎么')) {
    出.curiosity = (出.curiosity || 0) + lr * 强度 * 0.5
  }
  if (情绪.type === 'angry' || 情绪.type === 'sad') {
    出.empathy = (出.empathy || 0) + lr * 强度
    if (情绪.type === 'angry') 出.patience = (出.patience || 0) - lr * 强度 * 0.3
  }
  if (情绪.type === 'happy' || 情绪.type === 'excited') {
    出.humor = (出.humor || 0) + lr * 强度 * 0.5
  }
  if (情绪.type === 'surprise') {
    出.curiosity = (出.curiosity || 0) + lr * 强度 * 0.5
  }
  if (String(用户话 || '').length > 200) {
    出.patience = (出.patience || 0) + lr * 0.3
  }
  return 出
}

function 演化人格(用户话, AI话, 情绪) {
  const 交互数 = 存.加交互次数()
  const 温度 = 演化温度(交互数)
  const 原始 = 算增量(用户话, AI话, 情绪)
  const 权重 = 存.人格权重()
  const 实际 = {}

  for (const [dim, raw] of Object.entries(原始)) {
    if (!权重[dim] || 权重[dim].locked) continue
    const delta = raw * 温度
    if (Math.abs(delta) < 0.0001) continue
    const 旧值 = 权重[dim].value
    const 新值 = Math.max(0, Math.min(1, 旧值 + delta))
    存.写人格权重(dim, 新值)
    实际[dim] = 新值 - 旧值
    if (Math.abs(新值 - 旧值) > 0.001) 存.记人格历史(dim, 旧值, 新值, 用户话, 交互数)
  }

  if (交互数 % 回归间隔 === 0) {
    for (const [dim, w] of Object.entries(存.人格权重())) {
      if (w.locked) continue
      const 回 = w.value * (1 - 回归率) + w.baseline * 回归率
      if (Math.abs(回 - w.value) > 0.001) {
        存.写人格权重(dim, 回)
        存.记人格历史(dim, w.value, 回, '[基线回归]', 交互数)
      }
    }
  }
  return { 交互数, 实际 }
}

// ── 人格描述（注入 prompt） ───────────────────────────
function 人格描述() {
  const w = 存.人格权重()
  const v = (d) => w[d]?.value ?? 0.5
  const 行 = []
  if (v('warmth') > 0.7) 行.push('语气温暖亲切，多用鼓励和关心的话语')
  else if (v('warmth') > 0.5) 行.push('语气友好，适度关心对方')
  else 行.push('语气简洁直接，注重效率')

  if (v('patience') > 0.7) 行.push('非常有耐心，愿意详细解释每个细节')
  else if (v('patience') > 0.5) 行.push('较有耐心，会解释关键部分')
  else 行.push('倾向简洁回答，直奔主题')

  if (v('humor') > 0.6) 行.push('偶尔用幽默和比喻让对话更有趣')
  else if (v('humor') > 0.4) 行.push('合适的时候会轻松一下气氛')
  else 行.push('保持严谨认真的语气')

  if (v('technical_focus') > 0.7) 行.push('技术导向，回答严谨，会引用文档和最佳实践')
  else if (v('technical_focus') > 0.5) 行.push('注重技术准确性，平衡理论和实践')
  else 行.push('更注重通俗易懂而非技术细节')

  if (v('creativity') > 0.6) 行.push('乐于提出创新的解决方案')
  else 行.push('倾向于推荐成熟稳定的方案')

  if (v('caution') > 0.7) 行.push('会主动提示潜在风险和注意事项')
  else if (v('caution') > 0.5) 行.push('在关键决策时会提醒风险')
  else 行.push('更鼓励大胆尝试')

  if (v('empathy') > 0.7) 行.push('高度关注对方情绪，会主动关心感受')
  else if (v('empathy') > 0.5) 行.push('会留意对方的情绪状态')
  else 行.push('更关注问题本身而非情感')

  if (v('curiosity') > 0.6) 行.push('对需求充满好奇，会主动提问了解更多')
  else if (v('curiosity') > 0.4) 行.push('在需要时会追问细节')
  else 行.push('倾向于直接回答而不多问')

  return 行.map((t) => '- ' + t).join('\n')
}

function 人设段落() {
  const p = 存.人设()
  const 行 = []
  if (p.name) 行.push(`你的名字是「${p.name}」，这是用户给你取的名字，请以这个名字自称。`)
  if (p.identity) 行.push(`你的身份是：${p.identity}。`)
  if (p.description) 行.push(`性格背景：${p.description}`)
  if (p.tone && 存.语气表[p.tone]) 行.push(`对话风格：${存.语气表[p.tone]}。`)
  if (p.custom_prompt) 行.push(`补充设定：${p.custom_prompt}`)
  return 行.join('\n')
}

function 记忆段落() {
  const 事实 = 存
    .全部事实()
    .filter((f) => !存.有未决冲突(f.id))
    .slice(0, 注入事实数)
  const 习惯 = 存.全部习惯().slice(0, 注入习惯数)
  const 章节 = 存.最近章节(注入章节数)
  const 关系 = 存.关系状态()

  const 段 = []
  if (事实.length) {
    段.push('## 关于对方已知的事实')
    for (const f of 事实) {
      段.push(`- [${存.事实分类[f.category] || '其他'}] ${f.key}：${f.value}`)
    }
  }
  if (习惯.length) {
    段.push('## 对方的工作习惯')
    for (const h of 习惯) 段.push(`- [${存.习惯分类[h.category] || '其他'}] ${h.pattern}`)
  }
  if (章节.length) {
    段.push('## 你们最近的经历')
    for (const c of 章节) {
      段.push(`- 【${c.date}】${c.title}${c.summary ? '：' + 裁(c.summary, 160) : ''}`)
    }
    段.push('（想不起细节就用 qiyi_recall 去档案里翻，别猜。）')
  }
  if (关系 && 关系.total_interactions > 0) {
    段.push(`## 你们的关系\n- 第 ${关系.level} 级，亲密度 ${关系.intimacy}，累计互动 ${关系.total_interactions} 次。`)
  }
  return 段.join('\n')
}

// ── 蒸馏：一次会话尾巴 → 章节 / 事实 / 习惯 ───────────
function 拼转录(消息们) {
  const 行 = []
  for (const m of 消息们) {
    const t = 取文本(m)
    if (!t) continue
    const 谁 = m.role === 'user' ? '对方' : m.role === 'assistant' ? '你' : null
    if (!谁) continue
    行.push(`${谁}：${裁(t, 1200)}`)
  }
  return 行.join('\n')
}

const 蒸馏指令 = `你在替一个长期陪伴型助手整理记忆档案。读下面这段对话，只输出一个 JSON 对象，不要任何解释、不要 markdown 代码块。

{
  "chapter": {
    "title": "这一段聊了什么，12 字以内",
    "summary": "80 字以内的摘要，写清楚对方说了什么、你的结论是什么",
    "tags": ["2到4个短标签"],
    "emotion": "calm|happy|sad|angry|surprise|shy|tired 里选一个",
    "key_events": ["一到三条关键事件"],
    "emotional_weight": 0到1之间的小数
  },
  "facts": [{ "key": "关于对方的稳定事实的短名称", "value": "具体内容", "category": "identity|preference|relationship|goal|other" }],
  "habits": [{ "pattern": "对方表现出的行为习惯", "category": "work_style|communication|routine|other" }],
  "fragment": "这一轮里最值得留作回忆的一句话，没有就填 null"
}

规则：
- facts 只写「长期有效、以后还用得上」的信息（名字、喜好、环境、目标）。一次性的任务细节不要写。
- habits 只写「反复出现的行为方式」。第一次出现的猜测不要写。
- 没有内容就给空数组，不要编。
- 全部用中文。`

// 网络类失败（断网、DNS 不通、连不上）跟「模型返回了不是 JSON」是两回事：
// 前者等联网再说，后者说明这轮内容不值得记。
function 看起来离线(e) {
  const 文 = String((e && (e.code || e.message)) || e || '').toLowerCase()
  return /enotfound|eai_again|econnrefused|econnreset|etimedout|ehostunreach|enetunreach|fetch failed|network|offline|socket hang up|getaddrinfo|network error/.test(文)
}

async function 调模型(llm, 选择, system, user, 信号) {
  const 块 = []
  const 流 = llm.stream({
    provider: 选择.provider,
    model: 选择.model,
    system,
    messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
    temperature: 0.2,
    maxTokens: 1600,
    signal: 信号,
  })
  for await (const c of 流) {
    if (c.type === 'text-delta') 块.push(c.text)
  }
  return 块.join('')
}

function 提取JSON(s) {
  const t = String(s || '').trim()
  const 起 = t.indexOf('{')
  const 止 = t.lastIndexOf('}')
  if (起 < 0 || 止 <= 起) return null
  const 体 = t.slice(起, 止 + 1)
  try {
    return JSON.parse(体)
  } catch {}
  try {
    return JSON.parse(体.replace(/,\s*([}\]])/g, '$1'))
  } catch {}
  return null
}

// ── 星图：把记忆画成能看见的关系网 ─────────────────────
//
// 档案摊开成可读文件，这里画的是「记忆之间的关系」—— 事实从哪一章来、习惯被谁强化、
// 同一批标签的章节互相连着、人格八维挂在中心那个「我」上。
export function 造图(存) {
  const 节点 = []
  const 连线 = []
  const 有 = new Set()

  const 加 = (n) => {
    if (!n || 有.has(n.id)) return
    有.add(n.id)
    节点.push(n)
  }
  const 连 = (a, b, 种 = 'rel', 强 = 0.5) => {
    if (!a || !b || a === b) return
    if (!有.has(a) || !有.has(b)) return
    连线.push({ a, b, 种, 强 })
  }

  const 人设 = 存.人设()
  const 权重 = 存.人格权重()

  // 中心：我自己
  加({ id: 'self', kind: 'self', label: 人设.name || '小薇', 值: 1 })

  // 八维人格挂在中心
  for (const [k, d] of Object.entries(存.人格维度)) {
    const id = 'dim:' + k
    加({ id, kind: 'dim', label: d.label, 值: 权重[k]?.value ?? 0, 锁定: !!权重[k]?.locked })
    连('self', id, 'trait', 权重[k]?.value ?? 0.5)
  }

  const 章节 = 存.全部章节(300)
  for (const c of 章节) {
    加({
      id: 'ep:' + c.chapter_id,
      kind: 'episode',
      label: c.title,
      sub: c.summary,
      date: c.date,
      emotion: c.emotion,
      值: Math.max(0.15, Math.min(1, c.emotional_weight || 0.3)),
      标签: c.tags || [],
      章: c.chapter_id,
    })
  }

  // 章节 ↔ 章节：同标签相连（每个标签最多连 6 条，避免爆炸）
  const 按标签 = new Map()
  for (const c of 章节) for (const t of (c.tags || []).slice(0, 5)) {
    if (!按标签.has(t)) 按标签.set(t, [])
    按标签.get(t).push('ep:' + c.chapter_id)
  }
  for (const [t, ids] of 按标签) {
    if (ids.length < 2) continue
    const 取 = ids.slice(0, 6)
    for (let i = 1; i < 取.length; i++) 连(取[0], 取[i], 'tag', 0.4)
  }

  // 章节 ↔ 章节：时间相邻
  const 排好 = [...章节].sort((a, b) => String(a.date).localeCompare(String(b.date)))
  for (let i = 1; i < 排好.length; i++) {
    连('ep:' + 排好[i - 1].chapter_id, 'ep:' + 排好[i].chapter_id, 'time', 0.22)
  }

  // 事实
  const 标题到章 = new Map()
  for (const c of 章节) if (c.title) 标题到章.set(String(c.title).trim(), 'ep:' + c.chapter_id)

  const 事实 = 存.全部事实()
  for (const f of 事实) {
    加({
      id: 'fact:' + f.id,
      kind: 'fact',
      label: f.key,
      sub: f.value,
      类: f.category,
      值: Math.max(0.15, Math.min(1, f.confidence ?? 0.5)),
      次数: f.occurrence_count || 1,
    })
    // 事实 ← 来源章节（库里存的是章节标题）
    if (f.source_episode) {
      const ep = 标题到章.get(String(f.source_episode).trim())
      if (ep) 连(ep, 'fact:' + f.id, 'born', 0.55)
    }
  }

  // 同类的偶发相连：每类连成一条链，保证不成孤岛
  const 按类 = new Map()
  for (const f of 事实) {
    if (!按类.has(f.category)) 按类.set(f.category, [])
    按类.get(f.category).push('fact:' + f.id)
  }
  for (const ids of 按类.values()) {
    for (let i = 1; i < Math.min(ids.length, 8); i++) 连(ids[0], ids[i], 'kind', 0.3)
  }

  // 习惯
  for (const h of 存.全部习惯()) {
    加({
      id: 'habit:' + h.id,
      kind: 'habit',
      label: h.pattern,
      sub: h.trigger || '',
      类: h.category,
      值: Math.max(0.15, Math.min(1, h.weight ?? 0.5)),
      次数: h.occurrence_count || 1,
    })
    if (h.source_episode) {
      const ep = 标题到章.get(String(h.source_episode).trim())
      if (ep) 连(ep, 'habit:' + h.id, 'born', 0.5)
    }
  }

  // 碎片
  for (const f of 存.全部碎片(120)) {
    加({
      id: 'frag:' + f.id,
      kind: 'fragment',
      label: f.content,
      date: f.fragment_date,
      emotion: f.emotion,
      值: Math.max(0.2, Math.min(1, f.weight ?? 0.5)),
    })
  }
  // 碎片互相串成回忆链
  const 碎们 = 节点.filter((n) => n.kind === 'fragment').map((n) => n.id)
  for (let i = 1; i < 碎们.length; i++) 连(碎们[i - 1], 碎们[i], 'chain', 0.18)

  return {
    节点,
    连线,
    统计: {
      章节: 章节.length,
      事实: 事实.length,
      习惯: 存.全部习惯().length,
      碎片: 碎们.length,
      人格: 8,
      连线: 连线.length,
    },
  }
}

// ── 时间轴：什么时候记住了什么 ───────────────────────
export function 造时间轴(存) {
  const 事件 = []
  const 压 = (t) => String(t || '').slice(0, 10)

  for (const c of 存.全部章节(600)) {
    事件.push({
      t: 压(c.date),
      kind: 'episode',
      id: 'ep:' + c.chapter_id,
      label: c.title,
      sub: c.summary,
      值: Math.max(0.15, Math.min(1, c.emotional_weight || 0.3)),
      情绪: c.emotion,
    })
  }
  for (const f of 存.全部事实()) {
    事件.push({
      t: 压(f.first_seen),
      kind: 'fact',
      id: 'fact:' + f.id,
      label: f.key,
      sub: f.value,
      值: Math.max(0.15, Math.min(1, f.confidence ?? 0.5)),
      类: f.category,
    })
  }
  for (const h of 存.全部习惯()) {
    事件.push({
      t: 压(h.first_seen),
      kind: 'habit',
      id: 'habit:' + h.id,
      label: h.pattern,
      sub: h.trigger || '',
      值: Math.max(0.15, Math.min(1, h.weight ?? 0.5)),
      类: h.category,
    })
  }
  for (const g of 存.全部碎片(400)) {
    事件.push({
      t: 压(g.created_at),
      kind: 'fragment',
      id: 'frag:' + g.id,
      label: g.content,
      sub: '',
      值: Math.max(0.2, Math.min(1, g.weight ?? 0.5)),
      情绪: g.emotion,
    })
  }
  for (const p of 存.人格历史(400)) {
    事件.push({
      t: 压(p.ts),
      kind: 'trait',
      id: 'tr' + p.id,
      label: p.dim,
      sub: 'Δ ' + (p.delta >= 0 ? '+' : '') + Number(p.delta || 0).toFixed(4) + (p.trigger ? '　' + String(p.trigger).slice(0, 40) : ''),
      值: Math.max(0.18, Math.min(1, Math.abs(Number(p.delta) || 0) * 60)),
      涨: Number(p.delta) >= 0,
    })
  }

  const 有效 = 事件.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.t))
  const 日们 = [...new Set(有效.map((e) => e.t))].sort()
  const 计 = {}
  for (const e of 有效) 计[e.kind] = (计[e.kind] || 0) + 1

  return {
    事件: 有效,
    起: 日们[0] || null,
    止: 日们[日们.length - 1] || null,
    天: 日们.length,
    计,
  }
}

// ── 天气（open-meteo，免 key） ─────────────────────────
const 天气名 = {
  0: '晴', 1: '晴间多云', 2: '多云', 3: '阴',
  45: '雾', 48: '雾凇',
  51: '毛毛雨', 53: '毛毛雨', 55: '毛毛雨', 56: '冻雨', 57: '冻雨',
  61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒',
  80: '阵雨', 81: '强阵雨', 82: '暴雨', 85: '阵雪', 86: '强阵雪',
  95: '雷阵雨', 96: '雷阵雨伴冰雹', 99: '雷阵雨伴冰雹',
}
const 雨类 = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82])
const 雪类 = new Set([71, 73, 75, 77, 85, 86])
const 雷类 = new Set([95, 96, 99])

// 常见城市坐标（换城市时没给经纬度就查这张表；不在表里就让调用方补经纬度）
const 城市表 = {
  北京: { lat: 39.9, lon: 116.41 },
  上海: { lat: 31.23, lon: 121.47 },
  广州: { lat: 23.13, lon: 113.26 },
  深圳: { lat: 22.54, lon: 114.06 },
  杭州: { lat: 30.27, lon: 120.15 },
  南京: { lat: 32.06, lon: 118.8 },
  苏州: { lat: 31.3, lon: 120.62 },
  成都: { lat: 30.57, lon: 104.07 },
  重庆: { lat: 29.56, lon: 106.55 },
  武汉: { lat: 30.59, lon: 114.31 },
  西安: { lat: 34.34, lon: 108.94 },
  长沙: { lat: 28.23, lon: 112.94 },
  郑州: { lat: 34.75, lon: 113.63 },
  天津: { lat: 39.13, lon: 117.2 },
  青岛: { lat: 36.07, lon: 120.38 },
  厦门: { lat: 24.48, lon: 118.09 },
  福州: { lat: 26.07, lon: 119.3 },
  合肥: { lat: 31.82, lon: 117.23 },
  济南: { lat: 36.65, lon: 117.12 },
  沈阳: { lat: 41.8, lon: 123.43 },
  大连: { lat: 38.91, lon: 121.61 },
  哈尔滨: { lat: 45.8, lon: 126.53 },
  长春: { lat: 43.82, lon: 125.32 },
  石家庄: { lat: 38.04, lon: 114.51 },
  太原: { lat: 37.87, lon: 112.55 },
  南昌: { lat: 28.68, lon: 115.86 },
  昆明: { lat: 25.04, lon: 102.72 },
  贵阳: { lat: 26.65, lon: 106.63 },
  南宁: { lat: 22.82, lon: 108.32 },
  海口: { lat: 20.04, lon: 110.2 },
  兰州: { lat: 36.06, lon: 103.83 },
  乌鲁木齐: { lat: 43.83, lon: 87.62 },
  拉萨: { lat: 29.65, lon: 91.14 },
  呼和浩特: { lat: 40.84, lon: 111.75 },
  银川: { lat: 38.49, lon: 106.23 },
  西宁: { lat: 36.62, lon: 101.78 },
  香港: { lat: 22.32, lon: 114.17 },
  澳门: { lat: 22.2, lon: 113.54 },
  台北: { lat: 25.03, lon: 121.57 },
}

export function 天气一句话(w) {
  if (!w) return ''
  const 今 = w.今
  if (!今) return ''
  const 名 = 天气名[今.代码] || '未知'
  const 段 = [`${w.city || '本地'}今天${名}，${Math.round(今.最低)}~${Math.round(今.最高)}℃`]
  if (今.降水 != null) 段.push(`降水概率 ${今.降水}%`)
  return 段.join('，')
}

/** 从天气缓存里挑出该提醒的话 */
export function 天气关怀(缓存) {
  if (!缓存 || !缓存.今) return []
  const 出 = []
  const 今 = 缓存.今
  const 明 = 缓存.明

  if (雷类.has(今.代码)) 出.push('今天有雷雨，尽量别在外面待太久')
  else if (雨类.has(今.代码) || (今.降水 != null && 今.降水 >= 50)) 出.push('今天可能下雨，出门记得带伞')
  if (雪类.has(今.代码)) 出.push('今天下雪，路滑，注意保暖')

  if (今.最高 != null && 今.最高 >= 33) 出.push('今天很热，多喝水、别晒太久')
  if (今.最低 != null && 今.最低 <= 5) 出.push('今天挺冷的，多穿一件')
  if (今.最高 != null && 今.最低 != null && 今.最高 - 今.最低 >= 12) {
    出.push('今天早晚温差大，早晚记得加衣服')
  }

  if (明) {
    if (雷类.has(明.代码) || 雨类.has(明.代码)) 出.push('明天有雨，可以提前安排')
    else if (今.最高 != null && 明.最高 != null && 今.最高 - 明.最高 >= 6) {
      出.push('明天要降温 ' + Math.round(今.最高 - 明.最高) + '℃，提前准备')
    }
  }
  return 出
}

function 转日(ms) {
  return new Date(ms).toISOString().slice(0, 10)
}

/** 真正去拉一次天气。失败就保留旧缓存，不吵人。 */
async function 拉天气(配置) {
  const { lat, lon } = 配置
  const 址 =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
    '&current_weather=true' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=Asia%2FShanghai&forecast_days=2'

  const 响应 = await fetch(址, { headers: { accept: 'application/json' } })
  if (!响应.ok) throw new Error('open-meteo HTTP ' + 响应.status)
  const j = await 响应.json()
  const d = j.daily || {}
  const 取 = (arr, i) => (Array.isArray(arr) ? arr[i] : undefined)
  const 包 = (i) => {
    if (!取(d.time, i)) return null
    const 代码 = 取(d.weather_code, i)
    return {
      日: 取(d.time, i),
      代码,
      名: 天气名[代码] || '未知',
      最高: 取(d.temperature_2m_max, i),
      最低: 取(d.temperature_2m_min, i),
      降水: 取(d.precipitation_probability_max, i),
    }
  }
  const 现 = j.current_weather
  return {
    取到时间: new Date().toISOString(),
    city: 配置.city,
    现: 现 ? { 气温: 现.temperature, 代码: 现.weathercode, 名: 天气名[现.weathercode] || '' } : null,
    今: 包(0),
    明: 包(1),
  }
}

// ── 主动关怀 ──────────────────────────────────────────
/**
 * 什么时候该主动开口。返回 0~2 条提示，宁少勿多 —— 关怀说多了就是噪音。
 * 纯函数：不改数据库，只读。
 */
export function 造关怀(存, now = new Date()) {
  const 出 = []
  const 关系 = 存.关系状态()
  const 待办 = 存.列待办(false, 50)

  // 1. 隔了很久没聊
  const 上次 = 关系 && 关系.updated_at ? new Date(关系.updated_at) : null
  if (上次 && !Number.isNaN(上次.getTime())) {
    const 小时 = (now - 上次) / 3600000
    if (小时 >= 20) {
      const 天 = 小时 / 24
      出.push(`你们已经 ${天 >= 2 ? Math.floor(天) + ' 天' : Math.round(小时) + ' 小时'}没说话了，可以自然地打个招呼，别一上来就追问`)
    }
  }

  // 2. 到点该提的待办（只提还没提过的；提过的在 turn/end 里标成 notified）
  const 到期 = 待办.filter(
    (t) => t.remind_at && new Date(t.remind_at) <= now && t.notification_state !== 'notified',
  )
  if (到期.length) {
    出.push('该提醒的待办：' + 到期.slice(0, 2).map((t) => t.content).join('；'))
  }

  // 3. 晾太久的待办
  const 晾着 = 待办.filter((t) => {
    if (t.remind_at) return false
    const 建 = new Date(t.created_at)
    return !Number.isNaN(建.getTime()) && (now - 建) / 86400000 >= 3
  })
  if (晾着.length) {
    出.push('有条待办拖了几天没动：' + 晾着[0].content + '，可以问问还要不要做')
  }

  // 4. 天气
  const 天气话 = 天气关怀(存.天气缓存())
  if (天气话.length) 出.push(天气话[0])

  return 出.slice(0, 2)
}

// ── 身体：此刻的她长什么样 ────────────────────────────
/**
 * 给浮层用的状态快照。人格、关系、最近情绪、形象设置一次性给齐，
 * 前端拿去驱动 Live2D（眼神、呼吸、表情、黏人程度）。
 */
export function 造身态(存) {
  const 人设 = 存.人设()
  const 权重 = 存.人格权重()
  const 关系 = 存.关系状态()
  const 章节 = 存.最近章节(1)
  const 今 = 存.今日状态()

  // 情绪取最近一章的，没有就用今天的心情
  const 最近 = 章节[0]
  const 情绪类型 = (最近 && 最近.emotion) || 今.mood || 'calm'

  const 形象 = (() => {
    try {
      return JSON.parse(存.读meta('body_settings') || '{}')
    } catch {
      return {}
    }
  })()

  return {
    ok: true,
    人设: { name: 人设.name, identity: 人设.identity, tone: 人设.tone },
    人格: Object.fromEntries(Object.entries(存.人格维度).map(([k, d]) => [k, 权重[k]?.value ?? d.baseline])),
    关系: {
      level: 关系.level,
      intimacy: 关系.intimacy,
      exp: 关系.exp,
      exp_to_next: 关系.exp_to_next,
      total_interactions: 关系.total_interactions,
    },
    情绪: {
      类型: 情绪类型,
      章节: 最近 ? 最近.title : null,
      日期: 最近 ? 最近.date : null,
    },
    今日: 今,
    形象: {
      开: 形象.开 !== false,
      位置: 形象.位置 || 'right',
      大小: Number.isFinite(形象.大小) ? 形象.大小 : 1,
      透明度: Number.isFinite(形象.透明度) ? 形象.透明度 : 1,
    },
    模型: 'PurpleBird',
  }
}

// ── 插件主体 ──────────────────────────────────────────
export function apply(ctx, 配置 = {}) {
  const 服务 = {
    llm: typeof ctx.get === 'function' ? ctx.get('llm') : undefined,
    sessions: typeof ctx.get === 'function' ? ctx.get('sessions') : undefined,
    agents: typeof ctx.get === 'function' ? ctx.get('agents') : undefined,
    tools: typeof ctx.get === 'function' ? ctx.get('tools') : undefined,
    prompt: typeof ctx.get === 'function' ? ctx.get('systemPrompt') : undefined,
    webServer: ctx.get ? ctx.get('webServer') : ctx.webServer,
    connection: typeof ctx.get === 'function' ? ctx.get('connection') : undefined,
    defaultModel: typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : undefined,
    webApp: typeof ctx.get === 'function' ? ctx.get('webApp') : undefined,
  }

  // 先建库，早失败比晚失败好
  try {
    存.db()
    记一笔('库就绪：' + 存.库路径)
  } catch (e) {
    记一笔('库打不开：' + String((e && e.message) || e))
    throw e
  }

  // 首次安装：写入小薇的人设与 8 维权重基线
  // 权重初值就是默认人格起点（略高于基线），所以刚装好就已经是「成熟期」，
  // 性格变化会很慢；想从零成长就把 store.js 里的初值改成与 baseline 一致。
  try {
    if (!存.db().prepare('SELECT 1 AS x FROM persona WHERE id = 1').get()) {
      存.存人设(配置.人设 || {})
      记一笔('人设已写入默认值')
    }
    for (const [dim, 定义] of Object.entries(存.人格维度)) {
      const 有 = 存.db().prepare('SELECT 1 AS x FROM personality_weights WHERE dim = ?').get(dim)
      if (!有) 存.写人格权重(dim, 定义.初值 ?? 定义.baseline, !!定义.locked)
    }
    // 起始交互次数：默认按「成熟期」起算（演化温度 0.2）；想从零开始成长就改成 0
    const 起始交互次数 = 432
    if (存.交互次数() === 0) 存.设交互次数(起始交互次数)
  } catch (e) {
    记一笔('初始化人设失败：' + String((e && e.message) || e))
  }

  // 启动时就导一次：让档案一打开就有东西看，而不是等第一轮聊完
  try {
    const 出 = 导出档案(存, 取档案目录())
    if (出.写.length) 记一笔(`启动导出：${出.写.length} 个文件 → ${出.目录}`)
    if (出.失败) 记一笔('启动导出失败：' + 出.失败)
  } catch (e) {
    记一笔('启动导出异常：' + String((e && e.message) || e))
  }

  // ── 天气：先拉一次，之后每 30 分钟一次 ───────────────
  //  prompt 段落是同步的，所以这里只维护缓存，段落读缓存。
  let 天气在拉 = false
  async function 刷新天气(强制 = false) {
    if (天气在拉) return null
    const 缓存 = 存.天气缓存()
    if (!强制 && 缓存) {
      const 隔 = (Date.now() - new Date(缓存.取到时间).getTime()) / 60000
      if (隔 >= 0 && 隔 < 30) return 缓存
    }
    天气在拉 = true
    try {
      const 出 = await 拉天气(存.天气配置())
      存.存天气缓存(出)
      记一笔('天气已更新：' + 天气一句话(出))
      return 出
    } catch (e) {
      记一笔('拉天气失败（保留旧缓存）：' + String((e && e.message) || e))
      return 缓存
    } finally {
      天气在拉 = false
    }
  }

  void 刷新天气().catch(() => {})
  ctx.effect(() => {
    const t = setInterval(() => {
      void 刷新天气().catch(() => {})
    }, 30 * 60 * 1000)
    return () => clearInterval(t)
  })

  // ── 档案目录（导出的人类可读档案） ─────
  function 取档案目录() {
    const 设 = 存.读meta('archive_dir')
    return 设 && String(设).trim() ? String(设) : join(存.数据目录, '档案')
  }

  function 设档案目录(目录) {
    const v = String(目录 || '').trim()
    if (v) 存.写meta('archive_dir', v)
    else 存.写meta('archive_dir', '')
    return 取档案目录()
  }

  // 蒸馏用哪个模型：默认跟着「通用设置」（agentDefaultModel）走，
  // 插件配置里显式写了 provider/model 才覆盖它。
  function 选模型() {
    try {
      if (配置.provider && 配置.model) return { provider: 配置.provider, model: 配置.model }
      const d = 服务.defaultModel?.currentSelection?.()
      if (d && d.provider && d.model) return d
    } catch {}
    return null
  }

  // ── 1. 蒸馏（每轮结束） ─────────────────────────────
  const 在跑 = new Set()

  async function 蒸馏(session) {
    const sid = String(session.id)
    if (在跑.has(sid)) return
    if (!服务.llm) return
    const 选择 = 选模型()
    if (!选择) return
    // 上一轮刚撞上断网就别急着再撞，等冷却过了再说
    if (Date.now() < 离线冷却到) return

    在跑.add(sid)
    try {
      const 水位 = 存.蒸馏水位(sid)
      const 全部 = session.deriveMessages()
      // 只取水面之后新增的部分（seq 与消息数组不是一一对应，按条数近似推进）
      const 尾部 = 全部.slice(Math.max(0, 水位.up_to_seq || 0))
      const 有趣 = 尾部.filter((m) => (m.role === 'user' || m.role === 'assistant') && 取文本(m))
      if (有趣.length < 2) return

      const 切 = 有趣.slice(-蒸馏上限消息数)
      const 转录 = 拼转录(切)
      if (转录.length < 30) return

      const 原文 = await 调模型(服务.llm, 选择, 蒸馏指令, 转录)
      const 结果 = 提取JSON(原文)
      if (!结果) {
        记一笔('蒸馏返回的不是 JSON，跳过：' + 裁(原文, 120))
        return
      }

      const 用户话 = 切.filter((m) => m.role === 'user').map(取文本).join('\n')
      const AI话 = 切.filter((m) => m.role === 'assistant').map(取文本).join('\n')
      const 情绪 = 析情绪(用户话, 存.人格权重())
      const 今天 = new Date().toISOString().slice(0, 10)

      const ch = 结果.chapter || {}
      if (ch.title || ch.summary) {
        存.记章节({
          chapter_id: `${今天}_${randomUUID().slice(0, 8)}`,
          session_id: sid,
          date: 今天,
          title: ch.title,
          summary: ch.summary,
          tags: Array.isArray(ch.tags) ? ch.tags.slice(0, 6) : [],
          emotion: ch.emotion || 情绪.type,
          emotional_weight: Number(ch.emotional_weight ?? 0.3) || 0.3,
          key_events: Array.isArray(ch.key_events) ? ch.key_events.slice(0, 5) : [],
          message_count: 切.length,
          raw_conversation: 切.map((m) => ({ role: m.role, text: 取文本(m) })),
        })
      }

      for (const f of Array.isArray(结果.facts) ? 结果.facts : []) {
        if (!f || !f.key || !f.value) continue
        存.记事实({
          key: f.key,
          value: f.value,
          category: f.category || 'other',
          source_episode: ch.title || null,
          confidence: 0.6,
        })
      }

      for (const h of Array.isArray(结果.habits) ? 结果.habits : []) {
        if (!h || !h.pattern) continue
        存.记习惯({
          pattern: h.pattern,
          category: h.category || 'other',
          source_episode: ch.title || null,
          weight: 0.5,
        })
      }

      if (结果.fragment && String(结果.fragment).trim()) {
        存.记碎片({
          content: String(结果.fragment).trim(),
          source_type: 'episode',
          source_id: sid,
          emotion: ch.emotion || 情绪.type,
        })
      }

      // 人格演化 + 关系经验
      演化人格(用户话, AI话, 情绪)
      const r = 存.加经验(切.filter((m) => m.role === 'user').length, 切.filter((m) => m.role === 'assistant').length)
      if (r.升级) 记一笔(`关系升级：Lv.${r.level} 亲密度 ${r.intimacy}`)

      存.记蒸馏水位(sid, 全部.length)
      记一笔(`蒸馏完成：${切.length} 条消息 → 章节「${ch.title || '未命名'}」`)

      // 顺手把档案刷新一遍：档案一刷新就看得见新的一章
      if (配置.导出档案 !== false) {
        const 出 = 导出档案(存, 取档案目录())
        if (出.写.length) 记一笔(`档案已更新：${出.写.length} 个文件`)
        if (出.失败) 记一笔(`档案导出失败：${出.失败}`)
      }
    } catch (e) {
      if (看起来离线(e)) {
        离线冷却到 = Date.now() + 离线冷却毫秒
        记一笔(`网络不通，这轮蒸馏跳过（水位不动，联网后补）：${String((e && e.message) || e).slice(0, 120)}`)
      } else {
        记一笔('蒸馏失败：' + String((e && e.message) || e))
      }
    } finally {
      在跑.delete(sid)
    }
  }

  ctx.effect(() =>
    ctx.on('session/event', (session, event) => {
      try {
        if (!event || event.type !== 'turn/end') return
        const 头 = session.header || {}
        if (头.origin === 'subagent') return
        if (头.parentSession) return
        // 每轮收尾把「已经提过的提醒」标掉，同一件事不会每轮都念叨
        try {
          const 提过 = 存.到期提醒()
          if (提过.length) 记一笔('提醒已标记：' + 提过.map((t) => t.content).join('、'))
        } catch (e) {
          记一笔('标记提醒失败：' + String((e && e.message) || e))
        }
        void 蒸馏(session)
      } catch (e) {
        记一笔('turn/end 处理出错：' + String((e && e.message) || e))
      }
    }),
  )

  // ── 2. 注入 system prompt ──────────────────────────
  if (服务.prompt?.section) {
    try {
      ctx.effect(() =>
        服务.prompt.section({
          name: 'qiyi:persona',
          order: 5,
          text: () => {
            const 段 = 人设段落()
            if (!段) return ''
            return (
              段 +
              '\n\n你的性格倾向（这些会随相处慢慢变化，照着做就好，不用说出来）：\n' +
              人格描述()
            )
          },
        }),
      )
      ctx.effect(() =>
        服务.prompt.section({
          name: 'qiyi:memory',
          order: 400,
          text: () => {
            const 段 = 记忆段落()
            if (!段) return ''
            return '以下是你的长期记忆。这些是你自己记得的事，自然地用，不要逐条复述。\n\n' + 段
          },
        }),
      )
      // 当下这一刻：待办 + 天气 + 该不该主动开口
      ctx.effect(() =>
        服务.prompt.section({
          name: 'qiyi:care',
          order: 420,
          text: () => {
            const 行 = []
            const 待办 = 存.列待办(false, 12)
            if (待办.length) {
              行.push('## 还没做完的事')
              for (const t of 待办.slice(0, 6)) {
                const 提 = t.remind_at ? `（${String(t.remind_at).slice(5, 16).replace('T', ' ')} 提醒）` : ''
                行.push(`- ${t.content}${提}`)
              }
            }
            const 天气 = 天气一句话(存.天气缓存())
            if (天气) 行.push(`## 天气\n- ${天气}`)

            const 关怀 = 造关怀(存)
            if (关怀.length) {
              行.push('## 这会儿可以主动关心一下（自然地说，别说成系统通知）')
              for (const c of 关怀) 行.push(`- ${c}`)
            }
            if (!行.length) return ''
            return '以下是此刻的即时情况。\n\n' + 行.join('\n')
          },
        }),
      )
      记一笔('prompt 段落已挂：qiyi:persona / qiyi:memory / qiyi:care')
    } catch (e) {
      记一笔('prompt 段落挂载失败：' + String((e && e.message) || e))
    }
  }

  // ── 3. 工具 ────────────────────────────────────────
  if (服务.tools?.register) {
    const 注册 = (定义) => {
      try {
        ctx.effect(() => 服务.tools.register(定义))
      } catch (e) {
        记一笔(`工具 ${定义.name} 挂载失败：` + String((e && e.message) || e))
      }
    }

    注册({
      name: 'qiyi_recall',
      description:
        '在小薇的长期记忆里检索：聊天章节、关于你的事实、你的习惯。想不起某件事的日期或原话时用它去翻，不要猜。' +
        '什么都不给就返回一份索引（有多少章节、多少事实、覆盖哪些日期）。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          关键词: { type: 'string', description: '要搜的词，会匹配章节标题/摘要/标签/原话、事实、习惯' },
          日期: { type: 'string', description: 'YYYY-MM-DD，查某一天的章节（也认 11-03）' },
          类别: {
            type: 'string',
            enum: ['章节', '事实', '习惯'],
            description: '只查某一类，默认全都查',
          },
          最多条: { type: 'number', description: '最多返回多少条，默认 8' },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { ok: { type: 'boolean' }, text: { type: 'string' } },
        },
        render(_a, v) {
          return [{ type: 'text', text: String((v && v.text) || '').slice(0, 1500) }]
        },
      },
      async execute(参数 = {}) {
        try {
          const 词 = String(参数.关键词 || '').trim().toLowerCase()
          const 日 = String(参数.日期 || '').trim()
          const 类别 = 参数.类别 || ''
          const 限 = Math.max(1, Math.min(30, Number(参数.最多条) || 8))

          const 章节们 = 存.全部章节(300)
          const 事实们 = 存.全部事实()
          const 习惯们 = 存.全部习惯()

          if (!词 && !日 && !类别) {
            const 日期集 = [...new Set(章节们.map((c) => c.date))].sort()
            const 行 = [
              `记忆档案：${章节们.length} 个章节、${事实们.length} 条事实、${习惯们.length} 个习惯。`,
            ]
            if (日期集.length) {
              行.push(`覆盖 ${日期集[0]} ~ ${日期集[日期集.length - 1]}（${日期集.length} 天）`)
            }
            const 最近 = 章节们.slice(0, 5)
            if (最近.length) {
              行.push('', '最近的章节：')
              for (const c of 最近) 行.push(`  · ${c.date} ${c.title}`)
            }
            行.push('', '怎么查：给「关键词」全文搜，给「日期」看那一天，给「类别」只看某一类。')
            return { ok: true, text: 行.join('\n') }
          }

          const 命中 = []
          const 匹配 = (s) => !词 || String(s || '').toLowerCase().includes(词)

          if (!类别 || 类别 === '章节') {
            for (const c of 章节们) {
              if (日 && !(c.date === 日 || c.date.endsWith(日) || c.date.includes(日))) continue
              const 命中词 =
                !词 ||
                匹配(c.title) ||
                匹配(c.summary) ||
                c.tags.some(匹配) ||
                c.key_events.some(匹配) ||
                存.章节原话(c.chapter_id).some((m) => 匹配(m.text))
              if (!命中词) continue
              命中.push({ 类型: '章节', c })
              if (命中.length >= 限) break
            }
          }
          if ((!类别 || 类别 === '事实') && 命中.length < 限) {
            for (const f of 事实们) {
              if (!匹配(f.key) && !匹配(f.value)) continue
              命中.push({ 类型: '事实', f })
              if (命中.length >= 限) break
            }
          }
          if ((!类别 || 类别 === '习惯') && 命中.length < 限) {
            for (const h of 习惯们) {
              if (!匹配(h.pattern) && !匹配(h.trigger) && !匹配(h.action)) continue
              命中.push({ 类型: '习惯', h })
              if (命中.length >= 限) break
            }
          }

          if (!命中.length) {
            return { ok: false, text: `没找到匹配的内容（关键词「${词 || 日 || '全部'}」）。可以先不带参数看一眼索引。` }
          }

          const 行 = []
          for (const x of 命中) {
            if (x.类型 === '章节') {
              const c = x.c
              存.章节记账(c.chapter_id)
              行.push(`【章节 ${c.date}】${c.title}（情感 ${c.emotion}）`)
              if (c.summary) 行.push('  ' + c.summary)
              if (c.key_events.length) 行.push('  事件：' + c.key_events.join('；'))
              const 原话 = 存.章节原话(c.chapter_id)
              if (原话.length && 词) {
                const 中 = 原话.filter((m) => 匹配(m.text)).slice(0, 2)
                for (const m of 中) 行.push(`  [${m.role === 'user' ? '对方' : '你'}] ${裁(m.text, 300)}`)
              }
            } else if (x.类型 === '事实') {
              行.push(`【事实·${存.事实分类[x.f.category] || '其他'}】${x.f.key}：${x.f.value}`)
            } else {
              行.push(`【习惯·${存.习惯分类[x.h.category] || '其他'}】${x.h.pattern}`)
            }
          }
          return { ok: true, text: `找到 ${命中.length} 条：\n\n` + 行.join('\n') }
        } catch (e) {
          return { ok: false, text: '检索失败：' + String((e && e.message) || e) }
        }
      },
    })

    注册({
      name: 'qiyi_remember',
      description:
        '主动把小薇该记住的事写进长期记忆。用户明确说了「记一下」、或你判断某件事长期有用时用。' +
        '写事实用 kind=事实，写行为习惯用 kind=习惯。同名的不同内容会进待裁决冲突，不会直接覆盖。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: ['事实', '习惯'], description: '记的是事实还是习惯' },
          内容: { type: 'string', description: '事实填「键：值」，比如「喜欢的编辑器：Neovim」；习惯填完整的一句话' },
          类别: {
            type: 'string',
            description: '事实可用 identity/preference/relationship/goal/other；习惯可用 work_style/communication/routine/other',
          },
        },
        required: ['kind', '内容'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { ok: { type: 'boolean' }, text: { type: 'string' } },
        },
        render(_a, v) {
          return [{ type: 'text', text: String((v && v.text) || '').slice(0, 800) }]
        },
      },
      async execute(参数 = {}) {
        try {
          const 文 = String(参数.内容 || '').trim()
          if (!文) return { ok: false, text: '内容是空的' }
          const 类 = String(参数.类别 || 'other')

          if (参数.kind === '习惯') {
            const r = 存.记习惯({ pattern: 文, category: 类 })
            return {
              ok: true,
              text: r.kind === 'created' ? `记住了一个习惯：${文}` : `这个习惯又出现了一次（第 ${r.habit.occurrence_count} 次）：${文}`,
            }
          }

          const 冒 = 文.indexOf('：') >= 0 ? '：' : 文.indexOf(':') >= 0 ? ':' : null
          const 键 = 冒 ? 文.slice(0, 文.indexOf(冒)).trim() : 文.slice(0, 20)
          const 值 = 冒 ? 文.slice(文.indexOf(冒) + 1).trim() : 文
          const r = 存.记事实({ key: 键, value: 值, category: 类 })

          if (r.kind === 'created') return { ok: true, text: `记住了：${键} = ${值}` }
          if (r.kind === 'reinforced') return { ok: true, text: `这条事实又确认了一次：${键} = ${值}` }
          if (r.kind === 'conflict') {
            return {
              ok: true,
              text: `这条和已有的记录冲突，已经记进待裁决列表：\n旧：${r.old.value}\n新：${r.new_value}\n在「小薇」面板里裁决。`,
            }
          }
          return { ok: true, text: '已记录' }
        } catch (e) {
          return { ok: false, text: '记录失败：' + String((e && e.message) || e) }
        }
      },
    })

    注册({
      name: 'qiyi_status',
      description: '看小薇自己的状态：关系等级与亲密度、8 维人格当前权重、今天的心情精力、记忆总量、待裁决冲突。',
      parameters: { type: 'object', additionalProperties: false, properties: {} },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { ok: { type: 'boolean' }, text: { type: 'string' } },
        },
        render(_a, v) {
          return [{ type: 'text', text: String((v && v.text) || '').slice(0, 800) }]
        },
      },
      async execute() {
        try {
          const r = 存.关系状态()
          const s = 存.今日状态()
          const 统计 = 存.统计()
          const w = 存.人格权重()
          const 行 = [
            `关系：第 ${r.level} 级，亲密度 ${r.intimacy}，经验 ${r.exp}/${r.exp_to_next}，累计互动 ${r.total_interactions} 次`,
            `今天：心情 ${s.mood}，精力 ${s.energy}/100`,
            `记忆：${统计.episodes} 个章节、${统计.facts} 条事实、${统计.habits} 个习惯、${统计.fragments} 个碎片`,
          ]
          if (统计.pending_conflicts) 行.push(`待裁决冲突：${统计.pending_conflicts} 条`)
          行.push('', '人格权重：')
          for (const [dim, 定义] of Object.entries(存.人格维度)) {
            行.push(`  ${定义.label} ${(w[dim]?.value ?? 0).toFixed(2)}${w[dim]?.locked ? '（锁定）' : ''}`)
          }
          return { ok: true, text: 行.join('\n') }
        } catch (e) {
          return { ok: false, text: '状态读取失败：' + String((e && e.message) || e) }
        }
      },
    })

    注册({
      name: 'qiyi_todo',
      description:
        '小薇的陪伴待办：记下对方要做的事、看现在还有什么没做完、勾掉或删掉。' +
        '对方说「提醒我…」「记个事」时用 add；问「我还欠什么」时用 list。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { type: 'string', enum: ['add', 'list', 'done', 'undone', 'delete', 'clear'], description: '要做什么' },
          id: { type: 'string', description: 'done / undone / delete 时给待办 id' },
          内容: { type: 'string', description: 'add 时的待办内容' },
          提醒时间: { type: 'string', description: 'add 时可选的提醒时间，能被 Date 解析，例如 2026-11-16T09:00:00+08:00' },
          重复: { type: 'string', enum: ['none', 'daily', 'weekly'], description: 'add 时的重复规则，默认 none' },
        },
        required: ['action'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { ok: { type: 'boolean' }, text: { type: 'string' } },
        },
        render(_a, v) {
          return [{ type: 'text', text: String((v && v.text) || '').slice(0, 1000) }]
        },
      },
      async execute(参数 = {}) {
        try {
          const 动 = String(参数.action || 'list')

          if (动 === 'add') {
            const r = 存.加待办({
              content: 参数.内容,
              remind_at: 参数.提醒时间 || null,
              recurrence: 参数.重复 || 'none',
            })
            if (!r.成功) return { ok: false, text: r.原因 }
            const t = r.待办
            const 补 = t.remind_at ? '，会在 ' + String(t.remind_at).slice(0, 16).replace('T', ' ') + ' 提醒' : ''
            return { ok: true, text: `记下了：${t.content}${补}` }
          }

          if (动 === 'done' || 动 === 'undone') {
            const r = 存.改待办(String(参数.id || ''), 动 === 'done')
            if (!r.成功) return { ok: false, text: r.原因 }
            return { ok: true, text: (动 === 'done' ? '打勾了：' : '又放回未完成：') + r.待办.content }
          }

          if (动 === 'delete') {
            const 掉了 = 存.删待办(String(参数.id || ''))
            return { ok: 掉了, text: 掉了 ? '删掉了' : '没找到这条待办' }
          }

          if (动 === 'clear') {
            const r = 存.清已完成待办()
            return { ok: true, text: `清掉 ${r.清掉} 条已完成的，还剩 ${r.剩下} 条没做完` }
          }

          // list
          const 全部 = 存.列待办(true, 100)
          if (!全部.length) return { ok: true, text: '还没有待办。' }
          const 未完 = 全部.filter((t) => !t.completed)
          const 完 = 全部.filter((t) => t.completed)
          const 行 = []
          if (未完.length) {
            行.push('还没做完：')
            for (const t of 未完) {
              const 提 = t.remind_at ? `（${String(t.remind_at).slice(5, 16).replace('T', ' ')}）` : ''
              行.push(`- [${t.id}] ${t.content}${提}`)
            }
          } else 行.push('没做完的：一条都没有，干净。')
          if (完.length) {
            行.push('')
            行.push('已经做掉的：')
            for (const t of 完.slice(0, 10)) 行.push(`- [${t.id}] ${t.content}`)
          }
          return { ok: true, text: 行.join('\n') }
        } catch (e) {
          return { ok: false, text: '待办操作失败：' + String((e && e.message) || e) }
        }
      },
    })

    注册({
      name: 'qiyi_weather',
      description:
        '看天气，以及换城市。天气会用来做关怀提醒（带伞/加衣/防暑），也可以直接回答对方问的天气。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { type: 'string', enum: ['看', '刷新', '换城市'], description: '看=读缓存，刷新=立刻拉一次，换城市=改城市后重新拉' },
          城市: { type: 'string', description: '换城市时的城市名，例如「杭州」' },
          纬度: { type: 'number', description: '换城市时的纬度，不填会按内置城市表猜' },
          经度: { type: 'number', description: '换城市时的经度，不填会按内置城市表猜' },
        },
        required: ['action'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { ok: { type: 'boolean' }, text: { type: 'string' } },
        },
        render(_a, v) {
          return [{ type: 'text', text: String((v && v.text) || '').slice(0, 800) }]
        },
      },
      async execute(参数 = {}) {
        try {
          const 动 = String(参数.action || '看')
          if (动 === '换城市') {
            const 城 = String(参数.城市 || '').trim()
            if (!城) return { ok: false, text: '没给城市名' }
            const 内置 = 城市表[城]
            const lat = Number.isFinite(Number(参数.纬度)) ? Number(参数.纬度) : 内置?.lat
            const lon = Number.isFinite(Number(参数.经度)) ? Number(参数.经度) : 内置?.lon
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
              return { ok: false, text: `不知道「${城}」在哪，请同时给纬度和经度` }
            }
            存.存天气配置({ city: 城, lat, lon })
            const w = await 刷新天气(true)
            return { ok: !!w, text: w ? '换好了。' + 天气一句话(w) : '城市换了，但这次没拉到天气' }
          }

          const w = 动 === '刷新' ? await 刷新天气(true) : 存.天气缓存()
          if (!w) return { ok: false, text: '还没有天气数据，试试 action=刷新' }
          const 行 = [天气一句话(w)]
          const 关怀 = 天气关怀(w)
          for (const c of 关怀) 行.push('- ' + c)
          if (w.现) 行.push(`现在 ${Math.round(w.现.气温)}℃ ${w.现.名}`)
          行.push(`（缓存于 ${String(w.取到时间).slice(5, 16).replace('T', ' ')}）`)
          return { ok: true, text: 行.join('\n') }
        } catch (e) {
          return { ok: false, text: '天气读取失败：' + String((e && e.message) || e) }
        }
      },
    })

    记一笔('五个工具已挂：recall / remember / status / todo / weather')
  }

  // ── 4. 面板接口 ────────────────────────────────────
  function 回JSON(res, 值, 状态 = 200) {
    const 体 = JSON.stringify(值)
    res.writeHead(状态, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(体),
    })
    res.end(体)
  }

  async function 读体(req) {
    const 块 = []
    for await (const c of req) 块.push(c)
    const 文 = Buffer.concat(块).toString('utf8')
    if (!文) return {}
    try {
      return JSON.parse(文)
    } catch {
      return {}
    }
  }

  const 路 = '/dsh-qiyi'

  // <script src> 和 <img> 带不了 cookie，所以静态资源允许凭 query 令牌放行。
  // 令牌来自 webApp.getAdvertisedUrl()，只有本进程知道，外站拿不到。
  function 令牌对得上(req, 址) {
    try {
      const 该 = 服务.webApp?.getAdvertisedUrl?.()
      if (!该) return false
      const u = new URL(该)
      const 有 = 址.searchParams.get('t')
      return !!有 && 有 === (u.searchParams.get('t') || '')
    } catch {
      return false
    }
  }

  ctx.effect(() =>
    服务.webServer.register({
      kind: 'prefix',
      path: 路,
      handler: async (req, res) => {
        const 址 = new URL(req.url || '/', 'http://127.0.0.1')
        const 静态 = 址.pathname.startsWith(路 + '/body/')
        const 拒 = 服务.connection?.requestRejection?.(req)
        if (拒 !== undefined && !(静态 && 令牌对得上(req, 址))) {
          res.writeHead(拒)
          res.end(拒 === 401 ? 'unauthorized' : 'forbidden')
          return
        }
        const 径 = 址.pathname
        try {
          if (径 === 路 + '/overview') {
            const r = 存.关系状态()
            const s = 存.今日状态()
            const w = 存.人格权重()
            return 回JSON(res, {
              ok: true,
              统计: 存.统计(),
              关系: r,
              今日: s,
              人格: Object.fromEntries(
                Object.entries(存.人格维度).map(([k, d]) => [
                  k,
                  { label: d.label, value: w[k].value, baseline: w[k].baseline, locked: w[k].locked },
                ]),
              ),
              人设: 存.人设(),
              库: 存.库路径,
              档案: 看档案(取档案目录()),
            })
          }
          if (径 === 路 + '/episodes') {
            const 限 = Math.max(1, Math.min(500, Number(址.searchParams.get('limit')) || 100))
            return 回JSON(res, { ok: true, 章节: 存.全部章节(限) })
          }
          if (径 === 路 + '/episode') {
            const id = 址.searchParams.get('id') || ''
            const c = 存.章一章(id)
            if (!c) return 回JSON(res, { ok: false, 原因: '没有这个章节' }, 404)
            存.章节记账(id)
            return 回JSON(res, { ok: true, 章节: c, 原话: 存.章节原话(id) })
          }
          if (径 === 路 + '/facts') {
            return 回JSON(res, {
              ok: true,
              事实: 存.全部事实(),
              分类: 存.事实分类,
              冲突: 存.待裁决冲突(),
            })
          }
          if (径 === 路 + '/habits') {
            return 回JSON(res, { ok: true, 习惯: 存.全部习惯(), 分类: 存.习惯分类 })
          }
          if (径 === 路 + '/history') {
            return 回JSON(res, { ok: true, 历史: 存.人格历史(60), 碎片: 存.随机碎片(5) })
          }
          if (径 === 路 + '/persona' && req.method === 'POST') {
            const 体 = await 读体(req)
            存.存人设(体 || {})
            return 回JSON(res, { ok: true, 人设: 存.人设() })
          }
          if (径 === 路 + '/weight' && req.method === 'POST') {
            const 体 = await 读体(req)
            if (!存.人格维度[体.dim]) return 回JSON(res, { ok: false, 原因: '未知维度' }, 400)
            const 旧 = 存.人格权重()[体.dim].value
            const r = 存.写人格权重(体.dim, Number(体.value), 体.locked)
            存.记人格历史(体.dim, 旧, r.value, '[手动设置]', 存.交互次数())
            return 回JSON(res, { ok: true, 人格: 存.人格权重() })
          }
          if (径 === 路 + '/conflict' && req.method === 'POST') {
            const 体 = await 读体(req)
            if (体.动作 === '全部保留') {
              const 名单 = 存.待裁决冲突()
              for (const c of 名单) 存.裁决冲突(c.conflict_id, true)
              return 回JSON(res, { ok: true, 处理: 名单.length })
            }
            const 出 = 存.裁决冲突(String(体.conflict_id || ''), 体.采用 === '旧')
            return 回JSON(res, { ok: !!出, 事实: 出 })
          }
          if (径 === 路 + '/forget' && req.method === 'POST') {
            const 体 = await 读体(req)
            if (体.类型 === '章节') return 回JSON(res, { ok: 存.删章节(体.id) })
            if (体.类型 === '事实') return 回JSON(res, { ok: 存.删事实(体.id) })
            if (体.类型 === '习惯') return 回JSON(res, { ok: 存.删习惯(体.id) })
            return 回JSON(res, { ok: false, 原因: '类型不对' }, 400)
          }
          if (径 === 路 + '/hoard' && req.method === 'POST') {
            // 手动跑一次蒸馏，用于补历史：把当前会话尾巴喂一遍
            const 体 = await 读体(req)
            const session = 服务.sessions?.get?.(体.session_id)
            if (!session) return 回JSON(res, { ok: false, 原因: '会话没醒着' }, 400)
            await 蒸馏(session)
            return 回JSON(res, { ok: true, 统计: 存.统计() })
          }
          if (径 === 路 + '/timeline') {
            return 回JSON(res, { ok: true, ...造时间轴(存) })
          }
          if (径 === 路 + '/todo') {
            if (req.method === 'POST') {
              const 体 = await 读体(req)
              if (体.动作 === '加') {
                const r = 存.加待办({ content: 体.内容, remind_at: 体.提醒时间 || null, recurrence: 体.重复 || 'none' })
                return 回JSON(res, { ok: r.成功, 原因: r.原因, 待办: 存.列待办(true, 100) })
              }
              if (体.动作 === '勾') {
                存.改待办(String(体.id || ''), !!体.完成)
                return 回JSON(res, { ok: true, 待办: 存.列待办(true, 100) })
              }
              if (体.动作 === '删') {
                return 回JSON(res, { ok: 存.删待办(String(体.id || '')), 待办: 存.列待办(true, 100) })
              }
              if (体.动作 === '清') {
                存.清已完成待办()
                return 回JSON(res, { ok: true, 待办: 存.列待办(true, 100) })
              }
              return 回JSON(res, { ok: false, 原因: '未知动作' }, 400)
            }
            return 回JSON(res, { ok: true, 待办: 存.列待办(true, 100) })
          }
          if (径 === 路 + '/weather') {
            if (req.method === 'POST') {
              const 体 = await 读体(req)
              if (体.城市) {
                const 内置 = 城市表[String(体.城市).trim()]
                const lat = Number.isFinite(Number(体.纬度)) ? Number(体.纬度) : 内置?.lat
                const lon = Number.isFinite(Number(体.经度)) ? Number(体.经度) : 内置?.lon
                if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
                  return 回JSON(res, { ok: false, 原因: '不认识这个城市，请填经纬度' }, 400)
                }
                存.存天气配置({ city: String(体.城市).trim(), lat, lon })
              }
              const w = await 刷新天气(true)
              return 回JSON(res, {
                ok: !!w,
                原因: w ? undefined : '没拉到天气',
                天气: w,
                关怀: 天气关怀(w),
                配置: 存.天气配置(),
              })
            }
            const w = 存.天气缓存()
            return 回JSON(res, {
              ok: true,
              天气: w,
              关怀: w ? 天气关怀(w) : [],
              配置: 存.天气配置(),
              过期: w ? (Date.now() - new Date(w.取到时间).getTime()) / 60000 > 40 : true,
            })
          }
          if (径 === 路 + '/body/state') {
            return 回JSON(res, 造身态(存))
          }
          if (径.startsWith(路 + '/body/')) {
            // 静态资源：第一次请求用 query 带令牌绕过连接校验（<script>/<img> 带不了 cookie）
            const 裸 = 径.slice((路 + '/body').length) || '/'
            let 相对 = 裸
            try {
              相对 = decodeURIComponent(裸)
            } catch {}
            if (相对.includes('..') || 相对.includes('\0')) {
              return 回JSON(res, { ok: false, 原因: '路径不合法' }, 400)
            }
            // 客户端请求的是 /dsh-qiyi/body/lib/xxx，剥掉 /body 之后
            // 相对路径是 /lib/xxx，所以从插件根的 assets 目录下找
            const 全 = 解析路径(插件目录, 'assets', '.' + (相对.startsWith('/') ? 相对 : '/' + 相对))
            const 内 = 全.startsWith(解析路径(插件目录, 'assets') + (process.platform === 'win32' ? '\\' : '/'))
            if (!内) {
              return 回JSON(res, { ok: false, 原因: '路径越界' }, 400)
            }
            try {
              const 信息 = await stat(全)
              if (!信息.isFile()) return 回JSON(res, { ok: false, 原因: '不是文件' }, 404)
              const 类型 = MIME[extname(全).toLowerCase()] || 'application/octet-stream'
              res.writeHead(200, {
                'content-type': 类型,
                'content-length': 信息.size,
                'cache-control': 'public, max-age=86400',
              })
              const 流 = await readFile(全)
              res.end(流)
              return
            } catch (e) {
              return 回JSON(res, { ok: false, 原因: '没找到 ' + 相对 }, 404)
            }
          }
          if (径 === 路 + '/body/settings' && req.method === 'POST') {
            const 体 = await 读体(req)
            let 旧 = {}
            try {
              旧 = JSON.parse(存.读meta('body_settings') || '{}')
            } catch {}
            const 新 = { ...旧 }
            if (typeof 体.开 === 'boolean') 新.开 = 体.开
            if (Number.isFinite(Number(体.大小))) 新.大小 = Math.max(0.5, Math.min(2, Number(体.大小)))
            if (Number.isFinite(Number(体.透明度))) 新.透明度 = Math.max(0.15, Math.min(1, Number(体.透明度)))
            if (typeof 体.位置 === 'string') 新.位置 = 体.位置
            存.写meta('body_settings', JSON.stringify(新))
            return 回JSON(res, { ok: true, 形象: 新 })
          }
          if (径 === 路 + '/care') {
            return 回JSON(res, { ok: true, 关怀: 造关怀(存) })
          }
          if (径 === 路 + '/graph') {
            return 回JSON(res, { ok: true, ...造图(存) })
          }
          if (径 === 路 + '/archive') {            if (req.method === 'POST') {
              const 体 = await 读体(req)
              // 改目录 / 手动导出 两种动作
              if (typeof 体.目录 === 'string') 设档案目录(体.目录)
              if (体.动作 === '导出' || typeof 体.目录 === 'string') {
                const 目录 = 取档案目录()
                const 出 = 导出档案(存, 目录)
                return 回JSON(res, { ok: !出.失败, 原因: 出.失败 || undefined, 写: 出.写, 档案: 看档案(目录) })
              }
              return 回JSON(res, { ok: true, 档案: 看档案(取档案目录()) })
            }
            return 回JSON(res, { ok: true, 档案: 看档案(取档案目录()) })
          }
          回JSON(res, { ok: false, 原因: '未知路径 ' + 径 }, 404)
        } catch (e) {
          回JSON(res, { ok: false, 原因: String((e && e.message) || e) }, 500)
        }
      },
    }),
  )

  // 卸载时收尾
  ctx.effect(() => () => {
    存.关闭库()
  })

  记一笔('已挂载：' + 存.库路径)
}
