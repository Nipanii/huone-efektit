// Huone 1167: 3D-näkymän puhtaat funktiot (ei DOMia, ei hotellia). Ladataan vasta 3D-napista (1167-3d.js); testataan nodella.
// Koordinaatit: hotellin ruutu (x, y, korkeus z) on 3D-maailmassa (x, z, y): ruutu (x, y) täyttää välit x..x+1 ja y..y+1, korkeus ylöspäin.
'use strict';

const maailmaan = (x, y, z) => [x + 0.5, z, y + 0.5];

// Hotellin ilmansuunta 0..7: 0 = -y, 2 = +x, 4 = +y, 6 = -x (hotellin oma kamera katsoo suunnasta 3 = +x+y).
const ilmansuunta = (dx, dy) => ((Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) % 8) + 8) % 8;

// Minkä suunnan kuva näytetään, kun hahmo katsoo suuntaan 'suunta' ja kamera on kohdassa (kx, ky) hotellin ruuduissa.
//   Kun kamera on siellä missä hotellin oma kamera (suunta 3), tulos on hahmon oma suunta.
const kuvanSuunta = (suunta, kx, ky, x, y) => ((suunta - ilmansuunta(kx - x, ky - y) + 3) % 8 + 8) % 8;

// Kameran kierto hotellin omasta kamerasta neljänneskierroksina (0..3): kalusteen kuva katsotaan suunnasta (oma suunta + 2 * kierto) % 8.
//   kulma = kameran kiertokulma (kamera suunnassa (cos, sin) kohteesta); hotellin kamera on suunnassa 3 (135 astetta, kierto 0).
const kameranKierto = kulma => ((Math.round((135 - Math.atan2(Math.cos(kulma), -Math.sin(kulma)) * 180 / Math.PI) / 90) % 4) + 4) % 4;

// Mistä kalusteen omasta kuvasta näkymä suunnasta d (0..7) tehdään: onko(i) = kalusteella on suunnan i kuva. Palauttaa { d, peili } tai null.
//   Puuttuva suunta: ensin peilikuva suunnasta 6 - d (peilaus vaihtaa hotellin x:n ja y:n, joten se näyttää suunnan d ja pitää sen ruudut),
//   sitten vastakkainen suunta d + 4 (samat ruudut, kuva ei käänny).
const valitseKuva = (d, onko) => {
  if (onko(d)) return { d, peili: false };
  const m = (14 - d) % 8; if (onko(m)) return { d: m, peili: true };
  const v = (d + 4) % 8; if (onko(v)) return { d: v, peili: false };
  return null;
};

// Säde vokseliruudukon läpi (DDA). o, d maailman koordinaateissa, koko = [X, Y, Z] maailman akseleilla, kiintea(x, y, z) maailman soluille.
//   Palauttaa { solu: [x, y, z], normaali: [..], t } tai null. Lattia (y = 0) osuu, jos sen alla ei ole muuta.
const sade = (o, d, koko, kiintea, maxT = Infinity) => {
  // säde alkaa ruudukon ulkopuolelta: siirry ensin sen reunalle
  let t0 = 0, t1 = maxT, sisaan = -1;
  for (let a = 0; a < 3; a++) {
    if (!d[a]) { if (o[a] < 0 || o[a] >= koko[a]) return null; continue; }
    let p = (0 - o[a]) / d[a], q = (koko[a] - o[a]) / d[a]; if (p > q) [p, q] = [q, p];
    if (p > t0) { t0 = p; sisaan = a; }
    if (q < t1) t1 = q;
  }
  if (t0 > t1) return null;
  const s = [0, 0, 0], askel = [0, 0, 0], seur = [0, 0, 0], vali = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const p = o[a] + d[a] * t0;
    s[a] = Math.min(koko[a] - 1, Math.max(0, Math.floor(p)));
    askel[a] = d[a] > 0 ? 1 : d[a] < 0 ? -1 : 0;
    vali[a] = d[a] ? Math.abs(1 / d[a]) : Infinity;
    seur[a] = d[a] ? (s[a] + (d[a] > 0 ? 1 : 0) - o[a]) / d[a] : Infinity;
  }
  let t = t0, akseli = sisaan;
  const normaali = () => { const n = [0, 0, 0]; if (akseli >= 0) n[akseli] = -askel[akseli]; else n[1] = 1; return n; };
  for (;;) {
    if (kiintea(s[0], s[1], s[2])) return { solu: s.slice(), normaali: normaali(), t };
    akseli = seur[0] < seur[1] ? (seur[0] < seur[2] ? 0 : 2) : (seur[1] < seur[2] ? 1 : 2);
    t = seur[akseli]; if (t > t1) break;
    s[akseli] += askel[akseli]; seur[akseli] += vali[akseli];
    if (s[akseli] < 0 || s[akseli] >= koko[akseli]) break;
  }
  // lattiataso ruudukon pohjalla
  if (d[1] < 0 && akseli === 1 && s[1] < 0) return { solu: [s[0], -1, s[2]], normaali: [0, 1, 0], t };
  return null;
};

