// 皇帝遊戲 3D｜場景、程序化模型、動畫與鏡頭（只負責畫面；所有結果以 Flask 回傳狀態為準）
import * as THREE from 'three';
import { faceCanvas, backCanvas, envelopeCanvas, CARD_COLOR } from './cards.js';

export const SEAT_COLORS = ['#d8453a', '#3f8fd0', '#e0b13c', '#46a86a'];
export const SEAT_SYMBOLS = ['●', '▲', '■', '◆'];
export const TEAM_COLOR = { '皇帝陣營': '#f0c44f', '反抗陣營': '#55b7b0' };

const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const lerp = THREE.MathUtils.lerp;
const DEG = Math.PI / 180;

const CARD_W = 0.62, CARD_H = 0.88, CARD_T = 0.018;
const SEAT_R = 3.25, RACK_R = 2.62, ROW_R = 2.02, SLOT_R = 0.98, TRAY_R = 1.6;

function canvasTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function drawTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return canvasTex(c); }
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, ...o });
const BRONZE = () => mat('#8a6a3a', { metalness: 0.75, roughness: 0.38 });
const GOLD = () => mat('#d9ac4a', { metalness: 0.8, roughness: 0.3 });

const TEX = {};
function faceTex(t) { return TEX['f' + t] || (TEX['f' + t] = canvasTex(faceCanvas(t))); }
function backTex() { return TEX.back || (TEX.back = canvasTex(backCanvas())); }
function envTex() { return TEX.env || (TEX.env = canvasTex(envelopeCanvas())); }
const EDGE_MAT = new THREE.MeshStandardMaterial({ color: '#e8d6a8', roughness: 0.8 });

// ---------- 卡牌：top = 上面（+y），bottom = 下面 ----------
export function makeCard(top, bottom, scale = 1) {
  const g = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({ map: top === 'back' ? backTex() : faceTex(top), roughness: 0.55 });
  const botMat = new THREE.MeshStandardMaterial({ map: bottom === 'back' ? backTex() : faceTex(bottom), roughness: 0.55 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(CARD_W * scale, CARD_T, CARD_H * scale), [EDGE_MAT, EDGE_MAT, topMat, botMat, EDGE_MAT, EDGE_MAT]);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m); g.userData.mesh = m;
  return g;
}

function makeEnvelope() {
  const g = new THREE.Group();
  const em = new THREE.MeshStandardMaterial({ map: envTex(), roughness: 0.6, transparent: true });
  const side = new THREE.MeshStandardMaterial({ color: '#0d2a30', roughness: 0.7, transparent: true });
  const m = new THREE.Mesh(new THREE.BoxGeometry(CARD_W + 0.08, 0.04, CARD_H + 0.06), [side, side, em, side, side, side]);
  m.castShadow = true; g.add(m);
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.035, 20), mat('#b0281c', { roughness: 0.4, transparent: true }));
  seal.position.set(0, 0.035, 0.02); g.add(seal);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 20), mat('#7a160e', { transparent: true }));
  ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.055, 0.02); g.add(ring);
  g.userData.seal = seal;
  return g;
}

// ---------- 棋偶 ----------
function makePawn(faction, seatColor) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.09, 36), mat(seatColor, { roughness: 0.5 }));
  base.position.y = 0.045; base.castShadow = true; base.receiveShadow = true; root.add(base);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.016, 8, 40), GOLD()); rim.rotation.x = Math.PI / 2; rim.position.y = 0.09; root.add(rim);
  const robeColor = { '皇帝': '#9e1f19', '騎士': '#56657a', '奴隸': '#7a5a3e', '小丑': '#7a2a78' }[faction];
  const skin = mat('#e6c39a');
  const prof = [[0, 0], [0.24, 0], [0.22, 0.08], [0.17, 0.28], [0.13, 0.4], [0.1, 0.46], [0, 0.48]].map(([x, y]) => new THREE.Vector2(x, y));
  const robe = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), mat(robeColor, { roughness: 0.85 }));
  robe.position.y = 0.09; robe.castShadow = true; body.add(robe);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 6, 24), faction === '奴隸' ? mat('#4a3423') : GOLD());
  belt.rotation.x = Math.PI / 2; belt.position.y = 0.38; body.add(belt);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 18), skin); head.position.y = 0.68; head.castShadow = true; body.add(head);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 12), skin); neck.position.y = 0.58; body.add(neck);
  // 臉：眼睛（朝 +z）
  const eyeM = mat('#2a1a10');
  [-0.04, 0.04].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), eyeM); e.position.set(x, 0.69, 0.105); body.add(e); });
  // 手臂樞軸
  const arms = [];
  [-1, 1].forEach(sd => {
    const pivot = new THREE.Group(); pivot.position.set(sd * 0.135, 0.52, 0); body.add(pivot);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.2, 4, 10), mat(robeColor, { roughness: 0.85 }));
    arm.position.y = -0.13; arm.castShadow = true; pivot.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), skin); hand.position.y = -0.26; pivot.add(hand);
    pivot.rotation.z = sd * 0.18; arms.push(pivot);
  });
  // 陣營配件
  if (faction === '皇帝') {
    const crown = new THREE.Group(); crown.position.y = 0.77; body.add(crown);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.105, 0.06, 20, 1, true), GOLD()); crown.add(band);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2; const sp = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 6), GOLD());
      sp.position.set(Math.sin(a) * 0.1, 0.06, Math.cos(a) * 0.1); crown.add(sp);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), mat('#e23a3a', { emissive: '#5a0a0a' })); gem.position.set(Math.sin(a) * 0.106, 0, Math.cos(a) * 0.106); crown.add(gem);
    }
    const cape = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.27, 0.42, 20, 1, true, Math.PI * 0.55, Math.PI * 0.9), mat('#c8a24a', { side: THREE.DoubleSide, roughness: 0.6 }));
    cape.position.y = 0.33; body.add(cape);
    const scepter = new THREE.Group(); arms[1].add(scepter); scepter.position.y = -0.26;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), GOLD()); rod.position.y = 0.1; scepter.add(rod);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), mat('#e8c35a', { metalness: 0.9, roughness: 0.2, emissive: '#3a2a00' })); orb.position.y = 0.28; scepter.add(orb);
    scepter.rotation.x = -0.4;
  } else if (faction === '騎士') {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.128, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), mat('#b8c4d2', { metalness: 0.8, roughness: 0.3 }));
    helm.position.y = 0.69; body.add(helm);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.04), mat('#2a3340', { metalness: 0.6 })); visor.position.set(0, 0.7, 0.11); body.add(visor);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.16, 8), mat('#c23b2f')); plume.position.set(0, 0.86, -0.02); plume.rotation.x = -0.4; body.add(plume);
    const sh = new THREE.Shape(); sh.moveTo(-0.11, 0.12); sh.lineTo(0.11, 0.12); sh.lineTo(0.11, -0.02); sh.quadraticCurveTo(0.1, -0.12, 0, -0.16); sh.quadraticCurveTo(-0.1, -0.12, -0.11, -0.02); sh.closePath();
    const shield = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }), mat('#2d5d96', { metalness: 0.4, roughness: 0.4 }));
    shield.position.set(-0.04, -0.2, 0.05); arms[0].add(shield); arms[0].rotation.x = -0.5;
    const lance = new THREE.Group(); arms[1].add(lance); lance.position.y = -0.26;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.62, 8), mat('#8a6a3a')); shaft.position.y = 0.22; lance.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.1, 8), mat('#d8dee6', { metalness: 0.9, roughness: 0.2 })); tip.position.y = 0.57; lance.add(tip);
  } else if (faction === '奴隸') {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), mat('#3a2616')); hair.position.y = 0.7; body.add(hair);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.015, 6, 20), mat('#b0281c')); band.rotation.x = Math.PI / 2; band.position.y = 0.72; body.add(band);
    arms.forEach(a => { const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 8, 16), mat('#7d7468', { metalness: 0.7, roughness: 0.4 })); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.21; a.add(cuff); });
    const chain = new THREE.Group(); body.add(chain);
    for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 12), mat('#8d8478', { metalness: 0.7, roughness: 0.4 })); l.position.set(-0.11 + i * 0.044, 0.29 - Math.sin(i / 5 * Math.PI) * 0.05, 0.16); l.rotation.y = i % 2 ? Math.PI / 2 : 0; chain.add(l); }
    arms[0].rotation.x = -0.6; arms[1].rotation.x = -0.6;
  } else if (faction === '小丑') {
    const hat = new THREE.Group(); hat.position.y = 0.76; body.add(hat);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), mat('#d24ab8')); hat.add(cap);
    [-1, 1].forEach((sd, i) => {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(sd * 0.04, 0.05, 0), new THREE.Vector3(sd * 0.14, 0.14, 0), new THREE.Vector3(sd * 0.24, 0.1, 0), new THREE.Vector3(sd * 0.27, -0.02, 0)]);
      const horn = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.035, 8), mat(i ? '#3d9ed1' : '#d24ab8')); hat.add(horn);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), GOLD()); bell.position.set(sd * 0.27, -0.04, 0); hat.add(bell);
    });
    const collar = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.08, 8, 1, true), mat('#f1d36a', { side: THREE.DoubleSide })); collar.position.y = 0.56; body.add(collar);
  }
  root.userData = { body, arms, head, faction };
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return root;
}

