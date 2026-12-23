// 3D missä tahansa huoneessa: huoneen oma lattia, seinät, seinäesineet, matot ja kävelysääntö (kp 23.12.2026). Ladataan vain muissa huoneissa
//   kuin 1167 (kayttajat/kp/3d-nappi.user.js antaa 1167-3d-nakyma.js:lle ymparisto.huone3d = api.luo); 1167:n näkymä ei käytä tätä.
//   Ajetaan new Function(koodi)() -> api. Puhtaat funktiot testataan nodella.
//   Koordinaatit: hotellin (x, y, z) on 3D-maailmassa (x + 0.5, z, y + 0.5) (sama kuin 1167-3d-laskenta.js, ruutu (x, y) on väli x..x+1).
//
// LÄHDE: huone luetaan yhden pienen lähdeolion kautta, jotta huonekopio voi antaa samat tiedot (kalusteet ja hahmot lukee näkymä itse e:stä):
//   { avain(), tasot(), taustavari(), himmennys()?, seinaesineet() }  (lahde = hotellin roomEngine; kopio antaa oman olion ymparisto.lahde:na)
//   tasot() -> [{ t: 'lattia'|'seina'|'maisema', p, l, r: [x, y, z], vari: 0xRRGGBB, kuvio: { avain, kanvas, tint, tp: [x, y] } | null,
//                tint, aukot: [{ x, y, w, h, kuva }], n2: [normaalit] }]; p = kulma, l ja r = sivuvektorit (main-live RoomPlane.ts location, leftSide, rightSide).
'use strict';

const TEKSELI = 32;   // tason kuvion pikseliä yhtä ruutua (ja korkeusyksikköä) kohti: main-live RoomPlane.ts update(), koko 64 (getScreenPoint(1,0,0) = 32 px)
// Matto tai lattialaatta: päältä käveltävä (furniture_allow_walk, palvelimen tieto) ja palvelimen korkeus (furniture_server_height, muuten
//   furniture_size_z) enintään tämä. 0,1 = lodge_dark_floor, jonka 1167:n näkymä piirtää lattiaksi, ja hotellin matot (classic8_rug,
//   darkmodern_c20_rug; .nitro-korkeus mitattu 1322 paketista 23.12.). Lisäksi kuva ei saa nousta jalanjäljen yläpuolelle (soihdut ja sumu
//   ovat palvelimella korkeudeltaan lähes 0 ja käveltäviä, mutta seisovat).
const MATTO_Z = 0.1;

// Lattialaatta, jonka kuva on isompi kuin kalusteen koko: kuva peittää sx x sy ruutua ja sen yläpinta on piirretty nosto pikseliä ylemmäs
//   (.nitro-kuva 130x70, ylin piste -23, ruudun yläkärki -16; mitattu 23.12.2026). Uusi laji = uusi rivi.
const LAATAT = { TimeturnerWoodenFloor: { sx: 2, sy: 2, nosto: 7 } };
// Taustakaluste (roombg_*): maisema on kerroksessa, joka piirtyy hotellissa kaiken taakse. Lähin sellainen kerros on z -20000 (roombg_colors)
//   eli relativeDepth 14,14 (z * -0,000707); huoneen tavaroilla suurin mitattu on 10,7 (lattialaattojen reunat, huone 698).
const TAUSTA_SYVYYS = 14;
const onTausta = s => s.relativeDepth > TAUSTA_SYVYYS && /roombg/.test(s.name || '');
const TAIVAS_R = 400;           // pallon säde, sama kuin näkymän taivaankupu (1167-3d-nakyma.js kupu)
const MATTOPORRAS = 0.004;      // päällekkäisten mattojen väli: isompi kuin syvyyspuskurin tarkkuus 40 ruudun päästä (40² / (0,1 * 2^24) = 0,001)
// Päällekkäiset matot ja lattialaatat samalla korkeudella: alimmasta ylimpään siinä järjestyksessä, jossa hotelli piirtää ne.
//   matot: [{ id, x, y, z, sx, sy, syvyys }], syvyys = hotellin piirtosyvyys (suurempi = taempana). -> Map(id -> taso 0, 1, 2 ...)
const mattotasot = matot => {
  const tasot = new Map(), alla = [];
  for (const m of [...matot].sort((a, b) => b.syvyys - a.syvyys)) {
    let n = 0; for (const q of alla) if (Math.abs(q.z - m.z) < 0.03 && q.x < m.x + m.sx && m.x < q.x + q.sx && q.y < m.y + m.sy && m.y < q.y + q.sy) n = Math.max(n, tasot.get(q.id) + 1);   // 0,03 = näkymän maton paksuus
    tasot.set(m.id, n); alla.push(m);
  }
  return tasot;
};

const maailma = p => [p[0] + 0.5, p[2], p[1] + 0.5];
const summa = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const piste = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const risti = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pituus = a => Math.hypot(a[0], a[1], a[2]);
const sama = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[2] - b[2]) < 1e-6;
const normaali = t => { const n = risti(t.l, t.r), k = pituus(n) || 1; return [n[0] / k, n[1] / k, n[2] / k]; };

