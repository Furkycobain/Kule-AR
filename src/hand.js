// El takibi: MediaPipe HandLandmarker (yerel wasm + yerel model) ve kameraden bağımsız örnek el.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

/** MediaPipe el iskeleti bağlantıları (21 nokta). */
export const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
export const FINGERTIPS = [4, 8, 12, 16, 20];

// Kıstırma eşikleri: oran = uçlar arası mesafe / avuç boyu (en/boy düzeltmeli).
// MediaPipe uçları gerçek temasta çoğu zaman tam üst üste oturtmaz; bu yüzden "aç" eşiği
// cömert, "kapa" eşiği daha yüksektir (histerezis). Tek karelik titreme tutuşu düşürmez.
export const PINCH_ON = 0.5;
export const PINCH_OFF = 0.8;
export const PINCH_NEAR = 1.0;
const PINCH_ON_FRAMES = 2;   // üst üste 2 algılama karesi (~30 fps'te ~66 ms) kapalıysa tut
const PINCH_OFF_FRAMES = 3;  // üst üste 3 kare açıksa bırak
const LOST_MS = 320;
const SIDE_PINCH_WEIGHT = 1.15;
// İki el: bir el bloğu tutarken diğeri açık avuçla kuleyi döndürebilir. MediaPipe en çok 2 el
// döndürür; her el avuç merkezinin önceki kareye yakınlığıyla izlenir (kimlik sıçramasın).
const MAX_HANDS = 2;
const TRACK_MATCH_PX = 280;

// Açık avuçla kule döndürme: el ekranda 1° yatınca kule 2° döner; sağ/sol ±90° yatış tam bir
// 360° tura karşılık gelir. Küçük titremeler ölü bölgeyle yok sayılır, takip sıçramaları atlanır.
export const PALM_ROT_GAIN = 2.0;
export const PALM_ROT_DEADZONE = 0.026; // rad (~1.5°)
export const PALM_ROT_MAX_STEP = 0.6;   // rad/kare (~34°)
// Parmak uzatılmış sayılsın mı: uç (tip), orta boğumdan (PIP) bileğe bu oranda daha uzaksa.
const FINGER_JOINTS = [[6, 8], [10, 12], [14, 16], [18, 20]];
const PALM_MIN_EXTENDED = 3;
const PALM_EXT_RATIO = 1.12;

const _v2 = { x: 0, y: 0 };

/** P noktasının AB doğru parçasına en kısa uzaklığı (2B). */
function pointSegmentDist(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / len2));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

/**
 * Webcam + MediaPipe el takibi. Çıktı: ekran piksellerinde işaretçi, kıstırma durumu ve
 * iskelet noktaları. Görüntü aynalanmış gösterildiği için x koordinatı da aynalanır.
 */
export class HandTracker {
  constructor({ video, onStatus } = {}) {
    this.video = video;
    this.onStatus = onStatus || (() => {});
    this.stream = null;
    this.landmarker = null;
    this.delegate = null;
    this.cameraOn = false;
    this.status = 'idle'; // idle | loading | ready | error
    this.error = null;

    this.lastVideoTime = -1;
    this.lastTs = 0;
    this.lastSeen = 0;
    this.lastDetect = 0;
    this.lastResults = null;

    this.pinch = false;
    this._onCount = 0;
    this._offCount = 0;
    this.ratio = 0;
    this.active = false;
    this.raw = { x: 0, y: 0 };
    this.pointer = { x: 0, y: 0 };
    this.landmarksPx = null;
    this.hasPointer = false;
    this.openPalm = false;
    this.palmRoll = null;
    this.frameId = 0;

    this.tracks = [];
    this._nextTrackId = 1;
  }

  _newTrack(id, nowMs) {
    return {
      id,
      landmarksPx: null,
      raw: { x: 0, y: 0 },
      pointer: { x: 0, y: 0 },
      hasPointer: false,
      pinch: false,
      onCount: 0,
      offCount: 0,
      ratio: 0,
      openPalm: false,
      palmRoll: null,
      lastSeen: nowMs,
      active: false,
      matchX: 0,
      matchY: 0,
    };
  }

  _setStatus(status, detail) {
    this.status = status;
    if (detail !== undefined) this.error = detail;
    this.onStatus(status, this.error);
  }

