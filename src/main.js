// Kule — ana uygulama: sahne, el/fare girdisi, çekme-taşıma-yerleştirme akışı, arayüz ve ses.
import { JengaGame, PULL_CLEAR, PULL_MAX, PULL_LIFT, PULL_AUTO_START, PULL_AUTO_PERP, PULL_AUTO_SPEED } from './game.js';
import { PLAYER_NAMES, H } from './config.js';
import { Stage } from './stage.js';
import { HandTracker, buildDemoHand, HAND_BONES, FINGERTIPS, PINCH_ON, PINCH_NEAR, PALM_ROT_GAIN, PALM_ROT_DEADZONE, PALM_ROT_MAX_STEP } from './hand.js';
import { SoundKit } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const ico = (inner) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;

const ICONS = {
  pinch: ico('<path d="M8.3 12.2V5.9a1.6 1.6 0 0 1 3.2 0v5"/><path d="M11.5 10.6V5.1a1.6 1.6 0 0 1 3.2 0v5.9"/><path d="M14.7 10.9V6.9a1.6 1.6 0 0 1 3.2 0v6.9c0 4.3-2.4 7.1-6.1 7.1-2.8 0-4.3-1.4-5.6-3.9l-2-3.7a1.5 1.5 0 0 1 2.6-1.5l1.5 2.3"/>'),
  pull: ico('<path d="M4 12h14"/><path d="M12.5 6.5 18 12l-5.5 5.5"/>'),
  place: ico('<rect x="4.5" y="14" width="15" height="5.2" rx="1.6"/><path d="M12 3.5v6.8"/><path d="M8.8 7.2 12 10.4l3.2-3.2"/>'),
  check: ico('<path d="M5 12.6l4.4 4.4L19 7.2"/>'),
  back: ico('<path d="M9.5 5.5 4.8 10.2l4.7 4.7"/><path d="M4.8 10.2h9.7a5 5 0 0 1 5 5v3.3"/>'),
  drop: ico('<path d="M12 4v11"/><path d="M7.5 11l4.5 4.5L16.5 11"/><path d="M5 20h14"/>'),
  eye: ico('<path d="M2.8 12c2.4-4 5.4-6 9.2-6s6.8 2 9.2 6c-2.4 4-5.4 6-9.2 6s-6.8-2-9.2-6z"/><circle cx="12" cy="12" r="2.6"/>'),
  turn: ico('<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5"/><path d="M19.8 4.4v4.2h-4.2"/>'),
};

const ui = {
  camera: $('camera'), gl: $('gl'), handCanvas: $('hand-canvas'),
  statusChip: $('status-chip'), statusText: $('status-text'),
  btnSound: $('btn-sound'), btnFull: $('btn-full'), btnHelp: $('btn-help'),
  btnHelpClose: $('btn-help-close'), helpDialog: $('help-dialog'),
  turnCount: $('turn-count'), statLayers: $('stat-layers'), statBlocks: $('stat-blocks'),
  rows: [$('player-0'), $('player-1')], rowStates: [$('player-state-0'), $('player-state-1')], moves: [$('moves-0'), $('moves-1')],
  hint: $('hint'), hintIcon: $('hint-icon'), hintText: $('hint-text'), hintBadge: $('hint-badge'), pullMeter: $('pull-meter'), pullFill: $('pull-fill'),
  modeEl: $('mode-el'), modeFare: $('mode-fare'), btnCamera: $('btn-camera'), cameraLabel: $('camera-label'), btnReset: $('btn-reset'),
  welcome: $('welcome'), btnStartCamera: $('btn-start-camera'), btnStartCameraLabel: $('btn-start-camera-label'), btnStartDemo: $('btn-start-demo'), welcomeError: $('welcome-error'),
  gameover: $('gameover'), goKicker: $('gameover-kicker'), goWinner: $('gameover-winner'), goWinnerName: $('gameover-winner-name'), goMoves: $('gameover-moves'), goLine: $('gameover-line'),
  btnAgain: $('btn-again'), btnInspect: $('btn-inspect'),
  toast: $('toast'),
};

const app = {
  ready: false,
  phase: 'welcome', // welcome | play
  mode: 'el', // el | fare
  cameraOn: false,
  cameraBusy: false,
  helpOpen: false,
  gameoverOpen: false,
  overTimer: 0,
  pointer: { x: window.innerWidth * 0.65, y: window.innerHeight * 0.45, pinch: false, active: false, landmarks: null, source: 'demo' },
  prevPinch: false,
  pinchArmed: true, // kamera: kapalı kıstırma bloğun üstüne gelince de tutabilsin (her tutuşta bir kez)
  mouse: { x: window.innerWidth * 0.65, y: window.innerHeight * 0.45, down: false },
  demo: { pinchT: 0 },
  grab: null, // { index, kind: 'pull'|'carry', handId, ... }
  pointerHandId: -1, // kamera: işaretçiyi/tutmayı sürdüren elin iz kimliği
  handsInfo: { count: 0, rotationHand: null }, // kamera: görünen el sayısı, döndüren el ('primary'|'second'|null)
  palmRot: { tracking: false, lastRoll: 0, handId: -1 }, // açık avuçla kule döndürme (kamera modu)
  hoverIdx: -1,
  flash: null, // { icon, text, until }
  peakLayers: 18,
};

const sound = new SoundKit();
const stage = new Stage(ui.gl);
const tracker = new HandTracker({ video: ui.camera });
let game = null;

const cache = { hint: '', chip: '', players: '', meter: -1, hintHidden: null, badge: null, toastTimer: 0 };

function blockAxis(index) {
  const q = game.blocks[index].body.quaternion;
  // Yerel X ekseninin dünya karşılığı (dönme matrisinin ilk sütunu).
  const x = 1 - 2 * (q.y * q.y + q.z * q.z);
  const y = 2 * (q.x * q.y + q.z * q.w);
  const z = 2 * (q.x * q.z - q.y * q.w);
  return { x, y, z };
}

function slotLabel(orient, slot) {
  const names = orient === 'x' ? ['arka yuva', 'orta yuva', 'ön yuva'] : ['sol yuva', 'orta yuva', 'sağ yuva'];
  return names[slot] || 'yuva';
}

