// Huone 1381 (pysähdyspelin kopiohuone, uusi lounge): huonekohtaiset luvut 1369-skripteille.
// Ladataan ENNEN muita 1369-skriptejä. Jos kenttä puuttuu, 1369-skripti käyttää omaa oletustaan.
// Pelipalvelimen vastaavat arvot ovat palvelimen omassa asetustiedostossa. Loungen sisustus ei kuulu tänne.
window.squidAsetukset = Object.assign(window.squidAsetukset || {}, {
  1381: {
    huone: 1381,
    palvelimet: [
      'wss://49-12-45-218.sslip.io/squid/1381/ws',
      'wss://static.218.45.12.49.clients.your-server.de/squid/1381/ws',
    ],
    ovi: [],                                   // maalista kävellään suoraan käytävään
    ampujaAlueet: [[0, 0, 37, 1], [0, 0, 1, 58]],
    loungeAlueet: [
      [36, 5, 13, 3],                          // maalista itään
      [46, 0, 3, 25],                          // käytävä loungeen
      [37, 0, 9, 1],                           // portaat muurille
      [44, 25, 16, 20],                        // lounge
    ],
    pukukopit: [
      { x: 47, y: 0 },                         // vartijan asu ja sniperin paikka
      { x: 50, y: 25, verkkarit: true },       // omat vaatteet <-> verkkarit
    ],
    paluu: { xMin: 46, xMax: 48, yMin: 43, yMax: 44 },
    salasanaTarkiste: 3191759616,              // loungen salasanan tarkiste, sana on palvelimen asetuksissa
    nukkeId: 1035642,
    klikit: { kiinni: 928258, auki: 629662, lahto: 629663, lounge: 629846, porttiAuki: 1040977, porttiKiinni: 1040978 },  // huoneskriptin klikkaussäännöt ilman chattia: kävelylukko, siirrot, portti
    kelloId: 1035641,
    sniperit: [1035629, 1035630, 1035631, 1035632, 1035633, 1035634, 1035635, 1035636, 1035637, 1035638],
    tvId: 1035640,
    possuId: 1035643,
    koppiKoroste: { x: 47, y: 0, h: 3 },
    asuKoroste: { x: 50, y: 25, h: 3 },
    vihjeAlue: [[36, 5, 13, 3], [46, 0, 3, 5]], // vartijan kopin ohje alkaa heti, kun maalista astuu käytävälle (omistaja 1.1.2027 19:17)
    sali: [[44, 25, 16, 20]],                  // lounge ilman käytävää: täällä näkyy asukopin ohje
    tekstit: {
      maali: 'Pääsit maaliin. Odota kierroksen loppua tai kävele loungeen.',
      vartijanKoppi: 'Haluatko ampujaksi? Käy kopissa, saat vartijan asun. Portaat vievät ampumapaikalle.',
      asukoppi: 'Omat vaatteet takaisin? Käy kopissa. Uusi käynti vaihtaa verkkarit.',
      eiLiikkunut: 'Ei liikkunut',
      nukkeKatsoo: 'Nukke katsoo',
      ohjeAmpuja: 'Käytävän pukukoppi antaa vartijan asun. Kävele portaat ylös muurille.',
      ohjeAmpujaEn: 'The booth in the hallway gives the guard outfit. Walk up the stairs to the wall.',
    },
    englanniksi: {
      'Ei liikkunut': 'Did not move',
      'Nukke katsoo': 'Doll is watching',
      'Pääsit maaliin. Odota kierroksen loppua tai kävele loungeen.': 'You made it! Wait for the round to end or walk to the lounge.',
      'Haluatko ampujaksi? Käy kopissa, saat vartijan asun. Portaat vievät ampumapaikalle.': 'Want to be a sniper? Step into the booth for the guard outfit. The stairs lead to the shooting spot.',
      'Omat vaatteet takaisin? Käy kopissa. Uusi käynti vaihtaa verkkarit.': 'Want your own clothes back? Step into the booth. Step in again for the tracksuit.',
    },
    // Kopin edestä portaat ylös. Loungesta päin nuolia ei ole: sieltä ei saa ampujan asua (omistaja 1.1.2027 19:17).
    nuoliReitti: Array.from({ length: 16 }, (_, i) => [46 - i, 0]),
  },
});
// Huoneen päälle piirretyt merkit sijoitetaan heti pelin oman piirron jälkeen samassa kuvaruudussa (omistaja 1.1.2027 09:48:
// "hommat hajoo kun zoomaa"). Omassa requestAnimationFramessa laskettu paikka oli zoomatessa ruudun myöhässä.
const sijoittajat = new Set();
let kangas = null, oma = null;
const irrota = () => {
  if (kangas && kangas.render === oma) delete kangas.render; // peruu oman kääreen, luokan render jää
  kangas = oma = null;
};
const kaari = (uusi) => {
  if (!uusi || uusi === kangas || typeof uusi.render !== 'function') return;
  irrota();
  const alkup = uusi.render;
  kangas = uusi;
  oma = uusi.render = function (...a) {
    const tulos = alkup.apply(this, a);
    if (kangas === uusi) for (const f of sijoittajat) { try { f(); } catch (err) {} }
    return tulos;
  };
};
window.squidPiirronJalkeen = {
  kaari,                                       // kutsutaan joka ruudulla: kangas vaihtuu huoneeseen palatessa
  lisaa: (f) => { sijoittajat.add(f); return () => sijoittajat.delete(f); },
};
return () => { irrota(); sijoittajat.clear(); delete window.squidPiirronJalkeen; };
