// Kule uçtan uca testi: gerçek Edge + gerçek fare olayları (Playwright), kendi sunucusunu başlatır.
// Kullanım: node tests/e2e.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'tests', 'out');
await mkdir(out, { recursive: true });
const PORT = 5231;
const URL = `http://localhost:${PORT}/`;
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Küçük test altyapısı
// ---------------------------------------------------------------------------
const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  const ok = !!cond;
  if (!ok) failed++;
  results.push({ name, ok, detail });
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? `  · ${detail}` : ''}`);
  return ok;
}
function section(title) {
  console.log(`\n${title}`);
}
function watch(page, bucket) {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') bucket.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => bucket.push(`[pageerror] ${e.message}`));
}

// ---------------------------------------------------------------------------
// Sunucu
// ---------------------------------------------------------------------------
const server = spawn(process.execPath, ['server.mjs', '--no-open', '--port', String(PORT)], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', (d) => process.stderr.write(`[sunucu] ${d}`));
await (async () => {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return;
    } catch { /* henüz hazır değil */ }
    await sleep(150);
  }
  throw new Error('Sunucu başlamadı');
})();

// ---------------------------------------------------------------------------
// Sayfa yardımcıları
// ---------------------------------------------------------------------------
const st = (page) => page.evaluate(() => window.__jenga.state());

async function hoverPoint(page, idx) {
  const pts = await page.evaluate((i) => {
    const j = window.__jenga;
    const c = j.blockScreen(i);
    const a = j.pullScreen(i, 1);
    const b = j.pullScreen(i, -1);
    const list = [c];
    for (const d of [a, b]) {
      const dx = d.to.x - d.from.x;
      const dy = d.to.y - d.from.y;
      for (const k of [0.22, -0.22, 0.36, -0.36]) list.push({ x: c.x + dx * k, y: c.y + dy * k });
    }
    return list;
  }, idx);
  for (const p of pts) {
    const hit = await page.evaluate(({ x, y }) => window.__jenga.pickAt(x, y), p);
    if (hit === idx) return p;
  }
  return null;
}

async function pullVector(page, idx) {
  const a = await page.evaluate((i) => window.__jenga.pullScreen(i, 1), idx);
  const b = await page.evaluate((i) => window.__jenga.pullScreen(i, -1), idx);
  const la = Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y);
  const lb = Math.hypot(b.to.x - b.from.x, b.to.y - b.from.y);
  // Daha güvenli olan yön: ekranda yukarı ya da yana doğru uzanan ve HUD'un üstünden geçmeyen.
  const v = la >= lb ? a : b;
  return { vx: v.to.x - v.from.x, vy: v.to.y - v.from.y, len: Math.max(la, lb) };
}

/** Bloğu gerçek fare olaylarıyla tut → çek → taşı → hayalet yuvaya bırak. */
async function mouseMove(page, idx, { tag, dirSign = 1, shot = null } = {}) {
  const pt = await hoverPoint(page, idx);
  check(`[${tag}] #${idx} ekranda görünür ve seçilebilir`, !!pt, pt ? `(${pt.x.toFixed(0)}, ${pt.y.toFixed(0)})` : 'görünür nokta yok');
  if (!pt) return null;

  await page.mouse.move(pt.x, pt.y, { steps: 6 });
  await sleep(160);
  let s = await st(page);
  check(`[${tag}] üzerine gelince blok vurgulanıyor`, s.hoverIdx === idx, `hoverIdx=${s.hoverIdx}`);

  await page.mouse.down();
  await sleep(170);
  s = await st(page);
  check(`[${tag}] basılı tutunca çekme başlıyor`, s.state === 'pull' && s.grabKind === 'pull' && s.heldIdx === idx, `state=${s.state} grab=${s.grabKind}`);
  if (s.state !== 'pull') { await page.mouse.up(); return null; }

  const vec = await pullVector(page, idx);
  check(`[${tag}] çekme ekseni ekranda okunur`, vec.len > 20, `${vec.len.toFixed(0)} px`);
  const sign = dirSign;
  const dx = vec.vx * sign;
  const dy = vec.vy * sign;

  // Çekme: kademeli fare hareketi; sayaç ve ipucu ölçülür.
  let sawMeter = false;
  let sawCarry = false;
  let maxProgress = 0;
  let midShot = false;
  for (let k = 1; k <= 22; k++) {
    await page.mouse.move(pt.x + (dx * 1.16 * k) / 22, pt.y + (dy * 1.16 * k) / 22);
    await sleep(26);
    s = await st(page);
    maxProgress = Math.max(maxProgress, s.pullProgress || 0);
    if (s.state === 'pull') {
      const meterVisible = await page.evaluate(() => !document.getElementById('pull-meter').hidden);
      if (meterVisible && s.pullProgress > 0.15) sawMeter = true;
      if (shot && !midShot && s.pullProgress > 0.45) {
        midShot = true;
        await page.screenshot({ path: path.join(out, shot) });
      }
    }
    if (s.state === 'carry') { sawCarry = true; if (k >= 12) break; }
  }
  check(`[${tag}] çekme ilerlemesi ölçülüyor`, maxProgress > 0.2, `maks %${Math.round(maxProgress * 100)}`);
  check(`[${tag}] çekme sırasında ilerleme çubuğu görünüyor`, sawMeter);
  check(`[${tag}] yeterince çekince taşımaya geçiyor`, sawCarry && s.state === 'carry' && s.grabKind === 'carry', `state=${s.state}`);

  if (s.state !== 'carry') {
    // Taşıma başlamadıysa yine de temiz bırak.
    await page.mouse.up();
    return null;
  }

  // Kulenin sakinleşmesini bekle (çekme sonrası üst katlar hafifçe salınabilir).
  await page.waitForFunction(() => {
    const g = window.__jenga.game;
    for (const b of g.blocks) {
      if (!b.inTower) continue;
      if (b.body.velocity.lengthSquared() > 0.0004 || b.body.angularVelocity.lengthSquared() > 0.0004) return false;
    }
    return true;
  }, null, { timeout: 4000 }).catch(() => console.log('  bilgi: kule tam sakinleşmedi, yine de devam'));

  // Hayalet yuvayı bul: işaretçiyi hayalet yuvanın ekran izdüşümüne götür (kullanıcının yapacağı gibi).
  let solved = null;
  let g = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    solved = await page.evaluate(() => {
      const gs = window.__jenga.ghostScreen();
      return gs ? { px: gs.x, py: gs.y, ghost: gs.ghost } : null;
    });
    if (!solved) break;
    await page.mouse.move(solved.px, solved.py, { steps: 12 });
    await sleep(230);
    s = await st(page);
    g = s.ghost;
    if (g && g.valid && g.slot === solved.ghost.slot && g.layer === solved.ghost.layer) break;
  }
  const target = solved;
  check(`[${tag}] hayalet yuvanın ekran hedefi bulunabildi`, !!target, target ? `(${target.px.toFixed(0)}, ${target.py.toFixed(0)})` : 'yuva yok');
  const aimErr = g && g.aim ? Math.hypot(g.aim.x - g.x, g.aim.z - g.z) : Infinity;
  check(`[${tag}] hayalet yuva geçerli ve işaretçinin altında`, !!(g && g.valid && !g.snapping && aimErr < 0.13), g ? `kat ${g.layer + 1}, yuva ${g.slot}, (${g.x.toFixed(2)}, ${g.y.toFixed(2)}, ${g.z.toFixed(2)}), yanal sapma ${aimErr.toFixed(3)}` : 'ghost yok');
  const align = await page.evaluate(() => {
    const j = window.__jenga;
    const gs = j.ghostScreen();
    const s = j.state();
    const b = j.game.blocks[s.heldIdx].body.position;
    const bp = j.project(b.x, b.y, b.z);
    return { gx: gs.x, gy: gs.y, bx: bp.x, by: bp.y, diff: Math.hypot(gs.x - bp.x, gs.y - bp.y) };
  });
  check(`[${tag}] taşınan blok ekranda hayaletin üstünde`, align.diff < 45, `sapma ${align.diff.toFixed(0)} px`);
  const hint = await page.evaluate(() => ({
    text: document.getElementById('hint-text').textContent,
    badge: document.getElementById('hint-badge').textContent,
    badgeHidden: document.getElementById('hint-badge').hidden,
  }));
  check(`[${tag}] ipucu yuva etiketini gösteriyor`, /Kat \d+/.test(hint.badge) && hint.badgeHidden === false, `"${hint.badge}" · "${hint.text}"`);
  if (shot) await page.screenshot({ path: path.join(out, shot.replace('.png', '-ghost.png')) });
  if (!(g && g.valid)) { await page.mouse.up(); return null; }

  const before = s.moves.slice();
  const playerBefore = s.player;
  await page.mouse.up();
  // Kısa süreli "oturuyor" durumu
  let sawSnap = false;
  for (let i = 0; i < 8; i++) {
    await sleep(20);
    const q = await st(page);
    if (q.state === 'snapping') { sawSnap = true; if (shot) await page.screenshot({ path: path.join(out, shot.replace('.png', '-snap.png')) }); break; }
  }
  check(`[${tag}] bırakınca yuvaya oturma animasyonu başlıyor`, sawSnap);
  await page.waitForFunction(() => window.__jenga.state().state === 'idle', null, { timeout: 4000 });
  await sleep(120);
  s = await st(page);
  const expectedMoves = before.slice();
  expectedMoves[playerBefore] += 1;
  check(`[${tag}] blok yerleşti ve hamle sayıldı`, s.moves[playerBefore] === before[playerBefore] + 1 && s.blocksInTower === 54 && s.state === 'idle', `moves=${JSON.stringify(s.moves)} blocks=${s.blocksInTower}`);
  check(`[${tag}] sıra diğer oyuncuya geçti`, s.player === 1 - playerBefore, `player=${s.player}`);
  check(`[${tag}] yeni kat oluştu`, s.layers === 19, `kat=${s.layers}`);
  return s;
}

