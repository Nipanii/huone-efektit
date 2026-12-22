// Huone 1161 (Robon Catwalk): pimeä huone, ainoat valonlähteet studiolamput ja varjovalaisimet (I381).
// kp 22.12. 01:10 "dimmeri ei vaikuta noihin valoihin" · 01:14 "tehää studio lampuista ja varjovalaisimista ainoot valonlähteet"
//   · 01:23 "noi varjovalaisimet kans valonlähteitä".
// Irrotettu huoneet/684.js:stä (pimeys + säteinä laskettu valo). Ei zombeja, rataa, lyhtyjä, käsivaloja eikä muuta pelilogiikkaa.
// Vain tässä clientissä, ei paketteja palvelimelle.
// @peili  (huonechat-sivun huonekuva, re-lab nitro/mobiili-peili.html, ajaa tämän skriptin samasta osoitteesta kuin peli)
// Toimii sekä moottorissa (new Function('kupla', koodi)(api)) että Messenger-lisäosana: palauttaa siivousfunktion.
// Konsolissa: valot1161.pois() · valot1161.paalla(false/true) · valot1161.tummuus = 0.97 · valot1161.valot.spotlight.keila = 7
//   · valot1161.lahteet (nykyiset valot) · valot1161.piirrot (piirtokerrat) · valot1161.loki

// VALONLÄHTEET: luokkanimi -> muoto. Vain nämä valaisevat. tila > 0 = päällä.
//   ymparys = piirin säde ruutuina, keila = keilan pituus katsesuuntaan ruutuina, kulma = keilan puolikulma asteina.
//   Luvut ovat 684:n arvoja (säätönuppeja, ei mitattuja näille kalusteille): spotti = LED-kynttilän piiri + Lyhdyn keila,
//   varjovalaisin = 684:n huonelampun piiri + Soihdun keila.
const VALONLAHTEET = {
  spotlight: { ymparys: 2.4, keila: 10.3, kulma: 30 },             // Spotti (studiolamppu)
  runway_umbrellalight: { ymparys: 4.2, keila: 5.5, kulma: 60 },   // Varjovalaisin
};
const HUONE = 1161;

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
if (window.valot1161) window.valot1161.pois();   // uudelleenlataus korvaa vanhan (ei kahta verhoa)
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('valot1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }

const tila = window.valot1161 = { versio: '1161 valot 1', huone, valot: VALONLAHTEET, tummuus: 1, estoKorkeus: 1, seinaKorkeus: 2.4,
  verhoTasoitus: 12, askel: 0.1, sateet: 220, resoluutio: 3, pehmeys: 34, keilaVoima: 0.6, kupoli: 2.2, lahteet: [], piirrot: 0, loki: [] };
// keilaVoima 0.6: 684:ssä 0.35 käsilyhdylle; studiolamppu on pääasiallinen valo -> kp säätää elävänä.

const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const istunto = () => { const sm = dv(e, '_roomSessionManager'); return sm && sm.getSession && sm.getSession(huone); };

// ---- Himmennin: clientin suodatin tummentaa koko huonekuvan, myös valaistut kohdat. Niin kauan kuin skripti on päällä,
// huoneen väri pidetään valkoisena (vain tässä clientissä) ja viimeisin oikea arvo muistetaan palautusta varten.
// Näin pimeys tulee vain tältä verholta eikä himmentimen tummennusta lasketa päälle toiseen kertaan.
let aktiivinen = true, neutraloi = true, himmennin = null;
const omaVari = Object.prototype.hasOwnProperty.call(e, 'updateObjectRoomColor');
const alkupVari = e.updateObjectRoomColor;
const variKoukku = function (roomId, color, light, bgOnly) {
  if (aktiivinen && Number(roomId) === huone) {
    himmennin = { color, light, bgOnly };
    if (neutraloi) return alkupVari.call(this, roomId, 0xFFFFFF, 0xFF, false);
  }
  return alkupVari.call(this, roomId, color, light, bgOnly);
};
const lueHimmennin = () => {   // himmennin on voinut tulla voimaan ennen skriptiä: RoomLogicin kohdearvot
  try {
    const o = e.getRoomOwnObject(huone), l = o && o.logic; if (!l || l._targetColor === undefined) return null;
    return { color: l._targetColor, light: l._targetLight, bgOnly: !!(o.model && o.model.getValue('room_colorize_bg_only')) };
  } catch (x) { return null; }
};
const asetaVari = v => { try { if (v && typeof alkupVari === 'function') alkupVari.call(e, huone, v.color, v.light, v.bgOnly); } catch (x) { tila.loki.push({ variVirhe: String(x) }); } };
if (typeof alkupVari === 'function') {
  himmennin = lueHimmennin();
  e.updateObjectRoomColor = variKoukku;
  asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false });
}
const palautaVari = () => { neutraloi = false; if (Number(e.activeRoomId) === huone) asetaVari(himmennin); };

