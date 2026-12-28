// 小薇 · 声音
//
// Edge TTS：直接说微软那个 readaloud 的 WebSocket 协议，不依赖任何 npm 包。
// Node 24 自带全局 WebSocket 和 crypto，所以只要联网就能出声。
//
// 音色都是微软的免费神经语音，中文推荐：
//   zh-CN-XiaoxiaoNeural  晓晓，温柔自然（默认）
//   zh-CN-XiaoyiNeural    晓伊，活泼年轻
//   zh-CN-YunxiNeural     云希，男声
//   zh-CN-YunyangNeural   云扬，男声播报
//   zh-CN-liaoning-XiaobeiNeural  东北话
//   zh-CN-shaanxi-XiaoniNeural    陕西话

import { createHash, randomUUID, randomBytes } from 'node:crypto'
import { request as httpsRequest } from 'node:https'

const 信任令牌 = '6A5AA1D4EAFF4E9FB37E23D68491D6F4'
const 端点 = 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1'
// Edge 客户端报的版本号，服务端会校验，跟 edge-tts 用一个值
const 客户端版本 = '1-130.0.2849.68'
// Windows 文件时间纪元（1601-01-01）到 Unix 纪元的秒数
const WIN_EPOCH = 11644473600n

export const 音色表 = {
  'zh-CN-XiaoxiaoNeural': '晓晓 · 温柔女声',
  'zh-CN-XiaoyiNeural': '晓伊 · 活泼女声',
  'zh-CN-YunxiNeural': '云希 · 少年男声',
  'zh-CN-YunyangNeural': '云扬 · 播报男声',
  'zh-CN-YunjianNeural': '云健 · 沉稳男声',
  'zh-CN-liaoning-XiaobeiNeural': '晓北 · 东北话',
  'zh-CN-shaanxi-XiaoniNeural': '晓妮 · 陕西话',
}

export const 默认音色 = 'zh-CN-XiaoxiaoNeural'

/** 生成 Sec-MS-GEC：5 分钟为一个窗口，把窗口起点和令牌一起哈希 */
function 算GEC(现在 = Date.now()) {
  const 秒 = BigInt(Math.floor(现在 / 1000)) + WIN_EPOCH
  const 窗口 = 秒 - (秒 % 300n)
  return createHash('sha256')
    .update(String(窗口) + 信任令牌, 'ascii')
    .digest('hex')
    .toUpperCase()
}

function 时间戳(现在 = Date.now()) {
  return new Date(现在).toISOString()
}

function 转义(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function 造SSML({ text, voice, rate = '+0%', pitch = '+0Hz', volume = '+0%' }) {
  return (
    "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='zh-CN'>" +
    `<voice name='${转义(voice)}'>` +
    `<prosody rate='${转义(rate)}' pitch='${转义(pitch)}' volume='${转义(volume)}'>` +
    转义(text) +
    '</prosody></voice></speak>'
  )
}

/** 情绪 → 语速/音调 */
export const 情绪语气 = {
  calm: { rate: '+0%', pitch: '+0Hz' },
  happy: { rate: '+8%', pitch: '+18Hz' },
  sad: { rate: '-10%', pitch: '-12Hz' },
  angry: { rate: '+14%', pitch: '+10Hz' },
  surprise: { rate: '+10%', pitch: '+26Hz' },
  shy: { rate: '-5%', pitch: '+10Hz' },
  pray: { rate: '-8%', pitch: '+0Hz' },
  sing: { rate: '+0%', pitch: '+14Hz' },
  tired: { rate: '-14%', pitch: '-8Hz' },
}

export function 取语气(情绪) {
  return 情绪语气[情绪] || 情绪语气.calm
}

// ── 手写 WebSocket ────────────────────────────────────
// Node 自带的 WebSocket 不允许自定义请求头，而 Edge 的 readaloud 端点
// 会检查 Origin / User-Agent，所以这里自己做 HTTP Upgrade 和帧编解码。
// 只实现用到的那一小撮：文本帧、二进制帧、ping、close。

const 表头 = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
  Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
  Pragma: 'no-cache',
  'Cache-Control': 'no-cache',
}

