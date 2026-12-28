// Huone 1259: ajopeli. "Aja"-nappi avaa ajomaailman huonenäkymän päälle, WASD ajaa, Esc palaa huoneeseen.
//   Huoneen omia kalusteita vain luetaan (niistä piirretään lähtöalue), eikä huonetta, kameraa tai hahmoa muuteta. Ei paketteja hotellille.
//   Poistuminen poistaa oman kankaan, paneelin ja näppäinkuuntelijat. Vaatii 1259-sim.js:n ja 1259-piirto.js:n.
//   Moninpeli: oma pieni palvelin (WebSocket). Jos se ei vastaa, peli toimii yksin.
'use strict';
const HUONE = 1259;
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
const Ajo = w.A1259, Piirto = w.A1259Piirto;
if (!e || huone !== HUONE || !Ajo || !Piirto) return () => {};
if (w.a1259) w.a1259.pura();

const PALVELIMET = w.A1259_PALVELIMET || ['wss://49-12-45-218.sslip.io/ajo/1259/ws', 'wss://static.218.45.12.49.clients.your-server.de/ajo/1259/ws'];
const PAKETIT = '/nitro-assets/bundled/furniture2test1/';
const NIMI_PALVELIMELLE = () => { const u = omaKayttaja(); return u && u.name ? String(u.name) : ''; };
const PAA = { 0: [59, 37], 2: [65, 36] };   // kuljettajan kasvot auton kuvassa; suunnat 4 ja 6 ovat peilikuvia
const A = Ajo.ASETUS;

let suljettu = false;
const uusi = (leveys, korkeus) => { const c = document.createElement('canvas'); c.width = leveys; c.height = korkeus; return c; };
const lataaKuva = src => new Promise((ok, ei) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ei(new Error('kuva ' + src)); i.src = src; });

function omaKayttaja() {
  const sm = e._roomSessionManager, s = sm && sm.getSession && sm.getSession(HUONE), i = s && s.ownRoomIndex;
  return i != null && i >= 0 && s.userDataManager ? s.userDataManager.getUserDataByIndex(i) : null;
}

// ---- esineiden kuvat: kalusteen oma Nitro-paketti, kerrokset kuten client ne piirtää (1259-piirto.js)
async function puraOsa(tavut) {
  const muoto = tavut[0] === 0x1f && tavut[1] === 0x8b ? 'gzip' : tavut[0] === 0x78 ? 'deflate' : 'deflate-raw';
  return new Uint8Array(await new Response(new Blob([tavut]).stream().pipeThrough(new DecompressionStream(muoto))).arrayBuffer());
}
async function lataaPaketti(lib) {
  const r = await fetch(PAKETIT + encodeURIComponent(lib) + '.nitro');
  if (!r.ok) throw new Error('paketti ' + lib + ' HTTP ' + r.status);
  const b = new Uint8Array(await r.arrayBuffer()), v = new DataView(b.buffer), osat = new Map();
  let p = 2;
  for (let i = 0; i < v.getUint16(0); i++) {
    const nl = v.getUint16(p); p += 2;
    const nimi = new TextDecoder().decode(b.subarray(p, p + nl)); p += nl;
    const n = v.getUint32(p); p += 4;
    osat.set(nimi.split('/').pop(), b.subarray(p, p + n)); p += n;
  }
  const jn = [...osat.keys()].find(k => k.endsWith('.json')), pn = [...osat.keys()].find(k => k.endsWith('.png'));
  const json = JSON.parse(new TextDecoder().decode(await puraOsa(osat.get(jn))));
  const osoite = URL.createObjectURL(new Blob([await puraOsa(osat.get(pn))], { type: 'image/png' }));
  try { return { json, kuva: await lataaKuva(osoite) }; } finally { URL.revokeObjectURL(osoite); }
}
const paketit = new Map(), kuvat = new Map();
const paketti = lib => { if (!paketit.has(lib)) paketit.set(lib, lataaPaketti(lib)); return paketit.get(lib); };
async function teeSprite(lib, suunta, vari, tila) {
  const { json, kuva } = await paketti(lib);
  const s = Piirto.suunnitelma(json, { suunta, vari, tila });
  if (!s.rajat) throw new Error('ei kuvaa: ' + lib);
  const c = uusi(1, 1);
  Piirto.piirra(c, kuva, s);
  return { c, x0: s.rajat.x0, y0: s.rajat.y0 };
}
const virheet = [];
let ladattu = 0;   // kasvaa, kun uusi kuva valmistuu: välimuistiruudut piirretään silloin uudestaan
const reunat = { vasen: 64, oikea: 64, yla: 64, ala: 32 };   // suurin ladattu kuva alkupisteestään; alkuarvo = yksi ruutu
// palauttaa valmiin kuvan tai null, kunnes lataus on valmis
function hae(lib, suunta, vari = 0, tila = 0) {
  const k = lib + ':' + suunta + ':' + vari + ':' + tila;
  if (!kuvat.has(k)) {
    kuvat.set(k, null);
    teeSprite(lib, suunta, vari, tila).then(v => {
      kuvat.set(k, v); ladattu++;
      reunat.vasen = Math.max(reunat.vasen, -v.x0); reunat.oikea = Math.max(reunat.oikea, v.x0 + v.c.width);
      reunat.yla = Math.max(reunat.yla, -v.y0); reunat.ala = Math.max(reunat.ala, v.y0 + v.c.height);
    }, err => { virheet.push(k + ' ' + err.message); console.warn('[ajopeli] ' + k, err); });
  }
  return kuvat.get(k);
}