  async _ensureLandmarker() {
    if (this.landmarker) return this.landmarker;
    this._setStatus('loading');
    const base = new URL('mediapipe/', document.baseURI).href;
    const fileset = await FilesetResolver.forVisionTasks(`${base}wasm`);
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: `${base}hand_landmarker.task`, delegate },
      runningMode: 'VIDEO',
      numHands: MAX_HANDS,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    let landmarker = null;
    let delegate = 'GPU';
    try {
      landmarker = await HandLandmarker.createFromOptions(fileset, options('GPU'));
    } catch (gpuErr) {
      console.warn('[kule] GPU ile el modeli kurulamadı, CPU deneniyor', gpuErr);
      delegate = 'CPU';
      landmarker = await HandLandmarker.createFromOptions(fileset, options('CPU'));
    }
    this.landmarker = landmarker;
    this.delegate = delegate;
    return landmarker;
  }

  /** Kamerayı açar ve el modelini yükler. Başarısızsa hata fırlatır. */
  async startCamera() {
    if (this.cameraOn) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error('Tarayıcı kamera erişimini desteklemiyor.');
      err.userMessage = 'Bu tarayıcı kamera erişimini desteklemiyor. Krom veya Edge ile aç.';
      this._setStatus('error', err.userMessage);
      throw err;
    }
    this._setStatus('loading');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
      });
    } catch (err) {
      const name = err && err.name;
      let msg = 'Kamera açılamadı.';
      if (name === 'NotAllowedError' || name === 'SecurityError') msg = 'Kamera izni verilmedi. Tarayıcı adres çubuğundan kameraya izin ver.';
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') msg = 'Kamera bulunamadı. Cihazın bağlı olduğundan emin ol.';
      else if (name === 'NotReadableError') msg = 'Kamera başka bir uygulama tarafından kullanılıyor.';
      const e = new Error(msg);
      e.userMessage = msg;
      e.cause = err;
      this._setStatus('error', msg);
      throw e;
    }
    this.stream = stream;
    this.video.srcObject = stream;
    try {
      await this.video.play();
    } catch (err) {
      // Otomatik oynatma engellenirse sessiz video yine de akar; kritik değil.
      console.warn('[kule] video.play uyarısı', err);
    }
    try {
      await this._ensureLandmarker();
    } catch (err) {
      this.stopCamera();
      const msg = 'El takibi modeli yüklenemedi. Sayfayı yenileyip tekrar dene.';
      const e = new Error(msg);
      e.userMessage = msg;
      e.cause = err;
      this._setStatus('error', msg);
      throw e;
    }
    this.cameraOn = true;
    this.lastVideoTime = -1;
    this.lastSeen = 0;
    this.hasPointer = false;
    this.pinch = false;
    this._onCount = 0;
    this._offCount = 0;
    this.ratio = 0;
    this.active = false;
    this.landmarksPx = null;
    this.openPalm = false;
    this.palmRoll = null;
    this.tracks = [];
    this._nextTrackId = 1;
    this._setStatus('ready');
  }

  stopCamera() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.video) {
      this.video.pause?.();
      this.video.srcObject = null;
    }
    this.cameraOn = false;
    this.active = false;
    this.pinch = false;
    this._onCount = 0;
    this._offCount = 0;
    this.ratio = 0;
    this.landmarksPx = null;
    this.hasPointer = false;
    this.openPalm = false;
    this.palmRoll = null;
    this.lastResults = null;
    this.tracks = [];
    this._nextTrackId = 1;
    if (this.status !== 'error') this._setStatus('idle');
  }

  /** Video karesini ekran koordinatlarına çevir (object-fit: cover + aynalama). */
  _toScreen(lm, vw, vh) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const scale = Math.max(W / vw, H / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const ox = (W - dw) / 2;
    const oy = (H - dh) / 2;
    return { x: ox + (1 - lm.x) * dw, y: oy + lm.y * dh };
  }

  /** Tek bir el izini yeni algılamayla güncelle (kıstırma histerezisi, avuç, işaretçi yumuşatma). */
  _applyDetection(t, det, aspect, nowMs) {
    const { lms, px } = det;
    t.landmarksPx = px;
    t.lastSeen = nowMs;
    t.active = true;
    // Kimlik eşleştirmesi için avuç merkezi (bilek + dört parmak kökü) kullanılır; uç noktadan
    // daha kararlıdır (kıstırma/yatışta az kayar).
    let mx = 0;
    let my = 0;
    for (const i of [0, 5, 9, 13, 17]) { mx += px[i].x; my += px[i].y; }
    t.matchX = mx / 5;
    t.matchY = my / 5;

    // Kıstırma oranı (en/boy düzeltmeli normalize uzayda).
    // Avuç boyu: bilek → orta parmak kökü; el kameraya tam dönük değilse parmak kökleri
    // arası genişlik de hesaba katılır ki perspektif kısalması eşiği bozmasın.
    const dist = (a, b) => Math.hypot((lms[a].x - lms[b].x) * aspect, lms[a].y - lms[b].y);
    const palm = Math.max(1e-4, dist(0, 9), dist(5, 17) * 1.1);
    // Uç uca kıstırma: başparmak ucu (4) ile işaret ucu (8).
    const tipGap = dist(4, 8);
    // Yan kıstırma: başparmak ucu işaret parmağının son boğumuna (7-8) yandan bastırıyorsa.
    const sideGap = SIDE_PINCH_WEIGHT * pointSegmentDist(
      lms[4].x * aspect, lms[4].y,
      lms[7].x * aspect, lms[7].y,
      lms[8].x * aspect, lms[8].y,
    );
    const ratio = Math.min(tipGap, sideGap) / palm;
    t.ratio = ratio;

    // Kıstırma durumu: tutmak için ON eşiğinin altına, bırakmak için OFF eşiğinin üstüne
    // üst üste birkaç karede geçmek gerekir. Eşikler arasında kalınca mevcut durum korunur.
    if (!t.pinch) {
      t.offCount = 0;
      if (ratio < PINCH_ON) t.onCount++;
      else t.onCount = 0;
      if (t.onCount >= PINCH_ON_FRAMES) {
        t.pinch = true;
        t.onCount = 0;
      }
    } else {
      t.onCount = 0;
      if (ratio > PINCH_OFF) t.offCount++;
      else t.offCount = 0;
      if (t.offCount >= PINCH_OFF_FRAMES) {
        t.pinch = false;
        t.offCount = 0;
      }
    }

    // Açık avuç ve yatış açısı (kule döndürme). Dört parmaktan en az üçünün ucu orta boğumundan
    // belirgin biçimde uzaktaysa parmaklar açıktır; kıstırma sırasında ya da kıstırma eşiğinin
    // hemen üstündeki yarım yumrukta avuç "açık" sayılmaz, böylece tutan el kuleyi döndürmez.
    const fromWrist = (i) => Math.hypot(px[i].x - px[0].x, px[i].y - px[0].y);
    let extended = 0;
    for (const [pip, tip] of FINGER_JOINTS) {
      if (fromWrist(tip) > fromWrist(pip) * PALM_EXT_RATIO) extended++;
    }
    // Bilek (0) → orta parmak kökü (9) vektörünün dikeyden sapması; ekranda sağa yatınca pozitif.
    const palmLen = fromWrist(9);
    t.palmRoll = Math.atan2(px[9].x - px[0].x, px[0].y - px[9].y);
    t.openPalm = extended >= PALM_MIN_EXTENDED && !t.pinch && ratio > PINCH_OFF && palmLen > 8;

    // İşaretçi daima işaret parmağı ucudur. Kıstırmada başparmak işaret ucuna gelir; böylece
    // parmaklar açılırken (tutma oturmadan önceki karelerde) işaretçi başparmağın uzağa
    // kaymasıyla sürüklenmez ve bırakma her zaman hedeflenen yerde gerçekleşir.
    const rawX = px[8].x;
    const rawY = px[8].y;
    if (!t.hasPointer) {
      t.pointer.x = rawX;
      t.pointer.y = rawY;
      t.hasPointer = true;
    } else {
      // EMA yumuşatma; çok hızlı harekette gecikmeyi azaltmak için anlık yaklaş.
      // Kıstırma sırasında başparmak işaret ucunu örttüğü için daha yumuşak ilerle.
      const dx = rawX - t.pointer.x;
      const dy = rawY - t.pointer.y;
      const d = Math.hypot(dx, dy);
      const a = t.pinch ? (d > 80 ? 0.7 : 0.35) : (d > 260 ? 0.85 : 0.55);
      t.pointer.x += dx * a;
      t.pointer.y += dy * a;
    }
    t.raw.x = rawX;
    t.raw.y = rawY;
  }

  /**
   * Her karede çağrılır. Görünen her el için ayrı durum döndürür: hands[0..1] ({ id, x, y, pinch,
   * landmarks, ratio, openPalm, palmRoll }). Hangi elin işaretçi/tutma, hangisinin döndürme eli
   * olacağına ana uygulama karar verir. Eski tek-el alanları (active, x, y, pinch, ...) ilk el için
   * geriye dönük uyumluluk amacıyla doldurulur.
   */
  update(nowMs) {
    const out = {
      active: false, x: this.pointer.x, y: this.pointer.y, pinch: false,
      landmarks: null, ratio: this.ratio, openPalm: false, palmRoll: null, hands: [],
    };
    if (!this.cameraOn || !this.landmarker) return out;

    const video = this.video;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    let results = null;
    if (video.readyState >= 2 && vw > 0 && vh > 0 && video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = video.currentTime;
      let ts = Math.max(Math.round(nowMs), this.lastTs + 1);
      this.lastTs = ts;
      try {
        results = this.landmarker.detectForVideo(video, ts);
        this.lastResults = results;
        this.lastDetect = nowMs;
      } catch (err) {
        console.warn('[kule] el algılama hatası', err);
      }
    }

    if (results) {
      const aspect = vw / vh;
      const dets = [];
      for (const lms of results.landmarks || []) {
        if (!lms || lms.length !== 21 || dets.length >= MAX_HANDS) continue;
        const px = new Array(21);
        for (let i = 0; i < 21; i++) px[i] = this._toScreen(lms[i], vw, vh);
        dets.push({ lms, px });
      }
      // Her algılamayı en yakın avuç merkezli mevcut ize eşle (önce en yakın çiftler).
      const pairs = [];
      for (let ti = 0; ti < this.tracks.length; ti++) {
        const t = this.tracks[ti];
        for (let di = 0; di < dets.length; di++) {
          const px = dets[di].px;
          let mx = 0;
          let my = 0;
          for (const i of [0, 5, 9, 13, 17]) { mx += px[i].x; my += px[i].y; }
          const d = Math.hypot(mx / 5 - t.matchX, my / 5 - t.matchY);
          if (d <= TRACK_MATCH_PX) pairs.push({ ti, di, d });
        }
      }
      pairs.sort((a, b) => a.d - b.d);
      const assign = new Map();
      const usedD = new Set();
      for (const { ti, di } of pairs) {
        if (assign.has(ti) || usedD.has(di)) continue;
        assign.set(ti, di);
        usedD.add(di);
      }

      const next = [];
      this.tracks.forEach((t, ti) => {
        if (assign.has(ti)) {
          this._applyDetection(t, dets[assign.get(ti)], aspect, nowMs);
          next.push(t);
        } else if (nowMs - t.lastSeen <= LOST_MS) {
          // Kısa kayıplarda son iskeleti ve kıstırma durumunu birkaç kare daha koru.
          t.active = t.hasPointer;
          next.push(t);
        }
      });
      // Eşleşmeyen yeni algılamalar yeni iz açar (en çok MAX_HANDS el).
      for (let di = 0; di < dets.length && next.length < MAX_HANDS; di++) {
        if (usedD.has(di)) continue;
        const t = this._newTrack(this._nextTrackId++, nowMs);
        this._applyDetection(t, dets[di], aspect, nowMs);
        next.push(t);
      }
      this.tracks = next;
    }
    // Yeni algılama karesi gelmese bile (video dondu) uzun süredir görülmeyen izleri düşür:
    // el gerçekten kaybolduysa tutma bırakılır, işaretçi eski yerden sürüklenmez.
    if (!results) {
      this.tracks = this.tracks.filter((t) => nowMs - t.lastSeen <= LOST_MS);
    }

    const hands = [];
    for (const t of this.tracks) {
      if (!t.active || !t.hasPointer) continue;
      hands.push({
        id: t.id,
        active: true,
        x: t.pointer.x,
        y: t.pointer.y,
        pinch: t.pinch,
        landmarks: t.landmarksPx,
        ratio: t.ratio,
        openPalm: t.openPalm,
        palmRoll: t.palmRoll,
      });
    }
    const h0 = hands[0] || null;
    this.landmarksPx = h0 ? h0.landmarks : null;
    this.active = !!h0;
    this.pinch = h0 ? h0.pinch : false;
    this.pointer.x = h0 ? h0.x : this.pointer.x;
    this.pointer.y = h0 ? h0.y : this.pointer.y;
    this.hasPointer = !!h0;
    this.ratio = h0 ? h0.ratio : 0;
    this.openPalm = h0 ? h0.openPalm : false;
    this.palmRoll = h0 ? h0.palmRoll : null;
    if (h0) {
      this.raw.x = this.pointer.x;
      this.raw.y = this.pointer.y;
      this.lastSeen = nowMs;
    } else {
      this.tracks = [];
      this._onCount = 0;
      this._offCount = 0;
    }

    out.hands = hands;
    out.active = !!h0;
    out.x = this.pointer.x;
    out.y = this.pointer.y;
    out.pinch = this.pinch;
    out.landmarks = h0 ? h0.landmarks : null;
    out.ratio = this.ratio;
    out.openPalm = this.openPalm;
    out.palmRoll = this.palmRoll;
    return out;
  }
}

