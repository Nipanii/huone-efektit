'use strict';
// node tyokalut/testi-1161-pikseli.js — huoneet/1161.js oikeilla canvaseilla omassa päättömässä Chromessa (peliin ei kosketa; window, document ja rAF ovat valeolioita).
// SKRIPTI=<polku> vaihtaa testattavan version, VERTAA=<polku> vertaa verhoa toiseen versioon samoissa kohdissa. CHROME=<polku> vaihtaa selaimen.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const KOODI = fs.readFileSync(process.env.SKRIPTI || path.join(__dirname, '../huoneet/1161.js'), 'utf8');
const VERTAA = process.env.VERTAA ? fs.readFileSync(process.env.VERTAA, 'utf8') : null;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

// Ajetaan sivulla. Keksitty huone: kamera = rc.screenOffsetX/Y, zoom alle 1 = kanvas isompi kuin laatikko ruudulla (kuten RoomZoomController).
function ajo(KOODI, VERTAA) {
  const W = 1600, H = 900;
  const maailma = (koodi, lamput, seinat, { zoom = 1, scale = 1, siirto = [0, 0], hehku = true } = {}) => {
    const kanvakset = [], rafit = [];
    const el = tag => { if (tag === 'canvas') { const c = document.createElement('canvas'); kanvakset.push(c); return c; } return { style: {}, append() {}, remove() {}, isConnected: false }; };
    const kaluste = (id, type, x, y, dir) => ({ id, type, model: { getValue: () => 0 }, getLocation: () => ({ x, y, z: 0 }), getDirection: () => ({ x: dir }), getState: () => 1 });
    const kalusteet = lamput.map((l, i) => kaluste(i + 1, l[2] || 'runway_umbrellalight', l[0], l[1], 90)).concat(seinat.map((s, i) => kaluste(100 + i, 'habbox_vennuz_mur_noir', s[0], s[1], 180)));
    const rc = { scale, width: W / zoom * scale, height: H / zoom * scale, screenOffsetX: siirto[0], screenOffsetY: siirto[1] };
    const geo = p => ({ x: (p.x - p.y) * 32 - 450, y: (p.x + p.y) * 16 - p.z * 32 - 300 });
    const e = { activeRoomId: 1161, updateObjectRoomColor() {}, getRoomOwnObject: () => null, getRoomObjects: (r, c) => c === 100 ? [] : kalusteet,
      // kuten clientin kääre (RoomZoomController): kutistettuna laatikko on valmiiksi ruudun CSS-pikseleinä
      getRoomObjectBoundingRectangle: (r, id) => { if (!hehku) return null; const p = geo(kalusteet.find(k => k.id === id).getLocation());
        return { x: ((p.x - 20) * rc.scale + Math.round(rc.width / 2) + rc.screenOffsetX) * zoom, y: ((p.y - 80) * rc.scale + Math.round(rc.height / 2) + rc.screenOffsetY) * zoom, width: 40 * rc.scale * zoom, height: 90 * rc.scale * zoom }; },
      getFurnitureStackingHeightMap: () => ({ width: 20, height: 20, getTileHeight: () => 0 }), getLegacyWallGeometry: () => ({ isRoomTile: () => true, getHeight: () => 0 }),
      getRoomInstanceGeometry: () => ({ getScreenPoint: geo }), getRoomInstanceRenderingCanvas: () => rc };
    const peli = { onmousedown() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) };
    const win = { NitroDevTools: { roomEngine: e } };
    new Function('kupla', 'window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', koodi)(undefined, win,
      { createElement: el, querySelectorAll: () => [peli], body: { appendChild() {} } }, f => rafit.push(f), () => {});
    const ruutu = () => rafit.shift()();
    ruutu();
    const t = win.valot1161, v = kanvakset[0];
    const lue = () => v.getContext('2d').getImageData(0, 0, v.width, v.height).data;
    const paikka = () => v.style.transform || '';
    // verhon pikseli, jossa ikkunan koordinaatti (u, w) on: uusi versio siirtää verhoa murto-osan verran, vanha ei
    const murto = (koko, off) => { const s = (koko / 2 + off) * zoom / t.resoluutio; return v.style.transform ? 1 - (s - Math.floor(s)) : 0; };
    const vie = (x, y) => { rc.screenOffsetX = x; rc.screenOffsetY = y; ruutu(); };
    // pimeys (0..255) huoneen pisteessä
    const pimeys = (x, y, z) => { const d = lue(), p = geo({ x, y, z }), px = Math.round((p.x + W / 2) / t.resoluutio + murto(rc.width, rc.screenOffsetX)), py = Math.round((p.y + H / 2) / t.resoluutio + murto(rc.height, rc.screenOffsetY)); return d[(py * v.width + px) * 4 + 3]; };
    const kuva = () => { const c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d'); x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, c.width, c.height); x.drawImage(v, 0, 0); return c.toDataURL(); };
    // ikkunan alue verholta (vertailu toiseen versioon; käytä kohdissa, joissa kameran siirto on kokonainen määrä verhon pikseleitä)
    const ikkuna = () => v.getContext('2d').getImageData(v.style.transform ? 1 : 0, v.style.transform ? 1 : 0, Math.ceil(W / t.resoluutio), Math.ceil(H / t.resoluutio)).data;
    return { t, v, lue, ikkuna, paikka, vie, pimeys, kuva, virhe: t.loki };
  };
  const ero = (a, b) => { let suurin = 0, maara = 0, pimeaa = 0; for (let i = 0; i < a.length; i += 4) { let d = 0;
      // väri painotettuna alfalla = se mitä katsoja näkee huonekuvan päällä
      for (let j = 0; j < 3; j++) d = Math.max(d, Math.abs(a[i + j] * a[i + 3] - b[i + j] * b[i + 3]) / 255);
      d = Math.max(d, Math.abs(a[i + 3] - b[i + 3])); if (d > 0) maara++; suurin = Math.max(suurin, Math.round(d)); if (b[i + 3] < 100) pimeaa++; }
    return { suurin, erot: +(100 * maara / (a.length / 4)).toFixed(2), valoisaa: +(100 * pimeaa / (a.length / 4)).toFixed(1) }; };

  const ILMAN = { hehku: false };
  const seinat = [[1, 8], [3, 8], [5, 8], [7, 8], [9, 8]], etu = [[5, 7.5, 1], [4, 7.5, 1], [6, 7.5, 1.5]], ulos = {};
  const paras = m => etu.map(p => m.pimeys(...p));
  const m0 = maailma(KOODI, [], [], ILMAN);
  ulos.takana = paras(maailma(KOODI, [[5, 6]], seinat, ILMAN));
  ulos.edessa = paras(maailma(KOODI, [[5, 10]], seinat, ILMAN));
  ulos.paassa = maailma(KOODI, [[14, 6]], seinat, ILMAN).pimeys(14, 4, 0);
  ulos.taysi = Math.round(255 * m0.t.tummuus * m0.t.lavaTyhja);
  const m = maailma(KOODI, [[10, 10]], [], ILMAN); let jyrkin = 0;
  for (const [dx, dy] of [[1, -1], [-1, 1], [1, 1], [-1, -1]]) { const askel = (dx === dy ? 16 / 32 : 16 / 64) / Math.abs(dx); let ed = null;
    for (let k = 0; k < 40; k++) { const x = 10 + dx * askel * k, y = 10 + dy * askel * k; if (x < 0 || y < 0 || x > 19 || y > 19) break; const a = m.pimeys(x, y, 0); if (ed !== null) jyrkin = Math.max(jyrkin, Math.abs(a - ed)); ed = a; } }
  ulos.jyrkin = jyrkin;
  ulos.vali = maailma(KOODI, [[4, 14], [13, 14]], [], ILMAN).pimeys(8.5, 14, 0);
  ulos.virheet = m.virhe;

  // Kameran siirto vs puhdas piirto samassa kohdassa. Lamppuja seinien molemmin puolin, myös ikkunan ulkopuolelle ja spotti.
  const lamput = [[5, 6], [5, 10], [10, 12], [14, 6, 'spotlight'], [18, 18], [1, 19, 'spotlight']];
  // Hehku muuttaa verhoa vain lampun kohdalla: ero hehkullisen ja hehkuttoman verhon välillä, lampun ellipsin ulkopuolella (= reikä tyhjässä).
  ulos.reiat = [];
  for (const [nimi, o] of [['1', { zoom: 1 }], ['0.561', { zoom: 0.561 }], ['0.5', { zoom: 0.5 }], ['1.5', { zoom: 0.75, scale: 2 }], ['2', { scale: 2 }]]) {
    const lamput = [[3, 14]], a = maailma(KOODI, lamput, [], o), b = maailma(KOODI, lamput, [], { ...o, hehku: false }), da = a.lue(), db = b.lue(), G = o.zoom || 1, S = o.scale || 1, R = a.t.resoluutio;
    const rcw = W / G * S, rch = H / G * S, p = { x: ((3 - 14) * 32 - 450) * S + rcw / 2, y: ((3 + 14) * 16 - 300) * S + rch / 2 };
    const rx = 40 * S * G / R * Math.SQRT1_2 * 1.35, ry = 90 * S * G / R * Math.SQRT1_2 * 1.35, kx = (p.x + 0) * G / R, ky = (p.y - 35 * S) * G / R;
    const fx = a.paikka() ? 1 - ((rcw / 2) * G / R % 1) : 0, fy = a.paikka() ? 1 - ((rch / 2) * G / R % 1) : 0;
    let ulkona = 0, sisalla = 0;
    for (let y = 0; y < a.v.height; y++) for (let x = 0; x < a.v.width; x++) { const i = (y * a.v.width + x) * 4 + 3; if (Math.abs(da[i] - db[i]) < 3) continue;
      // yhden verhon pikselin pyöristysvara ellipsin reunalla
      if (Math.hypot((x + 0.5 - fx - kx) / (rx + 2), (y + 0.5 - fy - ky) / (ry + 2)) > 1) ulkona++; else sisalla++; }
    ulos.reiat.push({ zoom: nimi, ulkona, sisalla });
  }
  ulos.siirrot = [];
  for (const [nimi, o] of [['zoom 1', { zoom: 1 }], ['zoom 0.5', { zoom: 0.5 }], ['skaala 2', { scale: 2 }]]) {
    const askel = 3 / (o.zoom || 1);   // ruudulla kolme kankaan pikseliä = yksi verhon pikseli (resoluutio 3)
    for (const [tapa, x, y] of [['tasaluku', 100 * askel, -60 * askel], ['murto-osa', 301, -151], ['kauas', 700 * askel, 300 * askel], ['takaisin', 0, 0]]) {
      const alku = tapa === 'takaisin' ? [900 * askel, 500 * askel] : [0, 0];   // takaisin: valot lasketaan kun koko huone on ikkunan ulkopuolella
      const a = maailma(KOODI, lamput, seinat, { ...o, siirto: alku }); const piirrot = a.t.piirrot;
      for (let i = 1; i <= 100; i++) a.vie(alku[0] + (x - alku[0]) * i / 100, alku[1] + (y - alku[1]) * i / 100);
      const b = maailma(KOODI, lamput, seinat, { ...o, siirto: [x, y] });
      ulos.siirrot.push({ nimi: nimi + ' ' + tapa, laskennat: a.t.piirrot - piirrot, samaPaikka: a.paikka() === b.paikka(), ...ero(a.lue(), b.lue()) });
    }
    if (VERTAA) for (const siirto of o.zoom === 0.5 ? [[2, 0], [698, 300]] : o.scale === 2 ? [[2, 0], [701, 300]] : [[1, 0], [700, 300]]) { const u = maailma(KOODI, lamput, seinat, { ...o, siirto }), w = maailma(VERTAA, lamput, seinat, { ...o, siirto }), a = u.ikkuna(), b = w.ikkuna(), lev = Math.ceil(W / u.t.resoluutio), kor = Math.ceil(H / u.t.resoluutio);
      // reunaKaukana = ero, kun jätetään pois ikkunan reunakaista (vanha versio leikkasi ikkunan ulkopuolisen valon ennen sumennusta)
      const bl = Math.ceil(3 * u.t.pehmeys / u.t.resoluutio * (o.zoom || 1)), sisa = []; const sa = [], sb = [];
      for (let y = bl; y < kor - bl; y++) for (let x = bl; x < lev - bl; x++) { const i = (y * lev + x) * 4; for (let j = 0; j < 4; j++) { sa.push(a[i + j]); sb.push(b[i + j]); } }
      ulos.siirrot.push({ nimi: nimi + ' vertailuversio ' + siirto, vertailu: true, ...ero(a, b), sisalla: ero(sa, sb), kuvat: [u.kuva(), w.kuva()] }); }
  }
  return ulos;
}

