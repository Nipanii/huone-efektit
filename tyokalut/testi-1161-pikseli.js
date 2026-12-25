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
    const kaluste = (id, type, x, y, dir) => ({ id, type, model: { getValue: n => n === 'furniture_alpha_multiplier' ? 1 : 0 }, getLocation: () => ({ x, y, z: 0 }), getDirection: () => ({ x: dir }), getState: () => 1 });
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
  // ---- Seurantaspotti kirkkaalla lavalla: huone, hahmot, verho ja spotin valo yhteen kuvaan ruudun pikseleinä.
  const LAVA = [[5.5, 4.5, 15.5, 5.5], [9.5, 5.5, 11.5, 13.5], [6.5, 13.5, 14.5, 15.5]], HEITTIMET = [[9, 6, 90], [9, 9, 90], [9, 12, 90], [12, 6, 0], [12, 9, 270], [15, 12, 270]];
  const kuva = (w, h, piirra) => { const c = document.createElement('canvas'); c.width = w; c.height = h; piirra(c.getContext('2d')); return c; };
  // hahmo: 90 x 130 kuten pelissä, tummia ja värikkäitä vaatteita ja läpinäkyvä tausta · pylväs: lavan edessä seisova esine
  const HAHMO = kuva(90, 130, x => { x.fillStyle = '#201008'; x.fillRect(33, 20, 24, 24); x.fillStyle = '#c02040'; x.fillRect(30, 44, 30, 34); x.fillStyle = '#103060'; x.fillRect(34, 78, 22, 34); x.fillStyle = '#101010'; x.fillRect(32, 112, 26, 8); });
  // sama hahmo ja savu, jonka läpi tausta näkyy (alfa 128). Savu on yli reunavalon (2 px) päässä vartalosta.
  const SAVU = [200, 16, 48, 128], HAHMO_SAVU = kuva(90, 130, x => { x.drawImage(HAHMO, 0, 0); x.fillStyle = 'rgba(' + SAVU.slice(0, 3) + ',' + SAVU[3] / 255 + ')'; x.fillRect(4, 30, 20, 60); });
  // Peli antaa tekstuurin kuvan, jossa väri on valmiiksi kerrottu alfalla (mitattu 25.12.: valkoinen höyry alfalla 1-31 luettiin arvona 9).
  const pelista = k => kuva(k.width, k.height, x => { const q = k.getContext('2d').getImageData(0, 0, k.width, k.height), d = q.data; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) d[i + j] = Math.round(d[i + j] * d[i + 3] / 255); x.putImageData(q, 0, 0); });
  const PYLVAS = kuva(20, 120, x => { x.fillStyle = '#303030'; x.fillRect(0, 0, 20, 120); });
  // lavan palikka 2 x 2 ruutua kuten pelissä: kuva peittää lavan pinnan, joten se ei saa leikata valoa eikä varjoa pois
  const PALIKKA = kuva(128, 90, x => { x.fillStyle = '#aac8d7'; x.beginPath(); for (const [a, b] of [[64, 0], [128, 32], [128, 58], [64, 90], [0, 58], [0, 32]]) x.lineTo(a, b); x.fill(); });
  const PALIKAT = [[6, 4], [8, 4], [10, 4], [12, 4], [14, 4], [10, 6], [10, 8], [10, 10], [10, 12], [7, 14], [9, 14], [11, 14], [13, 14]];
  const PORTAAT = kuva(60, 60, x => { x.fillStyle = '#303030'; x.fillRect(0, 0, 60, 60); });
  const spotissa = (hahmot, { zoom = 1, pylvas = null, portaat = true, siirto = [300, 40], saadot = null, asunKuva = HAHMO, lisaa = [], ilman = -1, tuoli = null, paalla = [] } = {}) => { const rafit = [], kanvakset = []; let aika = 0;
    const el = tag => { if (tag === 'canvas') { const c = document.createElement('canvas'); kanvakset.push(c); return c; } return { style: {}, append() {}, remove() {}, isConnected: false }; };
    const rc = { scale: 1, width: W / zoom, height: H / zoom, screenOffsetX: siirto[0], screenOffsetY: siirto[1] }, geo = p => ({ x: (p.x - p.y) * 32, y: (p.x + p.y) * 16 - p.z * 32 - 300 });
    const lahde = { _events: { update: { context: { _renderer: { extract: { canvas: t => pelista(t.kuva) } } } } } };
    const olio = (id, type, L, dir, k, ox, oy) => { const sp = k && { visible: true, alpha: 255, blendMode: 'normal', offsetX: ox, offsetY: oy, updateCounter: 1, texture: { width: k.width, height: k.height, source: lahde, kuva: k } };
      return { id, type, getLocation: () => L, getDirection: () => ({ x: dir }), getState: () => 1, visualization: sp && { totalSprites: 1, getSprite: () => sp } }; };
    const kalusteet = HEITTIMET.filter((_, i) => i !== ilman).concat(lisaa).map((h, i) => olio(i + 1, 'spotlight', { x: h[0], y: h[1], z: 0 }, h[2])).concat([[8, 8], [13, 8], [11, 17], [7, 17], [14, 17], [7, 3], [13, 3]].map((p, i) => olio(50 + i, 'runway_umbrellalight', { x: p[0], y: p[1], z: 0 }, 90)));
    PALIKAT.forEach((p, i) => kalusteet.push(olio(70 + i, 'runway_block_1', { x: p[0], y: p[1], z: 0 }, 0, PALIKKA, -64, -41)));
    // lavan takana lattialla olevat portaat: kuva ulottuu ruudulla lavan pinnan alle, mutta lava peittää sen, joten se ei saa näkyä varjossa haamuna
    if (portaat) kalusteet.push(olio(90, 'portaat', { x: 9, y: 12, z: 0 }, 0, PORTAAT, -30, -20));
    if (pylvas) kalusteet.push(olio(99, pylvas.tyyppi || 'pylvas', { ...pylvas, z: 0 }, 0, PYLVAS, -10, -110));
    if (tuoli) kalusteet.push(olio(98, 'tuoli', { ...tuoli, z: 0 }, 0, PYLVAS, -10, -110));
    const hah = hahmot.map((h, i) => { const L = { x: h[0], y: h[1], z: 0.8 }; return Object.assign(olio(-1 - i, 'user', L, 0, asunKuva, -45, -114), { L }); });
    const e = { activeRoomId: 1161, updateObjectRoomColor() {}, getRoomOwnObject: () => null, getRoomObjects: (r, c) => c === 100 ? hah : kalusteet, getRoomObjectBoundingRectangle: () => null,
      getFurnitureStackingHeightMap: () => ({ width: 20, height: 20, getTileHeight: () => 0 }), getLegacyWallGeometry: () => ({ isRoomTile: () => true, getHeight: () => 0 }), getRoomInstanceGeometry: () => ({ getScreenPoint: geo }), getRoomInstanceRenderingCanvas: () => rc };
    // paalla = lavan palikoiden numerot, jotka peli piirtää hahmon päälle (pienempi z piirretään myöhemmin). Pelissä palikan kuva 0 jää silloinkin hahmon taakse ja vasta kuva 1 on edessä.
    if (paalla.length) rc._sortableSprites = hah.map(h => ({ sprite: h.visualization.getSprite(), z: 100 })).concat(PALIKAT.flatMap((p, i) => { const v = kalusteet.find(k => k.id === 70 + i).visualization, etu = v.getSprite(), taka = { ...etu }; v.totalSprites = 2; v.getSprite = n => n ? etu : taka; return [{ sprite: taka, z: 200 }, { sprite: etu, z: paalla.includes(i) ? 50 : 199 }]; }));
    const win = { NitroDevTools: { roomEngine: e } }, peli = { onmousedown() {}, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) };
    new Function('kupla', 'window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', koodi())(undefined, win, { createElement: el, querySelectorAll: () => [peli], body: { appendChild() {} } }, f => rafit.push(f), () => {}, { now: () => aika });
    if (saadot) Object.assign(win.valot1161, saadot);
    for (let i = 0; i < 90; i++) { aika += 100; rafit.shift()(); }   // 9 s: spotti ja lavan himmennys ovat perillä
    const askel = () => { aika += 16; rafit.shift()(); };
    // koko spotin valon määrä (alfojen summa) ja suurin alfa lavan yläpinnan ulkopuolella
    const valo = () => { const s = kanvakset[3]; return s && s.style.display !== 'none' ? s.getContext('2d').getImageData(0, 0, s.width, s.height).data : []; };
    const valoa = () => { let q = 0; const d = valo(); for (let i = 3; i < d.length; i += 4) q += d[i] * d[i - 2] / 255; return q; };   // vihreä kanava alfalla painotettuna: lavan varjo on mustaa eikä ole valoa
    const ruutu = (x, y, z) => { const p = geo({ x, y, z }); return { x: (p.x + Math.trunc(rc.width / 2) + rc.screenOffsetX) * zoom, y: (p.y + Math.trunc(rc.height / 2) + rc.screenOffsetY) * zoom }; };
    const alue = (x, l, z, vari) => { x.fillStyle = vari; x.beginPath(); for (const [a, b] of [[l[0], l[1]], [l[2], l[1]], [l[2], l[3]], [l[0], l[3]]]) { const p = ruutu(a, b, z); x.lineTo(p.x, p.y); } x.fill(); };
    const pohja = kuva(W, H, x => { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); alue(x, [-0.5, -0.5, 19.5, 19.5], 0, '#e0e0e0'); for (const l of LAVA) alue(x, l, 0.8, '#aac8d7'); });
    const piirraOlio = (x, o, k, ox, oy) => { const L = o.getLocation(), p = ruutu(L.x, L.y, L.z); x.drawImage(k, p.x + ox * zoom, p.y + oy * zoom, k.width * zoom, k.height * zoom); };
    const maski = kuva(W, H, x => { for (const o of hah) piirraOlio(x, o, asunKuva, -45, -114); if (pylvas) piirraOlio(x, kalusteet.at(-1), PYLVAS, -10, -110); });
    const raaka = kuva(W, H, x => { x.drawImage(pohja, 0, 0); x.drawImage(maski, 0, 0); });
    const valmis = kuva(W, H, x => { x.drawImage(raaka, 0, 0); const [v, , , s] = kanvakset, [, tx, ty] = v.style.transform.match(/translate\((.*)px,(.*)px\)/).map(Number);
      x.drawImage(v, tx, ty, parseFloat(v.style.width) / 100 * W, parseFloat(v.style.height) / 100 * H);
      if (s && s.style.display !== 'none' && s.style.transform) { const q = s.style.transform.match(/translate\((.*)px,(.*)px\) scale\((.*),(.*)\)/).map(Number); x.imageSmoothingEnabled = zoom !== 1; x.drawImage(s, q[1], q[2], s.width * q[3], s.height * q[4]); } });
    const D = c => c.getContext('2d').getImageData(0, 0, W, H).data, a = D(raaka), b = D(valmis), m = D(maski), P = D(pohja);
    const valoisuus = (x, y) => { const p = ruutu(x, y, 0.8), i = (Math.round(p.y) * W + Math.round(p.x)) * 4; return Math.round(0.299 * b[i] + 0.587 * b[i + 1] + 0.114 * b[i + 2]); };
    let asu = 0, asuPikselit = 0, musta = 0; const reuna = zoom === 1 ? 0 : 3;   // loitonnettuna kuvan reuna sekoittuu taustaan, joten reunapikselit jätetään pois
    const sisalla = (x, y) => { for (const [dx, dy] of [[0, 0], [reuna, 0], [-reuna, 0], [0, reuna], [0, -reuna]]) if (m[((y + dy) * W + x + dx) * 4 + 3] < 255) return false; return true; };
    for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) { const i = (y * W + x) * 4; let nousu = 0; for (let j = 0; j < 3; j++) nousu = Math.max(nousu, b[i + j] - a[i + j]);
      if (m[i + 3] === 255 && sisalla(x, y)) { asuPikselit++; asu = Math.max(asu, nousu); } else if (!m[i + 3] && P[i] + P[i + 1] + P[i + 2] === 0) musta = Math.max(musta, nousu); }
    const yli = () => { const s = kanvakset[3]; if (!s) return null; const q = s.style.transform.match(/translate\((.*)px,(.*)px\)/).map(Number), d = valo(); let suurin = 0;
      const lavalla = kuva(s.width, s.height, x => { x.translate(-q[1], -q[2]); x.lineWidth = 2; for (const l of LAVA) { alue(x, l, 0.8, '#fff'); x.strokeStyle = '#fff'; x.closePath(); x.stroke(); } }).getContext('2d').getImageData(0, 0, s.width, s.height).data;   // viiva 2: reunapikselin pehmennys
      for (let i = 3; i < d.length; i += 4) if (!lavalla[i]) suurin = Math.max(suurin, d[i]); return suurin; };
    const valokuva = () => kuva(W, H, x => { const s = kanvakset[3], q = s.style.transform.match(/translate\((.*)px,(.*)px\)/).map(Number); x.drawImage(s, Math.round(q[1]), Math.round(q[2])); }).getContext('2d').getImageData(0, 0, W, H).data;
    return { hah, askel, valo, valokuva, ruutu, pikselit: b, maski: m, saada: o => Object.assign(win.valot1161, o), asetus: n => win.valot1161[n], valoa, yli, valoisuus, asu, asuPikselit, musta, piirrot: win.valot1161.piirrot, valoPiirrot: win.valot1161.valoPiirrot, virheet: win.valot1161.loki, url: () => valmis.toDataURL() }; };
  const koodi = () => KOODI;
  ulos.spotti = {};
  for (const [nimi, hahmot, o] of [['yksi', [[10, 14]], {}], ['verholla', [[11, 5]], {}], ['kaksi', [[10, 8], [11, 14]], {}], ['kaksi samassa valossa', [[10, 14], [11, 14]], {}], ['zoom 0.5', [[10, 14], [11, 8]], { zoom: 0.5 }], ['esine edessä', [[11, 9]], { pylvas: { x: 12, y: 10 } }]]) {
    const m = spotissa(hahmot, o);
    // kiekon keskialue hahmon jalkojen vieressä ja sama lavan pinta valon ulkopuolella
    ulos.spotti[nimi] = { kiekko: hahmot.map(([x, y]) => Math.max(m.valoisuus(x + 0.6, y - 0.4), m.valoisuus(x - 0.4, y + 0.6 > 15.4 ? y : y + 0.6))), lava: m.valoisuus(7, 14), asu: m.asu, asuPikselit: m.asuPikselit, musta: m.musta, laskennat: m.piirrot, virheet: m.virheet, url: m.url() }; }
  ulos.haamu = [true, false].map(portaat => spotissa([[11, 6]], { portaat, saadot: { spottiKiila: 0 } }).valoisuus(10, 13));   // sama lavan kohta portaiden kanssa ja ilman
  // Kiekko, hohto ja kiilto pysyvät lavan yläpinnalla: malli lavan reunoilla, kulmissa ja verholla, ilman ilmassa kulkevaa kiilaa.
  ulos.yli = [[11, 5], [6, 5], [15, 5], [10, 9], [11, 9], [7, 14], [14, 15], [10, 15], [11, 13]].map(p => spotissa([p], { saadot: { spottiKiila: 0, spottiReuna: 0 } }).yli());
  // Osittainen piirto: kävelyn, asennon ja toisen hahmon liikkeen jälkeen kuva on sama kuin kokonaan alusta piirrettynä (säätö pois ja takaisin piirtää kaiken).
  // Enintään tuhannesosa pikseleistä saa erota: selain näytteistää venytetyn kiilakuvan linssin vieressä hieman eri tavalla rajatulla alueella (mitattu 4 pikseliä 52739:stä).
  { const m = spotissa([[11, 5], [10, 9], [12, 12]], { pylvas: { x: 12, y: 10 } }), [A, B, C] = m.hah.map(h => h.L); let suurin = 0, piirtoja = 0; ulos.osittain = [];
    for (const [ya, yb, xc] of [[8, 7, 12.6], [13, 9, 13.4], [14.6, 3, 12]]) { const a0 = A.y, b0 = B.y, c0 = C.x; for (let i = 1; i <= 80; i++) { A.y = a0 + (ya - a0) * i / 80; B.y = b0 + (yb - b0) * i / 80; C.x = c0 + (xc - c0) * i / 80; m.askel(); }
      for (let i = 0; i < 70; i++) m.askel();   // häivytykset (900 ms) loppuun, jotta vertailun aikana ei muutu mikään
      const osin = m.valo().slice(); const kiilto = m.asetus('spottiKiilto'); m.saada({ spottiKiilto: kiilto / 2 }); m.askel(); m.saada({ spottiKiilto: kiilto }); m.askel(); const kaikki = m.valo(); let ero = 0, valoisia = 0; B.y = yb;
      for (let i = 3; i < osin.length; i += 4) { if (Math.abs(osin[i] - kaikki[i]) > 1) ero++; if (kaikki[i]) valoisia++; } ulos.osittain.push([ero, valoisia]); } }
  // Neljä lisäheitintä lavan edessä: lavan kirkkaus mallin ympärillä (kiekon säde 1,15 ruutua) ei saa kasvaa, valo vain jakautuu useammalle.
  ulos.lisaa = [[11, 14], [8, 15], [13, 15]].map(p => [[], [[7, 16, 90], [16, 16, 270], [9, 20, 0], [12, 20, 0]]].map(lisaa => { const m = spotissa([p], { lisaa }); let q = 0, n = 0;
    for (let y = p[1] - 1; y <= p[1] + 1; y += 0.1) for (let x = p[0] - 1; x <= p[0] + 1; x += 0.1) if (Math.hypot(x - p[0], y - p[1]) < 1.15 && LAVA.some(l => x > l[0] && x < l[2] && y > l[1] && y < l[3])) { q += m.valoisuus(x, y); n++; } return +(q / n).toFixed(1); }));
  // Jokaisen etuheittimen kiila näkyy: kun yksi heitin sammutetaan, kuva muuttuu sen kiilan kohdalla (linssistä malliin, hahmo pois luettuna). Vertailu: saman kuvan takaheittimet.
  { const ETU = [[7, 16, 90], [16, 16, 270], [9, 20, 0], [12, 20, 0]], LINSSI = 2.95; ulos.etukiilat = [[11, 15], [8, 15], [13, 15], [10, 12]].map(p => { const kaikki = spotissa([p], { lisaa: ETU }), W0 = 1600;
    const muutos = (h, z, ilman) => { let q = 0, n = 0; for (let t = 0.1; t <= 0.8; t += 0.01) { const a = kaikki.ruutu(h[0], h[1], LINSSI), b = kaikki.ruutu(p[0], p[1], z), i = (Math.round(a.y + (b.y - a.y) * t) * W0 + Math.round(a.x + (b.x - a.x) * t)) * 4;
      if (kaikki.maski[i + 3] || !(i >= 0)) continue; let d = 0; for (let j = 0; j < 3; j++) d = Math.max(d, Math.abs(kaikki.pikselit[i + j] - ilman.pikselit[i + j])); q += d; n++; } return +(q / n).toFixed(1); };
    return { etu: ETU.map((h, i) => muutos(h, 2.2, spotissa([p], { lisaa: ETU.filter((_, j) => j !== i) }))), taka: HEITTIMET.map((h, i) => muutos(h, 0.8, spotissa([p], { lisaa: ETU, ilman: i }))) }; }); }
  // Tuomaripöytä kiilojen tiellä, tuomari sen takana istumassa ja malli: yksikään niiden pikseli ei vaalene.
  { const m = spotissa([[11, 15], [10, 17]], { lisaa: [[7, 16, 90], [16, 16, 270], [9, 20, 0], [12, 20, 0]], pylvas: { x: 11, y: 16, tyyppi: 'ads_idol_desk' } }); ulos.tuomarit = { asu: m.asu, n: m.asuPikselit };
    // Tuoli pöydän edessä: kiila näkyy tuolin päällä myös siinä, missä pöytä jää tuolin taakse. Verrataan samaan kohtaan ilman pöytää.
    const [P, I] = [{ x: 11, y: 16, tyyppi: 'ads_idol_desk' }, null].map(pylvas => spotissa([[11, 15]], { lisaa: [[12, 20, 0]], pylvas, tuoli: { x: 11.5, y: 16.5 } }).valokuva()), k = m.ruutu(11.5, 16.5, 0); let valoa = 0, ero = 0;
    for (let y = Math.round(k.y) - 108; y < k.y + 8; y++) for (let x = Math.round(k.x) - 8; x < k.x + 8; x++) { const i = (y * 1600 + x) * 4 + 3; if (I[i] > 1) valoa++; ero = Math.max(ero, Math.abs(P[i] - I[i])); } Object.assign(ulos.tuomarit, { valoa, ero }); }
  // Kävelevän hahmon alareuna jää lavan palikan alle: siinä näkyy lavaa, joten valon pitää olla sama kuin ilman hahmoa. Hahmon näkyvä osa ja palikka 10 (9,14) kohdassa 11 · 13,9. Reunapikselit (naapuri eri puolella) ovat sekoittuneet, joten ne jätetään pois.
  { const p = [11, 13.9], TYHJA = kuva(90, 130, () => {}), o = { paalla: [10, 11], saadot: { spottiReuna: 0 } }, A = spotissa([p], o), B = spotissa([p], { ...o, asunKuva: TYHJA }), P = A.ruutu(p[0], p[1], 0.8); let alla = 0, eroja = 0, asu = 0, auki = 0; const a = A.pikselit, b = B.pikselit;
    const peitto = kuva(1600, 900, x => { for (const i of o.paalla) { const q = A.ruutu(PALIKAT[i][0], PALIKAT[i][1], 0); x.drawImage(PALIKKA, Math.round(q.x) - 64, Math.round(q.y) - 41); } }).getContext('2d').getImageData(0, 0, 1600, 900).data;
    const va = A.valokuva(), vb = B.valokuva(); const sisalla = (d, i, arvo) => [0, 4, -4, 6400, -6400].every(q => d[i + q] === arvo); for (let i = 6403; i < A.maski.length - 6400; i += 4) { if (!sisalla(A.maski, i, 255)) continue; if (sisalla(peitto, i, 255)) { alla++; if (Math.abs(va[i] - vb[i]) > 1) eroja++; } else if (sisalla(peitto, i, 0)) { asu++; if (va[i] > 1) auki++; } }
    ulos.helma = { alla, eroja, asu, auki }; }
  // Läpikuultava pikseli valossa: alfa * oma väri + (1 - alfa) * sama valaistu kohta ilman savua, ei mitään sen yli. Myös lavan varjossa kiekon reunalla ja lavan päässä.
  // Mitataan savun sisäosa: hahmon korkeus ruudulla on murtoluku, joten reunarivit ovat sekoittuneet. Huoneen pimeys on pois, koska se himmentää myös savun omaa väriä.
  ulos.savu = [[10, 9], [7, 14], [11, 14]].map(p => { const saadot = { tummuus: 0, lavaHimmennys: 0 }, S = spotissa([p], { asunKuva: HAHMO_SAVU, saadot }), I = spotissa([p], { saadot }); let yli = 0, ali = 0, n = 0;
    for (let i = 0; i < S.maski.length; i += 4) { const a = S.maski[i + 3], savua = q => S.maski[i + 3 + q * W * 4] === SAVU[3]; if (!savua(0) || !savua(-1) || !savua(1)) continue; n++; for (let j = 0; j < 3; j++) { const e = S.pikselit[i + j] - (a / 255 * SAVU[j] + (1 - a / 255) * I.pikselit[i + j]); yli = Math.max(yli, e); ali = Math.min(ali, e); } }
    return { n, yli: +yli.toFixed(1), ali: +ali.toFixed(1) }; });
  // Välke: malli kävelee verholta T-kohtaan ja lavan päähän 2 ruutua sekunnissa, toinen malli kävelee verhon takaa lavalle ja takaisin. Suurin valon määrän muutos yhdessä ruudussa (16 ms).
  { const m = spotissa([[11, 5], [10, 2]], { lisaa: [[7, 16, 90], [16, 16, 270], [9, 20, 0], [12, 20, 0]] }), [A, B] = m.hah.map(h => h.L); let ed = m.valoa(), taso = 0, kavely = 0, vaihto = 0; const mittaa = () => { m.askel(); const v = m.valoa(), e = Math.abs(v - ed); ed = v; taso = Math.max(taso, v); return e; };
    for (const [x, y] of [[11, 14], [7, 14]]) { const n = Math.round(Math.hypot(x - A.x, y - A.y) / 0.032), dx = (x - A.x) / n, dy = (y - A.y) / n; for (let i = 0; i < n; i++) { A.x += dx; A.y += dy; kavely = Math.max(kavely, mittaa()); } }
    const yksi = ed; for (const [alku, loppu] of [[2, 6], [6, 2]]) { for (let i = 1; i <= 125; i++) { B.y = alku + (loppu - alku) * i / 125; vaihto = Math.max(vaihto, mittaa()); } for (let i = 0; i < 80; i++) vaihto = Math.max(vaihto, mittaa()); }
    ulos.valke = { kavely: +(100 * kavely / yksi).toFixed(2), vaihto: +(100 * vaihto / yksi).toFixed(2), yksi, taso }; }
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
    const u = r.result.value, { siirrot, reiat, spotti, ...muut } = u; for (const [nimi, { url, ...s }] of Object.entries(spotti)) { console.log('   spotti ' + nimi, JSON.stringify(s)); if (process.env.KUVAT) fs.writeFileSync(path.join(process.env.KUVAT, 'spotti-' + nimi.replace(/[^a-z0-9]+/gi, '_') + '.png'), Buffer.from(url.split(',')[1], 'base64')); }
    const S = Object.values(spotti); console.log(JSON.stringify(muut)); console.log('   reiat ' + JSON.stringify(reiat)); for (const s of siirrot) { const { kuvat, ...r } = s; console.log('  ', JSON.stringify(r));
      if (kuvat && process.env.KUVAT) kuvat.forEach((d, i) => fs.writeFileSync(path.join(process.env.KUVAT, s.nimi.replace(/[^a-z0-9]+/gi, '_') + (i ? '_vertaa' : '_uusi') + '.png'), Buffer.from(d.split(',')[1], 'base64'))); }
    const tasan = siirrot.filter(s => !s.vertailu);
    const T = [['lamppu seinän takana: etupinta jää pimeäksi', u.takana.every(a => a >= u.taysi - 3)], ['lamppu edessä: etupinta valaistu', u.edessa.every(a => a < u.taysi - 28)],
      ['seinän pään ohi takahuoneen lamppu valaisee lattiaansa', u.paassa < u.taysi - 28],
      ['valon reuna: suurin muutos 16 px matkalla <= 30/255', u.jyrkin <= 30], ['kahden lampun väliin ei jää tummaa läiskää (< 190)', u.vali < 190], ['ei virheitä', !u.virheet.length],
      ['hehku vain lampun kohdalla, myös loitonnettuna (ei reikiä tyhjässä)', u.reiat.every(r => r.ulkona === 0 && r.sisalla > 0)],
      ['100 kameran siirtoa: ei yhtään valolaskentaa', siirrot.filter(s => !s.vertailu).every(s => s.laskennat === 0)],
      ['siirron jälkeen täsmälleen sama kuva ja paikka kuin puhtaasta piirrosta', tasan.every(s => s.suurin === 0 && s.samaPaikka) && tasan.some(s => s.valoisaa > 0)],
      ['spotin kiekko erottuu kirkkaalla lavalla (vähintään 100/255 lavaa vaaleampi; 48a240f oli 47 ja versio ilman lavan varjoa 81, kumpikaan ei erottunut), myös kahdella mallilla ja zoomilla 0,5', S.every(s => s.kiekko.every(k => k - s.lava >= 100))],
      ['spotti ei vaalenna yhtään hahmon tai edessä olevan esineen pikseliä', S.every(s => s.asuPikselit > 0 && s.asu <= 1)],
      ['lavan takana olevan esineen kuva ei näy lavan varjossa', u.haamu[0] === u.haamu[1]],
      ['kiekko ei valu lavan reunan yli (9 kohtaa reunoilla, kulmissa ja verholla)', u.yli.every(v => v === 0)],
      ['osittain piirretty valo on sama kuin kokonaan alusta piirretty', u.osittain.every(([eroja, n]) => eroja <= n / 1000 && n > 1000)],
      ['neljä lisäheitintä ei kirkasta lavaa mallin ympärillä', u.lisaa.every(([kuusi, kymmenen]) => kymmenen <= kuusi)],
      ['jokaisen etuheittimen kiila näkyy vähintään yhtä selvästi kuin takaheitinten kiilat keskimäärin (4 mallin paikkaa)', u.etukiilat.every(({ etu, taka }) => Math.min(...etu) >= taka.reduce((a, b) => a + b, 0) / taka.length && Math.min(...etu) > 0)],
      ['etukiilat eivät vaalenna tuomaripöytää, tuomaria eikä mallin asua', u.tuomarit.n > 0 && u.tuomarit.asu <= 1],
      ['etukiila näkyy pöydän edessä olevan tuolin päällä samanlaisena kuin ilman pöytää', u.tuomarit.valoa > 0 && u.tuomarit.ero <= 1],
      ['palikan alle jäävä helma ei jätä läiskää lavaan, näkyvä asu ei vaalene', u.helma.alla > 0 && u.helma.asu > 0 && u.helma.eroja === 0 && u.helma.auki === 0],
      // 2 = pyöristys kahdessa päällekkäisessä 8-bittisessä kerroksessa (valo ja hahmo), yksi kummassakin
      ['läpikuultava savu ei vaalene eikä tummu enempää kuin sen alfa sallii (3 kohtaa)', u.savu.every(v => v.n > 1000 && v.yli <= 2 && v.ali >= -2)],
      // vertailu: pehmeä syttyminen 900 ms muuttaa valoa jyrkimmillään 1,5 * 16 / 900 = 2,7 % ruudussa; kävely ei saa muuttaa valoa nopeammin
      ['ei välkettä: kävely ja mallin vaihto muuttavat valon määrää ruudussa vähemmän kuin pehmeä syttyminen', u.valke.kavely > 0 && u.valke.kavely < 2.7 && u.valke.vaihto < 2.7],
      ['huoneen ulkopuolinen musta ei muutu', S.every(s => s.musta === 0)], ['spotti: ei virheitä, yksi valolaskenta', S.every(s => !s.virheet.length && s.laskennat === 1)]];
    if (process.env.LUVUT) console.log('LUVUT ' + JSON.stringify({ etukiilat: u.etukiilat, lisaa: u.lisaa, tuomarit: u.tuomarit, valke: u.valke, helma: u.helma }));
    for (const [n, ok] of T) console.log(ok ? 'ok' : 'FAIL', n);
    console.log(T.filter(x => x[1]).length + '/' + T.length + ' ok'); koodi = T.every(x => x[1]) ? 0 : 1;
    await cdp('Browser.close');
  } catch (e) { console.error(e); }
  if (chrome.exitCode === null) await new Promise(o => { chrome.once('exit', o); chrome.kill(); });
  try { fs.rmSync(profiili, { recursive: true, force: true }); } catch (e) { console.warn('profiili jäi: ' + profiili + ' ' + e.message); }
  process.exit(koodi);
})();
