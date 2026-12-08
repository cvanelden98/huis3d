// Weer & zon: lucht, zonlicht + schaduw, wolken, regen, sneeuw, hagel, mist, onweer, sterren.
import * as THREE from 'three';
import { pointInPoly } from './geometry.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const CONDITIONS = {
  'sunny': ['Zonnig', 'mdi:weather-sunny', '☀️'],
  'clear-night': ['Helder', 'mdi:weather-night', '🌙'],
  'partlycloudy': ['Half bewolkt', 'mdi:weather-partly-cloudy', '⛅'],
  'cloudy': ['Bewolkt', 'mdi:weather-cloudy', '☁️'],
  'rainy': ['Regen', 'mdi:weather-rainy', '🌧️'],
  'pouring': ['Stortregen', 'mdi:weather-pouring', '🌧️'],
  'snowy': ['Sneeuw', 'mdi:weather-snowy', '🌨️'],
  'snowy-rainy': ['Natte sneeuw', 'mdi:weather-snowy-rainy', '🌨️'],
  'hail': ['Hagel', 'mdi:weather-hail', '🌨️'],
  'fog': ['Mist', 'mdi:weather-fog', '🌫️'],
  'lightning': ['Onweer', 'mdi:weather-lightning', '🌩️'],
  'lightning-rainy': ['Onweer met regen', 'mdi:weather-lightning-rainy', '⛈️'],
  'windy': ['Winderig', 'mdi:weather-windy', '💨'],
  'windy-variant': ['Winderig', 'mdi:weather-windy-variant', '💨'],
  'exceptional': ['Uitzonderlijk', 'mdi:alert-circle-outline', '⚠️'],
};

export class WeatherFX {
  constructor(scene, opts) {
    this.scene = scene;
    this.north = (opts.north || 0) * Math.PI / 180;
    this.plot = opts.plot;              // perceelpolygoon (plattegrond)
    this.footprint = opts.footprint;    // rechthoeken van het huis: geen regen binnen
    this.center = opts.center;          // Three-vector midden perceel
    const b = opts.plotBox;
    this.box = b;

    this.hemi = new THREE.HemisphereLight(0xdde8ff, 0x5a5040, 0.6);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    const r = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.75 + 4;
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = 120;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun); scene.add(this.sun.target);
    this.sun.target.position.copy(this.center);

    this.sky = new THREE.Color();
    scene.background = this.sky;

    this._stars();
    this._clouds();
    this._precip();

