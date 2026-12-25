import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

test(
  'Node development proxy forwards WebSocket upgrade, auth headers and bidirectional bytes',
  { timeout: 20000 },
  async () => {
    let remote, client, frontend
    const backend = http.createServer()
    let received
    backend.on('upgrade', (request, socket, head) => {
      received = request
      remote = socket
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
      )
      socket.on('data', (data) => socket.write(data))
      if (head.length) socket.write(head)
    })
    try {
      backend.listen(0, '127.0.0.1')
      await once(backend, 'listening')
      frontend = spawn(process.execPath, ['server/index.mjs', '--dev'], {
        env: {
          ...process.env,
          PORT: '0',
          HOST: '127.0.0.1',
          BACKEND_URL: `http://127.0.0.1:${backend.address().port}`,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const port = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Proxy did not start')), 10000)
        frontend.once('exit', () => {
          clearTimeout(timer)
          reject(new Error('Proxy exited'))
        })
        frontend.stdout.on('data', (data) => {
          const match = /http:\/\/localhost:(\d+)/.exec(String(data))
          if (match) {
            clearTimeout(timer)
            resolve(Number(match[1]))
          }
        })
      })
      const response = await new Promise((resolve, reject) => {
        const request = http.request({
          host: '127.0.0.1',
          port,
          path: '/api/chat/socket?ticket=test-ticket',
          headers: {
            Connection: 'Upgrade',
            Upgrade: 'websocket',
            Origin: 'http://localhost:5173',
            Cookie: 'ROKAI_ACCESS=test-cookie',
          },
        })
        request.once('upgrade', (res, socket) => {
          client = socket
          resolve(res)
        })
        request.once('response', (res) => reject(new Error(`Upgrade rejected: ${res.statusCode}`)))
        request.once('error', reject)
        request.end()
      })
      assert.equal(response.statusCode, 101)
      assert.equal(received.url, '/api/chat/socket?ticket=test-ticket')
      assert.equal(received.headers.cookie, 'ROKAI_ACCESS=test-cookie')
      assert.equal(received.headers.origin, 'http://localhost:5173')
      const echo = once(client, 'data')
      client.write(Buffer.from([0x81, 0x02, 0x68, 0x69]))
      assert.deepEqual((await echo)[0], Buffer.from([0x81, 0x02, 0x68, 0x69]))
    } finally {
      client?.destroy()
      remote?.destroy()
      if (frontend && frontend.exitCode === null) {
        frontend.kill('SIGTERM')
        await once(frontend, 'exit')
      }
      await new Promise((resolve) => backend.close(resolve))
    }
  },
)
