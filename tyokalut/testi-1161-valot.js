'use strict';
// node tyokalut/testi-1161-valot.js — huoneet/1161.js ilman hotellia: valeclient, valeDOM ja canvas joka vain laskee kutsut.
const fs = require('fs'), path = require('path'), assert = require('assert');
const KOODI = fs.readFileSync(process.env.SKRIPTI || path.join(__dirname, '../huoneet/1161.js'), 'utf8');   // SKRIPTI=vanha versio -> näyttää mikä kaatuu

function maailma(huoneId = 1161) {
  const body = new Set();
  // Canvas kirjaa kutsut sekoitustilan ja täyttötyylin kanssa; liukuma ja polku muistavat koordinaattinsa.
  const ctx = () => { const ops = []; return new Proxy({ ops }, { get: (t, k) => k in t ? t[k] : (...a) => {
    const o = { k, a, tila: t.globalCompositeOperation, tyyli: t.fillStyle }; ops.push(o);
    if (k.startsWith('create')) return { a, pysakit: [], addColorStop(p, v) { this.pysakit.push([p, v]); } };
  }, set: (t, k, v) => (t[k] = v, true) }); };
  const kanvakset = [];
  const elementti = tag => { const el = { style: {}, id: '', kids: [], width: 0, height: 0, isConnected: false,
    append(...a) { el.kids.push(...a); }, remove() { body.delete(el); el.isConnected = false; }, getContext: () => el._ctx || (el._ctx = ctx()) }; if (tag === 'canvas') kanvakset.push(el); return el; };
  const laatikko = { left: 0, top: 0, width: 900, height: 600 };
  const pelikanvas = { onmousedown() {}, getBoundingClientRect: () => laatikko };
  const rafit = new Map(); let rafId = 0, aika = 0;
  const displaySprites = new WeakMap();
  const merkkaaPiirretty = sp => { displaySprites.set(sp, { objectSprite: sp, texture: sp.texture, x: 0, y: 0 }); return sp; };
  const lattiaSp = merkkaaPiirretty({ visible: true, tag: 'plane.floor@1', texture: { width: 64, height: 32 }, offsetX: 0, offsetY: 0, alpha: 255 });
  const huoneOlio = { id: -1, type: 'room', isReady: true, getLocation: () => ({ x: 0, y: 0, z: 0 }), visualization: { totalSprites: 1, getSprite: () => lattiaSp } };
  const kaluste = (id, type, x, y, dir = 90, state = 1, valmis = true) => {
    const sp = merkkaaPiirretty({ visible: true, texture: { width: 40, height: 80 }, offsetX: 0, offsetY: 0, alpha: 255 });
    const o = { id, type, loc: { x, y, z: 0 }, dir, state, isReady: valmis, sp,
      visualization: { asset: { name: valmis ? type : 'place_holder' }, totalSprites: 1, getSprite: () => o.sp },
      getLocation() { return this.loc; }, getDirection() { return { x: this.dir }; }, getState() { return this.state; } };
    return o;
  };
  const w = { hahmot: [], huone: huoneId, istuntoOn: true, varit: [], kalusteet: [kaluste(882493, 'spotlight', 5, 5), kaluste(882525, 'runway_umbrellalight', 10, 12),
    kaluste(1, 'runway_chair_2', 6, 6), kaluste(2, 'studio_amp1', 3, 3)], kaluste, body, rafit, lattiaSp, huoneOlio, displaySprites, merkkaaPiirretty };
  const rc = { scale: 1, width: 900, height: 600, screenOffsetX: 0, screenOffsetY: 0, _displaySprites: displaySprites };
  class Engine {
    get activeRoomId() { return w.huone; }
    updateObjectRoomColor(r, color, light, bgOnly) { w.varit.push([r, color, light, bgOnly]); return true; }
    getRoomOwnObject() { return { logic: { _targetColor: 0x0053F7, _targetLight: 76 }, model: { getValue: () => false } }; }
    getRoomObject(r, id, c) { return id === -1 && c === 0 ? w.huoneOlio : null; }
    getRoomObjects(r, c) { return c === 100 ? w.hahmot : w.kalusteet; }
    getRoomObjectBoundingRectangle(r, id) { const o = w.kalusteet.find(k => k.id === id); return { x: o.loc.x * 30, y: o.loc.y * 20, width: 40, height: 80 }; }
    getFurnitureStackingHeightMap() { return { width: 20, height: 20, getTileHeight: () => 0 }; }
    getLegacyWallGeometry() { return { isRoomTile: () => true, getHeight: () => 0 }; }
    getRoomInstanceGeometry() { return { getScreenPoint: p => ({ x: (p.x - p.y) * 32 - 450, y: (p.x + p.y) * 16 - p.z * 32 - 300 }) }; }
    getRoomInstanceRenderingCanvas() { return rc; }
  }
  const e = w.e = new Engine();
  e._roomSessionManager = { getSession: () => w.istuntoOn ? {} : null };
  w.rc = rc; w.kanvakset = kanvakset; w.virheita = 0;
  w.window = { NitroDevTools: { roomEngine: e } };
  w.document = { createElement: elementti, querySelectorAll: () => [pelikanvas], body: { appendChild(el) { body.add(el); el.isConnected = true; } } };
  w.aja = (kupla) => new Function('kupla', 'window', 'document', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'Path2D', 'console', KOODI)(
    kupla, w.window, w.document, { now: () => aika }, f => (rafit.set(++rafId, f), rafId), id => rafit.delete(id),
    class { constructor() { this.osat = []; } moveTo(x, y) { this.osat.push([[x, y]]); } lineTo(x, y) { this.osat.at(-1).push([x, y]); } closePath() {} }, { warn() {}, error: (...a) => { w.virhe = a; w.virheita++; } });
  w.ruutu = (n = 1) => { for (let i = 0; i < n; i++) { aika += 16; const f = [...rafit.values()]; rafit.clear(); f.forEach(x => x()); } };
  return w;
}

let n = 0;
let kaatui = 0;
const testi = (nimi, f) => { n++; try { f(); console.log('ok', nimi); } catch (e) { kaatui++; console.log('FAIL', nimi, '—', e.message.split('\n')[0]); } };