async function partialPullAndRelease(page, idx) {
  const pt = await hoverPoint(page, idx);
  if (!pt) return check('kısmi çekme: blok bulunamadı', false);
  const vec = await pullVector(page, idx);
  await page.mouse.move(pt.x, pt.y, { steps: 5 });
  await sleep(150);
  await page.mouse.down();
  await sleep(160);
  let s = await st(page);
  const wasPull = s.state === 'pull';
  for (let k = 1; k <= 10; k++) {
    await page.mouse.move(pt.x + (vec.vx * 0.5 * k) / 10, pt.y + (vec.vy * 0.5 * k) / 10);
    await sleep(24);
  }
  await sleep(60);
  s = await st(page);
  const prog = s.pullProgress;
  check('kısmi çekme: çekme durumunda ilerleme %20–70 arası', wasPull && s.state === 'pull' && prog > 0.2 && prog < 0.7, `state=${s.state} %${Math.round(prog * 100)}`);
  await page.mouse.up();
  await sleep(200);
  s = await st(page);
  check('kısmi çekme: bırakınca blok yerinde kalıyor, sıra değişmiyor', s.state === 'idle' && s.moves[0] === 0 && s.moves[1] === 0 && s.player === 0, `state=${s.state} moves=${JSON.stringify(s.moves)}`);
  const hint = await page.evaluate(() => document.getElementById('hint-text').textContent);
  check('kısmi çekme: "yerinde kaldı" geri bildirimi', /yerinde kaldı/i.test(hint), `"${hint}"`);
}

