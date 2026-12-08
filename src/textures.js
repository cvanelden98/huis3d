// Procedurele texturen, zodat het model er zonder eigen bestanden al goed uitziet.
// Elke textuur heeft een 'wereldmaat' [breedte, hoogte] in meters.
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function noise(ctx, w, h, amount, r) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return '#' + c.getHexString();
}

const makers = {
  baksteen() {
    // 4 stenen van 22 cm breed, 8 lagen van 7,5 cm
    const [c, x] = canvas(512, 384); const r = rng(7);
    x.fillStyle = '#cfc6b8'; x.fillRect(0, 0, 512, 384);
    const bw = 128, bh = 48, j = 6;
    for (let row = 0; row < 8; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < 5; col++) {
        const base = ['#9c4a33', '#a5543a', '#8e4230', '#b0603f', '#94482f'][Math.floor(r() * 5)];
        x.fillStyle = shade(base, 0.9 + r() * 0.2);
        x.fillRect(col * bw + off + j / 2, row * bh + j / 2, bw - j, bh - j);
      }
    }
    noise(x, 512, 384, 22, r);
    return { c, size: [0.88, 0.6] };
  },
  dakpannen() {
    const [c, x] = canvas(512, 512); const r = rng(3);
    x.fillStyle = '#5a2e22'; x.fillRect(0, 0, 512, 512);
    const tw = 128, th = 128;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const g = x.createLinearGradient(col * tw, 0, col * tw + tw, 0);
        const b = shade('#9a4b34', 0.85 + r() * 0.25);
        g.addColorStop(0, shade(b, 0.7)); g.addColorStop(0.35, b); g.addColorStop(0.7, shade(b, 1.1)); g.addColorStop(1, shade(b, 0.6));
        x.fillStyle = g;
        x.beginPath();
        x.moveTo(col * tw + 3, row * th);
        x.lineTo(col * tw + tw - 3, row * th);
        x.lineTo(col * tw + tw - 3, row * th + th - 14);
        x.quadraticCurveTo(col * tw + tw / 2, row * th + th + 4, col * tw + 3, row * th + th - 14);
        x.closePath(); x.fill();
      }
    }
    noise(x, 512, 512, 18, r);
    return { c, size: [1.0, 1.0] };
  },
  parket() {
    const [c, x] = canvas(512, 512); const r = rng(11);
    const pw = 64; // 8 planken op 1,12 m
    for (let col = 0; col < 8; col++) {
      let y = -r() * 300;
      while (y < 512) {
        const len = 180 + r() * 260;
        const base = shade('#b98a5c', 0.82 + r() * 0.3);
        x.fillStyle = base; x.fillRect(col * pw, y, pw, len);
        x.strokeStyle = 'rgba(60,35,15,0.10)';
        for (let k = 0; k < 6; k++) {
          x.beginPath(); const gx = col * pw + 6 + r() * (pw - 12);
          x.moveTo(gx, y); x.bezierCurveTo(gx + 4, y + len / 3, gx - 4, y + 2 * len / 3, gx, y + len); x.stroke();
        }
        x.fillStyle = 'rgba(40,25,10,0.55)'; x.fillRect(col * pw, y, pw, 2);
        y += len;
      }
      x.fillStyle = 'rgba(40,25,10,0.45)'; x.fillRect(col * pw, 0, 2, 512);
    }
    noise(x, 512, 512, 10, r);
    return { c, size: [1.12, 1.12] };
  },
  planken() {
    const [c, x] = canvas(512, 512); const r = rng(5);
    const pw = 85;
    for (let col = 0; col < 6; col++) {
      x.fillStyle = shade('#c9a57c', 0.85 + r() * 0.25); x.fillRect(col * pw, 0, pw, 512);
      x.fillStyle = 'rgba(50,30,10,0.5)'; x.fillRect(col * pw, 0, 2, 512);
    }
    noise(x, 512, 512, 14, r);
    return { c, size: [1.2, 1.2] };
  },
  tegelvloer() {
    const [c, x] = canvas(512, 512); const r = rng(9);
    x.fillStyle = '#9a9a96'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      x.fillStyle = shade('#e4e1dc', 0.94 + r() * 0.08); x.fillRect(i * 256 + 3, k * 256 + 3, 250, 250);
    }
    noise(x, 512, 512, 8, r);
    return { c, size: [0.6, 0.6] };
  },
  tegels() {
    // buitenbestrating 30x30 grijs
    const [c, x] = canvas(512, 512); const r = rng(13);
    x.fillStyle = '#6d6b66'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
      x.fillStyle = shade('#a7a49d', 0.88 + r() * 0.18); x.fillRect(i * 128 + 3, k * 128 + 3, 122, 122);
    }
    noise(x, 512, 512, 26, r);
    return { c, size: [1.2, 1.2] };
  },
  beton() {
    const [c, x] = canvas(256, 256); const r = rng(17);
    x.fillStyle = '#a3a19c'; x.fillRect(0, 0, 256, 256);
    noise(x, 256, 256, 30, r);
    return { c, size: [2, 2] };
  },
  stuc() {
    const [c, x] = canvas(256, 256); const r = rng(19);
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 256, 256);
    noise(x, 256, 256, 10, r);
    return { c, size: [2, 2] };
  },
};

const cache = {};
export function proceduralTexture(name) {
  if (!makers[name]) return null;
  if (!cache[name]) {
    const { c, size } = makers[name]();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    cache[name] = { t, size };
  }
  return cache[name];
}

export function isProcedural(name) { return !!makers[name]; }