/**
 * Taşınan blok için mantıksal yerleştirme noktası: işaretçi ışınının, sıradaki katmanın
 * yatay düzlemini kestiği yer. Hayalet yuva bunun üzerinden seçilir; böylece ekranda el
 * kulenin tepesindeyken görünen yuva ile bırakınca oturulacak yuva aynı olur.
 */
function aimOnTower(ndc) {
  const { layer } = game.getPlacementLayer();
  const planeY = layer * H + H / 2 + 0.003;
  const { origin, dir } = stage.rayFromNdc(ndc);
  if (dir.y > -0.02) return null;
  const t = (planeY - origin.y) / dir.y;
  if (t <= 0) return null;
  return { x: origin.x + dir.x * t, z: origin.z + dir.z * t };
}

// ---------------------------------------------------------------------------
// Ses ve oyun olayları
// ---------------------------------------------------------------------------

function setFlash(icon, text, ms = 1800) {
  app.flash = { icon, text, until: performance.now() + ms };
}

function onGameEvent(evt) {
  if (!app.ready) return;
  switch (evt.type) {
    case 'grab':
      app.flash = null;
      sound.pick();
      break;
    case 'release':
      if (evt.outcome === 'returned') {
        sound.returnDrop();
        setFlash('back', 'Blok yerinde kaldı. Biraz daha çekmeyi dene.', 2100);
      } else if (evt.outcome === 'dropped') {
        sound.returnDrop();
        if (evt.turnChanged) {
          app.flash = null;
          setFlash('drop', `${PLAYER_NAMES[evt.dropper]} bloğu yere bıraktı. Sıra ${PLAYER_NAMES[evt.next]}’de.`, 2800);
        } else {
          setFlash('drop', 'Blok kulenin dışına düştü — alıp üste koyabilirsin.', 2500);
        }
      }
      break;
    case 'placed':
      sound.place(0.82);
      app.grab = null;
      app.peakLayers = Math.max(app.peakLayers, evt.layer + 1);
      setFlash('check', `${PLAYER_NAMES[evt.player]} yerleştirdi. Sıra ${PLAYER_NAMES[evt.next]}’de.`, 2000);
      break;
    case 'collapsed': {
      sound.collapse();
      app.grab = null;
      app.flash = null;
      clearTimeout(app.overTimer);
      app.overTimer = setTimeout(() => showGameOver(evt), 1200);
      break;
    }
    case 'reset':
      if (app.grab === null && game.state === 'idle') { /* normal */ }
      break;
    default:
      break;
  }
}

// ---------------------------------------------------------------------------
// Arayüz güncellemeleri
// ---------------------------------------------------------------------------

function applyBodyClasses() {
  const b = document.body.classList;
  b.toggle('phase-welcome', app.phase === 'welcome');
  b.toggle('phase-play', app.phase === 'play');
  b.toggle('scene-ar', app.cameraOn);
  b.toggle('scene-studio', !app.cameraOn);
  b.toggle('cam-on', app.cameraOn);
  b.toggle('cam-off', !app.cameraOn);
  b.toggle('mode-el', app.mode === 'el');
  b.toggle('mode-fare', app.mode === 'fare');
  b.toggle('ctrl-camera', app.mode === 'el' && app.cameraOn);
  b.toggle('ctrl-demo', app.mode === 'el' && !app.cameraOn);
  b.toggle('ctrl-mouse', app.mode === 'fare');
}

function updateDock() {
  ui.modeEl.classList.toggle('is-active', app.mode === 'el');
  ui.modeEl.setAttribute('aria-checked', String(app.mode === 'el'));
  ui.modeFare.classList.toggle('is-active', app.mode === 'fare');
  ui.modeFare.setAttribute('aria-checked', String(app.mode === 'fare'));
  ui.btnCamera.classList.toggle('is-on', app.cameraOn);
  ui.btnCamera.disabled = app.cameraBusy;
  ui.cameraLabel.textContent = app.cameraBusy ? 'Kamera açılıyor…' : app.cameraOn ? 'Kamera açık' : 'Kamera kapalı';
  ui.btnCamera.setAttribute('aria-pressed', String(app.cameraOn));
  ui.btnSound.setAttribute('aria-pressed', String(sound.enabled));
  ui.btnSound.setAttribute('aria-label', sound.enabled ? 'Sesi kapat' : 'Sesi aç');
  const fs = !!document.fullscreenElement;
  ui.btnFull.setAttribute('aria-label', fs ? 'Tam ekrandan çık' : 'Tam ekran');
  ui.btnFull.title = fs ? 'Tam ekrandan çık (F)' : 'Tam ekran (F)';
  ui.btnFull.classList.toggle('is-on', fs);
}

function updateWelcomeBusy() {
  ui.btnStartCamera.disabled = app.cameraBusy;
  ui.btnStartDemo.disabled = app.cameraBusy;
  ui.btnStartCamera.classList.toggle('is-busy', app.cameraBusy);
  ui.btnStartCameraLabel.textContent = app.cameraBusy ? 'Kamera açılıyor…' : 'Kamerayı aç';
}

function updatePlayers(stats) {
  const key = `${stats.player}|${stats.moves.join(',')}|${stats.state}|${stats.over ? stats.over.winner : -1}|${stats.layers}|${stats.blocksInTower}`;
  if (cache.players === key) return;
  cache.players = key;
  const over = stats.over;
  for (let i = 0; i < 2; i++) {
    const row = ui.rows[i];
    const active = !over && stats.player === i;
    row.classList.toggle('is-active', active);
    row.classList.toggle('is-winner', !!over && over.winner === i);
    row.classList.toggle('is-loser', !!over && over.loser === i);
    ui.moves[i].textContent = String(stats.moves[i]);
    let label;
    if (over) label = over.winner === i ? 'kazandı' : 'kuleyi devirdi';
    else label = active ? 'şimdi oynuyor' : 'sırada';
    if (ui.rowStates[i].textContent !== label) ui.rowStates[i].textContent = label;
  }
  ui.turnCount.textContent = over ? 'oyun bitti' : `${Math.floor((stats.moves[0] + stats.moves[1]) / 2) + 1}. tur`;
  ui.statLayers.textContent = String(stats.layers);
  ui.statBlocks.textContent = String(stats.blocksInTower);
}