// ---------------------------------------------------------------------------
// Test 1: Karşılama, stiller, kütüphaneler
// ---------------------------------------------------------------------------
const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
watch(page, logs);

console.log('Kule E2E — masaüstü tarayıcı (Edge), 1440×900');

section('1. Karşılama ve yükleme');
await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.__jenga && window.__jenga.state, null, { timeout: 15000 });
await sleep(1400);
let s = await st(page);
check('sayfa başlığı Türkçe', (await page.title()) === 'Kule — AR masa üstü jenga');
const fontInfo = await page.evaluate(async () => {
  await document.fonts.ready;
  const wanted = ['Fraunces Variable', 'Instrument Sans Variable', 'JetBrains Mono Variable'];
  const loaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, ''));
  return wanted.map((w) => ({ family: w, loaded: loaded.includes(w), check: document.fonts.check(`16px "${w}"`) }));
});
for (const f of fontInfo) check(`yazı tipi yüklendi: ${f.family}`, f.loaded);
check('karşılama katmanı açık, HUD gizli', (await page.isVisible('#welcome')) && s.phase === 'welcome' && (await page.evaluate(() => getComputedStyle(document.getElementById('ui')).opacity)) === '0');
check('kule 18 kat / 54 blokla kurulu', s.layers === 18 && s.blocksInTower === 54 && s.state === 'idle');
check('varsayılan mod El (örnek el), kamera kapalı', s.mode === 'el' && s.cameraOn === false && s.pointer.source === 'demo');
const glInfo = await page.evaluate(() => {
  const c = document.getElementById('gl');
  return { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight };
});
check('WebGL tuvali görünüm boyutunda', glInfo.w === 1440 && glInfo.h === 900 && glInfo.cssW === 1440, JSON.stringify(glInfo));
await page.screenshot({ path: path.join(out, '01-welcome.png') });

// Kamera yokken "Kamerayı aç": hata mesajı karşılama kartında görünmeli, oyun demo moduna düşmeli.
// (Bu, izin verilmeyen/cihazsız kamera yolunu sınar; ayrı bir tarayıcı bağlamında çalışır.)
{
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await c2.newPage();
  const l2 = [];
  watch(p2, l2);
  await p2.goto(URL, { waitUntil: 'load' });
  await p2.waitForFunction(() => window.__jenga && window.__jenga.state, null, { timeout: 15000 });
  await sleep(600);
  await p2.click('#btn-start-camera');
  await p2.waitForFunction(() => {
    const j = window.__jenga;
    return j.state().cameraBusy === false && (j.state().cameraOn === true || document.getElementById('welcome-error').hidden === false);
  }, null, { timeout: 20000 }).catch(() => {});
  const s2 = await st(p2);
  const err = await p2.evaluate(() => ({ hidden: document.getElementById('welcome-error').hidden, text: document.getElementById('welcome-error').textContent, label: document.getElementById('btn-start-camera-label').textContent }));
  const clean = l2.filter((l) => !/kule\] GPU|userMedia|NotAllowed|NotFound|Requested device/i.test(l));
  console.log(`  bilgi: kamera yok senaryosu → cameraOn=${s2.cameraOn} hata="${err.text}"`);
  check('kamera yokken nazik hata ve demo modunda kalma', s2.cameraOn === false && !err.hidden && err.text.length > 10 && s2.phase === 'welcome' && err.label === 'Kamerayı aç', err.text);
  if (!err.hidden) await p2.screenshot({ path: path.join(out, '02-welcome-camera-error.png') });
  await c2.close();
}

