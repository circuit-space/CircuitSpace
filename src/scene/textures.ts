import * as THREE from 'three';
import { CATALOG_BY_ID } from '../catalog';
import { bodyOf, pinLocals } from '../catalog/bodies';
import { TEXTURE_SCALE } from './detail';

/** Everything here is drawn in code, so the app ships no image files for the scene. */

const cache = new Map<string, THREE.CanvasTexture>();
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function make(key: string, w: number, h: number, draw: Draw, setup?: (t: THREE.CanvasTexture) => void): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  const cw = Math.round(w), ch = Math.round(h), k = Math.min(TEXTURE_SCALE, 8192 / Math.max(cw, ch));
  c.width = Math.round(cw * k); c.height = Math.round(ch * k);
  const g = c.getContext('2d')!;
  g.scale(k, k);
  draw(g, cw, ch);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  setup?.(t);
  cache.set(key, t);
  return t;
}

/** Small repeatable random source, so textures look the same on every load. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, light: string, dark: string, seed = 7) {
  const r = seeded(seed);
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() > 0.5 ? light : dark;
    g.fillRect(r() * w, r() * h, 1 + r(), 1 + r());
  }
}

const DISPLAY = '"Archivo Variable", system-ui, sans-serif';
const TEXT = DISPLAY;

export const MAT = { w: 460, d: 310 };

export const matTexture = (color: string) => make(`mat${color}`, 2048, (2048 * MAT.d) / MAT.w, (g, w, h) => {
  const px = w / MAT.w;
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 26000, 'rgba(255,255,255,.028)', 'rgba(0,0,0,.05)');
  const m = 15; // border in mm
  const cols = Math.floor((MAT.w - 2 * m) / 10), rows = Math.floor((MAT.d - 2 * m) / 10);
  const line = (x1: number, y1: number, x2: number, y2: number) => { g.beginPath(); g.moveTo(x1 * px, y1 * px); g.lineTo(x2 * px, y2 * px); g.stroke(); };
  for (let i = 0; i <= cols; i++) {
    g.strokeStyle = i % 5 ? 'rgba(240,247,244,.13)' : 'rgba(240,247,244,.36)';
    g.lineWidth = i % 5 ? 1.2 : 1.9;
    line(m + i * 10, m, m + i * 10, m + rows * 10);
  }
  for (let i = 0; i <= rows; i++) {
    g.strokeStyle = i % 5 ? 'rgba(240,247,244,.13)' : 'rgba(240,247,244,.36)';
    g.lineWidth = i % 5 ? 1.2 : 1.9;
    line(m, m + i * 10, m + cols * 10, m + i * 10);
  }
  // Angle guides, as printed on a real mat
  g.save();
  g.beginPath(); g.rect(m * px, m * px, cols * 10 * px, rows * 10 * px); g.clip();
  g.strokeStyle = 'rgba(240,247,244,.2)'; g.lineWidth = 1.5;
  const R = rows * 10;
  line(m, m + R, m + R, m);
  line(m, m + R, m + R / Math.tan(Math.PI / 3), m);
  line(m, m + R, m + R * Math.tan(Math.PI / 3), m);
  g.restore();
  g.strokeStyle = 'rgba(240,247,244,.62)'; g.lineWidth = 2.4;
  g.strokeRect(m * px, m * px, cols * 10 * px, rows * 10 * px);
  // Ticks and numbers
  g.fillStyle = 'rgba(240,247,244,.74)'; g.font = `500 ${4.4 * px}px ${TEXT}`; g.textBaseline = 'middle'; g.textAlign = 'center';
  for (let i = 0; i <= cols; i++) {
    g.strokeStyle = 'rgba(240,247,244,.62)'; g.lineWidth = 1.6;
    line(m + i * 10, m + rows * 10, m + i * 10, m + rows * 10 + 2);
    if (i % 2 === 0) { g.fillText(String(i), (m + i * 10) * px, (m + rows * 10 + 6) * px); }
  }
  for (let i = 0; i <= rows; i++) {
    line(m - 2, m + i * 10, m, m + i * 10);
    if (i % 2 === 0) g.fillText(String(rows - i), (m - 6) * px, (m + i * 10) * px);
  }
  g.textAlign = 'right'; g.font = `600 ${6 * px}px ${DISPLAY}`;
  g.fillText('CircuitSpace', (m + cols * 10) * px, (m - 7) * px);
  g.textAlign = 'left'; g.font = `500 ${4.4 * px}px ${TEXT}`;
  g.fillText('1 square = 10 mm', m * px, (m - 7) * px);
});

/** One 100 mm tile of the same mat, for a surface that runs off every edge of the picture. */
export const matTile = (color: string) => make(`tile${color}`, 1024, 1024, (g, w, h) => {
  const px = w / 100;
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 9000, 'rgba(255,255,255,.03)', 'rgba(0,0,0,.05)');
  const line = (x1: number, y1: number, x2: number, y2: number) => { g.beginPath(); g.moveTo(x1 * px, y1 * px); g.lineTo(x2 * px, y2 * px); g.stroke(); };
  for (let i = 0; i <= 10; i++) {
    const main = i % 5 === 0;
    g.strokeStyle = main ? 'rgba(240,247,244,.27)' : 'rgba(240,247,244,.1)'; g.lineWidth = main ? 2.6 : 1.5;
    line(i * 10, 0, i * 10, 100); line(0, i * 10, 100, i * 10);
  }
}, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60); });