// ---------------------------------------------------------------------------
// Örnek el (kamera olmadan): fare ile sürüklenen, kıstırma yapabilen sentetik el.
// ---------------------------------------------------------------------------

// Yerel koordinatlar: bilek (0,0), parmaklar yukarı (-y), birim = el ölçeği.
const OPEN_POSE = [
  [0.0, 0.0],
  [-0.36, -0.18], [-0.62, -0.46], [-0.8, -0.74], [-0.9, -0.98],
  [-0.28, -0.82], [-0.34, -1.16], [-0.37, -1.4], [-0.38, -1.6],
  [-0.02, -0.88], [-0.02, -1.28], [-0.01, -1.56], [0.0, -1.76],
  [0.24, -0.84], [0.28, -1.2], [0.3, -1.46], [0.31, -1.64],
  [0.48, -0.72], [0.56, -1.0], [0.6, -1.2], [0.63, -1.36],
];
const PINCH_POSE = [
  [0.0, 0.0],
  [-0.34, -0.2], [-0.58, -0.5], [-0.58, -0.86], [-0.455, -1.25],
  [-0.28, -0.82], [-0.3, -1.08], [-0.33, -1.24], [-0.43, -1.296],
  [-0.02, -0.88], [-0.02, -1.28], [-0.01, -1.56], [0.0, -1.76],
  [0.24, -0.84], [0.28, -1.2], [0.3, -1.46], [0.31, -1.64],
  [0.48, -0.72], [0.56, -1.0], [0.6, -1.2], [0.63, -1.36],
];

