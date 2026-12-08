// Huis3D – 3D-woningkaart voor Home Assistant
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import * as yaml from 'js-yaml';
import { P, pointInPoly, polyCentroid, bbox, floorGeometry, wallGeometry, wallMatrix, slabGeometry, kelvinToColor } from './geometry.js';
import { proceduralTexture } from './textures.js';
import { WeatherFX, CONDITIONS } from './weather.js';
import { Editor, EDITOR_CSS } from './editor.js';

const VERSION = '0.2.0';
const TOGGLE_DOMAINS = ['light', 'switch', 'fan', 'input_boolean', 'automation', 'siren', 'humidifier'];
const DOMAIN_ICON = {
  light: ['mdi:lightbulb', '💡'], switch: ['mdi:toggle-switch-variant', '⏻'], climate: ['mdi:air-conditioner', '❄️'],
  media_player: ['mdi:speaker', '🔈'], binary_sensor: ['mdi:checkbox-blank-circle-outline', '◉'], sensor: ['mdi:eye', '•'],
  camera: ['mdi:cctv', '📷'], fan: ['mdi:fan', '🌀'], cover: ['mdi:window-shutter', '▤'], lock: ['mdi:lock', '🔒'],
};
const FIXTURE_STRENGTH = { hang: 7, plafond: 7, staand: 4, tafel: 2, wand: 3, spot: 25 };

const CSS = `
:host { display:block; }
ha-card, .card { position:relative; overflow:hidden; border-radius:var(--ha-card-border-radius,12px); }
.wrap { position:relative; width:100%; background:#0b1226; touch-action:none; user-select:none; -webkit-user-select:none; }
.wrap canvas { display:block; }
.labels { position:absolute; inset:0; pointer-events:none; z-index:1; }
.bar { position:absolute; top:10px; left:10px; display:flex; flex-direction:column; gap:6px; z-index:3; }
.grp { display:flex; flex-direction:column; background:rgba(20,22,28,.62); backdrop-filter:blur(6px); border-radius:12px; padding:4px; gap:2px; }
.grp.row { flex-direction:row; }
.btn { border:0; background:transparent; color:#e9ecf1; font:500 12px/1 system-ui,Roboto,sans-serif; padding:8px 10px; border-radius:9px; cursor:pointer; text-align:left; white-space:nowrap; display:flex; gap:6px; align-items:center; }
.btn:hover { background:rgba(255,255,255,.08); }
.btn.on { background:var(--primary-color,#03a9f4); color:#fff; }
.btn ha-icon { --mdc-icon-size:18px; }
.hud { position:absolute; top:10px; right:10px; z-index:3; background:rgba(20,22,28,.62); backdrop-filter:blur(6px); color:#eef1f5; border-radius:12px; padding:8px 12px; font:500 13px/1.25 system-ui,Roboto,sans-serif; display:flex; align-items:center; gap:10px; cursor:pointer; }
.hud .t { font-size:20px; font-weight:600; }
.hud .s { opacity:.75; font-size:11px; }
.hud ha-icon { --mdc-icon-size:30px; }
.hud .emo { font-size:26px; }
.chip { pointer-events:auto; cursor:pointer; display:flex; align-items:center; gap:4px; background:rgba(25,27,33,.72); color:#fff; border-radius:16px; padding:4px; font:600 11px/1 system-ui,Roboto,sans-serif; box-shadow:0 2px 6px rgba(0,0,0,.35); border:1.5px solid rgba(255,255,255,.25); transition:transform .12s, background .2s; touch-action:none; }
.chip .i { width:22px; height:22px; display:flex; align-items:center; justify-content:center; font-size:14px; }
.chip ha-icon, .chip ha-state-icon { --mdc-icon-size:18px; }
.chip .v { padding-right:5px; }
.chip.on { background:#ffc23d; color:#2a1d00; border-color:#fff3c4; }
.chip.unav { opacity:.45; }
.chip.press { transform:scale(.88); }
.roomlbl { font:600 11px system-ui,Roboto,sans-serif; color:#fff; background:rgba(0,0,0,.45); padding:3px 7px; border-radius:8px; pointer-events:none; }
.popup-bg { position:absolute; inset:0; background:rgba(0,0,0,.35); z-index:5; display:flex; align-items:center; justify-content:center; }
.popup { background:var(--card-background-color,#1c1d22); color:var(--primary-text-color,#eee); border-radius:16px; width:min(560px,92%); max-height:82%; overflow:auto; box-shadow:0 10px 40px rgba(0,0,0,.5); padding:14px; font-family:system-ui,Roboto,sans-serif; }
.popup h2 { margin:2px 4px 12px; font-size:18px; display:flex; justify-content:space-between; align-items:center; }
.popup .x { cursor:pointer; border:0; background:transparent; color:inherit; font-size:22px; }
.popup .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:8px; }
.popup .row { display:flex; justify-content:space-between; align-items:center; padding:10px 12px; background:rgba(127,127,127,.12); border-radius:10px; cursor:pointer; gap:8px; font-size:13px; }
.popup .row .st { opacity:.8; white-space:nowrap; }
.popup .acts { display:flex; gap:8px; margin:0 4px 12px; }
.popup .acts button { border:0; border-radius:9px; padding:8px 12px; cursor:pointer; background:rgba(127,127,127,.2); color:inherit; font:500 12px system-ui; }
.popup .empty { opacity:.6; padding:8px 4px; font-size:13px; }
.err { color:#fff; padding:20px; font-family:system-ui; }
` + EDITOR_CSS;

class Huis3DCard extends HTMLElement {
  setConfig(config) {
    this._config = { config: '/local/huis3d/huis.yaml', hoogte: '75vh', opslaan: 'notify.huis3d_model', ...config };
    if (this._built) return;
  }

  getCardSize() { return 12; }
  static getStubConfig() { return { config: '/local/huis3d/huis.yaml' }; }

  set hass(h) {
    this._hass = h;
    if (!this._started) { this._started = true; this._init(); }
    else if (this._built) this._updateStates();
    if (this._popup) this._popup.update?.();
  }
  get hass() { return this._hass; }

