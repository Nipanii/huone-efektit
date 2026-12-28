// Huone 1161 (Robon Catwalk): bazooka. Huoneskripti (moottori.js: new Function('kupla', koodi), palautus = siivous).
// kp 22.12.2026 01:32 "laita agentti tekee tänne custom asetta ja laita se päälle huonescriptil" · Shorp 01:33 "tee bazooka".
// - Oletuksena EI kädessä. Nappi "Ota bazooka" / "Laske bazooka". Kuuntelijat klikkauksille ovat olemassa VAIN aseen ollessa kädessä.
// - Kädessä: vasen klikkaus tai napautus lattiaan ampuu (ei kävele), raahaus liikuttaa kameraa. Shift+klikkaus menee pelille ILMAN Shiftiä (kävely, ei kierrä kalustetta). Chattiin ei kosketa.
// - VAIN ULKONÄKÖÄ: ei paketteja pelaajan nimissä. Ainoa lähtevä liikenne on skriptidatakanava window.kuplaScripts.
// - Piirto omalle kanvakselle (z-index 2: valoskriptin pimeys z-index 1 jää alle, chat z-index 20 päälle).
const HUONEET = [1161, 1252];
const RE = () => window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = (typeof kupla !== 'undefined' && kupla && kupla.roomId) ? kupla.roomId() : (RE() && RE().activeRoomId);
if (!HUONEET.includes(huone)) { console.log('[bazooka] vain huoneissa ' + HUONEET.join(', ')); return; }
if (window.__bazooka1161) window.__bazooka1161.siivoa();

const AIHE = 'bz1161.' + huone;   // ScriptPolicy.java:25 sallitut merkit [A-Za-z0-9_.:-]
// Lähetysraja: messenger-plugin ScriptPolicy.java:38-39 SENDS_PER_WINDOW = 3, SEND_WINDOW_MILLIS = 1000 (käyttäjää kohden, KAIKKI aiheet yhteensä).
const LAHETYKSIA = 3, IKKUNA_MS = 1000;
// Uudelleentilauksen väli: zombit-jaettu.js:3235 (palvelin unohtaa tilaukset yhteyskatkossa, DaybreakMessengerPlugin.onUserDisconnect).
const TILAUS_MS = 10000;
// Ulkoasun mitat (ruutuja / sekunteja). Nopeus = Kupla Shooterin jousen projektiili (shooter.user.js ASEET.jousi.nopeus 15.12).
const NOPEUS = 15.12, SAVU_VALI = 0.05, SAVU_IKA = 0.8, RAJAHDYS_S = 1.0;
const KASI_Z = 1.2, ISTUU_Z = 0.7, SIVU = 0.24, PERA = -0.45, SUU = 0.65;
const ZOOM1_PX = Math.hypot(32, 16);   // yhden ruudun x-askel ruudulla zoomilla 1 (64x32-ruutu)

// ---------- puhdas geometria ----------
// Habbon suunta 0..7: 0 = -y, 2 = +x, 4 = +y, 6 = -x (shooter.user.js suuntaVektori: dx = sin, dy = -cos).
const vektori = s => { const a = s * Math.PI / 4; return { x: Math.sin(a), y: -Math.cos(a) }; };
const suuntaKohti = (dx, dy) => ((Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) % 8) + 8) % 8;
// Putken piste matkalla t (ruutuja) hahmon jalkojen suhteen: oikea käsi = suunta + 2.
const putkenPiste = (f, s, z, t) => { const e = vektori(s), o = vektori(s + 2); return { x: f.x + e.x * t + o.x * SIVU, y: f.y + e.y * t + o.y * SIVU, z: f.z + z }; };
// Onko piste vartalon takana? Isompi x+y = lähempänä kameraa (sama syvyysjärjestys kuin zombit-jaettu.js lammikot).
const takana = (f, p) => (p.x - f.x) + (p.y - f.y) < -0.01;
const lentoaika = (l, k) => Math.hypot(k[0] - l[0], k[1] - l[1], k[2] - l[2]) / NOPEUS;
const suunPiste = (l, k) => { const s = suuntaKohti(k[0] - l[0], k[1] - l[1]), p = putkenPiste({ x: l[0], y: l[1], z: l[2] }, s, KASI_Z, SUU); return [p.x, p.y, p.z]; };
const valissa = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const kesto = a => lentoaika(a.l, a.k) + Math.max(RAJAHDYS_S, SAVU_IKA);
const arpa = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

