// 小薇 · 身体
//
// 一个全屏浮层里的 Live2D 形象（PurpleBird），由记忆和人格驱动：
//
//   关系等级 → 主动看你的频率、待机小动作的密度
//   人格八维 → 动作幅度、表情转换速度、黏人程度
//   最近章节的情绪 → 此刻的脸
//   你说的每句话 → 眼神先动过去（像在听）
//
// 运行时（pixi / pixi-live2d-display / cubism core）和模型都由插件的
// /dsh-qiyi/body/* 路由提供，按需加载，不打包进 client bundle。

;(function () {
  const 状态 = window.__qiyiBody || (window.__qiyiBody = {
    载入中: null,
    实例: null,
    设置: { 开: true, 大小: 1, 位置: 'right', 透明度: 1, 跟随: 'mouse' },
  })
  if (状态.载入中) return

  const 基 = '/dsh-qiyi/body'
  // 静态资源要带令牌：<script>/<img> 不会带 cookie，服务端认这个 query
  const 令牌 = (() => {
    try {
      return new URL(location.href).searchParams.get('t') || ''
    } catch {
      return ''
    }
  })()
  const 带 = (p) => (令牌 ? p + (p.includes('?') ? '&' : '?') + 't=' + encodeURIComponent(令牌) : p)

  // ── 动态加载脚本（同一地址只加载一次） ────────────────
  function 装脚本(src) {
    const 已有 = document.querySelector(`script[data-qy-body="${src}"]`)
    if (已有) {
      if (已有.dataset.完成 === '1') return Promise.resolve()
      return new Promise((res, rej) => {
        已有.addEventListener('load', () => res(), { once: true })
        已有.addEventListener('error', () => rej(new Error('加载失败 ' + src)), { once: true })
      })
    }
    return new Promise((res, rej) => {
      const s = document.createElement('script')
      s.src = 带(src)
      s.async = false
      s.dataset.xwBody = src
      s.addEventListener('load', () => {
        s.dataset.完成 = '1'
        res()
      })
      s.addEventListener('error', () => rej(new Error('加载失败 ' + src)))
      document.head.appendChild(s)
    })
  }

  async function 载入运行时() {
    if (!window.PIXI) await 装脚本(基 + '/lib/pixi.min.js')
    if (!window.Live2DCubismCore) await 装脚本(基 + '/lib/live2dcubismcore.min.js')
    if (!window.PIXI?.live2d) await 装脚本(基 + '/lib/cubism4.min.js')
    if (!window.PIXI?.live2d?.Live2DModel) throw new Error('Live2D 运行时没就绪')
    if (window.PIXI.live2d.config) {
      window.PIXI.live2d.config.logLevel = 0
      window.PIXI.live2d.config.sound = false
    }
  }

  // ── 情绪 → 表情 ──
  const 表情表 = {
    calm: null,
    happy: 'xingxing',
    sad: 'yun',
    angry: 'shengqi',
    surprise: 'wenhao',
    shy: 'lianhong',
    pray: 'qidao',
    sing: 'maikefeng',
    tired: 'yun',
  }

  const 语气色 = {
    calm: '#8fb4e8', happy: '#ffd479', sad: '#7fa8e0', angry: '#ff8f7a',
    surprise: '#c79bff', shy: '#ff9ecb', pray: '#a9d98f', sing: '#ffb0d8',
    tired: '#9aa7c4',
  }

  // ── 从服务端拿「此刻的她」 ────────────────────────────
  async function 取状态() {
    const r = await fetch('/dsh-qiyi/body/state', { cache: 'no-store' })
    if (!r.ok) throw new Error('state HTTP ' + r.status)
    return await r.json()
  }

  // ── 建 DOM ───────────────────────────────────────────
  function 建壳() {
    const 根 = document.createElement('div')
    根.id = 'qy-body'
    根.style.cssText = [
      'position:fixed',
      'inset:0',
      'pointer-events:none',
      'z-index:2147483000',
      'overflow:hidden',
    ].join(';')

    const 笼 = document.createElement('div')
    笼.style.cssText = [
      'position:absolute',
      'bottom:0',
      'width:340px',
      'height:440px',
      'pointer-events:auto',
      'cursor:grab',
      'transition:opacity .35s ease, transform .35s ease',
      'transform-origin:bottom center',
      'opacity:0',
      'will-change:transform',
    ].join(';')

    const 布 = document.createElement('canvas')
    布.style.cssText = 'width:100%;height:100%;display:block'
    笼.appendChild(布)

    // 名牌：悬停时才亮
    const 牌 = document.createElement('div')
    牌.style.cssText = [
      'position:absolute',
      'left:50%',
      'bottom:2px',
      'transform:translateX(-50%)',
      'padding:2px 9px',
      'border-radius:99px',
      'font:11px/1.7 "PingFang SC","Microsoft YaHei",sans-serif',
      'background:rgba(20,14,34,.72)',
      'border:1px solid rgba(186,166,250,.22)',
      'color:rgba(238,230,255,.8)',
      'white-space:nowrap',
      'backdrop-filter:blur(10px)',
      'opacity:0',
      'transition:opacity .2s ease',
      'pointer-events:none',
    ].join(';')
    笼.appendChild(牌)

    根.appendChild(笼)
    document.body.appendChild(根)
    return { 根, 笼, 布, 牌 }
  }

  // ── 主流程 ───────────────────────────────────────────
  状态.载入中 = (async () => {
    const { 笼, 布, 牌, 根 } = 建壳()
    状态.根 = 根

    // 先问服务端要不要显示（可能被关了）
    let 数据 = null
    try {
      数据 = await 取状态()
    } catch (e) {
      状态.错误 = String((e && e.message) || e)
      return
    }
    if (!数据 || 数据.ok === false) {
      状态.错误 = (数据 && 数据.原因) || '拿不到状态'
      return
    }
    状态.数据 = 数据
    if (数据.形象 && 数据.形象.开 === false) {
      状态.根.style.display = 'none'
      状态.暂停 = true
    }

    await 载入运行时()

    const PIXI = window.PIXI
    const 应用 = new PIXI.Application({
      view: 布,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      resizeTo: 笼,
    })

    const 模 = await PIXI.live2d.Live2DModel.from(带(基 + '/live2d/PurpleBird/PurpleBird.model3.json'), {
      autoInteract: false,
      autoUpdate: true,
    })
    应用.stage.addChild(模)
    状态.实例 = { 应用, 模 }

    // 缩放到「露出一半身子、脚踩在屏幕底边」
    const 布点 = () => {
      const 宽 = 笼.clientWidth || 340
      const 高 = 笼.clientHeight || 440
      const 比例 = Math.min(宽 / 模.width, 高 / 模.height)
      模.scale.set(比例)
      模.anchor.set(0.5, 1)
      模.x = 宽 / 2
      模.y = 高
      模.internalModel?.coreModel?.setParameterValueById?.('ParamAngleX', 0)
    }
    布点()
    window.addEventListener('resize', 布点)

    // ── 驱动：人格 → 幅度/速度；关系 → 黏人程度 ──
    let 人格 = 数据.人格 || {}
    let 关系 = 数据.关系 || { level: 1, intimacy: 0 }
    const 值 = (k, 缺) => {
      const v = 人格[k]
      return typeof v === 'number' ? v : (v && v.value) || 缺
    }

    // 越外向（幽默/好奇/温暖高）→ 动得越多
    const 活度 = (值('humor', 0.4) * 0.3 + 值('curiosity', 0.5) * 0.3 + 值('warmth', 0.65) * 0.4)
    // 越黏人（亲密度高）→ 越常转头看你
    const 黏 = Math.min(1, 关系.intimacy / 60)

    let 目标表情 = 表情表[(数据.情绪 && 数据.情绪.类型) || 'calm']
    let 当前表情 = ''
    try {
      if (目标表情) 模.expression(目标表情)
      当前表情 = 目标表情 || 'neutral'
    } catch {}

    // ── 自动眨眼（模型自带 eyeBlink 关闭时兜底） ──
    let 眼 = 1
    let 眼向 = -1
    let 眨眼冷却 = 2 + Math.random() * 3

    // ── 视线 ──
    let 鼠标 = { x: 0.5, y: 0.5 }
    let 视线 = { x: 0, y: 0 }
    let 目标视线 = { x: 0, y: 0 }
    let 看你看 = 0

    笼.addEventListener('pointermove', (e) => {
      const r = 根.getBoundingClientRect()
      鼠标.x = (e.clientX - r.left) / r.width
      鼠标.y = (e.clientY - r.top) / r.height
      牌.style.opacity = '1'
    })
    笼.addEventListener('pointerleave', () => {
      牌.style.opacity = '0'
    })
    // 点一下：转头看你，稍微开心一点
    笼.addEventListener('click', () => {
      看你看 = 1.6
      try {
        if (目标表情 !== 'xingxing') 模.expression('xingxing')
        setTimeout(() => {
          try {
            if (目标表情) 模.expression(目标表情)
            else 模.expression()
          } catch {}
        }, 1400)
      } catch {}
    })

    // ── 拖动换位置（记住） ──
    let 拖 = null
    try {
      const 存位 = JSON.parse(localStorage.getItem('qiyi.body.pos') || 'null')
      if (存位 && Number.isFinite(存位.x)) {
        笼.style.left = 存位.x + 'px'
        笼.style.right = 'auto'
      }
    } catch {}
    if (!笼.style.left) {
      笼.style.right = '18px'
    }

    笼.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      拖 = { x: e.clientX, y: e.clientY, 起左: 笼.offsetLeft, 动: false }
      笼.setPointerCapture?.(e.pointerId)
      笼.style.cursor = 'grabbing'
    })
    笼.addEventListener('pointermove', (e) => {
      if (!拖) return
      const dx = e.clientX - 拖.x
      if (Math.abs(dx) > 4) 拖.动 = true
      if (拖.动) {
        const 左 = Math.max(-40, Math.min(window.innerWidth - 200, 拖.起左 + dx))
        笼.style.left = 左 + 'px'
        笼.style.right = 'auto'
      }
    })
    笼.addEventListener('pointerup', () => {
      if (拖 && 拖.动) {
        try {
          localStorage.setItem('qiyi.body.pos', JSON.stringify({ x: 笼.offsetLeft }))
        } catch {}
      }
      拖 = null
      笼.style.cursor = 'grab'
    })

    // ── 主循环：每帧推参数 ──
    let 上次 = performance.now()
    let 抽 = 8 + Math.random() * 8  // 下次转头看你的倒计时（秒）
    let 呼 = 0
    let 呼气量 = 0

    const 驱动 = () => {
      const 现在 = performance.now()
      const dt = Math.min(0.1, (现在 - 上次) / 1000)
      上次 = 现在
      if (状态.暂停) return

      const 核 = 模.internalModel?.coreModel
      if (!核 || typeof 核.setParameterValueById !== 'function') return

      呼气量 = Math.sin((呼 += dt) * 1.4) * 0.5 + 0.5
      // 视线：鼠标跟随 + 偶尔主动看你
      抽 -= dt
      if (抽 <= 0) {
        看你看 = Math.max(看你看, 0.9 + Math.random() * 0.8)
        抽 = 10 - 黏 * 6 + Math.random() * 10
      }
      if (看你看 > 0) {
        看你看 -= dt
        目标视线.x = (鼠标.x - 0.5) * 2
        目标视线.y = (鼠标.y - 0.5) * 2
      } else {
        // 没事的时候左右慢慢晃
        目标视线.x = Math.sin(现在 / 2600) * (0.25 + 活度 * 0.35)
        目标视线.y = Math.sin(现在 / 3700) * 0.12
      }
      视线.x += (目标视线.x - 视线.x) * Math.min(1, dt * 3.2)
      视线.y += (目标视线.y - 视线.y) * Math.min(1, dt * 3.2)

      核.setParameterValueById('ParamAngleX', 视线.x * (14 + 活度 * 12))
      核.setParameterValueById('ParamAngleY', 视线.y * -10)
      核.setParameterValueById('ParamAngleZ', 视线.x * -4)
      核.setParameterValueById('ParamEyeBallX', 视线.x)
      核.setParameterValueById('ParamEyeBallY', 视线.y)
      核.setParameterValueById('ParamBreath', 呼气量 * (0.6 + 活度 * 0.5))

      // 眨眼
      眨眼冷却 -= dt
      if (眨眼冷却 <= 0) {
        眼向 = -1
        眨眼冷却 = 2.4 + Math.random() * 4.2
      }
      if (眼向 < 0) {
        眼 -= dt * 12
        if (眼 <= 0) {
          眼 = 0
          眼向 = 1
        }
      } else {
        眼 += dt * 8
        if (眼 >= 1) {
          眼 = 1
          眼向 = 0
        }
      }
      核.setParameterValueById('ParamEyeLOpen', 眼)
      核.setParameterValueById('ParamEyeROpen', 眼)

      // 身体轻微摆动（活度越高越爱晃）
      核.setParameterValueById('ParamBodyAngleX', Math.sin(现在 / 3100) * (2 + 活度 * 4))
    }

    const 心跳 = setInterval(() => {
      try {
        驱动()
      } catch (e) {
        状态.错误 = String((e && e.message) || e)
      }
    }, 24)
    状态.停止心跳 = () => clearInterval(心跳)

    // ── 每 20 秒重新问一次状态，让情绪/人格真的长到脸上 ──
    const 心跳2 = setInterval(async () => {
      try {
        const 新 = await 取状态()
        if (!新 || 新.ok === false) return
        状态.数据 = 新
        if (新.人格) 人格 = 新.人格
        if (新.关系) 关系 = 新.关系
        const 新表情 = 表情表[(新.情绪 && 新.情绪.类型) || 'calm']
        if (新表情 !== 当前表情) {
          当前表情 = 新表情
          try {
            if (新表情) 模.expression(新表情)
            else 模.expression()
          } catch {}
        }
      } catch {}
    }, 20000)
    状态.停止轮询 = () => clearInterval(心跳2)

    // 显形
    requestAnimationFrame(() => {
      笼.style.opacity = '1'
      笼.style.transform = 'translateY(0) scale(1)'
      牌.textContent = (数据.人设 && 数据.人设.name) || '小薇'
    })
    状态.错误 = null
  })().catch((e) => {
    状态.错误 = String((e && e.message) || e)
    状态.载入中 = null
  })

  // 给面板用：开关 / 暂停
  window.__qiyiBody命令 = (动, 参) => {
    const 壳 = 状态.根
    if (!壳) return false
    if (动 === '显示') {
      状态.暂停 = false
      壳.style.display = ''
      const 笼 = 壳.firstElementChild
      if (笼) 笼.style.opacity = '1'
      return true
    }
    if (动 === '隐藏') {
      状态.暂停 = true
      壳.style.display = 'none'
      return true
    }
    if (动 === '大小' && 参) {
      const 笼 = 壳.firstElementChild
      if (笼) {
        笼.style.width = Math.round(340 * 参) + 'px'
        笼.style.height = Math.round(440 * 参) + 'px'
      }
      return true
    }
    if (动 === '透明度' && 参 != null) {
      const 笼 = 壳.firstElementChild
      if (笼) 笼.style.opacity = String(参)
      return true
    }
    return false
  }
})()
