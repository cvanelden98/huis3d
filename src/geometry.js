// Geometrie-hulpjes: plattegrondcoördinaten (x, y, z) -> Three.js (x, z, -y)
import * as THREE from 'three';

export const P = (x, y, z = 0) => new THREE.Vector3(x, z, -y);

export function pointInPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

export function polyCentroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    a += f; cx += (poly[j][0] + poly[i][0]) * f; cy += (poly[j][1] + poly[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) return [poly[0][0], poly[0][1]];
  return [cx / (3 * a), cy / (3 * a)];
}

export function bbox(points) {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of points) {
    b.x0 = Math.min(b.x0, p[0]); b.y0 = Math.min(b.y0, p[1]);
    b.x1 = Math.max(b.x1, p[0]); b.y1 = Math.max(b.y1, p[1]);
  }
  return b;
}

// Een vlak polygoon (plattegrond) als dunne plaat; bovenkant op hoogte z.
export function floorGeometry(points, holes, thickness) {
  const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], p[1])));
  for (const h of holes || []) shape.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  // shape (x,y) ligt in XY, extrusie langs +Z. Draai zodat Z omhoog wijst en y -> -Z.
  g.rotateX(-Math.PI / 2);
  g.translate(0, -thickness, 0);
  return g;
}

// Zet de triangles van een ExtrudeGeometry om in 3 groepen: 0 = achterkant (-Z),
// 1 = voorkant (+Z), 2 = randen. Zo kan elke zijde van een wand een eigen materiaal krijgen.
function splitSides(geo) {
  const src = geo.attributes;
  const order = [[], [], []];
  for (const g of geo.groups) {
    for (let i = g.start; i < g.start + g.count; i += 3) {
      let m = 2;
      if (g.materialIndex === 0) m = src.normal.getZ(i) > 0 ? 1 : 0;
      order[m].push(i);
    }
  }
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'uv'];
  const arrays = {};
  const total = order[0].length + order[1].length + order[2].length;
  for (const n of names) arrays[n] = new Float32Array(total * 3 * src[n].itemSize);
  let t = 0;
  for (let m = 0; m < 3; m++) {
    out.addGroup(t * 3, order[m].length * 3, m);
    for (const start of order[m]) {
      for (let k = 0; k < 3; k++) {
        const vi = start + k;
        for (const n of names) {
          const s = src[n].itemSize;
          for (let c = 0; c < s; c++) arrays[n][(t * 3 + k) * s + c] = src[n].array[vi * s + c];
        }
      }
      t++;
    }
  }
  for (const n of names) out.setAttribute(n, new THREE.BufferAttribute(arrays[n], src[n].itemSize));
  geo.dispose();
  return out;
}

// Wand-aanzicht als Shape in (s, z): s langs de wand, z omhoog. Deuren worden als
// uitsparing in de onderrand gemaakt, ramen als gaten.
export function wallGeometry(len, height, profile, openings, thickness) {
  const pts = profile ? profile.map(p => [p[0], p[1]]) : [[0, 0], [len, 0], [len, height], [0, height]];
  const doors = openings.filter(o => !(o.borst > 0.001)).sort((a, b) => a.op - b.op);
  const wins = openings.filter(o => o.borst > 0.001);
  const outline = [[pts[0][0], 0]];
  for (const d of doors) {
    outline.push([d.op, 0], [d.op, d.hoogte], [d.op + d.breedte, d.hoogte], [d.op + d.breedte, 0]);
  }
  outline.push(...pts.slice(1));
  const clean = [];
  for (const p of outline) {
    const l = clean[clean.length - 1];
    if (!l || Math.abs(l[0] - p[0]) > 1e-4 || Math.abs(l[1] - p[1]) > 1e-4) clean.push(p);
  }
  const shape = new THREE.Shape(clean.map(p => new THREE.Vector2(p[0], p[1])));
  for (const w of wins) {
    shape.holes.push(new THREE.Path([
      new THREE.Vector2(w.op, w.borst), new THREE.Vector2(w.op + w.breedte, w.borst),
      new THREE.Vector2(w.op + w.breedte, w.borst + w.hoogte), new THREE.Vector2(w.op, w.borst + w.hoogte),
    ]));
  }
  let g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  g.translate(0, 0, -thickness / 2);
  g = splitSides(g);
  g.computeBoundingSphere();
  return g;
}

// Matrix die lokaal (s, z, n) op de wand plaatst: X langs de wand, Y omhoog, Z naar rechts.
export function wallMatrix(van, naar, z) {
  const dx = naar[0] - van[0], dy = naar[1] - van[1];
  const l = Math.hypot(dx, dy);
  const X = new THREE.Vector3(dx / l, 0, -dy / l);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3().crossVectors(X, Y);
  const m = new THREE.Matrix4().makeBasis(X, Y, Z);
  m.setPosition(P(van[0], van[1], z));
  return { m, len: l, n2: [dy / l, -dx / l] }; // n2 = normaal (rechts) in plattegrond
}

// Een schuin of plat 'vlak' met dikte, uit 4 punten (Three-coördinaten). Bovenkant wijst omhoog.
export function slabGeometry(pts, thickness) {
  const [a, b, , d] = pts;
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
  if (n.y < 0) n.negate();
  const inner = pts.map(p => p.clone().addScaledVector(n, -thickness));
  const e1 = new THREE.Vector3().subVectors(b, a).normalize();
  const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
  const pos = [], nor = [], uv = [];
  const center = new THREE.Vector3();
  pts.concat(inner).forEach(p => center.add(p)); center.multiplyScalar(1 / 8);
  function quad(q, out) {
    const fn = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[2], q[0])).normalize();
    if (fn.dot(out) < 0) q = [q[0], q[3], q[2], q[1]];
    const fn2 = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[2], q[0])).normalize();
    for (const idx of [0, 1, 2, 0, 2, 3]) {
      const p = q[idx];
      pos.push(p.x, p.y, p.z); nor.push(fn2.x, fn2.y, fn2.z);
      const r = new THREE.Vector3().subVectors(p, a);
      uv.push(r.dot(e1), r.dot(e2));
    }
  }
  quad(pts, n);
  quad(inner, n.clone().negate());
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const q = [pts[i], pts[j], inner[j], inner[i]];
    const mid = new THREE.Vector3().add(q[0]).add(q[1]).add(q[2]).add(q[3]).multiplyScalar(0.25);
    quad(q, mid.sub(center));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.addGroup(0, 6, 0); g.addGroup(6, 30, 1);
  return { g, n };
}

export function kelvinToColor(k) {
  const t = k / 100;
  let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  const c = v => Math.max(0, Math.min(255, v)) / 255;
  return new THREE.Color().setRGB(c(r), c(g), c(b), THREE.SRGBColorSpace);
}
