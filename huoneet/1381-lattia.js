// Huone 1381: hohdot ja nuolet huoneen sisällä. Ennen ne piirrettiin koko huoneen päälle, jolloin ne jäivät myös
// vartijoiden ja pelaajien päälle (omistaja 1.1.2027 10:18). Tässä jokainen merkki on huoneen oma kuva omalla syvyydellään:
// lattian edessä, mutta hahmojen ja kalusteiden takana. Sama piirtotapa kuin 1381-veri.js. Vain oma näkymä, ei paketteja.
//   squidLattia.aseta(ryhma, tunnus, tee)   tee() palauttaa osat [{ x, y, z, syvyys, c, ox, oy }]; kutsutaan vain kun tunnus vaihtuu
//   squidLattia.kirkkaus(ryhma, i => 0..1)  squidLattia.poista(ryhma)
'use strict';
const w = window;
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== 1381) return () => {};
if (w.squidLattia && typeof w.squidLattia.pois === 'function') w.squidLattia.pois();

const TIHEYS = 2; // kuva kaksinkertaisena, jotta lähelle zoomattu viiva ei ole palikkaa (tekstuurin resolution)
let seuraavaId = -970101;
const ryhmat = new Map(); // ryhma -> { tunnus, osat: [{ id, vis, alku, oma, kuvat, osa, alfa }] }
let Tekstuuri = null;

const paivita = (v, s) => {
  if (s.increaseUpdateCounter) s.increaseUpdateCounter();
  if (v.updateSpriteCounter !== undefined) v.updateSpriteCounter++;
};
const kuvaKoossa = (q, koko) => {
  if (!q.kuvat[koko]) {
    const c = q.osa.c;
    let k = c;
    if (koko !== 64) {
      k = document.createElement('canvas');
      k.width = Math.max(1, Math.round(c.width * koko / 64));
      k.height = Math.max(1, Math.round(c.height * koko / 64));
      k.getContext('2d').drawImage(c, 0, 0, k.width, k.height);
    }
    q.kuvat[koko] = Tekstuuri.from({ resource: k, resolution: TIHEYS });
  }
  return q.kuvat[koko];
};
const piirra = (q, koko) => {
  const v = q.vis, s = v.sprites && v.sprites[0];
  if (!s) return;
  if (!Tekstuuri) Tekstuuri = s.texture && s.texture.constructor && typeof s.texture.constructor.from === 'function' ? s.texture.constructor : null;
  if (!Tekstuuri) return;
  const t = kuvaKoossa(q, koko);
  s.flipH = s.flipV = false;
  s.texture = t;
  s.offsetX = Math.round(q.osa.ox * koko / 64);
  s.offsetY = Math.round(q.osa.oy * koko / 64);
  s.relativeDepth = q.osa.syvyys;
  s.alpha = Math.round(255 * q.alfa);
  s.visible = true;
  s.skipMouseHandling = true;
  paivita(v, s);
  for (let i = 1; i < v.sprites.length; i++) if (v.sprites[i] && v.sprites[i].visible) { v.sprites[i].visible = false; paivita(v, v.sprites[i]); }
  q.koko = koko;
  q.valmis = true;
};
const omaFigure = () => {
  try {
    const s = Object.getOwnPropertyDescriptor(e, '_roomSessionManager').value.getSession(huone);
    return s.userDataManager.getUserDataByIndex(s.ownRoomIndex).figure || '';
  } catch (err) { return ''; }
};
const luo = (osa) => {
  const malli = (e.getRoomObjects(huone, 100) || [])[0] || (e.getRoomObjects(huone, 10) || [])[0];
  if (!malli) return null;
  const Vec = malli.getLocation().constructor;
  const q = { id: seuraavaId--, osa, kuvat: {}, alfa: 1, vis: null, valmis: false, koko: 0 };
  if (!e.addRoomObjectUser(huone, q.id, new Vec(osa.x, osa.y, osa.z), new Vec(90, 0, 0), 90, 1, omaFigure())) return null;
  const o = e.getRoomObject(huone, q.id, 100);
  const v = q.vis = o && o.visualization;
  if (!v) return q;
  q.alku = v.update;
  // Hahmon oma piirto ajetaan vain kunnes ensimmäinen kuva on paikallaan (siitä saadaan tekstuuriluokka), sitten ei enää.
  q.oma = v.update = function (geo, ...muut) {
    const koko = (geo && geo.scale) || 64;
    if (q.valmis && q.koko === koko) return undefined;
    if (!q.valmis) q.alku.call(this, geo, ...muut);
    piirra(q, koko);
    return undefined;
  };
  return q;
};
const poista = (ryhma) => {
  const r = ryhmat.get(ryhma);
  if (!r) return;
  ryhmat.delete(ryhma);
  for (const q of r.osat) {
    if (q.vis && q.vis.update === q.oma) q.vis.update = q.alku;
    try { e.removeRoomObjectUser(huone, q.id); } catch (err) { /* huone on jo purettu */ }
    for (const t of Object.values(q.kuvat)) if (t && typeof t.destroy === 'function') t.destroy(true);
  }
};
const aseta = (ryhma, tunnus, tee) => {
  const vanha = ryhmat.get(ryhma);
  if (vanha && vanha.tunnus === tunnus) return;
  poista(ryhma);
  const osat = tee().map(luo).filter(Boolean);
  if (osat.length) ryhmat.set(ryhma, { tunnus, osat });
};
const kirkkaus = (ryhma, f) => {
  const r = ryhmat.get(ryhma);
  if (!r) return;
  r.osat.forEach((q, i) => {
    const a = Math.max(0, Math.min(1, f(i)));
    if (Math.abs(a - q.alfa) < 0.02) return;
    q.alfa = a;
    const s = q.valmis && q.vis.sprites[0];
    if (s) { s.alpha = Math.round(255 * a); paivita(q.vis, s); }
  });
};

