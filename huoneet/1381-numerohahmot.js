// Huone 1381: pelaajanumero huoneen omiin hahmoihin. 1381-numerot.js piirtää numeron kuvaan; tämä vaihtaa sen hahmon
// vartalokuvan tilalle heti pelin oman päivityksen jälkeen. Vain oma näkymä, ei paketteja.
// Peli piirtää hahmon kehykset kahdeksaan kierrätettävään kuvaan: sama kuvaolio näyttää myöhemmin eri askeleen ja suunnan.
// Siksi kehys tunnetaan pelin omasta avaimesta (_frameTextures), ei kuvaoliosta.
'use strict';
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== 1381) return () => {};
if (w.squidNumeroHahmot && typeof w.squidNumeroHahmot.pois === 'function') w.squidNumeroHahmot.pois();

const KAT_HAHMOT = 100;
const TYO_MS = 6; // uusien kuvien teko yhdessä ruudussa: kierroksen alussa kaikki lähtevät yhtä aikaa
const TARKISTUS_MS = 250; // numero tai asu vaihtui, tai hahmo tuli huoneeseen
const koukut = new Map();   // visualization -> koukku
let lahteet = new WeakMap(); // hahmon _avatarImage -> Map(pelin kehysavain -> { id, c, suunta, asento })
let valmiit = new Map();    // kehys|numero|suunta|asento -> tekstuuri
let omat = new WeakSet();
let seuraavaKehys = 1;
let ruutu = null, tyoMs = 0; // nykyinen ruutu (pelin aika) ja siinä jo käytetty työaika
const mittari = { luettu: 0, luettuMs: 0, tehty: 0, tehtyMs: 0, maxMs: 0, virheet: 0, ohitettu: 0, siirretty: 0 };

let piirtaja = null; // sama haku kuin 1381-tv.js: lattian kuvan kuuntelijalta
const renderoija = () => {
  if (piirtaja) return piirtaja;
  try {
    const rc = e.getRoomInstanceRenderingCanvas(huone, 1);
    const lattia = rc._display.children.find((q) => /^plane\.floor@/.test(q.tag || ''));
    const osuma = [].concat(lattia.texture.source._events.update || []).map((l) => l && l.context).find((q) => q && q._renderer);
    piirtaja = osuma ? osuma._renderer : null;
  } catch (err) { piirtaja = null; }
  return piirtaja;
};
const paivita = (v, s) => {
  if (s.increaseUpdateCounter) s.increaseUpdateCounter();
  if (v.updateSpriteCounter !== undefined) v.updateSpriteCounter++;
};
const s0 = (k, kehys) => (k.viime && k.viime.width === kehys.width && k.viime.height === kehys.height && !k.viime.destroyed ? k.viime : null);
const kehysavain = (a, kehys) => {
  for (const [avain, t] of a._frameTextures || []) if (t === kehys) return avain;
  return null;
};
// Numeroitu kuva pelin kehyksestä tai null, jos kuvaa ei voi lukea (hahmon osat latautuvat vielä).
const numeroi = (k, kehys) => {
  const v = k.vis, a = v._avatarImage, api = w.squidNumerot, r = renderoija();
  if (!a || !api || !r || (a.isPlaceholder && a.isPlaceholder()) || !a._activeTextureCached || a._activeTexture !== kehys) { mittari.ohitettu++; return null; }
  const ka = kehysavain(a, kehys);
  if (ka == null || a._changes) { // kuva on vielä edellisestä askeleesta tai suunnasta
    mittari.ohitettu++;
    return s0(k, kehys);
  }
  let omatKehykset = lahteet.get(a);
  if (!omatKehykset) lahteet.set(a, omatKehykset = new Map());
  const nytSuunta = ((Number(a._mainDirection) || 0) % 8 + 8) % 8, nytAsento = v._posture || 'std', la = ka + '|' + nytSuunta + '|' + nytAsento;
  let l = omatKehykset.get(la);
  if (tyoMs >= TYO_MS && !(l && valmiit.has([l.id, k.tila.numero, l.suunta, l.asento].join('|')))) {
    // Tämän ruudun työaika on käytetty: näytetään edellinen kuva, ja uusi tehdään seuraavissa ruuduissa
    mittari.siirretty++;
    if (k.viimeAsento === nytSuunta + '|' + nytAsento) { const ed = s0(k, kehys); if (ed) return ed; } // sama suunta ja asento: vain askel myöhässä
  }
  const alku = performance.now();
  if (!l) {
    const t0 = performance.now();
    l = { id: seuraavaKehys++, c: r.texture.generateCanvas(kehys), suunta: nytSuunta, asento: nytAsento };
    if (omatKehykset.size >= 160) omatKehykset.clear();
    omatKehykset.set(la, l);
    mittari.luettu++;
    mittari.luettuMs += performance.now() - t0;
  }
  const { suunta, asento } = l;
  const avain = [l.id, k.tila.numero, suunta, asento].join('|');
  let t = valmiit.get(avain);
  if (!t) {
    const t0 = performance.now();
    const c = api.piirraKuva(l.c, k.tila.numero, suunta, { asento });
    if (!c) return null;
    t = kehys.constructor.from({ resource: c, resolution: api.S || 2 });
    t.source.scaleMode = kehys.source.scaleMode;
    omat.add(t);
    valmiit.set(avain, t);
    const ms = performance.now() - t0;
    mittari.tehty++;
    mittari.tehtyMs += ms;
    mittari.maxMs = Math.max(mittari.maxMs, ms);
    tyoMs += performance.now() - alku;
  }
  k.viime = t;
  k.viimeAsento = suunta + '|' + asento;
  return t;
};
const pue = (k) => {
  const s = k.vis.sprites && k.vis.sprites[0];
  if (!s || !s.texture) return;
  if (!omat.has(s.texture)) k.kehys = s.texture;
  let uusi = k.kehys;
  if (k.tila && k.kehys) {
    try { uusi = numeroi(k, k.kehys) || k.kehys; } catch (err) { mittari.virheet++; mittari.virhe = String(err); }
  }
  if (uusi && s.texture !== uusi) { s.texture = uusi; paivita(k.vis, s); }
};
const koukuta = (o) => {
  const vis = o.visualization;
  const k = { vis, alku: vis.update, tila: null, kehys: null, pois: false };
  k.oma = function (...muut) {
    if (muut[1] !== ruutu) { ruutu = muut[1]; tyoMs = 0; }
    const tulos = k.alku.apply(this, muut);
    if (!k.pois && (k.tila || k.kehys)) pue(k);
    return tulos;
  };
  vis.update = k.oma;
  koukut.set(vis, k);
  return k;
};
const irrota = (k) => {
  k.tila = null;
  k.viime = null;
  pue(k);
  k.pois = true;
  if (k.vis.update === k.oma) k.vis.update = k.alku;
  koukut.delete(k.vis);
};

