// Hızlı görsel kontrol: sayfayı açar, konsol hatalarını yazar, ekran görüntüsü alır.
// Kullanım: node tests/shot.mjs [url] [senaryo]
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'tests', 'out');
await mkdir(out, { recursive: true });
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const url = process.argv[2] || 'http://localhost:5173/';
const scenario = process.argv[3] || 'welcome';

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.screenshot({ path: path.join(out, `welcome-${scenario}.png`) });

if (scenario !== 'welcome') {
  await page.click('#btn-start-demo');
  await page.waitForTimeout(1500);
  await page.mouse.move(980, 500);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, `play-${scenario}.png`) });
}
console.log(logs.length ? logs.join('\n') : 'konsol temiz');
const state = await page.evaluate(() => (window.__jenga ? window.__jenga.state() : null));
console.log(JSON.stringify(state, null, 1).slice(0, 900));
await browser.close();
