// 陪伴系统测试：待办 / 提醒 / 天气关怀 / 主动关怀
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const 临时 = mkdtempSync(join(tmpdir(), 'qiyi-care-'))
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

// ── 待办 CRUD ──
const 甲 = 存.加待办({ content: '  明天交周报  ' })
断言(甲.成功 && 甲.待办.content === '明天交周报', '加待办（去首尾空格）')
断言(甲.待办.id.startsWith('task_'), '待办 id 有前缀')
断言(甲.待办.completed === false && 甲.待办.recurrence === 'none', '新待办未完成')

const 乙 = 存.加待办({ content: '喝水', remind_at: '2030-01-01T09:00:00+08:00', recurrence: 'daily' })
断言(乙.成功 && 乙.待办.remind_at && 乙.待办.recurrence === 'daily', '加带提醒与重复的待办')
断言(!存.加待办({ content: '' }).成功, '空内容被拒')
断言(!存.加待办({ content: 'x', recurrence: '每秒钟' }).成功, '非法重复规则被拒')
断言(!存.加待办({ content: 'x', remind_at: '不是时间' }).成功, '非法时间被拒')

断言(存.列待办(false).length === 2, '未完成有 2 条')
断言(存.列待办(true).length === 2, '全部有 2 条')

const 勾 = 存.改待办(甲.待办.id, true)
断言(勾.成功 && 勾.待办.completed === true && 勾.待办.completed_at, '勾掉并记时间')
断言(存.列待办(false).length === 1, '未完成剩 1 条')
断言(存.改待办(甲.待办.id, false).待办.completed === false, '可以撤回')
断言(!存.改待办('不存在', true).成功, '改不存在的不报成功')

// ── 到期提醒 ──
const 过 = new Date(Date.now() - 3600_000).toISOString()
const 丙 = 存.加待办({ content: '该吃药了', remind_at: 过 })
const 丁 = 存.加待办({ content: '每日站会', remind_at: 过, recurrence: 'daily' })
const 到期 = 存.到期提醒()
断言(到期.length === 2, '挑出 2 条到期的')
断言(到期.some((t) => t.content === '该吃药了'), '一次性待办到期')
断言(存.到期提醒().length === 0, '同一条不会重复提醒')
const 丁新 = 存.取待办(丁.待办.id)
断言(new Date(丁新.remind_at) > new Date(), '每日重复推到下一次（未来）')
断言(丁新.completed === false, '重复任务不会被标完成')

// ── 清已完成 ──
存.改待办(甲.待办.id, true)
const 清 = 存.清已完成待办()
断言(清.清掉 >= 1 && 清.剩下 === 3, '清掉已完成的，剩下 3 条')

// ── 天气 ──
const 假天气 = {
  取到时间: new Date().toISOString(),
  city: '上海',
  现: { 气温: 15, 代码: 61, 名: '小雨' },
  今: { 日: '2026-11-15', 代码: 61, 名: '小雨', 最高: 18, 最低: 12, 降水: 80 },
  明: { 日: '2026-11-16', 代码: 0, 名: '晴', 最高: 16, 最低: 9, 降水: 10 },
}
断言(插件.天气一句话(假天气).includes('上海'), '天气一句话带城市')
断言(插件.天气一句话(假天气).includes('小雨'), '天气一句话带天气名')
断言(插件.天气一句话(null) === '', '没天气时返回空串')

const 雨关怀 = 插件.天气关怀(假天气)
断言(雨关怀.some((s) => s.includes('带伞')), '下雨提醒带伞')

断言(插件.天气关怀({ ...假天气, 今: { ...假天气.今, 代码: 95, 名: '雷阵雨', 降水: 90 } })
  .some((s) => s.includes('雷')), '雷雨提醒别在外待')
断言(插件.天气关怀({ ...假天气, 今: { ...假天气.今, 代码: 0, 名: '晴', 最高: 36, 降水: 0 } })
  .some((s) => s.includes('热')), '高温提醒防暑')
断言(插件.天气关怀({ ...假天气, 今: { ...假天气.今, 代码: 0, 名: '晴', 最低: 1, 降水: 0 } })
  .some((s) => s.includes('冷')), '低温提醒加衣')
断言(插件.天气关怀({ ...假天气, 今: { ...假天气.今, 代码: 0, 名: '晴', 最高: 24, 最低: 9, 降水: 0 } })
  .some((s) => s.includes('温差')), '温差大提醒')
断言(插件.天气关怀({ ...假天气, 今: { ...假天气.今, 代码: 0, 名: '晴', 最高: 22, 最低: 15, 降水: 0 }, 明: null }).length === 0, '好天气不多嘴')
断言(插件.天气关怀({ ...假天气, 今: { ...假天气.今, 代码: 0, 名: '晴', 最高: 22, 降水: 0 }, 明: { 代码: 61, 名: '小雨', 最高: 20, 最低: 14 } })
  .some((s) => s.includes('明天')), '明天有雨提前说')

// 天气配置
断言(存.天气配置().city === '上海', '默认城市上海')
存.存天气配置({ city: '杭州', lat: 30.27, lon: 120.15 })
断言(存.天气配置().city === '杭州', '能改城市')
断言(存.天气配置().lat === 30.27, '能改纬度')
存.存天气配置({ city: '上海', lat: 31.23, lon: 121.47 })

// ── 主动关怀 ──
const 现在 = new Date('2026-11-15T20:00:00+08:00')

// 刚聊完 + 无待办 + 无天气 → 不该多嘴
const 干净 = 存.加经验(1, 1)
const 无话 = 插件.造关怀(存, 现在)
断言(无话.length === 0, '刚聊完又没有该提醒的事，就不主动开口')

// 隔很久没聊
存.db().prepare("UPDATE companion_relationship SET updated_at = ? WHERE id = 1")
  .run(new Date(现在.getTime() - 30 * 3600_000).toISOString())
const 久别 = 插件.造关怀(存, 现在)
断言(久别.some((s) => s.includes('没说话')), '隔 30 小时会提醒打招呼')

// 到期待办
存.db().prepare("UPDATE companion_relationship SET updated_at = ? WHERE id = 1").run(现在.toISOString())
存.加待办({ content: '交房租', remind_at: new Date(现在.getTime() - 60_000).toISOString() })
const 有期 = 插件.造关怀(存, 现在)
断言(有期.some((s) => s.includes('交房租')), '到期待办会提醒')

// 晾太久的待办
存.清已完成待办()
存.db().prepare("DELETE FROM companion_tasks").run()
存.加待办({ content: '整理旧照片' })
存.db().prepare('UPDATE companion_tasks SET created_at = ?').run(new Date(现在.getTime() - 5 * 86400_000).toISOString())
const 晾着 = 插件.造关怀(存, 现在)
断言(晾着.some((s) => s.includes('整理旧照片')), '拖了 5 天的待办会提一句')

// 天气也进关怀
存.存天气缓存(假天气)
const 带天气 = 插件.造关怀(存, 现在)
断言(带天气.some((s) => s.includes('带伞')), '天气关怀会进主动关怀')
断言(带天气.length <= 2, '主动关怀最多 2 条（不啰嗦）')

// ── 落库检查 ──
const 库 = 存.统计()
断言(typeof 库.episodes === 'number', '统计还能正常跑')

存.关闭库()
rmSync(临时, { recursive: true, force: true })
console.log(process.exitCode ? '\n有失败项' : '\n全部通过')
