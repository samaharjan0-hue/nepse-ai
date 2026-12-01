// Generates PNG icons from public/favicon.svg (PWA + Android launcher icons).
import sharp from 'sharp';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(join(root, 'public', 'favicon.svg'));

async function png(size, out) {
  mkdirSync(dirname(out), { recursive: true });
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(out);
  console.log('wrote', out);
}

await png(192, join(root, 'public', 'pwa-192.png'));
await png(512, join(root, 'public', 'pwa-512.png'));
await png(180, join(root, 'public', 'apple-touch-icon.png'));

// Android launcher icons (only if the android platform has been added)
const res = join(root, 'android', 'app', 'src', 'main', 'res');
if (existsSync(res)) {
  const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
  const fg = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
  for (const [d, s] of Object.entries(sizes)) {
    await png(s, join(res, `mipmap-${d}`, 'ic_launcher.png'));
    await png(s, join(res, `mipmap-${d}`, 'ic_launcher_round.png'));
    // adaptive foreground: logo scaled into the 66% safe zone on transparent canvas
    const inner = Math.round(fg[d] * 0.7);
    const logo = await sharp(svg, { density: 384 }).resize(inner, inner).png().toBuffer();
    const pad = Math.round((fg[d] - inner) / 2);
    await sharp({ create: { width: fg[d], height: fg[d], channels: 4, background: { r: 11, g: 18, b: 32, alpha: 1 } } })
      .composite([{ input: logo, top: pad, left: pad }])
      .png()
      .toFile(join(res, `mipmap-${d}`, 'ic_launcher_foreground.png'));
    console.log('wrote foreground', d);
  }
}
