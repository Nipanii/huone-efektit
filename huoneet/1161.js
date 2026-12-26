// Huone 1161 (Robon Catwalk): pimeä huone, ainoat valonlähteet studiolamput ja varjovalaisimet (I381).
// kp 22.12. 01:10 "dimmeri ei vaikuta noihin valoihin" · 01:14 "tehää studio lampuista ja varjovalaisimista ainoot valonlähteet"
//   · 01:23 "noi varjovalaisimet kans valonlähteitä".
// Irrotettu huoneet/684.js:stä (pimeys + säteinä laskettu valo). Ei zombeja, rataa, lyhtyjä, käsivaloja eikä muuta pelilogiikkaa.
// Vain tässä clientissä, ei paketteja palvelimelle.
// @peili  (huonechat-sivun huonekuva, re-lab nitro/mobiili-peili.html, ajaa tämän skriptin samasta osoitteesta kuin peli)
// Toimii sekä moottorissa (new Function('kupla', koodi)(api)) että Messenger-lisäosana: palauttaa siivousfunktion.
// Konsolissa: valot1161.pois() · valot1161.paalla(false/true) · valot1161.tummuus = 0.97 · valot1161.valot.spotlight.keila = 7
//   · valot1161.lahteet (nykyiset valot) · valot1161.piirrot (piirtokerrat) · valot1161.loki

// VALONLÄHTEET: luokkanimi -> muoto. Vain nämä valaisevat. tila > 0 = päällä. Uusi lampputyyppi = yksi uusi rivi tähän.
//   ymparys = piirin säde ruutuina, keila = keilan pituus katsesuuntaan ruutuina, kulma = keilan puolikulma asteina.
//   Luvut ovat 684:n arvoja (säätönuppeja, ei mitattuja näille kalusteille): spotti = LED-kynttilän piiri + Lyhdyn keila,
//   varjovalaisin = 684:n huonelampun piiri + Soihdun keila.
const VALONLAHTEET = {
  spotlight: { ymparys: 2.4, keila: 10.3, kulma: 30 },             // Spotti (studiolamppu)
  runway_umbrellalight: { ymparys: 4.2, keila: 5.5, kulma: 60 },   // Varjovalaisin
  // Baarin kattolamppu ja valotuubi (25.12.). sytty = palava osa kuvassa: z = korkeus kalusteesta, w ja h pikseleinä (mitattu kuvakerroksista zoomilla 1).
  // savyt = värillinen valo: vari, sade ruutuina, voima 0-1, z = mistä korkeudesta. keilaAlas = lampun alle näkyvä valokeila, leveys pikseleinä.
  //   ylhaalta = valo tulee kattolampusta, joten kalusteet (myös viereinen lamppu omassa ruudussaan) eivät varjosta sitä. halo = hehku tuubin ympärillä, dx sivulle.
  usva4_lamp: { ymparys: 4, keila: 0, kulma: 0, ylhaalta: true, sytty: { z: 5.2, w: 56, h: 60 }, savyt: [{ vari: '255,176,92', sade: 3.6, voima: 0.26 }],
    keilaAlas: { vari: '255,196,120', z: 4.4, ylos: 20, alas: 50, voima: 0.2 } },
  ads_idol_tube: { ymparys: 2.6, keila: 0, kulma: 0, sytty: { z: 1.3, w: 44, h: 90 }, savyt: [{ vari: '70,130,255', sade: 2.8, voima: 0.14 }],
    halo: [{ vari: '60,130,255', dx: -26, w: 130, h: 170, voima: 0.24 }, { vari: '255,80,190', dx: 26, w: 130, h: 170, voima: 0.24 }] },
};
const HUONE = 1161;
// Clientissä aktiivinen kangas on -1, kunnes hiiri on käynyt huoneen päällä (puhelimella ei koskaan ennen napautusta); DarkUI:n huonekangas on 1.
const kangasId = () => e._activeRoomActiveCanvas >= 0 ? e._activeRoomActiveCanvas : 1;

// OHUET SEINÄKALUSTEET: korkeuskartta näyttää niiden kohdalla nollaa (furniture_size_z 0.000001), joten niiden mitat ovat tässä.
// Mitattu 22.12. huoneen 1161 kuvasta (musta seinä suunnassa 180, verho suunnassa 0). u = seinän suunta, v = paksuus
// (suurempi v = kameraan päin näkyvä etupinta), z = korkeus kalusteen omasta z:sta. Suunnat 90/270 vaihtavat u:n ja v:n (mittaamatta).
const SEINAT = {
  habbox_vennuz_mur_noir: [{ u: [-0.5, 1.5], v: [-0.7, -0.5], z: [0, 5.8] }],
  cine_curtain_red: [{ u: [-0.5, 0.2], v: [-0.5, -0.3], z: [0, 5.9] }, { u: [6.9, 7.6], v: [-0.5, -0.3], z: [0, 5.9] },   // pylväät
    { u: [-0.5, 7.6], v: [-0.5, -0.3], z: [5.1, 5.9] }],                                                                   // yläpalkki
};

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
if (window.valot1161) window.valot1161.pois();   // uudelleenlataus korvaa vanhan (ei kahta verhoa)
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('valot1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }

const tila = window.valot1161 = { versio: '1161 valot 2', huone, valot: VALONLAHTEET, tummuus: 0.68, estoKorkeus: 1, seinaKorkeus: 2.4,
  verhoTasoitus: 12, askel: 0.1, sateet: 220, resoluutio: 3, pehmeys: 56, savyPehmeys: 14, keilaVoima: 0.6,
  heijastus: 0.22, heijastusSade: 2.4,
  lavaTyhja: 0.8, lavaHimmennys: 0.1, lamppuHohde: 0, lamppuVari: '255,246,222', lavaHaivytys: 5000, lavaPito: 28000, esineKeila: 0.3,
  spottiSade: 1.15, spottiVoima: 1, spottiHohde: 0.5, spottiHohto: 0.18, spottiKiila: 0.54, spottiEtu: 1, spottiEtuVari: '176,212,255', spottiPoly: 0.8, spottiKiilto: 0.36, spottiVerho: 0.24, spottiReuna: 0.15, lavaVarjo: 0.45,
  spottiVari: '244,249,255', spottiVerhoVari: '255,120,104', spottiHaivytys: 900, kupoli: 2.2, valmis: false, lahteet: [], piirrot: 0, valoPiirrot: 0, loki: [] };
// lavaTyhja: verhon osuus täydestä pimeydestä, kun lava on tyhjä · lavaHimmennys: koko huoneen (myös lamppujen alan) lisäpimeys, kun joku on lavalla,
//   jolloin seurantaspotti erottuu valmiiksi valaistulla lavalla · lavaHaivytys: siirtymän kesto ms. Säätönuppeja, kp säätää elävänä.
// lamppuHohde: palavan lampun oma vaalea hehku pimeyden päällä (24.12. asti lamppu vain ei tummunut) (vain lampun kohdalla, ei tyhjän päällä).
//   Oletus 0, 25.12.: pelikuvassa seinän viereisten lamppujen hehku valaisi huoneen ulkopuolista mustaa ja haalisti verhon ja yleisön värit.
//   lavaHimmennys 0.3 -> 0.1, 25.12.: lavalla on nyt aina joku, joten huone jäi pysyvästi himmeäksi ja himmennys söi myös lamppujen valon.
// lavaPito: himmeys pysyy näin kauan (ms) lavan tyhjennyttyä = yksi asukierros (mitattu 22.12. 14:07: 28 s, lava tyhjänä 4-5 s joka kierroksella).
//   Ilman sitä koko huone kirkastui ja himmeni joka asun välissä, ja vilkkuminen aiheutti katsojalle migreeniä (22.12. 13:59).
// spotti*: seurantaspotti (25.12.). Hohde = kiekon vaaleus lavassa, Hohto = heikko valo kiekon ympärillä, Kiila = valokiila linssistä malliin, Etu = lavan edessä olevien heittimien kiilat, Poly = pölyhiukkaset
//   kiilassa, Kiilto = heijastus lasissa, Verho = valo esiripussa mallin takana. Vari on viileä valkoinen, koska aiempi sävy oli liian kellertävä;
//   VerhoVari on punainen, jotta kangas kirkastuu eikä haalistu. Haivytys = syttyminen ja sammuminen ms, 400 -> 900 pehmeämmäksi.
// lavaVarjo: vain lavan pinta tummuu esityksen ajaksi, muu huone pysyy valoisana (25.12. "kun lisättii valoo huoneesee nii spotlight erottuu aika huonosti").
//   Seuraa samaa hidasta liukua kuin lavaHimmennys, joten se ei vaihdu asujen välissä. Reuna = valoreunus mallin ääriviivan ulkopuolella.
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
// Löydetty kangas muistetaan niin kauan kuin se on sivulla, ettei dokumentista haeta joka ruudulla.
let kangasMuisti = null;
const kanvas = () => { if (kangasMuisti && kangasMuisti.isConnected) return kangasMuisti;
  for (const c of document.querySelectorAll('.roomView-background > canvas')) if (typeof c.onmousedown === 'function') return kangasMuisti = c; return null; };
const verho = document.createElement('canvas');
verho.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
const kerros = document.createElement('div');
kerros.id = 'valot1161';
kerros.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;z-index:1';
kerros.append(verho);
const cx = verho.getContext('2d');
const valokartta = document.createElement('canvas'), lx = valokartta.getContext('2d');   // valot summataan tänne
const taso = document.createElement('canvas'), kx = taso.getContext('2d');   // samojen seinien takana olevat lamput: piirto, sumennus ja rajaus kerralla

// ---- Ruutukartta: korkein pinta per ruutu. Päivitetään puolen sekunnin välein (684:n väli).
let kartta = null, kartanAika = -1e9, kartanVersio = 0;
const samat = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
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
// Näkyvät seinäkalusteet laatikoina huoneen koordinaateissa. poikki = seinä kulkee y-suunnassa.
const seinat = () => { const out = [];
  for (const o of e.getRoomObjects(huone, 10) || []) {
    if (!o || o.id < 0 || !Object.prototype.hasOwnProperty.call(SEINAT, o.type)) continue;
    const L = o.getLocation(), poikki = o.getDirection().x % 180 !== 0;
    for (const s of SEINAT[o.type]) { const u = poikki ? L.y : L.x, v = poikki ? L.x : L.y, U = [u + s.u[0], u + s.u[1]], V = [v + s.v[0], v + s.v[1]];
      out.push({ poikki, x: poikki ? V : U, y: poikki ? U : V, z: [L.z + s.z[0], L.z + s.z[1]] }); }
  }
  return out; };
let laatikot = [];
// Lamppu on seinän takapuolella: se ei valaise etupintaa eikä mitään, mikä näkyy ruudulla seinän päällä.
const takana = (l, b) => b.poikki ? l.x < b.x[1] : l.y < b.y[1];
// Säteen ja seinälaatikon leikkaus: { d, nakyy } tai null. nakyy = osuma +x- tai +y-pintaan, jonka kamera näkee.
const seinaOsuma = (l, dx, dy, r) => { let paras = null;
  for (const b of laatikot) {
    if (b.z[0] - l.z >= tila.estoKorkeus || b.z[1] - l.z < tila.estoKorkeus) continue;
    let t0 = -Infinity, t1 = Infinity, akseli = 0;
    for (const [i, p, d, v] of [[0, l.x, dx, b.x], [1, l.y, dy, b.y]]) {
      if (Math.abs(d) < 1e-9) { if (p < v[0] || p > v[1]) t1 = -Infinity; continue; }
      const a = (v[0] - p) / d, c = (v[1] - p) / d; if (Math.min(a, c) > t0) { t0 = Math.min(a, c); akseli = i; } t1 = Math.min(t1, Math.max(a, c));
    }
    if (t0 > 0 && t0 <= t1 && t0 < r && (!paras || t0 < paras.d)) paras = { d: t0, nakyy: (akseli ? dy : dx) < 0 };
  }
  return paras; };
// kalusteet = false (heijastusvalo): vain seinäkalusteet ja huoneen reunat estävät, muut kalusteet eivät tee varjoja.
// Säteet lasketaan huoneen koordinaateissa, joten kameran liike ei muuta niitä: tulos pidetään muistissa kunnes kartta, seinät tai säädöt muuttuvat.
const muisti = new Map(); let muistiAvain = null;
const sateile = (l, a0, a1, n, r, kalusteet) => { const avain = [l.x, l.y, l.z, a0, a1, n, r, kalusteet].join(); let p = muisti.get(avain);
  if (!p) muisti.set(avain, p = laske(l, a0, a1, n, r, kalusteet));
  return p; };
const laske = (l, a0, a1, n, r, kalusteet) => { const pts = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, dx = Math.cos(a), dy = Math.sin(a); let d = 0.3, osui = false, nakyy = false;
    const seina = seinaOsuma(l, dx, dy, r), loppu = seina ? seina.d : r;
    const este = dd => { const x = l.x + dx * dd, y = l.y + dy * dd;
      if (kalusteet) return estaa(l, x, y);
      const tx = Math.round(x), ty = Math.round(y), k = kartta;
      return tx < 0 || ty < 0 || tx >= k.W || ty >= k.H || !k.lattiaa[ty * k.W + tx] || k.pinta[ty * k.W + tx] - l.z >= tila.seinaKorkeus * 4; };
    for (; d < loppu; d += tila.askel) if (este(d)) {
      if (lattiaton(l.x + dx * d, l.y + dy * d)) { let e2 = d; while (e2 < loppu && lattiaton(l.x + dx * e2, l.y + dy * e2)) e2 += tila.askel;
        if (e2 < loppu && !este(e2)) { d = e2; continue; } }
      osui = true; break; }
    let dd = loppu;
    if (osui) { dd = Math.min(loppu, d + 0.45);
      // Mistä sivusta ruutuun tultiin: +x-pinnasta (säde kulkee -x) tai +y-pinnasta (-y) = kamera näkee pinnan.
      const p = d - tila.askel, x = l.x + dx * d, y = l.y + dy * d;
      nakyy = (dx < 0 && Math.round(l.x + dx * p) !== Math.round(x)) || (dy < 0 && Math.round(l.y + dy * p) !== Math.round(y));
    } else if (seina) { osui = true; nakyy = seina.nakyy; }
    pts.push({ x: l.x + dx * dd, y: l.y + dy * dd, osui, nakyy }); }
  return pts; };

// kerroin = laatikon koko ruudulla / kanvaksen oma koko. Zoomilla alle 1 client tekee kanvaksesta ison ja pienentää sen CSS:llä
// (RoomZoomController shrinkSet). rc.width on _width * scale (RoomSpriteCanvas), joten oma koko = rc.width / rc.scale.
// nk = näkymä, jonka peli viimeksi piirsi (skaala, koko, kameran siirto). Kaikki kerrokset käyttävät sitä, koska rc:n omat kentät voivat jo kertoa seuraavasta ruudusta
// (25.12.: zoomatessa valo välähti huoneen ulkopuolella, kun kerrokset käyttivät eri ruutujen skaalaa).
// kameraton: huoneen omat pikselit ilman kameraa ja zoomia (valokuvan laskenta).
let geo = null, rc = null, nk = null, kerroin = { x: 1, y: 1 }, kameraton = false;
const nakyma = () => ({ rc, scale: rc.scale, width: rc.width, height: rc.height, screenOffsetX: rc.screenOffsetX, screenOffsetY: rc.screenOffsetY });
const zoomi = () => kameraton ? { x: 1, y: 1 } : { x: nk.scale * kerroin.x, y: nk.scale * kerroin.y };   // huoneen pikseli -> ruudun CSS-pikseli
const ruudulle = (x, y, z) => { const p = geo.getScreenPoint({ x, y, z }); if (!p) return null; const R = tila.resoluutio;
  if (kameraton) return { x: p.x / R, y: p.y / R };
  return { x: (p.x * nk.scale + nk.width / 2 + nk.screenOffsetX) * kerroin.x / R, y: (p.y * nk.scale + nk.height / 2 + nk.screenOffsetY) * kerroin.y / R }; };
const monikulmio = (polku, pisteet) => { const q = pisteet.filter(Boolean); if (q.length < 3) return; let A = 0;
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; A += a.x * b.y - b.x * a.y; }
  if (A < 0) q.reverse();
  polku.moveTo(q[0].x, q[0].y); for (let i = 1; i < q.length; i++) polku.lineTo(q[i].x, q[i].y); polku.closePath(); };

// Lattiaviuhka + näkyvien osumapintojen valoverho + täydelle piirille valokupu (perustelut 684.js:ssä).
// Liukuma on lattiatason ympyrä (ruudulla 2:1-ellipsi) ja sammuu nollaan säteellä r, joten kantaman rajaan ei jää reunaa.
const LIUKUMA = [[0, 1], [0.2, 0.9], [0.4, 0.68], [0.6, 0.4], [0.8, 0.15], [1, 0]];
const valaise = (l, a0, a1, n, r, voima, kalusteet = true, vari = '255,255,255', ylos = true, c = kx) => {
  const pts = sateile(l, a0, a1, n, r, kalusteet && !l.v.ylhaalta), polku = new Path2D(), kesk = ruudulle(l.x, l.y, l.z); if (!kesk) return;
  const taysi = a1 - a0 >= Math.PI * 2 - 1e-6, kupu = taysi && kalusteet && tila.kupoli > 0 ? tila.kupoli : 0;
  monikulmio(polku, (taysi ? [] : [kesk]).concat(pts.map(p => ruudulle(p.x, p.y, l.z))));
  const np = pts.length, Hs = kupu || tila.seinaKorkeus,
    h0 = pts.map(p => { if (!p.osui || !p.nakyy) return 0; const d = Math.min(r, Math.hypot(p.x - l.x, p.y - l.y)); return Hs * Math.sqrt(Math.max(0, 1 - (d / r) * (d / r))); }),
    h = new Float32Array(np), w = Math.max(1, Math.round(tila.verhoTasoitus * np / 220));
  for (let i = 0; i < np; i++) { let su = 0, pa = 0; for (let j = -2 * w; j <= 2 * w; j++) { let q = i + j; if (taysi) q = (q + np) % np; else if (q < 0 || q >= np) continue;
    const p = Math.exp(-(j * j) / (2 * w * w)); su += h0[q] * p; pa += p; }
    h[i] = pts[i].osui && !pts[i].nakyy ? 0 : Math.max(h0[i], pa ? su / pa : 0); }   // takapintaan ei piirretä mitään
  for (let i = 0; i < np - (taysi ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % np], ha = h[i], hb = h[(i + 1) % np]; if (ha < 0.05 && hb < 0.05) continue;
    monikulmio(polku, [ruudulle(a.x, a.y, l.z), ruudulle(b.x, b.y, l.z), ruudulle(b.x, b.y, l.z + hb), ruudulle(a.x, a.y, l.z + ha)]); }
  if (kupu) { const K = 4;
    for (let j = 1; j <= K; j++) { const hh = kupu * Math.min(j, K - 0.15) / K, dj = r * Math.sqrt(Math.max(0, 1 - (hh / kupu) * (hh / kupu))), ker = [];
      for (const p of pts) { const ex = p.x - l.x, ey = p.y - l.y, dd = Math.hypot(ex, ey); if (dd < 1e-3) continue; const d = Math.min(dd, dj);
        ker.push(ruudulle(l.x + ex / dd * d, l.y + ey / dd * d, l.z + hh)); }
      monikulmio(polku, ker); }
  }
  const gc = ylos ? ruudulle(l.x, l.y, l.z + kupu * 0.4) || kesk : kesk;
  const reuna = ruudulle(l.x + r * Math.SQRT1_2, l.y - r * Math.SQRT1_2, l.z), sade = reuna ? Math.abs(reuna.x - kesk.x) : 50;
  const gr = c.createRadialGradient(0, 0, 0, 0, 0, sade);
  for (const [p, m] of LIUKUMA) gr.addColorStop(p, 'rgba(' + vari + ',' + (voima * m) + ')');
  c.save(); c.clip(polku); c.translate(gc.x, gc.y); c.scale(1, 0.5);
  c.globalCompositeOperation = 'lighter'; c.fillStyle = gr; c.fillRect(-sade, -sade, sade * 2, sade * 2); c.restore();
};

// Seinälaatikon ääriviiva ruudulla (kahdeksan kulman kupera verho).
const aariviiva = b => { const q = [];
  for (const x of b.x) for (const y of b.y) for (const z of b.z) { const p = ruudulle(x, y, z); if (p) q.push(p); }
  q.sort((a, c) => a.x - c.x || a.y - c.y);
  const puoli = pts => { const h = []; for (const p of pts) { while (h.length > 1) { const a = h[h.length - 2], c = h[h.length - 1]; if ((c.x - a.x) * (p.y - a.y) - (c.y - a.y) * (p.x - a.x) > 0) break; h.pop(); } h.push(p); } h.pop(); return h; };
  return puoli(q).concat(puoli(q.slice().reverse())); };
