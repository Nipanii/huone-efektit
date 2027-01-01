// Huone 1369: nuken takana oleva iso kuollut puu piirretään omalla kuvalla (kuvat/1369/puu.png).
// Itse esine on tavallinen puukaluste; vain sen kuva vaihdetaan, joten syvyysjärjestys tulee pelistä.
const w = window;
const AS = (typeof window !== 'undefined' && window.squidAsetukset && typeof kupla !== 'undefined' && kupla && kupla.roomId && window.squidAsetukset[Number(kupla.roomId())]) || {}; // huonekohtaiset luvut (esim. 1381-asetukset.js)
const HUONE = AS.huone || 1369, PUU = 'BW_PlatanoPicchiatore';
const KUVA = 'https://nipanii.github.io/huone-efektit/kuvat/1369/puu.png?v=1';
const KOKO = 0.8; // latva jää kellotaulun taakse, kuten mallissa
const OX = -230 * KOKO, OY = -438 * KOKO; // kuvan vasen yläkulma puun juuresta, 64-skaalan pikseleinä
// Puu on kalusteena ruudussa 22,7 korkeudella 3 mutta näkyy ruudussa 19,4. Ilman tätä se piirtyisi nuken ja edessä seisovien pelaajien päälle.
const PUU_TAAKSE = 3.48; // syvyys 26,09: muuripalan (26,17) edessä, nuken (24,76) ja pelaajien takana
const OKSA_X = 400; // tästä oikealle (kuvan pikseleinä) oksankärjet ulottuvat seuraavan muuripalan eteen: ne jäävät kalusteen omaan syvyyteen
const NUKKE = 'SG_Hohenheim_123SoleilPoupee', NUKKE_SIIRTO = 0; // nuken kuvan hienosäätö (kaluste liikkuu vain 32 px askelin)
const e = w.NitroDevTools && w.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId) || 0);
if (!e || huone !== HUONE) return () => {};
if (w.squid1369Puu && typeof w.squid1369Puu.pois === 'function') w.squid1369Puu.pois();

let suljettu = false, kangas = null, ajastin = 0;
const koukut = new Map();      // visualisointi -> { alku, oma, ennen }
const tekstuurit = new Map();  // skaala -> tekstuuri

