import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  renderStatic,
  staticPaths,
  staticPublicPaths,
  staticSiteUrl,
} from '../dist/pages-renderer/entry-server.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'dist/pages')
if (staticSiteUrl !== 'https://rokai.kr') throw new Error('Unexpected Pages site origin')
const template = await readFile(path.join(output, 'index.html'), 'utf8')
async function page(filename, route) {
  const result = renderStatic(route, staticSiteUrl)
  const html = template
    .replace('<!--seo-head-->', () => result.head)
    .replace('<!--app-html-->', () => result.html)
    .replace('<!--app-state-->', () => result.state)
  const target = path.join(output, filename)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, html)
}
for (const route of staticPaths) {
  await page(route === '/' ? 'index.html' : `${route.slice(1)}/index.html`, route)
}
await page('following/index.html', '/boards/friends')
await page('boards/news/index.html', '/software')
await page('boards/index.html', '/')
// GitHub Pages retains HTTP 404 for unknown/dynamic paths; JS renders the actual route.
await page('404.html', '/404')
await writeFile(path.join(output, '.nojekyll'), '')
await writeFile(path.join(output, 'CNAME'), 'rokai.kr\n')
await writeFile(
  path.join(output, 'robots.txt'),
  `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /oauth2/\nDisallow: /login/\n\nSitemap: ${staticSiteUrl}/sitemap.xml\n`,
)
await writeFile(
  path.join(output, 'sitemap.xml'),
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    staticPublicPaths
      .map((route) => `  <url><loc>${staticSiteUrl}${route}</loc></url>`)
      .join('\n') +
    '\n</urlset>\n',
)
console.log(
  `Built ${staticPaths.length} static route shells for ${staticSiteUrl}. No backend data was copied.`,
)