// Ruutu -> huoneruutu: etsitään lattiaruutu (pinon yläpinta) jonka vinoneliön sisällä piste on; päällekkäisistä lähin kameraa.
const ruutuKohdasta = (P, px, py) => {
  const e = RE(), hm = e.getFurnitureStackingHeightMap(huone), wg = e.getLegacyWallGeometry(huone);
  const o = P(0, 0, 0), ex = P(1, 0, 0), ey = P(0, 1, 0); if (!hm || !wg || !o || !ex || !ey) return null;
  const ax = ex.x - o.x, ay = ex.y - o.y, bx = ey.x - o.x, by = ey.y - o.y, det = ax * by - bx * ay; if (!det) return null;
  let paras = null;
  for (let y = 0; y < hm.height; y++) for (let x = 0; x < hm.width; x++) {
    if (!wg.isRoomTile(x, y)) continue;
    const z = hm.getTileHeight(x, y), c = P(x, y, z); if (!c) continue;
    const mx = px - c.x, my = py - c.y, u = (mx * by - bx * my) / det, v = (ax * my - mx * ay) / det;
    if (Math.abs(u) <= 0.5 && Math.abs(v) <= 0.5 && (!paras || x + y + z > paras[0] + paras[1] + paras[2])) paras = [x, y, z];
  }
  return paras;
};

// ---------- ruutuprojektio (shooter.user.js kamera()) ----------
const huoneKanvas = () => { const l = document.querySelectorAll('.roomView-background > canvas'); for (const c of l) if (typeof c.onmousedown === 'function') return c; return l[0] || null; };
const projektio = () => {
  const r = RE(), cv = r && r.getRoomInstanceRenderingCanvas(huone, 1), c = huoneKanvas(); if (!cv || !cv.geometry || !c) return null;
  const g = cv.geometry, V = g.direction.constructor, rect = c.getBoundingClientRect();
  const kx = rect.width / (cv._width || rect.width), ky = rect.height / (cv._height || rect.height), sc = cv._scale || 1;
  const w2 = (cv._width || 0) / 2, h2 = (cv._height || 0) / 2, ox = cv._screenOffsetX || 0, oy = cv._screenOffsetY || 0;
  return (x, y, z) => { const p = g.getScreenPoint(new V(x, y, z)); return p ? { x: rect.left + ((p.x + w2) * sc + ox) * kx, y: rect.top + ((p.y + h2) * sc + oy) * ky } : null; };
};