const nimiOliolle = (id) => {
  const testi = w.squid1369Testi, t = testi && typeof testi.tiedot === 'function' && testi.tiedot(id);
  if (t) return t.name;
  try {
    const s = Object.getOwnPropertyDescriptor(e, '_roomSessionManager').value.getSession(huone);
    const u = s.userDataManager.getUserDataByIndex(id);
    return u && u.name;
  } catch (err) { return null; }
};
const numerot = new Map(); // objectId -> pelaajan numero; telkkari kysyy tästä
const tarkista = () => {
  tyoMs = 0;
  const peli = w.squid1369Peli, q = peli && typeof peli.tila === 'function' ? peli.tila() : null, api = w.squidNumerot;
  const pelaajat = new Map((q && q.pelaajat || []).map((p) => [String(p.nimi), p]));
  const elossa = new Set();
  numerot.clear();
  for (const o of e.getRoomObjects(huone, KAT_HAHMOT) || []) {
    const vis = o && o.visualization;
    if (!vis || typeof vis.update !== 'function' || !vis._figure) continue;
    const p = pelaajat.get(String(nimiOliolle(o.id)));
    const on = api && p && !p.vartija && Number.isInteger(p.numero) && api.onkoVerkkari({ figure: vis._figure, sex: vis._gender });
    if (on) numerot.set(o.id, p.numero);
    let k = koukut.get(vis);
    if (!k && !on) continue;
    elossa.add(vis);
    if (!k) k = koukuta(o);
    if ((k.tila ? k.tila.numero : null) === (on ? p.numero : null)) continue;
    k.tila = on ? { numero: p.numero } : null;
    pue(k);
  }
  for (const [vis, k] of koukut) if (!elossa.has(vis)) irrota(k);
};
// Uusi peli jakaa uudet numerot: vanhojen numeroiden kuvat vapautetaan, kun yksikään hahmo ei enää käytä niitä.
const siivoa = () => {
  const kaytossa = new Set([...koukut.values()].filter((k) => k.tila).map((k) => String(k.tila.numero)));
  for (const [avain, t] of valmiit) {
    if (kaytossa.has(avain.split('|')[1])) continue;
    if ([...koukut.values()].some((k) => k.viime === t)) continue;
    valmiit.delete(avain);
    t.destroy(true);
  }
};
// Numeroiden muodot valmiiksi pelin taustalla: muuten ne laskettaisiin kaikki kierroksen alussa, kun joukko lähtee liikkeelle.
let lammitys = null;
const lammitaSeuraava = () => {
  lammitys = null;
  const api = w.squidNumerot;
  let tehtiin = false;
  try { tehtiin = Boolean(api && typeof api.lammita === 'function' && !document.hidden && api.lammita(numerot.values())); } catch (err) {}
  lammitys = setTimeout(lammitaSeuraava, tehtiin ? 30 : 500);
};
lammitaSeuraava();
const ajastin = setInterval(tarkista, TARKISTUS_MS);
const siivous = setInterval(siivoa, 10000);
const pois = () => {
  clearInterval(ajastin);
  clearInterval(siivous);
  clearTimeout(lammitys);
  for (const k of [...koukut.values()]) irrota(k);
  for (const t of valmiit.values()) t.destroy(true);
  valmiit.clear();
  if (w.squidNumeroHahmot === rajapinta) delete w.squidNumeroHahmot;
};
const rajapinta = w.squidNumeroHahmot = { pois, tarkista, numero: (id) => (numerot.has(id) ? numerot.get(id) : null), kuvat: () => [...valmiit].map(([avain, t]) => ({ avain, c: t.source.resource })), tilastot: () => ({ ...mittari, hahmoja: koukut.size, kuvia: valmiit.size }) };
return pois;
