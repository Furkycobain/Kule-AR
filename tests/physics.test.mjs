// Fizik çekirdeği testleri: `node tests/physics.test.mjs`
import * as CANNON from 'cannon-es';
import { JengaGame, initialSlot, PULL_CLEAR } from '../src/game.js';
import { W, H, LAYERS, BLOCKS } from '../src/config.js';

const DT = 1 / 60;
let failures = 0;

function check(name, cond, detail = '') {
  if (cond) console.log(`  ok   ${name}${detail ? ' — ' + detail : ''}`);
  else { failures++; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}
function section(title) { console.log(`\n${title}`); }
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const easeInOut = (t) => t * t * (3 - 2 * t);

function step(game, seconds, onFrame) {
  const frames = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < frames; i++) {
    if (onFrame) onFrame((i + 1) / frames);
    game.update(DT);
  }
}

function driftFromHome(game) {
  let max = 0;
  for (const b of game.blocks) {
    const s = initialSlot(b.homeLayer, b.homeSlot);
    const p = b.body.position;
    max = Math.max(max, Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z));
  }
  return max;
}

function towerReport(game) {
  let maxTilt = 0;
  let maxHoriz = 0;
  for (const b of game.blocks) {
    if (!b.inTower) continue;
    const up = b.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
    maxTilt = Math.max(maxTilt, Math.acos(Math.max(-1, Math.min(1, up.y))));
    maxHoriz = Math.max(maxHoriz, Math.hypot(b.body.position.x, b.body.position.z));
  }
  return { maxTiltDeg: (maxTilt * 180) / Math.PI, maxHoriz };
}

// Yanal hedef ipuçları: x yönlü katlarda yanal eksen z, z yönlü katlarda x'tir.
const HINTS = {
  nearest: (y) => ({ x: 0, y, z: 0 }),
  'x+': (y) => ({ x: 0, y, z: W }),
  'x-': (y) => ({ x: 0, y, z: -W }),
  x0: (y) => ({ x: 0, y, z: 0 }),
  'z+': (y) => ({ x: W, y, z: 0 }),
  'z-': (y) => ({ x: -W, y, z: 0 }),
  z0: (y) => ({ x: 0, y, z: 0 }),
};

/**
 * Gerçek oyuncu akışını taklit et: bloğu tut → ekseninde dışarı kaydır → havaya kaldır →
 * hedefe götür → bırak. Dönüş: { outcome, ghost, events, maxOtherShift, pulled, stuck }
 */
