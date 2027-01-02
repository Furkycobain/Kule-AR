// Kamera + AR + el takibi hattı testi: Edge sahte kamera cihazıyla açılır; MediaPipe gerçekten yüklenir.
// Gerçek bir el fiziksel olarak yoktur; el noktaları test tarafından enjekte edilir (aşağıda).
// Kullanım: node tests/e2e-camera.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'tests', 'out');
await mkdir(out, { recursive: true });
const PORT = 5232;
const URL = `http://localhost:${PORT}/`;
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  const ok = !!cond;
  if (!ok) failed++;
  results.push({ name, ok, detail });
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? `  · ${detail}` : ''}`);
  return ok;
}
function section(title) { console.log(`\n${title}`); }

const server = spawn(process.execPath, ['server.mjs', '--no-open', '--port', String(PORT)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => process.stderr.write(`[sunucu] ${d}`));
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(URL)).ok) break; } catch { /* bekle */ }
  await sleep(150);
}

const browser = await chromium.launch({
  executablePath: EDGE,
  headless: true,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, permissions: ['camera'] });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const st = () => page.evaluate(() => window.__jenga.state());

console.log('Kule kamera testi — Edge sahte kamera (--use-fake-device-for-media-stream), 1440×900');

// ---------------------------------------------------------------------------
section('1. Karşılama → "Kamerayı aç" → AR sahnesi + MediaPipe');
await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.__jenga && window.__jenga.state, null, { timeout: 15000 });
await sleep(700);
const t0 = Date.now();
await page.click('#btn-start-camera');
await page.waitForFunction(() => {
  const s = window.__jenga.state();
  return s.cameraOn === true || (s.cameraBusy === false && document.getElementById('welcome-error').hidden === false);
}, null, { timeout: 60000 }).catch(() => {});
await sleep(900);
let s = await st();
const loadMs = Date.now() - t0;
const welcomeErr = await page.evaluate(() => ({ hidden: document.getElementById('welcome-error').hidden, text: document.getElementById('welcome-error').textContent }));
if (!s.cameraOn) console.log(`  bilgi: kamera açılamadı: "${welcomeErr.text}"`);
check('kamera + el modeli açıldı', s.cameraOn === true && s.cameraBusy === false, `${loadMs} ms, tracker=${s.trackerStatus}, delegate=${s.trackerDelegate}`);
check('oyun otomatik başladı, El modunda', s.phase === 'play' && s.mode === 'el' && !(await page.isVisible('#welcome')));
check('AR sahne sınıfları', await page.evaluate(() => ['scene-ar', 'cam-on', 'ctrl-camera', 'mode-el'].every((c) => document.body.classList.contains(c))));
const stageInfo = await page.evaluate(() => {
  const v = document.getElementById('camera');
  const stg = window.__jenga.stage;
  return {
    videoW: v.videoWidth, videoH: v.videoHeight, paused: v.paused, ready: v.readyState, hasStream: !!v.srcObject,
    opacity: getComputedStyle(v).opacity, transform: getComputedStyle(v).transform,
    floorVisible: stg.studioFloor.visible, sceneMode: stg.sceneMode,
    bgAlpha: stg.renderer.getClearAlpha(),
  };
});
console.log('  bilgi: sahne', JSON.stringify(stageInfo));
check('webcam akışı oynuyor (sahte cihaz)', stageInfo.hasStream && stageInfo.paused === false && stageInfo.videoW > 0 && stageInfo.ready >= 2, `${stageInfo.videoW}×${stageInfo.videoH}`);
check('video aynalanmış ve görünür', stageInfo.opacity === '1' && /matrix\(-1/.test(stageInfo.transform));
check('AR modu: gökyüzü saydam, stüdyo zemini gizli', stageInfo.floorVisible === false && stageInfo.sceneMode === 'ar' && stageInfo.bgAlpha === 0, `alpha=${stageInfo.bgAlpha}`);
check('durum çipi "El bekleniyor" (sahte kamerada el yok)', (await page.textContent('#status-text')) === 'El bekleniyor', await page.textContent('#status-text'));
const hint0 = await page.textContent('#hint-text');
check('ipucu eli kameraya göstermeyi söylüyor', /Elini kameraya göster/i.test(hint0), `"${hint0}"`);
check('MediaPipe gerçekten yüklendi (GPU veya CPU)', s.trackerStatus === 'ready' && ['GPU', 'CPU'].includes(s.trackerDelegate), `delegate=${s.trackerDelegate}`);
await page.screenshot({ path: path.join(out, '20-ar-waiting.png') });

// ---------------------------------------------------------------------------
section('2. Kamera düğmesi: kapat → stüdyo, aç → AR');
await page.click('#btn-camera');
await sleep(700);
s = await st();
const offInfo = await page.evaluate(() => ({
  hasStream: !!document.getElementById('camera').srcObject,
  trackState: window.__jenga.tracker.stream ? 'akış var' : 'akış durdu',
  floor: window.__jenga.stage.studioFloor.visible,
  videoOpacity: getComputedStyle(document.getElementById('camera')).opacity,
}));
check('kamera kapandı, akış durduruldu, stüdyoya dönüldü', s.cameraOn === false && s.cameraBusy === false && !offInfo.hasStream && offInfo.floor === true && await page.evaluate(() => document.body.classList.contains('scene-studio')));
check('kamera düğmesi etiketi güncel', (await page.textContent('#camera-label')) === 'Kamera kapalı');
await page.click('#btn-camera');
await page.waitForFunction(() => window.__jenga.state().cameraOn === true, null, { timeout: 30000 });
await sleep(500);
s = await st();
check('kamera yeniden açıldı', s.cameraOn === true && await page.evaluate(() => document.body.classList.contains('scene-ar') && window.__jenga.stage.studioFloor.visible === false));

// ---------------------------------------------------------------------------
section('3. Kamera modunda enjekte edilen el: kıstır → çek → taşı → bırak');
// Not: Aşağıdaki noktalar MediaPipe çıktısı yerine geçer; tracker.update, kıstırma eşikleri,
// yumuşatma, işaretçi ve çekme/taşıma/bırakma hattı gerçek uygulama kodudur.
await page.evaluate(() => {
  const j = window.__jenga;
  window.__fakeHand = { x: 500, y: 300, pinch: false, enabled: true, ratio: null, roll: 0 };
  window.__fakeHand2 = { x: 1270, y: 220, pinch: false, enabled: false, ratio: null, roll: 0 };
  j.tracker.landmarker.detectForVideo = () => {
    const v = document.getElementById('camera');
    const W = innerWidth, H = innerHeight, vw = v.videoWidth || 1280, vh = v.videoHeight || 720;
    const scale = Math.max(W / vw, H / vh), dw = vw * scale, dh = vh * scale;
    const ox = (W - dw) / 2, oy = (H - dh) / 2;
    const toNorm = (px, py) => ({ x: 1 - (px - ox) / dw, y: (py - oy) / dh, z: 0 });
    // Ekran piksellerinde basit bir el iskeleti; başparmak (4) ve işaret (8) uçları kıstırma noktasını belirler.
    // Temsili el, ekran pikselinde işaret parmağı ucuna (8) demirlenir: parmak ucu iki pozdada (0, 0).
    // Kıstırırken başparmak ucu (4) işaret ucuna yaklaşır; gerçek elde olduğu gibi işaret parmağı yerinde kalır.
    const open = [
      [30, 150], [10, 122], [-14, 104], [-32, 88], [-52, 70],
      [12, 72], [6, 46], [2, 22], [0, 0],
      [28, 68], [28, 40], [28, 16], [28, -6],
      [44, 72], [48, 46], [50, 22], [52, 0],
      [58, 82], [64, 58], [68, 38], [70, 20],
    ];
    const closed = open.map((p) => p.slice());
    closed[1] = [-12, 120]; closed[2] = [-22, 88]; closed[3] = [-22, 50]; closed[4] = [-3, 1];
    // Bir sahte eli normalize noktalara çevir (roll: tüm iskeleti işaret ucu (8) etrafında döndür —
    // açık avucu sağa/sola yatırma).
    const oneHand = (f) => {
      const pose = f.pinch ? closed : open;
      const roll = f.roll || 0;
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const toPts = (arr) => arr.map(([dx, dy]) => toNorm(f.x + dx * cr - dy * sr, f.y + dx * sr + dy * cr));
      if (typeof f.ratio === 'number') {
        // Kıstırma oranını doğrudan ayarla: başparmak ucu (4), işaret ucundan (8) ratio × avuç boyu
        // uzakta dursun (bu iskelette avuç boyu 82 px). Eşik ve histerezis testleri için.
        const tuned = closed.map((p) => p.slice());
        tuned[4] = [-f.ratio * 82, -f.ratio * 10];
        return toPts(tuned);
      }
      return toPts(pose);
    };
    const hands = [];
    if (window.__fakeHand.enabled) hands.push(oneHand(window.__fakeHand));
    if (window.__fakeHand2 && window.__fakeHand2.enabled) hands.push(oneHand(window.__fakeHand2));
    return { landmarks: hands };
  };
});
const setHand = async (x, y, pinch, ratio = null, roll = 0) => {
  await page.evaluate(({ x, y, pinch, ratio, roll }) => { Object.assign(window.__fakeHand, { x, y, pinch, ratio, roll }); }, { x, y, pinch, ratio, roll });
};
// İkinci sahte el (yalnızca iki-el bölümünde açılır): açık avuçla kuleyi döndürür.
const setHand2 = async (x, y, pinch, ratio = null, roll = 0, enabled = true) => {
  await page.evaluate(({ x, y, pinch, ratio, roll, enabled }) => { Object.assign(window.__fakeHand2, { x, y, pinch, ratio, roll, enabled }); }, { x, y, pinch, ratio, roll, enabled });
};
async function getState() { return page.evaluate(() => window.__jenga.state()); }

const block = await page.evaluate(() => { const j = window.__jenga; const c = j.blockScreen(44); return { x: c.x, y: c.y, hit: j.pickAt(c.x, c.y) }; });
check('hedef blok #44 görünür', block.hit === 44, `(${block.x.toFixed(0)}, ${block.y.toFixed(0)}) → #${block.hit}`);
// Temsili elde işaretçi daima işaret parmağı ucudur; uç doğrudan blok merkezine gelsin.
await setHand(block.x, block.y, false);
await sleep(450);
s = await getState();
check('el algılandı, iskelet çiziliyor', s.pointer.source === 'camera' && s.pointer.active === true && s.pointer.hasLandmarks === true && s.pointer.pinch === false, `pointer=(${s.pointer.x.toFixed(0)}, ${s.pointer.y.toFixed(0)})`);
check('durum çipi "El algılanıyor"', (await page.textContent('#status-text')) === 'El algılanıyor');
const hint1 = await page.textContent('#hint-text');
check('ipucu kıstırmayı anlatıyor', /kıstır/i.test(hint1), `"${hint1}"`);
check('açık elle blok vurgulanıyor', s.hoverIdx === 44, `hoverIdx=${s.hoverIdx}`);
await page.screenshot({ path: path.join(out, '21-ar-hand-open.png') });

