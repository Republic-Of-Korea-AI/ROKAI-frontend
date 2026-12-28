import { readFile } from 'node:fs/promises'
const root = new URL('../../', import.meta.url)
const config = JSON.parse(await readFile(new URL('android/twa-manifest.json', root)))
const manifest = JSON.parse(await readFile(new URL('public/manifest.webmanifest', root)))
const links = JSON.parse(await readFile(new URL('public/.well-known/assetlinks.json', root)))
function requireValue(condition, message) {
  if (!condition) throw new Error(message)
}
requireValue(
  config.host === 'rokai.kr' && config.startUrl === '/',
  'Unexpected app origin/start URL',
)
requireValue(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(config.packageId), 'Invalid package ID')
requireValue(
  manifest.id === '/' && manifest.scope === '/' && manifest.display === 'standalone',
  'Unexpected PWA identity/scope',
)
for (const icon of manifest.icons) {
  const bytes = await readFile(new URL('public' + icon.src, root))
  requireValue(bytes.toString('hex', 0, 8) === '89504e470d0a1a0a', 'Expected PNG icon')
  requireValue(
    `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}` === icon.sizes,
    `Icon size mismatch: ${icon.src}`,
  )
}
const gradle = await readFile(new URL('android/app/build.gradle', root), 'utf8')
requireValue(
  gradle.includes(`applicationId "${config.packageId}"`) && gradle.includes('targetSdkVersion 36'),
  'Regenerate Android project after changing config',
)
const entry = links.find(
  (x) => x.target?.package_name === config.packageId && x.target?.namespace === 'android_app',
)
const ready =
  entry?.relation?.includes('delegate_permission/common.handle_all_urls') &&
  entry.target.sha256_cert_fingerprints?.length > 0 &&
  entry.target.sha256_cert_fingerprints.every((x) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x))
console.log(`PWA icons, manifest and Android ${config.packageId} (API 36) checked.`)
if (!ready) {
  console.log(
    'Pending: add the real Play App Signing certificate with npm run android:assetlinks. Empty assetlinks.json does not verify a TWA.',
  )
  if (process.argv.includes('--release') || process.argv.includes('--live')) process.exitCode = 1
}
if (process.argv.includes('--live')) {
  for (const [pathname, contentType] of [
    ['/.well-known/assetlinks.json', 'application/json'],
    ['/manifest.webmanifest', 'application/manifest+json'],
    ['/sw.js', 'javascript'],
  ]) {
    const response = await fetch(`https://${config.host}${pathname}`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
    })
    requireValue(
      response.status === 200,
      `${pathname}: expected 200 without redirects, got ${response.status}`,
    )
    requireValue(
      response.headers.get('content-type')?.includes(contentType),
      `${pathname}: unexpected content type`,
    )
    if (pathname.endsWith('assetlinks.json'))
      requireValue(
        JSON.stringify(await response.json()) === JSON.stringify(links),
        'Deployed certificate links differ from local file',
      )
  }
  console.log(
    'Public HTTPS endpoints checked. Test the actual signed APK for full TWA verification.',
  )
}