/**
 * Sentetik el iskeleti üretir: kıstırma noktası (işaret ucu → 4 ile 8 ortası) daima
 * verilen işaretçi pikselinin üstündedir.
 * @param {number} x ekran pikseli
 * @param {number} y ekran pikseli
 * @param {number} pinchT 0..1 kıstırma kapalılığı
 * @param {number} scale el ölçeği (piksel)
 * @param {number} tilt radyan
 */
export function buildDemoHand(x, y, pinchT, scale = 108, tilt = -0.16) {
  const t = Math.max(0, Math.min(1, pinchT));
  const e = t * t * (3 - 2 * t);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const local = new Array(21);
  for (let i = 0; i < 21; i++) {
    const ox = OPEN_POSE[i][0], oy = OPEN_POSE[i][1];
    const cx = PINCH_POSE[i][0], cy = PINCH_POSE[i][1];
    const lx = ox + (cx - ox) * e;
    const ly = oy + (cy - oy) * e;
    local[i] = [lx * cos - ly * sin, lx * sin + ly * cos];
  }
  const mid = [(local[4][0] + local[8][0]) / 2, (local[4][1] + local[8][1]) / 2];
  // Açıkken işaret ucu, kıstırırken iki ucun ortası işaretçide kalır.
  const ax = local[8][0] + (mid[0] - local[8][0]) * e;
  const ay = local[8][1] + (mid[1] - local[8][1]) * e;
  const points = new Array(21);
  for (let i = 0; i < 21; i++) {
    points[i] = { x: x + (local[i][0] - ax) * scale, y: y + (local[i][1] - ay) * scale };
  }
  return points;
}