const sleep = ms => new Promise(o => setTimeout(o, ms));
(async () => {
  const profiili = fs.mkdtempSync(path.join(os.tmpdir(), 'testi1161-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profiili, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let koodi = 1;
  try {
    const porttiTiedosto = path.join(profiili, 'DevToolsActivePort');
    while (!fs.existsSync(porttiTiedosto) || !fs.readFileSync(porttiTiedosto, 'utf8').includes('\n')) { if (chrome.exitCode !== null) throw new Error('Chrome sulkeutui'); await sleep(100); }
    const portti = fs.readFileSync(porttiTiedosto, 'utf8').split('\n')[0];
    const t = (await (await fetch('http://127.0.0.1:' + portti + '/json/list')).json()).find(x => x.type === 'page');
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(o => ws.addEventListener('open', o));
    let id = 0; const jono = new Map();
    ws.addEventListener('message', m => { const x = JSON.parse(m.data); if (jono.has(x.id)) jono.get(x.id)(x); });
    const cdp = (method, params = {}) => new Promise(o => { const i = ++id; jono.set(i, o); ws.send(JSON.stringify({ id: i, method, params })); });
    const r = (await cdp('Runtime.evaluate', { expression: '(' + ajo + ')(' + JSON.stringify(KOODI) + ',' + JSON.stringify(VERTAA) + ')', returnByValue: true })).result;
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
    const u = r.result.value, { siirrot, reiat, ...muut } = u; console.log(JSON.stringify(muut)); console.log('   reiat ' + JSON.stringify(reiat)); for (const s of siirrot) { const { kuvat, ...r } = s; console.log('  ', JSON.stringify(r));
      if (kuvat && process.env.KUVAT) kuvat.forEach((d, i) => fs.writeFileSync(path.join(process.env.KUVAT, s.nimi.replace(/[^a-z0-9]+/gi, '_') + (i ? '_vertaa' : '_uusi') + '.png'), Buffer.from(d.split(',')[1], 'base64'))); }
    const tasan = siirrot.filter(s => !s.vertailu);
    const T = [['lamppu seinän takana: etupinta jää pimeäksi', u.takana.every(a => a >= u.taysi - 3)], ['lamppu edessä: etupinta valaistu', u.edessa.every(a => a < u.taysi - 28)],
      ['seinän pään ohi takahuoneen lamppu valaisee lattiaansa', u.paassa < u.taysi - 28],
      ['valon reuna: suurin muutos 16 px matkalla <= 30/255', u.jyrkin <= 30], ['kahden lampun väliin ei jää tummaa läiskää (< 190)', u.vali < 190], ['ei virheitä', !u.virheet.length],
      ['hehku vain lampun kohdalla, myös loitonnettuna (ei reikiä tyhjässä)', u.reiat.every(r => r.ulkona === 0 && r.sisalla > 0)],
      ['100 kameran siirtoa: ei yhtään valolaskentaa', siirrot.filter(s => !s.vertailu).every(s => s.laskennat === 0)],
      ['siirron jälkeen täsmälleen sama kuva ja paikka kuin puhtaasta piirrosta', tasan.every(s => s.suurin === 0 && s.samaPaikka) && tasan.some(s => s.valoisaa > 0)]];
    for (const [n, ok] of T) console.log(ok ? 'ok' : 'FAIL', n);
    console.log(T.filter(x => x[1]).length + '/' + T.length + ' ok'); koodi = T.every(x => x[1]) ? 0 : 1;
    await cdp('Browser.close');
  } catch (e) { console.error(e); }
  if (chrome.exitCode === null) await new Promise(o => { chrome.once('exit', o); chrome.kill(); });
  try { fs.rmSync(profiili, { recursive: true, force: true }); } catch (e) { console.warn('profiili jäi: ' + profiili + ' ' + e.message); }
  process.exit(koodi);
})();