// ---------- piirto ----------
const monikulmio = (ctx, pisteet, vari) => { ctx.beginPath(); pisteet.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fillStyle = vari; ctx.fill(); };
const ympyra = (ctx, x, y, r, vari) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.fillStyle = vari; ctx.fill(); };
const viiva = (ctx, a, b, paksuus, vari) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineWidth = paksuus; ctx.strokeStyle = vari; ctx.lineCap = 'butt'; ctx.stroke(); };
const OSIA = 11;
// Yksi putken siivu (osa i): runko, renkaat, kahva, tähtäin, suuaukko. s = näytön pikseleitä per zoom1-pikseli.
const putkiOsa = (ctx, P, f, suunta, z, i, s) => {
  const t0 = PERA + (SUU - PERA) * i / OSIA, t1 = PERA + (SUU - PERA) * (i + 1) / OSIA;
  const A = putkenPiste(f, suunta, z, t0), B = putkenPiste(f, suunta, z, t1), a = P(A.x, A.y, A.z), b = P(B.x, B.y, B.z); if (!a || !b) return;
  const b2 = { x: b.x + (b.x - a.x) * 0.15, y: b.y + (b.y - a.y) * 0.15 };   // pieni limitys, ettei saumoja näy
  const paksu = (i === 0 || i === OSIA - 1) ? 13 : 9;
  if (i === 3) viiva(ctx, a, { x: a.x, y: a.y + 10 * s }, 4 * s, '#1b1b1b');   // kahva
  viiva(ctx, a, b2, (paksu + 2) * s, '#000');
  viiva(ctx, a, b2, paksu * s, (i === 0 || i === OSIA - 1) ? '#3b4225' : (i === 8 ? '#d8a020' : '#6b7a3a'));
  viiva(ctx, { x: a.x, y: a.y - 2.5 * s }, { x: b2.x, y: b2.y - 2.5 * s }, 2 * s, '#98a95a');
  if (i === 6) viiva(ctx, { x: a.x, y: a.y - 4 * s }, { x: a.x, y: a.y - 10 * s }, 3 * s, '#111');   // tähtäin
  if (i === OSIA - 1) { const e = vektori(suunta); if (e.x + e.y > 0) ympyra(ctx, b.x, b.y, 4 * s, '#0a0a0a'); }   // suuaukko näkyy vain kameraa kohti
};
// Ruudun suorakaide [x, y, w, h], jolle annetut putken osat piirtyvät. Vara 13 zoom1-px = suurin piirtomitta putkiOsassa
// (kahva 10 + puolet viivasta 2) + 1 reunanpehmennykselle.
const aseenAlue = (P, f, suunta, z, osat, s) => {
  const xs = [], ys = [];
  for (const i of osat) {
    const A = putkenPiste(f, suunta, z, PERA + (SUU - PERA) * i / OSIA), B = putkenPiste(f, suunta, z, PERA + (SUU - PERA) * (i + 1) / OSIA);
    const a = P(A.x, A.y, A.z), b = P(B.x, B.y, B.z); if (!a || !b) continue;
    xs.push(a.x, b.x + (b.x - a.x) * 0.15); ys.push(a.y, b.y + (b.y - a.y) * 0.15);
  }
  if (!xs.length) return null;
  const vara = 13 * s, x = Math.floor(Math.min(...xs) - vara), y = Math.floor(Math.min(...ys) - vara);
  return [x, y, Math.ceil(Math.max(...xs) + vara) - x, Math.ceil(Math.max(...ys) + vara) - y];
};
// hahmo = { x, y, z, suunta, asento }. apu = piirtoalusta takaosille (vartalo leikataan pois vain aseesta).
const piirraAse = (ctx, apu, P, hahmo, s) => {
  if (hahmo.asento === 'lay') return;
  const z = hahmo.asento === 'sit' ? ISTUU_Z : KASI_Z, f = hahmo, n = hahmo.suunta;
  const takaosat = [], etuosat = [];
  for (let i = 0; i < OSIA; i++) (takana(f, putkenPiste(f, n, z, PERA + (SUU - PERA) * (i + 0.5) / OSIA)) ? takaosat : etuosat).push(i);
  const jalat = P(f.x, f.y, f.z); if (!jalat) return;
  // Kauimmaisesta lähimpään: suunta kameraa kohti -> pienin t ensin, muuten suurin t ensin.
  const e = vektori(n), jarjesta = l => e.x + e.y < 0 ? l.reverse() : l;
  if (takaosat.length) {
    const alue = aseenAlue(P, f, n, z, takaosat, s);
    if (alue) {
      const a = apu.getContext('2d'); a.clearRect(...alue);
      for (const i of jarjesta(takaosat)) putkiOsa(a, P, f, n, z, i, s);
      a.save(); a.globalCompositeOperation = 'destination-out'; a.beginPath(); a.ellipse(jalat.x, jalat.y - 40 * s, 12 * s, 42 * s, 0, 0, Math.PI * 2); a.fillStyle = '#000'; a.fill(); a.restore();
      ctx.drawImage(apu, ...alue, ...alue);
    }
  }
  for (const i of jarjesta(etuosat)) putkiOsa(ctx, P, f, n, z, i, s);
};
const piirraLaukaus = (ctx, P, a, tau, s) => {
  const T = lentoaika(a.l, a.k), alku = suunPiste(a.l, a.k);
  // savuvana: laskettu ajasta, ei tilaa. Alku vanhimmasta vielä elossa olevasta pilvestä.
  for (let i = Math.max(0, Math.ceil((tau - SAVU_IKA) / SAVU_VALI)); i * SAVU_VALI < Math.min(tau, T); i++) {
    const ti = i * SAVU_VALI, ika = tau - ti; if (ika > SAVU_IKA) continue;
    const q = valissa(alku, a.k, T ? ti / T : 1), p = P(q[0], q[1], q[2]); if (!p) continue;
    const u = ika / SAVU_IKA;
    ympyra(ctx, p.x + (arpa(i) - 0.5) * 6 * s * u, p.y - 10 * s * u, (3 + 6 * u) * s, 'rgba(190,190,190,' + (0.65 * (1 - u)).toFixed(3) + ')');
  }
  if (tau < T) {
    const u = tau / T, q = valissa(alku, a.k, u), h = valissa(alku, a.k, Math.max(0, u - 0.04)), p = P(q[0], q[1], q[2]), t = P(h[0], h[1], h[2]); if (!p || !t) return;
    const L = Math.hypot(p.x - t.x, p.y - t.y) || 1, dx = (p.x - t.x) / L, dy = (p.y - t.y) / L, nx = -dy, ny = dx;
    ympyra(ctx, p.x - dx * 12 * s, p.y - dy * 12 * s, (4 + 2 * arpa(Math.floor(tau * 30))) * s, '#ffb020');
    viiva(ctx, { x: p.x - dx * 10 * s, y: p.y - dy * 10 * s }, p, 6 * s, '#556070');
    monikulmio(ctx, [[p.x + dx * 6 * s, p.y + dy * 6 * s], [p.x + nx * 4 * s, p.y + ny * 4 * s], [p.x - nx * 4 * s, p.y - ny * 4 * s]], '#c0392b');
    return;
  }
  const u = (tau - T) / RAJAHDYS_S; if (u >= 1) return;
  const c = P(a.k[0], a.k[1], a.k[2] + 0.3); if (!c) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';   // hehku valaisee myös pimeän huoneen kohdan
  const R = (60 + 60 * u) * s, g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, R);
  g.addColorStop(0, 'rgba(255,220,130,' + (0.8 * (1 - u)).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,90,0,0)');
  ympyra(ctx, c.x, c.y, R, g); ctx.restore();
  for (let i = 0; i < 14; i++) {
    const k = arpa(i + 1) * Math.PI * 2, m = (8 + 26 * arpa(i + 20)) * s * Math.sqrt(u);
    ympyra(ctx, c.x + Math.cos(k) * m, c.y + Math.sin(k) * m * 0.6 - 18 * s * u, (11 * (1 - u) + 1) * s, u < 0.25 ? '#fff0a0' : u < 0.55 ? '#ff8a1e' : 'rgba(70,60,55,' + (1 - u).toFixed(3) + ')');
  }
  ctx.beginPath(); ctx.ellipse(c.x, c.y + 8 * s, (10 + 55 * u) * s, (5 + 27 * u) * s, 0, 0, Math.PI * 2); ctx.lineWidth = 3 * s * (1 - u); ctx.strokeStyle = 'rgba(255,200,120,' + (1 - u).toFixed(3) + ')'; ctx.stroke();
};