// Blok merkezine kıstır: işaretçi iki ucun ortasına (blok merkezine) otursun.
await setHand(block.x, block.y, true);
await sleep(320);
s = await getState();
check('kıstırma algılandı ve blok çekme modunda tutuldu', s.pointer.pinch === true && s.state === 'pull' && s.grabKind === 'pull' && s.heldIdx === 44, `pinch=${s.pointer.pinch} state=${s.state} src=${s.pointer.source}`);
await page.screenshot({ path: path.join(out, '22-ar-pinched.png') });

// Çekme ekseni boyunca kademeli hareket
const ps = await page.evaluate(() => { const j = window.__jenga; const a = j.pullScreen(44, 1), b = j.pullScreen(44, -1); return Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y) >= Math.hypot(b.to.x - b.from.x, b.to.y - b.from.y) ? a : b; });
const vx = ps.to.x - ps.from.x, vy = ps.to.y - ps.from.y;
let carry = false;
for (let k = 1; k <= 20; k++) {
  await setHand(ps.from.x + (vx * 1.16 * k) / 20, ps.from.y + (vy * 1.16 * k) / 20, true);
  await sleep(48);
  s = await getState();
  if (s.state === 'carry') { carry = true; if (k >= 13) break; }
}
check('blok ekseninde dışarı çekildi ve taşımaya geçti', carry && s.state === 'carry', `state=${s.state}`);
if (carry) {
  // Hayalet yuva görünene kadar kuleyi bekle ve eli yuvanın üstüne götür.
  await page.waitForFunction(() => {
    const g = window.__jenga.game;
    for (const b of g.blocks) {
      if (!b.inTower) continue;
      if (b.body.velocity.lengthSquared() > 0.0004 || b.body.angularVelocity.lengthSquared() > 0.0004) return false;
    }
    return true;
  }, null, { timeout: 4000 }).catch(() => {});
  let g = null, gs = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    gs = await page.evaluate(() => { const x = window.__jenga.ghostScreen(); return x ? { x: x.x, y: x.y, ghost: x.ghost } : null; });
    if (!gs) break;
    await setHand(gs.x, gs.y, true);
    await sleep(420);
    s = await getState();
    g = s.ghost;
    if (g && g.valid && g.slot === gs.ghost.slot && g.layer === gs.ghost.layer) break;
  }
  check('hayalet yuva geçerli, el onun üzerinde', !!(g && g.valid), g ? `kat ${g.layer + 1}, yuva ${g.slot} @ (${gs.x.toFixed(0)}, ${gs.y.toFixed(0)})` : 'ghost yok');
  await page.screenshot({ path: path.join(out, '23-ar-ghost.png') });
  // Kıstırmayı bırak (el açık kalır)
  await setHand(gs.x, gs.y, false);
  await sleep(140);
  s = await getState();
  await page.waitForFunction(() => window.__jenga.state().state === 'idle', null, { timeout: 4000 });
  await sleep(150);
  s = await getState();
  check('bırakınca yuva oturdu, hamle Oyuncu 1’e yazıldı', s.state === 'idle' && s.moves[0] === 1 && s.player === 1 && s.layers === 19, `moves=${JSON.stringify(s.moves)} kat=${s.layers}`);
  await page.screenshot({ path: path.join(out, '24-ar-placed.png') });
}