  connectedCallback() {
    this._connected = true;
    if (this._built) this._startLoop();
  }
  disconnectedCallback() {
    this._connected = false;
    cancelAnimationFrame(this._raf);
  }

  // ───────────────────────────────── init ─────────────────────────────────
  async _init() {
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><ha-card class="card"><div class="wrap"><div class="labels"></div></div></ha-card>`;
    this._wrap = root.querySelector('.wrap');
    this._wrap.style.height = this._config.hoogte;
    try {
      this._model = await this._loadModel();
      this._build();
      this._built = true;
      this._updateStates(true);
      this._setView(this._model.instellingen?.start || 'alles', true);
      if (this._connected !== false) this._startLoop();
    } catch (e) {
      console.error('[huis3d]', e);
      this._wrap.innerHTML = `<div class="err">Huis3D: kon het model niet laden.<br><small>${e.message}</small></div>`;
    }
  }

  async _loadModel() {
    if (this._config.model) return typeof this._config.model === 'string' ? yaml.load(this._config.model) : this._config.model;
    const url = this._config.config + (this._config.config.includes('?') ? '&' : '?') + 't=' + Date.now();
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${this._config.config}: HTTP ${r.status}`);
    let text = await r.text();
    // Bestanden die via een notify-bestand worden weggeschreven bevatten een kopregel en
    // eerdere versies: gebruik alleen het deel na de laatste startmarkering.
    const markers = [...text.matchAll(/^#huis3d-begin[ \t]*$/gm)];
    if (markers.length) { const m = markers[markers.length - 1]; text = text.slice(m.index + m[0].length); }
    return yaml.load(text);
  }

  // ───────────────────────────── materialen ─────────────────────────────
  _mat(name) {
    if (this._mats[name]) return this._mats[name];
    const def = this._model.materialen?.[name] || (name.startsWith('#') ? { kleur: name } : {});
    const opts = {
      color: new THREE.Color(def.kleur || (def.textuur ? '#ffffff' : '#dddddd')),
      roughness: def.ruwheid ?? 0.85, metalness: def.metaal ?? 0,
    };
    if (def.doorzichtig != null && def.doorzichtig < 1) { opts.transparent = true; opts.opacity = def.doorzichtig; opts.depthWrite = def.doorzichtig > 0.6; }
    const m = new THREE.MeshStandardMaterial(opts);
    if (def.textuur) {
      const pt = proceduralTexture(def.textuur);
      const schaal = def.schaal ?? 1;
      if (pt) {
        const t = pt.t.clone(); t.needsUpdate = true;
        t.repeat.set(1 / (pt.size[0] * schaal), 1 / (pt.size[1] * schaal));
        m.map = t;
      } else {
        const base = this._model.instellingen?.texturen || '/local/huis3d/textures/';
        const t = new THREE.TextureLoader().load(base + def.textuur);
        t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
        t.repeat.set(1 / schaal, 1 / schaal);
        m.map = t;
      }
    }
    m.name = name;
    this._mats[name] = m;
    return m;
  }

  // Kopie van een materiaal met snijvlak (voor verlaagbare wanden) en donkere 'kap' op de snede.
  _cutMat(name, plane) {
    const m = this._mat(name).clone();
    m.clippingPlanes = [plane];
    m.clipShadows = true;
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>',
        '#include <dithering_fragment>\n if(!gl_FrontFacing){ gl_FragColor = vec4(0.23,0.22,0.21,1.0); }');
    };
    m.customProgramCacheKey = () => 'huis3d-cap';
    return m;
  }

  // ───────────────────────────── scène bouwen ─────────────────────────────
  _build() {
    const M = this._model;
    this._mats = {};
    const W = this._wrap;
    const renderer = this._renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.localClippingEnabled = true;
    W.prepend(renderer.domElement);

    const labels = this._labels = new CSS2DRenderer({ element: W.querySelector('.labels') });

    const scene = this._scene = new THREE.Scene();
    const camera = this._camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);

    this._buildModel();
    const pb = this._plotBox;
    const st = M.instellingen || {};
    this._weather = new WeatherFX(scene, { north: st.noord || 0, plot: this._plot, plotBox: pb, footprint: this._footprint, center: this._center });
    this._weather.setSurfaces([this._plotMats[0], this._mat('dakpannen'), this._mat('bitumen')]);
    this._buildControls();
  }

  // Alles wat uit het model volgt; kan na een wijziging opnieuw worden opgebouwd.
  _buildModel() {
    const M = this._model;
    this._mats = {};
    this._plotGhost = null;
    const root = this._root = new THREE.Group();
    this._scene.add(root);
    const scene = root;

    // verdiepingen
    this._floors = [...M.verdiepingen].sort((a, b) => a.niveau - b.niveau);
    this._windows = [];
    this._editPick = [];
    this._walls = [];
    this._pick = [];
    this._rooms = [];
    this._floorGroups = {};
    for (const f of this._floors) {
      const g = new THREE.Group(); g.name = f.id;
      g.userData.floor = f;
      this._floorGroups[f.id] = g;
      scene.add(g);
      this._buildFloor(f, g);
    }

    // daken
    this._roofs = [];
    for (const d of M.daken || []) {
      const mesh = this._buildRoof(d);
      if (mesh) { mesh.userData.boven = d.boven; scene.add(mesh); this._roofs.push(mesh); }
    }

    // perceel
    const pc = M.perceel;
    this._plot = pc.grens;
    const plotGeo = floorGeometry(pc.grens, [], 0.5);
    this._plotMats = [this._mat(pc.materiaal || 'bestrating'), this._mat(pc.rand || 'grond')];
    const plot = this._plotMesh = new THREE.Mesh(plotGeo, this._plotMats);
    plot.position.y = pc.hoogte ?? -0.04;
    plot.receiveShadow = true;
    plot.userData.kamer = { id: 'tuin', naam: 'Tuin', area: 'tuin', floor: null };
    this._pick.push(plot);
    scene.add(plot);

    // buren
    this._neighbours = [];
    for (const b of M.buren || []) {
      const shape = new THREE.Shape(b.profiel.map(p => new THREE.Vector2(-p[0], p[1])));
      const g = new THREE.ExtrudeGeometry(shape, { depth: b.diepte[1] - b.diepte[0], bevelEnabled: false });
      g.rotateY(Math.PI);
      if (!this._nbPlane) this._nbPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e3);
      const m = new THREE.Mesh(g, this._cutMat(b.materiaal || 'buren', this._nbPlane));
      m.position.z = -b.diepte[0];
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m); this._neighbours.push(m);
    }

    // middelpunt
    const pb = bbox(pc.grens);
    this._plotBox = pb;
    this._center = P((pb.x0 + pb.x1) / 2, (pb.y0 + pb.y1) / 2, 0);
    const foot = [];
    const bg = this._floors.find(f => f.niveau === 0);
    for (const r of bg?.ruimtes || []) { const b = bbox(r.punten); foot.push([b.x0 - 0.35, b.y0 - 0.35, b.x1 + 0.35, b.y1 + 0.35]); }
    for (const d of M.daken || []) {
      const pts = d.punten ? d.punten.map(p => [p[0], p[1]]) : [d.van, d.tot];
      const b = bbox(pts); foot.push([b.x0 - 0.1, b.y0 - 0.1, b.x1 + 0.1, b.y1 + 0.1]);
    }
    this._footprint = foot;

    // entiteiten
    this._ents = [];
    for (const e of M.entiteiten || []) this._buildEntity(e);
  }

  _rebuild() {
    // oude objecten opruimen
    this._root.traverse(o => {
      if (o.isCSS2DObject) o.element.remove();
      if (o.geometry) o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach(m => { if (m.map && m.map !== this._mats?.[m.name]?.map) m.map.dispose?.(); m.dispose(); });
    });
    for (const m of Object.values(this._mats)) { m.map?.dispose(); m.dispose(); }
    this._scene.remove(this._root);
    this._buildModel();
    const st = this._model.instellingen || {};
    Object.assign(this._weather, { plot: this._plot, footprint: this._footprint, north: (st.noord || 0) * Math.PI / 180 });
    this._weather.setSurfaces([this._plotMats[0], this._mat('dakpannen'), this._mat('bitumen')]);
    this._wkey = null;
    this._updateStates(true);
    this._applyVisibility();
  }

  _buildControls() {
    const W = this._wrap, camera = this._camera, renderer = this._renderer;
    // camera & besturing
    const controls = this._controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.screenSpacePanning = false;
    controls.minDistance = 3; controls.maxDistance = 70;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.zoomToCursor = true;
    controls.listenToKeyEvents(window);
    controls.keyPanSpeed = 20;
    controls.addEventListener('start', () => { this._tween = null; });

    this._mode = 'sims';
    this._showNames = false;
    this._editor = new Editor(this);
    this._buildUI();
    this._setupPointer();

    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(W);
    this._resize();
  }

  _roomAt(f, x, y) {
    return (f.ruimtes || []).find(r => pointInPoly([x, y], r.punten));
  }

  _buildFloor(f, g) {
    const z = f.vloer;
    // vloeren
    for (const r of f.ruimtes || []) {
      const geo = floorGeometry(r.punten, r.gaten, 0.06);
      const m = new THREE.Mesh(geo, this._mat(r.vloer || 'parket'));
      m.position.y = z + 0.001;
      m.receiveShadow = true;
      const room = { ...r, floor: f.id };
      m.userData.kamer = room;
      m.userData.roomDef = r; m.userData.floorDef = f;
      g.add(m); this._pick.push(m);
      const c = polyCentroid(r.punten);
      const el = document.createElement('div'); el.className = 'roomlbl'; el.textContent = r.naam;
      const lbl = new CSS2DObject(el); lbl.position.copy(P(c[0], c[1], z + 0.1));
      lbl.visible = false; g.add(lbl);
      this._rooms.push({ room, mesh: m, lbl, lights: [] });
    }
    // wanden
    for (const w of f.wanden || []) {
      if (w.type === 'vlak') this._buildSlabWall(f, g, w);
      else this._buildWall(f, g, w);
    }
    // objecten
    for (const o of f.objecten || []) {
      if (o.type === 'trap') this._buildStairs(f, g, o);
      else if (o.type === 'blok') {
        const m = this._block(o, z + (o.z || 0));
        m.userData.objDef = o; m.userData.floorDef = f;
        g.add(m); this._editPick.push(m);
      }
    }
  }

  _block(o, z0) {
    const [x0, y0] = o.van, [x1, y1] = o.tot;
    const h = o.hoogte || 0.1;
    const geo = new THREE.BoxGeometry(Math.abs(x1 - x0), h, Math.abs(y1 - y0));
    const m = new THREE.Mesh(geo, this._mat(o.materiaal || 'wit'));
    m.position.copy(P((x0 + x1) / 2, (y0 + y1) / 2, z0 + h / 2));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  _buildStairs(f, g, o) {
    const [x0, y0] = o.van, [x1, y1] = o.tot;
    const dir = o.richting || '+y';
    const H = o.hoogte || 3;
    const n = Math.max(3, Math.round(H / 0.19));
    const along = dir.includes('y') ? 'y' : 'x';
    const sign = dir.startsWith('-') ? -1 : 1;
    const L = along === 'y' ? y1 - y0 : x1 - x0;
    const mat = this._mat(o.materiaal || 'hout');
    for (let i = 0; i < n; i++) {
      const t0 = sign > 0 ? i / n : (n - i - 1) / n;
      const a0 = (along === 'y' ? y0 : x0) + L * t0, a1 = a0 + L / n;
      const h = H * (i + 1) / n;
      const box = along === 'y'
        ? { van: [x0, a0], tot: [x1, a1], hoogte: h } : { van: [a0, y0], tot: [a1, y1], hoogte: h };
      const m = this._block({ ...box, materiaal: o.materiaal || 'hout' }, f.vloer);
      m.material = mat;
      m.userData.objDef = o; m.userData.floorDef = f;
      g.add(m); this._editPick.push(m);
    }
  }

  _registerWall(f, meshes, mats, plane, n2, mid2, top, def) {
    const w = { floor: f, meshes, mats, plane, n2, mid2, top, cur: top + 0.05, floorZ: f.vloer, def };
    this._walls.push(w);
    for (const m of meshes) m.traverse(o => { if (o.isMesh) { o.userData.wallDef = def; o.userData.wall = w; o.userData.floorDef = f; this._editPick.push(o); } });
  }

  _buildWall(f, g, w) {
    const { m: mtx, len, n2 } = wallMatrix(w.van, w.naar, f.vloer);
    const T = w.dikte || 0.15;
    const ops = (w.openingen || []).map(o => ({ borst: 0, type: (o.borst > 0 ? 'raam' : 'deur'), ...o }));
    const H = w.profiel ? Math.max(...w.profiel.map(p => p[1])) : (w.hoogte || 2.6);
    const mid = [(w.van[0] + w.naar[0]) / 2, (w.van[1] + w.naar[1]) / 2];
    const probe = (s) => this._roomAt(f, mid[0] + n2[0] * s * (T / 2 + 0.12), mid[1] + n2[1] * s * (T / 2 + 0.12));
    const roomR = probe(1), roomL = probe(-1);
    const extMat = w.gevel || 'gevel';
    const sideMat = (room, other) => w.materiaal || (room ? (room.wand || 'stuc') : (other ? extMat : 'stuc'));
    const matL = sideMat(roomL, roomR), matR = sideMat(roomR, roomL);
    const edgeMat = (!roomL && roomR) ? matL : (!roomR && roomL) ? matR : 'stuc';
    const exterior = (!roomL) !== (!roomR);
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e3);
    const meshes = [], mats = [];

    if (w.glas) {
      const glass = this._glassMat(plane);
      const gm = new THREE.Mesh(new THREE.BoxGeometry(len, H, 0.02), glass);
      gm.position.set(len / 2, H / 2, 0);
      const frameMat = this._cutMat('kozijn', plane);
      const parts = [new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, T), frameMat), new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, T), frameMat)];
      parts[0].position.set(len / 2, H - 0.04, 0); parts[1].position.set(len / 2, 0.03, 0);
      const nm = Math.max(1, Math.round(len / 1.0));
      for (let i = 0; i <= nm; i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, H, T), frameMat);
        p.position.set(len * i / nm, H / 2, 0); parts.push(p);
      }
      const grp = new THREE.Group(); grp.add(gm, ...parts);
      grp.applyMatrix4(mtx); g.add(grp);
      parts.forEach(p => { p.castShadow = true; });
      meshes.push(grp); mats.push(glass, frameMat);
      this._windows.push({ mat: glass, rooms: [roomL, roomR].filter(Boolean).map(r => r.id), floor: f.id });
    } else {
      const geo = wallGeometry(len, H, w.profiel, ops, T);
      const ms = [this._cutMat(matL, plane), this._cutMat(matR, plane), this._cutMat(edgeMat, plane)];
      const mesh = new THREE.Mesh(geo, ms);
      mesh.applyMatrix4(mtx);
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.add(mesh); meshes.push(mesh); mats.push(...ms);
    }

    // ramen, deuren
    for (const o of ops) {
      const grp = new THREE.Group();
      if (o.type === 'raam' || o.type === 'glasdeur') {
        const fm = this._cutMat('kozijn', plane);
        const outer = new THREE.Shape([[0, 0], [o.breedte, 0], [o.breedte, o.hoogte], [0, o.hoogte]].map(p => new THREE.Vector2(...p)));
        const k = 0.055;
        outer.holes.push(new THREE.Path([[k, k], [o.breedte - k, k], [o.breedte - k, o.hoogte - k], [k, o.hoogte - k]].map(p => new THREE.Vector2(...p))));
        const fg = new THREE.ExtrudeGeometry(outer, { depth: 0.07, bevelEnabled: false }); fg.translate(0, 0, -0.035);
        const frame = new THREE.Mesh(fg, fm); frame.position.set(o.op, o.borst, 0);
        const glass = this._glassMat(plane);
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(o.breedte - 2 * k, o.hoogte - 2 * k), glass);
        gl.position.set(o.op + o.breedte / 2, o.borst + o.hoogte / 2, 0);
        // middenstijl bij brede ramen
        if (o.breedte > 1.2) {
          const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, o.hoogte, 0.07), fm);
          st.position.set(o.op + o.breedte / 2, o.borst + o.hoogte / 2, 0); grp.add(st);
        }
        grp.add(frame, gl); mats.push(fm, glass);
        this._windows.push({ mat: glass, rooms: [roomL, roomR].filter(Boolean).map(r => r.id), floor: f.id });
      } else if (o.type === 'deur' && exterior) {
        const dm = this._cutMat(o.materiaal || 'voordeur', plane);
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(o.breedte - 0.04, o.hoogte - 0.02, 0.05), dm);
        leaf.position.set(o.op + o.breedte / 2, o.hoogte / 2, 0);
        leaf.castShadow = true;
        grp.add(leaf); mats.push(dm);
      }
      if (grp.children.length) { grp.applyMatrix4(mtx); g.add(grp); meshes.push(grp); }
    }
    this._registerWall(f, meshes, mats, plane, n2, mid, f.vloer + H, w);
  }

  _glassMat(plane) {
    const m = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, emissive: 0xffc27a, emissiveIntensity: 0 });
    m.clippingPlanes = [plane];
    return m;
  }

  _buildSlabWall(f, g, w) {
    const pts = w.punten.map(p => P(p[0], p[1], f.vloer + p[2]));
    const { g: geo, n } = slabGeometry(pts, w.dikte || 0.2);
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e3);
    const ms = [this._cutMat(w.materiaal || 'dakpannen', plane), this._cutMat(w.binnen || 'stuc', plane)];
    const mesh = new THREE.Mesh(geo, ms);
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
    const n2 = [n.x, -n.z]; const l = Math.hypot(...n2) || 1;
    const c = w.punten.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]);
    this._registerWall(f, [mesh], ms, plane, [n2[0] / l, n2[1] / l], c, f.vloer + Math.max(...w.punten.map(p => p[2])), w);
  }

  _buildRoof(d) {
    if (d.type === 'vlak') {
      const pts = d.punten.map(p => P(p[0], p[1], p[2]));
      const { g } = slabGeometry(pts, d.dikte || 0.2);
      const m = new THREE.Mesh(g, [this._mat(d.materiaal || 'dakpannen'), this._mat(d.binnen || 'planken')]);
      m.castShadow = true; m.receiveShadow = true;
      return m;
    }
    if (d.type === 'blok') return this._block(d, d.z || 0);
    return null;
  }

  // ───────────────────────────── entiteiten ─────────────────────────────
  _buildEntity(e) {
    const f = this._floors.find(x => x.id === e.verdieping);
    const z0 = f ? f.vloer : 0;
    const [x, y, z] = e.pos;
    const domain = e.entity.split('.')[0];
    const ent = { cfg: e, id: e.entity, domain, floor: e.verdieping || 'buiten', pos: P(x, y, z0 + z) };
    ent.room = f ? this._roomAt(f, x, y) : null;
    const group = f ? this._floorGroups[f.id] : this._root;

    if (domain === 'light' && e.licht !== false) {
      const kind = e.armatuur || 'plafond';
      const fx = this._fixture(kind, x, y, z0, z, f);
      group.add(fx.group);
      fx.group.traverse(o => { if (o.isMesh) { o.userData.entity = ent; this._pick.push(o); } });
      const light = new THREE.PointLight(0xffd7a8, 0, kind === 'spot' ? 14 : 9, 2);
      light.position.copy(fx.lightPos);
      group.add(light);
      ent.light = light; ent.bulb = fx.bulb; ent.shade = fx.shadeMat; ent.strength = e.sterkte ?? FIXTURE_STRENGTH[kind] ?? 6;
      if (ent.room) this._rooms.find(r => r.room.id === ent.room.id && r.room.floor === f.id)?.lights.push(ent);
    }

    // chip
    const el = document.createElement('div');
    el.className = 'chip';
    el.innerHTML = '<span class="i"></span><span class="v"></span>';
    ent.el = el;
    const obj = new CSS2DObject(el);
    obj.position.copy(ent.pos).add(new THREE.Vector3(0, domain === 'light' ? 0.25 : 0, 0));
    group.add(obj);
    ent.label = obj;
    this._bindPress(el, () => this._tap(ent), () => this._moreInfo(ent.id), ent);
    this._ents.push(ent);
  }

  _fixture(kind, x, y, z0, z, f) {
    const group = new THREE.Group();
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffd7a8, emissiveIntensity: 0, roughness: 0.4 });
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0xece6da, roughness: 0.7, side: THREE.DoubleSide });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.6 });
    const p = P(x, y, z0 + z);
    let bulb, lightPos = p.clone();
    if (kind === 'hang') {
      const ceil = f ? f.vloer + (f.plafond || 2.6) : p.y + 0.5;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, Math.max(0.05, ceil - p.y)), darkMat);
      cord.position.set(p.x, (ceil + p.y) / 2, p.z);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.2, 24, 1, true), shadeMat);
      shade.position.set(p.x, p.y - 0.1, p.z);
      bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), bulbMat); bulb.position.set(p.x, p.y - 0.18, p.z);
      group.add(cord, shade, bulb); lightPos.y -= 0.3;
    } else if (kind === 'staand') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, p.y - z0), darkMat);
      pole.position.set(p.x, (p.y + z0) / 2, p.z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.03, 20), darkMat); base.position.set(p.x, z0 + 0.015, p.z);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.28, 24, 1, true), shadeMat); shade.position.set(p.x, p.y, p.z);
      bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), bulbMat); bulb.position.set(p.x, p.y - 0.02, p.z);
      group.add(pole, base, shade, bulb);
    } else if (kind === 'tafel') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, p.y - z0 - 0.15 > 0 ? 0.25 : 0.2, 16), darkMat);
      base.position.set(p.x, p.y - 0.15, p.z);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.17, 20, 1, true), shadeMat); shade.position.set(p.x, p.y + 0.02, p.z);
      bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), bulbMat); bulb.position.set(p.x, p.y, p.z);
      // nachtkastje eronder
      const kastje = new THREE.Mesh(new THREE.BoxGeometry(0.4, p.y - z0 - 0.25, 0.4), this._mat('kast'));
      kastje.position.set(p.x, z0 + (p.y - z0 - 0.25) / 2, p.z); kastje.castShadow = true;
      group.add(base, shade, bulb, kastje);
    } else if (kind === 'spot' || kind === 'wand') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), darkMat); box.position.copy(p);
      bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), bulbMat); bulb.position.set(p.x, p.y - 0.06, p.z);
      group.add(box, bulb); lightPos.y -= 0.15;
    } else { // plafond
      const disc = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), shadeMat);
      disc.scale.y = 0.45; disc.rotation.x = Math.PI; disc.position.copy(p);
      bulb = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), bulbMat); bulb.rotation.x = Math.PI / 2; bulb.position.set(p.x, p.y - 0.075, p.z);
      group.add(disc, bulb); lightPos.y -= 0.25;
    }
    group.traverse(o => { if (o.isMesh && o !== bulb) o.castShadow = true; });
    return { group, bulb, lightPos, shadeMat };
  }

  _icon(holder, ent, st) {
    const hasHA = !!customElements.get('ha-state-icon');
    if (hasHA && st) {
      let ic = holder.firstElementChild;
      if (!ic || ic.tagName !== 'HA-STATE-ICON') { holder.innerHTML = ''; ic = document.createElement('ha-state-icon'); holder.append(ic); }
      ic.hass = this._hass; ic.stateObj = st;
      if (ent.cfg?.icoon) ic.icon = ent.cfg.icoon;
      return;
    }
    const map = DOMAIN_ICON[ent.domain] || ['mdi:help', '?'];
    if (customElements.get('ha-icon')) holder.innerHTML = `<ha-icon icon="${ent.cfg?.icoon || st?.attributes?.icon || map[0]}"></ha-icon>`;
    else holder.textContent = map[1];
  }

  _updateStates(force) {
    const h = this._hass; if (!h || !this._ents) return;
    let lightsChanged = false;
    for (const ent of this._ents) {
      const st = h.states[ent.id];
      if (!force && st === ent.last) continue;
      ent.last = st;
      const state = st?.state;
      const on = ['on', 'open', 'playing', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only', 'home'].includes(state);
      ent.el.classList.toggle('on', on && ent.domain !== 'sensor');
      ent.el.classList.toggle('unav', !st || state === 'unavailable');
      ent.el.title = `${st?.attributes?.friendly_name || ent.id}: ${state ?? 'onbekend'}`;
      this._icon(ent.el.querySelector('.i'), ent, st);
      const v = ent.el.querySelector('.v');
      if (ent.cfg.toon === 'waarde' || (ent.domain === 'sensor' && ent.cfg.toon !== 'status')) {
        v.textContent = st ? `${isNaN(+state) ? state : (+state).toFixed(1)}${st.attributes.unit_of_measurement ? ' ' + st.attributes.unit_of_measurement : ''}` : '';
      } else if (ent.domain === 'climate' && st?.attributes?.current_temperature != null) {
        v.textContent = `${st.attributes.current_temperature}°`;
      } else v.textContent = '';
      v.style.display = v.textContent ? '' : 'none';

      if (ent.light) {
        lightsChanged = true;
        let bri = 0, col = kelvinToColor(2700);
        if (state === 'on') {
          const a = st.attributes;
          bri = a.brightness != null ? Math.max(0.03, a.brightness / 255) : 1;
          if (a.rgb_color) col = new THREE.Color().setRGB(a.rgb_color[0] / 255, a.rgb_color[1] / 255, a.rgb_color[2] / 255, THREE.SRGBColorSpace);
          else if (a.color_temp_kelvin) col = kelvinToColor(a.color_temp_kelvin);
        }
        ent.bri = bri;
        ent.light.color.copy(col);
        ent.light.intensity = bri * ent.strength;
        ent.bulb.material.emissive.copy(col);
        ent.bulb.material.emissiveIntensity = bri > 0 ? 1.5 + 2 * bri : 0;
        ent.shade.emissive.copy(col); ent.shade.emissiveIntensity = bri * 0.55;
      }
    }
    if (lightsChanged || force) this._updateWindows();
    this._updateWeather();
  }

  _updateWindows() {
    for (const w of this._windows || []) {
      let b = 0;
      for (const ent of this._ents) if (ent.light && ent.room && ent.floor === w.floor && w.rooms.includes(ent.room.id)) b = Math.max(b, ent.bri || 0);
      w.mat.emissiveIntensity = b * 0.9 * (1 - (this._weather?.day || 0) * 0.7);
      w.mat.opacity = b > 0 ? 0.5 : 0.32;
    }
  }

  _updateWeather() {
    const h = this._hass; const st = this._model.instellingen || {};
    const w = h.states[st.weer || 'weather.home'];
    const sun = h.states[st.zon || 'sun.sun'];
    const tSensor = st.buitentemperatuur ? h.states[st.buitentemperatuur] : null;
    const key = [w?.last_updated, w?.state, sun?.attributes?.elevation, sun?.attributes?.azimuth, tSensor?.state].join('|');
    if (key === this._wkey) return;
    this._wkey = key;
    const a = w?.attributes || {};
    const temp = tSensor && !isNaN(+tSensor.state) ? +tSensor.state : a.temperature;
    let elev = sun?.attributes?.elevation, azi = sun?.attributes?.azimuth;
    if (elev == null) { const hr = new Date().getHours() + new Date().getMinutes() / 60; elev = 45 * Math.sin((hr - 6) / 12 * Math.PI); azi = (hr / 24) * 360; }
    this._weather.set({ cond: w?.state || 'sunny', elev, azi: azi ?? 180, cloud: a.cloud_coverage, wind: a.wind_speed, bearing: a.wind_bearing, temp: temp ?? 10 });
    const info = CONDITIONS[w?.state] || [w?.state || '—', 'mdi:weather-partly-cloudy', '⛅'];
    const ic = customElements.get('ha-icon') ? `<ha-icon icon="${info[1]}"></ha-icon>` : `<span class="emo">${info[2]}</span>`;
    const wind = a.wind_speed != null ? ` · wind ${Math.round(a.wind_speed)} ${a.wind_speed_unit || 'km/u'}` : '';
    this._hud.innerHTML = `${ic}<div><div class="t">${temp != null ? (+temp).toFixed(1) + '°' : ''}</div><div class="s">${info[0]}${wind}</div></div>`;
    this._updateWindows();
  }

  // ───────────────────────────── interactie ─────────────────────────────
  _bindPress(el, onTap, onHold, ent) {
    let timer = null, held = false, sx = 0, sy = 0;
    el.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation(); ev.preventDefault();
      if (ent && this._editor?.active) { this._editor.chipDown(ent, ev); return; }
      held = false; sx = ev.clientX; sy = ev.clientY;
      el.classList.add('press');
      timer = setTimeout(() => { held = true; el.classList.remove('press'); onHold(); }, 500);
    });
    const end = (ev, cancel) => {
      ev.stopPropagation();
      el.classList.remove('press');
      if (timer) { clearTimeout(timer); timer = null; if (!held && !cancel) onTap(); }
    };
    el.addEventListener('pointerup', (ev) => end(ev, Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10));
    el.addEventListener('pointerleave', (ev) => end(ev, true));
    el.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }

  _tap(ent) {
    const action = ent.cfg.tik || (TOGGLE_DOMAINS.includes(ent.domain) ? 'toggle' : 'info');
    if (action === 'toggle') this._toggle(ent.id);
    else if (action === 'info') this._moreInfo(ent.id);
  }

  _toggle(id) {
    const domain = id.split('.')[0];
    this._hass.callService(TOGGLE_DOMAINS.includes(domain) ? domain : 'homeassistant', 'toggle', { entity_id: id });
  }

  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  }

  _setupPointer() {
    const dom = this._renderer.domElement;
    const ray = new THREE.Raycaster();
    let down = null, holdTimer = null;
    const pick = (ev) => {
      const r = dom.getBoundingClientRect();
      const v = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, this._camera);
      const vis = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
      const hits = ray.intersectObjects(this._pick.filter(vis), false);
      return hits[0];
    };
    this._pickRay = (ev) => {
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), this._camera);
      return ray;
    };
    dom.addEventListener('pointerdown', (ev) => {
      down = { x: ev.clientX, y: ev.clientY, t: performance.now(), held: false };
      clearTimeout(holdTimer);
      if (this._editor?.active) return;
      holdTimer = setTimeout(() => {
        if (!down) return; down.held = true;
        const hit = pick(down);
        if (hit?.object.userData.entity) this._moreInfo(hit.object.userData.entity.id);
        else if (hit?.object.userData.kamer) this._openRoom(hit.object.userData.kamer);
      }, 550);
    });
    dom.addEventListener('pointermove', (ev) => {
      if (down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) { clearTimeout(holdTimer); down.moved = true; }
      if (this._editor?.active) this._editor.hover(ev);
    });
    dom.addEventListener('pointerup', (ev) => {
      clearTimeout(holdTimer);
      if (!down || down.moved || down.held) { down = null; return; }
      if (this._editor?.active) { down = null; this._editor.tap(ev); return; }
      const hit = pick(ev); down = null;
      if (!hit) return;
      const u = hit.object.userData;
      if (u.entity) this._tap(u.entity);
      else if (u.kamer) this._openRoom(u.kamer);
    });
  }

  // ───────────────────────────── kamer-popup ─────────────────────────────
  async _openRoom(room) {
    const h = this._hass;
    const ids = new Set();
    if (room.area && h.entities) {
      for (const [id, e] of Object.entries(h.entities)) {
        if (e.hidden || e.entity_category) continue;
        const area = e.area_id || (e.device_id && h.devices?.[e.device_id]?.area_id);
        if (area === room.area && h.states[id]) ids.add(id);
      }
    }
    for (const ent of this._ents) if (ent.room?.id === room.id && ent.floor === room.floor) ids.add(ent.id);
    const order = ['light', 'climate', 'media_player', 'switch', 'cover', 'fan', 'binary_sensor', 'sensor'];
    const list = [...ids].sort((a, b) => {
      const da = order.indexOf(a.split('.')[0]), db = order.indexOf(b.split('.')[0]);
      return (da < 0 ? 99 : da) - (db < 0 ? 99 : db) || a.localeCompare(b);
    });
    const areaName = (room.area && h.areas?.[room.area]?.name) || room.naam;

    const bg = document.createElement('div'); bg.className = 'popup-bg';
    bg.innerHTML = `<div class="popup"><h2><span>${areaName}</span><button class="x">✕</button></h2>
      <div class="acts"></div><div class="grid"></div></div>`;
    const close = () => { bg.remove(); this._popup = null; };
    bg.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target === bg) close(); });
    bg.querySelector('.x').onclick = close;
    const lights = list.filter(i => i.startsWith('light.'));
    if (lights.length) {
      const acts = bg.querySelector('.acts');
      const mk = (txt, svc) => { const b = document.createElement('button'); b.textContent = txt; b.onclick = () => h.callService('light', svc, { entity_id: lights }); acts.append(b); };
      mk('Alle lampen aan', 'turn_on'); mk('Alle lampen uit', 'turn_off');
    }
    const grid = bg.querySelector('.grid');
    const cards = [];
    let helpers = null;
    try { helpers = window.loadCardHelpers ? await window.loadCardHelpers() : null; } catch (e) { helpers = null; }
    if (!list.length) grid.innerHTML = '<div class="empty">Geen entiteiten in deze ruimte.</div>';
    for (const id of list) {
      if (helpers) {
        const c = helpers.createCardElement({ type: 'tile', entity: id });
        c.hass = h; grid.append(c); cards.push(c);
      } else {
        const row = document.createElement('div'); row.className = 'row';
        row.innerHTML = `<span></span><span class="st"></span>`;
        row.onclick = () => (TOGGLE_DOMAINS.includes(id.split('.')[0]) ? this._toggle(id) : this._moreInfo(id));
        grid.append(row); cards.push(row); row._id = id;
      }
    }
    const update = () => {
      for (const c of cards) {
        if (c._id) {
          const s = this._hass.states[c._id];
          c.firstElementChild.textContent = s?.attributes?.friendly_name || c._id;
          c.lastElementChild.textContent = s ? `${s.state}${s.attributes.unit_of_measurement ? ' ' + s.attributes.unit_of_measurement : ''}` : '';
        } else c.hass = this._hass;
      }
    };
    update();
    this._popup?.close();
    this._popup = { update, close };
    this._wrap.append(bg);
  }

  // ───────────────────────────── UI ─────────────────────────────
  _buildUI() {
    const W = this._wrap;
    const bar = document.createElement('div'); bar.className = 'bar';
    const floors = document.createElement('div'); floors.className = 'grp';
    const views = [{ id: 'alles', naam: 'Alles' }, ...[...this._floors].reverse().map(f => ({ id: f.id, naam: f.naam }))];
    this._viewBtns = {};
    for (const v of views) {
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = v.naam;
      b.onclick = () => this._setView(v.id);
      floors.append(b); this._viewBtns[v.id] = b;
    }
    const tools = document.createElement('div'); tools.className = 'grp row';
    const hasIcon = !!customElements.get('ha-icon');
    const tb = (icon, emoji, title, fn) => {
      const b = document.createElement('button'); b.className = 'btn'; b.title = title;
      b.innerHTML = hasIcon ? `<ha-icon icon="${icon}"></ha-icon>` : emoji;
      b.onclick = () => fn(b); tools.append(b); return b;
    };
    this._wallBtn = tb('mdi:wall', '▥', 'Wanden: Sims / hoog / laag', () => {
      this._mode = { sims: 'hoog', hoog: 'laag', laag: 'sims' }[this._mode];
      this._wallBtn.title = 'Wanden: ' + this._mode;
      this._wallBtn.classList.toggle('on', this._mode !== 'sims');
    });
    tb('mdi:label-outline', 'Aa', 'Ruimtenamen', (b) => { this._showNames = !this._showNames; b.classList.toggle('on', this._showNames); this._applyVisibility(); });
    this._editBtn = tb('mdi:pencil', '✎', 'Huis bewerken', () => this._editor.toggle());
    tb('mdi:crosshairs-gps', '⌖', 'Camera resetten', () => this._setView(this._view, true));
    bar.append(floors, tools);
    W.append(bar);
    this._hud = document.createElement('div'); this._hud.className = 'hud';
    this._hud.onclick = () => this._moreInfo(this._model.instellingen?.weer || 'weather.home');
    W.append(this._hud);
  }

  _setView(id, resetCam) {
    if (id !== 'alles' && !this._floors.find(f => f.id === id)) id = 'alles';
    const prev = this._view;
    this._view = id;
    for (const [k, b] of Object.entries(this._viewBtns)) b.classList.toggle('on', k === id);
    this._applyVisibility();
    // camera
    const f = this._floors.find(x => x.id === id);
    let target, dist;
    if (f) {
      const pts = (f.ruimtes || []).flatMap(r => r.punten);
      const b = bbox(pts.length ? pts : this._plot);
      target = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, f.vloer + 0.5);
      dist = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.55 + 4;
    } else {
      const b = this._plotBox;
      target = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 2);
      dist = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.45 + 4;
    }
    this._controls.maxPolarAngle = f && f.niveau < 0 ? Math.PI * 0.42 : Math.PI * 0.47;
    const dir = (resetCam || prev === undefined)
      ? new THREE.Vector3(0.62, 0.68, 0.55).normalize()
      : this._camera.position.clone().sub(this._controls.target).normalize();
    const toPos = target.clone().addScaledVector(dir, dist);
    if (prev === undefined) {
      this._controls.target.copy(target); this._camera.position.copy(toPos); this._controls.update();
    } else {
      this._tween = { t: 0, ft: this._controls.target.clone(), fp: this._camera.position.clone(), tt: target, tp: toPos };
    }
  }

  _applyVisibility() {
    const id = this._view;
    const sel = this._floors.find(f => f.id === id);
    const lvl = sel ? sel.niveau : Infinity;
    for (const f of this._floors) {
      const g = this._floorGroups[f.id];
      g.visible = sel ? f.niveau <= sel.niveau && !(f.niveau < 0 && sel.niveau >= 0) : f.niveau >= 0;
    }
    for (const r of this._roofs) {
      const f = this._floors.find(x => x.id === r.userData.boven);
      r.visible = !sel || (f && f.niveau < lvl);
    }
    const kelderView = sel && sel.niveau < 0;
    if (!this._plotGhost) this._plotGhost = this._plotMats.map(m => { const c = m.clone(); c.transparent = true; c.opacity = 0.18; c.depthWrite = false; return c; });
    this._plotMesh.material = kelderView ? this._plotGhost : this._plotMats;
    this._neighbours.forEach(n => { n.visible = !kelderView; });
    if (this._nbPlane) {
      const above = sel && this._floors.find(f => f.niveau === sel.niveau + 1);
      this._nbPlane.constant = sel && above ? above.vloer : 1e3;
    }
    // labels & lampen
    for (const ent of this._ents) {
      const fl = this._floors.find(x => x.id === ent.floor);
      const floorVisible = fl ? this._floorGroups[fl.id].visible : !kelderView;
      const chipVisible = sel ? (fl ? fl.id === sel.id : !kelderView) : !fl;
      ent.label.visible = floorVisible && chipVisible;
      if (ent.light) ent.light.visible = floorVisible && (!sel || !fl || fl.id === sel.id);
    }
    for (const r of this._rooms) r.lbl.visible = this._showNames && !!sel && r.room.floor === sel.id;
    // ramen van verborgen verdiepingen niet laten gloeien: niet nodig (zijn onzichtbaar)
  }

  // ───────────────────────────── loop ─────────────────────────────
  _resize() {
    const r = this._wrap.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this._renderer.setSize(r.width, r.height);
    this._labels.setSize(r.width, r.height);
    this._camera.aspect = r.width / r.height;
    this._camera.updateProjectionMatrix();
  }

  _startLoop() {
    cancelAnimationFrame(this._raf);
    let last = performance.now();
    const tick = (t) => {
      this._raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      if (this._tween) {
        const tw = this._tween; tw.t = Math.min(1, tw.t + dt / 0.7);
        const e = tw.t < 0.5 ? 2 * tw.t * tw.t : 1 - Math.pow(-2 * tw.t + 2, 2) / 2;
        this._controls.target.lerpVectors(tw.ft, tw.tt, e);
        this._camera.position.lerpVectors(tw.fp, tw.tp, e);
        if (tw.t >= 1) this._tween = null;
      }
      this._controls.update();
      this._updateCutaway(dt);
      this._weather.update(dt, this._camera);
      this._renderer.render(this._scene, this._camera);
      this._labels.render(this._scene, this._camera);
    };
    this._raf = requestAnimationFrame(tick);
  }

  _updateCutaway(dt) {
    const sel = this._floors.find(f => f.id === this._view);
    const tgt = this._controls.target, cam = this._camera.position;
    const v = [tgt.x - cam.x, -(tgt.z - cam.z)]; const vl = Math.hypot(...v) || 1; v[0] /= vl; v[1] /= vl;
    const tp = [tgt.x, -tgt.z];
    const low = this._model.instellingen?.wand_laag ?? 0.5;
    const k = 1 - Math.pow(0.0005, dt);
    for (const w of this._walls) {
      let lowered = false;
      if (sel && w.floor.id === sel.id) {
        if (this._mode === 'laag') lowered = true;
        else if (this._mode === 'sims') {
          const facing = Math.abs(w.n2[0] * v[0] + w.n2[1] * v[1]);
          const side = (w.mid2[0] - tp[0]) * v[0] + (w.mid2[1] - tp[1]) * v[1];
          lowered = facing > 0.3 && side < 0.4;
        }
      }
      const goal = lowered ? w.floorZ + low : w.top + 0.05;
      w.cur += (goal - w.cur) * k;
      w.plane.constant = Math.abs(w.cur - (w.top + 0.05)) < 0.01 && !lowered ? 1e3 : w.cur;
    }
  }
}

customElements.define('huis3d-card', Huis3DCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'huis3d-card', name: 'Huis3D', description: '3D-weergave van de woning met verdiepingen, verlichting en weer.' });
console.info(`%c HUIS3D %c ${VERSION} `, 'background:#03a9f4;color:#fff;border-radius:3px 0 0 3px', 'background:#333;color:#fff;border-radius:0 3px 3px 0');