function updateChip(p) {
  let text = 'Kamera kapalı';
  let tone = 'neutral';
  if (app.cameraBusy) { text = 'Kamera açılıyor'; tone = 'wait'; }
  else if (app.mode === 'fare') { text = app.cameraOn ? 'Fare modu · kamera açık' : 'Fare modu'; tone = 'neutral'; }
  else if (app.cameraOn) {
    if (p.landmarks) { text = 'El algılanıyor'; tone = 'ok'; }
    else { text = 'El bekleniyor'; tone = 'wait'; }
  } else { text = 'Örnek el · fare'; tone = 'neutral'; }
  const key = `${text}|${tone}`;
  if (cache.chip === key) return;
  cache.chip = key;
  ui.statusText.textContent = text;
  ui.statusChip.dataset.tone = tone;
}

function updateHint(p, stats, now) {
  const hidden = app.phase !== 'play' || !!game.overInfo;
  if (cache.hintHidden !== hidden) {
    cache.hintHidden = hidden;
    ui.hint.classList.toggle('is-hidden', hidden);
    ui.hint.setAttribute('aria-hidden', String(hidden));
  }
  if (hidden) { cache.hint = ''; return; }

  let icon = 'pinch';
  let text = '';
  let badge = '';
  let meter = false;

  const flashing = app.flash && now < app.flash.until;
  // Kamera açıkken ikinci bir el görünüyorsa: tutan el bloğu yönetirken diğer açık avucun
  // kuleyi döndürebileceğini hatırlat.
  const twoHandTip = app.mode === 'el' && app.cameraOn && app.handsInfo.count >= 2 ? ' · diğer elinle döndür' : '';
  if (stats.state === 'pull') {
    icon = 'pull';
    text = 'Bloğu kendi ekseninde dışarı çek' + twoHandTip;
    meter = true;
  } else if (stats.state === 'carry') {
    icon = 'place';
    const g = stats.ghost;
    if (g && g.valid) {
      text = 'Bırakınca buraya oturur';
      badge = `Kat ${g.layer + 1} · ${slotLabel(g.orient, g.slot)}`;
    } else if (game.carryFromTower) {
      text = 'Hayalet yuvaya götür · yere bırakırsan sıra geçer' + twoHandTip;
    } else {
      text = 'Bloğu kulenin üstündeki hayalet yuvaya götür' + twoHandTip;
    }
  } else if (stats.state === 'snapping') {
    icon = 'check';
    text = 'Yuvaya oturuyor';
  } else if (flashing) {
    icon = app.flash.icon;
    text = app.flash.text;
  } else if (app.mode === 'el' && app.cameraOn) {
    if (!p.landmarks) {
      icon = 'eye';
      text = 'Elini kameraya göster; avucun ve parmakların görünsün';
    } else if (p.openPalm && app.hoverIdx < 0) {
      icon = 'turn';
      text = 'Avucunu sağa ya da sola yatırarak kuleyi döndür';
    } else {
      icon = 'pinch';
      text = 'Bir bloğu başparmağın ve işaret parmağınla kıstır, sonra kendine doğru çek';
    }
  } else if (app.mode === 'el') {
    icon = 'pinch';
    text = 'Bir bloğu fareyle tut (basılı tut), dışarı çek, üstteki yuvaya bırak';
  } else {
    icon = 'pinch';
    text = 'Bir bloğu basılı tut, dışarı çek, üstteki hayalet yuvaya bırak';
  }

  const key = `${icon}|${text}|${badge}|${meter}`;
  if (cache.hint !== key) {
    cache.hint = key;
    ui.hintIcon.innerHTML = ICONS[icon] || ICONS.pinch;
    ui.hintText.textContent = text;
    ui.hintBadge.textContent = badge;
    ui.hintBadge.hidden = !badge;
    ui.pullMeter.hidden = !meter;
    ui.hint.classList.toggle('is-pull', stats.state === 'pull');
  }
  if (meter) {
    const pct = Math.round(stats.pullProgress * 100);
    if (cache.meter !== pct) {
      cache.meter = pct;
      ui.pullFill.style.transform = `scaleX(${clamp(stats.pullProgress, 0, 1)})`;
      ui.hintBadge.hidden = false;
      ui.hintBadge.textContent = `%${pct}`;
      ui.hintBadge.classList.add('is-meter-badge');
    }
  } else if (ui.hintBadge.classList.contains('is-meter-badge')) {
    ui.hintBadge.classList.remove('is-meter-badge');
    cache.meter = -1;
  }
}

function updateUi(p, stats, now) {
  updatePlayers(stats);
  updateChip(p);
  updateHint(p, stats, now);
}

function updateAll() {
  cache.players = '';
  cache.chip = '';
  cache.hint = '';
  cache.hintHidden = null;
  const stats = game.getStats();
  updatePlayers(stats);
  updateDock();
  updateChip(app.pointer);
}

function showToast(msg, ms = 3600) {
  ui.toast.textContent = msg;
  ui.toast.hidden = false;
  ui.toast.classList.add('is-open');
  clearTimeout(cache.toastTimer);
  cache.toastTimer = setTimeout(() => {
    ui.toast.classList.remove('is-open');
    setTimeout(() => { if (!ui.toast.classList.contains('is-open')) ui.toast.hidden = true; }, 220);
  }, ms);
}

// ---------------------------------------------------------------------------
// Oyun sonu
// ---------------------------------------------------------------------------

function showGameOver(evt) {
  if (!game.overInfo) return;
  app.gameoverOpen = true;
  ui.goKicker.textContent = `${PLAYER_NAMES[evt.loser]} kuleyi devirdi`;
  ui.goWinnerName.textContent = PLAYER_NAMES[evt.winner];
  ui.goWinner.dataset.player = String(evt.winner);
  ui.goMoves.textContent = String(evt.moves[evt.winner]);
  const total = evt.moves[0] + evt.moves[1];
  ui.goLine.textContent = `Kule ${app.peakLayers} kata kadar yükselmişti · toplam ${total} hamle`;
  ui.gameover.hidden = false;
  // Giriş animasyonu için bir sonraki karede sınıf ekle.
  requestAnimationFrame(() => ui.gameover.classList.add('is-open'));
}

function hideGameOver(immediate = true) {
  if (ui.gameover.hidden) { app.gameoverOpen = false; return; }
  app.gameoverOpen = false;
  ui.gameover.classList.remove('is-open');
  if (immediate) ui.gameover.hidden = true;
  else setTimeout(() => { if (!app.gameoverOpen) ui.gameover.hidden = true; }, 200);
}