// Rajaa piirron seinien ulkopuolelle (leikkaukset kertautuvat, joten päällekkäiset seinät käyvät).
const rajaaPois = (c, laatikkoLista, x0, y0, W, H) => { for (const b of laatikkoLista) { const q = aariviiva(b); if (q.length < 3) continue;
  const p = new Path2D(); monikulmio(p, [{ x: x0 - W, y: y0 - H }, { x: x0 + 2 * W, y: y0 - H }, { x: x0 + 2 * W, y: y0 + 2 * H }, { x: x0 - W, y: y0 + 2 * H }]); monikulmio(p, q);
  c.clip(p, 'evenodd'); } };

// Valokaluste itse ei tummu: ellipsi, joka kattaa koko rajauslaatikon (sqrt2) täydellä voimalla ja häipyy sen ulkopuolella.
// Piirretään verhoon sumennuksen jälkeen, joten sumennus ei syö kalusteen reunoja.
// Laatikko (getRoomObjectBoundingRectangle) on jo ruudun CSS-pikseleinä: kun client on kutistanut kanvaksen (zoom alle 1), sen kääre kertoo laatikon
// valmiiksi (DarkUI RoomZoomController). Toinen kertominen siirsi hehkun tyhjän päälle vasempaan yläkulmaan (kp 24.12. 23:23).
const hehku = (b, c = cx, tapa = 'destination-out') => { const R = tila.resoluutio, rx = b.width / R * Math.SQRT1_2, ry = b.height / R * Math.SQRT1_2;
  if (!(rx > 0 && ry > 0)) return;
  c.save(); try { c.translate((b.x + b.width / 2) / R, (b.y + b.height / 2) / R); c.scale(rx / ry, 1);
  const gr = c.createRadialGradient(0, 0, 0, 0, 0, ry * 1.35);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1 / 1.35, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalCompositeOperation = tapa; c.fillStyle = gr; c.fillRect(-ry * 1.35, -ry * 1.35, ry * 2.7, ry * 2.7); } finally { c.restore(); } };
// Palavan osan laatikko (sytty) valokarttaa varten: lasketaan samalla kuvauksella kuin valot, ei esineen rajauslaatikosta, joka sisältää koko valokeilan.
const syttyLaatikko = l => { const S = l.v.sytty, p = ruudulle(l.x, l.y, l.z + S.z), R = tila.resoluutio, Z = zoomi(), w = S.w * Z.x, h = S.h * Z.y; return p && { x: p.x * R - w / 2, y: p.y * R - h / 2, width: w, height: h }; };

// Lampun oma hehku: vaalea pyöreä kajo lampun yläosassa. Piirretään lavan himmennyksen jälkeen, jotta lamppu näyttää palavan myös esityksen aikana.
const lampunHohde = (b, c = cx) => { const R = tila.resoluutio, rx = b.width / R * 0.75, ry = b.height / R * 0.6; if (!(rx > 0 && ry > 0) || !(tila.lamppuHohde > 0)) return;
  c.save(); try { c.translate((b.x + b.width / 2) / R, (b.y + b.height * 0.3) / R); c.scale(rx / ry, 1);
  const gr = c.createRadialGradient(0, 0, 0, 0, 0, ry), vari = a => 'rgba(' + tila.lamppuVari + ',' + a.toFixed(3) + ')';
  gr.addColorStop(0, vari(tila.lamppuHohde)); gr.addColorStop(0.4, vari(tila.lamppuHohde * 0.45)); gr.addColorStop(1, vari(0));
  c.globalCompositeOperation = 'source-over'; c.fillStyle = gr; c.fillRect(-ry, -ry, ry * 2, ry * 2); } finally { c.restore(); } };

// Lataus- ja piirtovalmius (client RoomManager.ts, RoomContentLoader.ts, RoomVisualization.ts):
// keskeneräinen tai muistista vapautettu kaluste käyttää paikkamerkkiä (isReady = false, visualization.asset.name).
// Valmius luetaan oliosta joka huonekäynnillä; kun lattia ja kaikki lamput ovat valmiita, odotustarkistus loppuu
// ja käynnistyy uudestaan vasta uuden kalustemuutoksen tai uuden huonekäynnin yhteydessä.
const PAIKKAMERKIT = new Set(['place_holder', 'place_holder_wall', 'place_holder_pet']);
let huoneValmis = false, odotus = true, valmiitLamput = new WeakMap();
const nollaaValmius = () => { huoneValmis = false; odotus = true; valmiitLamput = new WeakMap(); tila.valmis = false; huoneMaski = null; huoneAvain = null; viimeAvain = null; };
const lattiaValmis = () => {
  const o = e.getRoomObject && e.getRoomObject(huone, -1, 0), vis = o && o.visualization;
  if (!vis || typeof vis.getSprite !== 'function') return false;
  for (let i = 0; i < (vis.totalSprites || 0); i++) {
    const sp = vis.getSprite(i);
    if (!sp || !sp.visible || !sp.texture || !(sp.texture.width > 1)) continue;
    if (/^plane\.floor@/.test(sp.tag || '')) return !rc || !rc._displaySprites || rc._displaySprites.has(sp);
  }
  return false;
};
const lamppuValmis = o => {
  if (!o || o.isReady === false) return false;
  const vis = o.visualization;
  if (!vis || !vis.asset || !vis.asset.name || PAIKKAMERKIT.has(vis.asset.name) || typeof vis.getSprite !== 'function') return false;
  if (valmiitLamput.get(o) === vis) return true;
  for (let i = 0; i < (vis.totalSprites || 0); i++) {
    const sp = vis.getSprite(i);
    if (!sp || !sp.visible || !sp.texture || !(sp.texture.width > 1)) continue;
    if (!rc || !rc._displaySprites || rc._displaySprites.has(sp)) { valmiitLamput.set(o, vis); return true; }
  }
  return false;
};
// Kädessä oleva esine, joka ei mahdu osoitettuun ruutuun: peli palauttaa sen vanhaan paikkaan ja piilottaa sen (kerroin 0). Valo jäi palamaan tyhjään paikkaan.
const piilotettu = o => !!o.model && typeof o.model.getValue === 'function' && o.model.getValue('furniture_alpha_multiplier') === 0;
// Päällä olevat valokalusteet juuri nyt (siirto, kääntö, tila, poisto ja lisäys näkyvät seuraavassa ruudussa).
const valonlahteet = () => { const out = []; let odottaa = false;
  for (const o of e.getRoomObjects(huone, 10) || []) {
    if (!o || o.id < 0 || !Object.prototype.hasOwnProperty.call(tila.valot, o.type) || !(o.getState(0) > 0) || piilotettu(o)) continue;
    if (!lamppuValmis(o)) { odottaa = true; continue; }
    const L = o.getLocation(); let b = null;
    const v = tila.valot[o.type];
    // sytty: hehku on valmiiksi valokartassa (laskeValot)
    if (!v.sytty) try { b = e.getRoomObjectBoundingRectangle(huone, o.id, 10, kangasId()); } catch (x) {}
    out.push({ id: o.id, tyyppi: o.type, x: L.x, y: L.y, z: L.z, suunta: o.getDirection().x, v,
      b: b && { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } });
  }
  odotus = !huoneValmis || odottaa;
  return out; };

let raf = 0, huoneTarkistus = -1, paalla = true, viimeAvain = null, ala = '', virheessa = false, edellinenAvain = null;
const nahdytVirheet = new Set();   // sama virhe kirjataan vain kerran, ei joka ruudulla
// ---- Seurantaspotti: jokaiselle catwalkilla olevalle hahmolle oma pehmeä pyöreä valo (kp 22.12. 06:25).
// Catwalk: verhon etupuoli (y 5), varsi ja poikki. Takahuone verhon takana (y 2-4) ei kuulu, ettei asunvaihto näy (Klankku 22.12. 07:26).
const CATWALK = [{ x: [6, 15], y: [5, 5] }, { x: [10, 11], y: [6, 13] }, { x: [7, 14], y: [14, 15] }];
const catwalkilla = L => CATWALK.some(c => { const x = Math.round(L.x), y = Math.round(L.y); return x >= c.x[0] && x <= c.x[1] && y >= c.y[0] && y <= c.y[1]; });
// Spotti-esineen kuvassa on oma keltainen valokeila (kerros jonka sekoitus on 'add'), joka piirtyy hahmon päälle: kolme keilaa päällekkäin peitti asun
// (Klankku 22.12. 07:01, ruutu 10,9). Skripti laskee valon itse, joten esineen keila himmennetään katsojan näkymässä (tila.esineKeila) ja palautetaan siivouksessa.
const keilat = new Map();
// Kerrosten määrä on clientissa kenttä _layerCount. Julkista layerCount-kenttää ei ole, joten silmukka ei ennen käynyt yhtään kerrosta ja keila jäi täyteen
// voimaan (mitattu 22.12. 08:19 Klankun clientista: kerros c, add, alpha 255; ihon kirkkaus 246, vaikka hohdetta laskettiin).
const paivitaKeila = (vis, kerroinK) => { for (let l = 0; l < (vis._layerCount || 0); l++) { const sp = vis.getSprite(l), a = sp && vis._spriteAlphas && vis._spriteAlphas[l];
  if (sp && sp.blendMode === 'add' && a !== undefined) { sp.alpha = a * kerroinK; if (typeof sp.increaseUpdateCounter === 'function') sp.increaseUpdateCounter(); } } };
let keilaArvo = null;   // säätönupin muutos näkyy heti
// Kalusteiden oma valo (kerros, jonka blend on add) ei ota klikkauksia eikä osoitusta: aurinkovarjolampun hohto on 141 px leveä ja vei klikkaukset lattialta
// (25.12.2026). Muut kerrokset ennallaan. Kaluste, jossa ei ole muuta klikattavaa kuin valo, jätetään rauhaan. 128 ja 256 ovat clientin AlphaTolerance-arvot.
const valoLapi = new WeakSet();
const valotLapi = () => { for (const o of e.getRoomObjects(huone, 10) || []) { const vis = o && o.visualization;
  if (!vis || valoLapi.has(vis) || typeof vis.getLayerIgnoreMouse !== 'function' || typeof vis.getLayerBlendMode !== 'function') continue;
  const valot = []; let runko = false;
  for (let l = 0; l < (vis._layerCount || 0); l++) { const sp = vis.getSprite(l); if (!sp) continue; if (sp.blendMode === 'add') valot.push(sp); else if (sp.visible && sp.alphaTolerance < 256) runko = true; }
  if (!valot.length || !runko) continue;
  const oma = vis.getLayerIgnoreMouse; valoLapi.add(vis);
  vis.getLayerIgnoreMouse = function (skaala, suunta, l) { return this.getLayerBlendMode(skaala, suunta, l) === 'add' || oma.call(this, skaala, suunta, l); };
  for (const sp of valot) sp.alphaTolerance = 256; } };
const palautaValotLapi = () => { for (const o of e.getRoomObjects(huone, 10) || []) { const vis = o && o.visualization; if (!vis || !valoLapi.has(vis)) continue;
  try { delete vis.getLayerIgnoreMouse; valoLapi.delete(vis);
    for (let l = 0; l < (vis._layerCount || 0); l++) { const sp = vis.getSprite(l); if (sp && sp.blendMode === 'add' && !(vis._spriteMouseCaptures && vis._spriteMouseCaptures[l])) sp.alphaTolerance = 128; } } catch (x) {} } };
const himmennaKeilat = () => { valotLapi(); if (keilaArvo !== tila.esineKeila) { keilaArvo = tila.esineKeila; for (const vis of keilat.keys()) paivitaKeila(vis, keilaArvo); }
  for (const o of e.getRoomObjects(huone, 10) || []) { const vis = o && o.type === 'spotlight' && o.visualization;
  if (!vis || keilat.has(vis) || typeof vis.getLayerAlpha !== 'function' || typeof vis.getLayerBlendMode !== 'function') continue;
  const oma = vis.getLayerAlpha; keilat.set(vis, true);
  vis.getLayerAlpha = function (skaala, suunta, l) { const a = oma.call(this, skaala, suunta, l); return this.getLayerBlendMode(skaala, suunta, l) === 'add' ? a * tila.esineKeila : a; };
  paivitaKeila(vis, tila.esineKeila); } };
const palautaKeilat = () => { for (const vis of keilat.keys()) { try { delete vis.getLayerAlpha; paivitaKeila(vis, 1); } catch (x) {} } keilat.clear(); };
const spotit = new Map(); let spottiAika = 0, spottiAvain = null, lava = 0, lavaNahty = -Infinity;   // lava: 0 = tyhjä, 1 = joku lavalla (liukuu välissä) · lavaNahty = milloin lavalla viimeksi oli joku
const YDIN = [[0, 1], [0.45, 0.9], [0.7, 0.55], [0.85, 0.2], [1, 0]];
const soikio = (p, rx, ry, vari, a) => { if (!(rx > 0 && ry > 0)) return;
  cx.save(); try { cx.translate(p.x, p.y); cx.scale(1, ry / rx); const gr = cx.createRadialGradient(0, 0, 0, 0, 0, rx);
    for (const [k, m] of YDIN) gr.addColorStop(k, 'rgba(' + vari + ',' + (a * m).toFixed(3) + ')');
    cx.fillStyle = gr; cx.fillRect(-rx, -rx, rx * 2, rx * 2); } finally { cx.restore(); } };
// Spotti verholla: pimeys pois lattialta kiekon alta ja hahmon kohdalta. Valon oma vaaleus piirretään erikseen (paivitaValo), koska verho on hahmon päällä
// ja kaikki verholle maalattu värjäisi asun (kuva 22.12. 06:47: hahmo lähes kokonaan keltainen).
const piirraSpotti = s => { const r = tila.spottiSade, lattia = ruudulle(s.x, s.y, s.z), runko = ruudulle(s.x, s.y, s.z + 1.3), reuna = ruudulle(s.x + r * Math.SQRT1_2, s.y - r * Math.SQRT1_2, s.z);
  if (!lattia || !runko || !reuna) return;
  const rx = Math.abs(reuna.x - lattia.x), a = s.a * s.a * (3 - 2 * s.a);
  cx.globalCompositeOperation = 'destination-out'; soikio(lattia, rx, rx / 2, '0,0,0', tila.spottiVoima * a); soikio(runko, rx * 0.7, rx * 0.9, '0,0,0', tila.spottiVoima * a);
};
// ---- Spotin valo (25.12.2026): oma kanvas verhon päällä. Kirkkaalla lavalla pimeyden poisto ei näy, joten valo lisätään vaaleutena.
// Kanvas on huoneen omissa pikseleissä (1 = yksi spriten pikseli) ja kattaa lavan ja valonheittimet. Kamera ja zoom vain siirtävät ja skaalaavat sitä,
// joten koko ei kasva zoomatessa. Hahmot ja lavan edessä olevat esineet leikataan valosta niiden omalla kuvalla, joten asun värit eivät muutu.
// valo = näkyvä kanvas, jolle kaikki kerrokset piirretään suoraan ja josta edessä olevat leikataan kerran lopuksi · kerta = hahmon kokoinen apukanvas valoreunukselle.
// Koko lavan kokoista välikanvasta ei käytetä: sen kopiointi joka kerrokselle pudotti pelin 60 kuvasta 18-50 kuvaan sekunnissa (mitattu 25.12.).
const valo = document.createElement('canvas'), vx = valo.getContext('2d'), kerta = document.createElement('canvas'), tx = kerta.getContext('2d');
valo.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;display:none';
kerros.append(valo);
const varikartta = document.createElement('canvas'), wx = varikartta.getContext('2d');   // lamppujen värillinen valo, sama ala kuin valokartalla
// Valonheittimen linssi kalusteen ruudusta: korkeus ja matka katsesuuntaan (mitattu pelikuvasta 25.12., zoom 1: 94 px ruudun yläpuolella).
const LINSSI = { z: 2.95, eteen: 0.2 };
const ESIRIPPU = { tyyppi: 'cine_curtain_red', x: [0.2, 6.9], y: -0.3, z: [0, 5.1] };   // kankaan etupinta kalusteen paikasta, mitat kuten SEINAT
// Kiekko: tasainen keskusta, hieman kirkkaampi reuna ja lyhyt pehmeä häipymä (seurantaspotin linssin kuva) · HOHTO: kiekon ympärille leviävä heikko valo.
const KIEKKO = [[0, 0.82], [0.55, 0.86], [0.8, 1], [0.87, 0.82], [0.94, 0.34], [1, 0]], HOHTO = [[0, 1], [0.5, 0.8], [0.75, 0.3], [1, 0]];
// AUKKO: kiekon kohta lavan varjossa · REUNUS: valoreunuksen siirrot pikseleinä ja voima (valo tulee ylhäältä, joten alas ei piirretä) · LAVAN_PINTA: lavan korkeus.
const AUKKO = [[0, 1], [0.6, 1], [0.8, 0.45], [1, 0]], REUNUS = [[-2, 0, 0.35], [2, 0, 0.35], [0, -2, 0.45], [-1, 0, 1], [1, 0, 1], [0, -1, 1]], LAVAN_PINTA = 0.8, LAVAN_ETUREUNA = 15.5, LAVAN_PALIKKA = 'runway_block_1';   // palikat ovat itse pinta, jolle valo piirretään
// Tuomaripöytä, sillä olevat esineet ja heittimet: etukiila ei piirry näiden päälle. LAVAN_ETUREUNA = lavan etureunan y.
const ETUKIILAN_EDESSA = /^(ads_idol_desk|ads_drsports_microphone2|tray_champagne|prizetrophy_cine|spotlight)$/;
const KIILAN_POIKKI = [[0, 0], [0.06, 0.4], [0.16, 0.74], [0.5, 1], [0.84, 0.74], [0.94, 0.4], [1, 0]];
const liuku = (g, pysakit, vari, a) => { for (const [k, m] of pysakit) g.addColorStop(k, 'rgba(' + vari + ',' + (a * m).toFixed(4) + ')'); return g; };
// HOHDON_SADE = hohdon säde kiekon säteinä · KIILTO = pystyjuovan paikka jalkojen alla ja puolikkaat mitat kiekon puolikkaina.
const HOHDON_SADE = 1.7, KIILTO = { alas: 0.42, leveys: 0.2, korkeus: 0.62 };
const valilla = (pysakit, k) => { for (let i = 1; i < pysakit.length; i++) if (k <= pysakit[i][0]) { const [a, p] = pysakit[i - 1], [b, q] = pysakit[i]; return p + (q - p) * (k - a) / (b - a); } return 0; };
const pehmea = k => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

// Spriten kuva kanvaksena: luetaan pelin renderöijältä kerran per tekstuuri ja sisällön versio.
let renderoija = null; const kuvat = new WeakMap();
const spritenKuva = (tex, versio) => { const l = tex && tex.source; if (!l || !(tex.width > 1)) return null;
  const vanha = kuvat.get(tex); if (vanha && vanha.versio === versio) return vanha.kuva;
  if (!renderoija) for (const q of [].concat((l._events && l._events.update) || [])) if (q && q.context && q.context._renderer) { renderoija = q.context._renderer; break; }
  if (!renderoija) return null;
  const kuva = renderoija.extract.canvas(tex); kuvat.set(tex, { versio, kuva }); return kuva; };
// Client piirtää hahmon uusia ruutuja samoihin tekstuuriolioihin (AvatarImage: 4 x 2 ruutua, täynnä aloitetaan alusta), joten pelkkä tekstuuri ei kerro sisältöä.
// Ruudun avain kertoo; ilman avainta kuva luetaan uudelleen aina kun sprite muuttuu.
const hahmonRuutu = (kuva, tex, sp) => { if (kuva && kuva._frameTextures) for (const [k, t] of kuva._frameTextures) if (t === tex) return k; return sp.updateCounter; };
// Olion näkyvät kuvat huoneen pikseleinä. Paikka ja tekstuuri otetaan siitä, mitä huonekanvas viimeksi piirsi (_displaySprites), jotta leikkaus osuu
// samaan ruutuun kuin hahmo. Hahmosta vain sprite 0 (koko hahmo), ei varjoa eikä kuplia.
const oliolta = (o, hahmo) => { const vis = o.visualization, p = geo.getScreenPoint(o.getLocation()), out = []; if (!p) return out;
  if (!vis || typeof vis.getSprite !== 'function') return hahmo ? [{ tex: null, versio: 0, alfa: 1, x: Math.round(p.x) - 45, y: Math.round(p.y) - 114, w: 90, h: 130 }] : out;
  const puolet = [Math.trunc(nk.width / nk.scale / 2), Math.trunc(nk.height / nk.scale / 2)];
  for (let i = 0; i < (hahmo ? 1 : vis.totalSprites || 0); i++) { const sp = vis.getSprite(i); if (!sp || !sp.visible || !sp.texture || (sp.blendMode && sp.blendMode !== 'normal')) continue;
    const e2 = rc._displaySprites && rc._displaySprites.get(sp), n = e2 && e2.objectSprite === sp ? e2 : null, tex = n ? n.texture : sp.texture, rajattu = tex.trim || { x: 0, y: 0 };
    const w = tex.frame ? tex.frame.width : tex.width, h = tex.frame ? tex.frame.height : tex.height;
    const x = n ? n.x - puolet[0] : Math.round(p.x + sp.offsetX), y = n ? n.y - puolet[1] : Math.round(p.y + sp.offsetY);
    out.push({ sp, tex, versio: hahmo ? hahmonRuutu(vis._avatarImage, tex, sp) : 0, kaannetty: !!sp.flipH, alfa: (sp.alpha === undefined ? 255 : sp.alpha) / 255, x: sp.flipH ? x - rajattu.x - w : x + rajattu.x, y: y + rajattu.y, w, h }); }
  return out; };
