import { readFile, writeFile } from 'node:fs/promises'
const root = new URL('../../', import.meta.url)
const config = JSON.parse(await readFile(new URL('android/twa-manifest.json', root), 'utf8'))
const fingerprints = process.argv.slice(2).map((value) => value.toUpperCase())
if (
  !fingerprints.length ||
  fingerprints.some((value) => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value))
)
  throw new Error(
    'Provide SHA-256 certificate fingerprint(s), colon-separated. For Play use the APP SIGNING certificate, not just the upload certificate.',
  )
const target = new URL('public/.well-known/assetlinks.json', root)
const existing = JSON.parse(await readFile(target, 'utf8'))
const matching = existing.find(
  (entry) =>
    entry.target?.namespace === 'android_app' && entry.target.package_name === config.packageId,
)
const entry = {
  relation: ['delegate_permission/common.handle_all_urls'],
  target: {
    namespace: 'android_app',
    package_name: config.packageId,
    sha256_cert_fingerprints: [
      ...new Set([...(matching?.target.sha256_cert_fingerprints ?? []), ...fingerprints]),
    ],
  },
}
const others = existing.filter((item) => item !== matching)
await writeFile(target, JSON.stringify([...others, entry], null, 2) + '\n')
console.log(
  `Updated ${config.packageId} certificate links. Rebuild/deploy the website, then run npm run android:check -- --live.`,
)
