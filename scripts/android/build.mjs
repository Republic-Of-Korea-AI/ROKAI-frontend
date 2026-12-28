import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const mode = process.argv[2]
if (!['debug', 'release'].includes(mode)) throw new Error('Expected debug or release')
if (!process.env.JAVA_HOME)
  throw new Error('Set JAVA_HOME to a JDK 17+ installation (JDK 21 recommended).')
if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT)
  throw new Error('Install Android SDK platform 36 and set ANDROID_HOME. See docs/android-pwa.md.')
if (mode === 'release') {
  for (const key of [
    'ROKAI_KEYSTORE_PATH',
    'ROKAI_KEYSTORE_PASSWORD',
    'ROKAI_KEY_ALIAS',
    'ROKAI_KEY_PASSWORD',
  ])
    if (!process.env[key])
      throw new Error(`Missing ${key}; release builds never use a debug signing key.`)
  await access(process.env.ROKAI_KEYSTORE_PATH)
}
const directory = fileURLToPath(new URL('../../android/', import.meta.url))
const command = process.platform === 'win32' ? 'gradlew.bat' : './gradlew'
const child = spawn(
  command,
  [mode === 'release' ? ':app:bundleRelease' : ':app:assembleDebug', '--no-daemon'],
  {
    cwd: directory,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  },
)
child.on('error', (error) => {
  console.error(error.message)
  process.exitCode = 1
})
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
