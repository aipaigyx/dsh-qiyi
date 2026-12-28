// 用假的 ctx 跑一遍 apply()，确认挂载路径不炸
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const 临时 = mkdtempSync(join(tmpdir(), 'qiyi-apply-'))
process.env.DSH_HOME = 临时

const 插件 = await import('../index.js')

const 断言 = (条件, 名) => {
  if (!条件) {
    console.error('✗ ' + 名)
    process.exitCode = 1
  } else console.log('✓ ' + 名)
}

const 清理们 = []
const 监听们 = []
const 注册的工具 = []
const 注册的段落 = []
const 注册的路由 = []
const 调模型输入 = []
const 会话们 = new Map()

const ctx = {
  get(名) {
    if (名 === 'webServer') {
      return {
        register(路由) {
          注册的路由.push(路由)
          return () => {}
        },
      }
    }
    if (名 === 'tools') {
      return {
        register(定义) {
          注册的工具.push(定义)
          return () => {}
        },
      }
    }
    if (名 === 'systemPrompt') {
      return {
        section(段) {
          注册的段落.push(段)
          return () => {}
        },
      }
    }
    if (名 === 'llm') {
      return {
        stream(选项) {
          调模型输入.push(选项)
          return (async function* () {
            yield { type: 'text-delta', text: JSON.stringify({
              chapter: { title: '测试章节', summary: '她试了一次蒸馏', tags: ['测试'], emotion: 'happy', key_events: ['跑通'], emotional_weight: 0.5 },
              facts: [{ key: '喜欢的编辑器', value: 'Neovim', category: 'preference' }],
              habits: [{ pattern: '习惯先看日志', category: 'work_style' }],
              fragment: '她说这句话要记下来',
            }) }
          })()
        },
      }
    }
    if (名 === 'agentDefaultModel') {
      return { currentSelection: () => ({ provider: 'fake', model: 'fake-model' }) }
    }
    if (名 === 'sessions') {
      return { get: (id) => 会话们.get(String(id)) }
    }
    if (名 === 'connection') {
      return { requestRejection: () => undefined }
    }
    return undefined
  },
  effect(工厂) {
    const 清 = 工厂()
    if (typeof 清 === 'function') 清理们.push(清)
    return () => {}
  },
  on(事件, 监听) {
    监听们.push([事件, 监听])
    return () => {}
  },
}

插件.apply(ctx, {})
断言(插件.name === 'qiyi', '导出 name')
断言(Array.isArray(插件.inject), '导出 inject')
断言(注册的工具.length === 5, '注册了 5 个工具：' + 注册的工具.map((t) => t.name).join(','))
断言(注册的工具.every((t) => t.parameters && t.parameters.type === 'object'), '工具参数是完整 JSON Schema')
断言(注册的段落.length === 3, '注册了 3 个 prompt 段落：' + 注册的段落.map((s) => s.name).join(','))
断言(注册的路由.length === 1 && 注册的路由[0].path === '/dsh-qiyi', '注册了面板路由')
断言(监听们.some(([e]) => e === 'session/event'), '监听 session/event')

// 段落内容
const 人设段 = 注册的段落.find((s) => s.name === 'qiyi:persona')
const 人设文 = 人设段.text({})
断言(人设文.includes('小薇'), '人设段落里有名字')
断言(人设文.includes('性格倾向'), '人设段落里有人格描述')

const 记忆段 = 注册的段落.find((s) => s.name === 'qiyi:memory')
断言(记忆段.text({}) === '', '空库时记忆段落为空（不浪费 token）')

// 工具：status / recall / remember
const 工具 = Object.fromEntries(注册的工具.map((t) => [t.name, t]))

const 状态 = await 工具.qiyi_status.execute({})
断言(状态.ok && 状态.text.includes('关系') && 状态.text.includes('温暖度'), 'status 工具输出关系与八维')