// ---------------------------------------------------------------------------
// Akış: karşılama, kamera, mod, sıfırlama, yardım
// ---------------------------------------------------------------------------

function applyScene() {
  stage.setSceneMode(app.cameraOn ? 'ar' : 'studio');
  applyBodyClasses();
  updateDock();
  cache.chip = '';
}

function enterPlay() {
  if (app.phase === 'play') return;
  app.phase = 'play';
  app.peakLayers = 18;
  app.prevPinch = false;
  app.pinchArmed = true;
  app.palmRot.tracking = false;
  app.palmRot.handId = -1;
  app.pointerHandId = -1;
  app.hoverIdx = -1;
  ui.welcome.hidden = true;
  applyBodyClasses();
  sound.unlock();
  updateAll();
}

async function startCamera(fromWelcome = false) {
  if (app.cameraOn || app.cameraBusy) return false;
  app.cameraBusy = true;
  ui.welcomeError.hidden = true;
  updateWelcomeBusy();
  updateDock();
  try {
    await tracker.startCamera();
    app.cameraBusy = false;
    app.cameraOn = true;
    if (app.mode !== 'el') setMode('el', { silent: true });
    if (fromWelcome) enterPlay();
    else { sound.unlock(); sound.ui(); }
    applyScene();
    updateAll();
    return true;
  } catch (err) {
    app.cameraBusy = false;
    const msg = (err && err.userMessage) || 'Kamera açılamadı.';
    updateWelcomeBusy();
    if (fromWelcome) {
      ui.welcomeError.textContent = msg;
      ui.welcomeError.hidden = false;
    } else {
      showToast(msg);
    }
    applyScene();
    return false;
  }
}

function stopCamera() {
  if (!app.cameraOn) return;
  tracker.stopCamera();
  app.cameraOn = false;
  app.prevPinch = false;
  app.pinchArmed = true;
  app.palmRot.tracking = false;
  app.palmRot.handId = -1;
  app.pointerHandId = -1;
  if (app.grab && (game.state === 'pull' || game.state === 'carry')) releaseGrab();
  applyScene();
  sound.ui();
}

function toggleCamera() {
  if (app.cameraBusy) return;
  if (app.cameraOn) stopCamera(); else startCamera(false);
}

function setMode(mode, { silent = false } = {}) {
  if (mode !== 'el' && mode !== 'fare') return;
  if (app.mode === mode) return;
  if (app.grab && (game.state === 'pull' || game.state === 'carry')) releaseGrab();
  app.mode = mode;
  app.prevPinch = false;
  app.pinchArmed = true;
  app.palmRot.tracking = false;
  app.palmRot.handId = -1;
  app.pointerHandId = -1;
  app.hoverIdx = -1;
  app.flash = null;
  try { localStorage.setItem('kule-ar-mode', mode); } catch { /* yoksay */ }
  applyBodyClasses();
  updateDock();
  if (!silent) sound.ui();
}

function resetTower({ silent = false } = {}) {
  if (app.phase !== 'play') return;
  clearTimeout(app.overTimer);
  hideGameOver(true);
  app.grab = null;
  app.hoverIdx = -1;
  app.flash = null;
  app.prevPinch = false;
  app.pinchArmed = true;
  app.palmRot.tracking = false;
  app.palmRot.handId = -1;
  app.pointerHandId = -1;
  app.peakLayers = 18;
  stage.setOrbit(0); // yeni kule varsayılan görünümle başlar
  game.reset();
  if (!silent) {
    sound.unlock();
    sound.shuffle();
    setFlash('check', 'Kule yeniden kuruldu. Sıra Oyuncu 1’de.', 1800);
  }
  updateAll();
}

function openHelp() {
  if (app.helpOpen) return;
  if (app.grab) releaseGrab();
  app.helpOpen = true;
  sound.ui();
  if (typeof ui.helpDialog.showModal === 'function') ui.helpDialog.showModal();
  else ui.helpDialog.setAttribute('open', '');
}

function closeHelp() {
  if (!app.helpOpen) return;
  if (typeof ui.helpDialog.close === 'function') ui.helpDialog.close();
  else ui.helpDialog.removeAttribute('open');
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch {
    showToast('Tam ekran bu pencerede açılamadı.');
  }
  updateDock();
}

// ---------------------------------------------------------------------------
// Girdi çözümleme (el / örnek el / fare) ve tutma akışı
// ---------------------------------------------------------------------------

function resolvePointer(dt, now) {
  if (app.mode === 'el' && app.cameraOn) {
    const h = tracker.update(now);
    const hands = h.hands || [];
    const grabbing = !!(app.grab && (game.state === 'pull' || game.state === 'carry'));
    // İşaretçi/tutma eli: tutma sürerken bloğu tutan el sabit kalır (başka ele atlamaz). Boştayken
    // kıstıran el, o yoksa önceki işaretçi eli, o da yoksa ilk el. Tutan el kaybolduysa işaretçi
    // boş döner; blok bırakılır, başka el ortada devralmaz.
    let primary = null;
    let holderLost = false;
    if (grabbing && app.grab.handId != null) {
      primary = hands.find((x) => x.id === app.grab.handId) || null;
      holderLost = !primary;
    }
    if (!primary && !holderLost && hands.length) {
      const pinching = hands.filter((x) => x.pinch);
      if (pinching.length) primary = pinching.find((x) => x.id === app.pointerHandId) || pinching[0];
      else primary = hands.find((x) => x.id === app.pointerHandId) || hands[0];
    }
    const second = primary ? (hands.find((x) => x !== primary) || null) : null;
    if (primary) app.pointerHandId = primary.id;
    else if (!hands.length || holderLost) app.pointerHandId = -1;

    // Döndürme eli: açık avuçlu, kıstırmayan el. Tek elle eski davranış korunur (işaretçi eli
    // açık avuçsa o döndürür); işaretçi eli kıstırıyor/tutuyorsa (avuç açık değilse) ikinci elin
    // açık avucu döndürür. Tutan el asla döndürmez.
    let rotHand = null;
    if (primary && primary.openPalm && !primary.pinch && !grabbing) rotHand = primary;
    else if (second && second.openPalm && !second.pinch) rotHand = second;

    app.handsInfo = {
      count: hands.length,
      rotationHand: rotHand ? (rotHand === primary ? 'primary' : 'second') : null,
    };
    return {
      x: primary ? primary.x : h.x, y: primary ? primary.y : h.y,
      pinch: !!(primary && primary.pinch), active: !!primary,
      landmarks: primary ? primary.landmarks : null,
      landmarks2: second ? second.landmarks : null,
      ratio: primary ? primary.ratio : 0,
      handId: primary ? primary.id : null,
      secondId: second ? second.id : null,
      secondPinch: !!(second && second.pinch),
      openPalm: !!rotHand,
      palmRoll: rotHand ? rotHand.palmRoll : null,
      rotationHandId: rotHand ? rotHand.id : null,
      source: 'camera',
    };
  }
  app.handsInfo = { count: 0, rotationHand: null };
  const pinching = app.mouse.down && app.phase === 'play' && !app.helpOpen && !app.gameoverOpen;
  const target = pinching ? 1 : 0;
  app.demo.pinchT += (target - app.demo.pinchT) * Math.min(1, dt * (pinching ? 30 : 18));
  if (app.demo.pinchT < 0.001) app.demo.pinchT = 0;
  if (app.mode === 'el') {
    const lms = app.phase === 'play' ? buildDemoHand(app.mouse.x, app.mouse.y, app.demo.pinchT, 108, -0.16) : null;
    return {
      x: app.mouse.x, y: app.mouse.y, pinch: pinching, active: app.phase === 'play', landmarks: lms, landmarks2: null,
      handId: null, secondId: null, openPalm: false, palmRoll: null, rotationHandId: null, source: 'demo',
    };
  }
  return {
    x: app.mouse.x, y: app.mouse.y, pinch: pinching, active: app.phase === 'play', landmarks: null, landmarks2: null,
    handId: null, secondId: null, openPalm: false, palmRoll: null, rotationHandId: null, source: 'mouse',
  };
}