// Tason kulmat järjestyksessä (kuvan vas-ylä, oik-ylä, oik-ala, vas-ala): main-live RoomPlane.ts getMatrixForDimensions + updateCorners
//   (kuvan (0,0) = p + l + r, u kasvaa suuntaan -l, v suuntaan -r).
const kulmat = t => [summa(summa(t.p, t.l), t.r), summa(t.p, t.r), t.p, summa(t.p, t.l)];
const koko = t => [pituus(t.l) * TEKSELI, pituus(t.r) * TEKSELI];
// Toistuvan kuvion uv: kuvan piste u, v (px) näytteistää kuviota kohdasta (u - tp.x, v - tp.y) (pixi TilingSprite tilePosition).
const uvt = t => {
  const [w, h] = koko(t), { kanvas, tp } = t.kuvio, u0 = -tp[0] / kanvas.width, v0 = -tp[1] / kanvas.height;
  return [u0, v0, u0 + w / kanvas.width, v0 + h / kanvas.height];
};
// Lattian kuvion siirtymä: main-live RoomVisualization.ts createPlanesAndSprites (textureOffset) ja RoomPlane.ts update() (tilePosition).
const lattiaSiirto = (ox, oy, ppu, w, h) => {
  let x = ox * ppu, y = oy * ppu;
  if (x || y) { while (x < 0) x += w; while (y < 0) y += h; }
  return [(x % w) + ox * w, (y % h) + oy * h];
};

// Seinät ryhmiin: etupinta on se seinätaso, jolle parser lisää heti maisematason samoilla mitoilla (main-live RoomPlaneParser.ts addWall);
//   sen perässä tulevat paksuuden pinnat kuuluvat samaan ryhmään. Ryhmä: { etu: taso, n: sisäänpäin osoittava normaali, tasot: [...] }.
// Seinät, joita hotelli ei piirrä, vaikka sisäpuoli on hotellin katsojaan päin (kulmanormaali n2 poispäin, main-live RoomPlane.ts update): piilo.
//   Jos hotelli ei piirrä yhtään seinää osaan, joka on kahden sisäänpäin työntyvän nurkan välissä (vähintään kolme seinää), osa on avoin terassi: avoin = sen muutkaan
//   seinät eivät näy mistään suunnasta (huoneen 698 laituri, kp 23.12.2026 21:16). Nurkka on tavallinen, kun kummankin sisäpuoli on toiseen päin.
const merkitseSeinat = ryhmat => {
  const paat = r => [r.etu.p, summa(r.etu.p, r.etu.l)], kohti = n => n[0] + n[1] > 1e-6;   // hotellin katsoja on suunnassa x+, y+
  const jatkuu = (r, q) => paat(r).some((a, i) => paat(q).some((b, j) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6
    && piste(r.n, summa(paat(q)[1 - j], b, -1)) > 0 && piste(q.n, summa(paat(r)[1 - i], a, -1)) > 0));
  for (const r of ryhmat) r.piilo = kohti(r.n) && (r.etu.n2 || []).some(n => !kohti(n));
  for (const r of ryhmat) {
    if (!r.piilo || r.avoin) continue;
    const osa = new Set([r]); for (const q of osa) for (const t of ryhmat) if (!osa.has(t) && jatkuu(q, t)) osa.add(t);
    if (osa.size > 2 && ![...osa].some(q => kohti(q.n) && !q.piilo)) for (const q of osa) q.avoin = true;
  }
  return ryhmat;
};
const seinaRyhmat = tasot => {
  const ryhmat = []; let nyky = null;
  for (let i = 0; i < tasot.length; i++) {
    const t = tasot[i], m = tasot[i + 1];
    if (t.t !== 'seina') continue;
    if (m && m.t === 'maisema' && sama(t.p, m.p) && sama(t.l, m.l) && sama(t.r, m.r)) ryhmat.push(nyky = { etu: t, n: normaali(t), tasot: [] });
    if (!nyky) ryhmat.push(nyky = { etu: t, n: normaali(t), tasot: [] });
    nyky.tasot.push(t);
  }
  return merkitseSeinat(ryhmat);
};
// Näkyykö seinäryhmä kamerasta (huoneen koordinaateissa): silmistä kaikki paitsi avoimen terassin seinät; kiertonäkymässä seinä, jonka sisäpuolella
//   kamera on. Seinä vaihtuu silloin vain, kun kamera on sen tasossa eli seinä näkyy viivana, eikä mikään seinä ilmesty kerralla täysikokoisena.
const ryhmaNakyy = (ryhma, kamera, silmat) => {
  if (ryhma.avoin) return false;
  if (silmat) return true;
  return !ryhma.piilo && piste(summa(kamera, ryhma.etu.p, -1), ryhma.n) > 0;
};

