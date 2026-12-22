// Huone 1167, peli v5: äänet (työ 4). Kaikki syntetisoidaan WebAudiolla (ei Mojangin ääniä). Ei pelisääntöjä: äänet seuraavat
//   palvelimen tapahtumia ja mobien tiloja (viestimuodot: re-lab tmp/minecraft/v5/viestimuodot.md).
//   Kaikki taajuudet, kestot ja voimakkuudet ovat ulkonäköarvoja.
'use strict';
const AVAIN = 'kupla.1167.mykka';
const alusta = () => {
const mc5 = window.mc5;
if (window.mc5aanet) window.mc5aanet.pois();

// [laji, taajuus alussa, taajuus lopussa, kesto s, voimakkuus, viive s]; laji 'kohina' = suodatettu kohina (taajuus = suotimen rajataajuus)
const AANET = {
  zombi: [['sawtooth', 110, 70, 0.6, 0.25], ['sawtooth', 85, 60, 0.4, 0.15, 0.15]],
  luuranko: [['kohina', 3000, 2000, 0.05, 0.3], ['kohina', 2500, 1800, 0.05, 0.25, 0.08], ['kohina', 3500, 2500, 0.04, 0.2, 0.17]],
  jousi: [['triangle', 500, 120, 0.15, 0.3]],
  sihina: [['kohina', 6000, 9000, 1.5, 0.25]],   // Creeper.wiki rivi 72: sytytys 1,5 s
  rajahdys: [['kohina', 1200, 80, 1.2, 0.9], ['sine', 90, 30, 0.8, 0.7]],
  hamahakki: [['kohina', 4500, 3000, 0.12, 0.2], ['square', 220, 180, 0.08, 0.08, 0.1]],
  osuma: [['square', 180, 90, 0.1, 0.25]],
  vahinko: [['square', 300, 120, 0.18, 0.35]],
  nuoli: [['kohina', 2500, 900, 0.18, 0.2]],
  louhinta: [['kohina', 900, 500, 0.07, 0.3]],
  hajoaa: [['kohina', 1500, 300, 0.25, 0.45]],
  syo: [['kohina', 1000, 700, 0.08, 0.3], ['kohina', 900, 600, 0.08, 0.3, 0.14], ['kohina', 1100, 700, 0.08, 0.3, 0.28]],
  molskahdus: [['kohina', 2000, 300, 0.4, 0.35]],
  nykays: [['sine', 300, 700, 0.12, 0.35], ['kohina', 1500, 800, 0.15, 0.2, 0.05]],
};
const MOBIAANI = { zombi: 'zombi', vauvazombi: 'zombi', luuranko: 'luuranko', creeper: null, hamahakki: 'hamahakki' };   // creeper on hiljaa ennen sihinää (Creeper.wiki)
const YMPARI_MS = [4000, 12000];   // ulkonäköarvo: mobin satunnaisen äännähdyksen väli

let suljettu = false, ac = null, puskuri = null;
let mykka = false; try { mykka = localStorage.getItem(AVAIN) === '1'; } catch (x) {}
const puhdistus = [];
const mobit = new Map();      // id -> { laji, tila, p, seuraava }
let pelaajat = [], piilotetut = null, hp = null, nalka = null;
const omaId = () => mc5.omaId && mc5.omaId();

// Selaimen sääntö (ulkoinen raja): AudioContext vasta käyttäjän eleestä.
const ELEET = ['pointerdown', 'keydown', 'touchend'];
const ele = () => {
  const A = window.AudioContext || window.webkitAudioContext; if (!A || suljettu) return;
  if (!ac) { try { ac = new A(); } catch (x) { return; } }
  if (ac.state === 'suspended') { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); }
};
for (const t of ELEET) { window.addEventListener(t, ele, true); puhdistus.push(() => window.removeEventListener(t, ele, true)); }

const kohina = () => {
  if (puskuri) return puskuri;
  puskuri = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = puskuri.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return puskuri;
};
// Voimakkuus etäisyyden mukaan omaan avatariin (ulkonäköarvo); ei katkaisuetäisyyttä.
const vaimennus = p => {
  if (!p || !Number.isFinite(p.x)) return 1;
  const oma = omaPaikka() || pelaajat.find(q => q.id === omaId() && Number.isFinite(q.x));
  return oma ? 1 / (1 + Math.hypot(p.x - oma.x, p.y - oma.y, (p.z || 0) - (oma.z || 0)) / 8) : 1;
};
const soita = (nimi, p) => {
  const a = AANET[nimi]; if (!a || !ac || mykka || suljettu) return;
  const v = vaimennus(p);
  try {
    for (const [laji, f0, f1, kesto, voima, viive = 0] of a) {
      const t = ac.currentTime + viive, g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(voima * v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + kesto);
      g.connect(ac.destination);
      let s, taajuus;
      if (laji === 'kohina') {
        s = ac.createBufferSource(); s.buffer = kohina();
        const f = ac.createBiquadFilter(); f.type = 'lowpass'; taajuus = f.frequency; s.connect(f); f.connect(g);
      } else { s = ac.createOscillator(); s.type = laji; taajuus = s.frequency; s.connect(g); }
      taajuus.setValueAtTime(f0, t); taajuus.exponentialRampToValueAtTime(f1, t + kesto);
      s.start(t); s.stop(t + kesto);
    }
  } catch (x) {}
};
// oma avatar huoneesta (etäisyyden mittapiste)
const omaPaikka = () => {
  const e = window.NitroDevTools && window.NitroDevTools.roomEngine, id = omaId();
  try {
    const sm = e && e._roomSessionManager, s = sm && sm.getSession(1167), ud = s && s.userDataManager;
    for (const o of (ud && e.getRoomObjects(1167, 100)) || []) { const u = o.id >= 0 && ud.getUserDataByIndex(o.id); if (u && u.webID === id) return o.getLocation(); }
  } catch (x) {}
  return null;
};

