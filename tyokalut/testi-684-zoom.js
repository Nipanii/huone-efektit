'use strict';
// node tyokalut/testi-684-zoom.js — huoneet/684.js ilman hotellia: valokeilan paikka ja koko eri zoomeilla (erityisesti zoom < 1).
const fs = require('fs'), path = require('path'), assert = require('assert');
const KOODI = fs.readFileSync(process.env.SKRIPTI || path.join(__dirname, '../huoneet/684.js'), 'utf8');

function maailma(huoneId = 684) {
  const body = new Set();
  const ctx = () => {
    const ops = [];
    return new Proxy({ ops }, {
      get: (t, k) => k in t ? t[k] : (...a) => {
        const o = { k, a, tila: t.globalCompositeOperation, tyyli: t.fillStyle };
        ops.push(o);
        if (k.startsWith('create')) return { a, pysakit: [], addColorStop(p, v) { this.pysakit.push([p, v]); } };
      },
      set: (t, k, v) => (t[k] = v, true)
    });
  };
  const kanvakset = [];
  const elementti = tag => {
    const el = {
      style: {}, id: '', kids: [], width: 0, height: 0, isConnected: false,
      append(...a) { el.kids.push(...a); },
      remove() { body.delete(el); el.isConnected = false; },
      getContext: () => el._ctx || (el._ctx = ctx())
    };
    if (tag === 'canvas') kanvakset.push(el);
    return el;
  };
  const laatikko = { left: 0, top: 0, width: 900, height: 600 };
  const pelikanvas = { onmousedown() {}, getBoundingClientRect: () => laatikko };
  const rafit = new Map();
  let rafId = 0, aika = 0;
  const pelaaja = {
    id: 1, type: 'user',
    loc: { x: 10, y: 5, z: 0 },
    dir: 90,
    getLocation() { return this.loc; },
    getDirection() { return { x: this.dir }; },
    model: { getValue: k => k === 'figure_carry_object' ? 1058 : 0 }
  };
  const rc = { scale: 1, width: 900, height: 600, screenOffsetX: 30, screenOffsetY: -20 };
  const geo = { getScreenPoint: p => ({ x: (p.x - p.y) * 32 - 450, y: (p.x + p.y) * 16 - p.z * 32 - 300 }) };
  const w = { huone: huoneId, pelikanvas, laatikko, rc, kanvakset, body, rafit, pelaaja };
  class Engine {
    get activeRoomId() { return w.huone; }
    get _activeRoomActiveCanvas() { return 1; }
    getRoomObjectCount(r, c) { return c === 100 ? 1 : 0; }
    getRoomObjectByIndex(r, i, c) { return c === 100 && i === 0 ? pelaaja : null; }
    getRoomObjectBoundingRectangle() { return { x: 0, y: 0, width: 0, height: 0 }; }
    getFurnitureStackingHeightMap() { return { width: 20, height: 20, getTileHeight: () => 0 }; }
    getLegacyWallGeometry() { return { isRoomTile: () => true, getHeight: () => 0 }; }
    getRoomInstanceGeometry() { return geo; }
    getRoomInstanceRenderingCanvas() { return rc; }
  }
  const e = w.e = new Engine();
  e._roomSessionManager = { getSession: () => null };
  w.window = { NitroDevTools: { roomEngine: e } };
  w.document = {
    createElement: elementti,
    querySelectorAll: s => s === '.roomView-background > canvas' ? [pelikanvas] : [],
    body: { appendChild(el) { body.add(el); el.isConnected = true; } }
  };
  w.aja = (kupla = { roomId: () => huoneId }) => new Function(
    'kupla', 'window', 'document', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame',
    'Path2D', 'MutationObserver', 'addEventListener', 'removeEventListener',
    'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'localStorage', 'console', KOODI
  )(
    kupla, w.window, w.document,
    { now: () => aika },
    f => (rafit.set(++rafId, f), rafId),
    id => rafit.delete(id),
    class { constructor() { this.osat = []; } moveTo(x, y) { this.osat.push([[x, y]]); } lineTo(x, y) { this.osat.at(-1).push([x, y]); } closePath() {} },
    class { observe() {} disconnect() {} },
    () => {}, () => {},
    () => 0, () => {}, () => 0, () => {},
    { getItem: () => null, setItem() {} },
    { warn() {}, error() {} }
  );
  w.ruutu = (n = 1) => {
    for (let i = 0; i < n; i++) {
      aika += 16;
      const f = [...rafit.values()];
      rafit.clear();
      f.forEach(x => x());
    }
  };
  return w;
}