    this.state = { cond: 'sunny', elev: 40, azi: 180, cloud: 0, wind: 0, bearing: 0, temp: 10 };
    this.flash = 0; this.nextFlash = 3;
    this.surfaces = []; // materialen die nat/besneeuwd kunnen worden
  }

  // azimut (graden vanaf noord, met de klok mee) -> richting in Three
  dir(azDeg) {
    const a = this.north + azDeg * Math.PI / 180;
    return new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));
  }

  _stars() {
    const n = 600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), v = Math.random() * 0.9 + 0.1;
      const th = u * Math.PI * 2, ph = Math.acos(v);
      pos.set([Math.sin(ph) * Math.cos(th) * 150, Math.cos(ph) * 150, Math.sin(ph) * Math.sin(th) * 150], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.position.copy(this.center);
    this.scene.add(this.stars);
  }

  _clouds() {
    this.cloudGroup = new THREE.Group();
    this.cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false });
    const geo = new THREE.IcosahedronGeometry(1, 2);
    this.clouds = [];
    for (let i = 0; i < 12; i++) {
      const c = new THREE.Group();
      const n = 5 + Math.floor(Math.random() * 4);
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(geo, this.cloudMat);
        const s = 1.2 + Math.random() * 1.6;
        m.scale.set(s * 1.4, s * 0.8, s);
        m.position.set((k - n / 2) * 1.5 + Math.random(), Math.random() * 0.8, Math.random() * 2 - 1);
        c.add(m);
      }
      const ang = Math.random() * Math.PI * 2, rad = 16 + Math.random() * 16;
      c.position.set(this.center.x + Math.cos(ang) * rad, 14 + Math.random() * 6, this.center.z + Math.sin(ang) * rad);
      c.userData.phase = Math.random();
      this.cloudGroup.add(c); this.clouds.push(c);
    }
    this.scene.add(this.cloudGroup);
  }

  _precip() {
    const N = 3000;
    this.N = N;
    this.drops = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry();
    this.rainPos = new Float32Array(N * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaec6dc, transparent: true, opacity: 0.55 }));
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);

    const sg = new THREE.BufferGeometry();
    this.snowPos = new Float32Array(N * 3);
    sg.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.09, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
    for (let i = 0; i < N; i++) this._spawn(i, true);
  }

  _spawn(i, anyHeight) {
    const b = this.box;
    for (let t = 0; t < 20; t++) {
      const x = b.x0 + Math.random() * (b.x1 - b.x0), y = b.y0 + Math.random() * (b.y1 - b.y0);
      if (!pointInPoly([x, y], this.plot)) continue;
      if (this.footprint.some(r => x > r[0] && x < r[2] && y > r[1] && y < r[3])) continue;
      this.drops[i * 3] = x; this.drops[i * 3 + 1] = y;
      this.drops[i * 3 + 2] = anyHeight ? Math.random() * 14 : 12 + Math.random() * 3;
      return;
    }
    this.drops[i * 3 + 2] = -100;
  }

  setSurfaces(list) { this.surfaces = list.map(m => ({ m, color: m.color.clone(), rough: m.roughness })); }

  set(s) { Object.assign(this.state, s); this._apply(); }

  _apply() {
    const s = this.state;
    const cond = s.cond;
    const cloudByCond = { sunny: 0.05, 'clear-night': 0.05, partlycloudy: 0.45, cloudy: 0.9, rainy: 0.95, pouring: 1, snowy: 0.95, 'snowy-rainy': 1, hail: 1, fog: 0.8, lightning: 0.9, 'lightning-rainy': 1, windy: 0.4, 'windy-variant': 0.6 };
    let cloud = s.cloud != null && !isNaN(s.cloud) ? s.cloud / 100 : (cloudByCond[cond] ?? 0.3);
    cloud = Math.max(cloud, (cloudByCond[cond] ?? 0) * 0.8);
    this.cloud = cloud;
    const e = s.elev;
    const day = smooth(-8, 12, e);
    this.day = day;

    // zon
    const d = this.dir(s.azi);
    const el = Math.max(e, 2) * Math.PI / 180;
    const sunDir = new THREE.Vector3(d.x * Math.cos(el), Math.sin(el), d.z * Math.cos(el));
    this.sun.position.copy(this.center).addScaledVector(sunDir, 50);
    this.sun.intensity = 3.2 * smooth(-1, 10, e) * (1 - 0.8 * cloud);
    this.sun.color.setHSL(0.09, smooth(25, 0, e) * 0.8, 0.5 + 0.5 * smooth(0, 30, e));
    this.sun.castShadow = this.sun.intensity > 0.05;

    // hemel
    const night = new THREE.Color(0x0b1226), dusk = new THREE.Color(0xd99a7a), clear = new THREE.Color(0x8fbbe4), grey = new THREE.Color(0x9aa3ad);
    const dayCol = clear.clone().lerp(grey, cloud);
    const duskAmt = smooth(8, 1, e) * smooth(-6, 0, e) * (1 - cloud * 0.7) * 0.6;
    this.baseSky = night.clone().lerp(dayCol, day).lerp(dusk, duskAmt);
    this.sky.copy(this.baseSky);
    this.hemi.intensity = 0.4 + 0.75 * day * (1 - 0.25 * cloud);
    this.hemi.color.copy(new THREE.Color(0x4a5a8c).lerp(new THREE.Color(0xdfe9ff), day));
    this.hemi.groundColor.copy(new THREE.Color(0x1c2230).lerp(new THREE.Color(0x6b6150), day));
    this.stars.material.opacity = (1 - day) * (1 - cloud) * 0.9;

    // wolken
    const n = Math.round(cloud * this.clouds.length);
    const cc = new THREE.Color(0xffffff).lerp(new THREE.Color(0x6d737c), ['rainy', 'pouring', 'lightning', 'lightning-rainy', 'hail'].includes(cond) ? 0.7 : cloud * 0.3);
    cc.multiplyScalar(0.25 + 0.75 * day);
    this.cloudMat.color.copy(cc);
    this.clouds.forEach((c, i) => { c.visible = i < n; });

    // neerslag
    const rainAmt = { rainy: 900, pouring: 2600, 'lightning-rainy': 1800, 'snowy-rainy': 700 }[cond] || 0;
    const snowAmt = { snowy: 1800, 'snowy-rainy': 700, hail: 900 }[cond] || 0;
    this.rainN = rainAmt; this.snowN = snowAmt;
    this.rain.visible = rainAmt > 0; this.snow.visible = snowAmt > 0;
    this.snow.material.size = cond === 'hail' ? 0.06 : 0.09;
    this.rain.geometry.setDrawRange(0, rainAmt * 2);
    this.snow.geometry.setDrawRange(0, snowAmt);

    // mist
    if (cond === 'fog') this.scene.fog = new THREE.Fog(this.baseSky.clone().lerp(new THREE.Color(0xcfd3d6), day * 0.6), 12, 45);
    else this.scene.fog = null;

    // wind
    const wd = this.dir((s.bearing || 0) + 180);
    const w = clamp((s.wind || 0) / 3.6, 0, 25); // km/u -> m/s
    this.windVec = new THREE.Vector3(wd.x * w, 0, wd.z * w);

    // nat / sneeuw op oppervlakken
    const wet = rainAmt > 0 ? 1 : 0;
    const snowCover = (cond === 'snowy' || (cond === 'snowy-rainy' && s.temp <= 0)) && s.temp <= 1 ? 1 : 0;
    for (const o of this.surfaces) {
      o.m.color.copy(o.color).multiplyScalar(1 - 0.25 * wet).lerp(new THREE.Color(0xf4f6f8), 0.8 * snowCover);
      o.m.roughness = wet ? Math.min(o.rough, 0.35) : o.rough;
    }
    this.lightning = cond === 'lightning' || cond === 'lightning-rainy';
  }

  update(dt, camera) {
    // wolken drijven mee met de wind
    const wv = this.windVec || new THREE.Vector3();
    const drift = wv.clone().multiplyScalar(0.15).add(new THREE.Vector3(0.25, 0, 0));
    for (const c of this.clouds) {
      if (!c.visible) continue;
      c.position.addScaledVector(drift, dt);
      const dx = c.position.x - this.center.x, dz = c.position.z - this.center.z;
      const rr = Math.hypot(dx, dz);
      if (rr > 36) c.position.set(this.center.x - dx * 0.9, c.position.y, this.center.z - dz * 0.9);
    }
    // regen
    if (this.rainN > 0) {
      const fall = 9 * dt;
      for (let i = 0; i < this.rainN; i++) {
        const k = i * 3;
        this.drops[k] += wv.x * dt * 0.6; this.drops[k + 1] += -wv.z * dt * 0.6;
        this.drops[k + 2] -= fall;
        if (this.drops[k + 2] < 0) this._spawn(i, false);
        const x = this.drops[k], y = this.drops[k + 1], z = this.drops[k + 2];
        const o = i * 6;
        this.rainPos[o] = x; this.rainPos[o + 1] = z; this.rainPos[o + 2] = -y;
        this.rainPos[o + 3] = x - wv.x * 0.03; this.rainPos[o + 4] = z + 0.35; this.rainPos[o + 5] = -y + wv.z * 0.03;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.snowN > 0) {
      const hail = this.state.cond === 'hail';
      const fall = (hail ? 7 : 0.9) * dt;
      const t = performance.now() / 1000;
      for (let i = 0; i < this.snowN; i++) {
        const k = i * 3;
        this.drops[k] += (wv.x * 0.3 + Math.sin(t + i) * (hail ? 0 : 0.3)) * dt;
        this.drops[k + 1] += (-wv.z * 0.3 + Math.cos(t * 0.7 + i) * (hail ? 0 : 0.3)) * dt;
        this.drops[k + 2] -= fall;
        if (this.drops[k + 2] < 0) this._spawn(i, false);
        this.snowPos[k] = this.drops[k]; this.snowPos[k + 1] = this.drops[k + 2]; this.snowPos[k + 2] = -this.drops[k + 1];
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
    // onweer
    if (this.lightning) {
      this.nextFlash -= dt;
      if (this.nextFlash < 0) { this.flash = 1; this.nextFlash = 3 + Math.random() * 7; }
    }
    if (this.flash > 0) {
      const f = this.flash > 0.7 || (this.flash > 0.35 && this.flash < 0.5) ? 1 : 0;
      this.sky.copy(this.baseSky).lerp(new THREE.Color(0xe8ecff), f * 0.8);
      this.hemi.intensity = 0.4 + 0.75 * this.day + f * 2.5;
      this.flash -= dt * 2.5;
      if (this.flash <= 0) this._apply();
    }
  }
}
