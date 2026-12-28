import { generateKeyPairSync } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const target = resolve('.env.webpush')
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const pub = publicKey.export({ format: 'jwk' })
const secret = privateKey.export({ format: 'jwk' })
const encoded = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(pub.x, 'base64url'),
  Buffer.from(pub.y, 'base64url'),
]).toString('base64url')
await writeFile(
  target,
  `# Backend / Railway only. Never use VITE_ prefixes or commit this file.\nWEB_PUSH_ENABLED=true\nWEB_PUSH_PUBLIC_KEY=${encoded}\nWEB_PUSH_PRIVATE_KEY=${secret.d}\nWEB_PUSH_SUBJECT=https://rokai.kr\n`,
  { flag: 'wx', mode: 0o600 },
)
console.log(
  `Created ${target}. Copy its four variables to the backend. Keep this stable key pair backed up; it was not printed.`,
)