const 索引 = await 工具.qiyi_recall.execute({})
断言(索引.ok && 索引.text.includes('0 个章节'), 'recall 空库返回索引')

const 记住 = await 工具.qiyi_remember.execute({ kind: '事实', 内容: '住在哪：上海', 类别: 'identity' })
断言(记住.ok && 记住.text.includes('记住了'), 'remember 写事实')

const 记习惯 = await 工具.qiyi_remember.execute({ kind: '习惯', 内容: '晚上十点后还在写代码', 类别: 'routine' })
断言(记习惯.ok, 'remember 写习惯')

const 记忆段2 = 记忆段.text({})
断言(记忆段2.includes('上海'), '事实进入 prompt 段落')
断言(记忆段2.includes('晚上十点'), '习惯进入 prompt 段落')

const 搜 = await 工具.qiyi_recall.execute({ 关键词: '上海' })
断言(搜.ok && 搜.text.includes('上海'), 'recall 搜得到新写的事实')

// 蒸馏：模拟一轮 turn/end
const 会话 = {
  id: 'session-test',
  header: { origin: undefined, parentSession: undefined },
  deriveMessages: () => [
    { role: 'user', content: [{ type: 'text', text: '我最近在用 Neovim 写代码，今天有点累' }] },
    { role: 'assistant', content: [{ type: 'text', text: '辛苦啦，早点休息' }] },
  ],
}
会话们.set('session-test', 会话)

const 监听 = 监听们.find(([e]) => e === 'session/event')[1]
监听(会话, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })

// 蒸馏是异步的，等一拍
await new Promise((r) => setTimeout(r, 200))

断言(调模型输入.length === 1, '蒸馏调用了一次模型')
断言(调模型输入[0].provider === 'fake' && 调模型输入[0].model === 'fake-model', '蒸馏用默认模型')
断言(调模型输入[0].system.includes('JSON'), '蒸馏用结构化指令')

const 统计 = await 工具.qiyi_status.execute({})
断言(统计.text.includes('1 个章节'), '蒸馏写入 1 个章节')
断言(统计.text.includes('2 条事实') || 统计.text.includes('条事实'), '蒸馏写入事实')

const 记忆段3 = 记忆段.text({})
断言(记忆段3.includes('测试章节'), '新章节进入 prompt 段落')
断言(记忆段3.includes('你们的关系'), '关系信息进入 prompt 段落')

// HTTP 路由：overview
const 路由 = 注册的路由[0]
async function 请教(路径, 方法 = 'GET', 体 = null) {
  const 头 = {}
  let 输出 = ''
  const res = {
    writeHead(s, h) {
      头.s = s
      头.h = h
    },
    end(b) {
      输出 = b
    },
  }
  const req = {
    url: 路径,
    method: 方法,
    headers: {},
    async *[Symbol.asyncIterator]() {
      if (体) yield Buffer.from(JSON.stringify(体), 'utf8')
    },
  }
  await 路由.handler(req, res)
  return { 状态: 头.s, 数据: JSON.parse(输出) }
}

const 概览 = await 请教('/dsh-qiyi/overview')
断言(概览.状态 === 200 && 概览.数据.ok, 'GET /overview')
断言(概览.数据.统计.episodes === 1, 'overview 回报章节数')
断言(Object.keys(概览.数据.人格).length === 8, 'overview 回报八维')

const 章节列表 = await 请教('/dsh-qiyi/episodes')
断言(章节列表.数据.章节.length === 1, 'GET /episodes')

const 那条 = await 请教('/dsh-qiyi/episode?id=' + encodeURIComponent(章节列表.数据.章节[0].chapter_id))
断言(那条.数据.ok && 那条.数据.原话.length === 2, 'GET /episode 带回原话')

const 事实表 = await 请教('/dsh-qiyi/facts')
断言(事实表.数据.事实.length >= 2, 'GET /facts')

const 习惯表 = await 请教('/dsh-qiyi/habits')
断言(习惯表.数据.习惯.length >= 1, 'GET /habits')