function playMove(game, index, {
  releaseMode = 'top', // 'top' | 'outside' | 'early'
  slotHint = 'nearest',
  pullDir = 1,
  pullTime = 0.7,
  carryTime = 0.4,
  hoverHeight = 0.55,
} = {}) {
  const events = [];
  const prevHandler = game.onEvent;
  game.onEvent = (e) => { events.push(e); prevHandler(e); };
  const block = game.blocks[index];
  const mode = game.getGrabMode(index);
  let maxOtherShift = 0;
  const startPositions = game.blocks.map((b) => b.body.position.clone());
  const measureShift = () => {
    for (const b of game.blocks) {
      if (b.index === index) continue;
      maxOtherShift = Math.max(maxOtherShift, b.body.position.distanceTo(startPositions[b.index]));
    }
  };

  if (mode === 'pull') {
    const info = game.beginPull(index);
    if (!info) { game.onEvent = prevHandler; return { outcome: null, events, pulled: 0, maxOtherShift: 0, stuck: false }; }
    step(game, pullTime, (t) => {
      const u = easeInOut(t);
      const s = (PULL_CLEAR + 0.03) * u * pullDir;
      const lift = 0.012 * Math.min(1, Math.abs(s) / 0.3);
      game.setHeldTarget(info.start.x + info.axis.x * s, info.start.y + info.axis.y * s + lift, info.start.z + info.axis.z * s);
      measureShift();
    });
    const p = block.body.position;
    const pulled = Math.abs((p.x - info.start.x) * info.axis.x + (p.y - info.start.y) * info.axis.y + (p.z - info.start.z) * info.axis.z);
    const stuck = pulled < PULL_CLEAR - 0.05;

    if (releaseMode === 'early') {
      game.releaseHeld();
      step(game, 1.2);
      measureShift();
      game.onEvent = prevHandler;
      return { outcome: 'returned', events, maxOtherShift, pulled, stuck };
    }

    const cur = game.beginCarry(index);
    if (!cur) { game.onEvent = prevHandler; return { outcome: null, events, maxOtherShift, pulled, stuck }; }
    const top = game.getStats().top;
    const hoverY = Math.max(top + hoverHeight, 2.9);
    const hover = releaseMode === 'outside' ? { x: 1.8, y: hoverY, z: 0.6 } : HINTS[slotHint](hoverY);
    const from = cur.clone();
    step(game, carryTime, (t) => {
      const u = easeInOut(t);
      game.setHeldTarget(from.x + (hover.x - from.x) * u, from.y + (hover.y - from.y) * u, from.z + (hover.z - from.z) * u);
      measureShift();
    });
    game.updateGhost(game.heldTarget);
    const ghost = game.ghost ? { ...game.ghost } : null;
    const outcome = game.releaseHeld();
    game.onEvent = prevHandler;
    step(game, outcome === 'placing' ? 0.3 : 1.0);
    return { outcome, ghost, events, maxOtherShift, pulled, stuck };
  }

  // Gevşek blok (kule dışında): doğrudan taşıma
  const cur = game.beginCarry(index);
  if (!cur) { game.onEvent = prevHandler; return { outcome: null, events, pulled: 0, maxOtherShift: 0, stuck: false }; }
  const top = game.getStats().top;
  const hover = { x: 0, y: top + hoverHeight, z: 0 };
  step(game, carryTime, (t) => {
    const u = easeInOut(t);
    game.setHeldTarget(cur.x + (hover.x - cur.x) * u, cur.y + (hover.y - cur.y) * u, cur.z + (hover.z - cur.z) * u);
  });
  game.updateGhost(game.heldTarget);
  const ghost = game.ghost ? { ...game.ghost } : null;
  const outcome = game.releaseHeld();
  game.onEvent = prevHandler;
  step(game, 0.3);
  return { outcome, ghost, events, maxOtherShift: 0, pulled: 0, stuck: false };
}

// ---------------------------------------------------------------------------
section('1) Başlangıç dengesi ve 10 saniyelik sessiz bekleme');
{
  const events = [];
  const game = new JengaGame({ onEvent: (e) => events.push(e) });
  const s0 = game.getStats();
  check('54 blok, 18 kat', game.blocks.length === BLOCKS && s0.layers === 18 && s0.blocksInTower === 54, `kat=${s0.layers} blok=${s0.blocksInTower}`);
  check('ilk yükseklik 2.70', near(s0.top, LAYERS * H, 1e-6), `top=${s0.top.toFixed(4)}`);
  step(game, 10);
  const s1 = game.getStats();
  const drift = driftFromHome(game);
  check('10 sn sonra kule yerinde', drift < 0.002, `max kayma=${(drift * 1000).toFixed(3)} mm`);
  check('çöküş yok, durum idle', s1.state === 'idle' && !s1.over && events.filter((e) => e.type !== 'reset').length === 0);
  check('yükseklik korunuyor', near(s1.layers, 18, 0) && near(s1.top, 2.7, 0.001), `top=${s1.top.toFixed(4)}`);
}