// ---------------------------------------------------------------------------
// Test 2: "Kamera olmadan oyna" → El modu (örnek el + fare)
// ---------------------------------------------------------------------------
section('2. El modu (kamera kapalı, örnek el fareyle)');
await page.click('#btn-start-demo');
await sleep(700);
s = await st(page);
check('oyuna girildi: karşılama kapandı', s.phase === 'play' && !(await page.isVisible('#welcome')));
check('HUD görünür', (await page.isVisible('#players')) && (await page.isVisible('.dock')) && (await page.evaluate(() => getComputedStyle(document.getElementById('ui')).opacity)) === '1');
check('örnek el iskeleti etkin', s.pointer.source === 'demo' && s.pointer.active === true && s.pointer.hasLandmarks === true);
check('durum çipi "Örnek el · fare"', (await page.textContent('#status-text')) === 'Örnek el · fare');
check('gövde sınıfları: mod-el, ctrl-demo, scene-studio', await page.evaluate(() => ['mode-el', 'ctrl-demo', 'scene-studio', 'phase-play', 'cam-off'].every((c) => document.body.classList.contains(c))));

// El iskeleti tuvalinde çizim var mı? (Kaynak tuval GPU hızlandırmalı olabilir; okuma ayrı, CPU tuvalinde yapılır.)
async function handPixelCount(page) {
  return page.evaluate(() => {
    const c = document.getElementById('hand-canvas');
    const probe = document.createElement('canvas');
    const w = Math.max(1, Math.floor(c.width / 8));
    const h = Math.max(1, Math.floor(c.height / 8));
    probe.width = w;
    probe.height = h;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(c, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 12) n++;
    return n;
  });
}
const handDrawn = await handPixelCount(page);
check('el iskeleti tuvaline çizim yapılıyor', handDrawn > 20, `${handDrawn} örnek piksel`);

// Hover: bloğun üzerine gelince seçim çerçevesi
const idxA = 44; // kat 15 (0 tabanlı 14), ön blok — üstündeki katlar diğer iki blokta dengede kalır
const hp = await hoverPoint(page, idxA);
await page.mouse.move(hp.x, hp.y, { steps: 5 });
await sleep(220);
s = await st(page);
check('blok üzerine gelince hover ve seçim çerçevesi', s.hoverIdx === idxA && (await page.evaluate(() => window.__jenga.stage.outline.visible)), `hoverIdx=${s.hoverIdx}`);
await page.screenshot({ path: path.join(out, '03-play-el-hover.png') });

// Kısmi çekip bırakma
section('3. Kısmi çekme → bırakma (geri alma)');
await partialPullAndRelease(page, idxA);

// Tam hamle (El modu, fareyle sürüklenen örnek el)
section('4. El modu: çek → taşı → hayalet yuvaya bırak');
let after = await mouseMove(page, idxA, { tag: 'el', shot: '04-el-move.png' });
if (after) {
  check('DOM: Oyuncu 1 hamlesi 1, sıra Oyuncu 2’de', (await page.textContent('#moves-0')) === '1' && (await page.evaluate(() => document.getElementById('player-1').classList.contains('is-active'))));
  check('DOM: kat 19, blok 54', (await page.textContent('#stat-layers')) === '19' && (await page.textContent('#stat-blocks')) === '54');
  const flash = await page.evaluate(() => document.getElementById('hint-text').textContent);
  check('yerleştirme geri bildirimi', /Oyuncu 1 yerleştirdi/.test(flash), `"${flash}"`);
  await page.screenshot({ path: path.join(out, '05-el-placed.png') });
}

// ---------------------------------------------------------------------------
// Test 5: Reset ve Fare modu, iki hamle
// ---------------------------------------------------------------------------
section('5. R ile sıfırlama, Fare modu, iki ardışık hamle');
await page.keyboard.press('r');
await sleep(500);
s = await st(page);
check('R: kule yeniden kuruldu', s.layers === 18 && s.blocksInTower === 54 && s.moves[0] === 0 && s.moves[1] === 0 && s.player === 0, `kat=${s.layers} moves=${JSON.stringify(s.moves)}`);
check('R: DOM sayıları sıfırlandı', (await page.textContent('#moves-0')) === '0' && (await page.textContent('#moves-1')) === '0' && (await page.textContent('#stat-layers')) === '18');

