// Huis3D – bewerkmodus: alles aanpassen zonder YAML.
import * as THREE from 'three';
import * as yaml from 'js-yaml';
import { P, pointInPoly } from './geometry.js';

export const EDITOR_CSS = `
.ed { position:absolute; top:66px; right:10px; bottom:10px; width:310px; z-index:4; display:flex; flex-direction:column; background:rgba(22,24,30,.94); backdrop-filter:blur(8px); color:#e9ecf1; border-radius:14px; font:13px/1.35 system-ui,Roboto,sans-serif; box-shadow:0 8px 30px rgba(0,0,0,.45); }
.ed .tabs { display:flex; gap:2px; padding:6px; border-bottom:1px solid rgba(255,255,255,.08); }
.ed .tabs button { flex:1; border:0; background:transparent; color:#cfd4dc; padding:7px 4px; border-radius:8px; cursor:pointer; font:500 12px system-ui; }
.ed .tabs button.on { background:var(--primary-color,#03a9f4); color:#fff; }
.ed .body { flex:1; overflow:auto; padding:10px 12px; }
.ed .foot { display:flex; gap:6px; padding:8px; border-top:1px solid rgba(255,255,255,.08); flex-wrap:wrap; }
.ed .foot button { flex:1; }
.ed h3 { margin:4px 0 10px; font-size:15px; }
.ed .hint { opacity:.7; font-size:12px; margin:4px 0 10px; }
.ed label.f { display:flex; justify-content:space-between; align-items:center; gap:8px; margin:7px 0; }
.ed label.f > span:first-child { opacity:.85; }
.ed input[type=text], .ed input[type=number], .ed select { background:#2a2e38; color:#eee; border:1px solid #3a3f4b; border-radius:7px; padding:5px 7px; font:13px system-ui; width:150px; box-sizing:border-box; }
.ed input[type=number] { width:80px; }
.ed input[type=range] { width:150px; }
.ed input[type=color] { width:44px; height:28px; border:0; background:none; padding:0; }
.ed button.b { border:0; border-radius:8px; padding:8px 10px; cursor:pointer; background:#353a46; color:#eee; font:500 12px system-ui; }
.ed button.b:hover { background:#414755; }
.ed button.p { background:var(--primary-color,#03a9f4); color:#fff; }
.ed button.d { background:#7a2c2c; color:#fff; }
.ed button.dirty { box-shadow:0 0 0 2px #ffc23d inset; }
.ed .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:6px; margin:8px 0; }
.ed .op { background:rgba(255,255,255,.05); border-radius:9px; padding:6px 8px; margin:6px 0; }
.ed .op .r { display:flex; gap:4px; align-items:center; flex-wrap:wrap; }
.ed .op input[type=number] { width:58px; }
.ed .op select { width:90px; }
.ed .list .it { display:flex; align-items:center; justify-content:space-between; padding:6px 8px; border-radius:8px; cursor:pointer; gap:6px; }
.ed .list .it:hover { background:rgba(255,255,255,.06); }
.ed .sw { width:16px; height:16px; border-radius:4px; display:inline-block; border:1px solid rgba(255,255,255,.3); vertical-align:middle; margin-right:6px; }
.ed .sep { height:1px; background:rgba(255,255,255,.08); margin:12px 0; }
.edhint { position:absolute; left:50%; transform:translateX(-50%); bottom:14px; z-index:4; background:rgba(20,22,28,.9); color:#fff; padding:8px 14px; border-radius:10px; font:13px system-ui; display:flex; gap:10px; align-items:center; }
.edhint button { border:0; border-radius:7px; padding:4px 10px; cursor:pointer; }
.chip.sel { box-shadow:0 0 0 3px #4fc3ff; }
`;

