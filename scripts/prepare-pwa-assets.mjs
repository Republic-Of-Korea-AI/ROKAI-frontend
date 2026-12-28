import { mkdir, copyFile } from 'node:fs/promises'
const assets = new URL('../src/assets/images/', import.meta.url)
const output = new URL('../public/icons/', import.meta.url)
await mkdir(output, { recursive: true })
for (const [source, destination] of [
  ['ROKAI-app-192.png', 'rokai-192.png'],
  ['ROKAI-app-512.png', 'rokai-512.png'],
  ['ROKAI-app-180.png', 'rokai-180.png'],
  ['ROKAI-maskable-512.png', 'rokai-maskable-512.png'],
])
  await copyFile(new URL(source, assets), new URL(destination, output))
