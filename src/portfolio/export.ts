import { backendUrl } from '../lib/backend'
import { allAssets, shareableDocument, type PortfolioAsset, type PortfolioDocument } from './model'
import { renderPortfolio } from './render'
export const HTML_LIMIT = 8 * 1024 * 1024
export async function fetchAsset(asset: PortfolioAsset, signal?: AbortSignal) {
  if (
    !/^\/api\/(attachments\/[a-zA-Z0-9-]+\/file|portfolio\/assets\/[a-zA-Z0-9-]+)$/.test(asset.url)
  )
    throw new Error('허용되지 않은 첨부파일 주소입니다.')
  const r = await fetch(backendUrl(asset.url), {
    credentials: 'include',
    cache: 'no-store',
    signal,
  })
  if (!r.ok) throw new Error(`${asset.name}: 접근할 수 없습니다. 원본 활동을 확인해 주세요.`)
  const blob = await r.blob()
  if (
    blob.size > 25 * 1024 * 1024 ||
    !['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(blob.type)
  )
    throw new Error('첨부파일 형식 또는 용량이 올바르지 않습니다.')
  return blob
}
export async function assetBlobs(
  doc: PortfolioDocument,
  signal?: AbortSignal,
  progress?: (done: number, total: number) => void,
) {
  doc = shareableDocument(doc)
  const files = allAssets(doc),
    result = new Map<string, Blob>()
  let next = 0,
    done = 0
  await Promise.all(
    Array.from({ length: Math.min(2, files.length) }, async () => {
      while (next < files.length) {
        const a = files[next++]
        result.set(a.id, await fetchAsset(a, signal))
        progress?.(++done, files.length)
      }
    }),
  )
  return result
}
function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('파일 인코딩에 실패했습니다.'))
    reader.readAsDataURL(blob)
  })
}
// ZIP STORE format: avoids a dependency and Base64 expansion; existing PNG/JPEG/PDF bytes are preserved.
export function zipStore(files: { name: string; bytes: Uint8Array }[]) {
  const encode = new TextEncoder(),
    chunks: Uint8Array[] = [],
    central: Uint8Array[] = []
  let offset = 0,
    centralSize = 0
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (bytes: Uint8Array) => {
    let c = 0xffffffff
    for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  for (const file of files) {
    const name = encode.encode(file.name),
      check = crc(file.bytes),
      local = new Uint8Array(30 + name.length),
      l = new DataView(local.buffer)
    l.setUint32(0, 0x04034b50, true)
    l.setUint16(4, 20, true)
    l.setUint16(6, 0x800, true)
    l.setUint16(12, 0x21, true) // Valid DOS date: 1980-01-01.
    l.setUint32(14, check, true)
    l.setUint32(18, file.bytes.length, true)
    l.setUint32(22, file.bytes.length, true)
    l.setUint16(26, name.length, true)
    local.set(name, 30)
    const header = new Uint8Array(46 + name.length),
      h = new DataView(header.buffer)
    h.setUint32(0, 0x02014b50, true)
    h.setUint16(4, 20, true)
    h.setUint16(6, 20, true)
    h.setUint16(8, 0x800, true)
    h.setUint16(14, 0x21, true)
    h.setUint32(16, check, true)
    h.setUint32(20, file.bytes.length, true)
    h.setUint32(24, file.bytes.length, true)
    h.setUint16(28, name.length, true)
    h.setUint32(42, offset, true)
    header.set(name, 46)
    chunks.push(local, file.bytes)
    central.push(header)
    centralSize += header.length
    offset += local.length + file.bytes.length
  }
  const end = new Uint8Array(22),
    e = new DataView(end.buffer)
  e.setUint32(0, 0x06054b50, true)
  e.setUint16(8, files.length, true)
  e.setUint16(10, files.length, true)
  e.setUint32(12, centralSize, true)
  e.setUint32(16, offset, true)
  return new Blob([...chunks, ...central, end], { type: 'application/zip' })
}
export async function exportPortfolio(
  doc: PortfolioDocument,
  forceZip = false,
  signal?: AbortSignal,
  progress?: (done: number, total: number) => void,
) {
  doc = shareableDocument(doc)
  const files = allAssets(doc),
    blobs = await assetBlobs(doc, signal, progress)
  const zip =
    forceZip ||
    [...blobs.values()].reduce((n, b) => n + (b.size * 4) / 3, 0) +
      new TextEncoder().encode(renderPortfolio(doc)).length >
      HTML_LIMIT
  const assets: Record<string, string> = {}
  if (zip) {
    const entries: { name: string; bytes: Uint8Array }[] = []
    for (const a of files) {
      const ext = (
        {
          'image/png': 'png',
          'image/jpeg': 'jpg',
          'image/webp': 'webp',
          'application/pdf': 'pdf',
        } as Record<string, string>
      )[a.contentType]
      const name = `assets/${a.id}.${ext}`
      assets[a.id] = name
      entries.push({ name, bytes: new Uint8Array(await blobs.get(a.id)!.arrayBuffer()) })
    }
    entries.unshift({
      name: 'portfolio.html',
      bytes: new TextEncoder().encode(renderPortfolio(doc, assets)),
    })
    return { blob: zipStore(entries), extension: 'zip' }
  }
  for (const a of files) assets[a.id] = await dataUrl(blobs.get(a.id)!)
  return {
    blob: new Blob([renderPortfolio(doc, assets)], { type: 'text/html;charset=utf-8' }),
    extension: 'html',
  }
}