function 编帧(opcode, payload) {
  const 体 = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8')
  const 掩 = randomBytes(4)
  let 头
  if (体.length < 126) {
    头 = Buffer.from([0x80 | opcode, 0x80 | 体.length])
  } else if (体.length < 65536) {
    头 = Buffer.alloc(4)
    头[0] = 0x80 | opcode
    头[1] = 0x80 | 126
    头.writeUInt16BE(体.length, 2)
  } else {
    头 = Buffer.alloc(10)
    头[0] = 0x80 | opcode
    头[1] = 0x80 | 127
    头.writeBigUInt64BE(BigInt(体.length), 2)
  }
  const 加掩 = Buffer.from(体)
  for (let i = 0; i < 加掩.length; i++) 加掩[i] ^= 掩[i % 4]
  return Buffer.concat([头, 掩, 加掩])
}

/** 起一条带自定义头、能收发帧的 WebSocket 连接 */
function 连(地址, 回调) {
  const u = new URL(地址)
  const key = randomBytes(16).toString('base64')
  const req = httpsRequest({
    host: u.hostname,
    port: u.port || 443,
    path: u.pathname + u.search,
    method: 'GET',
    headers: {
      Host: u.host,
      Upgrade: 'websocket',
      Connection: 'Upgrade',
      'Sec-WebSocket-Key': key,
      'Sec-WebSocket-Version': '13',
      'Accept-Encoding': 'identity',
      ...表头,
    },
  })

  let 剩 = Buffer.alloc(0)
  let 分片 = []
  let 已开 = false
  let 关了 = false

  const 发 = (文本) => {
    if (!已开 || 关了) return
    try {
      req.socket.write(编帧(1, 文本))
    } catch {}
  }

  const 关 = () => {
    if (关了) return
    关了 = true
    try {
      req.socket.write(编帧(8, Buffer.from([0x03, 0xe8])))
    } catch {}
    try {
      req.destroy()
    } catch {}
  }

  req.on('upgrade', (res, socket, head) => {
    if (res.statusCode !== 101) {
      回调.onError(new Error('握手被拒：HTTP ' + res.statusCode))
      try { socket.destroy() } catch {}
      return
    }
    已开 = true
    socket.setNoDelay(true)
    if (head && head.length) 吃(head)

    socket.on('data', (d) => 吃(d))
    socket.on('error', (e) => 回调.onError(e))
    socket.on('close', () => {
      if (!关了) {
        关了 = true
        回调.onClose()
      }
    })

    回调.onOpen(发, 关)
  })

  req.on('response', (res) => {
    // 没升级成功（例如 404/403）
    回调.onError(new Error('升级失败：HTTP ' + res.statusCode))
    res.resume()
  })
  req.on('error', (e) => 回调.onError(e))
  req.end()

  function 吃(块) {
    剩 = Buffer.concat([剩, 块])
    for (;;) {
      if (剩.length < 2) return
      const b0 = 剩[0]
      const b1 = 剩[1]
      const fin = (b0 & 0x80) !== 0
      const opcode = b0 & 0x0f
      const 有掩 = (b1 & 0x80) !== 0
      let 长 = b1 & 0x7f
      let 偏 = 2
      if (长 === 126) {
        if (剩.length < 4) return
        长 = 剩.readUInt16BE(2)
        偏 = 4
      } else if (长 === 127) {
        if (剩.length < 10) return
        const big = 剩.readBigUInt64BE(2)
        if (big > 64n * 1024n * 1024n) {
          回调.onError(new Error('帧太大'))
          关()
          return
        }
        长 = Number(big)
        偏 = 10
      }
      const 掩 = 有掩 ? 剩.subarray(偏, 偏 + 4) : null
      if (有掩) 偏 += 4
      if (剩.length < 偏 + 长) return
      let 体 = Buffer.from(剩.subarray(偏, 偏 + 长))
      剩 = 剩.subarray(偏 + 长)
      if (掩) for (let i = 0; i < 体.length; i++) 体[i] ^= 掩[i % 4]

      if (opcode === 9) {
        try { req.socket.write(编帧(10, 体)) } catch {}
        continue
      }
      if (opcode === 8) {
        if (!关了) {
          关了 = true
          回调.onClose()
        }
        try { req.socket.end() } catch {}
        return
      }
      if (opcode === 1 || opcode === 2) {
        if (fin) 回调.onMessage(opcode, 体)
        else 分片 = [体]
        continue
      }
      if (opcode === 0) {
        分片.push(体)
        if (fin) {
          const 全 = Buffer.concat(分片)
          分片 = []
          回调.onMessage(2, 全)
        }
      }
    }
  }

  return { 发, 关 }
}