// ---- kuljettaja auton ikkunoissa
const lasit = new Map(), hahmot = new Map(), koosteet = new Map();
// Lasimaski: pikselit, jotka ovat samat kahdessa eri värisessä autossa (lasi ei vaihdu) ja sinertävät.
async function lataaLasi(d) {
  const [a, b] = await Promise.all([teeSprite(Ajo.AUTOT[0], d, 0, 0), teeSprite(Ajo.AUTOT[1], d, 0, 0)]);
  const lev = a.c.width, kork = a.c.height;
  const da = a.c.getContext('2d').getImageData(0, 0, lev, kork).data, db = b.c.getContext('2d').getImageData(0, 0, lev, kork).data;
  const m = uusi(lev, kork), md = m.getContext('2d').createImageData(lev, kork);
  for (let k = 0; k < da.length; k += 4) {
    if (da[k + 3] < 255 || da[k] !== db[k] || da[k + 1] !== db[k + 1] || da[k + 2] !== db[k + 2]) continue;
    if (da[k + 2] - da[k] > 12 && da[k + 1] >= da[k] && (k / 4 / lev | 0) < kork * 0.68) md.data.set([255, 255, 255, 255], k);
  }
  m.getContext('2d').putImageData(md, 0, 0);
  return m;
}
async function lataaHahmo(figure, d) {
  const im = await lataaKuva('/avatarimage?figure=' + encodeURIComponent(figure) + '&size=m&direction=' + d + '&head_direction=' + d + '&action=sit');
  const c = uusi(im.width, im.height), x = c.getContext('2d');
  x.drawImage(im, 0, 0);
  const p = x.getImageData(0, 0, im.width, im.height).data;
  let y0 = -1, summa = 0, n = 0;
  for (let y = 0; y < im.height && (y0 < 0 || y < y0 + 22); y++) for (let i = 0; i < im.width; i++) {
    if (p[(y * im.width + i) * 4 + 3] > 128) { if (y0 < 0) y0 = y; summa += i; n++; }
  }
  return { im, px: Math.round(summa / n), py: y0 + 19 };
}
function hahmo(figure, d) {
  const k = figure + ':' + d;
  if (!hahmot.has(k)) { hahmot.set(k, null); lataaHahmo(figure, d).then(v => hahmot.set(k, v), err => { virheet.push('hahmo ' + err.message); console.warn('[ajopeli] hahmo', err); }); }
  return hahmot.get(k);
}
function autoKuva(lib, figure, d) {
  const k = lib + ':' + figure + ':' + d;
  if (koosteet.has(k)) return koosteet.get(k);
  const a = hae(lib, d), h = figure ? hahmo(figure, d) : null, lasi = lasit.get(d);
  if (!a) return null;
  if (!h || !lasi) return a;
  const lev = a.c.width, kork = a.c.height, c = uusi(lev, kork), x = c.getContext('2d');
  const kanta = d === 4 ? 2 : d === 6 ? 0 : d;
  const paaX = kanta === d ? PAA[kanta][0] : lev - PAA[kanta][0];
  x.drawImage(a.c, 0, 0);
  const t = uusi(lev, kork), tx = t.getContext('2d');
  tx.drawImage(h.im, paaX - h.px, PAA[kanta][1] - h.py);
  tx.globalCompositeOperation = 'destination-in';
  tx.drawImage(lasi, 0, 0);
  x.drawImage(t, 0, 0);
  const l = uusi(lev, kork), lx = l.getContext('2d');
  lx.drawImage(a.c, 0, 0);
  lx.globalCompositeOperation = 'destination-in';
  lx.drawImage(lasi, 0, 0);
  x.globalAlpha = 0.28; x.drawImage(l, 0, 0);
  const tulos = { c, x0: a.x0, y0: a.y0 };
  koosteet.set(k, tulos);
  return tulos;
}

