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

// Sama yhdelle esineelle: (dx, dy) = esineestä katsojaan hotellin ruutuina, vanha = esineen nykyinen kierto (undefined = ei vielä).
//   Rajalla vanha kierto pysyy, kunnes suunta on PITO:n verran rajan yli. PITO = puolet kulmasta, jonka yhden ruudun askel kääntää esinettä
//   kameran oletusetäisyydeltä (7 ruutua, 1167-3d-nakyma.js cam.etaisyys): edestakainen askel ei vaihda kuvaa kahdesti.
const PITO = Math.atan(1 / 7) / 2 / (Math.PI / 2);   // neljänneskierroksina
const esineenKierto = (dx, dy, vanha) => {
  const a = (Math.PI * 0.75 - Math.atan2(dx, -dy)) / (Math.PI / 2);
  if (vanha !== undefined) { const ero = a - vanha; if (Math.abs(ero - 4 * Math.round(ero / 4)) <= 0.5 + PITO) return vanha; }
  return ((Math.round(a) % 4) + 4) % 4;
};

// Mistä kalusteen omasta kuvasta näkymä suunnasta d (0..7) tehdään: onko(i) = kalusteella on suunnan i kuva. Palauttaa { d, peili } tai null.
//   Puuttuva suunta: ensin peilikuva suunnasta 6 - d (peilaus vaihtaa hotellin x:n ja y:n, joten se näyttää suunnan d ja pitää sen ruudut),
//   Loput ovat takaa katsottuja kalusteita, joista hotelli on piirtänyt vain etupuolen (tai päinvastoin):
//   nelio (sx = sy): suunta 2 - d sellaisenaan, sitten peilikuva suunnasta d + 4. Molemmissa esine osoittaa ruudulla samalle puolelle kuin suunnassa d.
//   muut: vastakkainen suunta d + 4 (samat ruudut, kuva ei käänny).
const valitseKuva = (d, onko, nelio) => {
  if (onko(d)) return { d, peili: false };
  const m = (14 - d) % 8; if (onko(m)) return { d: m, peili: true };
  const s = (10 - d) % 8, v = (d + 4) % 8; if (nelio && onko(s)) return { d: s, peili: false };
  if (onko(v)) return { d: v, peili: !!nelio };
  return null;
};

