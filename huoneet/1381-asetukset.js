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
    nukkeId: 1035642,
    kelloId: 1035641,
    sniperit: [1035629, 1035630, 1035631, 1035632, 1035633, 1035634, 1035635, 1035636, 1035637, 1035638],
    tvId: 1035640,
    possuId: 1035643,
    koppiKoroste: { x: 47, y: 0, h: 3 },
    asuKoroste: { x: 50, y: 25, h: 3 },
    vihjeAlue: [[42, 5, 7, 3], [46, 0, 3, 5]], // vartijan kopin ohje alkaa käytävän kulman edestä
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
    nuoliReitti: Array.from({ length: 15 }, (_, i) => [45 - i, 0]),
  },
});
return () => {};