function startCarryGrab(index, cur, p, ndc) {
  const top = game.getStats().top;
  const depth = stage.viewDepth({ x: 0, y: Math.min(3.5, top + 0.15), z: 0 });
  const plane = stage.unprojectAtDepth(ndc, depth);
  app.grab = {
    index, kind: 'carry', depth,
    offset: { x: cur.x - plane.x, y: cur.y - plane.y, z: cur.z - plane.z },
  };
}

function beginGrab(index, p, ndc) {
  const mode = game.getGrabMode(index);
  if (mode === 'pull') {
    const info = game.beginPull(index);
    if (!info) return;
    const a0 = stage.projectPx(info.start);
    app.grab = {
      index, kind: 'pull', info,
      handId: p.handId == null ? null : p.handId,
      // Tutma anında işaretçinin bloğun başlangıç izdüşümüne göre kayması; her karede güncel
      // kamera izdüşümüyle toplanır (kule ikinci elle dönerken blok elden kopmasın).
      anchorOffset: { x: p.x - a0.x, y: p.y - a0.y },
      autoOut: 0, // 0 = kapalı; +1/-1 = yan hareketle tetiklenen otomatik çıkış yönü
      autoS: 0,
    };
  } else if (mode === 'carry') {
    const cur = game.beginCarry(index);
    if (!cur) return;
    startCarryGrab(index, cur, p, ndc);
    if (app.grab) app.grab.handId = p.handId == null ? null : p.handId;
  }
}

function updateGrab(p, ndc, dt) {
  const g = app.grab;
  if (!g) return;
  if (g.kind === 'pull') {
    const st = g.info.start;
    const ax = g.info.axis;
    // Çekme ekseninin ekran izdüşümü her karede güncel yörüngeyle hesaplanır: kule ikinci elle
    // dönerken eksen ekranda döner; tutan elin sabit kaldığı yerde blok elden kopmasın diye
    // başlangıç izdüşümü de tutma anındaki kayma (anchorOffset) kadar elin altında tutulur.
    const a0 = stage.projectPx(st);
    const a1 = stage.projectPx({ x: st.x + ax.x, y: st.y + ax.y, z: st.z + ax.z });
    const axisPx = { x: a1.x - a0.x, y: a1.y - a0.y };
    const axisLenPx = Math.hypot(axisPx.x, axisPx.y) || 1;
    const perpPx = { x: -axisPx.y / axisLenPx, y: axisPx.x / axisLenPx };
    const dx = p.x - (a0.x + g.anchorOffset.x);
    const dy = p.y - (a0.y + g.anchorOffset.y);
    const len2 = axisPx.x * axisPx.x + axisPx.y * axisPx.y || 1;
    let s = clamp((dx * axisPx.x + dy * axisPx.y) / len2, -PULL_MAX, PULL_MAX);
    // Elin eksenden yana (ekranda dik yöne) kayması. Blok henüz kuledeyken bu kayma
    // yok sayılır; blok yarıdan fazla çıktıktan sonra belirgin bir yan hareket gelirse
    // blok kalan yolu kendiliğinden tamamlar ve serbest taşımaya geçer (aşağıda).
    const perp = dx * perpPx.x + dy * perpPx.y;
    if (!g.autoOut && Math.abs(s) >= PULL_AUTO_START && Math.abs(perp) >= PULL_AUTO_PERP) {
      g.autoOut = s >= 0 ? 1 : -1;
      g.autoS = s;
    }
    if (g.autoOut) {
      g.autoS = clamp(g.autoS + g.autoOut * PULL_AUTO_SPEED * dt, -PULL_CLEAR, PULL_CLEAR);
      s = g.autoS;
    }
    const lift = PULL_LIFT * smoothstep(0.04, 0.3, Math.abs(s));
    // Bloğun son kısmı çıkarken elin yana kayması bloğa da geçer (eksene yatay dik yön):
    // böylece çapraz/yana çekişte blok elden kopmadan yana doğru gelir.
    const latGain = smoothstep(PULL_CLEAR - 0.16, PULL_CLEAR, Math.abs(s));
    const lat = latGain > 0 ? clamp(perp / axisLenPx, -0.5, 0.5) * latGain : 0;
    let lx = 0;
    let lz = 0;
    if (lat !== 0) {
      const hl = Math.hypot(ax.x, ax.z) || 1;
      lx = (-ax.z / hl) * lat;
      lz = (ax.x / hl) * lat;
    }
    game.setHeldTarget(st.x + ax.x * s + lx, st.y + ax.y * s + lift, st.z + ax.z * s + lz);
    if (Math.abs(s) >= PULL_CLEAR - 1e-6) {
      const cur = game.beginCarry(g.index);
      if (cur) startCarryGrab(g.index, cur, p, ndc);
    }
  } else if (g.kind === 'carry') {
    const plane = stage.unprojectAtDepth(ndc, g.depth);
    let x = plane.x + g.offset.x;
    let y = plane.y + g.offset.y;
    let z = plane.z + g.offset.z;
    y = clamp(y, 0.24, 4.4);
    const r = Math.hypot(x, z);
    if (r > 2.6) { x *= 2.6 / r; z *= 2.6 / r; }
    game.setHeldTarget(x, y, z);
  }
}