// Leikkaa kuvat pois kanvakselta c. Jos hahmon kuvaa ei saada, leikataan pehmeä soikio kuten ennen.
const leikkaa = (c, lista, tapa = 'destination-out') => { c.save(); try { c.globalCompositeOperation = tapa;
  for (const k of lista) { let kuva = null; try { kuva = spritenKuva(k.tex, k.versio); } catch (x) { valoVirhe(x); }
    c.globalAlpha = k.alfa;
    if (kuva && k.takana && k.takana.length) { c.save(); for (const p of k.takana) ulkopuolelle(c, p, k); spriteen(c, k, kuva, 0, 0); c.restore(); }
    else if (kuva) spriteen(c, k, kuva, 0, 0);
    else if (k.hahmo) { c.save(); c.translate(k.x + k.w / 2, k.y + k.h * 0.6); c.scale(1, 2); const g = c.createRadialGradient(0, 0, 0, 0, 0, k.w * 0.32); liuku(g, YDIN, '0,0,0', 1); c.fillStyle = g; c.fillRect(-k.w, -k.h, k.w * 2, k.h * 2); c.restore(); } }
  } finally { c.restore(); } };
// Hahmon kuva osina: peittava = pikselit, jotka peittävät taustan kokonaan (alfa 255, kuvan suurin arvo), kaikki = myös savu, liekit ja siivet (alfa 1-254),
// varit = koko kuva oikeissa väreissä tai null, kun mikään ei kuulla läpi. Pelistä luetussa kuvassa väri on valmiiksi kerrottu alfalla, joten se jaetaan alfalla
// (muuten vaalean höyryn reunat olisivat harmaat). Luetaan kerran jokaista hahmon uutta kuvaa kohti.
const hahmonMuoto = (tex, kuva) => { const m = kuvat.get(tex); if (m && m.muoto) return m.muoto;
  const W = kuva.width, H = kuva.height, d = kuva.getContext('2d').getImageData(0, 0, W, H).data; let onko = false; for (let i = 3; i < d.length && !onko; i += 4) onko = d[i] > 0 && d[i] < 255;
  const tee = (ehto, varit) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), q = g.createImageData(W, H);
    for (let i = 3; i < d.length; i += 4) if (ehto(d[i])) { q.data[i] = varit ? d[i] : 255; if (varit) for (let n = 1; n < 4; n++) q.data[i - n] = Math.min(255, Math.round(d[i - n] * 255 / d[i])); } g.putImageData(q, 0, 0); return c; };
  const muoto = { peittava: onko ? tee(a => a === 255) : kuva, kaikki: onko ? tee(a => a > 0) : kuva, varit: onko ? tee(a => a > 0, true) : null }; if (m) m.muoto = muoto; return muoto; };
// Hahmot valon edessä, takimmaisesta etummaiseen. Peittävän pikselin kohdalta valo leikataan pois. Osittain läpinäkyvä pikseli piirretään valon päälle (source-atop):
// valon peitto säilyy ja lopputulos on alfa * oma väri + (1 - alfa) * valaistu tausta. Pelkkä leikkaus alfalla olisi vaalentanut myös hahmon oman värin.
const hahmotEteen = (c, lista) => { for (const k of lista.slice().sort((a, b) => a.L.x + a.L.y - b.L.x - b.L.y)) { let kuva = null, muoto = null; try { kuva = spritenKuva(k.tex, k.versio); muoto = kuva && hahmonMuoto(k.tex, kuva); } catch (x) { valoVirhe(x); }
  if (!muoto) { leikkaa(c, [k]); continue; }
  c.save(); try { for (const p of k.takana || []) ulkopuolelle(c, p, k); c.globalAlpha = k.alfa;
    if (k.alfa < 1) { c.globalCompositeOperation = 'source-atop'; spriteen(c, k, ilmanPalikoita(k, muoto.varit || kuva), 0, 0); continue; }
    c.globalCompositeOperation = 'destination-out'; spriteen(c, k, ilmanPalikoita(k, muoto.peittava), 0, 0);
    if (muoto.varit) { c.globalCompositeOperation = 'source-atop'; spriteen(c, k, ilmanPalikoita(k, muoto.varit), 0, 0); } } finally { c.restore(); } } };
// Lavan palikat, jotka peli piirtää hahmon päälle. Kävelevän hahmon alareuna jää usein seuraavan palikan alle, ja sillä kohdalla näkyy lavaa, joten valoa ei leikata
// (25.12.: muuten helman viereen jäi vaalea tai tumma läiskä). Järjestys luetaan pelin omasta listasta: pienempi z piirretään myöhemmin.
const palikatPaalla = (o, k, palikat) => { const z = palikat.jarjestys.get(o.visualization && o.visualization.getSprite && o.visualization.getSprite(0)); if (z === undefined) return [];
  return palikat.kuvat.filter(p => p.z < z && p.x < k.x + k.w && p.x + p.w > k.x && p.y < k.y + k.h && p.y + p.h > k.y); };
const lavanPalikat = () => { const jarjestys = new Map(), kuvat = []; for (const q of rc._sortableSprites || []) if (q && q.sprite) jarjestys.set(q.sprite, q.z);
  if (jarjestys.size) for (const o of e.getRoomObjects(huone, 10) || []) { if (!o || o.type !== LAVAN_PALIKKA || !o.visualization) continue;
    for (const p of kalusteenKuvat(o)) { const z = jarjestys.get(p.sp); if (z !== undefined) kuvat.push(Object.assign(p, { z, id: o.id })); } }   // palikan jokaisella kuvalla on oma järjestyksensä (mitattu: kuva 0 hahmon takana, kuva 1 edessä)
  kuvat.sort((a, b) => b.z - a.z);
  return { jarjestys, kuvat, raja: sp => { const z = jarjestys.get(sp), i = z === undefined ? -1 : kuvat.findIndex(p => p.z < z); return i + 1; } }; };   // raja: monesko palikan kuva on ensimmäinen hahmon edessä, 0 = ei mikään
// Hahmon kuva ilman kohtia, jotka palikat peittävät, hahmon omissa mitoissa. Ilman palikoita kuva sellaisenaan.
const palikatonKuva = document.createElement('canvas'), px = palikatonKuva.getContext('2d');
const ilmanPalikoita = (k, kuva) => { if (!k.palikat || !k.palikat.length) return kuva; if (palikatonKuva.width !== kuva.width || palikatonKuva.height !== kuva.height) { palikatonKuva.width = kuva.width; palikatonKuva.height = kuva.height; }
  px.setTransform(1, 0, 0, 1, 0, 0); px.globalCompositeOperation = 'source-over'; px.clearRect(0, 0, kuva.width, kuva.height); px.drawImage(kuva, 0, 0); px.globalCompositeOperation = 'destination-out';
  const sx = kuva.width / k.w, sy = kuva.height / k.h; px.setTransform(k.kaannetty ? -sx : sx, 0, 0, sy, k.kaannetty ? (k.x + k.w) * sx : -k.x * sx, -k.y * sy);
  for (const p of k.palikat) { const q = spritenKuva(p.tex, p.versio); if (q) spriteen(px, p, q, 0, 0); } return palikatonKuva; };
// Rajaa leikkauksen monikulmion ulkopuolelle: lavan osa peittää takanaan olevan esineen, joten esine ei saa jättää aukkoa lavan pintaan.
const ulkopuolelle = (c, poly, k) => { c.beginPath(); c.rect(k.x - 1, k.y - 1, k.w + 2, k.h + 2); poly.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.closePath(); c.clip('evenodd'); };
const spriteen = (c, k, kuva, dx, dy) => { if (!k.kaannetty) return c.drawImage(kuva, k.x + dx, k.y + dy, k.w, k.h);
  c.save(); c.translate(k.x + k.w + dx, k.y + dy); c.scale(-1, 1); c.drawImage(kuva, 0, 0, k.w, k.h); c.restore(); };
const valoVirhe = x => { const v = 'valo: ' + String(x); if (!nahdytVirheet.has(v)) { nahdytVirheet.add(v); tila.loki.push({ virhe: String(x && x.stack || x) }); console.error('valot1161:', x); } };

// Kalusteiden maski: kaikkien lavan ja kiilojen edessä olevien esineiden kuvat yhdessä kuvassa. Esineet liikkuvat harvoin, joten maski tarkistetaan kartan tahdissa
// (500 ms) ja joka piirto leikkaa sen yhdellä kuvalla. Yksitellen leikattuna noin 70 esinettä vei puolet valon piirtoajasta (mitattu 25.12.).
const maski = document.createElement('canvas'), mx = maski.getContext('2d'), etuMaski = document.createElement('canvas'), ex = etuMaski.getContext('2d');
let maskiVanha = true, maskiAvain = null, maskiKohteet = new Map(), maskiLista = [], maskiVersio = 0, maskiMuutokset = [];
// Lavan osat, jotka peittävät kuvan k: esine tai hahmo seisoo lattialla lavan takana, ei lavan korkeudella. Niiden kohdalla ei leikata.
const piilossa = (o, L) => L.z < LAVAN_PINTA / 2 && L.x - 0.5 < o.x1 && L.y - 0.5 < o.y1;
// Näytönohjainpolulla kalusteen kuvat luetaan uudelleen vain, kun sen omat laskurit muuttuivat: tuuletin ja muut liikkuvat kalusteet päivittävät maskia lähes joka ruudulla.
const kalusteKuvat = new Map(), kalusteenVersio = o => (o.updateCounter || 0) + ',' + ((o.visualization && o.visualization.updateSpriteCounter) || 0);
const kalusteenKuvat = o => { if (!gpu) return oliolta(o, false); const v = kalusteenVersio(o); let m = kalusteKuvat.get(o.id); if (!m || m.v !== v) kalusteKuvat.set(o.id, m = { v, kuvat: oliolta(o, false) }); return m.kuvat; };
const paivitaMaski = (ala, osat) => { maskiVanha = false; const lista = [], avain = [ala.x0, ala.y0, ala.x1, ala.y1], kohteet = new Map();
  for (const o of spotinKalusteet) { const L = o.getLocation(); if (!L) continue;
    const v = kalusteenVersio(o), muistissa = gpu && kalusteKuvat.get(o.id), valmis = muistissa && muistissa.v === v, kuvat = valmis ? muistissa.kuvat : oliolta(o, false); if (gpu && !valmis) kalusteKuvat.set(o.id, { v, kuvat });
    kuvat.forEach((k, i) => { if (k.x > ala.x1 || k.y > ala.y1 || k.x + k.w < ala.x0 || k.y + k.h < ala.y0) return;
      k.L = L; k.id = o.id; k.edessa = ETUKIILAN_EDESSA.test(o.type); if (!valmis) k.takana = osat.filter(q => piilossa(q, L) && osuu(q, k)).map(q => q.poly); lista.push(k);
      const arvot = [k.tex, k.x, k.y, k.alfa, L.x, L.y, L.z]; avain.push(...arvot); kohteet.set(o.id + ',' + i, { ala: rajat([k, { x: k.x + k.w, y: k.y + k.h }]), arvot }); }); }
  if (samat(avain, maskiAvain)) return;
  for (const [id, v] of kohteet) { const e2 = maskiKohteet.get(id); if (!e2) maskiMuutokset.push(v.ala); else if (!samat(v.arvot, e2.arvot)) maskiMuutokset.push(v.ala, e2.ala); }
  for (const [id, v] of maskiKohteet) if (!kohteet.has(id)) maskiMuutokset.push(v.ala);
  maskiAvain = avain; maskiKohteet = kohteet; maskiLista = lista; maskiVersio++;
  if (gpu) return;   // näytönohjain piirtää maskit itse listasta
  const W = ala.x1 - ala.x0, H = ala.y1 - ala.y0; if (maski.width !== W || maski.height !== H) { maski.width = W; maski.height = H; }
  mx.setTransform(1, 0, 0, 1, -ala.x0, -ala.y0); mx.clearRect(ala.x0, ala.y0, W, H); leikkaa(mx, lista, 'source-over');
  if (etuMaski.width !== W || etuMaski.height !== H) { etuMaski.width = W; etuMaski.height = H; } ex.setTransform(1, 0, 0, 1, -ala.x0, -ala.y0); ex.clearRect(ala.x0, ala.y0, W, H); 
  // Takimmaisesta etummaiseen: tuoli pöydän edessä kumoaa pöydän leikkauksen, koska siinä kohdassa näkyy tuoli.
  if (lista.some(k => k.edessa)) for (const k of lista.slice().sort((a, b) => a.L.x + a.L.y - b.L.x - b.L.y)) leikkaa(ex, [k], k.edessa ? 'source-over' : 'destination-out'); };

let valoAla = null, spotinKalusteet = [], esirippu = null, esirippuKiinni = 0, valoKuva = null, piirretyt = null;
// Osuuko kuvan laatikko kuperaan monikulmioon (erottava akseli). Hahmon kuva luetaan näytönohjaimelta vain, jos se on oikeasti valon tai varjon kohdalla.
// alue = monikulmio ja sen rajat jokaisella akselilla valmiiksi laskettuna, koska vertailuja on satoja joka piirrolla.
const alueeksi = poly => { const akselit = [[1, 0], [0, 1]]; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; akselit.push([a.y - b.y, b.x - a.x]); }
  return { poly, akselit: akselit.map(([x, y]) => { const d = poly.map(p => p.x * x + p.y * y); return [x, y, Math.min(...d), Math.max(...d)]; }) }; };
// Suorakulmio { x, y, w, h } kokonaisina pikseleinä pisteiden tai toisten suorakulmioiden ympärille.
const rajat = q => { const x = Math.floor(Math.min(...q.map(p => p.x))) - 1, y = Math.floor(Math.min(...q.map(p => p.y))) - 1; return { x, y, w: Math.ceil(Math.max(...q.map(p => p.x))) + 1 - x, h: Math.ceil(Math.max(...q.map(p => p.y))) + 1 - y }; };
const yhteen = l => rajat(l.flatMap(a => [{ x: a.x + 1, y: a.y + 1 }, { x: a.x + a.w - 1, y: a.y + a.h - 1 }]));
const limittain = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const osuu = (alue, k) => { for (const [x, y, a0, a1] of alue.akselit) { const u = k.x * x, v = (k.x + k.w) * x, w = k.y * y, z = (k.y + k.h) * y;
    if (Math.max(u, v) + Math.max(w, z) <= a0 || Math.min(u, v) + Math.min(w, z) >= a1) return false; }
  return true; };
// Taso huoneessa: 2D-piirto pisteen o ympärillä ruutuina, akselit a ja b (lattia: x ja y, esirippu: x ja z).
const tasolle = (o, a, b) => { const p = geo.getScreenPoint(o), q = geo.getScreenPoint({ x: o.x + a.x, y: o.y + a.y, z: o.z + a.z }), r = geo.getScreenPoint({ x: o.x + b.x, y: o.y + b.y, z: o.z + b.z });
  vx.transform(q.x - p.x, q.y - p.y, r.x - p.x, r.y - p.y, p.x, p.y); };
const X = { x: 1, y: 0, z: 0 }, Y = { x: 0, y: 1, z: 0 }, Z = { x: 0, y: 0, z: 1 };

// Kuinka paljon kukin valonheitin valaisee tätä kohtaa: katsesuunta ja etäisyys ratkaisevat, neliösumma on aina 1. Painot riippuvat vain paikasta ja muuttuvat
// pehmeästi, joten valo siirtyy kävelijän mukana heittimeltä toiselle ilman sytytyksiä ja sammutuksia.
// KIILOJA = kiilojen painojen summa. Se on sama, osuipa malliin neljä tai kymmenen heitintä, joten uusi heitin jakaa valon eikä lisää sitä. Arvo on kuuden heittimen
// keskiarvo lavan reitillä 25.12., jolloin valon voimakkuus valittiin.
// Lavan edessä olevan heittimen (etu) kiila kulkee katsojan ja lavan välissä, joten se piirretään erikseen tuolien ja kasvien eteen eikä se kuulu takaheittimien summaan.
const KIILOJA = 2.1;
const heittimet = s => { const out = []; let summa = 0;
  let etusumma = 0; for (const l of tila.lahteet) { if (l.tyyppi !== 'spotlight') continue; const etu = tila.spottiEtu > 0 && l.y > LAVAN_ETUREUNA;
    const th = (l.suunta || 0) * Math.PI / 180, sx = Math.sin(th), sy = -Math.cos(th), dx = s.x - l.x, dy = s.y - l.y, d = Math.hypot(dx, dy); if (d < 1e-3) continue;
    const kulma = pehmea(((dx * sx + dy * sy) / d + 0.1) / 0.9), paino = kulma * kulma * (d * d / (d * d + (etu ? 2 : 5))) / (etu ? 1 : 1 + Math.pow(d / 6, 4)) * (etu ? pehmea((s.y - 5) / 3) : 1);   // etukiila kantaa lavan yli, mutta syttyy vasta mallin kävellessä verholta (y 5) kolme ruutua, ettei valo hyppää
    if (paino > 0) { out.push({ paino, etu, x: l.x + sx * LINSSI.eteen, y: l.y + sy * LINSSI.eteen, z: l.z + LINSSI.z }); if (etu) etusumma += paino; else summa += paino; } }
  for (const h of out) h.paino = h.etu ? h.paino * Math.min(1, KIILOJA / etusumma) : Math.min(1, h.paino * KIILOJA / summa);
  return out; };
// Hento pöly: hiukkaset ovat paikallaan huoneessa ja näkyvät vain kiilan sisällä, joten ne syttyvät ja sammuvat kiilan liikkuessa eikä ilman liikettä tarvita piirtoa.
const arvo = (i, j, n) => { const s = Math.sin(i * 127.1 + j * 311.7 + n * 74.7) * 43758.5453; return s - Math.floor(s); };

// Kiilan muoto on valmis kuva (linssi vasemmalla, malli kohdassa 1, häipymä kohtaan KIILAN_LOPPU), joka venytetään linssistä malliin.
const KIILAN_LOPPU = 1.25, KIILAN_PITKIN = [[0, 0], [0.02, 1], [0.5, 0.88], [1, 0.72], [KIILAN_LOPPU, 0]], KIILAN_ALKU = 0.14;   // ALKU = linssin leveys verrattuna kiekkoon
// Etukiila on kapeampi ja selvärajaisempi, ja sen sävy on viileä, koska valkoinen kiila ei erotu vaaleasta lattiasta. Se osuu mallin rintaan (korkeus ruutuina jaloista) eikä lattiaan, joten se kulkee ruudulla tuomaripöydän yläpuolella
// eikä tee lavalle toista kiekkoa.
const ETUKIILA = { korkeus: 1.4, leveys: 0.5, pitkin: [[0, 0], [0.02, 1], [0.35, 0.8], [0.7, 0.6], [0.9, 0.35], [1, 0.2], [1.08, 0], [KIILAN_LOPPU, 0]], poikki: [[0, 0], [0.1, 0.55], [0.22, 0.85], [0.5, 1], [0.78, 0.85], [0.9, 0.55], [1, 0]] };
let kiilaKuvat = {}, kiilaVari = null;
const haeKiila = etu => { const varit = tila.spottiVari + '/' + tila.spottiEtuVari; if (kiilaVari !== varit) { kiilaKuvat = {}; kiilaVari = varit; } if (kiilaKuvat[etu]) return kiilaKuvat[etu]; const c = document.createElement('canvas'), W = c.width = 250, H = c.height = 128, g = c.getContext('2d');
  for (let x = 0; x < W; x++) { const t = (x + 0.5) / W * KIILAN_LOPPU, h = (KIILAN_ALKU + (1 - KIILAN_ALKU) * t) / KIILAN_LOPPU * H / 2;
    g.fillStyle = liuku(g.createLinearGradient(0, H / 2 - h, 0, H / 2 + h), etu ? ETUKIILA.poikki : KIILAN_POIKKI, etu ? tila.spottiEtuVari : tila.spottiVari, valilla(etu ? ETUKIILA.pitkin : KIILAN_PITKIN, t)); g.fillRect(x, H / 2 - h, 1, h * 2); }
  return kiilaKuvat[etu] = c; };