export const plyTexture = () => make('ply', 1024, 512, (g, w, h) => {
  g.fillStyle = '#e3c797'; g.fillRect(0, 0, w, h);
  const r = seeded(21);
  for (let i = 0; i < 190; i++) {
    const y = r() * h, a = 3 + r() * 9, f = 0.002 + r() * 0.004, p = r() * 6;
    g.strokeStyle = r() > 0.42 ? `rgba(150,102,52,${0.05 + r() * 0.13})` : `rgba(255,240,205,${0.06 + r() * 0.14})`;
    g.lineWidth = 0.6 + r() * 2.2;
    g.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const yy = y + Math.sin(x * f + p) * a + Math.sin(x * f * 2.7 + p * 2) * a * 0.3;
      if (x) g.lineTo(x, yy); else g.moveTo(x, yy);
    }
    g.stroke();
  }
  speckle(g, w, h, 5000, 'rgba(255,245,220,.12)', 'rgba(110,70,30,.12)', 3);
}, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });

export const plyEdgeTexture = () => make('plyedge', 256, 64, (g, w, h) => {
  const plies = ['#c99a5c', '#8c5f33', '#d8ae72', '#9a6a3a', '#c99a5c'];
  plies.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, (i * h) / 5, w, h / 5 + 1); });
  speckle(g, w, h, 900, 'rgba(255,230,190,.2)', 'rgba(70,40,15,.25)', 5);
}, t => { t.wrapS = THREE.RepeatWrapping; });

export const kraftTexture = () => make('kraft', 1024, 512, (g, w, h) => {
  g.fillStyle = '#c79a6b'; g.fillRect(0, 0, w, h);
  const r = seeded(11);
  for (let i = 0; i < 9000; i++) {
    g.strokeStyle = r() > 0.5 ? 'rgba(255,230,195,.11)' : 'rgba(95,60,28,.1)';
    g.lineWidth = 0.7;
    const x = r() * w, y = r() * h, l = 3 + r() * 14, a = -0.6 + r() * 0.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // Spiral seam
  g.strokeStyle = 'rgba(88,54,24,.36)'; g.lineWidth = 2;
  for (let k = -1; k < 4; k++) { g.beginPath(); g.moveTo(k * 340, h); g.lineTo(k * 340 + 340, 0); g.stroke(); }
  g.strokeStyle = 'rgba(255,238,210,.3)'; g.lineWidth = 1.4;
  for (let k = -1; k < 4; k++) { g.beginPath(); g.moveTo(k * 340 + 3, h); g.lineTo(k * 340 + 343, 0); g.stroke(); }
}, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });

const shade = (hex: string, amount: number) => `#${new THREE.Color(hex).offsetHSL(0, 0, amount).getHexString()}`;