// ---- Kerros huoneen kanvaksen päälle (kuten 684: oma säiliö bodyssa, z-index 1, pelin UI jää näkyviin).
const kanvas = () => { for (const c of document.querySelectorAll('.roomView-background > canvas')) if (typeof c.onmousedown === 'function') return c; return null; };
const verho = document.createElement('canvas');
verho.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
const kerros = document.createElement('div');
kerros.id = 'valot1161';
kerros.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;z-index:1';
kerros.append(verho);
const cx = verho.getContext('2d');
const valokartta = document.createElement('canvas'), lx = valokartta.getContext('2d');   // valot summataan ja sumennetaan kerran

// ---- Ruutukartta: korkein pinta per ruutu. Päivitetään puolen sekunnin välein (684:n väli).
let kartta = null, kartanAika = -1e9, karttaAvain = '';
const rakennaKartta = () => {
  const hm = e.getFurnitureStackingHeightMap(huone), wg = e.getLegacyWallGeometry(huone); if (!hm || !wg) return null;
  const W = hm.width, H = hm.height, pinta = new Float32Array(W * H), lattiaa = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x;
    lattiaa[i] = wg.isRoomTile(x, y) ? 1 : 0; pinta[i] = Math.max(hm.getTileHeight(x, y), wg.getHeight(x, y)); }
  return { W, H, pinta, lattiaa };
};
// Valon oma ruutu ei estä: varjovalaisin ja spotti ovat itse ruudun korkein pinta ja sammuttaisivat muuten itsensä.
const estaa = (l, x, y) => { const k = kartta, tx = Math.round(x), ty = Math.round(y);
  if (tx === Math.round(l.x) && ty === Math.round(l.y)) return false;
  if (tx < 0 || ty < 0 || tx >= k.W || ty >= k.H) return true; const i = ty * k.W + tx;
  return !k.lattiaa[i] || k.pinta[i] - l.z >= tila.estoKorkeus; };
const lattiaton = (x, y) => { const k = kartta, tx = Math.round(x), ty = Math.round(y); return tx >= 0 && ty >= 0 && tx < k.W && ty < k.H && !k.lattiaa[ty * k.W + tx]; };
const sateile = (l, a0, a1, n, r) => { const pts = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, dx = Math.cos(a), dy = Math.sin(a); let d = 0.3, osui = false;
    const este = dd => estaa(l, l.x + dx * dd, l.y + dy * dd);
    for (; d < r; d += tila.askel) if (este(d)) {
      if (lattiaton(l.x + dx * d, l.y + dy * d)) { let e2 = d; while (e2 < r && lattiaton(l.x + dx * e2, l.y + dy * e2)) e2 += tila.askel;
        if (e2 < r && !este(e2)) { d = e2; continue; } }
      osui = true; break; }
    const dd = osui ? Math.min(r, d + 0.45) : r; pts.push({ x: l.x + dx * dd, y: l.y + dy * dd, osui }); }
  return pts; };

