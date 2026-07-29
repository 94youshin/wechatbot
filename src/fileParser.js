import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const MAX_FILE_BYTES = 15 * 1024 * 1024
const MAX_TEXT_CHARS = 50000

const textExtensions = new Set([
  '.csv',
  '.html',
  '.htm',
  '.java',
  '.js',
  '.json',
  '.log',
  '.markdown',
  '.md',
  '.properties',
  '.py',
  '.sql',
  '.ts',
  '.txt',
  '.xml',
  '.yaml',
  '.yml',
])

const imageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'])
const pathForwardExtensions = new Set([
  ...textExtensions,
  '.docx',
  '.pdf',
  '.xls',
  '.xlsx',
  '.zip',
])

function sanitizeFileName(value) {
  return String(value || 'image')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120)
}

function getImageMimeType(ext) {
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.png') return 'image/png'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.gif') return 'image/gif'
  if (ext === '.bmp') return 'image/bmp'
  return 'application/octet-stream'
}

function saveImageAttachment({ name, ext, buffer }) {
  const dir = path.resolve(process.cwd(), 'uploads', 'images')
  fs.mkdirSync(dir, { recursive: true })

  const safeName = sanitizeFileName(name)
  const fileName = `${Date.now()}-${crypto.randomUUID()}-${safeName}`
  const localPath = path.join(dir, fileName)
  fs.writeFileSync(localPath, buffer)

  return {
    localPath,
    mimeType: getImageMimeType(ext),
  }
}

function saveFileAttachment({ name, buffer }) {
  const dir = path.resolve(process.cwd(), 'uploads', 'files')
  fs.mkdirSync(dir, { recursive: true })

  const safeName = sanitizeFileName(name || 'file')
  const fileName = `${Date.now()}-${crypto.randomUUID()}-${safeName}`
  const localPath = path.join(dir, fileName)
  fs.writeFileSync(localPath, buffer)

  return { localPath }
}

function cleanText(value) {
  return String(value || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function truncateText(value) {
  const text = cleanText(value)
  if (text.length <= MAX_TEXT_CHARS) return text
  return `${text.slice(0, MAX_TEXT_CHARS)}\n\n[内容较长，已截取前 ${MAX_TEXT_CHARS} 字]`
}

function decodeXmlEntities(value) {
  return String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

function decodeBuffer(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.slice(3).toString('utf8')
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.slice(2).toString('utf16le')
  }
  return buffer.toString('utf8')
}

function parseZipEntries(buffer) {
  const entries = new Map()
  const eocdSignature = 0x06054b50
  let eocdOffset = -1

  for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 66000); offset -= 1) {
    if (buffer.readUInt32LE(offset) === eocdSignature) {
      eocdOffset = offset
      break
    }
  }
  if (eocdOffset < 0) return entries

  const entryCount = buffer.readUInt16LE(eocdOffset + 10)
  const centralDirectoryOffset = buffer.readUInt32LE(eocdOffset + 16)
  let offset = centralDirectoryOffset

  for (let index = 0; index < entryCount; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break

    const compression = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const fileNameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localHeaderOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.slice(offset + 46, offset + 46 + fileNameLength).toString('utf8')

    const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26)
    const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28)
    const dataOffset = localHeaderOffset + 30 + localNameLength + localExtraLength
    const compressed = buffer.slice(dataOffset, dataOffset + compressedSize)

    let data = Buffer.alloc(0)
    if (compression === 0) data = compressed
    if (compression === 8) data = zlib.inflateRawSync(compressed)
    entries.set(name, data)

    offset += 46 + fileNameLength + extraLength + commentLength
  }

  return entries
}

function extractDocxText(buffer) {
  const entries = parseZipEntries(buffer)
  const parts = [
    'word/document.xml',
    ...[...entries.keys()].filter((name) => /^word\/(header|footer)\d+\.xml$/.test(name)),
  ]

  const text = parts
    .map((name) => entries.get(name))
    .filter(Boolean)
    .map((part) => part.toString('utf8'))
    .map((xml) =>
      decodeXmlEntities(xml)
        .replace(/<w:tab\/>/g, '\t')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, '')
    )
    .join('\n')

  return truncateText(text)
}

