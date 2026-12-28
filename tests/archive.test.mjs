// 档案导出测试：导出的记忆卡 / 日记 / 原始对话格式正确、可读
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const 临时 = mkdtempSync(join(tmpdir(), 'qiyi-archive-'))
process.env.DSH_HOME = 临时

const 存 = await import('../store.js')
const 档 = await import('../archive.js')

const 断言 = (条件, 名) => {
  if (!条件) {
    console.error('✗ ' + 名)
    process.exitCode = 1
  } else console.log('✓ ' + 名)
}

存.db()

// 造点数据
存.存人设({ name: '小薇', identity: 'AI 陪伴助手' })
存.记事实({ key: '名字', value: '测试用户', category: 'identity' })
存.记事实({ key: '喜欢的编辑器', value: 'Neovim', category: 'preference' })
存.记事实({ key: '改造目标', value: '把旧实现改造成插件', category: 'goal' })
存.记事实({ key: '小薇插件位置', value: '插件目录', category: 'other' })
存.记习惯({ pattern: '交代需求前先让我复述一遍理解', category: 'communication' })
存.记章节({
  date: '2026-11-15',
  title: '重做小薇面板',
  summary: '重做了记忆面板，统一成新的视觉风格',
  tags: ['界面', '重构'],
  emotion: 'happy',
  key_events: ['换成深空渐变', '加了雷达图'],
  message_count: 4,
  raw_conversation: [
    { role: 'user', text: '界面有点不好看' },
    { role: 'assistant', text: '我照新风格重做一遍' },
  ],
})
存.记碎片({ content: '她说这句要记下来', emotion: 'happy' })

const 目录 = join(临时, '档案')
const 出 = 档.导出档案(存, 目录)
断言(!出.失败, '导出没有报错：' + (出.失败 || ''))
断言(existsSync(join(目录, '记忆卡.md')), '写了 记忆卡.md')
断言(existsSync(join(目录, '日记', '2026-11-15.md')), '写了 日记/2026-11-15.md')
断言(existsSync(join(目录, '原始对话', '2026-11-15.txt')), '写了 原始对话/2026-11-15.txt')
断言(existsSync(join(目录, '.qiyi.json')), '写了账本 .qiyi.json')

const 卡 = readFileSync(join(目录, '记忆卡.md'), 'utf8')
for (const 章 of ['## 一｜我是谁', '## 二｜我是怎么说话的', '## 三｜对方是谁',
  '## 四｜我们怎么走到今天的', '## 五｜我们的约定', '## 六｜难忘的时刻',
  '## 七｜怎么跟对方相处', '## 八｜我们一起做的那些东西']) {
  断言(卡.includes(章), '记忆卡有「' + 章 + '」')
}
断言(卡.includes('小薇'), '第一章写了名字')
断言(卡.includes('Neovim'), '第三章写了偏好事实')
断言(卡.includes('把旧实现改造成插件'), '第五章写了目标')
断言(卡.includes('交代需求前先让我复述'), '第七章写了习惯')
断言(卡.includes('她说这句要记下来'), '第六章写了碎片')

const 日记 = readFileSync(join(目录, '日记', '2026-11-15.md'), 'utf8')
断言(日记.includes('【2026-11-15】'), '日记有日期头')
断言(/- \*\*11-15 周[一二三四五六日]\*\*/.test(日记), '日记有「- **11-15 周X**：」条目')

const 原话 = readFileSync(join(目录, '原始对话', '2026-11-15.txt'), 'utf8')
断言(原话.includes('对方：界面有点不好看'), '原始对话留了对方原话')
断言(原话.includes('小薇：我照新风格重做一遍'), '原始对话留了我的原话')

// 幂等：内容不变时第二次不写
const 二 = 档.导出档案(存, 目录)
断言(二.写.length === 0, '幂等：内容没变就不重写')

// 手改记忆卡不回写库：导出目录只读不碰库
断言(存.全部事实().some((f) => f.value === '测试用户'), '导出过程不改数据库')

存.关闭库()
rmSync(临时, { recursive: true, force: true })
console.log(process.exitCode ? '\n有失败项' : '\n全部通过')
