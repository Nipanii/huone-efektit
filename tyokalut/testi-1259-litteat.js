// tyokalut/testi-1259-litteat.js — tarkistaa, että maan tasaiset kalusteet (lammikko ym.) piirtyvät auton alle ja palautuvat purussa,
// että pystyt esineet (puu, penkki, lippu, grilli, bensapumppu, vesiputous) eivät muutu, ja että töötin mykistysnappi on rallin paneelissa.
// Ajo: node tyokalut/testi-1259-litteat.js [työpuu]
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JUURI = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const Ajo = require(path.join(JUURI, 'huoneet', '1259-sim.js'));
const Piirto = require(path.join(JUURI, 'huoneet', '1259-piirto.js'));

function luoElementti(tagi = 'div') {
  const kuuntelijat = new Map();
  const el = {
    tagName: tagi.toUpperCase(),
    className: '',
    textContent: '',
    title: '',
    type: '',
    style: { cssText: '', display: '', opacity: '', transform: '' },
    children: [],
    parentNode: null,
    attributes: new Map(),
    ownerDocument: null,
    appendChild(lapsi) {
      if (!lapsi) return lapsi;
      if (lapsi.parentNode && lapsi.parentNode !== el) {
        lapsi.parentNode.removeChild(lapsi);
      }
      lapsi.parentNode = el;
      el.children.push(lapsi);
      return lapsi;
    },
    insertBefore(lapsi, ennen) {
      if (!lapsi) return lapsi;
      if (lapsi.parentNode && lapsi.parentNode !== el) {
        lapsi.parentNode.removeChild(lapsi);
      }
      const i = ennen ? el.children.indexOf(ennen) : -1;
      lapsi.parentNode = el;
      if (i >= 0) el.children.splice(i, 0, lapsi);
      else el.children.push(lapsi);
      return lapsi;
    },
    removeChild(lapsi) {
      const i = el.children.indexOf(lapsi);
      if (i >= 0) {
        el.children.splice(i, 1);
        lapsi.parentNode = null;
      }
      return lapsi;
    },
    remove() {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
    setAttribute(k, v) { el.attributes.set(k, String(v)); },
    getAttribute(k) { return el.attributes.get(k); },
    addEventListener(nimi, fn) {
      if (!kuuntelijat.has(nimi)) kuuntelijat.set(nimi, []);
      kuuntelijat.get(nimi).push(fn);
    },
    removeEventListener(nimi, fn) {
      const l = kuuntelijat.get(nimi);
      if (!l) return;
      const i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    },
    click() {
      const ev = { preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
      for (const fn of (kuuntelijat.get('click') || []).slice()) fn(ev);
    },
    querySelector(sel) {
      const luokka = sel.startsWith('.') ? sel.slice(1) : null;
      for (const c of el.children) {
        if (luokka && String(c.className || '').split(/\s+/).includes(luokka)) return c;
        const r = c.querySelector(sel);
        if (r) return r;
      }
      return null;
    },
    getContext() {
      return { drawImage() {}, clearRect() {}, fillRect() {}, getImageData() { return { data: new Uint8ClampedArray(4) }; }, putImageData() {} };
    },
  };
  return el;
}

function luoDoc() {
  const doc = {
    body: null,
    activeElement: null,
    createElement(tagi) {
      const el = luoElementti(tagi);
      el.ownerDocument = doc;
      return el;
    },
    addEventListener() {}, removeEventListener() {},
    querySelector(sel) {
      return doc.body ? doc.body.querySelector(sel) : null;
    },
  };
  doc.body = doc.createElement('body');
  return doc;
}

function V(x, y, z = 0) { this.x = x; this.y = y; this.z = z; }
function Tex() {}
Tex.from = () => new Tex();

function luoKaluste(id, type, x, y, z, opt = {}) {
  const d = opt.d || 0;
  const sx = opt.sx || 1;
  const sy = opt.sy || 1;
  const sz = opt.sz !== undefined ? opt.sz : 0;
  const sprite = {
    texture: new Tex(),
    offsetX: opt.offsetX || 0,
    offsetY: opt.offsetY || 0,
    visible: true,
    relativeDepth: opt.relativeDepth !== undefined ? opt.relativeDepth : 0,
    flipH: false,
    flipV: false,
    updates: 0,
    increaseUpdateCounter() { this.updates++; },
  };
  const vis = {
    sprites: [sprite],
    updateSpriteCounter: 0,
    update(geo) {
      // Kuten Nitro: päivitetään vain sisäisesti
      if (this._omaUpdate) this._omaUpdate(geo);
    },
  };
  const arvot = { furniture_size_x: sx, furniture_size_y: sy, furniture_size_z: sz };
  const loc = new V(x, y, z);
  return {
    id,
    type,
    getLocation: () => loc,
    setLocation: v => { loc.x = v.x; loc.y = v.y; loc.z = v.z; },
    getDirection: () => new V(d * 45, 0, 0),
    setDirection: () => {},
    getState: () => 0,
    model: { getValue: k => arvot[k] },
    visualization: vis,
    _sprite: sprite,
  };
}

const haetut = [];   // osoitteet, joista peli yritti hakea kuvia
function ajaAjopeli(kalusteet) {
  const doc = luoDoc();
  const widgets = doc.createElement('div');
  widgets.className = 'nitro-room-widgets';
  doc.body.appendChild(widgets);

  const kaluMap = new Map(kalusteet.map(o => [o.id, o]));
  const rm = { update() {} };
  const e = {
    activeRoomId: 1259,
    _roomManager: rm,
    _roomSessionManager: { getSession: () => ({ ownRoomIndex: -1, userDataManager: { getUserDataByIndex: () => null } }) },
    getRoomObjects: (r, c) => (c === 10 ? [...kaluMap.values()] : []),
    getRoomObject: (r, id, c) => (c === 10 ? kaluMap.get(id) || null : null),
    getRoomInstanceRenderingCanvas: () => null,
    getRoomInstanceGeometry: () => null,
    getRoomInstanceRenderingCanvasScale: () => 1,
    updateRoomCameras() {},
  };

  let aika = 2000;
  const ctx = {
    document: doc,
    A1259: Ajo,
    A1259Piirto: Piirto,
    A1259_PALVELIMET: [],
    NitroDevTools: { roomEngine: e },
    performance: { now: () => aika },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: () => 1,
    clearTimeout() {},
    addEventListener() {},
    removeEventListener() {},
    fetch: u => { haetut.push(String(u && u.url || u)); return Promise.reject(new Error('ei verkkoa testissä')); },
    console: { log() {}, warn() {}, error() {} },
    Map, Set, Math, Number, String, Object, Array, Promise, RegExp, Date, JSON, URL, Uint8Array, DataView, TextDecoder, Blob,
    encodeURIComponent, isFinite,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  const koodi = fs.readFileSync(path.join(JUURI, 'huoneet', '1259-ajopeli.js'), 'utf8');
  const puraFn = vm.runInNewContext('(function(){\n' + koodi + '\n})', ctx, { filename: '1259-ajopeli.js' })();

  // Ajetaan ruutu kerran, jotta siistiReunat() suoritetaan.
  rm.update();
  // Ajetaan jokaisen kalusteen visualization.update({ scale: 64 }), kuten client piirtokierroksella tekee.
  for (const o of kalusteet) o.visualization.update({ scale: 64 });

  return {
    pura() { puraFn(); },
    paivitaUudestaan() {
      aika += 2000;
      rm.update();
      for (const o of kalusteet) o.visualization.update({ scale: 64 });
    },
    api: ctx.a1259,
  };
}

let vikoja = 0;
function tarkista(nimi, fn) {
  try {
    const lisatieto = fn();
    console.log('ok   ' + nimi + (lisatieto ? ' -- ' + lisatieto : ''));
  } catch (err) {
    vikoja++;
    console.log('VIKA ' + nimi + ' -- ' + err.message);
  }
}

// ---- (a) Maan tasaiset kalusteet auton alle ja palautus purussa
// ---- (b) Pystyt esineet eivät muutu
const kalusteet = [
  // Litteät maan tasolla
  luoKaluste(1, 'dream_c24_puddle', 14, 38, 0.03, { sx: 1, sy: 1, sz: 0, offsetY: -20 }),
  luoKaluste(2, 'jungle_c16_watertile', 26, 13, 0.02, { sx: 2, sy: 2, sz: 0, offsetY: -24 }),
  luoKaluste(3, 'bw_water_2', 25, 5, 0.02, { sx: 2, sy: 2, sz: 0, offsetY: -38 }),
  luoKaluste(4, 'dino_c15_floor', 10, 10, 0, { sx: 2, sy: 2, sz: 0, offsetY: -19 }),
  luoKaluste(5, 'country_grass', 12, 12, 0, { sx: 2, sy: 2, sz: 0.01, offsetY: -20 }),
  // Pystyt ja korkeat esineet
  luoKaluste(10, 'xmas_c15_alpinetree', 15, 20, 0.02, { sx: 1, sy: 1, sz: 1.0, offsetY: -210 }),
  luoKaluste(11, 'val14_bench', 8, 22, 0.03, { sx: 2, sy: 1, sz: 1.0, offsetY: -56 }),
  luoKaluste(12, 'circus_c24_flags', 11, 22, 0.03, { sx: 1, sy: 1, sz: 2.5, offsetY: -110 }),
  luoKaluste(13, 'summer_grill*2', 9, 25, 0.03, { sx: 2, sy: 1, sz: 0, offsetY: -72 }),
  luoKaluste(14, 'benzine_blauw', 30, 30, 0.03, { sx: 1, sy: 1, sz: 0, offsetY: -160 }),
  luoKaluste(15, 'hcity_chuteeauface', 24, 5, 3.3, { sx: 1, sy: 1, sz: 0, offsetY: -96 }),
  luoKaluste(16, 'country_grass', 2, 2, 10.2, { sx: 2, sy: 2, sz: 0.01, offsetY: -20 }),
];

// Hiekkapalassa on kaksi kerrosta: ääriviiva (9) ja pinta (5), kuten kalusteen omassa tiedostossa
const hiekka2 = luoKaluste(6, 'dino_c15_floor', 14, 10, 0, { sx: 2, sy: 2, sz: 0, offsetY: -19, relativeDepth: 9 });
const pinta = Object.assign({}, hiekka2._sprite, { relativeDepth: 5 }); hiekka2.visualization.sprites.push(pinta); kalusteet.push(hiekka2);
// Kaksi kerrosta, jotka molemmat pitää siirtää: järjestys ei saa vaihtua eikä tasoittua
const vesi2 = luoKaluste(7, 'bw_water_2', 27, 5, 0.02, { sx: 2, sy: 2, sz: 0, offsetY: -38, relativeDepth: 0.4 });
const vesipinta = Object.assign({}, vesi2._sprite, { relativeDepth: 0.1 }); vesi2.visualization.sprites.push(vesipinta); kalusteet.push(vesi2);

// Tiepala huoneen reunalla: oma siistitty kuva, muuten huoneen rajalle jää musta viiva
kalusteet.push(luoKaluste(8, 'Yvess5_MKart_Rue_Droit_1', 46, 24, 0.03, { d: 2, sx: 3, sy: 3, sz: 0.01, offsetY: -50 }));

const haku = id => kalusteet.find(o => o.id === id);
const ajo = ajaAjopeli(kalusteet);

tarkista('(a) lammikon ja litteiden syvyys on auton alla (> 0)', () => {
  const syvyydet = [1, 2, 3, 4, 5].map(id => [haku(id).type, haku(id)._sprite.relativeDepth]);
  for (const [nimi, syv] of syvyydet) {
    assert.ok(syv > 0, `${nimi} relativeDepth=${syv}, odotettiin > 0 (auton alla)`);
  }
  return syvyydet.map(([n, s]) => `${n}:${s}`).join(', ');
});

tarkista('(b) puu, penkki, lippu, grilli, bensapumppu, vesiputous ja mäkinurmi eivät muutu', () => {
  const eiSaaMuuttua = [10, 11, 12, 13, 14, 15, 16];
  for (const id of eiSaaMuuttua) {
    const o = haku(id);
    assert.strictEqual(o._sprite.relativeDepth, 0, `${o.type} (z=${o.getLocation().z}) muuttui: relativeDepth=${o._sprite.relativeDepth}`);
  }
  return eiSaaMuuttua.map(id => haku(id).type).join(', ');
});

tarkista('(e) tiepala huoneen reunalla käsitellään (musta ääriviiva pois)', () => {
  // Testissä ei ole kuvia. Reunan pala hakee siistittävän kuvansa vain, kun se pääsee omaan käsittelyynsä.
  const omat = haetut.filter(u => /Rue_Droit/.test(u));
  assert.ok(omat.length > 0, 'reunan tiepala ohitettiin: siistittyä kuvaa ei haettu');
  return omat[0].split('/').pop();
});

tarkista('(d) palan omien kerrosten järjestys säilyy (ääriviiva pinnan alla)', () => {
  assert.ok(hiekka2._sprite.relativeDepth > pinta.relativeDepth, `hiekka: ääriviiva ${hiekka2._sprite.relativeDepth}, pinta ${pinta.relativeDepth}`);
  assert.ok(vesi2._sprite.relativeDepth > vesipinta.relativeDepth, `vesi: alempi ${vesi2._sprite.relativeDepth}, ylempi ${vesipinta.relativeDepth}`);
  assert.ok(pinta.relativeDepth > 2 && vesipinta.relativeDepth > 2, 'pinnan pitää jäädä auton ja liekin alle');
  return `hiekka ${hiekka2._sprite.relativeDepth}/${pinta.relativeDepth}, vesi ${vesi2._sprite.relativeDepth}/${vesipinta.relativeDepth}`;
});

ajo.pura();

tarkista('(a) purku palauttaa litteiden alkuperäisen syvyyden (0)', () => {
  for (const id of [1, 2, 3, 4, 5]) {
    const o = haku(id);
    assert.strictEqual(o._sprite.relativeDepth, 0, `${o.type} ei palautunut purussa: relativeDepth=${o._sprite.relativeDepth}`);
  }
  return 'kaikki palautuivat arvoon 0';
});

// ---- (c) Mykistysnappi rallin paneelissa, vaihtaa tekstin ja mykistää
tarkista('(c) mykistysnappi on paneelissa, vaihtaa tekstin ja mykistää', () => {
  const doc = luoDoc();
  const juuri = doc.createElement('div');
  const paneeli = doc.createElement('kierros');
  paneeli.className = 'a1259-kierros';
  const kello = doc.createElement('kello');
  kello.className = 'a1259-kello';
  paneeli.appendChild(kello);
  juuri.appendChild(paneeli);
  doc.body.appendChild(juuri);

  const muisti = new Map();
  let audioLuonteja = 0;
  function ValeAudio() {
    audioLuonteja++;
    this.state = 'running';
    this.currentTime = 0;
    this.destination = {};
    this.createGain = () => ({ gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} });
    this.createBuffer = (k, n) => { const d = new Float32Array(n); return { getChannelData: () => d }; };
    this.createBufferSource = () => ({ playbackRate: {}, connect() {}, disconnect() {}, start() {}, stop() {} });
    this.close = () => {};
  }

  const ctx = {
    document: doc,
    localStorage: { getItem: k => (muisti.has(k) ? muisti.get(k) : null), setItem: (k, v) => muisti.set(k, String(v)) },
    AudioContext: ValeAudio,
    Map, Set, Math, Number, String, Object, Array, RegExp, isFinite,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  const tehosteKoodi = fs.readFileSync(path.join(JUURI, 'huoneet', '1259-tehosteet.js'), 'utf8');
  vm.runInNewContext(tehosteKoodi, ctx, { filename: '1259-tehosteet.js' });
  const teh = ctx.A1259Tehosteet.luo({ juuri });

  const nappi = paneeli.querySelector('.a1259-mykka');
  assert.ok(nappi, 'mykistysnappi (.a1259-mykka) puuttuu paneelista (.a1259-kierros)');
  assert.strictEqual(nappi.parentNode, paneeli, 'napin tulee olla suoraan paneelissa');
  assert.ok(paneeli.children.indexOf(nappi) < paneeli.children.indexOf(kello), 'napin tulee olla ennen kelloa muiden nappien yhteydessä');
  assert.strictEqual(nappi.textContent, 'Töötti: päällä', `odotettiin "Töötti: päällä", saatiin "${nappi.textContent}"`);
  assert.ok(/width:100%/.test(nappi.style.cssText), `napin leveyden tulee olla 100%, oli: ${nappi.style.cssText}`);

  teh.toot({ x: 10, y: 10, voima: 1 });
  assert.strictEqual(audioLuonteja, 1, 'äänen kuuluu soida kun mykistys ei ole päällä');

  nappi.click();
  assert.strictEqual(teh.mykka, true, 'klikkauksen pitää mykistää');
  assert.strictEqual(nappi.textContent, 'Töötti: pois', `odotettiin "Töötti: pois", saatiin "${nappi.textContent}"`);
  assert.strictEqual(muisti.get('a1259.mykka'), '1', 'valinnan pitää tallentua localStorageen');
  teh.toot({ x: 10, y: 10, voima: 1 });
  assert.strictEqual(audioLuonteja, 1, 'mykistettynä uutta ääntä ei saa soittaa');

  nappi.click();
  assert.strictEqual(teh.mykka, false, 'toisen klikkauksen pitää poistaa mykistys');
  assert.strictEqual(nappi.textContent, 'Töötti: päällä');
  assert.strictEqual(muisti.get('a1259.mykka'), '0');

  teh.pura();
  assert.strictEqual(paneeli.querySelector('.a1259-mykka'), null, 'purun pitää poistaa nappi paneelista');
  return 'nappi paneelissa, teksti vaihtuu, mykistys ja tallennus toimivat';
});

if (vikoja) {
  console.log(`\nEPÄONNISTUI: ${vikoja} vikaa`);
  process.exit(1);
}
console.log('\nKAIKKI LÄPI');
