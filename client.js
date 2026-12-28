// 小薇 · 网页半边
//
// 视觉：深空背景、毛玻璃卡片、彩色光点、渐变胶囊。
// 配色换成小薇自己的粉紫，形状语言也独立：人格用八轴雷达图，记忆用发光时间轴。
//
// 侧栏一个图标，主面板五个页签：
//   概览（关系 / 八维雷达 / 记忆总量 / 人设）
//   章节（情景记忆，点开看那天的原话）
//   事实（语义记忆 + 待裁决冲突）
//   习惯（程序性记忆）
//   演化（人格历史 + 记忆碎片）
//
// 全部走宿主 /dsh-qiyi/* 接口。

window.__ModuleLoader__.load({
  id: 'dsh-qiyi',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo, useRef } = React

    // ── 配色 ────────────────────────────────────────
    const 色 = {
      底: 'radial-gradient(115% 90% at 50% 40%, #191430 0%, #0c0a18 46%, #050409 100%)',
      牌: '#b98cff',
      粉: '#ff9ecb',
      紫: '#9d8cff',
      青: '#5fd6c4',
      金: '#ffc46b',
      字: '#ece6ff',
      字强: '#f6f1ff',
      字弱: 'rgba(214,204,246,0.52)',
      字极弱: 'rgba(198,188,232,0.34)',
      线: 'rgba(178,158,240,0.13)',
      线强: 'rgba(186,166,250,0.24)',
      错: '#ff8f8f',
      成: '#6ee7b7',
    }

    const 透明 = (十六, a) => {
      const s = String(十六).replace('#', '')
      const n = parseInt(s.length === 3 ? s.split('').map((x) => x + x).join('') : s, 16)
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
    }

    const 情绪色 = {
      calm: '#8fb4e8', happy: '#ffd479', sad: '#7fa8e0', angry: '#ff8f7a',
      surprise: '#c79bff', shy: '#ff9ecb', pray: '#a9d98f', sing: '#ffb0d8', tired: '#9aa7c4',
    }
    const 情绪名 = {
      calm: '平静', happy: '开心', sad: '难过', angry: '生气', surprise: '惊讶',
      shy: '害羞', pray: '祈愿', sing: '唱歌', tired: '疲惫',
    }

    const 样式表 = `
      .qy-scroll { scrollbar-width: thin; scrollbar-color: rgba(178,158,240,0.22) transparent; }
      .qy-scroll::-webkit-scrollbar { width: 9px; height: 9px; }
      .qy-scroll::-webkit-scrollbar-thumb { background: rgba(178,158,240,0.18); border-radius: 9px; border: 2px solid transparent; background-clip: content-box; }
      .qy-scroll::-webkit-scrollbar-thumb:hover { background: rgba(190,168,250,0.34); background-clip: content-box; }
      .qy-scroll::-webkit-scrollbar-track { background: transparent; }
      .qy-tab { transition: color .16s ease, background .16s ease, border-color .16s ease, box-shadow .16s ease; }
      .qy-tab:hover { color: #f0e9ff !important; background: rgba(160,138,224,0.1) !important; }
      .qy-card { transition: border-color .2s ease, box-shadow .2s ease, transform .2s ease, background .2s ease; }
      .qy-card:hover { border-color: rgba(190,168,252,0.26) !important; box-shadow: 0 12px 34px rgba(0,0,0,0.3) !important; }
      .qy-row { transition: transform .16s ease, border-color .16s ease, background .16s ease; }
      .qy-row:hover { transform: translateX(3px); border-color: rgba(190,168,252,0.22) !important; }
      .qy-btn { transition: border-color .16s ease, color .16s ease, background .16s ease, box-shadow .16s ease; }
      .qy-btn:hover { border-color: rgba(196,174,255,0.34) !important; color: #f4eeff !important; box-shadow: 0 4px 16px rgba(120,86,214,0.16); }
      .qy-btn:active { transform: translateY(1px); }
      .qy-in { transition: border-color .16s ease, box-shadow .16s ease; }
      .qy-in:focus { outline: none; border-color: rgba(186,140,255,0.44) !important; box-shadow: 0 0 0 3px rgba(160,120,250,0.12); }
      .qy-dim { transition: background .16s ease; border-radius: 8px; }
      .qy-dim:hover { background: rgba(160,138,224,0.07); }
      .qy-star { position: absolute; border-radius: 99px; pointer-events: none; }
      @keyframes qy-fade { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
      .qy-fade { animation: qy-fade .26s ease both; }
    `

    async function 取(路, 体) {
      const 选项 = 体
        ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(体) }
        : { cache: 'no-store' }
      const r = await fetch('/dsh-qiyi' + 路, 选项)
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.ok === false) throw new Error(j.原因 || 'HTTP ' + r.status)
      return j
    }

    // ── 图标 ────────────────────────────────────────
    function 图标(props) {
      const s = (props && props.size) || 20
      const 亮 = props && props.active
      return h(
        'svg',
        { viewBox: '0 0 24 24', width: s, height: s, 'aria-hidden': true, style: { display: 'block' } },
        h('defs', null,
          h('linearGradient', { id: 'qy-icon-g', x1: '0', y1: '0', x2: '1', y2: '1' },
            h('stop', { offset: '0', stopColor: '#ff9ecb' }),
            h('stop', { offset: '1', stopColor: '#9d8cff' }))),
        h('path', {
          d: 'M12 20.5C6.5 16.6 3 13.4 3 9.6 3 6.8 5.1 4.8 7.7 4.8c1.7 0 3.2.9 4.3 2.4 1.1-1.5 2.6-2.4 4.3-2.4 2.6 0 4.7 2 4.7 4.8 0 3.8-3.5 7-9 10.9z',
          fill: 亮 ? 'url(#qy-icon-g)' : 'none',
          stroke: 亮 ? 'none' : 'currentColor',
          strokeWidth: 1.6,
          strokeLinejoin: 'round',
          opacity: 亮 ? 1 : 0.8,
        }),
        h('circle', { cx: 12, cy: 10.2, r: 1.4, fill: 亮 ? '#2a1f45' : 'currentColor', opacity: 亮 ? 1 : 0.85 }),
      )
    }

    // ── 基础件 ──────────────────────────────────────
    const 卡片式 = {
      position: 'relative',
      background: 'linear-gradient(150deg, rgba(255,255,255,0.045), rgba(140,120,220,0.022))',
      border: '1px solid ' + 色.线,
      borderRadius: 15,
      padding: '16px 18px',
      marginBottom: 12,
      boxShadow: '0 10px 30px rgba(0,0,0,0.16), inset 0 1px 0 rgba(255,255,255,0.03)',
    }

    const 按钮式 = {
      background: 'linear-gradient(135deg, rgba(150,124,224,0.16), rgba(120,96,200,0.08))',
      color: 'rgba(232,224,255,0.82)',
      border: '1px solid rgba(178,158,240,0.2)',
      borderRadius: 8,
      padding: '4px 11px',
      fontSize: 11.5,
      cursor: 'pointer',
      fontFamily: 'inherit',
      letterSpacing: 0.2,
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)',
    }

    const 输入式 = {
      width: '100%',
      boxSizing: 'border-box',
      background: 'rgba(10,8,20,0.62)',
      border: '1px solid ' + 色.线,
      borderRadius: 9,
      color: 色.字,
      padding: '8px 11px',
      fontSize: 12,
      fontFamily: 'inherit',
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.02)',
    }

    function 卡片(props) {
      return h('div', { style: { ...卡片式, ...(props.style || {}) }, className: 'qy-card' }, props.children)
    }

    function 小标题(props) {
      return h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 11,
            fontSize: 10.5,
            letterSpacing: 1.3,
            color: 色.字极弱,
            textTransform: 'uppercase',
          },
        },
        h('i', {
          style: {
            width: 3, height: 12, borderRadius: 3,
            background: 'linear-gradient(180deg, ' + 色.粉 + ', ' + 色.紫 + ')',
            boxShadow: '0 0 10px ' + 透明(色.紫, 0.4),
            flex: 'none',
          },
        }),
        h('span', null, props.children),
        props.右 ? h('i', { style: { flex: 1 } }) : null,
        props.右 || null,
      )
    }

    function 胶囊(props) {
      const 色值 = props.色 || 色.紫
      return h(
        'span',
        {
          style: {
            flex: 'none',
            fontSize: 9.8,
            padding: '2px 7px',
            borderRadius: 99,
            color: 透明(色值, 0.92),
            background: 透明(色值, 0.1),
            border: '1px solid ' + 透明(色值, 0.16),
            whiteSpace: 'nowrap',
            letterSpacing: 0.2,
          },
        },
        props.children,
      )
    }

    function 空状态(props, ...子) {
      const 内容 = 子.filter((k) => k != null && k !== false)
      return h(
        'div',
        {
          style: {
            padding: '46px 24px',
            textAlign: 'center',
            color: 色.字弱,
            fontSize: 12.5,
            lineHeight: 1.9,
          },
        },
        h('div', { style: { fontSize: 26, opacity: 0.32, marginBottom: 10 } }, (props && props.符号) || '✦'),
        ...内容,
      )
    }

    function 条(props) {
      const p = Math.max(0, Math.min(1, Number(props.值) || 0))
      return h(
        'div',
        {
          style: {
            flex: 1,
            height: props.高 || 5,
            borderRadius: 99,
            background: 'rgba(150,134,210,0.11)',
            overflow: 'hidden',
            boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.2)',
          },
        },
        h('div', {
          style: {
            width: (p * 100).toFixed(2) + '%',
            height: '100%',
            borderRadius: 99,
            background: props.色
              ? 'linear-gradient(90deg, ' + 透明(props.色, 0.55) + ', ' + props.色 + ')'
              : 'linear-gradient(90deg, ' + 色.紫 + ', ' + 色.粉 + ')',
            boxShadow: '0 0 10px ' + 透明(props.色 || 色.紫, 0.45),
            transition: 'width .5s cubic-bezier(.3,.8,.3,1)',
          },
        }),
      )
    }

    // 背景尘：低亮稀疏的远景光点，让空状态也不空
    function 造尘() {
      const 点 = []
      for (let i = 0; i < 44; i++) {
        const r = (n) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1
        点.push({
          left: (r(1) * 100).toFixed(2) + '%',
          top: (r(2) * 100).toFixed(2) + '%',
          size: 1 + Math.round(r(3) * 2),
          op: 0.06 + r(4) * 0.16,
          hue: r(5) > 0.5 ? 色.粉 : 色.紫,
        })
      }
      return 点
    }

    // ── 八维雷达 ────────────────────────────────────
    function 雷达图({ 维度, 选中, 设选中 }) {
      const 项 = Object.entries(维度)
      if (!项.length) return null
      const 宽 = 262, 高 = 248, 心X = 131, 心Y = 122, R = 72
      const 角 = (i) => (-90 + i * (360 / 项.length)) * Math.PI / 180
      const 点 = (i, r) => [心X + Math.cos(角(i)) * r, 心Y + Math.sin(角(i)) * r]
      const 环 = (r) => 项.map((_, i) => 点(i, r).join(',')).join(' ')
      const 值环 = 项.map(([, v], i) => 点(i, R * Math.max(0.05, v.value)).join(',')).join(' ')

      return h(
        'svg',
        {
          viewBox: `0 0 ${宽} ${高}`,
          style: { width: '100%', maxWidth: 300, height: 'auto', display: 'block', overflow: 'visible' },
          role: 'img',
          'aria-label': '八维人格雷达图',
        },
        h('defs', null,
          h('radialGradient', { id: 'qy-radar-fill', cx: '0.5', cy: '0.5', r: '0.5' },
            h('stop', { offset: '0', stopColor: 透明(色.粉, 0.34) }),
            h('stop', { offset: '1', stopColor: 透明(色.紫, 0.16) }))),
        // 网格
        ...[0.25, 0.5, 0.75, 1].map((k) =>
          h('polygon', {
            key: 'g' + k,
            points: 环(R * k),
            fill: 'none',
            stroke: 'rgba(178,158,240,' + (k === 1 ? 0.16 : 0.08) + ')',
            strokeWidth: 1,
          })),
        // 轴
        ...项.map((_, i) => {
          const [x, y] = 点(i, R)
          return h('line', {
            key: 'a' + i,
            x1: 心X, y1: 心Y, x2: x, y2: y,
            stroke: 'rgba(178,158,240,0.09)',
            strokeWidth: 1,
          })
        }),
        // 值
        h('polygon', {
          points: 值环,
          fill: 'url(#qy-radar-fill)',
          stroke: 透明(色.粉, 0.75),
          strokeWidth: 1.6,
          strokeLinejoin: 'round',
          style: { filter: 'drop-shadow(0 0 8px ' + 透明(色.粉, 0.3) + ')' },
        }),
        // 顶点
        ...项.map(([k, v], i) => {
          const [x, y] = 点(i, R * Math.max(0.05, v.value))
          const 亮 = 选中 === k
          return h('circle', {
            key: 'p' + k,
            cx: x, cy: y, r: 亮 ? 4 : 2.6,
            fill: v.locked ? 色.金 : 色.粉,
            stroke: '#120e22',
            strokeWidth: 1.2,
            style: { cursor: 'pointer', transition: 'r .16s ease' },
            onMouseEnter: () => 设选中 && 设选中(k),
            onMouseLeave: () => 设选中 && 设选中(null),
          })
        }),
        // 标签
        ...项.map(([k, v], i) => {
          const a = 角(i)
          const 余 = Math.cos(a)
          const [x, y] = 点(i, R + 19)
          return h(
            'text',
            {
              key: 't' + k,
              x, y,
              textAnchor: 余 > 0.15 ? 'start' : 余 < -0.15 ? 'end' : 'middle',
              dominantBaseline: 'middle',
              fontSize: 9.4,
              fill: 选中 === k ? 色.字强 : 'rgba(208,198,242,0.56)',
              style: { letterSpacing: 0.2, transition: 'fill .16s ease' },
            },
            v.label,
          )
        }),
      )
    }

    // ── 概览 ────────────────────────────────────────
    function 概览({ 视图, 刷新 }) {
      const [改人设, 设改人设] = useState(false)
      const [草稿, 设草稿] = useState(null)
      const [悬停维度, 设悬停维度] = useState(null)
      const [改目录, 设改目录] = useState(false)
      const [目录草稿, 设目录草稿] = useState('')
      const [档案忙, 设档案忙] = useState('')
      const [待办, 设待办] = useState(null)
      const [天气, 设天气] = useState(null)
      const [新待办, 设新待办] = useState('')
      const [办忙, 设办忙] = useState('')

      useEffect(() => {
        取('/todo')
          .then((r) => 设待办(r.待办 || []))
          .catch(() => 设待办([]))
        取('/weather')
          .then((r) => 设天气(r))
          .catch(() => 设天气(null))
      }, [])

      const 刷待办 = (r) => {
        if (r && r.待办) 设待办(r.待办)
      }
      const 办动作 = async (体) => {
        设办忙('干活')
        try {
          刷待办(await 取('/todo', 体))
        } catch (e) {}
        设办忙('')
      }
      const 加一条 = async () => {
        const 文 = 新待办.trim()
        if (!文) return
        设新待办('')
        await 办动作({ 动作: '加', 内容: 文 })
      }

      if (!视图) return 空状态({ 符号: '✧' }, '正在翻开小薇的档案…')

      const { 关系, 今日, 统计, 人格, 人设 } = 视图
      const 经验比 = 关系.exp_to_next ? 关系.exp / 关系.exp_to_next : 0

      return h(
        'div',
        { className: 'qy-fade' },
        // 关系头像卡
        h(
          卡片,
          { style: { overflow: 'hidden', padding: '18px 20px' } },
          h('div', {
            style: {
              position: 'absolute', right: -34, top: -46, width: 168, height: 168, borderRadius: '50%',
              background: 'radial-gradient(circle, ' + 透明(色.粉, 0.18) + ', transparent 68%)',
              pointerEvents: 'none',
            },
          }),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 14, position: 'relative' } },
            // 心形徽记
            h(
              'div',
              {
                style: {
                  width: 52, height: 52, flex: 'none', borderRadius: 16,
                  display: 'grid', placeItems: 'center',
                  background: 'linear-gradient(140deg, ' + 透明(色.粉, 0.22) + ', ' + 透明(色.紫, 0.16) + ')',
                  border: '1px solid ' + 透明(色.粉, 0.24),
                  boxShadow: '0 8px 24px ' + 透明(色.紫, 0.2) + ', inset 0 1px 0 rgba(255,255,255,0.07)',
                },
              },
              h('svg', { viewBox: '0 0 24 24', width: 26, height: 26, 'aria-hidden': true },
                h('path', {
                  d: 'M12 20.5C6.5 16.6 3 13.4 3 9.6 3 6.8 5.1 4.8 7.7 4.8c1.7 0 3.2.9 4.3 2.4 1.1-1.5 2.6-2.4 4.3-2.4 2.6 0 4.7 2 4.7 4.8 0 3.8-3.5 7-9 10.9z',
                  fill: 'url(#qy-hero-g)',
                }),
                h('defs', null,
                  h('linearGradient', { id: 'qy-hero-g', x1: '0', y1: '0', x2: '1', y2: '1' },
                    h('stop', { offset: '0', stopColor: '#ff9ecb' }),
                    h('stop', { offset: '1', stopColor: '#b98cff' })))),
            ),
            h(
              'div',
              { style: { flex: 1, minWidth: 0 } },
              h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 9, flexWrap: 'wrap' } },
                h('span', { style: { fontSize: 17, fontWeight: 600, letterSpacing: 0.6, color: 色.字强 } }, 人设.name || '小薇'),
                h('span', { style: { fontSize: 11, color: 色.字弱 } }, 人设.identity || '')),
              h('div', { style: { display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' } },
                h(胶囊, { 色: 色.粉 }, 'Lv.' + 关系.level),
                h(胶囊, { 色: 色.紫 }, '亲密度 ' + 关系.intimacy),
                h(胶囊, { 色: 色.青 }, '互动 ' + 关系.total_interactions),
                h(胶囊, { 色: 色.金 }, '今天 ' + (情绪名[今日.mood] || 今日.mood)),
              ),
            ),
          ),
          // 经验条
          h(
            'div',
            { style: { marginTop: 15, position: 'relative' } },
            h('div', {
              style: { display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 色.字极弱, marginBottom: 6, letterSpacing: 0.4 },
            },
              h('span', null, '距离下一级'),
              h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, 关系.exp + ' / ' + 关系.exp_to_next),
            ),
            h(条, { 值: 经验比, 高: 6, 色: 色.粉 }),
          ),
        ),

        // 天气关怀
        天气 && 天气.天气
          ? h(
              卡片,
              null,
              h(小标题, {
                右: h('span', {
                  style: {
                    fontSize: 10,
                    color: 天气.过期 ? 色.字极弱 : 色.青,
                  },
                }, 天气.过期 ? '数据有点旧' : '刚更新'),
              }, '天气'),
              h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
                h('span', { style: { fontSize: 20, fontWeight: 500, color: 色.字强, fontVariantNumeric: 'tabular-nums' } },
                  Math.round(天气.天气.今.最高) + '°'),
                h('span', { style: { fontSize: 11, color: 色.字弱 } },
                  '/ ' + Math.round(天气.天气.今.最低) + '° · ' + (天气.天气.今.名 || '') +
                  (天气.天气.今.降水 != null ? ' · 降水 ' + 天气.天气.今.降水 + '%' : '')),
                h('i', { style: { flex: 1 } }),
                h(胶囊, { 色: 色.青 }, (天气.配置 && 天气.配置.city) || '本地')),
              (天气.关怀 || []).length
                ? h('div', { style: { marginTop: 9, display: 'flex', flexDirection: 'column', gap: 4 } },
                    ...天气.关怀.map((c, i) =>
                      h('div', { key: i, style: { display: 'flex', gap: 7, fontSize: 11.2, lineHeight: 1.7, color: 'rgba(222,214,250,0.72)' } },
                        h('span', { style: { flex: 'none', color: 色.青 } }, '·'),
                        h('span', null, c))))
                : h('div', { style: { marginTop: 7, fontSize: 10.6, color: 色.字极弱 } }, '今天没什么要特别提醒的。'),
            )
          : null,

        // 待办
        h(
          卡片,
          null,
          h(小标题, {
            右: h('span', { style: { fontSize: 10, color: 色.字极弱 } },
              待办 ? (待办.filter((t) => !t.completed).length + ' / ' + 待办.length) : '…'),
          }, '待办'),
          h('div', { style: { display: 'flex', gap: 8, marginBottom: 10 } },
            h('input', {
              className: 'qy-in',
              value: 新待办,
              placeholder: '记一件要做的事，回车加入',
              onChange: (e) => 设新待办(e.target.value),
              onKeyDown: (e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  加一条()
                }
              },
              style: { ...输入式, flex: 1, width: 'auto', padding: '6px 10px' },
            }),
            h('button', {
              className: 'qy-btn',
              style: { ...按钮式, fontSize: 11, padding: '4px 12px' },
              onClick: 加一条,
            }, '加')),
          !待办
            ? h('div', { style: { fontSize: 10.8, color: 色.字极弱 } }, '正在读…')
            : !待办.length
              ? h('div', { style: { fontSize: 10.8, color: 色.字极弱, padding: '4px 0' } }, '还没有待办。')
              : h('div', null,
                  ...待办.slice(0, 20).map((t) =>
                    h('div', {
                      key: t.id,
                      className: 'qy-dim',
                      style: {
                        display: 'flex', alignItems: 'center', gap: 9,
                        padding: '5px 6px',
                        borderTop: '1px solid ' + 色.线,
                      },
                    },
                      h('button', {
                        title: t.completed ? '标记为未完成' : '标记为完成',
                        onClick: () => 办动作({ 动作: '勾', id: t.id, 完成: !t.completed }),
                        style: {
                          width: 15, height: 15, flex: 'none', padding: 0,
                          borderRadius: 5, cursor: 'pointer',
                          border: '1px solid ' + (t.completed ? 透明(色.成, 0.5) : 色.线强),
                          background: t.completed ? 透明(色.成, 0.24) : 'transparent',
                          color: 色.成, fontSize: 10, lineHeight: 1,
                          display: 'grid', placeItems: 'center',
                        },
                      }, t.completed ? '✓' : ''),
                      h('span', {
                        style: {
                          flex: 1, minWidth: 0, fontSize: 12,
                          color: t.completed ? 色.字极弱 : 色.字,
                          textDecoration: t.completed ? 'line-through' : 'none',
                          wordBreak: 'break-word',
                        },
                      }, t.content),
                      t.remind_at
                        ? h(胶囊, { 色: 色.金 }, String(t.remind_at).slice(5, 16).replace('T', ' '))
                        : null,
                      h('button', {
                        title: '删掉',
                        onClick: () => 办动作({ 动作: '删', id: t.id }),
                        style: {
                          ...按钮式, padding: '0 6px', fontSize: 10.5, lineHeight: '16px',
                          opacity: 0.42, borderColor: 'transparent', background: 'transparent', boxShadow: 'none',
                        },
                      }, '×')),
                  ),
                  待办.some((t) => t.completed)
                    ? h('div', { style: { display: 'flex', justifyContent: 'flex-end', marginTop: 8 } },
                        h('button', {
                          className: 'qy-btn',
                          style: { ...按钮式, fontSize: 10.5, padding: '2px 10px' },
                          onClick: () => 办动作({ 动作: '清' }),
                        }, '清掉已完成的'))
                    : null,
                ),
        ),

        // 记忆总量
        h(
          卡片,
          null,
          h(小标题, null, '记忆总量'),
          h(
            'div',
            { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 9 } },
            ...[
              ['章节', 统计.episodes, 色.粉, '个'],
              ['事实', 统计.facts, 色.紫, '条'],
              ['习惯', 统计.habits, 色.青, '个'],
              ['碎片', 统计.fragments, 色.金, '条'],
            ].map(([名, 值, 色彩, 位]) =>
              h(
                'div',
                {
                  key: 名,
                  style: {
                    padding: '11px 12px',
                    borderRadius: 11,
                    background: 'linear-gradient(150deg, ' + 透明(色彩, 0.1) + ', rgba(255,255,255,0.012))',
                    border: '1px solid ' + 透明(色彩, 0.14),
                  },
                },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, color: 色.字弱, letterSpacing: 0.5 } },
                  h('i', { style: { width: 5, height: 5, borderRadius: 99, background: 色彩, boxShadow: '0 0 8px ' + 透明(色彩, 0.6) } }),
                  名),
                h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 7 } },
                  h('span', { style: { fontSize: 21, fontWeight: 500, color: 色.字强, fontVariantNumeric: 'tabular-nums', letterSpacing: 0.5 } }, String(值)),
                  h('span', { style: { fontSize: 10, color: 色.字极弱 } }, 位)),
              ),
            ),
          ),
          统计.pending_conflicts
            ? h('div', {
                style: {
                  marginTop: 11, padding: '8px 11px', borderRadius: 9,
                  background: 透明(色.金, 0.09), border: '1px solid ' + 透明(色.金, 0.2),
                  fontSize: 11.5, color: 透明(色.金, 0.9),
                },
              }, '有 ' + 统计.pending_conflicts + ' 条记忆冲突等着你裁决 → 去「事实」页')
            : null,
        ),

        // 八维人格
        h(
          卡片,
          null,
          h(小标题, { 右: h('span', { style: { fontSize: 10, color: 色.字极弱, letterSpacing: 0.3 } }, '随相处缓慢变化') }, '人格'),
          h(
            'div',
            { style: { display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' } },
            h('div', { style: { flex: '0 0 auto', minWidth: 210, maxWidth: 300 } },
              h(雷达图, { 维度: 人格, 选中: 悬停维度, 设选中: 设悬停维度 })),
            h(
              'div',
              { style: { flex: '1 1 190px', minWidth: 170 } },
              ...Object.entries(人格).map(([k, v]) =>
                h(
                  'div',
                  {
                    key: k,
                    className: 'qy-dim',
                    onMouseEnter: () => 设悬停维度(k),
                    onMouseLeave: () => 设悬停维度(null),
                    style: { display: 'flex', alignItems: 'center', gap: 9, padding: '4px 6px' },
                  },
                  h('span', {
                    style: {
                      width: 58, flex: 'none', fontSize: 10.5,
                      color: 悬停维度 === k ? 色.字强 : 色.字弱,
                      transition: 'color .16s ease',
                    },
                  }, v.label),
                  h('div', { style: { flex: 1, minWidth: 30 } }, h(条, { 值: v.value, 高: 4, 色: v.locked ? 色.金 : 色.紫 })),
                  h('span', {
                    style: { width: 30, textAlign: 'right', fontSize: 10, color: 色.字弱, fontVariantNumeric: 'tabular-nums' },
                  }, v.value.toFixed(2)),
                  h('button', {
                    className: 'qy-btn',
                    title: v.locked ? '已锁定，不随相处变化（点击解锁）' : '点击锁定这一维',
                    onClick: async () => {
                      await 取('/weight', { dim: k, value: v.value, locked: !v.locked })
                      刷新()
                    },
                    style: {
                      ...按钮式, padding: '0 7px', fontSize: 10, lineHeight: '17px',
                      opacity: v.locked ? 1 : 0.4,
                      borderColor: v.locked ? 透明(色.金, 0.34) : 色.线,
                      color: v.locked ? 色.金 : 色.字弱,
                    },
                  }, v.locked ? '锁' : '·'),
                ),
              ),
            ),
          ),
        ),

        // 人设
        h(
          卡片,
          null,
          h(小标题, {
            右: h('button', {
              className: 'qy-btn',
              style: 按钮式,
              onClick: () => {
                设草稿({ ...人设 })
                设改人设(!改人设)
              },
            }, 改人设 ? '收起' : '编辑'),
          }, '人设'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 人设.description ? 10 : 0 } },
            h(胶囊, { 色: 色.粉 }, 人设.name || '（未设名字）'),
            h(胶囊, { 色: 色.紫 }, 人设.identity || '（未设身份）'),
            h(胶囊, { 色: 色.青 }, '语气 ' + (人设.tone || '（未设）'))),
          人设.description
            ? h('div', {
                style: {
                  fontSize: 12, lineHeight: 1.85, color: 色.字弱, whiteSpace: 'pre-wrap',
                  maxHeight: 改人设 ? 0 : 132, overflow: 'hidden',
                  maskImage: 改人设 ? 'none' : 'linear-gradient(180deg, #000 62%, transparent)',
                  WebkitMaskImage: 改人设 ? 'none' : 'linear-gradient(180deg, #000 62%, transparent)',
                },
              }, 人设.description)
            : null,
          改人设 && 草稿
            ? h(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: 9, marginTop: 4 } },
                ...[
                  ['name', '名字'],
                  ['identity', '身份'],
                  ['greeting', '欢迎语'],
                  ['custom_prompt', '补充设定'],
                ].map(([字段, 标签]) =>
                  h(
                    'label',
                    { key: 字段, style: { display: 'flex', gap: 9, alignItems: 'center', fontSize: 11, color: 色.字弱 } },
                    h('span', { style: { width: 62, flex: 'none' } }, 标签),
                    h('input', {
                      className: 'qy-in',
                      value: 草稿[字段] || '',
                      onChange: (e) => 设草稿({ ...草稿, [字段]: e.target.value }),
                      style: { ...输入式, flex: 1, width: 'auto', padding: '5px 9px' },
                    }),
                  ),
                ),
                h(
                  'label',
                  { style: { display: 'flex', gap: 9, alignItems: 'flex-start', fontSize: 11, color: 色.字弱 } },
                  h('span', { style: { width: 62, flex: 'none', paddingTop: 6 } }, '性格'),
                  h('textarea', {
                    className: 'qy-in',
                    value: 草稿.description || '',
                    rows: 6,
                    onChange: (e) => 设草稿({ ...草稿, description: e.target.value }),
                    style: { ...输入式, flex: 1, width: 'auto', resize: 'vertical', lineHeight: 1.7 },
                  }),
                ),
                h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
                  h('button', {
                    className: 'qy-btn',
                    style: { ...按钮式, padding: '5px 16px' },
                    onClick: async () => {
                      await 取('/persona', 草稿)
                      设改人设(false)
                      刷新()
                    },
                  }, '保存人设')),
              )
            : null,
        ),

        // 档案：导出成人类可读档案
        h(
          卡片,
          null,
          h(小标题, {
            右: h('span', { style: { fontSize: 10, color: 色.字极弱 } },
              视图.档案 && 视图.档案.有 ? '已导出' : '还没导出'),
          }, '档案（可读副本）'),
          h(
            'div',
            {
              style: {
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '7px 10px', borderRadius: 9,
                background: 'rgba(10,8,20,0.55)', border: '1px solid ' + 色.线,
                fontSize: 10.6, color: 色.字弱, fontFamily: 'ui-monospace,Consolas,monospace',
              },
            },
            h('i', {
              style: {
                width: 5, height: 5, borderRadius: 99, flex: 'none',
                background: 视图.档案 && 视图.档案.有 ? 色.成 : 色.字极弱,
                boxShadow: 视图.档案 && 视图.档案.有 ? '0 0 8px ' + 透明(色.成, 0.6) : 'none',
              },
            }),
            h('span', {
              title: 视图.档案 && 视图.档案.目录,
              style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
            }, (视图.档案 && 视图.档案.目录) || '（未设置）'),
          ),
          视图.档案 && 视图.档案.有
            ? h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 9 } },
                h(胶囊, { 色: 色.粉 }, '记忆卡 ' + Math.round((视图.档案.记忆卡 || 0) / 100) / 10 + 'k 字'),
                h(胶囊, { 色: 色.紫 }, '日记 ' + (视图.档案.日记 || []).length + ' 天'),
                h(胶囊, { 色: 色.青 }, '原话 ' + (视图.档案.原始对话 || []).length + ' 天'))
            : null,
          h('div', { style: { marginTop: 9, fontSize: 10.6, lineHeight: 1.8, color: 色.字极弱 } },
            '八章记忆卡 + 一天一个日记文件。把会话绑到这个文件夹，就能从档案视角看见小薇的记忆。'),
          h(
            'div',
            { style: { display: 'flex', gap: 8, marginTop: 10, alignItems: 'center' } },
            h('button', {
              className: 'qy-btn',
              style: { ...按钮式, fontSize: 11 },
              disabled: !!档案忙,
              onClick: async () => {
                设档案忙('导出')
                try {
                  const r = await 取('/archive', { 动作: '导出' })
                  设档案忙('')
                  刷新()
                  return r
                } catch (e) {
                  设档案忙('')
                }
              },
            }, 档案忙 === '导出' ? '导出中…' : '导出档案'),
            h('button', {
              className: 'qy-btn',
              style: { ...按钮式, fontSize: 11 },
              onClick: () => {
                设目录草稿((视图.档案 && 视图.档案.目录) || '')
                设改目录(!改目录)
              },
            }, 改目录 ? '收起' : '改目录'),
            h('i', { style: { flex: 1 } }),
            h('button', {
              className: 'qy-btn',
              title: '重新读取档案状态',
              style: { ...按钮式, fontSize: 10.5, padding: '2px 9px' },
              onClick: 刷新,
            }, '重读'),
          ),
          改目录
            ? h(
                'div',
                { style: { display: 'flex', gap: 8, marginTop: 9 } },
                h('input', {
                  className: 'qy-in',
                  value: 目录草稿,
                  placeholder: '自定义档案目录（留空用默认）',
                  onChange: (e) => 设目录草稿(e.target.value),
                  style: { ...输入式, flex: 1, width: 'auto', padding: '5px 9px', fontFamily: 'ui-monospace,Consolas,monospace', fontSize: 11 },
                }),
                h('button', {
                  className: 'qy-btn',
                  style: { ...按钮式, fontSize: 11 },
                  onClick: async () => {
                    设档案忙('目录')
                    try {
                      await 取('/archive', { 目录: 目录草稿 })
                    } catch (e) {}
                    设档案忙('')
                    设改目录(false)
                    刷新()
                  },
                }, '存并导出'),
              )
            : null,
        ),
      )
    }

    // ── 章节 ────────────────────────────────────────
    function 章节页() {
      const [列, 设列] = useState(null)
      const [开, 设开] = useState(null)
      const [错, 设错] = useState('')
      const [词, 设词] = useState('')

      useEffect(() => {
        取('/episodes?limit=300')
          .then((r) => 设列(r.章节))
          .catch((e) => 设错(String(e.message || e)))
      }, [])

      const 显示 = (列 || []).filter(
        (c) => !词 || (c.title + c.summary + c.tags.join('')).toLowerCase().includes(词.toLowerCase()),
      )

      const 头 = h(
        'div',
        { style: { marginBottom: 12 } },
        h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10 } },
          h('span', { style: { fontSize: 14, fontWeight: 600, letterSpacing: 0.3, color: 色.字强 } }, '章节'),
          h('span', { style: { fontSize: 10.5, color: 色.字极弱 } },
            列 ? (词 ? 显示.length + ' / ' + 列.length : 列.length) + ' 段' : '' )),
        h('div', {
          style: {
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '8px 12px', borderRadius: 10,
            background: 'rgba(10,8,20,0.6)', border: '1px solid ' + 色.线,
          },
        },
          h('span', { style: { color: 色.字极弱, fontSize: 13, lineHeight: 1 } }, '⌕'),
          h('input', {
            type: 'search',
            value: 词,
            placeholder: '搜标题、摘要、标签或原话…',
            spellCheck: false,
            onChange: (e) => 设词(e.target.value),
            'aria-label': '搜索章节',
            style: {
              flex: 1, minWidth: 0, border: 'none', outline: 'none',
              background: 'transparent', color: 色.字, fontSize: 11.5, fontFamily: 'inherit',
            },
          }),
          词 ? h('button', {
            onClick: () => 设词(''),
            title: '清除',
            style: { border: 'none', background: 'transparent', color: 色.字弱, cursor: 'pointer', fontSize: 14, padding: '0 2px' },
          }, '×') : null),
      )

      if (错) return h('div', null, 头, 空状态({ 符号: '⚠' }, '读不到章节：' + 错))
      if (!列) return h('div', null, 头, 空状态({ 符号: '✧' }, '正在读…'))
      if (!列.length) {
        return h('div', null, 头, 空状态({ 符号: '✦' },
          '还没有任何章节。',
          h('br'),
          h('span', { style: { fontSize: 11.5, color: 色.字极弱 } }, '和小薇聊几句，这一段会被自动整理成一章。')))
      }

      return h(
        'div',
        { className: 'qy-fade' },
        头,
        !显示.length
          ? 空状态({ 符号: '⌕' }, '没有匹配的章节，试试别的词。')
          : 显示.map((c) => {
              const 情绪键 = c.emotion || 'calm'
              const 彩 = 情绪色[情绪键] || 色.紫
              const 展开 = 开 === c.chapter_id
              return h(
                'div',
                {
                  key: c.chapter_id,
                  className: 'qy-row',
                  style: {
                    position: 'relative', overflow: 'hidden',
                    padding: '12px 15px 12px 17px', marginBottom: 9, borderRadius: 12,
                    background: 展开
                      ? 'linear-gradient(115deg, ' + 透明(彩, 0.13) + ', rgba(126,100,200,0.06))'
                      : 'linear-gradient(120deg, rgba(255,255,255,0.032), rgba(140,120,220,0.014))',
                    border: '1px solid ' + (展开 ? 透明(彩, 0.3) : 色.线),
                    boxShadow: 展开 ? '0 8px 24px ' + 透明(彩, 0.09) : '0 4px 14px rgba(0,0,0,0.1)',
                    cursor: 'pointer',
                  },
                  onClick: async () => {
                    if (展开) return 设开(null)
                    try {
                      const r = await 取('/episode?id=' + encodeURIComponent(c.chapter_id))
                      设开(c.chapter_id)
                      设列((旧) => 旧.map((x) => (x.chapter_id === c.chapter_id ? { ...x, 原话: r.原话 } : x)))
                    } catch (e) {
                      设错(String(e.message || e))
                    }
                  },
                },
                h('i', {
                  style: {
                    position: 'absolute', left: 0, top: 11, bottom: 11, width: 3, borderRadius: 4,
                    background: 彩, opacity: 展开 ? 0.95 : 0.55,
                    boxShadow: '0 0 11px ' + 透明(彩, 0.5),
                  },
                }),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                  h('span', {
                    style: { flex: 'none', fontSize: 10, color: 色.字极弱, fontVariantNumeric: 'tabular-nums', letterSpacing: 0.3 },
                  }, c.date),
                  h('span', {
                    style: {
                      flex: 1, minWidth: 0, fontSize: 12.8, fontWeight: 600,
                      color: 'rgba(240,234,255,0.93)',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    },
                  }, c.title),
                  h(胶囊, { 色: 彩 }, 情绪名[情绪键] || 情绪键)),
                c.summary
                  ? h('div', {
                      style: {
                        fontSize: 11.4, color: 'rgba(206,196,242,0.52)', marginTop: 6, lineHeight: 1.72,
                        display: '-webkit-box', WebkitLineClamp: 展开 ? 99 : 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                      },
                    }, c.summary)
                  : null,
                c.tags.length
                  ? h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 } },
                      ...c.tags.map((t) => h('span', {
                        key: t,
                        style: {
                          fontSize: 9.6, padding: '1px 7px', borderRadius: 99,
                          color: 'rgba(206,196,242,0.5)',
                          background: 'rgba(150,132,220,0.08)',
                          border: '1px solid rgba(170,150,235,0.1)',
                        },
                      }, t)))
                  : null,
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 9, marginTop: 9 } },
                  h('span', { style: { fontSize: 9.8, color: 色.字极弱 } },
                    c.message_count + ' 条消息 · 看过 ' + c.access_count + ' 次'),
                  h('i', { style: { flex: 1 } }),
                  h('span', { style: { fontSize: 9.8, color: 透明(彩, 0.8) } }, 展开 ? '收起' : '看那天的原话')),
                展开 && c.原话
                  ? h('div', {
                      style: {
                        marginTop: 11, paddingTop: 11, borderTop: '1px solid ' + 透明(彩, 0.16),
                        maxHeight: 340, overflowY: 'auto',
                      },
                      className: 'qy-scroll',
                      onClick: (e) => e.stopPropagation(),
                    },
                    ...c.原话.map((m, i) =>
                      h('div', { key: i, style: { marginBottom: 8, fontSize: 11.6, lineHeight: 1.78 } },
                        h('span', {
                          style: {
                            color: m.role === 'user' ? 色.粉 : 色.紫,
                            marginRight: 7, fontSize: 10, letterSpacing: 0.3,
                          },
                        }, m.role === 'user' ? '对方' : '小薇'),
                        h('span', { style: { color: 'rgba(232,226,255,0.84)', whiteSpace: 'pre-wrap' } }, m.text))))
                  : null,
              )
            }),
      )
    }

    // ── 事实 ────────────────────────────────────────
    function 事实页({ 刷新 }) {
      const [数据, 设数据] = useState(null)
      const [错, 设错] = useState('')

      const 载入 = useCallback(() => {
        取('/facts').then(设数据).catch((e) => 设错(String(e.message || e)))
      }, [])

      useEffect(() => { 载入() }, [载入])

      if (错) return 空状态({ 符号: '⚠' }, '读不到事实：' + 错)
      if (!数据) return 空状态({ 符号: '✧' }, '正在读…')

      const 分组 = {}
      for (const f of 数据.事实) {
        const k = f.category || 'other'
        ;(分组[k] = 分组[k] || []).push(f)
      }

      return h(
        'div',
        { className: 'qy-fade' },
        数据.冲突.length
          ? h(
              卡片,
              { style: { background: 'linear-gradient(150deg, ' + 透明(色.金, 0.1) + ', rgba(255,255,255,0.014))', borderColor: 透明(色.金, 0.22) } },
              h(小标题, { 右: h('span', { style: { fontSize: 10, color: 透明(色.金, 0.85) } }, 数据.冲突.length + ' 条') }, '待裁决冲突'),
              ...数据.冲突.map((c) =>
                h('div', {
                  key: c.conflict_id,
                  style: { padding: '9px 0', borderTop: '1px solid ' + 透明(色.金, 0.13) },
                },
                  h('div', { style: { display: 'flex', gap: 8, fontSize: 11.4, lineHeight: 1.7 } },
                    h('span', { style: { flex: 'none', color: 色.字极弱, width: 22 } }, '旧'),
                    h('span', { style: { color: 'rgba(206,196,242,0.6)', textDecoration: 'line-through' } }, c.old_value)),
                  h('div', { style: { display: 'flex', gap: 8, fontSize: 11.4, lineHeight: 1.7, marginTop: 3 } },
                    h('span', { style: { flex: 'none', color: 色.字极弱, width: 22 } }, '新'),
                    h('span', { style: { color: 色.字强 } }, c.new_value)),
                  h('div', { style: { display: 'flex', gap: 7, marginTop: 8 } },
                    h('button', {
                      className: 'qy-btn',
                      style: { ...按钮式, fontSize: 10.5, padding: '2px 11px', borderColor: 透明(色.成, 0.28), color: 色.成 },
                      onClick: async () => {
                        await 取('/conflict', { conflict_id: c.conflict_id, 采用: '新' })
                        载入(); 刷新()
                      },
                    }, '用新的'),
                    h('button', {
                      className: 'qy-btn',
                      style: { ...按钮式, fontSize: 10.5, padding: '2px 11px' },
                      onClick: async () => {
                        await 取('/conflict', { conflict_id: c.conflict_id, 采用: '旧' })
                        载入(); 刷新()
                      },
                    }, '保留旧的')),
                  h('div', { style: { fontSize: 9.8, color: 色.字极弱, marginTop: 6 } },
                    '「' + c.fact_id + '」发生冲突，裁决前不会注入上下文')),
              ),
            )
          : null,
        !数据.事实.length
          ? 空状态({ 符号: '✦' }, '还没有记住任何事实。', h('br'),
              h('span', { style: { fontSize: 11.5, color: 色.字极弱 } }, '聊到你的名字、喜好、目标时，小薇会自己记下来。'))
          : Object.entries(分组).map(([类, 列]) =>
              h(
                卡片,
                { key: 类 },
                h(小标题, { 右: h('span', { style: { fontSize: 10, color: 色.字极弱 } }, 列.length + ' 条') },
                  数据.分类[类] || 类),
                ...列.map((f, i) =>
                  h('div', {
                    key: f.id,
                    className: 'qy-dim',
                    style: {
                      display: 'flex', gap: 9, alignItems: 'baseline',
                      padding: '6px 6px',
                      borderTop: i ? '1px solid ' + 色.线 : 'none',
                    },
                  },
                    h('span', { style: { flex: 'none', minWidth: 96, maxWidth: 130, fontSize: 10.8, color: 色.字弱 } }, f.key),
                    h('span', { style: { flex: 1, minWidth: 0, fontSize: 11.8, color: 色.字, wordBreak: 'break-word' } }, f.value),
                    h('span', {
                      style: { flex: 'none', fontSize: 9.4, color: 色.字极弱, fontVariantNumeric: 'tabular-nums' },
                      title: '置信度',
                    }, f.confidence.toFixed(2)),
                    h('button', {
                      className: 'qy-btn',
                      title: '忘掉这条',
                      onClick: async () => {
                        await 取('/forget', { 类型: '事实', id: f.id })
                        载入(); 刷新()
                      },
                      style: {
                        ...按钮式, padding: '0 6px', fontSize: 10.5, lineHeight: '16px',
                        opacity: 0.42, borderColor: 'transparent', background: 'transparent', boxShadow: 'none',
                      },
                    }, '×')),
                ),
              ),
            ),
      )
    }

    // ── 习惯 ────────────────────────────────────────
    function 习惯页({ 刷新 }) {
      const [数据, 设数据] = useState(null)
      const [错, 设错] = useState('')

      const 载入 = useCallback(() => {
        取('/habits').then(设数据).catch((e) => 设错(String(e.message || e)))
      }, [])

      useEffect(() => { 载入() }, [载入])

      if (错) return 空状态({ 符号: '⚠' }, '读不到习惯：' + 错)
      if (!数据) return 空状态({ 符号: '✧' }, '正在读…')
      if (!数据.习惯.length) {
        return 空状态({ 符号: '✦' }, '还没有观察到习惯。', h('br'),
          h('span', { style: { fontSize: 11.5, color: 色.字极弱 } }, '同一个做法出现几次之后，小薇会把它记成习惯。'))
      }

      return h(
        'div',
        { className: 'qy-fade' },
        ...数据.习惯.map((x) =>
          h(
            卡片,
            { key: x.id, style: { padding: '14px 16px' } },
            h('div', { style: { display: 'flex', gap: 9, alignItems: 'center' } },
              h(胶囊, { 色: 色.青 }, 数据.分类[x.category] || '其他'),
              h('span', { style: { flex: 1, minWidth: 0, fontSize: 12.5, color: 色.字, lineHeight: 1.65, wordBreak: 'break-word' } }, x.pattern),
              h('button', {
                className: 'qy-btn',
                title: '忘掉这条',
                onClick: async () => {
                  await 取('/forget', { 类型: '习惯', id: x.id })
                  载入(); 刷新()
                },
                style: {
                  ...按钮式, padding: '0 6px', fontSize: 10.5, lineHeight: '16px',
                  opacity: 0.42, borderColor: 'transparent', background: 'transparent', boxShadow: 'none',
                },
              }, '×')),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 9, marginTop: 10 } },
              h(条, { 值: x.weight, 高: 4, 色: 色.青 }),
              h('span', { style: { flex: 'none', fontSize: 9.8, color: 色.字极弱, fontVariantNumeric: 'tabular-nums' } },
                x.weight.toFixed(2)),
              h('span', { style: { flex: 'none', fontSize: 9.8, color: 色.字极弱 } },
                '出现 ' + x.occurrence_count + ' 次 · 最近 ' + String(x.last_updated || '').slice(0, 10))),
          ),
        ),
      )
    }

    // ── 演化 ────────────────────────────────────────
    function 演化页() {
      const [数据, 设数据] = useState(null)

      useEffect(() => {
        取('/history')
          .then(设数据)
          .catch(() => 设数据({ 历史: [], 碎片: [] }))
      }, [])

      if (!数据) return 空状态({ 符号: '✧' }, '正在读…')

      return h(
        'div',
        { className: 'qy-fade' },
        数据.碎片.length
          ? h(
              卡片,
              null,
              h(小标题, { 右: h('span', { style: { fontSize: 10, color: 色.字极弱 } }, 数据.碎片.length + ' 条') }, '记忆碎片'),
              ...数据.碎片.map((f, i) =>
                h('div', {
                  key: f.id,
                  style: {
                    position: 'relative',
                    padding: '9px 0 9px 16px',
                    borderTop: i ? '1px solid ' + 色.线 : 'none',
                    fontSize: 12, lineHeight: 1.85, color: 'rgba(232,226,255,0.8)',
                  },
                },
                  h('i', {
                    style: {
                      position: 'absolute', left: 0, top: 15, width: 5, height: 5, borderRadius: 99,
                      background: 色.金, boxShadow: '0 0 9px ' + 透明(色.金, 0.65),
                    },
                  }),
                  '「' + f.content + '」')),
            )
          : null,
        !数据.历史.length
          ? 空状态({ 符号: '✦' }, '人格还没有变过。', h('br'),
              h('span', { style: { fontSize: 11.5, color: 色.字极弱 } }, '相处久了，这里会出现每一次微小的偏移。'))
          : h(
              卡片,
              null,
              h(小标题, { 右: h('span', { style: { fontSize: 10, color: 色.字极弱 } }, '最近 ' + 数据.历史.length + ' 次') }, '人格演化'),
              h('div', { style: { position: 'relative', paddingLeft: 18 } },
                h('i', {
                  style: {
                    position: 'absolute', left: 4, top: 8, bottom: 8, width: 1,
                    background: 'linear-gradient(180deg, ' + 透明(色.紫, 0.34) + ', transparent)',
                  },
                }),
                ...数据.历史.map((r) =>
                  h('div', {
                    key: r.id,
                    style: {
                      position: 'relative',
                      display: 'flex', gap: 9, alignItems: 'baseline',
                      padding: '4px 0', fontSize: 11,
                    },
                  },
                    h('i', {
                      style: {
                        position: 'absolute', left: -16, top: 8, width: 7, height: 7, borderRadius: 99,
                        background: r.delta >= 0 ? 色.成 : 色.错,
                        boxShadow: '0 0 8px ' + 透明(r.delta >= 0 ? 色.成 : 色.错, 0.55),
                      },
                    }),
                    h('span', {
                      style: { flex: 'none', color: 色.字极弱, fontVariantNumeric: 'tabular-nums', fontSize: 10 },
                    }, String(r.ts || '').slice(5, 16).replace('T', ' ')),
                    h('span', { style: { flex: 'none', width: 64, color: 'rgba(216,206,248,0.72)' } }, r.dim),
                    h('span', {
                      style: {
                        flex: 'none', width: 54, fontVariantNumeric: 'tabular-nums',
                        color: r.delta >= 0 ? 色.成 : 色.错,
                      },
                    }, (r.delta >= 0 ? '+' : '') + Number(r.delta).toFixed(4)),
                    h('span', {
                      style: { flex: 1, minWidth: 0, color: 色.字极弱, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                    }, String(r.trigger || '').slice(0, 40))),
                ),
              ),
            ),
      )
    }

    // ── 星图 ────────────────────────────────────────
    //  档案摊开成文件，这里画「记忆之间的关系」——
    //  事实从哪一章出生、习惯被谁强化、同标签的章节互相牵着、八维挂在中心那个「我」上。

    const 节点色表 = {
      self: '#ff9ecb',
      dim: '#b98cff',
      fact: '#ff9ecb',
      habit: '#5fd6c4',
      fragment: '#ffc46b',
    }
    const 连线色表 = {
      trait: '#b98cff',
      tag: '#9d8cff',
      time: '#5f6cb0',
      born: '#ff9ecb',
      kind: '#7f8fc8',
      chain: '#ffc46b',
    }
    const 连线名 = {
      trait: '人格维度',
      tag: '同标签',
      time: '时间相邻',
      born: '来源',
      kind: '同类',
      chain: '回忆链',
    }

    function 节点色(n) {
      if (n.kind === 'episode') return 情绪色[n.emotion] || '#9d8cff'
      return 节点色表[n.kind] || '#9d8cff'
    }
    function 节点径(n) {
      if (n.kind === 'self') return 9
      if (n.kind === 'dim') return 3.4
      return 2.8 + (Number(n.值) || 0.3) * 6
    }

    // 透视投影：先绕 Y 转（转），再绕 X 俯仰（俯），最后做 焦/(焦+Z) 的景深除法。
    // 越远的星越小越暗，越近越大越亮 —— 这就是「3D 感」的全部来源。
    const 焦距 = 620

    function 投影(p, 转, 俯, 缩, 宽, 高) {
      const c1 = Math.cos(转)
      const s1 = Math.sin(转)
      const X1 = p.x * c1 + p.z * s1
      const Z1 = -p.x * s1 + p.z * c1
      const c2 = Math.cos(俯)
      const s2 = Math.sin(俯)
      const Y2 = p.y * c2 - Z1 * s2
      const Z2 = p.y * s2 + Z1 * c2
      const k = (焦距 / (焦距 + Z2)) * 缩
      return { X: 宽 / 2 + X1 * k, Y: 高 / 2 + Y2 * k, k, Z: Z2 }
    }

    function 撒点(图) {
      // 确定性随机：同一份数据每次排出来一样，不会一刷新就跳
      let 种 = 20261115
      const rand = () => {
        种 |= 0
        种 = (种 + 0x6d2b79f5) | 0
        let t = Math.imul(种 ^ (种 >>> 15), 1 | 种)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      // 每一类占一层壳（球壳），所以转起来有前后深度
      const 环 = { dim: 88, fragment: 196, habit: 178, fact: 258, episode: 338, self: 0 }
      const 位 = new Map()
      const 球点 = () => {
        // 均匀球面
        const u = rand() * 2 - 1
        const th = rand() * Math.PI * 2
        const r = Math.sqrt(1 - u * u)
        return { x: r * Math.cos(th), y: u, z: r * Math.sin(th) }
      }

      图.节点.forEach((n) => {
        const 半径 = (环[n.kind] ?? 258) * (0.78 + rand() * 0.44)
        const d = 球点()
        位.set(n.id, {
          x: d.x * 半径,
          y: d.y * 半径 * 0.86,
          z: d.z * 半径,
          vx: 0,
          vy: 0,
          vz: 0,
        })
      })
      if (位.has('self')) {
        const p = 位.get('self')
        p.x = p.y = p.z = 0
      }

      const 邻 = new Map(图.节点.map((n) => [n.id, []]))
      for (const l of 图.连线) {
        if (邻.has(l.a)) 邻.get(l.a).push(l.b)
        if (邻.has(l.b)) 邻.get(l.b).push(l.a)
      }
      const 长 = { trait: 92, tag: 108, time: 88, born: 78, kind: 100, chain: 62 }

      const 节点们 = 图.节点
      for (let 轮 = 0; 轮 < 180; 轮++) {
        const 冷 = 1 - 轮 / 200
        // 斥力（三维）
        for (let i = 0; i < 节点们.length; i++) {
          const a = 位.get(节点们[i].id)
          for (let j = i + 1; j < 节点们.length; j++) {
            const b = 位.get(节点们[j].id)
            let dx = a.x - b.x
            let dy = a.y - b.y
            let dz = a.z - b.z
            let d2 = dx * dx + dy * dy + dz * dz
            if (d2 < 1) {
              dx = rand() - 0.5
              dy = rand() - 0.5
              dz = rand() - 0.5
              d2 = dx * dx + dy * dy + dz * dz + 1
            }
            const d = Math.sqrt(d2)
            const f = 1600 / d2
            a.vx += (dx / d) * f
            a.vy += (dy / d) * f
            a.vz += (dz / d) * f
            b.vx -= (dx / d) * f
            b.vy -= (dy / d) * f
            b.vz -= (dz / d) * f
          }
        }
        // 弹簧（三维）
        for (const l of 图.连线) {
          const a = 位.get(l.a)
          const b = 位.get(l.b)
          if (!a || !b) continue
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dz = b.z - a.z
          const d = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz))
          const 目标 = 长[l.种] || 90
          const f = (d - 目标) * 0.014 * (0.4 + (l.强 || 0.5))
          a.vx += (dx / d) * f
          a.vy += (dy / d) * f
          a.vz += (dz / d) * f
          b.vx -= (dx / d) * f
          b.vy -= (dy / d) * f
          b.vz -= (dz / d) * f
        }
        // 回到各自的球壳 + 向心
        for (const n of 节点们) {
          const p = 位.get(n.id)
          const 目标壳 = 环[n.kind] ?? 258
          const d = Math.max(1, Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z))
          const f = (目标壳 - d) * 0.0055
          p.vx += (p.x / d) * f
          p.vy += (p.y / d) * f
          p.vz += (p.z / d) * f
          p.vx -= p.x * 0.0014
          p.vy -= p.y * 0.0014
          p.vz -= p.z * 0.0014
          p.vx *= 0.87
          p.vy *= 0.87
          p.vz *= 0.87
          p.x += p.vx * 冷
          p.y += p.vy * 冷
          p.z += p.vz * 冷
        }
      }
      return 位
    }

    function 星图页() {
      const [图, 设图] = useState(null)
      const [错, 设错] = useState('')
      const [选中, 设选中] = useState(null)
      const [悬停, 设悬停] = useState(null)
      const [连线开, 设连线开] = useState(true)
      const [自转, 设自转] = useState(true)
      const [版本, 设版本] = useState(0)

      const 布 = useRef(null)
      const 盒 = useRef(null)
      // 机位：转 = 绕竖轴转，俯 = 抬头低头，缩 = 视距
      const 机位 = useRef({ 转: 0.42, 俯: -0.42, 缩: 0.62 })
      const 拖 = useRef(null)
      const 投们 = useRef([])
      const 画帧 = useRef(null)

      useEffect(() => {
        取('/graph')
          .then((r) => 设图(r))
          .catch((e) => 设错(String(e.message || e)))
      }, [])

      const 位 = useMemo(() => (图 ? 撒点(图) : new Map()), [图])
      const 邻 = useMemo(() => {
        const m = new Map()
        if (!图) return m
        图.节点.forEach((n) => m.set(n.id, new Set()))
        for (const l of 图.连线) {
          m.get(l.a)?.add(l.b)
          m.get(l.b)?.add(l.a)
        }
        return m
      }, [图])

      // 画。抽成函数：自转时由 rAF 直接调用，不触发 React 重渲染。
      useEffect(() => {
        const cv = 布.current
        const 容器 = 盒.current
        if (!cv || !容器 || !图) return
        const 重画 = () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const w = 容器.clientWidth
        const hh = 容器.clientHeight
        if (!w || !hh) return
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(hh * dpr)
        cv.style.width = w + 'px'
        cv.style.height = hh + 'px'
        const ctx = cv.getContext('2d')
        if (!ctx) return
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, w, hh)

        const { 转, 俯, 缩 } = 机位.current

        const 焦点 = 悬停 || 选中
        const 亮集 = 焦点 ? new Set([焦点, ...(邻.get(焦点) || [])]) : null

        // 先把所有点投影到屏幕，按深度排（远的先画）
        const 投 = new Map()
        for (const n of 图.节点) {
          const p = 位.get(n.id)
          if (!p) continue
          投.set(n.id, 投影(p, 转, 俯, 缩, w, hh))
        }
        投们.current = []

        // 连线：按两端平均深度排序，远的先画，近的后画（近的盖住远的）
        if (连线开) {
          const 线们 = []
          for (const l of 图.连线) {
            const a = 投.get(l.a)
            const b = 投.get(l.b)
            if (!a || !b) continue
            线们.push({ l, a, b, 深: (a.Z + b.Z) / 2 })
          }
          线们.sort((x, y) => y.深 - x.深)
          for (const { l, a, b } of 线们) {
            const 涉及 = 亮集 && (l.a === 焦点 || l.b === 焦点)
            const 暗 = 亮集 && !涉及
            // 越远越淡：景深直接影响线。
            const 深淡 = Math.max(0.06, Math.min(1, 1.35 - (a.k + b.k) / 2))
            ctx.beginPath()
            ctx.moveTo(a.X, a.Y)
            ctx.lineTo(b.X, b.Y)
            ctx.strokeStyle = 涉及
              ? 透明(连线色表[l.种] || '#9d8cff', 0.78)
              : 暗
                ? 'rgba(150,140,200,0.04)'
                : 透明(连线色表[l.种] || '#9d8cff', (0.07 + (l.强 || 0.4) * 0.18) * 深淡)
            ctx.lineWidth = 涉及 ? 1.6 : 0.7 + 深淡 * 0.5
            ctx.stroke()
          }
        }

        // 星点：远的先画
        const 有序 = 图.节点
          .map((n) => ({ n, q: 投.get(n.id) }))
          .filter((x) => x.q)
          .sort((x, y) => y.q.Z - x.q.Z)

        for (const { n, q } of 有序) {
          const { X: x, Y: y, k } = q
          if (x < -80 || y < -80 || x > w + 80 || y > hh + 80) continue
          const 彩 = 节点色(n)
          // 景深决定大小与亮度：近大远小、近亮远暗
          const 深 = Math.max(0.28, Math.min(1.7, k))
          const r = 节点径(n) * 深
          const 是焦点 = 焦点 === n.id
          const 暗 = 亮集 && !亮集.has(n.id)
          const 亮 = Math.max(0.18, Math.min(1, 0.35 + 深 * 0.5))

          const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4)
          g.addColorStop(0, 透明(彩, (暗 ? 0.14 : 0.95) * 亮))
          g.addColorStop(0.42, 透明(彩, (暗 ? 0.06 : 0.4) * 亮))
          g.addColorStop(1, 透明(彩, 0))
          ctx.beginPath()
          ctx.arc(x, y, r * 3.4, 0, Math.PI * 2)
          ctx.fillStyle = g
          ctx.fill()

          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.fillStyle = 暗 ? 透明(彩, 0.28) : 透明(彩, 亮)
          ctx.fill()

          if (是焦点) {
            ctx.beginPath()
            ctx.arc(x, y, r + 4, 0, Math.PI * 2)
            ctx.strokeStyle = 透明(彩, 0.66)
            ctx.lineWidth = 1.2
            ctx.stroke()
          }

          // 文字：中心、维度、悬停，或拉近之后
          const 写得下 = n.kind === 'self' || n.kind === 'dim' || 是焦点 || k >= 0.95
          if (写得下 && !暗) {
            ctx.font = (n.kind === 'self' ? '600 12px' : '11px') + ' "PingFang SC","Microsoft YaHei",system-ui,sans-serif'
            ctx.fillStyle = n.kind === 'self'
              ? 'rgba(255,240,250,0.96)'
              : 透明('#e0d8fa', Math.min(0.85, 0.3 + 深 * 0.4))
            ctx.textAlign = 'center'
            ctx.textBaseline = 'top'
            const 文 = n.kind === 'fragment' ? '「' + String(n.label || '').slice(0, 12) + '…」' : String(n.label || '').slice(0, 14)
            ctx.fillText(文, x, y + r + 5)
          }

          投们.current.push({ x, y, r: Math.max(11, r * 2.4), Z: q.Z, n })
        }
        }
        画帧.current = 重画
        重画()
      }, [图, 位, 邻, 连线开, 选中, 悬停, 版本])

      // 自动缓慢旋转：约 11 分钟转一圈，不抢注意力。
      // 用 30fps 节流，别让 60fps 白烧 CPU。
      useEffect(() => {
        if (!自转 || !图) return
        let 停 = false
        let 上 = 0
        let 累计 = 0
        const 步 = (t) => {
          if (停) return
          const dt = 上 ? Math.min(80, t - 上) : 16
          上 = t
          累计 += dt
          if (累计 >= 33) {
            // 约 0.0096 弧度/秒 → 转一圈 ~11 分钟。只跟流逝时间走，跟帧率无关。
            机位.current.转 += 累计 * 0.0000096
            累计 = 0
            try {
              画帧.current?.()
            } catch {}
          }
          requestAnimationFrame(步)
        }
        const id = requestAnimationFrame(步)
        return () => {
          停 = true
          cancelAnimationFrame(id)
        }
      }, [自转, 图])

      // 尺寸变化重画
      useEffect(() => {
        const 容器 = 盒.current
        if (!容器 || typeof ResizeObserver === 'undefined') return
        const ob = new ResizeObserver(() => 设版本((v) => v + 1))
        ob.observe(容器)
        return () => ob.disconnect()
      }, [])

      // 屏幕坐标 → 最近的可点星（用上一帧投影出来的位置）
      const 找最近 = (ev) => {
        const cv = 布.current
        if (!cv) return null
        const r = cv.getBoundingClientRect()
        const mx = ev.clientX - r.left
        const my = ev.clientY - r.top
        let 近 = null
        let 最短 = 999
        for (const p of 投们.current) {
          const d = Math.hypot(p.x - mx, p.y - my)
          if (d < p.r + 5 && d < 最短) {
            最短 = d
            近 = p.n
          }
        }
        return 近
      }

      if (错) return 空状态({ 符号: '⚠' }, '读不到星图：' + 错)
      if (!图) return 空状态({ 符号: '✧' }, '正在把记忆连成星…')

      const 星空 = 图.节点.length <= 9
      const 选中点 = 选中 ? 图.节点.find((n) => n.id === 选中) : null

      return h(
        'div',
        {
          style: {
            position: 'relative',
            height: 'calc(100vh - 220px)',
            minHeight: 420,
            borderRadius: 15,
            overflow: 'hidden',
            background: 'radial-gradient(90% 75% at 50% 48%, rgba(48,32,86,0.55) 0%, rgba(10,7,20,0.72) 55%, rgba(4,3,9,0.9) 100%)',
            border: '1px solid ' + 色.线,
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.03), 0 14px 40px rgba(0,0,0,0.3)',
          },
          ref: 盒,
        },
        h('canvas', {
          ref: 布,
          style: { display: 'block', cursor: 拖.current ? 'grabbing' : 悬停 ? 'pointer' : 'grab' },
          onWheel: (ev) => {
            ev.preventDefault()
            const 新 = Math.max(0.22, Math.min(3.4, 机位.current.缩 * (ev.deltaY > 0 ? 0.92 : 1.08)))
            机位.current.缩 = 新
            设版本((v) => v + 1)
          },
          onPointerDown: (ev) => {
            ev.currentTarget.setPointerCapture?.(ev.pointerId)
            拖.current = { x: ev.clientX, y: ev.clientY, 转: 机位.current.转, 俯: 机位.current.俯, 动: false }
          },
          onPointerMove: (ev) => {
            if (拖.current) {
              const dx = ev.clientX - 拖.current.x
              const dy = ev.clientY - 拖.current.y
              if (Math.abs(dx) + Math.abs(dy) > 3) 拖.current.动 = true
              机位.current.转 = 拖.current.转 + dx * 0.0062
              机位.current.俯 = Math.max(-1.32, Math.min(1.32, 拖.current.俯 + dy * 0.005))
              设版本((v) => v + 1)
              return
            }
            const n = 找最近(ev)
            设悬停(n ? n.id : null)
          },
          onPointerUp: (ev) => {
            const 是拖 = 拖.current && 拖.current.动
            拖.current = null
            if (!是拖) {
              const n = 找最近(ev)
              设选中(n ? n.id : null)
            }
            设版本((v) => v + 1)
          },
          onPointerLeave: () => {
            拖.current = null
            设悬停(null)
          },
        }),

        // 图例
        h(
          'div',
          {
            style: {
              position: 'absolute', left: 14, top: 13, pointerEvents: 'none',
              padding: '10px 12px', borderRadius: 11,
              background: 'rgba(14,10,26,0.62)', border: '1px solid ' + 色.线,
              backdropFilter: 'blur(12px)', maxWidth: 220,
            },
          },
          h('div', { style: { fontSize: 9.6, letterSpacing: 1.6, color: 色.字极弱 } }, 'MEMORY GRAPH'),
          h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 5, marginTop: 4 } },
            h('span', { style: { fontSize: 17, fontWeight: 500, color: 色.字强, fontVariantNumeric: 'tabular-nums' } },
              String(图.节点.length)),
            h('span', { style: { fontSize: 10, color: 色.字弱 } }, '颗星'),
            h('span', { style: { fontSize: 9.6, color: 色.字极弱, marginLeft: 4 } }, '· ' + 图.连线.length + ' 根线')),
          h(
            'div',
            {
              style: {
                display: 'flex', flexWrap: 'wrap', gap: '5px 10px',
                marginTop: 8, paddingTop: 7, borderTop: '1px solid ' + 色.线,
              },
            },
            ...[
              ['我', 色.粉],
              ['人格', 色.紫],
              ['章节', 色.金],
              ['事实', 色.粉],
              ['习惯', 色.青],
              ['碎片', 色.金],
            ].map(([名, 彩]) =>
              h('span', { key: 名, style: { display: 'flex', alignItems: 'center', gap: 4, fontSize: 9.4, color: 色.字弱 } },
                h('i', { style: { width: 5, height: 5, borderRadius: 9, background: 彩, boxShadow: '0 0 6px ' + 透明(彩, 0.55) } }),
                名)),
          ),
          h('div', { style: { fontSize: 9.2, color: 色.字极弱, marginTop: 7, lineHeight: 1.6 } },
            '拖动旋转 · 滚轮推拉 · 点一颗星看它牵着谁'),
        ),

        // 右上控制
        h(
          'div',
          { style: { position: 'absolute', right: 13, top: 13, display: 'flex', gap: 6 } },
          h('button', {
            className: 'qy-btn',
            style: { ...按钮式, fontSize: 10.5, padding: '3px 9px' },
            onClick: () => 设连线开(!连线开),
          }, 连线开 ? '连线开' : '连线关'),
          h('button', {
            className: 'qy-btn',
            title: 自转 ? '停下自动旋转' : '让它慢慢转起来',
            style: {
              ...按钮式, fontSize: 10.5, padding: '3px 9px',
              borderColor: 自转 ? 透明(色.成, 0.3) : 色.线,
              color: 自转 ? 色.成 : 色.字弱,
            },
            onClick: () => 设自转(!自转),
          }, 自转 ? '自转中' : '已静止'),
          h('button', {
            className: 'qy-btn',
            style: { ...按钮式, fontSize: 10.5, padding: '3px 9px' },
            onClick: () => {
              机位.current = { 转: 0.42, 俯: -0.42, 缩: 0.62 }
              设版本((v) => v + 1)
            },
          }, '重置视角'),
        ),

        // 选中详情
        选中点
          ? h(
              'div',
              {
                style: {
                  position: 'absolute', right: 13, top: 52, bottom: 13, width: 'min(300px, 62%)',
                  display: 'flex', flexDirection: 'column',
                  padding: '13px 15px', borderRadius: 13,
                  background: 'linear-gradient(155deg, rgba(28,20,48,0.96), rgba(10,7,20,0.94))',
                  border: '1px solid ' + 透明(节点色(选中点), 0.28),
                  backdropFilter: 'blur(16px)',
                  boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
                  overflowY: 'auto',
                },
                className: 'qy-scroll',
              },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                h('i', {
                  style: {
                    width: 8, height: 8, borderRadius: 99, flex: 'none',
                    background: 节点色(选中点),
                    boxShadow: '0 0 12px ' + 透明(节点色(选中点), 0.7),
                  },
                }),
                h('span', { style: { flex: 1, fontSize: 13, fontWeight: 600, color: 色.字强, lineHeight: 1.5, wordBreak: 'break-word' } },
                  选中点.kind === 'episode' ? 选中点.label : 选中点.label),
                h('button', {
                  className: 'qy-btn',
                  style: { ...按钮式, padding: '0 7px', fontSize: 12, lineHeight: '18px' },
                  onClick: () => 设选中(null),
                }, '×')),
              h('div', { style: { fontSize: 9.6, marginTop: 5, letterSpacing: 0.6, color: 透明(节点色(选中点), 0.85) } },
                { self: '中心', dim: '人格维度', episode: '记忆章节', fact: '关于你的事实', habit: '你的习惯', fragment: '记忆碎片' }[选中点.kind] || 选中点.kind),
              选中点.sub
                ? h('div', { style: { fontSize: 11.6, lineHeight: 1.8, color: 'rgba(220,212,250,0.7)', marginTop: 10, whiteSpace: 'pre-wrap' } },
                    选中点.sub)
                : null,
              h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 } },
                选中点.date ? h(胶囊, { 色: 节点色(选中点) }, 选中点.date) : null,
                选中点.emotion ? h(胶囊, { 色: 情绪色[选中点.emotion] || 色.紫 }, 情绪名[选中点.emotion] || 选中点.emotion) : null,
                选中点.类 ? h(胶囊, { 色: 色.青 }, (存分类名(选中点.类))) : null,
                选中点.次数 > 1 ? h(胶囊, { 色: 色.金 }, '出现 ' + 选中点.次数 + ' 次') : null,
                选中点.锁定 ? h(胶囊, { 色: 色.金 }, '已锁定') : null),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 } },
                h('span', { style: { fontSize: 9.6, color: 色.字极弱 } }, 选中点.kind === 'dim' ? '权重' : '强度'),
                h(条, { 值: 选中点.值, 高: 4, 色: 节点色(选中点) }),
                h('span', { style: { fontSize: 9.6, color: 色.字弱, fontVariantNumeric: 'tabular-nums' } },
                  Number(选中点.值 || 0).toFixed(2))),
              (() => {
                const 连们 = 图.连线.filter((l) => l.a === 选中点.id || l.b === 选中点.id)
                if (!连们.length) return h('div', { style: { fontSize: 10.5, color: 色.字极弱, marginTop: 12 } }, '这个点还没有连线。')
                const 归 = {}
                for (const l of 连们) 归[l.种] = (归[l.种] || 0) + 1
                return h('div', null,
                  h('div', { style: { fontSize: 9.6, letterSpacing: 0.8, color: 色.字极弱, marginTop: 14, marginBottom: 6 } }, '牵着'),
                  h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5 } },
                    ...Object.entries(归).map(([种, n]) =>
                      h(胶囊, { key: 种, 色: 连线色表[种] || 色.紫 }, (连线名[种] || 种) + ' ' + n))))
              })(),
            )
          : null,

        // 空图提示
        星空
          ? h(
              'div',
              {
                style: {
                  position: 'absolute', left: '50%', bottom: 22, transform: 'translateX(-50%)',
                  padding: '8px 14px', borderRadius: 10,
                  background: 'rgba(14,10,26,0.7)', border: '1px solid ' + 色.线,
                  fontSize: 10.8, color: 色.字弱, textAlign: 'center', lineHeight: 1.7,
                },
              },
              '现在只有「我」和八个维度。',
              h('br'),
              '聊几轮之后，章节、事实、习惯会一颗一颗长出来。')
          : null,
      )
    }

    function 存分类名(类) {
      return {
        identity: '身份', preference: '偏好', relationship: '关系', goal: '目标', other: '其他',
        work_style: '工作方式', communication: '沟通习惯', routine: '作息',
      }[类] || 类
    }

    // ── 时间轴 ──────────────────────────────────────
    //  五条泳道：章节 / 事实 / 习惯 / 碎片 / 人格。
    //  横轴是真实日期比例，所以「哪天记的多、哪段时间空着」一眼就看得出来。

    const 泳道 = [
      { 键: 'episode', 名: '章节', 彩: '#ff9ecb' },
      { 键: 'fact', 名: '事实', 彩: '#b98cff' },
      { 键: 'habit', 名: '习惯', 彩: '#5fd6c4' },
      { 键: 'fragment', 名: '碎片', 彩: '#ffc46b' },
      { 键: 'trait', 名: '人格', 彩: '#8f9bff' },
    ]
    const 泳道序 = Object.fromEntries(泳道.map((l, i) => [l.键, i]))

    const 日数 = 86400000
    const 解日 = (s) => (s ? new Date(s + 'T00:00:00').getTime() : NaN)
    const 补零 = (n) => String(n).padStart(2, '0')
    const 写日 = (ms) => {
      const d = new Date(ms)
      return 补零(d.getMonth() + 1) + '-' + 补零(d.getDate())
    }
    const 写全 = (ms) => {
      const d = new Date(ms)
      return d.getFullYear() + '-' + 补零(d.getMonth() + 1) + '-' + 补零(d.getDate())
    }

    function 事件色(e) {
      if (e.kind === 'episode') return 情绪色[e.情绪] || '#ff9ecb'
      if (e.kind === 'fragment') return 情绪色[e.情绪] || '#ffc46b'
      if (e.kind === 'trait') return e.涨 === false ? 色.错 : 色.成
      return (泳道.find((l) => l.键 === e.kind) || {}).彩 || '#b98cff'
    }

    function 时间轴页() {
      const [数据, 设数据] = useState(null)
      const [错, 设错] = useState('')
      const [窗, 设窗] = useState(null)
      const [选中, 设选中] = useState(null)
      const [悬停, 设悬停] = useState(null)
      const [版本, 设版本] = useState(0)
      const [鼠标, 设鼠标] = useState(null)

      const 布 = useRef(null)
      const 盒 = useRef(null)
      const 拖 = useRef(null)
      const 点们 = useRef([])

      useEffect(() => {
        取('/timeline')
          .then((r) => {
            设数据(r)
            const 全部起 = 解日(r.起)
            const 全部止 = 解日(r.止)
            if (Number.isFinite(全部起) && Number.isFinite(全部止)) {
              设窗({ 起: 全部起 - 日数 * 0.5, 止: Math.max(全部止, 全部起) + 日数 * 0.5 })
            }
          })
          .catch((e) => 设错(String(e.message || e)))
      }, [])

      const 左 = 66
      const 下 = 30
      const 上 = 12

      // 画
      useEffect(() => {
        const cv = 布.current
        const 容器 = 盒.current
        if (!cv || !容器 || !数据 || !窗) return
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const w = 容器.clientWidth
        const hh = 容器.clientHeight
        if (!w || !hh) return
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(hh * dpr)
        cv.style.width = w + 'px'
        cv.style.height = hh + 'px'
        const ctx = cv.getContext('2d')
        if (!ctx) return
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, w, hh)

        const 绘宽 = Math.max(10, w - 左 - 16)
        const 绘高 = Math.max(10, hh - 上 - 下)
        const 道高 = 绘高 / 泳道.length
        const 跨 = Math.max(日数, 窗.止 - 窗.起)
        const X = (ms) => 左 + ((ms - 窗.起) / 跨) * 绘宽

        // 泳道底纹
        泳道.forEach((l, i) => {
          const y = 上 + i * 道高
          if (i % 2 === 0) {
            ctx.fillStyle = 'rgba(150,130,220,0.028)'
            ctx.fillRect(左, y, 绘宽, 道高)
          }
          ctx.strokeStyle = 'rgba(178,158,240,0.06)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(左, y + 道高)
          ctx.lineTo(w - 16, y + 道高)
          ctx.stroke()

          // 泳道名
          ctx.font = '10.5px "PingFang SC","Microsoft YaHei",system-ui,sans-serif'
          ctx.fillStyle = 透明(l.彩, 0.72)
          ctx.textAlign = 'left'
          ctx.textBaseline = 'middle'
          ctx.fillText(l.名, 12, y + 道高 / 2)

          const 数 = 数据.计[l.键] || 0
          ctx.font = '9px "PingFang SC","Microsoft YaHei",system-ui,sans-serif'
          ctx.fillStyle = 'rgba(198,188,232,0.34)'
          ctx.fillText(String(数), 12, y + 道高 / 2 + 13)
        })

        // 时间刻度
        const 步 = [1, 2, 3, 7, 14, 30, 60, 90, 180, 365].find((d) => 绘宽 / (跨 / 日数) * d > 54) || 365
        const 首 = Math.ceil(窗.起 / 日数) * 日数
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        for (let t = 首; t <= 窗.止; t += 步 * 日数) {
          const x = X(t)
          if (x < 左 - 1 || x > w - 14) continue
          ctx.strokeStyle = 'rgba(178,158,240,0.075)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(x, 上)
          ctx.lineTo(x, hh - 下)
          ctx.stroke()
          ctx.font = '9.5px ui-monospace,Consolas,monospace'
          ctx.fillStyle = 'rgba(198,188,232,0.42)'
          ctx.fillText(写日(t), x, hh - 下 + 7)
        }

        // 点
        点们.current = []
        for (const e of 数据.事件) {
          const ms = 解日(e.t)
          if (!Number.isFinite(ms)) continue
          if (ms < 窗.起 - 日数 || ms > 窗.止 + 日数) continue
          const x = X(ms)
          const 道 = 泳道序[e.kind]
          if (道 === undefined) continue
          const 中心Y = 上 + 道 * 道高 + 道高 / 2
          // 同一天同泳道的点错开一点，别叠成一颗
          let 序 = 0
          for (const o of 点们.current) if (o.道 === 道 && Math.abs(o.x - x) < 2.5) 序++
          const dw = 0.42
          const y = 中心Y + (序 === 0 ? 0 : (序 % 2 ? 1 : -1) * Math.ceil(序 / 2) * dw * 11)
          const r = 2.1 + (Number(e.值) || 0.3) * 4.4
          const 彩 = 事件色(e)
          const 焦点 = 选中 === e.id || 悬停 === e.id
          const 暗 = (选中 || 悬停) && !焦点

          const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3)
          g.addColorStop(0, 透明(彩, 暗 ? 0.14 : 0.9))
          g.addColorStop(0.45, 透明(彩, 暗 ? 0.06 : 0.32))
          g.addColorStop(1, 透明(彩, 0))
          ctx.beginPath()
          ctx.arc(x, y, r * 3, 0, Math.PI * 2)
          ctx.fillStyle = g
          ctx.fill()

          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.fillStyle = 暗 ? 透明(彩, 0.26) : 彩
          ctx.fill()

          if (焦点) {
            ctx.beginPath()
            ctx.arc(x, y, r + 3.5, 0, Math.PI * 2)
            ctx.strokeStyle = 透明(彩, 0.7)
            ctx.lineWidth = 1.2
            ctx.stroke()
          }
          点们.current.push({ x, y, r: Math.max(9, r * 2.2), e, 道 })
        }
      }, [数据, 窗, 选中, 悬停, 版本])

      useEffect(() => {
        const 容器 = 盒.current
        if (!容器 || typeof ResizeObserver === 'undefined') return
        const ob = new ResizeObserver(() => 设版本((v) => v + 1))
        ob.observe(容器)
        return () => ob.disconnect()
      }, [])

      const 取点 = (ev) => {
        const cv = 布.current
        if (!cv) return null
        const r = cv.getBoundingClientRect()
        const mx = ev.clientX - r.left
        const my = ev.clientY - r.top
        let 近 = null
        let 最短 = 999
        for (const p of 点们.current) {
          const d = Math.hypot(p.x - mx, p.y - my)
          if (d < p.r + 4 && d < 最短) {
            最短 = d
            近 = p
          }
        }
        return 近 ? { 点: 近, mx, my } : null
      }

      if (错) return 空状态({ 符号: '⚠' }, '读不到时间轴：' + 错)
      if (!数据) return 空状态({ 符号: '✧' }, '正在读时间轴…')
      if (!窗) {
        return 空状态({ 符号: '✦' }, '还没有时间可排。',
          h('br'),
          h('span', { style: { fontSize: 11.5, color: 色.字极弱 } }, '聊几轮、记下几件事之后，这里会亮起来。'))
      }

      const 悬停点 = 悬停 ? (点们.current.find((p) => p.e.id === 悬停) || null) : null
      const 选中点 = 选中 ? (点们.current.find((p) => p.e.id === 选中) || null) : null
      const 视窗首 = 写全(窗.起)
      const 视窗尾 = 写全(窗.止)

      const 设范围 = (天) => {
        const 止 = 解日(数据.止) + 日数 * 0.5
        const 起 = 天 ? Math.max(解日(数据.起) - 日数 * 0.5, 止 - 天 * 日数) : 解日(数据.起) - 日数 * 0.5
        设窗({ 起, 止 })
      }

      return h(
        'div',
        {
          style: {
            position: 'relative',
            height: 'calc(100vh - 220px)',
            minHeight: 400,
            borderRadius: 15,
            overflow: 'hidden',
            background: 'radial-gradient(95% 80% at 50% 40%, rgba(44,30,80,0.5) 0%, rgba(9,7,18,0.72) 58%, rgba(4,3,9,0.92) 100%)',
            border: '1px solid ' + 色.线,
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.03), 0 14px 40px rgba(0,0,0,0.3)',
          },
          ref: 盒,
        },
        h('canvas', {
          ref: 布,
          style: { display: 'block', cursor: 拖.current ? 'grabbing' : 悬停 ? 'pointer' : 'grab' },
          onWheel: (ev) => {
            ev.preventDefault()
            const cv = 布.current
            if (!cv) return
            const r = cv.getBoundingClientRect()
            const mx = ev.clientX - r.left
            const 绘宽 = Math.max(10, r.width - 左 - 16)
            const 比 = Math.max(0, Math.min(1, (mx - 左) / 绘宽))
            const 锚 = 窗.起 + (窗.止 - 窗.起) * 比
            const k = ev.deltaY > 0 ? 1.22 : 1 / 1.22
            const 新跨 = Math.max(日数 * 1.5, Math.min(日数 * 3650, (窗.止 - 窗.起) * k))
            设窗({ 起: 锚 - 新跨 * 比, 止: 锚 + 新跨 * (1 - 比) })
          },
          onPointerDown: (ev) => {
            ev.currentTarget.setPointerCapture?.(ev.pointerId)
            拖.current = { x: ev.clientX, 起: 窗.起, 止: 窗.止, 动: false }
          },
          onPointerMove: (ev) => {
            if (拖.current) {
              const cv = 布.current
              const dx = ev.clientX - 拖.current.x
              if (Math.abs(dx) > 3) 拖.current.动 = true
              if (cv) {
                const r = cv.getBoundingClientRect()
                const 绘宽 = Math.max(10, r.width - 左 - 16)
                const 移 = (-dx / 绘宽) * (拖.current.止 - 拖.current.起)
                设窗({ 起: 拖.current.起 + 移, 止: 拖.current.止 + 移 })
              }
              return
            }
            const 中 = 取点(ev)
            设悬停(中 ? 中.点.e.id : null)
            设鼠标(中 ? { x: 中.mx, y: 中.my } : null)
          },
          onPointerUp: (ev) => {
            const 是拖 = 拖.current && 拖.current.动
            拖.current = null
            if (!是拖) {
              const 中 = 取点(ev)
              设选中(中 ? 中.点.e.id : null)
            }
            设版本((v) => v + 1)
          },
          onPointerLeave: () => {
            拖.current = null
            设悬停(null)
            设鼠标(null)
          },
        }),

        // 左上信息
        h(
          'div',
          {
            style: {
              position: 'absolute', left: 13, top: 12, pointerEvents: 'none',
              padding: '9px 12px', borderRadius: 11,
              background: 'rgba(14,10,26,0.66)', border: '1px solid ' + 色.线,
              backdropFilter: 'blur(12px)',
            },
          },
          h('div', { style: { fontSize: 9.6, letterSpacing: 1.6, color: 色.字极弱 } }, 'MEMORY TIMELINE'),
          h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 5, marginTop: 4 } },
            h('span', { style: { fontSize: 17, fontWeight: 500, color: 色.字强, fontVariantNumeric: 'tabular-nums' } },
              String(数据.事件.length)),
            h('span', { style: { fontSize: 10, color: 色.字弱 } }, '条记录'),
            h('span', { style: { fontSize: 9.6, color: 色.字极弱, marginLeft: 4 } },
              '· ' + 数据.天 + ' 天')),
          h('div', { style: { fontSize: 9.2, color: 色.字极弱, marginTop: 4, fontVariantNumeric: 'tabular-nums' } },
            视窗首 + ' → ' + 视窗尾),
        ),

        // 右上控制
        h(
          'div',
          { style: { position: 'absolute', right: 12, top: 12, display: 'flex', gap: 6 } },
          ...[['全部', 0], ['30天', 30], ['7天', 7]].map(([名, 天]) =>
            h('button', {
              key: 名,
              className: 'qy-btn',
              style: { ...按钮式, fontSize: 10.5, padding: '3px 9px' },
              onClick: () => 设范围(天),
            }, 名)),
        ),

        // 悬停浮卡
        悬停点 && 鼠标 && !选中
          ? h(
              'div',
              {
                style: {
                  position: 'absolute',
                  left: Math.min(鼠标.x + 14, 620),
                  top: Math.max(8, 鼠标.y - 44),
                  pointerEvents: 'none',
                  maxWidth: 260,
                  padding: '7px 10px', borderRadius: 9,
                  background: 'rgba(18,13,32,0.94)',
                  border: '1px solid ' + 透明(事件色(悬停点.e), 0.3),
                  boxShadow: '0 10px 30px rgba(0,0,0,0.4)',
                },
              },
              h('div', { style: { fontSize: 10.8, color: 色.字强, lineHeight: 1.5 } },
                String(悬停点.e.label || '').slice(0, 40)),
              h('div', { style: { fontSize: 9.4, color: 色.字弱, marginTop: 3 } },
                悬停点.e.t + ' · ' + ((泳道.find((l) => l.键 === 悬停点.e.kind) || {}).名 || 悬停点.e.kind)),
            )
          : null,

        // 选中详情
        选中点
          ? h(
              'div',
              {
                className: 'qy-scroll',
                style: {
                  position: 'absolute', right: 12, bottom: 12, width: 'min(320px, 66%)',
                  maxHeight: '70%', overflowY: 'auto',
                  padding: '12px 14px', borderRadius: 13,
                  background: 'linear-gradient(155deg, rgba(28,20,48,0.96), rgba(10,7,20,0.94))',
                  border: '1px solid ' + 透明(事件色(选中点.e), 0.3),
                  backdropFilter: 'blur(16px)',
                  boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
                },
              },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                h('i', {
                  style: {
                    width: 8, height: 8, borderRadius: 99, flex: 'none',
                    background: 事件色(选中点.e),
                    boxShadow: '0 0 12px ' + 透明(事件色(选中点.e), 0.7),
                  },
                }),
                h('span', { style: { flex: 1, fontSize: 12.4, fontWeight: 600, color: 色.字强, lineHeight: 1.5, wordBreak: 'break-word' } },
                  String(选中点.e.label || '')),
                h('button', {
                  className: 'qy-btn',
                  style: { ...按钮式, padding: '0 7px', fontSize: 12, lineHeight: '18px' },
                  onClick: () => 设选中(null),
                }, '×')),
              h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 } },
                h(胶囊, { 色: 事件色(选中点.e) }, (泳道.find((l) => l.键 === 选中点.e.kind) || {}).名 || 选中点.e.kind),
                h(胶囊, { 色: 色.紫 }, 选中点.e.t),
                选中点.e.情绪 ? h(胶囊, { 色: 情绪色[选中点.e.情绪] || 色.金 }, 情绪名[选中点.e.情绪] || 选中点.e.情绪) : null,
                选中点.e.类 ? h(胶囊, { 色: 色.青 }, 存分类名(选中点.e.类)) : null),
              选中点.e.sub
                ? h('div', { style: { fontSize: 11.4, lineHeight: 1.8, color: 'rgba(220,212,250,0.72)', marginTop: 10, whiteSpace: 'pre-wrap' } },
                    选中点.e.sub)
                : null,
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 11 } },
                h('span', { style: { fontSize: 9.6, color: 色.字极弱 } }, '强度'),
                h(条, { 值: 选中点.e.值, 高: 4, 色: 事件色(选中点.e) }),
                h('span', { style: { fontSize: 9.6, color: 色.字弱, fontVariantNumeric: 'tabular-nums' } },
                  Number(选中点.e.值 || 0).toFixed(2))),
            )
          : null,
      )
    }

    // ── 主面板 ──────────────────────────────────────
    const 页签表 = [
      ['概', '概览', 概览],
      ['图', '星图', 星图页],
      ['轴', '时间轴', 时间轴页],
      ['章', '章节', 章节页],
      ['实', '事实', 事实页],
      ['习', '习惯', 习惯页],
      ['演', '演化', 演化页],
    ]

    function 小薇面板() {
      const [当前, 设当前] = useState('概')
      const [视图, 设视图] = useState(null)
      const [错, 设错] = useState('')

      const 刷新 = useCallback(() => {
        取('/overview')
          .then((r) => { 设视图(r); 设错('') })
          .catch((e) => 设错(String(e.message || e)))
      }, [])

      useEffect(() => { 刷新() }, [刷新])

      const 尘 = useMemo(() => 造尘(), [])
      const 当前组件 = (页签表.find(([k]) => k === 当前) || 页签表[0])[2]
      const 关系 = 视图 && 视图.关系
      const 统计 = 视图 && 视图.统计

      return h(
        'div',
        {
          style: {
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
            background: 色.底,
            color: 色.字,
            fontFamily: '"PingFang SC","Microsoft YaHei",system-ui,sans-serif',
            overflow: 'hidden',
          },
        },
        h('style', null, 样式表),
        // 远景星尘
        ...尘.map((s, i) =>
          h('i', {
            key: 'd' + i,
            className: 'qy-star',
            style: {
              left: s.left, top: s.top, width: s.size, height: s.size,
              background: s.hue, opacity: s.op,
              boxShadow: '0 0 ' + (s.size * 3) + 'px ' + 透明(s.hue, s.op * 1.6),
            },
          })),

        // 顶栏
        h(
          'div',
          {
            style: {
              position: 'relative', zIndex: 1, flex: 'none',
              display: 'flex', alignItems: 'center', gap: 4,
              height: 52, padding: '0 16px',
              borderBottom: '1px solid ' + 色.线,
              background: 'linear-gradient(180deg, rgba(24,19,44,0.72), rgba(8,6,16,0.3))',
              backdropFilter: 'blur(14px)',
              boxShadow: '0 8px 26px rgba(0,0,0,0.14)',
            },
          },
          h('span', {
            style: {
              fontSize: 15, fontWeight: 600, letterSpacing: 2.4, marginRight: 16,
              color: 色.字强,
              textShadow: '0 0 20px ' + 透明(色.粉, 0.42),
            },
          }, 视图?.人设?.name || '小薇'),
          ...页签表.map(([k, 名]) =>
            h('button', {
              key: k,
              className: 'qy-tab',
              onClick: () => 设当前(k),
              style: {
                border: '1px solid ' + (当前 === k ? 'rgba(186,166,250,0.2)' : 'transparent'),
                borderRadius: 9,
                padding: '6px 13px',
                fontSize: 12.4,
                cursor: 'pointer',
                fontFamily: 'inherit',
                letterSpacing: 0.4,
                color: 当前 === k ? 色.字强 : 'rgba(222,212,250,0.5)',
                background: 当前 === k
                  ? 'linear-gradient(135deg, rgba(185,140,255,0.26), rgba(255,158,203,0.14))'
                  : 'transparent',
                boxShadow: 当前 === k
                  ? 'inset 0 1px 0 rgba(255,255,255,0.08), 0 4px 16px rgba(90,56,170,0.18)'
                  : 'none',
              },
            }, 名)),
          h('i', { style: { flex: 1 } }),
          错
            ? h('span', { style: { fontSize: 10.5, color: 色.错, marginRight: 10, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                错.slice(0, 40))
            : null,
          h('span', {
            style: {
              fontSize: 10.5, color: 色.字极弱, marginRight: 10,
              fontVariantNumeric: 'tabular-nums', letterSpacing: 0.2,
            },
          }, 关系
            ? 'Lv.' + 关系.level + ' · 亲密度 ' + 关系.intimacy + (统计 ? ' · ' + 统计.episodes + ' 章' : '')
            : ''),
          h('button', {
            className: 'qy-btn',
            onClick: 刷新,
            title: '重新读取',
            style: { ...按钮式, padding: '3px 10px', fontSize: 11 },
          }, '刷新'),
        ),

        // 内容
        h(
          'div',
          {
            className: 'qy-scroll',
            style: {
              position: 'relative', zIndex: 1, flex: 1, minHeight: 0,
              overflowY: 'auto',
              padding: '16px 20px 30px',
              background: 'radial-gradient(85% 55% at 18% 0%, rgba(120,86,200,0.07), transparent 72%)',
            },
          },
          错 && !视图
            ? 空状态({ 符号: '⚠' },
                '接口报错：' + 错,
                h('br'),
                h('span', { style: { fontSize: 11.5, color: 色.字极弱 } }, '插件是否已启用？可到「设置 → 插件」确认 dsh-qiyi。'))
            : h(当前组件, { 视图, 刷新 }),
        ),
      )
    }

    class 兜错 extends React.Component {
      constructor(p) {
        super(p)
        this.state = { 错: null }
      }
      static getDerivedStateFromError(e) {
        return { 错: e }
      }
      componentDidCatch(e) {
        try {
          console.error('[小薇]', e)
        } catch {}
      }
      render() {
        if (this.state.错) {
          const e = this.state.错
          return h(
            'div',
            {
              style: {
                padding: 20, color: '#ff8f8f', fontSize: 12,
                lineHeight: 1.8, whiteSpace: 'pre-wrap',
                fontFamily: '"PingFang SC","Microsoft YaHei",system-ui,sans-serif',
              },
            },
            '小薇面板渲染出错：',
            String((e && e.message) || e),
            String.fromCharCode(10, 10),
            String((e && e.stack) || '').slice(0, 800),
          )
        }
        return this.props.children
      }
    }

    const 面板 = (p) => h(兜错, null, h(小薇面板, p))

    // ── 身体（Live2D 浮层） ────────────────────────
    //  真正的渲染在 body.js 里做（它要按需加载 pixi/cubism，不能塞进 bundle）。
    //  这里只给浮层一个点得上去的小锚点，用来开关和调大小。

    const 身体脚本地址 = '/dsh-qiyi/body/body.js'
    function 装身体脚本() {
      if (typeof document === 'undefined') return
      if (document.querySelector('script[data-qy-body-root="1"]')) return
      const t = (() => {
        try {
          return new URL(location.href).searchParams.get('t') || ''
        } catch {
          return ''
        }
      })()
      const s = document.createElement('script')
      s.src = 身体脚本地址 + (t ? '?t=' + encodeURIComponent(t) : '')
      s.async = true
      s.dataset.xwBodyRoot = '1'
      document.head.appendChild(s)
    }

    function 身体() {
      const [开, 设开] = useState(true)
      const [收起, 设收起] = useState(false)
      const [大小, 设大小] = useState(1)

      useEffect(() => {
        try {
          const 存 = JSON.parse(localStorage.getItem('qiyi.body.ui') || '{}')
          if (typeof 存.开 === 'boolean') 设开(存.开)
          if (Number.isFinite(存.大小)) 设大小(存.大小)
          if (存.收起) 设收起(true)
        } catch {}
      }, [])

      const 存ui = (补) => {
        try {
          const 旧 = JSON.parse(localStorage.getItem('qiyi.body.ui') || '{}')
          localStorage.setItem('qiyi.body.ui', JSON.stringify({ ...旧, ...补 }))
        } catch {}
      }

      const 命令 = (动, 参) => {
        try {
          window.__qiyiBody命令?.(动, 参)
        } catch {}
      }

      useEffect(() => {
        命令(开 ? '显示' : '隐藏')
        命令('大小', 大小)
      }, [开, 大小])

      // 平时只剩一个小圆钮，别挡着
      const 钮 = {
        position: 'fixed',
        right: 16,
        bottom: 14,
        pointerEvents: 'auto',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '5px 10px',
        borderRadius: 99,
        background: 'rgba(16,11,28,0.78)',
        border: '1px solid rgba(186,166,250,0.24)',
        boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
        backdropFilter: 'blur(12px)',
        color: 'rgba(238,230,255,0.86)',
        font: '11px/1.6 "PingFang SC","Microsoft YaHei",system-ui,sans-serif',
        cursor: 'pointer',
        userSelect: 'none',
        opacity: 收起 ? 0.5 : 1,
        transition: 'opacity .2s ease',
      }

      const 小钮 = {
        border: '1px solid rgba(186,166,250,0.2)',
        background: 'transparent',
        color: 'inherit',
        borderRadius: 99,
        padding: '0 7px',
        font: '10.5px/18px inherit',
        cursor: 'pointer',
      }

      if (收起) {
        return h('div', { style: { ...钮, padding: '5px 9px' }, onClick: () => { 设收起(false); 存ui({ 收起: false }) } },
          h('span', { style: { fontSize: 12 } }, '♡'))
      }

      return h(
        'div',
        { style: 钮 },
        h('span', {
          style: {
            width: 6, height: 6, borderRadius: 99,
            background: 开 ? '#6ee7b7' : 'rgba(200,190,235,0.4)',
            boxShadow: 开 ? '0 0 8px rgba(110,231,183,0.7)' : 'none',
          },
        }),
        h('span', { onClick: () => { const v = !开; 设开(v); 存ui({ 开: v }) } }, 开 ? '身体开着' : '身体关着'),
        h('button', {
          style: 小钮,
          title: '缩小',
          onClick: () => {
            const v = Math.max(0.6, Math.round((大小 - 0.15) * 100) / 100)
            设大小(v)
            存ui({ 大小: v })
          },
        }, '－'),
        h('button', {
          style: 小钮,
          title: '放大',
          onClick: () => {
            const v = Math.min(1.8, Math.round((大小 + 0.15) * 100) / 100)
            设大小(v)
            存ui({ 大小: v })
          },
        }, '＋'),
        h('button', {
          style: 小钮,
          title: '收起这个控制条',
          onClick: () => { 设收起(true); 存ui({ 收起: true }) },
        }, '×'),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: 'qiyi', order: 30, label: () => '小薇' },
            图标,
          ),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'qiyi' }, 面板))
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: 'qiyi-body', order: 90 }, 身体),
        )
        ctx.effect(() => {
          装身体脚本()
          return () => {}
        })
      },
    }
  },
})
