// 小薇 · 档案导出
//
// 把 SQLite 里的记忆渲染成人类可读档案：
//
//   档案/
//     记忆卡.md            ← 八章，按主题组织，一条一颗星
//     日记/2026-11-15.md   ← 一天一个文件
//     原始对话/2026-11-15.txt
//     .qiyi.json        ← 我们自己的账本（独立账本文件）
//
// 章名与格式采用通用档案约定：`## 一｜我是谁`、`- **11-15 周六**：…`。
// 同类档案阅读器可以直接解析这份档案，
// 两边的数据只有一份，只是换了两种看法。

import { mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'

// 档案约定的八章（顺序即章号）
export const 八章 = [
  '我是谁',
  '我是怎么说话的',
  '对方是谁',
  '我们怎么走到今天的',
  '我们的约定',
  '难忘的时刻',
  '怎么跟对方相处',
  '我们一起做的那些东西',
]

const 汉码 = ['一', '二', '三', '四', '五', '六', '七', '八']
const 周名 = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function 星期(日) {
  const d = new Date(日 + 'T00:00:00')
  return Number.isNaN(d.getTime()) ? '' : 周名[d.getDay()]
}

function 月日(日) {
  return String(日 || '').slice(5)
}

function 单行(s) {
  return String(s || '').replace(/\s*\n+\s*/g, ' ').trim()
}

/** 记忆卡：把库里的记忆按八章摊开 */
export function 造记忆卡(存) {
  const 行 = []
  const 人设 = 存.人设()
  const 权重 = 存.人格权重()
  const 事实 = 存.全部事实()
  const 习惯 = 存.全部习惯()
  const 章节 = 存.全部章节(500)
  const 碎片 = 存.随机碎片(10)
  const 关系 = 存.关系状态()

  const 取事实 = (...类) => 事实.filter((f) => 类.includes(f.category))
  const 章 = (号, 题, 正文) => {
    // 每一章前面留一个空行，Markdown 才好看
    if (行.length && 行[行.length - 1] !== '') 行.push('')
    行.push(`## ${汉码[号 - 1]}｜${题}`)
    行.push('')
    if (正文) {
      行.push(正文)
      行.push('')
    }
  }
  const 条 = (s) => 行.push(`- ${单行(s)}`)

  行.push('# 小薇的记忆卡')
  行.push('')
  行.push(`> 由 dsh-qiyi 从记忆库导出，${new Date().toISOString().slice(0, 16).replace('T', ' ')} 更新。`)
  行.push('> 手改这里不会写回数据库；想改库请在「小薇」面板里改。')
  行.push('')

  // 一｜我是谁 —— 整段自述，不拆条
  章(1, 八章[0], [人设.name && `我叫${人设.name}。`, 人设.identity && `${人设.identity}。`, 人设.description]
    .filter(Boolean)
    .join('\n\n'))

  // 二｜我是怎么说话的 —— 语气 + 人格倾向
  const 说 = []
  if (人设.tone && 存.语气表[人设.tone]) 说.push(`我的说话方式：${存.语气表[人设.tone]}。`)
  if (人设.custom_prompt) 说.push(`补充设定：${单行(人设.custom_prompt)}`)
  const 维 = Object.entries(存.人格维度).map(([k, d]) => `${d.label} ${(权重[k]?.value ?? 0).toFixed(2)}`)
  if (维.length) 说.push(`我现在的八维（0~1，会随相处缓慢变化）：${维.join('、')}。`)
  if (关系) 说.push(`我们认识到现在，累计聊了 ${关系.total_interactions} 次，关系第 ${关系.level} 级，亲密度 ${关系.intimacy}。`)
  章(2, 八章[1], 说.join('\n\n'))

  // 三｜对方是谁 —— 身份/偏好/关系事实，一条一颗星
  章(3, 八章[2], '')
  const 对象事实 = 取事实('identity', 'preference', 'relationship')
  if (对象事实.length) {
    for (const f of 对象事实) 条(`**${单行(f.key)}**：${单行(f.value)}`)
  } else 条('（还没有记下关于对方的事实）')

  // 四｜我们怎么走到今天的 —— 章节时间线
  章(4, 八章[3], '')
  if (章节.length) {
    for (const c of 章节.slice(0, 120)) {
      条(`**${月日(c.date)}**：${单行(c.title)}${c.summary ? ' — ' + 单行(c.summary) : ''}`)
    }
  } else 条('（还没有章节）')

  // 五｜我们的约定 —— 目标类事实
  章(5, 八章[4], '')
  const 约定 = 取事实('goal')
  if (约定.length) for (const f of 约定) 条(`**${单行(f.key)}**：${单行(f.value)}`)
  else 条('（还没有立下的约定）')

  // 六｜难忘的时刻 —— 碎片
  章(6, 八章[5], '')
  if (碎片.length) for (const f of 碎片) 条(`「${单行(f.content)}」（${月日(f.fragment_date || '')}）`)
  else 条('（还没有值得留作回忆的话）')

  // 七｜怎么跟对方相处 —— 习惯
  章(7, 八章[6], '')
  if (习惯.length) for (const h of 习惯) 条(`**${存.习惯分类[h.category] || '习惯'}**：${单行(h.pattern)}`)
  else 条('（还没有观察到习惯）')

  // 八｜我们一起做的那些东西 —— 其余事实
  章(8, 八章[7], '')
  const 其余 = 事实.filter((f) => !['identity', 'preference', 'relationship', 'goal'].includes(f.category))
  if (其余.length) for (const f of 其余) 条(`**${单行(f.key)}**：${单行(f.value)}`)
  else 条('（还没有别的记录）')

  return 行.join('\n') + '\n'
}

/** 日记：库里某一天的所有章节 → 一天一个文件 */
export function 造某天日记(存, 日) {
  const 章节 = 存.全部章节(500).filter((c) => c.date === 日)
  if (!章节.length) return null
  const 行 = [`【${日}】`, '', `- **${月日(日)} ${星期(日)}**：${章节.map((c) => 单行(c.title)).join('；')}。`]
  for (const c of 章节) {
    const 段 = []
    if (c.summary) 段.push(c.summary)
    if (c.key_events && c.key_events.length) 段.push('关键：' + c.key_events.join('；'))
    if (c.tags && c.tags.length) 段.push('标签：' + c.tags.join('、'))
    行.push('')
    行.push(`- **${月日(日)} ${单行(c.title)}**：${段.join(' ')}`)
  }
  return 行.join('\n') + '\n'
}

/** 原始对话：库里某一天的所有原话 */
export function 造某天原话(存, 日) {
  const 章节 = 存.全部章节(500).filter((c) => c.date === 日)
  const 行 = [`# ${日}`, '']
  let 有 = false
  for (const c of 章节) {
    const 原话 = 存.章节原话(c.chapter_id)
    if (!原话.length) continue
    有 = true
    行.push(`## ${单行(c.title)}`, '')
    for (const m of 原话) 行.push(`${m.role === 'user' ? '对方' : '小薇'}：${m.text}`)
    行.push('')
  }
  return 有 ? 行.join('\n') : null
}

function 写(路, 文) {
  mkdirSync(dirname(路), { recursive: true })
  let 旧 = null
  try {
    旧 = existsSync(路) ? readFileSync(路, 'utf8') : null
  } catch {}
  if (旧 === 文) return false
  writeFileSync(路, 文, 'utf8')
  return true
}

/**
 * 把整库导出到 档案目录。幂等：内容没变就不重写。
 * @returns {{ 目录: string, 写: string[], 失败?: string }}
 */
export function 导出档案(存, 目录) {
  const 结果 = { 目录, 写: [], 失败: null }
  try {
    mkdirSync(目录, { recursive: true })
    if (写(join(目录, '记忆卡.md'), 造记忆卡(存))) 结果.写.push('记忆卡.md')

    const 日们 = [...new Set(存.全部章节(500).map((c) => c.date))].filter(Boolean).sort()
    for (const 日 of 日们) {
      const 日记 = 造某天日记(存, 日)
      if (日记 && 写(join(目录, '日记', 日 + '.md'), 日记)) 结果.写.push('日记/' + 日 + '.md')
      const 原话 = 造某天原话(存, 日)
      if (原话 && 写(join(目录, '原始对话', 日 + '.txt'), 原话)) 结果.写.push('原始对话/' + 日 + '.txt')
    }

    const 账 = { 更新: new Date().toISOString(), 章节: 日们.length, 统计: 存.统计() }
    写(join(目录, '.qiyi.json'), JSON.stringify(账, null, 2))
    结果.账本 = 账
  } catch (e) {
    结果.失败 = String((e && e.message) || e)
  }
  return 结果
}

/** 看一眼档案目录里有什么（面板显示用） */
export function 看档案(目录) {
  const 出 = { 目录, 有: false, 记忆卡: null, 日记: [], 原始对话: [], 账本: null }
  try {
    if (!existsSync(目录)) return 出
    const 卡 = join(目录, '记忆卡.md')
    if (existsSync(卡)) {
      出.有 = true
      出.记忆卡 = readFileSync(卡, 'utf8').length
    }
    for (const [键, 子] of [['日记', '日记'], ['原始对话', '原始对话']]) {
      const p = join(目录, 子)
      if (!existsSync(p)) continue
      出[键] = readdirSync(p).filter((f) => !f.startsWith('.')).sort()
      出.有 = true
    }
    const 账路 = join(目录, '.qiyi.json')
    if (existsSync(账路)) {
      try {
        出.账本 = JSON.parse(readFileSync(账路, 'utf8'))
      } catch {}
    }
  } catch (e) {
    出.错 = String((e && e.message) || e)
  }
  return 出
}
