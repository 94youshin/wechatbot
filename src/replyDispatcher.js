import { FileBox } from 'file-box'

import { config } from './config.js'

function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== '')
}

function createReplyFileBox(reply) {
  if (!reply || typeof reply !== 'object') return null

  const fileBox = firstValue(reply.fileBox, reply.audio?.fileBox, reply.voice?.fileBox)
  if (fileBox) return FileBox.fromJSON(fileBox)

  const name = firstValue(
    reply.name,
    reply.filename,
    reply.fileName,
    reply.audio?.name,
    reply.audio?.filename,
    reply.audio?.fileName,
    reply.voice?.name,
    reply.voice?.filename,
    reply.voice?.fileName,
    'hermes-reply.mp3'
  )
  const url = firstValue(reply.audioUrl, reply.voiceUrl, reply.audio?.url, reply.voice?.url)
  if (url) return FileBox.fromUrl(url, name)

  const dataUrl = firstValue(reply.dataUrl, reply.dataURL, reply.audio?.dataUrl, reply.audio?.dataURL, reply.voice?.dataUrl, reply.voice?.dataURL)
  if (dataUrl) return FileBox.fromDataURL(dataUrl, name)

  const base64 = firstValue(reply.audioBase64, reply.voiceBase64, reply.base64, reply.audio?.base64, reply.voice?.base64)
  if (base64) return FileBox.fromBase64(base64, name)

  const filePath = firstValue(reply.audioPath, reply.voicePath, reply.path, reply.filePath, reply.audio?.path, reply.voice?.path)
  if (filePath) return FileBox.fromFile(filePath, name)

  return null
}

function splitLongText(text) {
  const value = String(text || '')
  if (value.length <= config.maxReplyChars) return [value]

  const chunks = []
  let rest = value
  while (rest.length > config.maxReplyChars) {
    let cut = rest.lastIndexOf('\n', config.maxReplyChars)
    if (cut < config.maxReplyChars * 0.5) cut = config.maxReplyChars
    chunks.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) chunks.push(rest)
  return chunks
}

export async function dispatchReply(target, reply) {
  if (!reply) return

  if (reply && typeof reply === 'object') {
    const fileBox = createReplyFileBox(reply)
    if (fileBox) {
      await target.say(fileBox)
      return
    }

    const text = reply.text || ''
    for (const chunk of splitLongText(text)) {
      if (chunk) await target.say(chunk)
    }
    return
  }

  for (const chunk of splitLongText(reply)) {
    if (chunk) await target.say(chunk)
  }
}

export async function sendProgress(target, text) {
  if (!text) return
  await target.say(text)
}

