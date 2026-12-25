// Huone 1161 (Robon Catwalk): valkokankaalla suora "kameran kuva" muotinäytöksestä. Kuvassa kulkee se malli, joka on lavalla, samassa asussa,
// asennossa ja kohdassa, kolmesta kamerasta nähtynä. Vain katsojan ruudulla, ei paketteja palvelimelle.
// Tausta on valmis kuva tyhjästä lavasta (kuvat/1161-tv-<n>.webp), ja malli piirretään sen päälle kameran samalla kuvauksella (KAMERAT[n].pv).
// Malli tulee pelin omasta huoneoliosta, joten näytöksen kävelijät (1161-naytos.js) ja lavalla olevat pelaajat toimivat samalla tavalla.
// Kamera vaihtuu mallin paikan mukaan: verholta tullessa 1, lavalla kävellessä 2, lavan päässä 3. Tyhjä lava näkyy kamerasta 1.
// Kuva on oma elementtinsä kankaan päällä. Se piirretään uudelleen vain, kun jokin kuvassa muuttuu; kameran raahaus vain siirtää sitä.
// Toimii moottorissa: palauttaa siivousfunktion. Konsolissa: tv1161.pois() · tv1161.tila (kamera, malli, piirtokerrat)

const HUONE = 1161;
const KANGAS = 'cine_screen';
// Kankaan oma ruutu suunnassa 0, pikseleinä esineen paikasta (esineen kuvakerrokset i-n, 64 px:n ruutu). Yläreuna laskee 1:2.
const RUUTU = { x: -32, y: -170, w: 192, h: 138 };
const W = 384, H = 276;            // piirtokuvan koko: ruutu kaksinkertaisena, jotta se on tarkka myös lähellä
const KUVAT = 'https://nipanii.github.io/huone-efektit/kuvat/1161-tv-';
// pv = kameran projektio x näkymä (sarakkeittain, akselit x, korkeus, y), polttoväli kuvapisteinä, kierto = montako kahdeksasosaa mallia käännetään
//   verrattuna pelin omaan kulmaan. Laskettu samassa ajossa kuin taustakuvat, joten ne vaihdetaan aina yhdessä.
const KAMERAT = [
  { w: 540, h: 324, kierto: -2, fov: 42, pv: [1.105246, 0.6143086, 0.6667764, 0.6666282, 0, 2.45596, -0.3335612, -0.3334871, 1.105246, -0.6143086, -0.6667764, -0.6666282, -19.89442, -7.123558, 5.268305, 5.467113] },
  { w: 540, h: 324, kierto: 2, fov: 38, pv: [-1.232152, -0.9116862, -0.6337456, -0.6336048, 0, 2.602325, -0.4440468, -0.4439481, -1.232152, 0.9116862, 0.6337456, 0.6336048, 28.3395, -5.335639, 8.523023, 8.721107] },
  { w: 640, h: 340, kierto: 0, fov: 40, pv: [1.032091, -1.128812, -0.5756269, -0.575499, 0, 2.236113, -0.5811643, -0.5810352, -1.032091, -1.128812, -0.5756269, -0.575499, 4.128365, 25.3241, 24.31426, 24.50884] },
];
const PIKSELI = 1 / 39;            // hahmokuvan pikseli ruutuina, sama kuin taustojen piirrossa (1167-3d-nakyma.js SC)
const TYHJA = { x: 10.5, y: 5.5, z: 0.8 };   // mihin kamera 1 katsoo, kun lavalla ei ole ketään: verhon edusta
// Catwalk: verhon etupuoli, varsi ja poikki, samat ruudut kuin 1161.js:n seurantaspotilla. Verhon takaa ei näytetä mitään.
const CATWALK = [{ x: [6, 15], y: [5, 5] }, { x: [10, 11], y: [6, 13] }, { x: [7, 14], y: [14, 15] }];
const catwalkilla = L => { const x = Math.round(L.x), y = Math.round(L.y); return CATWALK.some(c => x >= c.x[0] && x <= c.x[1] && y >= c.y[0] && y <= c.y[1]); };
const kameraKohdalle = y => (y < 9 ? 0 : y < 13.5 ? 1 : 2);