// Säteen osumasta hotellin ruutu, johon kävellään: päältä osuessa palikan ruutu, sivulta osuessa viereinen ruutu sillä puolella.
const klikRuutu = osuma => osuma ? { x: osuma.solu[0] + osuma.normaali[0], y: osuma.solu[2] + osuma.normaali[2] } : null;

// WASD kameran suunnasta hotellin ilmansuunnaksi. kulma = kameran kiertokulma: kamera on suunnassa (cos, sin) kohteesta.
//   eteen = +1/-1, sivuun = +1 (oikealle)/-1. Palauttaa [dx, dy] (-1..1) tai null.
const askelSuunta = (kulma, eteen, sivuun) => {
  if (!eteen && !sivuun) return null;
  const fx = -Math.cos(kulma), fy = -Math.sin(kulma);
  const x = fx * eteen - fy * sivuun, y = fy * eteen + fx * sivuun;
  const s = ilmansuunta(x, y) * Math.PI / 4;
  return [Math.round(Math.sin(s)) || 0, Math.round(-Math.cos(s)) || 0];   // || 0: ei -0
};

// Kauimmainen ruutu suorassa linjassa, johon hotellin säännöillä pääsee. avoin(x, y) -> pinnan korkeus tai null.
//   NOUSU: PluginManager.java:105 pathfinder.step.maximum.height (ylös; alas saa pudota). Sama sääntö kuin 1167-ydin.js tavoitettavat.
const NOUSU = 1.1;
const suoraanKohde = (x, y, z, dx, dy, avoin) => {
  let q = null;
  for (;;) {
    const i = x + dx, j = y + dy, k = avoin(i, j);
    if (k === null || k - z > NOUSU) break;
    if (dx && dy && avoin(i, y) === null && avoin(x, j) === null) break;   // AdjacentTileFinder.isBlockedDiagonal
    x = i; y = j; z = k; q = { x, y };
  }
  return q;
};

// Kolmiulotteisen palikan tahko hotellin isometrisesta kuvasta: canvasin setTransform, joka vie lähteen suunnikkaan
//   O + u*U + v*V (u, v välillä 0..1) kohteen neliöön n x n.
const tahkoMuunnos = (O, U, V, n) => {
  const det = U[0] * V[1] - V[0] * U[1];
  const a = V[1] / det * n, b = -U[1] / det * n, c = -V[0] / det * n, d = U[0] / det * n;
  return [a, b, c, d, -(a * O[0] + c * O[1]), -(b * O[0] + d * O[1])];
};
// Kuution tahkot koostekuvassa (64 px leveä, yläkärki keskellä ylhäällä, sivun korkeus = kuvan korkeus - 32): ylä, vasen (+y), oikea (+x).
const kuutionTahkot = (w, h) => {
  const sh = Math.max(1, h - 32), k = w / 2;
  return [[[k, 0], [32, 16], [-32, 16]], [[k - 32, 16], [32, 16], [0, sh]], [[k, 32], [32, -16], [0, sh]]];
};

