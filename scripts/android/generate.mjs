import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { TwaManifest, TwaGenerator, ConsoleLog, fetchUtils } from '@bubblewrap/core'
await import('../prepare-pwa-assets.mjs')
const root = new URL('../../', import.meta.url)
const config = JSON.parse(await readFile(new URL('android/twa-manifest.json', root), 'utf8'))
// Generation uses the checked-in manifest/icons, never live site content or credentials.
const allowed = new Map([
  ['https://rokai.kr/manifest.webmanifest', 'public/manifest.webmanifest'],
  ['https://rokai.kr/icons/rokai-512.png', 'public/icons/rokai-512.png'],
  ['https://rokai.kr/icons/rokai-maskable-512.png', 'public/icons/rokai-maskable-512.png'],
])
fetchUtils.fetch = async (input) => {
  const file = allowed.get(String(input))
  if (!file) throw new Error(`Unexpected generation resource: ${input}`)
  return new Response(await readFile(new URL(file, root)), {
    headers: { 'Content-Type': file.endsWith('.png') ? 'image/png' : 'application/manifest+json' },
  })
}
await new TwaGenerator().createTwaProject(
  fileURLToPath(new URL('android/', root)),
  new TwaManifest(config),
  new ConsoleLog('ROKAI'),
)
async function edit(file, transform) {
  const target = new URL(file, root)
  await writeFile(target, transform(await readFile(target, 'utf8')))
}
await edit('android/build.gradle', (s) => s.replaceAll('jcenter()', 'mavenCentral()'))
await edit(
  'android/app/build.gradle',
  (s) =>
    s.replace('checkReleaseBuilds false', 'checkReleaseBuilds true') +
    `
// Release credentials stay outside source control; no debug signing fallback for store builds.
def releaseKeys = ['ROKAI_KEYSTORE_PATH', 'ROKAI_KEYSTORE_PASSWORD', 'ROKAI_KEY_ALIAS', 'ROKAI_KEY_PASSWORD']
def hasReleaseKeys = releaseKeys.every { System.getenv(it) }
if (hasReleaseKeys) {
    android.signingConfigs.create('upload') {
        storeFile file(System.getenv('ROKAI_KEYSTORE_PATH'))
        storePassword System.getenv('ROKAI_KEYSTORE_PASSWORD')
        keyAlias System.getenv('ROKAI_KEY_ALIAS')
        keyPassword System.getenv('ROKAI_KEY_PASSWORD')
    }
    android.buildTypes.release.signingConfig = android.signingConfigs.upload
}
gradle.taskGraph.whenReady { graph ->
    if (graph.allTasks.any { it.name in ['bundleRelease', 'assembleRelease'] } && !hasReleaseKeys)
        throw new GradleException('Set the four ROKAI_KEYSTORE / KEY environment variables before a release build.')
}
`,
)
await edit('android/app/src/main/AndroidManifest.xml', (s) =>
  s.replace(
    'android:allowBackup="true"',
    'android:allowBackup="false"\n        android:usesCleartextTraffic="false"',
  ),
)
await mkdir(new URL('android/store/', root), { recursive: true })
await writeFile(
  new URL('android/store/icon-512.png', root),
  await readFile(new URL('src/assets/images/ROKAI-app-512.png', root)),
)
console.log(
  `Generated ${config.packageId}; API 36, origin https://${config.host}. Release signing is configured via environment only.`,
)