// Kiilan mitat ruudulla: A = linssi, u = suunta, leveys = kiekon puolikas kohtisuoraan kiilaa vastaan, poly = ääriviiva leikkausta varten.
const kiilanMitat = (h, D, rx, ry) => { const A = geo.getScreenPoint(h); if (!A) return null; const dx = D.x - A.x, dy = D.y - A.y, pituus = Math.hypot(dx, dy); if (pituus < 1) return null;
  const ux = dx / pituus, uy = dy / pituus, leveys = Math.hypot(rx * uy, ry * ux), piste = (t, w) => ({ x: A.x + dx * t - uy * w, y: A.y + dy * t + ux * w }), loppu = leveys * (KIILAN_ALKU + (1 - KIILAN_ALKU) * KIILAN_LOPPU);
  return { A, ux, uy, pituus, leveys, poly: [piste(0, -leveys * KIILAN_ALKU), piste(KIILAN_LOPPU, -loppu), piste(KIILAN_LOPPU, loppu), piste(0, leveys * KIILAN_ALKU)] }; };
const spotinKiila = (s, h) => { const m = h.etu ? ETUKIILA.leveys : 1; return Object.assign({ paino: h.paino, etu: h.etu }, kiilanMitat(h, h.etu ? geo.getScreenPoint({ x: s.x, y: s.y, z: s.z + ETUKIILA.korkeus }) : s.D, s.rx * m, (h.etu ? s.rx : s.ry) * m)); };
const piirraKiila = (m, a) => { const { A, ux, uy, pituus, leveys, poly } = m;
  vx.save(); try { vx.transform(ux * pituus, uy * pituus, -uy * leveys, ux * leveys, A.x, A.y); vx.globalAlpha = Math.min(1, a); vx.drawImage(haeKiila(!!m.etu), 0, -KIILAN_LOPPU, KIILAN_LOPPU, KIILAN_LOPPU * 2); } finally { vx.restore(); }
  if (!(tila.spottiPoly > 0)) return;
  const xs = poly.map(p => p.x), ys = poly.map(p => p.y), V = 11;   // V = hiukkasväli pikseleinä
  vx.save(); try { vx.fillStyle = 'rgb(' + tila.spottiVari + ')';
    for (let j = Math.floor(Math.min(...ys) / V); j * V < Math.max(...ys); j++) for (let i = Math.floor(Math.min(...xs) / V); i * V < Math.max(...xs); i++) {
      const x = Math.floor((i + arvo(i, j, 1)) * V), y = Math.floor((j + arvo(i, j, 2)) * V), t = ((x - A.x) * ux + (y - A.y) * uy) / pituus; if (t <= 0 || t >= KIILAN_LOPPU) continue;
      const w = (-(x - A.x) * uy + (y - A.y) * ux) / (leveys * (KIILAN_ALKU + (1 - KIILAN_ALKU) * t)); if (Math.abs(w) >= 1) continue;
      vx.globalAlpha = Math.min(1, tila.spottiPoly * valilla(KIILAN_POIKKI, (w + 1) / 2) * valilla(KIILAN_PITKIN, t) * Math.pow(arvo(i, j, 3), 3) * a / (tila.spottiKiila || 1)); vx.fillRect(x, y, 1, 1); }
  } finally { vx.restore(); } };

// Lavan osat ruudulla: rajat huoneessa ja ääriviiva lavan pinnassa.
const lavanOsat = () => CATWALK.map(c => { const x0 = c.x[0] - 0.5, x1 = c.x[1] + 0.5, y0 = c.y[0] - 0.5, y1 = c.y[1] + 0.5;
  return Object.assign({ x0, x1, y0, y1 }, alueeksi([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => geo.getScreenPoint({ x, y, z: LAVAN_PINTA })))); });
// Lavan pinta tummuu, kiekon kohta jää auki.
const piirraVarjo = (osat, palavat, voima) => { const R = tila.spottiSade * 1.5, musta = 'rgba(0,0,0,' + voima.toFixed(4) + ')';
  for (const [i, o] of osat.entries()) if (o) { vx.save(); try { tasolle({ x: o.x0, y: o.y0, z: LAVAN_PINTA }, X, Y); vx.beginPath(); vx.rect(0, 0, o.x1 - o.x0, o.y1 - o.y0); vx.clip();
    // Verhon edessä varjo alkaa liukuen, ettei takahuoneen valoisaan lattiaan synny viivaa verhon ollessa auki.
    if (i === 0) { const g = vx.createLinearGradient(0, 0, 0, o.y1 - o.y0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, musta); vx.fillStyle = g; } else vx.fillStyle = musta;
    vx.fillRect(0, 0, o.x1 - o.x0, o.y1 - o.y0); vx.globalCompositeOperation = 'destination-out';
    for (const s of palavat) { vx.save(); vx.translate(s.x - o.x0, s.y - o.y0); vx.fillStyle = liuku(vx.createRadialGradient(0, 0, 0, 0, 0, R), AUKKO, '0,0,0', pehmea(s.a)); vx.fillRect(-R, -R, R * 2, R * 2); vx.restore(); }
  } finally { vx.restore(); } } };
// Valoreunus: mallin oma kuva siirrettynä ylös ja sivuille, siitä leikataan malli itse pois. Jäljelle jää ohut reuna ääriviivan ulkopuolelle, asun värit eivät muutu.
// Reuna tulee vain peittävien pikselien ympärille eikä koskaan läpikuultavan osan päälle.
const piirraReuna = (s, esteet) => { const oma = esteet.find(k => k.hahmo && k.id === s.id); if (!oma || !oma.tex || oma.alfa < 1) return;
  let muoto = null; try { const kuva = spritenKuva(oma.tex, oma.versio); muoto = kuva && hahmonMuoto(oma.tex, kuva); } catch (x) { valoVirhe(x); } if (!muoto) return;
  const x0 = oma.x - 3, y0 = oma.y - 3, W = Math.ceil(oma.w) + 6, H = Math.ceil(oma.h) + 6; if (kerta.width !== W || kerta.height !== H) { kerta.width = W; kerta.height = H; }
  tx.setTransform(1, 0, 0, 1, -x0, -y0); tx.globalCompositeOperation = 'source-over'; tx.globalAlpha = 1; tx.clearRect(x0, y0, W, H);
  for (const [dx, dy, a] of REUNUS) { tx.globalAlpha = a; spriteen(tx, oma, muoto.peittava, dx, dy); }
  tx.globalAlpha = 1; tx.globalCompositeOperation = 'source-in'; tx.fillStyle = 'rgba(' + tila.spottiVari + ',' + (tila.spottiReuna * pehmea(s.a)).toFixed(4) + ')'; tx.fillRect(x0, y0, W, H);
  tx.globalCompositeOperation = 'destination-out'; spriteen(tx, oma, muoto.kaikki, 0, 0); if (oma.palikat && oma.palikat.length) leikkaa(tx, oma.palikat);
  const reuna = alueeksi([{ x: x0, y: y0 }, { x: x0 + W, y: y0 }, { x: x0 + W, y: y0 + H }, { x: x0, y: y0 + H }]);
  leikkaa(tx, esteet.concat(maskiLista).filter(k => k !== oma && k.L.x + k.L.y > s.x + s.y && osuu(reuna, k))); vx.drawImage(kerta, x0, y0); };

const piirraValo = (s, osat) => { const r = tila.spottiSade, a = pehmea(s.a), { D, rx, ry } = s, H = HOHDON_SADE;
  // Esirippu mallin takana: valo osuu kankaaseen pystyssä. Voimakkuus laskee, kun malli kävelee pois verholta.
  if (s.verholla > 0) { const L = esirippu, kesk = s.verhoKohta, sv = r * 1.7;
    vx.save(); try { tasolle(kesk, X, Z); vx.beginPath(); vx.rect(L.x + ESIRIPPU.x[0] - s.x, L.z + ESIRIPPU.z[0] - kesk.z, ESIRIPPU.x[1] - ESIRIPPU.x[0], ESIRIPPU.z[1] - ESIRIPPU.z[0]); vx.clip();
      vx.fillStyle = liuku(vx.createRadialGradient(0, 0, 0, 0, 0, sv), YDIN, tila.spottiVerhoVari, tila.spottiVerho * a * s.verholla); vx.fillRect(-sv, -sv, sv * 2, sv * 2); } finally { vx.restore(); } }
  // Kiekko lavan pintaan lavan osa kerrallaan: valo ei valu lavan reunan yli.
  for (const o of osat) { if (s.x + r * H < o.x0 || s.x - r * H > o.x1 || s.y + r * H < o.y0 || s.y - r * H > o.y1) continue;
    vx.save(); try { tasolle(s, X, Y); vx.beginPath(); vx.rect(o.x0 - s.x, o.y0 - s.y, o.x1 - o.x0, o.y1 - o.y0); vx.clip();
      for (const [sade, muoto, voima] of [[r * H, HOHTO, tila.spottiHohto], [r, KIEKKO, tila.spottiHohde]]) { vx.fillStyle = liuku(vx.createRadialGradient(0, 0, 0, 0, 0, sade), muoto, tila.spottiVari, voima * a); vx.fillRect(-sade, -sade, sade * 2, sade * 2); }
      // Kiilto: lasi heijastaa valon pystyjuovana jalkojen alle.
      if (tila.spottiKiilto > 0) { vx.setTransform(1, 0, 0, 1, -valoAla.x0, -valoAla.y0); vx.translate(D.x, D.y + ry * KIILTO.alas); vx.scale(rx * KIILTO.leveys, ry * KIILTO.korkeus);
        vx.fillStyle = liuku(vx.createRadialGradient(0, 0, 0, 0, 0, 1), HOHTO, '255,255,255', tila.spottiKiilto * a); vx.fillRect(-1, -1, 2, 2); } } finally { vx.restore(); } }
  for (const m of s.kiilat) if (!m.etu) piirraKiila(m, tila.spottiKiila * m.paino * a);
};
// Joka ruudulla kun jokin spotti palaa. Piirretään vain kun jokin kuvassa näkyvä muuttui; kameran liike vain siirtää valmista kuvaa.
const paivitaValo = dt => { const palavat = [...spotit.values()].filter(s => s.a > 0);
  // Paikka juuri nyt: valo piirretään pelin oman piirron perään, spotit-kartta on voinut päivittyä ruutua aiemmin.
  for (const o of palavat.length ? e.getRoomObjects(huone, 100) || [] : []) { const s = o && spotit.get(o.id), L = s && o.getLocation(); if (L) { s.x = L.x; s.y = L.y; s.z = L.z; } }
  const varjo = tila.lavaVarjo * pehmea(lava);
  if (!(palavat.length || varjo > 0) || !geo || !rc) { if (valoKuva) { valoKuva = null; valo.style.display = 'none'; } return; }
  let kiinni = false; esirippu = null;
  for (const o of e.getRoomObjects(huone, 10) || []) if (o && o.type === ESIRIPPU.tyyppi) { esirippu = o.getLocation(); kiinni = o.getState(0) !== 1; }
  esirippuKiinni = Math.max(0, Math.min(1, esirippuKiinni + (kiinni ? dt : -dt) / tila.spottiHaivytys));
  // Alue: lavan kulmat lattiasta esiripun valon yläreunaan ja heittimien linssit.
  const q = []; for (const c of CATWALK) for (const x of c.x) for (const y of c.y) for (const z of [0, 4]) for (const d of [-0.5, 0.5]) q.push(geo.getScreenPoint({ x: x + d, y: y + d, z }), geo.getScreenPoint({ x: x + d, y: y - d, z }));
  for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') for (const d of [-0.5, 0.5]) q.push(geo.getScreenPoint({ x: l.x + d, y: l.y - d, z: l.z + LINSSI.z }));
  const p = q.filter(Boolean), xs = p.map(v => v.x), ys = p.map(v => v.y), ala = { x0: Math.floor(Math.min(...xs)), y0: Math.floor(Math.min(...ys)), x1: Math.ceil(Math.max(...xs)), y1: Math.ceil(Math.max(...ys)) };
  // Siirto ja koko ruudulla: sama laskutapa kuin huonekanvaksella (puolikas kokonaislukuna, spriten pikseli = nk.scale kankaan pikseliä).
  const { x: sx, y: sy } = zoomi(), muunnos = 'translate(' + ((Math.trunc(nk.width / nk.scale / 2) + ala.x0) * sx + nk.screenOffsetX * kerroin.x) + 'px,' + ((Math.trunc(nk.height / nk.scale / 2) + ala.y0) * sy + nk.screenOffsetY * kerroin.y) + 'px) scale(' + sx + ',' + sy + ')';
  if (valo.style.transform !== muunnos) valo.style.transform = muunnos;
  // Esteet: hahmot (esiripun takana olevat vain kun se on auki). Esineet ovat maskissa.
  const esteet = [], avain = [ala.x0, ala.y0, ala.x1, ala.y1, esirippuKiinni, tila.spottiSade, tila.spottiVari, tila.spottiHohde, tila.spottiHohto, tila.spottiKiila, tila.spottiEtu, tila.spottiEtuVari, tila.spottiPoly, tila.spottiKiilto, tila.spottiVerho, tila.spottiVerhoVari, tila.spottiReuna, varjo];
  for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') avain.push(l.x, l.y, l.z, l.suunta);
  const yleisia = avain.length;   // tähän asti: muutos piirtää koko valon uudelleen
  for (const s of palavat) avain.push(s.x, s.y, s.z, s.a);
  // Mitat kerran ruutua kohti ja alueet, joille valoa tai varjoa piirretään: vain niiden kohdalla olevat hahmot ja esineet leikataan.
  const osat = lavanOsat(), alueet = [], r = tila.spottiSade, laatikko = (x, y, w, h) => alueeksi([{ x: x - w, y: y - h }, { x: x + w, y: y - h }, { x: x + w, y: y + h }, { x: x - w, y: y + h }]);
  for (const s of palavat) { s.D = geo.getScreenPoint(s); const E = geo.getScreenPoint({ x: s.x + r * Math.SQRT1_2, y: s.y - r * Math.SQRT1_2, z: s.z }); s.rx = Math.abs(E.x - s.D.x); s.ry = s.rx / 2; alueet.push(laatikko(s.D.x, s.D.y - 60, 48, 75));   // mallin oma kuva (90 x 130) reunuksineen
    const yv = esirippu ? esirippu.y + ESIRIPPU.y : 0; s.verholla = esirippu && esirippuKiinni > 0 && s.y > yv ? pehmea(1 - (s.y - yv) / 2.2) * pehmea(esirippuKiinni) : 0;
    if (s.verholla > 0) { s.verhoKohta = { x: s.x, y: yv, z: s.z + 1.35 }; const C = geo.getScreenPoint(s.verhoKohta); s.verhoAlue = laatikko(C.x, C.y, s.rx * 1.8, s.rx * 2.2); alueet.push(s.verhoAlue); }
    s.kiilat = tila.spottiKiila > 0 ? heittimet(s).map(h => spotinKiila(s, h)).filter(m => m.poly) : [];
    for (const m of s.kiilat) alueet.push(alueeksi(m.poly));
    s.ala = yhteen([rajat(laatikko(s.D.x, s.D.y, s.rx * 1.8, s.ry * 1.8).poly), rajat(laatikko(s.D.x, s.D.y - 60, 48, 75).poly), ...s.kiilat.map(m => rajat(m.poly)),
      ...(s.verholla > 0 ? [rajat(s.verhoAlue.poly)] : [])]); }
  if (maskiVanha || !maskiAvain || !samat(maskiAvain.slice(0, 4), [ala.x0, ala.y0, ala.x1, ala.y1])) paivitaMaski(ala, osat);
  avain.push(maskiVersio); const palikat = lavanPalikat();
  for (const o of e.getRoomObjects(huone, 100) || []) { const L = o && o.getLocation(); if (!L || (kiinni && L.y < esirippu.y + ESIRIPPU.y)) continue;
    for (const k of oliolta(o, true)) { const osumat = osat.filter(q => osuu(q, k)), piilo = osumat.filter(q => piilossa(q, L));
      if (piilo.length === osumat.length && !alueet.some(p => osuu(p, k))) continue;   // ei valon kohdalla: kuvaa ei lueta
      k.L = L; k.hahmo = true; k.takana = piilo.map(q => q.poly); k.takanaAvain = osat.map(o => k.takana.includes(o.poly) ? 1 : 0).join(''); k.id = o.id; k.palikat = palikatPaalla(o, k, palikat); k.takanaAvain += '/' + k.palikat.map(p => p.id).join(); esteet.push(k); avain.push(k.tex, k.versio, k.x, k.y, k.alfa, k.takanaAvain); } }
  if (samat(avain, valoKuva)) return;
  // Vain muuttunut alue piirretään uudelleen: spotit, jotka liikkuivat tai kirkastuivat, ja esteet, joiden kuva tai paikka vaihtui (vanha ja uusi kohta).
  const nyt = new Map(), yleinen = avain.slice(0, yleisia); let muuttuneet = null;
  for (const s of palavat) nyt.set('s' + s.id, { ala: s.ala, arvot: [s.x, s.y, s.z, s.a] });
  for (const k of esteet) { let n = 0; while (nyt.has(k.id + ',' + n)) n++; nyt.set(k.id + ',' + n, { ala: rajat([{ x: k.x - 3, y: k.y - 3 }, { x: k.x + k.w + 3, y: k.y + k.h + 3 }]), arvot: [k.tex, k.versio, k.x, k.y, k.alfa, k.takanaAvain] }); }
  if (valoKuva && piirretyt && samat(yleinen, piirretyt.yleinen)) { muuttuneet = maskiMuutokset;
    for (const [id, v] of nyt) { const e2 = piirretyt.kohteet.get(id); if (!e2) muuttuneet.push(v.ala); else if (!samat(v.arvot, e2.arvot) || !samat(Object.values(v.ala), Object.values(e2.ala))) muuttuneet.push(yhteen([v.ala, e2.ala])); }
    for (const [id, v] of piirretyt.kohteet) if (!nyt.has(id)) muuttuneet.push(v.ala);
    for (let i = 0; i < muuttuneet.length; i++) for (let j = i + 1; j < muuttuneet.length; j++) if (limittain(muuttuneet[i], muuttuneet[j])) { muuttuneet[i] = yhteen([muuttuneet[i], muuttuneet[j]]); muuttuneet.splice(j, 1); i = -1; break; } }
  valoKuva = avain; piirretyt = null; maskiMuutokset = []; valoAla = ala;
  const W = ala.x1 - ala.x0, H = ala.y1 - ala.y0; if (!muuttuneet) muuttuneet = [{ x: ala.x0, y: ala.y0, w: W, h: H }];
  if (valo.width !== W || valo.height !== H) { valo.width = W; valo.height = H; }
  vx.setTransform(1, 0, 0, 1, -ala.x0, -ala.y0);
  for (const a of muuttuneet) { vx.save(); try { vx.beginPath(); vx.rect(a.x, a.y, a.w, a.h); vx.clip(); vx.clearRect(a.x, a.y, a.w, a.h);
    if (varjo > 0) piirraVarjo(osat.map(o => osuu(o, a) ? o : null), palavat, varjo);
    for (const s of palavat) if (limittain(s.ala, a)) piirraValo(s, osat);
    vx.globalCompositeOperation = 'destination-out'; vx.drawImage(maski, ala.x0, ala.y0); vx.globalCompositeOperation = 'source-over';
    let etuja = 0; for (const s of palavat) if (limittain(s.ala, a)) for (const m of s.kiilat) if (m.etu) { etuja++; piirraKiila(m, tila.spottiEtu * m.paino * pehmea(s.a)); }
    if (etuja) { vx.globalCompositeOperation = 'destination-out'; vx.drawImage(etuMaski, ala.x0, ala.y0); vx.globalCompositeOperation = 'source-over'; }
    hahmotEteen(vx, esteet.filter(k => limittain(k, a)));
    if (tila.spottiReuna > 0) for (const s of palavat) if (limittain(s.ala, a)) piirraReuna(s, esteet);
    if (huoneMaski && huoneMaski.kuva) { vx.globalCompositeOperation = 'destination-in'; vx.drawImage(huoneMaski.kuva, huoneMaski.x, huoneMaski.y); vx.globalCompositeOperation = 'source-over'; } } finally { vx.restore(); } }   // huoneMaski: ei valoa huoneen ulkopuolelle
  piirretyt = { yleinen, kohteet: nyt };
  valo.style.display = ''; tila.valoPiirrot++;
};
// Esineet, jotka voivat olla lavan edessä ruudulla. Haetaan kartan tahdissa (500 ms); niiden kuva ja paikka luetaan joka ruudulla.
const haeSpotinKalusteet = () => { maskiVanha = true; spotinKalusteet = (e.getRoomObjects(huone, 10) || []).filter(o => { if (!o || o.type === ESIRIPPU.tyyppi || o.type === LAVAN_PALIKKA) return false; const L = o.getLocation();
  return CATWALK.some(c => (L.x - 0.5 >= c.x[1] + 0.5 || L.y - 0.5 >= c.y[1] + 0.5)); }); };
