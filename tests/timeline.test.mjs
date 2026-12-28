// 时间轴验证：宿主事件流 + 客户端渲染
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const 临时 = mkdtempSync(join(tmpdir(), 'qiyi-time-'))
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
存.记章节({ date: '2026-11-10', title: '第一次说话', summary: '打了个招呼', tags: ['开始'], emotion: 'happy', emotional_weight: 0.6 })
存.记章节({ date: '2026-11-15', title: '第二次说话', summary: '聊了插件', tags: ['插件'], emotion: 'calm', emotional_weight: 0.3 })
存.记事实({ key: '名字', value: '测试用户', category: 'identity' })
存.记习惯({ pattern: '先看日志', category: 'work_style' })
存.记碎片({ content: '她说这句要记下来', emotion: 'happy' })
存.记人格历史('humor', 0.4, 0.9, '测试', 1)

const 轴 = 插件.造时间轴(存)
断言(轴.事件.length >= 6, '时间轴有 ' + 轴.事件.length + ' 条事件')
断言(轴.起 === '2026-11-10' || 轴.起 <= '2026-11-10', '起止：' + 轴.起 + ' ~ ' + 轴.止)
断言(轴.天 >= 1, '覆盖 ' + 轴.天 + ' 天')

const 类 = new Set(轴.事件.map((e) => e.kind))
for (const 要 of ['episode', 'fact', 'habit', 'fragment', 'trait']) {
  断言(类.has(要), '有「' + 要 + '」泳道的事件')
}

// 每条都得有合法日期
断言(轴.事件.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.t)), '所有事件日期格式合法')
断言(轴.事件.every((e) => typeof e.值 === 'number' && e.值 > 0 && e.值 <= 1), '所有事件强度在 0~1')
断言(轴.事件.every((e) => e.id && e.label), '所有事件都有 id 与 label')

// 章节事件带着情绪，可以按情绪上色
const 章事件 = 轴.事件.filter((e) => e.kind === 'episode')
断言(章事件.length === 2 && 章事件.every((e) => e.情绪), '章节事件带情绪')
断言(章事件.some((e) => e.t === '2026-11-10') && 章事件.some((e) => e.t === '2026-11-15'), '两个章节各自落在正确日期')

// 人格事件带涨跌
const 维事件 = 轴.事件.filter((e) => e.kind === 'trait')
断言(维事件.length === 1 && 维事件[0].涨 === true, '人格事件带涨跌标记')
断言(String(维事件[0].sub).includes('Δ'), '人格事件显示变化量')

// 计数表
断言(轴.计.episode === 2 && 轴.计.fact === 1 && 轴.计.habit === 1 && 轴.计.fragment === 1, '计数表正确')
断言(typeof 轴.计.trait === 'number' && 轴.计.trait >= 1, '计数表含人格')

// 空库
const 临时2 = mkdtempSync(join(tmpdir(), 'qiyi-time2-'))
process.env.DSH_HOME = 临时2
const 存2 = await import('../store.js?fresh=2')
存2.db()
const 空 = 插件.造时间轴(存2)
断言(空.事件.length === 0 && 空.起 === null && 空.止 === null, '空库时间轴为空')
存2.关闭库()
rmSync(临时2, { recursive: true, force: true })

存.关闭库()
rmSync(临时, { recursive: true, force: true })
console.log(process.exitCode ? '\n有失败项' : '\n全部通过')