// ---- Piirtoapu: monikulmio ruutukoordinaateissa [dx, dy, dz] ankkurista, hehku ja täyttö.
const pisteeksi = ([dx, dy, dz = 0]) => [(dx - dy) * 32, (dx + dy) * 16 - dz * 32];
// rajaus (valinnainen): toinen monikulmio, jonka sisälle kuva leikataan
const monikulmio = ({ kulmat, taytto, viiva, paksuus = 2, hehku, hehkunKoko = 6, rajaus }) => {
  const p = kulmat.map(pisteeksi), r = rajaus && rajaus.map(pisteeksi), vara = hehkunKoko * 2 + paksuus;
  const alue = r || p;
  const x0 = Math.floor(Math.min(...alue.map((q) => q[0])) - (r ? 1 : vara)), x1 = Math.ceil(Math.max(...alue.map((q) => q[0])) + (r ? 1 : vara));
  const y0 = Math.floor(Math.min(...alue.map((q) => q[1])) - (r ? 1 : vara)), y1 = Math.ceil(Math.max(...alue.map((q) => q[1])) + (r ? 1 : vara));
  const c = document.createElement('canvas');
  c.width = (x1 - x0) * TIHEYS;
  c.height = (y1 - y0) * TIHEYS;
  const g = c.getContext('2d');
  g.scale(TIHEYS, TIHEYS);
  g.translate(-x0, -y0);
  const polku = (lista) => { g.beginPath(); lista.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); };
  if (r) { polku(r); g.clip(); }
  polku(p);
  g.lineJoin = 'round';
  if (taytto) { g.fillStyle = taytto; g.fill(); }
  if (viiva) {
    if (hehku) { g.shadowColor = hehku; g.shadowBlur = hehkunKoko * TIHEYS; }
    g.strokeStyle = viiva;
    g.lineWidth = paksuus;
    g.stroke();
  }
  return { c, ox: x0, oy: y0 };
};
// Suorakulmainen laatta: oma kuva joka ruudulle, koska yksi iso kuva ei voi olla kaikkien lattiapalojen edessä ja hahmojen takana.
const laatta = ({ xMin, xMax, yMin, yMax, z = 0, syvyys, ...tyyli }) => {
  const osat = [], ULOS = 0.45;
  for (let x = xMin; x <= xMax; x++) for (let y = yMin; y <= yMax; y++) {
    const a = x === xMin ? -0.5 - ULOS : -0.5, b = x === xMax ? 0.5 + ULOS : 0.5, c = y === yMin ? -0.5 - ULOS : -0.5, d = y === yMax ? 0.5 + ULOS : 0.5;
    osat.push({ x, y, z, syvyys, ...monikulmio({ ...tyyli,
      kulmat: [[xMin - x - 0.5, yMin - y - 0.5], [xMax - x + 0.5, yMin - y - 0.5], [xMax - x + 0.5, yMax - y + 0.5], [xMin - x - 0.5, yMax - y + 0.5]],
      rajaus: [[a, c], [b, c], [b, d], [a, d]] }) });
  }
  return osat;
};

const pois = () => {
  for (const r of [...ryhmat.keys()]) poista(r);
  if (w.squidLattia === rajapinta) delete w.squidLattia;
};
const rajapinta = w.squidLattia = { aseta, kirkkaus, poista, monikulmio, laatta, pois, tila: () => [...ryhmat].map(([r, a]) => [r, a.tunnus, a.osat.length, a.osat.every((q) => q.valmis)]) };
return pois;