// Hyllypakkaus atlasiin, reunaan 'vali' pikseliä toistoa. lisaa(w, h) -> [x, y] tai null (atlas täynnä: tee suurempi).
const pakkaaja = (koko, vali = 4) => {
  let x = 0, y = 0, rivi = 0;
  return { lisaa(w, h) {
    const W = w + 2 * vali, H = h + 2 * vali;
    if (x + W > koko) { x = 0; y += rivi; rivi = 0; }
    if (W > koko || y + H > koko) return null;
    const q = [x + vali, y + vali]; x += W; if (H > rivi) rivi = H;
    return q;
  } };
};

// Muutosten seuranta: vanha ja uusi Map(id -> tunniste). Tunniste = mikä tahansa merkkijono, joka muuttuu kun kaluste pitää piirtää uudestaan.
const muutokset = (vanha, uusi) => {
  const lisatty = [], muuttunut = [], poistettu = [];
  for (const [id, t] of uusi) { const v = vanha.get(id); if (v === undefined) lisatty.push(id); else if (v !== t) muuttunut.push(id); }
  for (const id of vanha.keys()) if (!uusi.has(id)) poistettu.push(id);
  return { lisatty, muuttunut, poistettu, n: lisatty.length + muuttunut.length + poistettu.length };
};

// Maaston onttojen kohtien paikkaus (vain 3D:n piirto). Huone on rakennettu yhdestä suunnasta katsottavaksi: maaston pinnan alla ei ole
//   mitään. palikat = [{ x, y, z (kokonaisluku), typeId, nimi, vesi }]. Pohja = yleisin vesipalikan korkeus (merenpinta).
//   Sarakkeen alin palikka täytetään alaspäin pohjaan asti. Sarakkeet, joissa on alempana jotain (lattia, maa, vesi), jäävät ennalleen:
//   rakennusten sisätilat, ovet, kaaret, sillat veden päällä, puiden latvukset maan päällä ja luola. Lähteeksi eivät kelpaa
//   lehdet (FurnitureData: bc_block_grass*2, *3, *4 = typeId 5583, 5584, 5585). Lehtien alle, joiden kohdalta maa puuttuu kokonaan, tulee vain maanpinta
//   pohjan tasolle ({ pinta: true }). Palauttaa [{ x, y, z, lahde: palikka, pinta? }].
const LEHDET = [5583, 5584, 5585];
const eiTayta = p => LEHDET.includes(p.typeId);
const taytot = palikat => {
  const vedet = new Map(), alin = new Map();
  for (const p of palikat) {
    if (p.vesi) vedet.set(p.z, (vedet.get(p.z) || 0) + 1);
    const k = p.x + ',' + p.y, a = alin.get(k); if (!a || p.z < a.z) alin.set(k, p);
  }
  let pohja = null, n = 0; for (const [z, m] of vedet) if (m > n) { pohja = z; n = m; }
  const ulos = []; if (pohja === null) return ulos;
  for (const p of alin.values()) {
    if (!eiTayta(p)) for (let z = pohja; z < p.z; z++) ulos.push({ x: p.x, y: p.y, z, lahde: p });
    else if (p.z > pohja) ulos.push({ x: p.x, y: p.y, z: pohja, lahde: p, pinta: true });   // latvus jää, maanpinta sen alle
  }
  return ulos;
};

// Huonekalun laji 3D:ssä luokkanimen mukaan (demon build.py, 22.12.).
const laji = nimi => {
  const n = String(nimi || '').split('*')[0];
  if (/^(bc_(block_|terra|stone|lavarock)|woodblock_color)/.test(n)) return 'kuutio';
  if (n === 'roombg_color') return 'ohita';
  if (n === 'lodge_dark_floor' || n === 'kasja_sghibli_traintracks' || n === 'Yvess5_Mine_TracEnd') return 'lattia';
  if (n === 'habbox_breana_barriere2') return 'aita';
  if (n === 'country_wheat') return 'vilja';
  return 'levy';
};

const api = { maailmaan, ilmansuunta, kuvanSuunta, sade, klikRuutu, askelSuunta, suoraanKohde, kameranKierto, valitseKuva, tahkoMuunnos, kuutionTahkot, pakkaaja, muutokset, taytot, laji, NOUSU };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
return api;