/** Solder mask, copper and silkscreen for one board. */
export function boardTexture(definitionId: string): THREE.CanvasTexture {
  const body = bodyOf(definitionId);
  const S = Math.min(20, 1100 / body.w);
  return make(`board:${definitionId}`, body.w * S, body.d * S, (g, w, h) => {
    const at = (x: number, z: number): [number, number] => [w / 2 + x * S, h / 2 + z * S];
    const base = body.color ?? '#1d6b46';
    const copper = shade(base, 0.055), silk = 'rgba(247,250,248,.94)';
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 1600, 'rgba(255,255,255,.02)', 'rgba(0,0,0,.03)', body.w * 7);

    // Copper pour hatch under the mask, then traces from each pad to the nearest chip
    const def = CATALOG_BY_ID[definitionId];
    const pins = pinLocals(definitionId);
    const chips = (body.bits ?? []).filter(b => b.t !== 'term' && b.t !== 'led');
    const r = seeded(definitionId.length * 97 + body.w * 13);
    g.strokeStyle = copper; g.lineWidth = 0.42 * S; g.lineJoin = 'round'; g.lineCap = 'round';
    for (const p of def?.pins ?? []) {
      const spot = pins[p.id];
      if (!spot || !chips.length) continue;
      const chip = chips.reduce((best, c) => (Math.hypot(c.x - spot[0], c.z - spot[2]) < Math.hypot(best.x - spot[0], best.z - spot[2]) ? c : best));
      const tx = chip.x + (r() - 0.5) * 3.4, tz = chip.z + Math.sign(spot[2] - chip.z) * 1.2;
      const dx = tx - spot[0], dz = tz - spot[2], diag = Math.min(Math.abs(dx), Math.abs(dz) * 0.7);
      const midZ = spot[2] + Math.sign(dz) * (Math.abs(dz) - diag) * (0.35 + r() * 0.4);
      g.beginPath();
      g.moveTo(...at(spot[0], spot[2]));
      g.lineTo(...at(spot[0], midZ));
      g.lineTo(...at(spot[0] + Math.sign(dx) * diag, midZ + Math.sign(dz) * diag));
      g.lineTo(...at(tx, midZ + Math.sign(dz) * diag));
      g.lineTo(...at(tx, tz));
      g.stroke();
      if (r() > 0.45) {
        const [vx, vy] = at(spot[0] + Math.sign(dx) * diag, midZ + Math.sign(dz) * diag);
        g.fillStyle = shade(base, 0.13); g.beginPath(); g.arc(vx, vy, 0.5 * S, 0, 7); g.fill();
        g.fillStyle = shade(base, -0.08); g.beginPath(); g.arc(vx, vy, 0.22 * S, 0, 7); g.fill();
      }
    }

    // Pads and pin labels
    const size = body.d < 14 ? 1.45 : 1.6;
    for (const p of def?.pins ?? []) {
      const spot = pins[p.id];
      if (spot[1] > 5.5) continue; // screw terminals label themselves below
      const [x, y] = at(spot[0], spot[2]);
      g.fillStyle = '#d9b45b'; g.beginPath(); g.arc(x, y, 0.95 * S, 0, 7); g.fill();
      g.fillStyle = '#17191a'; g.beginPath(); g.arc(x, y, 0.46 * S, 0, 7); g.fill();
      g.save();
      g.translate(...at(spot[0], spot[2] - Math.sign(spot[2]) * 1.5));
      g.rotate(-Math.PI / 2);
      g.fillStyle = silk; g.font = `600 ${size * S}px ${TEXT}`; g.textBaseline = 'middle';
      g.textAlign = spot[2] > 0 ? 'left' : 'right';
      g.fillText(p.label.replace(/_/g, ' ').slice(0, 6), 0, 0);
      g.restore();
    }
    for (const bit of body.bits ?? []) {
      if (bit.t !== 'term') continue;
      const inner = bit.x - Math.sign(bit.x) * 4.6;
      g.fillStyle = silk; g.font = `600 ${1.75 * S}px ${TEXT}`; g.textBaseline = 'middle'; g.textAlign = bit.x < 0 ? 'left' : 'right';
      for (const id of bit.pins) {
        const label = def?.pins.find(p => p.id === id)?.label ?? '';
        g.fillText(label, ...at(inner, pins[id][2]));
      }
    }

    // Find a place for the board name first, then scatter tiny surface-mount parts where there is still room
    let title: { x: number; z: number; rx: number; rz: number } | null = null;
    // Part outlines and the board name
    g.strokeStyle = silk; g.lineWidth = 0.18 * S;
    for (const c of chips) if ('w' in c && c.t !== 'coil') { const d = 'd' in c ? c.d : c.w; g.strokeRect(w / 2 + (c.x - c.w / 2 - 0.7) * S, h / 2 + (c.z - d / 2 - 0.7) * S, (c.w + 1.4) * S, (d + 1.4) * S); }
    if (body.silk) {
      // Look for clear board to print the name on, shrinking or turning it if space is tight
      type Box = [number, number, number, number];
      const taken: Box[] = (def?.pins ?? []).flatMap(p => {
        const [x, y, z] = pins[p.id], side = Math.sign(z) || 1, run = Math.min(6, p.label.length) * size * 0.62 + 2.6;
        return y > 5.5 ? [] : [[x - 1.3, Math.min(z + side * 1.3, z - side * run), x + 1.3, Math.max(z + side * 1.3, z - side * run)] as Box];
      });
      for (const b of body.bits ?? []) {
        const rx = 'w' in b ? b.w / 2 + 0.7 : 'r' in b && b.r ? b.r : b.t === 'usb' ? 5 : b.t === 'sd' ? 8 : b.t === 'btn' ? 3 : b.t === 'baro' ? 2.4 : b.t === 'term' ? 8.5 : 1.6;
        const rz = b.t === 'term' ? body.d / 2 : 'd' in b ? b.d / 2 + 0.7 : rx;
        taken.push([b.x - rx, b.z - rz, b.x + rx, b.z + rz]);
      }
      g.font = `600 100px ${DISPLAY}`;
      const ratio = g.measureText(body.silk).width / 100;
      let best = { x: 0, z: 0, f: 1.5, turn: false, cost: Infinity };
      for (let f = Math.min(3, body.d * 0.16); f >= 1.3 && best.cost > 0.01; f -= 0.2) for (const turn of [false, true]) {
        const a = (ratio * f) / 2 + 0.4, b = f / 2 + 0.2, rx = turn ? b : a, rz = turn ? a : b, mx = body.w / 2 - 1.2 - rx, mz = body.d / 2 - 1.2 - rz;
        if (mx < 0 || mz < 0) continue;
        for (let ix = -12; ix <= 12; ix++) for (let iz = -8; iz <= 8; iz++) {
          const x = (ix / 12) * mx, z = (iz / 8) * mz;
          let cost = 0;
          for (const t of taken) cost += Math.max(0, Math.min(x + rx, t[2]) - Math.max(x - rx, t[0])) * Math.max(0, Math.min(z + rz, t[3]) - Math.max(z - rz, t[1]));
          if (cost < best.cost - 1e-6 || (cost < best.cost + 1e-6 && best.f === f && best.turn === turn && Math.hypot(x, z - mz) < Math.hypot(best.x, best.z - mz))) best = { x, z, f, turn, cost };
        }
      }
      g.save(); g.translate(...at(best.x, best.z)); if (best.turn) g.rotate(-Math.PI / 2);
      g.font = `600 ${best.f * S}px ${DISPLAY}`; g.fillStyle = silk; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(body.silk, 0, 0); g.restore();
      const a = (ratio * best.f) / 2 + 1, b = best.f / 2 + 0.8;
      title = { x: best.x, z: best.z, rx: best.turn ? b : a, rz: best.turn ? a : b };
    }
    const busy = [...chips.map(c => ({ x: c.x, z: c.z, r: 'w' in c ? c.w * 0.7 : 5 })), ...(def?.pins ?? []).flatMap(p => { const [x, , z] = pins[p.id]; return [{ x, z, r: 2.6 }, { x, z: z - Math.sign(z) * 3.6, r: 1.8 }]; })];
    for (let i = 0, made = 0; i < 90 && made < Math.min(14, body.w / 4); i++) {
      const x = (r() - 0.5) * (body.w - 6), z = (r() - 0.5) * (body.d - 5);
      if (busy.some(b => Math.hypot(b.x - x, b.z - z) < b.r + 1.2)) continue;
      if (title && Math.abs(x - title.x) < title.rx + 0.9 && Math.abs(z - title.z) < title.rz + 0.9) continue;
      busy.push({ x, z, r: 1.6 }); made++;
      const flat = r() > 0.5, L = 1.7 * S, W = 0.85 * S, [cx, cy] = at(x, z);
      g.save(); g.translate(cx, cy); if (flat) g.rotate(Math.PI / 2);
      g.fillStyle = '#d5d8d6'; g.fillRect(-L / 2, -W / 2, L, W);
      g.fillStyle = r() > 0.45 ? '#23272a' : '#b08a5b'; g.fillRect(-L / 4, -W / 2, L / 2, W);
      g.restore();
    }

    g.strokeStyle = 'rgba(247,250,248,.3)'; g.lineWidth = 0.14 * S; g.strokeRect(0.6 * S, 0.6 * S, w - 1.2 * S, h - 1.2 * S);
  });
}