// ---------- tila ----------
let kadessa = false, suljettu = false, raf = 0, piirretty = false;
const kantajat = new Set();   // muiden käyttäjä-id:t (senderId palvelimelta), joilla ase on kädessä
const laukaukset = new Map();   // avain -> { id, l, k, t0 }
const lahetysAjat = [];
let tilaJonossa = false, kyselyJonossa = false, kanava = null, puraViesti = null, puraVirhe = null, laukausNro = 0;
let estoAsti = 0;   // palvelimen 429:n jälkeen: sen oma ikkuna (IKKUNA_MS) loppuun
// Kyselyyn vastataan kerran per kysyjä per oma tilamuutos: kysyjän id -> roomIndex vastaushetkellä. Uusi roomIndex (uudelleenyhdistys)
// tai käynti poissa listalta = uusi vastaus. Muut tapaukset (kysyjän skripti ladattu uudelleen) kattaa 10 s uudelleenTilaus.
const vastattu = new Map();
const kaiutta = { q: false, h: false };   // lähetetty, mutta oma kaiku ei vielä tullut (palvelin kaiuttaa viestin lähettäjälle)
let omaPaikka = null, poissaListalta = false;   // yhteyskatkon tunnistus: oma roomIndex katoaa tai vaihtuu

const omaId = () => { try { return RE()._sessionDataManager.userId; } catch (e) { return null; } };
const huoneenKayttajat = () => {
  const out = new Map(); try {
    const ses = RE()._roomSessionManager.getSession(huone);
    for (const u of ses.userDataManager.getRoomUserListSnapshot()) if (u.type === 1) out.set(u.webID, u.roomIndex);
  } catch (e) {} return out;
};
const hahmo = roomIndex => {
  const o = RE().getRoomObjectUser(huone, roomIndex); if (!o) return null;
  const l = o.getLocation(), d = o.getDirection(); if (!l || !d) return null;
  return { x: l.x, y: l.y, z: l.z, suunta: ((Math.round(d.x / 45) % 8) + 8) % 8, asento: o.model && o.model.getValue('figure_posture') };
};