await page.keyboard.press('m');
await sleep(300);
s = await st(page);
check('M: Fare moduna geçildi', s.mode === 'fare' && await page.evaluate(() => document.body.classList.contains('mode-fare') && document.body.classList.contains('ctrl-mouse')));
check('Fare modunda el iskeleti çizilmiyor', s.pointer.hasLandmarks === false && (await handPixelCount(page)) === 0);
check('Fare modu düğmesi ve çip güncel', (await page.evaluate(() => document.getElementById('mode-fare').getAttribute('aria-checked'))) === 'true' && (await page.textContent('#status-text')) === 'Fare modu');

after = await mouseMove(page, idxA, { tag: 'fare-1', dirSign: 1, shot: '06-fare-move.png' });
if (after) {
  check('Fare 1. hamle: sıra Oyuncu 2’de, kat 19', after.moves[0] === 1 && after.player === 1 && after.layers === 19, `moves=${JSON.stringify(after.moves)} player=${after.player}`);
  check('DOM: Oyuncu 2 aktif', await page.evaluate(() => document.getElementById('player-1').classList.contains('is-active') && !document.getElementById('player-0').classList.contains('is-active')));
  await page.screenshot({ path: path.join(out, '07-fare-placed1.png') });

  // İkinci hamle: kat 13 (taban 12), ön blok — aynı mantıkla üstü sağlam kalır.
  const idxB = 38;
  after = await mouseMove(page, idxB, { tag: 'fare-2', dirSign: 1, shot: '08-fare-move2.png' });
  if (after) {
    check('Fare 2. hamle: Oyuncu 2 sayacı 1, sıra Oyuncu 1’de', after.moves[1] === 1 && after.player === 0 && after.layers === 19, `moves=${JSON.stringify(after.moves)} player=${after.player} kat=${after.layers}`);
    check('DOM: Oyuncu 1 yeniden aktif', await page.evaluate(() => document.getElementById('player-0').classList.contains('is-active')));
    await page.screenshot({ path: path.join(out, '09-fare-placed2.png') });
  }
}

// ---------------------------------------------------------------------------
// Test 6: Yardım, ses, kısayollar
// ---------------------------------------------------------------------------
section('6. Yardım penceresi, ses, kısayollar');
await page.keyboard.press('?');
await sleep(350);
check('? ile yardım penceresi açıldı', await page.evaluate(() => document.getElementById('help-dialog').open) && (await st(page)).helpOpen);
await page.screenshot({ path: path.join(out, '10-help.png') });
await page.keyboard.press('Escape');
await sleep(300);
check('Esc ile yardım kapandı', !(await page.evaluate(() => document.getElementById('help-dialog').open)) && (await st(page)).helpOpen === false);
await page.click('#btn-help');
await sleep(300);
check('yardım düğmesi de açıyor', await page.evaluate(() => document.getElementById('help-dialog').open));
await page.click('#btn-help-close');
await sleep(250);
check('kapat düğmesi kapatıyor', !(await page.evaluate(() => document.getElementById('help-dialog').open)));

const soundBefore = await page.evaluate(() => window.__jenga.sound.enabled);
await page.keyboard.press('s');
await sleep(120);
const soundAfter = await page.evaluate(() => ({ on: window.__jenga.sound.enabled, pressed: document.getElementById('btn-sound').getAttribute('aria-pressed'), stored: localStorage.getItem('kule-ar-sound') }));
check('S sesi kapatıyor ve tercihi hatırlıyor', soundBefore === true && soundAfter.on === false && soundAfter.pressed === 'false' && soundAfter.stored === '0', JSON.stringify(soundAfter));
await page.keyboard.press('s');
await sleep(120);
check('S tekrar açıyor', (await page.evaluate(() => window.__jenga.sound.enabled)) === true);

await page.keyboard.press('m');
await sleep(250);
check('M: El moduna geri dönüldü', (await st(page)).mode === 'el');
await page.keyboard.press('m');
await sleep(250);

