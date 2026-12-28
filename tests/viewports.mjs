// Duyarlı görünüm kontrolü: farklı pencere boyutlarında karşılama ve oyun ekranını görüntüler.
// Kullanım: node tests/viewports.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'tests', 'out');
await mkdir(out, { recursive: true });
const PORT = 5234;
const URL = `http://localhost:${PORT}/`;
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn(process.execPath, ['server.mjs', '--no-open', '--port', String(PORT)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(URL)).ok) break; } catch { /* bekle */ }
  await sleep(150);
}

const VIEWPORTS = [
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '820x1180', width: 820, height: 1180 },
  { name: '390x844', width: 390, height: 844 },
];

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
let problems = 0;
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__jenga && window.__jenga.state, null, { timeout: 15000 });
  await sleep(900);
  await page.screenshot({ path: path.join(out, `30-${vp.name}-welcome.png`) });
  await page.click('#btn-start-demo');
  await sleep(900);
  await page.mouse.move(vp.width * 0.62, vp.height * 0.52);
  await sleep(350);
  await page.screenshot({ path: path.join(out, `31-${vp.name}-play.png`) });

  // Taşma ve çakışma ölçümleri
  const m = await page.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height, vis: getComputedStyle(e).display !== 'none' && b.width > 0 }; };
    const j = window.__jenga;
    const c = j.project(0, 1.35, 0); // kule orta noktası
    const top = j.project(0, 2.7, 0);
    const base = j.project(0, 0, 0);
    const ov = (a, b) => !!(a && b && a.vis && b.vis && a.l < b.r - 2 && a.r > b.l + 2 && a.t < b.b - 2 && a.b > b.t + 2);
    const turn = r('#players'), dock = r('.dock'), hint = r('#hint'), topbar = r('.topbar');
    const towerBox = { l: Math.min(top.x, base.x, c.x) - 90, r: Math.max(top.x, base.x, c.x) + 90, t: top.y, b: base.y + 30 };
    return {
      scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
      scrollH: document.documentElement.scrollHeight, innerH: innerHeight,
      turnDock: ov(turn, dock), turnHint: ov(turn, hint), dockHint: ov(dock, hint), topTurn: ov(topbar, turn),
      dockTower: dock.vis && dock.l < towerBox.r && dock.r > towerBox.l && dock.t < towerBox.b && dock.b > towerBox.t,
      hintTower: hint.vis && hint.l < towerBox.r && hint.r > towerBox.l && hint.t < towerBox.b && hint.b > towerBox.t,
      dockBottom: dock.vis ? Math.round(innerHeight - dock.b) : null,
      tower: { cx: Math.round((towerBox.l + towerBox.r) / 2), top: Math.round(top.y), base: Math.round(base.y) },
    };
  });
  const bad = m.scrollW > m.innerW + 1 || m.turnDock || m.turnHint || m.dockHint || m.topTurn;
  if (bad) problems++;
  console.log(`${vp.name}: ${bad ? 'SORUN' : 'tamam'}  yatay taşma=${m.scrollW > m.innerW + 1} (${m.scrollW}/${m.innerW}) dikey=${m.scrollH > m.innerH + 1} (${m.scrollH}/${m.innerH})  Sıra∩Dock=${m.turnDock} Sıra∩İpucu=${m.turnHint} Dock∩İpucu=${m.dockHint} ÜstÇubuk∩Sıra=${m.topTurn}  Dock∩Kule=${m.dockTower} İpucu∩Kule=${m.hintTower}  dockAlt=${m.dockBottom} kule=${JSON.stringify(m.tower)}`);
  await ctx.close();
}
await browser.close();
server.kill();
process.exit(problems ? 1 : 0);
