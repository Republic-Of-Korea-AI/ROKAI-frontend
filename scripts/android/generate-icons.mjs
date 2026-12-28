// Mechanical icon build: preserve the supplied artwork; only resize and pad for platform sizes.
import Jimp from 'jimp'
import { fileURLToPath } from 'node:url'
const assets = new URL('../../src/assets/images/', import.meta.url)
const original = await Jimp.read(fileURLToPath(new URL('ROKAI-app-master.png', assets)))
for (const size of [180, 192, 512]) {
  await original
    .clone()
    .contain(size, size)
    .writeAsync(fileURLToPath(new URL(`ROKAI-app-${size}.png`, assets)))
}
// Master artwork has its emblem inside the central 75%; a small additional margin protects masking.
const maskable = new Jimp(512, 512, original.getPixelColor(0, 0))
const inset = original.clone().contain(492, 492)
maskable.composite(inset, 10, 10)
await maskable.writeAsync(fileURLToPath(new URL('ROKAI-maskable-512.png', assets)))
await import('../prepare-pwa-assets.mjs')
console.log(
  'Created 180/192/512 and maskable icons from the ROKAI-app-master.png (original ROKAI.png is preserved)',
)