// ---- Valokartta: lamppujen valo huoneen kokoisena kuvana. Kameran liike vain siirtää valmista kuvaa (kp 24.12. 22:50 raahaus nykii),
// se lasketaan uudelleen vasta kun lamput, seinät, korkeudet, zoom tai säädöt muuttuvat. Kuva kattaa kaikkien lamppujen valon, myös ikkunan
// ulkopuolelle jäävät, joten siirrolle ei tarvita marginaalia; kuvan ulkopuolella verho on tasaista pimeyttä.
// Kuva lasketaan huoneen omissa koordinaateissa (ilman kameran siirtoa) ja piirretään verholle aina kokonaisiin pikseleihin; siirron murto-osa
// hoidetaan siirtämällä verho-elementtiä. Näin kuva ei näytteisty uudelleen eikä riipu siitä, missä kamera oli laskentahetkellä.
// siirto = kameran paikka verhon pikseleinä · ruutuCss = yhden verhon pikselin koko ruudulla · valoNurkka = kuvan vasen yläkulma huoneen koordinaateissa.
let valoAvain = null, valoNurkka = { x: 0, y: 0 }, siirto = { x: 0, y: 0 }, ruutuCss = { x: 1, y: 1 };
// Värillisen lampun näkyvä valo ilmassa: hehku tuubin ympärillä (halo) ja keila kattolampusta tiskille (keilaAlas). Mitat spriten pikseleinä.
const hohtaa = (l, c) => { const m = zoomi().x / tila.resoluutio, v = l.v;
  for (const h of v.halo || []) { const p = ruudulle(l.x, l.y, l.z + v.sytty.z); if (!p) continue;
    c.save(); try { c.translate(p.x + h.dx * m, p.y); c.scale(h.w / 2 * m, h.h / 2 * m); c.fillStyle = liuku(c.createRadialGradient(0, 0, 0, 0, 0, 1), LIUKUMA, h.vari, h.voima); c.fillRect(-1, -1, 2, 2); } finally { c.restore(); } }
  const k = v.keilaAlas, a = k && ruudulle(l.x, l.y, l.z + k.z), b = k && ruudulle(l.x, l.y, l.z); if (!a || !b) return;
  c.save(); try { c.beginPath(); c.moveTo(a.x - k.ylos * m, a.y); c.lineTo(a.x + k.ylos * m, a.y); c.lineTo(b.x + k.alas * m, b.y); c.ellipse(b.x, b.y, k.alas * m, k.alas * m / 2, 0, 0, Math.PI); c.closePath();
    const g = c.createLinearGradient(0, a.y, 0, b.y + k.alas * m / 2); liuku(g, [[0, 1], [0.5, 0.5], [1, 0.12]], k.vari, k.voima); c.filter = 'blur(' + (10 * m).toFixed(2) + 'px)'; c.fillStyle = g; c.fill(); } finally { c.restore(); } };
// Jokaisen lampun sumentamaton valo on omassa kuvassaan. Kun yksi lamppu kääntyy tai siirtyy, vain sen kuva lasketaan uudelleen ja muut summataan valmiina
// (25.12.: kääntö laski kaikkien 27 lampun säteet ja kuvat uudelleen, noin 100 ms, ja peli pysähtyi siksi aikaa).
// Korkeuksista avaimessa on vain se, mikä vaikuttaa tähän lamppuun: mitkä sen kantaman ruudut estävät valon. Tuolin siirto huoneen toisessa päässä ei muuta sitä.
const lamppuKuvat = new Map();
const kantama = l => Math.max(l.v.ymparys, l.v.keila, l.v.ymparys * (tila.heijastus > 0 ? tila.heijastusSade : 0), ...(l.v.savyt || []).map(s => s.sade));
const lampunAlue = l => { const r = kantama(l), h = Math.max(tila.seinaKorkeus, tila.kupoli), q = [];
  for (const x of [l.x - r, l.x + r]) for (const y of [l.y - r, l.y + r]) for (const z of [l.z, l.z + h]) { const p = ruudulle(x, y, z); if (p) q.push(p); } return q; };
const lampunEsteet = l => { const k = kartta, r = Math.ceil(kantama(l)) + 1; let s = '';
  for (let y = Math.round(l.y) - r; y <= Math.round(l.y) + r; y++) for (let x = Math.round(l.x) - r; x <= Math.round(l.x) + r; x++) { if (x < 0 || y < 0 || x >= k.W || y >= k.H) continue; const i = y * k.W + x, z = k.pinta[i] - l.z;
    s += !k.lattiaa[i] ? 3 : z >= tila.seinaKorkeus * 4 ? 2 : z >= tila.estoKorkeus ? 1 : 0; } return s; };
const lampunKuvat = l => { const v = l.v, avain = [l.x, l.y, l.z, l.suunta, lampunEsteet(l), JSON.stringify(v), JSON.stringify(laatikot), tila.askel, tila.estoKorkeus, tila.seinaKorkeus, tila.resoluutio, tila.keilaVoima, tila.kupoli, tila.sateet, tila.heijastus, tila.heijastusSade, tila.verhoTasoitus];
  for (const p of [ruudulle(0, 0, 0), ruudulle(1, 0, 0), ruudulle(0, 0, 1)]) if (p) avain.push(p.x, p.y);
  const vanha = lamppuKuvat.get(l.id); if (vanha && samat(avain, vanha.avain)) return vanha;
  const q = lampunAlue(l), x0 = Math.floor(Math.min(...q.map(p => p.x))) - 1, y0 = Math.floor(Math.min(...q.map(p => p.y))) - 1, W = Math.max(1, Math.ceil(Math.max(...q.map(p => p.x))) + 1 - x0), H = Math.max(1, Math.ceil(Math.max(...q.map(p => p.y))) + 1 - y0);
  const kangas = vanhaKuva => { const c = vanhaKuva || document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, -x0, -y0); return [c, g]; };
  const uusi = { avain, x: x0, y: y0, w: W, h: H, valo: vanha && vanha.valo || null, savy: vanha && vanha.savy || null }, th = (l.suunta || 0) * Math.PI / 180, kesk = Math.atan2(-Math.cos(th), Math.sin(th)); let g; [uusi.valo, g] = kangas(uusi.valo);
  if (v.ymparys > 0) valaise(l, 0, Math.PI * 2, tila.sateet, v.ymparys, 1, true, undefined, true, g);
  if (v.keila > 0) { const k = v.kulma * Math.PI / 180; valaise(l, kesk - k, kesk + k, Math.round(tila.sateet / 4), v.keila, tila.keilaVoima, true, undefined, true, g); }
  // Heijastusvalo: laaja ja heikko, ei kalustevarjoja, seinät estävät.
  if (v.ymparys > 0 && tila.heijastus > 0) valaise(l, 0, Math.PI * 2, tila.sateet, v.ymparys * tila.heijastusSade, tila.heijastus, false, undefined, true, g);
  if (v.savyt) { [uusi.savy, g] = kangas(uusi.savy); for (const s of v.savyt) valaise(l, 0, Math.PI * 2, tila.sateet, s.sade, s.voima, true, s.vari, false, g); }   // sävy keskittyy pinnalle, ei puoliväliin seinää
  lamppuKuvat.set(l.id, uusi); tila.lamppuLaskut = (tila.lamppuLaskut || 0) + 1; return uusi; };
// Valmis (sumennettu ja seiniin rajattu) kuva jokaisesta lamppuryhmästä. Kun lamppu kääntyy tai siirtyy, vain sen oma alue sumennetaan uudelleen: koko huoneen
// sumennus maksoi noin 60 ms joka käännöllä (mitattu 25.12.). valotMuuttui ja varitMuuttui kertovat, mitkä kuvat viedään näytönohjaimelle.
const ryhmaKuvat = new Map(); let varitMuuttui = true, varienHuone = -1;
const uusiKuva = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); };
const laskeValot = (lahteet) => {
  const R = tila.resoluutio, pehmeys = tila.pehmeys / R;
  const reunavara = Math.ceil(3 * pehmeys);   // Gaussin sumennus (CSS blur, parametri = keskihajonta) ulottuu kolmen keskihajonnan päähän
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lahteet) for (const p of lampunAlue(l).concat(gpu && l.b ? [[-0.5, -0.5], [1.5, 1.5]].map(([a, b]) => ({ x: (l.b.x + a * l.b.width) / R, y: (l.b.y + b * l.b.height) / R })) : [])) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const kuvina = new Map(lahteet.map(l => [l, lampunKuvat(l)])); for (const id of lamppuKuvat.keys()) if (!lahteet.some(l => l.id === id)) lamppuKuvat.delete(id);
  if (x1 < x0) x0 = y0 = x1 = y1 = 0;
  // Koko pyöristetään 32 pikseliin, jotta lampun pieni siirto ei muuta sitä eikä kaikkia ryhmiä lasketa sen takia uudelleen.
  x0 = Math.floor((x0 - reunavara) / 32) * 32; y0 = Math.floor((y0 - reunavara) / 32) * 32;
  const W = Math.ceil((x1 + reunavara - x0) / 32) * 32, H = Math.ceil((y1 + reunavara - y0) / 32) * 32, kaikki = [x0, y0, x0 + W, y0 + H];
  let vanhentui = valokartta.width !== W || valokartta.height !== H || valoNurkka.x !== x0 || valoNurkka.y !== y0;
  for (const c of [valokartta, taso, varikartta]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  for (const c of [lx, kx, wx]) c.setTransform(1, 0, 0, 1, -x0, -y0);
  // Lamput ryhmiin sen mukaan, minkä seinien takana ne ovat.
  const ryhmat = new Map();
  for (const l of lahteet) { const edessa = laatikot.filter(b => takana(l, b)), k = edessa.map(b => laatikot.indexOf(b)).join();
    if (!ryhmat.has(k)) ryhmat.set(k, { edessa, lamput: [] }); ryhmat.get(k).lamput.push(l); }
  const sumu = 'blur(' + pehmeys.toFixed(1) + 'px)';
  const yhdessa = (p, q) => p ? [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])] : q, sisalle = p => [Math.max(p[0], x0), Math.max(p[1], y0), Math.min(p[2], x0 + W), Math.min(p[3], y0 + H)];
  const rajattu = (c, [ax, ay, bx, by], piirto) => { c.save(); try { c.beginPath(); c.rect(ax, ay, bx - ax, by - ay); c.clip(); c.globalCompositeOperation = 'source-over'; c.clearRect(ax, ay, bx - ax, by - ay); piirto(ax - x0, ay - y0, bx - ax, by - ay, ax, ay); } finally { c.restore(); } };
  const savySumu = 'blur(' + (tila.savyPehmeys / R).toFixed(1) + 'px)'; let uusiutui = vanhentui ? kaikki : null, savyUusiutui = vanhentui || varienHuone !== huoneVersio || tila.lamppuHohde > 0; varienHuone = huoneVersio;
  for (const k of ryhmaKuvat.keys()) if (!ryhmat.has(k)) { ryhmaKuvat.delete(k); uusiutui = kaikki; savyUusiutui = true; }
  for (const [nimi, g] of ryhmat) { const avain = [x0, y0, W, H, sumu, savySumu]; for (const q of g.edessa) for (const p of aariviiva(q)) avain.push(p.x, p.y);
    let r = ryhmaKuvat.get(nimi), osa = null; const kuvat = new Map(g.lamput.map(l => [l.id, kuvina.get(l)])), savylliset = g.lamput.filter(l => l.v.savyt), savyt = savylliset.map(l => kuvina.get(l)), sama = r && samat(avain, r.avain);
    if (!sama) { osa = kaikki; r = { valo: uusiKuva(W, H), savy: null, savyt: [] }; ryhmaKuvat.set(nimi, r); }
    else for (const id of new Set([...r.kuvat.keys(), ...kuvat.keys()])) { const p = r.kuvat.get(id), q = kuvat.get(id); if (p === q) continue; if ((p || q).savy) { osa = kaikki; break; }   // savy: lampulla on oma palava pinta, joka ulottuu kuvan ulkopuolelle
      for (const k of [p, q]) if (k) osa = yhdessa(osa, [k.x - reunavara, k.y - reunavara, k.x + k.w + reunavara, k.y + k.h + reunavara]); }
    Object.assign(r, { avain, kuvat, edessa: g.edessa, savylliset });
    if (osa) { osa = sisalle(osa); uusiutui = yhdessa(uusiutui, osa); const lahde = sisalle([osa[0] - reunavara, osa[1] - reunavara, osa[2] + reunavara, osa[3] + reunavara]);
      rajattu(kx, lahde, () => { kx.globalCompositeOperation = 'lighter'; for (const k of kuvat.values()) kx.drawImage(k.valo, k.x, k.y); });
      const c = r.valo; c.setTransform(1, 0, 0, 1, -x0, -y0); rajattu(c, osa, () => { rajaaPois(c, g.edessa, x0, y0, W, H); c.filter = sumu; c.globalCompositeOperation = 'lighter'; const [ax, ay, bx, by] = lahde; c.drawImage(taso, ax - x0, ay - y0, bx - ax, by - ay, ax, ay, bx - ax, by - ay);
        c.filter = 'none'; for (const l of g.lamput) if (l.v.sytty) { const b = syttyLaatikko(l); if (b) hehku(b, c, 'lighter'); } }); }
    if (sama && samat(savyt, r.savyt)) continue; savyUusiutui = true; r.savyt = savyt; if (!savyt.length) { r.savy = null; continue; }
    rajattu(kx, kaikki, () => { kx.globalCompositeOperation = 'lighter'; for (const k of savyt) kx.drawImage(k.savy, k.x, k.y); });
    const c = r.savy = r.savy || uusiKuva(W, H); c.setTransform(1, 0, 0, 1, -x0, -y0); rajattu(c, kaikki, () => { rajaaPois(c, g.edessa, x0, y0, W, H); c.filter = savySumu; c.globalCompositeOperation = 'lighter'; c.drawImage(taso, x0, y0); c.filter = 'none'; for (const l of savylliset) hohtaa(l, c); }); }
  if (uusiutui) rajattu(lx, uusiutui, (sx, sy, sw, sh, px, py) => { lx.globalCompositeOperation = 'lighter'; for (const r of ryhmaKuvat.values()) lx.drawImage(r.valo.canvas, sx, sy, sw, sh, px, py, sw, sh); });
  varitMuuttui = varitMuuttui || savyUusiutui; valoNurkka = { x: x0, y: y0 }; if (!savyUusiutui) return;
  wx.globalCompositeOperation = 'source-over'; wx.clearRect(x0, y0, W, H);
  for (const nimi of ryhmat.keys()) { const r = ryhmaKuvat.get(nimi); if (!r.savy) continue; wx.globalCompositeOperation = 'lighter'; wx.drawImage(r.savy.canvas, x0, y0);
    // tuubin oma kuvio pysyy terävänä: sen kohdalta sävy pois
    wx.save(); try { rajaaPois(wx, r.edessa, x0, y0, W, H); wx.globalCompositeOperation = 'destination-out'; wx.fillStyle = '#000'; for (const l of r.savylliset) if (l.v.halo) { const p = ruudulle(l.x, l.y, l.z + l.v.sytty.z), m = zoomi().x / R, S = l.v.sytty; if (p) wx.fillRect(p.x - (S.w / 2 - 2) * m, p.y - S.h / 2 * m, (S.w - 4) * m, S.h * m); } } finally { wx.restore(); } }
  // Väri vain huoneen sisällä. Reunasta jää pois kaksi verhon pikseliä: yksi pyöristykselle ja yksi venytyksen pehmennykselle.
  if (huoneMaski) { wx.globalCompositeOperation = 'destination-in'; const m = huoneenPieni(R); if (m) for (const dx of [-2, 0, 2]) for (const dy of [-2, 0, 2]) wx.drawImage(m.kuva, m.x + dx, m.y + dy); wx.globalCompositeOperation = 'source-over'; }
};
// Huoneen muoto: seinien ja lattian omat kuvat huoneen pikseleinä. null = kuvia ei ole vielä. Täysikokoinen kuva (noin 2200 x 2000) on muistissa vain 2D-polulla:
// näytönohjainpolulla se vapautetaan heti, kun se on viety (kuva = null), ja valokartan tarkkuuteen pienennetty kuva jää väreille.
let huoneMaski = null, huoneAvain = null, huoneVersio = 0;
const huoneenPieni = R => { const h = huoneMaski; if (h.pieni && h.pieni.R === R) return h.pieni; if (!h.kuva && !kokoaHuone(h)) return null; const x = Math.floor(h.x / R), y = Math.floor(h.y / R), c = document.createElement('canvas');
  c.width = Math.ceil((h.x + h.w) / R) - x; c.height = Math.ceil((h.y + h.h) / R) - y; c.getContext('2d').drawImage(h.kuva, h.x / R - x, h.y / R - y, h.w / R, h.h / R); if (gpu && vietyHuone === huoneVersio) h.kuva = null; return h.pieni = { R, x, y, kuva: c }; };
// Seinien ja lattian kuvat luetaan näytönohjaimelta vain tähän, joten niitä ei jätetä muistiin. false = jokin kuva puuttuu vielä.
const kokoaHuone = h => { const c = document.createElement('canvas'); c.width = h.w; c.height = h.h; const g = c.getContext('2d'); g.translate(-h.x, -h.y);
  for (const k of h.osat) { const kuva = spritenKuva(k.tex, 0); kuvat.delete(k.tex); if (!kuva) return false; spriteen(g, k, kuva, 0, 0); } h.kuva = c; return true; };
const vieHuone = () => { if (!huoneMaski || vietyHuone === huoneVersio) return; if (!huoneMaski.kuva && !kokoaHuone(huoneMaski)) return; vietyHuone = huoneVersio; gpu.vie('huone', huoneMaski.kuva); huoneenPieni(tila.resoluutio); huoneMaski.kuva = null; };
const paivitaHuone = () => { const o = e.getRoomObject && e.getRoomObject(huone, -1, 0); if (!o || !o.visualization) return; let osat = []; try { osat = oliolta(o, false).filter(k => k.tex && k.w > 1); } catch (x) { valoVirhe(x); }
  const avain = osat.flatMap(k => [k.tex, k.x, k.y]); if (!osat.length || samat(avain, huoneAvain)) return;
  const uusi = Object.assign({ osat, kuva: null, pieni: null }, rajat(osat.flatMap(k => [k, { x: k.x + k.w, y: k.y + k.h }]))); if (!kokoaHuone(uusi)) return;
  huoneAvain = avain; huoneMaski = uusi; huoneVersio++; valoKuva = null; };
// Pelin tausta huoneen takana on tummanharmaa, joten verhon reiät näkyisivät siinä valona. Se pidetään mustana niin kauan kuin valot ovat päällä.
let tausta = null;
const taustaMustaksi = () => { const m = rc && (rc.master || rc._master), b = m && m.children && m.children[0]; if (!b || !b.texture || b.texture !== b.texture.constructor.WHITE) return;
  if (tausta && tausta.kuva !== b) tausta = null; if (Number(b.tint) !== 0) { tausta = { kuva: b, vari: Number(b.tint) }; b.tint = 0; } };
const palautaTausta = () => { if (tausta && !tausta.kuva.destroyed && Number(tausta.kuva.tint) === 0) tausta.kuva.tint = tausta.vari; tausta = null; };
// Verho = pimeys, josta vähennetään valokartta ja valokalusteiden hehkut, päälle lavan lisähimmennys ja spotit.
// Verho on pikselin ikkunaa suurempi: se piirretään kokonaisiin pikseleihin ja siirretään murto-osan verran, eikä reunaan jää rakoa.
const koosta = h => { const W = verho.width, H = verho.height, Z = zoomi();   // kartat ovat huoneen pikseleissä: zoom vain venyttää niitä
  const nx = Math.floor(siirto.x), ny = Math.floor(siirto.y), fx = siirto.x - nx, fy = siirto.y - ny;
  Object.assign(verho.style, { width: (100 * W / (W - 1)) + '%', height: (100 * H / (H - 1)) + '%',
    transform: 'translate(' + ((fx - 1) * ruutuCss.x) + 'px,' + ((fy - 1) * ruutuCss.y) + 'px)' });
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.filter = 'none'; cx.globalCompositeOperation = 'source-over'; cx.clearRect(0, 0, W, H);
  cx.globalAlpha = tila.lavaTyhja + (1 - tila.lavaTyhja) * h; cx.fillStyle = 'rgba(0,0,0,' + tila.tummuus + ')'; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1;
  cx.globalCompositeOperation = 'destination-out'; cx.drawImage(valokartta, valoNurkka.x * Z.x + nx + 1, valoNurkka.y * Z.y + ny + 1, valokartta.width * Z.x, valokartta.height * Z.y);
  cx.setTransform(1, 0, 0, 1, 1 - fx, 1 - fy);   // tästä eteenpäin piirto nykyisen kameran koordinaateissa
  // Hehku: seinän takana olevan lampun hehku ei puhkaise seinää.
  const lampuille = piirra => { for (const l of tila.lahteet) if (l.b) { cx.save(); try { rajaaPois(cx, laatikot.filter(b => takana(l, b)), 0, 0, W, H); piirra(l.b); } finally { cx.restore(); } } };
  lampuille(hehku);
  cx.globalCompositeOperation = 'source-over';
  if (h > 0) { cx.fillStyle = 'rgba(0,0,0,' + (tila.lavaHimmennys * h).toFixed(3) + ')'; cx.fillRect(fx - 1, fy - 1, W, H); }
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.drawImage(varikartta, valoNurkka.x * Z.x + nx + 1, valoNurkka.y * Z.y + ny + 1, varikartta.width * Z.x, varikartta.height * Z.y); cx.setTransform(1, 0, 0, 1, 1 - fx, 1 - fy);
  if (tila.lamppuHohde > 0) lampuille(lampunHohde);
  for (const s of spotit.values()) if (s.a > 0) piirraSpotti(s);
  tila.spotit = spotit.size;
};
// ---- Näytönohjain (25.12.2026): verho ja kohdevalon kerros piirretään pelin omalla WebGL:llä kahteen kuvaan, jotka ovat pelin näyttämöllä heti huoneen päällä.
// Samat kaavat ja sama järjestys kuin 2D-poluilla koosta ja paivitaValo. Hahmojen ja kalusteiden kuvat ovat jo näytönohjaimella, joten niitä ei lueta takaisin,
// eikä selain vie ikkunan kokoisia kankaita näytönohjaimelle joka ruudulla. 2D-polku jää varalle: huonechat-sivun huonekuva ja pelit ilman WebGL2:ta.
// Kaikki paikat ovat huoneen pikseleinä (1 = spriten pikseli). ala = kuvan alue huoneessa.
const LAJI = { lava: 1, sade: 2, kiila: 3, pois: 4, paalle: 5, reuna: 6, peite: 7, verho: 8, palikka: 9 }, RIVIT = [YDIN, KIEKKO, HOHTO, AUKKO], LUKUJA = 28;
const KARKI = `#version 300 es
precision highp float;
layout(location=0) in vec4 aAkselit; layout(location=1) in vec4 aPaikka; layout(location=2) in vec4 aKohta; layout(location=3) in vec4 aLisa; layout(location=4) in vec4 aVari; layout(location=5) in vec4 aUv; layout(location=6) in vec4 aUv2;
uniform vec4 uAla;
out vec2 vHuone; out vec2 vP; flat out vec2 vLisa; flat out vec4 vVari; flat out vec4 vUv; flat out vec4 vUv2; flat out float vZ; flat out int vLaji;
void main() { vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vHuone = aPaikka.xy + c.x * aAkselit.xy + c.y * aAkselit.zw; vP = aKohta.xy + c.x * aKohta.zw + c.y * aLisa.xy;
  vLisa = aLisa.zw; vVari = aVari; vUv = aUv; vUv2 = aUv2; vZ = aPaikka.z; vLaji = int(aPaikka.w + 0.5);
  gl_Position = vec4((vHuone - uAla.xy) / uAla.zw * 2.0 - 1.0, 0.0, 1.0); }`;
