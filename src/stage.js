import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { L, W, H, HALF, BLOCKS } from './config.js';
import {
  createWoodSideCanvas, createWoodEndCanvas, createDiscCanvas, createStudioFloorCanvas, canvasTexture,
} from './textures.js';

const AMBER = 0xf0a95a;
const CREAM = 0xf8efe0;
const STUDIO_CLEAR = 0x0d0b09;

const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _fwd = new THREE.Vector3();

/** Üç boyutlu sahne: ışık, masa, ahşap bloklar, hayalet yuva ve seçim çerçevesi. Kamera yardımcıları. */
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(STUDIO_CLEAR, 1);
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 90);
    this.sceneMode = 'studio';

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    this._buildLights();
    this._buildTable();
    this._buildBlocks();
    this._buildHelpers();

    this.ghostAlpha = 0;
    this.width = 1;
    this.height = 1;

    // Yörünge: kamera, kule ekseni (dikey) etrafında döner. orbitTarget hedeftir, orbitYaw
    // her karede ona yumuşakça yaklaşır (updateOrbit). 0 = varsayılan görünüm.
    this.orbitYaw = 0;
    this.orbitTarget = 0;
    this.orbitCenter = new THREE.Vector3();
    this.baseOffset = new THREE.Vector3(4.15, 3.25, 8.15);
    this.fit = 1;
    this.resize();
  }

  // ---------------------------------------------------------------------------
  // Yörünge (kuleyi döndürme)
  // ---------------------------------------------------------------------------

  /** Kamerayı yörünge açısına yerleştir; ışın/izdüşüm yardımcıları güncel matrisi kullansın. */
  _applyOrbit() {
    const c = Math.cos(this.orbitYaw);
    const s = Math.sin(this.orbitYaw);
    const b = this.baseOffset;
    const f = this.fit;
    const tx = this.orbitCenter.x;
    const ty = this.orbitCenter.y;
    // (b.x, b.z) ofsetini Y ekseni etrafında orbitYaw kadar döndür.
    this.camera.position.set(
      tx + (b.x * c + b.z * s) * f,
      ty + b.y * f,
      (-b.x * s + b.z * c) * f,
    );
    this.camera.lookAt(this.orbitCenter);
    this.camera.updateMatrixWorld(true);
  }

  /** Yörünge hedefini delta kadar döndür (radyan; pozitif = kamera +X tarafına dolanır). */
  orbitBy(delta) {
    if (!Number.isFinite(delta) || delta === 0) return;
    this.orbitTarget += delta;
  }

  /** Yörüngeyi anında verilen açıya getir (hedef ve güncel). */
  setOrbit(yaw) {
    this.orbitTarget = yaw;
    this.orbitYaw = yaw;
    this._applyOrbit();
  }

  /** Hedef açıya yumuşak yaklaş; her karede etkileşimden önce çağrılır. */
  updateOrbit(dt) {
    const diff = this.orbitTarget - this.orbitYaw;
    if (Math.abs(diff) < 1e-5) return;
    const k = 1 - Math.exp(-Math.max(0, dt) * 12);
    this.orbitYaw += diff * k;
    if (Math.abs(this.orbitTarget - this.orbitYaw) < 1e-5) this.orbitYaw = this.orbitTarget;
    this._applyOrbit();
  }

  // ---------------------------------------------------------------------------
  // Sahne kurulumu
  // ---------------------------------------------------------------------------

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xfff1dc, 0x2a1f16, 0.55);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff0d8, 2.45);
    key.position.set(4.4, 8.8, 5.6);
    key.target.position.set(0, 1.2, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -4.6;
    key.shadow.camera.right = 4.6;
    key.shadow.camera.top = 5.4;
    key.shadow.camera.bottom = -3.6;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 24;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key, key.target);
    this.keyLight = key;

    const fill = new THREE.DirectionalLight(0xffe4c4, 0.5);
    fill.position.set(-5.6, 3.6, 3.0);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffd3a2, 0.85);
    rim.position.set(-2.0, 4.8, -6.5);
    this.scene.add(rim);
  }

  _buildTable() {
    const discTex = canvasTexture(createDiscCanvas(), { anisotropy: this.maxAniso });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x17100b, roughness: 0.72, metalness: 0.0 });
    const topMat = new THREE.MeshStandardMaterial({
      map: discTex, roughness: 0.56, metalness: 0.04, envMapIntensity: 0.6,
    });
    const bottomMat = new THREE.MeshStandardMaterial({ color: 0x0f0b08, roughness: 0.9 });

    this.discRadius = 3.7;
    this.discHeight = 0.14;
    const discGeo = new THREE.CylinderGeometry(this.discRadius, this.discRadius, this.discHeight, 128, 1);
    const disc = new THREE.Mesh(discGeo, [sideMat, topMat, bottomMat]);
    disc.position.y = -this.discHeight / 2;
    disc.receiveShadow = true;
    disc.castShadow = false;
    this.scene.add(disc);
    this.disc = disc;

    // İnce pirinç kenar halkası
    const rimGeo = new THREE.TorusGeometry(this.discRadius - 0.012, 0.016, 12, 180);
    rimGeo.rotateX(Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xc49255, roughness: 0.38, metalness: 0.85, envMapIntensity: 0.9 });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.y = -0.006;
    this.scene.add(rim);

    // Study zemini (yalnızca kamera kapalıyken görünür)
    const floorTex = canvasTexture(createStudioFloorCanvas(), { repeat: [7, 7], anisotropy: this.maxAniso });
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.93, metalness: 0.0, envMapIntensity: 0.3 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(42, 96), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -this.discHeight - 0.002;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.studioFloor = floor;
  }

  _buildBlocks() {
    this.sideTextures = [];
    this.endTextures = [];
    for (let i = 0; i < 6; i++) this.sideTextures.push(canvasTexture(createWoodSideCanvas(i + 1), { anisotropy: this.maxAniso }));
    for (let i = 0; i < 4; i++) this.endTextures.push(canvasTexture(createWoodEndCanvas(i + 1), { anisotropy: this.maxAniso }));

    this.sideMats = this.sideTextures.map((tex, i) => new THREE.MeshStandardMaterial({
      map: tex, bumpMap: tex, bumpScale: 0.22,
      roughness: 0.47 + (i % 3) * 0.025, metalness: 0.0, envMapIntensity: 0.5,
    }));
    this.endMats = this.endTextures.map((tex, i) => new THREE.MeshStandardMaterial({
      map: tex, bumpMap: tex, bumpScale: 0.16,
      roughness: 0.62 + (i % 2) * 0.04, metalness: 0.0, envMapIntensity: 0.45,
    }));

    // Fizik kutusundan bir tık küçük, yuvarlatılmış kenarlı görsel blok
    this.blockGeo = new RoundedBoxGeometry(L - 0.004, H - 0.004, W - 0.007, 3, 0.016);
    this.blockMeshes = [];
    for (let i = 0; i < BLOCKS; i++) {
      const side = this.sideMats[i % this.sideMats.length];
      const end = this.endMats[(i * 3 + 1) % this.endMats.length];
      // BoxGeometry yüz sırası: +x, -x, +y, -y, +z, -z → uçlar end, yanlar side
      const mesh = new THREE.Mesh(this.blockGeo, [end, end, side, side, side, side]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.blockMeshes.push(mesh);
    }
  }

  _buildHelpers() {
    // Hayalet yuva: yarı saydam dolgu + ince kehribar çerçeve
    const ghost = new THREE.Group();
    const ghostGeo = new RoundedBoxGeometry(L + 0.004, H + 0.004, W + 0.004, 3, 0.014);
    const ghostFillMat = new THREE.MeshBasicMaterial({ color: 0xf4b76c, transparent: true, opacity: 0, depthWrite: false });
    const ghostFill = new THREE.Mesh(ghostGeo, ghostFillMat);
    const ghostEdgeMat = new THREE.LineBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0, depthTest: true });
    const ghostEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(L + 0.016, H + 0.016, W + 0.016)), ghostEdgeMat);
    ghost.add(ghostFill, ghostEdges);
    ghost.visible = false;
    ghost.renderOrder = 4;
    ghostFill.renderOrder = 4;
    ghostEdges.renderOrder = 5;
    this.scene.add(ghost);
    this.ghostGroup = ghost;
    this.ghostFillMat = ghostFillMat;
    this.ghostEdgeMat = ghostEdgeMat;

    // Seçim / tutma çerçevesi
    const outlineMat = new THREE.LineBasicMaterial({ color: CREAM, transparent: true, opacity: 0.8 });
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(L + 0.014, H + 0.018, W + 0.02)), outlineMat);
    outline.visible = false;
    outline.renderOrder = 6;
    this.scene.add(outline);
    this.outline = outline;
    this.outlineMat = outlineMat;
  }

  // ---------------------------------------------------------------------------
  // Yerleşim / boyut
  // ---------------------------------------------------------------------------

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;

    // Geniş ekranda kule sağda kalsın (HUD solda), dar ekranda ortaya gelsin.
    const wideT = THREE.MathUtils.smoothstep(aspect, 1.08, 1.5);
    const targetX = THREE.MathUtils.lerp(0.0, -0.82, wideT);
    const targetY = THREE.MathUtils.lerp(1.55, 1.42, wideT);
    this.fit = Math.max(1, 1.42 / aspect) * (aspect < 1 ? 1.04 : 1);
    this.orbitCenter.set(targetX, targetY, 0);
    this.camera.updateProjectionMatrix();
    this._applyOrbit();
  }

  // ---------------------------------------------------------------------------
  // Kamera yardımcıları (NDC = -1..1)
  // ---------------------------------------------------------------------------

  ndcFromPx(px, py) {
    return { x: (px / this.width) * 2 - 1, y: -(py / this.height) * 2 + 1 };
  }

  pxFromNdc(ndc) {
    return { x: (ndc.x * 0.5 + 0.5) * this.width, y: (-ndc.y * 0.5 + 0.5) * this.height };
  }

  projectNDC(p) {
    _v.set(p.x, p.y, p.z).project(this.camera);
    return { x: _v.x, y: _v.y, z: _v.z };
  }

  projectPx(p) {
    const n = this.projectNDC(p);
    return this.pxFromNdc(n);
  }

  viewDepth(p) {
    this.camera.getWorldDirection(_fwd);
    _v.set(p.x, p.y, p.z).sub(this.camera.position);
    return _v.dot(_fwd);
  }

  unprojectAtDepth(ndc, depth) {
    _v.set(ndc.x, ndc.y, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    this.camera.getWorldDirection(_fwd);
    const t = depth / Math.max(_v.dot(_fwd), 1e-4);
    return this.camera.position.clone().addScaledVector(_v, t);
  }

  rayFromNdc(ndc) {
    _v.set(ndc.x, ndc.y, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    return { origin: this.camera.position.clone(), dir: _v.clone() };
  }

  /** Işın-kutu (OBB) kesişimiyle öndeki bloğu bul. Yoksa -1. */
  pick(ndc, blocks) {
    const { origin, dir } = this.rayFromNdc(ndc);
    let bestT = Infinity;
    let bestIdx = -1;
    for (const block of blocks) {
      const b = block.body;
      _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert();
      _o.set(origin.x - b.position.x, origin.y - b.position.y, origin.z - b.position.z).applyQuaternion(_q);
      _d.set(dir.x, dir.y, dir.z).applyQuaternion(_q);
      let tmin = -Infinity;
      let tmax = Infinity;
      const ex = [HALF.x + 0.004, HALF.y + 0.004, HALF.z + 0.004];
      const oo = [_o.x, _o.y, _o.z];
      const dd = [_d.x, _d.y, _d.z];
      let hit = true;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(dd[a]) < 1e-8) {
          if (Math.abs(oo[a]) > ex[a]) { hit = false; break; }
        } else {
          let t1 = (-ex[a] - oo[a]) / dd[a];
          let t2 = (ex[a] - oo[a]) / dd[a];
          if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
          if (t1 > tmin) tmin = t1;
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) { hit = false; break; }
        }
      }
      if (!hit || tmax < 0.05) continue;
      const t = tmin > 0.05 ? tmin : tmax;
      if (t < bestT) { bestT = t; bestIdx = block.index; }
    }
    return bestIdx;
  }

  /**
   * Toleranslı seçim: önce kesin ışın-kutu isabeti (pick). Işın boşluğa düşerse işaretçiye
   * ekranda en yakın bloğu arar; her bloğun uzun ekseni boyunca 3 nokta (iki uç + orta)
   * örneklenir. Kamerada el titremesi ve kıstırırken parmak ucunun kayması için pay bırakır.
   */
  pickNear(ndc, px, py, blocks, radiusPx) {
    const exact = this.pick(ndc, blocks);
    if (exact >= 0) return exact;
    let best = -1;
    let bestD = radiusPx;
    for (const block of blocks) {
      const b = block.body;
      _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      for (let k = -1; k <= 1; k++) {
        _o.set(HALF.x * k, 0, 0).applyQuaternion(_q);
        _v.set(b.position.x + _o.x, b.position.y + _o.y, b.position.z + _o.z).project(this.camera);
        const sx = (_v.x * 0.5 + 0.5) * this.width;
        const sy = (-_v.y * 0.5 + 0.5) * this.height;
        const d = Math.hypot(sx - px, sy - py);
        if (d < bestD) { bestD = d; best = block.index; }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Sahne modu ve kare güncellemeleri
  // ---------------------------------------------------------------------------

  setSceneMode(mode) {
    this.sceneMode = mode;
    if (mode === 'ar') {
      this.renderer.setClearColor(0x000000, 0);
      this.studioFloor.visible = false;
    } else {
      this.renderer.setClearColor(STUDIO_CLEAR, 1);
      this.studioFloor.visible = true;
    }
  }

  syncBlocks(blocks) {
    for (const block of blocks) {
      const mesh = this.blockMeshes[block.index];
      const b = block.body;
      const ip = b.interpolatedPosition;
      const iq = b.interpolatedQuaternion;
      mesh.position.set(ip.x, ip.y, ip.z);
      mesh.quaternion.set(iq.x, iq.y, iq.z, iq.w);
    }
  }

  /** hoverIndex: imlecin altındaki blok, heldIndex: tutulan blok. */
  updateOutline({ blocks, hoverIndex = -1, heldIndex = -1 }) {
    const target = heldIndex >= 0 ? heldIndex : hoverIndex;
    if (target < 0 || !blocks[target]) {
      this.outline.visible = false;
      return;
    }
    const block = blocks[target];
    const b = block.body;
    const ip = b.interpolatedPosition;
    const iq = b.interpolatedQuaternion;
    this.outline.visible = true;
    this.outline.position.set(ip.x, ip.y, ip.z);
    this.outline.quaternion.set(iq.x, iq.y, iq.z, iq.w);
    if (heldIndex >= 0) {
      this.outlineMat.color.setHex(AMBER);
      this.outlineMat.opacity = 0.95;
    } else {
      this.outlineMat.color.setHex(CREAM);
      this.outlineMat.opacity = 0.72;
    }
  }

  updateGhost(ghost, dt) {
    const active = !!(ghost && ghost.valid && !ghost.snapping);
    const targetAlpha = active ? 1 : 0;
    this.ghostAlpha += (targetAlpha - this.ghostAlpha) * Math.min(1, dt * 16);
    if (this.ghostAlpha < 0.01) {
      this.ghostGroup.visible = false;
      return;
    }
    if (ghost) {
      this.ghostGroup.position.set(ghost.x, ghost.y, ghost.z);
      this.ghostGroup.rotation.set(0, ghost.orient === 'z' ? Math.PI / 2 : 0, 0);
    }
    this.ghostGroup.visible = true;
    this.ghostFillMat.opacity = 0.17 * this.ghostAlpha;
    this.ghostEdgeMat.opacity = 0.9 * this.ghostAlpha;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
