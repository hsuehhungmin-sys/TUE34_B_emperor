// 皇帝遊戲 3D｜卡面、牌背、封套：全部以 Canvas 程序化繪製（原創幾何圖樣，不使用外部美術）
export const CARD_TYPES = ['皇帝', '騎士', '奴隸', '小丑', '平民'];
export const CARD_COLOR = { '皇帝': '#c9a23a', '騎士': '#4f7fb8', '奴隸': '#9a5a35', '小丑': '#a34a9a', '平民': '#6f8a5a' };
export const CARD_BG = { '皇帝': ['#7d1d16', '#3e0d0a'], '騎士': ['#1f3550', '#0f1a2a'], '奴隸': ['#4b2d1c', '#22140c'], '小丑': ['#4a1d48', '#220c22'], '平民': ['#33452c', '#182114'] };
export const CARD_SHORT = { '皇帝': '勝騎士・小丑', '騎士': '勝奴隸・小丑', '奴隸': '勝皇帝・小丑', '小丑': '勝平民', '平民': '只勝奴隸' };
export const FACTION_SYMBOL = { '皇帝': '♛', '騎士': '⚔', '奴隸': '⛓', '小丑': '✦', '平民': '❀' };

const cache = new Map();

function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function emblem(g, type, cx, cy, s) {
  g.save(); g.translate(cx, cy); g.scale(s, s);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const gold = '#f1cf6a';
  if (type === '皇帝') {
    // 冠冕：五尖，寶石
    g.fillStyle = gold; g.strokeStyle = '#5a3a08'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-52, 30); g.lineTo(-58, -26); g.lineTo(-30, 4); g.lineTo(-14, -40); g.lineTo(0, -6);
    g.lineTo(14, -40); g.lineTo(30, 4); g.lineTo(58, -26); g.lineTo(52, 30); g.closePath(); g.fill(); g.stroke();
    g.fillRect(-54, 30, 108, 16); g.strokeRect(-54, 30, 108, 16);
    [[-58, -26], [-14, -40], [14, -40], [58, -26]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fillStyle = '#fff1b8'; g.fill(); g.stroke(); });
    [[-30, 38, '#c22'], [0, 38, '#2a7'], [30, 38, '#c22']].forEach(([x, y, c]) => { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = c; g.fill(); });
    g.fillStyle = '#c22'; g.beginPath(); g.moveTo(0, 10); g.lineTo(9, 20); g.lineTo(0, 30); g.lineTo(-9, 20); g.fill();
    g.fillStyle = gold;
  } else if (type === '騎士') {
    // 盾＋直劍
    g.fillStyle = '#c9d6e6'; g.strokeStyle = '#1b2738'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -58); g.lineTo(6, 34); g.lineTo(0, 44); g.lineTo(-6, 34); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = gold; g.fillRect(-26, 30, 52, 8); g.fillRect(-4, 38, 8, 22); g.beginPath(); g.arc(0, 62, 7, 0, 7); g.fill();
    g.fillStyle = '#2d5d96'; g.beginPath(); g.moveTo(-40, -30); g.lineTo(40, -30); g.lineTo(40, 6); g.quadraticCurveTo(38, 34, 0, 48); g.quadraticCurveTo(-38, 34, -40, 6); g.closePath();
    g.globalAlpha = 0.92; g.fill(); g.globalAlpha = 1; g.strokeStyle = gold; g.lineWidth = 5; g.stroke();
    g.strokeStyle = '#e7eef8'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, -24); g.lineTo(0, 36); g.moveTo(-28, -6); g.lineTo(28, -6); g.stroke();
  } else if (type === '奴隸') {
    // 斷開的鎖鏈與腕枷
    g.strokeStyle = '#d8c3a5'; g.lineWidth = 9;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(-44 + i * 26, -30 + i * 18, 15, 9, 0.6, 0, 7); g.stroke(); }
    g.beginPath(); g.ellipse(30, 22, 15, 9, 0.6, 0.6, 5.6); g.stroke();
    g.fillStyle = '#8b5a3a'; g.strokeStyle = '#2a170c'; g.lineWidth = 3;
    rr(g, -12, 28, 60, 26, 8); g.fill(); g.stroke();
    g.fillStyle = '#2a170c'; g.beginPath(); g.arc(18, 41, 5, 0, 7); g.fill();
    g.strokeStyle = '#ffd36b'; g.lineWidth = 4; g.beginPath(); g.moveTo(-6, 6); g.lineTo(4, -2); g.lineTo(-2, -8); g.lineTo(10, -18); g.stroke();
  } else if (type === '小丑') {
    // 雙角帽與鈴
    g.fillStyle = '#d24ab8'; g.strokeStyle = '#2a0a28'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-36, 20); g.quadraticCurveTo(-50, -30, -64, -34); g.quadraticCurveTo(-24, -40, 0, 10); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#3d9ed1';
    g.beginPath(); g.moveTo(36, 20); g.quadraticCurveTo(50, -30, 64, -34); g.quadraticCurveTo(24, -40, 0, 10); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#f1cf6a'; [[-64, -34], [64, -34]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.stroke(); });
    g.fillStyle = '#f4e6cc'; rr(g, -40, 14, 80, 16, 6); g.fill(); g.stroke();
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#d24ab8' : '#3d9ed1'; g.beginPath(); g.moveTo(-30 + i * 20, 34); g.lineTo(-20 + i * 20, 46); g.lineTo(-30 + i * 20, 58); g.lineTo(-40 + i * 20, 46); g.fill(); }
  } else {
    // 平民：稻穗與鋤
    g.strokeStyle = '#e6d28e'; g.lineWidth = 4;
    for (let k = -1; k <= 1; k++) {
      g.save(); g.rotate(k * 0.28);
      g.beginPath(); g.moveTo(0, 56); g.lineTo(0, -40); g.stroke();
      g.fillStyle = '#e8c766';
      for (let j = 0; j < 5; j++) { g.beginPath(); g.ellipse(-7, -34 + j * 12, 5, 9, -0.5, 0, 7); g.fill(); g.beginPath(); g.ellipse(7, -34 + j * 12, 5, 9, 0.5, 0, 7); g.fill(); }
      g.restore();
    }
    g.strokeStyle = '#b48a5a'; g.lineWidth = 6; g.beginPath(); g.moveTo(-50, 60); g.lineTo(-18, -10); g.stroke();
    g.fillStyle = '#aeb4b8'; g.beginPath(); g.moveTo(-18, -10); g.lineTo(-4, -22); g.lineTo(2, -8); g.lineTo(-12, 2); g.fill();
  }
  g.restore();
}

