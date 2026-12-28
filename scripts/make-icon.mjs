// Masaüstü kısayolu simgesi: public/favicon.svg → public/kule.ico (çoklu boyut, PNG gömülü).
// Kullanım: node scripts/make-icon.mjs
import { chromium } from 'playwright-core';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const SIZES = [16, 24, 32, 48, 64, 128, 256];
const svg = await readFile(path.join(root, 'public', 'favicon.svg'), 'utf8');

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const images = [];
for (const size of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  images.push(await page.screenshot({ omitBackground: true, type: 'png' }));
  await ctx.close();
}
await browser.close();

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(SIZES.length, 4);
const entries = [];
let offset = 6 + SIZES.length * 16;
SIZES.forEach((size, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(size >= 256 ? 0 : size, 0);
  e.writeUInt8(size >= 256 ? 0 : size, 1);
  e.writeUInt8(0, 2);
  e.writeUInt8(0, 3);
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(images[i].length, 8);
  e.writeUInt32LE(offset, 12);
  entries.push(e);
  offset += images[i].length;
});
const ico = Buffer.concat([header, ...entries, ...images]);
await writeFile(path.join(root, 'public', 'kule.ico'), ico);
console.log(`public/kule.ico yazıldı (${SIZES.join(', ')} px, ${ico.length} bayt)`);