function decodePdfLiteral(value) {
  return String(value || '')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
}

function extractTextFromPdfStream(text) {
  const chunks = []
  const literalPattern = /\((?:\\.|[^\\)])*\)\s*Tj/g
  const arrayPattern = /\[((?:\s*\((?:\\.|[^\\)])*\)\s*-?\d*)+)\]\s*TJ/g

  for (const match of text.matchAll(literalPattern)) {
    chunks.push(decodePdfLiteral(match[0].replace(/\)\s*Tj$/, '').slice(1)))
  }

  for (const match of text.matchAll(arrayPattern)) {
    const literals = [...match[1].matchAll(/\((?:\\.|[^\\)])*\)/g)]
      .map((item) => decodePdfLiteral(item[0].slice(1, -1)))
      .join('')
    if (literals) chunks.push(literals)
  }

  return chunks.join('\n')
}

function extractPdfText(buffer) {
  const latin = buffer.toString('latin1')
  const chunks = [extractTextFromPdfStream(latin)]
  const streamPattern = /<<(?:.|\n|\r)*?\/Filter\s*\/FlateDecode(?:.|\n|\r)*?>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g

  for (const match of latin.matchAll(streamPattern)) {
    try {
      const raw = Buffer.from(match[1], 'latin1')
      const inflated = zlib.inflateSync(raw).toString('latin1')
      chunks.push(extractTextFromPdfStream(inflated))
    } catch {
      // Ignore streams that are not plain FlateDecode text streams.
    }
  }

  return truncateText(chunks.join('\n'))
}

export async function parseWechatFileMessage(message) {
  const fileBox = await message.toFileBox()
  const name = fileBox.name || 'unknown-file'
  const ext = path.extname(name).toLowerCase()
  const buffer = await fileBox.toBuffer()
  const savedFile = pathForwardExtensions.has(ext)
    ? saveFileAttachment({ name, buffer })
    : null

  if (buffer.length > MAX_FILE_BYTES) {
    return {
      name,
      ext,
      size: buffer.length,
      kind: savedFile ? 'file' : undefined,
      localPath: savedFile?.localPath,
      supported: false,
      text: '',
      summary: savedFile
        ? `文件 ${name} 大小超过 ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB，已保存到本地但跳过机器人侧解析，可由 Hermes 读取：${savedFile.localPath}`
        : `文件 ${name} 大小超过 ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB，已跳过解析。`,
    }
  }

  let text = ''
  let supported = true

  if (imageExtensions.has(ext)) {
    const image = saveImageAttachment({ name, ext, buffer })
    return {
      name,
      ext,
      size: buffer.length,
      supported: true,
      text: '',
      kind: 'image',
      localPath: image.localPath,
      mimeType: image.mimeType,
      summary: `图片 ${name} 已保存到本地，可由 Hermes vision 工具读取：${image.localPath}`,
    }
  } else if (textExtensions.has(ext)) {
    text = truncateText(decodeBuffer(buffer))
  } else if (ext === '.docx') {
    text = extractDocxText(buffer)
  } else if (ext === '.pdf') {
    text = extractPdfText(buffer)
  } else if (ext === '.xlsx' || ext === '.xls') {
    text = ''
  } else {
    supported = false
  }

  if (supported && !text && !savedFile) {
    return {
      name,
      ext,
      size: buffer.length,
      supported: false,
      text: '',
      summary: `文件 ${name} 未提取到文本内容，可能是扫描件、图片型 PDF 或暂不支持的编码。`,
    }
  }

  return {
    name,
    ext,
    size: buffer.length,
    kind: savedFile ? 'file' : undefined,
    localPath: savedFile?.localPath,
    supported,
    text,
    summary: savedFile
      ? `文件 ${name} 已保存到本地，可由 Hermes 读取：${savedFile.localPath}${text ? `；机器人侧已提取文本 ${text.length} 字。` : '。'}`
      : supported
      ? `已解析文件 ${name}，提取文本 ${text.length} 字。`
      : `暂不支持解析 ${ext || '未知'} 格式文件：${name}。`,
  }
}
