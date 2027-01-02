// Huone 1369: vartijan 3D-kaukoputki (Three.js, paikallinen näkymä pelaajan omasta paikasta muurilla).
// Palauttaa selainkäytössä window.squid1369Putki3d -rajapinnan; nodessa module.exports puhtaille funktioille.
// Koordinaatit: hotellin (x, y, z) -> 3D-maailma (x + 0.5, z, y + 0.5) (sama kuin huoneet/3d-huone.js).
(function () {
  'use strict';

  const VERSIO = '1369-putki3d-4';
  const KAMERA_SILMA_NOSTO = 1.5;      // silmien korkeus muurin kävelytasosta: korkeampi kamera (12) kadotti ampujan paikan ja seinät näkymästä
  const MUURI_Z_OLETUS = 8.5;          // muurin kävelytason korkeus huoneessa 1369
  const PUTKI_FOV = 55;                // teleobjektiivin näkökenttä asteina
  const RAJAUS_OLETUS = 2.2;           // kuvan korkeus = 2 x tämä x hahmon korkeus (omistaja 1.1.2027 01:18: 3.4 oli liian kaukana)
  const ZOOM_VERTAILU = 25;            // käsizoom: rajaus on tarkka tällä etäisyydellä (ruutua), kuvakulma ei muutu tähdätessä
  const RAJAUS_MIN = 0.6;              // rulla lähentää tähän
  const RAJAUS_MAX = 9;                // rulla loitontaa tähän
  const PUTKI_NEAR = 0.2;
  const PUTKI_FAR = 200;
  const PUTKI_RAJAT = [2, 2, 70, 100];  // tähtäyspiste on maassa: lähtöviivalla seisovan päähän tähdätessä se on monta ruutua hänen takanaan
  const SEINA_KORKEUS = 8.5;           // muurin yläreuna (kamera 10.0 katsoo yli)
  const SEINA_PAKSUUS = 1.0;
  const SEINA_TAIVAS = 0xa7cccc;       // maalatun seinän taivaan väri
  const SEINA_JATKO = 24;              // seinät ja hiekka jatkuvat ampujan muurin taakse näin monta ruutua: lähdön pää ei katkea tyhjään
  const KENTTA_X0 = 4;
  const KENTTA_X1 = 36;
  const KENTTA_Y0 = 4;
  const KENTTA_Y1 = 56;
  const AS = (typeof window !== 'undefined' && window.squidAsetukset && typeof kupla !== 'undefined' && kupla && kupla.roomId && window.squidAsetukset[Number(kupla.roomId())]) || {}; // huonekohtaiset luvut (esim. 1381-asetukset.js)
  const NUKKE_ID = AS.nukkeId || 1031889;
  const NUKKE_SIJAINTI = { x: 19, y: 7, z: 0 };
  const NUKKE_KULMAT = [0, 45, 90, 135, 180];
  // Välikulmat (esim. 67.5 -> s-067-*.png) otetaan käyttöön, kun kuvat ovat kansiossa. Puuttuva kuva jättää välin pois.
  const NUKKE_VALIKULMAT = [67.5, 72, 80];
  const NUKKE_RAJAT = { '45-67.5': 35, '67.5-72': 52, '72-80': 68, '67.5-80': 62, '80-90': 82, '67.5-90': 80 }; // muut rajat puolivälissä
  const NUKKE_ASENNOT = ['suora', 'kaannetty'];
  const NUKKE_HYSTEREESI_AST = 6;      // rajalle hystereesi, jotta kuva ei vaihtele edestakaisin
  const NUKKE_KORKEUS_OLETUS = 5.2;    // varakorkeuden oletus, jos huoneen nukkespritea ei ole
  const PUU_TYYPPI = 'BW_PlatanoPicchiatore';
  const PUU_SIJAINTI = { x: 19, y: 4, z: 0 };
  const PUU_KOKO = 0.8;               // sama kuin huoneet/1369-puu.js
  const PUU_OY_SUHDE = 438 / 460;      // juuren pystysijainti kuvassa yläreunasta
  const PUU_KUVA_POLKU = 'kuvat/1369/puu.png';
  const PUU_OLETUS_PX = 460;
  const PUU_EDESSA = 6;                // takamuurilla näin monen ruudun päässä sivulla puu on kentän edessä
  const PUU_KUULTAA = 0.35;
  // Iso telkkari muurilla (omistaja 1.1.2027 05:22). Mitat kalusteen kuvasta (1369-tv.js ISO_RUUTU): ruutu 6 x 4,31, kehys sen ympärillä.
  const TV_RUUTU_W = 6, TV_RUUTU_H = 138 / 32, TV_KEHYS_W = 8.2, TV_KEHYS_H = 5.5;
  const TV_SEINASTA = 1.12;
  // Kuvan vienti tekstuuriksi odottaa näytönohjainta: joka ruudulla vietynä kiikarin kuvataajuus puolittui (mitattu 60 -> 30).
  const TV_VALI_MS = 50;
  // Huonekuvassa kaluste on irti seinästä mutta näyttää olevan siinä: sama kohta ruudulla on seinän pinnassa (x, y ja z vähenevät yhtä paljon).
  const laskeTvPaikka = (tv) => {
    const vasen = (((Number(tv.suunta) || 0) % 360) + 360) % 360 === 90;
    const t = (vasen ? tv.x : tv.y) - 0.5;
    const pitkin = (vasen ? tv.y : tv.x) - t + 2 + 0.5, z = tv.z - t + 0.5 + TV_RUUTU_H / 2;
    return vasen ? { x: TV_SEINASTA, y: z, z: pitkin, kulma: Math.PI / 2 } : { x: pitkin, y: z, z: TV_SEINASTA, kulma: 0 };
  };
  const KELLO_ID = AS.kelloId || 1031920;
  const KELLO_TYYPPI = 'bb_counter';
  const KELLO_TAUSTA_TYYPPI = 'habbox_store_linette';
  const KELLO_TAUSTA_Y = 3;
  const KELLO_SIIRTO = { x: 2, y: 1, z: 2.6 };
  const KELLO_OLETUS_SIJAINTI = {
    x: 17 + KELLO_SIIRTO.x,
    y: 3 + KELLO_SIIRTO.y,
    z: 11.2 + KELLO_SIIRTO.z,
  };
  const KELLO_LEVEYS = 3.2;
  const KELLO_KORKEUS = 1.5;
  const KELLO_ETUSIIRTO = 0.12;        // taulu aavistuksen taustapalojen etupuolelle

  // Piirtojärjestyksen vuoksi huoneessa kameraa kohti siirrettyjen kalusteiden oikeat paikat tähtäimessä.
  const PUTKI_SIJAINTI_SAANNOT = [
    { nimi: 'nukke', id: NUKKE_ID, tyyppi: null, paikka: NUKKE_SIJAINTI },
    { nimi: 'puu', id: null, tyyppi: PUU_TYYPPI, paikka: PUU_SIJAINTI },
    { nimi: 'kello', id: KELLO_ID, tyyppi: KELLO_TYYPPI, siirto: KELLO_SIIRTO },
    { nimi: 'kelloTausta', id: null, tyyppi: KELLO_TAUSTA_TYYPPI, ehtoY: KELLO_TAUSTA_Y, siirto: KELLO_SIIRTO },
  ];
  const HAHMO_LEVEYS_OLETUS = 1.05;    // seisovan hahmon leveys ruutuina ennen spriten latautumista
  const HAHMO_KORKEUS_OLETUS = 2.45;   // seisovan hahmon korkeus ruutuina ennen spriten latautumista
  const MAKAA_LEVEYS_OLETUS = 2.25;    // makaavan hahmon leveys ruutuina
  const MAKAA_KORKEUS_OLETUS = 0.95;   // makaavan hahmon korkeus ruutuina
  const SPRITE_SCALE = 1 / 32;         // 32 px = 1 huoneruutu (sama kuin 3d-huone.js TEKSELI)
  const THREE_POLKU = 'huoneet/1167-3d-three.js';
  const OLETUS_POHJA = 'https://nipanii.github.io/huone-efektit/';

  // ---- Puhtaat matemaattiset apufunktiot (testattavissa nodessa ilman WebGL:ää) ----

  const maailmaan = (x, y, z = 0) => [Number(x) + 0.5, Number(z), Number(y) + 0.5];

  // Huoneen isometrisen kuvan nurkat maan tasossa [x, 0, y] tahran ruudun suhteen: vasen ylä, oikea ylä, oikea ala, vasen ala.
  const veriNurkat = (t) => {
    const p = (px, py) => [px / 64 + py / 32, 0, py / 32 - px / 64];
    const x1 = t.ox + t.kanvas.width, y1 = t.oy + t.kanvas.height;
    return [p(t.ox, t.oy), p(x1, t.oy), p(x1, y1), p(t.ox, y1)];
  };

  const oikaiseEsineSijainti = (esine) => {
    if (!esine) return null;
    const x = Number(esine.x) || 0;
    const y = Number(esine.y) || 0;
    const z = Number(esine.z) || 0;
    const id = esine.id != null ? Number(esine.id) : null;
    const tyyppi = String(esine.tyyppi || '');
    for (const s of PUTKI_SIJAINTI_SAANNOT) {
      if (s.id != null && id === s.id) {
        return s.paikka ? { ...s.paikka } : { x: x + s.siirto.x, y: y + s.siirto.y, z: z + s.siirto.z };
      }
      if (s.tyyppi && tyyppi === s.tyyppi && (s.ehtoY == null || Math.round(y) === s.ehtoY)) {
        return s.paikka ? { ...s.paikka } : { x: x + s.siirto.x, y: y + s.siirto.y, z: z + s.siirto.z };
      }
    }
    return { x, y, z };
  };

  // Istumakuvia on vain parillisissa suunnissa, parittomassa peli piirtäisi seisovan.
  const ISTU_SUUNTA = [0, 2, 2, 2, 4, 4, 6, 6];
  const nukkeKuvaPolku = (kulmaStr, asento) => `kuvat/1369/nukke/s-${kulmaStr}-${asento}.png`;

  const nukkeKulmaStr = (kulma) => String(Math.floor(kulma)).padStart(3, '0');

  const nukkeRaja = (a, b) => NUKKE_RAJAT[`${a}-${b}`] || (a + b) / 2;

  // kulmat nousevassa järjestyksessä
  const lahinNukkeKulma = (absDeg, kulmat) => kulmat.find((k, i) => i === kulmat.length - 1 || absDeg < nukkeRaja(k, kulmat[i + 1]));

  // Kuvan alue ulottuu naapurikulman rajaan (+ hystereesi).
  const nukkeKulmaPitaa = (absDeg, kulma, kulmat, h) => {
    const i = kulmat.indexOf(kulma);
    return (i === 0 || absDeg >= nukkeRaja(kulmat[i - 1], kulma) - h)
      && (i === kulmat.length - 1 || absDeg <= nukkeRaja(kulma, kulmat[i + 1]) + h);
  };

  // Kulma = nuken etusuunnan (+y, kentälle) ja katsojan suunnan välinen kulma nukesta mitattuna.
  // Kuvissa s-045/090/135 nenä osoittaa ruudun oikealle: vasemmalta muurilta (dx < 0) katsottuna oikea on +y (arkut),
  // joten peilaus on false; oikealta (dx > 0) katsottuna kuva peilataan (peilaus = true).
  const laskeNukkeKuva = (katsojaX, katsojaY, nukkeX = NUKKE_SIJAINTI.x, nukkeY = NUKKE_SIJAINTI.y, katsoo = false, edellinen = null, hystereesiAst = NUKKE_HYSTEREESI_AST, kulmat = NUKKE_KULMAT) => {
    const dx = (Number(katsojaX) || 0) - (Number(nukkeX) || 0);
    const dy = (Number(katsojaY) || 0) - (Number(nukkeY) || 0);
    const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
    const absDeg = Math.abs(deg);
    const h = Math.max(0, Number(hystereesiAst) || 0);

    const kulma = edellinen && kulmat.includes(edellinen.kulma) && nukkeKulmaPitaa(absDeg, edellinen.kulma, kulmat, h)
      ? edellinen.kulma
      : lahinNukkeKulma(absDeg, kulmat);

    let peilaus = false;
    if (kulma > 0 && kulma < 180) {
      if (edellinen && typeof edellinen.peilaus === 'boolean' && edellinen.kulma > 0 && edellinen.kulma < 180 && (absDeg <= h || absDeg >= 180 - h)) {
        peilaus = edellinen.peilaus;
      } else {
        peilaus = dx > 0;
      }
    }

    const kulmaStr = nukkeKulmaStr(kulma);
    const asento = katsoo ? 'suora' : 'kaannetty';
    const avain = `s-${kulmaStr}-${asento}`;
    return { kulma, kulmaStr, peilaus, asento, avain, asteet: deg };
  };

  const muotoileKelloAika = (sekunnit) => {
    if (sekunnit == null || !Number.isFinite(Number(sekunnit))) return '--:--';
    const s = Math.max(0, Math.floor(Number(sekunnit)));
    const m = Math.floor(s / 60);
    const ss = s % 60;
    return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  };

  // Kello osoittaa +y-suuntaan (kentälle): takaa katsottuna numeroita ei näy.
  const nakyykoKelloEdesta = (katsojaY, kelloY = KELLO_OLETUS_SIJAINTI.y) => Number(katsojaY) > Number(kelloY);

  const onOmaMuuriPalikka = (x, y, z) => {
    const rx = Math.round(Number(x));
    const ry = Math.round(Number(y));
    return Number(z) >= 7 && (rx === 0 || ry === 0);
  };

  const laskeKameranPaikka = (omaLoc) => {
    const ox = omaLoc && Number.isFinite(Number(omaLoc.x)) ? Number(omaLoc.x) : 0;
    const oy = omaLoc && Number.isFinite(Number(omaLoc.y)) ? Number(omaLoc.y) : 30;
    const ozRaw = omaLoc && Number.isFinite(Number(omaLoc.z)) ? Number(omaLoc.z) : MUURI_Z_OLETUS;
    const oz = ozRaw >= 7 ? ozRaw : MUURI_Z_OLETUS;
    const [wx, wy, wz] = maailmaan(ox, oy, oz + KAMERA_SILMA_NOSTO);
    return { x: wx, y: wy, z: wz };
  };

  // Zoom etäisyyden mukaan: seisova hahmo on putkessa yhtä iso läheltä ja kaukaa. Rajaus muuttuu hiiren rullalla.
  // Käsizoomissa (auto = false) etäisyys ei vaikuta.
  const laskeFov = (camPos, kohde, rajaus = RAJAUS_OLETUS, auto = true) => {
    const d = !auto ? ZOOM_VERTAILU : Math.hypot(kohde.x - camPos.x, kohde.y - camPos.y, kohde.z - camPos.z);
    const fov = (Math.atan((HAHMO_KORKEUS_OLETUS * rajaus) / Math.max(1, d)) * 360) / Math.PI;
    return Math.max(4, Math.min(PUTKI_FOV, fov));
  };

  const rajaaFokus = (fx, fy, rajat = PUTKI_RAJAT) => {
    const [x0, y0, x1, y1] = rajat;
    const x = Number.isFinite(Number(fx)) ? Number(fx) : (x0 + x1) / 2;
    const y = Number.isFinite(Number(fy)) ? Number(fy) : (y0 + y1) / 2;
    return {
      x: Math.max(x0, Math.min(x1, x)),
      y: Math.max(y0, Math.min(y1, y)),
    };
  };

  // Tähtäyspiste saa mennä seinien taakse (niin seinän yläosaankin voi katsoa), mutta ei ampujan oman muurin taakse:
  // siellä kamera kääntyisi ympäri. Takamuurilta raja aukeaa vasemmalle, vasemmalta muurilta taakse.
  const rajatKameralle = (camPos) => {
    const [x0, y0, x1, y1] = PUTKI_RAJAT;
    if (!camPos) return PUTKI_RAJAT;
    const taka = camPos.z < 1 && camPos.x > 4;
    const vasen = camPos.x < 1 && camPos.z > 4;
    return [taka ? -30 : x0, vasen ? -30 : y0, x1, y1];
  };

  // Takaseinän yli tähdätessä katse nousee maasta ylös, jotta ajastin nuken yläpuolella näkyy. Kentällä piste on maassa.
  const KATSEEN_NOUSU = 0.45; // ruutua ylös jokaista takaseinän yli mentyä ruutua kohti
  const katseenKohde = (fokus) => {
    const [x, y, z] = maailmaan(fokus.x, fokus.y, 0);
    return { x, y: Number.isFinite(fokus.z) ? fokus.z : y + Math.max(0, -fokus.y) * KATSEEN_NOUSU, z };
  };

  const norm3 = (x, y, z) => {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };

  const cross3 = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];

  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const laskeKameranKanta = (camPos, lookAt) => {
    const fx = lookAt.x - camPos.x;
    const fy = lookAt.y - camPos.y;
    const fz = lookAt.z - camPos.z;
    const forward = norm3(fx, fy, fz);
    // Maailman ylös-vektori on +Y.
    let rx = forward[1] * 0 - forward[2] * 1;
    let ry = forward[2] * 0 - forward[0] * 0;
    let rz = forward[0] * 1 - forward[1] * 0;
    if (Math.hypot(rx, ry, rz) < 1e-6) {
      rx = 1; ry = 0; rz = 0;
    }
    const right = norm3(rx, ry, rz);
    const up = norm3(...cross3(right, forward));
    return { forward, right, up };
  };

  // Column-major 4x4 view, perspective projection, ja viewProj (identtinen Three.js:n ja OpenGL:n kanssa).
  const rakennaKameraMatriisit = (camPos, lookAt, fovDeg = PUTKI_FOV, aspect = 1, near = PUTKI_NEAR, far = PUTKI_FAR) => {
    const { forward, right, up } = laskeKameranKanta(camPos, lookAt);
    const zAxis = [-forward[0], -forward[1], -forward[2]];
    const tx = -dot3(right, [camPos.x, camPos.y, camPos.z]);
    const ty = -dot3(up, [camPos.x, camPos.y, camPos.z]);
    const tz = -dot3(zAxis, [camPos.x, camPos.y, camPos.z]);

    const view = new Float64Array([
      right[0], up[0], zAxis[0], 0,
      right[1], up[1], zAxis[1], 0,
      right[2], up[2], zAxis[2], 0,
      tx, ty, tz, 1,
    ]);

    const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
    const nf = 1 / (near - far);
    const proj = new Float64Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);

    const viewProj = new Float64Array(16);
    for (let col = 0; col < 4; col++) {
      for (let row = 0; row < 4; row++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += proj[k * 4 + row] * view[col * 4 + k];
        viewProj[col * 4 + row] = s;
      }
    }

    return { camPos, lookAt, fovDeg, aspect, near, far, forward, right, up, view, proj, viewProj };
  };

  // Projisoi 3D-maailmapisteen (wx, wy, wz) ruudun koordinaatteihin (sx, sy) kaukoputken ympyrän (vw/2, vh/2, R) sisään.
  const projisoiPiste = (wx, wy, wz, m, vw, vh, sade) => {
    if (!m || !m.viewProj) return null;
    const vp = m.viewProj;
    const cx = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12];
    const cy = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13];
    const cz = vp[2] * wx + vp[6] * wy + vp[10] * wz + vp[14];
    const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
    if (!Number.isFinite(cw) || cw <= 1e-4) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    const syvyys = dot3(
      [wx - m.camPos.x, wy - m.camPos.y, wz - m.camPos.z],
      m.forward,
    );
    if (syvyys <= 0.05) return null;
    const halfW = (Number(vw) || 800) / 2;
    const halfH = (Number(vh) || 600) / 2;
    const r = Number.isFinite(Number(sade)) && Number(sade) > 0 ? Number(sade) : Math.min(halfW, halfH);
    const x = halfW + ndcX * r;
    const y = halfH - ndcY * r;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y, ndcX, ndcY, ndcZ, syvyys, sk: Math.max(0.2, Math.min(4, (r * 0.08) / Math.max(2, syvyys))) };
  };

  // Käänteisprojektio ruutupisteestä (sx, sy) kentän tasolle (z = 0, maailman wy = 0).
  // Palvelin hyväksyy hutipisteet väliltä -10..80.
  const HUTI_MIN = -8;
  const HUTI_MAX = 78;
  // matka: vaakaetäisyys kamerasta, jolla piste otetaan (osuma hahmoon); muuten maan pinta.
  const kaanteisprojisoiMaahan = (sx, sy, m, vw, vh, sade, kauas = false, matka = null) => {
    if (!m || !m.camPos || !m.forward || !m.right || !m.up) return null;
    const halfW = (Number(vw) || 800) / 2;
    const halfH = (Number(vh) || 600) / 2;
    const r = Number.isFinite(Number(sade)) && Number(sade) > 0 ? Number(sade) : Math.min(halfW, halfH);
    const ndcX = (sx - halfW) / r;
    const ndcY = (halfH - sy) / r;
    const tanHalf = Math.tan(((m.fovDeg || PUTKI_FOV) * Math.PI) / 360);
    const aspect = m.aspect || 1;
    const rx = m.forward[0] + m.right[0] * ndcX * tanHalf * aspect + m.up[0] * ndcY * tanHalf;
    const ry = m.forward[1] + m.right[1] * ndcX * tanHalf * aspect + m.up[1] * ndcY * tanHalf;
    const rz = m.forward[2] + m.right[2] * ndcX * tanHalf * aspect + m.up[2] * ndcY * tanHalf;
    if (!Number.isFinite(ry)) return null;
    let t = ry < -1e-6 ? -m.camPos.y / ry : Infinity;
    if (matka > 0) {
      t = matka / Math.max(1e-6, Math.hypot(rx, rz));
    } else if (kauas) {
      // Taivas tai kaukainen seinä: piste rajataan kentän ympärille säteen suunnassa.
      for (const [alku, suunta] of [[m.camPos.x, rx], [m.camPos.z, rz]]) {
        if (Math.abs(suunta) > 1e-6) t = Math.min(t, ((suunta > 0 ? HUTI_MAX : HUTI_MIN) - alku) / suunta);
      }
    }
    if (!(t > 0) || !Number.isFinite(t)) return null;
    const hitX = m.camPos.x + rx * t;
    const hitZ = m.camPos.z + rz * t;
    return {
      x: Math.round((hitX - 0.5) * 100) / 100,
      y: Math.round((hitZ - 0.5) * 100) / 100,
      ...(kauas || matka > 0 ? { z: Math.max(0, m.camPos.y + ry * t) } : {}),
    };
  };

  // Hiiri kääntää katsetta kulmina niin kuin oikeaa kiikaria. Tähtäin pysyy areenassa: kentällä tai sen seinillä,
  // ei oman muurin takana eikä tyhjässä (omistaja 1.1.2027 03:46). Sivu- ja pystyraja ovat erilliset, joten reunaa pitkin liukuu.
  // Seinillä maiseman yläreunaan asti, ylempänä on vain tyhjää taivasta. Nuken yläpuolella raja nousee loivasti ajastimeen.
  const KATSE_YLIN = 5;
  const katseenYlaraja = (x, z) => {
    const ero = Math.hypot(x - 0.5 - KELLO_OLETUS_SIJAINTI.x, z - KENTTA_Y0) / 9;
    return ero >= 1 ? KATSE_YLIN : KATSE_YLIN + (KELLO_OLETUS_SIJAINTI.z + 1 - KATSE_YLIN) * (0.5 + 0.5 * Math.cos(Math.PI * ero));
  };
  const rajaa = (v, a, b) => Math.max(a, Math.min(b, v));
  // Etäisyydet, joilla säde kamerasta suuntaan sivu tulee areenaan ja lähtee siitä.
  const areenanMatkat = (camPos, sivu) => {
    let sisaan = 0;
    let ulos = Infinity;
    for (const [o, d, r0, r1] of [[camPos.x, Math.cos(sivu), KENTTA_X0, KENTTA_X1], [camPos.z, Math.sin(sivu), KENTTA_Y0, KENTTA_Y1]]) {
      if (Math.abs(d) < 1e-9) continue;
      const t0 = (r0 - o) / d;
      const t1 = (r1 - o) / d;
      sisaan = Math.max(sisaan, Math.min(t0, t1));
      ulos = Math.min(ulos, Math.max(t0, t1));
    }
    return [sisaan, Math.max(ulos, sisaan + 0.1)];
  };
  // Kentän (tai takaseinän) kohta, johon katse osuu, kun tähtäin on annetun pisteen päällä: hahmon pää on sen jalkojen takana.
  const fokusPisteenLapi = (piste, camPos) => {
    const [px, py, pz] = maailmaan(piste.x, piste.y, piste.z);
    const sivu = Math.atan2(pz - camPos.z, px - camPos.x);
    const kalteva = (py - camPos.y) / Math.max(0.1, Math.hypot(px - camPos.x, pz - camPos.z));
    const ulos = areenanMatkat(camPos, sivu)[1];
    const maahan = kalteva < 0 ? camPos.y / -kalteva : Infinity;
    const matka = Math.min(ulos, maahan);
    return { x: camPos.x + Math.cos(sivu) * matka - 0.5, y: camPos.z + Math.sin(sivu) * matka - 0.5, z: maahan <= ulos ? 0 : camPos.y + kalteva * matka };
  };
  const panoroiFokus = (fokus, dxPx, dyPx, camPos, m, vw, vh, sade) => {
    const f = fokus || { x: 20, y: 30 };
    const dx = Number(dxPx) || 0;
    const dy = Number(dyPx) || 0;
    if ((dx === 0 && dy === 0) || !m) return f;
    const r = Number.isFinite(Number(sade)) && Number(sade) > 0 ? Number(sade) : Math.min(vw, vh) / 2;
    const k = katseenKohde(f);
    const ex = k.x - camPos.x;
    const ez = k.z - camPos.z;
    const radPx = Math.tan(((m.fovDeg || PUTKI_FOV) * Math.PI) / 360) / Math.max(1, r);
    const pysty0 = Math.atan2(k.y - camPos.y, Math.hypot(ex, ez));
    let sivu = Math.atan2(ez, ex) + (dx * radPx) / Math.max(0.3, Math.cos(pysty0));
    if (camPos.x < KENTTA_X0 || camPos.z < KENTTA_Y0) {
      const keski = Math.atan2((KENTTA_Y0 + KENTTA_Y1) / 2 - camPos.z, (KENTTA_X0 + KENTTA_X1) / 2 - camPos.x);
      const ero = (s) => Math.atan2(Math.sin(s - keski), Math.cos(s - keski));
      const [x0, y0] = [KENTTA_X0 + 1, KENTTA_Y0 + 1]; // ruudun verran irti oman muurin pinnasta
      const kulmat = [[x0, y0], [KENTTA_X1, y0], [x0, KENTTA_Y1], [KENTTA_X1, KENTTA_Y1]]
        .map(([x, z]) => ero(Math.atan2(z - camPos.z, x - camPos.x)));
      sivu = keski + rajaa(ero(sivu), Math.min(...kulmat) + 0.01, Math.max(...kulmat) - 0.01);
    }
    const [sisaan, ulos] = areenanMatkat(camPos, sivu);
    const ylin = katseenYlaraja(camPos.x + Math.cos(sivu) * ulos, camPos.z + Math.sin(sivu) * ulos);
    const pysty = rajaa(pysty0 - dy * radPx, -Math.atan2(camPos.y, sisaan + 0.2), Math.atan2(ylin - camPos.y, ulos));
    const maahan = pysty < 0 ? camPos.y / Math.tan(-pysty) : Infinity;
    const matka = Math.min(ulos, maahan);
    return {
      x: camPos.x + Math.cos(sivu) * matka - 0.5,
      y: camPos.z + Math.sin(sivu) * matka - 0.5,
      z: maahan <= ulos ? 0 : camPos.y + Math.tan(pysty) * matka,
    };
  };

  // Laskee hahmon piirretyn billboard-suorakulmion ruudulle SAMASTA kamerasta kuin WebGL-piirto.
  // Kun hahmo on merkitty tai pelissä, sama laatikko toimii sekä osuma-alueena että kallomerkin pohjana.
  const laskeHahmoLaatikko = (h, m, vw, vh, sade) => {
    if (!h || !m) return null;
    const makaako = Boolean(h.makaako);
    const bw = Number.isFinite(Number(h.leveys)) && Number(h.leveys) > 0
      ? Number(h.leveys)
      : (makaako ? MAKAA_LEVEYS_OLETUS : HAHMO_LEVEYS_OLETUS);
    const bh = Number.isFinite(Number(h.korkeus)) && Number(h.korkeus) > 0
      ? Number(h.korkeus)
      : (makaako ? MAKAA_KORKEUS_OLETUS : HAHMO_KORKEUS_OLETUS);
    const [wx, wy, wz] = maailmaan(h.x, h.y, h.z || 0);
    const hw = bw / 2;
    const r = m.right;
    const u = m.up;
    // Seisova billboard kääntyy kameraan pystysuorassa (Y-akseli pysyy suorassa, leveys right-suuntaan).
    // Makaava on matala ja leveä, samassa tasossa kameran edessä.
    const upVec = makaako ? [0, 1, 0] : [0, 1, 0];
    const yBase = makaako ? wy + 0.08 : wy;
    const c0 = projisoiPiste(wx - r[0] * hw, yBase, wz - r[2] * hw, m, vw, vh, sade);
    const c1 = projisoiPiste(wx + r[0] * hw, yBase, wz + r[2] * hw, m, vw, vh, sade);
    const c2 = projisoiPiste(wx + r[0] * hw + upVec[0] * bh, yBase + upVec[1] * bh, wz + r[2] * hw + upVec[2] * bh, m, vw, vh, sade);
    const c3 = projisoiPiste(wx - r[0] * hw + upVec[0] * bh, yBase + upVec[1] * bh, wz - r[2] * hw + upVec[2] * bh, m, vw, vh, sade);
    const kulmat = [c0, c1, c2, c3].filter(Boolean);
    if (kulmat.length < 4) return null;

    let minX = Infinity; let maxX = -Infinity;
    let minY = Infinity; let maxY = -Infinity;
    for (const c of kulmat) {
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.y > maxY) maxY = c.y;
    }
    const centerP = projisoiPiste(wx, yBase + bh * 0.5, wz, m, vw, vh, sade);
    const syvyys = centerP ? centerP.syvyys : Math.min(...kulmat.map((c) => c.syvyys));
    const w = Math.max(1, maxX - minX);
    const hh = Math.max(1, maxY - minY);
    return {
      id: h.id != null ? Number(h.id) : 0,
      nimi: h.nimi ? String(h.nimi) : '',
      objectId: h.objectId != null ? Number(h.objectId) : 0,
      x: minX,
      y: minY,
      w,
      h: hh,
      syvyys,
      makaako,
      sk: centerP ? Math.max(0.4, Math.min(2.5, hh / 74)) : 1,
      kulmat: [c0, c1, c2, c3],
    };
  };

  // Palauttaa etummaisen (pienin syvyys) osuman annettuun pisteeseen (px, py).
  // Jos laatikolla on alfa-funktio (kuvan näkyvät pikselit), tarkistetaan myös alfa >= 20.
  const haeOsumaLaatikosta = (px, py, laatikot) => {
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Array.isArray(laatikot) || !laatikot.length) return null;
    const jarj = laatikot
      .filter((b) => b && Number.isFinite(b.x) && Number.isFinite(b.y) && b.w > 0 && b.h > 0)
      .slice()
      .sort((a, b) => (Number(a.syvyys) || 0) - (Number(b.syvyys) || 0));
    for (const b of jarj) {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        if (typeof b.alfa === 'function') {
          const u = (px - b.x) / b.w;
          const v = (py - b.y) / b.h;
          if (b.alfa(u, v) < 20) continue;
        }
        return b;
      }
    }
    return null;
  };

  // Ilmansuunta (0..7) ja kuvan suunta kameraan nähden (sama kaava kuin huoneet/1167-3d-laskenta.js:12).
  const ilmansuunta = (dx, dy) => (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8;
  const kuvanSuunta = (suunta, kx, ky, x, y) => ((suunta - ilmansuunta(kx - x, ky - y) + 3) % 8 + 8) % 8;

  // ---- Selaimen 3D-ohjain (lataa Three.js:n tarvittaessa ja siivoaa kaiken suljettaessa) ----

  const luoPutki3dOhjain = (asetukset = {}) => {
    const pohja = (typeof window !== 'undefined' && window.__squid3dPohja) || asetukset.pohja || OLETUS_POHJA;
    let THREE_MOD = asetukset.THREE || null;
    let latausPromise = null;
    let latausVirhe = null;
    const piilossa = Boolean(asetukset.piilossa); // telkkarin uusinta: kuva luetaan kankaalta, sitä ei näytetä ruudulla
    let suljettu = false;
    let auki = false;

    let renderer = null;
    let canvas = null;
    let scene = null;
    let camera = null;
    let dynaamiset = [];
    let staattisetObjektit = [];
    let matkallaTekstuureihin = [];
    const hahmoMeshit = new Map();       // objectId -> { mesh, geom, mat, tex, avain, sadeX, sadeY, sadeZ, ... }
    const hahmoKuvat = new Map();        // figure|sex|asento|suunta -> { url, c, w, h, alfaCanvas, valmis, odottaa }
    let nukkeMesh = null;
    let kaantyvat = [];
    let mallit3d = [];                  // oikeat 3D-mallit (1369-mallit3d.js), eivät käänny kameraan
    let nukkeTex = null;
    let puuMesh = null;
    let kelloMesh = null;
    let tvMesh = null, tvTex = null, tvNro = -1, tvVietyAt = -Infinity;
    let kelloTex = null;
    let kelloKanvas = null;
    let kelloViimTeksti = null;
    let nukkeKorkeus = NUKKE_KORKEUS_OLETUS;
    let nukkeVaraKorkeus = NUKKE_KORKEUS_OLETUS;
    let nukkeVaraLeveys = 2.6;
    let nukkeVaraY = 1.2;
    let nukkeVarakuvaTex = null;
    let viimNukkeKulma = null;
    let nukkeKayttaaSettia = false;
    const nukkeKuvat = new Map();       // s-000-suora -> { polku, kuva, tex, valmis, virhe }
    let nukkeLatausAloitettu = false;
    const puuKuva = { kuva: null, tex: null, w: 0, h: 0, valmis: false, virhe: false };
    let puuLatausAloitettu = false;

    let viimMatriisit = null;
    let viimLaatikot = [];
    let viimVw = 800;
    let viimVh = 600;
    let viimSade = 140;
    let viimFokus = { x: 20, y: 30 };
    let viimRajaus = RAJAUS_OLETUS;
    let autoZoom = false;
    let viimCamPos = laskeKameranPaikka({ x: 0, y: 30, z: MUURI_Z_OLETUS });
    let viimRenderMs = 0;
    let viimAika = 0;

    const lataaThree = () => {
      if (THREE_MOD) return Promise.resolve(THREE_MOD);
      if (latausPromise) return latausPromise;
      if (typeof fetch !== 'function') {
        latausVirhe = 'fetch missing';
        return Promise.reject(new Error(latausVirhe));
      }
      latausPromise = (async () => {
        const resp = await fetch(pohja + THREE_POLKU, { cache: 'force-cache' });
        if (!resp || !resp.ok) throw new Error('HTTP ' + (resp ? resp.status : '?') + ' ' + THREE_POLKU);
        const koodi = await resp.text();
        const mod = { exports: {} };
        new Function('exports', 'module', 'define', koodi)(mod.exports, mod, undefined);
        THREE_MOD = mod.exports;
        latausVirhe = null;
        return THREE_MOD;
      })().catch((err) => {
        latausPromise = null;
        latausVirhe = String((err && err.message) || err);
        throw err;
      });
      return latausPromise;
    };

    const varmistaNukkeJaPuuKuvat = () => {
      if (suljettu || typeof Image !== 'function') return;
      if (!nukkeLatausAloitettu) {
        nukkeLatausAloitettu = true;
        for (const kulma of [...NUKKE_KULMAT, ...NUKKE_VALIKULMAT]) {
          const kulmaStr = nukkeKulmaStr(kulma);
          for (const asento of NUKKE_ASENNOT) {
            const avain = `s-${kulmaStr}-${asento}`;
            const polku = nukkeKuvaPolku(kulmaStr, asento);
            const q = { polku, kuva: null, tex: null, valmis: false, virhe: false };
            nukkeKuvat.set(avain, q);
            try {
              const im = new Image();
              im.crossOrigin = 'anonymous';
              im.onload = () => {
                if (suljettu) return;
                q.kuva = im;
                q.valmis = true;
              };
              im.onerror = () => {
                if (suljettu) return;
                q.virhe = true;
              };
              im.src = pohja + polku;
            } catch (err) {
              q.virhe = true;
            }
          }
        }
      }
      if (!puuLatausAloitettu) {
        puuLatausAloitettu = true;
        try {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          im.onload = () => {
            if (suljettu) return;
            puuKuva.kuva = im;
            puuKuva.w = im.naturalWidth || im.width || PUU_OLETUS_PX;
            puuKuva.h = im.naturalHeight || im.height || PUU_OLETUS_PX;
            puuKuva.valmis = true;
          };
          im.onerror = () => {
            if (suljettu) return;
            puuKuva.virhe = true;
          };
          im.src = pohja + PUU_KUVA_POLKU;
        } catch (err) {
          puuKuva.virhe = true;
        }
      }
    };

    const onNukkeKulmaValmis = (kulma) => NUKKE_ASENNOT.every((asento) => {
      const q = nukkeKuvat.get(`s-${nukkeKulmaStr(kulma)}-${asento}`);
      return Boolean(q && q.valmis && q.kuva);
    });

    const onNukkeSettiValmis = () => NUKKE_KULMAT.every(onNukkeKulmaValmis);

    const nukkeKulmatNyt = () => [...NUKKE_KULMAT, ...NUKKE_VALIKULMAT.filter(onNukkeKulmaValmis)].sort((a, b) => a - b);

    const haeKuvaTekstuuri = (T, kuva) => {
      if (!T || !kuva) return null;
      const Ctor = T.Texture || T.CanvasTexture;
      if (!Ctor) return null;
      const t = new Ctor(kuva);
      if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace;
      t.magFilter = T.NearestFilter;
      t.needsUpdate = true;
      return t;
    };

    const paivitaKelloKanvas = (aikaTeksti) => {
      if (typeof document === 'undefined') return null;
      if (!kelloKanvas) {
        kelloKanvas = document.createElement('canvas');
        kelloKanvas.width = 256;
        kelloKanvas.height = 120;
      }
      const ctx = kelloKanvas.getContext && kelloKanvas.getContext('2d');
      if (!ctx) return kelloKanvas;
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, kelloKanvas.width, kelloKanvas.height);
      ctx.strokeStyle = '#d94854';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, kelloKanvas.width - 6, kelloKanvas.height - 6);
      ctx.fillStyle = '#ff4b5c';
      ctx.font = 'bold 68px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(aikaTeksti, kelloKanvas.width / 2, kelloKanvas.height / 2 + 2);
      return kelloKanvas;
    };

    const esikata = () => {
      if (suljettu) return;
      varmistaNukkeJaPuuKuvat();
      if (THREE_MOD || latausPromise) return;
      lataaThree().catch(() => {});
    };

    const teeTekstuuri = (T, c) => {
      const t = new T.CanvasTexture(c);
      if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace;
      t.magFilter = T.NearestFilter;
      return t;
    };

    const teeHiekkaTekstuuri = (T, laatta, tekstuurit = matkallaTekstuureihin) => {
      if (typeof document === 'undefined') return null;
      if (laatta && laatta.width > 0 && laatta.height > 0) {
        // Pelin oma hiekka: suoristettu laatta (128 px) on 2x2 ruutua, varalaatta noin 0,8 ruutua.
        const ruutuPx = laatta.width === 128 && laatta.height === 128 ? 64 : 32;
        const tex = teeTekstuuri(T, laatta);
        tex.wrapS = T.RepeatWrapping;
        tex.wrapT = T.RepeatWrapping;
        tex.repeat.set((KENTTA_X1 - KENTTA_X0) * ruutuPx / laatta.width, (KENTTA_Y1 - KENTTA_Y0) * ruutuPx / laatta.height);
        tex.anisotropy = 8;
        tekstuurit.push(tex);
        return tex;
      }
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#d4b87e';
      ctx.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += 2) {
        for (let x = 0; x < 64; x += 2) {
          const n = Math.sin((x + 11) * 12.9898 + (y + 7) * 78.233) * 43758.5453;
          const f = n - Math.floor(n);
          ctx.fillStyle = f > 0.72 ? '#e2c994' : f < 0.25 ? '#bda066' : '#d4b87e';
          ctx.fillRect(x, y, 2, 2);
        }
      }
      ctx.strokeStyle = 'rgba(110, 88, 52, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, 63, 63);
      const tex = teeTekstuuri(T, c);
      tex.wrapS = T.RepeatWrapping;
      tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(KENTTA_X1 - KENTTA_X0, KENTTA_Y1 - KENTTA_Y0);
      tekstuurit.push(tex);
      return tex;
    };

    const teeSeinaTekstuuri = (T, rx, ry, tekstuurit = matkallaTekstuureihin) => {
      if (typeof document === 'undefined') return null;
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#a1c7c7';
      ctx.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += 4) {
        for (let x = 0; x < 64; x += 4) {
          if (((x + y * 2) & 12) === 12) {
            ctx.fillStyle = '#b3d1d1';
            ctx.fillRect(x, y, 2, 2);
          }
        }
      }
      ctx.fillStyle = '#eaf2f2';
      ctx.fillRect(0, 0, 64, 5);
      ctx.fillStyle = '#89aeae';
      ctx.fillRect(0, 58, 64, 6);
      const tex = teeTekstuuri(T, c);
      tex.wrapS = T.RepeatWrapping;
      tex.wrapT = T.ClampToEdgeWrapping;
      tex.repeat.set(rx, ry);
      tekstuurit.push(tex);
      return tex;
    };

    const teeNukkeKanvas = (vari = '#d83848') => {
      if (typeof document === 'undefined') return null;
      const c = document.createElement('canvas');
      c.width = 64; c.height = 128;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.clearRect(0, 0, 64, 128);
      // Hame / mekko (yksinkertainen hahmo, ei sarjan kuvaa)
      ctx.fillStyle = '#f0a630';
      ctx.fillRect(18, 44, 28, 34);
      ctx.fillStyle = '#e65a28';
      ctx.fillRect(14, 72, 36, 40);
      // Jalat
      ctx.fillStyle = '#f2e8dc';
      ctx.fillRect(20, 112, 8, 14);
      ctx.fillRect(36, 112, 8, 14);
      // Pää
      ctx.fillStyle = '#f0c6a4';
      ctx.beginPath();
      ctx.arc(32, 28, 16, 0, Math.PI * 2);
      ctx.fill();
      // Hiukset
      ctx.fillStyle = '#241b17';
      ctx.beginPath();
      ctx.arc(32, 22, 16, Math.PI, Math.PI * 2);
      ctx.fill();
      // Silmät / indikaattori
      ctx.fillStyle = vari;
      ctx.beginPath();
      ctx.arc(26, 30, 3, 0, Math.PI * 2);
      ctx.arc(38, 30, 3, 0, Math.PI * 2);
      ctx.fill();
      return c;
    };

    const luoKenttaKohde = (sc) => ({
      scene: sc,
      staattiset: [],
      tekstuurit: [],
      kaantyvat: [],
      mallit3d: [],
      nukkeMesh: null,
      nukkeTex: null,
      puuMesh: null,
      kelloMesh: null,
      kelloTex: null,
    });

    const vapautaNukkeJaPuuTekstuurit = () => {
      for (const q of nukkeKuvat.values()) {
        if (q && q.tex) {
          try { q.tex.dispose(); } catch (err) {}
          q.tex = null;
        }
      }
      if (puuKuva.tex) {
        try { puuKuva.tex.dispose(); } catch (err) {}
        puuKuva.tex = null;
      }
      nukkeVarakuvaTex = null;
      nukkeKayttaaSettia = false;
    };

    const vapautaKohde = (kohde, vapautaMallit = false) => {
      if (!kohde) return;
      for (const obj of kohde.staattiset) {
        if (kohde.scene && typeof kohde.scene.remove === 'function') kohde.scene.remove(obj);
        if (obj && typeof obj.traverse === 'function') {
          obj.traverse((o) => {
            if (o.geometry && typeof o.geometry.dispose === 'function') o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
            for (const m of mats) {
              if (m && typeof m.dispose === 'function') m.dispose();
            }
          });
        } else {
          if (obj && obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
          const mats = obj && obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
          for (const m of mats) {
            if (m && typeof m.dispose === 'function') m.dispose();
          }
        }
      }
      kohde.staattiset.length = 0;
      for (const t of kohde.tekstuurit) {
        try { t.dispose(); } catch (err) {}
      }
      kohde.tekstuurit.length = 0;
      kohde.kaantyvat.length = 0;
      if (kohde.mallit3d.length) {
        kohde.mallit3d.length = 0;
        if (vapautaMallit) {
          try { if (typeof window !== 'undefined' && window.__squid1369Mallit3d) window.__squid1369Mallit3d.vapauta(); } catch (err) {}
        }
      }
      kohde.nukkeMesh = null;
      kohde.nukkeTex = null;
      kohde.puuMesh = null;
      kohde.kelloMesh = null;
      kohde.kelloTex = null;
    };

    const lisaaStaattinen = (mesh, kohde) => {
      kohde.scene.add(mesh);
      kohde.staattiset.push(mesh);
      return mesh;
    };

    const rakennaKentta = (T, kuvat = {}, kohdeOpt = null) => {
      const kohde = kohdeOpt || luoKenttaKohde(scene);
      const tekstuurit = kohde.tekstuurit;
      const wField = KENTTA_X1 - KENTTA_X0;
      const hField = KENTTA_Y1 - KENTTA_Y0;

      // Ulkopuolinen pohjamaa, ettei missään suunnassa näy mustaa rakoa.
      const apronG = new T.PlaneGeometry(160, 180);
      const apronM = new T.MeshBasicMaterial({ color: 0xbda77a });
      const apron = new T.Mesh(apronG, apronM);
      apron.rotation.x = -Math.PI / 2;
      apron.position.set(22, -0.05, 30);
      lisaaStaattinen(apron, kohde);

      // Varsinainen hiekkakenttä (z = 0).
      const floorTex = teeHiekkaTekstuuri(T, kuvat.hiekka, tekstuurit);
      const floorG = new T.PlaneGeometry(wField, hField);
      const floorM = new T.MeshBasicMaterial(floorTex ? { map: floorTex } : { color: 0xdec996 });
      const floor = new T.Mesh(floorG, floorM);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(KENTTA_X0 + wField / 2, 0, KENTTA_Y0 + hField / 2);
      lisaaStaattinen(floor, kohde);

      // Maaliviiva (y = 9).
      const goalLine = new T.Mesh(new T.PlaneGeometry(31, 0.35), new T.MeshBasicMaterial({ color: 0xe84855 }));
      goalLine.rotation.x = -Math.PI / 2;
      goalLine.position.set(20.5, 0.03, 9.5);
      lisaaStaattinen(goalLine, kohde);

      // Ympäröivät muurit (x = 0 ja y = 0). Kamera on korkeudella z >= 10, joten oma muuri ei peitä kuvaa.
      const leftWallTex = teeSeinaTekstuuri(T, 14, 1, tekstuurit);
      const backWallTex = teeSeinaTekstuuri(T, 9, 1, tekstuurit);
      const leftWallG = new T.BoxGeometry(SEINA_PAKSUUS, SEINA_KORKEUS, 56);
      const leftWallM = new T.MeshBasicMaterial(leftWallTex ? { map: leftWallTex } : { color: 0xa1c7c7 });
      const leftWall = new T.Mesh(leftWallG, leftWallM);
      leftWall.position.set(0.5, SEINA_KORKEUS / 2, 28);
      lisaaStaattinen(leftWall, kohde);

      const backWallG = new T.BoxGeometry(37, SEINA_KORKEUS, SEINA_PAKSUUS);
      const backWallM = new T.MeshBasicMaterial(backWallTex ? { map: backWallTex } : { color: 0x99bfbf });
      const backWall = new T.Mesh(backWallG, backWallM);
      backWall.position.set(18.5, SEINA_KORKEUS / 2, 0.5);
      lisaaStaattinen(backWall, kohde);

      // Vastapuolen matala reunus (x = 36, y = 56), ettei kenttä leiju tyhjässä.
      const farWallM = new T.MeshBasicMaterial({ color: 0x8fb3b3 });
      const rightRim = new T.Mesh(new T.BoxGeometry(1, 0.1, 56), farWallM);
      rightRim.position.set(36.5, 0.02, 28);
      lisaaStaattinen(rightRim, kohde);

      const southRim = new T.Mesh(new T.BoxGeometry(36, 0.1, 1), farWallM.clone());
      southRim.position.set(18.5, 0.02, 56.5);
      lisaaStaattinen(southRim, kohde);

      // Kentän sivuilla oleva sinertävä alue (x 1..4 ja y 1..4).
      const sidePadM = new T.MeshBasicMaterial({ color: 0x95b6b6 });
      const sideLeft = new T.Mesh(new T.BoxGeometry(3, 0.08, 56), sidePadM);
      sideLeft.position.set(2.5, 0.04, 28);
      lisaaStaattinen(sideLeft, kohde);
      const sideBack = new T.Mesh(new T.BoxGeometry(37, 0.08, 3), sidePadM.clone());
      sideBack.position.set(18.5, 0.04, 2.5);
      lisaaStaattinen(sideBack, kohde);

      // Maalattu seinä kentän joka sivulla. Taso näkyy vain kentän puolelta, joten ampujan oma muuri ei peitä kuvaa.
      const seinat = kuvat.seinat;
      if (seinat && seinat.vasen && seinat.taka) {
        const korkeus = seinat.vasen.height * SPRITE_SCALE;
        // Seinät ja hiekka jatkuvat ruutuun 0 asti, jotta ampujan puoleisiin kulmiin ei jää aukkoa.
        const wVasen = seinat.vasen.width * SPRITE_SCALE;
        const wTaka = seinat.taka.width * SPRITE_SCALE;
        const kx = KENTTA_X1 - wTaka / 2;
        const ky = KENTTA_Y1 - wVasen / 2;
        const mat = (kanvas) => {
          const t = teeTekstuuri(T, kanvas);
          // Viistosta katsottuna mipmap sumensi vehnän taivaaseen: terävä tekstuuri ilman mipmappeja.
          t.generateMipmaps = false;
          if (T.LinearFilter) t.minFilter = T.LinearFilter;
          t.repeat.y = 1 - 4 / kanvas.height; // muurin yläreunan vaalea viiva pois
          if (T.RepeatWrapping) t.wrapS = T.RepeatWrapping;
          tekstuurit.push(t);
          return new T.MeshBasicMaterial({ map: t, depthWrite: false }); // kameraan kääntyvä leveä puu ei saa leikkautua seinään
        };
        const mVasen = mat(seinat.vasen);
        const mTaka = mat(seinat.taka);
        // Jatko on aina ruutujen 0 puolella: kuvassa oikealla (vasen ja lähtöpää) tai vasemmalla (oikea ja takaseinä).
        for (const [m, w, x, z, kierto, alku] of [
          [mVasen, wVasen, KENTTA_X0, ky - SEINA_JATKO / 2, Math.PI / 2, 0],
          [mVasen, wVasen, KENTTA_X1, ky - SEINA_JATKO / 2, -Math.PI / 2, -SEINA_JATKO / wVasen],
          [mTaka, wTaka, kx - SEINA_JATKO / 2, KENTTA_Y0, 0, -SEINA_JATKO / wTaka],
          [mTaka, wTaka, kx - SEINA_JATKO / 2, KENTTA_Y1, Math.PI, 0],
        ]) {
          const taso = new T.PlaneGeometry(w + SEINA_JATKO, korkeus);
          const uv = taso.attributes && taso.attributes.uv;
          if (uv) for (let i = 0; i < uv.count; i++) uv.setX(i, alku + uv.getX(i) * (w + SEINA_JATKO) / w);
          const seina = new T.Mesh(taso, m);
          seina.position.set(x, korkeus / 2, z);
          seina.rotation.y = kierto;
          // Seinät ensin, kaikki kentän esineet niiden päälle. Lähiseinä peittää kaukoseinän ruutuihin 0-3 jatkuvan osan.
          seina.renderOrder = x === KENTTA_X0 || z === KENTTA_Y0 ? -9 : -10;
          lisaaStaattinen(seina, kohde);
        }
        floor.renderOrder = -11; // ennen seiniä: seinä peittää takanaan olevan hiekan (ruudut 0-3)
        // Seinän yli näkyy vain samaa taivasta, ei ulkopuolen maata.
        floor.geometry.dispose();
        const wLattia = KENTTA_X1 + SEINA_JATKO, hLattia = KENTTA_Y1 + SEINA_JATKO;
        floor.geometry = new T.PlaneGeometry(wLattia, hLattia);
        floor.position.set(KENTTA_X1 - wLattia / 2, 0, KENTTA_Y1 - hLattia / 2);
        if (floorTex) floorTex.repeat.set(floorTex.repeat.x * wLattia / wField, floorTex.repeat.y * hLattia / hField);
        for (const m of [apron, leftWall, backWall, rightRim, southRim, sideLeft, sideBack]) m.visible = false;
        if (kohde.scene) kohde.scene.background = new T.Color(SEINA_TAIVAS);
      }

      // Huoneen esineet
      const esineet = Array.isArray(kuvat.esineet) ? kuvat.esineet : [];
      const esineTex = new Map();
      let kelloSijainti = KELLO_OLETUS_SIJAINTI;
      for (const q of esineet) {
        if (!q || !q.kanvas || !q.kanvas.width) continue;
        const tyyppiStr = String(q.tyyppi || '');
        const oikaistu = oikaiseEsineSijainti(q) || { x: q.x, y: q.y, z: q.z };
        if (tyyppiStr === KELLO_TAUSTA_TYYPPI && Number(q.y) === KELLO_TAUSTA_Y) continue; // ajastimen taululla on oma tausta; nämä peittivät numeroita
        if (/^room_invisible_block/.test(tyyppiStr)) continue; // puun alla oleva kävelyeste: huoneessa näkymätön
        if (tyyppiStr === PUU_TYYPPI) continue; // puu piirretään omasta kuvastaan koossa PUU_KOKO
        if (Number(q.id) === KELLO_ID || tyyppiStr === KELLO_TYYPPI) {
          kelloSijainti = oikaistu;
          continue; // kello piirretään litteänä tauluna kentälle päin
        }
        let malli = null;
        try {
          const M3 = typeof window !== 'undefined' ? window.__squid1369Mallit3d : null;
          malli = M3 && q.tyyppi ? M3.malli(T, q.tyyppi, q.suunta, q.tila) : null;
        } catch (err) {}
        if (malli) {
          const [mx, my, mz] = maailmaan(oikaistu.x, oikaistu.y, oikaistu.z);
          malli.position.set(mx, my, mz);
          lisaaStaattinen(malli, kohde);
          kohde.mallit3d.push(malli);
          continue;
        }
        let mat = esineTex.get(q.avain);
        if (!mat) {
          const tex = teeTekstuuri(T, q.kanvas);
          tekstuurit.push(tex);
          mat = new T.MeshBasicMaterial({ map: tex, alphaTest: 0.4, side: T.DoubleSide });
          esineTex.set(q.avain, mat);
        }
        const w = q.kanvas.width * SPRITE_SCALE;
        const h = q.kanvas.height * SPRITE_SCALE;
        const g = new T.PlaneGeometry(w, h);
        // Kalusteen oma piste kuvassa on tason nollakohta: taso kääntyy sen ympäri kameraan.
        // Vartijafiguurin kuva on piirretty noin kaksi ruutua ankkurin taakse: jalat omaan ruutuun, muuten se leijuu.
        if (/^SG_Yvess5_Figurine/.test(tyyppiStr)) g.translate(0, h / 2, 0);
        else g.translate(w / 2 - q.ax * SPRITE_SCALE, q.ay * SPRITE_SCALE - h / 2, 0);
        const mesh = new T.Mesh(g, mat);
        const [ex, ey, ez] = maailmaan(oikaistu.x, oikaistu.y, oikaistu.z);
        mesh.position.set(ex, ey, ez);
        lisaaStaattinen(mesh, kohde);
        kohde.kaantyvat.push(mesh);
      }

      // Puu nuken takana: aina katsojaan päin, kuva kuvat/1369/puu.png koossa PUU_KOKO.
      const puuPxW = puuKuva.w || PUU_OLETUS_PX;
      const puuPxH = puuKuva.h || PUU_OLETUS_PX;
      const puuW = puuPxW * PUU_KOKO * SPRITE_SCALE;
      const puuH = puuPxH * PUU_KOKO * SPRITE_SCALE;
      const puuG = new T.PlaneGeometry(puuW, puuH);
      if (typeof puuG.translate === 'function') {
        puuG.translate(0, (PUU_OY_SUHDE - 0.5) * puuH, 0);
      }
      if (puuKuva.valmis && puuKuva.kuva && !puuKuva.tex) {
        puuKuva.tex = haeKuvaTekstuuri(T, puuKuva.kuva);
      }
      const puuM = new T.MeshBasicMaterial({
        map: puuKuva.tex || null,
        transparent: true,
        alphaTest: 0.1,
        side: T.DoubleSide,
      });
      const localPuuMesh = new T.Mesh(puuG, puuM);
      const [px, py, pz] = maailmaan(PUU_SIJAINTI.x, PUU_SIJAINTI.y, PUU_SIJAINTI.z);
      localPuuMesh.position.set(px, py, pz);
      localPuuMesh.visible = Boolean(puuKuva.tex);
      lisaaStaattinen(localPuuMesh, kohde);
      kohde.puuMesh = localPuuMesh;

      // Kello: litteä taulu kentälle päin (+y), takaa katsottuna numeroita ei näy (FrontSide + näkyvyystarkistus).
      const localKelloKanvas = paivitaKelloKanvas(muotoileKelloAika(null));
      let localKelloTex = null;
      if (localKelloKanvas) {
        localKelloTex = teeTekstuuri(T, localKelloKanvas);
        tekstuurit.push(localKelloTex);
      }
      const kelloG = new T.PlaneGeometry(KELLO_LEVEYS, KELLO_KORKEUS);
      const kelloM = new T.MeshBasicMaterial({
        map: localKelloTex || null,
        color: localKelloTex ? 0xffffff : 0x18181b,
        side: T.FrontSide != null ? T.FrontSide : 0,
      });
      const localKelloMesh = new T.Mesh(kelloG, kelloM);
      const [kx, ky, kz] = maailmaan(kelloSijainti.x, kelloSijainti.y, kelloSijainti.z);
      localKelloMesh.position.set(kx, ky, kz + KELLO_ETUSIIRTO);
      lisaaStaattinen(localKelloMesh, kohde);
      kohde.kelloMesh = localKelloMesh;
      kohde.kelloTex = localKelloTex;

      // Nukke seisoo maassa (jalat alareunassa 400x400-kuvissa; jos kuvia ei ole, käytetään varakuvaa).
      const oikeaNukke = kuvat.nukke && kuvat.nukke.kanvas ? kuvat.nukke.kanvas : null;
      const dollC = oikeaNukke || teeNukkeKanvas('#40d66f');
      let paikNukkeTex = null;
      if (dollC) {
        paikNukkeTex = teeTekstuuri(T, dollC);
        tekstuurit.push(paikNukkeTex);
      }
      const nl = oikeaNukke ? oikeaNukke.width * SPRITE_SCALE : 2.6;
      const nh = oikeaNukke ? oikeaNukke.height * SPRITE_SCALE : NUKKE_KORKEUS_OLETUS;
      const varaY = oikeaNukke ? nh / 2 - 0.5 : 1.2;
      const dollG = new T.PlaneGeometry(1, 1);
      const dollM = new T.MeshBasicMaterial({
        map: paikNukkeTex || null,
        color: paikNukkeTex ? 0xffffff : 0xe65a28,
        transparent: true,
        alphaTest: 0.1,
        side: T.DoubleSide,
      });
      const dollMesh = new T.Mesh(dollG, dollM);
      const [nx, ny, nz] = maailmaan(NUKKE_SIJAINTI.x, NUKKE_SIJAINTI.y, NUKKE_SIJAINTI.z);
      dollMesh.position.set(nx, ny + varaY, nz);
      if (dollMesh.scale && typeof dollMesh.scale.set === 'function') dollMesh.scale.set(nl, nh, 1);
      lisaaStaattinen(dollMesh, kohde);
      kohde.nukkeMesh = dollMesh;
      kohde.nukkeTex = paikNukkeTex;
      if (!kohdeOpt) {
        staattisetObjektit = kohde.staattiset;
        matkallaTekstuureihin = kohde.tekstuurit;
        kaantyvat = kohde.kaantyvat;
        mallit3d = kohde.mallit3d;
        nukkeMesh = kohde.nukkeMesh;
        nukkeTex = kohde.nukkeTex;
        nukkeVarakuvaTex = paikNukkeTex;
        nukkeKorkeus = nh;
        nukkeVaraKorkeus = nh;
        nukkeVaraLeveys = nl;
        nukkeVaraY = varaY;
        nukkeKayttaaSettia = false;
        puuMesh = kohde.puuMesh;
        kelloMesh = kohde.kelloMesh;
        tvMesh = null;
        tvTex = null;
        kelloTex = kohde.kelloTex;
        kelloViimTeksti = muotoileKelloAika(null);
      }
      return kohde;
    };

    const haePiirtaja = (e, huone) => {
      if (!e || typeof e.getRoomObjects !== 'function') return null;
      for (const o of e.getRoomObjects(huone, 100) || []) {
        const a = o && o.id >= 0 && o.visualization && o.visualization._avatarImage;
        const rm = a && a._assets && a._assets._avatarRenderManager;
        if (rm) return rm;
      }
      return null;
    };

    // Kävelyssä neljä kuvaa, muissa asennoissa yksi.
    const KAVELYKUVIA = 4;
    const KAVELYKUVA_MS = 90;
    const hahmoAvain = (figure, sex, asento, suunta, vaihe, numero = null) => [figure, sex || 'M', asento, suunta].join('|') + (vaihe ? '|' + vaihe : '') + (Number.isInteger(numero) ? '|n' + numero : '');
    // Yhden kuvan teko vie useita millisekunteja: kun kaikki lähtevät yhtä aikaa liikkeelle, ne jaetaan eri ruuduille.
    let kuviaJaljella = Infinity;
    const pyydaHahmoKuva = (e, huone, figure, sex, asento, suunta, vaihe = 0, numero = null, vartija = false) => {
      if (!figure) return null;
      const num = !vartija && Number.isInteger(numero) ? numero : null;
      const avain = hahmoAvain(figure, sex, asento, suunta, vaihe, num);
      let q = hahmoKuvat.get(avain);
      if (q && (q.valmis || q.url || Date.now() < q.uusiAt)) return q;
      if (kuviaJaljella <= 0) return q || null;
      kuviaJaljella--;
      q = { uusiAt: Date.now() + 700, avain, url: '', kanvas: null, w: 0, h: 0, valmis: false, odottaa: true };
      hahmoKuvat.set(avain, q);
      const rm = haePiirtaja(e, huone);
      if (!rm || typeof rm.createAvatarImage !== 'function') return q;
      let k = null;
      try {
        k = rm.createAvatarImage(figure, 'h', sex || 'M');
        if (!k || (k.isPlaceholder && k.isPlaceholder())) return q;
        if (typeof k.setDirection === 'function') k.setDirection('full', suunta);
        if (typeof k.initActionAppends === 'function') {
          k.initActionAppends();
          k.appendAction('posture', asento);
          k.endActionAppends();
        }
        if (vaihe && typeof k.updateAnimationByFrames === 'function') k.updateAnimationByFrames(vaihe);
        const url = typeof k.processAsImageUrl === 'function' ? k.processAsImageUrl('full', 1) : '';
        if (!url || typeof Image !== 'function') return q;
        q.url = url;
        const im = new Image();
        im.onload = () => {
          if (suljettu || q.url !== url || typeof document === 'undefined') return;
          const c = document.createElement('canvas');
          c.width = Math.max(1, im.width);
          c.height = Math.max(1, im.height);
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(im, 0, 0);
            // Rajataan tyhjät reunat pois, jotta hitbox vastaa täsmälleen hahmon näkyvää kuvaa.
            const idata = ctx.getImageData(0, 0, c.width, c.height);
            const d = idata.data;
            let minX = c.width; let minY = c.height; let maxX = -1; let maxY = -1;
            for (let y = 0; y < c.height; y++) {
              for (let x = 0; x < c.width; x++) {
                if (d[(y * c.width + x) * 4 + 3] >= 20) {
                  if (x < minX) minX = x;
                  if (y < minY) minY = y;
                  if (x > maxX) maxX = x;
                  if (y > maxY) maxY = y;
                }
              }
            }
            if (maxX >= minX && maxY >= minY) {
              const cw = maxX - minX + 1;
              const ch = maxY - minY + 1;
              const crop = document.createElement('canvas');
              crop.width = cw;
              crop.height = ch;
              const cctx = crop.getContext('2d', { willReadFrequently: true });
              if (cctx) cctx.drawImage(c, minX, minY, cw, ch, 0, 0, cw, ch);
              let finalCanvas = crop;
              const numApi = typeof window !== 'undefined' && window.squidNumerot;
              if (numApi && typeof numApi.kuva === 'function' && num !== null) {
                try {
                  const numKangas = numApi.kuva(
                    { figure, sex: sex || 'M', numero: num, vartija },
                    c,
                    { numero: num, suunta, asento, vaihe, sukupuoli: sex || 'M', kuvaAvain: avain },
                  );
                  if (numKangas) {
                    const m = numKangas.width / c.width;
                    finalCanvas = document.createElement('canvas');
                    finalCanvas.width = cw * m;
                    finalCanvas.height = ch * m;
                    finalCanvas.getContext('2d').drawImage(numKangas, minX * m, minY * m, cw * m, ch * m, 0, 0, cw * m, ch * m);
                  }
                } catch (err) {}
              }
              q.kanvas = finalCanvas;
              q.w = cw;
              q.h = ch;
              q.valmis = true;
              q.odottaa = false;
              q.alfaData = cctx ? cctx.getImageData(0, 0, cw, ch).data : null;
            }
          }
        };
        im.src = url;
      } catch (err) {
        q.odottaa = false;
      } finally {
        try { if (k && typeof k.dispose === 'function') k.dispose(); } catch (err) {}
      }
      return q;
    };

    const teePlaceholderKanvas = (makaako) => {
      if (typeof document === 'undefined') return null;
      const c = document.createElement('canvas');
      c.width = makaako ? 64 : 32;
      c.height = makaako ? 28 : 72;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.clearRect(0, 0, c.width, c.height);
      if (makaako) {
        ctx.fillStyle = '#386b59';
        ctx.fillRect(10, 8, 44, 14);
        ctx.fillStyle = '#ecc5a2';
        ctx.beginPath();
        ctx.arc(12, 14, 7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#386b59';
        ctx.fillRect(7, 24, 18, 28);
        ctx.fillStyle = '#2b323d';
        ctx.fillRect(8, 52, 7, 18);
        ctx.fillRect(17, 52, 7, 18);
        ctx.fillStyle = '#ecc5a2';
        ctx.beginPath();
        ctx.arc(16, 14, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      return c;
    };

    // Veritahrat maassa: huoneen isometrinen kuva levitetään takaisin maan tasoon, joten muoto on sama kuin huoneessa.
    const veriMeshit = new Map();       // avain -> { mesh, geom, mat, kanvas }
    const veriTekstuurit = new Map();   // kanvas -> tekstuuri
    const poistaVeriMesh = (avain) => {
      const q = veriMeshit.get(avain);
      if (!q) return;
      if (scene) scene.remove(q.mesh);
      q.geom.dispose();
      q.mat.dispose();
      veriMeshit.delete(avain);
    };
    const vapautaVeret = () => {
      for (const a of [...veriMeshit.keys()]) poistaVeriMesh(a);
      for (const t of veriTekstuurit.values()) if (t && t.dispose) t.dispose();
      veriTekstuurit.clear();
    };
    const paivitaVeret = (T, ohita = null) => {
      const sv = typeof window !== 'undefined' ? window.squidVeri : null;
      if (!T.BufferGeometry || !sv || typeof sv.tahrat !== 'function') { if (veriMeshit.size) vapautaVeret(); return; }
      const nahty = new Set();
      let jarjestys = 1;
      for (const t of sv.tahrat()) {
        if (!t.kanvas || !t.kanvas.width || (ohita && ohita(t))) continue;
        nahty.add(t.avain);
        let q = veriMeshit.get(t.avain);
        if (q && q.kanvas !== t.kanvas) { poistaVeriMesh(t.avain); q = null; } // lammikko levisi
        if (!q) {
          let tex = veriTekstuurit.get(t.kanvas);
          if (!tex) veriTekstuurit.set(t.kanvas, tex = teeTekstuuri(T, t.kanvas));
          const geom = new T.BufferGeometry();
          geom.setAttribute('position', new T.Float32BufferAttribute(veriNurkat(t).flat(), 3));
          geom.setAttribute('uv', new T.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
          geom.setIndex([0, 2, 1, 0, 3, 2]);
          const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.1, depthWrite: false, side: T.DoubleSide, forceSinglePass: true });
          const mesh = new T.Mesh(geom, mat);
          const [mx, my, mz] = maailmaan(t.x, t.y, t.z);
          mesh.position.set(mx, my + 0.035, mz);
          scene.add(mesh);
          veriMeshit.set(t.avain, q = { mesh, geom, mat, kanvas: t.kanvas });
        }
        q.mesh.renderOrder = -1000 + jarjestys++; // maassa: aina ennen hahmoja, lammikko roiskeen päällä
      }
      for (const a of [...veriMeshit.keys()]) if (!nahty.has(a)) poistaVeriMesh(a);
    };

    const poistaHahmoMesh = (key) => {
      const m = hahmoMeshit.get(key);
      if (!m) return;
      if (scene && m.mesh) scene.remove(m.mesh);
      if (m.geom) m.geom.dispose();
      if (m.mat) m.mat.dispose();
      if (m.tex) m.tex.dispose();
      hahmoMeshit.delete(key);
    };

    const vapautaKaikkiObjektit = () => {
      for (const key of [...hahmoMeshit.keys()]) poistaHahmoMesh(key);
      for (const q of hahmoKuvat.values()) { if (q.tex) { q.tex.dispose(); q.tex = null; } }
      vapautaVeret();
      vapautaNukkeJaPuuTekstuurit();
      vapautaKohde({
        scene,
        staattiset: staattisetObjektit,
        tekstuurit: matkallaTekstuureihin,
        kaantyvat,
        mallit3d,
      }, true);
      nukkeMesh = null;
      nukkeTex = null;
      puuMesh = null;
      kelloMesh = null;
      tvMesh = null;
      tvTex = null;
      kelloTex = null;
      kelloViimTeksti = null;
      if (kelloKanvas) {
        try { kelloKanvas.width = 0; kelloKanvas.height = 0; } catch (err) {}
        kelloKanvas = null;
      }
      dynaamiset = [];
    };

    // Renders camera backgrounds & depth maps in an isolated hidden scene/renderer (matches taustat-b.js).
    // Never touches the scope's renderer, scene, or state. Yields one frame between cameras.
    const kuvaaTaustat = async (kamerat, opt = {}) => {
      if (suljettu) throw new Error('closed');
      if (!Array.isArray(kamerat) || !kamerat.length) return [];
      const T = THREE_MOD || await lataaThree();
      if (suljettu || (opt.signal && opt.signal.aborted) || (opt.peruttu && opt.peruttu())) {
        return [];
      }
      const luoKanvas = opt.luoKanvas || ((w, h) => {
        if (typeof document === 'undefined') return null;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        return c;
      });
      const tauko = opt.tauko || (() => new Promise((r) => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(r);
        else setTimeout(r, 0);
      }));

      let r = null;
      let kohde = null;
      const ulos = [];
      try {
        r = new T.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
        const sc = new T.Scene();
        sc.background = new T.Color(0x88a8b8);
        kohde = luoKenttaKohde(sc);
        rakennaKentta(T, opt.kuvat || {}, kohde);

        const piirraKangas = (W, H, ow, oh, cam) => {
          r.setPixelRatio(1);
          r.setSize(W, H, false);
          r.setViewport(0, 0, W, H);
          r.setScissorTest(false);
          r.render(sc, cam);
          const c = luoKanvas(ow, oh);
          if (!c) return null;
          const g = c.getContext('2d', { willReadFrequently: oh !== undefined });
          if (!g) return c;
          g.imageSmoothingEnabled = true;
          try { g.imageSmoothingQuality = 'high'; } catch (err) {}
          g.drawImage(r.domElement, 0, 0, ow, oh);
          return c;
        };

        for (let i = 0; i < kamerat.length; i++) {
          if (suljettu || (opt.signal && opt.signal.aborted) || (opt.peruttu && opt.peruttu())) break;
          const k = kamerat[i];
          const nimi = k.nimi;
          const m = k.pv;
          const n = Math.hypot(m[3], m[11]);
          const nx = k.orto ? k.nx : m[3] / n;
          const nz = k.orto ? k.ny : m[11] / n;
          const cx = k.orto ? 0 : k.pos[0] + 0.5;
          const cz = k.orto ? 0 : k.pos[1] + 0.5;
          const cam = new T.Camera();
          cam.projectionMatrix.fromArray(m);
          cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
          cam.matrixAutoUpdate = false;
          cam.matrixWorldAutoUpdate = false;

          const vanhaBg = sc.background;
          const rot = [];
          const vis = [];
          const ennen = [];
          let maa = null;
          let syvKanvas = null;
          try {
            const kaantyvatJaNukke = kohde.kaantyvat.concat([kohde.nukkeMesh, kohde.puuMesh].filter(Boolean));
            for (const q of kaantyvatJaNukke) {
              rot.push([q, q.quaternion.clone()]);
              if (k.orto) {
                q.lookAt(q.position.x + 9, q.position.y, q.position.z + 9);
                q.scale.x *= Math.SQRT1_2;
              } else {
                q.lookAt(cx, q.position.y, cz);
              }
            }
            const kaikki = kaantyvatJaNukke.concat(kohde.mallit3d);
            for (const q of kaikki) {
              vis.push([q, q.visible]);
              q.visible = q.visible && q !== kohde.nukkeMesh
                && !((nimi === 'a3' || nimi === 'a4') && q.position.z < 8)
                && !(/_/.test(nimi) && Math.hypot(q.position.x - cx, q.position.z - cz) < 4)
                && !(nimi === 'nukke_taka' && q.position.z < 8);
            }
            if (k.orto || nimi === 'a1' || nimi === 'a2') {
              let suurin = null;
              let ala = 0;
              sc.traverse((o) => {
                if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.parameters || Math.abs(o.rotation.x + Math.PI / 2) > 0.01 || !o.material || !o.material.map) return;
                const p = o.geometry.parameters;
                const A = p.width * p.height;
                if (A > ala) { ala = A; suurin = o; }
              });
              if (suurin) {
                const p = suurin.geometry.parameters;
                maa = suurin.clone();
                maa.material = suurin.material.clone();
                maa.material.map = suurin.material.map.clone();
                maa.material.map.repeat.multiplyScalar(3);
                maa.material.map.needsUpdate = true;
                maa.geometry = new T.PlaneGeometry(p.width * 3, p.height * 3);
                maa.position.set(p.width * 1.5, -0.02, p.height * 1.5);
                sc.add(maa);
              }
            }
            sc.updateMatrixWorld(true);

            const variKanvas = piirraKangas(k.w * 2, k.h * 2, k.w, k.h, cam);

            const teko = (mm) => new T.ShaderMaterial({
              side: mm.side,
              uniforms: {
                map: { value: mm.map || null },
                on: { value: mm.map && mm.alphaTest > 0 ? 1 : 0 },
                N: { value: new T.Vector2(nx, nz) },
                s: { value: new T.Vector2(k.syvyys[0], k.syvyys[1]) },
                ra: { value: mm.alphaTest || 0 },
              },
              vertexShader: 'varying vec3 vP;varying vec2 vU;void main(){vec4 p=modelMatrix*vec4(position,1.);vP=p.xyz;vU=uv;gl_Position=projectionMatrix*viewMatrix*p;}',
              fragmentShader: 'uniform sampler2D map;uniform float on;uniform float ra;uniform vec2 N;uniform vec2 s;varying vec3 vP;varying vec2 vU;void main(){if(on>.5&&texture2D(map,vU).a<ra)discard;float v=ceil((dot(N,vP.xz)-s.x)/(s.y-s.x)*254.);v=clamp(v,0.,254.)/255.;gl_FragColor=vec4(v,v,v,1.);}',
            });
            sc.traverse((o) => {
              if (!o.isMesh) return;
              ennen.push([o, o.material]);
              o.material = Array.isArray(o.material) ? o.material.map(teko) : teko(o.material);
            });
            sc.background = new T.Color(0xffffff);
            const dw = k.dw || k.w;
            const dh = k.dh || k.h;
            syvKanvas = piirraKangas(dw, dh, dw, dh, cam);
            let savy = null;
            if (syvKanvas) {
              const sg = syvKanvas.getContext('2d', { willReadFrequently: true });
              if (sg && typeof sg.getImageData === 'function') {
                const px = new Uint32Array(sg.getImageData(0, 0, dw, dh).data.buffer);
                savy = Uint8Array.from(px, (v) => v & 255);
              }
              try { syvKanvas.width = 0; syvKanvas.height = 0; } catch (err) {}
              syvKanvas = null;
            }

            const tulos = { nimi, kanvas: variKanvas, savy };
            ulos.push(tulos);
            if (typeof opt.onKuva === 'function') opt.onKuva(tulos);
          } finally {
            for (const [o, mm] of ennen) {
              const nyk = Array.isArray(o.material) ? o.material : [o.material];
              for (const q of nyk) { try { q.dispose(); } catch (err) {} }
              o.material = mm;
            }
            sc.background = vanhaBg;
            for (const [q, v] of vis) q.visible = v;
            for (const [q, v] of rot) {
              q.quaternion.copy(v);
              if (k.orto) q.scale.x /= Math.SQRT1_2;
            }
            if (maa) {
              sc.remove(maa);
              try { maa.geometry.dispose(); } catch (err) {}
              try { if (maa.material && maa.material.map) maa.material.map.dispose(); } catch (err) {}
              try { if (maa.material) maa.material.dispose(); } catch (err) {}
            }
            if (syvKanvas) {
              try { syvKanvas.width = 0; syvKanvas.height = 0; } catch (err) {}
            }
          }

          if (i < kamerat.length - 1) await tauko();
        }
        return ulos;
      } finally {
        vapautaKohde(kohde, false);
        if (r) {
          try { r.dispose(); } catch (err) {}
          try { if (typeof r.forceContextLoss === 'function') r.forceContextLoss(); } catch (err) {}
          if (r.domElement) {
            try { r.domElement.width = 0; r.domElement.height = 0; } catch (err) {}
          }
          r = null;
        }
      }
    };

    // Rekyyli siirtää kaukoputken aukkoa 16 px ja suurentaa sitä 7 % (omaLaukausTuntu): kuva ulottuu sen verran aukon yli.
    const rekyyliVara = (sade) => Math.ceil(16 + sade * 0.07) + 2;
    const sijoitaKanvas = (vw, vh, sade) => {
      if (!canvas || !renderer) return;
      const dpr = piilossa ? 1 : Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
      const nakyma = Math.max(2, Math.round(sade * 2));
      const vara = !piilossa && camera && typeof camera.setViewOffset === 'function' ? rekyyliVara(sade) : 0;
      const koko = nakyma + 2 * vara;
      const left = Math.round(vw / 2 - sade) - vara;
      const top = Math.round(vh / 2 - sade) - vara;
      canvas.style.left = left + 'px';
      canvas.style.top = top + 'px';
      canvas.style.width = koko + 'px';
      canvas.style.height = koko + 'px';
      if (viimSade !== sade || canvas.width !== Math.round(koko * dpr)) {
        renderer.setPixelRatio(dpr);
        renderer.setSize(koko, koko, false);
      }
      // Reunavara näyttää lisää maisemaa: kuvan mittakaava ja keskipiste eivät muutu.
      if (vara) camera.setViewOffset(nakyma, nakyma, -vara, -vara, koko, koko);
    };

    const avaa = (opt = {}) => {
      if (suljettu || auki) return auki;
      if (!THREE_MOD || typeof document === 'undefined' || !document.body) return false;
      try {
        const T = THREE_MOD;
        const vw = Math.max(1, Number(opt.leveys) || 800);
        const vh = Math.max(1, Number(opt.korkeus) || 600);
        const sade = Math.max(60, Number(opt.sade) || 140);

        renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
        renderer.setClearColor(0x88a8b8, 1);
        canvas = renderer.domElement;
        canvas.setAttribute('data-squid1369', 'putki3d');
        canvas.style.cssText = 'position:fixed;z-index:99993;pointer-events:none;border-radius:50%;overflow:hidden;background:#88a8b8;';
        if (!piilossa) document.body.appendChild(canvas);

        scene = new T.Scene();
        scene.background = new T.Color(0x88a8b8);
        camera = new T.PerspectiveCamera(PUTKI_FOV, 1, PUTKI_NEAR, PUTKI_FAR);

        rakennaKentta(T, opt.kuvat || {});
        varmistaNukkeJaPuuKuvat();
        sijoitaKanvas(vw, vh, sade);
        viimVw = vw;
        viimVh = vh;
        viimSade = sade;
        viimCamPos = laskeKameranPaikka(opt.omaLoc);
        viimFokus = opt.fokus && opt.fokus.tarkka ? fokusPisteenLapi(opt.fokus, viimCamPos) : rajaaFokus(opt.fokus ? opt.fokus.x : 20, opt.fokus ? opt.fokus.y : 30);
        viimAika = typeof performance !== 'undefined' ? performance.now() : Date.now();
        auki = true;
        return true;
      } catch (err) {
        latausVirhe = String((err && err.message) || err);
        sulje();
        return false;
      }
    };

    const paivita = (opt = {}) => {
      if (!auki || !renderer || !scene || !camera || !THREE_MOD) return null;
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const dt = Math.max(0, Math.min(0.25, (t0 - (viimAika || t0)) / 1000));
      viimAika = t0;

      const vw = Math.max(1, Number(opt.leveys) || viimVw || 800);
      const vh = Math.max(1, Number(opt.korkeus) || viimVh || 600);
      const sade = Math.max(60, Number(opt.sade) || viimSade || 140);
      if (vw !== viimVw || vh !== viimVh || sade !== viimSade) {
        sijoitaKanvas(vw, vh, sade);
        viimVw = vw;
        viimVh = vh;
        viimSade = sade;
      }

      if (opt.omaLoc) viimCamPos = laskeKameranPaikka(opt.omaLoc);
      if (opt.fokus) viimFokus = rajaaFokus(opt.fokus.x, opt.fokus.y, rajatKameralle(viimCamPos));

      // Uusinnassa katse ja kuvakulma tulevat ampujan nauhalta.
      const lookAt = opt.katse ? (([x, y, z]) => ({ x, y, z }))(maailmaan(opt.katse.x, opt.katse.y, opt.katse.z || 0)) : katseenKohde(viimFokus);
      camera.position.set(viimCamPos.x, viimCamPos.y, viimCamPos.z);
      camera.lookAt(lookAt.x, lookAt.y, lookAt.z);
      camera.updateMatrixWorld();
      const fov = opt.fov > 0 ? opt.fov : laskeFov(viimCamPos, lookAt, viimRajaus, autoZoom);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }

      viimMatriisit = rakennaKameraMatriisit(viimCamPos, lookAt, fov, 1, PUTKI_NEAR, PUTKI_FAR);

      // Esineet, puu, kello ja nukke päivitetään katsojan sijainnin ja kalusteiden todellisen tilan mukaan.
      for (const m of kaantyvat) m.lookAt(viimCamPos.x, m.position.y, viimCamPos.z);

      if (puuMesh) {
        if (puuKuva.valmis && puuKuva.kuva && !puuKuva.tex) {
          puuKuva.tex = haeKuvaTekstuuri(THREE_MOD, puuKuva.kuva);
          if (puuKuva.tex && puuMesh.material) {
            puuMesh.material.map = puuKuva.tex;
            puuMesh.material.needsUpdate = true;
            puuMesh.visible = true;
          }
        }
        puuMesh.lookAt(viimCamPos.x, puuMesh.position.y, viimCamPos.z);
        // Puu näkyy aina (omistaja 1.1.2027 05:17). Aivan sen takana muurilla se olisi kentän edessä: siellä läpikuultavana.
        puuMesh.visible = Boolean(puuKuva.tex);
        puuMesh.material.opacity = viimCamPos.z < puuMesh.position.z && Math.abs(viimCamPos.x - puuMesh.position.x) < PUU_EDESSA ? PUU_KUULTAA : 1;
      }

      const tv = opt.tv;
      if (tv && tv.kanvas && !tvMesh) {
        const T = THREE_MOD, p = laskeTvPaikka(tv);
        tvTex = teeTekstuuri(T, tv.kanvas);
        matkallaTekstuureihin.push(tvTex);
        tvNro = -1;
        const levy = (w, h, mat, ulos) => {
          const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial(mat));
          m.position.set(p.x + (p.kulma ? ulos : 0), p.y, p.z + (p.kulma ? 0 : ulos));
          if (m.rotation) m.rotation.y = p.kulma;
          scene.add(m);
          staattisetObjektit.push(m);
          return m;
        };
        levy(TV_KEHYS_W, TV_KEHYS_H, { color: 0x2c2c28 }, 0);
        tvMesh = levy(TV_RUUTU_W, TV_RUUTU_H, { map: tvTex }, 0.06);
      }
      if (tv && tv.kanvas && tvTex && tvNro !== tv.nro && t0 - tvVietyAt >= TV_VALI_MS) {
        tvNro = tv.nro;
        tvVietyAt = t0;
        tvTex.needsUpdate = true;
      }

      if (kelloMesh) {
        const aikaTeksti = muotoileKelloAika(opt.kelloAika);
        if (aikaTeksti !== kelloViimTeksti) {
          paivitaKelloKanvas(aikaTeksti);
          if (kelloTex) kelloTex.needsUpdate = true;
          kelloViimTeksti = aikaTeksti;
        }
        kelloMesh.visible = nakyykoKelloEdesta(viimCamPos.z - 0.5, kelloMesh.position.z - 0.5);
      }

      if (nukkeMesh) {
        const katsojaX = viimCamPos.x - 0.5;
        const katsojaY = viimCamPos.z - 0.5;
        const nukkeVal = laskeNukkeKuva(
          katsojaX,
          katsojaY,
          nukkeMesh.position.x - 0.5,
          nukkeMesh.position.z - 0.5,
          Boolean(opt.nukkeKatsoo),
          viimNukkeKulma,
          NUKKE_HYSTEREESI_AST,
          nukkeKulmatNyt(),
        );
        viimNukkeKulma = { kulma: nukkeVal.kulma, peilaus: nukkeVal.peilaus };
        if (onNukkeSettiValmis()) {
          if (!nukkeKayttaaSettia) {
            // Ladataan kaikki 10 tekstuuria kerralla, ettei kulmanvaihto välähdä.
            for (const q of nukkeKuvat.values()) {
              if (!q.tex && q.kuva) q.tex = haeKuvaTekstuuri(THREE_MOD, q.kuva);
            }
            nukkeKayttaaSettia = true;
          }
          const q = nukkeKuvat.get(nukkeVal.avain);
          if (q && !q.tex && q.kuva) q.tex = haeKuvaTekstuuri(THREE_MOD, q.kuva);
          if (q && q.tex && nukkeMesh.material) {
            if (nukkeMesh.material.map !== q.tex) {
              nukkeMesh.material.map = q.tex;
              nukkeMesh.material.color = new THREE_MOD.Color(0xffffff);
              nukkeMesh.material.needsUpdate = true;
            }
            const sx = nukkeVal.peilaus ? -nukkeKorkeus : nukkeKorkeus;
            if (nukkeMesh.scale && typeof nukkeMesh.scale.set === 'function') nukkeMesh.scale.set(sx, nukkeKorkeus, 1);
            nukkeMesh.position.y = nukkeKorkeus / 2;
          }
        } else if (nukkeMesh.material) {
          if (nukkeVarakuvaTex && nukkeMesh.material.map !== nukkeVarakuvaTex) {
            nukkeMesh.material.map = nukkeVarakuvaTex;
            nukkeMesh.material.needsUpdate = true;
          }
          if (nukkeMesh.scale && typeof nukkeMesh.scale.set === 'function') nukkeMesh.scale.set(nukkeVaraLeveys, nukkeVaraKorkeus, 1);
          nukkeMesh.position.y = nukkeVaraY;
        }
        nukkeMesh.lookAt(viimCamPos.x, nukkeMesh.position.y, viimCamPos.z);
      }

      // Hahmojen päivitys: pehmeä liike + oikea sprite + kameraan kääntyminen.
      const e = opt.e || null;
      const huone = opt.huone || 1369;
      const hahmot = Array.isArray(opt.hahmot) ? opt.hahmot : [];
      const nahty = new Set();
      const laatikot = [];
      const lerpK = piilossa ? 1 : Math.min(1, dt * 14 || 1);
      kuviaJaljella = piilossa ? 2 : 1;

      for (const h of hahmot) {
        if (!h || h.objectId == null) continue;
        const key = Number(h.objectId);
        nahty.add(key);

        let entry = hahmoMeshit.get(key);
        if (!entry) {
          const geom = new THREE_MOD.PlaneGeometry(1, 1);
          // Ilman forceSinglePassia three.js piirtää kahdesti ja laskee varjostimen asetukset uudelleen joka ruudulla.
          const mat = new THREE_MOD.MeshBasicMaterial({ transparent: true, alphaTest: 0.08, side: THREE_MOD.DoubleSide, forceSinglePass: true });
          const mesh = new THREE_MOD.Mesh(geom, mat);
          scene.add(mesh);
          entry = {
            mesh, geom, mat, tex: null, texKey: '',
            sx: Number(h.x) || 0, sy: Number(h.y) || 0, sz: Number(h.z) || 0,
          };
          hahmoMeshit.set(key, entry);
        }

        // Pehmeä interpolaatio (lähellä olevaan paikkaan suoraan jos suuri hyppy esim. respawn).
        const tx = Number(h.x) || 0;
        const ty = Number(h.y) || 0;
        const tz = Number(h.z) || 0;
        if (Math.hypot(tx - entry.sx, ty - entry.sy) > 6) {
          entry.sx = tx; entry.sy = ty; entry.sz = tz;
        } else {
          entry.sx += (tx - entry.sx) * lerpK;
          entry.sy += (ty - entry.sy) * lerpK;
          entry.sz += (tz - entry.sz) * lerpK;
        }

        const makaako = Boolean(h.makaako);
        const kavelee = !makaako && Boolean(h.kavelee);
        const asento = makaako ? 'lay' : kavelee ? 'mv' : h.istuu ? 'sit' : 'std';
        const suoraDir = kuvanSuunta(Number(h.suunta) || 0, viimCamPos.x - 0.5, viimCamPos.z - 0.5, entry.sx, entry.sy);
        const dir = asento === 'sit' ? ISTU_SUUNTA[suoraDir] : suoraDir;
        let imgQ = pyydaHahmoKuva(e, huone, h.figure, h.sex, asento, makaako ? 2 : dir, kavelee ? Math.floor(Date.now() / KAVELYKUVA_MS) % KAVELYKUVIA : 0, h.numero, h.vartija);
        if (kavelee && !(imgQ && imgQ.valmis)) {
          // Askelkuva vielä latautumassa: näytetään seisova, ettei hahmo katoa hetkeksi.
          const seisova = pyydaHahmoKuva(e, huone, h.figure, h.sex, 'std', dir, 0, h.numero, h.vartija);
          if (seisova && seisova.valmis) imgQ = seisova;
        }
        // Makuukuva valmiiksi jo ennen osumaa, ettei pudonnut näy hetken varakuvana
        if (!makaako && imgQ && imgQ.valmis) pyydaHahmoKuva(e, huone, h.figure, h.sex, 'lay', 2, 0, h.numero, h.vartija);
        // Uusi suunta vielä latautumassa: edellinen kuva jää näkyviin, ettei hahmo vaihdu hetkeksi varakuvaan.
        if (!(imgQ && imgQ.valmis) && entry.kuvaQ && entry.kuvaQ.valmis && entry.kuvaQ.kanvas && entry.kuvaMakaa === makaako && entry.kuvaAsu === h.figure) imgQ = entry.kuvaQ;
        if (imgQ && imgQ.valmis) { entry.kuvaQ = imgQ; entry.kuvaMakaa = makaako; entry.kuvaAsu = h.figure; }

        let bw = makaako ? MAKAA_LEVEYS_OLETUS : HAHMO_LEVEYS_OLETUS;
        let bh = makaako ? MAKAA_KORKEUS_OLETUS : HAHMO_KORKEUS_OLETUS;
        let texKey = '';
        let kanvas = null;
        let alfaData = null;

        if (imgQ && imgQ.valmis && imgQ.kanvas) {
          kanvas = imgQ.kanvas;
          alfaData = imgQ.alfaData || null;
          bw = Math.max(0.45, imgQ.w * SPRITE_SCALE);
          bh = Math.max(0.45, imgQ.h * SPRITE_SCALE);
          texKey = imgQ.avain;
        } else {
          texKey = makaako ? 'placeholder-lay' : 'placeholder-std';
        }

        if (entry.texKey !== texKey) {
          if (entry.tex) { entry.tex.dispose(); entry.tex = null; } // vain varakuvan oma tekstuuri
          let nt = null;
          if (kanvas) {
            nt = imgQ.tex || (imgQ.tex = teeTekstuuri(THREE_MOD, kanvas));
          } else {
            const srcC = teePlaceholderKanvas(makaako);
            if (srcC) nt = entry.tex = teeTekstuuri(THREE_MOD, srcC);
          }
          if (nt) {
            if (!entry.mat.map) entry.mat.needsUpdate = true;
            entry.mat.map = nt;
          }
          entry.texKey = texKey;
        }

        const [wx, wy, wz] = maailmaan(entry.sx, entry.sy, entry.sz);
        const yBase = makaako ? wy + 0.08 : wy;
        entry.mesh.visible = !piilossa || Boolean(kanvas); // telkkarissa ei varakuvia
        entry.mesh.position.set(wx, yBase + bh / 2, wz);
        entry.mesh.scale.set(bw, bh, 1);
        entry.mesh.lookAt(viimCamPos.x, yBase + bh / 2, viimCamPos.z);

        const box = laskeHahmoLaatikko(
          {
            id: h.id,
            nimi: h.nimi,
            objectId: key,
            x: entry.sx,
            y: entry.sy,
            z: entry.sz,
            leveys: bw,
            korkeus: bh,
            makaako,
          },
          viimMatriisit,
          vw,
          vh,
          sade,
        );
        if (box) {
          if (alfaData && imgQ && imgQ.w > 0 && imgQ.h > 0) {
            const aw = imgQ.w;
            const ah = imgQ.h;
            box.alfa = (u, v) => {
              const px = Math.max(0, Math.min(aw - 1, Math.floor(u * aw)));
              const py = Math.max(0, Math.min(ah - 1, Math.floor(v * ah)));
              return alfaData[(py * aw + px) * 4 + 3] || 0;
            };
          }
          box.makaako = makaako;
          laatikot.push(box);
        }
      }

      for (const key of [...hahmoMeshit.keys()]) {
        if (!nahty.has(key)) poistaHahmoMesh(key);
      }

      // Järjestetään etummainen ensin, jotta päällekkäisten osumat menevät oikein.
      laatikot.sort((a, b) => a.syvyys - b.syvyys);
      viimLaatikot = laatikot;

      paivitaVeret(THREE_MOD, opt.ohitaVeri);
      renderer.render(scene, camera);
      const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      viimRenderMs = t1 - t0;
      return viimLaatikot;
    };

    // Hahmojen kuvat valmiiksi ennen avausta: yksi hahmo kerrallaan, ettei peli nykäise.
    let lammitysAt = 0;
    const lammita = (e, huone, haeHahmot, omaLoc) => {
      const nyt = Date.now();
      if (suljettu || auki || nyt < lammitysAt) return;
      lammitysAt = nyt + 150;
      const cam = laskeKameranPaikka(omaLoc);
      kuviaJaljella = 1;
      for (const h of haeHahmot() || []) {
        if (!h || !h.figure) continue;
        const asento = h.makaako ? 'lay' : h.istuu ? 'sit' : 'std';
        const suoraDir = kuvanSuunta(Number(h.suunta) || 0, cam.x - 0.5, cam.z - 0.5, h.x, h.y);
        const dir = h.makaako ? 2 : h.istuu ? ISTU_SUUNTA[suoraDir] : suoraDir;
        const lista = [[asento, 0]];
        if (!h.makaako) for (let i = 0; i < KAVELYKUVIA; i++) lista.push(['mv', i]);
        for (const [as, vaihe] of lista) {
          const num = !h.vartija && Number.isInteger(h.numero) ? h.numero : null;
          const ennen = hahmoKuvat.get(hahmoAvain(h.figure, h.sex, as, dir, vaihe, num));
          if (ennen && (ennen.valmis || ennen.url || nyt < ennen.uusiAt)) continue;
          pyydaHahmoKuva(e, huone, h.figure, h.sex, as, dir, vaihe, h.numero, h.vartija);
          return;
        }
      }
    };

    // Huoneen piste ruudulla; sk = seisovan hahmon koko suhteessa hotellin 1x-kokoon.
    const kohta = (pos) => {
      if (!auki || !viimMatriisit || !pos) return null;
      const [x, y, z] = maailmaan(pos.x, pos.y, pos.z || 0);
      const p = projisoiPiste(x, y, z, viimMatriisit, viimVw, viimVh, viimSade);
      const q = projisoiPiste(x, y + HAHMO_KORKEUS_OLETUS, z, viimMatriisit, viimVw, viimVh, viimSade);
      if (!p || !q) return null;
      return { x: p.x, y: p.y, sk: Math.max(0.4, Math.min(3, Math.abs(p.y - q.y) / 74)) };
    };

    const haeMerkit = (nimiKartta) => {
      if (!auki || !nimiKartta || typeof nimiKartta.has !== 'function') return [];
      const ulos = [];
      for (const b of viimLaatikot) {
        if (!b || !b.nimi || !nimiKartta.has(b.nimi)) continue;
        ulos.push({
          id: nimiKartta.get(b.nimi),
          nimi: b.nimi,
          objectId: b.objectId,
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
          sk: b.makaako ? Math.max(0.4, Math.min(2.5, b.w / 72)) : b.sk, // makaava on leveä: korkeudesta laskettu merkki jäisi liian pieneksi
          makaako: Boolean(b.makaako),
          syvyys: b.syvyys,
          alfa: b.alfa,
        });
      }
      return ulos;
    };

    const panoroi = (dxPx, dyPx) => {
      if (!auki || !viimMatriisit) return viimFokus;
      viimFokus = panoroiFokus(viimFokus, dxPx, dyPx, viimCamPos, viimMatriisit, viimVw, viimVh, viimSade);
      return viimFokus;
    };

    // Rulla eteen lähentää, taakse loitontaa.
    const zoomaa = (dy) => {
      const askel = Math.max(-1, Math.min(1, (Number(dy) || 0) / 100));
      viimRajaus = Math.max(RAJAUS_MIN, Math.min(RAJAUS_MAX, viimRajaus * Math.pow(1.15, askel)));
      return viimRajaus;
    };

    // Nipistys: sormien välin suhde edelliseen (yli 1 lähentää).
    const zoomaaKerroin = (kerroin) => {
      const q = Number(kerroin);
      if (q > 0 && Number.isFinite(q)) viimRajaus = Math.max(RAJAUS_MIN, Math.min(RAJAUS_MAX, viimRajaus / q));
      return viimRajaus;
    };
    const haeFov = () => (auki && viimMatriisit ? viimMatriisit.fovDeg : 0);
    const asetaAutoZoom = (arvo) => { autoZoom = Boolean(arvo); return autoZoom; };

    const asetaFokus = (fx, fy) => {
      viimFokus = rajaaFokus(fx, fy, rajatKameralle(viimCamPos));
      return viimFokus;
    };

    const ruudustaHuoneeksi = (sx, sy, kauas = false) => {
      if (!auki || !viimMatriisit) return null;
      return kaanteisprojisoiMaahan(sx, sy, viimMatriisit, viimVw, viimVh, viimSade, kauas);
    };

    // Piste ristikon kohdalta kohteen etäisyydellä: osumajälki tulee siihen, mihin tähdättiin.
    const osumaPiste = (sx, sy, pos) => {
      if (!auki || !viimMatriisit || !pos || !viimCamPos) return null;
      const [x, , z] = maailmaan(pos.x, pos.y, 0);
      return kaanteisprojisoiMaahan(sx, sy, viimMatriisit, viimVw, viimVh, viimSade, false, Math.hypot(x - viimCamPos.x, z - viimCamPos.z));
    };

    const sulje = () => {
      auki = false;
      viimMatriisit = null;
      viimLaatikot = [];
      // Virhe vapautuksessa ei saa jättää 3D-kuvaa ruudulle (omistaja 1.1.2027 03:11: kiikari ei sulkeutunut).
      try { vapautaKaikkiObjektit(); } catch (err) {}
      if (renderer) {
        try { renderer.dispose(); } catch (err) {}
        try { if (typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss(); } catch (err) {}
        renderer = null;
      }
      if (canvas) {
        try { canvas.width = 0; canvas.height = 0; } catch (err) {}
        if (typeof canvas.remove === 'function') canvas.remove();
        else if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        canvas = null;
      }
      scene = null;
      camera = null;
    };

    const pois = () => {
      sulje();
      for (const q of hahmoKuvat.values()) {
        if (q.kanvas) { q.kanvas.width = 0; q.kanvas.height = 0; }
        q.kanvas = null;
        q.alfaData = null;
      }
      hahmoKuvat.clear();
      nukkeKuvat.clear();
      nukkeLatausAloitettu = false;
      puuKuva.kuva = null;
      puuKuva.w = 0;
      puuKuva.h = 0;
      puuKuva.valmis = false;
      puuKuva.virhe = false;
      puuLatausAloitettu = false;
      viimNukkeKulma = null;
      suljettu = true;
      latausPromise = null;
    };

    return {
      esikata,
      lataaThree,
      three: () => THREE_MOD,
      kanvas: () => canvas,
      kuvaaTaustat,
      onValmis: () => Boolean(THREE_MOD) && !suljettu,
      onAuki: () => auki,
      avaa,
      paivita,
      haeMerkit,
      lammita,
      kohta,
      haeLaatikot: () => viimLaatikot.slice(),
      panoroi,
      asetaFokus,
      zoomaa,
      zoomaaKerroin,
      asetaAutoZoom,
      haeFov,
      haeFokus: () => ({ x: viimFokus.x, y: viimFokus.y }),
      ruudustaHuoneeksi,
      osumaPiste,
      haeTila: () => ({
        auki,
        ladattu: Boolean(THREE_MOD),
        virhe: latausVirhe,
        renderMs: viimRenderMs,
        hahmoja: hahmoMeshit.size,
        koko: viimSade ? Math.round(viimSade * 2) : 0,
      }),
      sulje,
      pois,
    };
  };

  const api = {
    versio: VERSIO,
    KAMERA_SILMA_NOSTO,
    MUURI_Z_OLETUS,
    PUTKI_FOV,
    laskeFov,
    PUTKI_RAJAT,
    NUKKE_ID,
    NUKKE_SIJAINTI,
    NUKKE_KULMAT,
    NUKKE_VALIKULMAT,
    NUKKE_ASENNOT,
    NUKKE_HYSTEREESI_AST,
    PUU_TYYPPI,
    PUU_SIJAINTI,
    PUU_KOKO,
    laskeTvPaikka,
    KELLO_ID,
    KELLO_TYYPPI,
    KELLO_TAUSTA_TYYPPI,
    KELLO_TAUSTA_Y,
    KELLO_SIIRTO,
    KELLO_OLETUS_SIJAINTI,
    PUTKI_SIJAINTI_SAANNOT,
    oikaiseEsineSijainti,
    veriNurkat,
    nukkeKuvaPolku,
    laskeNukkeKuva,
    muotoileKelloAika,
    nakyykoKelloEdesta,
    maailmaan,
    onOmaMuuriPalikka,
    laskeKameranPaikka,
    rajaaFokus,
    rajatKameralle,
    katseenKohde,
    laskeKameranKanta,
    rakennaKameraMatriisit,
    projisoiPiste,
    kaanteisprojisoiMaahan,
    panoroiFokus,
    fokusPisteenLapi,
    katseenKohde,
    laskeHahmoLaatikko,
    haeOsumaLaatikosta,
    ilmansuunta,
    kuvanSuunta,
    luoPutki3dOhjain,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.squid1369Putki3d = api;
  }
})();