// ---------------------------------------------------------------------------
section('3b. Kıstırma dayanıklılığı: kayma payı, eşikler, kurulu kıstırma');

// A. Seçili blok, işaretçi bloğun tam üstünden kaysa da tutulur. Üst katmandaki blok seçilir:
// üstünde boş alan olduğu için ışının ıskaladığı ama bloğa yakın kalan nokta rahat bulunur.
await page.evaluate(() => { window.__fakeHand.ratio = null; window.__jenga.reset(); });
await sleep(1400);
let s0 = await getState();
check('kule sıfırlandı (yeniden 18 kat, 54 blok, hamleler temiz)', s0.layers === 18 && s0.blocksInTower === 54 && s0.moves[0] === 0 && s0.moves[1] === 0, `kat=${s0.layers} blok=${s0.blocksInTower}`);

const top = await page.evaluate(() => {
  const j = window.__jenga;
  for (const i of [51, 52, 53]) {
    const c = j.blockScreen(i);
    if (j.pickAt(c.x, c.y) === i) return { i, x: c.x, y: c.y };
  }
  return null;
});
check('üst katmanda seçilebilir blok bulundu', !!top, top ? `#${top.i} @ (${top.x.toFixed(0)}, ${top.y.toFixed(0)})` : 'yok');

if (top) {
  await setHand(top.x, top.y, false);
  await sleep(450);
  s = await getState();
  check('açık el bloğun üstünde: blok seçili', s.hoverIdx === top.i, `hoverIdx=${s.hoverIdx} beklenen=${top.i}`);
  // Kesin ışının ıskaladığı ama tolerans yarıçapı içinde kalan bir nokta bul (blok kenarına yakın).
  const drift = await page.evaluate(({ x, y, idx }) => {
    const j = window.__jenga;
    const radius = Math.max(26, Math.min(52, Math.min(innerWidth, innerHeight) * 0.045));
    for (let r = 4; r <= radius - 2; r += 2) {
      for (let a = 0; a < 24; a++) {
        const px = x + Math.cos((a / 24) * Math.PI * 2) * r;
        const py = y + Math.sin((a / 24) * Math.PI * 2) * r;
        if (j.pickAt(px, py) !== -1) continue;
        if (j.stage.pickNear(j.stage.ndcFromPx(px, py), px, py, j.game.blocks, radius) === idx) return { x: px, y: py, r };
      }
    }
    return null;
  }, { x: top.x, y: top.y, idx: top.i });
  check('kayma noktası bulundu: kesin ışın ıskalıyor, toleranslı seçim aynı bloğu diyor', !!drift, drift ? `(${drift.x.toFixed(0)}, ${drift.y.toFixed(0)}), ${drift.r} px` : 'yok');
  if (drift) {
    await setHand(drift.x, drift.y, false);
    await sleep(400);
    s = await getState();
    check('işaretçi bloktan kaysa da blok seçili kalıyor', s.hoverIdx === top.i && s.pointer.pinch === false, `hoverIdx=${s.hoverIdx} pinch=${s.pointer.pinch}`);
    await setHand(drift.x, drift.y, true);
    await sleep(350);
    s = await getState();
    check('kayan noktada kıstırma seçili bloğu tutuyor (çekme modu)', s.pointer.pinch === true && s.grabKind === 'pull' && s.state === 'pull' && s.heldIdx === top.i, `pinch=${s.pointer.pinch} state=${s.state} held=${s.heldIdx} grab=${s.grabKind}`);
    await setHand(drift.x, drift.y, false);
    await sleep(500);
    s = await getState();
    check('erken bırakma: blok yerinde kaldı, hamle yazılmadı', s.state === 'idle' && s.moves[0] === 0 && s.moves[1] === 0 && s.layers === 18, `state=${s.state} moves=${JSON.stringify(s.moves)}`);
  }
}

