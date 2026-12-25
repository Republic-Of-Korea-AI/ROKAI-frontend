import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'
let server, browser, page
before(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  server.middlewares.use('/__image-tests', (_req, res) => {
    res.setHeader('Content-Type', 'text/html')
    res.end('<!doctype html><title>Image upload tests</title>')
  })
  await server.listen()
  browser = await chromium.launch({ channel: 'chromium' })
  page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__image-tests`)
  await page.evaluate(async () => {
    window.upload = await import('/src/lib/imageUpload.ts')
    window.makeImage = async (width, height, type = 'image/png') => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d'),
        pixels = ctx.createImageData(width, height)
      let seed = 12345
      for (let p = 0; p < pixels.data.length; p += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        pixels.data[p] = seed & 255
        pixels.data[p + 1] = (seed >>> 8) & 255
        pixels.data[p + 2] = (seed >>> 16) & 255
        pixels.data[p + 3] = 255
      }
      ctx.putImageData(pixels, 0, 0)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.95))
      return new File([blob], `photo.${type.split('/')[1]}`, { type })
    }
  })
})
after(async () => {
  await browser?.close()
  await server?.close()
})

for (const kind of ['avatar', 'cover', 'attachment']) {
  test(`${kind}: JPEG/PNG/WebP uploads become valid WebP without enlargement`, async () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      const result = await page.evaluate(
        async ({ kind, type }) => {
          const original = await window.makeImage(320, 180, type)
          const file = await window.upload.prepareImage(original, kind)
          const bitmap = await createImageBitmap(file)
          const header = [...new Uint8Array(await file.slice(0, 12).arrayBuffer())]
          const result = {
            name: file.name,
            type: file.type,
            bytes: file.size,
            width: bitmap.width,
            height: bitmap.height,
            header,
          }
          bitmap.close()
          return result
        },
        { kind, type },
      )
      assert.equal(result.type, 'image/webp')
      assert.match(result.name, /\.webp$/)
      assert.equal(result.width, 320)
      assert.equal(result.height, 180)
      assert.equal(Buffer.from(result.header).toString('ascii', 0, 4), 'RIFF')
      assert.equal(Buffer.from(result.header).toString('ascii', 8, 12), 'WEBP')
    }
  })
}
test('large photos respect each resolution/size target and use a local Web Worker', async () => {
  let workers = 0
  const listener = () => workers++
  page.on('worker', listener)
  const rows = []
  for (const kind of ['avatar', 'cover', 'attachment']) {
    rows.push(
      await page.evaluate(async (kind) => {
        const original = await window.makeImage(3000, 1000)
        const file = await window.upload.prepareImage(original, kind)
        const bitmap = await createImageBitmap(file)
        const row = {
          kind,
          originalWidth: 3000,
          originalHeight: 1000,
          originalBytes: original.size,
          width: bitmap.width,
          height: bitmap.height,
          bytes: file.size,
        }
        bitmap.close()
        return row
      }, kind),
    )
  }
  page.off('worker', listener)
  assert.ok(workers >= 3)
  for (const row of rows) {
    const limits = { avatar: [1024, 0.35], cover: [2560, 1.5], attachment: [2048, 2] }[row.kind]
    assert.ok(row.width <= limits[0])
    assert.ok(row.bytes <= limits[1] * 1024 ** 2)
    assert.ok(row.bytes < row.originalBytes)
  }
  console.log('Image comparison:', JSON.stringify(rows))
})
test('suitable WebP is byte-identical, with transparency retained', async () => {
  assert.equal(
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 48
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'rgba(20,80,160,0.5)'
      ctx.fillRect(0, 0, 32, 48)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.95))
      const original = new File([blob], 'transparent.webp', { type: 'image/webp' })
      const output = await window.upload.prepareImage(original, 'cover')
      const a = new Uint8Array(await original.arrayBuffer()),
        b = new Uint8Array(await output.arrayBuffer())
      return a.length === b.length && a.every((v, i) => v === b[i])
    }),
    true,
  )
})
test('invalid/oversized source and cancelled work fail without uploading', async () => {
  const errors = await page.evaluate(async () => {
    const cases = [
      new File(['x'], 'bad.svg', { type: 'image/svg+xml' }),
      new File(['broken'], 'bad.png', { type: 'image/png' }),
      new File([new Uint8Array(10 * 1024 ** 2 + 1)], 'large.png', { type: 'image/png' }),
    ]
    const results = []
    for (const file of cases) {
      try {
        await window.upload.prepareImage(file, 'cover')
        results.push(false)
      } catch {
        results.push(true)
      }
    }
    const controller = new AbortController()
    controller.abort()
    try {
      await window.upload.prepareImage(await window.makeImage(10, 10), 'avatar', {
        signal: controller.signal,
      })
      results.push(false)
    } catch {
      results.push(true)
    }
    return results
  })
  assert.deepEqual(errors, [true, true, true, true])
})