// ---------------------------------------------------------------------------
// Test 6b: Yere bırakma → sıra otomatik geçer (ayrı, taze sayfa; Fare modu)
// ---------------------------------------------------------------------------
section('6b. Çekilen bloğu yere bırakma: hamle sayılır, sıra otomatik Oyuncu 2’ye geçer');
{
  const c3 = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const p3 = await c3.newPage();
  const l3 = [];
  watch(p3, l3);
  await p3.goto(URL, { waitUntil: 'load' });
  await p3.waitForFunction(() => window.__jenga && window.__jenga.state, null, { timeout: 15000 });
  await sleep(500);
  await p3.click('#btn-start-demo');
  await sleep(500);
  await p3.keyboard.press('m'); // Fare modu
  await sleep(300);
  const idxD = 38; // kat 12 kenar blok — kule, blok çekilince ayakta kalır
  const pt = await hoverPoint(p3, idxD);
  check('[yere-bırakma] #38 seçilebilir', !!pt, pt ? `(${pt.x.toFixed(0)}, ${pt.y.toFixed(0)})` : 'görünür nokta yok');
  let sd = await st(p3);
  check('[yere-bırakma] Fare modu etkin, kule 18 kat / 54 blok', sd.mode === 'fare' && sd.layers === 18 && sd.blocksInTower === 54 && sd.player === 0);
  if (pt) {
    await p3.mouse.move(pt.x, pt.y, { steps: 6 });
    await sleep(160);
    await p3.mouse.down();
    await sleep(170);
    sd = await st(p3);
    check('[yere-bırakma] blok çekme modunda tutuldu', sd.state === 'pull' && sd.grabKind === 'pull' && sd.heldIdx === idxD, `state=${sd.state} held=${sd.heldIdx}`);
    const vec = await pullVector(p3, idxD);
    for (let k = 1; k <= 22; k++) {
      await p3.mouse.move(pt.x + (vec.vx * 1.16 * k) / 22, pt.y + (vec.vy * 1.16 * k) / 22);
      await sleep(26);
      sd = await st(p3);
      if (sd.state === 'carry' && k >= 12) break;
    }
    check('[yere-bırakma] blok çekildi, taşımaya geçti', sd.state === 'carry' && sd.grabKind === 'carry', `state=${sd.state}`);
    if (sd.state === 'carry') {
      // İşaretçiyi kulenin uzağına (sol alta) götür: hayalet yuva geçersiz olur.
      await p3.mouse.move(180, 760, { steps: 14 });
      await sleep(300);
      sd = await st(p3);
      check('[yere-bırakma] kulenin uzağında hayalet yuva geçersiz', sd.state === 'carry' && (!sd.ghost || !sd.ghost.valid), `ghost=${sd.ghost ? sd.ghost.valid : 'yok'}`);
      const hintCarry = await p3.textContent('#hint-text');
      check('[yere-bırakma] ipucu yere bırakınca sıranın geçeceğini söylüyor', /yere bırak/i.test(hintCarry) && /sıra geçer/i.test(hintCarry), `"${hintCarry}"`);
      await p3.mouse.up();
      await sleep(300);
      sd = await st(p3);
      check('[yere-bırakma] hamle Oyuncu 1’e yazıldı, sıra Oyuncu 2’ye geçti', sd.state === 'idle' && sd.moves[0] === 1 && sd.moves[1] === 0 && sd.player === 1 && sd.blocksInTower === 53, `state=${sd.state} moves=${JSON.stringify(sd.moves)} player=${sd.player} blok=${sd.blocksInTower}`);
      const flash = await p3.textContent('#hint-text');
      check('[yere-bırakma] geri bildirim: "Oyuncu 1 bloğu yere bıraktı. Sıra Oyuncu 2’de."', /Oyuncu 1 bloğu yere bıraktı/.test(flash) && /Sıra Oyuncu 2’de/.test(flash), `"${flash}"`);
      check('[yere-bırakma] DOM: Oyuncu 1 sayacı 1, Oyuncu 2 aktif', (await p3.textContent('#moves-0')) === '1' && (await p3.evaluate(() => document.getElementById('player-1').classList.contains('is-active') && !document.getElementById('player-0').classList.contains('is-active') && document.getElementById('player-state-1').textContent === 'şimdi oynuyor')));
      await p3.screenshot({ path: path.join(out, '13-drop-pass.png') });
      // Blok masaya düşerken sıra değişmeden kalır.
      await sleep(1000);
      sd = await st(p3);
      const lp = await p3.evaluate(() => { const b = window.__jenga.game.blocks[38].body.position; return { x: b.x, y: b.y, z: b.z, inTower: window.__jenga.game.blocks[38].inTower }; });
      check('[yere-bırakma] blok masada kaldı, sıra hâlâ Oyuncu 2’de', sd.state === 'idle' && sd.player === 1 && sd.moves[0] === 1 && sd.moves[1] === 0 && !lp.inTower && lp.y < 0.2, `player=${sd.player} blok y=${lp.y.toFixed(2)} kuleİçi=${lp.inTower}`);
    } else {
      await p3.mouse.up();
    }
  }
  // --- 6c: Çapraz çekiş — blok yarıdan fazla çıkınca el yana kayarsa blok kalan yolu
  // kendiliğinden tamamlar ve yana gelir; böylece çekilen blok eksen hattına mahkûm kalmaz.
  await p3.keyboard.press('r');
  await sleep(1300);
  sd = await st(p3);
  check('[capraz-cekis] R ile kule sıfırlandı (18 kat, 54 blok, sayaçlar sıfır)', sd.layers === 18 && sd.blocksInTower === 54 && sd.moves[0] === 0 && sd.moves[1] === 0 && sd.player === 0 && sd.state === 'idle', `kat=${sd.layers} blok=${sd.blocksInTower} moves=${JSON.stringify(sd.moves)} player=${sd.player}`);
  const idxC = 50; // kat 16 (x ekseni), orta-ön sıra: yana kayma z yönünde ölçülür
  const ptC = await hoverPoint(p3, idxC);
  check('[capraz-cekis] #50 seçilebilir', !!ptC, ptC ? `(${ptC.x.toFixed(0)}, ${ptC.y.toFixed(0)})` : 'görünür nokta yok');
  if (ptC) {
    await p3.mouse.move(ptC.x, ptC.y, { steps: 6 });
    await sleep(150);
    await p3.mouse.down();
    await sleep(160);
    sd = await st(p3);
    check('[capraz-cekis] #50 çekme modunda tutuldu', sd.state === 'pull' && sd.grabKind === 'pull' && sd.heldIdx === idxC, `state=${sd.state} held=${sd.heldIdx}`);
    const vecC = await pullVector(p3, idxC); // tam vektör = 1.03 × PULL_CLEAR birim
    const ul = Math.hypot(vecC.vx, vecC.vy) || 1;
    const qx = -vecC.vy / ul;
    const qy = vecC.vx / ul; // ekranda çekme eksenine dik birim yön
    const bx = ptC.x;
    const by = ptC.y;
    for (let k = 1; k <= 8; k++) {
      await p3.mouse.move(bx + (vecC.vx * 0.62 * k) / 8, by + (vecC.vy * 0.62 * k) / 8);
      await sleep(28);
      sd = await st(p3);
      if (sd.state !== 'pull') break;
    }
    const pC0 = await p3.evaluate((i) => { const b = window.__jenga.game.blocks[i].body.position; return { x: b.x, y: b.y, z: b.z }; }, idxC);
    check('[capraz-cekis] düz eksende %62 çekince blok hâlâ çekme modunda, otomatik çıkış başlamadı', sd.state === 'pull' && sd.grabKind === 'pull' && sd.pullAuto === false && sd.pullProgress > 0.55 && sd.pullProgress < 0.8, `state=${sd.state} auto=${sd.pullAuto} ilerleme=${(sd.pullProgress || 0).toFixed(2)}`);
    // El, eksenden yana 90 px kaysın (blok yarıdan fazla çıkmışken):
    for (let k = 1; k <= 6; k++) {
      await p3.mouse.move(bx + vecC.vx * 0.62 + qx * 15 * k, by + vecC.vy * 0.62 + qy * 15 * k);
      await sleep(30);
    }
    await sleep(450);
    sd = await st(p3);
    const pC1 = await p3.evaluate((i) => { const b = window.__jenga.game.blocks[i].body.position; return { x: b.x, y: b.y, z: b.z }; }, idxC);
    const latC = Math.abs(pC1.z - pC0.z);
    check('[capraz-cekis] el yana kayınca blok kendiliğinden çıkıp taşımaya geçti', sd.state === 'carry' && sd.grabKind === 'carry', `state=${sd.state} grab=${sd.grabKind}`);
    check('[capraz-cekis] blok eksenden yana da kaydı (z), yalnız ileri-geri değil', latC > 0.08 && pC1.x > pC0.x, `x ${pC0.x.toFixed(2)} → ${pC1.x.toFixed(2)}, z ${pC0.z.toFixed(2)} → ${pC1.z.toFixed(2)} (Δz=${latC.toFixed(2)})`);
    await p3.screenshot({ path: path.join(out, '14-angled-pull.png') });
    // Sol alta götürüp bırak: blok eksen hattının uzağına düşmeli.
    await p3.mouse.move(200, 780, { steps: 14 });
    await sleep(300);
    sd = await st(p3);
    check('[capraz-cekis] sol altta hayalet geçersiz, blok elde', sd.state === 'carry' && (!sd.ghost || !sd.ghost.valid), `ghost=${sd.ghost ? sd.ghost.valid : 'yok'}`);
    await p3.mouse.up();
    await sleep(1000);
    sd = await st(p3);
    const dC = await p3.evaluate((i) => { const b = window.__jenga.game.blocks[i].body; return { x: b.position.x, y: b.position.y, z: b.position.z, inTower: window.__jenga.game.blocks[i].inTower }; }, idxC);
    check('[capraz-cekis] bırakınca hamle Oyuncu 1’e yazıldı, sıra Oyuncu 2’ye geçti', sd.state === 'idle' && sd.moves[0] === 1 && sd.moves[1] === 0 && sd.player === 1 && sd.blocksInTower === 53, `state=${sd.state} moves=${JSON.stringify(sd.moves)} player=${sd.player} blok=${sd.blocksInTower}`);
    check('[capraz-cekis] blok masaya, eksen hattının uzağına düştü', !dC.inTower && dC.y < 0.2 && dC.x < -0.3 && Math.abs(dC.z - pC0.z) > 0.4, `pos=(${dC.x.toFixed(2)}, ${dC.y.toFixed(2)}, ${dC.z.toFixed(2)})`);
  }

  const clean3 = l3.filter((l) => !/GPU ile el modeli|kule\]/.test(l));
  check('[yere-bırakma] konsol temiz', clean3.length === 0, clean3.slice(0, 4).join(' | '));
  await c3.close();
}