// B. Eşikler ve histerezis: el boş alanda, kıstırma oranı doğrudan ayarlanır (avuç boyu = 1).
await setHand(220, 220, false);
await sleep(450);
await setHand(220, 220, false, 0.62);
await sleep(450);
s = await getState();
check('eşik üstü oran (0.62) kıstırma sayılmıyor', s.pointer.pinch === false && s.state === 'idle', `pinch=${s.pointer.pinch} oran=${s.pointer.ratio == null ? '?' : s.pointer.ratio.toFixed(2)}`);
await setHand(220, 220, false, 0.45);
await sleep(450);
s = await getState();
check('0.45 oranı kıstırma sayılıyor (eski 0.38 eşiği bunu kaçırıyordu)', s.pointer.pinch === true && s.grabKind === null, `pinch=${s.pointer.pinch} oran=${s.pointer.ratio == null ? '?' : s.pointer.ratio.toFixed(2)}`);
await setHand(220, 220, false, 0.62);
await sleep(450);
s = await getState();
check('0.62 orana gevşese de tutuş sürüyor (histerezis)', s.pointer.pinch === true, `pinch=${s.pointer.pinch} oran=${s.pointer.ratio == null ? '?' : s.pointer.ratio.toFixed(2)}`);
await setHand(220, 220, false, 0.93);
await sleep(500);
s = await getState();
check('0.93 oranda (el açık) kıstırma bırakılıyor', s.pointer.pinch === false, `pinch=${s.pointer.pinch} oran=${s.pointer.ratio == null ? '?' : s.pointer.ratio.toFixed(2)}`);

// C. Kurulu kıstırma: önce kıstır, sonra eli bloğun üstüne götür — blok tutulur.
// Önceki tut-bırak denemesinden sonra kule birkaç piksel oturmuş olabilir; hedef taze ölçülür.
const topC = await page.evaluate(() => {
  const j = window.__jenga;
  for (const i of [51, 52, 53]) {
    const c = j.blockScreen(i);
    if (j.pickAt(c.x, c.y) === i) return { i, x: c.x, y: c.y };
  }
  return null;
});
if (topC) {
  const aboveY = topC.y - 120; // blogun tam üstünde, boş alan
  await setHand(topC.x, aboveY, false);
  await sleep(350);
  await setHand(topC.x, aboveY, true);
  await sleep(400);
  s = await getState();
  check('boş alanda kıstırma: tutulan blok yok, kıstırma kurulu', s.pointer.pinch === true && s.grabKind === null && s.pinchArmed === true && s.hoverIdx === -1, `pinch=${s.pointer.pinch} armed=${s.pinchArmed} grab=${s.grabKind} hover=${s.hoverIdx}`);
  await setHand(topC.x, topC.y, true);
  await sleep(450);
  s = await getState();
  check('kıstırma kapalıyken bloğun üstüne gelince blok tutuluyor', s.pointer.pinch === true && s.grabKind === 'pull' && s.state === 'pull' && [51, 52, 53].includes(s.heldIdx), `hedef=#${topC.i}, tutulan=#${s.heldIdx} state=${s.state}`);
  await setHand(topC.x, topC.y, false);
  await sleep(500);
  s = await getState();
  check('el açılınca blok yerinde kaldı, kıstırma yeniden kuruldu', s.state === 'idle' && s.pinchArmed === true && s.moves[0] === 0 && s.moves[1] === 0, `state=${s.state} armed=${s.pinchArmed} moves=${JSON.stringify(s.moves)}`);
} else {
  check('kurulu kıstırma için üst katmanda blok bulundu', false, 'üst katman bloğu seçilemedi');
}