/** Printed wrap for batteries and cases. */
export function labelTexture(key: string, wMm: number, dMm: number, base: string, title: string, sub: string, ink = '#ffffff', band?: string) {
  return make(`label:${key}`, wMm * 14, dMm * 14, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 900, 'rgba(255,255,255,.05)', 'rgba(0,0,0,.05)', wMm);
    if (band) { g.fillStyle = band; g.fillRect(0, h * 0.74, w, h * 0.12); }
    g.fillStyle = ink; g.textBaseline = 'middle'; g.textAlign = 'left';
    let size = h * 0.34;
    g.font = `600 ${size}px ${DISPLAY}`;
    const tw = g.measureText(title).width;
    if (tw > w * 0.84) size *= (w * 0.84) / tw;
    g.font = `600 ${size}px ${DISPLAY}`;
    g.fillText(title, w * 0.08, sub ? h * 0.38 : h * 0.5);
    g.globalAlpha = 0.76; g.font = `500 ${h * 0.15}px ${TEXT}`;
    g.fillText(sub, w * 0.08, h * 0.64);
    g.globalAlpha = 1;
  });
}

/** The maker's print on top of a chip. */
export const markTexture = (text: string) => make(`mark:${text}`, 256, 128, (g, w, h) => {
  g.fillStyle = 'rgba(214,220,222,.72)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 54; g.font = `500 ${size}px ${TEXT}`; size *= Math.min(1, (w * 0.94) / g.measureText(text).width);
  g.font = `500 ${size}px ${TEXT}`; g.fillText(text, w / 2, h / 2);
});