// ---------------------------------------------------------------------------
// Test 7: Çöküş, oyun sonu, yeni kule
// ---------------------------------------------------------------------------
section('7. Kule devrilmesi, kazanan ve yeni oyun');
await page.evaluate(() => window.__jenga.nudge(7));
await page.waitForFunction(() => window.__jenga.state().state === 'over', null, { timeout: 12000 });
s = await st(page);
const loserName = s.over.loser === 0 ? 'Oyuncu 1' : 'Oyuncu 2';
const winnerName = s.over.winner === 0 ? 'Oyuncu 1' : 'Oyuncu 2';
check('kule devrildi ve kaybeden belirlendi', s.state === 'over' && s.over.winner === 1 - s.over.loser, `kaybeden=${loserName} kazanan=${winnerName}`);
await page.waitForFunction(() => window.__jenga.state().gameoverOpen === true, null, { timeout: 5000 });
await sleep(420);
check('oyun sonu katmanı açıldı', await page.isVisible('#gameover'));
check('kazanan ve kaybeden metinleri doğru', (await page.textContent('#gameover-kicker')) === `${loserName} kuleyi devirdi` && (await page.textContent('#gameover-winner-name')) === winnerName, `${await page.textContent('#gameover-kicker')} → ${winnerName}`);
check('oyun sonu satırı kat/hamle içeriyor', /Kule 19 kata kadar yükselmişti/.test(await page.textContent('#gameover-line')), await page.textContent('#gameover-line'));
check('ipucu çubuğu oyun sonunda gizli', await page.evaluate(() => document.getElementById('hint').classList.contains('is-hidden')));
await page.screenshot({ path: path.join(out, '11-gameover.png') });