/**
 * 合成一段语音，返回 mp3 Buffer。
 * @param {{text:string, voice?:string, rate?:string, pitch?:string, timeoutMs?:number}} 参
 */
export async function 合成(参) {
  const text = String(参.text || '').trim()
  if (!text) throw new Error('没有要念的文字')
  if (text.length > 4000) throw new Error('一次最多 4000 字')
  const voice = 参.voice || 默认音色
  const rate = 参.rate || '+0%'
  const pitch = 参.pitch || '+0Hz'
  const 超时 = 参.timeoutMs || 20000

  const 地址 =
    `${端点}?TrustedClientToken=${信任令牌}` +
    `&Sec-MS-GEC=${算GEC()}` +
    `&Sec-MS-GEC-Version=${客户端版本}` +
    `&ConnectionId=${randomUUID().replace(/-/g, '')}`

  const 请求Id = randomUUID().replace(/-/g, '')
  const ssml = 造SSML({ text, voice, rate, pitch })

  return await new Promise((resolve, reject) => {
    const 块们 = []
    let 收完 = false
    let 定时 = null
    let 连接 = null

    const 收尾 = (错, 值) => {
      if (收完) return
      收完 = true
      if (定时) clearTimeout(定时)
      try {
        连接?.关()
      } catch {}
      if (错) reject(错)
      else resolve(值)
    }

    定时 = setTimeout(() => 收尾(new Error('Edge TTS 超时（' + 超时 + 'ms）')), 超时)

    try {
      连接 = 连(地址, {
        onOpen(发) {
          const ts = 时间戳()
          发(
            `X-Timestamp:${ts}\r\n` +
              'Content-Type:application/json; charset=utf-8\r\n' +
              'Path:speech.config\r\n\r\n' +
              JSON.stringify({
                context: {
                  synthesis: {
                    audio: {
                      metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' },
                      outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
                    },
                  },
                },
              }) +
              '\r\n',
          )
          发(
            `X-RequestId:${请求Id}\r\n` +
              'Content-Type:application/ssml+xml\r\n' +
              `X-Timestamp:${ts}Z\r\n` +
              'Path:ssml\r\n\r\n' +
              ssml,
          )
        },
        onMessage(opcode, 体) {
          if (opcode === 1) {
            const 文 = 体.toString('utf8')
            if (文.includes('Path:turn.end')) {
              if (!块们.length) 收尾(new Error('Edge TTS 没返回音频'))
              else 收尾(null, Buffer.concat(块们))
            }
            return
          }
          // 二进制：前 2 字节是头长度，后面是头（含 Path:audio），再后面是音频
          if (体.length < 2) return
          const 头长 = 体.readUInt16BE(0)
          if (体.length < 2 + 头长) return
          const 头 = 体.subarray(2, 2 + 头长).toString('utf8')
          if (!/Path:\s*audio/i.test(头)) return
          块们.push(体.subarray(2 + 头长))
        },
        onError(e) {
          收尾(new Error('Edge TTS 出错：' + String((e && e.message) || e)))
        },
        onClose() {
          if (收完) return
          if (块们.length) 收尾(null, Buffer.concat(块们))
          else 收尾(new Error('Edge TTS 连接被关闭（可能被拦或参数不对）'))
        },
      })
    } catch (e) {
      收尾(new Error('连不上 Edge TTS：' + String((e && e.message) || e)))
    }
  })
}