// ---------- kanava ----------
const voiLahettaa = () => { const nyt = Date.now(); while (lahetysAjat.length && nyt - lahetysAjat[0] >= IKKUNA_MS) lahetysAjat.shift(); return nyt >= estoAsti && lahetysAjat.length < LAHETYKSIA; };
const laheta = viesti => { if (!kanava || !voiLahettaa()) return false; lahetysAjat.push(Date.now()); if (viesti.a in kaiutta) kaiutta[viesti.a] = true; try { kanava.send(AIHE, JSON.stringify(viesti)); return true; } catch (e) { console.warn('[bazooka] lähetys', e); return false; } };
const tyhjennaJono = () => {   // vain uusin tila, ei vanhoja. Kysely ennen omaa tilaa: kyselyn saaja unohtaa kysyjän aseen.
  if (kyselyJonossa) { kyselyJonossa = false; if (!laheta({ a: 'q' })) kyselyJonossa = true; }
  if (tilaJonossa && !kyselyJonossa) { tilaJonossa = false; if (!laheta({ a: 'h', on: kadessa ? 1 : 0 })) tilaJonossa = true; }
};
// 429: virhe ei kerro mikä viesti hylättiin -> uusitaan ne, joiden kaikua ei ole tullut, kun palvelimen ikkuna on kulunut.
const hylatty = () => {
  estoAsti = Date.now() + IKKUNA_MS;
  if (kaiutta.q) { kyselyJonossa = true; tilaJonossa = tilaJonossa || kadessa; }
  if (kaiutta.h) tilaJonossa = true;
};
const lahtopiste = id => {   // ampujan hahmo tässä clientissä; viestin lähtöpisteeseen ei luoteta
  const i = huoneenKayttajat().get(id), h = i != null && hahmo(i);
  return h && [h.x, h.y, h.z].every(Number.isFinite) ? [h.x, h.y, h.z] : null;
};
const piste = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const kohderuutu = k => {   // viestistä käytetään vain lattiaruutu x, y; korkeus otetaan paikallisesta korkeuskartasta
  if (!piste(k)) return null;
  const hm = RE().getFurnitureStackingHeightMap(huone), wg = RE().getLegacyWallGeometry(huone), [x, y] = k;
  if (!hm || !wg || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= hm.width || y >= hm.height || !wg.isRoomTile(x, y)) return null;
  const z = hm.getTileHeight(x, y);
  return Number.isFinite(z) ? [x, y, z] : null;
};
const saapui = m => {
  if (suljettu || !m || m.topic !== AIHE || typeof m.data !== 'string') return;
  const id = Number(m.senderId); if (!Number.isInteger(id) || id <= 0) return;
  let v; try { v = JSON.parse(m.data); } catch (e) { return; }
  if (!v || typeof v !== 'object') return;
  if (id === omaId()) { if (v.a === 'q' || v.a === 'h') kaiutta[v.a] = false; return; }   // oma kaiku
  if (!huoneenKayttajat().has(id)) return;   // vain huoneessa olevat
  if (v.a === 'h') { if (v.on === 1) kantajat.add(id); else if (v.on === 0) kantajat.delete(id); }
  else if (v.a === 'q') {
    kantajat.delete(id);   // tulija aloittaa aina ilman asetta
    const i = huoneenKayttajat().get(id);
    if (kadessa && vastattu.get(id) !== i) { vastattu.set(id, i); tilaJonossa = true; tyhjennaJono(); }
  }
  else if (v.a === 's' && kantajat.has(id) && piste(v.l) && Number.isFinite(v.t)) {
    const l = lahtopiste(id), k = kohderuutu(v.k);
    if (l && k) laukaukset.set(id + ':' + v.t, { id, l, k, t0: Date.now() });   // aika = vastaanottohetki (kellot eivät ole synkassa)
  }
};
const yhdista = () => {
  const K = window.kuplaScripts; if (kanava || !K) return;
  kanava = K; K.subscribe(AIHE); puraViesti = K.on('message', saapui);
  puraVirhe = K.on('error', e => { if (e && e.subject === AIHE) { console.warn('[bazooka] kanava', e.request, e.code); if (e.request === 'send' && e.code === 429) hylatty(); } });
  kyselyJonossa = true; if (kadessa) tilaJonossa = true; tyhjennaJono();
};
// Säännöllinen uudelleentilaus + oma ase näkyviin: kattaa myös katkon, jota käyttäjälistasta ei näe.
const uudelleenTilaus = () => {
  if (RE() && RE().activeRoomId !== huone) { siivoa(); return; }   // piilotettu välilehti: rAF ei aja, ajastin siivoaa
  if (suljettu || !kanava) return; kanava.subscribe(AIHE); if (kadessa) { tilaJonossa = true; tyhjennaJono(); } };