// ---- huoneen omat kalusteet (vain luku)
function huoneenEsineet() {
  const ulos = [];
  for (const o of e.getRoomObjects(HUONE, 10) || []) {
    const l = o && o.getLocation && o.getLocation(); if (!l) continue;
    const [lib, paate] = String(o.type || '').split('*'); if (!lib || lib.startsWith('roombg_')) continue;
    const d = o.getDirection ? o.getDirection() : null;
    const vari = Number((o.model && o.model.getValue('furniture_color')) || paate) || 0, tila = (o.getState && Number(o.getState(0))) || 0;
    ulos.push({ lib, vari, tila, x: l.x, y: l.y, z: l.z, suunta: d ? Ajo.mod(Math.round(d.x / 45), 8) : 0 });
  }
  return ulos;
}

// ---- peli (olemassa vain, kun se on päällä)
let peli = null;
function aloita() {
  if (peli || suljettu) return;
  const kangasHuone = document.querySelector('.roomView-background > canvas') || document.querySelector('canvas');
  const kangas = uusi(1, 1);
  kangas.id = 'a1259-kangas';
  kangas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;image-rendering:pixelated;background:#000';
  if (kangasHuone && kangasHuone.parentNode) kangasHuone.parentNode.insertBefore(kangas, kangasHuone.nextSibling); else document.body.appendChild(kangas);
  const paneeli = document.createElement('div');
  paneeli.id = 'a1259-paneeli';
  paneeli.style.cssText = 'position:fixed;left:8px;top:80px;background:#1e4a5e;border:2px solid #000;border-radius:6px;padding:8px 10px;color:#fff;font:13px Ubuntu,Arial,sans-serif;z-index:1000';
  const teksti = document.createElement('div'), poistu = document.createElement('button');
  poistu.textContent = 'Poistu huoneeseen (Esc)';
  poistu.style.cssText = 'margin-top:6px;background:#2f6f8a;color:#fff;border:2px solid #000;border-radius:4px;padding:3px 8px;cursor:pointer';
  poistu.onclick = () => lopeta();
  paneeli.append(teksti, poistu);
  document.body.appendChild(paneeli);

  const maailma = Ajo.luoMaailma(), lohkot = new Map(), muut = new Map(), napit = new Set(), pisteet = Ajo.reitti();
  const u = omaKayttaja();
  const oma = Object.assign({ vx: 0, vy: 0 }, Ajo.paikka(0));
  const P = peli = { kangas, paneeli, oma, muut, lohkot, auto: Ajo.AUTOT[0], figure: (u && u.figure) || '', ws: null, id: 0, kisa: null, tulokset: [], lukkoAsti: 0, esineet: [], esineAvain: '', raf: 0 };
  for (const d of [0, 2, 4, 6]) if (!lasit.has(d)) { lasit.set(d, null); lataaLasi(d).then(m => lasit.set(d, m), err => { virheet.push('lasi ' + err.message); console.warn('[ajopeli] lasi', err); }); }

  const teeLohko = (cx, cy) => {
    const l = maailma.lohko(cx, cy);
    l.esteet = new Set(l.esineet.filter(q => q.este).map(q => q.x + ',' + q.y));
    lohkot.set(cx + ',' + cy, l);
    return l;
  };
  const lohko = (x, y) => lohkot.get(Math.floor(x / A.lohko) + ',' + Math.floor(y / A.lohko)) || teeLohko(Math.floor(x / A.lohko), Math.floor(y / A.lohko));
  const maasto = {
    aine: (x, y) => maailma.aine(x, y),
    este(x, y, sade) {
      for (let j = Math.floor(y - sade); j <= Math.ceil(y + sade); j++) for (let i = Math.floor(x - sade); i <= Math.ceil(x + sade); i++) {
        if (lohko(i, j).esteet.has(i + ',' + j) && Math.hypot(i - x, j - y) < sade) return true;
      }
      return false;
    },
  };

  // ---- palvelin (valinnainen): sijainnit ja kisan tuomari
  const laheta = o => { if (P.ws && P.ws.readyState === 1 && P.id) P.ws.send(JSON.stringify(o)); };
  const yhdista = i => {
    if (peli !== P || i >= PALVELIMET.length || typeof WebSocket !== 'function') return;
    let ws; try { ws = new WebSocket(PALVELIMET[i]); } catch (err) { return yhdista(i + 1); }
    P.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hei', nimi: NIMI_PALVELIMELLE(), auto: P.auto, hahmo: P.figure }));
    ws.onmessage = ev => {
      if (peli !== P) return;
      let m; try { m = JSON.parse(ev.data); } catch (err) { return; }
      if (m.t === 'sinut') { P.id = m.id; Object.assign(oma, { x: m.x, y: m.y, d: m.d, vx: 0, vy: 0 }); }
      else if (m.t === 'tilat') {
        const nyt = performance.now(), mukana = new Set();
        for (const q of m.autot) {
          mukana.add(q.id);
          if (q.id === P.id) { if (P.kisa && q.seuraava != null) P.kisa.seuraava = q.seuraava; continue; }
          muut.set(q.id, Object.assign(muut.get(q.id) || { nx: q.x, ny: q.y }, q, { saatu: nyt }));
        }
        for (const k of muut.keys()) if (!mukana.has(k)) muut.delete(k);
      } else if (m.t === 'poistui') muut.delete(m.id);
      else if (m.t === 'lahto') lahto(m.x, m.y, m.ms);
      else if (m.t === 'tulokset') P.tulokset = m.tulokset;
    };
    ws.onclose = () => { if (peli !== P) return; muut.clear(); P.ws = null; if (!P.id) yhdista(i + 1); else P.id = 0; };
  };
  const lahto = (x, y, ms) => {
    Object.assign(oma, { x, y, d: 2, vx: 0, vy: 0 });
    P.lukkoAsti = performance.now() + ms; P.kisa = { seuraava: 0, kierros: 0, alku: P.lukkoAsti }; P.tulokset = [];
  };
  P.lahetys = setInterval(() => laheta({ t: 'tila', x: oma.x, y: oma.y, vx: oma.vx, vy: oma.vy, d: oma.d, auto: P.auto }), A.lahetysMs);
  // huonetta rakennetaan samaan aikaan: luetaan kalusteet uudestaan sekunnin välein
  const lueHuone = () => { P.esineet = huoneenEsineet(); P.esineAvain = P.esineet.map(q => q.lib + q.x + ',' + q.y + ',' + q.z + ',' + q.suunta + ',' + q.vari + ',' + q.tila).join(';'); };
  P.luku = setInterval(() => {
    lueHuone();
    // näkymästä kauas jääneet lohkot vapautetaan, muuten muisti kasvaa matkan mukana
    const kauas = (w.innerWidth + w.innerHeight) / 16;
    for (const [k, l] of lohkot) if (Math.abs((l.cx + 0.5) * A.lohko - oma.x) + Math.abs((l.cy + 0.5) * A.lohko - oma.y) > kauas + A.lohko) lohkot.delete(k);
  }, 1000);
  lueHuone();

  // ---- näppäimet: vain pelin ollessa päällä, ja vain pelin näppäimet otetaan
  const kirjoittaa = kohde => {
    const a = kohde instanceof Element ? kohde : document.activeElement; if (!a) return false;
    // chat-kenttä on pelin, kunnes siihen on kirjoitettu jotain (sama ajatus kuin 1167-kavely.js muuKentta)
    if (a.closest('.nitro-chat-input-control')) return !!a.value;
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || !!a.isContentEditable;
  };
  const alas = ev => {
    if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey || ev.isComposing || kirjoittaa(ev.target)) return;
    const k = String(ev.key).toLowerCase();
    if (Ajo.SUUNNAT[k]) napit.add(k);
    else if (k === 'escape') lopeta();
    else if (k === 'r') { if (!ev.repeat) { if (P.id) laheta({ t: 'kisa' }); else { const p = Ajo.paikka(0); lahto(p.x, p.y, A.laskentaS * 1000); } } }
    else if (k === 'c') { if (!ev.repeat) P.auto = Ajo.AUTOT[(Ajo.AUTOT.indexOf(P.auto) + 1) % Ajo.AUTOT.length]; }
    else return;
    ev.preventDefault(); ev.stopImmediatePropagation();
  };
  const ylos = ev => { napit.delete(String(ev.key).toLowerCase()); };
  const nollaa = () => napit.clear();
  w.addEventListener('keydown', alas, true); w.addEventListener('keyup', ylos, true); w.addEventListener('blur', nollaa);
  P.irrota = () => { w.removeEventListener('keydown', alas, true); w.removeEventListener('keyup', ylos, true); w.removeEventListener('blur', nollaa); };
  if (document.activeElement && document.activeElement.blur && !document.activeElement.value) document.activeElement.blur();

  // ---- piirto
  const g = kangas.getContext('2d');
  const iso = (x, y) => [(x - y) * 32, (x + y) * 16];
  const VARIT = ['#00c900', '#4e4e4e', '#4e4e4e'];
  const jalki = d => (d === 2 || d === 6) ? [3, 2] : [2, 3];   // auton 2x3 jalanjälki suunnan mukaan
  // ---- paikallaan pysyvä maailma (maa, tie, huone, puut) piirretään kerran ruudun kokoisiin paloihin; joka kuvassa vain palat ja autojen kohdat
  const PALA = 512;   // välimuistipalan sivu pikseleinä
  const lokero = v => Math.floor(v / PALA);
  let huoneLokerot = new Map(), huoneAvain = '', huoneLadattu = -1, versio = 0;
  const palat = new Map();   // "px,py" -> { c, versio }
  // esine -> piirrettävä (maailman pikseleissä) tai null, jos kuva ei ole vielä valmis
  const olio = q => {
    const s = hae(q.lib, q.suunta, q.vari || 0, q.tila || 0); if (!s) return null;
    const [px, py] = iso(q.x, q.y), z = q.z || 0;
    // litteä = kuva ei nouse ruudun yläkärkeä korkeammalle ja on maan tasossa (tiepalat, matot): autot ajavat sen päällä
    return { c: s.c, x: px + s.x0, y: py + s.y0 - Math.round(z * 32), u: q.x - q.y, avain: q.x + q.y + 1, z, litea: s.y0 >= -24 && z < 1 };
  };
  const osuu = (o, r) => o.x < r.x + r.w && o.x + o.c.width > r.x && o.y < r.y + r.h && o.y + o.c.height > r.y;
  const indeksoiHuone = () => {
    huoneLokerot = new Map();
    for (const q of P.esineet) {
      const o = olio(q); if (!o) continue;
      for (let j = lokero(o.y); j <= lokero(o.y + o.c.height - 1); j++) for (let i = lokero(o.x); i <= lokero(o.x + o.c.width - 1); i++) {
        const k = i + ',' + j; if (!huoneLokerot.has(k)) huoneLokerot.set(k, []);
        huoneLokerot.get(k).push(o);
      }
    }
  };
  const maailmaan = (sx, sy) => { const a = sx / 32, b = sy / 16; return [(a + b) / 2, (b - a) / 2]; };
  const ruudut = (x, y, x2, y2) => {
    const k = [maailmaan(x, y), maailmaan(x2, y), maailmaan(x, y2), maailmaan(x2, y2)];
    return [Math.floor(Math.min(...k.map(p => p[0]))), Math.floor(Math.min(...k.map(p => p[1]))), Math.ceil(Math.max(...k.map(p => p[0]))), Math.ceil(Math.max(...k.map(p => p[1])))];
  };
  // piirtää alueen r (maailman pikseleissä) kontekstiin, jonka origo on maailman origossa; autot lomitetaan esineiden väliin
  function piirraAlue(c, r, autot) {
    const nurmi = hae(Ajo.LISTA.tie.nurmipala, 2);
    const [x0, y0, x1, y1] = ruudut(r.x - 33, r.y - 17, r.x + r.w + 33, r.y + r.h + 17);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const [sx, sy] = iso(x, y);
      if (sx < r.x - 33 || sx > r.x + r.w + 33 || sy < r.y - 17 || sy > r.y + r.h + 17) continue;
      const a = maailma.aine(x, y);
      c.fillStyle = VARIT[a]; c.beginPath(); c.moveTo(sx, sy - 16.5); c.lineTo(sx + 33, sy); c.lineTo(sx, sy + 16.5); c.lineTo(sx - 33, sy); c.fill();
      if (a === Ajo.AINE.NURMI && nurmi) c.drawImage(nurmi.c, sx + nurmi.x0, sy + nurmi.y0);
    }
    const maa = [], pysty = [], nahty = new Set();
    const lisaa = o => { if (o && osuu(o, r)) (o.litea ? maa : pysty).push(o); };
    // luotu maailma: ruudut, joiden esine voi ulottua alueelle (suurin ladattu kuva kertoo kuinka kaukaa)
    const [a0, b0, a1, b1] = ruudut(r.x - reunat.oikea, r.y - reunat.ala, r.x + r.w + reunat.vasen, r.y + r.h + reunat.yla);
    const N = A.lohko;
    for (let cy = Math.floor(b0 / N); cy <= Math.floor(b1 / N); cy++) for (let cx = Math.floor(a0 / N); cx <= Math.floor(a1 / N); cx++) {
      const l = lohko(cx * N, cy * N);
      for (const q of l.palat) lisaa(olio(q));
      for (const q of l.esineet) lisaa(olio(q));
    }
    for (let j = lokero(r.y); j <= lokero(r.y + r.h - 1); j++) for (let i = lokero(r.x); i <= lokero(r.x + r.w - 1); i++) {
      for (const o of huoneLokerot.get(i + ',' + j) || []) if (!nahty.has(o)) { nahty.add(o); lisaa(o); }
    }
    maa.sort((p, q) => p.z - q.z);
    for (const o of maa) c.drawImage(o.c, o.x, o.y);
    pysty.sort((p, q) => p.avain - q.avain || p.z - q.z);
    let jaljella = pysty;
    for (const a of autot) {
      const edessa = [];
      // esine on auton edessä, jos sen etureuna samassa ruutusarakkeessa on alempana kuin auton etureuna
      for (const o of jaljella) {
        const u = Math.max(a.bx0 - a.by1, Math.min(a.bx1 - a.by0, o.u));
        if (o.avain > Math.min(2 * a.bx1 - u, 2 * a.by1 + u)) edessa.push(o); else c.drawImage(o.c, o.x, o.y);
      }
      c.drawImage(a.c, a.x, a.y);
      jaljella = edessa;
    }
    for (const o of jaljella) c.drawImage(o.c, o.x, o.y);
  }
  function teePala(i, j) {
    let p = palat.get(i + ',' + j);
    if (!p) { p = { i, j, c: uusi(PALA, PALA), versio: -1 }; palat.set(i + ',' + j, p); }
    const c = p.c.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.setTransform(1, 0, 0, 1, -i * PALA, -j * PALA);
    piirraAlue(c, { x: i * PALA, y: j * PALA, w: PALA, h: PALA }, []);
    p.versio = versio;
  }

  let ennen = performance.now();
  function ruutu(nyt) {
    if (peli !== P) return;
    P.raf = requestAnimationFrame(ruutu);
    if (Number(e.activeRoomId) !== HUONE) return lopeta();
    const dt = Math.max(0, (nyt - ennen) / 1000); ennen = nyt;
    for (let j = dt; j > 0; j -= 1 / 60) Ajo.aja(oma, nyt >= P.lukkoAsti ? napit : new Set(), Math.min(j, 1 / 60), maasto);
    if (!P.id && P.kisa && !P.kisa.valmis && nyt >= P.kisa.alku && Ajo.eteneKisassa(P.kisa, oma.x, oma.y, pisteet)) {
      P.kisa.valmis = true; P.tulokset = [{ nimi: 'aikasi', ms: nyt - P.kisa.alku }];
    }
    const W = w.innerWidth, H = w.innerHeight;
    if (kangas.width !== W || kangas.height !== H) { kangas.width = W; kangas.height = H; }
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const [kx, ky] = iso(oma.x, oma.y), ox = Math.round(W / 2 - kx), oy = Math.round(H / 2 - ky);
    if (huoneLadattu !== ladattu || P.esineAvain !== huoneAvain) { huoneLadattu = ladattu; huoneAvain = P.esineAvain; indeksoiHuone(); versio++; }
    const i0 = lokero(-ox), i1 = lokero(-ox + W - 1), j0 = lokero(-oy), j1 = lokero(-oy + H - 1);
    let vanhaTehty = false, ennakko = null;
    for (let j = j0 - 1; j <= j1 + 1; j++) for (let i = i0 - 1; i <= i1 + 1; i++) {
      const p = palat.get(i + ',' + j), nakyvissa = i >= i0 && i <= i1 && j >= j0 && j <= j1;
      if (!p) { if (nakyvissa) teePala(i, j); else if (!ennakko) ennakko = [i, j]; }
      // vanhentuneet ja näkymän ulkopuoliset palat yksi kuvaa kohti, ettei mikään kuva veny
      else if (p.versio !== versio && !vanhaTehty && nakyvissa) { vanhaTehty = true; teePala(i, j); }
    }
    if (ennakko && !vanhaTehty) teePala(ennakko[0], ennakko[1]);
    for (const [k, p] of palat) {
      if (p.i < i0 - 1 || p.i > i1 + 1 || p.j < j0 - 1 || p.j > j1 + 1) palat.delete(k);
      else if (p.i >= i0 && p.i <= i1 && p.j >= j0 && p.j <= j1) g.drawImage(p.c, p.i * PALA + ox, p.j * PALA + oy);
    }
    const autot = [{ x: oma.x, y: oma.y, d: oma.d, auto: P.auto, hahmo: P.figure, nimi: '' }];
    for (const m of muut.values()) {
      const ika = (nyt - m.saatu) / 1000, k = Math.min(1, dt * 12);
      m.nx += (m.x + m.vx * ika - m.nx) * k; m.ny += (m.y + m.vy * ika - m.ny) * k;
      autot.push({ x: m.nx, y: m.ny, d: m.d, auto: m.auto, hahmo: m.hahmo, nimi: m.nimi });
    }
    // auton kohta piirretään päälle uudestaan: tausta, taaemmat esineet, auto, edessä olevat. Päällekkäiset autot samassa alueessa.
    const alueet = [];
    for (const a of autot.sort((p, q) => p.x + p.y - q.x - q.y)) {
      const s = autoKuva(a.auto, a.hahmo, a.d); if (!s) continue;
      const [fx, fy] = jalki(a.d), [px, py] = iso(a.x - (fx - 1) / 2, a.y - (fy - 1) / 2);
      const k = { c: s.c, x: Math.round(px + s.x0), y: Math.round(py + s.y0), nimi: a.nimi, bx0: a.x - fx / 2 + 0.5, bx1: a.x + fx / 2 + 0.5, by0: a.y - fy / 2 + 0.5, by1: a.y + fy / 2 + 0.5 };
      const alue = { x: k.x, y: k.y, w: s.c.width, h: s.c.height, autot: [k] };
      for (let n = alueet.length - 1; n >= 0; n--) {
        const b = alueet[n];
        if (alue.x >= b.x + b.w || b.x >= alue.x + alue.w || alue.y >= b.y + b.h || b.y >= alue.y + alue.h) continue;
        const x2 = Math.max(alue.x + alue.w, b.x + b.w), y2 = Math.max(alue.y + alue.h, b.y + b.h);
        alue.x = Math.min(alue.x, b.x); alue.y = Math.min(alue.y, b.y); alue.w = x2 - alue.x; alue.h = y2 - alue.y;
        alue.autot = b.autot.concat(alue.autot); alueet.splice(n, 1);
      }
      alueet.push(alue);
    }
    for (const r of alueet) {
      g.save();
      g.setTransform(1, 0, 0, 1, ox, oy);
      g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
      piirraAlue(g, r, r.autot);
      g.restore();
    }
    g.font = 'bold 12px Arial'; g.textAlign = 'center';
    for (const r of alueet) for (const k of r.autot) {
      if (!k.nimi) continue;
      const sx = k.x + ox + k.c.width / 2, sy = k.y + oy;
      g.fillStyle = '#000'; g.fillText(k.nimi, sx + 1, sy - 3); g.fillStyle = '#fff'; g.fillText(k.nimi, sx, sy - 4);
    }

    const rivit = ['Ajopeli' + (P.id ? ', pelaajia ' + (muut.size + 1) : ', yksin'), 'nopeus ' + Math.hypot(oma.vx, oma.vy).toFixed(1), 'WASD aja, R kisa, C auto'];
    if (P.kisa && nyt < P.kisa.alku) rivit.push('lähtöön ' + Math.ceil((P.kisa.alku - nyt) / 1000));
    else if (P.kisa && !P.kisa.valmis) rivit.push('tarkistuspiste ' + (P.kisa.seuraava + 1) + '/' + pisteet.length);
    P.tulokset.forEach((t, i) => rivit.push((i + 1) + '. ' + t.nimi + ' ' + (t.ms / 1000).toFixed(2) + ' s'));
    const s = rivit.join(String.fromCharCode(10));
    if (teksti.textContent !== s) { teksti.style.whiteSpace = 'pre'; teksti.textContent = s; }
  }
  P.raf = requestAnimationFrame(ruutu);
  nappi.hidden = true;
  yhdista(0);
}

function lopeta() {
  const P = peli; if (!P) return;
  peli = null;
  cancelAnimationFrame(P.raf); clearInterval(P.lahetys); clearInterval(P.luku); P.irrota();
  if (P.ws) { P.ws.onclose = null; P.ws.onmessage = null; P.ws.close(); }
  P.kangas.remove(); P.paneeli.remove(); nappi.hidden = false;
}

const nappi = document.createElement('button');
nappi.id = 'a1259-aja';
nappi.textContent = 'Aja';
nappi.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);background:#3c8c3c;color:#fff;border:2px solid #000;border-radius:6px;padding:6px 18px;font:bold 15px Ubuntu,Arial,sans-serif;cursor:pointer;z-index:999';
nappi.onclick = () => { nappi.blur(); aloita(); };
document.body.appendChild(nappi);

const rajapinta = w.a1259 = {
  aloita, lopeta, virheet,
  get peli() { return peli; },
  pura() { if (suljettu) return; suljettu = true; lopeta(); nappi.remove(); if (w.a1259 === rajapinta) delete w.a1259; },
};
return () => rajapinta.pura();