// ---------------------------------------------------------------------------
section('2) Orta kattan blok çekip üst kata yerleştirme (gerçek akış)');
{
  const events = [];
  const game = new JengaGame({ onEvent: (e) => events.push(e) });
  step(game, 1.0);
  const layer = 9, slot = 0;
  const idx = layer * 3 + slot;
  const res = playMove(game, idx, { slotHint: 'x-' });
  const s = game.getStats();
  console.log(`     çekilen blok: kat ${layer} yuva ${slot} — hedef=${res.ghost ? `${res.ghost.orient} kat ${res.ghost.layer} yuva ${res.ghost.slot} y=${res.ghost.y.toFixed(3)}` : 'yok'}, sonuç=${res.outcome}, diğer blok max kayma=${(res.maxOtherShift * 1000).toFixed(1)} mm`);
  check('blok temiz çıkarıldı', res.pulled >= PULL_CLEAR - 0.05 && !res.stuck, `çekme=${res.pulled.toFixed(3)}`);
  check('üst kata yerleştirildi', res.outcome === 'placing', `outcome=${res.outcome}`);
  check('hedef kat 18, yön x, yuva 0', res.ghost && res.ghost.layer === 18 && res.ghost.orient === 'x' && res.ghost.slot === 0);
  check('blok tam yuvada', near(game.blocks[idx].body.position.x, 0, 0.002) && near(game.blocks[idx].body.position.z, -W, 0.002) && near(game.blocks[idx].body.position.y, 2.778, 0.008), `pos=(${game.blocks[idx].body.position.x.toFixed(3)}, ${game.blocks[idx].body.position.y.toFixed(3)}, ${game.blocks[idx].body.position.z.toFixed(3)})`);
  check('skor: Oyuncu 1 = 1 hamle, sıra Oyuncu 2', s.moves[0] === 1 && s.moves[1] === 0 && s.player === 1);
  check('kule 19 kat, 54 blok', s.layers === 19 && s.blocksInTower === 54, `kat=${s.layers} blok=${s.blocksInTower}`);
  check('olaylar: grab → clear → placed', ['grab', 'clear', 'placed'].every((t) => events.some((e) => e.type === t)));
  const justPlaced = game.blocks[idx].body.position.clone();
  step(game, 3.0);
  const s2 = game.getStats();
  const p = game.blocks[idx].body.position;
  check('yerleştirme sağlam: 3 sn sonra oynamıyor', p.distanceTo(justPlaced) < 0.002, `3 sn kayma=${(p.distanceTo(justPlaced) * 1000).toFixed(2)} mm`);
  check('kule ayakta', s2.state === 'idle' && !s2.over && s2.layers === 19);
  const rep = towerReport(game);
  check('kule genel eğimi < 1°', rep.maxTiltDeg < 1.0, `max eğim=${rep.maxTiltDeg.toFixed(3)}°, max yatay=${rep.maxHoriz.toFixed(3)}`);
}

// ---------------------------------------------------------------------------
section('3) Farklı katlardan çekme: kule tepkisi');
{
  const cases = [
    { layer: 0, slot: 1, label: 'zemin kat orta blok' },
    { layer: 1, slot: 0, label: 'kat 1 kenar blok' },
    { layer: 5, slot: 2, label: 'kat 5 kenar blok' },
    { layer: 12, slot: 1, label: 'kat 12 orta blok' },
    { layer: 16, slot: 0, label: 'kat 16 kenar blok' },
  ];
  for (const c of cases) {
    const game = new JengaGame();
    step(game, 0.5);
    const res = playMove(game, c.layer * 3 + c.slot);
    const s = game.getStats();
    const rep = towerReport(game);
    const ok = res.outcome === 'placing' && s.layers === 19 && !s.over;
    check(`${c.label}: çekme + yerleştirme`, ok, `çekme=${res.pulled.toFixed(2)}, diğer blok kayması=${(res.maxOtherShift * 1000).toFixed(1)} mm, max eğim=${rep.maxTiltDeg.toFixed(2)}°, kat=${s.layers}, durum=${s.state}${s.over ? '/over' : ''}`);
  }
}