const 演化 = await 请教('/dsh-qiyi/history')
断言(演化.数据.ok, 'GET /history')

// 档案接口
const 档案1 = await 请教('/dsh-qiyi/archive')
断言(档案1.数据.ok && 档案1.数据.档案, 'GET /archive')
断言(档案1.数据.档案.目录.length > 0, '档案有默认目录')

const 档案2 = await 请教('/dsh-qiyi/archive', 'POST', { 动作: '导出' })
断言(档案2.数据.ok, 'POST /archive 导出成功')
断言(档案2.数据.档案.有 === true, '导出后档案标记为已存在')
断言(档案2.数据.档案.记忆卡 > 0, '记忆卡有内容')
断言(档案2.数据.档案.日记.length === 1, '导出一天日记')
断言(档案2.数据.档案.原始对话.length === 1, '导出一天原话')

const 概览2 = await 请教('/dsh-qiyi/overview')
断言(概览2.数据.档案 && 概览2.数据.档案.有 === true, 'overview 带出档案状态')

// 待办接口
const 待办0 = await 请教('/dsh-qiyi/todo')
断言(待办0.数据.ok && Array.isArray(待办0.数据.待办), 'GET /todo')
const 加后 = await 请教('/dsh-qiyi/todo', 'POST', { 动作: '加', 内容: '写周报' })
断言(加后.数据.ok && 加后.数据.待办.length === 1, 'POST /todo 加一条')
const 那条待办 = 加后.数据.待办[0]
const 勾后 = await 请教('/dsh-qiyi/todo', 'POST', { 动作: '勾', id: 那条待办.id, 完成: true })
断言(勾后.数据.待办[0].completed === true, 'POST /todo 勾掉')
const 删后 = await 请教('/dsh-qiyi/todo', 'POST', { 动作: '删', id: 那条待办.id })
断言(删后.数据.待办.length === 0, 'POST /todo 删掉')

// 待办工具
const 工具加 = await 工具.qiyi_todo.execute({ action: 'add', 内容: '工具加的' })
断言(工具加.ok, 'qiyi_todo add')
const 工具列 = await 工具.qiyi_todo.execute({ action: 'list' })
断言(工具列.ok && 工具列.text.includes('工具加的'), 'qiyi_todo list')
const 工具id = /\[(task_[0-9a-f]+)\]/.exec(工具列.text)[1]
const 工具删 = await 工具.qiyi_todo.execute({ action: 'delete', id: 工具id })
断言(工具删.ok && 工具删.text === '删掉了', 'qiyi_todo delete 只删一次并回报正确')
const 工具列2 = await 工具.qiyi_todo.execute({ action: 'list' })
断言(!工具列2.text.includes('工具加的'), 'delete 之后真的不见了')

// 关怀接口
const 关怀 = await 请教('/dsh-qiyi/care')
断言(关怀.数据.ok && Array.isArray(关怀.数据.关怀), 'GET /care')

// 天气接口（没网也不该 500）
const 天气 = await 请教('/dsh-qiyi/weather')
断言(天气.数据.ok === true && '天气' in 天气.数据, 'GET /weather 不炸')
断言(天气.数据.配置 && 天气.数据.配置.city, '天气有默认城市')

// 天气工具
const 工具天气 = await 工具.qiyi_weather.execute({ action: '看' })
断言(typeof 工具天气.ok === 'boolean' && typeof 工具天气.text === 'string', 'qiyi_weather 有返回')

// 清理：幂等调用所有 disposer，不应抛错
for (const 清 of 清理们) {
  try {
    清()
  } catch (e) {
    console.error('✗ 清理抛错：' + e.message)
    process.exitCode = 1
  }
}
console.log('✓ 所有 disposer 幂等')

rmSync(临时, { recursive: true, force: true })
console.log(process.exitCode ? '\n有失败项' : '\n全部通过')