const ajastin = setInterval(uudelleenTilaus, TILAUS_MS);
// Yhteyskatkon jälkeen client tyhjentää käyttäjälistan ja palvelin voi antaa uuden roomIndexin (RoomMessageHandler.resetRoomUsers).
const tarkistaKatko = () => {
  const i = huoneenKayttajat().get(omaId());
  if (i == null) { if (omaPaikka != null) poissaListalta = true; return; }
  if (kanava && omaPaikka != null && (poissaListalta || i !== omaPaikka)) {
    kantajat.clear(); kanava.subscribe(AIHE); kyselyJonossa = true; tilaJonossa = tilaJonossa || kadessa;
  }
  omaPaikka = i; poissaListalta = false;
};

// ---------- kanvas ja nappi ----------
const kanvas = document.createElement('canvas'), apu = document.createElement('canvas');
kanvas.id = 'bz1161-kanvas';
kanvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2';
document.body.appendChild(kanvas);
const nappi = document.createElement('button');
nappi.id = 'bz1161-nappi'; nappi.type = 'button';
// Vasen keskikohta: alavasemmalla huoneinfo-paneeli (nitro-toolbar z-index 70) peitti napin kokonaan (elävä testi 22.12.).
nappi.style.cssText = 'position:fixed;left:12px;top:50%;z-index:30;padding:6px 12px;border-radius:8px;border:2px solid #000;background:#4a5528;color:#fff;font:bold 13px sans-serif;cursor:pointer';
document.body.appendChild(nappi);