// kerroin = laatikon koko ruudulla / kanvaksen oma koko. Zoomilla alle 1 client tekee kanvaksesta ison ja pienentää sen CSS:llä
// (RoomZoomController shrinkSet). rc.width on _width * scale (RoomSpriteCanvas), joten oma koko = rc.width / rc.scale.
let geo = null, rc = null, kerroin = { x: 1, y: 1 };
const ruudulle = (x, y, z) => { const p = geo.getScreenPoint({ x, y, z }); if (!p) return null; const R = tila.resoluutio;
  return { x: (p.x * rc.scale + rc.width / 2 + rc.screenOffsetX) * kerroin.x / R, y: (p.y * rc.scale + rc.height / 2 + rc.screenOffsetY) * kerroin.y / R }; };
const monikulmio = (polku, pisteet) => { const q = pisteet.filter(Boolean); if (q.length < 3) return; let A = 0;
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; A += a.x * b.y - b.x * a.y; }
  if (A < 0) q.reverse();
  polku.moveTo(q[0].x, q[0].y); for (let i = 1; i < q.length; i++) polku.lineTo(q[i].x, q[i].y); polku.closePath(); };

// Lattiaviuhka + osumakohtien seinäpinnat + täydelle piirille valokupu (perustelut 684.js:ssä).
const valaise = (l, a0, a1, n, r, voima) => {
  const pts = sateile(l, a0, a1, n, r), polku = new Path2D(), kesk = ruudulle(l.x, l.y, l.z); if (!kesk) return;
  const taysi = a1 - a0 >= Math.PI * 2 - 1e-6;
  monikulmio(polku, (taysi ? [] : [kesk]).concat(pts.map(p => ruudulle(p.x, p.y, l.z))));
  const np = pts.length, Hs = taysi && tila.kupoli > 0 ? tila.kupoli : tila.seinaKorkeus,
    h0 = pts.map(p => { if (!p.osui) return 0; const d = Math.min(r, Math.hypot(p.x - l.x, p.y - l.y)); return Hs * Math.sqrt(Math.max(0, 1 - (d / r) * (d / r))); }),
    h = new Float32Array(np), w = Math.max(1, Math.round(tila.verhoTasoitus * np / 220));
  for (let i = 0; i < np; i++) { let su = 0, pa = 0; for (let j = -2 * w; j <= 2 * w; j++) { let q = i + j; if (taysi) q = (q + np) % np; else if (q < 0 || q >= np) continue;
    const p = Math.exp(-(j * j) / (2 * w * w)); su += h0[q] * p; pa += p; } h[i] = Math.max(h0[i], pa ? su / pa : 0); }
  for (let i = 0; i < np - (taysi ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % np], ha = h[i], hb = h[(i + 1) % np]; if (ha < 0.05 && hb < 0.05) continue;
    monikulmio(polku, [ruudulle(a.x, a.y, l.z), ruudulle(b.x, b.y, l.z), ruudulle(b.x, b.y, l.z + hb), ruudulle(a.x, a.y, l.z + ha)]); }
  const H = taysi && tila.kupoli > 0 ? tila.kupoli : 0;
  if (H) { const K = 4;
    for (let j = 1; j <= K; j++) { const hh = H * Math.min(j, K - 0.15) / K, dj = r * Math.sqrt(Math.max(0, 1 - (hh / H) * (hh / H))), ker = [];
      for (const p of pts) { const ex = p.x - l.x, ey = p.y - l.y, dd = Math.hypot(ex, ey); if (dd < 1e-3) continue; const d = Math.min(dd, dj);
        ker.push(ruudulle(l.x + ex / dd * d, l.y + ey / dd * d, l.z + hh)); }
      monikulmio(polku, ker); }
  }
  const gc = ruudulle(l.x, l.y, l.z + H * 0.4) || kesk;
  const reuna = ruudulle(l.x + r, l.y, l.z), sade = (reuna ? Math.hypot(reuna.x - kesk.x, reuna.y - kesk.y) : 50) + Math.hypot(gc.x - kesk.x, gc.y - kesk.y);
  const gr = lx.createRadialGradient(gc.x, gc.y, 0, gc.x, gc.y, sade);
  for (const [p, m] of [[0, 1], [0.25, 0.85], [0.55, 0.45], [0.8, 0.15], [1, 0]]) gr.addColorStop(p, 'rgba(255,255,255,' + (voima * m) + ')');
  lx.globalCompositeOperation = 'lighter'; lx.fillStyle = gr; lx.fill(polku);
};

