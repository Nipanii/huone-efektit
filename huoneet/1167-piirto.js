// @peili
// Huone 1167, peli v5: mobien, nuolten, räjähdysten, soihtujen, kohon, halkeamien ja maahan asetettujen palikoiden piirto (työ 4).
//   Ei pelisääntöjä: kaikki tulee palvelimelta (viestimuodot: re-lab tmp/minecraft/v5/viestimuodot.md). Ei kalustepaketteja:
//   omat kuvat ovat paikallisia hahmo-olioita, joiden sprite korvataan (v4 1167.js), ja kalusteita vain piilotetaan omassa näkymässä.
//   Pelissä tila tulee window.mc5:stä (1167-ydin.js). Huonechat-sivulla (peili) mc5:ttä ei ole: skripti avaa itse lukuyhteyden.
'use strict';
const HUONE = 1167;
const ASETUS = {
  // Sama palvelin kahdella nimellä (1167-ydin.js palvelimet): DNS-estolista voi estää sslip.io:n. Polut: suunnitelma 3.5
  palvelimet: ['https://49-12-45-218.sslip.io', 'https://static.218.45.12.49.clients.your-server.de'],
  kuvat: 'https://nipanii.github.io/huone-efektit/kuvat/',
  asu: 'hd-180-1',                   // v4 soihtu: kevyin hahmo, koska spritet korvataan
  nousuMs: 1000,                     // v4 nousuMs = zombit-jaettu.js alkuTaukoMs 1000 (käytössä vain jos viestin kesto puuttuu)
  kaatuuMs: 1400,                    // zombit-jaettu.js ASETUS.ase.ruumisMs (käytössä vain jos viestin kesto puuttuu)
  sihinaMs: 1500,                    // Creeper.wiki rivi 72: 1,5 s (käytössä vain jos viestin kesto puuttuu)
  soihtuValo: 14,                    // Minecraft Wiki "Light": soihtu 14 (1167.js ASETUS.valo.soihtu)
  osumaMs: 250, osumaVari: 0xff5050, // ulkonäköarvo (v4)
  liekkiMs: 250, liekki: [0xff8c30, 0xffd060],   // ulkonäköarvo (v4)
  valahdysMs: 150,                   // ulkonäköarvo: creeperin välkkeen puolijakso
  laukaisuMs: 250,                   // ulkonäköarvo: luurangon laukaisuruutu
  rajahdysRuutuMs: 100,              // ulkonäköarvo
  savuRuutuMs: 200,                  // ulkonäköarvo
  nykaysMs: 500, nykaysPx: 6,        // ulkonäköarvo
  // puuttuvan arkin paikalla sävytetty zombiarkki (ulkonäköarvot)
  korvausVari: { luuranko: 0xe8e8e8, creeper: 0x70ff70, hamahakki: 0x905050 },
};
// sarakkeet: kuvat/1167-<laji>.json (he-kuvat); zombi: 1167-zombi.png (v4)
const SARAKE = { seiso: 0, kavele: 1, toiminto: 5, kaatuu1: 6, kaatuu2: 7, lisa: 8, valahdys: 9 };
const ARKIT = ['zombi', 'luuranko', 'creeper', 'hamahakki'];

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
if (!e) return () => {};
// Ilman ydintä (peili, tai tiedosto latautui ennen ydintä) piirto lukee palvelinta itse; uusi ydin käynnistää sen uudelleen pelitilaan.
const alusta = () => {
const mc5 = window.mc5 || null;
if (window.mc5piirto) window.mc5piirto.pois();   // uudelleenlataus korvaa vanhan

const puhdistus = [];
let suljettu = false, ero = 0;
const nyt = () => (mc5 && mc5.nyt ? mc5.nyt() : Date.now() + ero);   // palvelimen kello (pelissä ytimen arvio)
const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };

// ---- kuvat
const kuvat = {};   // nimi -> Image (vasta kun latautunut)
const json = {};    // 'esineet' | 'pienet' -> sisältö
const lataaKuva = nimi => {
  if (typeof Image !== 'function') return;
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => { if (!suljettu) kuvat[nimi] = im; };
  im.onerror = () => {};   // puuttuva arkki: korvaava piirto (mobiKuva) tai ei mitään
  im.src = ASETUS.kuvat + '1167-' + nimi + '.png';
};
for (const n of [...ARKIT, 'esineet', 'pienet']) lataaKuva(n);
for (const n of ['esineet', 'pienet']) Promise.resolve().then(() => fetch(ASETUS.kuvat + '1167-' + n + '.json')).then(v => (v.ok ? v.json() : null)).then(j => { if (j) json[n] = j; }).catch(() => {});

const uusiKanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ruutuMuisti = new Map(), tekstuuriMuisti = new Map(), kuvakeMuisti = new Map();
let TekstuuriLuokka = null;
const rajat = (nimi, rivi, sarake) => {   // ruudun näkyvä alue (tyhjä pois, ettei osumalaatikko ole 128x128)
  const avain = nimi + ':' + rivi + ':' + sarake; let r = ruutuMuisti.get(avain); if (r) return r;
  r = { x: 0, y: 0, w: 128, h: 128 };
  try {
    const c = uusiKanvas(128, 128), g = c.getContext('2d'); g.drawImage(kuvat[nimi], sarake * 128, rivi * 128, 128, 128, 0, 0, 128, 128);
    const d = g.getImageData(0, 0, 128, 128).data; let x0 = 128, y0 = 128, x1 = -1, y1 = -1;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if (d[(y * 128 + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= 0) r = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  } catch (x) {}
  ruutuMuisti.set(avain, r); return r;
};
// Kuva = { avain, w, h, ox, oy, piirra(g) }. Arkin solu 128x128, ankkuri (64,96) = jalkojen ruudun yläpinnan keskipiste.
const arkkiKuva = (nimi, rivi, sarake, nakyy, scale) => {
  const r = rajat(nimi, rivi, sarake), k = scale / 64, h = Math.max(1, Math.round(r.h * nakyy)), w = Math.max(1, Math.round(r.w * k)), hk = Math.max(1, Math.round(h * k));
  return { avain: nimi + ':' + rivi + ':' + sarake + ':' + h + ':' + scale, w, h: hk,
    piirra: g => g.drawImage(kuvat[nimi], sarake * 128 + r.x, rivi * 128 + r.y, r.w, h, 0, 0, w, hk),
    ox: Math.round((r.x - 64) * k), oy: Math.round((r.y - 96 + (r.h - h)) * k) };
};
// 1167-pienet: nimi -> [x, y, w, h, ankkuri_x, ankkuri_y]
const pieniKuva = (nimi, scale, dy = 0) => {
  const q = json.pienet && json.pienet.kuvat[nimi]; if (!q || !kuvat.pienet) return null;
  const [x, y, w, h, ax, ay] = q, k = scale / 64, lw = Math.max(1, Math.round(w * k)), lh = Math.max(1, Math.round(h * k));
  return { avain: 'p:' + nimi + ':' + scale, w: lw, h: lh, ox: Math.round(-ax * k), oy: Math.round((dy - ay) * k),
    piirra: g => g.drawImage(kuvat.pienet, x, y, w, h, 0, 0, lw, lh) };
};
const kuvake = nimi => {
  let c = kuvakeMuisti.get(nimi); if (c) return c;
  const j = json.esineet, q = j && Object.prototype.hasOwnProperty.call(j.esineet, nimi) ? j.esineet[nimi] : null;
  if (!q || !kuvat.esineet) return null;
  const [w, h] = j.ruutu; c = uusiKanvas(w, h);
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(kuvat.esineet, q[0] * w, q[1] * h, w, h, 0, 0, w, h);
  kuvakeMuisti.set(nimi, c); return c;
};
const soihtuKuva = (scale, ox, oy) => {   // v4 piirraSoihtu; 2x2 px = yksi Minecraft-pikseli
  const k = scale / 64, v = Math.floor(Date.now() / 250) % 2;   // ulkonäköarvo: liekin välke
  return { avain: 's:' + v + ':' + scale, w: Math.max(1, Math.round(12 * k)), h: Math.max(1, Math.round(30 * k)), ox: Math.round((ox - 6) * k), oy: Math.round((oy - 30) * k),
    piirra: g => { g.scale(k, k);
      g.fillStyle = '#6b4a24'; g.fillRect(4, 12, 4, 18); g.fillStyle = '#8a6434'; g.fillRect(4, 12, 2, 18);
      g.fillStyle = '#ff9a1f'; g.fillRect(2, v ? 4 : 6, 8, v ? 8 : 6); g.fillStyle = '#ffe566'; g.fillRect(4, v ? 6 : 8, 4, 4); } };
};
// Maahan asetettu työpöytä tai uuni: yhden palikan kuutio (64x64 px zoomilla 1), etutahkoilla kuvake. Värit ulkonäköarvoja.
const palikkaKuva = (tavara, scale) => {
  const ic = kuvake(tavara), k = scale / 64, w = Math.max(1, Math.round(64 * k));
  return { avain: 'k:' + tavara + ':' + (ic ? 1 : 0) + ':' + scale, w, h: w, ox: Math.round(-32 * k), oy: Math.round(-48 * k),
    piirra: g => { g.scale(k, k);
      const tahko = (vari, p) => { g.fillStyle = vari; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
      const uuni = tavara === 'furnace';
      tahko(uuni ? '#a0a0a0' : '#b8864e', [32, 0, 64, 16, 32, 32, 0, 16]);
      tahko(uuni ? '#6e6e6e' : '#8a6434', [0, 16, 32, 32, 32, 64, 0, 48]);
      tahko(uuni ? '#585858' : '#6b4a24', [32, 32, 64, 16, 64, 48, 32, 64]);
      if (ic) { g.save(); g.transform(2, 1, 0, 2, 0, 16); g.drawImage(ic, 0, 0, 16, 16); g.restore(); }
    } };
};

// ---- olioallas (v4: koukuta + korvaa + addRoomObjectUser negatiivisella tunnuksella)
const oliot = new Map();   // avain -> { g, x, y, z, piirra(scale), savy, varjo, vis, alku, koukku }
let seuraavaG = -710001, Vektori = null, kehysMs = 0;
const tilasto = { kehyksia: 0, piirtoMsYht: 0, piirtoMsMax: 0, olioita: 0,
  nollaa() { this.kehyksia = 0; this.piirtoMsYht = 0; this.piirtoMsMax = 0; } };
const paivitetty = s => { if (s.increaseUpdateCounter) s.increaseUpdateCounter(); };
const korvaa = (vis, kuva, varjo) => {
  const sp = vis.sprites, s = sp && sp[0]; if (!s) return;
  let muuttui = false;
  if (!TekstuuriLuokka) { const t = s.texture && s.texture.constructor; if (!t || typeof t.from !== 'function') return; TekstuuriLuokka = t; }
  if (!kuva) { if (s.visible) { s.visible = false; paivitetty(s); muuttui = true; } }
  else {
    let tex = tekstuuriMuisti.get(kuva.avain);
    if (!tex) { const c = uusiKanvas(kuva.w, kuva.h), g = c.getContext('2d'); g.imageSmoothingEnabled = false; kuva.piirra(g); tex = TekstuuriLuokka.from(c); tekstuuriMuisti.set(kuva.avain, tex); }
    if (s.texture !== tex || s.offsetX !== kuva.ox || s.offsetY !== kuva.oy || !s.visible) { s.texture = tex; s.offsetX = kuva.ox; s.offsetY = kuva.oy; s.visible = true; paivitetty(s); muuttui = true; }
  }
  // sprite 1 = hahmon varjo (mobeilla jää); loput (puhekupla, efektit) piiloon
  for (let i = varjo ? 2 : 1; i < sp.length; i++) { const q = sp[i]; if (q && q.visible) { q.visible = false; paivitetty(q); muuttui = true; } }
  if (muuttui && vis.updateSpriteCounter !== undefined) vis.updateSpriteCounter++;
};
// Sävy kirjoitetaan vain kun sitä on (tai kun se päättyy), jotta taivas-skriptin valaistus ei riitele joka ruudussa.
const savyta = (q, vis, vari) => {
  if (vari === null && q.savy === null) return;
  const v = vari === null ? 0xffffff : vari;
  for (const s of vis.sprites || []) if (s && s.alpha === 255 && s.blendMode !== 'add' && s.color !== v) { s.color = v; paivitetty(s); if (vis.updateSpriteCounter !== undefined) vis.updateSpriteCounter++; }
  q.savy = vari;
};
const piirraOlio = (q, vis, scale) => {
  const t0 = performance.now();
  try {
    const k = q.piirra(scale);
    if (k !== undefined) { korvaa(vis, k, q.varjo); savyta(q, vis, (k && k.vari) || null); }
  } catch (x) {}
  kehysMs += performance.now() - t0;
};
const koukuta = (q, vis) => {
  if (q.vis === vis || !vis || typeof vis.update !== 'function') return;
  const alku = vis.update;
  q.vis = vis;
  vis.update = function (geometry, ...a) { alku.call(this, geometry, ...a); piirraOlio(q, this, (geometry && geometry.scale) || 64); };
};
const vektori = () => {
  if (Vektori) return Vektori;
  const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
  const o = (e.getRoomObjects(HUONE, 10) || [])[0];
  if (o && o.getLocation) Vektori = o.getLocation().constructor;
  else if (geo && geo.direction) Vektori = geo.direction.constructor;
  return Vektori;
};
const poistaOlio = avain => {
  const q = oliot.get(avain); if (!q) return;
  if (q.g !== null) try { e.removeRoomObjectUser(HUONE, q.g); } catch (x) {}
  oliot.delete(avain);
};
// Luo tai siirtää olion. Luonti uusitaan, jos huone on rakennettu uudestaan (olio kadonnut).
const olio = (avain, p, piirra, varjo = false) => {
  let q = oliot.get(avain);
  if (!q) oliot.set(avain, q = { g: null, x: p.x, y: p.y, z: p.z, savy: null, vis: null });
  if (piirra) { q.piirra = piirra; q.varjo = varjo; }
  const V = vektori(); if (!V) return q;
  try {
    let o = q.g === null ? null : e.getRoomObject(HUONE, q.g, 100);
    if (!o) {
      const g = seuraavaG--;
      if (!e.addRoomObjectUser(HUONE, g, new V(p.x, p.y, p.z), new V(90), 90, 1, ASETUS.asu)) return q;
      q.g = g; q.x = p.x; q.y = p.y; q.z = p.z; q.vis = null; o = e.getRoomObject(HUONE, g, 100);
    } else if (q.x !== p.x || q.y !== p.y || q.z !== p.z) {
      q.x = p.x; q.y = p.y; q.z = p.z;
      e.updateRoomObjectUserLocation(HUONE, q.g, new V(p.x, p.y, p.z), null, false, 0, new V(90), 90, true, false, 16);   // v4 olioTick; skipLocationFix = z pysyy
    }
    if (o) koukuta(q, o.visualization);
    if (o && o.model && /^[scr]:/.test(avain)) o.model.setValue('mc1167_itsevalo', 1);   // soihdut ja räjähdys omaa valoaan: 1167-taivas.js ei tummenna (orkku 22.12.)
  } catch (x) {}
  return q;
};

// ---- pelin tila (palvelimelta)
const mobit = new Map();   // id -> { id, laji, x,y,z, tx,ty,tz, alku, kesto, tila, suunta, hp, tilaAlku, osumaAsti, laukaisuAsti }
let soihdut = [], asetetut = [], pelaajat = [], piilotetut = [], aika = null;
const elaimet = new Set();   // tila piilotetutElaimet ja tapahtuma 'elain' { kaluste, piiloon } (1167-sim-mobit.js)
const nuolet = new Map(), rajahdykset = new Map(), halkeamat = new Map(), kohot = new Map();
let juokseva = 0;

const otaMobit = lista => {
  const t = nyt(), nahdyt = new Set();
  for (const [id, laji, x, y, z, tx, ty, tz, alku, kesto, tila, suunta, hp] of lista) {
    nahdyt.add(id);
    let m = mobit.get(id);
    if (!m) mobit.set(id, m = { id, tila: null, hp, tilaAlku: t, osumaAsti: 0, laukaisuAsti: 0 });
    if (m.tila !== tila) {
      // tilan alku: palvelimen alku, jos askel/tila on ajastettu (kesto), muuten hetki jolloin tila nähtiin
      m.tilaAlku = kesto > 0 && alku > 0 ? alku : t;
      if (m.tila === 'jannittaa') m.laukaisuAsti = t + ASETUS.laukaisuMs;
    }
    if (hp < m.hp) m.osumaAsti = t + ASETUS.osumaMs;
    Object.assign(m, { laji, x, y, z, tx, ty, tz, alku, kesto, tila, suunta: ((suunta | 0) % 8 + 8) % 8, hp });
  }
  for (const id of [...mobit.keys()]) if (!nahdyt.has(id)) { mobit.delete(id); poistaOlio('m:' + id); }
};
const tapahtumat = lista => {
  const t = nyt();
  for (const q of lista || []) {
    if (q.e === 'osuma' && !q.pelaaja) { const m = mobit.get(q.id); if (m) m.osumaAsti = t + ASETUS.osumaMs; }
    else if (q.e === 'nuoli') {
      const dx = q.kohde.x - q.lahto.x, dy = q.kohde.y - q.lahto.y;
      nuolet.set('n:' + (juokseva++), { a: q.lahto, b: q.kohde, alku: q.alku || t, kesto: q.kesto || 0,
        suunta: ((Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) % 8) + 8) % 8 });
      const m = q.ampuja != null && mobit.get(q.ampuja); if (m) m.laukaisuAsti = t + ASETUS.laukaisuMs;
    } else if (q.e === 'rajahdys') rajahdykset.set('r:' + (juokseva++), { x: q.x, y: q.y, z: q.z, alku: t });
    else if (q.e === 'halkeama') { if (q.vaihe === null || q.vaihe === undefined) halkeamat.delete(q.kaluste); else halkeamat.set(q.kaluste, Math.max(0, Math.min(9, q.vaihe | 0))); }   // Breaking.wiki: 10 vaihetta
    else if (q.e === 'koho') { if (q.pois) kohot.delete(q.id); else kohot.set(q.id, { x: q.x, y: q.y, z: q.z, nykaysAsti: 0 }); }
    else if (q.e === 'elain') { if (q.piiloon) elaimet.add(q.kaluste); else elaimet.delete(q.kaluste); piilota(); }
    else if (q.e === 'nykays') { const k = kohot.get(q.id); if (k) k.nykaysAsti = t + ASETUS.nykaysMs; }
  }
};
const ota = m => {
  if (!m || suljettu) return;
  if (Number.isFinite(m.nyt)) ero = m.nyt - Date.now();
  if (m.aika) aika = m.aika;
  if (Array.isArray(m.mobit)) otaMobit(m.mobit);
  if (Array.isArray(m.poistetut)) for (const id of m.poistetut) { mobit.delete(id); poistaOlio('m:' + id); }
  if (Array.isArray(m.soihdut)) soihdut = m.soihdut;
  if (Array.isArray(m.asetetut)) asetetut = m.asetetut;
  if (Array.isArray(m.pelaajat)) { pelaajat = m.pelaajat; for (const id of [...kohot.keys()]) if (!pelaajat.some(p => p.id === id)) kohot.delete(id); }
  if (Array.isArray(m.piilotetut)) { piilotetut = m.piilotetut; piilota(); }
  if (Array.isArray(m.piilotetutElaimet)) { elaimet.clear(); for (const id of m.piilotetutElaimet) elaimet.add(id); piilota(); }   // mobit-moduulin oma avain (koko lista)
  if (m.tapahtumat) tapahtumat(m.tapahtumat);
};

// ---- mobin kuva
const mobiKuva = m => scale => {
  const vauva = m.laji === 'vauvazombi', laji = vauva ? 'zombi' : m.laji;   // vauvazombi: zombin arkki pienennettynä
  const t = nyt(), oma = kuvat[laji] ? laji : (kuvat.zombi ? 'zombi' : null);
  if (!oma) return undefined;   // ei yhtään arkkia: hahmo näkyy sellaisenaan
  const liikkuu = m.kesto > 0 && t < m.alku + m.kesto && (m.tx !== m.x || m.ty !== m.y || m.tz !== m.z);
  let sarake = SARAKE.seiso, nakyy = 1, vari = null;
  if (m.tila === 'nousee') nakyy = Math.max(0, Math.min(1, (t - m.tilaAlku) / (m.kesto > 0 ? m.kesto : ASETUS.nousuMs)));
  else if (m.tila === 'kuolee') sarake = t - m.tilaAlku < (m.kesto > 0 ? m.kesto : ASETUS.kaatuuMs) / 2 ? SARAKE.kaatuu1 : SARAKE.kaatuu2;
  else if (m.tila === 'lyo' && m.laji !== 'creeper' && m.laji !== 'luuranko') sarake = SARAKE.toiminto;
  else if (m.tila === 'jannittaa') sarake = SARAKE.toiminto;
  else if (m.tila === 'sihisee') {
    const osa = (t - m.tilaAlku) / (m.kesto > 0 ? m.kesto : ASETUS.sihinaMs);
    sarake = osa < 0.5 ? SARAKE.toiminto : SARAKE.lisa;
    if (Math.floor((t - m.tilaAlku) / ASETUS.valahdysMs) % 2) sarake = SARAKE.valahdys;
  } else if (liikkuu) sarake = SARAKE.kavele + Math.min(3, Math.max(0, Math.floor((t - m.alku) / m.kesto * 4)));   // yksi kävelykierros ruutua kohden (v4)
  else if (t < m.laukaisuAsti) sarake = SARAKE.lisa;
  if (nakyy <= 0) return null;
  if (oma !== laji) { vari = ASETUS.korvausVari[m.laji] || null; if (sarake > SARAKE.kaatuu2) sarake = sarake === SARAKE.valahdys ? SARAKE.seiso : SARAKE.toiminto; }
  if (m.tila === 'palaa') vari = ASETUS.liekki[Math.floor(t / ASETUS.liekkiMs) % 2];
  if (t < m.osumaAsti) vari = ASETUS.osumaVari;
  const k = arkkiKuva(oma, m.suunta, sarake, nakyy, vauva ? scale * 0.98 / 1.95 : scale);   // Zombie.wiki rivit 14 ja 16: korkeudet
  k.vari = vari;
  return k;
};
const paikka = (m, t) => {
  const p = m.kesto > 0 ? Math.max(0, Math.min(1, (t - m.alku) / m.kesto)) : 1;
  if (m.tila === 'nousee' || m.tila === 'sihisee' || m.tila === 'kuolee') return { x: m.x, y: m.y, z: m.z };   // näissä kesto ajastaa tilaa, ei askelta
  return { x: m.x + (m.tx - m.x) * p, y: m.y + (m.ty - m.y) * p, z: m.z + (m.tz - m.z) * p + (m.tila === 'hyppaa' ? hypynKorkeus(p * m.kesto / 50) : 0) };
};
// Hämähäkin hypyn korkeus palikoina tikin u kohdalla (Entity.wiki rivit 325-358: painovoima 0,08, vastus 0,98; lähtönopeus 0,4 = 1167-sim-mobit.js hyppy).
const hypynKorkeus = u => {
  let y = 0, v = 0.4, i = 0;
  for (; i + 1 <= u; i++) { y += v; v = (v - 0.08) * 0.98; }
  return Math.max(0, y + v * (u - i));
};

// ---- kalusteiden piilotus omassa näkymässä (louhittu malmi, kaadettu eläin)
const piilossa = new Map();   // id -> { o, vis, alku, koukku, sprites:Set (itse piilotetut) }
const pimenna = r => {
  if (!r.koukku) return;
  let muuttui = false;
  for (const s of r.vis.sprites || []) if (s && s.visible) { s.visible = false; r.sprites.add(s); paivitetty(s); muuttui = true; }
  if (muuttui && r.vis.updateSpriteCounter !== undefined) r.vis.updateSpriteCounter++;
};
const paljasta = id => {
  const r = piilossa.get(id); if (!r) return;
  piilossa.delete(id);
  for (const s of r.sprites) { s.visible = true; paivitetty(s); }
  if (r.vis.updateSpriteCounter !== undefined) r.vis.updateSpriteCounter++;
  const koukku = r.koukku; r.koukku = null;   // jos toinen skripti (taivas) on kääräissyt päälle, oma koukku jää läpikulkevaksi
  if (r.vis.update === koukku) { if (r.oma) r.vis.update = r.alku; else delete r.vis.update; }
};
const piilota = () => {
  const halutut = new Set([...piilotetut, ...elaimet]);
  for (const id of [...piilossa.keys()]) if (!halutut.has(id)) paljasta(id);
  for (const id of halutut) {
    const o = e.getRoomObject(HUONE, id, 10), vis = o && o.visualization; if (!vis || typeof vis.update !== 'function') continue;
    let r = piilossa.get(id);
    if (r && r.vis !== vis) { piilossa.delete(id); r = null; }
    if (!r) {
      r = { vis, alku: vis.update, oma: Object.prototype.hasOwnProperty.call(vis, 'update'), sprites: new Set() };
      const rr = r;
      // koukku ajetaan clientin piirtokierroksessa: poikkeus täältä pysäyttäisi clientin piirtosilmukan ja koko huonekuvan
      r.koukku = function (...a) { const v = rr.alku.apply(this, a); try { pimenna(rr); } catch (x) { if (!tilasto.koukkuvirhe) { tilasto.koukkuvirhe = String(x); console.error('piirto1167', x); } } return v; };
      vis.update = r.koukku; piilossa.set(id, r);
    }
    pimenna(r);
  }
};

// ---- kehys
let valoLahteet = new Set();
const avatar = id => {   // käyttäjä-id -> huoneen avatar (peilissä tätä yhteyttä ei ole)
  const sm = dv(e, '_roomSessionManager'), s = sm && sm.getSession && sm.getSession(HUONE), ud = s && s.userDataManager;
  if (!ud || !ud.getUserDataByIndex) return null;
  for (const o of e.getRoomObjects(HUONE, 100) || []) { if (o.id < 0) continue; const u = ud.getUserDataByIndex(o.id); if (u && u.webID === id) return o; }
  return null;
};
// Nuolet, räjähdykset ja kohot juuri nyt: { avain, p, kuva(scale) }. Sama lista 2D-piirrolle ja 3D-näkymälle (1167-3d-nakyma.js).
const efektit = t => {
  const out = [], lisaa = (avain, p, kuva) => out.push({ avain, p, kuva });
  for (const [a, n] of nuolet) {
    const p = n.kesto > 0 ? (t - n.alku) / n.kesto : 1;
    if (p >= 1) { nuolet.delete(a); continue; }
    const q = Math.max(0, p);
    lisaa(a, { x: n.a.x + (n.b.x - n.a.x) * q, y: n.a.y + (n.b.y - n.a.y) * q, z: n.a.z + (n.b.z - n.a.z) * q, suunta: n.suunta }, (sc, suunta = n.suunta) => pieniKuva('nuoli_' + suunta, sc, -32));   // puolen palikan korkeudella (ulkonäköarvo)
  }
  for (const [a, r] of rajahdykset) {
    const kesto = t - r.alku, i = Math.floor(kesto / ASETUS.rajahdysRuutuMs);
    const j = Math.floor((kesto - 6 * ASETUS.rajahdysRuutuMs) / ASETUS.savuRuutuMs);   // 6 räjähdysruutua, sitten 4 savuruutua (1167-pienet.json)
    if (j >= 4) { rajahdykset.delete(a); continue; }
    const nimi = i < 6 ? 'rajahdys_' + i : 'savu_' + j;
    lisaa(a, r, sc => pieniKuva(nimi, i < 6 ? sc : sc * 2, i < 6 ? -16 : -8));   // savu 2x (ulkonäköarvo)
  }
  for (const [id, k] of kohot) lisaa('k:' + id, k, sc => pieniKuva('koho', sc, t < k.nykaysAsti ? ASETUS.nykaysPx : 0));
  return out;
};
// Mobin sävy juuri nyt (osuman välähdys, palaminen) tai null. Sama järjestys kuin mobiKuva-funktiossa.
const mobiVari = id => {
  const m = mobit.get(id), t = nyt(); if (!m) return null;
  if (t < m.osumaAsti) return ASETUS.osumaVari;
  return m.tila === 'palaa' ? ASETUS.liekki[Math.floor(t / ASETUS.liekkiMs) % 2] : null;
};

const paivita = () => {
  const t = nyt(), halutut = new Set(), valot = new Map();
  const nayta = (avain, p, piirra, varjo) => { halutut.add(avain); olio(avain, p, piirra, varjo); };
  for (const m of mobit.values()) nayta('m:' + m.id, paikka(m, t), m.piirra || (m.piirra = mobiKuva(m)), true);
  for (const q of efektit(t)) nayta(q.avain, q.p, sc => q.kuva(sc));
  for (const [kaluste, vaihe] of halkeamat) {
    if (piilotetut.includes(kaluste)) { halkeamat.delete(kaluste); continue; }   // palikka jo louhittu
    const o = e.getRoomObject(HUONE, kaluste, 10); if (!o) continue;
    const L = o.getLocation(), h = Number(o.model && o.model.getValue('furniture_size_z')) || 1;
    nayta('h:' + kaluste, { x: L.x, y: L.y, z: (Number(L.z) || 0) + h }, sc => pieniKuva('halkeama_' + vaihe, sc));
  }
  for (const q of soihdut) {
    const a = 's:' + q.x + ',' + q.y + ',' + q.z;
    nayta(a, q, sc => soihtuKuva(sc, 0, 8)); valot.set('mc5:' + a, q);
  }
  for (const p of pelaajat) {
    if (p.kasi !== 'torch') continue;
    const o = avatar(p.id), L = o ? o.getLocation() : (Number.isFinite(p.x) ? p : null); if (!L) continue;
    const q = { x: L.x, y: L.y, z: Number(L.z) || 0 }, a = 'c:' + p.id;
    nayta(a, q, sc => soihtuKuva(sc, 14, -18)); valot.set('mc5:' + a, q);   // käden kohta (v4, ulkonäköarvo)
  }
  for (const q of asetetut) nayta('a:' + q.x + ',' + q.y + ',' + q.z + ':' + q.tavara, q, sc => palikkaKuva(q.tavara, sc));
  for (const [a, q] of ulkoiset) nayta('u:' + a, q.p, q.piirra);
  for (const a of [...oliot.keys()]) if (!halutut.has(a)) poistaOlio(a);
  // näkyvä valo: 1167-taivas.js:n rajapinta, jos ladattu
  const mv = window.mcValo1167 || globalThis.mcValo1167;
  if (mv && typeof mv.lahde === 'function') {
    for (const [a, q] of valot) mv.lahde(a, { x: q.x, y: q.y, z: q.z, taso: ASETUS.soihtuValo });
    for (const a of valoLahteet) if (!valot.has(a)) mv.lahde(a, null);
    valoLahteet = new Set(valot.keys());
  }
  if (piilotetut.length || elaimet.size) piilota();
  tilasto.olioita = oliot.size;
};
const ulkoiset = new Map();   // mc5piirto.olio(): muiden töiden omat oliot
let rafId = null;
const kehys = () => {
  if (suljettu) return;
  // edellisen kehyksen kulu = oma päivitys + koukkujen piirto
  tilasto.kehyksia++; tilasto.piirtoMsYht += kehysMs; if (kehysMs > tilasto.piirtoMsMax) tilasto.piirtoMsMax = kehysMs;
  const t0 = performance.now();
  try { paivita(); } catch (x) { if (!tilasto.virhe) tilasto.virhe = String(x); }
  kehysMs = performance.now() - t0;
  rafId = requestAnimationFrame(kehys);
};

// ---- klikkauksen osumatesti (työt 5 ja 6 käyttävät)
const kanvas = () => { for (const c of document.querySelectorAll('.roomView-background > canvas')) return c; return document.querySelector('canvas'); };
const mobiPisteessa = ev => {
  if (ev && ev.kohde3d) { const m = mobit.get(ev.kohde3d.mob); return m && m.tila !== 'kuolee' ? { id: m.id, laji: m.laji } : null; }   // suora kohde (3D)
  const cv = kanvas(), rc = e.getRoomInstanceRenderingCanvas(HUONE, 1); if (!cv || !rc || !ev) return null;
  const r = cv.getBoundingClientRect(), k = r.width / (rc.width || r.width), x = (ev.clientX - r.left) / k, y = (ev.clientY - r.top) / k;   // zoom alle 1 = CSS-skaala (v4)
  let paras = null, syvyys = -Infinity;
  for (const m of mobit.values()) {
    if (m.tila === 'kuolee') continue;
    const q = oliot.get('m:' + m.id); if (!q || q.g === null) continue;
    const b = mc5 && mc5.laatikko(q.g, 100); if (!b || !(b.width > 0)) continue;   // kanvaspikselit kuten x, y; peilissä (ei mc5) ei klikata
    if (x < b.x || y < b.y || x > b.x + b.width || y > b.y + b.height) continue;
    const d = q.x + q.y + q.z;   // päällekkäisistä lähin kameraa
    if (d > syvyys) { syvyys = d; paras = { id: m.id, laji: m.laji }; }
  }
  return paras;
};

// ---- peili: ei mc5:ttä. Koko tila GETillä, muutokset EventSourcella (paljaat globaalit: window on peilin sovitin).
if (!mc5) {
  const kierto0 = [['day', 600], ['dusk', 90], ['night', 420], ['dawn', 90]];   // Minecraft Wiki "Daylight cycle" (1167-sim.js), varalla jos viestissä ei ole
  const vaihe = () => {
    const K = (aika && aika.kierto) || kierto0, S = K.reduce((a, [, s]) => a + s, 0), yht = (nyt() + ((aika && aika.s) || 0)) / 1000;
    let t = ((yht % S) + S) % S;
    for (const [nimi, s] of K) { if (t < s) return { nimi, osa: t / s, s: t, paiva: Math.floor(yht / S) }; t -= s; }
    return { nimi: 'day', osa: 0, s: 0, paiva: Math.floor(yht / S) };
  };
  const oma = { phase: () => Object.assign(vaihe(), { yhteys: aika ? 'palvelin' : 'yhdistaa' }) };   // 1167-taivas.js ei näytä aikaa ennen kuin se tiedetään
  globalThis.mc1167 = oma;   // 1167-taivas.js lukee vaiheen tästä (window.mc1167 || globalThis.mc1167)
  let nro = 0, toimi = false, virta = null;   // toimi = virrasta tai GETistä on saatu viesti; sen jälkeen osoite ei enää vaihdu
  const osoite = () => ASETUS.palvelimet[nro] + '/mc5/' + HUONE;
  let viimeNyt = 0;   // vanhempi vastaus ei saa kumota uudempaa viestiä
  const vastaanota = m => { if (m && Number.isFinite(m.nyt)) { if (m.nyt < viimeNyt) return; viimeNyt = m.nyt; } if (m && m.t === 'tila') { halkeamat.clear(); kohot.clear(); elaimet.clear(); } ota(m); };
  const haeTila = () => fetch(osoite(), { cache: 'no-store' }).then(v => (v.ok ? v.json() : null)).then(vastaanota).catch(() => {});
  const avaaVirta = () => {
    // vps/kupla-peli5.js: pelkkiä 'data:'-rivejä; virta lähettää koko tilan ('tila') aina avautuessaan, ja selain yhdistää katkenneen itse
    const v = virta = new EventSource(osoite() + '/virta');
    v.onmessage = ev => { if (v !== virta) return; toimi = true; try { vastaanota(JSON.parse(ev.data)); } catch (x) {} };
    v.onerror = () => {   // ensimmäinen yhteys ei aukea: varaosoite kerran; jos sekään ei vastaa, selain yrittää sitä itse uudelleen
      if (v !== virta || toimi || nro + 1 >= ASETUS.palvelimet.length) return;
      v.close(); nro++; avaaVirta(); haeTila();
    };
  };
  if (typeof EventSource === 'function') { avaaVirta(); puhdistus.push(() => virta.close()); }
  haeTila();
  puhdistus.push(() => { if (globalThis.mc1167 === oma) delete globalThis.mc1167; });
} else {
  // koko tila (liittyminen, yksin-tila <-> palvelin): vanhat halkeamat ja kohot pois
  puhdistus.push(mc5.on('tila', m => { halkeamat.clear(); kohot.clear(); elaimet.clear(); ota(m); }), mc5.on('muutos', ota));
  const t = mc5.tila && mc5.tila();
  if (t) ota(t);
}

const pois = () => {
  if (suljettu) return;
  suljettu = true;
  if (rafId !== null) cancelAnimationFrame(rafId);
  for (const f of puhdistus.splice(0)) try { f(); } catch (x) {}
  for (const a of [...oliot.keys()]) poistaOlio(a);
  for (const id of [...piilossa.keys()]) paljasta(id);
  const mv = window.mcValo1167 || globalThis.mcValo1167;
  if (mv && mv.lahde) for (const a of valoLahteet) mv.lahde(a, null);
  tekstuuriMuisti.clear(); ruutuMuisti.clear(); kuvakeMuisti.clear(); mobit.clear(); ulkoiset.clear();
  if (window.mc5piirto === api) delete window.mc5piirto;
};
const api = window.mc5piirto = {
  olio: (avain, p, piirra) => { ulkoiset.set(avain, { p: { x: p.x, y: p.y, z: p.z }, piirra }); },
  siirra: (avain, p) => { const q = ulkoiset.get(avain); if (q) q.p = { x: p.x, y: p.y, z: p.z }; },
  poista: avain => { ulkoiset.delete(avain); },
  mobiPisteessa, kuvake, tilasto, pois,
  efektit: () => efektit(nyt()), halkeamat: () => halkeamat, mobiVari, pieniKuva,   // 3D-näkymä
};
if (mc5 && mc5.siivous) mc5.siivous(pois);
kehys();
return pois;
};
// ---- osarekisteri: ydin käynnistää osan uudelleen aina, kun uusi ydin syntyy (moottori päivittää vain muuttuneen tiedoston)
const osat = window.mc5Osat = window.mc5Osat || {};
let pura = null;
const pysayta = () => { const f = pura; pura = null; if (f) f(); };
const kaynnista = () => { pysayta(); pura = alusta(); };
osat.piirto = kaynnista;
kaynnista();
return () => { if (osat.piirto === kaynnista) delete osat.piirto; pysayta(); if (window.mc5Osat === osat && !Object.keys(osat).length) delete window.mc5Osat; };
