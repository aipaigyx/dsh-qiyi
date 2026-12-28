// 星图验证：宿主图数据 + 客户端渲染结构
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const 临时 = mkdtempSync(join(tmpdir(), 'qiyi-graph-'))
process.env.DSH_HOME = 临时

const 存 = await import('../store.js')
const 插件 = await import('../index.js')

const 断言 = (条件, 名) => {
  if (!条件) {
    console.error('✗ ' + 名)
    process.exitCode = 1
  } else console.log('✓ ' + 名)
}

存.db()
存.记事实({ key: '名字', value: '测试用户', category: 'identity', source_episode: '第一次说话' })
存.记事实({ key: '编辑器', value: 'Neovim', category: 'preference', source_episode: '第一次说话' })
存.记事实({ key: '作息', value: '夜里写代码', category: 'preference' })
存.记事实({ key: '目标', value: '做插件', category: 'goal' })
存.记习惯({ pattern: '先看日志', category: 'work_style', source_episode: '第一次说话' })
存.记章节({ date: '2026-11-15', title: '第一次说话', summary: '打了个招呼', tags: ['开始', '插件'], emotion: 'happy', emotional_weight: 0.6 })
存.记章节({ date: '2026-11-16', title: '第二次说话', summary: '聊了插件', tags: ['插件'], emotion: 'calm', emotional_weight: 0.3 })
存.记章节({ date: '2026-11-17', title: '第三次说话', summary: '又聊了插件', tags: ['插件'], emotion: 'happy', emotional_weight: 0.5 })
存.记碎片({ content: '她说这句要记下来', emotion: 'happy' })
存.记碎片({ content: '还有这句也要', emotion: 'calm' })

const 图 = 插件.造图(存)
断言(Array.isArray(图.节点) && 图.节点.length > 10, '图有 ' + 图.节点.length + ' 个节点')
断言(Array.isArray(图.连线) && 图.连线.length > 5, '图有 ' + 图.连线.length + ' 根线')
断言(图.节点.filter((n) => n.kind === 'self').length === 1, '只有一颗「我」')
断言(图.节点.filter((n) => n.kind === 'dim').length === 8, '八个人格维度')
断言(图.节点.filter((n) => n.kind === 'episode').length === 3, '三个章节')
断言(图.节点.filter((n) => n.kind === 'fact').length === 4, '四条事实')
断言(图.节点.filter((n) => n.kind === 'habit').length === 1, '一个习惯')
断言(图.节点.filter((n) => n.kind === 'fragment').length === 2, '两条碎片')

// 线的种类
const 种 = new Set(图.连线.map((l) => l.种))
for (const 要 of ['trait', 'tag', 'time', 'born', 'kind', 'chain']) {
  断言(种.has(要), '有「' + 要 + '」这一类的线')
}

// 来源连线：一章被两条事实 + 一条习惯认领
const 出生线 = 图.连线.filter((l) => l.种 === 'born')
断言(出生线.length === 3, '三条来源连线（事实2+习惯1）')

// 所有线的两端都必须是存在的节点
const id集 = new Set(图.节点.map((n) => n.id))
断言(图.连线.every((l) => id集.has(l.a) && id集.has(l.b)), '所有连线两端都存在')
断言(new Set(图.节点.map((n) => n.id)).size === 图.节点.length, '节点 id 不重复')

// 节点字段
const 一章 = 图.节点.find((n) => n.kind === 'episode' && n.label === '第一次说话')
断言(!!一章 && 一章.date === '2026-11-15' && 一章.emotion === 'happy', '章节节点带标题/日期/情绪')
断言(一章.值 > 0 && 一章.值 <= 1, '章节节点有 0~1 的强度')

const 一维 = 图.节点.find((n) => n.kind === 'dim')
断言(一维.label === '温暖度' && typeof 一维.值 === 'number', '人格维度节点带标签与权重')

// 空库也能出图（只有我和八维）
const 临时2 = mkdtempSync(join(tmpdir(), 'qiyi-graph2-'))
process.env.DSH_HOME = 临时2
const 存2 = await import('../store.js?fresh=2')
存2.db()
const 空图 = 插件.造图(存2)
断言(空图.节点.length === 9, '空库只有「我」+8 维 = 9 个节点')
断言(空图.连线.length === 8, '空库只有 8 根人格连线')
存2.关闭库()
rmSync(临时2, { recursive: true, force: true })

存.关闭库()
rmSync(临时, { recursive: true, force: true })
console.log(process.exitCode ? '\n有失败项' : '\n全部通过')