const SIRU = `#version 300 es
precision highp float; precision highp int;
in vec2 vHuone; in vec2 vP; flat in vec2 vLisa; flat in vec4 vVari; flat in vec4 vUv; flat in vec4 vUv2; flat in float vZ; flat in int vLaji;
uniform vec4 uAla; uniform sampler2D uKuva, uLiuku, uKiila, uPoly, uValot, uVarit, uPalikat; uniform vec4 uOsat[3]; uniform vec4 uLattia; uniform vec4 uNolla; uniform vec4 uVerho; uniform vec2 uKiilanMitat;
out vec4 ulos;
vec2 lattia(float z) { vec2 d = vHuone - uNolla.xy - uNolla.zw * z; return vec2(dot(uLattia.xy, d), dot(uLattia.zw, d)); }
float osassa(int i, vec2 l) { vec2 d = vec2(abs(uLattia.x) + abs(uLattia.y), abs(uLattia.z) + abs(uLattia.w)); vec4 o = uOsat[i]; vec2 a = clamp((l - o.xy) / d + 0.5, 0.0, 1.0), b = clamp((o.zw - l) / d + 0.5, 0.0, 1.0); return a.x * a.y * b.x * b.y; }
float lavalla(vec2 l) { return min(1.0, osassa(0, l) + osassa(1, l) + osassa(2, l)); }
float takana(float bitit) { int b = int(bitit + 0.5); float s = 1.0; if (b == 0) return s; vec2 l = lattia(vZ); for (int i = 0; i < 3; i++) if (((b >> i) & 1) == 1) s *= 1.0 - osassa(i, l); return s; }
float liuku(float d, float rivi) { return texture(uLiuku, vec2((d * 255.0 + 0.5) / 256.0, (rivi + 0.5) / ${RIVIT.length}.0)).r; }
vec4 kuva(vec2 p) { if (p.x < 0.0 || p.y < 0.0 || p.x >= vUv2.z || p.y >= vUv2.w) return vec4(0.0); return texture(uKuva, vUv.xy + p.x / vUv2.z * vUv.zw + p.y / vUv2.w * vUv2.xy); }
bool palikanAlla(float t) { return t > 0.5 && dot(texelFetch(uPalikat, ivec2(floor(vHuone - uAla.xy)), 0).rg, vec2(255.0, 65280.0)) > t - 0.5; }
float peittava(vec2 p) { return step(0.998, kuva(p).a); }
void main() { float a = 0.0; ulos = vec4(0.0);
  if (vLaji == 1) { int i = int(vLisa.x + 0.5); a = vVari.a * osassa(i, vP); if (i == 0) a *= clamp((vP.y - uOsat[0].y) / (uOsat[0].w - uOsat[0].y), 0.0, 1.0); }
  else if (vLaji == 2) { float d = length(vP); if (d >= 1.0) return; a = vVari.a * liuku(d, vLisa.x); if (vLisa.y > 0.5) a *= lavalla(lattia(vZ)); }
  else if (vLaji == 3) { float L = uKiilanMitat.y, t = vP.x, q = (vP.y + L) / (2.0 * L), muoto = texture(uKiila, vec2(t / L, (q + vLisa.y) / 2.0)).a, w = vP.y / (uKiilanMitat.x + (1.0 - uKiilanMitat.x) * t), p = 0.0;
    if (abs(w) < 1.0 && t > 0.0 && t < L) p = min(1.0, vLisa.x * texture(uKiila, vec2(t / L, q / 2.0)).a * texelFetch(uPoly, ivec2(floor(vHuone - uAla.xy)), 0).r);
    a = min(1.0, vVari.a) * muoto * (1.0 - p); ulos = vec4(vVari.rgb * a + vUv.rgb * p, a + p); return; }
  else if (vLaji == 4) { if (palikanAlla(vVari.r)) return; a = kuva(vP).a; if (vLisa.x > 0.5) a = step(0.998, a); a *= vVari.a * takana(vLisa.y); }
  else if (vLaji == 5) { if (palikanAlla(vVari.r)) return; vec4 k = kuva(vP); if (vLisa.x > 0.5 && k.a >= 0.998) return; ulos = k * vVari.a * takana(vLisa.y); return; }
  else if (vLaji == 6) { if (kuva(vP).a > 0.0 || palikanAlla(vLisa.x)) return; float s = 1.0;
    ${REUNUS.map(([x, y, v]) => `s *= 1.0 - ${v.toFixed(3)} * peittava(vP - vec2(${x.toFixed(1)}, ${y.toFixed(1)}));`).join(' ')} a = vVari.a * (1.0 - s); }
  else if (vLaji == 7) a = kuva(vP).a;
  else if (vLaji == 9) { if (kuva(vP).a * vVari.a >= 0.5) ulos = vec4(vVari.rg, 0.0, 1.0); return; }
  else { vec2 koko = vec2(textureSize(uValot, 0)); float A = uVerho.x; vec4 v = vec4(0.0);
    if (vP.x >= 0.0 && vP.y >= 0.0 && vP.x <= koko.x && vP.y <= koko.y) { A *= 1.0 - texture(uValot, vP / koko).a; v = texture(uVarit, vP / koko); }
    A = uVerho.y + A * (1.0 - uVerho.y); ulos = vec4(v.rgb, v.a + A * (1.0 - v.a)); return; }
  ulos = vec4(vVari.rgb * a, a); }`;
const vari = teksti => teksti.split(',').map(n => n / 255);
let gpu = null, gpuKielto = false, gpuAika = 0, gpuEtsitty = -Infinity;
// Pelin renderöijä jonkin huoneen kuvan tekstuurista. Jos kuvia ei ole vielä, yritetään uudelleen.
const haeRenderoija = () => { for (const luokka of [100, 10, 0]) for (const o of e.getRoomObjects(huone, luokka) || []) { const vis = o && o.visualization; if (!vis || typeof vis.getSprite !== 'function') continue;
    for (let i = 0; i < (vis.totalSprites || 1); i++) { const sp = vis.getSprite(i), l = sp && sp.texture && sp.texture.source; for (const q of [].concat((l && l._events && l._events.update) || [])) if (q && q.context && q.context._renderer) return q.context._renderer; } } return null; };
const teeGpu = r => { const gl = r.gl, maski0 = rc._mask, Sprite = maski0 && maski0.constructor, Texture = maski0 && maski0.texture && maski0.texture.constructor, Lahde = Texture && Texture.EMPTY && Texture.EMPTY.source.constructor, Sailio = rc._display && rc._display.constructor;
  if (!Sprite || !Lahde || !Sailio || !r.texture || typeof r.texture.getGlSource !== 'function' || !r.renderTarget || typeof r.renderTarget.bind !== 'function' || typeof r.resetState !== 'function' || !(rc._master && rc._master.children)) throw new Error('pelin renderöijä on erilainen kuin odotettiin');
  const osa = (laji, koodi) => { const o = gl.createShader(laji); gl.shaderSource(o, koodi); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error('varjostin: ' + gl.getShaderInfoLog(o)); return o; };
  // Pelin piirtokirjasto merkitsee resetStatessa jokaisen kuvapaikan tyhjäksi, mutta näytönohjaimeen jäävät silti viimeksi sidotut kuvat.
  // Seuraava "tyhjä" kuva piirtyisi silloin mustana (hahmo varaston esikatselussa). Siksi tyhjä kuva sidotaan myös oikeasti joka paikkaan.
  const paikkoja = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), nollaa = () => { const tyhja = r.texture.getGlSource(Texture.EMPTY.source).texture; r.resetState(); for (let i = paikkoja - 1; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tyhja); } };
  const ohjelma = gl.createProgram(), a = osa(gl.VERTEX_SHADER, KARKI), b = osa(gl.FRAGMENT_SHADER, SIRU); gl.attachShader(ohjelma, a); gl.attachShader(ohjelma, b); gl.linkProgram(ohjelma); gl.deleteShader(a); gl.deleteShader(b);
  if (!gl.getProgramParameter(ohjelma, gl.LINK_STATUS)) throw new Error('ohjelma: ' + gl.getProgramInfoLog(ohjelma));
  const U = n => gl.getUniformLocation(ohjelma, n), u = Object.fromEntries(['uAla', 'uOsat', 'uLattia', 'uNolla', 'uVerho', 'uKiilanMitat'].map(n => [n, U(n)])), NIMET = ['uKuva', 'uLiuku', 'uKiila', 'uPoly', 'uValot', 'uVarit', 'uPalikat'];
  gl.useProgram(ohjelma); NIMET.forEach((n, i) => gl.uniform1i(U(n), i));
  const vao = gl.createVertexArray(), puskuri = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, puskuri); for (let i = 0; i < 7; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, LUKUJA * 4, i * 16); }
  // Jokaisen nelikulmion neljä kärkeä ovat puskurissa valmiina, joten attribuutit osoitetaan vain kerran eikä joka erälle: näytönohjaimen ajuri teki siitä suurimman osan työstä.
  const jarjestysP = gl.createBuffer(); let mahtuu = 0; const varaaJarjestys = maara => { if (maara <= mahtuu) return; mahtuu = maara; const q = new Uint32Array(maara * 6); for (let i = 0; i < maara; i++) q.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, jarjestysP); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, q, gl.STATIC_DRAW); };
  const naytteistin = suodatin => { const n = gl.createSampler(); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(n, p, suodatin); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(n, p, gl.CLAMP_TO_EDGE); return n; };
  const tarkka = naytteistin(gl.NEAREST), pehmeaN = naytteistin(gl.LINEAR), omat = { liuku: gl.createTexture(), kiila: gl.createTexture(), poly: gl.createTexture(), valot: gl.createTexture(), varit: gl.createTexture(), huone: gl.createTexture() };
  // Kangas tai taulukko (yksi tavu pikseliä kohti) omaan tekstuuriin.
  const vie = (tex, kuva, W, H) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (kuva.getContext) { const muoto = tex === omat.huone ? gl.ALPHA : gl.RGBA; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, muoto, muoto, gl.UNSIGNED_BYTE, kuva); }   // huoneesta tarvitaan vain peitto
    else { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, kuva); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); } };
  const liu = new Uint8Array(256 * RIVIT.length); RIVIT.forEach((rivi, j) => { for (let i = 0; i < 256; i++) liu[j * 256 + i] = Math.round(255 * valilla(rivi, i / 255)); }); vie(omat.liuku, liu, 256, RIVIT.length);
  for (const t of [omat.poly, omat.valot, omat.varit, omat.huone]) vie(t, new Uint8Array(1), 1, 1); nollaa();
  // Kaksi kuvaa näyttämölle ja kalusteiden maski. Peli saa kertoa niiden suodatuksen vain meille: muuten se vaihtaisi sen omaan asetukseensa.
  const kohde = () => { const lahde = new Lahde({ width: 1, height: 1, resolution: 1, scaleMode: 'linear', autoGarbageCollect: false }); lahde.nitroFixedScaleMode = true; return { lahde, tex: new Texture({ source: lahde }), kuva: null }; };
  const verhoK = kohde(), valoK = kohde(), maskiK = kohde(), etuK = kohde(), reunaK = kohde(), palikkaK = kohde(); let sailio = null, data = new Float32Array(LUKUJA * 4 * 128), n = 0, erat = [], tila2 = { ala: null, osat: null, lattia: null, nolla: null, verho: [0, 0], palikat: null };
  const SEKOITUS = { normaali: [gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA], pois: [gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA], paalle: [gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE], sisaan: [gl.ZERO, gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA] };
  // Yksi nelikulmio: kulma o, sivut a ja b (huoneen pikseleinä), p = kulman arvo ja sen muutos sivuja pitkin. Peräkkäiset samalla sekoituksella ja kuvalla menevät yhtenä piirtona.
  // raja = suorakulmio, jonka sisällä piirretään (null = koko kuva). Sen ulkopuolelle jäävät nelikulmiot jätetään pois ja kuva säilyy siellä ennallaan.
  let raja = null; const ulkona = (o, a, b) => o.x + Math.min(0, a.x) + Math.min(0, b.x) >= raja.x + raja.w || o.x + Math.max(0, a.x) + Math.max(0, b.x) <= raja.x || o.y + Math.min(0, a.y) + Math.min(0, b.y) >= raja.y + raja.h || o.y + Math.max(0, a.y) + Math.max(0, b.y) <= raja.y;
  const nelio = (sekoitus, tex, laji, o, a, b, p, pa, pb, { z = 0, x1 = 0, x2 = 0, c = [0, 0, 0, 1], uv = null, w = 1, h = 1 } = {}) => { if (raja && ulkona(o, a, b)) return; const e2 = erat[erat.length - 1]; if (!e2 || e2.sekoitus !== sekoitus || (tex && e2.tex && e2.tex !== tex)) erat.push({ sekoitus, tex, alku: n, maara: 1 }); else { e2.maara++; e2.tex = e2.tex || tex; }
    const kohta = n * LUKUJA * 4; if (kohta + LUKUJA * 4 > data.length) { const d = new Float32Array(data.length * 2); d.set(data); data = d; }
    const q = uv || [0, 0, 1, 0, 0, 1]; data.set([a.x, a.y, b.x, b.y, o.x, o.y, z, laji, p[0], p[1], pa[0], pa[1], pb[0], pb[1], x1, x2, c[0], c[1], c[2], c[3], q[0], q[1], q[2], q[3], q[4], q[5], w, h], kohta); for (let i = 1; i < 4; i++) data.copyWithin(kohta + i * LUKUJA, kohta, kohta + LUKUJA); n++; };
  // Pelin kuva k (oliolta) laatikkona, reunaa vara pikseliä joka suuntaan.
  const sprite = (sekoitus, laji, k, asetukset, vara = 0) => { const t = k.tex, v = t.uvs, kohta = k.kaannetty ? k.w + vara : -vara, W = k.w + 2 * vara, H = k.h + 2 * vara;
    nelio(sekoitus, r.texture.getGlSource(t.source).texture, laji, { x: k.x - vara, y: k.y - vara }, { x: W, y: 0 }, { x: 0, y: H }, [kohta, -vara], [k.kaannetty ? -W : W, 0], [0, H], Object.assign({ uv: [v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0, v.x3 - v.x0, v.y3 - v.y0], w: k.w, h: k.h }, asetukset)); };
  const oma = (sekoitus, tex, laji, x, y, w, h, ala) => nelio(sekoitus, tex, laji, { x: ala.x0, y: ala.y0 }, { x: ala.x1 - ala.x0, y: 0 }, { x: 0, y: ala.y1 - ala.y0 }, [ala.x0 - x, ala.y0 - y], [ala.x1 - ala.x0, 0], [0, ala.y1 - ala.y0], { w, h });
  const piirra = (k, W, H, ala) => { if (k.lahde.pixelWidth !== W || k.lahde.pixelHeight !== H) k.lahde.resize(W, H); if (raja) { gl.enable(gl.SCISSOR_TEST); gl.scissor(raja.x - ala.x0, raja.y - ala.y0, raja.w, raja.h); } r.renderTarget.bind(k.lahde, true, [0, 0, 0, 0]);
    gl.useProgram(ohjelma); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, puskuri); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * LUKUJA * 4), gl.DYNAMIC_DRAW); varaaJarjestys(data.length / LUKUJA / 4); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
    [null, omat.liuku, omat.kiila, omat.poly, omat.valot, omat.varit, tila2.palikat].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindSampler(i, i === 0 || i === 3 || i === 6 ? tarkka : pehmeaN); gl.bindTexture(gl.TEXTURE_2D, t || omat.poly); }); gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(u.uAla, ala.x0, ala.y0, W, H); gl.uniform2f(u.uKiilanMitat, KIILAN_ALKU, KIILAN_LOPPU); gl.uniform4f(u.uVerho, tila2.verho[0], tila2.verho[1], 0, 0);
    if (tila2.osat) { gl.uniform4fv(u.uOsat, tila2.osat); gl.uniform4fv(u.uLattia, tila2.lattia); gl.uniform4fv(u.uNolla, tila2.nolla); }
    for (const q of erat) { gl.blendFuncSeparate(...SEKOITUS[q.sekoitus]); if (q.tex) gl.bindTexture(gl.TEXTURE_2D, q.tex); gl.drawElements(gl.TRIANGLES, q.maara * 6, gl.UNSIGNED_INT, q.alku * 24); }
    for (let i = 0; i < 7; i++) gl.bindSampler(i, null); nollaa(); n = 0; erat = []; if (k.kuva) k.kuva.onViewUpdate(); };   // onViewUpdate: peli piirtää näyttämön vain, kun jokin siinä muuttui
  const kiinnita = () => { const isanta = rc._master; if (sailio && !sailio.destroyed && sailio.parent === isanta && !verhoK.kuva.destroyed) return;
    if (sailio && !sailio.destroyed) sailio.destroy({ children: true }); sailio = new Sailio(); sailio.label = 'valot1161'; for (const k of [verhoK, valoK]) sailio.addChild(k.kuva = new Sprite(k.tex)); isanta.addChildAt(sailio, isanta.children.indexOf(rc._display) + 1); return true; };
  const palautui = () => { gpu = null; gpuKielto = false; palaa2D(); };   // näytönohjain palautui katkon jälkeen: kaikki luodaan uudelleen
  gl.canvas.addEventListener('webglcontextrestored', palautui);
  return { r, verhoK, valoK, maskiK, etuK, reunaK, palikkaK, omat, nelio, sprite, oma, piirra, kiinnita, rajaa: q => { raja = q; if (!q) gl.disable(gl.SCISSOR_TEST); }, vie: (nimi, ...q) => { vie(omat[nimi], ...q); nollaa(); }, tilat: tila2, nayta: p => { if (sailio && !sailio.destroyed) sailio.visible = p; },
    pois: () => { gl.canvas.removeEventListener('webglcontextrestored', palautui); if (sailio && !sailio.destroyed) sailio.destroy({ children: true }); for (const k of [verhoK, valoK, maskiK, etuK, reunaK, palikkaK]) k.tex.destroy(true);
      if (!gl.isContextLost()) { for (const t of Object.values(omat)) gl.deleteTexture(t); gl.deleteProgram(ohjelma); gl.deleteBuffer(puskuri); gl.deleteBuffer(jarjestysP); gl.deleteVertexArray(vao); gl.deleteSampler(tarkka); gl.deleteSampler(pehmeaN); nollaa(); } } }; };