// ---------- 屏風 ----------
function makeScreen() {
  const g = new THREE.Group();
  const lac = mat('#8e2018', { roughness: 0.35, metalness: 0.1 });
  const paper = drawTex(128, 256, (c, w, h) => {
    c.fillStyle = '#d9c39a'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(120,60,30,.55)'; c.lineWidth = 3;
    for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(0, 30 + i * 40); c.quadraticCurveTo(64, 10 + i * 40, 128, 34 + i * 40); c.stroke(); }
    c.fillStyle = 'rgba(160,40,30,.6)'; c.beginPath(); c.arc(80, 60, 22, 0, 7); c.fill();
  });
  const pm = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.9 });
  const n = 4, pw = 0.46, ph = 1.15;
  for (let i = 0; i < n; i++) {
    const p = new THREE.Group();
    const x = (i - (n - 1) / 2) * pw * 0.94;
    p.position.set(x, 0, (i % 2) * 0.12);
    p.rotation.y = (i % 2 ? -1 : 1) * 0.25;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.05), lac); frame.position.y = ph / 2 + 0.06; frame.castShadow = true; p.add(frame);
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.1, ph - 0.22), pm); inner.position.set(0, ph / 2 + 0.06, 0.027); p.add(inner);
    const inner2 = inner.clone(); inner2.rotation.y = Math.PI; inner2.position.z = -0.027; p.add(inner2);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.9, 0.06, 0.12), GOLD()); foot.position.y = 0.03; p.add(foot);
    g.add(p);
  }
  return g;
}

// ---------- 世界 ----------
export class World {
  constructor(canvas, labelsEl) {
    this.canvas = canvas; this.labelsEl = labelsEl;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1a0d0a');
    this.scene.fog = new THREE.Fog('#1a0d0a', 14, 30);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    this.speed = 1; this.skipping = false; this.autocam = true; this.lowpower = false;
    this.tweens = new Set(); this.particles = [];
    this.view = 'play'; this.camPos = new THREE.Vector3(0, 9, 9); this.camTarget = new THREE.Vector3();
    this.seats = []; this.transient = new THREE.Group(); this.scene.add(this.transient);
    this.mlabels = [];
    this.clock = new THREE.Clock();
    this._buildStatic();
    this._resize();
    window.addEventListener('resize', () => this._resize());
    this.renderer.setAnimationLoop(() => this._frame());
  }