// ---------- ampuminen (kuuntelijat vain kun ase kädessä) ----------
const TAPAHTUMAT = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'pointercancel', 'touchstart', 'touchend'];
let hiiri = false;      // hiiri: painallus lattiaan menossa. Kaikki menee pelille (kameran raahaus), vain click syödään ja ammutaan
let kosketus = false;   // kosketus/kynä: napautus lattiaan menossa, laukaus vasta selaimen click-tapahtumasta
let nipistys = false;   // kaksi sormea: kaikki pelille (zoom)
let syoty = false;      // edellinen click syötiin -> myös sitä seuraava dblclick
const pelikanvaksella = c => !!c && c.tagName === 'CANVAS' && !!c.closest && !!c.closest('.roomView-background');
// Mihin ruudun kohdasta ammuttaisiin: null = ei voi ampua sinne (klikkaus kuuluu pelille).
const tahtain = (px, py) => {
  // Kalusteen asettelu / siirto kesken: peli tekee sen CLICKistä (hiiri ja kosketus), joten koko klikkaus kuuluu pelille.
  const valinta = RE().getSelectedRoomObjectData && RE().getSelectedRoomObjectData(huone);
  if (valinta && (valinta.operation === 'OBJECT_PLACE' || valinta.operation === 'OBJECT_MOVE')) return null;
  const P = projektio(); if (!P) return null;
  const l = lahtopiste(omaId()), oma = huoneenKayttajat().get(omaId()), h = oma != null && hahmo(oma); if (!l || !h || h.asento === 'lay') return null;
  const k = ruutuKohdasta(P, px, py); return k ? { l, k } : null;
};
const ammu = (px, py) => {
  const m = tahtain(px, py); if (!m) return false;   // ei lattiaa -> klikkaus menee pelille
  // Ase ensin muiden tietoon: vastaanottaja hylkää laukauksen keneltä, jolla ei ole asetta.
  if (kanava) { tyhjennaJono(); if (tilaJonossa || !voiLahettaa()) return true; }   // kiintiö täynnä: ei laukausta jota muut eivät näkisi, ei myöskään kävelyä
  const t = Date.now();
  laheta({ a: 's', l: m.l, k: m.k, t });
  laukaukset.set('oma:' + t + ':' + (laukausNro++), { id: omaId(), l: m.l, k: m.k, t0: t });
  return true;
};
const klikki = e => {
  if (e.type === 'touchstart') { if (e.touches.length >= 2) nipistys = true; return; }   // yksi sormi menee pelille: kameran raahaus toimii
  if (e.type === 'touchend') { if (kosketus && !nipistys) e.stopImmediatePropagation(); return; }   // pelin klikkaus (kävely) syntyy touchendistä
  if (e.type === 'pointercancel') { hiiri = kosketus = false; return; }
  const kanvaksella = pelikanvaksella(e.target);
  if (e.type === 'pointerup' && !kanvaksella) hiiri = kosketus = false;   // hiiri päästetty kanvaksen ulkopuolella: clickiä ei tule
  if (e.type === 'pointerdown') {
    if (e.isPrimary === false) return;
    hiiri = kosketus = nipistys = syoty = false;
  }
  // Shift+klikkaus = kävely. Peli saa saman tapahtuman ilman Shiftiä, muuten se myös kiertäisi kalusteen.
  if (kanvaksella && e.button === 0 && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) { if (e.type === 'click') hiiri = false; Object.defineProperty(e, 'shiftKey', { configurable: true, get: () => false }); return; }
  if (e.type === 'pointerdown') {
    if (e.button !== 0 || e.shiftKey || !kanvaksella) return;
    const osuu = !!tahtain(e.clientX, e.clientY);
    if (e.pointerType && e.pointerType !== 'mouse') kosketus = osuu; else hiiri = osuu;
    return;
  }
  if (!(kosketus || (hiiri && e.type === 'click') || (syoty && e.type === 'dblclick')) || e.button !== 0 || !kanvaksella) return;
  if (e.type === 'pointerup') return;   // pelin raahaus päättyy pointerupiin
  // Hiiren raahauksen jälkeenkin selain lähettää clickin. Sama tila, jolla peli itse ohittaa sen: RoomEngine.ts:2855
  // (handleRoomDragging), asetetaan RoomEngine.ts:2832-2846, raja DRAG_THRESHOLD = 15 px (RoomEngine.ts:54). Peli kuluttaa sen.
  if (hiiri && RE()._activeRoomWasDragged) { hiiri = false; return; }
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.type === 'click') { ammu(e.clientX, e.clientY); syoty = true; hiiri = kosketus = false; }
};
const aseta = paalle => {
  if (paalle === kadessa || suljettu) return;
  kadessa = paalle; hiiri = kosketus = nipistys = syoty = false; vastattu.clear();
  for (const t of TAPAHTUMAT) window[paalle ? 'addEventListener' : 'removeEventListener'](t, klikki, true);
  nappi.textContent = paalle ? '🚀 Laske bazooka' : '🚀 Ota bazooka';
  nappi.title = paalle ? 'Klikkaa tai napauta lattiaa ampuaksesi. Shift+klikkaus kävelee.' : (window.kuplaScripts ? '' : 'Datakanava puuttuu: muut eivät näe');
  tilaJonossa = true; tyhjennaJono();
};
const nappiAlas = e => { e.preventDefault(); e.stopPropagation(); };   // ei varasta chatin fokusta
nappi.addEventListener('pointerdown', nappiAlas); nappi.addEventListener('mousedown', nappiAlas);
nappi.addEventListener('click', e => { e.stopPropagation(); aseta(!kadessa); });
nappi.textContent = '🚀 Ota bazooka';