testi('vain spotti ja varjovalaisin ovat valoja', () => {
  const w = maailma(); w.aja({ roomId: () => 1161 }); w.ruutu();
  assert.strictEqual(w.virhe, undefined);
  assert.deepStrictEqual(w.window.valot1161.lahteet.map(l => l.tyyppi).sort(), ['runway_umbrellalight', 'spotlight']);
  assert.strictEqual(w.body.size, 1);
});
testi('ei piirretä uudelleen kun mikään ei muutu', () => {
  const w = maailma(); w.aja({ roomId: () => 1161 }); w.ruutu(200);   // 3,2 s, kartta rakennetaan monta kertaa
  assert.strictEqual(w.window.valot1161.piirrot, 1);
});
testi('siirto, kääntö, tila, lisäys ja poisto laskevat valot uudelleen', () => {
  const w = maailma(); w.aja({ roomId: () => 1161 }); w.ruutu(); const t = w.window.valot1161, spot = w.kalusteet[0];
  const muutos = (f) => { const ennen = t.piirrot; f(); w.ruutu(40); assert.strictEqual(t.piirrot, ennen + 1); };
  muutos(() => { spot.loc = { x: 8, y: 5, z: 0 }; }); assert.strictEqual(t.lahteet.find(l => l.id === 882493).x, 8);
  muutos(() => { spot.dir = 270; }); assert.strictEqual(t.lahteet.find(l => l.id === 882493).suunta, 270);
  muutos(() => { spot.state = 0; }); assert.ok(!t.lahteet.some(l => l.id === 882493));
  muutos(() => { spot.state = 1; }); assert.ok(t.lahteet.some(l => l.id === 882493));
  muutos(() => { w.kalusteet.push(w.kaluste(882999, 'spotlight', 2, 2)); }); assert.strictEqual(t.lahteet.length, 3);
  muutos(() => { w.kalusteet.pop(); }); assert.strictEqual(t.lahteet.length, 2);
  const ennen = t.piirrot; w.rc.scale = 2; w.ruutu(40); assert.strictEqual(t.piirrot, ennen, 'zoom vain venyttää valmista valokuvaa');
});
testi('100 kameran siirtoa: ei yhtään uutta valolaskentaa, valmis valokuva siirtyy siirron verran', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(5); const t = w.window.valot1161, [verho, kartta] = w.kanvakset, v = verho.getContext().ops, L = w.kanvakset[2].getContext().ops;
  // kuvan paikka ruudulla (verhon pikseleinä) = paikka verholla + verho-elementin siirto
  const valokuva = () => { const [x, y] = v.filter(o => o.k === 'drawImage' && o.a[0] === kartta).at(-1).a.slice(1), [, dx, dy] = verho.style.transform.match(/translate\((.*)px,(.*)px\)/);
    assert.ok(Number.isInteger(x) && Number.isInteger(y), 'kuva piirretään kokonaisiin pikseleihin: ' + [x, y]); return [x + dx / 3, y + dy / 3]; };
  const alku = valokuva(), lamput = L.length, piirrot = t.piirrot; let koottu = v.filter(o => o.k === 'clearRect').length;
  for (let i = 1; i <= 100; i++) { w.rc.screenOffsetX = i * 37; w.rc.screenOffsetY = -i * 29; w.ruutu();
    const nyt = valokuva(), R = t.resoluutio;
    assert.ok(Math.abs(nyt[0] - alku[0] - i * 37 / R) < 1e-6 && Math.abs(nyt[1] - alku[1] + i * 29 / R) < 1e-6, 'siirto ' + i + ': ' + nyt + ' alku ' + alku);
    assert.ok(v.filter(o => o.k === 'clearRect').length > koottu, 'verho koottu uudelleen samalla ruudulla'); koottu++; }
  assert.strictEqual(t.piirrot, piirrot, 'valot laskettiin ' + (t.piirrot - piirrot) + ' kertaa'); assert.strictEqual(L.length, lamput);
});
testi('paikallaan: ei valolaskentaa, ei kokoamista eikä JSON-merkkijonoja ruutua kohti', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(200); const v = w.kanvakset[0].getContext().ops, n = v.length, oma = JSON.stringify; let kutsut = 0;
  JSON.stringify = (...a) => { kutsut++; return oma(...a); };
  try { w.ruutu(100); } finally { JSON.stringify = oma; }
  assert.strictEqual(kutsut, 0, 'JSON.stringify ' + kutsut + ' kertaa'); assert.strictEqual(v.length, n);
});
testi('korkeuskartan muutos laskee valot uudelleen', () => {
  const w = maailma(); let h = 0; w.e.getFurnitureStackingHeightMap = () => ({ width: 20, height: 20, getTileHeight: (x, y) => x === 7 && y === 7 ? h : 0 });
  w.aja(undefined); w.ruutu(100); const t = w.window.valot1161, ennen = t.piirrot; h = 3; w.ruutu(100); assert.strictEqual(t.piirrot, ennen + 1);
});
testi('himmennin neutraloidaan, uusin arvo palautetaan poistettaessa', () => {
  const w = maailma(); const pois = w.aja({ roomId: () => 1161 });
  assert.deepStrictEqual(w.varit.at(-1), [1161, 0xFFFFFF, 0xFF, false]);
  w.e.updateObjectRoomColor(1161, 0x123456, 100, false);
  assert.deepStrictEqual(w.varit.at(-1), [1161, 0xFFFFFF, 0xFF, false]);
  w.e.updateObjectRoomColor(99, 0x123456, 100, false);
  assert.deepStrictEqual(w.varit.at(-1), [99, 0x123456, 100, false]);
  pois();
  assert.deepStrictEqual(w.varit.at(-1), [1161, 0x123456, 100, false]);
  assert.ok(!Object.prototype.hasOwnProperty.call(w.e, 'updateObjectRoomColor'), 'koukku pois');
});
testi('pois siivoaa kaiken', () => {
  const w = maailma(); const pois = w.aja({ roomId: () => 1161 }); w.ruutu(); pois(); pois();
  assert.strictEqual(w.body.size, 0); assert.strictEqual(w.rafit.size, 0); assert.strictEqual(w.window.valot1161, undefined);
});
testi('toiseen huoneeseen: siivoaa itse, ei koske uuden huoneen väriin', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(); const varit = w.varit.length;
  w.huone = 424; w.ruutu();
  assert.strictEqual(w.body.size, 0); assert.strictEqual(w.rafit.size, 0); assert.strictEqual(w.varit.length, varit);
});
testi('hotellinäkymään (ei istuntoa): siivoaa; istunto jäljellä: vain piilo ja jatko', () => {
  const w = maailma(); w.aja(undefined); w.ruutu();
  w.huone = -1; w.ruutu(); assert.strictEqual([...w.body][0].style.display, 'none');
  w.huone = 1161; w.ruutu(); assert.strictEqual([...w.body][0].style.display, '');
  w.huone = -1; w.istuntoOn = false; w.ruutu(); assert.strictEqual(w.body.size, 0); assert.strictEqual(w.rafit.size, 0);
});
testi('uudelleenlataus ei jätä kahta verhoa', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(); w.aja(undefined); w.ruutu();
  assert.strictEqual(w.body.size, 1); assert.strictEqual(w.rafit.size, 1);
});
testi('väärä huone: ei tee mitään', () => {
  const w = maailma(424); const pois = w.aja(undefined);
  assert.strictEqual(typeof pois, 'function'); assert.strictEqual(w.rafit.size, 0); assert.strictEqual(w.varit.length, 0);
});
testi('paalla(false) palauttaa himmentimen, paalla(true) neutraloi taas', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(); const t = w.window.valot1161;
  t.paalla(false); assert.deepStrictEqual(w.varit.at(-1), [1161, 0x0053F7, 76, false]);
  t.paalla(true); w.ruutu(); assert.deepStrictEqual(w.varit.at(-1), [1161, 0xFFFFFF, 0xFF, false]);
});
// ================= katselmus 22.12. (tmp/katselmus-1161.md) =================
// verho = skriptin ensimmäinen canvas, valokartta = toinen
// lampun oma valo piirretään lampun omaan kuvaan: piirtokutsut lamppujen järjestyksessä
const lamppuOpit = w => w.kanvakset.slice(4).map(c => c.getContext().ops).filter(q => q.some(o => o.k === 'setTransform') && q.some(o => o.k === 'clip' && o.a[0])).flat();
const piirretty = (w) => { const [verho, kartta] = w.kanvakset; return { v: verho.getContext().ops, l: lamppuOpit(w), verho, kartta }; };
const ruutupiste = (w, x, y) => ({ x: ((x - y) * 32 - 450) * w.rc.scale + w.rc.width / 2 + w.rc.screenOffsetX, y: ((x + y) * 16 - 300) * w.rc.scale + w.rc.height / 2 + w.rc.screenOffsetY });
for (const [zoom, scale, _w, _h] of [[0.5, 1, 1800, 1200], [1, 1, 900, 600], [2, 2, 900, 600]]) testi('keilat lampun kohdalla zoomilla ' + zoom, () => {
  const w = maailma(); Object.assign(w.rc, { scale, width: _w * scale, height: _h * scale });
  w.aja(undefined); w.ruutu(); const { l } = piirretty(w), G = 1 / scale;   // valokuva on huoneen pikseleissä zoomista riippumatta
  const liukumat = l.filter(o => o.k === 'translate').map(o => o.a);   // valojen keskipisteet: piiri, keila, heijastus
  for (const [i, k] of [[0, w.kalusteet[0]], [1, w.kalusteet[1]]]) {
    // valokuva lasketaan huoneen koordinaateissa: ilman kameran siirtoa (ikkunan puolikas + screenOffset)
    const q = ruutupiste(w, k.loc.x, k.loc.y), p = { x: q.x - w.rc.width / 2 - w.rc.screenOffsetX, y: q.y - w.rc.height / 2 - w.rc.screenOffsetY }, g = liukumat[i * 3 + 1];   // keilan liukuma alkaa lampusta
    assert.ok(Math.abs(g[0] - p.x * G / 3) < 0.01 && Math.abs(g[1] - p.y * G / 3) < 0.01, k.type + ': keila ' + g.slice(0, 2) + ', lamppu ' + [p.x * G / 3, p.y * G / 3]);
  }
});
// Clientin kääre (DarkUI RoomZoomController): kutistettuna getRoomObjectBoundingRectangle palauttaa valmiiksi ruudun CSS-pikseleitä (kp 24.12. 23:23:
// loitonnettuna hehku siirtyi vasempaan yläkulmaan tyhjän päälle).
for (const [nimi, G, E] of [['1', 1, 1], ['0,561', 0.561, 1], ['0,5', 0.5, 1], ['1,5 (taso 2, kutistus 0,75)', 0.75, 2], ['2', 1, 2]]) testi('hehku lampun kohdalla zoomilla ' + nimi, () => {
  const w = maailma(); Object.assign(w.rc, { scale: E, width: 900 / G * E, height: 600 / G * E, screenOffsetX: 70, screenOffsetY: -40 });
  const ruudulla = l => ({ x: (((l.x - l.y) * 32 - 450) * E + w.rc.width / 2 + w.rc.screenOffsetX) * G, y: (((l.x + l.y) * 16 - 300) * E + w.rc.height / 2 + w.rc.screenOffsetY) * G });
  w.e.getRoomObjectBoundingRectangle = (r, id) => { const p = ruudulla(w.kalusteet.find(k => k.id === id).loc); return { x: p.x - 20, y: p.y - 40, width: 40, height: 80 }; };
  w.aja(undefined); w.ruutu(); const v = w.kanvakset[0].getContext().ops, hehkut = v.filter(o => o.k === 'translate').map(o => o.a);
  for (const [i, k] of [w.kalusteet[0], w.kalusteet[1]].entries()) { const p = ruudulla(k.loc);
    assert.ok(Math.abs(hehkut[i][0] - p.x / 3) < 0.5 && Math.abs(hehkut[i][1] - p.y / 3) < 0.5, k.type + ': hehku ' + hehkut[i].map(q => q.toFixed(1)) + ', lamppu ' + [p.x / 3, p.y / 3].map(q => q.toFixed(1))); }
});
testi('pimeys piirretään koko verholle', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(); const { v, verho } = piirretty(w);
  const t = v.find(o => o.k === 'fillRect' && o.tila === 'source-over');
  assert.ok(t && t.tyyli === 'rgba(0,0,0,' + w.window.valot1161.tummuus + ')'); assert.deepStrictEqual(t.a, [0, 0, verho.width, verho.height]); assert.deepStrictEqual([verho.width, verho.height], [301, 201]);
  assert.strictEqual([...w.body][0].kids[0], verho);
});
testi('jokainen lamppu leikkaa valon pimeyteen, omaa vaaleaa hehkua ei ole', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(); const { v, l, kartta } = piirretty(w);
  const valot = l.filter(o => o.k === 'fillRect');
  assert.strictEqual(valot.length, 6);   // piiri + keila + heijastus kummallekin
  assert.ok(valot.every(o => o.tila === 'lighter' && o.tyyli.pysakit.some(([p, c]) => p === 0 && !c.endsWith(',0)'))), 'valo näkyvä');
  assert.ok(l.filter(o => o.k === 'clip').every(o => o.a[0].osat.some(p => p.length >= 3)), 'valolla on alue');
  const d = v.findIndex(o => o.k === 'drawImage' && o.a[0] === kartta && o.tila === 'destination-out');
  assert.ok(d >= 0, 'valokartta vähennetään pimeydestä');
  const hehkut = v.slice(d + 1).filter(o => o.k === 'fillRect' && o.tila === 'destination-out');
  assert.strictEqual(hehkut.length, 2);
  const siirrot = v.slice(d + 1).filter(o => o.k === 'translate').map(o => o.a);
  // vain kaksi reikää pimeyteen: oma vaalea hehku on oletuksena pois (se valaisi huoneen ulkopuolista mustaa, pelikuva 25.12.)
  assert.strictEqual(siirrot.length, 2);
  const kajot = v.slice(d + 1).filter(o => o.k === 'fillRect' && o.tila === 'source-over' && o.tyyli && o.tyyli.pysakit && o.tyyli.pysakit[0][1].startsWith('rgba(255,246,222'));
  assert.strictEqual(kajot.length, 0, 'ei vaaleaa hehkua oletuksena');
  assert.deepStrictEqual(siirrot.slice(0, 2), [w.kalusteet[0], w.kalusteet[1]].map(k => [(k.loc.x * 30 + 20) / 3, (k.loc.y * 20 + 40) / 3]));
});
testi('keila osoittaa lampun katsesuuntaan (4 suuntaa)', () => {
  for (const [dir, ex, ey] of [[0, 0, -1], [90, 1, 0], [180, 0, 1], [270, -1, 0]]) {
    const w = maailma(); w.kalusteet.splice(0, 2, w.kaluste(882493, 'spotlight', 10, 10, dir)); w.aja(undefined); w.ruutu();
    const osa = piirretty(w).l.filter(o => o.k === 'clip')[1].a[0].osat[0];
    let sx = 0, sy = 0;
    for (const [px, py] of osa) { const a = (px * 3 + 450) / 32, b = (py * 3 + 300) / 16; sx += (b + a) / 2 - 10; sy += (b - a) / 2 - 10; }
    const osuma = (sx * ex + sy * ey) / Math.hypot(sx, sy);
    assert.ok(osuma > Math.cos(30 * Math.PI / 180), 'suunta ' + dir + ': keilan keskisuunta ' + [sx, sy].map(q => (q / osa.length).toFixed(1)));
  }
});
testi('Spotti-esineen oma keila vaimenee oikean clientin kentillä (_layerCount, ei layerCount) ja palautuu siivouksessa', () => {
  const w = maailma(), k = w.kalusteet[0], sprite = b => ({ blendMode: b, alpha: 255, n: 0, increaseUpdateCounter() { this.n++; } });
  const sp = [sprite('normal'), sprite('normal'), sprite('add'), sprite('normal')];
  const proto = { getSprite(i) { return sp[i]; }, getLayerAlpha() { return 255; }, getLayerBlendMode(a, b, l) { return sp[l].blendMode; } };
  k.visualization = Object.assign(Object.create(proto), { _layerCount: 4, _spriteAlphas: [255, 255, 255, 48] });
  w.aja(undefined); w.ruutu(); const t = w.window.valot1161;
  assert.strictEqual(sp[2].alpha, 255 * t.esineKeila, 'keila vaimeni'); assert.ok(sp[2].n > 0, 'näkymä päivittyy');
  assert.deepStrictEqual([sp[0].alpha, sp[1].alpha], [255, 255], 'lamppu itse ennallaan');
  assert.strictEqual(k.visualization.getLayerAlpha(64, 90, 2), 255 * t.esineKeila, 'myös pelin oma päivitys');
  t.esineKeila = 0.5; for (let i = 0; i < 60; i++) w.ruutu(); assert.strictEqual(sp[2].alpha, 127.5, 'säätönuppi näkyy heti');
  t.pois(); assert.strictEqual(sp[2].alpha, 255, 'siivous palauttaa'); assert.strictEqual(k.visualization.getLayerAlpha(64, 90, 2), 255);
});
testi('yksittäinen poikkeus: seuraava piirto sytyttää valot taas', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(); const t = w.window.valot1161;
  w.e.getRoomObjects = () => { throw new Error('hetkellinen'); }; w.ruutu();
  assert.strictEqual([...w.body][0].style.display, 'none', 'ei jäätynyttä pimeyttä');
  assert.deepStrictEqual(w.varit.at(-1), [1161, 0x0053F7, 76, false], 'virheen ajan himmentimen oma arvo');
  delete w.e.getRoomObjects; const ennen = t.piirrot; w.ruutu();
  assert.strictEqual(w.window.valot1161, t, 'skripti yhä päällä'); assert.strictEqual(w.body.size, 1); assert.strictEqual([...w.body][0].style.display, '');
  assert.strictEqual(t.piirrot, ennen + 1); assert.deepStrictEqual(w.varit.at(-1), [1161, 0xFFFFFF, 0xFF, false]);
});
testi('toistuva virhe kirjataan vain kerran eikä väriä aseteta joka ruudulla', () => {
  const w = maailma(); w.aja(undefined); w.ruutu(); const t = w.window.valot1161, varit = w.varit.length;
  w.e.getRoomObjects = () => { throw new Error('pysyvä'); }; w.ruutu(100);
  assert.strictEqual(w.virheita, 1); assert.strictEqual(t && t.loki.length, 1); assert.strictEqual(w.varit.length, varit + 1); assert.strictEqual(w.rafit.size, 1);
});
// ================= katselmus 2 (tmp/katselmus-1161-2.md): pysyvä / ajoittainen piirtovirhe =================
// Verhon drawImage heittää (myöhäinen poikkeus, avain jo laskettu). joka = joka mones piirto kaatuu; liikkuu = kamera liikkuu joka ruudulla.
const vikaAjo = (joka, liikkuu) => {
  const w = maailma(); w.aja(undefined); w.ruutu(); const t = w.window.valot1161, verho = w.kanvakset[0], cx = verho.getContext();
  let kerta = joka - 1; let kaatumiset = 0; cx.drawImage = () => { if (++kerta % joka === 0) { kaatumiset++; throw new Error('piirtovika'); } };
  const varit = w.varit.length, piirrot = t.piirrot, kerros = [...w.body][0];
  let edVari = 0xFFFFFF, vaihdot = 0, nakyvyys = 0, edN = kerros.style.display, rikkiNakyvissa = 0;
  w.rc.screenOffsetX = 1;   // näkymä muuttuu kerran -> ensimmäinen uusi piirto
  for (let i = 0; i < 60; i++) {
    if (liikkuu) w.rc.screenOffsetX = Math.floor(i / Number(liikkuu)) + 1;   // liikkuu = ruutuja per kameran askel
    w.ruutu();
    for (const v of w.varit.slice(varit).slice(vikaAjo.luettu || 0)) { if (v[1] !== edVari) vaihdot++; edVari = v[1]; }
    vikaAjo.luettu = w.varit.length - varit;
    if (kerros.style.display !== edN) { nakyvyys++; edN = kerros.style.display; }
    if (kerros.style.display !== 'none' && edVari !== 0xFFFFFF) rikkiNakyvissa++;
  }
  vikaAjo.luettu = 0;
  const tulos = { piirrot: t.piirrot - piirrot, vaihdot, nakyvyys, rikkiNakyvissa };
  console.log('   60 ruutua, joka ' + joka + '. piirto kaatuu, kamera ' + (liikkuu ? 'liikkuu (' + Number(liikkuu) + ' ruutua/askel)' : 'paikallaan') + ':', JSON.stringify(tulos));
  return { w, t, kerros, cx, kaatumiset, ...tulos };
};
testi('pysyvä piirtovirhe, näkymä paikallaan: ei uutta piirtoa joka ruudulla', () => {
  const a = vikaAjo(1, false); assert.strictEqual(a.kaatumiset, 1); assert.ok(a.vaihdot <= 1, 'värinvaihtoja ' + a.vaihdot);
  assert.strictEqual(a.kerros.style.display, 'none'); assert.strictEqual(a.rikkiNakyvissa, 0);
});
testi('ajoittainen piirtovirhe, näkymä paikallaan: ei välkkymistä', () => {
  const a = vikaAjo(2, false); assert.ok(a.vaihdot <= 2, 'värinvaihtoja ' + a.vaihdot); assert.ok(a.nakyvyys <= 2, 'verhon näkyvyys vaihtui ' + a.nakyvyys);
  assert.strictEqual(a.rikkiNakyvissa, 0, 'verho näkyvissä himmentimen päällä');
});
testi('virheen jälkeen näkymän muutos yrittää uudelleen ja toipuu', () => {
  const a = vikaAjo(1, false), ennen = a.t.piirrot; delete a.cx.drawImage; a.w.ruutu(5);
  assert.strictEqual(a.t.piirrot, ennen, 'ei yritystä ilman muutosta'); assert.strictEqual(a.kerros.style.display, 'none');
  a.w.rc.screenOffsetX = 99; a.w.ruutu();
  assert.strictEqual(a.t.piirrot, ennen, 'ei yritystä ennen kuin näkymä on pysähtynyt'); a.w.ruutu();
  assert.strictEqual(a.t.piirrot, ennen + 1); assert.strictEqual(a.kerros.style.display, ''); assert.deepStrictEqual(a.w.varit.at(-1), [1161, 0xFFFFFF, 0xFF, false]);
});
testi('ajoittainen piirtovirhe, kamera liikkuu: ei värinvaihtoa joka ruudulla', () => {
  const a = vikaAjo(2, true); assert.ok(a.vaihdot <= 1, 'värinvaihtoja ' + a.vaihdot); assert.ok(a.nakyvyys <= 1, 'verhon näkyvyys vaihtui ' + a.nakyvyys);
  assert.strictEqual(a.kerros.style.display, 'none'); assert.strictEqual(a.rikkiNakyvissa, 0);
  delete a.cx.drawImage; a.w.ruutu(2);   // kamera pysähtyi uuteen kohtaan
  assert.strictEqual(a.kerros.style.display, '', 'toipuu kun näkymä pysähtyy'); assert.deepStrictEqual(a.w.varit.at(-1), [1161, 0xFFFFFF, 0xFF, false]);
});
// Vain mittaus: hidas raahaus (kamera askeltaa joka 2. ruutu) näyttää yhden ruudun ajan pysähtyneeltä.
testi('mittaus: ajoittainen piirtovirhe, hidas kamera', () => { vikaAjo(2, 2); });
// ---- seurantaspotti
const hahmo = (w, id, x, y) => { const o = w.kaluste(id, 'user', x, y); o.loc.z = 0.8; delete o.visualization; w.hahmot.push(o); return o; };
testi('spotti vain catwalkin hahmoille, ei takahuoneen lavalle', () => {
  const w = maailma(); hahmo(w, 1, 10, 8); hahmo(w, 2, 12, 15); hahmo(w, 3, 10, 4); hahmo(w, 4, 3, 17); w.aja(undefined); w.ruutu(40);
  assert.strictEqual(w.virhe, undefined); assert.strictEqual(w.window.valot1161.spotit, 2);
});
testi('huone himmenee kun joku on lavalla, takahuone ei laukaise, siirtymä on pehmeä', () => {
  const w = maailma(), o = hahmo(w, 1, 10, 4); w.aja(undefined); w.ruutu(200); const t = w.window.valot1161;
  assert.strictEqual(t.lava, 0, 'takahuone (y 4) ei himmennä'); o.loc.y = 5; w.ruutu(3); assert.ok(t.lava > 0 && t.lava < 0.5, 'siirtymä alkaa pehmeästi ' + t.lava);
  w.ruutu(400); assert.strictEqual(t.lava, 1, 'verhon edessä (y 5) täysi himmennys, nyt ' + t.lava); o.loc.y = 3; w.ruutu(2300); assert.strictEqual(t.lava, 0, 'lava tyhjenee -> kirkastuu'); assert.strictEqual(w.virhe, undefined);
});
testi('spotti seuraa askelten välissä ilman lamppujen uudelleenpiirtoa, syttyy ja sammuu pehmeästi', () => {
  const w = maailma(), o = hahmo(w, 1, 10, 8); w.aja(undefined); w.ruutu(400); const t = w.window.valot1161, v = w.kanvakset[0].getContext().ops, L = w.kanvakset[2].getContext().ops;
  const paikat = () => v.filter(x => x.k === 'translate').length, lamput = L.length, ennen = paikat();
  o.loc.y = 8.25; w.ruutu(); assert.ok(paikat() > ennen, 'spotti piirretty uudelleen'); assert.strictEqual(t.piirrot, 1); assert.strictEqual(L.length, lamput);
  const paikallaan = v.length; w.ruutu(20); assert.strictEqual(v.length, paikallaan, 'ei piirtoa kun mikään ei liiku');
  o.loc.y = 4; w.ruutu(); assert.strictEqual(t.spotit, 1, 'häipyy vielä'); w.ruutu(Math.ceil(t.spottiHaivytys / 16) + 1); assert.strictEqual(t.spotit, 0);
  o.loc.y = 8; w.ruutu(); assert.strictEqual(t.spotit, 1); const n0 = v.length; w.ruutu(); assert.ok(v.length > n0, 'syttyminen jatkuu seuraavassa ruudussa');
});
testi('kävely 100 askelta: spotin valo seuraa joka askeleella, lamppujen valokarttaa ei lasketa', () => {
  const w = maailma(), o = hahmo(w, 1, 10, 6); w.aja(undefined); w.ruutu(400); const t = w.window.valot1161, L = w.kanvakset[2].getContext().ops, lamput = L.length, alku = t.valoPiirrot;
  for (let i = 1; i <= 100; i++) { o.loc.y = 6 + i * 0.07; w.ruutu(); }
  assert.strictEqual(t.valoPiirrot - alku, 100); assert.strictEqual(t.piirrot, 1); assert.strictEqual(L.length, lamput); assert.strictEqual(w.virhe, undefined);
  const levossa = t.valoPiirrot; w.ruutu(100); assert.strictEqual(t.valoPiirrot, levossa, 'paikallaan ei piirretä');
});
testi('kameran siirto ja zoom vain siirtävät valmista spotin valoa', () => {
  const w = maailma(); hahmo(w, 1, 10, 8); w.aja(undefined); w.ruutu(400); const t = w.window.valot1161, valo = w.kanvakset[3], ennen = t.valoPiirrot, [, x, y] = valo.style.transform.match(/translate\((.*)px,(.*)px\)/), koko = [valo.width, valo.height];
  for (let i = 1; i <= 100; i++) { w.rc.screenOffsetX = i * 7; w.rc.screenOffsetY = -i * 3; w.ruutu(); const [, a, b] = valo.style.transform.match(/translate\((.*)px,(.*)px\)/); assert.deepStrictEqual([a - x, b - y], [i * 7, -i * 3]); }
  Object.assign(w.rc, { width: 1800, height: 1200 }); w.ruutu(3); assert.ok(valo.style.transform.endsWith('scale(0.5,0.5)'), valo.style.transform);
  assert.strictEqual(t.valoPiirrot, ennen); assert.deepStrictEqual([valo.width, valo.height], koko);
});
testi('spotti syttyy ja sammuu portaitta (ei hyppyä kirkkaudessa)', () => {
  const w = maailma(), o = hahmo(w, 1, 10, 4); w.aja(undefined); w.ruutu(20); const t = w.window.valot1161, valo = w.kanvakset[3]; t.lavaVarjo = 0; assert.ok(!t.valoPiirrot, 'verhon takana ei valoa');
  o.loc.y = 5; const alku = t.valoPiirrot; w.ruutu(100); const askelia = t.valoPiirrot - alku; assert.ok(askelia * 16 >= t.spottiHaivytys - 32 && askelia < 100, 'syttymisen askeleet ' + askelia);
  o.loc.y = 4; w.ruutu(100); assert.strictEqual(valo.style.display, 'none', 'sammunut'); assert.strictEqual(w.virhe, undefined);
});
testi('virhe spotin valossa ei sammuta huoneen valoja ja kirjataan kerran', () => {
  const w = maailma(); hahmo(w, 1, 10, 8); w.aja(undefined); w.ruutu(5); w.kanvakset[3].getContext().drawImage = () => { throw new Error('valovika'); }; w.hahmot[0].loc.y = 9; w.ruutu(50);
  assert.strictEqual(w.kanvakset[3].style.display, 'none'); assert.notStrictEqual([...w.body][0].style.display, 'none'); assert.strictEqual(w.virheita, 1); assert.deepStrictEqual(w.varit.at(-1), [1161, 0xFFFFFF, 0xFF, false]);
});
testi('hahmon tekstuuriolio kierrätetään uudella kuvalla: ääriviiva luetaan uudelleen, sama ruutu vain kerran', () => {
  const w = maailma(), o = hahmo(w, 1, 10, 8), luetut = [], ruudut = new Map();
  const lahde = { _events: { update: { context: { _renderer: { extract: { canvas: t => (luetut.push(t.nimi), { getContext: () => ({ getImageData: () => ({ data: [0, 0, 0, 255] }) }) }) } } } } } }, tex = nimi => ({ nimi, width: 90, height: 130, source: lahde });
  const A = tex('A'), B = tex('B'), sp = { visible: true, alpha: 255, blendMode: 'normal', offsetX: -45, offsetY: -114, updateCounter: 1, texture: A };
  const nayta = (avain, t) => { ruudut.set(avain, t); sp.texture = t; sp.updateCounter++; w.ruutu(); };
  o.visualization = { totalSprites: 1, getSprite: () => sp, _avatarImage: { _frameTextures: ruudut } }; ruudut.set('askel1', A);
  w.aja(undefined); w.ruutu(100); assert.deepStrictEqual(luetut, ['A']);
  nayta('askel2', B); nayta('askel1', A); nayta('askel2', B); assert.deepStrictEqual(luetut, ['A', 'B'], 'tuttuja ruutuja ei lueta uudelleen');
  ruudut.clear(); nayta('istuu', A); assert.deepStrictEqual(luetut, ['A', 'B', 'A'], 'sama olio, uusi kuva'); assert.strictEqual(w.virhe, undefined);
});
// ---- baarin kattolamput ja valotuubit (25.12.2026)
const varit = w => lamppuOpit(w).filter(o => o.k === 'fillRect' && o.tyyli && o.tyyli.pysakit).map(o => o.tyyli.pysakit[0][1]);
testi('kattolamppu ja valotuubi ovat valoja ja niillä on oma väri', () => {
  const w = maailma(); w.kalusteet.splice(0, 9, w.kaluste(1, 'usva4_lamp', 3, 14, 0), w.kaluste(2, 'ads_idol_tube', 6, 6, 90)); w.aja(undefined); w.ruutu();
  assert.strictEqual(w.virhe, undefined); assert.deepStrictEqual(w.window.valot1161.lahteet.map(l => l.tyyppi), ['usva4_lamp', 'ads_idol_tube']);
  assert.ok(varit(w).some(v => v.startsWith('rgba(255,176,92')), 'lämmin'); assert.ok(varit(w).some(v => v.startsWith('rgba(70,130,255')), 'sininen');
  w.kalusteet[0].state = 0; w.kalusteet[1].state = 0; w.ruutu(); assert.strictEqual(w.window.valot1161.lahteet.length, 0, 'sammutettu ei valaise');
});
testi('ilman uusia lamppuja värillistä valoa ei piirretä', () => { const w = maailma(); w.aja(undefined); w.ruutu(); assert.ok(varit(w).every(v => v.startsWith('rgba(255,255,255'))); });
for (const [nimi, G, E] of [['0,5', 0.5, 1], ['1', 1, 1], ['2', 1, 2]]) testi('kattolampun palava osa oikeassa kohdassa zoomilla ' + nimi, () => {
  const w = maailma(); Object.assign(w.rc, { scale: E, width: 900 / G * E, height: 600 / G * E, screenOffsetX: 70, screenOffsetY: -40 }); w.kalusteet.splice(0, 9, w.kaluste(1, 'usva4_lamp', 3, 14, 0));
  w.aja(undefined); w.ruutu(); const t = w.kanvakset.slice(4).map(c => c.getContext().ops).filter(q => q.some(o => o.k === 'clip' && !o.a[0])).flat(), h = t.filter(o => o.k === 'translate').map(o => o.a);   // lamppuryhmän kuva: huoneen koordinaatit ilman kameraa
  const x = ((3 - 14) * 32 - 450) / 3, y = ((3 + 14) * 16 - 5.2 * 32 - 300) / 3; assert.strictEqual(h.length, 1);
  assert.ok(Math.abs(h[0][0] - x) < 0.01 && Math.abs(h[0][1] - y) < 0.01, h[0] + ' odotus ' + [x, y]); assert.ok(t.some(o => o.k === 'fillRect' && o.tila === 'lighter'), 'hehku piirretty');
});
testi('vierekkäiset kattolamput eivät varjosta toisiaan', () => {
  const ala = korkeus => { const w = maailma(); w.e.getFurnitureStackingHeightMap = () => ({ width: 20, height: 20, getTileHeight: (x, y) => x === 3 && y === 14 ? korkeus : 0 });
    w.kalusteet.splice(0, 9, w.kaluste(1, 'usva4_lamp', 3, 16, 0)); w.aja(undefined); w.ruutu(); return JSON.stringify(lamppuOpit(w).filter(o => o.k === 'clip').map(o => o.a[0].osat[0])); };
  assert.strictEqual(ala(6), ala(0));
});
testi('spotin valo piirretään pelin render-kutsun perässä hahmon silloiseen paikkaan, ja koukku puretaan', () => {
  const w = maailma(), o = hahmo(w, 1, 10, 6); class Kanvas { render(x) { this.n = (this.n || 0) + 1; return x; } } Object.setPrototypeOf(w.rc, Kanvas.prototype);
  w.aja(undefined); w.ruutu(400); const t = w.window.valot1161; assert.ok(!t.valoPiirrot, 'ei omassa tahdissa');
  assert.strictEqual(w.rc.render(5), 5, 'pelin paluuarvo säilyy'); assert.strictEqual(w.rc.n, 1); assert.strictEqual(t.valoPiirrot, 1);
  o.loc.y = 6.5; w.rc.render(); assert.strictEqual(t.valoPiirrot, 2, 'uusi paikka samassa ruudussa'); w.rc.render(); assert.strictEqual(t.valoPiirrot, 2, 'paikallaan ei piirretä');
  t.pois(); assert.ok(!Object.prototype.hasOwnProperty.call(w.rc, 'render'), 'koukku purettu'); w.rc.render(); assert.strictEqual(w.virhe, undefined);
});
// Zoomaus (25.12.: "välähtää voidis valot"): client piirtää huoneen uuteen kokoon ja vaihtaa kanvaksen CSS-koon vasta piirron jälkeen. Kun ruutu näkyy, jokaisen kerroksen
// pitää olla samassa zoomissa kuin huone. pelikanvas.koko = kanvaksen koko ruudulla.
const zoomimaailma = () => { const w = maailma(), o = hahmo(w, 1, 10, 6); w.kalusteet.push(w.kaluste(5, 'usva4_lamp', 3, 14, 0)); class Kanvas { render(x) { return x; } } Object.setPrototypeOf(w.rc, Kanvas.prototype);
  w.pelikanvas = w.document.querySelectorAll()[0]; w.pelikanvas.koko = [900, 600]; w.pelikanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: w.pelikanvas.koko[0], height: w.pelikanvas.koko[1] });
  w.zoomaa = (G, E, valissa) => { Object.assign(w.rc, { scale: E, width: 900 / G * E, height: 600 / G * E, screenOffsetX: 30 * E, screenOffsetY: -20 * E }); w.rc.render(-1); if (valissa) valissa(); w.pelikanvas.koko = [900, 600]; };
  w.aja(undefined); for (let i = 0; i < 100; i++) { w.rc.render(); w.ruutu(); } return { w, o }; };