export const lcdTexture = (text: string, unit: string) => make(`lcd:${text}${unit}`, 256, 128, (g, w, h) => {
  g.fillStyle = '#b9c6b4'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1c2620'; g.textBaseline = 'middle'; g.textAlign = 'right';
  g.font = `400 66px "B612 Mono", monospace`; g.fillText(text, w * 0.78, h * 0.54);
  g.font = `600 28px ${TEXT}`; g.textAlign = 'left'; g.fillText(unit, w * 0.81, h * 0.66);
});

/** Soft moving dashes laid over a wire to show which way current runs. */
export const pulseTexture = () => {
  const hit = cache.get('pulse');
  if (hit) return hit;
  return make('pulse', 128, 4, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.55, 'rgba(255,255,255,0)');
    grad.addColorStop(0.8, 'rgba(255,255,255,.95)'); grad.addColorStop(0.92, 'rgba(255,255,255,.95)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  }, t => { t.wrapS = THREE.RepeatWrapping; });
};

export const grassTexture = (night: boolean) => make(`grass${night}`, 1024, 1024, (g, w, h) => {
  g.fillStyle = night ? '#1e3328' : '#7fa256'; g.fillRect(0, 0, w, h);
  const r = seeded(5);
  for (let i = 0; i < 42000; i++) {
    const v = r();
    g.strokeStyle = night
      ? (v > 0.5 ? 'rgba(120,170,130,.07)' : 'rgba(0,0,0,.16)')
      : (v > 0.66 ? 'rgba(214,226,140,.16)' : v > 0.33 ? 'rgba(60,96,38,.17)' : 'rgba(160,190,96,.18)');
    g.lineWidth = 0.8 + r();
    const x = r() * w, y = r() * h, a = -Math.PI / 2 + (r() - 0.5) * 1.6, l = 3 + r() * 9;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
}, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });

export const puffTexture = () => make('puff', 128, 128, (g, w, h) => {
  const r = seeded(9);
  for (let i = 0; i < 26; i++) {
    const a = r() * 7, d = r() * 26, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d, s = 16 + r() * 18;
    const grad = g.createRadialGradient(x, y, 0, x, y, s);
    grad.addColorStop(0, 'rgba(255,255,255,.22)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  }
});

export const shadowTexture = () => make('shadow', 128, 128, (g, w, h) => {
  const grad = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
  grad.addColorStop(0, 'rgba(8,22,16,.5)'); grad.addColorStop(0.5, 'rgba(8,22,16,.2)'); grad.addColorStop(1, 'rgba(8,22,16,0)');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
});

export const flagTexture = () => make('flag', 512, 96, (g, w, h) => {
  g.fillStyle = '#d3301f'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 40px ${DISPLAY}`; g.fillText('Remove before flight', w / 2, h / 2 + 2);
});
