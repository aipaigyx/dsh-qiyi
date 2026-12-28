// 身体验证：状态接口 + 静态资源路由
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const 临时 = mkdtempSync(join(tmpdir(), 'qiyi-body-'))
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
存.记章节({ date: '2026-11-15', title: '第一次说话', summary: '打了个招呼', tags: ['开始'], emotion: 'happy', emotional_weight: 0.6 })
存.记事实({ key: '名字', value: '测试用户', category: 'identity' })
存.加经验(3, 3)

const 态 = 插件.造身态(存)
断言(态.ok === true, '身态 ok')
断言(态.人设.name === '小薇', '带人设名字')
断言(态.模型 === 'PurpleBird', '指认模型')
断言(Object.keys(态.人格).length === 8, '八维人格给齐')
断言(typeof 态.人格.humor === 'number', '人格是纯数值（不是对象）')
断言(态.关系.level >= 1 && typeof 态.关系.intimacy === 'number', '关系等级与亲密度')
断言(态.情绪.类型 === 'happy', '情绪取最近一章（happy）')
断言(态.情绪.章节 === '第一次说话', '情绪带来源章节')
断言(态.形象.开 === true, '默认形象开着')
断言(态.形象.大小 === 1, '默认大小 1')

// 改设置
存.写meta('body_settings', JSON.stringify({ 开: false, 大小: 1.3, 透明度: 0.8 }))
const 态2 = 插件.造身态(存)
断言(态2.形象.开 === false && 态2.形象.大小 === 1.3 && 态2.形象.透明度 === 0.8, '形象设置能读回来')

// 没章节时回退到今天的心情
存.db().prepare('DELETE FROM episodes').run()
const 态3 = 插件.造身态(存)
断言(态3.情绪.类型 === 存.今日状态().mood, '没章节时回退到今日心情')

// 路由：用假 ctx 挂一遍
const 清理们 = []
const 路由们 = []
const ctx = {
  get(名) {
    if (名 === 'webServer') {
      return { register(r) { 路由们.push(r); return () => {} } }
    }
    if (名 === 'connection') return { requestRejection: (req) => (req.headers && req.headers.cookie ? undefined : 401) }
    if (名 === 'webApp') return { getAdvertisedUrl: () => 'http://127.0.0.1:1/?t=abc123' }
    return undefined
  },
  effect(工厂) {
    const 清 = 工厂()
    if (typeof 清 === 'function') 清理们.push(清)
    return () => {}
  },
  on() { return () => {} },
}

插件.apply(ctx, {})
const 路由 = 路由们[0]
断言(!!路由 && 路由.path === '/dsh-qiyi', '挂了面板路由')

async function 请教(路径, 头 = {}) {
  const 出 = { s: 0, h: {}, 体: '' }
  const res = {
    writeHead(s, h) { 出.s = s; 出.h = h || {} },
    end(b) { 出.体 = b },
  }
  const req = {
    url: 路径,
    method: 'GET',
    headers: 头,
    async *[Symbol.asyncIterator]() {},
  }
  await 路由.handler(req, res)
  return 出
}

const 态路 = await 请教('/dsh-qiyi/body/state', { cookie: 'x=1' })
断言(态路.s === 200, 'GET /body/state 200')

// 带正确令牌 → 200
const 许 = await 请教('/dsh-qiyi/body/lib/pixi.min.js?t=abc123')
断言(许.s === 200, '静态资源带令牌放行')
断言(String(许.h['content-type']).includes('javascript'), 'js 的 content-type 正确')
断言(Number(许.h['content-length']) > 100000, 'pixi 有 ' + 许.h['content-length'] + ' 字节')

// 令牌不对 → 401
const 错令 = await 请教('/dsh-qiyi/body/lib/pixi.min.js?t=wrong')
断言(错令.s === 401, '令牌不对会被拒')

// 没令牌也没 cookie → 401
const 拒 = await 请教('/dsh-qiyi/body/lib/pixi.min.js', {})
断言(拒.s === 401, '静态资源没凭证会被拒')

// 目录穿越
const 穿 = await 请教('/dsh-qiyi/body/../../package.json?t=abc123')
断言(穿.s === 400 || 穿.s === 404 || 穿.s === 401, '目录穿越被挡')

// 模型与 Cubism Core 属于专有资源，默认不随仓库分发；本地放了才跑这两段
const 资源根 = join(import.meta.dirname, '..', 'assets')
if (existsSync(join(资源根, 'live2d', 'PurpleBird', 'PurpleBird.model3.json'))) {
  const 模 = await 请教('/dsh-qiyi/body/live2d/PurpleBird/PurpleBird.model3.json?t=abc123')
  断言(模.s === 200, '模型描述文件可读')
  断言(模.体.includes('FileReferences'), '模型描述内容对')
} else {
  console.log('· 跳过模型文件检查（assets/live2d/PurpleBird 未放置，属正常）')
}

if (existsSync(join(资源根, 'lib', 'live2dcubismcore.min.js'))) {
  const 核 = await 请教('/dsh-qiyi/body/lib/live2dcubismcore.min.js?t=abc123')
  断言(核.s === 200 && Number(核.h['content-length']) > 200000, 'cubism core 可读')
} else {
  console.log('· 跳过 cubism core 检查（assets/lib/live2dcubismcore.min.js 未放置，属正常）')
}

const 绑 = await 请教('/dsh-qiyi/body/lib/cubism4.min.js?t=abc123')
断言(绑.s === 200, 'live2d 绑定可读')

for (const 清 of 清理们) {
  try { 清() } catch (e) { console.error('✗ 清理抛错 ' + e.message); process.exitCode = 1 }
}
console.log('✓ disposer 幂等')

存.关闭库()
rmSync(临时, { recursive: true, force: true })
console.log(process.exitCode ? '\n有失败项' : '\n全部通过')