// Valokaluste itse ei tummu: ellipsi, joka kattaa koko rajauslaatikon (sqrt2) täydellä voimalla ja häipyy sen ulkopuolella.
// Piirretään verhoon sumennuksen jälkeen, joten sumennus ei syö kalusteen reunoja.
const hehku = b => { const kx = kerroin.x / tila.resoluutio, ky = kerroin.y / tila.resoluutio, rx = b.width * kx * Math.SQRT1_2, ry = b.height * ky * Math.SQRT1_2;
  if (!(rx > 0 && ry > 0)) return;
  cx.save(); try { cx.translate((b.x + b.width / 2) * kx, (b.y + b.height / 2) * ky); cx.scale(rx / ry, 1);
  const gr = cx.createRadialGradient(0, 0, 0, 0, 0, ry * 1.35);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1 / 1.35, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = gr; cx.fillRect(-ry * 1.35, -ry * 1.35, ry * 2.7, ry * 2.7); } finally { cx.restore(); } };

// Päällä olevat valokalusteet juuri nyt (siirto, kääntö, tila, poisto ja lisäys näkyvät seuraavassa ruudussa).
const valonlahteet = () => { const out = [];
  for (const o of e.getRoomObjects(huone, 10) || []) {
    if (!o || o.id < 0 || !Object.prototype.hasOwnProperty.call(tila.valot, o.type) || !(o.getState(0) > 0)) continue;
    const L = o.getLocation(); let b = null;
    try { b = e.getRoomObjectBoundingRectangle(huone, o.id, 10, e._activeRoomActiveCanvas); } catch (x) {}
    out.push({ id: o.id, tyyppi: o.type, x: L.x, y: L.y, z: L.z, suunta: o.getDirection().x, v: tila.valot[o.type],
      b: b && { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } });
  }
  return out; };