const BUILTIN_TEX = ['', 'baksteen', 'dakpannen', 'parket', 'planken', 'tegelvloer', 'tegels', 'beton', 'stuc'];
const FIXTURES = ['plafond', 'hang', 'staand', 'tafel', 'wand', 'spot'];
const r2 = (v) => Math.round(v * 100) / 100;
const snap = (v, g = 0.05) => Math.round(v / g) * g;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Editor {
  constructor(card) {
    this.c = card;
    this.active = false;
    this.tab = 'sel';
    this.sel = null;      // { type: 'ent'|'wall'|'room'|'obj', def, floor, s? }
    this.tool = null;     // { kind: 'ent'|'wall'|'room'|'blok'|'opening', pts: [] , ... }
    this.undo = [];
    this.dirty = false;
  }

  get model() { return this.c._model; }
  get hass() { return this.c._hass; }

  toggle() { this.active ? this.close() : this.open(); }

  open() {
    this.active = true;
    this.c._editBtn?.classList.add('on');
    const el = this.el = document.createElement('div');
    el.className = 'ed';
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('keydown', e => e.stopPropagation());
    this.c._wrap.append(el);
    this.hintEl = document.createElement('div'); this.hintEl.className = 'edhint'; this.hintEl.style.display = 'none';
    this.hintEl.addEventListener('pointerdown', e => e.stopPropagation());
    this.c._wrap.append(this.hintEl);
    if (this.c._view === 'alles') this.c._setView(this.c._floors.find(f => f.niveau === 0)?.id || 'alles');
    this.render();
  }

  close() {
    if (this.dirty && !confirm('Er zijn niet-opgeslagen wijzigingen. Toch sluiten?')) return;
    this.active = false;
    this.cancelTool();
    this.select(null);
    this.el?.remove(); this.hintEl?.remove();
    this.c._editBtn?.classList.remove('on');
  }

  // ───────── model wijzigen ─────────
  change(fn, keepSel = true) {
    this.undo.push(JSON.stringify(this.model));
    if (this.undo.length > 50) this.undo.shift();
    fn();
    this.dirty = true;
    const sel = keepSel ? this.sel : null;
    this.c._rebuild();
    this.sel = null;
    this.select(sel, true);
  }

  doUndo() {
    const s = this.undo.pop(); if (!s) return;
    this.c._model = JSON.parse(s);
    this.dirty = true;
    this.c._rebuild();
    this.select(null);
  }

  async save() {
    const target = this.c._config.opslaan;
    const text = '#huis3d-begin\n' + yaml.dump(this.model, { flowLevel: 4, lineWidth: 220, noRefs: true });
    try {
      await this.hass.callService('notify', 'send_message', { message: text }, { entity_id: target });
      this.dirty = false; this.render();
      this.flash('Opgeslagen ✓');
    } catch (e) {
      this.flash('Opslaan mislukt: ' + (e.message || e) + ` (melding '${target}')`, 6000);
    }
  }

  download() {
    const text = yaml.dump(this.model, { flowLevel: 4, lineWidth: 220, noRefs: true });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/yaml' }));
    a.download = 'huis.yaml'; a.click();
  }

  flash(msg, ms = 2500) {
    this.hint(msg);
    clearTimeout(this._ft);
    this._ft = setTimeout(() => { if (!this.tool) this.hint(null); }, ms);
  }

  hint(msg, cancel) {
    if (!this.hintEl) return;
    if (!msg) { this.hintEl.style.display = 'none'; return; }
    this.hintEl.style.display = '';
    this.hintEl.innerHTML = `<span>${msg}</span>` + (cancel ? '<button>Annuleren</button>' : '');
    if (cancel) this.hintEl.querySelector('button').onclick = () => this.cancelTool();
  }

  // ───────── geometrie-hulp ─────────
  floor() {
    const c = this.c;
    return c._floors.find(f => f.id === c._view) || c._floors.find(f => f.niveau === 0) || c._floors[0];
  }

  // punt op de vloer van de huidige verdieping onder de muis (plattegrondcoördinaten)
  floorPoint(ev, f = this.floor(), doSnap = true) {
    const ray = this.c._pickRay(ev);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -f.vloer);
    const v = new THREE.Vector3();
    if (!ray.ray.intersectPlane(pl, v)) return null;
    let x = v.x, y = -v.z;
    if (doSnap) {
      // vang op bestaande hoekpunten (15 cm), anders op 5 cm-raster
      let best = null, bd = 0.15;
      for (const w of f.wanden || []) for (const p of [w.van, w.naar]) if (p) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = p; } }
      for (const r of f.ruimtes || []) for (const p of r.punten) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = p; } }
      if (best) { x = best[0]; y = best[1]; } else { x = snap(x); y = snap(y); }
    }
    return [r2(x), r2(y)];
  }

  pickEdit(ev) {
    const ray = this.c._pickRay(ev);
    const vis = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const list = [...this.c._editPick, ...this.c._pick].filter(vis);
    for (const h of ray.intersectObjects(list, false)) {
      const u = h.object.userData;
      if (u.wall && h.point.y > u.wall.plane.constant + 0.01) continue; // weggesneden deel
      return h;
    }
    return null;
  }

  // ───────── selectie ─────────
  select(sel, silent) {
    // oude markering weg
    for (const o of this._marks || []) { o.parent?.remove(o); o.geometry?.dispose(); }
    this._marks = [];
    for (const e of this.c._ents) e.el.classList.remove('sel');
    if (this._wallHi) for (const m of this._wallHi) { m.emissive?.setHex(0); m.emissiveIntensity = 1; }
    this._wallHi = null;
    this.sel = sel;
    if (sel) {
      if (sel.type === 'ent') {
        const ent = this.c._ents.find(e => e.cfg === sel.def);
        ent?.el.classList.add('sel');
      } else if (sel.type === 'wall') {
        const w = this.c._walls.find(x => x.def === sel.def);
        if (w) { this._wallHi = w.mats.filter(m => m.emissive && !m.transparent); this._wallHi.forEach(m => { m.emissive.setHex(0x2a7fff); m.emissiveIntensity = 0.45; }); }
      } else if (sel.type === 'room') {
        const r = this.c._rooms.find(x => x.room.id === sel.def.id && x.room.floor === sel.floor.id);
        if (r) {
          const m = new THREE.Mesh(r.mesh.geometry.clone(), new THREE.MeshBasicMaterial({ color: 0x2a9fff, transparent: true, opacity: 0.35, depthWrite: false }));
          m.position.copy(r.mesh.position); m.position.y += 0.01;
          r.mesh.parent.add(m); this._marks.push(m);
        }
      } else if (sel.type === 'obj') {
        this.c._root.traverse(o => { if (o.isMesh && o.userData.objDef === sel.def) { const b = new THREE.BoxHelper(o, 0x4fc3ff); this.c._root.add(b); this._marks.push(b); } });
      }
    }
    if (!silent || this.active) this.render();
  }

  // ───────── invoer ─────────
  tap(ev) {
    if (this.tool) return this.toolTap(ev);
    const hit = this.pickEdit(ev);
    if (!hit) return this.select(null);
    const u = hit.object.userData;
    if (u.entity) return this.select({ type: 'ent', def: u.entity.cfg });
    if (u.wallDef) {
      let s = null;
      if (!u.wallDef.type && u.wallDef.van) {
        const w = u.wallDef, dx = w.naar[0] - w.van[0], dy = w.naar[1] - w.van[1], l = Math.hypot(dx, dy);
        s = r2(((hit.point.x - w.van[0]) * dx + (-hit.point.z - w.van[1]) * dy) / l);
      }
      return this.select({ type: 'wall', def: u.wallDef, floor: u.floorDef, s });
    }
    if (u.objDef) return this.select({ type: 'obj', def: u.objDef, floor: u.floorDef });
    if (u.roomDef) return this.select({ type: 'room', def: u.roomDef, floor: u.floorDef });
    this.select(null);
  }

  hover(ev) {
    if (!this.tool || !this.tool.pts?.length) return;
    const p = this.floorPoint(ev); if (!p) return;
    this.preview([...this.tool.pts, this.axisLock(this.tool.pts[this.tool.pts.length - 1], p)]);
  }

  axisLock(a, p) {
    if (this.tool.kind === 'blok') return p;
    if (Math.abs(p[0] - a[0]) < 0.2) return [a[0], p[1]];
    if (Math.abs(p[1] - a[1]) < 0.2) return [p[0], a[1]];
    return p;
  }

  preview(pts) {
    const f = this.floor();
    if (this._prev) { this._prev.parent?.remove(this._prev); this._prev.geometry.dispose(); }
    let shown = pts;
    if (this.tool.kind === 'blok' && pts.length === 2) { const [a, b] = pts; shown = [a, [b[0], a[1]], b, [a[0], b[1]], a]; }
    if (this.tool.kind === 'room' && pts.length > 2) shown = [...pts, pts[0]];
    const g = new THREE.BufferGeometry().setFromPoints(shown.map(p => P(p[0], p[1], f.vloer + 0.05)));
    this._prev = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x4fc3ff, depthTest: false }));
    this._prev.renderOrder = 10;
    this.c._scene.add(this._prev);
    for (const m of this._dots || []) { m.parent?.remove(m); }
    this._dots = pts.map(p => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: 0x4fc3ff, depthTest: false })); m.position.copy(P(p[0], p[1], f.vloer + 0.05)); m.renderOrder = 11; this.c._scene.add(m); return m; });
  }

  startTool(kind, extra = {}) {
    this.cancelTool();
    this.tool = { kind, pts: [], ...extra };
    const msg = {
      ent: 'Tik op de plek waar het apparaat komt',
      wall: 'Tik het beginpunt van de wand',
      room: 'Tik de hoekpunten van de ruimte; tik op het eerste punt om te sluiten',
      blok: 'Tik twee hoeken van het meubel/blok',
    }[kind];
    this.hint(msg, true);
  }

  cancelTool() {
    this.tool = null;
    if (this._prev) { this._prev.parent?.remove(this._prev); this._prev = null; }
    for (const m of this._dots || []) m.parent?.remove(m);
    this._dots = [];
    this.hint(null);
  }

  toolTap(ev) {
    const t = this.tool, f = this.floor();
    const raw = this.floorPoint(ev); if (!raw) return;
    const p = t.pts.length ? this.axisLock(t.pts[t.pts.length - 1], raw) : raw;
    if (t.kind === 'ent') {
      const inRoom = (f.ruimtes || []).some(r => pointInPoly(p, r.punten));
      const domain = t.entity.split('.')[0];
      const z = domain === 'light' ? r2((f.plafond || 2.5) - 0.05) : 1.2;
      const def = { entity: t.entity, verdieping: inRoom ? f.id : 'buiten', pos: [p[0], p[1], inRoom ? z : r2(f.vloer + z)] };
      if (domain === 'light') def.armatuur = 'plafond';
      if (domain === 'sensor') def.toon = 'waarde';
      this.cancelTool();
      this.change(() => { (this.model.entiteiten ||= []).push(def); });
      this.select({ type: 'ent', def });
      return;
    }
    t.pts.push(p);
    if (t.kind === 'wall' && t.pts.length === 2) {
      const [a, b] = t.pts;
      this.cancelTool();
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.1) return;
      const def = { van: a, naar: b, dikte: 0.1, hoogte: r2((this.nextFloorZ(f) ?? f.vloer + (f.plafond || 2.6)) - f.vloer) };
      this.change(() => { (f.wanden ||= []).push(def); });
      this.select({ type: 'wall', def, floor: f });
      return;
    }
    if (t.kind === 'blok' && t.pts.length === 2) {
      const [a, b] = t.pts;
      this.cancelTool();
      const def = { type: 'blok', naam: 'Meubel', van: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], tot: [Math.max(a[0], b[0]), Math.max(a[1], b[1])], hoogte: 0.8, materiaal: 'kast' };
      if (def.tot[0] - def.van[0] < 0.05 || def.tot[1] - def.van[1] < 0.05) return;
      this.change(() => { (f.objecten ||= []).push(def); });
      this.select({ type: 'obj', def, floor: f });
      return;
    }
    if (t.kind === 'room' && t.pts.length > 3) {
      const first = t.pts[0], last = t.pts[t.pts.length - 1];
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.2) {
        const pts = t.pts.slice(0, -1);
        this.cancelTool();
        const n = (f.ruimtes || []).length + 1;
        const def = { id: `ruimte_${Date.now().toString(36)}`, naam: `Ruimte ${n}`, vloer: 'parket', wand: 'stuc', punten: pts };
        this.change(() => { (f.ruimtes ||= []).push(def); });
        this.select({ type: 'room', def, floor: f });
        return;
      }
    }
    this.hint(t.kind === 'wall' ? 'Tik het eindpunt van de wand' : t.kind === 'blok' ? 'Tik de tweede hoek' : `Punt ${t.pts.length} – tik verder, of op het eerste punt om te sluiten`, true);
    this.preview(t.pts);
  }

  nextFloorZ(f) {
    const up = this.c._floors.find(x => x.niveau === f.niveau + 1);
    return up ? up.vloer : null;
  }

  // apparaat verslepen
  chipDown(ent, ev) {
    this.select({ type: 'ent', def: ent.cfg });
    const f = this.c._floors.find(x => x.id === ent.floor) || this.c._floors.find(x => x.niveau === 0);
    const sx = ev.clientX, sy = ev.clientY;
    let moved = false, last = null;
    this.c._controls.enabled = false;
    const move = (e) => {
      if (!moved && Math.hypot(e.clientX - sx, e.clientY - sy) < 5) return;
      moved = true;
      const p = this.floorPoint(e, f, false); if (!p) return;
      last = [r2(snap(p[0], 0.05)), r2(snap(p[1], 0.05))];
      const z0 = ent.floor === 'buiten' ? 0 : f.vloer;
      ent.label.position.copy(P(last[0], last[1], z0 + ent.cfg.pos[2])).add(new THREE.Vector3(0, ent.domain === 'light' ? 0.25 : 0, 0));
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      this.c._controls.enabled = true;
      if (moved && last) {
        const def = ent.cfg;
        this.change(() => { def.pos = [last[0], last[1], def.pos[2]]; });
      }
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  }

  // ───────── paneel ─────────
  render() {
    if (!this.el) return;
    const tabs = [['sel', 'Selectie'], ['add', 'Toevoegen'], ['mat', 'Materialen'], ['set', 'Instellingen']];
    this.el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${this.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="body"></div>
      <div class="foot">
        <button class="b" data-a="undo" ${this.undo.length ? '' : 'disabled'}>↶ Ongedaan</button>
        <button class="b" data-a="dl">⬇ YAML</button>
        <button class="b p ${this.dirty ? 'dirty' : ''}" data-a="save">💾 Opslaan</button>
        <button class="b" data-a="close">Klaar</button>
      </div>`;
    this.el.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { this.tab = b.dataset.t; this.render(); });
    const fa = { undo: () => this.doUndo(), dl: () => this.download(), save: () => this.save(), close: () => this.close() };
    this.el.querySelectorAll('.foot button').forEach(b => b.onclick = fa[b.dataset.a]);
    const body = this.el.querySelector('.body');
    ({ sel: () => this.renderSel(body), add: () => this.renderAdd(body), mat: () => this.renderMat(body), set: () => this.renderSet(body) })[this.tab]();
  }

  // kleine formulier-bouwers
  field(body, label, input) {
    const l = document.createElement('label'); l.className = 'f';
    const s = document.createElement('span'); s.textContent = label;
    l.append(s, input); body.append(l); return input;
  }
  num(body, label, val, onChange, step = 0.05, min, max) {
    const i = document.createElement('input'); i.type = 'number'; i.step = step; i.value = val ?? '';
    if (min != null) i.min = min; if (max != null) i.max = max;
    i.onchange = () => onChange(i.value === '' ? null : +i.value);
    return this.field(body, label, i);
  }
  range(body, label, val, min, max, step, onChange) {
    const wrap = document.createElement('span'); wrap.style.display = 'flex'; wrap.style.gap = '6px'; wrap.style.alignItems = 'center';
    const i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = val;
    const o = document.createElement('span'); o.textContent = val; o.style.width = '36px'; o.style.textAlign = 'right';
    i.oninput = () => { o.textContent = i.value; };
    i.onchange = () => onChange(+i.value);
    wrap.append(i, o);
    this.field(body, label, wrap); return i;
  }
  text(body, label, val, onChange, list) {
    const i = document.createElement('input'); i.type = 'text'; i.value = val ?? '';
    if (list) i.setAttribute('list', list);
    i.onchange = () => onChange(i.value.trim());
    return this.field(body, label, i);
  }
  dropdown(body, label, val, options, onChange) {
    const s = document.createElement('select');
    for (const o of options) { const [v, n] = Array.isArray(o) ? o : [o, o]; const op = new Option(n, v); if (v === (val ?? '')) op.selected = true; s.add(op); }
    s.onchange = () => onChange(s.value);
    return this.field(body, label, s);
  }
  color(body, label, val, onChange) {
    const i = document.createElement('input'); i.type = 'color'; i.value = this.toHex(val);
    i.onchange = () => onChange(i.value);
    return this.field(body, label, i);
  }
  check(body, label, val, onChange) {
    const i = document.createElement('input'); i.type = 'checkbox'; i.checked = !!val;
    i.onchange = () => onChange(i.checked);
    return this.field(body, label, i);
  }
  button(body, text, cls, fn) {
    const b = document.createElement('button'); b.className = 'b ' + (cls || ''); b.textContent = text; b.onclick = fn; body.append(b); return b;
  }
  sep(body) { const d = document.createElement('div'); d.className = 'sep'; body.append(d); }
  toHex(c) { try { return '#' + new THREE.Color(c || '#cccccc').getHexString(); } catch (e) { return '#cccccc'; } }

  matNames() { return Object.keys(this.model.materialen || {}); }
  matColor(name) { return this.model.materialen?.[name]?.kleur || (name?.startsWith?.('#') ? name : '#ffffff'); }

  // eigen materiaal voor één ruimte/object, zodat de kleur niet ook bij andere ruimtes verandert
  ownMat(base, key, kleur) {
    const mats = (this.model.materialen ||= {});
    const src = mats[base] || (base?.startsWith('#') ? { kleur: base } : {});
    mats[key] = { ...src, kleur };
    return key;
  }

  entityList() {
    if (this.el.querySelector('#h3d-ents')) return 'h3d-ents';
    const dl = document.createElement('datalist'); dl.id = 'h3d-ents';
    for (const [id, st] of Object.entries(this.hass.states)) dl.append(new Option(st.attributes?.friendly_name || id, id));
    this.el.append(dl);
    return 'h3d-ents';
  }

  renderSel(body) {
    const s = this.sel;
    if (!s) {
      body.innerHTML = `<h3>Bewerken</h3><div class="hint">Tik op een apparaat, wand, vloer of meubel om het aan te passen.<br><br>
        Apparaten kun je verslepen. Nieuwe dingen voeg je toe via <b>Toevoegen</b>.<br><br>
        Vergeet niet op <b>Opslaan</b> te drukken.</div>`;
      return;
    }
    if (s.type === 'ent') return this.renderEnt(body, s.def);
    if (s.type === 'wall') return this.renderWall(body, s);
    if (s.type === 'room') return this.renderRoom(body, s);
    if (s.type === 'obj') return this.renderObj(body, s);
  }

  renderEnt(body, d) {
    const st = this.hass.states[d.entity];
    body.innerHTML = `<h3>${esc(st?.attributes?.friendly_name || d.entity)}</h3><div class="hint">Sleep het icoon om te verplaatsen.</div>`;
    const domain = d.entity.split('.')[0];
    this.text(body, 'Entiteit', d.entity, v => v && this.change(() => { d.entity = v; }), this.entityList());
    const f = this.c._floors.find(x => x.id === d.verdieping);
    this.dropdown(body, 'Verdieping', d.verdieping, [...this.c._floors.map(x => [x.id, x.naam]), ['buiten', 'Buiten']], v => this.change(() => { d.verdieping = v; }));
    this.range(body, 'Hoogte (m)', d.pos[2], 0, f ? Math.max(2, (f.plafond || 2.6)) : 6, 0.05, v => this.change(() => { d.pos = [d.pos[0], d.pos[1], v]; }));
    const g = document.createElement('div'); g.className = 'grid2'; body.append(g);
    this.num(g, 'x', d.pos[0], v => this.change(() => { d.pos = [v, d.pos[1], d.pos[2]]; }));
    this.num(g, 'y', d.pos[1], v => this.change(() => { d.pos = [d.pos[0], v, d.pos[2]]; }));
    if (domain === 'light') {
      this.dropdown(body, 'Armatuur', d.armatuur || 'plafond', FIXTURES, v => this.change(() => { d.armatuur = v; }));
      this.range(body, 'Lichtsterkte', d.sterkte ?? '', 0, 40, 1, v => this.change(() => { d.sterkte = v; }));
      this.check(body, 'Geeft licht in 3D', d.licht !== false, v => this.change(() => { if (v) delete d.licht; else d.licht = false; }));
    }
    this.dropdown(body, 'Bij 1x tikken', d.tik || '', [['', 'standaard'], ['toggle', 'aan/uit'], ['info', 'details'], ['geen', 'niets']], v => this.change(() => { if (v) d.tik = v; else delete d.tik; }));
    this.check(body, 'Waarde tonen', d.toon === 'waarde', v => this.change(() => { d.toon = v ? 'waarde' : 'status'; }));
    this.sep(body);
    this.button(body, 'Verwijderen', 'd', () => this.change(() => { this.model.entiteiten = this.model.entiteiten.filter(x => x !== d); }, false));
  }

  renderWall(body, s) {
    const w = s.def;
    if (w.type === 'vlak') {
      body.innerHTML = '<h3>Dakvlak</h3><div class="hint">Schuine dakvlakken zijn hier (nog) niet aan te passen.</div>';
      this.dropdown(body, 'Materiaal', w.materiaal || 'dakpannen', this.matNames(), v => this.change(() => { w.materiaal = v; }));
      return;
    }
    const len = r2(Math.hypot(w.naar[0] - w.van[0], w.naar[1] - w.van[1]));
    body.innerHTML = `<h3>Wand</h3><div class="hint">Lengte ${len} m${s.s != null ? ` · aangetikt op ${s.s} m vanaf het begin` : ''}</div>`;
    this.num(body, 'Dikte (m)', w.dikte ?? 0.15, v => this.change(() => { w.dikte = v; }), 0.01, 0.02);
    if (!w.profiel) this.num(body, 'Hoogte (m)', w.hoogte ?? 2.6, v => this.change(() => { w.hoogte = v; }), 0.05, 0.1);
    this.check(body, 'Glaswand', w.glas, v => this.change(() => { if (v) w.glas = true; else delete w.glas; }));
    this.dropdown(body, 'Buitenkant', w.gevel || 'gevel', this.matNames(), v => this.change(() => { w.gevel = v; }));
    this.sep(body);
    const h = document.createElement('div'); h.innerHTML = '<b>Ramen en deuren</b>'; body.append(h);
    (w.openingen || []).forEach((o, i) => {
      const box = document.createElement('div'); box.className = 'op'; body.append(box);
      const type = o.type || (o.borst > 0 ? 'raam' : 'deur');
      box.innerHTML = `<div class="r"></div><div class="r" style="margin-top:4px"></div>`;
      const [r1, rr2] = box.querySelectorAll('.r');
      const sel = document.createElement('select');
      for (const t of ['raam', 'deur', 'glasdeur', 'opening']) sel.add(new Option(t, t, false, t === type));
      sel.onchange = () => this.change(() => { o.type = sel.value; if (sel.value !== 'raam') o.borst = 0; else if (!(o.borst > 0)) { o.borst = 0.8; o.hoogte = Math.min(o.hoogte, 1.4); } });
      const del = document.createElement('button'); del.className = 'b d'; del.textContent = '✕';
      del.onclick = () => this.change(() => { w.openingen.splice(i, 1); });
      r1.append(sel, del);
      const mk = (lbl, key, step = 0.05) => {
        const i2 = document.createElement('input'); i2.type = 'number'; i2.step = step; i2.value = o[key] ?? 0; i2.title = lbl;
        i2.onchange = () => this.change(() => { o[key] = +i2.value; });
        const sp = document.createElement('span'); sp.textContent = lbl; sp.style.opacity = '.7'; sp.style.fontSize = '11px';
        rr2.append(sp, i2);
      };
      mk('vanaf', 'op'); mk('breed', 'breedte');
      if (type === 'raam') mk('borst', 'borst');
      mk('hoog', 'hoogte');
    });
    const g = document.createElement('div'); g.className = 'grid2'; body.append(g);
    const at = s.s != null ? s.s : len / 2;
    const add = (kind) => this.change(() => {
      const o = kind === 'raam' ? { op: 0, breedte: 1.0, borst: 0.8, hoogte: 1.3 } : { op: 0, breedte: 0.85, hoogte: 2.1, type: 'deur' };
      o.op = r2(Math.max(0.05, Math.min(len - o.breedte - 0.05, at - o.breedte / 2)));
      (w.openingen ||= []).push(o);
    });
    this.button(g, '+ Raam hier', '', () => add('raam'));
    this.button(g, '+ Deur hier', '', () => add('deur'));
    this.sep(body);
    this.button(body, 'Wand verwijderen', 'd', () => this.change(() => {
      const f = s.floor; f.wanden = f.wanden.filter(x => x !== w);
    }, false));
  }

  renderRoom(body, s) {
    const r = s.def, f = s.floor;
    body.innerHTML = `<h3>${esc(r.naam)}</h3><div class="hint">${esc(f.naam)}</div>`;
    this.text(body, 'Naam', r.naam, v => this.change(() => { r.naam = v; }));
    const areas = Object.values(this.hass.areas || {}).map(a => [a.area_id, a.name]).sort((a, b) => a[1].localeCompare(b[1]));
    this.dropdown(body, 'HA-ruimte', r.area || '', [['', '— geen —'], ...areas], v => this.change(() => { if (v) r.area = v; else delete r.area; }));
    this.dropdown(body, 'Vloer', r.vloer || 'parket', this.matNames(), v => this.change(() => { r.vloer = v; }));
    this.color(body, 'Vloerkleur', this.matColor(r.vloer), v => this.change(() => { r.vloer = this.ownMat(r.vloer, `vloer_${r.id}`, v); }));
    this.dropdown(body, 'Wanden', r.wand || 'stuc', this.matNames(), v => this.change(() => { r.wand = v; }));
    this.color(body, 'Wandkleur', this.matColor(r.wand), v => this.change(() => { r.wand = this.ownMat(r.wand, `wand_${r.id}`, v); }));
    this.sep(body);
    this.button(body, 'Ruimte verwijderen', 'd', () => this.change(() => { f.ruimtes = f.ruimtes.filter(x => x !== r); }, false));
  }

  renderObj(body, s) {
    const o = s.def, f = s.floor;
    body.innerHTML = `<h3>${esc(o.naam || (o.type === 'trap' ? 'Trap' : 'Meubel'))}</h3>`;
    if (o.type === 'blok') this.text(body, 'Naam', o.naam, v => this.change(() => { o.naam = v; }));
    this.num(body, 'Hoogte (m)', o.hoogte, v => this.change(() => { o.hoogte = v; }), 0.05, 0.01);
    if (o.type === 'blok') this.num(body, 'Boven vloer (m)', o.z || 0, v => this.change(() => { o.z = v; }), 0.05, 0);
    if (o.type === 'trap') this.dropdown(body, 'Loopt omhoog naar', o.richting || '+y', [['+y', 'achteren'], ['-y', 'voren'], ['+x', 'rechts'], ['-x', 'links']], v => this.change(() => { o.richting = v; }));
    const g = document.createElement('div'); g.className = 'grid2'; body.append(g);
    this.num(g, 'x', o.van[0], v => this.change(() => { const dx = v - o.van[0]; o.van = [v, o.van[1]]; o.tot = [r2(o.tot[0] + dx), o.tot[1]]; }));
    this.num(g, 'y', o.van[1], v => this.change(() => { const dy = v - o.van[1]; o.van = [o.van[0], v]; o.tot = [o.tot[0], r2(o.tot[1] + dy)]; }));
    this.num(g, 'breedte', r2(o.tot[0] - o.van[0]), v => this.change(() => { o.tot = [r2(o.van[0] + v), o.tot[1]]; }));
    this.num(g, 'diepte', r2(o.tot[1] - o.van[1]), v => this.change(() => { o.tot = [o.tot[0], r2(o.van[1] + v)]; }));
    this.dropdown(body, 'Materiaal', o.materiaal || 'wit', this.matNames(), v => this.change(() => { o.materiaal = v; }));
    this.color(body, 'Kleur', this.matColor(o.materiaal), v => this.change(() => { o.materiaal = this.ownMat(o.materiaal, `obj_${Date.now().toString(36)}`, v); }));
    this.sep(body);
    this.button(body, 'Verwijderen', 'd', () => this.change(() => { f.objecten = f.objecten.filter(x => x !== o); }, false));
  }

  renderAdd(body) {
    const f = this.floor();
    body.innerHTML = `<h3>Toevoegen</h3><div class="hint">Op: <b>${esc(f.naam)}</b> (kies links een andere verdieping)</div>`;
    const placed = new Set((this.model.entiteiten || []).map(e => e.entity));
    const wrap = document.createElement('div'); body.append(wrap);
    const inp = this.text(wrap, 'Apparaat', '', () => {}, this.entityList());
    inp.placeholder = 'zoek entiteit…';
    this.button(body, '📍 Plaatsen in het huis', 'p', () => {
      const id = inp.value.trim();
      if (!this.hass.states[id]) { this.flash('Kies eerst een bestaande entiteit'); return; }
      this.startTool('ent', { entity: id });
    });
    // voorstel: lampen in HA die nog niet geplaatst zijn
    const todo = Object.keys(this.hass.states).filter(id => /^(light|climate|cover|fan|media_player)\./.test(id) && !placed.has(id));
    if (todo.length) {
      const h = document.createElement('div'); h.className = 'hint'; h.style.marginTop = '12px';
      h.textContent = 'Nog niet geplaatst:'; body.append(h);
      const list = document.createElement('div'); list.className = 'list'; body.append(list);
      for (const id of todo.slice(0, 40)) {
        const it = document.createElement('div'); it.className = 'it';
        it.innerHTML = `<span>${esc(this.hass.states[id].attributes.friendly_name || id)}</span><span style="opacity:.5">plaats ›</span>`;
        it.onclick = () => this.startTool('ent', { entity: id });
        list.append(it);
      }
    }
    this.sep(body);
    const g = document.createElement('div'); g.className = 'grid2'; body.append(g);
    this.button(g, '▭ Wand tekenen', '', () => this.startTool('wall'));
    this.button(g, '⬠ Ruimte tekenen', '', () => this.startTool('room'));
    this.button(g, '▣ Meubel / blok', '', () => this.startTool('blok'));
    const h2 = document.createElement('div'); h2.className = 'hint';
    h2.innerHTML = 'Ramen en deuren: tik op een wand (tabblad Selectie) en kies <b>+ Raam hier</b> of <b>+ Deur hier</b>.';
    body.append(h2);
  }

  renderMat(body) {
    body.innerHTML = `<h3>Materialen</h3><div class="hint">Kleur en textuur gelden voor alles wat dit materiaal gebruikt. Eigen afbeelding: zet hem in de texturenmap en typ de bestandsnaam.</div>`;
    const mats = (this.model.materialen ||= {});
    for (const [name, def] of Object.entries(mats)) {
      const box = document.createElement('div'); box.className = 'op'; body.append(box);
      box.innerHTML = `<div class="r" style="justify-content:space-between"><b>${esc(name)}</b></div><div class="r" style="margin-top:4px"></div>`;
      const row = box.querySelectorAll('.r')[1];
      const c = document.createElement('input'); c.type = 'color'; c.value = this.toHex(def.kleur || '#ffffff');
      c.onchange = () => this.change(() => { def.kleur = c.value; });
      const t = document.createElement('input'); t.type = 'text'; t.value = def.textuur || ''; t.setAttribute('list', 'h3d-tex'); t.placeholder = 'geen textuur'; t.style.width = '120px';
      t.onchange = () => this.change(() => { if (t.value.trim()) def.textuur = t.value.trim(); else delete def.textuur; });
      const sc = document.createElement('input'); sc.type = 'number'; sc.step = 0.1; sc.value = def.schaal ?? 1; sc.title = 'schaal'; sc.style.width = '56px';
      sc.onchange = () => this.change(() => { def.schaal = +sc.value; });
      row.append(c, t, sc);
    }
    if (!this.el.querySelector('#h3d-tex')) {
      const dl = document.createElement('datalist'); dl.id = 'h3d-tex';
      BUILTIN_TEX.filter(Boolean).forEach(x => dl.append(new Option(x, x)));
      this.el.append(dl);
    }
    const g = document.createElement('div'); g.className = 'grid2'; body.append(g);
    const nm = document.createElement('input'); nm.type = 'text'; nm.placeholder = 'naam nieuw materiaal'; g.append(nm);
    this.button(g, '+ Materiaal', '', () => { const n = nm.value.trim().replace(/\s+/g, '_'); if (n && !mats[n]) this.change(() => { mats[n] = { kleur: '#cccccc' }; }); });
  }

  renderSet(body) {
    const st = (this.model.instellingen ||= {});
    body.innerHTML = '<h3>Instellingen</h3>';
    this.range(body, 'Noorden (°)', st.noord || 0, 0, 359, 1, v => this.change(() => { st.noord = v; }));
    const h = document.createElement('div'); h.className = 'hint'; h.textContent = 'Draai tot de schaduwen kloppen met de werkelijkheid.'; body.append(h);
    this.range(body, 'Lage wanden (m)', st.wand_laag ?? 0.5, 0.1, 1.5, 0.05, v => this.change(() => { st.wand_laag = v; }));
    const weathers = Object.keys(this.hass.states).filter(id => id.startsWith('weather.'));
    this.dropdown(body, 'Weer', st.weer || '', weathers, v => this.change(() => { st.weer = v; }));
    const temps = Object.entries(this.hass.states).filter(([id, s]) => id.startsWith('sensor.') && s.attributes.device_class === 'temperature').map(([id, s]) => [id, s.attributes.friendly_name || id]);
    this.dropdown(body, 'Buitentemp.', st.buitentemperatuur || '', [['', '— van weer —'], ...temps], v => this.change(() => { if (v) st.buitentemperatuur = v; else delete st.buitentemperatuur; }));
    this.dropdown(body, 'Start op', st.start || 'alles', [['alles', 'Alles'], ...this.c._floors.map(f => [f.id, f.naam])], v => this.change(() => { st.start = v; }));
    const i = document.createElement('div'); i.className = 'hint'; i.style.marginTop = '14px';
    i.innerHTML = `Opslaan gaat via <code>${esc(this.c._config.opslaan)}</code>.`;
    body.append(i);
  }
}