// Seinäesineen kuvan kulmat huoneen koordinaateissa. Hotellin ruudulla huoneen piste on kohdassa ((x - y) * 32, (x + y) * 16 - z * 32), joten
//   kuvan pikseli (px, py) ankkurista on y-suuntaisella seinällä (0, -px/32, (-px/2 - py)/32) ja x-suuntaisella (px/32, 0, (px/2 - py)/32).
const seinaPiste = (p, pitkinY, px, py) => (pitkinY ? [p[0], p[1] - px / 32, p[2] + (-px / 2 - py) / 32] : [p[0] + px / 32, p[1], p[2] + (px / 2 - py) / 32]);
// Seinä, jolla esine on: etupinnoista lähin (kohtisuora etäisyys + ylitys seinän päiden yli). null = seinää ei ole.
const seinaEsineelle = (ryhmat, p) => {
  let paras = null, d = Infinity;
  for (const r of ryhmat) {
    const t = r.etu, v = summa(p, t.p, -1), L = pituus(t.l); if (!L) continue;
    const s = piste(v, t.l) / (L * L), q = Math.abs(piste(v, r.n)) + Math.max(0, -s, s - 1) * L;
    if (q < d) { d = q; paras = r; }
  }
  return paras;
};

// Säde (o, d maailmassa) seinäesineen kuvaan: etäisyys t, jos osuu näkyvään pikseliin (0.08 = varjostimen PALA discard-raja), muuten null.
//   kp = kuvan kulmat maailmassa (vas-ylä, oik-ylä, oik-ala, vas-ala), kuva = { width, height, alfa(px, py) 0..255 }.
const seinaKuvaan = (kp, kuva, o, d) => {
  const u = summa(kp[1], kp[0], -1), v = summa(kp[3], kp[0], -1), n = risti(u, v), k = piste(d, n); if (!k) return null;
  const t = piste(summa(kp[0], o, -1), n) / k; if (!(t > 0)) return null;
  const p = summa(summa(o, d, t), kp[0], -1), uu = piste(u, u), vv = piste(v, v), uv = piste(u, v), pu = piste(p, u), pv = piste(p, v), det = uu * vv - uv * uv;
  const a = (pu * vv - pv * uv) / det, b = (pv * uu - pu * uv) / det; if (!(a >= 0 && a < 1 && b >= 0 && b < 1)) return null;   // kulma ei ole suora: kuva on vino seinän pinnassa
  return kuva.alfa(Math.floor(a * kuva.width), Math.floor(b * kuva.height)) < 0.08 * 255 ? null : t;
};

// Matto: korkeus, käveltävyys ja kuva (kooste: l, t ankkurista). Kuvan yläraja = jalanjäljen yläkärki (-16) miinus MATTO_Z (32 px/yksikkö).
const onMatto = (korkeus, kavelee, kuva) => kavelee && Number.isFinite(korkeus) && korkeus <= MATTO_Z && !!kuva && kuva.t >= -16 - Math.ceil(MATTO_Z * TEKSELI);
const korkeus = m => { const s = m.getValue('furniture_server_height'); return Number(s === undefined || s === null || s === '' ? m.getValue('furniture_size_z') : s); };

// Säde (o, d maailman koordinaateissa) lattian pintoihin, myös portaiden ja reunojen pystypintoihin: { t, ruutu: {x, y} } tai null.
//   Ruutu luetaan hiukan pinnan takaa (0,001 ruutua), joten askelman etupinta on sen askelman ruutu.
const lattiaSade = (tasot, o, d) => {
  const O = [o[0] - 0.5, o[2] - 0.5, o[1]], D = [d[0], d[2], d[1]]; let paras = null;
  for (const q of tasot) {
    if (q.t !== 'lattia') continue;
    const n = normaali(q), k = piste(D, n); if (!k) continue;
    const t = piste(summa(q.p, O, -1), n) / k; if (!(t > 0) || (paras && t >= paras.t)) continue;
    const v = summa(summa(O, D, t), q.p, -1), s = piste(v, q.l) / piste(q.l, q.l), u = piste(v, q.r) / piste(q.r, q.r);
    if (s < 0 || s > 1 || u < 0 || u > 1) continue;
    const c = summa(O, D, t + (Math.abs(n[2]) > 0.5 ? 0 : 0.001)); paras = { t, ruutu: { x: Math.round(c[0]), y: Math.round(c[1]) } };
  }
  return paras;
};

// Kalusteen ruutu, jota säde osoittaa: säde kalusteen yläpinnan (ylin) tasoon, lähin jalanjäljen ruutu. r = { x, y, sx, sy }.
const kalusteenRuutu = (r, ylin, o, d) => {
  const X = Math.round(r.x), Y = Math.round(r.y), t = d[1] ? (ylin - o[1]) / d[1] : 0; if (!(t > 0)) return { x: X, y: Y };
  const rajaa = (v, a, n) => Math.min(a + n - 1, Math.max(a, Math.floor(v)));
  return { x: rajaa(o[0] + d[0] * t, X, r.sx), y: rajaa(o[2] + d[2] * t, Y, r.sy) };
};