// 2D-polun kankaat ovat ikkunan ja lavan kokoisia. Ne vapautetaan, kun näytönohjain on piirtänyt ensimmäisen ruudun. palaa2D: 2D-polku mitoittaa ja piirtää kaiken uudestaan.
const vapauta2D = () => { for (const c of [verho, valo, maski, etuMaski, palikatonKuva, kerta]) c.width = c.height = 0; };
const palaa2D = () => { viimeAvain = valoAvain = valoKuva = piirretyt = maskiAvain = null; maskiVanha = true; huoneTarkistus = -1; if (huoneMaski && !huoneMaski.kuva) huoneAvain = null; };
const gpuPois = () => { const g = gpu; gpu = null; if (g) try { g.pois(); } catch (x) { valoVirhe(x); } };

// Huoneen kalusteiden tila yhtenä lukuna: siirto, kääntö, tila, lisäys ja poisto näkyvät samassa ruudussa, eikä koko huonetta tarvitse käydä tarkasti läpi joka ruudulla.
let kalusteLeima = null, kalusteMuutos = -Infinity, lamppuKalusteet = [], maskinLeima = null, verhoAvain = null, valoAvain2 = null, kartanAvain = null, vietyHuone = -1, polyAvain = null, vietyKiila = null, lattiaAvain = null, lattianOsat = null;
const nollaaGpu = () => { kalusteKuvat.clear(); palikkaAvain = kalusteLeima = maskinLeima = verhoAvain = valoAvain2 = kartanAvain = polyAvain = vietyKiila = lattiaAvain = null; vietyHuone = -1; maskiAvain = null; };
// Lampun rajauslaatikko huoneen pikseleinä (sama kuin getRoomObjectBoundingRectangle ilman kameraa ja zoomia).
const lampunLaatikko = o => { const vis = o.visualization, p = geo.getScreenPoint(o.getLocation()); if (!p || !vis || typeof vis.getBoundingRectangle !== 'function') return null; const b = vis.getBoundingRectangle(); return b && { x: Math.round(p.x) + b.x, y: Math.round(p.y) + b.y, width: b.width, height: b.height }; };
const gpuLampuista = () => { const out = []; let odottaa = false; for (const o of lamppuKalusteet) { if (!(o.getState(0) > 0) || piilotettu(o)) continue; if (!lamppuValmis(o)) { odottaa = true; continue; } const L = o.getLocation(), v = tila.valot[o.type]; if (L && v) out.push({ id: o.id, tyyppi: o.type, x: L.x, y: L.y, z: L.z, suunta: o.getDirection().x, v, b: v.sytty ? null : lampunLaatikko(o) }); } odotus = !huoneValmis || odottaa; return out; };
const yhdistetty = document.createElement('canvas'), yx = yhdistetty.getContext('2d');   // valokartta ja lamppujen omat hehkut samassa kuvassa

const gpuKuva = () => { const t = performance.now(), dt = gpuAika ? Math.max(0, t - gpuAika) : 0; gpuAika = t; geo = e.getRoomInstanceGeometry(huone, kangasId()); if (!geo) { gpu.nayta(false); tila.lahteet = []; palautaTausta(); return; }
  kerroin = { x: 1, y: 1 }; if (gpu.kiinnita()) { nollaaGpu(); nollaaValmius(); }
  const kalusteet = e.getRoomObjects(huone, 10) || []; let summa = 0, tunnus = 0; for (const o of kalusteet) if (o) { summa += o.updateCounter || 0; tunnus += o.id; }
  const leima = [kalusteet.length, summa, tunnus], muuttui = !samat(leima, kalusteLeima), vuoro = t - kartanAika > 500; if (muuttui) { kalusteLeima = leima; kalusteMuutos = t; odotus = true; }
  if (!huoneValmis) { huoneValmis = lattiaValmis(); tila.valmis = huoneValmis; }
  if (!huoneValmis) { gpu.nayta(false); tila.lahteet = []; palautaTausta(); return; }
  taustaMustaksi();
  // Korkeuskartta tulee palvelimelta omana viestinään kalusteen siirron ympärillä, joten sitä luetaan joka ruudulla siirron jälkeen (sama 500 ms kuin tarkistusväli).
  if (!kartta || muuttui || vuoro || t - kalusteMuutos < 500) { const k = rakennaKartta(); if (!k || !kartta || k.W !== kartta.W || !samat(k.pinta, kartta.pinta) || !samat(k.lattiaa, kartta.lattiaa)) kartanVersio++; kartta = k; }
  if (muuttui || vuoro || !huoneMaski) { kartanAika = t; himmennaKeilat(); haeSpotinKalusteet(); laatikot = seinat(); lamppuKalusteet = kalusteet.filter(o => o && o.id >= 0 && Object.prototype.hasOwnProperty.call(tila.valot, o.type)); paivitaHuone(); }
  if (!kartta) { gpu.nayta(false); return; }
  vieHuone(); gpu.nayta(true); if (kerros.isConnected) { kerros.remove(); vapauta2D(); } liikutaSpotit(t);
  const { r } = gpu, D = rc._display, S = D.scale.x, leveys = rc._width || nk.width / nk.scale, korkeus = rc._height || nk.height / nk.scale, puoli = [Math.trunc(leveys / 2), Math.trunc(korkeus / 2)], R = tila.resoluutio;
  // Huoneen piste -> kuvan pikseli: pelin oma kerros on siirretty D.x, D.y ja skaalattu S.
  const nolla = geo.getScreenPoint({ x: 0, y: 0, z: 0 }), gx = geo.getScreenPoint(X), gy = geo.getScreenPoint(Y), gz = geo.getScreenPoint(Z);
  const lahteet = gpuLampuista(), kuvaus = [nolla.x, nolla.y, gx.x, gx.y, gy.x, gy.y, gz.x, gz.y]; tila.lahteet = lahteet;
  const seinaArvot = laatikot.flatMap(b => [b.poikki, ...b.x, ...b.y, ...b.z]), uusi = [kartanVersio, tila.askel, tila.estoKorkeus, tila.seinaKorkeus, ...seinaArvot]; if (!samat(uusi, muistiAvain)) { muistiAvain = uusi; muisti.clear(); }
  const valot = uusi.concat(R, huoneVersio, tila.pehmeys, tila.keilaVoima, tila.kupoli, tila.sateet, tila.heijastus, tila.heijastusSade, tila.verhoTasoitus, tila.savyPehmeys, tila.lamppuHohde, tila.lamppuVari, kuvaus);
  for (const l of lahteet) { valot.push(l.id, l.x, l.y, l.z, l.suunta, l.v.ymparys, l.v.keila, l.v.kulma); if (l.b) valot.push(l.b.x, l.b.y, l.b.width, l.b.height); }
  if (!samat(valot, kartanAvain)) { kameraton = true; try { laskeValot(lahteet); const W = valokartta.width, H = valokartta.height; if (yhdistetty.width !== W || yhdistetty.height !== H) { yhdistetty.width = W; yhdistetty.height = H; }
      yx.setTransform(1, 0, 0, 1, 0, 0); yx.globalCompositeOperation = 'source-over'; yx.clearRect(0, 0, W, H); yx.drawImage(valokartta, 0, 0); yx.setTransform(1, 0, 0, 1, -valoNurkka.x, -valoNurkka.y);
      for (const l of lahteet) if (l.b) { yx.save(); try { rajaaPois(yx, laatikot.filter(b => takana(l, b)), valoNurkka.x, valoNurkka.y, W, H); hehku(l.b, yx, 'source-over'); } finally { yx.restore(); } }
      if (tila.lamppuHohde > 0) for (const l of lahteet) if (l.b) { wx.save(); try { rajaaPois(wx, laatikot.filter(b => takana(l, b)), valoNurkka.x, valoNurkka.y, W, H); lampunHohde(l.b, wx); } finally { wx.restore(); } }
    } finally { kameraton = false; } gpu.vie('valot', yhdistetty); if (varitMuuttui || !kartanAvain) gpu.vie('varit', varikartta); varitMuuttui = false; kartanAvain = valot; valoAvain = null; verhoAvain = null; tila.piirrot++; }

  // Verho: kartta venyy zoomin mukaan. Kuva on pikselin ikkunaa suurempi ja siirtyy murto-osan, joten kartta osuu aina samoihin pikseleihin eikä väreile kameran liikkuessa.
  const h = pehmea(lava), W = Math.max(1, Math.ceil(leveys / R)) + 1, H = Math.max(1, Math.ceil(korkeus / R)) + 1, sx = (D.x + puoli[0] * S) / R, sy = (D.y + puoli[1] * S) / R, nx = Math.floor(sx), ny = Math.floor(sy), spotteja = [...spotit.values()].filter(s => s.a > 0);
  const vAvain = [W, H, nx, ny, S, h, tila.tummuus, tila.lavaTyhja, tila.lavaHimmennys, tila.spottiSade, tila.spottiVoima]; for (const s of spotteja) vAvain.push(s.x, s.y, s.z, s.a);
  if (!samat(vAvain, verhoAvain)) { verhoAvain = vAvain; gpu.tilat.verho = [tila.tummuus * (tila.lavaTyhja + (1 - tila.lavaTyhja) * h), tila.lavaHimmennys * h];
    gpu.nelio('normaali', null, LAJI.verho, { x: 0, y: 0 }, { x: W, y: 0 }, { x: 0, y: H }, [(-nx - 1) / S - valoNurkka.x, (-ny - 1) / S - valoNurkka.y], [W / S, 0], [0, H / S]);
    const m = S / R; for (const s of spotteja) { const q = tila.spottiSade, lattia = geo.getScreenPoint(s), runko = geo.getScreenPoint({ x: s.x, y: s.y, z: s.z + 1.3 }), reuna = geo.getScreenPoint({ x: s.x + q * Math.SQRT1_2, y: s.y - q * Math.SQRT1_2, z: s.z }), rx = Math.abs(reuna.x - lattia.x), a = tila.spottiVoima * pehmea(s.a);
      for (const [p, x, y] of [[lattia, rx, rx / 2], [runko, rx * 0.7, rx * 0.9]]) gpu.nelio('pois', null, LAJI.sade, { x: (p.x - x) * m + nx + 1, y: (p.y - y) * m + ny + 1 }, { x: 2 * x * m, y: 0 }, { x: 0, y: 2 * y * m }, [-1, -1], [2, 0], [0, 2], { c: [0, 0, 0, a] }); }
    gpu.piirra(gpu.verhoK, W, H, { x0: 0, y0: 0 }); tila.spotit = spotit.size; }
  gpu.verhoK.kuva.position.set((sx - nx - 1) * R, (sy - ny - 1) * R); gpu.verhoK.kuva.scale.set(R);
  gpuValo(dt, kuvaus, puoli, S, D, spotteja); };

// Palikoiden järjestysnumerot omaan kuvaansa (punainen = numero 0-255, vihreä = täydet 256). Piirretään vain, kun palikat muuttuvat. Palauttaa version.
let palikkaAvain = null, palikkaVersio = 0;
const viePalikat = (kuvat, ala, W, H) => { const avain = [ala.x0, ala.y0, W, H]; for (const p of kuvat) avain.push(p.tex, p.x, p.y, p.alfa, p.kaannetty); if (samat(avain, palikkaAvain)) return palikkaVersio;
  palikkaAvain = avain; gpu.tilat.palikat = null;   // omaa kohdettaan ei saa lukea piirron aikana
  kuvat.forEach((p, i) => { if (p.tex && p.tex.uvs) gpu.sprite('normaali', LAJI.palikka, p, { c: [(i + 1) % 256 / 255, Math.floor((i + 1) / 256) / 255, 0, p.alfa] }); }); gpu.piirra(gpu.palikkaK, W, H, ala); gpu.tilat.palikat = gpu.r.texture.getGlSource(gpu.palikkaK.lahde).texture; return ++palikkaVersio; };

// Kokonaisina pikseleinä suorakulmio kaikkien alueiden ympärille, enintään kuvan ala.
const yhdessa = (alat, ala) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const a of alat) { x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, a.x + a.w); y1 = Math.max(y1, a.y + a.h); }
  x0 = Math.max(ala.x0, Math.floor(x0)); y0 = Math.max(ala.y0, Math.floor(y0)); return { x: x0, y: y0, w: Math.max(0, Math.min(ala.x1, Math.ceil(x1)) - x0), h: Math.max(0, Math.min(ala.y1, Math.ceil(y1)) - y0) }; };
// Kohdevalon kerros: samat vaiheet kuin paivitaValo, mutta kaikki leikkaukset tehdään näytönohjaimella olevista kuvista.
const gpuValo = (dt, kuvaus, puoli, S, D, palavat) => { const K = gpu.valoK, varjo = tila.lavaVarjo * pehmea(lava); if (!palavat.length && !(varjo > 0)) { K.kuva.visible = false; valoAvain2 = null; return; }
  let kiinni = false; esirippu = null; for (const o of e.getRoomObjects(huone, 10) || []) if (o && o.type === ESIRIPPU.tyyppi) { esirippu = o.getLocation(); kiinni = o.getState(0) !== 1; }
  esirippuKiinni = Math.max(0, Math.min(1, esirippuKiinni + (kiinni ? dt : -dt) / tila.spottiHaivytys));
  const lAvain = kuvaus.slice(); for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') lAvain.push(l.x, l.y, l.z);
  if (!samat(lAvain, lattiaAvain)) { lattiaAvain = lAvain; kalusteKuvat.clear(); const q = []; for (const c of CATWALK) for (const x of c.x) for (const y of c.y) for (const z of [0, 4]) for (const d of [-0.5, 0.5]) q.push(geo.getScreenPoint({ x: x + d, y: y + d, z }), geo.getScreenPoint({ x: x + d, y: y - d, z }));
    for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') for (const d of [-0.5, 0.5]) q.push(geo.getScreenPoint({ x: l.x + d, y: l.y - d, z: l.z + LINSSI.z }));
    const xs = q.map(v => v.x), ys = q.map(v => v.y), osat = lavanOsat(), [ox, oy, xx, xy, yx2, yy, zx, zy] = kuvaus, a = xx - ox, b = xy - oy, c = yx2 - ox, d = yy - oy, det = a * d - b * c;
    lattianOsat = { osat, ala: { x0: Math.floor(Math.min(...xs)), y0: Math.floor(Math.min(...ys)), x1: Math.ceil(Math.max(...xs)), y1: Math.ceil(Math.max(...ys)) } };
    Object.assign(gpu.tilat, { osat: new Float32Array(osat.flatMap(o => [o.x0, o.y0, o.x1, o.y1])), lattia: new Float32Array([d / det, -c / det, -b / det, a / det]), nolla: new Float32Array([ox, oy, zx - ox, zy - oy]) }); }
  const { osat, ala } = lattianOsat, W = ala.x1 - ala.x0, H = ala.y1 - ala.y0, r = tila.spottiSade;
  K.kuva.visible = true; K.kuva.position.set(D.x + (ala.x0 + puoli[0]) * S, D.y + (ala.y0 + puoli[1]) * S); K.kuva.scale.set(S);
  // Kalusteet valon edessä: maski piirretään uudelleen vain, kun jokin niistä muuttui.
  let leima = 0; for (const o of spotinKalusteet) leima += (o.updateCounter || 0) + ((o.visualization && o.visualization.updateSpriteCounter) || 0);
  if (maskiVanha || leima !== maskinLeima || !maskiAvain || !samat(maskiAvain.slice(0, 4), [ala.x0, ala.y0, ala.x1, ala.y1])) { maskinLeima = leima; const ennen = maskiVersio, vanha = maskiAvain && samat(maskiAvain.slice(0, 4), [ala.x0, ala.y0, ala.x1, ala.y1]); if (!vanha) maskiMuutokset = []; paivitaMaski(ala, osat);
    if (maskiVersio !== ennen) { const alat = maskiMuutokset; maskiMuutokset = []; if (vanha) gpu.rajaa(yhdessa(alat, ala)); try { for (const k of maskiLista) if (k.tex) { k.bitit = osat.reduce((b, o, i) => b + (k.takana.includes(o.poly) ? 1 << i : 0), 0); gpu.sprite('normaali', LAJI.pois, k, { z: LAVAN_PINTA, x2: k.bitit, c: [0, 0, 0, k.alfa] }); } gpu.piirra(gpu.maskiK, W, H, ala);
      // Etukiilan maski kuten paivitaMaski: tuoli pöydän edessä kumoaa pöydän leikkauksen.
      if (maskiLista.some(k => k.edessa)) for (const k of maskiLista.slice().sort((a, b) => a.L.x + a.L.y - b.L.x - b.L.y)) if (k.tex) gpu.sprite(k.edessa ? 'normaali' : 'pois', LAJI.pois, k, { z: LAVAN_PINTA, x2: k.bitit, c: [0, 0, 0, k.alfa] });
      gpu.piirra(gpu.etuK, W, H, ala); } finally { gpu.rajaa(null); } } }
  const avain = [ala.x0, ala.y0, W, H, esirippuKiinni, varjo, maskiVersio, huoneVersio, r, tila.spottiVari, tila.spottiHohde, tila.spottiHohto, tila.spottiKiila, tila.spottiEtu, tila.spottiEtuVari, tila.spottiPoly, tila.spottiKiilto, tila.spottiVerho, tila.spottiVerhoVari, tila.spottiReuna, ...lAvain];
  for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') avain.push(l.suunta); for (const s of palavat) avain.push(s.id, s.x, s.y, s.z, s.a);
  const palikat = lavanPalikat(), hahmot = []; avain.push(viePalikat(palikat.kuvat, ala, W, H)); for (const o of e.getRoomObjects(huone, 100) || []) { const L = o && o.getLocation(); if (!L || (kiinni && L.y < esirippu.y + ESIRIPPU.y)) continue;
    for (const k of oliolta(o, true)) { if (!k.tex || !k.tex.uvs || k.x > ala.x1 || k.y > ala.y1 || k.x + k.w < ala.x0 || k.y + k.h < ala.y0) continue; const sp = o.visualization.getSprite(0);
      k.bitit = osat.reduce((b, q, i) => b + (piilossa(q, L) && osuu(q, k) ? 1 << i : 0), 0); k.L = L; k.id = o.id; k.hahmo = true; k.raja = palikat.raja(sp); hahmot.push(k); avain.push(k.tex, sp && sp.updateCounter, k.x, k.y, k.alfa, k.kaannetty, k.bitit, k.raja); } }
  if (samat(avain, valoAvain2)) return; valoAvain2 = avain;
  const kVari = tila.spottiVari + '/' + tila.spottiEtuVari; if (vietyKiila !== kVari) { vietyKiila = kVari; const a = haeKiila(false), b = haeKiila(true), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = a.width; c.height = a.height * 2; g.drawImage(a, 0, 0); g.drawImage(b, 0, a.height); gpu.vie('kiila', c); }
  const pAvain = [ala.x0, ala.y0, W, H].join(); if (polyAvain !== pAvain) { polyAvain = pAvain; const V = 11, d = new Uint8Array(W * H);   // V = hiukkasväli pikseleinä, sama kuin piirraKiila
    for (let j = Math.floor(ala.y0 / V); j * V < ala.y1; j++) for (let i = Math.floor(ala.x0 / V); i * V < ala.x1; i++) { const x = Math.floor((i + arvo(i, j, 1)) * V) - ala.x0, y = Math.floor((j + arvo(i, j, 2)) * V) - ala.y0; if (x >= 0 && y >= 0 && x < W && y < H) d[y * W + x] = Math.round(255 * Math.pow(arvo(i, j, 3), 3)); }
    gpu.vie('poly', d, W, H); }
  const ax = { x: kuvaus[2] - kuvaus[0], y: kuvaus[3] - kuvaus[1] }, ay = { x: kuvaus[4] - kuvaus[0], y: kuvaus[5] - kuvaus[1] }, az = { x: kuvaus[6] - kuvaus[0], y: kuvaus[7] - kuvaus[1] }, sivu = (v, n) => ({ x: v.x * n, y: v.y * n }), summaa = (p, u, a, w, b) => ({ x: p.x + u.x * a + w.x * b, y: p.y + u.y * a + w.y * b }), valkea = vari(tila.spottiVari);
  // Taso huoneessa kuten tasolle(): säteen q neliö pisteen o ympärillä.
  const kiekko = (sekoitus, o, u, w, q, rivi, c, lisa) => gpu.nelio(sekoitus, null, LAJI.sade, summaa(o, u, -q, w, -q), sivu(u, 2 * q), sivu(w, 2 * q), [-1, -1], [2, 0], [0, 2], Object.assign({ x1: rivi, c }, lisa));
  const kiila = ({ A, ux, uy, pituus, leveys, etu }, v, savy) => { const pit = { x: ux * pituus, y: uy * pituus }, lev = { x: -uy * leveys, y: ux * leveys };
      gpu.nelio('normaali', null, LAJI.kiila, summaa(A, lev, -KIILAN_LOPPU, pit, 0), sivu(pit, KIILAN_LOPPU), sivu(lev, 2 * KIILAN_LOPPU), [0, -KIILAN_LOPPU], [KIILAN_LOPPU, 0], [0, 2 * KIILAN_LOPPU], { x1: tila.spottiPoly * v / (tila.spottiKiila || 1), x2: etu ? 1 : 0, c: [...savy, v], uv: [...valkea, 0, 0, 0] }); };
  // Valoreunukset omaan kuvaansa takimmaisesta etummaiseen: edempänä olevat hahmot ja kalusteet leikkaavat reunuksen, mutta eivät muuta valoa.
  const reunat = new Map(tila.spottiReuna > 0 ? palavat.map(s => [s.id, s]) : []);
  if (reunat.size) { const omat = hahmot.filter(q => reunat.has(q.id) && q.alfa === 1), lahella = k => omat.some(q => k.id !== q.id && k.L.x + k.L.y > q.L.x + q.L.y && limittain({ x: q.x - 3, y: q.y - 3, w: q.w + 6, h: q.h + 6 }, k));
    for (const k of hahmot.concat(maskiLista.filter(k => k.tex)).sort((a, b) => a.L.x + a.L.y - b.L.x - b.L.y)) { if (lahella(k)) gpu.sprite('pois', LAJI.pois, k, { z: LAVAN_PINTA, x2: k.bitit, c: [0, 0, 0, k.alfa] });
      if (omat.includes(k)) gpu.sprite('normaali', LAJI.reuna, k, { c: [...valkea, tila.spottiReuna * pehmea(reunat.get(k.id).a)], x1: k.raja }, 3); }
    gpu.piirra(gpu.reunaK, W, H, ala); }
  if (varjo > 0) { for (const [i, o] of osat.entries()) { const v = 0.1, p = geo.getScreenPoint({ x: o.x0 - v, y: o.y0 - v, z: LAVAN_PINTA }), l = o.x1 - o.x0 + 2 * v, k = o.y1 - o.y0 + 2 * v; gpu.nelio('normaali', null, LAJI.lava, p, sivu(ax, l), sivu(ay, k), [o.x0 - v, o.y0 - v], [l, 0], [0, k], { x1: i, c: [0, 0, 0, varjo] }); }
    for (const s of palavat) kiekko('pois', geo.getScreenPoint({ x: s.x, y: s.y, z: LAVAN_PINTA }), ax, ay, r * 1.5, 3, [0, 0, 0, pehmea(s.a)]); }
  for (const s of palavat) { const a = pehmea(s.a), P = s.D = geo.getScreenPoint(s), E = geo.getScreenPoint({ x: s.x + r * Math.SQRT1_2, y: s.y - r * Math.SQRT1_2, z: s.z }), rx = s.rx = Math.abs(E.x - P.x), ry = s.ry = rx / 2, yv = esirippu ? esirippu.y + ESIRIPPU.y : 0;
    s.verholla = esirippu && esirippuKiinni > 0 && s.y > yv ? pehmea(1 - (s.y - yv) / 2.2) * pehmea(esirippuKiinni) : 0;
    if (s.verholla > 0) { const sv = r * 1.7, z = s.z + 1.35, C = geo.getScreenPoint({ x: s.x, y: yv, z }), x0 = Math.max(-sv, esirippu.x + ESIRIPPU.x[0] - s.x), x1 = Math.min(sv, esirippu.x + ESIRIPPU.x[1] - s.x), z0 = Math.max(-sv, esirippu.z + ESIRIPPU.z[0] - z), z1 = Math.min(sv, esirippu.z + ESIRIPPU.z[1] - z);
      if (x1 > x0 && z1 > z0) gpu.nelio('normaali', null, LAJI.sade, summaa(C, ax, x0, az, z0), sivu(ax, x1 - x0), sivu(az, z1 - z0), [x0 / sv, z0 / sv], [(x1 - x0) / sv, 0], [0, (z1 - z0) / sv], { x1: 0, c: [...vari(tila.spottiVerhoVari), tila.spottiVerho * a * s.verholla] }); }
    kiekko('normaali', P, ax, ay, r * HOHDON_SADE, 2, [...valkea, tila.spottiHohto * a], { z: s.z, x2: 1 }); kiekko('normaali', P, ax, ay, r, 1, [...valkea, tila.spottiHohde * a], { z: s.z, x2: 1 });
    if (tila.spottiKiilto > 0) gpu.nelio('normaali', null, LAJI.sade, { x: P.x - rx * KIILTO.leveys, y: P.y + ry * (KIILTO.alas - KIILTO.korkeus) }, { x: rx * KIILTO.leveys * 2, y: 0 }, { x: 0, y: ry * KIILTO.korkeus * 2 }, [-1, -1], [2, 0], [0, 2], { x1: 2, x2: 1, z: s.z, c: [1, 1, 1, tila.spottiKiilto * a] });
    s.kiilat = tila.spottiKiila > 0 ? heittimet(s).map(h => spotinKiila(s, h)).filter(m => m.poly) : [];
    for (const m of s.kiilat) if (!m.etu) kiila(m, tila.spottiKiila * m.paino * a, valkea); }
  gpu.oma('pois', gpu.r.texture.getGlSource(gpu.maskiK.lahde).texture, LAJI.peite, ala.x0, ala.y0, W, H, ala);
  // Etukiilat kulkevat katsojan ja lavan välissä, joten kalusteiden maski ei leikkaa niitä, vain niiden oma maski.
  let etuja = 0; for (const s of palavat) for (const m of s.kiilat) if (m.etu) { etuja++; kiila(m, tila.spottiEtu * m.paino * pehmea(s.a), vari(tila.spottiEtuVari)); }
  if (etuja) gpu.oma('pois', gpu.r.texture.getGlSource(gpu.etuK.lahde).texture, LAJI.peite, ala.x0, ala.y0, W, H, ala);
  // Hahmo ei leikkaa valoa kohdasta, jossa sen edessä on lavan palikka (raja). Jokainen hahmo leikataan aina samalla tavalla, ettei valo välkähdä, kun palikka osuu yhteen niistä.
  for (const k of hahmot.sort((a, b) => a.L.x + a.L.y - b.L.x - b.L.y)) { const q = { z: LAVAN_PINTA, x2: k.bitit, c: [k.raja, 0, 0, k.alfa] };
    if (k.alfa < 1) gpu.sprite('paalle', LAJI.paalle, k, q); else { gpu.sprite('pois', LAJI.pois, k, { ...q, x1: 1 }); gpu.sprite('paalle', LAJI.paalle, k, { ...q, x1: 1 }); } }
  if (reunat.size) gpu.oma('normaali', gpu.r.texture.getGlSource(gpu.reunaK.lahde).texture, LAJI.paalle, ala.x0, ala.y0, W, H, ala);
  if (huoneMaski) gpu.oma('sisaan', gpu.omat.huone, LAJI.peite, huoneMaski.x, huoneMaski.y, huoneMaski.w, huoneMaski.h, ala);   // ei valoa huoneen ulkopuolelle
  gpu.piirra(K, W, H, ala); tila.valoPiirrot++; };