// ---------------------------------------------------------------------------
section('4) Üç blokla yeni kat tamamlama ve katman yönünün değişmesi');
{
  const game = new JengaGame();
  step(game, 0.5);
  const picks = [14 * 3 + 2, 12 * 3 + 2, 10 * 3 + 2, 8 * 3 + 2];
  const hints = ['x+', 'x-', 'x0', 'z0'];
  const ghosts = [];
  for (let i = 0; i < picks.length; i++) {
    const res = playMove(game, picks[i], { slotHint: hints[i] });
    ghosts.push(res.ghost);
    const s = game.getStats();
    console.log(`     hamle ${i + 1}: hedef=${res.ghost ? `kat ${res.ghost.layer} ${res.ghost.orient} yuva ${res.ghost.slot} y=${res.ghost.y.toFixed(3)}` : 'yok'} → sonuç=${res.outcome}, sıra=${s.player}, kat=${s.layers}`);
  }
  check('1. blok → kat 18 x yuva 2 (z=+W)', ghosts[0] && ghosts[0].layer === 18 && ghosts[0].orient === 'x' && ghosts[0].slot === 2);
  check('2. blok → kat 18 x yuva 0 (z=-W)', ghosts[1] && ghosts[1].layer === 18 && ghosts[1].slot === 0);
  check('3. blok → kat 18 x yuva 1 (kat tamamlandı)', ghosts[2] && ghosts[2].layer === 18 && ghosts[2].slot === 1);
  check('4. blok → kat 19 z yönü', ghosts[3] && ghosts[3].layer === 19 && ghosts[3].orient === 'z', `gelen=${ghosts[3] ? ghosts[3].orient + ' ' + ghosts[3].layer : 'yok'}`);
  const s = game.getStats();
  check('4 hamle sonunda kule 20 kat', s.layers === 20 && s.blocksInTower === 54, `kat=${s.layers}`);
  check('sıra Oyuncu 1e döndü (2+2 hamle)', s.player === 0 && s.moves[0] === 2 && s.moves[1] === 2);
  step(game, 2.0);
  check('kat tamamlanınca kule sağlam', game.getStats().state === 'idle' && !game.getStats().over && towerReport(game).maxTiltDeg < 1.2, `max eğim=${towerReport(game).maxTiltDeg.toFixed(3)}°`);
}