// ---------------------------------------------------------------------------
section('3b2. Çapraz çekiş (kamera): yarıdan fazla çıkan blok, el yana kayınca kendiliğinden çıkar ve yana gelir');
await page.evaluate(() => { window.__fakeHand.ratio = null; window.__fakeHand.roll = 0; window.__jenga.reset(); });
await sleep(1300);
const b44c = await page.evaluate(() => { const j = window.__jenga; const c = j.blockScreen(44); return { x: c.x, y: c.y, hit: j.pickAt(c.x, c.y) }; });
check('çapraz çekiş için #44 seçilebilir', b44c.hit === 44, `(${b44c.x.toFixed(0)}, ${b44c.y.toFixed(0)}) → #${b44c.hit}`);
if (b44c.hit === 44) {
  await setHand(b44c.x, b44c.y, false);
  await sleep(450);
  await setHand(b44c.x, b44c.y, true);
  await sleep(350);
  s = await getState();
  check('çapraz çekiş: kıstırınca blok çekme modunda tutuldu', s.state === 'pull' && s.grabKind === 'pull' && s.heldIdx === 44, `state=${s.state} held=${s.heldIdx}`);
  const psC = await page.evaluate(() => { const j = window.__jenga; const a = j.pullScreen(44, 1), b = j.pullScreen(44, -1); return Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y) >= Math.hypot(b.to.x - b.from.x, b.to.y - b.from.y) ? a : b; });
  const vxc = psC.to.x - psC.from.x, vyc = psC.to.y - psC.from.y;
  const lenc = Math.hypot(vxc, vyc) || 1;
  const qxc = -vyc / lenc, qyc = vxc / lenc;
  const hxc = psC.from.x + vxc * 0.7, hyc = psC.from.y + vyc * 0.7;
  for (let k = 1; k <= 12; k++) {
    await setHand(psC.from.x + (vxc * 0.7 * k) / 12, psC.from.y + (vyc * 0.7 * k) / 12, true);
    await sleep(44);
  }
  s = await getState();
  const posC0 = await page.evaluate(() => { const p = window.__jenga.game.blocks[44].body.position; return { x: p.x, y: p.y, z: p.z }; });
  check('eksende %70 çekince blok hâlâ çekme modunda, otomatik çıkış başlamadı', s.state === 'pull' && s.pullAuto === false && s.pullProgress > 0.5 && s.pullProgress < 0.9, `state=${s.state} auto=${s.pullAuto} ilerleme=${(s.pullProgress || 0).toFixed(2)}`);
  // El, çekme eksenine dik yönde 90 px kaysın (blok yarıdan fazla çıkmışken):
  for (let k = 1; k <= 6; k++) {
    await setHand(hxc + qxc * 15 * k, hyc + qyc * 15 * k, true);
    await sleep(44);
  }
  await sleep(450);
  s = await getState();
  const posC1 = await page.evaluate(() => { const p = window.__jenga.game.blocks[44].body.position; return { x: p.x, y: p.y, z: p.z }; });
  const latC = Math.abs(posC1.z - posC0.z);
  check('el yana kayınca blok kendiliğinden çıkıp taşımaya geçti', s.state === 'carry' && s.grabKind === 'carry', `state=${s.state} grab=${s.grabKind}`);
  check('blok eksenden yana da kaydı (z)', latC > 0.08, `x ${posC0.x.toFixed(2)} → ${posC1.x.toFixed(2)}, z ${posC0.z.toFixed(2)} → ${posC1.z.toFixed(2)} (Δz=${latC.toFixed(2)})`);
  await page.screenshot({ path: path.join(out, '27-ar-angled-pull.png') });
  // Kulenin uzağına (sol alt) götür ve bırak: yere bırakma kuralı kamera hattında da çalışır.
  await setHand(200, 760, true);
  await sleep(700);
  s = await getState();
  check('taşınan blok kulenin uzağında, hayalet geçersiz', s.state === 'carry' && (!s.ghost || !s.ghost.valid), `ghost=${s.ghost ? s.ghost.valid : 'yok'}`);
  await setHand(200, 760, false);
  await sleep(900);
  s = await getState();
  const dropC = await page.evaluate(() => { const b = window.__jenga.game.blocks[44]; return { x: b.body.position.x, y: b.body.position.y, z: b.body.position.z, inTower: b.inTower }; });
  check('kamera: yere bırakınca hamle P1’e yazıldı, sıra P2’ye geçti', s.state === 'idle' && s.moves[0] === 1 && s.moves[1] === 0 && s.player === 1 && s.blocksInTower === 53, `state=${s.state} moves=${JSON.stringify(s.moves)} player=${s.player} blok=${s.blocksInTower}`);
  check('kamera: blok masaya, eksen hattının uzağına düştü', !dropC.inTower && dropC.y < 0.2 && dropC.x < -0.2 && Math.abs(dropC.z - posC0.z) > 0.4, `pos=(${dropC.x.toFixed(2)}, ${dropC.y.toFixed(2)}, ${dropC.z.toFixed(2)})`);
}

// ---------------------------------------------------------------------------
section('3c. Açık avuçla kule döndürme (yatış → dönüş, ±90° = 360°)');

// Kuleyi sıfırla, açık avucu boş bir noktaya getir (düz, yatış 0).
await page.evaluate(() => { window.__fakeHand.ratio = null; window.__fakeHand.roll = 0; window.__jenga.reset(); });
await sleep(1300);
await setHand(300, 520, false, null, 0);
await sleep(550);
s = await getState();
const cam0 = await page.evaluate(() => { const c = window.__jenga.stage.camera.position; return { x: c.x, y: c.y, z: c.z }; });
check('açık avuç algılandı, yörünge varsayılan açıda (0), kule dönmedi', s.openPalm === true && s.palmTracking === true && s.orbitTarget === 0 && Math.abs(s.orbitYaw) < 1e-6 && s.hoverIdx === -1, `openPalm=${s.openPalm} tracking=${s.palmTracking} hedef=${s.orbitTarget} yaw=${s.orbitYaw.toFixed(4)} hover=${s.hoverIdx}`);
const hintPalm = await page.textContent('#hint-text');
check('ipucu açık avuçla döndürmeyi anlatıyor', /yatırarak kuleyi döndür/i.test(hintPalm), `"${hintPalm}"`);