function releaseGrab() {
  app.grab = null;
  if (game.state === 'pull' || game.state === 'carry') game.releaseHeld();
}

/** İşaretçi altındaki blok: kesin ışın isabeti yoksa el titremesi payıyla en yakın blok. */
function pickComfortable(ndc, px, py) {
  const radius = clamp(Math.min(window.innerWidth, window.innerHeight) * 0.045, 26, 52);
  return stage.pickNear(ndc, px, py, game.blocks, radius);
}

/**
 * Açık avuçla kuleyi döndür: el ekranda sağa/sola yatınca (bilek → orta parmak kökü vektörünün
 * dikeyden sapması) kule aynı yöne döner. Dönme miktarı elin yatışıyla orantılıdır
 * (PALM_ROT_GAIN): ±90° yatış tam 360° tur eder; el düzeltilip yeniden yatırılarak tur
 * sürdürülebilir. Küçük titremeler ölü bölgeyle yok sayılır. Yalnızca oyun sırasında, kamera
 * modunda ve avuç açıkken (kıstırma yokken) çalışır. Tek elde kule boştayken döner; iki elde bir
 * el bloğu tutarken/çekerken diğer açık avuç döndürmeye devam eder (tutan el asla döndürmez).
 */
function updatePalmRotation(p) {
  const pivot = app.palmRot;
  const holding = game.state === 'pull' || game.state === 'carry';
  const canRotate = app.mode === 'el' && app.cameraOn && app.phase === 'play' && !app.helpOpen && !app.gameoverOpen
    // Not: p.pinch işaretçi/tutan elin kıstırmasıdır; döndürme eli resolvePointer'da zaten
    // açık avuçlu ve kıstırmıyor olarak seçilir (p.openPalm). Bu yüzden burada !p.pinch aranmaz.
    && p.source === 'camera' && p.active && p.openPalm && typeof p.palmRoll === 'number'
    && (game.state === 'idle' || holding) && !game.overInfo
    && !(holding && p.rotationHandId === p.handId);
  if (!canRotate) {
    pivot.tracking = false;
    pivot.handId = -1;
    return;
  }
  if (!pivot.tracking || pivot.handId !== p.rotationHandId) {
    // Avuç yeni göründü ya da döndüren el değişti: mevcut açıyı dayanak al, kule zıplamasın.
    pivot.tracking = true;
    pivot.handId = p.rotationHandId;
    pivot.lastRoll = p.palmRoll;
    return;
  }
  let d = p.palmRoll - pivot.lastRoll;
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) > PALM_ROT_MAX_STEP) {
    // Takip sıçraması (el kaybolup başka açıdan döndü): birikime katma.
    pivot.lastRoll = p.palmRoll;
    return;
  }
  if (Math.abs(d) < PALM_ROT_DEADZONE) return;
  pivot.lastRoll = p.palmRoll;
  // El ekranda sağa (saat yönünde) yatınca kulenin ön yüzü de sağa dönsün: kamera ters yöne dolanır.
  stage.orbitBy(-d * PALM_ROT_GAIN);
}

function stepInteraction(p, dt, now) {
  const interactive = app.phase === 'play' && !app.helpOpen && !app.gameoverOpen;
  const pinchNow = !!(interactive && p.pinch && p.active);
  const wasPinch = app.prevPinch;
  app.prevPinch = pinchNow;
  const ndc = stage.ndcFromPx(p.x, p.y);
  const state = game.state;

  if (state === 'idle' && !game.overInfo) {
    app.hoverIdx = interactive && p.active ? pickComfortable(ndc, p.x, p.y) : -1;
    // Tutma: fare/örnek elde basma anında; kamerada kıstırma anında ya da kıstırma kapalıyken
    // (kurulu kıstırma) blok seçiliyse. Kurulu kıstırma her tutuşta bir kez kullanılır; bırakıp
    // yeniden kıstırmadan (ya da el hiç açılmadan) ikinci blok kendiliğinden tutulmaz.
    const fresh = pinchNow && !wasPinch;
    const armed = p.source === 'camera' && pinchNow && app.pinchArmed;
    if (app.hoverIdx >= 0 && !app.grab && (fresh || armed)) {
      beginGrab(app.hoverIdx, p, ndc);
      if (app.grab) app.pinchArmed = false;
    }
  } else if (state !== 'pull' && state !== 'carry') {
    app.hoverIdx = -1;
  }
  if (!pinchNow) app.pinchArmed = true;

  const st2 = game.state;
  if (app.grab && (st2 === 'pull' || st2 === 'carry')) {
    if (!pinchNow) releaseGrab();
    else updateGrab(p, ndc, dt);
  } else if (st2 === 'over' || (st2 === 'idle' && app.grab)) {
    app.grab = null;
  }
}

// ---------------------------------------------------------------------------
// El iskeleti katmanı
// ---------------------------------------------------------------------------