// ---------- ruutu ----------
const piirra = () => {
  if (suljettu) return;
  raf = requestAnimationFrame(piirra);
  if (RE() && RE().activeRoomId !== huone) { siivoa(); return; }
  yhdista(); tarkistaKatko(); tyhjennaJono();
  if (vastattu.size) { const u = huoneenKayttajat(); for (const id of vastattu.keys()) if (!u.has(id)) vastattu.delete(id); }
  if (!kadessa && !kantajat.size && !laukaukset.size && !piirretty) return;
  try {
    const W = window.innerWidth, H = window.innerHeight;
    if (kanvas.width !== W || kanvas.height !== H) { kanvas.width = W; kanvas.height = H; apu.width = W; apu.height = H; }
    const ctx = kanvas.getContext('2d'); ctx.clearRect(0, 0, W, H); piirretty = false;
    const P = projektio(); if (!P) return;
    const o = P(0, 0, 0), ex = P(1, 0, 0), s = Math.hypot(ex.x - o.x, ex.y - o.y) / ZOOM1_PX;
    const u = huoneenKayttajat(), nyt = Date.now(), tahtays = new Map();
    for (const [avain, a] of laukaukset) { const tau = (nyt - a.t0) / 1000; if (tau > kesto(a)) laukaukset.delete(avain); else if (tau < lentoaika(a.l, a.k)) { if (a.k[0] !== a.l[0] || a.k[1] !== a.l[1]) tahtays.set(a.id, suuntaKohti(a.k[0] - a.l[0], a.k[1] - a.l[1])); } }
    for (const id of kantajat) if (!u.has(id)) kantajat.delete(id);
    const ids = [...kantajat]; if (kadessa) ids.push(omaId());
    const hahmot = [];
    for (const id of ids) { const i = u.get(id), h = i != null && hahmo(i); if (h) { if (tahtays.has(id)) h.suunta = tahtays.get(id); hahmot.push(h); } }
    for (const h of hahmot.sort((a, b) => (a.x + a.y) - (b.x + b.y))) { piirraAse(ctx, apu, P, h, s); piirretty = true; }
    for (const a of laukaukset.values()) { piirraLaukaus(ctx, P, a, (nyt - a.t0) / 1000, s); piirretty = true; }
  } catch (e) { console.warn('[bazooka] piirto', e); }
};

function siivoa() {
  if (suljettu) return;
  if (kadessa) aseta(false);   // lähettää h:0 jos kiintiötä on
  suljettu = true; cancelAnimationFrame(raf); clearInterval(ajastin);
  try { if (puraViesti) puraViesti(); if (puraVirhe) puraVirhe(); if (kanava) kanava.unsubscribe(AIHE); } catch (e) {}
  kantajat.clear(); laukaukset.clear(); kanvas.remove(); nappi.remove();
  if (window.__bazooka1161 === api) delete window.__bazooka1161;
}
const api = { siivoa, aseta, kadessa: () => kadessa, kantajat, laukaukset, saapui, ammu, piirraAse, piirraLaukaus, ruutuKohdasta, projektio, suuntaKohti, putkenPiste, takana, lentoaika };
window.__bazooka1161 = api;
yhdista();
raf = requestAnimationFrame(piirra);
if (typeof dj !== 'undefined' && dj && dj.palauta) dj.palauta(siivoa);
return siivoa;