// Ölü bölge: eşiğin altındaki titreme (0.02 rad ≈ 1.1°) kuleyi döndürmez.
await setHand(300, 520, false, null, 0.02);
await sleep(400);
s = await getState();
check('ölü bölge: küçük titreme kuleyi döndürmüyor', s.orbitTarget === 0 && Math.abs(s.orbitYaw) < 1e-6, `hedef=${s.orbitTarget}`);
await setHand(300, 520, false, null, 0);
await sleep(150);

// Sağa yatır (+0.5 rad ≈ 29°): kule, elin yatışının 2 katı kadar (ters yöne dolanan kamera) döner.
await setHand(300, 520, false, null, 0.5);
await sleep(650);
s = await getState();
const cam1 = await page.evaluate(() => { const c = window.__jenga.stage.camera.position; return { x: c.x, y: c.y, z: c.z }; });
const camMoved = Math.hypot(cam1.x - cam0.x, cam1.y - cam0.y, cam1.z - cam0.z);
check('el sağa yatınca kule yatışın 2 katı dönüyor (hedef ≈ -1.0 rad)', Math.abs(s.orbitTarget - (-1.0)) < 0.03, `hedef=${s.orbitTarget.toFixed(3)} rad, beklenen=-1.000`);
check('kamera yörüngede hedefe yaklaştı', Math.abs(s.orbitYaw - s.orbitTarget) < 0.03 && camMoved > 1.0, `yaw=${s.orbitYaw.toFixed(3)} hedef=${s.orbitTarget.toFixed(3)} kamera kayması=${camMoved.toFixed(2)} birim`);
const rotHit = await page.evaluate(() => {
  const j = window.__jenga;
  for (const i of [51, 52, 53]) {
    const c = j.blockScreen(i);
    if (c.x > 40 && c.x < innerWidth - 40 && c.y > 40 && c.y < innerHeight - 40 && j.pickAt(c.x, c.y) === i) return { i, x: c.x, y: c.y };
  }
  return null;
});
check('dönen kule ekranda kalıyor ve ışınla seçilebiliyor', !!rotHit, rotHit ? `#${rotHit.i} @ (${rotHit.x.toFixed(0)}, ${rotHit.y.toFixed(0)})` : 'yok');
await page.screenshot({ path: path.join(out, '25-ar-rotated.png') });

// Tam tur: avuç -1.6 rad'dan +1.6 rad'a yatırılır; toplam 3.2 rad yatış × 2 = 6.4 rad > 360°.
// (Sıfırlama yörüngeyi 0'a alır; avuç -1.6 rad'da ilk kez görülünce dayanak alınır, kule dönmez.)
await page.evaluate(() => { window.__fakeHand.roll = -1.6; window.__jenga.reset(); });
await sleep(1300);
s = await getState();
check('sıfırlama yörüngeyi 0’a getirdi, avuç yeni açıda dayanak alındı', Math.abs(s.orbitTarget) < 1e-6 && s.openPalm === true && s.palmTracking === true, `hedef=${s.orbitTarget} openPalm=${s.openPalm} tracking=${s.palmTracking}`);
// El, takip sıçraması sayılmasın diye kare başına < 0.6 rad adımlarla yatırılır (gerçek elde de böyle).
let sMid = null;
for (const r of [-1.1, -0.6, -0.1, 0.4, 0.9, 1.4, 1.6]) {
  await setHand(300, 520, false, null, r);
  await sleep(140);
  sMid = await getState();
  if (r === -0.1) check('soldan düze: yarım tur (hedef ≈ -3.0 rad)', Math.abs(sMid.orbitTarget - (-3.0)) < 0.08, `hedef=${sMid.orbitTarget.toFixed(3)} rad (r=${r})`);
}
await sleep(1100);
s = await getState();
check('düzden sağa: toplam 360°’den fazla dönüş (|hedef| ≥ 2π)', Math.abs(s.orbitTarget) >= Math.PI * 2 - 0.01 && Math.abs(s.orbitYaw - s.orbitTarget) < 0.05, `hedef=${s.orbitTarget.toFixed(3)} rad (${(s.orbitTarget * 180 / Math.PI).toFixed(0)}°), yaw=${s.orbitYaw.toFixed(3)}`);
const fullHit = await page.evaluate(() => {
  const j = window.__jenga;
  for (const i of [51, 52, 53]) {
    const c = j.blockScreen(i);
    if (c.x > 40 && c.x < innerWidth - 40 && c.y > 40 && c.y < innerHeight - 40 && j.pickAt(c.x, c.y) === i) return { i, x: c.x, y: c.y };
  }
  return null;
});
check('tam tur sonunda kule hâlâ ekranda ve seçilebilir', !!fullHit, fullHit ? `#${fullHit.i} @ (${fullHit.x.toFixed(0)}, ${fullHit.y.toFixed(0)})` : 'yok');
await page.screenshot({ path: path.join(out, '26-ar-360.png') });

// Tek karede dev sıçrama (takip kopması / el kaybolup başka açıdan dönme) dönüşe eklenmez.
const beforeGlitch = s.orbitTarget;
await setHand(300, 520, false, null, -1.2);
await sleep(350);
s = await getState();
check('tek karedeki büyük sıçrama (takip kopması) dönüşe eklenmiyor', s.openPalm === true && Math.abs(s.orbitTarget - beforeGlitch) < 1e-9, `hedef=${s.orbitTarget.toFixed(3)} (önce ${beforeGlitch.toFixed(3)})`);