const hctx = ui.handCanvas.getContext('2d');
function resizeHandCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ui.handCanvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
  ui.handCanvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawSkeleton(lms, { pinching = false, rotating = false } = {}) {
  // Koyu alt çizgi: parlak kamera görüntüsünde de okunur kalsın.
  hctx.strokeStyle = 'rgba(15, 12, 9, 0.34)';
  hctx.lineWidth = 6.5;
  hctx.beginPath();
  for (const [a, b] of HAND_BONES) { hctx.moveTo(lms[a].x, lms[a].y); hctx.lineTo(lms[b].x, lms[b].y); }
  hctx.stroke();

  // Kıstıran el kehribar, kuleyi döndüren açık avuç adaçayı tonuyla belirginleşir.
  hctx.strokeStyle = pinching ? 'rgba(250, 199, 128, 0.96)'
    : rotating ? 'rgba(182, 209, 172, 0.95)' : 'rgba(248, 239, 224, 0.88)';
  hctx.lineWidth = 2.2;
  hctx.beginPath();
  for (const [a, b] of HAND_BONES) { hctx.moveTo(lms[a].x, lms[a].y); hctx.lineTo(lms[b].x, lms[b].y); }
  hctx.stroke();

  const tipFill = pinching ? '#f2b25e' : rotating ? '#b6d1ac' : '#f8efe0';
  for (let i = 0; i < 21; i++) {
    const tip = FINGERTIPS.includes(i);
    const rr = tip ? 3.9 : 2.7;
    hctx.beginPath();
    hctx.arc(lms[i].x, lms[i].y, rr + 1.5, 0, Math.PI * 2);
    hctx.fillStyle = 'rgba(15, 12, 9, 0.36)';
    hctx.fill();
    hctx.beginPath();
    hctx.arc(lms[i].x, lms[i].y, rr, 0, Math.PI * 2);
    hctx.fillStyle = tip ? tipFill : 'rgba(248, 239, 224, 0.94)';
    hctx.fill();
  }
}

function drawHand(p) {
  hctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  if (app.phase !== 'play' || !p.landmarks) return;
  hctx.lineCap = 'round';
  hctx.lineJoin = 'round';
  const secondRotating = !!p.openPalm && p.rotationHandId != null && p.rotationHandId === p.secondId;
  // İkinci el (varsa) altta çizilir; kuleyi döndürüyorsa adaçayı tonuyla.
  if (p.landmarks2) drawSkeleton(p.landmarks2, { pinching: !secondRotating && !!p.secondPinch, rotating: secondRotating });
  const lms = p.landmarks;
  const pinching = p.pinch;
  drawSkeleton(lms, { pinching });

  // İşaretçi halkası (yalnızca işaretçi/tutan el için)
  const r = pinching ? 15 : 10;
  hctx.beginPath();
  hctx.arc(p.x, p.y, r + 2, 0, Math.PI * 2);
  hctx.strokeStyle = 'rgba(15, 12, 9, 0.38)';
  hctx.lineWidth = pinching ? 6.5 : 5.5;
  hctx.stroke();
  hctx.beginPath();
  hctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  hctx.strokeStyle = pinching ? '#f2b25e' : 'rgba(248, 239, 224, 0.92)';
  hctx.lineWidth = pinching ? 2.6 : 1.8;
  hctx.stroke();
  if (!pinching && p.source === 'camera' && typeof p.ratio === 'number') {
    // Kıstırma yaklaşma yayı: başparmak işaret parmağına yaklaştıkça halka dolar; dolunca blok tutulur.
    const t = clamp((PINCH_NEAR - p.ratio) / (PINCH_NEAR - PINCH_ON), 0, 1);
    if (t > 0.03) {
      const a0 = -Math.PI / 2;
      hctx.beginPath();
      hctx.arc(p.x, p.y, 16, a0, a0 + Math.PI * 2 * t);
      hctx.strokeStyle = 'rgba(242, 178, 94, 0.95)';
      hctx.lineWidth = 2.6;
      hctx.stroke();
    }
  }
  if (pinching) {
    hctx.beginPath();
    hctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
    hctx.fillStyle = '#f2b25e';
    hctx.fill();
  }
}

// ---------------------------------------------------------------------------
// Ana döngü
// ---------------------------------------------------------------------------

function step(dt, now) {
  const p = resolvePointer(dt, now);
  app.pointer = p;
  updatePalmRotation(p);
  stage.updateOrbit(dt);
  stepInteraction(p, dt, now);
  game.update(dt);
  const st = game.state;
  if (st === 'carry') game.updateGhost(game.heldTarget, aimOnTower(stage.ndcFromPx(p.x, p.y)));

  const stats = game.getStats();
  stage.syncBlocks(game.blocks);
  const hoverIndex = st === 'idle' && !game.overInfo ? app.hoverIdx : -1;
  const heldIndex = game.heldIdx >= 0 ? game.heldIdx : -1;
  stage.updateOutline({ blocks: game.blocks, hoverIndex, heldIndex });
  stage.updateGhost(game.ghost, dt);
  stage.render();
  drawHand(p);
  updateUi(p, stats, now);
  document.body.classList.toggle('is-pinching', !!(p.pinch && p.active && app.phase === 'play'));
}

let lastFrame = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!lastFrame) lastFrame = now;
  const dt = clamp((now - lastFrame) / 1000, 0.001, 0.05);
  lastFrame = now;
  step(dt, now);
}

// ---------------------------------------------------------------------------
// Girdi olayları
// ---------------------------------------------------------------------------

function onResize() {
  stage.resize();
  resizeHandCanvas();
}

window.addEventListener('resize', onResize);

window.addEventListener('pointermove', (e) => {
  app.mouse.x = e.clientX;
  app.mouse.y = e.clientY;
});
window.addEventListener('pointerdown', (e) => {
  app.mouse.x = e.clientX;
  app.mouse.y = e.clientY;
  if (e.button !== undefined && e.button !== 0) return;
  if (app.phase !== 'play' || app.helpOpen) return;
  const t = e.target;
  if (t === ui.gl || t === ui.camera || t === ui.handCanvas || t === document.body || t === document.documentElement) {
    app.mouse.down = true;
  }
});
const endPress = () => { app.mouse.down = false; };
window.addEventListener('pointerup', endPress);
window.addEventListener('pointercancel', endPress);
window.addEventListener('blur', () => { app.mouse.down = false; });

// Bağlam menüsü sahne üzerinde oyunu bölmesin.
ui.gl.addEventListener('contextmenu', (e) => e.preventDefault());