testi('zoomatessa spotin valo ja valokartta ovat näkyvässä ruudussa samassa zoomissa ja paikassa kuin huone, eikä mitään lasketa uudelleen', () => {
  const { w } = zoomimaailma(), t = w.window.valot1161, laskut = t.piirrot, [verho, kartta, , valo] = w.kanvakset; let ed = 1;
  const osat = () => valo.style.transform.match(/translate\((.*)px,(.*)px\) scale\((.*),(.*)\)/).slice(1).map(Number), alku = osat(), x0 = alku[0] - 450, y0 = alku[1] - 300;   // valon kulma huoneen pikseleinä, kun zoom on 1 eikä kameraa ole siirretty
  for (const [G, E] of [[0.891, 1], [0.5, 1], [0.25, 1], [0.707, 1], [1, 1], [0.561, 2], [1, 2], [0.75, 3], [1, 1]]) {
    // kanvas on hetken vanhassa CSS-koossa: uusi koko kankaalla, vanha kutistus elementillä
    w.zoomaa(G, E, () => { w.pelikanvas.koko = [900 / G * ed, 600 / G * ed]; w.rc.render(-1); }); ed = G; w.ruutu();
    const Z = G * E, m = osat(); assert.ok(Math.abs(m[2] - Z) < 1e-6 && Math.abs(m[3] - Z) < 1e-6, 'valon zoom ' + m[2] + ', huoneen ' + Z);
    const k = verho.getContext().ops.filter(q => q.k === 'drawImage' && q.a[0] === kartta).at(-1).a; assert.ok(Math.abs(k[3] / kartta.width - Z) < 1e-6, 'valokartan zoom ' + k[3] / kartta.width + ', huoneen ' + Z);
    const odotus = [(Math.trunc(450 / G) + x0) * Z + w.rc.screenOffsetX * G, (Math.trunc(300 / G) + y0) * Z + w.rc.screenOffsetY * G]; assert.ok(Math.abs(m[0] - odotus[0]) < 0.01 && Math.abs(m[1] - odotus[1]) < 0.01, 'valon paikka ' + m.slice(0, 2) + ', huoneen ' + odotus); }
  assert.strictEqual(t.piirrot, laskut, 'valokarttaa ei lasketa zoomatessa'); assert.strictEqual(w.virhe, undefined);
});
testi('huoneen ulkopuoli: pelin tausta on musta valojen ajan ja palautuu, väri ja spotin valo leikataan huoneen muotoon', () => {
  const w = maailma(); hahmo(w, 1, 10, 6); w.kalusteet.push(w.kaluste(5, 'usva4_lamp', 3, 14, 0)); class Kuva {} Kuva.WHITE = new Kuva(); const tausta = { texture: Kuva.WHITE, tint: 0x0A0A0A }; w.rc.master = { children: [tausta, {}] };
  const seina = w.kaluste(-1, 'room', 0, 0), tex = { width: 600, height: 400, source: { _events: { update: { context: { _renderer: { extract: { canvas: () => { const c = w.document.createElement('canvas'); c.width = 600; c.height = 400; c.huone = true; w.kanvakset.pop(); return c; } } } } } } } };
  const seinaSp = w.merkkaaPiirretty({ visible: true, tag: 'plane.floor@1', texture: tex, offsetX: -300, offsetY: 0, alpha: 255 });
  seina.visualization = { totalSprites: 1, getSprite: () => seinaSp }; w.e.getRoomObject = (r, id, c) => id === -1 && c === 0 ? seina : null;
  w.aja(undefined); w.ruutu(400); const t = w.window.valot1161; assert.strictEqual(tausta.tint, 0, 'tausta musta');
  const rajaukset = w.kanvakset.filter(c => c.getContext().ops.some(q => q.k === 'drawImage' && q.tila === 'destination-in' && q.a[0].width >= 600 / 3)); /* värikartta käyttää valokartan tarkkuuteen (3) pienennettyä huonetta */ assert.strictEqual(rajaukset.length, 2, 'värikartta ja spotin valo rajattu, nyt ' + rajaukset.length);
  t.paalla(false); assert.strictEqual(tausta.tint, 0x0A0A0A, 'tausta palautuu'); t.paalla(true); w.ruutu(2); assert.strictEqual(tausta.tint, 0); t.pois(); assert.strictEqual(tausta.tint, 0x0A0A0A, 'tausta palautuu pois-kutsussa'); assert.strictEqual(w.virhe, undefined);
});
testi('lavan varjo ei vaihdu asujen välissä eikä jää, kun lava on tyhjä pidon jälkeen', () => {
  const w = maailma(), o = hahmo(w, 1, 10, 8); w.aja(undefined); w.ruutu(400); const t = w.window.valot1161, tx = w.kanvakset[3].getContext().ops;
  const varjot = () => tx.filter(q => q.k === 'fillRect' && typeof q.tyyli === 'string' && q.tyyli.startsWith('rgba(0,0,0,')).map(q => q.tyyli); assert.ok(varjot().length > 0, 'varjo piirretty');
  assert.strictEqual(varjot().at(-1), 'rgba(0,0,0,' + t.lavaVarjo.toFixed(4) + ')'); tx.length = 0;
  o.loc.y = 3; w.ruutu(300); o.loc.y = 6; w.ruutu(100); assert.ok(varjot().length > 0); assert.deepStrictEqual([...new Set(varjot())], ['rgba(0,0,0,' + t.lavaVarjo.toFixed(4) + ')'], 'voima vakio 4,8 s tauon yli');
  o.loc.y = 3; w.ruutu(2300); assert.strictEqual(w.kanvakset[3].style.display, 'none', 'tyhjä lava: ei varjoa'); assert.strictEqual(w.virhe, undefined);
});
testi('kalusteen oma valokerros ei ota klikkauksia: vain valo vaihtuu, pelkkä valo jätetään rauhaan, siivous palauttaa', () => {
  const w = maailma(), nakyma = (...blendit) => { const sp = blendit.map(blendMode => ({ blendMode, visible: true, alphaTolerance: 128, alpha: 255 })), proto = { getSprite(i) { return sp[i]; }, getLayerIgnoreMouse() { return false; }, getLayerBlendMode(a, b, l) { return sp[l].blendMode; } };
    return Object.assign(Object.create(proto), { _layerCount: sp.length, _spriteMouseCaptures: [], sp }); };
  const lamppu = nakyma('normal', 'add', 'add'), pelkka = nakyma('add'), tuoli = nakyma('normal', 'normal');
  for (const [i, v] of [lamppu, pelkka, tuoli].entries()) { const k = w.kaluste(900 + i, 'koe' + i, 4, 4 + i); k.visualization = v; w.kalusteet.push(k); }
  const t = (w.aja(undefined), w.ruutu(60), w.window.valot1161);
  assert.deepStrictEqual(lamppu.sp.map(x => x.alphaTolerance), [128, 256, 256], 'runko klikattava, valo ei'); assert.deepStrictEqual([0, 1, 2].map(l => lamppu.getLayerIgnoreMouse(64, 90, l)), [false, true, true], 'myös pelin oma päivitys');
  assert.strictEqual(pelkka.sp[0].alphaTolerance, 128, 'pelkkä valo'); assert.ok(!Object.hasOwn(tuoli, 'getLayerIgnoreMouse') && !Object.hasOwn(pelkka, 'getLayerIgnoreMouse'));
  t.pois(); assert.deepStrictEqual(lamppu.sp.map(x => x.alphaTolerance), [128, 128, 128], 'siivous palauttaa'); assert.ok(!Object.hasOwn(lamppu, 'getLayerIgnoreMouse')); assert.strictEqual(w.virhe, undefined);
});
// ---- latausvalmius: lattia ja lamput (26.12.2026)
testi('valo ja hämärrys eivät näy ennen kuin huoneen lattia on piirretty', () => {
  const w = maailma(); w.lattiaSp.visible = false;
  w.aja(undefined); w.ruutu(10);
  const t = w.window.valot1161;
  assert.strictEqual(w.body.size, 0, 'verhoa ei lisätä ennen lattiaa');
  assert.strictEqual(t.valmis, false);
  assert.deepStrictEqual(t.lahteet, []);
  assert.strictEqual(t.piirrot, 0);
  // Vain seinä ei riitä
  w.lattiaSp.visible = true; w.lattiaSp.tag = 'plane.wall@1'; w.ruutu(5);
  assert.strictEqual(t.valmis, false, 'pelkkä seinä ei riitä');
  assert.strictEqual(w.body.size, 0);
  // Lattia ei vielä piirrettynä (_displaySprites)
  w.lattiaSp.tag = 'plane.floor@1'; w.displaySprites.delete(w.lattiaSp); w.ruutu(5);
  assert.strictEqual(t.valmis, false, 'lattia ei vielä _displaySprites-kartassa');
  // Lattia piirretty -> verho ja lamput näkyviin
  w.merkkaaPiirretty(w.lattiaSp); w.ruutu();
  assert.strictEqual(t.valmis, true);
  assert.strictEqual(w.body.size, 1);
  assert.strictEqual(t.lahteet.length, 2);
  assert.strictEqual(w.virhe, undefined);
});
testi('valo ei näy ennen omaa lamppuaan; muut valot näkyvät vaikka yksi lamppu puuttuu tai on paikkamerkki', () => {
  const w = maailma();
  const [spotti, varjo] = w.kalusteet;
  // spotti on yhä paikkamerkki (isReady = false, place_holder), varjovalaisin on ladattu
  spotti.isReady = false; spotti.visualization = { asset: { name: 'place_holder' }, totalSprites: 1, getSprite: () => spotti.sp };
  w.aja(undefined); w.ruutu(10);
  const t = w.window.valot1161;
  assert.strictEqual(t.valmis, true);
  assert.deepStrictEqual(t.lahteet.map(l => l.id), [varjo.id], 'vain valmis lamppu valaisee');
  // spotti saa oikean kuva-arkiston mutta ei ole vielä piirretty (_displaySprites)
  const uusiSp = { visible: true, texture: { width: 40, height: 80 }, offsetX: 0, offsetY: 0, alpha: 255 };
  spotti.isReady = true; spotti.sp = uusiSp;
  spotti.visualization = { asset: { name: 'spotlight' }, totalSprites: 1, getSprite: () => uusiSp };
  w.ruutu(5);
  assert.deepStrictEqual(t.lahteet.map(l => l.id), [varjo.id], 'ei näy ennen ensimmäistä piirtoa');
  // spotti piirretään -> tulee näkyviin omaan aikaansa
  w.merkkaaPiirretty(uusiSp); w.ruutu();
  assert.deepStrictEqual(t.lahteet.map(l => l.id).sort(), [spotti.id, varjo.id].sort(), 'molemmat valot näkyvissä');
  assert.strictEqual(w.virhe, undefined);
});
testi('uusi huonekäynti lukee valmiuden uudestaan oliosta (ei muista edellisestä käynnistä)', () => {
  const w = maailma(); w.aja(undefined); w.ruutu();
  const t = w.window.valot1161;
  assert.strictEqual(t.valmis, true);
  assert.strictEqual(t.lahteet.length, 2);
  // Poistu huoneesta (istunto säilyy) -> paluu, mutta lamput vapautettu muistista ja lattia ei vielä piirretty
  w.huone = -1; w.ruutu();
  assert.strictEqual([...w.body][0].style.display, 'none');
  assert.strictEqual(t.valmis, false);
  w.displaySprites.delete(w.lattiaSp);
  const [spotti, varjo] = w.kalusteet;
  spotti.isReady = false; spotti.visualization = { asset: { name: 'place_holder' }, totalSprites: 1, getSprite: () => spotti.sp };
  w.huone = 1161; w.ruutu(5);
  assert.strictEqual(t.valmis, false, 'paluun jälkeen odotetaan taas lattiaa');
  assert.strictEqual([...w.body][0].style.display, 'none');
  // Lattia piirtyy, mutta spotti on yhä paikkamerkki
  w.merkkaaPiirretty(w.lattiaSp); w.ruutu();
  assert.strictEqual(t.valmis, true);
  assert.deepStrictEqual(t.lahteet.map(l => l.id), [varjo.id], 'spotti odottaa taas uutta latausta');
  // Siivous
  t.pois();
  assert.strictEqual(w.body.size, 0);
  assert.strictEqual(w.rafit.size, 0);
  assert.strictEqual(w.window.valot1161, undefined);
  assert.strictEqual(w.virhe, undefined);
});
console.log((n - kaatui) + '/' + n + ' ok'); process.exitCode = kaatui ? 1 : 0;