// Kävelyruudut kuten 1167-ydin.js kavelykartta (Habbo-Daybreak): ruudun pinta = pinokartan korkeus; kiinni, jos ei huoneen ruutu, pinoaminen
//   estetty (korkeus >= 40, RoomObjectEventHandler.ts SURFACE_BLOCKED_HEIGHT), ei-käveltävä kaluste ylettyy pinnan tasolle (1/256 =
//   korkeuskartan tarkkuus) tai toisen hahmon ruutu. kalusteet: [{ x, y, sx, sy, ylin, kavelee }].
const kavelykartta = (hm, ruutuOn, pintaAuki, kalusteet, varatut) => {
  if (!hm) return null;
  const esteet = new Map();
  for (const k of kalusteet) { if (k.kavelee) continue; for (let i = 0; i < k.sx; i++) for (let j = 0; j < k.sy; j++) { const a = (k.x + i) + ',' + (k.y + j); if (!(esteet.get(a) >= k.ylin)) esteet.set(a, k.ylin); } }
  return (x, y) => {
    const a = x + ',' + y;
    if (x < 0 || y < 0 || x >= hm.width || y >= hm.height || !ruutuOn(x, y) || (hm.isStackingBlocked && hm.isStackingBlocked(x, y)) || varatut.has(a)) return null;
    const z = Number(hm.getTileHeight(x, y)) || 0;
    return z < 40 && !(esteet.get(a) >= z - 1 / 256) && pintaAuki(x, y) ? z : null;
  };
};

// ---- hotellin lähde -------------------------------------------------------------------------------------------------------------
const hotelliLahde = ({ e, HUONE, lahdeKuva, kooste, uusiKanvas }) => {
  const olio = () => (e.getRoomObjects(HUONE, 0) || [])[0];
  const malli = k => { const o = olio(); return o && o.model ? o.model.getValue(k) : undefined; };
  const tasotNyt = () => { const o = olio(); return (o && o.visualization && o.visualization._planes) || []; };
  const vektori = v => [v.x, v.y, v.z];
  const kuviot = new Map();   // tekstuuri|tint -> kanvas
  const kuvaRuutu = t => {   // pixi-tekstuurin ruutu kanvaksi; null kun kuva vielä purkautuu
    const kuva = t && t.source && lahdeKuva(t); if (!kuva) return null;
    const res = t.source.resolution || 1, f = t.frame, c = uusiKanvas(Math.max(1, Math.round(f.width)), Math.max(1, Math.round(f.height)));
    c.getContext('2d').drawImage(kuva, f.x * res, f.y * res, f.width * res, f.height * res, 0, 0, c.width, c.height);
    return c;
  };
  const kuvio = (t, sprite) => {
    const tex = sprite.texture; let q = kuviot.get(tex);
    if (!q) { const c = kuvaRuutu(tex); if (!c) return null; kuviot.set(tex, q = { kanvas: c, nro: kuviot.size }); }
    return q;
  };
  const tasot = () => {
    const lista = tasotNyt(), nakyy = { 2: malli('room_floor_visibility') !== 0, 1: malli('room_wall_visibility') !== 0 };
    const mallit = {};   // tason tyyppi -> näkyvän tason sprite (kuvio ja sävy); takapuolen tasoilla spriteä ei ole (hotelli ei piirrä niitä)
    for (const p of lista) if (p && p._planeSprite && (!mallit[p.type] || (p._hasTexture && !mallit[p.type]._hasTexture))) mallit[p.type] = p;
    const tulos = [];
    for (const p of lista) {
      if (!p || !p.location || !p.leftSide || !p.rightSide) continue;
      const t = p.type === 2 ? 'lattia' : p.type === 1 ? 'seina' : p.type === 3 ? 'maisema' : null;
      if (!t || (p.type !== 3 && !nakyy[p.type])) continue;
      const q = { t, p: vektori(p.location), l: vektori(p.leftSide), r: vektori(p.rightSide), n2: (p._secondaryNormals || []).map(vektori), vari: p.color & 0xffffff, kuvio: null, tint: 0xffffff, aukot: [] };
      tulos.push(q);
      if (t === 'maisema') continue;
      const m = p._planeSprite ? p : mallit[p.type]; if (!m || !m._planeSprite) continue;
      const s = m._planeSprite;
      q.tint = Number.isFinite(s.tint) ? s.tint : 0xffffff;
      if (p._hasTexture !== false && m._hasTexture !== false) {
        const k = kuvio(t, s);
        if (k) {
          const w = k.kanvas.width, h = k.kanvas.height;
          const tp = p.type === 2 ? lattiaSiirto(p._textureOffsetX || 0, p._textureOffsetY || 0, TEKSELI, w, h) : [(p._textureOffsetX || 0) * w, (p._textureOffsetY || 0) * h];
          q.kuvio = { avain: k.nro, kanvas: k.kanvas, tp };
        }
      }
      for (const a of (p._planeSprite && p._planeSprite.children) || []) {   // ovi ja ikkunat: maskispritet, mustat pikselit leikkaavat
        const kuva = kuvaRuutu(a.texture); if (!kuva) continue;
        q.aukot.push({ x: a.x, y: a.y, w: a.width * (a.scale.x < 0 ? -1 : 1), h: a.height * (a.scale.y < 0 ? -1 : 1), kuva, W: p._planeSprite.width, H: p._planeSprite.height });
      }
    }
    return tulos;
  };
  // taustasävy kertoo lattian ja seinät vain, kun room_colorize_bg_only on päällä (main-live RoomVisualization.ts update, updateRoomColor)
  const taustavari = () => (malli('room_colorize_bg_only') && Number.isFinite(malli('room_background_color')) ? malli('room_background_color') & 0xffffff : 0xffffff);
  // koko huoneen himmennin (room_colorize_bg_only pois): hotelli kertoo valmiin huonekuvan yhdellä värillä, taustan mukaan lukien. Suodatin on
  //   masterissa vain silloin, kun se sävyttää (main-live DarkUI useRoom.ts setRoomFilterAttached), ja se luetaan sellaisenaan: huoneskripti voi
  //   ottaa himmentimen itselleen (1161.js), jolloin suodatinta ei ole, vaikka huoneen malli olisi himmeä.
  const himmennys = () => {
    const rc = e.getRoomInstanceRenderingCanvas(HUONE, 1), f = ((rc && rc.master && rc.master.filters) || []).find(q => q && [q.red, q.green, q.blue].every(Number.isFinite));
    return f ? [f.red, f.green, f.blue] : [1, 1, 1];
  };
  const avain = () => {
    const lista = tasotNyt();
    return [lista.length, ...['room_floor_type', 'room_wall_type', 'room_floor_thickness', 'room_wall_thickness', 'room_floor_visibility', 'room_wall_visibility', 'room_floor_hole_update_time'].map(malli), taustavari(),
      lista.map(p => (p._planeSprite ? (p._planeSprite.children || []).length + 1 : 0)).join(''), lista[0] && lista[0]._uniqueId].join('|');
  };
  const seinaesineet = () => (e.getRoomObjects(HUONE, 20) || []).filter(Boolean).map(o => {
    const l = o.getLocation(); if (!l) return null;
    return { id: o.id, p: [l.x, l.y, l.z], suunta: (o.getDirection() || {}).x || 0, kuva: kooste(o.visualization) };
  }).filter(q => q && q.kuva);
  return { avain, tasot, taustavari, himmennys, seinaesineet };
};