await page.click('#btn-inspect');
await sleep(450);
check('"Tahtaya bak" katmanı kapatıyor, oyun durumu korunuyor', (await page.evaluate(() => document.getElementById('gameover').hidden)) && (await st(page)).gameoverOpen === false && (await st(page)).state === 'over');
// Oyun bittiyse taşlar tutulamaz
const frozen = await hoverPoint(page, 0);
if (frozen) {
  await page.mouse.move(frozen.x, frozen.y, { steps: 3 });
  await sleep(100);
  await page.mouse.down();
  await sleep(200);
  s = await st(page);
  check('oyun bittikten sonra bloklar tutulamıyor', s.state === 'over' && s.grabKind === null, `state=${s.state}`);
  await page.mouse.up();
}

await page.keyboard.press('r');
await sleep(600);
s = await st(page);
check('R: oyun sonundan yeni küle dönüş', s.state === 'idle' && s.layers === 18 && s.blocksInTower === 54 && s.over === null && s.player === 0 && (await page.evaluate(() => document.getElementById('gameover').hidden)), `state=${s.state} kat=${s.layers}`);

// İkinci çöküş: "Yeni kule kur" düğmesi
section('8. İkinci çöküş → "Yeni kule kur"');
await sleep(500);
await page.evaluate(() => window.__jenga.nudge(7));
await page.waitForFunction(() => window.__jenga.state().gameoverOpen === true, null, { timeout: 15000 });
const winner2 = (await st(page)).over.winner;
check('ikinci çöküşte de kazanan var', winner2 === 0 || winner2 === 1);
await sleep(350);
await page.click('#btn-again');
await sleep(600);
s = await st(page);
check('"Yeni kule kur" kuleyi sıfırlıyor', s.state === 'idle' && s.layers === 18 && s.blocksInTower === 54 && s.moves[0] === 0 && s.moves[1] === 0 && (await page.evaluate(() => document.getElementById('gameover').hidden)), `moves=${JSON.stringify(s.moves)}`);
await page.screenshot({ path: path.join(out, '12-after-again.png') });

// Yerel depolama tercihleri
section('9. Konsol ve hata günlüğü');
const realLogs = logs.filter((l) => !/GPU ile el modeli|kule\]/.test(l));
check('tarayıcı konsolunda hata/uyarı yok', realLogs.length === 0, realLogs.slice(0, 6).join(' | '));

await ctx.close();
await browser.close();
server.kill();

// ---------------------------------------------------------------------------
// Özet
// ---------------------------------------------------------------------------
const passed = results.filter((r) => r.ok).length;
console.log(`\nSonuç: ${passed}/${results.length} kontrol geçti, ${failed} başarısız.`);
if (failed) {
  console.log('Başarısızlar:');
  for (const r of results.filter((x) => !x.ok)) console.log(` - ${r.name} ${r.detail}`);
}
process.exit(failed ? 1 : 0);