// true = näytönohjain piirsi tämän ruudun. Virheen jälkeen valot jatkuvat 2D-polulla eikä näytönohjainta yritetä uudelleen.
const gpuVuoro = () => { try { if (gpu.r.gl.isContextLost()) return true; gpuKuva(); return true; } catch (x) { valoVirhe(x); gpuKielto = true; gpuPois(); palaa2D(); tila.piirto = '2D'; return false; } };
// Oma tahti: ottaa näytönohjaimen käyttöön, kun pelin renderöijä löytyy, ja huomaa huoneen tai kanvaksen vaihdon. Piirto itse tapahtuu pelin render-kutsun perässä.
const gpuTahti = () => { if (gpuKielto || !paalla || Number(e.activeRoomId) !== huone) { if (huoneValmis || !odotus) nollaaValmius(); palautaTausta(); if (gpu) gpu.nayta(false); return false; }
  const kanvas2 = e.getRoomInstanceRenderingCanvas(huone, kangasId()); if (!kanvas2) return false; let luotu = false;
  if (!gpu) { const nyt = performance.now(); if (nyt - gpuEtsitty < 500) return false; gpuEtsitty = nyt; let r = null; try { r = haeRenderoija(); } catch (x) { return false; } if (!r) return false;   // 2D-polku lukee samat oliot ja kirjaa virheen
      // 500 ms: sama tarkistusväli kuin kartalla
    if (!r.gl || typeof r.gl.createVertexArray !== 'function' || typeof kanvas2.render !== 'function') { gpuKielto = true; tila.piirto = '2D'; return false; }
    rc = kanvas2; try { gpu = teeGpu(r); nollaaGpu(); tila.piirto = 'näytönohjain'; } catch (x) { gpuKielto = true; tila.piirto = '2D'; valoVirhe(x); return false; }
    luotu = true; }
  if (!tahti || tahti.kohde !== kanvas2) { rc = kanvas2; kytkeTahti(); }
  // Ensimmäinen kuva heti eikä vasta pelin seuraavassa piirrossa: muuten huone näkyy välissä ilman pimeyttä, kun skripti vaihtuu (mitattu 25.12.: kuvan kirkkaus 38 -> 62 -> 46).
  // Koukku piirtää valot pelin render-kutsun perässä, ja näyttämö piirretään samassa kutsussa. Valokeilat himmenevät ensin, jotta ne ehtivät samaan kuvaan.
  if (luotu) try { himmennaKeilat(); kanvas2.render(-1, true); const r = gpu && gpu.r; if (r && r.lastObjectRendered) r.render(r.lastObjectRendered); } catch (x) { valoVirhe(x); }
  return true; };
// Valo piirretään heti pelin huonekanvaksen oman piirron perään, jolloin se näkyy samassa ruudussa kuin hahmo. Omassa rAF:ssa se jäi ruudun jälkeen
// (mitattu 25.12.: hahmo oli liikkunut enintään 7 px). Jos kanvaksella ei ole render-funktiota, valo piirretään skriptin omassa tahdissa.
let tahti = null, tahdinAika = 0, koukkuAjoi = false, viimeRuutu = '';
const valonVuoro = dt => { try { paivitaValo(dt); } catch (x) { valoKuva = null; valo.style.display = 'none'; valoVirhe(x); } };   // valon virhe ei sammuta huoneen muita valoja
const puraTahti = () => { if (!tahti) return; const { kohde, koukku, alkup, oma } = tahti; tahti = null; if (kohde.render === koukku) { if (oma) kohde.render = alkup; else delete kohde.render; } };
const kytkeTahti = () => { if (tahti && tahti.kohde === rc) return; puraTahti(); if (!rc || typeof rc.render !== 'function') return;
  const kohde = rc, alkup = rc.render, t = { kohde, alkup, oma: Object.prototype.hasOwnProperty.call(rc, 'render') };
  t.koukku = kohde.render = function (...a) { const tulos = alkup.apply(this, a);
    try { if (gpu && tahti === t && aktiivinen && paalla && Number(e.activeRoomId) === huone) { rc = kohde; nk = nakyma(); koukkuAjoi = true; if (gpuVuoro()) return tulos; } } catch (x) { valoVirhe(x); }
    try { if (tahti === t && aktiivinen && paalla && Number(e.activeRoomId) === huone) { rc = kohde; nk = nakyma(); kuva(); koukkuAjoi = true; } } catch (x) { valoVirhe(x); }
    try { if (tahti === t && aktiivinen && paalla && !virheessa && Number(e.activeRoomId) === huone) { const nyt = performance.now(); valonVuoro(tahdinAika ? nyt - tahdinAika : 0); tahdinAika = nyt; } } catch (x) { valoVirhe(x); }   // pelin piirto jatkuu aina
    return tulos; };
  tahti = t; };
// Joka ruudulla: hahmojen elävä sijainti (myös askelten välissä) ja pehmeä syttyminen/sammuminen.
const liikutaSpotit = t => { const dt = spottiAika ? Math.max(0, t - spottiAika) : 0; spottiAika = t;
  const paalla = new Set();
  for (const o of e.getRoomObjects(huone, 100) || []) { const L = o && o.getLocation(); if (!L) continue;
    let s = spotit.get(o.id); const sisalla = catwalkilla(L);
    if (!s && sisalla) spotit.set(o.id, s = { id: o.id, a: 0 });
    if (s) { s.x = L.x; s.y = L.y; s.z = L.z; if (sisalla) paalla.add(o.id); } }
  for (const [id, s] of spotit) { s.a = Math.max(0, Math.min(1, s.a + (paalla.has(id) ? dt : -dt) / tila.spottiHaivytys)); if (!paalla.has(id) && s.a === 0) spotit.delete(id); }
  if (paalla.size) lavaNahty = t;
  const himmea = paalla.size > 0 || t - lavaNahty < tila.lavaPito;
  lava = Math.max(0, Math.min(1, lava + (himmea ? dt : -dt) / tila.lavaHaivytys)); tila.lava = lava; return dt; };
const paivitaSpotit = (nakymaMuuttui, t) => { const dt = liikutaSpotit(t), h = pehmea(lava);
  kytkeTahti(); if (!tahti) valonVuoro(dt);
  const avain = [h, tila.lavaTyhja, tila.lavaHimmennys, tila.lamppuHohde, tila.lamppuVari, tila.spottiSade, tila.spottiVoima];
  for (const s of spotit.values()) avain.push(s.x, s.y, s.z, s.a);
  if (!nakymaMuuttui && samat(avain, spottiAvain)) return;
  spottiAvain = avain;
  koosta(h);
};

// Oma tahti: hoitaa kuvan, kun koukkua ei ole tai kun client vaihtoi kanvaksen CSS-kokoa ilman uutta piirtoa (kutistus asetetaan vasta piirron jälkeen).
const piirra = () => {
  if (!aktiivinen) return;
  raf = requestAnimationFrame(piirra);
  if (gpuTahti()) return;
  const oli = koukkuAjoi, cv = tahti && paalla && kanvas(), vaihtui = !!cv && viimeRuutu !== '' && kanvaksenPaikka(cv) !== viimeRuutu; koukkuAjoi = false;
  if (oli && cv && !vaihtui && !virheessa && kerros.isConnected && Number(e.activeRoomId) === huone) return;   // koukku piirsi jo tämän ruudun
  kuva(); if (vaihtui && tahti && aktiivinen && paalla && !virheessa) valonVuoro(0);
};
const kanvaksenPaikka = cv => { const r = cv.getBoundingClientRect(); return r.left + ',' + r.top + ',' + r.width + ',' + r.height; };
const kuva = () => {
  let avain = null;
  try {
    const nyt = Number(e.activeRoomId);
    if (nyt !== huone) {   // moottori kutsuu siivousta itse; käsin ladattuna skripti siivoaa tästä
      if (nyt > 0 || !istunto()) return pois();
      nollaaValmius(); palautaTausta(); kerros.style.display = 'none'; valo.style.display = 'none'; return;
    }
    if (!paalla) return;
    const cv = kanvas(); if (!cv) return;
    const c = kangasId(); geo = e.getRoomInstanceGeometry(huone, c); rc = e.getRoomInstanceRenderingCanvas(huone, c);
    if (!huoneValmis) { huoneValmis = lattiaValmis(); tila.valmis = huoneValmis; }
    if (!huoneValmis) { kerros.style.display = 'none'; valo.style.display = 'none'; tila.lahteet = []; palautaTausta(); return; }
    viimeRuutu = kanvaksenPaikka(cv); const r = cv.getBoundingClientRect(), a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
    if (!kerros.isConnected) { document.body.appendChild(kerros); viimeAvain = null; }
    if (a !== ala) { ala = a; Object.assign(kerros.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
    if (!virheessa) kerros.style.display = '';   // virheen jälkeen verho pysyy piilossa kunnes piirto onnistuu
    const t = performance.now();
    if (!kartta || t - kartanAika > 500) { himmennaKeilat(); haeSpotinKalusteet(); const k = rakennaKartta(); kartanAika = t;
      if (!k || !kartta || k.W !== kartta.W || !samat(k.pinta, kartta.pinta) || !samat(k.lattiaa, kartta.lattiaa)) kartanVersio++;
      kartta = k; }
    if (rc && !(tahti && tahti.kohde === rc && nk && nk.rc === rc)) nk = nakyma();
    if (rc) { kerroin = { x: r.width / (nk.width / nk.scale), y: r.height / (nk.height / nk.scale) }; taustaMustaksi(); if (geo && (huoneTarkistus !== kartanAika || !huoneMaski)) { huoneTarkistus = kartanAika; paivitaHuone(); } }
    const lahteet = kartta && geo && rc ? valonlahteet() : [];
    laatikot = kartta && geo && rc ? seinat() : [];
    const seinaArvot = []; for (const b of laatikot) seinaArvot.push(b.poikki, ...b.x, ...b.y, ...b.z);
    const uusi = [kartanVersio, tila.askel, tila.estoKorkeus, tila.seinaKorkeus, ...seinaArvot];
    if (!samat(uusi, muistiAvain)) { muistiAvain = uusi; muisti.clear(); }
    const R = tila.resoluutio, W = Math.max(1, Math.ceil(r.width / R)), H = Math.max(1, Math.ceil(r.height / R));
    siirto = rc ? { x: (nk.width / 2 + nk.screenOffsetX) * kerroin.x / R, y: (nk.height / 2 + nk.screenOffsetY) * kerroin.y / R } : { x: 0, y: 0 };
    // Valot: kaikki mikä muuttaa valokarttaa, ei kameran paikkaa. Kolme koepistettä paljastaa huoneen geometrian muutoksen.
    const valot = uusi.concat(R, huoneVersio, tila.pehmeys, tila.keilaVoima, tila.kupoli, tila.sateet, tila.heijastus, tila.heijastusSade, tila.verhoTasoitus, tila.savyPehmeys);
    if (geo) for (const p of [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }]) { const q = geo.getScreenPoint(p); if (q) valot.push(q.x, q.y); }
    for (const l of lahteet) valot.push(l.id, l.tyyppi, l.x, l.y, l.z, l.suunta, l.v.ymparys, l.v.keila, l.v.kulma);
    // Näkymä: valot + kamera, ikkuna, tummuus ja hehkujen paikat. Verho kootaan vain kun jokin näistä tai spotit muuttuvat.
    avain = valot.concat(W, H, siirto.x, siirto.y, kerroin.x, kerroin.y, rc ? nk.scale : 0, tila.tummuus);
    for (const l of lahteet) if (l.b) avain.push(l.b.x, l.b.y, l.b.width, l.b.height);
    const pysahtynyt = samat(avain, edellinenAvain); edellinenAvain = avain;   // sama näkymä kahdella peräkkäisellä ruudulla
    // Piirtovirheen jälkeen (viimeAvain = kaatunut näkymä) uusi yritys vasta kun näkymä on pysähtynyt ja eri kuin kaatunut.
    if (samat(avain, viimeAvain) || (virheessa && viimeAvain && !pysahtynyt)) { if (!virheessa) paivitaSpotit(false, t); return; }
    viimeAvain = avain; tila.lahteet = lahteet;
    ruutuCss = { x: r.width / W, y: r.height / H };
    if (verho.width !== W + 1 || verho.height !== H + 1) { verho.width = W + 1; verho.height = H + 1; }
    if (!samat(valot, valoAvain)) { kameraton = true; try { laskeValot(lahteet); } finally { kameraton = false; } valoAvain = valot; tila.piirrot++; }
    paivitaSpotit(true, t);
    if (!neutraloi) { neutraloi = true; asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false }); }   // toivuttu virheestä
    virheessa = false; kerros.style.display = '';
  } catch (x) {   // virheessä pimeys piiloon ja himmennin takaisin (ei jäätynyttä mustaa ruutua)
    // Piirtovirhe: ei täyttä piirtoa eikä värin vaihtoa joka ruudulla, uusi yritys vasta pysähtyneessä, muuttuneessa näkymässä.
    // Virhe ennen avaimen laskentaa (avain null): seuraava ruutu yrittää uudelleen.
    viimeAvain = avain; valoAvain = null; virheessa = true; kerros.style.display = 'none';
    if (neutraloi) palautaVari(); palautaTausta();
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
  palautaValotLapi(); palautaKeilat(); puraTahti(); palautaTausta(); gpuPois();
  kerros.remove(); if (window.valot1161 === tila) delete window.valot1161;
}
tila.pois = pois;
tila.paalla = p => { if (p === undefined) return paalla; paalla = !!p; viimeAvain = null;
  if (paalla) { neutraloi = true; asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false }); }
  else { palautaVari(); palautaKeilat(); palautaTausta(); kerros.style.display = 'none'; if (gpu) gpu.nayta(false); }
  return paalla; };

// TV (1161-tv.js) piirtää samat valot omista kuvakulmistaan: arvot se lukee tästä oliosta, muodot, säteet, heittimien painot ja spottien tilan täältä.
tila.muodot = { LIUKUMA, KIEKKO, HOHTO, AUKKO, LINSSI, LAVAN_PINTA, HOHDON_SADE, KIILTO, KIILAN_LOPPU, ETUKIILA, haeKiila, pehmea, liuku, sateile, heittimet, spotit };

raf = requestAnimationFrame(piirra);
// Heti käynnistyksessä, ettei yksikään ruutu ehdi näkyä ilman pimeyttä. Jos pelin kuvia ei ole vielä, ensimmäinen ruutukutsu yrittää uudelleen.
try { if (!gpuTahti()) gpuEtsitty = -Infinity; } catch (x) { gpuEtsitty = -Infinity; valoVirhe(x); }
return pois;