// Kıstırma (kapalı el) sırasında kule dönmez; el yeniden açılınca eski açıdan sürer, zıplamaz.
const beforePinch = s.orbitTarget;
await setHand(300, 520, true, null, -0.4);
await sleep(500);
s = await getState();
check('kıstırırken (kapalı el) kule dönmüyor', s.pointer.pinch === true && s.openPalm === false && Math.abs(s.orbitTarget - beforePinch) < 1e-9, `pinch=${s.pointer.pinch} openPalm=${s.openPalm} hedef=${s.orbitTarget.toFixed(3)} (önce ${beforePinch.toFixed(3)})`);
await setHand(300, 520, false, null, -0.4);
await sleep(500);
s = await getState();
check('el yeniden açılınca kule zıplamıyor, aynı açıdan devam ediyor', s.openPalm === true && s.palmTracking === true && Math.abs(s.orbitTarget - beforePinch) < 1e-9, `hedef=${s.orbitTarget.toFixed(3)}`);

// Sonraki bölüm için kuleyi ve görünümü sıfırla.
await page.evaluate(() => { window.__fakeHand.roll = 0; window.__jenga.reset(); });
await sleep(800);
s = await getState();
check('sıfırlama görünümü de varsayılana döndürdü', Math.abs(s.orbitTarget) < 1e-6 && Math.abs(s.orbitYaw) < 1e-6, `hedef=${s.orbitTarget} yaw=${s.orbitYaw}`);

// ---------------------------------------------------------------------------
section('3d. İki elle: bir el bloğu tutarken diğer açık avuç kuleyi döndürür');
await page.evaluate(() => { window.__fakeHand.ratio = null; window.__fakeHand.roll = 0; window.__fakeHand.enabled = true; window.__fakeHand2.enabled = false; window.__jenga.reset(); });
await sleep(1200);
const b44t = await page.evaluate(() => { const j = window.__jenga; const c = j.blockScreen(44); return { x: c.x, y: c.y, hit: j.pickAt(c.x, c.y) }; });
check('iki el: #44 seçilebilir', b44t.hit === 44, `(${b44t.x.toFixed(0)}, ${b44t.y.toFixed(0)}) → #${b44t.hit}`);
if (b44t.hit === 44) {
  await setHand(b44t.x, b44t.y, false);
  await sleep(450);
  await setHand2(1270, 220, false, null, 0, true);
  await sleep(500);
  s = await getState();
  check('iki el algılanıyor: #1 işaretçi eli blokta, #2 açık avuç', s.handCount === 2 && s.pointer.active === true && s.pointer.pinch === false && s.hoverIdx === 44, `el=${s.handCount} hover=${s.hoverIdx} döndüren=${s.rotationHand}`);
  // #1 eli #44'ü kıstırır → çekme modu; açık avuçlu #2 el döndürme eli olur (henüz yatış 0).
  await setHand(b44t.x, b44t.y, true);
  await sleep(350);
  s = await getState();
  check('iki el: #1 kıstırınca blok çekme modunda tutuldu', s.state === 'pull' && s.grabKind === 'pull' && s.heldIdx === 44 && s.grabHandId === s.pointerHandId, `state=${s.state} held=${s.heldIdx} grabEl=${s.grabHandId} işaretçiEl=${s.pointerHandId}`);
  check('iki el: tutma sürerken açık avuçlu #2 döndürme eli, kule henüz dönmedi', s.handCount === 2 && s.rotationHand === 'second' && Math.abs(s.orbitTarget) < 1e-6, `el=${s.handCount} döndüren=${s.rotationHand} hedef=${s.orbitTarget}`);
  // #2 eli yatır (+0.45 rad): kule 2 katı döner; blok #1 elinde kalır.
  await setHand2(1270, 220, false, null, 0.45, true);
  await sleep(700);
  s = await getState();
  check('iki el: blok tutulurken #2 açık avuç kuleyi döndürdü (hedef ≈ -0.90 rad)', Math.abs(s.orbitTarget - (-0.9)) < 0.05 && Math.abs(s.orbitYaw - s.orbitTarget) < 0.04, `hedef=${s.orbitTarget.toFixed(3)} rad yaw=${s.orbitYaw.toFixed(3)}`);
  check('iki el: dönerken blok hâlâ #1 elinde, çekme sürüyor', s.state === 'pull' && s.grabKind === 'pull' && s.heldIdx === 44 && s.pointer.pinch === true && s.palmTracking === true, `state=${s.state} pinch=${s.pointer.pinch} takip=${s.palmTracking}`);
  const hintTwo = await page.textContent('#hint-text');
  check('iki el: ipucu diğer elle döndürmeyi hatırlatıyor', /diğer elinle döndür/i.test(hintTwo), `"${hintTwo}"`);
  await page.screenshot({ path: path.join(out, '28-ar-two-hands-pull.png') });
  // Döndürülmüş görünümde blok, güncel eksen izdüşümü boyunca çekilip taşımaya geçirilir.
  const psT = await page.evaluate(() => { const j = window.__jenga; const a = j.pullScreen(44, 1), b = j.pullScreen(44, -1); return Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y) >= Math.hypot(b.to.x - b.from.x, b.to.y - b.from.y) ? a : b; });
  const vxt = psT.to.x - psT.from.x, vyt = psT.to.y - psT.from.y;
  let carryT = false;
  for (let k = 1; k <= 20; k++) {
    await setHand(b44t.x + (vxt * 1.16 * k) / 20, b44t.y + (vyt * 1.16 * k) / 20, true);
    await sleep(48);
    s = await getState();
    if (s.state === 'carry') { carryT = true; break; }
  }
  check('iki el: dönen eksende çekilen blok taşımaya geçti', carryT && s.state === 'carry' && s.grabKind === 'carry' && s.heldIdx === 44, `state=${s.state} held=${s.heldIdx}`);
  if (carryT) {
    const hpt = await page.evaluate(() => { const p = window.__jenga.state().pointer; return { x: p.x, y: p.y }; });
    // Taşıma sırasında #2 el ters yöne yatırılır (0.45 → 0.0 → -0.3): kule geri döner, blok elde kalır.
    const orbitBeforeT = s.orbitTarget;
    await setHand2(1270, 220, false, null, 0.0, true);
    await sleep(450);
    await setHand2(1270, 220, false, null, -0.3, true);
    await sleep(700);
    s = await getState();
    check('iki el: taşırken #2 el kuleyi döndürmeye devam etti (hedef ≈ +0.60 rad)', Math.abs(s.orbitTarget - (orbitBeforeT + 1.5)) < 0.08 && Math.abs(s.orbitYaw - s.orbitTarget) < 0.05, `hedef=${s.orbitTarget.toFixed(3)} rad (önce ${orbitBeforeT.toFixed(3)}) yaw=${s.orbitYaw.toFixed(3)}`);
    check('iki el: taşınan blok hâlâ #1 elinde, sıra değişmedi', s.state === 'carry' && s.grabKind === 'carry' && s.heldIdx === 44 && s.moves[0] === 0 && s.moves[1] === 0, `state=${s.state} held=${s.heldIdx} moves=${JSON.stringify(s.moves)}`);
    const followT = await page.evaluate(({ x, y }) => { const j = window.__jenga; const t = j.carryTargetAt(x, y); const p = j.game.blocks[44].body.position; return t ? Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) : -1; }, hpt);
    check('iki el: blok #1 işaretçisinin altında kalıyor (hedefe sapma < 0.25 birim)', followT >= 0 && followT < 0.25, `sapma=${followT.toFixed(3)} birim`);
    await page.screenshot({ path: path.join(out, '29-ar-two-hands-carry.png') });
    // #1 eli bloktan uzakta (sol alt) açar: blok düşer, hamle P1'e yazılır, sıra P2'ye geçer.
    await setHand(200, 780, false);
    await sleep(1000);
    s = await getState();
    check('iki el: #1 eli bırakınca blok düştü, hamle P1’e yazıldı, sıra P2’ye geçti', s.state === 'idle' && s.moves[0] === 1 && s.moves[1] === 0 && s.player === 1 && s.blocksInTower === 53, `state=${s.state} moves=${JSON.stringify(s.moves)} player=${s.player} blok=${s.blocksInTower}`);
    // Tutma bitince döndürme eli yine #1'in açık avucu olur; el değişimi kuleyi zıplatmaz.
    const orbitAfterDrop = s.orbitTarget;
    await sleep(500);
    s = await getState();
    check('iki el: bırakınca döndürme eli açık avuca geçti, kule zıplamadı', s.rotationHand === 'primary' && s.palmTracking === true && Math.abs(s.orbitTarget - orbitAfterDrop) < 1e-6, `döndüren=${s.rotationHand} takip=${s.palmTracking} hedef=${s.orbitTarget.toFixed(3)}`);
  }
}
// Sonraki bölüm için #2 eli kapat, kuleyi ve görünümü sıfırla.
await page.evaluate(() => { window.__fakeHand2.enabled = false; window.__fakeHand.roll = 0; window.__jenga.reset(); });
await sleep(900);
s = await getState();
check('iki el bölümü sonrası: tek el kaldı, görünüm varsayılan, kule tam', s.handCount === 1 && Math.abs(s.orbitTarget) < 1e-6 && s.blocksInTower === 54, `el=${s.handCount} hedef=${s.orbitTarget} blok=${s.blocksInTower}`);

