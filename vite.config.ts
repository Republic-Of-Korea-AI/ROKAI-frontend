import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('error', (_error, _request, response) => {
            if (!('writeHead' in response) || response.headersSent || response.writableEnded) return
            response.writeHead(503, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            })
            response.end(
              JSON.stringify({
                code: 'BACKEND_UNAVAILABLE',
                message:
                  '백엔드 서버(8080)에 연결할 수 없습니다. ROKAI-backend에서 ./gradlew bootRun을 실행한 뒤 다시 시도해 주세요.',
              }),
            )
          })
        },
      },
      '/oauth2': { target: 'http://localhost:8080', changeOrigin: true },
      '/login/oauth2': { target: 'http://localhost:8080', changeOrigin: true },
    },
  },
})
