import * as CANNON from 'cannon-es';
import {
  L, W, H, HALF, LAYERS, GRAVITY, BLOCK_MASS,
  PULL_CLEAR, PULL_MAX, PULL_LIFT, PULL_AUTO_START, PULL_AUTO_PERP, PULL_AUTO_SPEED, SNAP_TIME, COLLAPSE_HOLD,
} from './config.js';

const X_AXIS = new CANNON.Vec3(1, 0, 0);
const Y_AXIS = new CANNON.Vec3(0, 1, 0);

// Varsayılan fizik ayarları (deneylerle ayarlandı; JengaGame({ physics: {...} }) ile geçersiz kılınabilir).
const PHYS_DEFAULTS = {
  dt: 1 / 360,
  iterations: 60,
  tolerance: 0.0005,
  gravity: GRAVITY,
  friction: 0.42,
  restitution: 0.02,
  stiffness: 1e8,
  relaxation: 4,
  fStiffness: 1e7,
  fRelaxation: 3,
  tableFriction: 0.62,
  sleepSpeedLimit: 0.5,
  sleepTimeLimit: 0.22,
  linearDamping: 0.01,
  angularDamping: 0.06,
};

// Çarpışma grupları: tutulan blok, üstündeki blokları sürüklemeden çıkabilsin diye ayrılır.
const GROUP_BLOCK = 1;
const GROUP_HELD = 2;
const MASK_ALL = GROUP_BLOCK | GROUP_HELD;
// Hayalet yuvanın geçerli sayılacağı yatay yarı genişlik (kule ayak izi 0.375 + pay).
const TOWER_FOOT = 0.56;

const _axis = new CANNON.Vec3();
const _delta = new CANNON.Vec3();
const _up = new CANNON.Vec3();
const _pos = new CANNON.Vec3();
const _vel = new CANNON.Vec3();

/** Katman yönü: çift katlar X ekseni boyunca, tek katlar Z ekseni boyunca uzanır. */
export function layerOrientation(layer) {
  return layer % 2 === 0 ? 'x' : 'z';
}

/** Yönelim dörtlüsü: 'x' → özdeşlik, 'z' → Y ekseninde 90°. */
export function orientationQuat(orient, target = new CANNON.Quaternion()) {
  if (orient === 'z') return target.setFromAxisAngle(Y_AXIS, Math.PI / 2);
  return target.set(0, 0, 0, 1);
}

/** İlk kule düzeni: 18 kat × 3 blok. */
export function initialSlot(layer, slot) {
  const orient = layerOrientation(layer);
  const lateral = (slot - 1) * W;
  return {
    x: orient === 'x' ? 0 : lateral,
    y: layer * H + H / 2,
    z: orient === 'x' ? lateral : 0,
    orient,
  };
}

/**
 * Kule: Jenga fiziği, çekme/tutama/yerleştirme durum makinesi ve çöküş denetimi.
 * Kamera ve çizimden bağımsızdır; tarayıcıda da Node testlerinde de aynı sınıf çalışır.
 */
export class JengaGame {
  constructor({ onEvent, physics } = {}) {
    this.onEvent = onEvent || (() => {});
    this.phys = { ...PHYS_DEFAULTS, ...(physics || {}) };
    this._buildWorld();
    this.blocks = [];
    this._buildBlocks();
    this.reset();
  }

  _emit(evt) {
    try { this.onEvent(evt); } catch (err) { console.error('[kule] olay dinleyicisi hata verdi', err); }
  }