// Kaksi samankokoista kuvaa: runko (taaempana) ja oikean reunan oksankärjet.
const tekstuuri = (T, scale) => {
  if (tekstuurit.has(scale)) return tekstuurit.get(scale);
  const lev = Math.max(1, Math.round(kangas.width * KOKO * scale / 64)), kork = Math.max(1, Math.round(kangas.height * KOKO * scale / 64));
  const raja = Math.round(OKSA_X * KOKO * scale / 64);
  const t = [[raja, lev - raja], [0, raja]].map(([x, l]) => {
    const k = document.createElement('canvas');
    k.width = lev; k.height = kork;
    const g = k.getContext('2d');
    g.drawImage(kangas, 0, 0, lev, kork);
    g.clearRect(x, 0, l, kork);
    return T.from(k);
  });
  tekstuurit.set(scale, t);
  return t;
};
const kasvata = (vis, s) => {
  if (s.increaseUpdateCounter) s.increaseUpdateCounter();
  if (vis.updateSpriteCounter !== undefined) vis.updateSpriteCounter++;
};
const vaihda = (vis, scale, k) => {
  const s = vis.sprites && vis.sprites[0], T = s && s.texture && s.texture.constructor;
  if (!T || typeof T.from !== 'function' || s.texture.width <= 1) return;
  if (s.relativeDepth !== k.syvyys) { s.relativeDepth += PUU_TAAKSE; k.syvyys = s.relativeDepth; kasvata(vis, s); }
  const [t, oksat] = tekstuuri(T, scale), x = Math.round(OX * scale / 64), y = Math.round(OY * scale / 64);
  const o = vis.sprites[1];
  if (o && (o.texture !== oksat || o.offsetX !== x || o.offsetY !== y || !o.visible || o.alpha !== 255)) {
    if (!k.oksa) k.oksa = { texture: o.texture, offsetX: o.offsetX, offsetY: o.offsetY, visible: o.visible, alpha: o.alpha, flipH: o.flipH, relativeDepth: o.relativeDepth };
    Object.assign(o, { texture: oksat, offsetX: x, offsetY: y, visible: true, alpha: 255, flipH: false, relativeDepth: 0 });
    kasvata(vis, o);
  }
  if (s.texture === t && s.offsetX === x && s.offsetY === y && !s.flipH) return;
  if (s.texture !== t) k.ennen = { texture: s.texture, offsetX: s.offsetX, offsetY: s.offsetY, flipH: s.flipH };
  s.texture = t; s.flipH = false; s.offsetX = x; s.offsetY = y;
  kasvata(vis, s);
};
const koukuta = (vis) => {
  if (koukut.has(vis) || typeof vis.update !== 'function') return;
  const k = { alku: vis.update, ennen: null, syvyys: null, oksa: null };
  k.oma = function (geometry, ...muut) {
    const tulos = k.alku.call(this, geometry, ...muut);
    if (!suljettu) vaihda(this, (geometry && geometry.scale) || 64, k);
    return tulos;
  };
  vis.update = k.oma;
  koukut.set(vis, k);
  const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
  vaihda(vis, (geo && geo.scale) || 64, k);
};
const siirretyt = new Map();   // nuken visualisointi -> { alku, oma, omat: sprite -> { x, d } }
const siirra = (vis, scale, k) => {
  const d = Math.round(NUKKE_SIIRTO * scale / 64);
  for (const s of vis.sprites || []) {
    const o = k.omat.get(s);
    if (!s || (o && o.x === s.offsetX && o.d === d)) continue;
    s.offsetX += d;
    k.omat.set(s, { x: s.offsetX, d });
    kasvata(vis, s);
  }
};
const koukutaNukke = (vis) => {
  if (siirretyt.has(vis) || typeof vis.update !== 'function') return;
  const k = { alku: vis.update, omat: new Map() };
  k.oma = function (geometry, ...muut) {
    const tulos = k.alku.call(this, geometry, ...muut);
    if (!suljettu) siirra(this, (geometry && geometry.scale) || 64, k);
    return tulos;
  };
  vis.update = k.oma;
  siirretyt.set(vis, k);
  const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
  siirra(vis, (geo && geo.scale) || 64, k);
};
const etsi = () => {
  if (suljettu || !kangas) return;
  for (const o of e.getRoomObjects(HUONE, 10) || []) {
    if (!o || !o.visualization) continue;
    if (o.type === PUU) koukuta(o.visualization);
    else if (o.type === NUKKE) koukutaNukke(o.visualization);
  }
};

const im = new Image();
im.crossOrigin = 'anonymous';
im.onload = () => {
  if (suljettu) return;
  kangas = document.createElement('canvas');
  kangas.width = im.width; kangas.height = im.height;
  kangas.getContext('2d').drawImage(im, 0, 0);
  etsi();
  ajastin = setInterval(etsi, 1000); // esine voi latautua tai vaihtua skriptin jälkeen
};
im.src = KUVA;

const pois = () => {
  if (suljettu) return;
  suljettu = true;
  if (ajastin) clearInterval(ajastin);
  for (const [vis, k] of koukut) {
    if (vis.update === k.oma) vis.update = k.alku;
    const s = vis.sprites && vis.sprites[0];
    if (s && k.syvyys !== null && s.relativeDepth === k.syvyys) { s.relativeDepth -= PUU_TAAKSE; kasvata(vis, s); }
    if (k.oksa && vis.sprites[1]) { Object.assign(vis.sprites[1], k.oksa); kasvata(vis, vis.sprites[1]); }
    if (s && k.ennen) { Object.assign(s, k.ennen); kasvata(vis, s); }
  }
  koukut.clear();
  for (const [vis, k] of siirretyt) {
    if (vis.update === k.oma) vis.update = k.alku;
    for (const [s, o] of k.omat) if (s.offsetX === o.x) { s.offsetX -= o.d; kasvata(vis, s); }
  }
  siirretyt.clear();
  if (w.squid1369Puu === api) delete w.squid1369Puu;
};
const api = w.squid1369Puu = { etsi, pois, maara: () => koukut.size };
return pois;