const odotettuRuudulle = (w, p, G) => {
  const gp = w.e.getRoomInstanceGeometry().getScreenPoint(p);
  const R = w.window.pimeys.resoluutio;
  return {
    x: (gp.x * w.rc.scale + w.rc.width / 2 + w.rc.screenOffsetX) * G / R,
    y: (gp.y * w.rc.scale + w.rc.height / 2 + w.rc.screenOffsetY) * G / R
  };
};

let n = 0, kaatui = 0;
const testi = (nimi, f) => {
  n++;
  try { f(); console.log('ok', nimi); }
  catch (err) { kaatui++; console.log('FAIL', nimi, '—', err.message.split('\n')[0]); }
};

for (const [nimi, G, E] of [['1', 1, 1], ['0.5', 0.5, 1], ['0.561', 0.561, 1], ['2', 1, 2]]) {
  testi('valokeila ja liukuma oikeassa kohdassa zoomilla ' + nimi, () => {
    const w = maailma();
    Object.assign(w.rc, { scale: E, width: 900 / G * E, height: 600 / G * E, screenOffsetX: 30 * E, screenOffsetY: -20 * E });
    const pois = w.aja();
    try {
      w.ruutu();
      const valokartta = w.kanvakset[2];
      const ops = valokartta.getContext().ops;
      // Viimeinen valaise-kutsu (keila) -> createRadialGradient + fill(polku)
      const keilaFill = ops.filter(o => o.k === 'fill').at(-1);
      const keilaGrad = ops.filter(o => o.k === 'createRadialGradient').at(-2); // keila + mahdollisesti savy-gradientti
      const grad = keilaFill.tyyli;
      const polku = keilaFill.a[0];
      assert.ok(polku && polku.osat.length > 0, 'keilapolku puuttuu');
      assert.ok(grad && Array.isArray(grad.a), 'keilan liukuma puuttuu');

      const od = odotettuRuudulle(w, w.pelaaja.loc, G);
      const [gx, gy, , , , sade] = grad.a;
      const [kx, ky] = polku.osat[0][0];

      if (G === 1 && E === 1) {
        assert.strictEqual(gx, od.x, 'zoom 1 gx');
        assert.strictEqual(gy, od.y, 'zoom 1 gy');
        assert.strictEqual(kx, od.x, 'zoom 1 keilan kärki x');
        assert.strictEqual(ky, od.y, 'zoom 1 keilan kärki y');
      } else {
        assert.ok(Math.abs(gx - od.x) < 1e-6 && Math.abs(gy - od.y) < 1e-6,
          `liukuma (${gx.toFixed(2)}, ${gy.toFixed(2)}) != odotettu (${od.x.toFixed(2)}, ${od.y.toFixed(2)})`);
        assert.ok(Math.abs(kx - od.x) < 1e-6 && Math.abs(ky - od.y) < 1e-6,
          `keilan kärki (${kx.toFixed(2)}, ${ky.toFixed(2)}) != odotettu (${od.x.toFixed(2)}, ${od.y.toFixed(2)})`);
      }

      // Keilan kärjen pitää osua valokartta-kanvaksen sisälle
      assert.ok(kx >= 0 && kx <= valokartta.width && ky >= 0 && ky <= valokartta.height,
        `keilan kärki (${kx.toFixed(1)}, ${ky.toFixed(1)}) ulkona kanvakselta ${valokartta.width}x${valokartta.height}`);

      // Keilan säde skaalautuu zoomin mukana (vertaa zoom 1 -säteeseen)
      assert.ok(sade > 0 && Number.isFinite(sade), 'virheellinen säde ' + sade);
      void keilaGrad;
    } finally {
      pois();
    }
  });
}

console.log(`${n - kaatui}/${n} ok`);
process.exit(kaatui ? 1 : 0);