// ---------------------------------------------------------------------------
section('5) Erken bırakma, yere bırakma = otomatik sıra geçişi, gevşek blok ve tekrar yerleştirme');
{
  const game = new JengaGame();
  step(game, 0.3);
  const early = playMove(game, 8 * 3 + 0, { releaseMode: 'early' });
  let s = game.getStats();
  check('erken bırakma: returned döner', early.outcome === 'returned');
  check('erken bırakma sonrası kule ayakta', s.state === 'idle' && !s.over, `durum=${s.state}${s.over ? '/over' : ''}, top=${s.top.toFixed(3)}`);
  check('hamle sayılmadı', s.moves[0] === 0 && s.player === 0);

  // Oyuncu 1 kuleden blok çeker ve yere (kule dışına) bırakır: hamle sayılır, sıra Oyuncu 2'ye geçer.
  const drop = playMove(game, 12 * 3 + 2, { releaseMode: 'outside' });
  const dropEvt = drop.events.find((e) => e.type === 'release');
  s = game.getStats();
  check('kule dışına bırakma: dropped', drop.outcome === 'dropped', `outcome=${drop.outcome}`);
  check('yere bırakma olayı: kuleden çıkan blok, sıra değişti', !!dropEvt && dropEvt.fromTower === true && dropEvt.turnChanged === true && dropEvt.dropper === 0 && dropEvt.next === 1, JSON.stringify(dropEvt));
  check('yere bırakınca hamle sayıldı, sıra otomatik Oyuncu 2’ye geçti', s.moves[0] === 1 && s.moves[1] === 0 && s.player === 1 && s.state === 'idle' && !s.over, `moves=${JSON.stringify(s.moves)} player=${s.player} durum=${s.state}`);
  step(game, 1.5);
  const looseBlock = game.blocks[12 * 3 + 2];
  const lp = looseBlock.body.position;
  check('gevşek blok masaya düştü, taşıma modu', lp.y < 0.25 && Math.abs(lp.x) > 0.9 && game.getGrabMode(looseBlock.index) === 'carry', `pos=(${lp.x.toFixed(2)}, ${lp.y.toFixed(2)}, ${lp.z.toFixed(2)}) mod=${game.getGrabMode(looseBlock.index)}`);

  // Sıra Oyuncu 2'de. Önceden düşmüş gevşek bloğu alıp tekrar kule dışına bırakmak sırayı değiştirmez.
  const reEvents = [];
  const prevHandler = game.onEvent;
  game.onEvent = (e) => { reEvents.push(e); prevHandler(e); };
  const looseCur = game.beginCarry(looseBlock.index);
  const topNow = game.getStats().top;
  step(game, 0.4, (t) => {
    const u = easeInOut(t);
    game.setHeldTarget(looseCur.x + (1.8 - looseCur.x) * u, looseCur.y + (topNow + 0.55 - looseCur.y) * u, looseCur.z + (0.6 - looseCur.z) * u);
  });
  game.updateGhost(game.heldTarget);
  const reOutcome = game.releaseHeld();
  game.onEvent = prevHandler;
  step(game, 1.2);
  const reEvt = reEvents.find((e) => e.type === 'release');
  s = game.getStats();
  check('gevşek bloğu yere bırakmak sıra değiştirmez, hamle yazılmaz', reOutcome === 'dropped' && !!reEvt && reEvt.fromTower === false && reEvt.turnChanged === false && s.moves[0] === 1 && s.moves[1] === 0 && s.player === 1, `outcome=${reOutcome} evt=${JSON.stringify(reEvt)} moves=${JSON.stringify(s.moves)} player=${s.player}`);

  // Oyuncu 2 gevşek bloğu alıp üste koyar: bu Oyuncu 2'nin hamlesi olur, sıra Oyuncu 1'e döner.
  const place = playMove(game, looseBlock.index);
  s = game.getStats();
  check('gevşek blok alınıp üste kondu (Oyuncu 2’nin hamlesi)', place.outcome === 'placing' && s.moves[1] === 1 && s.moves[0] === 1 && s.player === 0, `outcome=${place.outcome}, hedef=${place.ghost ? place.ghost.layer + '/' + place.ghost.slot : 'yok'}, moves=${JSON.stringify(s.moves)}, player=${s.player}`);
  step(game, 1.5);
  s = game.getStats();
  check('gevşek blok yerleştikten sonra kule sağlam', s.state === 'idle' && !s.over && s.blocksInTower === 54, `blok=${s.blocksInTower}, durum=${s.state}${s.over ? '/over' : ''}`);
}

// ---------------------------------------------------------------------------
section('5b) Yere bırakma sırayı iki oyuncu arasında ileri taşır');
{
  const game = new JengaGame();
  step(game, 0.3);
  const e1 = playMove(game, 12 * 3 + 1, { releaseMode: 'outside' }); // Oyuncu 1 (kat 12 orta blok)
  const s1 = game.getStats();
  check('1. yere bırakma: P1 sayacı 1, sıra P2de', e1.outcome === 'dropped' && s1.moves[0] === 1 && s1.moves[1] === 0 && s1.player === 1, `moves=${JSON.stringify(s1.moves)} player=${s1.player}`);
  step(game, 1.2);
  const e2 = playMove(game, 16 * 3 + 0, { releaseMode: 'outside' }); // Oyuncu 2
  const s2 = game.getStats();
  check('2. yere bırakma: P2 sayacı 1, sıra P1e döndü', e2.outcome === 'dropped' && s2.moves[0] === 1 && s2.moves[1] === 1 && s2.player === 0 && s2.state === 'idle' && !s2.over, `moves=${JSON.stringify(s2.moves)} player=${s2.player} durum=${s2.state}${s2.over ? '/over' : ''}`);
  check('kulede 52 blok kaldı, iki blok masada', s2.blocksInTower === 52, `blok=${s2.blocksInTower}`);
  const e2evt = e2.events.find((e) => e.type === 'release');
  check('2. olayda sorumlu P2, sıradaki P1', !!e2evt && e2evt.dropper === 1 && e2evt.next === 0 && e2evt.turnChanged === true, JSON.stringify(e2evt));
}