let raf = 0, paalla = true, viimeAvain = '', ala = '', virheessa = false, edellinenAvain = '';
const nahdytVirheet = new Set();   // sama virhe kirjataan vain kerran, ei joka ruudulla
const piirra = () => {
  if (!aktiivinen) return;
  raf = requestAnimationFrame(piirra);
  let avain = '';
  try {
    const nyt = Number(e.activeRoomId);
    if (nyt !== huone) {   // moottori kutsuu siivousta itse; käsin ladattuna skripti siivoaa tästä
      if (nyt > 0 || !istunto()) return pois();
      kerros.style.display = 'none'; viimeAvain = ''; return;
    }
    if (!paalla) return;
    const cv = kanvas(); if (!cv) return;
    const r = cv.getBoundingClientRect(), a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
    if (!kerros.isConnected) { document.body.appendChild(kerros); viimeAvain = ''; }
    if (a !== ala) { ala = a; Object.assign(kerros.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
    if (!virheessa) kerros.style.display = '';   // virheen jälkeen verho pysyy piilossa kunnes piirto onnistuu
    const t = performance.now();
    if (!kartta || t - kartanAika > 500) { kartta = rakennaKartta(); kartanAika = t; karttaAvain = kartta ? kartta.pinta.join() + '|' + kartta.lattiaa.join('') : ''; }
    const c = e._activeRoomActiveCanvas; geo = e.getRoomInstanceGeometry(huone, c); rc = e.getRoomInstanceRenderingCanvas(huone, c);
    if (rc) kerroin = { x: r.width / (rc.width / rc.scale), y: r.height / (rc.height / rc.scale) };
    const lahteet = kartta && geo && rc ? valonlahteet() : [];
    const R = tila.resoluutio, W = Math.max(1, Math.ceil(r.width / R)), H = Math.max(1, Math.ceil(r.height / R));
    // Piirretään vain kun jokin näkyvä muuttui (kamera, zoom, ikkuna, valot, kartta, säädöt).
    avain = JSON.stringify([W, H, rc && [rc.scale, rc.width, rc.height, rc.screenOffsetX, rc.screenOffsetY], kerroin, lahteet, tila.tummuus,
      tila.pehmeys, tila.keilaVoima, tila.kupoli, tila.estoKorkeus, tila.seinaKorkeus, tila.sateet]) + karttaAvain;
    const pysahtynyt = avain === edellinenAvain; edellinenAvain = avain;   // sama näkymä kahdella peräkkäisellä ruudulla
    // Piirtovirheen jälkeen (viimeAvain = kaatunut näkymä) uusi yritys vasta kun näkymä on pysähtynyt ja eri kuin kaatunut.
    if (avain === viimeAvain || (virheessa && viimeAvain && !pysahtynyt)) return;
    viimeAvain = avain; tila.lahteet = lahteet; tila.piirrot++;
    if (verho.width !== W || verho.height !== H) { verho.width = W; verho.height = H; }
    if (valokartta.width !== W || valokartta.height !== H) { valokartta.width = W; valokartta.height = H; }
    lx.globalCompositeOperation = 'source-over'; lx.clearRect(0, 0, W, H);
    cx.filter = 'none'; cx.globalCompositeOperation = 'source-over'; cx.clearRect(0, 0, W, H); cx.fillStyle = 'rgba(0,0,0,' + tila.tummuus + ')'; cx.fillRect(0, 0, W, H);
    for (const l of lahteet) { const v = l.v;
      const th = (l.suunta || 0) * Math.PI / 180, kesk = Math.atan2(-Math.cos(th), Math.sin(th));
      if (v.ymparys > 0) valaise(l, 0, Math.PI * 2, tila.sateet, v.ymparys, 1);
      if (v.keila > 0) { const k = v.kulma * Math.PI / 180; valaise(l, kesk - k, kesk + k, Math.round(tila.sateet / 4), v.keila, tila.keilaVoima); }
    }
    cx.filter = 'blur(' + (tila.pehmeys * kerroin.x / R).toFixed(1) + 'px)'; cx.globalCompositeOperation = 'destination-out'; cx.drawImage(valokartta, 0, 0); cx.filter = 'none';
    for (const l of lahteet) if (l.b) hehku(l.b);
    if (!neutraloi) { neutraloi = true; asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false }); }   // toivuttu virheestä
    virheessa = false; kerros.style.display = '';
  } catch (x) {   // virheessä pimeys piiloon ja himmennin takaisin (ei jäätynyttä mustaa ruutua)
    // Piirtovirhe: ei täyttä piirtoa eikä värin vaihtoa joka ruudulla, uusi yritys vasta pysähtyneessä, muuttuneessa näkymässä.
    // Virhe ennen avaimen laskentaa (avain ''): seuraava ruutu yrittää uudelleen.
    viimeAvain = avain; virheessa = true; kerros.style.display = 'none';
    if (neutraloi) palautaVari();
    const virhe = String(x);
    if (!nahdytVirheet.has(virhe)) { nahdytVirheet.add(virhe); tila.loki.push({ virhe: String(x && x.stack || x) }); console.error('valot1161:', x); }
  }
};

function pois() {
  if (!aktiivinen) return;
  cancelAnimationFrame(raf);
  if (typeof alkupVari === 'function') {
    palautaVari();
    if (e.updateObjectRoomColor === variKoukku) { if (omaVari) e.updateObjectRoomColor = alkupVari; else delete e.updateObjectRoomColor; }
  }
  aktiivinen = false;   // jos joku muu on kietonut koukun päälle, se läpäisee tästä eteenpäin
  kerros.remove(); if (window.valot1161 === tila) delete window.valot1161;
}
tila.pois = pois;
tila.paalla = p => { if (p === undefined) return paalla; paalla = !!p; viimeAvain = '';
  if (paalla) { neutraloi = true; asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false }); }
  else { palautaVari(); kerros.style.display = 'none'; }
  return paalla; };

raf = requestAnimationFrame(piirra);
return pois;