  _buildWorld() {
    const P = this.phys;
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, P.gravity, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.allowSleep = true;
    world.solver.iterations = P.iterations;
    world.solver.tolerance = P.tolerance;

    const wood = new CANNON.Material('wood');
    const tableMat = new CANNON.Material('table');

    world.addContactMaterial(new CANNON.ContactMaterial(wood, wood, {
      friction: P.friction,
      restitution: P.restitution,
      contactEquationStiffness: P.stiffness,
      contactEquationRelaxation: P.relaxation,
      frictionEquationStiffness: P.fStiffness,
      frictionEquationRelaxation: P.fRelaxation,
    }));
    world.addContactMaterial(new CANNON.ContactMaterial(wood, tableMat, {
      friction: P.tableFriction,
      restitution: 0.1,
      contactEquationStiffness: P.stiffness,
      contactEquationRelaxation: P.relaxation,
      frictionEquationStiffness: P.fStiffness,
      frictionEquationRelaxation: P.fRelaxation,
    }));

    this.world = world;
    this.woodMat = wood;

    // Masa: görünmeyen büyük bir zemin. Görsel tabla ayrıca çizilir.
    const table = new CANNON.Body({ mass: 0, material: tableMat, type: CANNON.Body.STATIC });
    table.addShape(new CANNON.Box(new CANNON.Vec3(14, 0.5, 14)));
    table.position.set(0, -0.5, 0);
    world.addBody(table);
    this.tableBody = table;
  }