// ---------------------------------------------------------------------------
section('6) En üst kattan blok çekme (kat eksik kalınca yuva aynı katta)');
{
  const game = new JengaGame();
  step(game, 0.3);
  const idx = 17 * 3 + 1;
  const res = playMove(game, idx);
  const s = game.getStats();
  check('çekilen üst kat bloğu kat 17de boş yuvaya oturur', res.outcome === 'placing' && res.ghost && res.ghost.layer === 17 && res.ghost.slot === 1 && res.ghost.orient === 'z', `hedef=${res.ghost ? `${res.ghost.layer}/${res.ghost.slot}` : 'yok'}`);
  check('kule 18 kat kalır', s.layers === 18 && !s.over, `kat=${s.layers}, durum=${s.state}${s.over ? '/over' : ''}`);
  step(game, 1.0);
  check('oturma sağlam', !game.getStats().over && towerReport(game).maxTiltDeg < 1.0, `max eğim=${towerReport(game).maxTiltDeg.toFixed(2)}°`);
}

// ---------------------------------------------------------------------------
section('7) Çöküş, kaybeden oyuncu ve sıfırlama');
{
  const events = [];
  const game = new JengaGame({ onEvent: (e) => events.push(e) });
  step(game, 0.3);
  playMove(game, 6 * 3 + 2); // Oyuncu 1 hamle yapar → sıra Oyuncu 2
  const before = game.getStats();
  check('çöküş öncesi sıra Oyuncu 2de', before.player === 1);
  game.beginPull(10 * 3 + 1); // Oyuncu 2 bloğu tutar
  game.nudge(7);
  step(game, 4.0);
  const after = game.getStats();
  check('kule çöktü', after.state === 'over' && !!after.over, `durum=${after.state}, top=${after.top.toFixed(2)}`);
  check('kaybeden Oyuncu 2, kazanan Oyuncu 1', after.over && after.over.loser === 1 && after.over.winner === 0, JSON.stringify(after.over));
  check('collapsed olayı yayınlandı', events.some((e) => e.type === 'collapsed'));
  game.reset();
  step(game, 0.5);
  const fresh = game.getStats();
  check('sıfırlama: 18 kat, 54 blok, skorlar 0', fresh.layers === 18 && fresh.blocksInTower === 54 && fresh.moves[0] === 0 && fresh.moves[1] === 0 && fresh.player === 0 && fresh.state === 'idle' && !fresh.over);
  check('sıfırlama sonrası tüm bloklar ilk yuvada', game.blocks.every((b) => { const s0 = initialSlot(b.homeLayer, b.homeSlot); return Math.abs(b.body.position.y - s0.y) < 0.002 && Math.abs(b.body.position.x - s0.x) < 0.002 && Math.abs(b.body.position.z - s0.z) < 0.002; }));
}

// ---------------------------------------------------------------------------
section('8) Çöküşte sıra kimdeyse o kaybeder');
{
  const game = new JengaGame();
  step(game, 0.2);
  playMove(game, 3 * 3 + 2); // P1
  playMove(game, 5 * 3 + 2); // P2
  const s = game.getStats();
  check('iki oyuncu birer hamle yaptı, sıra P1de', s.moves[0] === 1 && s.moves[1] === 1 && s.player === 0);
  game.beginPull(2 * 3 + 2); // P1 bloğu tutarken kule devrilir
  game.nudge(9);
  step(game, 4.0);
  const e = game.getStats();
  check('P1 kuleyi devirdi, P2 kazandı', e.over && e.over.winner === 1 && e.over.loser === 0, JSON.stringify(e.over));
}

console.log(`\n${failures === 0 ? 'TÜM FİZİK TESTLERİ GEÇTİ' : failures + ' TEST BAŞARISIZ'}`);
process.exit(failures === 0 ? 0 : 1);