if (window.tv1161) window.tv1161.pois();   // uudelleenlataus korvaa vanhan
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('tv1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }

let paalla = true, raf = 0;
const tila = { kamera: 0, malli: null, nimi: '', mallit: [], piirrot: 0, virhe: null };

// ---- ruutu: huoneen valojen (z 1) päällä, puhekuplien (z 20) alla ----
const kerros = document.createElement('div');
kerros.id = 'tv1161';
kerros.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;z-index:2;display:none';
const kuva = document.createElement('canvas');
kuva.width = W; kuva.height = H;
kuva.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0';
kerros.append(kuva);
document.body.append(kerros);
const cx = kuva.getContext('2d', { alpha: false });   // peittävä: kankaan läpikuultava ruutu ei näy läpi

for (const [i, k] of KAMERAT.entries()) {
  k.poltto = k.h / 2 / Math.tan(k.fov * Math.PI / 360);
  k.tausta = new Image();
  k.tausta.onload = () => { viimeksi = null; };
  k.tausta.src = KUVAT + (i + 1) + '.webp';
}
let viimeksi = null;               // viimeksi piirretyn kuvan avain; null = piirrä uudelleen

const kuvaan = (k, x, y, z) => { const m = k.pv, a = x + 0.5, b = y + 0.5, w = m[3] * a + m[7] * z + m[11] * b + m[15];
  return { x: ((m[0] * a + m[4] * z + m[8] * b + m[12]) / w + 1) / 2 * k.w, y: (1 - (m[1] * a + m[5] * z + m[9] * b + m[13]) / w) / 2 * k.h, w, koko: k.poltto / w * PIKSELI }; };

// ---- mallit ----
// Jokaisella lavalla olevalla on oma avatar-olio samalla asulla. Siihen kopioidaan huoneolion toiminnot ja animaation vaihe, ja vain suunta on
// kameran mukainen. Valmiit kuvat pidetään muistissa niin kauan kuin malli on lavalla (askel on neljä kuvaa suuntaa kohden).
const mallit = new Map();          // huoneolion tunnus -> { nro, asu, avatar, toiminnot, kuvat: Map, kuva }
let laskuri = 0, piirtaja = null;
const renderoija = () => {         // pelin PIXI-renderöijä lattiapinnan tekstuurin kuuntelijasta
  if (piirtaja) return piirtaja;
  const s = e.getRoomInstanceRenderingCanvas(HUONE, 1)._display.children.find(q => /^plane\.floor@/.test(q.tag || '')), k = s && s.texture.source._events.update;
  const c = [].concat(k || []).map(l => l && l.context).find(q => q && q._renderer);
  return (piirtaja = c ? c._renderer : null);
};
const vapauta = m => { if (m.avatar) m.avatar.dispose(); m.avatar = null; };
const poistaMalli = id => { vapauta(mallit.get(id)); mallit.delete(id); };
// Mallin kuva kamerassa: { c (kanvas), x, y (jalkojen kohta kuvassa) } tai null, kun vaatteet vielä latautuvat.
const mallinKuva = (m, vis, kierto) => {
  const a = vis._avatarImage;
  if (!a || !a._actions || (a.isPlaceholder && a.isPlaceholder())) return null;
  const asu = vis._figure + '|' + vis._gender;
  if (!m.avatar || m.asu !== asu) {
    vapauta(m);
    const uusi = vis._data.createAvatarImage(vis._figure, 64, vis._gender);
    if (!uusi || (uusi.isPlaceholder && uusi.isPlaceholder())) { if (uusi) uusi.dispose(); return null; }
    Object.assign(m, { avatar: uusi, asu, toiminnot: null, avain: '', kuvat: new Map(), kuva: null });
  }
  const o = m.avatar, runko = (a._mainDirection + kierto + 8) % 8, paa = (a._headDirection + kierto + 8) % 8, avain = runko + '|' + paa + '|' + a._frameCounter;
  if (m.toiminnot === a._actions && m.avain === avain) return m.kuva;
  if (m.toiminnot !== a._actions) {
    o._actions = a._actions.map(t => new t.constructor(t.actionType, t.actionParameter, t.startFrame));
    o._actionsSorted = false; o.endActionAppends(); m.toiminnot = a._actions;
  }
  o.setDirection('full', runko - o._directionOffset); if (paa !== runko) o.setDirection('head', paa - o._directionOffset);   // setDirection lisää toiminnon oman käännön itse
  if (o._frameCounter > a._frameCounter) o.resetAnimationFrameCounter();
  if (o._frameCounter !== a._frameCounter) o.updateAnimationByFrames(a._frameCounter - o._frameCounter);
  m.avain = avain;
  // Sama avain kuin pelin omassa kuvamuistissa: jo piirrettyä vaihetta ei piirretä eikä lueta näytönohjaimelta uudestaan.
  const pohja = o._structure.getCanvas(o._scale, o._mainAction.definition.geometryType), vaihe = o.getFrameKey(pohja, o.collectBodyPartImages('full'));
  let c = vaihe && m.kuvat.get(vaihe);
  if (!c) { const r = renderoija(), t = r && o.processAsTexture('full', false); if (!t) { m.avain = ''; return null; } c = r.texture.generateCanvas(t); if (vaihe) m.kuvat.set(vaihe, c); }
  const [sx = 0, sy = 0] = o.getCanvasOffsets() || [];   // sijoitus kuten AvatarVisualization.ts: kuvan alareuna 16 px ruudun keskikohdan alla
  return (m.kuva = { c, x: c.width / 2 - sx, y: c.height - 16 - sy - (vis._postureOffset || 0) });
};

// ---- kuvan sisältö ----
const paivitaKuva = () => {
  const lavalla = [];
  for (const o of e.getRoomObjects(HUONE, 100) || []) {
    const L = o && o.getLocation(), vis = o && o.visualization;
    if (!L || !vis || !vis._data || !vis._data.createAvatarImage || !catwalkilla(L)) continue;   // lemmikeillä ei ole asua
    if (!mallit.has(o.id)) mallit.set(o.id, { nro: ++laskuri, avatar: null });
    lavalla.push({ id: o.id, x: L.x, y: L.y, z: L.z, vis, m: mallit.get(o.id) });
  }
  for (const id of [...mallit.keys()]) if (!lavalla.some(q => q.id === id)) poistaMalli(id);
  // Kamera seuraa viimeksi verhosta tullutta näytöksen mallia. Kun näytöstä ei ole, se seuraa viimeksi lavalle tullutta pelaajaa.
  const n = window.naytos1161, asut = n ? n.lavalla().map(t => n.asu(t)).filter(Boolean) : [];
  let kohde = null, nimi = '';
  for (const a of asut) { const q = lavalla.find(p => p.id === a.id); if (q) { kohde = q; nimi = a.otsikko; } }
  if (!kohde && lavalla.length) {
    kohde = lavalla.reduce((p, q) => (q.m.nro > p.m.nro ? q : p));
    const u = e._roomSessionManager.getSession(HUONE).userDataManager.getUserDataByIndex(kohde.id); nimi = u ? u.name : '';
  }
  const nro = kohde ? kameraKohdalle(kohde.y) : 0, k = KAMERAT[nro];
  if (!k.tausta.naturalWidth) return false;   // tausta latautuu
  // Rajaus seuraa mallia taustakuvan sisällä.
  const p = kohde || TYHJA, t = kuvaan(k, p.x, p.y, p.z), raja = (v, max) => Math.round(Math.max(0, Math.min(max, v)));
  const vasen = raja(t.x - W / 2, k.w - W), yla = raja(t.y - 55 * t.koko - H / 2, k.h - H);   // 55 px = hahmon puoliväli
  const piirto = [], avain = [nro, vasen, yla, nimi];
  for (const q of lavalla) { const h = mallinKuva(q.m, q.vis, k.kierto); if (!h) continue;
    const r = kuvaan(k, q.x, q.y, q.z), x = Math.round(r.x - h.x * r.koko) - vasen, y = Math.round(r.y - h.y * r.koko) - yla;
    piirto.push({ c: h.c, x, y, w: h.c.width * r.koko, h: h.c.height * r.koko, syvyys: r.w }); avain.push(h.c, x, y); }
  Object.assign(tila, { kamera: nro + 1, malli: kohde && kohde.id, nimi, mallit: lavalla.map(q => q.id) });
  if (viimeksi && viimeksi.length === avain.length && avain.every((v, i) => v === viimeksi[i])) return true;
  viimeksi = avain; tila.piirrot++;
  cx.drawImage(k.tausta, vasen, yla, W, H, 0, 0, W, H);
  for (const q of piirto.sort((a, b) => b.syvyys - a.syvyys)) cx.drawImage(q.c, q.x, q.y, q.w, q.h);
  const laatta = (teksti, y) => { cx.font = 'bold 15px Ubuntu,sans-serif'; cx.textBaseline = 'middle'; const w = Math.min(W - 24, cx.measureText(teksti).width);
    cx.fillStyle = 'rgba(0,0,0,.65)'; cx.fillRect(6, y, w + 12, 22); cx.fillStyle = '#fff'; cx.fillText(teksti, 12, y + 12, w); };
  laatta('CAM ' + (nro + 1), 6); if (nimi) laatta(nimi, H - 28);
  return true;
};

// ---- paikka ----
let kangasMuisti = null, esineId = null, ala = '', muunnos = '', nakyy = false;
const kanvas = () => { if (kangasMuisti && kangasMuisti.isConnected) return kangasMuisti;
  for (const c of document.querySelectorAll('.roomView-background > canvas')) if (typeof c.onmousedown === 'function') return (kangasMuisti = c); return null; };
const esine = () => { const o = esineId !== null && e.getRoomObject(HUONE, esineId, 10); if (o) return o;
  const uusi = (e.getRoomObjects(HUONE, 10) || []).find(q => q && q.type === KANGAS); esineId = uusi ? uusi.id : null; return uusi || null; };
const nayta = v => { if (v !== nakyy) { nakyy = v; kerros.style.display = v ? '' : 'none'; } };

const paivita = () => {
  if (!paalla) return;
  try {
    if (Number(e.activeRoomId) !== HUONE) return nayta(false);
    const c = e._activeRoomActiveCanvas >= 0 ? e._activeRoomActiveCanvas : 1;   // DarkUI:n huonekangas on 1
    const cv = kanvas(), o = esine(), rc = e.getRoomInstanceRenderingCanvas(HUONE, c), geo = e.getRoomInstanceGeometry(HUONE, c);
    if (!cv || !o || !rc || !geo || o.getDirection().x % 360 !== 0) return nayta(false);
    const r = cv.getBoundingClientRect(), a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
    if (a !== ala) { ala = a; Object.assign(kerros.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
    // Sama laskenta kuin 1161.js:n ruudulle(), mutta kameran paikka luetaan siitä, mihin peli viimeksi piirsi huoneen (_display).
    const kx = r.width / (rc.width / rc.scale), ky = r.height / (rc.height / rc.scale), p = geo.getScreenPoint(o.getLocation()), s = rc.scale * geo.scale / 64;
    const x = (p.x * rc.scale + rc.width / 2 + rc._display.x + RUUTU.x * s) * kx, y = (p.y * rc.scale + rc.height / 2 + rc._display.y + RUUTU.y * s) * ky;
    const w = RUUTU.w * s * kx, h = RUUTU.h * s * ky;
    if (x > r.width || x + w < 0 || y > r.height || y + h + w / 2 < 0) return nayta(false);   // kangas ei ole näkyvissä: ei piirretä
    if (!paivitaKuva()) return nayta(false);
    const m = 'matrix(' + [w / W, w / 2 / W, 0, h / H, x, y].join() + ')';
    if (m !== muunnos) { muunnos = m; kuva.style.transform = m; }
    nayta(true);
  } catch (x) { nayta(false); if (!tila.virhe) { tila.virhe = String(x && x.stack || x); console.error('tv1161:', x); } }
};
// Päivitys ajetaan samassa kuvassa pelin piirron jälkeen, muuten kuva jää raahatessa kankaasta jälkeen. Piirtovuorojen järjestykseen ei voi luottaa,
// koska peli varaa omansa ajastimella (TickerFramePacing.ts). Selain ajaa koon tarkkailijan aina kaikkien piirtovuorojen jälkeen ja ennen kuin
// kuva näytetään, joten joka kuvalla vaihdetaan yhden näkymättömän elementin leveys ja päivitys tehdään sen tarkkailijassa.
const anturi = document.createElement('div');
anturi.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;contain:strict;visibility:hidden;pointer-events:none';
kerros.before(anturi);
const tarkkailija = new ResizeObserver(paivita);
tarkkailija.observe(anturi);
let leveys = 1;
const vuoro = () => { raf = requestAnimationFrame(vuoro); if (Number(e.activeRoomId) !== HUONE) return nayta(false); leveys = 3 - leveys; anturi.style.width = leveys + 'px'; };

function pois() {
  if (!paalla) return;
  paalla = false;
  cancelAnimationFrame(raf); tarkkailija.disconnect(); anturi.remove();
  for (const id of [...mallit.keys()]) { try { poistaMalli(id); } catch (x) {} }
  for (const k of KAMERAT) { k.tausta.onload = null; k.tausta.src = ''; }
  kerros.remove();
  if (window.tv1161 === api) delete window.tv1161;
}
const api = window.tv1161 = { pois, tila };
raf = requestAnimationFrame(vuoro);
return pois;