// El kaybolunca (kamera karşısında el yok) işaretçi pasifleşir
await page.evaluate(() => { window.__fakeHand.enabled = false; window.__fakeHand2.enabled = false; });
await sleep(700);
s = await getState();
check('el kaybolunca işaretçi pasifleşir, çip beklemeye döner', s.pointer.active === false && s.pointer.hasLandmarks === false && (await page.textContent('#status-text')) === 'El bekleniyor', JSON.stringify(s.pointer));

// ---------------------------------------------------------------------------
section('4. Kamera açıkken Fare moduna geçiş ve konsol');
await page.click('#mode-fare');
await sleep(350);
s = await getState();
check('Fare modu kamerayı kapatmaz, iskelet gizlenir', s.mode === 'fare' && s.cameraOn === true && s.pointer.source === 'mouse' && s.pointer.hasLandmarks === false);
check('gövde sınıfları: mode-fare + scene-ar', await page.evaluate(() => document.body.classList.contains('mode-fare') && document.body.classList.contains('scene-ar') && !document.body.classList.contains('ctrl-camera')));
await page.click('#mode-el');
await sleep(250);
s = await getState();
check('El moduna dönünce kamera işaretçisi geri gelir', s.mode === 'el' && s.pointer.source === 'camera', `source=${s.pointer.source}`);

const realLogs = logs.filter((l) => !/GPU ile el modeli|kule\]|XNNPACK|TensorFlow Lite|inference_feedback_manager|landmark_projection/i.test(l));
check('konsol temiz (model/fallback bilgi notları hariç)', realLogs.length === 0, realLogs.slice(0, 5).join(' | '));
if (logs.length) console.log(`  bilgi: ${logs.length} model/uyarı kaydı (ör. ${logs[0].slice(0, 110)})`);

await ctx.close();
await browser.close();
server.kill();

const passed = results.filter((r) => r.ok).length;
console.log(`\nSonuç: ${passed}/${results.length} kontrol geçti, ${failed} başarısız.`);
if (failed) for (const r of results.filter((x) => !x.ok)) console.log(` - ${r.name} ${r.detail}`);
process.exit(failed ? 1 : 0);