  // ===== 靜態場景 =====
  _buildStatic() {
    const s = this.scene;
    // 燈光：主光左前上、冷色環境光、對側輪廓光
    s.add(new THREE.HemisphereLight('#9fb3d6', '#2a160f', 0.75));
    const key = new THREE.DirectionalLight('#ffe2b8', 2.4); key.position.set(-6, 10, 7); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -7; key.shadow.camera.right = 7; key.shadow.camera.top = 7; key.shadow.camera.bottom = -7;
    key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; s.add(key); this.key = key;
    const rim = new THREE.DirectionalLight('#7fb0ff', 0.9); rim.position.set(5, 5, -8); s.add(rim);
    const warm = new THREE.PointLight('#ffb35a', 6, 9, 1.6); warm.position.set(0, 3.2, 0); s.add(warm); this.warm = warm;

    // 地面
    const floorTex = drawTex(512, 512, (c, w, h) => {
      c.fillStyle = '#2a1510'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#3a1e15'; c.lineWidth = 6;
      for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, h); c.stroke(); c.beginPath(); c.moveTo(0, i * 64); c.lineTo(w, i * 64); c.stroke(); }
      c.strokeStyle = 'rgba(200,150,80,.08)'; c.lineWidth = 2;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { c.beginPath(); c.arc(i * 64 + 32, j * 64 + 32, 18, 0, 7); c.stroke(); }
    });
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(6, 6);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);

    // 地台（八角、厚 0.25）
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.62, 0.25, 8), mat('#4a1c14', { roughness: 0.6 }));
    dais.position.y = 0.125; dais.rotation.y = Math.PI / 8; dais.receiveShadow = true; dais.castShadow = true; s.add(dais);
    const carpetTex = drawTex(512, 512, (c, w, h) => {
      c.fillStyle = '#6e1e17'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#d9a84a'; c.lineWidth = 10; c.beginPath(); c.arc(256, 256, 240, 0, 7); c.stroke();
      c.lineWidth = 3; c.beginPath(); c.arc(256, 256, 222, 0, 7); c.stroke();
      c.strokeStyle = 'rgba(217,168,74,.35)'; c.lineWidth = 2;
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; c.beginPath(); c.moveTo(256 + Math.cos(a) * 120, 256 + Math.sin(a) * 120); c.lineTo(256 + Math.cos(a) * 215, 256 + Math.sin(a) * 215); c.stroke(); }
    });
    const carpet = new THREE.Mesh(new THREE.CircleGeometry(4.1, 64), new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.95 }));
    carpet.rotation.x = -Math.PI / 2; carpet.position.y = 0.252; carpet.receiveShadow = true; s.add(carpet);

    // 中央青銅揭牌臺
    const table = new THREE.Group(); s.add(table); this.table = table;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(TRAY_R * 0.75, TRAY_R * 0.85, 0.18, 40), mat('#3a1712', { roughness: 0.5 })); ped.position.y = 0.34; ped.castShadow = true; ped.receiveShadow = true; table.add(ped);
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(TRAY_R, TRAY_R - 0.06, 0.1, 48), BRONZE()); tray.position.y = 0.48; tray.receiveShadow = true; tray.castShadow = true; table.add(tray);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(TRAY_R, 0.045, 10, 64), GOLD()); lip.rotation.x = Math.PI / 2; lip.position.y = 0.53; table.add(lip);
    const inlay = new THREE.Mesh(new THREE.CircleGeometry(TRAY_R - 0.1, 48), new THREE.MeshStandardMaterial({ map: drawTex(512, 512, (c, w, h) => {
      const g = c.createRadialGradient(256, 256, 20, 256, 256, 256); g.addColorStop(0, '#264a4c'); g.addColorStop(1, '#10282b'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(224,180,90,.55)'; c.lineWidth = 4; c.beginPath(); c.arc(256, 256, 70, 0, 7); c.stroke();
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; c.beginPath(); c.moveTo(256 + Math.cos(a) * 80, 256 + Math.sin(a) * 80); c.lineTo(256 + Math.cos(a) * 240, 256 + Math.sin(a) * 240); c.stroke(); }
    }), roughness: 0.5, metalness: 0.3 }));
    inlay.rotation.x = -Math.PI / 2; inlay.position.y = 0.532; inlay.receiveShadow = true; table.add(inlay);
    this.TABLE_Y = 0.545;

    // 後景：柱、牆、燈籠（較低飽和）
    const decor = new THREE.Group(); s.add(decor); this.decor = decor;
    const wallTex = drawTex(256, 256, (c, w, h) => {
      c.fillStyle = '#2b1712'; c.fillRect(0, 0, w, h); c.strokeStyle = '#4a2a1c'; c.lineWidth = 5;
      for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32, h); c.stroke(); c.beginPath(); c.moveTo(0, i * 32); c.lineTo(w, i * 32); c.stroke(); }
    });
    wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping; wallTex.repeat.set(6, 2);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(26, 7), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 1 }));
    wall.position.set(0, 3.5, -8.5); decor.add(wall);
    const pillarM = mat('#5e1a14', { roughness: 0.5 });
    [-6, -3, 3, 6].forEach(x => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 6, 20), pillarM); p.position.set(x, 3, -7.2); p.castShadow = true; decor.add(p);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.8), GOLD()); cap.position.set(x, 6, -7.2); decor.add(cap);
    });
    [[-6.5, -4], [6.5, -4], [-6.5, 2.5], [6.5, 2.5]].forEach(([x, z]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 6, 20), pillarM); p.position.set(x, 3, z); p.castShadow = true; decor.add(p);
    });
    this.lanterns = [];
    [[-3.6, -5.2], [3.6, -5.2], [-5.4, -1], [5.4, -1]].forEach(([x, z]) => {
      const l = new THREE.Group(); l.position.set(x, 3.6, z); decor.add(l);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 12), mat('#c2372b', { emissive: '#7a1a08', emissiveIntensity: 0.9, roughness: 0.6 })); body.scale.y = 1.15; l.add(body);
      const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), GOLD()); cap1.position.y = 0.38; l.add(cap1);
      const cap2 = cap1.clone(); cap2.position.y = -0.38; l.add(cap2);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.6, 4), mat('#222')); str.position.y = 1.7; l.add(str);
      this.lanterns.push(l);
    });
    // 浮塵
    const n = 260, pos = new Float32Array(n * 3), r = mulberry(5);
    for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 16; pos[i * 3 + 1] = r() * 5; pos[i * 3 + 2] = (r() - 0.5) * 14 - 1; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.035, transparent: true, opacity: 0.55, depthWrite: false }));
    decor.add(this.dust);
  }

  setLowPower(on) {
    this.lowpower = on;
    this.key.castShadow = !on;
    this.decor.visible = !on;
    this.renderer.setPixelRatio(on ? 1 : Math.min(2, window.devicePixelRatio || 1));
    this._resize();
  }

  // ===== 座位配置 =====
  layoutFor(state) {
    const n = state.players.length;
    const ang = {};
    if (state.mode === 'team') {
      // 隊友對坐：0 號在前，隊友在後，對手在左右
      const me = state.players[0];
      const mate = state.players.find(p => p.seat !== 0 && p.team === me.team);
      const foes = state.players.filter(p => p.team !== me.team);
      ang[0] = 0; ang[mate.seat] = 180; ang[foes[0].seat] = 90; ang[foes[1].seat] = 270;
    } else {
      const list = n === 2 ? [0, 180] : [0, 120, 240];
      state.players.forEach((p, i) => { ang[p.seat] = list[i]; });
    }
    return ang;
  }

  setup(state) {
    // 清除舊座位
    this.seats.forEach(st => { this.scene.remove(st.group); this.scene.remove(st.fixed); });
    this.scene.remove(this.plaqueGroup || new THREE.Group());
    this.screens && this.scene.remove(this.screens);
    this.labelsEl.innerHTML = ''; this.mlabels = [];
    this._clearTransient();
    const ang = this.layoutFor(state);
    this.seats = state.players.map(p => {
      const a = ang[p.seat] * DEG;
      const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const group = new THREE.Group(); group.position.copy(dir.clone().multiplyScalar(SEAT_R)).setY(0.25); group.rotation.y = a + Math.PI;
      this.scene.add(group);
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.08, 6), mat(p.team ? TEAM_COLOR[p.team] : '#7a2a1e', { roughness: 0.9 }));
      cushion.position.y = 0.04; cushion.receiveShadow = true; group.add(cushion);
      const pawn = makePawn(p.faction, SEAT_COLORS[p.seat]); pawn.position.y = 0.08; group.add(pawn);
      // 席位旗（隊伍或座位色＋符號）
      const flag = new THREE.Group(); flag.position.set(0.5, 0.08, -0.3); group.add(flag);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 6), GOLD()); pole.position.y = 0.45; flag.add(pole);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.24, 6, 2), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: drawTex(64, 48, (c, w, h) => {
        c.fillStyle = p.team ? TEAM_COLOR[p.team] : SEAT_COLORS[p.seat]; c.fillRect(0, 0, w, h);
        c.fillStyle = '#1a0d0a'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(SEAT_SYMBOLS[p.seat], w / 2, h / 2 + 2);
      }) }));
      cloth.position.set(0.17, 0.76, 0); flag.add(cloth);
      // 固定在世界座標的位置：牌架、已出牌列、卡槽
      const fixed = new THREE.Group(); this.scene.add(fixed);
      const rackPos = dir.clone().multiplyScalar(RACK_R).setY(0.27);
      const rowPos = dir.clone().multiplyScalar(ROW_R).setY(0.262);
      const slotPos = dir.clone().multiplyScalar(SLOT_R).setY(this.TABLE_Y);
      const slotTex = drawTex(128, 176, (c, w, h) => {
        c.fillStyle = '#0e2a2e'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#d9ac4a'; c.lineWidth = 6; c.setLineDash([12, 8]); c.strokeRect(8, 8, w - 16, h - 16);
        c.setLineDash([]); c.fillStyle = SEAT_COLORS[p.seat]; c.font = 'bold 54px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(SEAT_SYMBOLS[p.seat], w / 2, h / 2);
      });
      const slotSide = mat('#5a4020', { metalness: 0.6, roughness: 0.5 });
      const slot = new THREE.Mesh(new THREE.BoxGeometry(CARD_W + 0.16, 0.012, CARD_H + 0.14), [slotSide, slotSide, new THREE.MeshStandardMaterial({ map: slotTex, roughness: 0.6 }), slotSide, slotSide, slotSide]);
      slot.position.copy(slotPos).setY(this.TABLE_Y - 0.004); slot.rotation.y = a; slot.receiveShadow = true; fixed.add(slot);
      const glow = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 40), new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2; glow.position.copy(slotPos).setY(this.TABLE_Y + 0.01); fixed.add(glow);
      const tag = document.createElement('div'); tag.className = 'tag' + (p.team ? ' t-' + p.team : ''); this.labelsEl.appendChild(tag);
      return { seat: p.seat, angle: a, dir, group, pawn, fixed, rackPos, rowPos, slotPos, glow, tag, rack: [], row: [], envelope: null, tableCard: null };
    });
    // 屏風：座位之間（前景不放）
    this.screens = new THREE.Group(); this.scene.add(this.screens);
    const angs = Object.values(ang).sort((x, y) => x - y);
    angs.forEach((d, i) => {
      const next = angs[(i + 1) % angs.length] + (i === angs.length - 1 ? 360 : 0);
      const mid = (d + next) / 2 * DEG; const pos = new THREE.Vector3(Math.sin(mid) * 3.75, 0.25, Math.cos(mid) * 3.75);
      if (pos.z > 1.2) return;
      const sc = makeScreen(); sc.position.copy(pos); sc.rotation.y = mid + Math.PI; sc.scale.setScalar(0.85); this.screens.add(sc);
    });
    // 前側分數區
    this.plaqueGroup = new THREE.Group(); this.scene.add(this.plaqueGroup);
    this.plaques = {};
    const items = state.players.map(p => ({ key: 'p' + p.seat, p }));
    if (state.mode === 'team') state.teams.forEach(t => items.push({ key: 't' + t.team, team: t }));
    const w = 1.05, gap = 0.1, total = items.length * w + (items.length - 1) * gap;
    items.forEach((it, i) => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 96;
      const tex = canvasTex(c);
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.38, 0.06), [mat('#3a1712'), mat('#3a1712'), mat('#3a1712'), mat('#3a1712'), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), mat('#3a1712')]);
      m.position.set(-total / 2 + w / 2 + i * (w + gap), 0.47, 4.05); m.rotation.x = -0.55; m.castShadow = true;
      const stand = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.22, 0.12), BRONZE()); stand.position.set(m.position.x, 0.36, 4.12);
      this.plaqueGroup.add(m, stand);
      this.plaques[it.key] = { canvas: c, tex, mesh: m, item: it, shown: null };
    });
    this.state = state;
  }

  _drawPlaque(pq, title, sub, score, color, delta) {
    const c = pq.canvas, g = c.getContext('2d');
    g.fillStyle = '#2a120d'; g.fillRect(0, 0, 256, 96);
    g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(4, 4, 248, 88);
    g.fillStyle = '#f4e6cc'; g.font = 'bold 26px "Microsoft JhengHei", sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillText(title, 16, 30);
    g.fillStyle = '#c9b394'; g.font = '19px "Microsoft JhengHei", sans-serif'; g.fillText(sub, 16, 68);
    g.textAlign = 'right'; g.fillStyle = '#ffe27a'; g.font = 'bold 34px "Microsoft JhengHei", sans-serif'; g.fillText(String(score), 242, 34);
    if (delta) { g.fillStyle = '#8fe0a8'; g.font = 'bold 20px sans-serif'; g.fillText('+' + delta, 242, 70); }
    pq.tex.needsUpdate = true;
  }

  updatePlaques(state, deltas) {
    state.players.forEach(p => {
      const pq = this.plaques['p' + p.seat]; if (!pq) return;
      this._drawPlaque(pq, `${SEAT_SYMBOLS[p.seat]} ${p.name}`, p.faction + (p.team ? '・' + p.team.slice(0, 2) : ''), p.score, p.team ? TEAM_COLOR[p.team] : SEAT_COLORS[p.seat], deltas ? deltas[p.seat] : 0);
    });
    (state.teams || []).forEach(t => {
      const pq = this.plaques['t' + t.team]; if (!pq) return;
      const d = deltas ? t.members.reduce((s, m) => s + (deltas[m] || 0), 0) : 0;
      this._drawPlaque(pq, t.team, '隊伍總分', t.score, TEAM_COLOR[t.team], d);
    });
  }

  // ===== 權威同步：直接把畫面對齊伺服器狀態 =====
  sync(state, viewer) {
    if (!this.state || this.state.players.length !== state.players.length || this._gameKey !== state.__game) { this._gameKey = state.__game; this.setup(state); }
    this.state = state;
    this._clearTransient();
    const me = state.me;
    state.players.forEach((p, i) => {
      const st = this.seats[i];
      // 牌架：手牌（鎖定的那張在封套裡）
      const own = me && me.seat === p.seat;
      let types;
      if (own) types = me.hand.filter(c => !me.locked || c.id !== me.locked.id).map(c => c.type);
      else types = new Array(Math.max(0, p.hand_count - (p.locked ? 1 : 0))).fill(null);
      this._buildRack(st, types, own);
      // 已出牌列
      const played = state.history.map(h => h.cards.find(c => c.seat === p.seat).type);
      this._buildRow(st, played);
      // 封套
      if (st.envelope) { st.fixed.remove(st.envelope); st.envelope = null; }
      if (p.locked && !state.over) { const e = makeEnvelope(); e.position.copy(st.slotPos).setY(this.TABLE_Y + 0.02); e.rotation.y = st.angle; st.fixed.add(e); st.envelope = e; }
      st.glow.material.opacity = 0;
      st.pawn.position.y = 0.08; st.pawn.userData.body.rotation.set(0, 0, 0);
    });
    this.updatePlaques(state, null);
    this.updateTags(state);
  }

  _buildRack(st, types, faceUp) {
    st.rack.forEach(m => st.fixed.remove(m)); st.rack = [];
    const n = types.length; if (!n) return;
    const right = new THREE.Vector3(Math.cos(st.angle), 0, -Math.sin(st.angle));
    const sp = 0.44;
    types.forEach((t, k) => {
      const c = makeCard(faceUp ? t : 'back', 'back', 0.6);
      const off = (k - (n - 1) / 2) * sp;
      c.position.copy(st.rackPos).addScaledVector(right, off).setY(0.27 + 0.2);
      // 立牌：面朝座位（向外），向後傾
      c.rotation.order = 'YXZ'; c.rotation.y = st.angle + (k - (n - 1) / 2) * -0.08; c.rotation.x = 1.2;
      c.userData.type = t;
      st.fixed.add(c); st.rack.push(c);
    });
  }

  _buildRow(st, types) {
    st.row.forEach(m => st.fixed.remove(m)); st.row = [];
    const right = new THREE.Vector3(Math.cos(st.angle), 0, -Math.sin(st.angle));
    types.forEach((t, k) => {
      const c = makeCard(t, 'back', 0.55);
      c.position.copy(st.rowPos).addScaledVector(right, (k - 2) * 0.4).setY(0.27);
      c.rotation.y = st.angle;
      st.fixed.add(c); st.row.push(c);
    });
  }

  updateTags(state, deltas) {
    state.players.forEach((p, i) => {
      const st = this.seats[i]; if (!st) return;
      const wait = state.waiting.includes(p.seat) && !state.over;
      let status;
      if (state.over) status = '<span class="st">終局</span>';
      else if (state.phase === 'joker') status = state.joker.seat === p.seat ? '<span class="st">考慮換牌…</span>' : '<span class="st">等待小丑方</span>';
      else status = p.locked ? '<span class="st lk">🔒 已鎖牌</span>' : '<span class="st">選牌中…</span>';
      const d = deltas && deltas[p.seat] != null ? ` <span class="delta">+${deltas[p.seat]}</span>` : '';
      st.tag.innerHTML = `<b>${SEAT_SYMBOLS[p.seat]} ${p.name}</b>｜${p.faction}${p.is_ai ? '（電腦）' : ''}<br>${p.score} 分${d}　${status}`;
      st.tag.classList.toggle('turn', wait);
    });
  }

  _clearTransient() {
    while (this.transient.children.length) this.transient.remove(this.transient.children[0]);
    this.mlabels.forEach(l => l.el.remove()); this.mlabels = [];
    this.seats.forEach(st => { if (st.tableCard) { st.fixed.remove(st.tableCard); st.tableCard = null; } });
  }

  // ===== 補間動畫 =====
  tween(dur, fn, easing = ease) {
    if (this.skipping || dur <= 0) { fn(1); return Promise.resolve(); }
    return new Promise(res => { this.tweens.add({ t0: performance.now(), dur: dur * 1000 / this.speed, fn, easing, res }); });
  }
  wait(sec) { return this.tween(sec, () => {}); }
  skipAll() {
    this.skipping = true;
    for (const t of [...this.tweens]) { t.fn(1); t.res(); }
    this.tweens.clear();
  }
  _tick() {
    const now = performance.now();
    for (const t of [...this.tweens]) {
      const p = Math.min(1, (now - t.t0) / t.dur);
      t.fn(t.easing(p));
      if (p >= 1) { this.tweens.delete(t); t.res(); }
    }
  }

  // ===== 鏡頭 =====
  _fit(R) {
    const v = this.camera.fov * DEG, h = 2 * Math.atan(Math.tan(v / 2) * this.camera.aspect);
    return R / Math.sin(Math.min(v, h) / 2);
  }
  camFor(view) {
    const tgt = new THREE.Vector3(0, 0.4, 0.55);
    let pitch = 45, R = 4.4;
    if (view === 'top') { pitch = 84; R = 4.3; tgt.set(0, 0.3, 0.3); }
    else if (view === 'full') { pitch = 26; R = 7.6; tgt.set(0, 1.2, -0.6); }
    else if (view === 'close') { pitch = 52; R = 2.3; tgt.set(0, 0.55, 0.05); }
    else if (view === 'intro') { pitch = 18; R = 10; tgt.set(0, 1.6, -1); }
    const d = this._fit(R);
    const pos = new THREE.Vector3(0, Math.sin(pitch * DEG) * d, Math.cos(pitch * DEG) * d).add(tgt);
    return { pos, tgt };
  }
  setView(view, dur = 0.4) {
    if (['play', 'top', 'full'].includes(view)) this.view = view;
    const from = { pos: this.camPos.clone(), tgt: this.camTarget.clone() }, to = this.camFor(view);
    const saved = this.skipping; this.skipping = false;
    const p = this.tween(dur, t => { this.camPos.lerpVectors(from.pos, to.pos, t); this.camTarget.lerpVectors(from.tgt, to.tgt, t); });
    this.skipping = saved;
    if (saved) { this.camPos.copy(to.pos); this.camTarget.copy(to.tgt); }
    return p;
  }
  snapView(view) { const c = this.camFor(view); this.camPos.copy(c.pos); this.camTarget.copy(c.tgt); if (['play', 'top', 'full'].includes(view)) this.view = view; }
  async eventCam(view) { if (this.autocam && !this.skipping) await this.setView(view, 0.4); }
  async restoreCam() { if (this.autocam && !this.skipping) await this.setView(this.view, 0.4); else if (this.skipping) this.snapView(this.view); }

  _resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(10, r.width), h = Math.max(10, r.height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (!this.tweens.size) this.snapView(this.view);
  }

  // ===== 每格 =====
  _frame() {
    const dt = Math.min(0.05, this.clock.getDelta()), t = this.clock.elapsedTime;
    this._tick();
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camTarget);
    // 待機：呼吸、燈籠擺動、浮塵
    this.seats.forEach((st, i) => {
      const b = st.pawn.userData.body; b.scale.y = 1 + Math.sin(t * 2 + i) * 0.012;
    });
    if (!this.lowpower) {
      this.lanterns.forEach((l, i) => { l.rotation.z = Math.sin(t * 0.8 + i) * 0.04; });
      const p = this.dust.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * 0.08; if (y > 5) y = 0; p.setY(i, y); } p.needsUpdate = true;
    }
    this.warm.intensity = 6 + Math.sin(t * 3) * 0.25;
    // 粒子
    for (const ps of [...this.particles]) {
      ps.life -= dt; const a = ps.points.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) { ps.vel[i * 3 + 1] -= dt * 2.2; a.setXYZ(i, a.getX(i) + ps.vel[i * 3] * dt, a.getY(i) + ps.vel[i * 3 + 1] * dt, a.getZ(i) + ps.vel[i * 3 + 2] * dt); }
      a.needsUpdate = true; ps.points.material.opacity = Math.max(0, ps.life / ps.max);
      if (ps.life <= 0) { this.scene.remove(ps.points); this.particles.splice(this.particles.indexOf(ps), 1); }
    }
    this.renderer.render(this.scene, this.camera);
    this._placeLabels();
  }

  _placeLabels() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, v = new THREE.Vector3();
    const put = (el, pos) => {
      v.copy(pos).project(this.camera);
      if (v.z > 1) { el.style.display = 'none'; return; }
      el.style.display = '';
      const hw = el.offsetWidth / 2 + 2, x = (v.x + 1) / 2 * w;
      el.style.left = Math.min(w - hw, Math.max(hw, x)) + 'px';
      el.style.top = Math.max(el.offsetHeight + 2, (1 - v.y) / 2 * h) + 'px';
    };
    this.seats.forEach(st => { const p = st.group.position.clone(); p.y += 1.28; put(st.tag, p); });
    this.mlabels.forEach(l => put(l.el, l.pos));
  }

  burst(pos, color, n = 60, spd = 2) {
    if (this.skipping) return;
    n = this.lowpower ? Math.round(n / 4) : n;
    const arr = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = pos.x; arr[i * 3 + 1] = pos.y; arr[i * 3 + 2] = pos.z;
      const a = Math.random() * Math.PI * 2, u = Math.random();
      vel[i * 3] = Math.cos(a) * spd * u; vel[i * 3 + 1] = 1.2 + Math.random() * spd; vel[i * 3 + 2] = Math.sin(a) * spd * u;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color, size: 0.07, transparent: true, depthWrite: false }));
    this.scene.add(pts); this.particles.push({ points: pts, vel, life: 1.3, max: 1.3 });
  }

  seatOf(seat) { return this.seats.find(s => s.seat === seat); }

  // ===== 事件一：密封鎖牌（所有座位一模一樣的封套與時間）=====
  async animLock(seat) {
    const st = this.seatOf(seat); if (!st) return;
    // 牌架少一張（不分是誰、不看牌面）
    const last = st.rack.pop(); if (last) st.fixed.remove(last);
    const env = makeEnvelope(); st.fixed.add(env);
    const from = st.rackPos.clone().setY(0.75), to = st.slotPos.clone().setY(this.TABLE_Y + 0.02);
    env.rotation.y = st.angle;
    st.glow.material.opacity = 0.9;
    const arm = st.pawn.userData.arms[1];
    await this.tween(0.85, t => {
      env.position.lerpVectors(from, to, t); env.position.y = lerp(from.y, to.y, t) + Math.sin(t * Math.PI) * 0.45;
      env.rotation.z = (1 - t) * 0.4; arm.rotation.x = -Math.sin(t * Math.PI) * 1.2;
      st.glow.material.opacity = 0.9 * (1 - t);
    });
    if (st.envelope) st.fixed.remove(st.envelope);
    st.envelope = env;
    await this.hold('lock');
  }
  // 測試用停格點（正式遊玩時立即通過）
  async hold(name) { if (this.onHold && !this.skipping) await this.onHold(name); }

  // ===== 小丑換牌（公開部分：誰和誰交換；換到的牌面不顯示）=====
  async animJoker(jseat, tseat) {
    const a = this.seatOf(jseat), b = this.seatOf(tseat); if (!a || !b) return;
    await this.eventCam('play');
    const arms = a.pawn.userData.arms;
    const joker = makeCard('小丑', 'back', 0.8), other = makeCard('back', 'back', 0.8);
    this.transient.add(joker, other);
    const pa = a.rackPos.clone().setY(1.2), pb = b.rackPos.clone().setY(1.2);
    joker.rotation.order = 'YXZ'; joker.rotation.x = 1.1; joker.rotation.y = 0;
    await this.tween(0.45, t => { arms[0].rotation.x = -2.4 * t; joker.position.copy(pa); joker.position.y = 0.6 + t * 0.6; joker.scale.setScalar(t); });
    this.burst(pa, '#e28bd0', 40, 1.2);
    // 兩張牌先飛到揭牌臺上方並排（小丑牌公開、換走的牌只見牌背），再各自飛向新主人
    const right = new THREE.Vector3(1, 0, 0);
    const ma = new THREE.Vector3(0, 1.45, 0.2).addScaledVector(right, -0.45), mb = new THREE.Vector3(0, 1.45, 0.2).addScaledVector(right, 0.45);
    other.rotation.order = 'YXZ'; other.rotation.x = 1.1;
    await this.tween(0.6, t => {
      joker.position.lerpVectors(pa, ma, t); joker.position.y += Math.sin(t * Math.PI) * 0.3; joker.scale.setScalar(lerp(1, 1.3, t));
      other.position.lerpVectors(pb, mb, t); other.position.y += Math.sin(t * Math.PI) * 0.3; other.scale.setScalar(lerp(1, 1.3, t));
    });
    await this.hold('joker');
    await this.wait(0.35);
    await this.tween(0.6, t => {
      joker.position.lerpVectors(ma, pb, t); joker.position.y += Math.sin(t * Math.PI) * 0.3; joker.rotation.y = t * Math.PI * 2;
      other.position.lerpVectors(mb, pa, t); other.position.y += Math.sin(t * Math.PI) * 0.3;
    });
    await this.tween(0.3, t => { arms[0].rotation.x = -2.4 * (1 - t); joker.scale.setScalar(1 - t); other.scale.setScalar(1 - t); });
  }

  // ===== 事件二：同步攤牌判互剋 =====
  async animReveal(rec) {
    await this.eventCam('close');
    this.seats.forEach(st => { st.glow.material.opacity = 0.9; });
    await this.wait(0.2);
    // 所有封套同時開封
    const cards = rec.cards.map(c => {
      const st = this.seatOf(c.seat);
      const card = makeCard('back', c.type, 1); card.position.copy(st.slotPos).setY(this.TABLE_Y + 0.015); card.rotation.y = st.angle;
      // 牌的翻軸：沿著卡片長邊
      const pivot = new THREE.Group(); pivot.position.copy(card.position); pivot.rotation.y = st.angle; card.position.set(0, 0, 0); card.rotation.y = 0; pivot.add(card);
      st.fixed.add(pivot);
      if (st.tableCard) st.fixed.remove(st.tableCard);
      st.tableCard = pivot;
      return { st, pivot, card, env: st.envelope };
    });
    await this.tween(0.45, t => {
      cards.forEach(({ st, env }) => {
        if (!env) return;
        env.position.copy(st.slotPos).addScaledVector(st.dir, t * 0.7).setY(this.TABLE_Y + 0.02 + t * 0.5);
        env.children.forEach(m => { m.material.opacity = 1 - t; });
        env.userData.seal.scale.setScalar(1 + t);
      });
    });
    cards.forEach(({ st }) => { if (st.envelope) { st.fixed.remove(st.envelope); st.envelope = null; } });
    await this.tween(0.75, t => {
      cards.forEach(({ card, st }) => { card.rotation.x = t * Math.PI; card.position.y = Math.sin(t * Math.PI) * 0.35; st.glow.material.opacity = 0.9 * (1 - t); });
    });
    cards.forEach(({ st }) => this.burst(st.slotPos.clone().setY(this.TABLE_Y + 0.1), '#ffe2a0', 14, 0.6));
    await this.wait(0.15);
  }

  async animMatchups(matchups) {
    for (const m of matchups) {
      const A = this.seatOf(m.a), B = this.seatOf(m.b);
      const pa = A.slotPos.clone(), pb = B.slotPos.clone();
      const mid = pa.clone().lerp(pb, 0.5).setY(this.TABLE_Y + 0.25);
      if (mid.length() < 0.2) mid.setY(this.TABLE_Y + 0.25);
      const g = new THREE.Group(); g.position.copy(mid); this.transient.add(g);
      const col = m.result === 'none' ? '#9a9a9a' : m.result === 'same' ? '#8fb3d9' : '#ffd36b';
      g.position.y = this.TABLE_Y + 0.06;
      const emi = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.3 });
      const sh = new THREE.Shape();
      if (m.result === 'a' || m.result === 'b') {
        // 扁平箭頭：由勝方牌指向敗方牌
        sh.moveTo(-0.28, -0.05); sh.lineTo(0.08, -0.05); sh.lineTo(0.08, -0.13); sh.lineTo(0.28, 0); sh.lineTo(0.08, 0.13); sh.lineTo(0.08, 0.05); sh.lineTo(-0.28, 0.05); sh.closePath();
      } else if (m.result === 'same') {
        sh.moveTo(-0.2, 0.04); sh.lineTo(0.2, 0.04); sh.lineTo(0.2, 0.11); sh.lineTo(-0.2, 0.11); sh.closePath();
        const h2 = new THREE.Shape(); h2.moveTo(-0.2, -0.11); h2.lineTo(0.2, -0.11); h2.lineTo(0.2, -0.04); h2.lineTo(-0.2, -0.04); h2.closePath();
        const m2 = new THREE.Mesh(new THREE.ExtrudeGeometry(h2, { depth: 0.03, bevelEnabled: false }), emi); m2.rotation.x = -Math.PI / 2; g.add(m2);
      } else {
        sh.moveTo(-0.16, -0.2); sh.lineTo(-0.08, -0.2); sh.lineTo(0.16, 0.2); sh.lineTo(0.08, 0.2); sh.closePath();
      }
      const arrow = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }), emi);
      arrow.rotation.x = -Math.PI / 2; g.add(arrow);
      if (m.result === 'a' || m.result === 'b') {
        const [from, to] = m.result === 'a' ? [pa, pb] : [pb, pa];
        const dir = to.clone().sub(from).setY(0).normalize();
        g.rotation.y = Math.atan2(-dir.z, dir.x);
      } else {
        const dir = pb.clone().sub(pa).setY(0).normalize(); g.rotation.y = Math.atan2(-dir.z, dir.x);
      }
      const el = document.createElement('div');
      el.className = 'mlabel ' + m.result;
      const nA = this.state.players[m.a].name, nB = this.state.players[m.b].name;
      const narrow = this.canvas.clientWidth < 520;
      el.textContent = narrow
        ? (m.result === 'a' ? `${m.ca[0]}剋${m.cb[0]}` : m.result === 'b' ? `${m.cb[0]}剋${m.ca[0]}` : m.result === 'same' ? '平局' : '互不剋')
        : (m.result === 'a' ? `${m.ca} 剋 ${m.cb}` : m.result === 'b' ? `${m.cb} 剋 ${m.ca}` : m.result === 'same' ? `${m.ca}＝${m.cb} 平局` : `${m.ca}／${m.cb} 互不相剋`);
      el.title = `${nA} vs ${nB}`;
      this.labelsEl.appendChild(el); this.mlabels.push({ el, pos: mid.clone().setY(mid.y + 0.25) });
      await this.tween(0.28, t => { g.scale.setScalar(easeOut(t)); }, x => x);
    }
    await this.wait(0.5);
  }

  // ===== 事件三：套用模式計分（只顯示當前模式需要的計分卡）=====
  async animScore(score, state) {
    const mode = state.mode;
    const c = document.createElement('canvas'); c.width = 512; c.height = 300; const g = c.getContext('2d');
    g.fillStyle = '#2a120d'; g.fillRect(0, 0, 512, 300); g.strokeStyle = '#e0b45a'; g.lineWidth = 10; g.strokeRect(6, 6, 500, 288);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe27a'; g.font = 'bold 46px "Microsoft JhengHei", sans-serif';
    let title, lines = [];
    if (mode === 'trio' && score.cycle) {
      title = '三方互吃！特殊計分';
      lines = state.players.map(p => `${p.name}（${state.history[state.history.length - 1]?.cards.find(x => x.seat === p.seat)?.type || ''}）+${score.deltas[p.seat]}`);
    } else if (mode === 'team') {
      title = '陣營計分';
      lines = Object.entries(score.team_deltas || {}).map(([t, d]) => `${t} +${d}`);
    } else if (mode === 'trio') {
      title = '三人兩兩計分';
      lines = state.players.map(p => `${p.name} +${score.deltas[p.seat]}`);
    } else {
      title = '雙人對決計分';
      lines = state.players.map(p => `${p.name} +${score.deltas[p.seat]}`);
    }
    g.fillText(title, 256, 56);
    g.fillStyle = '#f4e6cc'; g.font = `bold ${lines.length > 2 ? 38 : 44}px "Microsoft JhengHei", sans-serif`;
    lines.forEach((l, i) => g.fillText(l, 256, 124 + i * (lines.length > 2 ? 56 : 70)));
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.29, 0.06), [mat('#3a1712'), mat('#3a1712'), mat('#3a1712'), mat('#3a1712'), new THREE.MeshBasicMaterial({ map: canvasTex(c) }), mat('#3a1712')]);
    this.transient.add(board); board.userData.kind = 'scoreboard:' + (mode === 'trio' && score.cycle ? 'cycle' : mode);
    const camDir = this.camPos.clone().sub(new THREE.Vector3(0, 0, 0)).setY(0).normalize();
    board.position.set(0, 1.0, -1.0); board.lookAt(board.position.clone().add(camDir));
    board.rotation.x = -0.25;
    if (score.cycle) this.burst(new THREE.Vector3(0, 1.4, 0), '#ffd36b', 160, 2.6);
    this.updateTags(state, score.deltas);
    this.updatePlaques(state, score.deltas);
    // 得分者跳起
    const jump = this.seats.filter(st => (score.deltas[st.seat] || 0) > 0);
    jump.forEach(st => this.burst(st.group.position.clone().setY(1.2), SEAT_COLORS[st.seat], 30, 1));
    await this.tween(1.1, t => {
      board.position.y = lerp(0.2, 1.95, easeOut(Math.min(1, t * 2))); board.scale.setScalar(Math.min(1, t * 2.5));
      jump.forEach(st => { st.pawn.position.y = 0.08 + Math.abs(Math.sin(t * Math.PI * 2)) * 0.25; });
    }, x => x);
    await this.hold('score');
    await this.wait(1.1);
    await this.tween(0.35, t => { board.scale.setScalar(1 - t); });
    this.transient.remove(board);
  }

  async animClearTable() {
    // 本回合的牌滑到各席位的已出牌列
    const moves = this.seats.filter(st => st.tableCard).map(st => ({ st, from: st.tableCard.position.clone(), to: st.rowPos.clone().addScaledVector(new THREE.Vector3(Math.cos(st.angle), 0, -Math.sin(st.angle)), (st.row.length - 2) * 0.4).setY(0.28) }));
    this.mlabels.forEach(l => l.el.remove()); this.mlabels = [];
    while (this.transient.children.length) this.transient.remove(this.transient.children[0]);
    await this.tween(0.55, t => moves.forEach(({ st, from, to }) => { st.tableCard.position.lerpVectors(from, to, t); st.tableCard.position.y += Math.sin(t * Math.PI) * 0.3; st.tableCard.scale.setScalar(lerp(1, 0.55, t)); }));
  }

  async finale(state) {
    await this.restoreCam();
    const res = state.result; if (!res) return;
    const top = res.teams ? state.players.filter(p => p.team === res.teams[0].team && res.teams[0].rank === 1 && res.teams[0].score !== res.teams[1].score) : res.ranking.filter(r => r.rank === 1).map(r => state.players[r.seat]);
    top.forEach(p => { const st = this.seatOf(p.seat); this.burst(st.group.position.clone().setY(1.3), '#ffd36b', 90, 1.6); });
    await this.tween(1.0, t => { top.forEach(p => { this.seatOf(p.seat).pawn.position.y = 0.08 + Math.abs(Math.sin(t * Math.PI * 3)) * 0.3; }); }, x => x);
  }
}
