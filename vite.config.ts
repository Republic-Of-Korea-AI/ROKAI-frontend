import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode, isSsrBuild }) => {
  if (mode === 'pages' || mode === 'cloudflare') {
    const env = loadEnv(mode, process.cwd(), 'VITE_')
    // Both HTTPS origins must share rokai.kr for the existing SameSite=Lax,
    // host-only login cookies. Never put secrets in VITE_* variables.
    if (
      env.VITE_SITE_URL !== 'https://rokai.kr' ||
      env.VITE_API_ORIGIN !== 'https://api.rokai.kr'
    ) {
      throw new Error(
        'Deployment requires VITE_SITE_URL=https://rokai.kr and VITE_API_ORIGIN=https://api.rokai.kr',
      )
    }
  }
  return {
    plugins: [react()],
    build: {
      outDir: 'dist/client',
      copyPublicDir: !isSsrBuild,
      ...(mode === 'cloudflare' && isSsrBuild
        ? {
            // Keep browser-only Quill/PDF modules lazy during Worker startup.
            rollupOptions: { output: { inlineDynamicImports: false } },
          }
        : {}),
    },
    // Bundle react-spinners' ESM build for Node SSR as well as Cloudflare Workers.
    ssr:
      mode === 'cloudflare'
        ? { target: 'webworker' as const, noExternal: true }
        : { noExternal: ['react-spinners'] },
  }
})