// Säde vokseliruudukon läpi (DDA). o, d maailman koordinaateissa, koko = [X, Y, Z] maailman akseleilla, kiintea(x, y, z) maailman soluille.
//   Palauttaa { solu: [x, y, z], normaali: [..], t } tai null. Lattia (y = 0) osuu, jos sen alla ei ole muuta.
const sade = (o, d, koko, kiintea, maxT = Infinity) => {
  if (!koko.every(Number.isFinite)) return null;   // äärettömästä ruudukosta säde ei koskaan poistu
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
    // NaN tai ääretön (nollakokoisen kankaan säde, nollavektori): muuten silmukka ei päätyisi, koska mikään ei liiku
    t = seur[akseli]; if (!(t <= t1 && t < Infinity)) break;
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

// Näppäinkävelyn seuraava ruutu: yksi askel suuntaan [dx, dy], jos hotelli päästää siihen suoraan. avoin(x, y) -> pinnan korkeus tai null.
//   Muuten null: palvelin hakisi reitin kiertäen, ja hahmo kävelisi sen loppuun näppäimen irrotuksesta huolimatta (mitattu 23.12.: 6-14 askelta).
//   NOUSU: PluginManager.java:105 pathfinder.step.maximum.height (ylös; alas saa pudota). Sama sääntö kuin 1167-ydin.js tavoitettavat.
const NOUSU = 1.1;
const askelRuutu = (x, y, z, dx, dy, avoin) => {
  if (!Number.isFinite(x + y + dx + dy) || !(dx || dy)) return null;   // askel [0, 0] ei etene (askelSuunta antaa sen, kun kulma on NaN)
  const k = avoin(x + dx, y + dy);
  if (k === null || k - z > NOUSU) return null;
  if (dx && dy && avoin(x + dx, y) === null && avoin(x, y + dy) === null) return null;   // AdjacentTileFinder.isBlockedDiagonal
  return { x: x + dx, y: y + dy };
};

// ---- näppäinkävely (3D ja huoneen 1167 tavallinen näkymä, 1167-kavely.js) --------------------------------------------------------
// Palvelin (Habbo-Daybreak) siirtää hahmon uuteen ruutuun heti askeleen alussa ja piirto tulee askeleen jäljessä, viimeisin pyyntö korvaa
//   reitin, pyyntö omaan ruutuun ohitetaan eikä kävelyä voi perua. Siksi: lähtöruutu on palvelimen viimeksi kertoma ruutu, pyyntö on aina
//   yksi ruutu, eikä uutta pyydetä ennen kuin edelliseen on vastattu. Kävellessä pyyntö lähtee vasta 'vara' ms ennen seuraavaa kierrosta:
//   siihen asti irrotus pysäyttää ja suunta vaihtuu ilman ylimääräistä ruutua.
const TAHTI = 500;                            // Room.java:633 scheduleAtFixedRate(500, 500): yksi askel kierroksessa
const HEITTO = 55;                            // tilaviestien väli kävellessä 445-520 ms (MITTAUS-1910.md E1): viesti voi tulla 55 ms etuajassa
const NAPPIERO = 33;                          // yhtä aikaa irrotettujen näppäinten mitattu ero 14-33 ms (PAIVAKIRJA 19.10.2026)
const PYYNTOVALI = 100;                       // RoomObjectEventHandler.ts WALK_MIN_INTERVAL_MS: client viivyttää tätä tiheämmän pyynnön
const VASTAUS_MS = 2000;                      // pisin kokeiltu kuittausviive 1,5 s (B1081) + yksi kierros: vasta sitten pyyntö katsotaan hylätyksi
const KIINTIO = 10, KIINTIO_MS = 2000;        // GameMessageRateLimit.java:13-14: 10 pyyntöä alle 2 sekunnissa, loput katoavat hiljaa
// Ennakko opitaan kävellessä: alussa yhteyden viivettä ei tiedetä, joten kävelyn pyyntöjä myöhennetään HEITTO kerrallaan, kunnes yksi
//   myöhästyy (yksi tyhjä kierros) tai ollaan heiton rajalla. Sen jälkeen suunnanvaihto on yhtä nopea kuin yhteys sallii.
// Isäntä antaa: nyt() ms · suunta(näppäimet) -> [dx, dy] | null · avoin() -> kävelykartta | null · kavele(x, y) -> lähtikö ·
//   ruutu() -> hahmon piirretty { x, y, z, makaa, suunta 0..7 } | null · estetty() -> true, kun hahmoa ei saa liikuttaa (kuollut, väärä huone).
//   Kuormitetulla koneella selain ajaa ajastimet myöhässä (robon ikkunassa mitattu 23.12.2026 enintään 355 ms), ja myöhästynyt pyyntö ohittaa
//   kierroksen: hahmo pysähtyy hetkeksi. Siksi ohjain mittaa oman myöhästymisensä ja lähettää sen verran aiemmin.
//   muisti = olio, johon mitattu ennakko jää: sama yhteys, joten 3D ja tavallinen näkymä jatkavat samasta.
const kavelija = ({ nyt, suunta, avoin, kavele, ruutu, estetty, muisti = {} }) => {
  const pohjassa = new Set(), painettu = new Set();   // painettu: painettu edellisen pyynnön jälkeen, joten lyhytkin painallus on yksi askel
  let S = null;            // palvelimen ruutu { x, y, z, liike, vieras, tahti, viesti: milloin palvelin kertoi sen }. vieras: reitti ei ole meidän (klikkaus), joten se jatkuu ·
                           //   lyhenna: suunta, johon oma reitti jatkuu yli yhden ruudun (nousu makuulta)
  let P = null;            // pyyntö, johon ei ole vastattu { x, y, t, ajallaan } · eka: milloin samaa ruutua pyydettiin ensimmäisen kerran · ennen: ruutu, johon korvattu pyyntö olisi vienyt (jatko: vei) ·
                           //   pitka: suunta, kun kohde on kauempana kuin (x, y)
  let tahti = null;        // viimeisimmän kierroksen tilaviestin hetki
  const m = muisti; if (!m.tarve) { m.tarve = TAHTI; m.lattia = 0; m.myoha = null; m.edellinen = 0; m.alku = 0; m.vali = 0; }   // alku ja vali: pisin nähty näppäintoiston alkuviive ja väli (0 = toistoa ei ole nähty); tarve: pienin mitattu ennakko, jolla pyyntö ehti kierrokseen; lattia: tämän kävelyn myöhästymisistä opittu alaraja;
  //   myoha ja edellinen: ajastimen suurin mitattu myöhästyminen tässä (null = ei mitattu) ja edellisessä kävelyssä
  m.raja = m.raja || 0;   // pisin ennakko, jolla kokeiltu pyyntö myöhästyi: sitä lyhyempää ei kokeilla
  let ajastin = 0, luotain = 0, toisto = null, uusi = false, painoT = -Infinity, irtoT = -Infinity, ajat = [], viime = '', kiinni = false;
  let askellettu = false;   // näistä yhtä aikaa pohjassa olleista näppäimistä on jo lähtenyt pyyntö
  const vara = () => Math.max(m.lattia, Math.min(TAHTI, m.tarve + HEITTO + Math.max(m.myoha, m.edellinen)));
  // Tasaisessa kävelyssä kokeiltava lyhyempi ennakko, tai null: raja on jo löytynyt, tai tässä kävelyssä on myöhästytty muuten.
  const koe = () => (!m.lattia && m.tarve - HEITTO > Math.max(m.raja, HEITTO) ? Math.min(TAHTI, m.tarve - HEITTO + Math.max(m.myoha, m.edellinen)) : null);
  const joukot = () => [new Set([...pohjassa, ...painettu]), painettu, pohjassa];   // napautus vastakkaiseen suuntaan voittaa pohjassa olevan yhden askeleen ajan
  const valittu = () => { for (const k of joukot()) { const s = k.size ? suunta(k) : null; if (s) return s; } return suunta(pohjassa); };
  // Kahden näppäimen suunta on kiinni (seinä): suunnat yksittäisistä näppäimistä, viimeksi painettu ensin, joten hahmo liukuu seinän viertä.
  //   Vastakkaisten näppäinten kumoama suunta ei kelpaa (W, A ja D: ei A eikä D).
  const sivuun = s => { const k = joukot().find(j => j.size && suunta(j)); return !k || k.size < 2 ? [] : [...k].reverse().map(n => suunta(new Set([n]))).filter(q => q && String(q) !== String(s) && q[0] * s[0] + q[1] * s[1] > 0); };
  const nollaa = () => { pohjassa.clear(); painettu.clear(); toisto = null; };
  const ajasta = t => { clearTimeout(ajastin); ajastin = setTimeout(paata, Math.max(0, t - nyt())); };
  // Mitataan joka askeleessa omalla ajastimella: jos pyyntö lähtee heti viestistä, muuta ajastinta ei ole, ja vanha arvo jäisi voimaan.
  const mittaaMyoha = () => { const t = Math.max(nyt(), tahti + TAHTI - m.tarve - HEITTO); clearTimeout(luotain); luotain = setTimeout(() => { m.myoha = Math.max(m.myoha, nyt() - t); }, t - nyt()); };
  // Paikaltaan vinoon: toinen näppäin tulee hieman ensimmäisen jälkeen. Korvaus saa myöhästyäkin kierroksesta, jos P:n ruudusta pääsee suoraan
  //   vinoon ruutuun: silloin hahmo ottaa ensin askeleen P ja sitten askeleen toisen näppäimen suuntaan, ei koskaan taaksepäin. Jos näppäimet
  //   ovat silloin yhä pohjassa, jälkimmäinen askel muutetaan samalla säännöllä vinoksi (jatko).
  const lisaaVinon = (q, kartta) => {
    if (Math.abs(q.x - S.x) + Math.abs(q.y - S.y) !== 2 || Math.abs(q.x - P.x) + Math.abs(q.y - P.y) !== 1) return false;
    const pinta = kartta(P.x, P.y); return pinta !== null && !!askelRuutu(P.x, P.y, pinta, q.x - P.x, q.y - P.y, kartta);
  };
  // Makaavalta palvelin ohittaa pyynnön kahteen edessä olevaan ruutuun (MoveAvatarMessageEvent.java, getTilesInFront(..., 2)), joten jalkojen
  //   suuntaan pyydetään kolmas ruutu, jos sinne pääsee suoraan. Ensimmäisen askeleen jälkeen hahmo seisoo, ja reitti lyhennetään.
  const makuulta = (s, z, kartta) => {
    let q = { x: S.x, y: S.y }, zq = z;
    for (let i = 0; i < 3; i++) { q = askelRuutu(q.x, q.y, zq, s[0], s[1], kartta); if (!q) return null; zq = kartta(q.x, q.y); }
    return q;
  };
  const laheta = (q, t, ajallaan, ennen = null, kohde = q) => {
    ajat = ajat.filter(a => t - a < KIINTIO_MS);
    if (ajat.length >= KIINTIO) { ajasta(ajat[0] + KIINTIO_MS); return; }
    if (!kavele(kohde.x, kohde.y)) { ajasta(t + TAHTI); return; }
    const hetki = Math.max(t, (P ? P.t : -Infinity) + PYYNTOVALI);
    ajat.push(t); P = { x: q.x, y: q.y, t: hetki, eka: P && P.x === q.x && P.y === q.y ? P.eka : hetki, ajallaan, ennen, pitka: kohde === q ? null : [q.x - S.x, q.y - S.y] };
    painettu.clear(); uusi = false; askellettu = true; ajasta(P.t + 2 * TAHTI);
  };
  // viesti = true: juuri nyt tuli palvelimen tilaviesti, joten seuraavaan kierrokseen on koko tahti aikaa · 'jono': selaimen jono on käyty läpi
  function paata(viesti) {
    clearTimeout(ajastin); if (kiinni) return;
    const t = nyt();
    if (estetty()) { nollaa(); viime = 'null'; return; }   // viime: tikku on yhä pohjassa, ja kävely jatkuu eston jälkeen (tarkista)
    // Kadonnut keyup: viimeksi painettu näppäin toistuu käyttöjärjestelmän tahdissa. Jos toisto lakkaa (aukko yli kaksi kertaa pisin
    //   nähty väli), näppäin ei ole enää pohjassa. Ennen ensimmäistä toistoa raja on pisin nähty alkuviive ja sama aukko.
    //   Jos toisto vain myöhästyi, seuraava toisto palauttaa näppäimen (alas).
    //   Jumin jälkeen ajastin voi ehtiä ennen jonossa olevia näppäintapahtumia, joten ensin käydään jono läpi (epaily).
    const aukko = !toisto ? 0 : toisto.vali ? 2 * toisto.vali : toisto.n ? 2 * m.vali : toisto.painettu && m.alku ? m.alku + 2 * m.vali : 0;   // 0 = ei tiedetä (toisto voi olla pois päältä)
    if (aukko && t - toisto.t > aukko) {
      if (!toisto.epaily) { toisto.epaily = true; ajasta(t); return; }
      pohjassa.delete(toisto.k); toisto = null;
    }
    const s = valittu(); if (s && (viime === 'null' || !viime)) {   // uusi kävely: selaimen hetkellinen jumi ei jää pysyvästi vaikuttamaan
      m.lattia = 0; if (m.myoha !== null) { m.edellinen = m.myoha; m.myoha = null; }
    }
    viime = String(s); const suuntaan = s || (viesti === true && S ? S.lyhenna : null); if (!suuntaan) return;
    // Kaksi kierrosta ilman vastausta: palvelin ei ehkä ottanut pyyntöä, tai vastaus on vielä matkalla. Selaimen jumin jälkeen näppäimet
    //   käsitellään ennen odottavia viestejä (robon ikkunassa 23.12.2026 vastaus tuli 1,1-1,5 s:n päästä, heti nousujen jälkeen), joten jono
    //   käydään ensin läpi. Sen jälkeen saa pyytää uudestaan vain samaa ruutua: jos hahmo on jo siinä, palvelin ohittaa pyynnön. Muu suunta
    //   laskettaisiin ehkä väärästä ruudusta ja veisi hahmon taaksepäin, joten se odottaa vastausta VASTAUS_MS asti.
    const vanha = viesti !== true && !!P && t >= P.t + 2 * TAHTI;
    const hiljaa = viesti !== true && !!S && S.liike && t >= S.tahti + 2 * TAHTI;   // pysähtymisviesti jäi tulematta tai odottaa samassa jonossa
    if ((vanha || hiljaa) && viesti !== 'jono') { ajastin = setTimeout(() => paata('jono'), 0); return; }
    if (vanha && t >= P.eka + VASTAUS_MS) P = null;
    const odotaVastausta = () => ajasta(vanha ? P.eka + VASTAUS_MS : P.t + 2 * TAHTI);
    if (hiljaa) S.liike = false;
    let makaa = -1;   // makaavan hahmon suunta, -1 = ei makaa
    if (!S || (!S.liike && (!P || vanha))) {   // paikallaan piirretty ruutu on palvelimen ruutu, myös jos siirrosta ei tullut tilaviestiä
      const o = ruutu(); if (!o) { ajasta(t + TAHTI); return; }
      const x = Math.round(o.x), y = Math.round(o.y), kesken = Math.abs(o.x - x) + Math.abs(o.y - y) > 0.01;
      // Viestin ruutu on voimassa yhden kierroksen: piirto on vielä jäljessä (3D päivittyy vasta seuraavassa kehyksessä).
      if (!S || (!kesken && (S.x !== x || S.y !== y) && t >= S.viesti + TAHTI)) S = { x, y, z: o.z, liike: kesken, vieras: true, tahti: t, viesti: -Infinity };   // kesken askeleen: odotetaan viestiä
      if (o.makaa && !S.liike) makaa = o.suunta;
    }
    // Kierros, joka vie seuraavan askeleen: kävellessä tahti viimeisestä viestistä, paikaltaan ensimmäinen kierros pyynnön P jälkeen. Kun se on
    //   käsillä tai ohi eikä viestiä ole tullut, hahmon ruutu ei ole varma, ja uusi pyyntö voisi viedä sen taaksepäin.
    const p = P ? P.t : t, seuraava = S.liike ? S.tahti + TAHTI : tahti === null ? null : tahti + TAHTI * (Math.max(0, Math.floor((p - tahti) / TAHTI)) + 1);   // max: P myöhästyi jo kierroksesta tahti, joten sen voi vielä korvata
    const ehtii = viesti === true || (seuraava !== null && t < seuraava - vara());
    let kokeessa = false;
    const varma = !!P && seuraava !== null && Math.max(t, P.t + PYYNTOVALI) < seuraava - vara();
    if (P) {   // vain uusi painallus saa korvata pyynnön, ja vain kun korvaus ehtii varmasti ennen kierrosta (tai lisää siihen vinon, lisaaVinon)
      if (!vanha && (!uusi || (!varma && S.liike && !(viesti === true && P.jatko)))) { odotaVastausta(); return; }
    } else if (S.liike && S.vieras) {
      if (!ehtii) { ajasta(S.tahti + 2 * TAHTI); return; }
    } else if (S.liike) {
      const lyhyt = uusi || painettu.size ? null : koe(); kokeessa = lyhyt !== null && lyhyt < vara();
      const hetki = Math.max(S.tahti + TAHTI - (kokeessa ? lyhyt : vara()), pohjassa.size ? irtoT + NAPPIERO + 1 : 0);   // toinen näppäin voi olla vielä irtoamassa
      if (t < hetki) { ajasta(hetki); return; }
    } else if (pohjassa.size && irtoT > painoT && t <= irtoT + NAPPIERO) { ajasta(irtoT + NAPPIERO + 1); return; }   // myös paikallaan: nousu ei itse lähetä pyyntöä
    const kartta = avoin(); if (!kartta) { ajasta(t + TAHTI); return; }
    const pinta = kartta(S.x, S.y), z = pinta === null ? S.z : pinta; let q = null, kohde = null;
    for (const w of [suuntaan, ...(s ? sivuun(s) : [])]) { q = askelRuutu(S.x, S.y, z, w[0], w[1], kartta); kohde = q && ilmansuunta(w[0], w[1]) === makaa ? makuulta(w, z, kartta) : q; if (kohde) break; }
    if (!kohde) { painettu.clear(); if (P) odotaVastausta(); else if (valittu()) ajasta(t + TAHTI); return; }   // seinä: uusi yritys, jos tie aukeaa (näppäin tai tikku yhä pohjassa)
    const sama = !!P && P.x === q.x && P.y === q.y;
    if (sama && !vanha) { uusi = false; odotaVastausta(); return; }
    if (P && !sama && !varma && !lisaaVinon(q, kartta)) { odotaVastausta(); return; }
    laheta(q, nyt(), S.liike && !S.vieras && painoT < S.tahti + TAHTI - vara(), sama ? P.ennen : P && !varma ? { x: P.x, y: P.y } : null, kohde); if (P) P.koe = kokeessa;
  }
  return {
    // hetki = tapahtuman oma aika (ev.timeStamp). Toiston väli mitataan siitä: selaimen jumissa odottanut tapahtuma ei näytä pitkältä väliltä.
    alas(k, toistuu, hetki = nyt()) {
      const t = nyt();
      if (toistuu && pohjassa.has(k)) {
        if (toisto && toisto.k === k) { if (toisto.n) { toisto.vali = Math.max(toisto.vali, hetki - toisto.t); m.vali = Math.max(m.vali, toisto.vali); } else if (toisto.painettu) m.alku = Math.max(m.alku, hetki - toisto.t); toisto.n++; toisto.t = hetki; toisto.epaily = false; }
        return;
      }
      if (!toistuu) {   // aiempi, jo irrotettu napautus väistyy uuden tieltä: muuten vastakkaiset napautukset kumoavat toisensa ja hahmo jumittuu
        if (!pohjassa.size) askellettu = false;
        for (const p of painettu) if (!pohjassa.has(p)) painettu.delete(p);
        painettu.add(k); if (!suunta(painettu)) { painettu.clear(); painettu.add(k); }
      }
      pohjassa.add(k); toisto = { k, t: hetki, n: toistuu ? 1 : 0, vali: 0, painettu: !toistuu };
      uusi = true; painoT = t; paata();
    },
    ylos(k) {
      if (toisto) toisto = toisto.k === k ? null : { k: toisto.k, t: nyt(), n: 0, vali: 0 };
      if (!pohjassa.delete(k)) return false;
      const t = nyt();
      // Kaikki irti: näistä painalluksista on jo lähtenyt askel, joten toinen näppäin ei tee enää omaa askeltaan. Poikkeus: viimeinen näppäin
      //   oli pohjassa yksin pidempään kuin yhtä aikaa irrotetut eroavat, eli se oli oma napautuksensa.
      if (!pohjassa.size && askellettu) { const oma = painettu.has(k) && t - irtoT > NAPPIERO; painettu.clear(); if (oma) painettu.add(k); }
      irtoT = t; paata(); return true;
    },
    muuNappain() { toisto = null; },   // käyttöjärjestelmä toistaa vain viimeksi painettua näppäintä
    nollaa() { nollaa(); paata(); },
    tarkista() { if (String(valittu()) !== viime) { uusi = true; paata(); } },   // kamera kääntyi tai tikun suunta vaihtui
    // Oman hahmon tilaviesti: paikka = ruutu, josta askel alkaa, kohde = ruutu, jossa hahmo palvelimella jo on (null = paikallaan).
    tila(paikka, kohde, liuku) {
      const t = nyt(), oli = S, q = kohde || paikka, liike = !!kohde && !liuku, x = Math.round(q.x), y = Math.round(q.y);
      if (liike && oli && oli.liike && oli.x === x && oli.y === y) return;   // sama askel uudestaan (viesti muusta kuin kierroksesta)
      if (!liuku && (liike || (oli && oli.liike))) {   // viesti tulee kierroksesta. Myöhässä tullut ei siirrä tahtia, etuajassa tullut siirtää
        const n = oli && oli.liike ? 1 : tahti === null ? 0 : Math.max(1, Math.round((t - tahti) / TAHTI)), arvio = tahti + n * TAHTI;
        tahti = tahti === null || !((oli && oli.liike) || Math.abs(t - arvio) < HEITTO) ? t : Math.min(t, arvio);
      }
      const valissa = !!P && !!P.ennen && liike && P.ennen.x === x && P.ennen.y === y;   // korvaus myöhästyi: ensin vanha askel, sitten P
      const oma = valissa || (!!P && liike && P.x === x && P.y === y), lyhenna = oma && !valissa ? P.pitka : null;
      const d = P ? tahti - P.eka : 0;   // ennakko, jonka pyyntö oikeasti sai
      if (oma) { if (!valissa && d > 0 && d < m.tarve) m.tarve = d; }
      else if (P && P.ajallaan && !liike && oli && oli.liike && P.koe && d < m.tarve) m.raja = Math.max(m.raja, d < m.tarve - 2 * HEITTO ? d : m.tarve - HEITTO);   // kokeiltu ennakko ei riittänyt: kokeilu päättyy, paitsi jos pyyntö lähti selaimen jumin takia selvästi aiottua myöhemmin
      else if (P && P.ajallaan && !liike && oli && oli.liike) {   // pyyntö myöhästyi: ennakkoa lisää loppukävelyksi
        m.lattia = Math.min(TAHTI, 2 * vara() - Math.min(vara(), d) + HEITTO);
        if (d >= m.tarve) { m.tarve = Math.min(TAHTI, d + HEITTO); m.raja = Math.max(m.raja, d); }   // ennen riittänyt ennakko ei enää riitä: yhteys hidastui
      }
      if (valissa) { P.ennen = null; P.jatko = true; uusi = true; } else if (liike || liuku) P = null;   // vieras askel: vanha pyyntö on laskettu väärästä ruudusta
      S = { x, y, z: q.z, liike, vieras: liike && (!oma || !!lyhenna), lyhenna, tahti: tahti === null ? t : tahti, viesti: t };
      if (liike) mittaaMyoha();
      paata(true);
    },
    pura() { kiinni = true; clearTimeout(ajastin); clearTimeout(luotain); nollaa(); },
    luvut: () => ({ S, P, vara: vara(), tarve: m.tarve, raja: m.raja, lattia: m.lattia, myoha: m.myoha, edellinen: m.edellinen, pohjassa: [...pohjassa] }),
  };
};
// Oman hahmon tilaviestit clientilta: RoomEngine.ts updateRoomObjectUserLocation (huone, olio, paikka, kohde, ..., 9. = liuku rullalla).
//   Palauttaa purkufunktion. Kääreitä voi olla monta; päällimmäisen alle jäänyt kääre vain välittää kutsun.
const kuunteleTilaa = (e, huone, omaIndeksi, tila) => {
  const alku = e.updateRoomObjectUserLocation; if (typeof alku !== 'function') return () => {};
  const omaOminaisuus = Object.prototype.hasOwnProperty.call(e, 'updateRoomObjectUserLocation'); let kiinni = false;
  const kaare = function (h, id, paikka, kohde, ...muut) {
    const r = alku.call(this, h, id, paikka, kohde, ...muut);
    if (!kiinni && r && Number(h) === huone && (paikka || kohde) && id === omaIndeksi()) { try { tila(paikka, kohde, !!muut[5]); } catch (x) { console.error('kävely', x); } }
    return r;
  };
  e.updateRoomObjectUserLocation = kaare;
  return () => { kiinni = true; if (e.updateRoomObjectUserLocation === kaare) { if (omaOminaisuus) e.updateRoomObjectUserLocation = alku; else delete e.updateRoomObjectUserLocation; } };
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
  const ulos = []; if (!Number.isFinite(pohja)) return ulos;
  for (const p of alin.values()) {
    if (!Number.isFinite(p.z)) continue;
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

// Laatikoista koottu 3D-malli kalusteelle, jonka hotellin kuvat eivät riitä (uusi malli = uusi rivi MALLIT-tauluun).
//   Osa: [u0, u1, v0, v1, h0, h1, väri]; u = leveys ja v = pituus ruutuina kalusteen alakulmasta (v = 0 päädyssä, jossa tyyny), h = korkeus
//   kalusteen pohjasta. korkeus = makuupinta. Värien nimet luetaan kalusteen omasta kuvasta (3d-nakyma mallivarit).
const MALLIT = {
  // sänky 1x3, mitat hotellin 2D-kuvan pikseleistä (119x85, ruutu 64 px, korkeusyksikkö 32 px, 22.12.)
  bed_budget_one: { korkeus: 0.87, osat: [
    ...[[0, 0.22], [0.83, 0.22], [0, 2.63], [0.83, 2.63]].map(([u, v]) => [u, u + 0.17, v, v + 0.17, 0, 0.33, 'valkoinen']),   // jalat
    [0, 1, 0.22, 2.8, 0.33, 0.56, 'valkoinen'],          // runko
    [0.04, 0.96, 0.26, 0.81, 0.56, 0.84, 'valkoinen'],   // patja päädyssä
    [0.04, 0.96, 0.81, 1.16, 0.56, 0.87, 'valkoinen'],   // raita
    [0.04, 0.96, 1.16, 2.75, 0.56, 0.87, 'peitto'],
    [0.1, 0.9, 0.3, 0.79, 0.84, 1, 'peitto'],            // tyyny (hotellin kuvassa peiton värinen)
    [0.2, 0.8, 0.36, 0.73, 1, 1.07, 'peitto'],
  ] },
};
const malli = nimi => MALLIT[String(nimi || '').split('*')[0]] || null;
// Mallin osat maailman laatikoiksi { a: [x, y ylös, z], b, vari }. r = kaluste (x, y, z, d asteina, sx ja sy huoneen suunnassa).
//   d 0: tyyny pienen y:n päässä, 90: pienen x:n, 180: suuren y:n, 270: suuren x:n.
const mallinLaatikot = (m, r) => m.osat.map(([u0, u1, v0, v1, h0, h1, vari]) => {
  const s = (Math.round(r.d / 90) % 4 + 4) % 4;
  const [x0, x1] = s === 0 ? [u0, u1] : s === 1 ? [v0, v1] : s === 2 ? [r.sx - u1, r.sx - u0] : [r.sx - v1, r.sx - v0];
  const [y0, y1] = s === 0 ? [v0, v1] : s === 1 ? [u0, u1] : s === 2 ? [r.sy - v1, r.sy - v0] : [r.sy - u1, r.sy - u0];
  return { a: [r.x + x0, r.z + h0, r.y + y0], b: [r.x + x1, r.z + h1, r.y + y1], vari };
});

const api = { malli, mallinLaatikot, maailmaan, ilmansuunta, kuvanSuunta, sade, klikRuutu, askelSuunta, askelRuutu, kavelija, kuunteleTilaa, kameranKierto, esineenKierto, valitseKuva, tahkoMuunnos, kuutionTahkot, pakkaaja, muutokset, taytot, laji, NOUSU };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
return api;