const arvo = () => Date.now() + YMPARI_MS[0] + Math.random() * (YMPARI_MS[1] - YMPARI_MS[0]);
const ota = m => {
  if (!m || suljettu) return;
  if (Array.isArray(m.pelaajat)) pelaajat = m.pelaajat;
  if (Array.isArray(m.mobit)) {
    const nahdyt = new Set();
    for (const r of m.mobit) {
      const [id, laji, x, y, z] = r, tila = r[10], p = { x, y, z };
      nahdyt.add(id);
      let q = mobit.get(id);
      if (!q) { mobit.set(id, q = { laji, tila: null, seuraava: arvo() }); if (tila === 'nousee') soita(MOBIAANI[laji], p); }
      if (q.tila !== tila) {
        if (tila === 'sihisee') soita('sihina', p);
        else if (tila === 'kuolee') soita(MOBIAANI[laji] || 'osuma', p);
        else if (tila === 'lyo') soita(MOBIAANI[laji], p);
      }
      q.tila = tila; q.p = p;
    }
    for (const id of [...mobit.keys()]) if (!nahdyt.has(id)) mobit.delete(id);
  }
  if (Array.isArray(m.poistetut)) for (const id of m.poistetut) mobit.delete(id);
  if (Array.isArray(m.piilotetut)) {
    if (piilotetut && m.piilotetut.some(id => !piilotetut.has(id))) soita('hajoaa');
    piilotetut = new Set(m.piilotetut);
  }
  for (const q of m.tapahtumat || []) {
    if (q.e === 'nuoli') { soita('jousi', q.lahto); soita('nuoli', q.kohde); }
    else if (q.e === 'rajahdys') soita('rajahdys', q);
    else if (q.e === 'osuma') { if (!q.pelaaja) { const z = mobit.get(q.id); soita('osuma', z && z.p); } else if (q.id !== omaId()) soita('osuma'); }   // oma vahinko: 'oma'-viestin hp
    else if (q.e === 'halkeama') { if (q.vaihe !== null && q.vaihe !== undefined) soita('louhinta'); }
    else if (q.e === 'koho') { if (!q.pois) soita('molskahdus', q); }
    else if (q.e === 'nykays') { if (q.id === omaId()) soita('nykays'); }
    else if (q.e === 'syo') { if (q.id !== omaId()) soita('syo'); }   // oma syöminen: 'oma'-viestin nälkä
  }
};
const oma = o => {
  if (!o || suljettu) return;
  if (Number.isFinite(o.hp)) { if (hp !== null && o.hp < hp) soita('vahinko'); hp = o.hp; }
  if (Number.isFinite(o.nalka)) { if (nalka !== null && o.nalka > nalka) soita('syo'); nalka = o.nalka; }
};
const tikki = () => {
  const t = Date.now();
  for (const q of mobit.values()) if (t >= q.seuraava) { q.seuraava = arvo(); if (MOBIAANI[q.laji] && q.tila !== 'kuolee') soita(MOBIAANI[q.laji], q.p); }
};
const ajastin = setInterval(tikki, 250); puhdistus.push(() => clearInterval(ajastin));   // mc5 'kehys' -väli (suunnitelma 3.3)

puhdistus.push(mc5.on('tila', ota), mc5.on('muutos', ota), mc5.on('oma', oma));
if (mc5.tila && mc5.tila()) { const t = mc5.tila(); ota(Object.assign({}, t, { tapahtumat: [] })); }
if (mc5.oma && mc5.oma()) oma(mc5.oma());

const pois = () => {
  if (suljettu) return;
  suljettu = true;
  for (const f of puhdistus.splice(0)) try { f(); } catch (x) {}
  if (ac) { try { const p = ac.close(); if (p && p.catch) p.catch(() => {}); } catch (x) {} ac = null; }
  mobit.clear();
  if (window.mc5aanet === api) delete window.mc5aanet;
};
const api = window.mc5aanet = {
  soita,
  mykista: v => { mykka = !!v; try { localStorage.setItem(AVAIN, mykka ? '1' : '0'); } catch (x) {} },
  mykistetty: () => mykka,
  pois,
};
if (mc5.siivous) mc5.siivous(pois);
return pois;
};
// ---- osarekisteri: ydin käynnistää osan uudelleen aina, kun uusi ydin syntyy (moottori päivittää vain muuttuneen tiedoston)
const osat = window.mc5Osat = window.mc5Osat || {};
let pura = null;
const pysayta = () => { const f = pura; pura = null; if (f) f(); };
const kaynnista = () => { pysayta(); pura = alusta(); };
osat.aanet = kaynnista;
if (window.mc5) kaynnista();
return () => { if (osat.aanet === kaynnista) delete osat.aanet; pysayta(); if (window.mc5Osat === osat && !Object.keys(osat).length) delete window.mc5Osat; };