ui.btnStartCamera.addEventListener('click', () => { sound.unlock(); startCamera(true); });
ui.btnStartDemo.addEventListener('click', () => { enterPlay(); });
ui.btnCamera.addEventListener('click', () => { toggleCamera(); });
ui.btnReset.addEventListener('click', () => { resetTower(); });
ui.modeEl.addEventListener('click', () => setMode('el'));
ui.modeFare.addEventListener('click', () => setMode('fare'));
ui.btnSound.addEventListener('click', () => { sound.toggle(); if (sound.enabled) sound.ui(); updateDock(); });
ui.btnFull.addEventListener('click', () => toggleFullscreen());
ui.btnHelp.addEventListener('click', () => openHelp());
ui.btnHelpClose.addEventListener('click', () => closeHelp());
ui.btnAgain.addEventListener('click', () => { sound.ui(); resetTower(); });
ui.btnInspect.addEventListener('click', () => { sound.ui(); hideGameOver(true); });
ui.gameover.addEventListener('pointerdown', (e) => { if (e.target === ui.gameover) hideGameOver(true); });
ui.helpDialog.addEventListener('close', () => { app.helpOpen = false; });
ui.helpDialog.addEventListener('cancel', () => { app.helpOpen = false; });
ui.helpDialog.addEventListener('pointerdown', (e) => { if (e.target === ui.helpDialog) closeHelp(); });
document.addEventListener('fullscreenchange', () => updateDock());

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (app.helpOpen) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key === 'Escape') {
    if (app.gameoverOpen) hideGameOver(true);
    if (app.grab) releaseGrab();
    return;
  }
  if (app.phase !== 'play') return;
  if (key === 'r') { e.preventDefault(); resetTower(); }
  else if (key === 'm') { e.preventDefault(); setMode(app.mode === 'el' ? 'fare' : 'el'); }
  else if (key === 'c') { e.preventDefault(); toggleCamera(); }
  else if (key === 's') { sound.toggle(); if (sound.enabled) sound.ui(); updateDock(); }
  else if (key === 'f') { e.preventDefault(); toggleFullscreen(); }
  else if (key === '?' || key === 'h') { e.preventDefault(); openHelp(); }
});

// ---------------------------------------------------------------------------
// Başlatma
// ---------------------------------------------------------------------------

function init() {
  // Kayıtlı mod tercihi
  try {
    const saved = localStorage.getItem('kule-ar-mode');
    if (saved === 'fare' || saved === 'el') app.mode = saved;
  } catch { /* yoksay */ }

  game = new JengaGame({ onEvent: onGameEvent });
  for (const block of game.blocks) {
    block.body.addEventListener('collide', (e) => {
      const c = e.contact;
      if (!c) return;
      const v = Math.abs(c.getImpactVelocityAlongNormal());
      if (v > 1.6) sound.impact(v);
    });
  }

  resizeHandCanvas();
  applyBodyClasses();
  updateWelcomeBusy();
  updateDock();
  app.ready = true;
  updateAll();

  // Test ve hata ayıklama köprüsü
  window.__jenga = {
    game, stage, tracker, sound,
    state() {
      const s = game.getStats();
      const p = app.pointer;
      return {
        ...s, phase: app.phase, mode: app.mode, cameraOn: app.cameraOn, cameraBusy: app.cameraBusy,
        pointer: { x: p.x, y: p.y, pinch: p.pinch, active: p.active, source: p.source, hasLandmarks: !!p.landmarks, ratio: typeof p.ratio === 'number' ? p.ratio : null },
        hoverIdx: app.hoverIdx, grabKind: app.grab ? app.grab.kind : null, peakLayers: app.peakLayers,
        pullAuto: !!(app.grab && app.grab.kind === 'pull' && app.grab.autoOut),
        pinchArmed: app.pinchArmed,
        orbitYaw: stage.orbitYaw, orbitTarget: stage.orbitTarget,
        openPalm: !!p.openPalm, palmTracking: app.palmRot.tracking,
        palmRoll: typeof p.palmRoll === 'number' ? p.palmRoll : null,
        handCount: app.handsInfo.count, rotationHand: app.handsInfo.rotationHand,
        rotationHandId: p.rotationHandId == null ? null : p.rotationHandId,
        pointerHandId: p.handId == null ? null : p.handId,
        grabHandId: app.grab && app.grab.handId != null ? app.grab.handId : null,
        carryFromTower: game.carryFromTower,
        gameoverOpen: app.gameoverOpen, helpOpen: app.helpOpen, flash: app.flash ? app.flash.text : null,
        trackerStatus: tracker.status, trackerDelegate: tracker.delegate,
      };
    },
    blockScreen(index, dy = 0) {
      const p = game.blocks[index].body.interpolatedPosition;
      return stage.projectPx({ x: p.x, y: p.y + dy, z: p.z });
    },
    pullScreen(index, dir = 1) {
      const b = game.blocks[index].body;
      const s = b.position;
      const a = blockAxis(index);
      return {
        from: stage.projectPx({ x: s.x, y: s.y, z: s.z }),
        to: stage.projectPx({ x: s.x + a.x * PULL_CLEAR * 1.03 * dir, y: s.y + a.y * PULL_CLEAR * 1.03 * dir, z: s.z + a.z * PULL_CLEAR * 1.03 * dir }),
        axis: a,
      };
    },
    ghostScreen() {
      const g = game.ghost;
      if (!g) return null;
      return { ...stage.projectPx({ x: g.x, y: g.y, z: g.z }), ghost: { ...g } };
    },
    project(x, y, z) { return stage.projectPx({ x, y, z }); },
    pickAt(x, y) { return stage.pick(stage.ndcFromPx(x, y), game.blocks); },
    /** Bir işaretçi pikseli için katman düzlemindeki aim noktası ve o noktada oluşacak hayalet (test yardımcısı). */
    ghostAtPointer(px, py) {
      const aim = aimOnTower(stage.ndcFromPx(px, py));
      if (!aim) return null;
      const tmp = game.aim;
      const g = game.computeGhost(game.heldTarget, aim);
      game.aim = tmp;
      return g ? { ...g } : null;
    },
    /** Taşıma sırasında bir işaretçi pikselinin blok için üreteceği hedef (test yardımcısı). */
    carryTargetAt(px, py) {
      if (!app.grab || app.grab.kind !== 'carry') return null;
      const q = stage.unprojectAtDepth(stage.ndcFromPx(px, py), app.grab.depth);
      return { x: q.x + app.grab.offset.x, y: q.y + app.grab.offset.y, z: q.z + app.grab.offset.z };
    },
    reset() { resetTower(); },
    nudge(strength) { game.nudge(strength); },
    setMode(mode) { setMode(mode); },
    startCamera() { return startCamera(false); },
    stopCamera() { stopCamera(); },
  };

  requestAnimationFrame(frame);
}

init();