// ---- näkymä ---------------------------------------------------------------------------------------------------------------------
const luo = y => {
  const { T, e, HUONE, world, materiaali, tekstuuri, uusiKanvas, LAPI, LISA } = y;
  const lahde = y.lahde || hotelliLahde(y);
  const ryhma = new T.Group(); world.add(ryhma);
  let tasot = [], seinat = [], avain = null, esineAvain = null, esineet = [], lattiaTasoja = 0;
  const omat = { seina: [], esine: [] };   // vapautettavat: materiaalit ja tekstuurit
  const vapauta = nimi => { for (const q of omat[nimi].splice(0)) q.dispose(); };
  const tyhjenna = g => { for (const m of [...g.children]) { g.remove(m); if (m.isGroup) tyhjenna(m); else m.geometry.dispose(); } };
  const lattiaG = new T.Group(), seinaG = new T.Group(), esineG = new T.Group(); ryhma.add(lattiaG, seinaG, esineG);
  let seinaRyhmaOliot = [];   // [{ ryhma: seinäryhmä, g: T.Group }]

  const kertoVari = (a, b) => (((a >> 16 & 255) * (b >> 16 & 255) / 255 | 0) << 16) | (((a >> 8 & 255) * (b >> 8 & 255) / 255 | 0) << 8) | ((a & 255) * (b & 255) / 255 | 0);
  const hex = v => '#' + v.toString(16).padStart(6, '0');
  const sivutettu = (lahdeC, tint) => {   // kuvio kerrottuna sävyllä
    const c = uusiKanvas(lahdeC.width, lahdeC.height), g = c.getContext('2d'); g.drawImage(lahdeC, 0, 0);
    if (tint !== 0xffffff) { g.globalCompositeOperation = 'multiply'; g.fillStyle = hex(tint); g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'destination-in'; g.drawImage(lahdeC, 0, 0); }
    return c;
  };
  const varit = new Map();   // sävy -> 4x4-kanvas (kuvioton taso)
  const variKanvas = v => { let c = varit.get(v); if (!c) { varit.set(v, c = uusiKanvas(4, 4)); const g = c.getContext('2d'); g.fillStyle = hex(v); g.fillRect(0, 0, 4, 4); } return c; };
  const aukkoKuva = (t, tint) => {   // tason oma kuva: kuvio toistettuna, ovi- ja ikkunamaskit leikattu
    const [w, h] = koko(t), c = uusiKanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))), g = c.getContext('2d', { willReadFrequently: true });
    if (t.kuvio) {
      const k = sivutettu(t.kuvio.kanvas, tint), [tx, ty] = t.kuvio.tp, x0 = ((tx % k.width) + k.width) % k.width - k.width, y0 = ((ty % k.height) + k.height) % k.height - k.height;
      for (let x = x0; x < c.width; x += k.width) for (let yy = y0; yy < c.height; yy += k.height) g.drawImage(k, x, yy);
    } else { g.fillStyle = hex(tint); g.fillRect(0, 0, c.width, c.height); }
    for (const a of t.aukot) {
      const m = uusiKanvas(c.width, c.height), mg = m.getContext('2d', { willReadFrequently: true }), sx = c.width / a.W, sy = c.height / a.H;
      mg.scale(sx, sy); mg.translate(a.x, a.y); mg.scale(Math.sign(a.w), Math.sign(a.h)); mg.drawImage(a.kuva, 0, 0, Math.abs(a.w), Math.abs(a.h));
      const md = mg.getImageData(0, 0, c.width, c.height).data, kd = g.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < md.length; i += 4) if (md[i + 3] > 127 && !(md[i] | md[i + 1] | md[i + 2])) kd.data[i + 3] = 0;   // PlaneMaskFilter: musta = läpinäkyvä
      g.putImageData(kd, 0, 0);
    }
    return c;
  };
  const materiaalit = new Map();   // avain -> materiaali (lattia ja seinät)
  const tasoMat = (mAvain, kanvas, toisto) => {
    let m = materiaalit.get(mAvain);
    if (!m) {
      const tex = tekstuuri(kanvas, true); if (toisto) tex.wrapS = tex.wrapT = T.RepeatWrapping;
      m = materiaali('palikka', tex, { side: T.DoubleSide }); m.uniforms.kaista = { value: 0 };
      materiaalit.set(mAvain, m); omat.seina.push(tex, m);
    }
    return m;
  };
  // ryhmän tasot -> yksi verkko materiaalia kohti
  const rakennaTasot = (lista, g, tausta) => {
    const puskurit = new Map();
    for (const t of lista) {
      const tint = kertoVari(t.tint, tausta), varjo = (t.vari & 255) / 255;   // lattian ja seinän sivusävyt ovat harmaita (RoomVisualization.ts FLOOR_COLOR*, WALL_COLOR*)
      let mat, uv;
      if (t.aukot.length) { const c = aukkoKuva(t, tint); mat = tasoMat('a' + materiaalit.size, c, false); uv = [0, 0, 1, 1]; }
      else if (t.kuvio) { const k = t.kuvio.avain + '|' + tint; mat = materiaalit.get(k) || tasoMat(k, sivutettu(t.kuvio.kanvas, tint), true); uv = uvt(t); }
      else { mat = tasoMat('v' + tint, variKanvas(tint), false); uv = [0, 0, 1, 1]; }
      let b = puskurit.get(mat); if (!b) puskurit.set(mat, b = { p: [], u: [], n: [], s: [], i: [] });
      const [u0, v0, u1, v1] = uv, alku = b.p.length / 3, uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      kulmat(t).forEach((p, k) => { b.p.push(...maailma(p)); b.u.push(...uvs[k]); b.n.push(0, 1, 0); b.s.push(varjo); });
      b.i.push(alku, alku + 2, alku + 1, alku, alku + 3, alku + 2);
    }
    for (const [mat, b] of puskurit) g.add(verkko(b, mat));
  };
  const verkko = (b, mat) => {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2));
    geo.setAttribute('normaali', new T.Float32BufferAttribute(b.n, 3)); geo.setAttribute('varjo', new T.Float32BufferAttribute(b.s, 1)); geo.setIndex(b.i);
    const m = new T.Mesh(geo, mat); m.frustumCulled = false; return m;
  };
  const rakennaHuone = () => {
    tyhjenna(lattiaG); tyhjenna(seinaG); vapauta('seina'); materiaalit.clear(); seinaRyhmaOliot = [];
    tasot = lahde.tasot(); const tausta = lahde.taustavari();
    const lattia = tasot.filter(t => t.t === 'lattia'); lattiaTasoja = lattia.length;
    rakennaTasot(lattia, lattiaG, tausta);
    seinat = seinaRyhmat(tasot);
    for (const r of seinat) { const g = new T.Group(); seinaG.add(g); rakennaTasot(r.tasot, g, tausta); seinaRyhmaOliot.push({ ryhma: r, g }); }
    esineAvain = null;
  };
  // seinäesineet seinän pinnassa; 0,01 irti seinästä, ettei pinta välky (ulkonäköarvo)
  const rakennaEsineet = lista => {
    for (const q of esineet) if (q.g.parent) q.g.parent.remove(q.g);
    for (const q of esineet) for (const m of q.g.children) m.geometry.dispose();
    esineet = []; vapauta('esine');
    for (const o of lista) {
      const r = seinaEsineelle(seinat, o.p), pitkinY = r ? Math.abs(r.etu.l[1]) > Math.abs(r.etu.l[0]) : Math.round(o.suunta / 90) % 2 === 1;
      const n = r ? r.n : pitkinY ? [1, 0, 0] : [0, 1, 0], k = o.kuva, g = new T.Group();
      for (const [kanvas, tapa, irti] of [[k.c, 'kuva', 0.01], [k.lisa, 'lisa', 0.02]]) {
        if (!kanvas) continue;
        const tex = tekstuuri(kanvas, false); omat.esine.push(tex);
        const kp = [[k.l, k.t], [k.l + k.c.width, k.t], [k.l + k.c.width, k.t + k.c.height], [k.l, k.t + k.c.height]].map(([px, py]) => maailma(summa(seinaPiste(o.p, pitkinY, px, py), n, irti)));
        const b = { p: kp.flat(), u: [0, 0, 1, 0, 1, 1, 0, 1], n: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], s: [0.95, 0.95, 0.95, 0.95], i: [0, 2, 1, 0, 3, 2] };
        for (const [kaista, lisa, jarjestys] of tapa === 'lisa' ? [[3, LISA, 5]] : [[1, {}, 1], [2, LAPI, 4]]) {
          const mat = materiaali('palikka', tex, Object.assign({ side: T.DoubleSide }, lisa)); mat.uniforms.kaista = { value: kaista }; omat.esine.push(mat);
          const m = verkko(b, mat); m.renderOrder = jarjestys; g.add(m);
        }
      }
      const i = seinaRyhmaOliot.findIndex(q => q.ryhma === r);
      const isa = i >= 0 ? seinaRyhmaOliot[i].g : esineG, [vx, vy] = [k.l, k.t]; isa.add(g);
      const kp = [[vx, vy], [vx + k.c.width, vy], [vx + k.c.width, vy + k.c.height], [vx, vy + k.c.height]].map(([px, py]) => maailma(summa(seinaPiste(o.p, pitkinY, px, py), n, 0.01)));   // 0.01 = kuvan paikka yllä
      esineet.push({ id: o.id, g, isa, kp, kuva: { width: k.c.width, height: k.c.height, alfa: (px, py) => Math.max(...[k.c, k.lisa].filter(Boolean).map(c => c.getContext('2d').getImageData(px, py, 1, 1).data[3])) } });
    }
  };
  // taivas: taustakalusteen maisema palloon kameran ympärille. Kuva kiertää pallon peilattuna ja parillisen määrän kertoja (saumaton); koko on
  //   lähin, jossa kuvapiste näkyy suunnilleen hotellin kokoisena (näkymän 70 asteen kuvakulma, ruudun korkeus)
  const taivasG = new T.Group(); taivasG.visible = false; world.add(taivasG); omat.taivas = []; let taivasAvain = '';
  const rakennaTaivas = k => {
    tyhjenna(taivasG); vapauta('taivas'); taivasG.visible = !!k; if (!k) return;
    const W = k.c.width, H = k.c.height, aste = 70 / Math.max(1, window.innerHeight), kertaa = 2 * Math.max(1, Math.round(360 / (W * aste) / 2)), pysty = 180 / (360 / kertaa / W * H);
    for (const [kanvas, kaista, lisa] of [[k.c, 1, {}], [k.c, 2, LAPI], [k.lisa, 3, LISA]]) {
      if (!kanvas) continue;
      const tex = tekstuuri(kanvas, false); tex.wrapS = tex.wrapT = T.MirroredRepeatWrapping;
      const mat = materiaali('palikka', tex, Object.assign({ side: T.DoubleSide }, lisa, { depthWrite: false })); mat.uniforms.kaista = { value: kaista }; omat.taivas.push(tex, mat);
      const b = { p: [], u: [], n: [], s: [], i: [] }, N = 48, M = 24;   // pallon jako
      for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
        const a = i / N * 2 * Math.PI, h = (0.5 - j / M) * Math.PI;
        b.p.push(TAIVAS_R * Math.cos(h) * Math.cos(a), TAIVAS_R * Math.sin(h), TAIVAS_R * Math.cos(h) * Math.sin(a)); b.u.push(i / N * kertaa, 0.5 + (j / M - 0.5) * pysty); b.n.push(0, 1, 0); b.s.push(-1);   // -1: ei valoa
        if (i < N && j < M) { const q = j * (N + 1) + i; b.i.push(q, q + 1, q + N + 2, q, q + N + 2, q + N + 1); }
      }
      const m = verkko(b, mat); m.renderOrder = -3; taivasG.add(m);
    }
  };
  const paivitaTaivas = () => {   // kuva luetaan kerran tilaa kohti: taustan animaatio (tähdenlento, pilvet) ei liiku
    const o = (e.getRoomObjects(HUONE, 10) || []).find(q => q && /roombg/.test(q.type) && q.visualization && (q.visualization.sprites || []).some(s => s && s.visible && s.texture && onTausta(s)));
    const a = o ? o.id + '|' + o.type + '|' + (o.getState ? o.getState(0) : 0) : ''; if (a === taivasAvain) return;
    const k = o && y.taustakuva ? y.taustakuva(o.visualization) : null; if (o && !k) return;   // kuva purkautuu vielä
    taivasAvain = a; rakennaTaivas(k);
  };
  let mattoMuisti = new Map();
  const mattotieto = r => { const g = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1), p = g && g.getScreenPosition && r.o.getLocation && g.getScreenPosition(r.o.getLocation()), s = ((r.o.visualization || {}).sprites || []).filter(q => q && q.visible && q.texture).map(q => q.relativeDepth || 0);
    return { id: r.id, x: r.x, y: r.y, z: r.z, sx: r.sx, sy: r.sy, syvyys: (p ? p.z : -(r.x + r.y) * Math.SQRT1_2) + (s.length ? Math.min(...s) : 0) }; };
  const paivita = () => {
    paivitaTaivas();
    const a = lahde.avain(); let muuttui = false;
    if (a !== avain) { avain = a; rakennaHuone(); muuttui = true; }
    const lista = lahde.seinaesineet(), ea = lista.map(o => o.id + ':' + o.kuva.avain + ':' + o.p.join()).join(';');
    if (ea !== esineAvain) { esineAvain = ea; rakennaEsineet(lista); muuttui = true; }
    // kuvio purkautui vasta nyt: seuraava luku yrittää uudestaan
    if (muuttui && tasot.some(t => t.t !== 'maisema' && !t.kuvio && t.tint === 0xffffff)) avain = null;
    return muuttui;
  };
  const matto = r => { const m = r.o && r.o.model, q = LAATAT[r.nimi];
    if (q && r.kuva) { r.sx = q.sx; r.sy = q.sy; r.kuva = Object.assign({}, r.kuva, { t: r.kuva.t + q.nosto }); return true; }
    return !!m && onMatto(korkeus(m), m.getValue('furniture_allow_walk') === 1, r.kuva); };
  return {
    paivita, matto, onTausta, matot: lista => { mattoMuisti = mattotasot(lista.map(mattotieto)); }, mattotaso: r => (mattoMuisti.get(r.id) || 0) * MATTOPORRAS, himmennys: () => (lahde.himmennys ? lahde.himmennys() : [1, 1, 1]),
    lattia: () => lattiaTasoja > 0,
    // kamera = three-kameran paikka (maailma)
    kehys: (kamera, silmat) => { taivasG.position.copy(kamera); const h = [kamera.x - 0.5, kamera.z - 0.5, kamera.y]; for (const q of seinaRyhmaOliot) q.g.visible = ryhmaNakyy(q.ryhma, h, silmat); },
    sade: (o, d) => lattiaSade(tasot, o, d),
    // lähin seinäesine säteellä { id, t } tai null; piilossa olevan seinän esineisiin ei osu
    seinaesine: (o, d) => { let paras = null; for (const q of esineet) { const t = q.isa.visible ? seinaKuvaan(q.kp, q.kuva, o, d) : null; if (t !== null && !(paras && paras.t <= t)) paras = { id: q.id, t }; } return paras; },
    kalusteenRuutu: (r, o, d) => kalusteenRuutu(r, r.z + (korkeus(r.o.model) || 0), o, d),
    kavelykartta: (kalusteet, varatut) => {
      const hm = e.getFurnitureStackingHeightMap(HUONE), wg = e.getLegacyWallGeometry(HUONE), h = e.objectEventHandler; if (!hm || !wg) return null;
      const lista = [];
      for (const r of kalusteet) { const m = r.o.model; if (m) lista.push({ x: Math.round(r.x), y: Math.round(r.y), sx: r.sx, sy: r.sy, ylin: r.z + (korkeus(m) || 0), kavelee: m.getValue('furniture_allow_walk') !== 0 }); }
      return kavelykartta(hm, (x, y) => wg.isRoomTile(x, y), (x, y) => !(h && typeof h.isSurfaceTileOpen === 'function' && h.isSurfaceTileOpen(HUONE, x, y) === false), lista, varatut);
    },
    tila: () => ({ tasoja: tasot.length, seinaryhmia: seinat.length, seinaesineita: esineet.length, seinat: seinaRyhmaOliot.map(q => ({ nakyy: q.g.visible, n: q.ryhma.n, p: q.ryhma.etu.p, l: q.ryhma.etu.l, r: q.ryhma.etu.r })) }),
    sulje: () => { world.remove(ryhma); tyhjenna(ryhma); vapauta('seina'); vapauta('esine'); world.remove(taivasG); tyhjenna(taivasG); vapauta('taivas'); },
  };
};

const api = { luo, hotelliLahde, maailma, kulmat, koko, uvt, lattiaSiirto, seinaRyhmat, ryhmaNakyy, seinaPiste, seinaEsineelle, seinaKuvaan, onMatto, onTausta, mattotasot, lattiaSade, kalusteenRuutu, kavelykartta, TEKSELI, MATTO_Z };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
return api;