  _buildBlocks() {
    const P = this.phys;
    const shape = new CANNON.Box(new CANNON.Vec3(HALF.x, HALF.y, HALF.z));
    for (let layer = 0; layer < LAYERS; layer++) {
      for (let slot = 0; slot < 3; slot++) {
        const body = new CANNON.Body({
          mass: BLOCK_MASS,
          material: this.woodMat,
          shape,
          allowSleep: true,
          sleepSpeedLimit: P.sleepSpeedLimit,
          sleepTimeLimit: P.sleepTimeLimit,
          linearDamping: P.linearDamping,
          angularDamping: P.angularDamping,
        });
        this._restInvInertia = this._restInvInertia || body.invInertia.clone();
        this._restInvMass = body.invMass;
        const index = this.blocks.length;
        this.blocks.push({
          index,
          body,
          homeLayer: layer,
          homeSlot: slot,
          inTower: true,
          held: false,
          crate: null, // görsel katmanı (main.js) buraya bağlanır
        });
        this.world.addBody(body);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Blok türü geçişleri
  // ---------------------------------------------------------------------------

  /** Tüm blokları normal çarpışma grubuna döndür. */
  _resetFilters() {
    for (const block of this.blocks) {
      const b = block.body;
      b.collisionFilterGroup = GROUP_BLOCK;
      b.collisionFilterMask = MASK_ALL;
    }
  }

  /** Taşınan blok hiçbir şeyle çarpışmaz; bırakılınca filtreler sıfırlanır. */
  _setCarryFilters(index) {
    this._resetFilters();
    const b = this.blocks[index].body;
    b.collisionFilterGroup = 0;
    b.collisionFilterMask = 0;
  }

  _makeKinematic(block) {
    const b = block.body;
    b.type = CANNON.Body.KINEMATIC;
    b.velocity.setZero();
    b.angularVelocity.setZero();
    b.force.setZero();
    b.torque.setZero();
    b.updateMassProperties();
    b.wakeUp();
    block.held = true;
  }

  _makeDynamic(block, { inertia = null, sleep = false } = {}) {
    const b = block.body;
    b.type = CANNON.Body.DYNAMIC;
    b.mass = BLOCK_MASS;
    b.updateMassProperties();
    if (inertia) {
      // Kinematik durumdayken AABB değişmiş olabilir; ilk durumdaki atalet tensörünü geri yükle.
      b.invInertia.copy(inertia);
      b.updateInertiaWorld(true);
    }
    block.held = false;
    b.aabbNeedsUpdate = true;
    if (sleep) b.sleep(); else b.wakeUp();
  }

  // ---------------------------------------------------------------------------
  // Kurulum / sıfırlama
  // ---------------------------------------------------------------------------

  reset() {
    for (const block of this.blocks) {
      const b = block.body;
      const { layer, slot } = { layer: block.homeLayer, slot: block.homeSlot };
      const s = initialSlot(layer, slot);
      b.type = CANNON.Body.DYNAMIC;
      b.mass = BLOCK_MASS;
      b.position.set(s.x, s.y, s.z);
      b.previousPosition.set(s.x, s.y, s.z);
      b.interpolatedPosition.set(s.x, s.y, s.z);
      orientationQuat(s.orient, b.quaternion);
      b.previousQuaternion.copy(b.quaternion);
      b.interpolatedQuaternion.copy(b.quaternion);
      b.initPosition.copy(b.position);
      b.initQuaternion.copy(b.quaternion);
      b.velocity.setZero();
      b.angularVelocity.setZero();
      b.force.setZero();
      b.torque.setZero();
      b.aabbNeedsUpdate = true;
      b.updateAABB();
      b.updateMassProperties();
      b.invInertia.copy(this._restInvInertia);
      b.invMass = this._restInvMass;
      b.updateInertiaWorld(true);
      b.sleep();
      block.inTower = true;
      block.held = false;
      b.collisionFilterGroup = GROUP_BLOCK;
      b.collisionFilterMask = MASK_ALL;
    }

    this.state = 'idle'; // idle | pull | carry | snapping | over
    this.heldIdx = -1;
    this.heldMode = null;
    this.carryFromTower = false; // taşınan blok bu hamlede kuleden mi çıktı? (yere bırakınca sıra geçer)
    this.heldTarget = new CANNON.Vec3();
    this.pull = null;
    this.snap = null;
    this.ghost = null;
    this.aim = undefined;
    this.player = 0;
    this.moves = [0, 0];
    this.actor = 0;
    this.lastPlaced = null;
    this.overInfo = null;
    this.collapseTimer = 0;
    this.time = 0;
    this._emit({ type: 'reset' });
  }

  // ---------------------------------------------------------------------------
  // Sorgular
  // ---------------------------------------------------------------------------

  _towerBlocks() {
    const out = [];
    for (const b of this.blocks) {
      if (!b.inTower) continue;
      if (b.index === this.heldIdx) continue;
      out.push(b);
    }
    return out;
  }

  _countInLayer(layer, tower) {
    const cy = layer * H + H / 2;
    let n = 0;
    for (const b of tower) if (Math.abs(b.body.position.y - cy) <= H * 0.42) n++;
    return n;
  }

  /** Sıradaki yerleştirme katmanı ve yönü. */
  getPlacementLayer() {
    const tower = this._towerBlocks();
    let topEnd = 0;
    for (const b of tower) topEnd = Math.max(topEnd, b.body.position.y + H / 2);
    const fromTop = Math.max(0, Math.round(topEnd / H) - 1);
    const n = this._countInLayer(fromTop, tower);
    const layer = n >= 3 ? fromTop + 1 : fromTop;
    return { layer, orient: layerOrientation(layer) };
  }

  /** Blok elde tutulurken hangi modda başlar: kule içindeyse çekme, dışarıdaysa taşıma. */
  getGrabMode(index) {
    const block = this.blocks[index];
    if (!block) return null;
    const p = block.body.position;
    const inside = Math.abs(p.x) <= 0.56 && Math.abs(p.z) <= 0.56;
    return block.inTower && inside ? 'pull' : 'carry';
  }

  _supportTopBelow(layer, orient, x, z) {
    const sx = orient === 'x' ? HALF.x : HALF.z;
    const sz = orient === 'x' ? HALF.z : HALF.x;
    const ceiling = layer * H + H * 0.55;
    let top = 0;
    for (const b of this.blocks) {
      if (!b.inTower || b.index === this.heldIdx) continue;
      const p = b.body.position;
      if (p.y + HALF.y > ceiling) continue;
      const ax = b.body.quaternion.vmult(X_AXIS, _axis);
      const bx = Math.abs(ax.x) > 0.7 ? HALF.x : HALF.z;
      const bz = Math.abs(ax.x) > 0.7 ? HALF.z : HALF.x;
      const ox = Math.min(p.x + bx, x + sx) - Math.max(p.x - bx, x - sx);
      const oz = Math.min(p.z + bz, z + sz) - Math.max(p.z - bz, z - sz);
      if (ox > 0.035 && oz > 0.035) top = Math.max(top, p.y + HALF.y);
    }
    return top;
  }

  /**
   * Taşınan bloğun pozisyonuna göre en yakın boş üst yuva.
   * aim: isteğe bağlı, katman düzlemindeki mantıksal işaretçi noktası ({x, z} veya null).
   *   Verilirse yuva seçimi ve geçerlilik bu noktaya göre yapılır (ekranda elin/bloğun
   *   kulenin tepesinde olup olmadığına karşılık gelir); verilmezse bloğun kendi konumu kullanılır.
   * Dönen: { layer, slot, orient, x, y, z, lateral, valid, ... } ya da null.
   */
  computeGhost(pos = this.heldTarget, aim = this.aim) {
    const px = Array.isArray(pos) ? pos[0] : pos.x;
    const py = Array.isArray(pos) ? pos[1] : pos.y;
    const pz = Array.isArray(pos) ? pos[2] : pos.z;
    const hasAim = aim !== undefined;
    const inside = hasAim
      ? (!!aim && Math.abs(aim.x) <= TOWER_FOOT && Math.abs(aim.z) <= TOWER_FOOT)
      : (Math.abs(px) <= TOWER_FOOT * 2 && Math.abs(pz) <= TOWER_FOOT * 2);
    const lateralPoint = hasAim ? (aim || { x: 0, z: 0 }) : { x: px, z: pz };

    const { layer, orient } = this.getPlacementLayer();
    const tower = this._towerBlocks();
    const occupied = [false, false, false];
    const cy = layer * H + H / 2;
    const lateralKey = orient === 'x' ? 'z' : 'x';
    for (const b of tower) {
      if (Math.abs(b.body.position.y - cy) > H * 0.42) continue;
      const slot = Math.round(b.body.position[lateralKey] / W + 1);
      if (slot >= 0 && slot <= 2) occupied[slot] = true;
    }

    const carriedLateral = lateralPoint[lateralKey];
    let slot = -1;
    let bestDist = Infinity;
    for (let s = 0; s < 3; s++) {
      if (occupied[s]) continue;
      const d = Math.abs(carriedLateral - (s - 1) * W);
      if (d < bestDist) { bestDist = d; slot = s; }
    }
    if (slot === -1) { this.ghost = null; return null; }

    const lateral = (slot - 1) * W;
    const gx = orient === 'x' ? 0 : lateral;
    const gz = orient === 'x' ? lateral : 0;
    const support = this._supportTopBelow(layer, orient, gx, gz);
    const y = support + HALF.y + 0.003;
    const valid = inside && py >= layer * H - 0.08;

    this.ghost = {
      layer, slot, orient, x: gx, y, z: gz, lateral, valid,
      occupied,
      support,
      aim: hasAim && aim ? { x: aim.x, z: aim.z } : null,
    };
    return { ...this.ghost };
  }

  /**
   * Taşıma sırasında ana döngünün her karede çağırdığı güncelleme.
   * aim verilmezse son kaydedilen aim kullanılır (hiç verilmediyse blok konumu).
   */
  updateGhost(pos, aim) {
    if (aim !== undefined) this.aim = aim;
    return this.computeGhost(pos ?? this.heldTarget, this.aim);
  }

  // ---------------------------------------------------------------------------
  // Tutma / çekme / bırakma
  // ---------------------------------------------------------------------------

  /** Kule içindeki bloğu çekme modunda tut. */
  beginPull(index) {
    if (this.state !== 'idle' || !this.blocks[index]) return null;
    const block = this.blocks[index];
    this.actor = this.player;
    this.heldIdx = index;
    this.heldMode = 'pull';
    this.carryFromTower = false;
    this.state = 'pull';
    this.ghost = null;
    this.aim = undefined;

    // Bloğun üstündeki ve çevresindeki blokları uyandır; alt katlar uyumaya devam eder.
    const baseY = block.body.position.y;
    // Üstteki bloklarla çarpışmayı kapat: tutulan blok, kendisine yaslanan katları sürüklemeden kayar.
    // Katmanlar arası sürtünme gerçek oyundaki gibi yumuşak bir çekim sağlar; kule yine fiziksel olarak tepki verir.
    const heldY = block.body.position.y;
    for (const other of this.blocks) {
      if (other.index === index) continue;
      if (other.body.position.y >= heldY - H * 0.75) other.body.wakeUp();
      if (other.body.position.y > heldY + H * 0.3) other.body.collisionFilterMask = GROUP_BLOCK;
    }
    block.body.collisionFilterGroup = GROUP_HELD;
    block.body.collisionFilterMask = GROUP_BLOCK;

    this._makeKinematic(block);
    const axis = block.body.quaternion.vmult(X_AXIS, new CANNON.Vec3());
    axis.normalize();
    const start = block.body.position.clone();
    this.pull = { axis, start };
    this.heldTarget.copy(start);
    this._emit({ type: 'grab', index, mode: 'pull' });
    return { axis: axis.clone(), start: start.clone() };
  }

  /**
   * Taşıma moduna geç: çekme tamamlandığında ya da kulenin dışındaki gevşek bir blok tutulduğunda.
   * Dönüş: bloğun o andaki dünya pozisyonu (kopya).
   */
  beginCarry(index) {
    const block = this.blocks[index];
    if (!block) return null;
    if (this.heldIdx === index && this.state === 'pull') {
      this.state = 'carry';
      this.heldMode = 'carry';
      this.pull = null;
      block.inTower = false;
      this.carryFromTower = true; // kuleden çekildi: yere bırakılırsa hamle tamamlanır, sıra geçer
      this._setCarryFilters(index);
      this.heldTarget.copy(block.body.position);
      this.ghost = null;
      this.aim = undefined;
      this._emit({ type: 'clear', index });
      return block.body.position.clone();
    }
    if (this.state !== 'idle') return null;
    this.actor = this.player;
    this.heldIdx = index;
    this.heldMode = 'carry';
    this.state = 'carry';
    this.pull = null;
    this.ghost = null;
    this.aim = undefined;
    // Kuleye ait olup dışarı kaymış bir blok da kuleden sayılır; önceden düşmüş gevşek blok sayılmaz.
    this.carryFromTower = !!block.inTower;
    this._setCarryFilters(index);
    this._makeKinematic(block);
    block.inTower = false;
    this.heldTarget.copy(block.body.position);
    this._emit({ type: 'grab', index, mode: 'carry' });
    return block.body.position.clone();
  }

  setHeldTarget(x, y, z) {
    if (typeof x === 'object' && x !== null) this.heldTarget.set(x.x, x.y, x.z);
    else this.heldTarget.set(x, y, z);
  }

  /** Elde tutulan bloğu bırak. 'returned' | 'dropped' | 'placing' döner. */
  releaseHeld() {
    if (this.heldIdx < 0) return null;
    const block = this.blocks[this.heldIdx];

    if (this.state === 'pull') {
      this._resetFilters();
      this._makeDynamic(block, { inertia: this._restInvInertia });
      block.body.velocity.setZero();
      block.body.angularVelocity.setZero();
      const index = this.heldIdx;
      this.heldIdx = -1;
      this.heldMode = null;
      this.pull = null;
      this.carryFromTower = false;
      this.state = 'idle';
      this._emit({ type: 'release', outcome: 'returned', index });
      return 'returned';
    }

    if (this.state === 'carry') {
      const g = this.updateGhost(this.heldTarget);
      if (g && g.valid) {
        this.snap = {
          index: this.heldIdx,
          from: block.body.position.clone(),
          to: new CANNON.Vec3(g.x, g.y, g.z),
          toQ: orientationQuat(g.orient, new CANNON.Quaternion()),
          t: 0,
          layer: g.layer,
          slot: g.slot,
          orient: g.orient,
        };
        this.state = 'snapping';
        this.ghost = { ...g, valid: false, snapping: true };
        this._emit({ type: 'snapstart', index: this.heldIdx });
        return 'placing';
      }

      // Uygun yuva yok: blok serbest düşer ("yere bırakma").
      this.heldTarget.vsub(block.body.position, _vel);
      _vel.scale(1 / 0.05, _vel);
      const speed = _vel.length();
      if (speed > 4) _vel.scale(4 / speed, _vel);
      const index = this.heldIdx;
      const fromTower = this.carryFromTower;
      const dropper = this.player;
      this._resetFilters();
      this._makeDynamic(block, { inertia: this._restInvInertia });
      block.body.velocity.copy(_vel);
      block.body.angularVelocity.setZero();
      block.inTower = false;
      this.heldIdx = -1;
      this.heldMode = null;
      this.pull = null;
      this.ghost = null;
      this.carryFromTower = false;
      this.state = 'idle';
      let turnChanged = false;
      if (fromTower) {
        // Bu hamlede kuleden çekilen blok yere bırakıldı: hamle tamamlandı sayılır ve sıra
        // otomatik olarak diğer oyuncuya geçer. Blok masada kalır (gevşek blok).
        this.moves[dropper] += 1;
        this.actor = dropper;
        this.player = 1 - dropper;
        this.collapseTimer = 0;
        turnChanged = true;
      }
      this._emit({
        type: 'release', outcome: 'dropped', index,
        fromTower, turnChanged, dropper, next: this.player,
        moves: this.moves.slice(),
      });
      return 'dropped';
    }
    return null;
  }

  /** Çekme sırasında bloğun ne kadar dışarı çıktığı (0..1). */
  getPullProgress() {
    if (this.state !== 'pull' || this.heldIdx < 0 || !this.pull) return 0;
    const p = this.blocks[this.heldIdx].body.position;
    p.vsub(this.pull.start, _delta);
    const s = Math.abs(_delta.dot(this.pull.axis));
    return Math.max(0, Math.min(1, s / PULL_CLEAR));
  }

  // ---------------------------------------------------------------------------
  // Ana döngü
  // ---------------------------------------------------------------------------

  update(dt) {
    dt = Math.max(0, Math.min(dt, 1 / 30));
    this.time += dt;
    const heldBlock = this.heldIdx >= 0 ? this.blocks[this.heldIdx] : null;
    const body = heldBlock ? heldBlock.body : null;

    if (this.state === 'pull' || this.state === 'carry') {
      // Kinematik bloğu hedefe doğru sürükle; hız, temas eden bloklara sürtünme kuvveti olarak geçer.
      this.heldTarget.vsub(body.position, _delta);
      const maxSpeed = 16;
      const step = Math.max(dt, 1 / 240);
      _vel.copy(_delta).scale(1 / step, _vel);
      const speed = _vel.length();
      if (speed > maxSpeed) _vel.scale(maxSpeed / speed, _vel);
      body.velocity.copy(_vel);
      body.angularVelocity.setZero();
    } else if (this.state === 'snapping' && this.snap) {
      const snap = this.snap;
      snap.t += dt;
      const k = Math.min(1, snap.t / SNAP_TIME);
      const e = 1 - Math.pow(1 - k, 3);
      body.position.copy(snap.from).lerp(snap.to, e, body.position);
      body.quaternion.slerp(snap.toQ, e, body.quaternion);
      body.velocity.setZero();
      body.angularVelocity.setZero();
      body.aabbNeedsUpdate = true;
      this._syncInterpolated(body);
    }

    this.world.step(this.phys.dt, dt, Math.ceil(dt / this.phys.dt) + 2);

    if (this.state === 'pull' || this.state === 'carry') {
      body.position.copy(this.heldTarget);
      body.aabbNeedsUpdate = true;
      this._syncInterpolated(body);
    }

    if (this.snap && this.state === 'snapping' && this.snap.t >= SNAP_TIME) {
      this._finishSnap();
    }

    this._checkCollapse(dt);
  }

  _syncInterpolated(body) {
    body.previousPosition.copy(body.position);
    body.interpolatedPosition.copy(body.position);
    body.previousQuaternion.copy(body.quaternion);
    body.interpolatedQuaternion.copy(body.quaternion);
  }

  _finishSnap() {
    const snap = this.snap;
    const block = this.blocks[snap.index];
    const body = block.body;
    body.position.copy(snap.to);
    body.quaternion.copy(snap.toQ);
    this._syncInterpolated(body);
    body.velocity.setZero();
    body.angularVelocity.setZero();
    body.force.setZero();
    body.torque.setZero();
    this._resetFilters();
    this._makeDynamic(block, { inertia: this._restInvInertia, sleep: true });
    block.inTower = true;

    const placer = this.player;
    this.moves[placer] += 1;
    this.actor = placer;
    this.lastPlaced = { index: snap.index, layer: snap.layer, slot: snap.slot, orient: snap.orient, player: placer };
    const placedLayer = snap.layer;
    const placedSlot = snap.slot;
    const placedOrient = snap.orient;

    this.heldIdx = -1;
    this.heldMode = null;
    this.snap = null;
    this.pull = null;
    this.ghost = null;
    this.state = 'idle';
    this.player = 1 - placer;
    this.collapseTimer = 0;

    this._emit({
      type: 'placed',
      index: snap.index,
      layer: placedLayer,
      slot: placedSlot,
      orient: placedOrient,
      player: placer,
      moves: this.moves.slice(),
      next: this.player,
      pos: { x: snap.to.x, y: snap.to.y, z: snap.to.z },
    });
  }

  _checkCollapse(dt) {
    if (this.state === 'over') return;
    if (this.state === 'snapping') { this.collapseTimer = 0; return; }

    let top = 0;
    let out = 0;
    let count = 0;
    for (const block of this.blocks) {
      if (!block.inTower || block.index === this.heldIdx) continue;
      count++;
      const p = block.body.position;
      top = Math.max(top, p.y + HALF.y);
      const up = block.body.quaternion.vmult(Y_AXIS, _up);
      const horiz = Math.hypot(p.x, p.z);
      if (horiz > 0.88 || up.y < 0.72) out++;
    }

    const collapsed = count === 0 || top < 1.65 || out >= 6 || (out >= 3 && top < 2.25);
    if (collapsed) {
      this.collapseTimer += dt;
      if (this.collapseTimer >= COLLAPSE_HOLD) this._collapse();
    } else {
      this.collapseTimer = 0;
    }
  }

  _collapse() {
    const loser = this.actor;
    const winner = 1 - loser;
    if (this.heldIdx >= 0) {
      const block = this.blocks[this.heldIdx];
      this._resetFilters();
      this._makeDynamic(block, { inertia: this._restInvInertia });
      block.inTower = false;
      block.body.velocity.copy(this._heldVelocityOrZero());
      this.heldIdx = -1;
      this.heldMode = null;
      this.pull = null;
      this.snap = null;
      this.ghost = null;
    }
    this.state = 'over';
    this.overInfo = { loser, winner };
    this._emit({ type: 'collapsed', loser, winner, moves: this.moves.slice() });
  }

  _heldVelocityOrZero() {
    return _vel.set(0, 0, 0);
  }

  /** Test ve hata ayıklama için: tüm kuleye yatay itki uygula. */
  nudge(strength = 1) {
    for (const block of this.blocks) {
      if (!block.inTower && block.index !== this.heldIdx) continue;
      const b = block.body;
      b.wakeUp();
      const falloff = 0.55 + 0.45 * (b.position.y / (LAYERS * H));
      b.applyImpulse(new CANNON.Vec3(strength * 0.9 * falloff * BLOCK_MASS, 0, strength * 0.25 * falloff * BLOCK_MASS), new CANNON.Vec3(0, 0.04, 0));
    }
  }

  /** Arayüz ve testler için özet durum. */
  getStats() {
    let top = 0;
    let count = 0;
    for (const block of this.blocks) {
      if (!block.inTower || block.index === this.heldIdx) continue;
      count++;
      top = Math.max(top, block.body.position.y + HALF.y);
    }
    return {
      state: this.state,
      player: this.player,
      moves: this.moves.slice(),
      actor: this.actor,
      top,
      layers: Math.round(top / H),
      blocksInTower: count,
      heldIdx: this.heldIdx,
      heldMode: this.heldMode,
      ghost: this.ghost ? { ...this.ghost } : null,
      over: this.overInfo ? { ...this.overInfo } : null,
      pullProgress: this.getPullProgress(),
      canGrab: this.state === 'idle' && !this.overInfo,
    };
  }
}

export { PULL_CLEAR, PULL_MAX, PULL_LIFT, PULL_AUTO_START, PULL_AUTO_PERP, PULL_AUTO_SPEED, SNAP_TIME };
