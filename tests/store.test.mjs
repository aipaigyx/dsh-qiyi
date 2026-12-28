// 本地自测：不碰真库，用临时 DSH_HOME 跑一遍存储层
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const 临时 = mkdtempSync(join(tmpdir(), 'qiyi-test-'))
process.env.DSH_HOME = 临时

const 存 = await import('../store.js')

const 断言 = (条件, 名) => {
  if (!条件) {
    console.error('✗ ' + 名)
    process.exitCode = 1
  } else {
    console.log('✓ ' + 名)
  }
}

存.db()
断言(存.库路径.startsWith(临时), '库建在临时目录')

// 章节
const c1 = 存.记章节({ date: '2026-11-15', title: '第一次说话', summary: '她打了个招呼', tags: ['开始'], emotion: 'happy', key_events: ['打招呼'], message_count: 2, raw_conversation: [{ role: 'user', text: '你好' }, { role: 'assistant', text: '你好呀' }] })
断言(c1.chapter_id && c1.title === '第一次说话', '章节写入')
断言(存.最近章节(5).length === 1, '最近章节')
断言(存.章节原话(c1.chapter_id).length === 2, '原话存取')
存.章节记账(c1.chapter_id)
断言(存.章一章(c1.chapter_id).access_count === 1, '访问计数')

// 事实：新建 → 强化 → 冲突 → 裁决
const f1 = 存.记事实({ key: '喜欢的编辑器', value: 'Neovim', category: 'preference' })
断言(f1.kind === 'created' && f1.fact.id === 'fact_0001', '事实新建并编号')
const f2 = 存.记事实({ key: '喜欢的编辑器', value: 'neovim' })
断言(f2.kind === 'reinforced' && f2.fact.occurrence_count === 2, '同值归一化后强化')
const f3 = 存.记事实({ key: '喜欢的编辑器', value: 'VS Code' })
断言(f3.kind === 'conflict', '不同值产生冲突')
断言(存.待裁决冲突().length === 1, '冲突进待裁决')
断言(存.有未决冲突(f1.fact.id), '未决冲突可查')
const 裁 = 存.裁决冲突(存.待裁决冲突()[0].conflict_id, false)
断言(裁.value === 'VS Code', '裁决采用新值')
断言(存.待裁决冲突().length === 0, '裁决后清空')
断言(裁.value_history.length === 1, '值历史留痕')
const f4 = 存.记事实({ key: '住在哪', value: '上海', category: 'identity' })
断言(f4.fact.id === 'fact_0002', '第二条事实编号递增')

// 习惯
const h1 = 存.记习惯({ pattern: '习惯先看日志再改代码', category: 'work_style' })
断言(h1.kind === 'created' && h1.habit.id === 'habit_0001', '习惯新建')
const h2 = 存.记习惯({ pattern: '习惯先看日志再改代码' })
断言(h2.kind === 'reinforced' && h2.habit.occurrence_count === 2, '习惯强化')

// 碎片 / 关系 / 今日
存.记碎片({ content: '她说今天有点累', emotion: 'tired' })
断言(存.随机碎片(3).length === 1, '碎片')
const r0 = 存.关系状态()
断言(r0.level === 1 && r0.exp === 0, '关系初始行')
const r1 = 存.加经验(3, 3)
断言(r1.exp === 3 * 2 + 3 * 5 + 3 && r1.level === 1, '经验累加')
const r2 = 存.加经验(20, 20)
断言(r2.level >= 2 && r2.intimacy >= 10, '升级并加亲密度')
const s = 存.改今日状态({ mood: 'happy', energy: 55 })
断言(s.mood === 'happy' && s.energy === 55, '今日状态')

// 人格
const w = 存.人格权重()
断言(Object.keys(w).length === 8, '八维权重')
断言(w.warmth.locked === true, 'warmth 默认锁定')
存.写人格权重('humor', 0.9)
断言(存.人格权重().humor.value === 0.9, '手动写权重')
存.写人格权重('humor', 2)
断言(存.人格权重().humor.value === 1, '权重上限钳制')
存.记人格历史('humor', 0.4, 0.9, '测试', 1)
断言(存.人格历史(5).length === 1, '人格历史')
断言(存.加交互次数() === 1 && 存.交互次数() === 1, '交互计数')

// 人设
断言(存.人设().name === '小薇', '默认人设')
存.存人设({ name: '小薇', tone: 'playful' })
断言(存.人设().tone === 'playful', '人设保存')

// 水位 / 统计
存.记蒸馏水位('s1', 10)
存.记蒸馏水位('s1', 20)
断言(存.蒸馏水位('s1').up_to_seq === 20 && 存.蒸馏水位('s1').turns === 2, '水位覆盖并累计')
const 统计 = 存.统计()
断言(统计.episodes === 1 && 统计.facts === 2 && 统计.habits === 1 && 统计.fragments === 1, '统计汇总')

// 删除
断言(存.删事实(f4.fact.id) === true, '删事实')
断言(存.删习惯(h1.habit.id) === true, '删习惯')
断言(存.删章节(c1.chapter_id) === true, '删章节')
断言(存.最近章节(5).length === 0, '删后为空')

存.关闭库()
rmSync(临时, { recursive: true, force: true })
console.log(process.exitCode ? '\n有失败项' : '\n全部通过')