export function faceCanvas(type) {
  const key = 'f' + type; if (cache.has(key)) return cache.get(key);
  const c = mk(256, 360), g = c.getContext('2d'), [a, b] = CARD_BG[type];
  const grd = g.createLinearGradient(0, 0, 0, 360); grd.addColorStop(0, a); grd.addColorStop(1, b);
  g.fillStyle = '#f4e3bb'; g.fillRect(0, 0, 256, 360);
  rr(g, 10, 10, 236, 340, 16); g.fillStyle = grd; g.fill();
  g.strokeStyle = '#e0b45a'; g.lineWidth = 5; rr(g, 18, 18, 220, 324, 12); g.stroke();
  g.strokeStyle = CARD_COLOR[type]; g.lineWidth = 3; rr(g, 26, 26, 204, 308, 9); g.stroke();
  // 角花
  g.fillStyle = '#e0b45a'; [[34, 34], [222, 34], [34, 326], [222, 326]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 8, y); g.lineTo(x, y + 8); g.lineTo(x - 8, y); g.fill(); });
  // 光暈
  const rg = g.createRadialGradient(128, 160, 10, 128, 160, 100); rg.addColorStop(0, 'rgba(255,230,160,.35)'); rg.addColorStop(1, 'rgba(255,230,160,0)');
  g.fillStyle = rg; g.fillRect(28, 60, 200, 200);
  emblem(g, type, 128, 158, 1.25);
  g.fillStyle = '#fff3d6'; g.font = 'bold 50px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(type, 128, 278);
  g.fillStyle = '#f1cf6a'; g.font = 'bold 22px "Microsoft JhengHei", sans-serif'; g.fillText(CARD_SHORT[type], 128, 318);
  g.font = 'bold 30px "Microsoft JhengHei", sans-serif'; g.textAlign = 'left'; g.fillText(type[0], 36, 52);
  cache.set(key, c); return c;
}

export function backCanvas() {
  if (cache.has('back')) return cache.get('back');
  const c = mk(256, 360), g = c.getContext('2d');
  g.fillStyle = '#e0b45a'; g.fillRect(0, 0, 256, 360);
  rr(g, 8, 8, 240, 344, 14); g.fillStyle = '#123c44'; g.fill();
  g.strokeStyle = 'rgba(224,180,90,.35)'; g.lineWidth = 2;
  for (let i = -360; i < 360; i += 22) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 360, 360); g.stroke(); g.beginPath(); g.moveTo(i + 360, 0); g.lineTo(i, 360); g.stroke(); }
  g.strokeStyle = '#e0b45a'; g.lineWidth = 6; rr(g, 22, 22, 212, 316, 10); g.stroke();
  g.fillStyle = '#123c44'; g.beginPath(); g.arc(128, 180, 56, 0, 7); g.fill();
  g.strokeStyle = '#e0b45a'; g.lineWidth = 5; g.stroke();
  g.save(); g.translate(128, 180); g.fillStyle = '#e0b45a';
  for (let k = 0; k < 8; k++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, -46); g.lineTo(8, -20); g.lineTo(-8, -20); g.fill(); }
  g.beginPath(); g.arc(0, 0, 14, 0, 7); g.fill(); g.restore();
  cache.set('back', c); return c;
}

export function envelopeCanvas() {
  if (cache.has('env')) return cache.get('env');
  const c = mk(256, 360), g = c.getContext('2d');
  g.fillStyle = '#0f3138'; g.fillRect(0, 0, 256, 360);
  g.strokeStyle = '#e0b45a'; g.lineWidth = 6; g.strokeRect(10, 10, 236, 340);
  g.fillStyle = '#164852'; g.beginPath(); g.moveTo(10, 10); g.lineTo(128, 190); g.lineTo(246, 10); g.fill();
  g.strokeStyle = '#d7aa52'; g.lineWidth = 3; g.beginPath(); g.moveTo(10, 10); g.lineTo(128, 190); g.lineTo(246, 10); g.stroke();
  g.beginPath(); g.moveTo(10, 350); g.lineTo(128, 210); g.lineTo(246, 350); g.stroke();
  g.fillStyle = '#e0b45a'; g.font = 'bold 26px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.fillText('密 封', 128, 318);
  cache.set('env', c); return c;
}

export function faceDataURL(type) {
  const k = 'url' + type; if (cache.has(k)) return cache.get(k);
  const u = faceCanvas(type).toDataURL('image/png'); cache.set(k, u); return u;
}
