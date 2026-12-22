// Jaetut zombit (pohja: huoneet/684-zombit.js, wired-hybridi: huoneet/682.js).
// kp 30.10. 15:58-16:10: zombit yhteisiä kaikille huoneessa olijoille, jahtaavat ketä tahansa pelaajaa (hitainta; ei botteja eikä
//   Herra-Robottia 245). Ei kiinteitä spawneja: zombi syntyy kävelykelpoiselle lattiaruudulle mahdollisimman kauas kaikista pelaajista
//   (BFS-reittietäisyys, ei linnuntie), deterministisesti siemenestä + tikistä, ei ovelle eikä alle ASETUS.oviEtaisyys ruudun päähän
//   ovesta. Kiinni saanut zombi jää paikalleen syömään/seisomaan uhrin viereen koko kuolemamakuun (ASETUS.kuolemaMakuu, 1500 ms)
//   ajaksi (ei liiku eikä nappaa muita) ja syntyy vasta makuun päätyttyä uudelleen kauas (kp 30.10. 19:54).
// kp 30.10. 16:58-17:02, 17:30-17:31 & 17:36-17:41:
//   1) Zombikohtainen näköetäisyys + vaihtuva hystereesi: jokaiselle zombille arvotaan syntyessä (ja uudelleensyntyessä) oma
//      huomaamisetäisyys väliltä ASETUS.huomaaVali (5..9 ruutua) ja oma luovutusväli väliltä ASETUS.luovutusVali (3..5 ruutua);
//      luopumisraja = oma huomaa + oma luovutusväli. Näköpiirissä olevista valitaan "hitain" (pienin liike ikkunassa, tasapelissä pienin id).
//   2) Liikkeellelähdön reaktioviive: kun zombi huomaa pelaajan, se odottaa oman reaktioviiveensä (ASETUS.reaktioVali 0..3 s per
//      huomaaminen) paikallaan ('std') kääntyneenä kohti pelaajaa ennen jahtiin lähtöä. Jos pelaaja poistuu näköpiiristä odotuksen aikana, odotus peruuntuu.
//   3) Ilman kohdetta zombi vaeltaa pysähtyillen: kulkee muutaman ruudun pätkiä (ASETUS.vaellusAskeleet 2..4, asento 'mv'),
//      seisoo 2..5 s paikallaan (ASETUS.vaellusTauko, asento 'std'), ja jatkaa uuteen satunnaiseen suuntaan (deterministinen PRNG).
//   4) Kiinnijäännin kertyvä kontaktilaskuri (per zombi + pelaaja): samassa ruudussa +1/s (+tikki ms), viereisessä ruudussa +0.5/s,
//      ja ilman kontaktia laskuri hiipuu hitaasti (-0.25/s) eikä nollaudu heti. Kiinnijäänti kun laskuri >= arvottu raja (3..6 s). Usean zombin laskurit kasvavat erikseen.
//   5) Kiinni jääneestä pelaajasta syntyy SAMAAN ruutuun "muuttunut" zombi vasta kuolemamakuun (ASETUS.kuolemaMakuu, 1500 ms) päätyttyä
//      (kun uhri on teleportattu pois): pelaajan oma figuuri zombifioituna (Left 4 Kuplan zZombify-muunnoksella), sekä pysyvä pelaajakohtainen
//      verilammikko (SAILO.lammikot: viimeisin per pelaaja, näkyy kaikille, korvautuu saman pelaajan uudella kuolemalla ja katoaa vain kun pelaaja
//      poistuu huoneesta). Kiinni jäänyt pelaaja EI näe omaa muuttunutta versiotaan, eikä muuttunut jahtaa tai ota kontaktia lähdepelaajaansa.
//      Muuttunut elää vähintään ASETUS.muuttunutMin (120000 ms, säilyy epookin yli) ja despawnaa sen jälkeen heti kun sen ruutu on kokonaan pimeässä.
//      Yksi muuttunut per pelaaja, korkeintaan ASETUS.muuttuneitaMax (4) kerrallaan.
//   6) Nopeuden vaihtelu: jokaiselle zombille arvotaan syntyessä (ja uudelleensyntyessä) oma perusnopeus väliltä ASETUS.askelVali
//      (800..1400 ms/ruutu), ja saman zombin askelväli vaihtelee dynaamisesti joka askeleella (±20 % aaltoilu + satunnaiset lyhyet
//      kiihdytykset/hidastukset). Simulaatio pyörii lyhyellä perustikillä (ASETUS.tikki = 250 ms) ja piirto interpoloidaan zombin omasta askelajasta.
//   7) Ääniveto ja tutkiminen: julkiset viestit ja huudot kuuluvat kuuloetäisyydellä (ASETUS.kuuloVali 12..20 ruutua, huuto x1.5).
//      Yksittäinen ääni painottaa vaellusta ääntä kohti; kun äänen paino >= ASETUS.tutkiRaja (1.8, ~2 viestiä tai huuto), vaeltava
//      zombi katkaisee vaellustauon ja tutkii suoraan BFS-reittiä äänen lähtöruutuun ilman taukoja kunnes on <= 2 ruudun päässä.
// Konsolissa: zombit.loki · zombit.zombit · zombit.muuttuneet · zombit.kohde · zombit.ovi · zombit.safe(true|false) · zombit.asetus · zombit.kuva()
const ASETUS = {
  maara: 3,            // tavallisten zombien määrä (päivittyy pelaajamäärän mukaan: maaraPohja + kohteet, min maaraMin, max maaraMax)
  maaraPohja: 2,       // kp 19:27: pohjamäärä, johon lisätään kohteeksi kelpaavien pelaajien määrä
  maaraMin: 3,         // kp 19:27: tavallisten zombien vähimmäismäärä
  maaraMax: 8,         // kp 19:27: tavallisten zombien enimmäismäärä
  tikki: 250,          // ms; simulaation perustikki (zombin oma askelväli 800..1400 ms ±vaihtelu)
  askelVali: [800, 1400], // ms per ruutu: jokaiselle zombille arvotaan syntyessä ja uudelleensyntyessä oma perusnopeus tältä väliltä
  nopeusVaihtelu: 0.2, // saman zombin nopeuden jatkuva aaltoilu (±20 %) + satunnaiset lyhyet kiihdytykset/hidastukset
  epookki: 1800000,    // ms (30 min); uusi aalto ilman näkyviä hyppyjä (valaistu zombi synkataan vasta pimeässä)
  ikkuna: 10000,       // ms; "hitain" mitataan tältä ajalta
  kohdeTapa: 'hitain', // kohdelogiikka ('hitain' = pienin kuljettu matka ikkunan aikana, tasapelissä pienin käyttäjä-id)
  huomaa: 7,           // ruutua (reittietäisyys): perustason huomaamisetäisyys
  meneta: 11,          // ruutua (reittietäisyys): perustason luopumisraja
  huomaaVali: [5, 9],  // ruutua: jokaiselle zombille arvotaan syntyessä oma huomaamisetäisyys tältä väliltä (5..9)
  luovutusVali: [3, 5], // ruutua: jokaiselle zombille arvotaan syntyessä oma hystereesiväli (3..5; meneta = huomaa + luovutus)
  reaktioVali: [0, 3], // sekuntia (tai ms jos >= 50): kun zombi huomaa pelaajan, se odottaa 0..3 s paikallaan ('std') kohti kääntyneenä ennen jahtia
  vaellusAskeleet: [2, 4], // ruutua: vaeltaessa zombi liikkuu 2..4 ruudun pätkiä ('mv') ennen pysähdystä
  vaellusTauko: [2, 5],    // sekuntia (tai ms jos >= 50): vaeltaessa zombi seisoo 2..5 s ('std') paikallaan pätkien välissä
  kontakti: 3,         // sekuntia (tai ms jos >= 50): oletuskontaktiraja (jos kontaktiMin/kontaktiMax asetetaan samaksi tai kontakti muutetaan)
  kontaktiMin: 0.8,    // kp 20:13 "pidentää se minimi" (oli 0.5; kp 19:46 "kiinni jää 0,5-1,5s", alun perin 3). sekuntia (tai ms jos >= 50): vähimmäiskontaktiraja ennen kiinnijääntiä
  kontaktiMax: 1.5,    // (oli 6) sekuntia (tai ms jos >= 50): enimmäiskontaktiraja (arvotaan deterministisesti 3..6 s per zombi+pelaaja)
  kontaktiSama: 1,     // kertymäkerroin samassa ruudussa (+1 per s eli +tikki ms per tikki)
  kontaktiViereinen: 0,   // kp 20:11 "käy": vain sama ruutu kerryttää (oli 0.5). kertymäkerroin viereisessä ruudussa (+0.5 per s eli +0.5*tikki ms per tikki)
  kontaktiHiipuma: 0.25,  // hiipumakerroin ilman kontaktia (-0.25 per s eli -0.25*tikki ms per tikki; ei nollaudu heti)
  muuttunutMin: 120000, // ms; kiinni jääneestä pelaajasta syntyneen muuttuneen zombin vähimmäiselinaika (2 min) ennen pimeässä despawnausta
  muuttuneitaMax: 4,   // enintään näin monta muuttunutta zombia samaan aikaan huoneessa (vanhin poistuu ensin)
  ilmanValoa: 1.8,     // ruutua: pelaajan perusvalosäde ilman käsiesinettä (jos window.pimeys.ilmanValoa ei ole saatavilla)
  lammikkoVarit: ['#8b0000', '#a30d0d', '#b01212', '#7a0a0a'], // vain punaisen sävyjä (kp 19:09)
  kuuloVali: [12, 20], // ruutua (reittietäisyys): zombikohtainen kuuloetäisyys huoneen julkisille chat-viesteille (huuto x1.5)
  aaniKesto: 30000,    // ms; kuinka kauan chat-ääni vetää vaeltelevia zombeja vinosti puoleensa (hiipuu ajan myötä)
  tutkiRaja: 1.8,      // äänen voimakkuusraja: tämän ylittävä ääni katkaisee vaellustauon heti ja laittaa zombin tutkimaan äänen lähtöruutua
  tutkiEtaisyys: 2,    // ruutua (BFS-reitti): zombi tutkii kunnes on <= N ruudun päässä äänen lähtöruudusta
  vaihtoEro: 3,        // ruutua (kp 19:15): kohde vaihtuu jos toinen pelaaja on vähintään näin paljon lähempänä kuin nykyinen kohde
  vaihtoTn: 0.5,       // todennäköisyys (50 %) vaihtaa selvästi lähempänä olevaan kohteeseen
  vaihtoVali: 3000,    // ms; kohteenvaihdon arvonnan minimiväli ettei arvo joka tikki
  aaniVaihtoTn: [0.6, 1.0], // [puhe, huuto] (kp 19:15; nostettu 23:25 "eivät seuraa ääntä tarpeeksi", oli [0.35, 0.6]): todennäköisyys vaihtaa kohteeksi äänen päästänyt pelaaja lähellä (BFS <= huomaa)
  aaniVaihtoMax: 1.0,  // ryhmän kertyneen äänipainon mukainen maksimitodennäköisyys (kp 23:25: oli 0.8, rajasi huudon)
  kuolemaOvi: { x: 29, y: 5 },   // zk684-teleportin kohde attic15_tele 425376 @29,5 (684-tila.md 16:29); muiden kuoleman tunnistus
  ovi: { x: null, y: null }, // täytetään huoneesta mitattuna; jos null, luetaan clientin huonemallista (vain spawn-etäisyyteen)
  eiSpawnia: [[20, 34, 28, 37]],   // alanurkan tasku (Mesa Escopeta 22,37), kp 30.10. 18:59
  eiZombeja: [[20, 33, 29, 37]],   // kp 19:00 "sen taakse ei saa mennä zombeja"; 21:04 osoitti Gothic-portin 446612 @24,33 -> portin rivi y=33 ja x=29 mukaan (kartta mitattu robolla 21:12)
  oviEtaisyys: 10,     // ruutua (reittietäisyys): ei ovelle eikä alle N ruudun päähän ovesta
  kaukana: 10,         // ruutua (reittietäisyys): vähimmäisetäisyys pelaajista syntyessä (jos mahdollista)
  hajonta: 3,          // ruutua: syntyruutu valitaan kauimpien ruutujen kärjestä (maxEtaisyys - hajonta .. maxEtaisyys)
  ansa: null,          // ei ansaa
  lattiaYli: 0.3,      // zombi kävelee ruudulla jonka pino on enintään näin paljon lattian yli
  kohteet: null,       // null = jahtaa ketä tahansa pelaajaa (ei SALLITUT-rajausta)
  eiKohteena: [245],   // Herra-Robotti (user id 245) ja botit eivät ole kohteita
  turvassa: [1, 282, 281, 245],  // käyttäjä-id:t joille :safe / :kuolematon on sallittu (kp 31.10. 14:58 'samalla whitelistilla :kuolematon komennon · toggleable': Res, kp, sona, robo)
  salasana: 'zk684',   // salainen sana jonka skripti sanoo kiinnijäädessä (wired: wf_trg_says_something -> wf_act_teleport_to)
  kuolemaMakuu: 1500,  // ms (kp 19:25); kiinnijäädessä uhrin hahmo makaa maassa ('lay') tämän ajan ennen zk684-teleporttia
  kuolemaLukko: 5000,  // ms; lukko ettei sama kiinnijäänti lähetä sanaa monta kertaa
  maaliSuojaMs: 6000,  // ms (kp 30.10. 22:16 "res kuoli kun se pääs läpi"); voittokuiskauksen jälkeen pelaaja on näin kauan immuuni zombeille
  siemen: 684,         // deterministisen satunnaislukugeneraattorin siemen
  // kp 30.10. 20:45-20:52 "ei zombit oo nyt shared jos ei oo synkas": johtaja + snapshot. Kanava: ensisijaisesti window.kuplaScripts (aihe z684.synk), varalla VPS-WebSocket (url). Ilman kanavaa paikallinen simulaatio.
  synkka: {
    kaytossa: true,
    url: 'wss://49-12-45-218.sslip.io/r/z684',   // VARAKANAVA: käytössä vain jos window.kuplaScripts puuttuu
    heiMs: 2000,         // EI-johtajan hei-väli (johtaja ei lähetä heitä: sen snapshot on sydämenlyönti)
    kelloMs: 50,         // synkka-ajastimen tikki (lähetysvälit tarkistetaan kuluneesta ajasta)
    snapMs: 350,         // johtajan snapshot-väli (kp 1.11. 19:36 'pitää korjata toi 400ms väli' · 'korjaa nyt tän järkeväks': 50 ms kellolla 350 = lähin väli rajan alla; laukaus, katse ja hp lähtevät johtajalta snapshotin mukana); palvelimen raja 3 lähetystä / 1000 ms / käyttäjä
    hidasMs: 500,        // kanavan 1004-virheen jälkeen snapshot-väli tämä...
    hidasKestoMs: 5000,  // ...näin kauaksi
    valmisMs: 3000,      // tulokas ei vaadi johtajuutta ennen kuin on kuunnellut näin kauan (ei flappia)
    hiljaisuusMs: 10000, // johtaja katoaa jos ei kuulu näin kauan -> seuraava pienin id / paikallinen simulaatio
    uudelleenMs: 5000,   // WebSocket-varakanavan uudelleenyritys
    eiJohtajaksi: [],    // id:t jotka eivät koskaan johda (kp 20:52: robo 245 kuten muut; alkuperäinen speksi: [245])
    siedotaMs: 4000,     // paikallisesti juuri syntynyt lammikko/muuttunut säilyy näin kauan vaikka snapshot ei sitä vielä sisällä
    maxTavuja: 7500,     // viestin enimmäispituus (kuplaScripts 8000 UTF-16-yksikköä, relay 8 kB); yli -> vanhimmat lammikot/muuttuneet pois
    maxLahetysS: 3,      // kuplaScripts: palvelimen raja 3 lähetystä / 1000 ms / käyttäjä (oma liukuva ikkuna)
  },
  figuuri: 'hd-11509-1461.hr-3714-45.ch-3530-1330.lg-11495-1408.sh-3720-82',   // varalla; oikea luetaan huoneen Zombie-botilta
  zombiAsut: [
    'hd-180-1.ch-210-66.lg-270-82.sh-290-80.hr-100-31',
    'hd-600-1.ch-630-62.lg-695-62.sh-725-62.hr-515-33',
    'hd-180-2.ch-215-64.lg-275-64.sh-300-64.hr-115-38',
    'hd-600-2.ch-635-73.lg-700-73.sh-730-73.hr-520-40',
    'hd-190-3.ch-220-89.lg-280-89.sh-305-89.hr-125-42',
    'hd-605-3.ch-640-92.lg-705-92.sh-735-92.hr-525-45',
    'hd-195-4.ch-225-70.lg-285-70.sh-310-70.hr-130-35',
    'hd-610-4.ch-645-80.lg-710-80.sh-740-80.hr-530-37'
  ],
  aariviivat: false,
};
Object.defineProperty(ASETUS, 'menetä', { get: () => ASETUS.meneta, set: v => { ASETUS.meneta = v; } });

// ---- Huonekohtaiset arvot (kp 31.10. 15:44-15:48: zombit myös huoneeseen 811 "Hallowen rata (6/6)", siellä ammuttavina).
//   ASETUS yllä = huoneen 684 arvot (ennallaan). HUONEET[huone] kirjoitetaan ASETUKSEN päälle käynnistyksessä; tuntematon huone = 684:n arvot
//   (sama käytös kuin ennen tätä taulua). synkka-avaimet yhdistetään ASETUS.synkka-olioon (muut synkka-arvot säilyvät).
//   - teleKuolema: toisen pelaajan kuolema tunnistetaan > 3 ruudun hypystä kuolemaOvelle (684: zk684-wired-teleportti). 811: ei wiredejä -> pois.
//   - muuttunutKuolemasta: kiinni jääneestä syntyy muuttunut zombi makuun jälkeen (684: uhri on teleportattu pois). 811: uhri jää paikalleen -> pois.
//   - salasana: wired-sana joka sanotaan kiinnijäädessä. 811: '' = ei sanota mitään (kuolema = makuu + run päättyy, ks. kuole()).
//   - ammuttava: WASD + hiiriammunta + tappolaskuri (Left 4 Kupla -valikoima, ks. AMMUNTA). Vain 811.
const HUONEET = {
  684: {
    kuolemaOvi: { x: 29, y: 5 }, eiSpawnia: [[20, 34, 28, 37]], eiZombeja: [[20, 33, 29, 37]],
    salasana: 'zk684', salaisetSanat: ['zk684', 'zl684', 'zc684', '73514k'], siemen: 684,
    teleKuolema: true, muuttunutKuolemasta: true, ammuttava: false, aariviivat: false,
    synkka: { aihe: 'z684.synk', url: 'wss://49-12-45-218.sslip.io/r/z684' },
  },
  811: {   // sona 31.10. 15:42-15:43: yksi pelaaja kerrallaan, 1 zombi = 1 piste, läpi 25 tapolla, WASD + hiiri. "älä lisää tänne wiredejä".
    kuolemaOvi: null, eiSpawnia: [], eiZombeja: [],   // AVOIN: kiellettyjä alueita ei ole mitattu 811:stä (aulan kopio)
    salasana: '', salaisetSanat: ['za811', 'zl811', 'zv811', 'zr811'], siemen: 811,
    // Pelin aloitus = script->wired-hybridi, SAMA mekanismi kuin 684:n zk684-kuolemateleportti (sanoSalainen + koukku + kuplaPiiloon, 682.js KAIVUKOODI):
    //   vuoroon tulevan pelaajan OMA client sanoo aloitusSanan tavallisena puheena; wired wf_trg_says_something [piilota 1, tarkka 1, vainOmistaja 0] "za811"
    //   + wf_act_teleport_to furni 454246 (Kaupungin päällystys @15,11) siirtää hänet (kp 16:41 "Tarvii script wired hybridin hahmon oikeaan siirtoon").
    aloitusSana: 'za811',
    // Vaihe 1c (sona 17:01-17:02 "kun pelaaja kuolee niin hän menee takaisin ylös" · "Siihen se teleportataan kun peli loppuu"): kun OMA vuoro päättyy
    //   (kuolema / :lopetapeli / mikä tahansa loppu), pelaajan oma client sanoo lopetusSanan kerran -> wired wf_trg_says_something "zl811"
    //   + wf_act_teleport_to furni 511793 (Matto habbox_couture_grand_tapis @2,2 z 7.2). Sama piilotus kuin za811.
    huomaaVali: [10, 16], luovutusVali: [14, 22], reaktioVali: [0, 1],   // kp 18:43 "pitää targettaa enemmän pelaajaa" (684: 5..9, 3..5, 0..3)
    veriKalusteet: true, kiinnijaanti: 'hp',   // kp 18:32 "Vaihdetaan hp tilaan", health packit myöhemmin
    lopetusSana: 'zl811',
    // kp 20:26 "rakennetaan siihen onnittelu wired": kun vuoron pelaajan tapot ensimmäisen kerran ajossa >= tappoRaja, pelaajan OMA client sanoo voittoSanan
    //   (sama mekanismi kuin aloitusSana za811: sanoSalainen + piiloSanat + salaisetSanat) -> wired (kp rakentaa huoneeseen) onnittelee. Peli jatkuu. Tyhjä = ei sanota (684).
    voittoSana: 'zv811',
    hammennysMs: [2000, 6000],
    teleKuolema: false, muuttunutKuolemasta: false, ammuttava: true, aariviivat: true,
    maaraPohja: 4, maaraMin: 5, maaraMax: 8,   // OMA VALINTA (säädettävä): yksinpelaajalle 5 zombia kerrallaan (684:n kaavalla 3)
    tappoRaja: 100,   // kp 19:59 läpi 100 tapolla, keruu jatkuu sen jälkeen
    askelVali: [667, 1167],   // vaihe 1c, kp 17:14 "lisätään kans zombien base nopeutta vähän": +20 % nopeus (ms/ruutu / 1.2), oli ASETUS.askelVali [800, 1400]. Vain 811.
    // Vaihe 1c, kp 17:07-17:08 "zombien pitäs varmaa kulkee oletuksena kohti safehousee ja hyökätä siihen · nyt ne jää harhailee tonne tien alkuun ·
    //   kunnes targettaa pelaajaa" + 17:09 "se safehouse targettaus ei saa overridee ettei target pelaajaa": KOHTEETON zombi kävelee (ilman vaellustaukoja)
    //   lähimpään safe housen hyökkäysruutuun ja iskee seinää. Pelaajan valinta (valitseKohde: näkö / reaktio / ääni-vaihto / aggro) ajetaan ENNEN
    //   (askel -> vaella vain kun kohdetta ei ole) ja äänen tutkinta (tutkiRaja) menee myös edelle -> safe house on vain oletustavoite.
    //   SAFE HOUSE = nyc_c23_buildingblue -rakennus korokkeella x 1..20, y 1..9 (korkeus 7; jono, sohvat, sängyt, teleportti ylös). Julkisivu
    //   y 10 (x 1..19 dir 0) ja oikea seinä x 21 (y 1..9 dir 90), portaat nyc_c23_steps 15,11 (811-kopio.json). PÄÄTELTY, ei osoitettu: kp ei
    //   osoittanut safe housea -> hyökkäysruudut = maantason ruudut seinän edessä: y 11 (x 2..20, isku pohjoiseen) ja x 22 (y 1..9, isku länteen).
    //   Ruutu kelpaa vain jos moottorin kävelyruudukko hyväksyy sen; jos yksikään ei kelpaa, zombi vaeltaa kuten ennen.
    //   HP-koukku: auktoriteetti vähentää AM.safe.hp (vahinko per isku, iskuMs per zombi), snapshot 'sh' vie muille, nollautuu vuoron alussa.
    //   VAIHE 2 (EI tehty): seinän välkyntä, safe housen HP-palkki näytölle, peli päättyy kun HP 0 (nyt vain loki + window.__zombi811.safeHouse).
    kuljettavatKalusteet: ['cpunk_c15_road', 'val13_grass'],
    osittainLapi: { tyypit: ['army_c15_wiredividr'], osuus: 1 / 3 },   // kp 31.10. 22:48 turva-aita: noin joka kolmas luoti menee läpi, satunnaisesti
    eiPeitaStatet: { nyc_c23_dividercorner: [0] },   // kp 1.11. 00:32 poikkeus: kulma-aidan tämä state pysäyttää luodit, muut statet menevät läpi
    eiPeita: ['urban_lamp', 'army_c15_medictent', 'nyc_c23_divider', 'nyc_c23_dividercorner', 'wildwest_bench'],   // kp 2.11. 00:33 ulkopenkki läpiammuttavaksi. kp 31.10. 22:46 lääkintäteltta ei saa estää ampumista, 22:47 kaupunkiaidat läpiammuttaviksi
    safeHouse: { hp: 250, vahinko: 1, iskuMs: 1000, etaisyys: 0, rakennus: 'nyc_c23_buildingblue', valahdysMs: 300,
      ruudut: [[15, 11, 0, -1], [14, 11, 0, -1], [16, 11, 0, -1], [13, 11, 0, -1], [17, 11, 0, -1], [12, 11, 0, -1], [18, 11, 0, -1], [11, 11, 0, -1], [19, 11, 0, -1],
        [10, 11, 0, -1], [20, 11, 0, -1], [9, 11, 0, -1], [8, 11, 0, -1], [7, 11, 0, -1], [6, 11, 0, -1], [5, 11, 0, -1], [4, 11, 0, -1], [3, 11, 0, -1], [2, 11, 0, -1],
        [22, 9, -1, 0], [22, 8, -1, 0], [22, 7, -1, 0], [22, 6, -1, 0], [22, 5, -1, 0], [22, 4, -1, 0], [22, 3, -1, 0], [22, 2, -1, 0], [22, 1, -1, 0]] },
    // kp 16:03 "ei keksitä uudelleen niitä kun ne toimi jo hyvin": aallot ja syntypaikat Left 4 Kuplasta sellaisinaan (shooter-1.15.2.user.js:177-179
    //   zAloitus 6, zKasvu 3, zTaukoMs 6000; :1530-1546 zSynnyta/zAloitaAalto; :1507 zSyntyRuutu: valitut ruudut kiertäen, muuten oviruutu, muuten reunat).
    //   katto = samanaikaisten yläraja (L4K zKatto on johdettu SEN kanavan kaistasta; tässä maaraMax, koska snapshot kantaa kaikki zombit).
    aallot: { aloitus: 22, kasvu: 12, maarat: [22, 33, 45], taukoMs: 6000, alkuMs: 1500, katto: 60, syntyRuudut: [],   // kp 18:55, 19:59 "lisää heti ekaan aaltoon": oli 6, 3, 8
      // kp 16:28 "zombeja pitää spawnata myös oikeesta portittomasta päästä": puolet kiertävät synty synnyltä (ovi, oikea pää, ovi, ...).
      //   Oikea pää = tie cpunk_c15_road (811-kopio.json: esineet x 38/40, y 13..17, z 0) sarakkeessa x 41; ensimmäinen kävelykelpoinen kelpaa.
      //   Ei-kävelykelpoinen puoli (esim. ovi korokkeella) ohitetaan ja käytetään seuraavaa.
      puolet: ['ovi', [[41, 15], [41, 14], [41, 16], [41, 13], [41, 17], [40, 15], [40, 14], [40, 16]]] },
    // Vuoro: yksi pelaaja kerrallaan (sona 16:25-16:29, kp 16:25 "Ase pitää olla käytössä vaan pelaajalle", kp 16:43 ":aloitapeli"). Johtaja päättää
    //   vuoron ja synkkaa sen snapshotissa (vu); vain vuoron pelaaja on zombien kohde ja vain hänellä on ase. Ks. AMMUNTA / VUORO.
    vuoro: {
      jono: { x: 15, y: 3, furni: 462161 },   // queue_tile1 462161 = jonon etupää (rivi x 7..15, y 3, dir 90 -> rullaa kohti 15,3; 16,3:ssa army_c15_light)
      alku: { x: 15, y: 11, furni: 454246 },  // aloitusruutu, wiredin teleport-kohde
      jonostaAloitus: true,   // johtaja aloittaa vuoron jonon etupäässä seisovalle (false = vain :aloitapeli)
      laskentaMs: 5000,       // "Peli alkaa" 5 -> 1 (sona 16:28-16:29)
      siirtoMs: 2000,         // sona 16:59 "Ensin siirto ja sitten PELI ALKAA 5-1": aloitusSana + teleport ennen laskentaa
      lepoMs: 4000,           // edellisen pelin loputtua näin kauan ennen seuraavaa (tulos näkyy)
      poissaMs: 4000,         // vuoron pelaaja poissa huoneesta näin kauan -> vuoro päättyy
      kavelyVaraMs: null,     // kohde 6 (kp 18:10 "ihan tyhmä toi et on toi autowalk"): varakävely POIS (oli 3000; arvo palauttaa sen). Jos aloitusSanan jälkeen näin kauan ei olla aloitusruudussa: OMA kävely sinne (sendWalkUpdate, kuin lattiaklikkaus). null = pois
      kasky: [1, 282, 281, 245],   // :aloitapeli / :lopetapeli sallittu (sama lista kuin :kuolematon). null = kaikille
      loppu: { x: 2, y: 2, furni: 511793 },   // sona 17:02: Matto 511793 @2,2 z 7.2 = lopetusSanan wired-teleportin kohde (jo siellä -> ei sanota)
      kamera: true,           // kp 17:01-17:02: L4K:n kameralukko (oma hahmo ruudun keskelle) vuoron pelaajalle koko vuoron ajan. Alt+K vaihtaa. false = pois
      // kp 22:48-22:49 "tee se var 5 ei pääse radalle juttu" · "rollerilla script kattoo onko var 5" · "jos ei nii secret chat message triggeröi tele wired" · "takas matolle mihin menee pelin jälkee":
      //   kun OMA pelaaja astuu jonorullariville (jonoRivi) ja hänen ratoja_tehty (rataMuuttuja, 7012-luku kuten 682.js) < rataRaja, oma client sanoo piilosanan eiPaaseSana kerran per astuminen
      //   (wired says [1,1,0] teleporttaa matolle + show_message). rataMuuttuja null = ominaisuus pois (huoneessa ei ole viite-boksia). Lukema puuttuu = kysytään uudelleen, koodia EI lähetetä.
      rataMuuttuja: null, rataRaja: 5, jonoRivi: { x1: 7, x2: 15, y: 3 }, eiPaaseSana: 'zr811',
    },
    // kp 22:49-22:50 "semsi sai uudellee radan läpipääsy onnittelun · vaik oli päässy jo läpi · vaa kerta riittää": voittoSana kerran per pelaaja IKINÄ.
    //   Pysyvä lähde = VPS-tulostaulu (tulosUrl, rivit { id, lapi }; 811.js POSTaa sinne kun run päättyy) + tämän selaimen localStorage (omat sanotut + 811.js:n h811.t3.<huone>).
    tulosUrl: 'https://49-12-45-218.sslip.io/hiscore/811',
    // url null: VPS-varakanavan polku /r/z684 on 684:n; 811:lle ei arvata polkua. Ilman kuplaScriptsiä 811 = paikallinen simulaatio.
    synkka: { aihe: 'z811.synk', url: null },
    eiKohteena: [],   // vuoro rajaa kohteet vuoron pelaajaan (ASETUS.kohteet); robo 245 voi olla testipelaaja :aloitapeli-komennolla
    // kp "tarvitaan ne health kit random spawnit tänne": ensiapukitit pelin aikana (vuoron vaihe 1). Arvot sellaisenaan shooter-1.15.2.user.js:153-154
    //   (ASETUS_OLETUS kitValiMs 20000, kitMax 2, kitIkaMs 60000, kitHp 50); logiikka :930-955 (spawn/poiminta), piirto :1876-1902. Vaatii kiinnijaanti 'hp'.
    //   Puuttuva kitit = ei ensiapuja (684: null, ASETUS.kitit alempana).
    kitit: { valiMs: 40000, max: 2, ikaMs: 60000, hp: 50 },
    // kp 20:31 "täs on vähän liian vaikee ottaa dmg" (+ "joo": liian harvoin): purema tulee kun kontaktilaskuri (sama ruutu, kontaktiSama) ylittää arvotun rajan; raja lyhenee 1.5-kertaisesti
    //   (base 0.8..1.5 s -> 0.53..1.0 s, 811/817). 684 käyttää base-arvoja. Purema 15 (ASETUS.hp.purema) ja HP 100 ennallaan; viereinen ruutu ei kerrytä (kontaktiViereinen 0, kp 20:11) ennallaan.
    kontaktiMin: 0.53, kontaktiMax: 1.0,
    // kp 20:24 "nää komennot ei saa toimii kaikille": :aloitapeli / :aloita peli / :pelialoitus / :lopetapeli / :resetpeli vain näille (282 kurkkupomo, 281 arkkiherttuatar sona, 245 Herra-Robotti).
    //   Sama lista rajaa lähettäjän (oma client ei lähetä) ja vastaanottajan (johtaja hylkää t:'vuoro'-pyynnön muulta id:ltä). Korvaa vuoro.kasky:n (jossa oli myös id 1). Puuttuva = vuoro.kasky.
    komennotSaa: [282, 281, 245],
    tormays: true,   // kp 1.11. 16:35 kokeilu, 'pitää olla valmis rollback'
    poistaAseet: ['jousi'],   // kp 20:17 "poistetaan bow yksinkertaistamisen vuoksi": 811/817:n asevalikoima = pistooli + miekka (684: ei ammuntaa, ASETUS.aseet ennallaan)
  },
  1167: {   // kp 22.12.2026 03:32-03:39: Minecraft-huone, päivä/yö, zombit yöllä, miekka arkusta. Logiikka huoneet/1167.js:ssä (window.zombiLaajennus[1167]).
    vaiheet: true, kuolemaOvi: null, eiSpawnia: [], eiZombeja: [], salasana: '', salaisetSanat: [], voittoSana: '', siemen: 1167,
    teleKuolema: false, muuttunutKuolemasta: false, ammuttava: true, aariviivat: false,
    huomaaVali: [35, 35],   // Minecraft Wiki Zombie: "pursue the player on sight from 35 blocks away"
    kuoliTeksti: 'YOU DIED',
    zombiAsut: ['hd-180-1362.ch-210-81.lg-270-82.sh-290-64.hr-100-45'],   // Steve-zombi: vihreä iho, sinivihreä paita, siniset housut
    synkka: { aihe: 'z1167.synk', url: 'wss://49-12-45-218.sslip.io/r/z1167' },   // varakanava jos window.kuplaScripts puuttuu (sama VPS-välitys kuin 684:llä)
    nousuMs: 1000,   // zombi nousee maasta tämän ajan eikä liiku (zombit-jaettu alkuTaukoMs = 1000)
  },
};
// Huone 817 "Rata 6 B" = 811 levennettynä (kp 31.10. 16:10-17:31 "valmistele siirto 817:ään eli samat scriptit toimimaan siellä"): sama peli, kaikki ruudut x+12, y+12
//   (nitro/data/huoneet/811-levea-kopio.json), furni-id:t 817:n omat (mitattu 17:32 vertaa-811-817.js). Wiredit samoilla sanoilla za811/zl811: wired on huonekohtainen.
//   Portit + tie vasemmalle (kp 16:10) EI tässä vielä: tämä on pelkkä siirto.
HUONEET[817] = (() => { const DX = 12, DY = 12, h = JSON.parse(JSON.stringify(HUONEET[811]));
  h.siemen = 817; h.synkka = { aihe: 'z817.synk', url: null };
  h.safeHouse.ruudut = h.safeHouse.ruudut.map(([x, y, ax, ay]) => [x + DX, y + DY, ax, ay]);
  h.aallot.puolet = [[[53, 25], [53, 26], [53, 27], [53, 28], [53, 29], [53, 30]], [[1, 25], [1, 26], [1, 27], [1, 28], [1, 29], [1, 30]]];   // kp 1.11. 16:29 'spawnaa seinän takaa', 16:33 'molemmissa päissä': ovi pois, synty koko tien leveydeltä kummassakin päässä
  { const [oik, vas] = h.aallot.puolet; h.aallot.puoletEka = [oik, oik, oik, vas]; }   // kp 19:54 ekassa aallossa enemmän oikealta
  const v = h.vuoro, siirra = (q, furni) => { q.x += DX; q.y += DY; q.furni = furni; };
  siirra(v.jono, 513063); siirra(v.alku, 512772); siirra(v.loppu, 513207);
  h.tulosUrl = 'https://49-12-45-218.sslip.io/hiscore/817'; v.jonoRivi = { x1: v.jonoRivi.x1 + DX, x2: v.jonoRivi.x2 + DX, y: v.jonoRivi.y + DY };
  // Kohde 5 (kp 18:04, 18:12): aitamekaniikka 817. Palakohtainen HP (50), isku kuten safe house.
  //   Kun pala tuhoutuu: piilotetaan paikallisesti, ruudukko aukeaa, kaikki zombit kulkevat aukosta.
  h.aidat = {
    hp: 20, vahinko: 1, iskuMs: 1000, valahdysMs: 300,
    // kp 18:51-18:52 "targettaa vääriä esteitä" + osoitti Portti 513142: vain portit ovat kohteita.
    palat: [
      { id: 513142, x: 13, y: 28, hp: 20 },
      { id: 513140, x: 13, y: 29, hp: 20 },
      { id: 513141, x: 13, y: 30, hp: 20 },
    ],
    hyokkaysRuudut: [
      [12, 28, 1, 0],
      [12, 29, 1, 0],
      [12, 30, 1, 0],
    ]
  };
  return h; })();
ASETUS.aallot = null;   // 684: ei aaltoja (zombimäärä laskeMaara(P), tapettu syntyy uudelleen). 811: HUONEET[811].aallot
ASETUS.ammuttava = false; ASETUS.teleKuolema = true; ASETUS.muuttunutKuolemasta = true; ASETUS.salaisetSanat = []; ASETUS.tappoRaja = 25;
ASETUS.aloitusSana = ''; ASETUS.lopetusSana = ''; ASETUS.vuoro = null; ASETUS.safeHouse = null; ASETUS.aidat = null; ASETUS.hammennysMs = null;   // 684: ei safe housea (811: HUONEET[811].safeHouse)   // 684: ei vuoroja eikä aloitussanaa (811: HUONEET[811])
ASETUS.synkka.aihe = 'z684.synk';
ASETUS.voittoSana = '';   // 684: ei voittosanaa (811/817: HUONEET[huone].voittoSana)
ASETUS.vaiheet = false; ASETUS.kuoliTeksti = 'KUOLIT';   // 1167: vuorokauden vaiheet (HUONEET[1167])
ASETUS.tulosUrl = '';   // 684: ei tulostaulupalvelinta (811/817: HUONEET[huone].tulosUrl)
ASETUS.tormays = false;   // 811/817: HUONEET[huone].tormays
ASETUS.aariviivat = false;   // 684: pois (811/817: HUONEET[huone].aariviivat = true)
ASETUS.kitit = null;   // 684: ei ensiapukitteja (811/817: HUONEET[huone].kitit { valiMs, max, ikaMs, hp })
// Aseet 811:ssä = Left 4 Kuplan aseet SELLAISENAAN (kp 16:02 "otetaan vanha bow ja gun ampumis nopeus siten miten ne oli jo tehty" ·
//   "sword voi kans pitää sellasenaan"): arvot shooter-1.15.2.user.js:505-509 (asetus.vahinko = 1). Zombin HP 60 = shooter :177 zHp.
//   m 'p' = lentävä ammus (nopeus ruutua/s, lento = kantama), 'h' = hitscan. veto = jännitys painettaessa, laukeaa irrotettaessa (lataus 0..1).
//   kp 18:15 "zombit pitäs herkemmin targettaa pelaajaa kun niitä ampuu": aggroSade päälle. Pistooli 8, jousi ja miekka 3 (kp 16:00: pistooli vetää kauempaa, jousi hiljainen).
//   VAIHE 2 / kp 16:01 -koukut (UUTTA, ei L4K:ssa): aani = laukauksen ääniveto (null = hiljainen) · aggroSade = osutun lähellä olevat zombit
//   kohdistavat ampujaan (null = ei) · nollaaKontakti = käyttö nollaa oman kiinnijäämislaskurin kaikilta zombeilta (kp: "miekan käyttö nollais
//   aina kiinni jäämis laskurin") · kontaktiKerroin = kiinnijäännin rajan kerroin ase kädessä (vaihtoehto B).
//   kasi = käsiesine (vaihe 1c, kp 17:00 "ase handitemit puuttuu"): L4K:n oma tapa oli `:handitem <id>` chat-komento (shooter :24-25, :35, :505-509, :587); tässä EI enää chat-komentoa (kp 31.10. 21:35), käsi piirretään clientin omalla engine-kutsulla,
//   EI asukanavaa. Pyssy 1126, Jousi 1128, Miekka 1094 (L4K:n kasi-arvot). Ei VIP-/oikeusriippuvuutta: ase näkyy kaikilla (client-render, ei pakettia).
ASETUS.aseet = {
  luoti: { ikoni: '🔫', nimi: 'Pistooli', kasi: 1126, m: 'p', tyyli: 'luoti', vari: '#ffd23f', nopeus: 21.6, auto: true, cd: 350, lento: 30, lineaari: [30, 30],   /* kp 2.11. 00:53 '2 osumaa vain aivan vierestä, pre-buff tilaan takas'. Aiempi kp 1.11. 23:40 36 ja 2.11. 00:18 34 olivat liikaa. Aiempi kp 1.11. 23:40 '2 osumaa sais riittää vaikka 5 ruutuun asti': 5 ruutua = 30 dmg, 60 HP = 2 osumaa */   /* kp 1.11. 19:09 'ois kiva jos se ois oikeesti suhteellinen ruutujen määrää vaa': vahinko laskee tasaisesti koko lennon matkalla (oli [30, 15]) */   /* kp 1.11. 16:52 'pushataan': etäisyys merkitsee, 3 laukausta enintään 5 ruudusta, 15 ruudusta 0 dmg */   /* kp 1.11. 15:13 "adjustaa dmg nii et kuolee kolmee": 60 HP = 3 laukausta 1-10 ruudusta (oli 20: 4-5) */
    aani: null, aggroSade: 14, nollaaKontakti: false, kontaktiKerroin: 1 },
  jousi: { ikoni: '🏹', nimi: 'Jousi', kasi: 1128, m: 'p', vari: '#c9c9c9', veto: true, nopeus: 15.12, lento: 14, cd: 1000, vahinko: 20, lataus: [10, 50, 1000], latausLento: [14, 24],
    aani: null, aggroSade: 6, nollaaKontakti: false, kontaktiKerroin: 1 },
  miekka: { ikoni: '🗡️', nimi: 'Miekka', kasi: 1094, m: 'h', vari: '#e8eef7', kantama: 2.5, vahinko: 42, veto: true, hidasKavely: true, cd: 700, lapi: [3, 1000], lapiVahinko: 60, lapiLapi: 50,
    aani: null, aggroSade: 6, nollaaKontakti: true, kontaktiKerroin: 1 },   // kp 1.11. 15:24 "nollaa vaa jos tekee dmg just siihe zombii": osuma nollaa vain osutun zombin laskurin (osuma(), zn)
};
ASETUS.ase = { valittu: 'luoti', jalkiMs: 450, ruumisMs: 1400 };
ASETUS.esteKorkeus = 2;   // shooter 1.13.0 asetus.esteKorkeus (ESTE_KORKEUS :963): esine estää vain jos sen näkyvä korkeus > tämä   // jälki 450 ms = shooter :1727
// kp 31.10. 22:08 "boostataa ihan pikkusen miekan dmg": 34 -> 42, täysi lataus 50 -> 55, 22:56 "full charge 1 hit": täysi lataus 60 (HP 60).
ASETUS.zombiHp = 60;
// Kiinnijäänti 811:ssä (kp 16:01, kp päättää): 'kontakti' = 684-tyylinen kertyvä laskuri -> kuolema (vaihtoehto B, oletus) ·
//   'hp' = kiinnijäänti vähentää omaa HP:ta ASETUS.hp.purema ja laskuri nollautuu; kuolema vasta kun HP 0 (vaihtoehto A).
ASETUS.kiinnijaanti = 'kontakti';
ASETUS.hp = { max: 100, purema: 15, heal: null };   // max 100 = shooter :154 hp, purema 15 = :177 zPurenta. heal: null | { tapa: 'aika', hpS: 5, viiveMs: 3000 }

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId)) || 0;
{ const h = HUONEET[huone] || HUONEET[684];
  for (const [k, v] of Object.entries(h)) {
    if (k === 'synkka') Object.assign(ASETUS.synkka, v);
    else ASETUS[k] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
  }
  for (const w of (Array.isArray(ASETUS.poistaAseet) ? ASETUS.poistaAseet : [])) if (ASETUS.aseet) delete ASETUS.aseet[w];   // huonekohtainen asevalikoima (811/817: ei jousta)
  if (ASETUS.ase && ASETUS.aseet && !ASETUS.aseet[ASETUS.ase.valittu]) ASETUS.ase.valittu = ['luoti', 'miekka', 'jousi'].find(w => ASETUS.aseet[w]) || ASETUS.ase.valittu;
  if (ASETUS.aallot) Object.defineProperty(ASETUS.aallot, 'aloitusPbMiinus', { value: 2, writable: true, configurable: true, enumerable: false }); }
const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const omaId = () => { const s = e && dv(e, '_sessionDataManager'); return Number((s && (dv(s, '_userId') || s.userId)) || 0); };
const omaNimi = () => { const s = e && dv(e, '_sessionDataManager'); const n = s && (dv(s, '_name') || s._name || s.userName); return n ? String(n) : null; };
if (!e || !huone) return () => {};

// 1167: huoneskripti huoneet/1167.js antaa vaiheen, turva-alueet, syntyruudut ja miekan. Luetaan joka kerta, koska moottori voi käynnistää sen uudelleen.
const LZ = () => ASETUS.vaiheet ? (window.zombiLaajennus && window.zombiLaajennus[huone]) || null : null;
const tila = window.zombit = { versio: 'zombit-jaettu 2', huone, asetus: ASETUS, zombit: [], muuttuneet: [], lammikot: [], kohde: null, ovi: null, loki: [], kuolemat: 0, virheet: 0, k: 0 };
const lokiin = o => { o.t = new Date().toTimeString().slice(0, 8); tila.loki.push(o); if (tila.loki.length > 200) tila.loki.shift(); };
const MUISTI = 'zombit.' + huone + '.safe';
const lapiAmmuttava = o => { const t = String(o.type); if (!(ASETUS.eiPeita || []).includes(t)) return false; const st = (ASETUS.eiPeitaStatet || {})[t]; return !(st && st.includes(Number(o.getState(0)) || 0)); };
const saaSafe = () => Array.isArray(ASETUS.turvassa) && ASETUS.turvassa.includes(omaId());
let safe = false; try { if (saaSafe()) safe = sessionStorage.getItem(MUISTI) === '1'; } catch (x) {}
tila.safe = (v) => {
  if (v === undefined) return safe && saaSafe();
  if (!saaSafe()) { lokiin({ safe: 'estetty (ei ASETUS.turvassa-listalla)', id: omaId() }); return false; }
  safe = !!v; try { sessionStorage.setItem(MUISTI, safe ? '1' : '0'); } catch (x) {}
  lokiin({ safe }); return safe;
};

// ---- yhteys ja istunto
const istunto = () => { const sm = dv(e, '_roomSessionManager'); return sm && sm.getSession && sm.getSession(huone); };
const omaIndeksi = () => {
  const s = istunto(), i = s && s.ownRoomIndex;
  const ud = s && s.userDataManager, sd = dv(e, '_sessionDataManager') || {}, id = Number(sd._userId || sd.userId || 0), nimi = String(sd._name || sd.userName || '').trim().toLowerCase();
  // F9: ownRoomIndex kelpaa vain jos sen käyttäjä on oma id (vanhentunut indeksi -> oma kiinnijäänti hylättiin kuin muiden, välkky ilman kuolemaa)
  const hasI = i != null && i >= 0;
  if (hasI && (!ud || !ud.getUserDataByIndex || !(id > 0))) return i;
  if (hasI) { const u0 = ud.getUserDataByIndex(i); if (u0 && Number(u0.webID) === id) return i; }
  if (!ud || !ud.getUserDataByIndex || (!id && !nimi)) return null;
  for (const o of e.getRoomObjects(huone, 100) || []) { const u = o && ud.getUserDataByIndex(o.id);
    if (u && ((id > 0 && Number(u.webID) === id) || (nimi && String(u.name || '').trim().toLowerCase() === nimi))) return o.id; }
  return hasI ? i : null;
};
const yhteys = () => {
  const nahty = new Set(); let c = null;
  const etsi = (o, d) => { if (!o || c || d > 4 || typeof o !== 'object' || nahty.has(o)) return; nahty.add(o);
    if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
    for (const k of Object.getOwnPropertyNames(o)) { const de = Object.getOwnPropertyDescriptor(o, k); if (de && !de.get && de.value && typeof de.value === 'object') etsi(de.value, d + 1); } };
  etsi(dv(e, '_roomSessionManager'), 0); return c;
};

// ---- ovi: 1) ASETUS.ovi, 2) RoomEntryTileMessageEvent (1664), 3) room_map_data.doors[0], 4) istunto._doorX/doorX, muuten null
const lueOvi = (W, H) => {
  const kelpaa = (x, y, lahde) => (x != null && y != null && isFinite(x) && isFinite(y) && x >= 0 && y >= 0 && (!W || (x < W && y < H)))
    ? { x: Math.floor(Number(x)), y: Math.floor(Number(y)), lahde } : null;
  if (ASETUS.ovi && ASETUS.ovi.x != null && ASETUS.ovi.y != null) {
    const a = kelpaa(ASETUS.ovi.x, ASETUS.ovi.y, 'asetus'); if (a) return a;
  }
  try {
    const c = yhteys(), msgs = c && dv(c, '_messages'), ev = msgs && msgs.getEvents && msgs.getEvents(1664), p = ev && ev[0] && ev[0].parser;
    const a = p && kelpaa(p.x, p.y, 'paketti1664'); if (a) return a;
  } catch (x) {}
  try {
    const ro = e.getRoomOwnObject && e.getRoomOwnObject(huone), rm = ro && ro.model && ro.model.getValue('room_map_data'), d = rm && Array.isArray(rm.doors) && rm.doors[0];
    const a = d && kelpaa(d.x, d.y, 'room_map_data'); if (a) return a;
  } catch (x) {}
  try {
    const s = istunto(), a = s && kelpaa(s._doorX ?? s.doorX, s._doorY ?? s.doorY, 'istunto'); if (a) return a;
  } catch (x) {}
  return null;
};

// ---- satunnaisuus ja ruudukko
const arpa = (n) => { let a = (n >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const NAAP = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];   // kiinteä järjestys = sama valinta kaikilla
let ruudukko = null;
tila.ruudukko = () => ruudukko;

// Monilähteinen BFS-reittietäisyys kävelykelpoisella ruudukolla (kulman oikaisu estetty).
const bfsKentta = (W, H, ok, pisteet) => {
  const d = new Int32Array(W * H).fill(-1), jono = [];
  const alku = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const i = y * W + x; if (!ok[i]) return false;
    if (d[i] < 0) { d[i] = 0; jono.push(i); }
    return true;
  };
  for (const p of pisteet || []) if (p && isFinite(p.x) && isFinite(p.y)) {
    const rx = Math.round(p.x), ry = Math.round(p.y);
    if (!alku(rx, ry)) for (const [dx, dy] of NAAP) alku(rx + dx, ry + dy);
  }
  for (let q = 0; q < jono.length; q++) {
    const i = jono[q], x = i % W, y = (i - x) / W;
    for (const [dx, dy] of NAAP) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (ok[j] && d[j] < 0 && (dx === 0 || dy === 0 || (ok[y * W + nx] && ok[ny * W + x]))) { d[j] = d[i] + 1; jono.push(j); }
    }
  }
  return { d, lahteita: jono.length };
};
const kentta = (kx, ky) => bfsKentta(ruudukko.W, ruudukko.H, ruudukko.ok, [{ x: kx, y: ky }]).d;

// shooter-1.15.2.user.js:1022-1031 kitEsteet: kalusteet joiden päälle ei voi astua (!canStandOn) ovat zombeille esteitä
let kitEsteMuisti = null;
const kitEsteet = (rid) => {
  const nyt = Date.now();
  if (kitEsteMuisti && kitEsteMuisti.rid === rid && nyt - kitEsteMuisti.t < 3000) return kitEsteMuisti.s;
  const s = new Set();
  try {
    const sd = dv(e, '_sessionDataManager');
    const objs = (e.getRoomObjects && e.getRoomObjects(rid, 10))
      || (e.getRoomInstance && e.getRoomInstance(rid) && e.getRoomInstance(rid).getRoomObjectsForCategory && e.getRoomInstance(rid).getRoomObjectsForCategory(10))
      || [];
    for (const o of objs) {
      const m = o && o.model, L = o && o.getLocation && o.getLocation();
      if (!m || !L) continue;
      // Kohde 3 lisäys 18:18: vartiotorni 513115 / army_c15_watchtwr @37,26 on este riippumatta tilasta
      const AT = aitaTila();
      if (AT && AT.tuhoutuneetIds && AT.tuhoutuneetIds.has(o.id)) continue;
      const isTower = (o.id === 513115) || (m.getValue && (m.getValue('furniture_type_id') === 8052 || String(o.type || '').includes('watchtwr')));
      let fd = null;
      try { fd = sd && sd.getFloorItemData && sd.getFloorItemData(m.getValue('furniture_type_id')); } catch (x) {}
      if ((fd && fd.canStandOn || (ASETUS.kuljettavatKalusteet || []).includes(String(o.type))) && !isTower) continue;   // kuljettavat: furnidata false mutta litteä (mitattu 817)
      const d = Math.round(((o.getDirection && o.getDirection() && o.getDirection().x) || 0) / 45) % 4;
      let sx = (m.getValue && m.getValue('furniture_size_x')) || 1, sy = (m.getValue && m.getValue('furniture_size_y')) || 1;
      if (d === 2) [sx, sy] = [sy, sx];
      const lx = Math.round(L.x), ly = Math.round(L.y);
      for (let i = 0; i < sx; i++) for (let j = 0; j < sy; j++) s.add((lx + i) + ',' + (ly + j));
    }
  } catch (x) {}
  kitEsteMuisti = { rid, t: nyt, s }; return s;
};

const aukiRuudut = () => { const r = new Set(), A = ASETUS.aidat ? aitaTila() : null; if (!A) return r;
  for (const p of A.palat) { if (!A.tuhoutuneetIds.has(p.id)) continue; let sx = 1, sy = 1; try { const o = e.getRoomObject(huone, p.id, 10), m = o.model, d = Math.round((o.getDirection().x || 0) / 45) % 4; sx = m.getValue('furniture_size_x') || 1; sy = m.getValue('furniture_size_y') || 1; if (d === 2) [sx, sy] = [sy, sx]; } catch (x) {}
    for (let i = 0; i < sx; i++) for (let j = 0; j < sy; j++) r.add((p.x + i) + ',' + (p.y + j)); }
  return r; };
// 1167: clientin oma sääntö (RoomObjectEventHandler.isSurfaceTileOpen), muuten pinottavuuslippu.
const avoinRuutu = (hm, x, y) => { const h = e.objectEventHandler;
  if (h && typeof h.isSurfaceTileOpen === 'function') { try { return !!h.isSurfaceTileOpen(huone, x, y); } catch (er) {} }
  return !(hm.isStackingBlocked && hm.isStackingBlocked(x, y)); };
const rakenna = () => {   // zombien kävelyruudut: perustason lattia (|korkeus| < 0.5), matala pino; yhteys oveen tai suurin yhtenäinen lattia-alue
  const hm = e.getFurnitureStackingHeightMap(huone), wg = e.getLegacyWallGeometry(huone); if (!hm || !wg) return null;
  const W = hm.width, H = hm.height, ok = new Uint8Array(W * H), z = new Float32Array(W * H), ke = ASETUS.ammuttava ? kitEsteet(huone) : new Set();   // 684 ennallaan
  const auki = aukiRuudut();
  let taso = null; const lz = LZ();
  if (ASETUS.vaiheet) { const n = new Map();   // maan taso = yleisin avoin pinokorkeus (maasto on kuutiokalusteita)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (wg.isRoomTile(x, y) && avoinRuutu(hm, x, y)) { const h = Math.round(hm.getTileHeight(x, y) * 10) / 10; n.set(h, (n.get(h) || 0) + 1); }
    let max = 0; for (const [h, c] of n) if (c > max) { max = c; taso = h; } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!wg.isRoomTile(x, y) || (hm._isRoomTile && !hm._isRoomTile[i])) continue;
    const lattia = wg.getHeight(x, y), pino = hm.getTileHeight(x, y); z[i] = pino;
    if (ASETUS.vaiheet) { if (taso != null && Math.abs(pino - taso) <= ASETUS.lattiaYli && avoinRuutu(hm, x, y) && !(lz && lz.eiRuutu(x, y))) ok[i] = 1; continue; }
    if (Math.abs(lattia) < 0.5 && (pino - lattia <= ASETUS.lattiaYli || auki.has(x + ',' + y)) && !eiZombeja(x, y) && !ke.has(x + ',' + y)) ok[i] = 1;
  }
  const ovi = ASETUS.vaiheet ? ((lz && lz.luola()) || null) : lueOvi(W, H); tila.ovi = ovi;
  const yht = new Uint8Array(W * H), jono = [];
  if (ASETUS.aidat) for (const r of [...(ASETUS.aidat.hyokkaysRuudut || []), ...((ASETUS.safeHouse && ASETUS.safeHouse.ruudut) || [])]) { const i = r[1] * W + r[0]; if (ok[i] && !yht[i]) { yht[i] = 1; jono.push(i); } }
  if (ovi) {
    const d0 = ovi.y * W + ovi.x;
    if (ok[d0]) { yht[d0] = 1; jono.push(d0); }
    else for (const [dx, dy] of NAAP) {
      const nx = ovi.x + dx, ny = ovi.y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && ok[ny * W + nx] && !yht[ny * W + nx]) { yht[ny * W + nx] = 1; jono.push(ny * W + nx); }
    }
  }
  for (let q = 0; q < jono.length; q++) {
    const i = jono[q], x = i % W, y = (i - x) / W;
    for (const [dx, dy] of NAAP) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (ok[j] && !yht[j] && (dx === 0 || dy === 0 || (ok[y * W + nx] && ok[ny * W + x]))) { yht[j] = 1; jono.push(j); }
    }
  }
  // Jos ovea ei tunneta tai ovi on eri kerroksessa (esim. 684:n ylätaso z=7), valitaan suurin yhtenäinen perustason lattia-alue.
  if (!jono.length) {
    const nahty = new Uint8Array(W * H); let paras = [];
    for (let i0 = 0; i0 < W * H; i0++) {
      if (!ok[i0] || nahty[i0]) continue;
      const komp = [i0]; nahty[i0] = 1;
      for (let q = 0; q < komp.length; q++) {
        const i = komp[q], x = i % W, y = (i - x) / W;
        for (const [dx, dy] of NAAP) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (ok[j] && !nahty[j] && (dx === 0 || dy === 0 || (ok[y * W + nx] && ok[ny * W + x]))) { nahty[j] = 1; komp.push(j); }
        }
      }
      if (komp.length > paras.length) paras = komp;
    }
    for (const i of paras) yht[i] = 1;
  }
  const ruudut = []; for (let i = 0; i < W * H; i++) if (yht[i]) ruudut.push(i);
  const oviBfs = ovi ? bfsKentta(W, H, yht, [ovi]) : null;
  return { W, H, ok: yht, z, ruudut, ovi, dOvi: oviBfs && oviBfs.lahteita ? oviBfs.d : null };
};
const ansaRuutu = () => {
  if (!ASETUS.ansa) return null;
  try { const o = e.getRoomObject(huone, ASETUS.ansa.furni, 10), L = o && o.getLocation(); if (L) return { x: Math.round(L.x), y: Math.round(L.y) }; } catch (x) {}
  return { x: ASETUS.ansa.x, y: ASETUS.ansa.y };
};

// ---- pelaajat (palvelimen jakama syöte; vain oikeat pelaajat, ei botteja)
const onKohde = p => !!p && !(ASETUS.vaiheet && p.x !== undefined && LZ() && LZ().turvassa(p)) && !(Array.isArray(ASETUS.eiKohteena) && ASETUS.eiKohteena.includes(p.id)) && (!Array.isArray(ASETUS.kohteet) || ASETUS.kohteet.includes(p.id));
const pelaajat = () => {
  const s = istunto(), ud = s && s.userDataManager, out = [];
  for (const o of e.getRoomObjects(huone, 100) || []) {
    if (!o || o.id < 0 || String(o.type) !== 'user') continue;
    const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(o.id);
    if (!u || (u.type != null && Number(u.type) !== 1)) continue;   // userType 1 = oikea pelaaja (botit 3/4, lemmikit 2 pois)
    const id = Number(u.webID) || 0; if (!id) continue;
    const L = o.getLocation(); if (!L) continue;
    let fig = String(u.figure || '');
    let ese = 0, suunta = 0;
    try {
      if (!fig && o.model) fig = String(o.model.getValue('figure') || '');
      if (o.model) ese = Number(o.model.getValue('figure_carry_object')) || 0;
      const d = o.getDirection && o.getDirection();
      if (d && isFinite(d.x)) suunta = Number(d.x) || 0;
    } catch (x) {}
    out.push({ id, i: o.id, x: Math.round(L.x), y: Math.round(L.y), z: Number(L.z) || 0, nimi: u.name, figuuri: fig, ese, suunta });
  }
  return out.sort((a, b) => a.id - b.id);
};

// ---- Left 4 Kupla -figuurimuunnos (D:/re-lab/tmp/shooter/shooter-1.15.2.user.js:316-317, 1275-1299)
const OSA_RE_KAIKKI = /\.q[0-9A-Za-z]{10,}-0(?=\.|$)/g;
const puhdasAsu = f => String(f || '').replace(OSA_RE_KAIKKI, '');
const Z_IHOT = ['1362', '1361', '1360'];
const zOsat = f => String(f || '').split('.').filter(Boolean).map(p => p.split('-')).filter(p => /^[a-z]{2}$/.test(p[0]) && p.length >= 2);
const zPaaId = f => { const p = zOsat(f).find(x => x[0] === 'hd'); return p ? (+p[1] | 0) : 0; };
const zZombify = (fig, o) => {
  const skin = (o && o.skin) || '1362';
  let ps = zOsat(puhdasAsu(fig));
  ps = ps.filter(p => !(o && o.dropHat && (p[0] === 'ha' || p[0] === 'he')) && !(o && o.dropHair && p[0] === 'hr') && !(o && o.dropFace && (p[0] === 'fa' || p[0] === 'ea')));
  ps = ps.map(p => p[0] === 'hd' ? ['hd', (o && o.head) || p[1], skin] : (o && o.dark && ['ch', 'lg', 'sh', 'cc'].includes(p[0])) ? [p[0], p[1], ...p.slice(2).map(() => o.dark)] : p);
  if (!ps.some(p => p[0] === 'hd')) ps.unshift(['hd', (o && o.head) || '3603', skin]);
  return ps.map(p => p.join('-')).join('.');
};
// Kaatuneen pelaajan tartuntamuunnos (shooter-1.15.2.user.js zVariantti + zFigure kun z.tyyppi === 1):
//   iho Z_IHOT-paletista, 30 % pakotettu zombipää (3603/4206) ja tyyppi === 1 varmistaa zombipään (o.head || '3603'),
//   30 % vaatteiden tummennus ('110'), pelaajan omat hiukset/hattu/vaatteet säilyvät.
const zombifioiAsu = (lahdeFig, siemen) => {
  const base = puhdasAsu(lahdeFig) || ASETUS.figuuri;
  const r = arpa(siemen);
  const skin = Z_IHOT[Math.floor(r() * Z_IHOT.length)];
  const pakota = r() < 0.3 ? (r() < 0.5 ? '3603' : '4206') : null;
  const tumma = r() < 0.3 ? '110' : null;
  const hd = zPaaId(base), tavallinen = (hd >= 180 && hd <= 209) || (hd >= 600 && hd <= 629);
  const head = pakota || (tavallinen ? null : ((siemen >>> 0) % 2 ? '4206' : '3603')) || '3603';
  return zZombify(base, { skin, dark: tumma, head });
};

// ---- Valaistus (huoneet/684.js:30-31, 311): ruutu on valaistu jos yksikin pelaaja valaisee sen ymparys-säteellä tai keilalla (ilman seinäestoja)
const OLETUS_VALOT = {
  1058: { nimi: 'Lyhty', ymparys: 3.5, keila: 9.5, kulma: 30, liekki: 1 },
  1027: { nimi: 'Kynttilä', ymparys: 2.4, keila: 2.8, kulma: 60, liekki: 1 },
  1113: { nimi: 'LED-kynttilä', ymparys: 2.4, keila: 2.8, kulma: 60 },
  1031: { nimi: 'Soihtu', ymparys: 4.2, keila: 5.5, kulma: 60, liekki: 1 },
};
const haeValot = () => (window.pimeys && window.pimeys.valot && typeof window.pimeys.valot === 'object') ? window.pimeys.valot : OLETUS_VALOT;
const onValaistu = (zx, zy, P) => {
  const valot = haeValot();
  const ilmanValoa = Number((window.pimeys && window.pimeys.ilmanValoa) ?? ASETUS.ilmanValoa ?? 1.8);
  for (const p of P || []) {
    if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
    const dx = zx - p.x, dy = zy - p.y, et = Math.hypot(dx, dy);
    const v = (p.ese && (valot[p.ese] || OLETUS_VALOT[p.ese])) || null;
    const ymparys = v && isFinite(Number(v.ymparys)) ? Number(v.ymparys) : (isFinite(ilmanValoa) ? ilmanValoa : 1.8);
    if (et <= ymparys) return true;
    const keila = v && isFinite(Number(v.keila)) ? Number(v.keila) : 0;
    if (keila > 0 && et <= keila && et > 1e-6) {
      const th = (Number(p.suunta) || 0) * Math.PI / 180;
      const kx = Math.sin(th), ky = -Math.cos(th);   // 684.js:311 kesk = atan2(-cos(th), sin(th))
      const puoliKulma = (isFinite(Number(v.kulma)) ? Number(v.kulma) : 30) * Math.PI / 180;
      if ((dx * kx + dy * ky) / et >= Math.cos(puoliKulma) - 1e-9) return true;
    }
  }
  return false;
};

// Tila säilyy skriptin uudelleenlatauksen yli (push käynnistää skriptin uudelleen ~15 s välein).
const SAILO = (window.__zombitJaettu && window.__zombitJaettu.huone === huone)
  ? window.__zombitJaettu
  : (window.__zombitJaettu = { huone, E: -1, K: -1, zombit: [], muuttuneet: [], lammikot: [], aanet: [], makaavat: new Map(), piirretytIdt: new Set(), seuraavaMuuttunutN: 1000, historia: new Map(), hyppyLahto: new Map() });
if (!Array.isArray(SAILO.muuttuneet)) SAILO.muuttuneet = [];
if (!Array.isArray(SAILO.lammikot)) SAILO.lammikot = [];
if (!Array.isArray(SAILO.aanet)) SAILO.aanet = [];
if (!(SAILO.maalissa instanceof Map)) SAILO.maalissa = new Map();   // pelaaja-id -> { nimi, saapui, loppuMs }: maalisuoja (ks. kuuleMaali)
if (!(SAILO.makaavat instanceof Map)) SAILO.makaavat = new Map();
if (!(SAILO.piirretytIdt instanceof Set)) SAILO.piirretytIdt = new Set();
if (!(SAILO.seuraavaMuuttunutN >= 1000)) SAILO.seuraavaMuuttunutN = 1000;
if (!(SAILO.hyppyLahto instanceof Map)) SAILO.hyppyLahto = new Map();
tila.muuttuneet = SAILO.muuttuneet;
tila.lammikot = SAILO.lammikot;
tila.makaavat = SAILO.makaavat;

// Siivotaan heti käynnistyksessä KAIKKI vanhat huoneobjektit (SAILO.piirretytIdt ja -950000..-959999) ennen ensimmäistä piirtoa
try {
  for (const g of SAILO.piirretytIdt) try { e.removeRoomObjectUser(huone, g); } catch (x) {}
  SAILO.piirretytIdt.clear();
  for (const o of (e.getRoomObjects(huone, 100) || [])) {
    if (o && o.id <= -950000 && o.id >= -959999) {
      try { e.removeRoomObjectUser(huone, o.id); } catch (x) {}
    }
  }
} catch (x) {}
const historia = SAILO.historia;   // id -> [{k,x,y}]
const kirjaa = (k, P) => {
  const n = Math.max(1, Math.round(ASETUS.ikkuna / ASETUS.tikki));
  for (const p of P) {
    let h = historia.get(p.id); if (!h) historia.set(p.id, h = []);
    if (h.length) {
      const ed = h[h.length - 1];
      const d = Math.max(Math.abs(p.x - ed.x), Math.abs(p.y - ed.y));
      if (d > 3) {
        // Paluu tarkistetaan ENNEN kuin lähtöpiste korvataan: tele A -> B -> A kulkee ruudukossa, joten paluuhyppy korvaisi A:n B:llä.
        const lahto = SAILO.hyppyLahto.get(p.id);
        if (lahto && Math.max(Math.abs(p.x - lahto.x), Math.abs(p.y - lahto.y)) <= 3) lahto.palasi = true;
        else if (ed.x >= 0 && ed.y >= 0) SAILO.hyppyLahto.set(p.id, { x: ed.x, y: ed.y, palasi: false, k });
      }
    }
    h.push({ k, x: p.x, y: p.y }); while (h.length && h[0].k <= k - n) h.shift();
  }
  for (const id of [...historia.keys()]) if (!P.some(p => p.id === id)) {
    historia.delete(id);
    if (SAILO.hyppyLahto) SAILO.hyppyLahto.delete(id);
  }
};
const liike = (id) => {
  const h = historia.get(id) || []; let s = 0, hyppy = 0;
  for (let i = 1; i < h.length; i++) {
    const a = Math.max(Math.abs(h[i].x - h[i - 1].x), Math.abs(h[i].y - h[i - 1].y));
    s += a; if (a > hyppy) hyppy = a;
  }
  if (hyppy <= 3 && SAILO.hyppyLahto) SAILO.hyppyLahto.delete(id);
  const lahto = (SAILO.hyppyLahto && SAILO.hyppyLahto.get(id)) || null;
  return { s, hyppy, lahto };
};
const etaisyysPelaajaan = (dz, p) => {
  const { W, H, ok } = ruudukko;
  if (p.x >= 0 && p.y >= 0 && p.x < W && p.y < H && ok[p.y * W + p.x]) return dz[p.y * W + p.x];
  let paras = -1;
  for (const [dx, dy] of NAAP) {
    const x = p.x + dx, y = p.y + dy;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const e = dz[y * W + x];
    if (e >= 0 && (paras < 0 || e + 1 < paras)) paras = e + 1;
  }
  return paras;
};
const tavoitettava = (p) => {
  const { W, H, ok } = ruudukko;
  for (const [dx, dy] of [[0, 0]].concat(NAAP)) {
    const x = p.x + dx, y = p.y + dy;
    if (x >= 0 && y >= 0 && x < W && y < H && ok[y * W + x]) return true;
  }
  return false;
};
const lukuValilta = (pari, oletusMin, oletusMax, rnd) => {
  const a = Array.isArray(pari) ? Number(pari[0]) : NaN, b = Array.isArray(pari) ? Number(pari[1]) : NaN;
  const min = Math.max(0, isFinite(a) ? Math.floor(a) : oletusMin);
  const max = Math.max(min, isFinite(b) ? Math.floor(b) : oletusMax);
  return min + Math.floor(rnd() * (max - min + 1));
};
// Sekunteina (< 50) tai suoraan millisekunteina (>= 50) annetut välit muunnetaan aina millisekunneiksi -> kesto ei riipu ASETUS.tikki-arvosta.
const aikaMs = (v, oletusS) => {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return oletusS * 1000;
  return n >= 50 ? Math.round(n) : Math.round(n * 1000);
};
const aikaValiltaMs = (pari, oletusMinS, oletusMaxS, rnd) => {
  const a = Array.isArray(pari) ? pari[0] : undefined, b = Array.isArray(pari) ? pari[1] : undefined;
  const minMs = aikaMs(a, oletusMinS), maxMs = Math.max(minMs, aikaMs(b, oletusMaxS));
  const askel = (minMs % 1000 === 0 && maxMs % 1000 === 0) ? 1000 : 250;
  const n = Math.floor((maxMs - minMs) / askel);
  return minMs + Math.floor(rnd() * (n + 1)) * askel;
};
const arvoHuomaa = (s0, k, zn) => lukuValilta(ASETUS.huomaaVali, 5, 9, arpa(s0 * 3571 + k * 2903 + zn * 131));
const arvoLuovutus = (s0, k, zn) => lukuValilta(ASETUS.luovutusVali, 3, 5, arpa(s0 * 4421 + k * 1973 + zn * 229));
const arvoKuulo = (s0, k, zn) => lukuValilta(ASETUS.kuuloVali, 12, 20, arpa(s0 * 5801 + k * 2381 + zn * 179));
// kp 20:32-20:43 desync (agentti tmp/agent-684-desync.md kohta 1): tapahtumanoppien siemen 4 s lohkosta (floor(k/16)), ei tarkasta tikistä ->
//   koneet jotka huomaavat saman tapahtuman ±1 tikin eri aikaan saavat saman tuloksen.
const arvoReaktioMs = (s0, k, zn) => aikaValiltaMs(ASETUS.reaktioVali, 0, 3, arpa(s0 * 2749 + Math.floor(k / 16) * 4099 + zn * 193));
const arvoTaukoMs = (rnd) => aikaValiltaMs(ASETUS.vaellusTauko, 2, 5, rnd);
const arvoHammennysMs = (s0, k, zn) => {
  const pari = ASETUS.hammennysMs;
  if (!pari) return 0;
  const a = Array.isArray(pari) ? pari[0] : pari, b = Array.isArray(pari) ? pari[1] : pari;
  const minMs = aikaMs(a, 2), maxMs = Math.max(minMs, aikaMs(b, 6));
  const tikki = Math.max(50, Number(ASETUS.tikki) || 250);
  const n = Math.floor((maxMs - minMs) / tikki);
  const rnd = arpa(s0 * 3137 + k * 4129 + zn * 277);
  return minMs + Math.floor(rnd() * (n + 1)) * tikki;
};
const arvoPerusAskel = (s0, k, zn) => lukuValilta(ASETUS.askelVali, 800, 1400, arpa(s0 * 6311 + k * 3307 + zn * 251));
const hystereesiVali = (z) => {
  const h = Number(ASETUS.huomaa ?? 7), m = Number(ASETUS.menetä ?? ASETUS.meneta ?? 11);
  if ((isFinite(h) && h !== 7) || (isFinite(m) && m !== 11)) return Math.max(0, (isFinite(m) ? m : 11) - (isFinite(h) ? h : 7));
  return Math.max(0, Number(z && z.luovutus != null ? z.luovutus : 4));
};

// Saman zombin dynaaminen nopeusvaihtelu: oma perusnopeus (800..1400 ms) + jatkuva kahden taajuuden aaltoilu (±20 %) +
//   satunnaiset lyhyet kiihdytykset/hidastukset (1..3 askelta) + pieni askelkohtainen vaihtelu, deterministisesti siemenestä.
const alustaNopeus = (z, s0, k, tMs, tikki) => {
  z.perusAskelMs = arvoPerusAskel(s0, k, z.n);
  const rnd = arpa(s0 * 5113 + k * 1789 + z.n * 313);
  z.aaltoVaihe = rnd() * Math.PI * 2;
  z.aaltoTaajuus = (Math.PI * 2) / (4 + rnd() * 4);
  z.aaltoVaihe2 = rnd() * Math.PI * 2;
  z.aaltoTaajuus2 = (Math.PI * 2) / (9 + rnd() * 6);
  z.askelNro = 0;
  z.puuskaAsk = 0;
  z.puuskaKerroin = 0;
  z.askelMs = z.perusAskelMs;
  z.viimeAskelMs = tMs;
  z.seuraavaAskelMs = tMs;
  z.piirtoAskelMs = tikki;
};
const laskeAskelMs = (z, s0, k) => {
  if (!z.perusAskelMs) alustaNopeus(z, s0, z.synty ?? SAILO.E, k * ASETUS.tikki, ASETUS.tikki);
  z.askelNro = (z.askelNro || 0) + 1;
  const rnd = arpa(s0 * 7331 + (z.synty ?? 0) * 4219 + z.n * 163 + z.askelNro * 997);
  const aalto = Math.sin(z.askelNro * z.aaltoTaajuus + z.aaltoVaihe) * 0.7 + Math.sin(z.askelNro * z.aaltoTaajuus2 + z.aaltoVaihe2) * 0.3;
  const vaihtelu = Math.max(0, Number(ASETUS.nopeusVaihtelu ?? 0.2));
  if (z.puuskaAsk > 0) {
    z.puuskaAsk--;
  } else if (rnd() < 0.25) {
    z.puuskaAsk = 1 + Math.floor(rnd() * 3);
    const suunta = rnd() < 0.5 ? -1 : 1;   // -1 = lyhyt pyrähdys, +1 = lyhyt hidastus
    z.puuskaKerroin = suunta * (0.08 + rnd() * 0.12);
  } else {
    z.puuskaKerroin = 0;
  }
  const kohina = (rnd() * 2 - 1) * 0.04;
  const kerroin = Math.max(0.55, Math.min(1.55, 1 + aalto * vaihtelu + (z.puuskaKerroin || 0) + kohina));
  const perus = lukuValilta(ASETUS.askelVali, 800, 1400, () => 0) <= z.perusAskelMs ? z.perusAskelMs : arvoPerusAskel(s0, z.synty ?? k, z.n);
  return Math.max(350, Math.min(2400, Math.round(perus * kerroin)));
};
const asetaAskelAika = (z, s0, k, tMs, tikki) => {
  z.askelMs = laskeAskelMs(z, s0, k);
  z.viimeAskelMs = tMs;
  const pohja = (z.seuraavaAskelMs != null && z.seuraavaAskelMs > tMs - tikki) ? z.seuraavaAskelMs : tMs;
  z.seuraavaAskelMs = Math.max(tMs + tikki, pohja + z.askelMs);
  z.piirtoAskelMs = Math.max(tikki, Math.ceil(z.seuraavaAskelMs / tikki) * tikki - tMs);
};
const varmistaZombi = (z, s0, k, tMs, tikki) => {
  const synty = z.synty ?? SAILO.E;
  if (z.huomaa == null) z.huomaa = arvoHuomaa(s0, synty, z.n);
  if (z.luovutus == null) z.luovutus = arvoLuovutus(s0, synty, z.n);
  if (z.kuulo == null) z.kuulo = arvoKuulo(s0, synty, z.n);
  z.meneta = Math.max(z.huomaa, z.huomaa + hystereesiVali(z));
  if (!z.perusAskelMs || z.viimeAskelMs == null || z.seuraavaAskelMs == null) alustaNopeus(z, s0, synty, tMs, tikki);
};

// ---- Kuolemamakuu (kp 19:25 & 19:54): kiinnijäädessä JOKAINEN client näyttää uhrin hahmon paikallisesti makaavana ('lay')
//   ASETUS.kuolemaMakuu (1500 ms) ajan ennen zk684-teleporttia. Makuun aikana uhri ei voi jäädä uudelleen kiinni, nappaava zombi
//   pysyy paikallaan syömässä/seisomassa uhrin vieressä, ja uhrin muuttunut zombiversio syntyy uhrin ruutuun vasta makuun päätyttyä.
const makuuAjastimet = new Set();
const asetaHahmonAsento = (ri, asento) => {
  if (ri == null || ri < 0 || !e || typeof e.updateRoomObjectUserPosture !== 'function') return false;
  try { e.updateRoomObjectUserPosture(huone, ri, asento, ''); return true; } catch (x) { return false; }
};
const onMakaava = (pid, tMs) => {
  const mk = SAILO.makaavat && SAILO.makaavat.get(pid);
  if (!mk) return false;
  if (tMs != null && tMs >= mk.loppuMs) return false;
  return true;
};
// Maalisuoja (kp 30.10. 22:16): voittokuiskauksen saanut pelaaja ei ole kohde eikä kerrytä kontaktia ennen loppuMs:ää (sama sääntö kaikilla clienteillä)
const onMaalissa = (pid, tMs) => {
  const m = SAILO.maalissa instanceof Map ? SAILO.maalissa.get(pid) : null;
  return !!m && tMs != null && tMs < m.loppuMs;
};
const paivitaMakaavat = (P, tMs, k, tikki, s0) => {
  if (!(SAILO.makaavat instanceof Map) || !SAILO.makaavat.size) return;
  for (const [pid, mk] of [...SAILO.makaavat.entries()]) {
    const p = Array.isArray(P) ? P.find(x => x && x.id === pid) : null;
    const ri = (p && p.i != null) ? p.i : mk.i;
    const telesi = p && isFinite(p.x) && isFinite(p.y) && Math.hypot(p.x - mk.x, p.y - mk.y) > 3;
    const aikaTaynna = (tMs != null && tMs >= mk.loppuMs);
    // kp 20:43 "hahmo näkyy pystyssä kun kuolee ennen ku telee": teleportti tulee verkon yli makuun JÄLKEEN ->
    //   asento pysyy 'lay' teleporttiin asti (telesi), enintään ASETUS.muuttunutViive (2500 ms) makuun jälkeen.
    const asentoAika = (tMs != null && tMs >= mk.loppuMs + Math.max(0, Number(ASETUS.muuttunutViive ?? 2500)));
    if (!p || telesi || asentoAika) {
      if (mk.ajastin) { clearTimeout(mk.ajastin); makuuAjastimet.delete(mk.ajastin); mk.ajastin = null; }
      if (!mk.asentoPalautettu) { asetaHahmonAsento(ri, 'std'); mk.asentoPalautettu = true; }
    } else if (!mk.asentoPalautettu) {
      try {
        const ho = e.getRoomObject && e.getRoomObject(huone, ri, 100);
        const nyk = ho && ho.model && ho.model.getValue && ho.model.getValue('figure_posture');
        if (nyk && nyk !== 'lay') asetaHahmonAsento(ri, 'lay');
      } catch (x) {}
    }
    // kp 20:26 "näkyy hahmo samaa aikaa siin zombin kaa": teleportti näkyy muille vasta verkon yli makuun jälkeen ->
    //   muuttunut syntyy kiinteällä lisäviiveellä (ASETUS.muuttunutViive), sama simulaatioaika kaikilla clienteillä.
    if (tMs != null && tMs >= mk.loppuMs + Math.max(0, Number(ASETUS.muuttunutViive ?? 2500)) && k != null) {
      if (!mk.muuttunutLuotu) {
        mk.muuttunutLuotu = true;
        if (ASETUS.muuttunutKuolemasta !== false) luoMuuttunut(mk, mk.suunta, k, tMs, tikki || Math.max(50, Number(ASETUS.tikki) || 250), s0 || perusSiemen(), P);
      }
      SAILO.makaavat.delete(pid);
    }
  }
};
const aloitaMakuu = (kp, suunta, k, tMs, tikki, s0, P) => {
  if (!kp || !kp.id) return;
  const makuuMs = Math.max(0, Number(ASETUS.kuolemaMakuu ?? 1500));
  const vanha = SAILO.makaavat.get(kp.id);
  if (vanha && vanha.ajastin) { clearTimeout(vanha.ajastin); makuuAjastimet.delete(vanha.ajastin); }
  const zn = ++SAILO.seuraavaMuuttunutN;
  const siem = s0 || perusSiemen();
  const lm = luoLammikko(kp.x, kp.y, zn, kp, k, tMs, siem);
  if (!Array.isArray(SAILO.lammikot)) SAILO.lammikot = [];
  SAILO.lammikot = SAILO.lammikot.filter(l => l && (l.lahdeId ?? l.id) !== kp.id);
  SAILO.lammikot.push(lm);
  // kp 20:06 "kai kuollessa targeted pelaaja resetoituu, vaik ois huutanu": uhrin äänet pois, ettei vanha huuto vedä zombeja hänen peräänsä
  if (Array.isArray(SAILO.aanet)) SAILO.aanet = SAILO.aanet.filter(a => a && a.id !== kp.id);
  paivitaLammikot(P);
  const mk = {
    id: kp.id, i: kp.i, nimi: kp.nimi || null, figuuri: kp.figuuri || figuuri,
    x: kp.x, y: kp.y, suunta: suunta ?? 4, zn, lammikko: lm,
    alkuK: k, alkuMs: tMs, loppuMs: tMs + makuuMs,
    muuttunutLuotu: false, asentoPalautettu: false, ajastin: null,
  };
  if (makuuMs <= 0) {
    SAILO.makaavat.delete(kp.id);
    mk.muuttunutLuotu = true;
    luoMuuttunut(mk, mk.suunta, k, tMs, tikki || Math.max(50, Number(ASETUS.tikki) || 250), siem, P);
    return;
  }
  asetaHahmonAsento(kp.i, 'lay');
  mk.ajastin = setTimeout(() => {
    makuuAjastimet.delete(mk.ajastin);
    mk.ajastin = null;
    if (SAILO.makaavat.get(kp.id) === mk && !mk.asentoPalautettu) {
      mk.asentoPalautettu = true;
      const P2 = pelaajat(), p = P2.find(x => x && x.id === kp.id);
      asetaHahmonAsento((p && p.i != null) ? p.i : mk.i, 'std');
    }
  }, makuuMs + Math.max(0, Number(ASETUS.muuttunutViive ?? 2500)));   // kp 20:43: pystyyn vasta teleportin jälkeen (paivitaMakaavat palauttaa aiemmin jos teleporttasi)
  if (mk.ajastin && typeof mk.ajastin.unref === 'function') mk.ajastin.unref();
  makuuAjastimet.add(mk.ajastin);
  SAILO.makaavat.set(kp.id, mk);
};

// Zombikohtainen kohdevalinta: huomaa pelaajan kun BFS-reittietäisyys <= z.huomaa (5..9),
//   luopuu kun etäisyys > z.meneta (z.huomaa + z.luovutus, 3..5; hystereesi). Muuttunut EI jahtaa omaa lähdepelaajaansa (z.lahdeId).
// kp 19:15: kohteen vaihto jos toinen pelaaja on SELVÄSTI lähempänä (B <= A - vaihtoEro) tai äänen perusteella.
const valitseKohde = (z, dz, P, k, tMs, s0) => {
  if (z.huomaa == null) z.huomaa = arvoHuomaa(perusSiemen(), z.synty ?? SAILO.E, z.n);
  if (z.luovutus == null) z.luovutus = arvoLuovutus(perusSiemen(), z.synty ?? SAILO.E, z.n);
  const huomaa = Math.max(0, Number(z.huomaa));
  const meneta = Math.max(huomaa, huomaa + hystereesiVali(z));
  z.meneta = meneta;

  const ehdokkaat = [];
  let nykyinenEt = -1, nykyinenP = null;

  for (const p of P) {
    if (!onKohde(p)) continue;
    if (onMakaava(p.id, tMs)) continue;   // kuolemamakuun aikana uhria ei jahdata
    if (onMaalissa(p.id, tMs)) continue;   // maalisuojan aikana ei jahdata; nykyinen kohde pudotetaan (-> toinen kohde tai vaellus)
    if (z.muuttunut && p.id === z.lahdeId) continue;   // muuttunut ei jahtaa omaa lähdepelaajaansa
    let et = etaisyysPelaajaan(dz, p);
    if (et < 0 && ASETUS.ammuttava && !(ASETUS.aidat && z.x <= 13)) et = Math.hypot(p.x - z.x, p.y - z.y);   // kp 19:46 "pitää jatkaa targettausta kun menee esteen taakse": jahtaa lähimpään ruutuun johon pääsee
    if (et < 0) continue;   // yläkerroksessa tai muualla minne zombi ei pääse
    const raja = p.id === z.kohdeId ? meneta : huomaa;
    // kp 19:24 "heti kun on este välissä ei enää targettaa": ammuttavassa näköpiiri mitataan suoraan, ei kävelyreittiä. Kävely kiertää esteen.
    if ((ASETUS.ammuttava ? Math.min(et, Math.hypot(p.x - z.x, p.y - z.y)) : et) > raja) continue;   // näköpiirin ulkopuolella
    // Teleportannut (yli 3 ruutua tikissä = kuoli ja siirtyi ovelle, tai tuli huoneeseen) ei ole kohde ikkunan aikana (684).
    // 811/817 hammennysMs: samasta telestä palannut (<= 3 ruutua lähtöpisteestä) kelpaa kohteeksi heti; muualle hypännyt ei kelpaa ikkunan aikana.
    const l = liike(p.id);
    // kp 2.11. 01:25 'jos teleportin jälkeen ei oo in-range ... teleportti voi viedä zombien viereen': in range on tavallinen kohde. Vain 684 piilottaa hypänneen.
    if (l.hyppy > 3 && !ASETUS.hammennysMs) continue;
    // Jahtaavan raja meneta on 811:ssä 24-38 ruutua eli melkein koko kenttä: hypännyt pitää huomata uudestaan huomaa-rajalla (10-16), muuten zombi tietäisi heti missä hän on.
    if (l.hyppy > 3 && l.lahto && !l.lahto.palasi && Math.max(Math.abs(p.x - l.lahto.x), Math.abs(p.y - l.lahto.y)) > 3 && (ASETUS.ammuttava ? Math.min(et, Math.hypot(p.x - z.x, p.y - z.y)) : et) > huomaa) continue;
    const m = l.s;
    const obj = { ...p, m, et };
    ehdokkaat.push(obj);
    if (p.id === z.kohdeId) { nykyinenEt = et; nykyinenP = obj; }
  }

  if (!ehdokkaat.length) return null;

  // kp 21:54 "menin zombie jono välii ku jahtas toista · ei tullu mun kimppuu": vieressä (BFS <= ASETUS.vieressa, oletus 1) oleva pelaaja
  //   voittaa aina: jahdatessa vaihto heti ilman arvontaa ja ilman reaktioviivettä, jos hän on lähempänä kuin nykyinen kohde;
  //   ilman kohdetta valitaan lähin vieressä oleva (muuten hitain kuten ennen).
  const vieressaRaja = Math.max(0, Number(ASETUS.vieressa ?? 1));
  const vieressa = ehdokkaat.filter(e => e.et <= vieressaRaja).sort((p, q) => p.et - q.et || p.m - q.m || p.id - q.id)[0] || null;

  // 1. Jos zombi jo jahtaa kohdetta ja nykyinen kohde on yhä kelvollinen:
  if (nykyinenP) {
    // kp 23:25 "proximity voittaa aina · eivät seuraa ääntä tarpeeksi · pitää vaikuttaa targettaukseen enemmän": ääni (A) arvioidaan
    //   ENSIN, lähisäännöt (vieressä, puolet lähempänä) vasta sen jälkeen.
    // A) Äänivaihto (kp 19:15): kun jahtaava zombi kuulee uuden äänen pelaajalta B != kohdeId ja B on lähellä (et <= huomaa; huuto x1.5)
    if (Array.isArray(SAILO.aanet) && SAILO.aanet.length) {
      const kestoMs = Math.max(1000, aikaMs(ASETUS.aaniKesto ?? 30000, 30));
      for (let i = SAILO.aanet.length - 1; i >= 0; i--) {
        const a = SAILO.aanet[i];
        if (!a || (tMs != null && tMs - a.alkuMs >= kestoMs) || (k != null && a.k > k)) continue;
        if (a.id === z.kohdeId) continue;
        if (z.muuttunut && a.id === z.lahdeId) continue;
        const b = ehdokkaat.find(e => e.id === a.id);
        if (!b) continue;
        const aaniRaja = Math.round(huomaa * (a.huuto ? 1.5 : 1));
        if (b.et > aaniRaja) continue;

        // Arvonta kerran per uusi ääniviesti (äänen k / alkuMs + zombin n)
        const aaniAvain = a.id + ':' + (a.alkuMs || a.k);
        if (!z._aaniVaihtoArvottu) z._aaniVaihtoArvottu = new Set();
        if (!z._aaniVaihtoArvottu.has(aaniAvain)) {
          z._aaniVaihtoArvottu.add(aaniAvain);
          const perusTn = Array.isArray(ASETUS.aaniVaihtoTn) ? (a.huuto ? ASETUS.aaniVaihtoTn[1] : ASETUS.aaniVaihtoTn[0]) : 0.4;
          const tn = Math.min(Number(ASETUS.aaniVaihtoMax ?? 0.8), (Number(perusTn) || 0.4) * (a.voima || 1));
          const rndAani = arpa(s0 * 3821 + (a.alkuMs || a.k || 0) * 1109 + z.n * 73);
          if (rndAani() < tn) {
            z._vaihdettuKohteeseen = true;
            return b;
          }
        }
      }
    }

    if (vieressa && vieressa.id !== z.kohdeId && vieressa.et < nykyinenEt) {
      z._vaihdettuKohteeseen = true; z._valitonVaihto = true;
      return vieressa;
    }
    // kp 22:19 "purkka korjaus. jos on puolet lähempänä kuin jahdattava esim niin pitäs riittää": pelaaja, jonka BFS-etäisyys on
    //   enintään ASETUS.vaihtoSuhde (0.5) x nykyisen kohteen etäisyys (ja <= huomaa), vie kohteen aina, ilman arvontaa (normaali reaktioviive).
    const vaihtoSuhde = Number(ASETUS.vaihtoSuhde ?? 0.5);
    if (vaihtoSuhde > 0) {
      const puolet = ehdokkaat.filter(e => e.id !== z.kohdeId && e.et <= huomaa && e.et <= nykyinenEt * vaihtoSuhde)
        .sort((p, q) => p.et - q.et || p.m - q.m || p.id - q.id)[0];
      if (puolet) { z._vaihdettuKohteeseen = true; return puolet; }
    }
    // B) Selvästi lähempänä oleva pelaaja B (B <= A - vaihtoEro)
    const vaihtoEro = Math.max(1, Number(ASETUS.vaihtoEro ?? 3));
    const laheisemmat = ehdokkaat.filter(e => e.id !== z.kohdeId && e.et <= huomaa && e.et <= nykyinenEt - vaihtoEro);
    if (laheisemmat.length) {
      laheisemmat.sort((p, q) => p.et - q.et || p.m - q.m || p.id - q.id);
      const parasB = laheisemmat[0];
      const vaihtoVali = Math.max(500, Number(ASETUS.vaihtoVali ?? 3000));
      const pariAvain = z.kohdeId + '->' + parasB.id;
      if (z._viimeVaihtoAvain !== pariAvain || (tMs != null && tMs - (z._viimeVaihtoMs || 0) >= vaihtoVali)) {
        z._viimeVaihtoAvain = pariAvain;
        z._viimeVaihtoMs = tMs || 0;
        const vaihtoTn = Number(ASETUS.vaihtoTn ?? 0.5);
        const kAika = k ?? Math.floor((tMs || 0) / 250);
        const rndVaihto = arpa(s0 * 4787 + Math.floor(kAika / Math.max(1, Math.round(vaihtoVali / 250))) * 1237 + z.n * 67 + parasB.id * 31);
        if (rndVaihto() < vaihtoTn) {
          z._vaihdettuKohteeseen = true;
          return parasB;
        }
      }
    }

    // Jos ei vaihdettu, pidetään nykyinen kohde
    return nykyinenP;
  }

  // 2. Ei nykyistä kohdetta -> vieressä oleva ensin, muuten hitain (pienin liike ikkunassa, tasapelissä pienin id)
  if (vieressa) return vieressa;
  let paras = null;
  for (const e of ehdokkaat) {
    if (!paras || e.m < paras.m) paras = e;
  }
  return paras;
};
const arvoKontaktiRajaMs = (s0, k, zn, pid) => {
  const kiintea = ASETUS.kontakti !== 3 && ASETUS.kontaktiMin === 3 && ASETUS.kontaktiMax === 6;
  const pari = kiintea ? [ASETUS.kontakti, ASETUS.kontakti] : [ASETUS.kontaktiMin ?? ASETUS.kontakti ?? 3, ASETUS.kontaktiMax ?? ASETUS.kontakti ?? 6];
  return Math.max(250, aikaValiltaMs(pari, 3, 6, arpa(s0 * 4999 + Math.floor(k / 16) * 6151 + zn * 97 + (pid || 0))));
};

// Huoneviestien ääniveto (vaeltaessa): aktiiviset äänet kuuloetäisyydellä painottavat vaellussuuntaa vinosti ääntä kohti.
const etsiAani = (z, dz, k, tMs) => {
  const kestoMs = Math.max(1000, aikaMs(ASETUS.aaniKesto ?? 30000, 30));
  const kuulo = Math.max(1, Number(z.kuulo ?? 16));
  const ryhmat = new Map();
  for (let i = SAILO.aanet.length - 1; i >= 0; i--) {
    const a = SAILO.aanet[i];
    if (!a || tMs - a.alkuMs >= kestoMs) { if (a && tMs - a.alkuMs >= kestoMs) SAILO.aanet.splice(i, 1); continue; }
    if (a.k > k) continue;
    if (z.muuttunut && a.id === z.lahdeId) continue;
    const et = etaisyysPelaajaan(dz, a);
    const raja = Math.round(kuulo * (a.huuto ? 1.5 : 1));
    if (et <= 0 || et > raja) continue;
    const teho = (a.voima || 1) * Math.max(0, 1 - (tMs - a.alkuMs) / kestoMs);
    if (teho <= 0.02) continue;
    const av = a.id || (a.y * 1000 + a.x);
    const vanha = ryhmat.get(av);
    if (vanha) {
      vanha.paino = Math.min(3.5, vanha.paino + teho);
      if (a.alkuMs >= vanha.alkuMs) { vanha.x = a.x; vanha.y = a.y; vanha.alkuMs = a.alkuMs; vanha.et = et; }
    } else {
      ryhmat.set(av, { id: a.id, x: a.x, y: a.y, paino: Math.min(3.5, teho), alkuMs: a.alkuMs, et });
    }
  }
  let paras = null;
  for (const r of ryhmat.values()) if (!paras || r.paino > paras.paino || (r.paino === paras.paino && r.et < paras.et)) paras = r;
  return paras;
};

// Vaellus ilman kohdetta: liikkuu muutaman ruudun pätkiä (vaellusAskeleet 2..4, asento 'mv'),
//   seisoo hetken paikallaan (vaellusTauko 2..5 s, asento 'std'), ja jatkaa uuteen suuntaan (mahdollinen ääniveto painottaa vinosti ääntä kohti).
//   Kun äänen paino >= ASETUS.tutkiRaja (1.8), zombi tutkii ääntä ja kävelee BFS-reittiä suoraan äänen lähtöruutuun ilman vaellustaukoja.
// Kohde 5 (kp 18:04, 18:12): aitamekaniikka 817. Palakohtainen HP, isku safe housen tavoin.
const aitaTila = () => {
  if (!ASETUS.aidat) return null;
  const A = SAILO.aidat && typeof SAILO.aidat === 'object' ? SAILO.aidat : (SAILO.aidat = {});
  if (!Array.isArray(A.palat)) {
    A.palat = (ASETUS.aidat.palat || []).map(p => ({ ...p, max: p.hp || ASETUS.aidat.hp || 50 }));
  }
  if (!(A.tuhoutuneetIds instanceof Set)) A.tuhoutuneetIds = new Set();
  if (!(A.tuhoutuneetRuudut instanceof Set)) A.tuhoutuneetRuudut = new Set();
  if (!(A.iskut >= 0)) A.iskut = 0;
  return A;
};
const nollaaAidat = () => {
  const A = aitaTila(); if (!A) return;
  A.palat = (ASETUS.aidat.palat || []).map(p => ({ ...p, max: p.hp || ASETUS.aidat.hp || 50 }));
  A.tuhoutuneetIds.clear(); A.tuhoutuneetRuudut.clear(); A.iskut = 0; A.viime = 0;
  // Palauta spritejen näkyvyys
  try {
    const ids = new Set((ASETUS.aidat.palat || []).map(p => p.id));
    for (const o of e.getRoomObjects(huone, 10) || []) {
      if (!o || !ids.has(o.id)) continue;
      for (const q of (o.visualization && o.visualization.sprites) || []) {
        if (q.alpha === 0) { q.alpha = 255; if (q.increaseUpdateCounter) q.increaseUpdateCounter(); }
      }
    }
  } catch (x) {}
  kitEsteMuisti = null;
  if (ruudukko) { const r = rakenna(); if (r && r.ruudut.length) ruudukko = r; }
};
const paivitaAitaPiilotukset = () => {
  const A = aitaTila(); if (!A || !A.tuhoutuneetIds.size) return;
  try {
    for (const o of e.getRoomObjects(huone, 10) || []) {
      if (!o || !A.tuhoutuneetIds.has(o.id)) continue;
      for (const q of (o.visualization && o.visualization.sprites) || []) {
        if (q.alpha !== 0) { q.alpha = 0; if (q.increaseUpdateCounter) q.increaseUpdateCounter(); }
      }
    }
  } catch (x) {}
};
let aitaIskut = null, aitaAsti = 0, aitaPaalla = false;
const aitaSavy = (vari) => {
  const A = aitaTila(); if (!A) return;
  try {
    const ids = new Set((ASETUS.aidat.palat || []).map(p => p.id));
    for (const o of e.getRoomObjects(huone, 10) || []) {
      if (!o || !ids.has(o.id) || A.tuhoutuneetIds.has(o.id)) continue;
      for (const q of (o.visualization && o.visualization.sprites) || []) {
        if (q.alpha !== 255 || q.blendMode === 'add') continue;
        if (q.color !== vari) { q.color = vari; if (q.increaseUpdateCounter) q.increaseUpdateCounter(); }
      }
    }
  } catch (x) {}
};
const aitaValahdys = (nyt) => {
  const A = aitaTila(); if (!A) return;
  if (aitaIskut != null && A.iskut > aitaIskut) aitaAsti = nyt + Math.max(50, Number(ASETUS.aidat.valahdysMs) || 300);
  aitaIskut = A.iskut;
  if (nyt < aitaAsti) { aitaPaalla = true; aitaSavy(Math.floor(nyt / 120) % 2 ? 0xff9090 : 0xff2a2a); }
  else if (aitaPaalla) { aitaPaalla = false; aitaSavy(0xffffff); }
};
const kohtiAitaa = (k, tMs, tikki, z, varattu, s0, a, kentat) => {
  const AI = ASETUS.aidat; if (!AI || !ruudukko || z.muuttunut) return false;
  const AT = aitaTila(); if (!AT) return false;
  // kp 19:10 "jäi vasemmalle vaa seisoo": portin 13,28 takana on este, joten yhden palan tuho ei aina avaa reittiä. Hakataan niin kauan kuin safe houselle ei ole reittiä.
  const { W, H, ok } = ruudukko, SH0 = ASETUS.safeHouse;
  if (SH0 && Array.isArray(SH0.ruudut)) { let d0 = kentat && kentat.get('sh'); if (!d0) { d0 = bfsKentta(W, H, ok, SH0.ruudut.filter(r => Array.isArray(r)).map(r => ({ x: r[0], y: r[1] }))).d; if (kentat) kentat.set('sh', d0); } if (d0[z.y * W + z.x] >= 0) return false; }
  const hr = (AI.hyokkaysRuudut || []).filter(r => Array.isArray(r) && ok[r[1] * W + r[0]] && AT.palat.some(p => p.hp > 0 && p.x === r[0] + r[2] && p.y === r[1] + r[3]));
  if (!hr.length) return false;

  let da = kentat && kentat.get('aita');
  if (!da) { da = bfsKentta(W, H, ok, hr.map(r => ({ x: r[0], y: r[1] }))).d; if (kentat) kentat.set('aita', da); }
  const nyt = da[z.y * W + z.x]; if (nyt < 0) return false;

  z.vAsk = 0; z.vTauko = 0; z.vTaukoMs = 0; z.vTaukoAsti = 0; z.vDx = 0; z.vDy = 0;
  if (nyt > 0) {
    let paras = null;
    for (const [dx, dy] of NAAP) {
      const x = z.x + dx, y = z.y + dy, j = y * W + x;
      if (x < 0 || y < 0 || x >= W || y >= H || da[j] < 0 || varattu.has(j) || !(da[j] < nyt)) continue;
      if (a && x === a.x && y === a.y) continue;
      if (dx !== 0 && dy !== 0 && (!ok[z.y * W + x] || !ok[y * W + z.x])) continue;
      if (!paras || da[j] < paras.d) paras = { x, y, d: da[j], dx, dy };
    }
    z.aita = 'kulkee';
    if (paras) { z.x = paras.x; z.y = paras.y; z.suunta = suunnaksi(paras.dx, paras.dy); asetaAskelAika(z, s0, k, tMs, tikki); return true; }
    z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki; return true;
  }

  // perillä hyökkäysruudussa: etsi kohdepala ja iske
  const r = hr.find(q => q[0] === z.x && q[1] === z.y);
  if (r && (r[2] || r[3])) z.suunta = suunnaksi(Math.sign(r[2] || 0), Math.sign(r[3] || 0));
  z.aita = 'iskee'; z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki;

  const iskuMs = Math.max(tikki, Number(AI.iskuMs) || 1000);
  if (!SYNK.seuraa() && tMs - (z.aitaIsku ?? -1e15) >= iskuMs) {
    z.aitaIsku = tMs;
    // Etsi pala johon isketään (esim. ruudussa z.x+r[2], z.y+r[3] tai lähin ehjä pala)
    const tx = z.x + (r ? r[2] : 1), ty = z.y + (r ? r[3] : 0);
    const pala = AT.palat.find(p => (p.x === tx && p.y === ty && p.hp > 0)) || AT.palat.find(p => p.hp > 0);
    if (pala) {
      pala.hp = Math.max(0, pala.hp - Math.max(0, Number(AI.vahinko) || 1));
      AT.iskut++; AT.viime = tMs;
      if (pala.hp <= 0) {
        AT.tuhoutuneetIds.add(pala.id);
        AT.tuhoutuneetRuudut.add(pala.x + ',' + pala.y);
        lokiin({ aitaTuhoutui: pala.id, x: pala.x, y: pala.y, iskut: AT.iskut });
        kitEsteMuisti = null;
        if (ruudukko) { const uusiR = rakenna(); if (uusiR && uusiR.ruudut.length) ruudukko = uusiR; }
      }
    }
  }
  return true;
};

// Vaihe 1c: safe house kohteettoman zombin oletustavoitteena (ASETUS.safeHouse; 684: null -> false heti, vaellus ennallaan).
//   true = tämä tikki hoidettiin (askel kohti tai isku), false = ei safe housea / ei reittiä -> tavallinen vaellus.
//   Deterministinen kuten jahti: sama BFS-kenttä, NAAP-järjestys ja varattu-joukko kaikilla. Isku (HP) vain auktoriteetilla (!SYNK.seuraa()).
const safeHouseTila = () => { if (!ASETUS.safeHouse) return null; const S = SAILO.safeHouse && typeof SAILO.safeHouse === 'object' ? SAILO.safeHouse : (SAILO.safeHouse = {});
  const max = Math.max(1, Number(ASETUS.safeHouse.hp) || 100); if (!(S.max > 0)) S.max = max; if (!(S.hp >= 0)) S.hp = max; if (!(S.iskut >= 0)) S.iskut = 0; return S; };
let shLohkoMuisti = null;
const shLohkot = (SH) => { if (shLohkoMuisti && shLohkoMuisti.SH === SH) return shLohkoMuisti.l;   // kierrossa rakennuksen ympäri, noin 4 ruutua lohkossa
  const r = SH.ruudut.filter(q => Array.isArray(q)).map(q => ({ x: q[0], y: q[1] })), n = r.length || 1, cx = r.reduce((a, q) => a + q.x, 0) / n, cy = r.reduce((a, q) => a + q.y, 0) / n;
  r.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
  const l = []; for (let i = 0; i < r.length; i += 4) l.push(r.slice(i, i + 4)); shLohkoMuisti = { SH, l }; return l; };
const kohtiSafeHousea = (k, tMs, tikki, z, varattu, s0, a, kentat) => {
  const SH = ASETUS.safeHouse; if (!SH || !Array.isArray(SH.ruudut) || !SH.ruudut.length || !ruudukko || z.muuttunut) return false;
  const { W, H, ok } = ruudukko;
  const lohkot = shLohkot(SH), li = lohkot.length ? z.n % lohkot.length : -1;
  let ds = null;
  if (li >= 0) { const avain = 'sh' + li; ds = kentat && kentat.get(avain); if (!ds) { ds = bfsKentta(W, H, ok, lohkot[li]).d; if (kentat) kentat.set(avain, ds); } if (ds[z.y * W + z.x] < 0) ds = null; }
  if (!ds) ds = kentat && kentat.get('sh');
  if (!ds) { ds = bfsKentta(W, H, ok, SH.ruudut.filter(r => Array.isArray(r)).map(r => ({ x: r[0], y: r[1] }))).d; if (kentat) kentat.set('sh', ds); }
  const nyt = ds[z.y * W + z.x]; if (nyt < 0) { z.safe = null; return false; }   // ei reittiä / yksikään ruutu ei kelpaa
  z.vAsk = 0; z.vTauko = 0; z.vTaukoMs = 0; z.vTaukoAsti = 0; z.vDx = 0; z.vDy = 0;
  if (nyt > Math.max(0, Number(SH.etaisyys) || 0)) {
    let paras = null;
    for (const [dx, dy] of NAAP) {
      const x = z.x + dx, y = z.y + dy, j = y * W + x;
      if (x < 0 || y < 0 || x >= W || y >= H || ds[j] < 0 || varattu.has(j) || !(ds[j] < nyt)) continue;
      if (a && x === a.x && y === a.y) continue;
      if (dx !== 0 && dy !== 0 && (!ok[z.y * W + x] || !ok[y * W + z.x])) continue;
      if (!paras || ds[j] < paras.d) paras = { x, y, d: ds[j], dx, dy };
    }
    z.safe = 'kulkee';
    if (paras) { z.x = paras.x; z.y = paras.y; z.suunta = suunnaksi(paras.dx, paras.dy); asetaAskelAika(z, s0, k, tMs, tikki); return true; }
    z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki; return true;   // tukossa (toinen zombi edessä): odottaa paikallaan
  }
  // perillä: kääntyy seinää kohti ja iskee (iskuMs välein); seisoo ('std')
  const r = SH.ruudut.find(q => Array.isArray(q) && q[0] === z.x && q[1] === z.y) || SH.ruudut.reduce((b, q) => (Array.isArray(q) && (!b || Math.hypot(q[0] - z.x, q[1] - z.y) < Math.hypot(b[0] - z.x, b[1] - z.y)) ? q : b), null);
  if (r && (r[2] || r[3])) z.suunta = suunnaksi(Math.sign(r[2] || 0), Math.sign(r[3] || 0));
  z.safe = 'iskee'; z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki;
  const S = safeHouseTila(), iskuMs = Math.max(tikki, Number(SH.iskuMs) || 1000);
  if (S && !SYNK.seuraa() && tMs - (z.shIsku ?? -1e15) >= iskuMs) {
    z.shIsku = tMs;
    const ennen = S.hp; S.hp = Math.max(0, S.hp - Math.max(0, Number(SH.vahinko) || 1)); S.iskut++; S.viime = tMs; S.ix = z.x; S.iy = z.y;
    if (ennen > 0 && S.hp <= 0) lokiin({ safeHouse: 'HP 0', iskut: S.iskut });
  }
  return true;
};
const vaella = (k, tMs, tikki, z, dz, varattu, s0, a, kentat) => {
  const rnd = arpa(s0 * 1009 + k * 9176 + z.n * 37 + (z.askelNro || 0) * 19);
  const aani = dz ? etsiAani(z, dz, k, tMs) : null;
  z.aaniKohde = aani ? { x: aani.x, y: aani.y, paino: Math.round(aani.paino * 100) / 100 } : null;

  const tutkiRaja = Number(ASETUS.tutkiRaja ?? 1.8);
  const tutkiEtaisyys = Number(ASETUS.tutkiEtaisyys ?? 2);
  const onTutkinta = !!(aani && aani.paino >= tutkiRaja);
  const onHammennys = !z.muuttunut && !SYNK.seuraa() && (z.hammennysAsti || 0) > tMs;
  // kp 2.11. 01:20 'toi randomisti liikkumine on iha tyhmä et ne ravaa ees taas': hämmentynyt seisoo paikallaan oman arpansa ajan.
  if (onHammennys) { z.safe = null; z.vDx = 0; z.vDy = 0; z.vAsk = 0; asetaAskelAika(z, s0, k, tMs, tikki); return; }
  if (!onTutkinta && !onHammennys) {
    if (kohtiAitaa(k, tMs, tikki, z, varattu, s0, a, kentat)) return;
    if (kohtiSafeHousea(k, tMs, tikki, z, varattu, s0, a, kentat)) return;
  }   // vaihe 1c (811): oletustavoite, ks. HUONEET[811].safeHouse

  if ((z.vTaukoAsti || 0) > tMs) {
    if (onTutkinta || onHammennys) {
      // tutkiRaja ylittävä ääni tai hämmennys katkaisee käynnissä olevan vaellustauon heti
      z.vTaukoAsti = 0;
      z.vTaukoMs = 0;
      z.vTauko = 0;
    } else {
      // Mikä tahansa ääni (paino >= 1) lyhentää käynnissä olevaa vaellustaukoa
      if (aani && aani.paino >= 1.0 && z.vTaukoAsti - tMs > 1250 && z._aaniLyh !== aani.alkuMs) {
        z._aaniLyh = aani.alkuMs;
        z.vTaukoAsti = tMs + Math.max(tikki, Math.round((z.vTaukoAsti - tMs) * 0.45 / tikki) * tikki);
      }
      if (z.vTaukoAsti > tMs) {
        z.vTaukoMs = z.vTaukoAsti - tMs;
        z.vTauko = Math.ceil(z.vTaukoMs / 1000);
        z.seuraavaAskelMs = tMs + tikki;
        z.piirtoAskelMs = tikki;
        return;   // seisoo paikallaan -> px === x, py === y -> asento 'std'
      }
    }
  }
  z.vTaukoMs = 0; z.vTauko = 0; z.vTaukoAsti = 0;

  const { W, H, ok } = ruudukko, ehdokkaat = [];
  for (const [dx, dy] of NAAP) {
    const x = z.x + dx, y = z.y + dy, j = y * W + x;
    if (x < 0 || y < 0 || x >= W || y >= H || !ok[j] || varattu.has(j)) continue;
    if (a && x === a.x && y === a.y) continue;
    if (dx !== 0 && dy !== 0 && (!ok[z.y * W + x] || !ok[y * W + z.x])) continue;
    ehdokkaat.push({ x, y, dx, dy });
  }
  if (!ehdokkaat.length) {
    z.vAsk = 0; z.vDx = 0; z.vDy = 0;
    const taukoMs = arvoTaukoMs(rnd);
    z.vTaukoAsti = tMs + taukoMs; z.vTaukoMs = taukoMs; z.vTauko = Math.ceil(taukoMs / 1000);
    z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki;
    return;
  }

  // "Tutkiminen": kun ryhmän paino >= ASETUS.tutkiRaja (oletus 1.8), vaeltava zombi kävelee REITTIÄ PITKIN
  // (sama BFS-kenttä kentta(aani.x, aani.y)) kohti äänen LÄHTÖRUUTUA (ei pelaajaa) vaellusnopeudella,
  // ilman vaellustaukoja, kunnes on <= 2 ruudun päässä siitä tai ääni hiipuu alle rajan.
  if (onTutkinta) {
    const avain = 'a:' + aani.x + ',' + aani.y;
    let da = kentat && kentat.get(avain);
    if (!da) { da = kentta(aani.x, aani.y); if (kentat) kentat.set(avain, da); }
    const nytD = da[z.y * W + z.x];

    if (nytD > tutkiEtaisyys) {
      let paras = null;
      for (const e of ehdokkaat) {
        const d = da[e.y * W + e.x];
        if (d >= 0 && (nytD < 0 || d < nytD) && (!paras || d < paras.d)) paras = { ...e, d };
      }
      if (paras) {
        z.vDx = paras.dx; z.vDy = paras.dy;
        z.x = paras.x; z.y = paras.y; z.suunta = suunnaksi(paras.dx, paras.dy);
        z.vAsk = 0; // tutkiessa ei vaellusaskelpätkiä eikä taukoja
        z.vTaukoAsti = 0; z.vTaukoMs = 0; z.vTauko = 0;
        asetaAskelAika(z, s0, k, tMs, tikki);
        return;
      }
    }
    // Jos etäisyys on jo <= tutkiEtaisyys (2) tai reittiä ei löydy, jatketaan normaalilla vaelluksella
  }

  if (!(z.vAsk > 0)) {
    z.vAsk = lukuValilta(ASETUS.vaellusAskeleet, 2, 4, rnd);
    z.vDx = 0; z.vDy = 0;
  }

  let valittu = (z.vDx || z.vDy) ? ehdokkaat.find(e => e.dx === z.vDx && e.dy === z.vDy) : null;
  if (!valittu) {
    const vastasuunta = (z.suunta + 4) & 7;
    const muut = ehdokkaat.filter(e => suunnaksi(e.dx, e.dy) !== vastasuunta);
    const joukko = muut.length ? muut : ehdokkaat;
    if (aani && joukko.length > 1) {
      const avain = 'a:' + aani.x + ',' + aani.y;
      let da = kentat && kentat.get(avain);
      if (!da) { da = kentta(aani.x, aani.y); if (kentat) kentat.set(avain, da); }
      const nytD = da[z.y * W + z.x], veto = Math.min(3, aani.paino);
      const suoraDx = Math.sign(aani.x - z.x), suoraDy = Math.sign(aani.y - z.y);
      let summa = 0;
      const painot = joukko.map(e => {
        const d = da[e.y * W + e.x];
        let w = 1;
        if (d >= 0 && nytD >= 0) {
          if (d < nytD) {
            // Vinosti ääntä kohti (sivuviistoon lähestyvä askel) painottuu vahvimmin, jotta liike on kaartamista eikä suoraa jahtia
            const vino = (e.dx !== suoraDx || e.dy !== suoraDy);
            w = (1 + veto * 5) * (vino ? 1.3 : 0.95);
          } else if (d === nytD) {
            w = 1 + veto * 0.65;
          } else {
            w = Math.max(0.05, 1 - veto * 0.6);
          }
        }
        summa += w;
        return w;
      });
      let r = rnd() * summa;
      valittu = joukko[joukko.length - 1];
      for (let i = 0; i < joukko.length; i++) { r -= painot[i]; if (r <= 0) { valittu = joukko[i]; break; } }
    } else {
      valittu = joukko[Math.floor(rnd() * joukko.length)];
    }
    z.vDx = valittu.dx; z.vDy = valittu.dy;
  }
  z.x = valittu.x; z.y = valittu.y; z.suunta = suunnaksi(valittu.dx, valittu.dy);
  z.vAsk--;
  asetaAskelAika(z, s0, k, tMs, tikki);
  if (z.vAsk <= 0) {
    z.vDx = 0; z.vDy = 0;
    if (!onHammennys) {
      const taukoMs = arvoTaukoMs(rnd);
      const askelLoppuMs = Math.ceil(z.seuraavaAskelMs / tikki) * tikki;
      z.vTaukoAsti = askelLoppuMs + taukoMs;
    }
  }
};

// Spawn ilman kiinteitä pisteitä: kävelykelpoinen lattiaruutu mahdollisimman kaukana kaikista pelaajista (BFS-reittietäisyys),
//   ei ovelle eikä alle ASETUS.oviEtaisyys ruudun päähän ovesta, deterministisesti siemenestä + tikistä.
// kp 30.10. 18:59 "tuol on alue mihin ei sais spawnata zombeja" (osoitti Mesa Escopeta 446609 @ 22,37): ASETUS.eiSpawnia = [x0, y0, x1, y1] -suorakaiteet.
const eiSpawnia = (x, y) => (Array.isArray(ASETUS.eiSpawnia) ? ASETUS.eiSpawnia : []).some(r => Array.isArray(r) && x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3]);
const eiZombeja = (x, y) => {
  const lista = Array.isArray(ASETUS.eiZombeja) ? ASETUS.eiZombeja : (Array.isArray(ASETUS.eiSpawnia) ? ASETUS.eiSpawnia : []);
  return lista.some(r => Array.isArray(r) && x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3]);
};
const kaukainen = (P, rnd, varattu) => {
  if (ASETUS.vaiheet) return (LZ() && LZ().syntyRuutu(ruudukko, rnd, varattu)) || null;   // 1167: vain pimeä ruutu
  const { W, H, ok, ruudut, ovi, dOvi } = ruudukko, a = ansaRuutu(), minOvi = Math.max(1, Number(ASETUS.oviEtaisyys) || 0);
  let ehdokkaat = ruudut.filter(i => {
    const x = i % W, y = (i - x) / W;
    if (a && x === a.x && y === a.y) return false;
    if (ovi && x === ovi.x && y === ovi.y) return false;
    if (eiSpawnia(x, y)) return false;
    return true;
  });
  if (!ehdokkaat.length) ehdokkaat = ruudut.slice();
  if (dOvi) {
    const kauasOvesta = ehdokkaat.filter(i => dOvi[i] >= minOvi);
    if (kauasOvesta.length) ehdokkaat = kauasOvesta;
    else {
      let maxOvi = -1; for (const i of ehdokkaat) if (dOvi[i] > maxOvi) maxOvi = dOvi[i];
      if (maxOvi > 0) ehdokkaat = ehdokkaat.filter(i => dOvi[i] >= Math.max(1, maxOvi - 2));
    }
  }
  if (varattu && varattu.size) {
    const vapaat = ehdokkaat.filter(i => !varattu.has(i));
    if (vapaat.length) ehdokkaat = vapaat;
  }
  const pimeat = ehdokkaat.filter(i => !onValaistu(i % W, (i - i % W) / W, P));
  if (pimeat.length) ehdokkaat = pimeat;
  const K = (P || []).filter(onKohde), lahteet = K.length ? K : (P || []);
  const { d: dP, lahteita } = bfsKentta(W, H, ok, lahteet);
  if (!lahteita) {
    const v = ehdokkaat[Math.floor(rnd() * ehdokkaat.length)];
    return { x: v % W, y: (v - v % W) / W };
  }
  const pisteet = ehdokkaat.map(i => [dP[i], i]);
  pisteet.sort((p, q) => q[0] - p[0] || p[1] - q[1]);   // suurin reittietäisyys ensin, tasapelissä ruutuindeksi
  const maxD = pisteet[0][0], kaukana = Math.max(1, Number(ASETUS.kaukana) || 10), hajonta = Math.max(0, Number(ASETUS.hajonta ?? 3));
  const raja = Math.max(Math.min(kaukana, maxD), maxD - hajonta);
  const joukko = pisteet.filter(p => p[0] >= raja);
  const valinta = joukko.length ? joukko : pisteet.slice(0, Math.min(20, pisteet.length));
  const v = valinta[Math.floor(rnd() * valinta.length)][1];
  return { x: v % W, y: (v - v % W) / W };
};

// ---- Värilammikko (per pelaaja, irti muuttuneista) ja muuttunut zombi (kiinni jääneestä pelaajasta)
// kp 30.10. 19:18: SAILO.lammikot = viimeisin lammikko per pelaaja (kiinnijääntiruutu, väri), näkyy kaikille (myös itselle),
//   korvautuu saman pelaajan seuraavalla kuolemalla, ja katoaa VAIN kun pelaaja ei enää ole huoneessa (pelaajat() ei sisällä id:tä).
const paivitaLammikot = (P) => {
  if (!Array.isArray(SAILO.lammikot)) SAILO.lammikot = [];
  if (Array.isArray(P)) {
    const lasna = new Set(P.map(p => p && p.id));
    SAILO.lammikot = SAILO.lammikot.filter(l => l && lasna.has(l.lahdeId ?? l.id));
  }
  tila.muuttuneet = SAILO.muuttuneet;
  tila.lammikot = SAILO.lammikot;
};
const luoLammikko = (x, y, zn, kp, k, tMs, s0) => {
  const rnd = arpa(s0 * 8191 + k * 3517 + zn * 271 + (kp.id || 0) * 53);
  const paletti = Array.isArray(ASETUS.lammikkoVarit) && ASETUS.lammikkoVarit.length ? ASETUS.lammikkoVarit : ['#b01212', '#6fcf3a'];
  const vari = String(paletti[Math.floor(rnd() * paletti.length)]);
  const pisarat = [{ dx: (rnd() - 0.5) * 0.1, dy: (rnd() - 0.5) * 0.1, r: 0.28 + rnd() * 0.08, a: 0.82 }];
  const n = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const kulma = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.7, et = 0.14 + rnd() * 0.22;
    pisarat.push({ dx: Math.cos(kulma) * et, dy: Math.sin(kulma) * et, r: 0.07 + rnd() * 0.1, a: 0.65 + rnd() * 0.2 });
  }
  return { id: kp.id, lahdeId: kp.id, lahdeNimi: kp.nimi || null, n: zn, x, y, vari, pisarat, syntyK: k, syntyMs: tMs };
};
const luoMuuttunut = (kp, suunta, k, tMs, tikki, s0, P) => {
  const lahdeId = kp && (kp.id ?? kp.lahdeId);
  if (!lahdeId) return null;
  if (ruudukko && ruudukko.ok && Number.isFinite(kp.x) && !ruudukko.ok[Math.round(kp.y) * ruudukko.W + Math.round(kp.x)]) return null;   // kp 21:04: ei muuttunutta kielletylle alueelle
  if (SAILO.muuttuneet.some(m => m.lahdeId === lahdeId && m.synty === k)) return null;
  // kp 30.10. 18:58 & 19:18: yksi muuttunut per pelaaja ja yksi lammikko per pelaaja; uusi kuolema korvaa saman pelaajan vanhan
  const zn = kp.zn || (++SAILO.seuraavaMuuttunutN);
  let lm = kp.lammikko || null;
  if (!lm) {
    lm = luoLammikko(kp.x, kp.y, zn, kp, k, tMs, s0);
    if (!Array.isArray(SAILO.lammikot)) SAILO.lammikot = [];
    SAILO.lammikot = SAILO.lammikot.filter(l => l && (l.lahdeId ?? l.id) !== lahdeId);
    SAILO.lammikot.push(lm);
  }

  SAILO.muuttuneet = SAILO.muuttuneet.filter(m => m.lahdeId !== lahdeId);
  const maxM = Math.max(1, Math.floor(Number(ASETUS.muuttuneitaMax ?? 4)));
  while (SAILO.muuttuneet.length >= maxM) SAILO.muuttuneet.shift();
  const m = rakennaMuuttunut(kp, lahdeId, suunta, k, tMs, tikki, s0, lm, zn);
  SAILO.muuttuneet.push(m);
  paivitaLammikot(P);
  return m;
};
// Sivuvaikutukseton rakentaja (synkka käyttää samaa: sama siemen -> sama asu ja arvot kuin johtajalla).
const rakennaMuuttunut = (kp, lahdeId, suunta, k, tMs, tikki, s0, lm, zn) => {
  const siemen = (s0 * 4093 + k * 1301 + (lahdeId || 0) * 89 + zn) >>> 0;
  const huomaa = arvoHuomaa(s0, k, zn), luovutus = arvoLuovutus(s0, k, zn), kuulo = arvoKuulo(s0, k, zn);
  const alkuTaukoMs = 1000;
  const m = {
    n: zn, muuttunut: true, tyyppi: 'muuttunut',
    lahdeId, lahdeNimi: kp.nimi || null, nimi: 'Muuttunut ' + (kp.nimi || ('#' + lahdeId)),
    figuuri: zombifioiAsu(kp.figuuri || figuuri, siemen),
    x: kp.x, y: kp.y, px: kp.x, py: kp.y, kuoli: -1, synty: k, syntyMs: tMs, suunta: (suunta ?? kp.suunta) ?? 4,
    huomaa, luovutus, meneta: huomaa + luovutus, kuulo,
    reaktio: 0, reaktioMs: 0, reaktioAsti: 0,
    hammennysAsti: 0, hammennysKesto: 0, hammennysKohdeId: null,
    kohdeId: null, kohde: null,
    vAsk: 0, vTauko: Math.ceil(alkuTaukoMs / 1000), vTaukoMs: alkuTaukoMs, vTaukoAsti: tMs + alkuTaukoMs, vDx: 0, vDy: 0,
    kontaktit: {}, kontaktiId: null, kontakti: 0, kontaktiRaja: 0, kontaktiMs: 0, kontaktiRajaMs: 0, syoId: null, syoAstiMs: 0,
    lammikko: lm,
  };
  alustaNopeus(m, s0, k, tMs, tikki);
  return m;
};

// ---- simulaatio (deterministinen)
const perusSiemen = () => Number(ASETUS.siemen) || huone || 684;
// kp 19:27: tavallisten zombien määrä kasvaa pelaajamäärän mukaan: maaraPohja (2) + kohteet, min maaraMin (3), max maaraMax (8)
const laskeMaara = (P) => {
  const pohja = Number(ASETUS.maaraPohja ?? 2);
  const min = Math.max(1, Number(ASETUS.maaraMin ?? 3));
  const max = Math.max(min, Number(ASETUS.maaraMax ?? 8));
  const nKohde = Array.isArray(P) ? P.filter(onKohde).length : 0;
  return Math.max(min, Math.min(max, Math.floor(pohja + nKohde)));
};
const luoPerusZombi = (n, eSynty, P, k0, tMs, tikki, s0, varattu) => {
  const { W } = ruudukko;
  const r = kaukainen(P, arpa(s0 * 7919 + eSynty * 101 + n), varattu);
  if (!r) return null;
  varattu.add(r.y * W + r.x);
  return rakennaPerusZombi(n, eSynty, r, tMs, tikki, s0);
};
// Sivuvaikutukseton rakentaja (synkka: seuraaja luo johtajan snapshotista puuttuvan zombin annettuun ruutuun r = {x, y}).
const rakennaPerusZombi = (n, eSynty, r, tMs, tikki, s0) => {
  const huomaa = arvoHuomaa(s0, eSynty, n), luovutus = arvoLuovutus(s0, eSynty, n), kuulo = arvoKuulo(s0, eSynty, n);
  const taukoMs = (n % 3) * 1000;
  const zo = {
    n, muuttunut: false, tyyppi: 'perus', x: r.x, y: r.y, px: r.x, py: r.y, kuoli: -1, synty: eSynty, syntyMs: tMs, suunta: 4,
    odottaaSynkkaa: null, poistumassa: false,
    huomaa, luovutus, meneta: huomaa + luovutus, kuulo,
    reaktio: 0, reaktioMs: 0, reaktioAsti: 0,
    hammennysAsti: 0, hammennysKesto: 0, hammennysKohdeId: null,
    kohdeId: null, kohde: null,
    vAsk: 0, vTauko: n % 3, vTaukoMs: taukoMs, vTaukoAsti: tMs + taukoMs, vDx: 0, vDy: 0,
    kontaktit: {}, kontaktiId: null, kontakti: 0, kontaktiRaja: 0, kontaktiMs: 0, kontaktiRajaMs: 0, syoId: null,
  };
  alustaNopeus(zo, s0, eSynty, tMs, tikki);
  return zo;
};
const synkkaaZombi = (z, eSynk, P, k, tMs, tikki, s0, varattu) => {
  const { W } = ruudukko;
  varattu.delete(z.y * W + z.x);
  const r = kaukainen(P, arpa(s0 * 7919 + eSynk * 101 + z.n), varattu);
  varattu.add(r.y * W + r.x);
  const huomaa = arvoHuomaa(s0, eSynk, z.n), luovutus = arvoLuovutus(s0, eSynk, z.n), kuulo = arvoKuulo(s0, eSynk, z.n);
  const taukoMs = (z.n % 3) * 1000;
  z.x = z.px = r.x; z.y = z.py = r.y; z.kuoli = -1; z.syo = false; z.syoId = null; z.syoAstiMs = 0;
  z.synty = eSynk; z.syntyMs = tMs; z.suunta = 4; z.odottaaSynkkaa = null;
  z.huomaa = huomaa; z.luovutus = luovutus; z.meneta = huomaa + hystereesiVali(z); z.kuulo = kuulo;
  z.reaktio = 0; z.reaktioMs = 0; z.reaktioAsti = 0;
  z.hammennysAsti = 0; z.hammennysKesto = 0; z.hammennysKohdeId = null;
  z.kohdeId = null; z.kohde = null;
  z.vAsk = 0; z.vTauko = z.n % 3; z.vTaukoMs = taukoMs; z.vTaukoAsti = tMs + taukoMs; z.vDx = 0; z.vDy = 0;
  z.kontaktit = {}; z.kontaktiId = null; z.kontakti = 0; z.kontaktiRaja = 0; z.kontaktiMs = 0; z.kontaktiRajaMs = 0;
  delete z._asu;
  alustaNopeus(z, s0, eSynk, tMs, tikki);
};
const synkkaaPimeatZombit = (Z, P, k) => {
  if (!ruudukko || !Array.isArray(Z)) return;
  if (SYNK.seuraa()) return;   // synkka: seuraaja ottaa sijainnit johtajan snapshotista, ei oma epookkisynkka
  const tikki = Math.max(50, Number(ASETUS.tikki) || 250), tMs = (k ?? 0) * tikki;
  const { W } = ruudukko, s0 = perusSiemen(), varattu = new Set();
  for (const z of Z.concat(SAILO.muuttuneet || [])) if (z && (z.kuoli < 0 || (z.syo && tMs < (z.syoAstiMs || 0)))) varattu.add(z.y * W + z.x);
  for (const z of Z) {
    if (!z || z.muuttunut || z.odottaaSynkkaa == null) continue;
    if (z.kuoli >= 0 || (z.syo && tMs < (z.syoAstiMs || 0))) continue;
    if (onValaistu(z.x, z.y, P)) continue;
    synkkaaZombi(z, z.odottaaSynkkaa, P, k, tMs, tikki, s0, varattu);
  }
};
const sopeutaMaara = (Z, P, k) => {
  if (!ruudukko || !Array.isArray(Z)) return;
  if (ASETUS.vaiheet) {   // 1167: päivällä ei zombeja; yöllä uusia vain kun joku on ulkona; seuraaja noudattaa vain johtajan snapshotia
    if (SYNK.seuraa()) return;
    const lz = LZ();
    if (!lz || !lz.yo()) { if (lz && lz.palaa && lz.palaa()) return; Z.length = 0; SAILO.lammikot = []; tila.lammikot = SAILO.lammikot; return; }   // 1167: aamulla zombit palavat ennen katoamista
    if (!(P || []).some(onKohde)) return;
    const tavoite = laskeMaara(P), tikki0 = Math.max(50, Number(ASETUS.tikki) || 250), varattu = new Set();
    ASETUS.maara = tavoite;
    for (const z of Z) if (z && z.kuoli < 0) varattu.add(z.y * ruudukko.W + z.x);
    const kaytossa = new Set(Z.map(z => z.n));
    for (let n = 0; Z.length < tavoite; n++) if (!kaytossa.has(n)) { const uz = luoPerusZombi(n, k, P, k, (k ?? 0) * tikki0, tikki0, perusSiemen(), varattu); if (!uz) break; Z.push(uz); }   // 1167: ei pimeää ruutua -> ei syntyä
    return;
  }
  if (ASETUS.aallot) { if (AMMUNTA) AMMUNTA.aaltoTick(Z, P, k); return; }   // 811: L4K-aallot määräävät zombit
  // synkka: seuraaja noudattaa johtajan zombimäärää (muuten oma laskeMaara(P) voisi poiketa ja zombeja vilkkuisi sisään/ulos)
  const tavoite = (SYNK.seuraa() && SY.maara >= 1) ? SY.maara : laskeMaara(P);
  ASETUS.maara = tavoite;
  const tikki = Math.max(50, Number(ASETUS.tikki) || 250), tMs = (k ?? 0) * tikki;
  const { W } = ruudukko, s0 = perusSiemen();

  if (Z.length <= tavoite) {
    for (const z of Z) if (z) z.poistumassa = false;
  }
  if (Z.length < tavoite) {
    const varattu = new Set();
    for (const z of Z.concat(SAILO.muuttuneet || [])) if (z && (z.kuoli < 0 || (z.syo && tMs < (z.syoAstiMs || 0)))) varattu.add(z.y * W + z.x);
    const kaytossa = new Set(Z.map(z => z.n));
    let seurN = 0;
    while (Z.length < tavoite) {
      while (kaytossa.has(seurN)) seurN++;
      kaytossa.add(seurN);
      Z.push(luoPerusZombi(seurN, k || SAILO.E || 0, P, k, tMs, tikki, s0, varattu));
    }
    return;
  }

  // Kun määrä pienenee: ylimääräiset (suurin n ensin) merkitään poistumaan, mutta poistetaan vasta kun
  //   zombi on pimeässä (!onValaistu) JA ei jahtaa ketään (kohdeId == null) eikä ole syömässä.
  const jarj = [...Z].sort((a, b) => b.n - a.n);
  const ylim = Z.length - tavoite;
  for (let i = 0; i < jarj.length; i++) jarj[i].poistumassa = i < ylim;

  for (let i = 0; i < jarj.length && Z.length > tavoite; i++) {
    const z = jarj[i];
    if (!z.poistumassa) continue;
    if (z.kohdeId != null && (!Array.isArray(P) || !P.some(p => p && p.id === z.kohdeId && onKohde(p)))) {
      z.kohdeId = null; z.kohde = null;
    }
    if (z.kohdeId != null || z.kuoli >= 0 || (z.syo && tMs < (z.syoAstiMs || 0))) continue;
    if (onValaistu(z.x, z.y, P)) continue;
    const idx = Z.indexOf(z);
    if (idx >= 0) Z.splice(idx, 1);
  }
};
const synny = (e1, P, k0) => {
  if (ASETUS.aallot || ASETUS.vaiheet) return [];   // 811: aallot synnyttävät (AMMUNTA.aaltoTick); 1167: sopeutaMaara
  const s0 = perusSiemen(), varattu = new Set(), z = [];
  const tikki = Math.max(50, Number(ASETUS.tikki) || 250), tMs = (k0 ?? 0) * tikki;
  const maara = laskeMaara(P);
  ASETUS.maara = maara;
  for (let n = 0; n < maara; n++) {
    z.push(luoPerusZombi(n, e1, P, k0, tMs, tikki, s0, varattu));
  }
  return z;
};
// Pelaajakohtainen kertyvä ja hitaasti hiipuva kontaktilaskuri per zombi:
//   samassa ruudussa +1/s (+tikki ms), viereisessä ruudussa +0.5/s (+0.5*tikki ms), ei kontaktia -0.25/s (-0.25*tikki ms).
//   Kiinnijäänti kun laskuri >= arvottu raja (3..6 s eli 3000..6000 ms). Usean zombin laskurit kasvavat erikseen.
const paivitaKontaktit = (z, P, k, tMs, tikki, s0, kaatuneet) => {
  if (!z.kontaktit || typeof z.kontaktit !== 'object') z.kontaktit = {};
  const kelvolliset = new Map();
  for (const p of P) {
    if (!onKohde(p) || onMakaava(p.id, tMs) || onMaalissa(p.id, tMs) || (z.muuttunut && p.id === z.lahdeId)) continue;
    kelvolliset.set(p.id, p);
  }
  for (const idStr of Object.keys(z.kontaktit)) {
    const pid = Number(idStr);
    if (!kelvolliset.has(pid) || (kaatuneet && kaatuneet.has(pid))) delete z.kontaktit[idStr];
  }
  const kSama = Math.max(0, Number(ASETUS.kontaktiSama ?? 1));
  const kVier = Math.max(0, Number(ASETUS.kontaktiViereinen ?? 0.5));
  const kHiip = Math.max(0, Number(ASETUS.kontaktiHiipuma ?? 0.25));
  let saalis = null, aktP = null, aktT = null;
  for (const p of kelvolliset.values()) {
    if (kaatuneet && kaatuneet.has(p.id)) continue;
    const voiKoskea = tavoitettava(p) && liike(p.id).hyppy <= 3;
    const etRuutu = voiKoskea ? Math.max(Math.abs(z.x - p.x), Math.abs(z.y - p.y)) : 999;
    // kp 20:40 "jos makaa tos robo nii ei voi kuolla": sängyllä/kalusteella (ei zombien kävelyruutu) zombi ei pääse samaan ruutuun ->
    //   silloin viereinen ruutu kerryttää kuin sama ruutu.
    const kalusteella = etRuutu === 1 && !(ruudukko.ok && ruudukko.ok[p.y * ruudukko.W + p.x]);
    const kerroin = etRuutu === 0 || kalusteella ? kSama : etRuutu === 1 ? kVier : -kHiip;
    let t = z.kontaktit[p.id];
    if (kerroin > 0) {
      if (!t || !(t.ms > 0)) {
        const rajaMs = arvoKontaktiRajaMs(s0, k, z.n, p.id) * (AMMUNTA ? AMMUNTA.kontaktiKerroin(p.id) : 1);   // 811: aseen kerroin (vaihtoehto B); 684: 1
        t = z.kontaktit[p.id] = { ms: 0, rajaMs, laskuri: 0, raja: Math.round((rajaMs / 1000) * 100) / 100, et: etRuutu, kasvaa: true };
      }
      t.ms = Math.min(t.rajaMs, t.ms + tikki * kerroin);
      t.laskuri = Math.round((t.ms / 1000) * 100) / 100;
      t.et = etRuutu;
      t.kasvaa = true;
      if (t.ms >= t.rajaMs) {
        if (!saalis || etRuutu < saalis.et || (etRuutu === saalis.et && p.id === z.kohdeId)) {
          saalis = { p, t, et: etRuutu };
        }
      }
    } else if (t && t.ms > 0) {
      t.ms = Math.max(0, t.ms + tikki * kerroin);
      t.laskuri = Math.round((t.ms / 1000) * 100) / 100;
      t.et = etRuutu;
      t.kasvaa = false;
      if (t.ms <= 0) { delete z.kontaktit[p.id]; t = null; }
    }
    if (t && t.ms > 0) {
      if (!aktT || t.ms > aktT.ms || (t.ms === aktT.ms && p.id === z.kohdeId)) {
        aktP = p; aktT = t;
      }
    }
  }
  return { saalis, aktP, aktT };
};
const askel = (k, Z, P) => {
  kirjaa(k, P);
  const tikki = Math.max(50, Number(ASETUS.tikki) || 250), tMs = k * tikki;
  const a = ansaRuutu(), { W, H } = ruudukko, varattu = new Set(), s0 = perusSiemen(), kentat = new Map();
  paivitaLammikot(P);
  paivitaMakaavat(P, tMs, k, tikki, s0);
  const omaI = omaIndeksi();
  // Toisen pelaajan kuolema: hahmo hyppää > 3 ruutua ovelle (zk684-teleportti) -> lammikko + muuttunut viimeiseen ruutuun.
  if (!(SAILO.viimeSij instanceof Map)) SAILO.viimeSij = new Map();
  { const ov = ruudukko.ovi || ASETUS.kuolemaOvi;   // 684: huoneella ei ovea (doors -1,-1) -> zk684-teleportin kohde
    const teleK = ASETUS.teleKuolema !== false;   // 811: ei wired-teleporttia -> hyppy ei ole kuolema (kuolema tulee vain 'kuoli'-viestinä)
    for (const p of P || []) { if (!p || !p.id) continue; const ed = SAILO.viimeSij.get(p.id);
      // kp 20:53 "zombi tuli portin läpi": maalista ovelle siirtynyt EI ole kuollut -> vain zombien kävelyruudulta (ok, ei eiZombeja-aluetta)
      if (teleK && ed && p.i !== omaI && ov && ruudukko.ok && ruudukko.ok[ed.y * ruudukko.W + ed.x] && Math.hypot(p.x - ed.x, p.y - ed.y) > 3 && Math.hypot(p.x - ov.x, p.y - ov.y) <= 2.5
          && !(SAILO.makaavat instanceof Map && SAILO.makaavat.has(p.id))) {
        try { luoMuuttunut({ id: p.id, nimi: p.nimi, figuuri: p.figuuri, x: ed.x, y: ed.y }, 4, k, tMs, tikki, s0, P); paivitaLammikot(P); } catch (x) {}
      }
      SAILO.viimeSij.set(p.id, { x: p.x, y: p.y }); } }
  synkkaaPimeatZombit(Z, P, k);
  sopeutaMaara(Z, P, k);
  let ekaKohde = null;

  // Muuttuneiden despawn: kun vähintään ASETUS.muuttunutMin (120000 ms) on kulunut JA ruutu on kokonaan pimeässä.
  const minElinaika = Math.max(0, Number(ASETUS.muuttunutMin ?? 120000));
  let poistui = false;
  for (let i = SAILO.muuttuneet.length - 1; i >= 0; i--) {
    const m = SAILO.muuttuneet[i];
    // kp 21:04 "kielletystä huoneesta käveli portin läpi ulos": muuttunut kävelyruudun ulkopuolella (eiZombeja-alue, vanha tila) poistetaan heti
    const ulkona = m && ruudukko && ruudukko.ok && Number.isFinite(m.x) && !ruudukko.ok[Math.round(m.y) * ruudukko.W + Math.round(m.x)];
    if (!m || ulkona || (tMs - (m.syntyMs ?? 0) >= minElinaika && !onValaistu(m.x, m.y, P))) {
      SAILO.muuttuneet.splice(i, 1);
      poistui = true;
    }
  }
  if (poistui) paivitaLammikot(P);

  const kaikki = Z.concat(SAILO.muuttuneet);
  for (const z of kaikki) if (z.kuoli < 0 || (z.syo && tMs < (z.syoAstiMs || 0))) varattu.add(z.y * W + z.x);
  const uudetMuuttuneet = [], kaatuneet = new Set();

  for (const z of kaikki) {
    varmistaZombi(z, s0, k, tMs, tikki);
    if (z.muuttunut && z.synty === k) {
      varattu.add(z.y * W + z.x);
      continue;
    }
    // kp 19:54: kiinnijäännin jälkeen nappaava zombi jää paikalleen uhrin viereen koko kuolemamakuun (ASETUS.kuolemaMakuu)
    //   ajaksi (ei liiku eikä nappaa muita) ja syntyy vasta makuun päätyttyä uudelleen kauas.
    if (z.syo && tMs < (z.syoAstiMs || 0)) {
      z.px = z.x; z.py = z.y;
      z.viimeAskelMs = tMs; z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki;
      varattu.add(z.y * W + z.x);
      continue;
    }
    if (z.muuttunut && z.syo) { z.syo = false; z.syoId = null; z.syoAstiMs = 0; z.seuraavaAskelMs = tMs; }
    if (ASETUS.vaiheet && z.kuoli >= 0 && z.hp <= 0) {
      z.px = z.x; z.py = z.y; z.syo = false; z.syoId = null; z.syoAstiMs = 0; z.kohdeId = null; z.kohde = null; z.kontaktit = {};
      if (!SYNK.seuraa() && (k - z.kuoli) * tikki >= (Number(ASETUS.ase.ruumisMs) || 1400)) { const iz = Z.indexOf(z); if (iz >= 0) Z.splice(iz, 1); }
      continue;
    }
    // 1167: maasta nouseva tai auringossa palava zombi ei liiku eikä nappaa ketään
    if (ASETUS.vaiheet && z.kuoli < 0 && (tMs - (z.syntyMs ?? 0) < (Number(ASETUS.nousuMs) || 0) || (LZ() && LZ().palaa && LZ().palaa()))) {
      z.px = z.x; z.py = z.y; z.viimeAskelMs = tMs; z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki; z.kontaktit = {}; varattu.add(z.y * W + z.x); continue;
    }
    if (!z.muuttunut && z.kuoli >= 0 && ASETUS.aallot && z.ammuttu) {   // 811 aallot: ammuttu zombi poistuu (L4K: aallon zombi ei synny uudelleen)
      const iz = Z.indexOf(z); if (iz >= 0) Z.splice(iz, 1);
      continue;
    }
    if (!z.muuttunut && z.kuoli >= 0) {
      const r = kaukainen(P, arpa(s0 * 31 + Math.floor(k / 16) * 101 + z.n), varattu);
      if (!r) { const iz = Z.indexOf(z); if (!SYNK.seuraa() && iz >= 0) Z.splice(iz, 1); continue; }   // 1167
      z.x = z.px = r.x; z.y = z.py = r.y; z.kuoli = -1; z.syo = false; z.syoId = null; z.syoAstiMs = 0; z.synty = k; z.syntyMs = tMs; z.odottaaSynkkaa = null; if (ASETUS.vaiheet) delete z.hp;
      z.huomaa = arvoHuomaa(s0, k, z.n); z.luovutus = arvoLuovutus(s0, k, z.n); z.meneta = z.huomaa + hystereesiVali(z); z.kuulo = arvoKuulo(s0, k, z.n);
      z.reaktio = 0; z.reaktioMs = 0; z.reaktioAsti = 0;
      z.hammennysAsti = 0; z.hammennysKesto = 0; z.hammennysKohdeId = null;
      z.kohdeId = null; z.kohde = null; z.vAsk = 0; z.vTauko = 0; z.vTaukoMs = 0; z.vTaukoAsti = 0; z.vDx = 0; z.vDy = 0;
      z.kontaktit = {}; z.kontaktiId = null; z.kontakti = 0; z.kontaktiRaja = 0; z.kontaktiMs = 0; z.kontaktiRajaMs = 0;
      alustaNopeus(z, s0, k, tMs, tikki);
      varattu.add(z.y * W + z.x); continue;
    }

    // Hämmentynyt zombi: katkaisee askeleen ja palaa jahtiin heti, jos pelaaja palaa näköpiiriin
    if (!z.muuttunut && (z.hammennysAsti || 0) > tMs && tMs < (z.seuraavaAskelMs || 0)) {
      const dz0 = kentta(z.x, z.y);
      const k0 = valitseKohde(z, dz0, P, k, tMs, s0);
      if (k0) z.seuraavaAskelMs = tMs;
    }

    // Zombi astuu tai päivittää liiketilansa kun sen oma askelväli (seuraavaAskelMs) on täynnä.
    if (tMs >= (z.seuraavaAskelMs || 0)) {
      z.px = z.x; z.py = z.y;
      varattu.delete(z.y * W + z.x);
      const dz = kentta(z.x, z.y);
      const oliKohde = z.kohdeId != null;
      const vanhaKohdeId = z.kohdeId;
      z._vaihdettuKohteeseen = false; z._valitonVaihto = false;
      const kohde = valitseKohde(z, dz, P, k, tMs, s0);
      if (kohde) {
        const oliHammennys = (z.hammennysAsti || 0) > tMs;
        z.hammennysAsti = 0; z.hammennysKesto = 0; z.hammennysKohdeId = null;
        if (z._valitonVaihto || oliHammennys) z.reaktioAsti = tMs;   // jahtaava zombi kääntyy vieressä olevaan heti; hämmennyksestä heti jahtiin
        else if (!oliKohde || z._vaihdettuKohteeseen) {
          const rMs = arvoReaktioMs(s0, k, z.n);
          z.reaktioAsti = tMs + rMs;
        }
        if (ASETUS.hammennysMs) {   // hyppy in rangella: tavallinen reaktio, ei valmiiksi tiedetty kohde. Vieressä, samaan paikkaan palaava ja osuman saanut heti.
          const hl = liike(kohde.id), lh = hl.lahto;
          if (hl.hyppy > 3 && lh && z.kuitattuHyppy !== lh.k) {
            z.kuitattuHyppy = lh.k;
            const palasi = lh.palasi || Math.max(Math.abs(kohde.x - lh.x), Math.abs(kohde.y - lh.y)) <= 3;
            if (!palasi && !z._valitonVaihto && z.osunutId !== kohde.id) z.reaktioAsti = tMs + arvoReaktioMs(s0, k, z.n);
          }
        }
        z.reaktioMs = Math.max(0, (z.reaktioAsti || 0) - tMs);
        z.reaktio = Math.ceil(z.reaktioMs / 1000);
        z.kohdeId = kohde.id; z.kohde = kohde;
        z.vAsk = 0; z.vTauko = 0; z.vTaukoMs = 0; z.vTaukoAsti = 0; z.vDx = 0; z.vDy = 0; z.aaniKohde = null;
        if (!ekaKohde) ekaKohde = kohde;
        if (z.reaktioMs > 0) {
          if (kohde.x !== z.x || kohde.y !== z.y) z.suunta = suunnaksi(Math.sign(kohde.x - z.x), Math.sign(kohde.y - z.y));
          z.viimeAskelMs = tMs; z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki;
        } else {
          let d = kentat.get(kohde.id);
          if (!d) { d = kentta(kohde.x, kohde.y); kentat.set(kohde.id, d); }
          if (ASETUS.ammuttava && d[z.y * W + z.x] < 0) { let pr = null, pm = Infinity;   // ei reittiä: lähin ruutu pelaajaa johon tältä zombilta pääsee
            for (let yy = Math.max(0, kohde.y - 10); yy <= Math.min(H - 1, kohde.y + 10); yy++) for (let xx = Math.max(0, kohde.x - 10); xx <= Math.min(W - 1, kohde.x + 10); xx++) { if (dz[yy * W + xx] < 0) continue; const m = Math.hypot(xx - kohde.x, yy - kohde.y); if (m < pm) { pm = m; pr = { x: xx, y: yy }; } }
            if (pr) d = kentta(pr.x, pr.y); }
          let paras = null; const nyt = d[z.y * W + z.x];
          for (const [dx, dy] of NAAP) {
            const x = z.x + dx, y = z.y + dy, j = y * W + x;
            if (x < 0 || y < 0 || x >= W || y >= H || d[j] < 0 || varattu.has(j)) continue;
            if ((nyt < 0 || d[j] < nyt) && (!paras || d[j] < paras.d)) paras = { x, y, d: d[j], dx, dy };
          }
          if (paras) {
            z.x = paras.x; z.y = paras.y; z.suunta = suunnaksi(paras.dx, paras.dy);
            asetaAskelAika(z, s0, k, tMs, tikki);
          } else {
            if (kohde.x !== z.x || kohde.y !== z.y) z.suunta = suunnaksi(Math.sign(kohde.x - z.x), Math.sign(kohde.y - z.y));
            z.viimeAskelMs = tMs; z.seuraavaAskelMs = tMs + tikki; z.piirtoAskelMs = tikki;
          }
        }
      } else {
        z.kohdeId = null; z.kohde = null; z.reaktio = 0; z.reaktioMs = 0; z.reaktioAsti = 0;
        if (oliKohde) {
          // kp 2.11. 01:21 'se piti koskee vaa teleportteja': kävelemällä karkaavasta ei hämmennytä.
          if (ASETUS.hammennysMs && !SYNK.seuraa() && vanhaKohdeId != null && liike(vanhaKohdeId).hyppy > 3) {
            const kesto = arvoHammennysMs(s0, k, z.n);
            z.hammennysKesto = kesto;
            z.hammennysAsti = tMs + kesto;
            z.hammennysKohdeId = vanhaKohdeId;
            z.vTaukoAsti = 0; z.vTaukoMs = 0; z.vTauko = 0;
            z.safe = null;
          } else {
            const rnd = arpa(s0 * 1009 + k * 9176 + z.n * 37);
            z.vAsk = 0; z.vDx = 0; z.vDy = 0;
            const taukoMs = arvoTaukoMs(rnd);
            z.vTaukoAsti = tMs + taukoMs; z.vTaukoMs = taukoMs; z.vTauko = Math.ceil(taukoMs / 1000);
          }
        }
        vaella(k, tMs, tikki, z, dz, varattu, s0, a, kentat);
      }
      varattu.add(z.y * W + z.x);
    } else if (z.kohde && !ekaKohde) {
      ekaKohde = z.kohde;
    }

    if (a && z.x === a.x && z.y === a.y) {
      if (z.muuttunut) {
        const idx = SAILO.muuttuneet.indexOf(z);
        if (idx >= 0) { SAILO.muuttuneet.splice(idx, 1); paivitaLammikot(P); }
      } else {
        z.kuoli = k; z.kontaktit = {}; z.kontaktiId = null; z.kontakti = 0; z.kontaktiRaja = 0; z.kontaktiMs = 0; z.kontaktiRajaMs = 0;
        z.hammennysAsti = 0; z.hammennysKesto = 0; z.hammennysKohdeId = null;
      }
      continue;
    }

    // Kiinnijäännin kertyvä kontaktilaskuri (per zombi + pelaaja): +1/s samassa ruudussa, +0.5/s viereisessä, -0.25/s ilman kontaktia.
    let { saalis, aktP, aktT } = paivitaKontaktit(z, P, k, tMs, tikki, s0, kaatuneet);
    // kp 20:39 "mun kuolema ei näkyny sun ruudulla" / desync: vain UHRIN oma kone päättää kiinnijäännin (se lähettää zk684).
    //   Muiden koneiden zombit eivät tapa toisen pelaajaa paikallisesti (tuotti valekuolemia); kuolema näkyy muille ovelle-teleportista.
    if (saalis && saalis.p && saalis.p.id === omaId() && saalis.p.i !== omaI) omaSyyKirjaa('indeksi', { omaI, pI: saalis.p.i });   // F9-diagnostiikka: oma laskuri täyttyi mutta indeksi ei täsmää
    if (saalis && saalis.p && saalis.p.i !== omaI) { if (z.kontaktit) delete z.kontaktit[saalis.p.id]; saalis = null; }
    // F6: oma kiinnijäänti kun kuolema ei voi alkaa (armo/lukko/maali/safe) -> ei paikallista makuuta/lammikkoa ilman kuolemaa
    if (saalis) { const este = kuolemaEste(Date.now()); if (este) { omaSyyKirjaa(este, { zn: z.n }); if (z.kontaktit) delete z.kontaktit[saalis.p.id]; saalis = null; } }
    // Oman tappoennusteen piilottama zombi ei pure.
    if (saalis && AMMUNTA && !z.muuttunut && AMMUNTA.piilossa(z)) { if (z.kontaktit) delete z.kontaktit[saalis.p.id]; saalis = null; }
    // 811 vaihtoehto A (ASETUS.kiinnijaanti 'hp'): kiinnijäänti vähentää HP:ta; jos HP > 0, laskuri nollautuu eikä kuolemaa tule
    if (saalis && AMMUNTA && AMMUNTA.purema(saalis.p.id)) { if (z.kontaktit) delete z.kontaktit[saalis.p.id]; saalis = null; }
    if (saalis) {
      const kp = saalis.p;
      const makuuMs = Math.max(0, Number(ASETUS.kuolemaMakuu ?? 1500));
      const loppuMs = tMs + makuuMs;
      if (kp.x !== z.x || kp.y !== z.y) z.suunta = suunnaksi(Math.sign(kp.x - z.x), Math.sign(kp.y - z.y));
      z.px = z.x; z.py = z.y;
      z.viimeAskelMs = tMs; z.seuraavaAskelMs = Math.max(tMs + tikki, loppuMs); z.piirtoAskelMs = tikki;
      z.syo = true; z.syoId = kp.id; z.syoAstiMs = loppuMs; z.viimeSyoId = kp.id; z.viimeSyoK = k; z.viimeSyoMs = tMs;
      kaatuneet.add(kp.id);
      for (const zz of kaikki) {
        if (zz.kontaktit) delete zz.kontaktit[kp.id];
        if (zz.kohdeId === kp.id) { zz.kohdeId = null; zz.kohde = null; zz.reaktio = 0; zz.reaktioMs = 0; zz.reaktioAsti = 0; }
      }
      z.kohdeId = null; z.kohde = null; z.reaktio = 0; z.reaktioMs = 0; z.reaktioAsti = 0;
      z.vAsk = 0; z.vTauko = 0; z.vTaukoMs = 0; z.vTaukoAsti = 0; z.vDx = 0; z.vDy = 0; z.aaniKohde = null;
      z.kontaktit = {}; z.kontaktiId = null; z.kontakti = 0; z.kontaktiRaja = 0; z.kontaktiMs = 0; z.kontaktiRajaMs = 0;
      if (!z.muuttunut) z.kuoli = k;
      uudetMuuttuneet.push({ kp: { id: kp.id, i: kp.i, nimi: kp.nimi, figuuri: kp.figuuri, x: kp.x, y: kp.y }, suunta: z.suunta });
    } else if (aktP && aktT) {
      z.kontaktiId = aktP.id;
      z.kontaktiMs = Math.round(aktT.ms);
      z.kontaktiRajaMs = aktT.rajaMs;
      z.kontakti = Math.round((aktT.ms / 1000) * 10) / 10;
      z.kontaktiRaja = Math.round((aktT.rajaMs / 1000) * 10) / 10;
      if (aktT.et <= 1 && (aktP.x !== z.x || aktP.y !== z.y) && (z.x === z.px && z.y === z.py)) {
        z.suunta = suunnaksi(Math.sign(aktP.x - z.x), Math.sign(aktP.y - z.y));
      }
    } else {
      z.kontaktiId = null; z.kontakti = 0; z.kontaktiRaja = 0; z.kontaktiMs = 0; z.kontaktiRajaMs = 0;
    }
  }

  for (const u of uudetMuuttuneet) {
    aloitaMakuu(u.kp, u.suunta, k, tMs, tikki, s0, P);
  }

  // Tarkista myös askelen lopussa pimeässä despawnaavat muuttuneet (jos muuttunut juuri astui valosta pimeään) ja ylimääräiset zombit.
  let poistuiLopussa = false;
  for (let i = SAILO.muuttuneet.length - 1; i >= 0; i--) {
    const m = SAILO.muuttuneet[i];
    if (!m || (tMs - (m.syntyMs ?? 0) >= minElinaika && !onValaistu(m.x, m.y, P))) {
      SAILO.muuttuneet.splice(i, 1);
      poistuiLopussa = true;
    }
  }
  sopeutaMaara(Z, P, k);
  paivitaLammikot(P);
  return ekaKohde;
};
const suunnaksi = (dx, dy) => ({ '0,-1': 0, '1,-1': 1, '1,0': 2, '1,1': 3, '0,1': 4, '-1,1': 5, '-1,0': 6, '-1,-1': 7 })[dx + ',' + dy] ?? 4;

// ---- piirto (paikalliset hahmot negatiivisilla id:illä + värilammikot kanvaksella lattian päällä, vain tässä clientissä)
let V = null, figuuri = ASETUS.figuuri, seuraavaId = -950001, asut = [];
// kp 30.10. 18:58 & 19:09: tavalliset zombit EIVÄT käytä huoneen pelaajien asuja (kp 19:09: 'näen myös ite kp zombin').
//   Pohjat: Zombie-botit + ASETUS.zombiAsut (~8 geneeristä asua) + vara-asu figuuri, ja jokainen zombifioidaan siemenellä.
// kp 1.11. 20:42-20:45 'liian saman näkösiä' · 'eiks se vois automaattisesti tehä asu variaatioita': asut arvotaan siemenestä, joten kaikki clientit saavat saman asun.
//   Osat = FigureDataISO: club 0, valittavissa, id < 3000. Hatuista vain katsotut (paperipussi peitti koko pään). cc-2935 (jätti huivi) pois, kp 20:57. Pooli rajaa eri hahmokuvien määrää.
const Z_ASUOSAT = {'M':{'hr':[145,125,165,676,105,155,681,115,170,679,135,110,889,891,892,893,802,828,830,831,829,678,677],'ch':[876,210,267,245,878,220,255,875,262,240,250,877,215,230,235,265,225,807,804,803,809,808,805,806],'lg':[280,285,270,281,275],'sh':[300,305,295,290,905,906,908,1956],'cc':[260,886,887,2729],'ha':[]},'F':{'hr':[550,676,596,500,555,681,510,505,540,530,515,679,575,520,545,890,891,892,893,840,837,834,836,811,833,838,835,678,832,839,677],'ch':[680,675,690,879,665,685,670,645,640,655,882,881,880,669,691,660,650,635,630,816,813,812,815,823,818,814,819,824,825,822,821,826,820,817,883,884,885],'lg':[715,696,710,720,700,705,695,827,716],'sh':[740,735,730,725,905,906,907,908,1956],'cc':[888,887,2729],'ha':[1003,1009,1023,2817,2820]}}, Z_HIUSVARIT = [40,34,35,36,31,32,37,38,43,46,47,48,44,39,45,42], Z_VAATEVARIT = [1408,90,91,66,1320,68,73,72,71,74,75,76,82,81,80,83,84,85,88,64];
const Z_ASUPOOLI = 64;
const generoiAsu = i => {
  const r = arpa(((i + 1) * 104729 + 811) >>> 0), v = L => L[Math.floor(r() * L.length)];
  const g = i % 2 ? 'F' : 'M', O = Z_ASUOSAT[g];
  const P = ['hd-' + v(g === 'M' ? [180, 185, 190, 195, 200, 205] : [600, 605, 610, 615, 620, 625]) + '-1', 'hr-' + v(O.hr) + '-' + v(Z_HIUSVARIT)];
  for (const t of ['ch', 'lg', 'sh']) P.push(t + '-' + v(O[t]) + '-' + v(Z_VAATEVARIT));
  if (r() < 0.3) P.push('cc-' + v(O.cc) + '-' + v(Z_VAATEVARIT));
  if (r() < 0.2 && O.ha.length) P.push('ha-' + v(O.ha) + '-' + v(Z_VAATEVARIT));
  return P.join('.');
};
const generoidutAsut = Array.from({ length: Z_ASUPOOLI }, (_, i) => generoiAsu(i));
const valitseAsu = z => {
  if (ASETUS.vaiheet) return ASETUS.zombiAsut[Math.abs(Number(z.n) || 0) % ASETUS.zombiAsut.length];
  const geneeriset = [...(Array.isArray(ASETUS.zombiAsut) ? ASETUS.zombiAsut : []), ...generoidutAsut];
  const lista = [...asut, ...geneeriset, figuuri].filter((f, i, a) => f && a.indexOf(f) === i), n = Math.abs(Number(z.n) || 0) + Math.abs(Number(z.synty ?? SAILO.E) || 0);
  return zombifioiAsu(lista[n % lista.length], (n * 7919 + 104729) >>> 0) || lista[n % lista.length];
};
const valmistele = () => {
  const s = istunto(), ud = s && s.userDataManager; let loydetty = false; const uudetAsut = [];
  for (const o of [...(e.getRoomObjects(huone, 100) || [])].sort((a, b) => a.id - b.id)) {
    if (!V && o.getLocation) V = o.getLocation().constructor;
    const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(o.id);
    if (u && /zombi/i.test(String(u.name || '')) && /bot/i.test(String(o.type))) {
      const f = o.model && o.model.getValue('figure');
      if (f) { if (!loydetty) { figuuri = f; loydetty = true; } if (!uudetAsut.includes(f)) uudetAsut.push(f); }
    }
  }
  if (uudetAsut.length) asut = uudetAsut;
  if (!V) { const f = (e.getRoomObjects(huone, 10) || [])[0]; if (f && f.getLocation) V = f.getLocation().constructor; }
  return !!V;
};

// Lammikkokanvas (sama asemointi huoneen kanvaksen päälle kuin 684.js:64,74-89, pimeyskerroksen alle ilman välkkyvää clearRect-hahmoleikkausta, kp 19:38)
try {
  if (typeof document !== 'undefined' && document.querySelectorAll) {
    for (const vanha of document.querySelectorAll('canvas[data-zombit-lammikko]')) vanha.remove();
  }
} catch (x) {}
const huoneKanvas = () => {
  if (typeof document === 'undefined' || !document.querySelectorAll) return null;
  for (const c of document.querySelectorAll('.roomView-background > canvas')) if (typeof c.onmousedown === 'function') return c;
  return null;
};
const lammikkoKanvas = (typeof document !== 'undefined' && document.createElement) ? document.createElement('canvas') : null;
const lctx = lammikkoKanvas && lammikkoKanvas.getContext ? lammikkoKanvas.getContext('2d') : null;
if (lammikkoKanvas) {
  if (lammikkoKanvas.setAttribute) lammikkoKanvas.setAttribute('data-zombit-lammikko', String(huone));
  if (lammikkoKanvas.style) lammikkoKanvas.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:1';
}
let lammikkoAla = '';
const kontaktissaOlevat = (P) => {
  const kaikki = (SAILO.zombit || []).concat(SAILO.muuttuneet || []);
  const idt = new Set();
  for (const z of kaikki) {
    if (!z || z.kuoli >= 0 || z.syo || !z.kontaktit) continue;
    for (const [idStr, t] of Object.entries(z.kontaktit)) {
      if (t && t.ms > 0 && t.kasvaa && (t.et == null || t.et <= 1)) idt.add(Number(idStr));
    }
  }
  if (!idt.size) return [];
  const lista = Array.isArray(P) ? P : pelaajat();
  const tMs = SAILO.K >= 0 ? SAILO.K * Math.max(50, Number(ASETUS.tikki) || 250) : null;
  return lista.filter(p => p && idt.has(p.id) && !onMakaava(p.id, tMs));
};
tila.kontaktissa = () => kontaktissaOlevat().map(p => p.id);
// kp 20:19 "punanen välkky on vaan punanen neliö hahmon päällä · kato shooter logic": shooterin keino (shooter.user.js savyta):
//   hahmon OMIEN spritejen väri (sprite.color) punaiseksi, varjo (alpha<255) ja additiiviset ohitetaan, palautus 0xffffff.
// kp 1.11. 00:05 vain kun HP laskee: hahmo välähtää vain kun sen HP oikeasti putoaa (oma ja katsojan näkemä vuorolainen); parannus tai uusi peli ei välkytä
const VALAHDYS_MS = 400;
const savytetyt = new Map();   // hahmon roomIndex -> asti (Date.now() + VALAHDYS_MS)
const hpMuisti = new Map();   // avain -> edellinen HP
const savyta = (id, vari) => {
  try {
    const o = e.getRoomObject(huone, id, 100), sp = (o && o.visualization && o.visualization.sprites) || [];
    for (const s of sp) { if (s.alpha !== 255 || s.blendMode === 'add') continue;
      if (s.color !== vari) { s.color = vari; if (s.increaseUpdateCounter) s.increaseUpdateCounter(); } }
  } catch (x) {}
};
const paivitaValahdys = () => {
  const nyt = Date.now(), AM0 = (AMMUNTA && AMMUNTA.AM) || (SAILO.ammunta && typeof SAILO.ammunta === 'object' ? SAILO.ammunta : null);
  const VT0 = (AMMUNTA && AMMUNTA.VT) || (AM0 && AM0.vuoro), vu = VT0 && VT0.vu;
  if (AM0 && Number.isFinite(AM0.hp) && (!ASETUS.vuoro || (vu && vu.id === omaId()))) {
    const omaI = omaIndeksi(), avain = 'oma:' + (vu ? vu.nro : 0);
    if (!hpMuisti.has(avain)) hpMuisti.set(avain, AM0.hp);
    else { const eHp = hpMuisti.get(avain); if (AM0.hp < eHp && omaI != null && omaI >= 0) savytetyt.set(omaI, nyt + VALAHDYS_MS); hpMuisti.set(avain, AM0.hp); }
  }
  if (AM0 && AM0.muHp && vu && vu.vaihe === 1 && vu.id !== omaId()) {
    const r = AM0.muHp.get(vu.id);
    if (r && r.nro === vu.nro && Number.isFinite(r.hp)) {
      const avain = 'muu:' + vu.id + ':' + vu.nro, pI = vu.i != null ? vu.i : ((pelaajat() || []).find(q => q && q.id === vu.id) || {}).i;
      if (!hpMuisti.has(avain)) hpMuisti.set(avain, r.hp);
      else { const eHp = hpMuisti.get(avain); if (r.hp < eHp && pI != null && pI >= 0) savytetyt.set(pI, nyt + VALAHDYS_MS); hpMuisti.set(avain, r.hp); }
    }
  }
  for (const [id, asti] of [...savytetyt]) {
    if (nyt < asti) savyta(id, Math.floor(nyt / 120) % 2 ? 0xff9090 : 0xff2a2a);
    else { savyta(id, 0xffffff); savytetyt.delete(id); }
  }
  if (hpMuisti.size > 20) { for (const k of hpMuisti.keys()) if (!k.endsWith(':' + (vu ? vu.nro : 0))) hpMuisti.delete(k); }
};
let veriPeitto = null;
const veriPeittajat = () => { const nyt = Date.now(); if (veriPeitto && nyt - veriPeitto.t < 3000) return veriPeitto.l; const l = [];
  try { const sd = dv(e, '_sessionDataManager');
    for (const o of e.getRoomObjects(huone, 10) || []) { const m = o && o.model, L = o && o.getLocation && o.getLocation(); if (!m || !L) continue;
      const fd = sd && sd.getFloorItemData && sd.getFloorItemData(m.getValue('furniture_type_id')); if (!fd || fd.canStandOn) continue;
      l.push({ id: o.id, x: L.x, y: L.y, syv: L.x + L.y }); } } catch (x) {}
  veriPeitto = { t: nyt, l }; return l; };
// kp 1.11. 19:11 'miks veri edellee rendaa katutolpan taakse?': kaluste pyyhki lammikosta soikion rajaussuorakaiteen koosta, joten veri katosi myös tolpan vierestä. Nyt pyyhitään kalusteen oikea muoto;
//   kuva luetaan kerran per tekstuuri (kalusteet eivät animoidu tässä), renderöijän puuttuessa vanha soikio.  RAJA: animoitu kaluste vaihtaa uid:tä ja lukee uuden kuvan.
const veriMaskit = new Map();
const veriMaski = s => { const t = s.texture, u = t && t.uid; if (u == null) return null; if (veriMaskit.has(u)) return veriMaskit.get(u); const ev = (t.source && t.source._events) || {}; let R = null;
  for (const k of Object.keys(ev)) for (const x of [].concat(ev[k])) if (x && x.context && x.context._renderer) R = x.context._renderer;
  if (!R || !R.extract) return null; if (veriMaskit.size > 300) veriMaskit.clear(); const c = R.extract.canvas({ target: t }); veriMaskit.set(u, c); return c; };
const veriKalustePyyhi = (lctx, id, b, r, fx, fy) => { try { const o = e.getRoomObject(huone, id, 10), sp = ((o && o.visualization && o.visualization.sprites) || []).filter(s => s && s.visible && s.texture && s.width > 0); if (!sp.length) return false;
    const ox0 = Math.min(...sp.map(s => s.offsetX)), oy0 = Math.min(...sp.map(s => s.offsetY)), sw = sp.filter(s => s.alpha >= 128 && (!s.blendMode || s.blendMode === 'normal')).map(s => [s, veriMaski(s)]); if (!sw.length || sw.some(q => !q[1])) return false;
    lctx.save(); lctx.globalCompositeOperation = 'destination-out'; for (const [s, c] of sw) { const x = (b.x - r.left + s.offsetX - ox0) * fx, y = (b.y - r.top + s.offsetY - oy0) * fy, w = c.width * fx, h = c.height * fy;
      if (s.flipH) { lctx.save(); lctx.translate(x + w, y); lctx.scale(-1, 1); lctx.drawImage(c, 0, 0, w, h); lctx.restore(); } else lctx.drawImage(c, x, y, w, h); } lctx.restore(); return true; } catch (x) { return false; } };
const jarjLahella = (lammikot, k) => lammikot.some(lm => lm && Math.abs(lm.x - k.x) <= 8 && Math.abs(lm.y - k.y) <= 8);
const piirraLammikot = () => {
  if (!lammikkoKanvas || !lctx || typeof document === 'undefined' || !document.body) return;
  const lammikot = Array.isArray(SAILO.lammikot) ? SAILO.lammikot : (tila.lammikot || []);
  paivitaValahdys();
  if (!lammikot.length) {
    if (lammikkoKanvas.width > 0 && lammikkoKanvas.height > 0) lctx.clearRect(0, 0, lammikkoKanvas.width, lammikkoKanvas.height);
    return;
  }
  const cv = huoneKanvas(); if (!cv || !cv.getBoundingClientRect) return;
  const r = cv.getBoundingClientRect(), a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
  const W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height));
  if (W <= 1 || H <= 1) return;
  const ac = e._activeRoomActiveCanvas || 1;
  const g = (e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(huone, ac))
    || (ac !== 1 && e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(huone, 1));
  const rc = (e.getRoomInstanceRenderingCanvas && e.getRoomInstanceRenderingCanvas(huone, ac))
    || (ac !== 1 && e.getRoomInstanceRenderingCanvas && e.getRoomInstanceRenderingCanvas(huone, 1));
  if (!g || !rc || typeof g.getScreenPoint !== 'function') return;
  if (lammikkoKanvas.parentNode !== document.body || document.body.firstChild !== lammikkoKanvas) {
    document.body.insertBefore(lammikkoKanvas, document.body.firstChild);
  }
  if (a !== lammikkoAla) { lammikkoAla = a; Object.assign(lammikkoKanvas.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
  if (lammikkoKanvas.width !== W || lammikkoKanvas.height !== H) { lammikkoKanvas.width = W; lammikkoKanvas.height = H; }
  lctx.clearRect(0, 0, W, H);
  const scale = rc.scale ?? rc._scale ?? 1;
  const rw = rc.width ?? rc._width ?? W, rh = rc.height ?? rc._height ?? H;
  const ox = rc.screenOffsetX ?? rc._screenOffsetX ?? 0, oy = rc.screenOffsetY ?? rc._screenOffsetY ?? 0;
  const ruudulle = (x, y, z) => {
    const p = g.getScreenPoint(V ? new V(x, y, z) : { x, y, z }); if (!p) return null;
    return { x: p.x * scale + rw / 2 + ox, y: p.y * scale + rh / 2 + oy };
  };
  const { z: Z } = ruudukko;
  if (lammikot.length) {
    // kp 20:41 "zombien ympärillä kans joku ihme aura mikä epärendaa noi veret": leikkaus koski KAIKKIA lammikoita hahmon kohdalla.
    //   Nyt syvyysjärjestys (Habbo: x+y): lammikot piirretään takimmaisesta etummaiseen ja kunkin jälkeen pyyhitään vain ne
    //   hahmot, jotka seisovat SAMASSA ruudussa tai sen EDESSÄ (syvyys >= lammikon). Hahmon edessä oleva lammikko jää näkyviin.
    const hahmot = [];
    if (typeof e.getRoomObjectBoundingRectangle === 'function' && r.width > 0) {
      for (const o of e.getRoomObjects(huone, 100) || []) {
        if (!o || String(o.type) !== 'user') continue;
        try { const b = e.getRoomObjectBoundingRectangle(huone, o.id, 100, 1), L = o.getLocation();
          if (b && b.width > 0 && L) hahmot.push({ b, syv: L.x + L.y }); } catch (x) {}
      }
    }
    // kp 18:06 "veri piirtyy kaiken päälle?": kanvas on huoneen päällä, joten myös kalusteet edessä pyyhkivät lammikon (vain 811/817).
    //   Lattiat ja muut joiden päälle voi astua eivät peitä. RAJA: suorakaide, joten kalusteen vierestä voi kadota vähän verta.
    if (ASETUS.veriKalusteet && typeof e.getRoomObjectBoundingRectangle === 'function') for (const k of veriPeittajat()) { if (!jarjLahella(lammikot, k)) continue;
      try { const b = e.getRoomObjectBoundingRectangle(huone, k.id, 10, 1); if (b && b.width > 0) hahmot.push({ b, syv: k.syv, kaluste: k.id }); } catch (x) {} }
    const fx = W / (r.width || 1), fy = H / (r.height || 1);
    const jarj = lammikot.filter(lm => lm && isFinite(lm.x) && isFinite(lm.y)).sort((a, b) => (a.x + a.y) - (b.x + b.y));
    for (const lm of jarj) {
      const zz = Math.max(0, Z[Math.round(lm.y) * ruudukko.W + Math.round(lm.x)] || 0);
      const o = ruudulle(lm.x, lm.y, zz), ex = ruudulle(lm.x + 1, lm.y, zz);
      if (!o || !ex) continue;
      const sc = Math.max(10, Math.abs(ex.x - o.x));
      lctx.save();
      lctx.fillStyle = lm.vari || '#b01212';
      for (const p of lm.pisarat || []) {
        const pt = ruudulle(lm.x + p.dx, lm.y + p.dy, zz);
        if (!pt) continue;
        const rx = Math.max(2, p.r * sc * 0.95), ry = Math.max(1, p.r * sc * 0.46);
        lctx.globalAlpha = p.a || 0.75;
        lctx.beginPath();
        lctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
        lctx.fill();
      }
      lctx.restore();
      const lsyv = Math.round(lm.x) + Math.round(lm.y);
      for (const h of hahmot) {
        if (h.syv + 0.01 < lsyv) continue;   // hahmo lammikon takana -> lammikko piirtyy sen päälle (oikein)
        if (h.kaluste != null && veriKalustePyyhi(lctx, h.kaluste, h.b, r, fx, fy)) continue;
        const b = h.b, cx = (b.x - r.left + b.width / 2) * fx, cy = (b.y - r.top + b.height * 0.5) * fy;
        lctx.save(); lctx.globalCompositeOperation = 'destination-out'; lctx.beginPath();
        lctx.ellipse(cx, cy, Math.max(2, b.width * 0.24 * fx), Math.max(2, b.height * 0.47 * fy), 0, 0, Math.PI * 2); lctx.fill(); lctx.restore();
      }
    }
  }
  // kp 20:04 välähdys: paivitaValahdys() (spritejen sävy, ei piirretä tälle kanvakselle)
};

const piirretyt = new Map(), piirrettyAsento = new Map();   // n -> objekti-id, n -> viimeksi piirretty asento
// ---- Esteiden takaiset ääriviivat (ASETUS.aariviivat, Pixi v8 / WebGL ilman CPU-readbackia, #8dff5a):
//   Huonekankaan _sortableSprites-listassa (järjestetty b.z - a.z, render():n jälkeen) suuremman indeksin kaluste/seinä-sprite piirtyy
//   hahmon päälle. Poimitaan peitetyt zombit + oma hahmo, ryhmitellään syvyysjärjestyksessä eriin + ei-leikkaaviin alikerroksiin,
//   piirretään esteet occRT-maskiin ja hahmot aariFilter-shaderin (4-naapurin alfa-reuna, leikattu uOccTexture.a >= 0.5) läpi outRT-tekstuuriin.
const AARIVIIVAT = (() => {
  let koukutettuRc = null, alkupUpdate = null, koukkuFn = null, viimeKoukkuMs = 0;
  let renderer = null, ContainerC = null, SpriteC = null, FilterC = null, GlProgramC = null, RenderTextureC = null;
  let aariContainer = null, outSprite = null, occContainer = null, avaRoot = null, avaContainer = null, aariFilter = null;
  let occRT = null, outRT = null, rtW = 0, rtH = 0, suljettu = false;
  const occPool = [], avaPool = [];
  const tilasto = { kehykset: 0, piirretytKehykset: 0, ohitetutKehykset: 0, zombit: 0, peitossa: 0, esteet: 0, erit: 0, aikaMs: 0, keskiMs: 0, maxMs: 0, rtKoko: '0x0' };
  const haeRc = () => {
    try { return (e.getRoomInstanceRenderingCanvas && (e.getRoomInstanceRenderingCanvas(huone, 1) || e.getActiveRoomInstanceRenderingCanvas())) || null; } catch (x) { return null; }
  };
  const etsiRenderer = (tex) => {
    const ev = tex && tex.source && tex.source._events; if (!ev) return null;
    for (const k of Object.keys(ev)) {
      const v = ev[k], L = Array.isArray(v) ? v : (v ? [v] : []);
      for (const h of L) { const r = h && h.context && (h.context._renderer || h.context.renderer); if (r && typeof r.render === 'function') return r; }
    }
    return null;
  };
  const varmistaPixi = (rc, sp0) => {
    if (renderer && ContainerC && SpriteC && FilterC && GlProgramC && RenderTextureC) return true;
    const master = rc && (rc.master || rc._master), display = rc && (rc.display || rc._display);
    if (!master || !display) return false;
    if (!ContainerC) ContainerC = master.constructor;
    if (!SpriteC) {
      const d0 = (display.children && display.children[0]) || (master.children && master.children[0]);
      if (d0) SpriteC = Object.getPrototypeOf(d0.constructor).prototype && Object.getPrototypeOf(d0.constructor).prototype.destroy ? Object.getPrototypeOf(d0.constructor) : d0.constructor;
    }
    if (!FilterC || !GlProgramC) {
      const f0 = (master.filters && master.filters[0]) || (display.filters && display.filters[0]);
      if (f0 && f0.glProgram) { { let C = Object.getPrototypeOf(f0.constructor); while (C && !Object.prototype.hasOwnProperty.call(C, 'from')) C = Object.getPrototypeOf(C); FilterC = C; }   /* hallinnan AdjustmentFilter ohittaa glProgramin: peruste on ensimmäinen luokka, jolla on oma static from (Filter) */ GlProgramC = f0.glProgram.constructor; }
    }
    if (!RenderTextureC && sp0 && sp0.texture && sp0.texture.constructor && typeof sp0.texture.constructor.create === 'function') {
      RenderTextureC = sp0.texture.constructor;
    }
    if (!renderer) {
      if (sp0 && sp0.texture) renderer = etsiRenderer(sp0.texture);
      if (!renderer && display.children) for (let i = 0; i < display.children.length && !renderer; i++) if (display.children[i] && display.children[i].texture) renderer = etsiRenderer(display.children[i].texture);
      if (!renderer && master.children) for (let i = 0; i < master.children.length && !renderer; i++) if (master.children[i] && master.children[i].texture) renderer = etsiRenderer(master.children[i].texture);
    }
    return !!(renderer && ContainerC && SpriteC && FilterC && GlProgramC && RenderTextureC);
  };
  const varmistaRT = (w, h) => {
    const nw = Math.max(rtW, Math.min(4096, Math.max(128, Math.ceil(w / 128) * 128)));
    const nh = Math.max(rtH, Math.min(4096, Math.max(128, Math.ceil(h / 128) * 128)));
    if (!occRT || !outRT) {
      rtW = nw; rtH = nh;
      occRT = RenderTextureC.create({ width: rtW, height: rtH, dynamic: true, scaleMode: 'nearest' });
      outRT = RenderTextureC.create({ width: rtW, height: rtH, dynamic: true, scaleMode: 'nearest' });
      tilasto.rtKoko = rtW + 'x' + rtH;
    } else if (nw > rtW || nh > rtH) {
      rtW = nw; rtH = nh;
      occRT.resize(rtW, rtH);
      outRT.resize(rtW, rtH);
      tilasto.rtKoko = rtW + 'x' + rtH;
    }
    if (!aariFilter) {
      const glProgram = GlProgramC.from({
        vertex: `in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vOccCoord;
out vec2 vPx;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
void main(void) {
  vec2 pos = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  vOccCoord = pos / uOutputTexture.xy;
  vPx = uInputSize.zw;
  pos.x = pos.x * (2.0 / uOutputTexture.x) - 1.0;
  pos.y = pos.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(pos, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}`,
        fragment: `in vec2 vTextureCoord;
in vec2 vOccCoord;
in vec2 vPx;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uOccTexture;
void main(void) {
  if (texture(uOccTexture, vOccCoord).a < 0.5) {
    finalColor = vec4(0.0);
    return;
  }
  float c = texture(uTexture, vTextureCoord).a;
  if (c <= 0.5) {
    finalColor = vec4(0.0);
    return;
  }
  vec2 px = vPx;
  float aL = texture(uTexture, vTextureCoord + vec2(-px.x, 0.0)).a;
  float aR = texture(uTexture, vTextureCoord + vec2(px.x, 0.0)).a;
  float aU = texture(uTexture, vTextureCoord + vec2(0.0, -px.y)).a;
  float aD = texture(uTexture, vTextureCoord + vec2(0.0, px.y)).a;
  if (min(min(aL, aR), min(aU, aD)) < 0.5) {
    finalColor = vec4(0.55294, 1.0, 0.35294, 1.0);
  } else {
    finalColor = vec4(0.0);
  }
}`,
        name: 'zombi-aari-filter'
      });
      aariFilter = new FilterC({
        gpuProgram: null,
        glProgram,
        padding: 2,
        resolution: 1,
        resources: { uOccTexture: occRT.source }
      });
    }
    if (!occContainer) occContainer = new ContainerC();
    if (!avaRoot) {
      avaRoot = new ContainerC();
      avaContainer = new ContainerC();
      avaContainer.filters = [aariFilter];
      avaRoot.addChild(avaContainer);
    }
  };
  const otaSprite = (pool, idx) => {
    while (pool.length <= idx) {
      const s = new SpriteC();
      s.eventMode = 'none';
      pool.push(s);
    }
    return pool[idx];
  };
  const piilota = () => {
    if (outSprite) outSprite.visible = false;
    if (aariContainer) aariContainer.visible = false;
  };
  // vuoroSallii on AMMUNTA:n sisällä eikä näy tänne: sen kutsu heitti ReferenceErrorin ja koukun try nieli sen, joten ääriviivat eivät piirtyneet kenellekään (63cba6c-8378154).
  let omaPois = false; try { omaPois = localStorage.getItem('zombit.aariviivat.pois') === '1'; } catch (x) {}   // kp 1.11. 23:22 :ääriviivat (811.js), oma asetus
  const aariSallii = () => { if (omaPois) return false; if (!ASETUS.vuoro) return true; const V = SAILO.ammunta && SAILO.ammunta.vuoro, vu = V && V.vu; return !!vu && vu.id === omaId() && (vu.vaihe === 1 || V.siirtynyt === vu.nro); };
  const aja = () => {
    if (suljettu || !ASETUS.aariviivat || !aariSallii()) { piilota(); return; }   // kp 1.11. 20:12: vain pelaajalle, spectatorit ei näe
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    tilasto.kehykset++;
    try {
      const rc = haeRc(); if (!rc) { piilota(); return; }
      const master = rc.master || rc._master, display = rc.display || rc._display, list = rc._sortableSprites;
      if (!master || !display || !Array.isArray(list) || !list.length) { piilota(); return; }
      const n = Math.min(list.length, rc._spriteCount != null && rc._spriteCount > 0 ? rc._spriteCount : list.length);
      const omaI = omaIndeksi();
      const eiEste = new Set(), kohteetMap = new Map();
      let ekaSp0 = null;
      const units = e.getRoomObjects(huone, 100) || [];
      for (let i = 0; i < units.length; i++) {
        const o = units[i]; if (!o || !o.visualization || !o.visualization.sprites) continue;
        const sps = o.visualization.sprites;
        for (let k = 0; k < sps.length; k++) if (sps[k]) eiEste.add(sps[k]);
        const sp0 = sps[0]; if (!sp0 || sp0.visible === false || !sp0.texture || (sp0.alpha != null && sp0.alpha <= 0)) continue;
        if (!ekaSp0) ekaSp0 = sp0;
        const onOma = (omaI != null && o.id === omaI) || !!(o.visualization._ownUser) || sp0.spriteType === 4;
        const onZombi = o.id < 0 && (!o.model || !o.model.getValue || o.model.getValue('figure_posture') !== 'lay');
        if (onOma || onZombi) kohteetMap.set(sp0, onOma ? 2 : 1);
      }
      const cursors = (e.getRoomObjects && e.getRoomObjects(huone, 200)) || [];
      for (let i = 0; i < cursors.length; i++) {
        const sps = cursors[i] && cursors[i].visualization && cursors[i].visualization.sprites;
        if (sps) for (let k = 0; k < sps.length; k++) if (sps[k]) eiEste.add(sps[k]);
      }
      if (!kohteetMap.size) { tilasto.zombit = 0; tilasto.peitossa = 0; tilasto.esteet = 0; tilasto.erit = 0; tilasto.ohitetutKehykset++; piilota(); return; }
      const hahmot = [];
      let minIdx = n, uMinX = 1e9, uMinY = 1e9, uMaxX = -1e9, uMaxY = -1e9;
      for (let i = 0; i < n; i++) {
        const ent = list[i], sp = ent && ent.sprite;
        const tyyppi = sp && kohteetMap.get(sp);
        if (!tyyppi) continue;
        const tex = sp.texture, w = (tex && tex.width) || sp.width || 90, h = (tex && tex.height) || sp.height || 130;
        if (w <= 0 || h <= 0) continue;
        const rx = Math.round(ent.x), ry = Math.round(ent.y);
        const x0 = sp.flipH ? rx - w : rx, y0 = sp.flipV ? ry - h : ry, x1 = x0 + w, y1 = y0 + h;
        hahmot.push({ sp, rx, ry, x0, y0, x1, y1, w, h, idx: i, oma: tyyppi === 2, esteet: [] });
        if (i < minIdx) minIdx = i;
        if (x0 - 2 < uMinX) uMinX = x0 - 2;
        if (y0 - 2 < uMinY) uMinY = y0 - 2;
        if (x1 + 2 > uMaxX) uMaxX = x1 + 2;
        if (y1 + 2 > uMaxY) uMaxY = y1 + 2;
      }
      tilasto.zombit = hahmot.length;
      if (!hahmot.length) { tilasto.peitossa = 0; tilasto.esteet = 0; tilasto.erit = 0; tilasto.ohitetutKehykset++; piilota(); return; }
      let esteLkm = 0;
      for (let j = minIdx + 1; j < n; j++) {
        const ent = list[j], sp = ent && ent.sprite;
        if (!sp || sp.visible === false || !sp.texture || eiEste.has(sp)) continue;
        if ((sp.alpha != null && sp.alpha < 128) || sp.blendMode === 'add') continue;
        const ln = sp.libraryAssetName || sp.tag || '';
        if (ln && /_sd_|shadow/i.test(ln)) continue;
        const tex = sp.texture, w = (tex && tex.width) || sp.width || 0, h = (tex && tex.height) || sp.height || 0;
        if (w <= 0 || h <= 0) continue;
        const rx = Math.round(ent.x), ry = Math.round(ent.y);
        const x0 = sp.flipH ? rx - w : rx, y0 = sp.flipV ? ry - h : ry, x1 = x0 + w, y1 = y0 + h;
        if (x1 <= uMinX || x0 >= uMaxX || y1 <= uMinY || y0 >= uMaxY) continue;
        let rec = null;
        for (let k = 0; k < hahmot.length; k++) {
          const A = hahmot[k]; if (A.idx >= j) break;
          if (x1 > A.x0 - 1 && x0 < A.x1 + 1 && y1 > A.y0 - 1 && y0 < A.y1 + 1) {
            if (!rec) { rec = { sp, rx, ry, x0, y0, x1, y1, w, h, idx: j }; esteLkm++; }
            A.esteet.push(rec);
          }
        }
      }
      const peittyvat = [];
      let bMinX = 1e9, bMinY = 1e9, bMaxX = -1e9, bMaxY = -1e9;
      for (let i = 0; i < hahmot.length; i++) {
        const A = hahmot[i]; if (!A.esteet.length) continue;
        peittyvat.push(A);
        if (A.x0 < bMinX) bMinX = A.x0;
        if (A.y0 < bMinY) bMinY = A.y0;
        if (A.x1 > bMaxX) bMaxX = A.x1;
        if (A.y1 > bMaxY) bMaxY = A.y1;
      }
      tilasto.peitossa = peittyvat.length;
      tilasto.esteet = esteLkm;
      if (!peittyvat.length) { tilasto.erit = 0; tilasto.ohitetutKehykset++; piilota(); return; }
      if (!varmistaPixi(rc, ekaSp0 || peittyvat[0].sp)) { piilota(); return; }
      const bx = bMinX - 2, by = bMinY - 2, bw = Math.max(4, bMaxX - bMinX + 4), bh = Math.max(4, bMaxY - bMinY + 4);
      varmistaRT(bw, bh);
      // Ryhmittely syvyyseriin: uusi erä jos nykyisessä erässä on jo este O (O.idx < A.idx), joka leikkaa A:n laatikkoa.
      const erienLista = [];
      let era = null;
      for (let i = 0; i < peittyvat.length; i++) {
        const A = peittyvat[i];
        let leikkaaVanhaa = false;
        if (era) {
          for (let m = 0; m < era.esteet.length; m++) {
            const O = era.esteet[m];
            if (O.idx < A.idx && O.x1 > A.x0 - 1 && O.x0 < A.x1 + 1 && O.y1 > A.y0 - 1 && O.y0 < A.y1 + 1) { leikkaaVanhaa = true; break; }
          }
        }
        if (!era || leikkaaVanhaa) { era = { hahmot: [], esteet: [], esteSet: new Set() }; erienLista.push(era); }
        era.hahmot.push(A);
        for (let m = 0; m < A.esteet.length; m++) {
          const O = A.esteet[m];
          if (!era.esteSet.has(O.sp)) { era.esteSet.add(O.sp); era.esteet.push(O); }
        }
      }
      tilasto.erit = erienLista.length;
      let ekaPass = true;
      for (let eIdx = 0; eIdx < erienLista.length; eIdx++) {
        const E = erienLista[eIdx];
        occContainer.removeChildren();
        for (let m = 0; m < E.esteet.length; m++) {
          const O = E.esteet[m], osp = O.sp, s = otaSprite(occPool, m);
          const mag = (osp.scale && osp.scale > 0) ? osp.scale : 1;
          s.texture = osp.texture;
          s.x = O.rx - bx;
          s.y = O.ry - by;
          s.scale.x = osp.flipH ? -mag : mag;
          s.scale.y = osp.flipV ? -mag : mag;
          s.alpha = osp.alpha != null ? osp.alpha / 255 : 1;
          s.tint = 0xffffff;
          s.visible = true;
          occContainer.addChild(s);
        }
        renderer.render({ container: occContainer, target: occRT, clear: true });
        // Pakataan erän hahmot ei-leikkaaviin alikerroksiin (enintään 4), jotta vierekkäiset zombit saavat omat ääriviivansa.
        const kerrokset = [];
        for (let i = 0; i < E.hahmot.length; i++) {
          const A = E.hahmot[i];
          let sijoitettu = false;
          for (let k = 0; k < kerrokset.length; k++) {
            const L = kerrokset[k];
            let tormaa = false;
            for (let u = 0; u < L.length; u++) {
              const B = L[u];
              if (A.oma !== B.oma || (A.x1 > B.x0 - 2 && A.x0 < B.x1 + 2 && A.y1 > B.y0 - 2 && A.y0 < B.y1 + 2)) { tormaa = true; break; }
            }
            if (!tormaa) { L.push(A); sijoitettu = true; break; }
          }
          if (!sijoitettu) {
            if (kerrokset.length < 4) kerrokset.push([A]);
            else kerrokset[kerrokset.length - 1].push(A);
          }
        }
        for (let k = 0; k < kerrokset.length; k++) {
          const L = kerrokset[k];
          avaContainer.removeChildren();
          for (let u = 0; u < L.length; u++) {
            const A = L[u], asp = A.sp, s = otaSprite(avaPool, u);
            const mag = (asp.scale && asp.scale > 0) ? asp.scale : 1;
            s.texture = asp.texture;
            s.x = A.rx - bx;
            s.y = A.ry - by;
            s.scale.x = asp.flipH ? -mag : mag;
            s.scale.y = asp.flipV ? -mag : mag;
            s.alpha = 1;
            s.tint = 0xffffff;
            s.visible = true;
            avaContainer.addChild(s);
          }
          renderer.render({ container: avaRoot, target: outRT, clear: ekaPass });
          ekaPass = false;
        }
      }
      if (!aariContainer) {
        aariContainer = new ContainerC();
        aariContainer.label = '__zombiAariviivat';
        aariContainer.eventMode = 'none';
        aariContainer.interactiveChildren = false;
        outSprite = new SpriteC(outRT);
        outSprite.eventMode = 'none';
        aariContainer.addChild(outSprite);
      }
      if (aariContainer.parent !== master) {
        if (master.children) {
          for (let i = master.children.length - 1; i >= 0; i--) {
            const ch = master.children[i];
            if (ch && ch !== aariContainer && ch.label === '__zombiAariviivat') {
              try { master.removeChild(ch); if (ch.destroy) ch.destroy({ children: true }); } catch (x) {}
            }
          }
        }
        master.addChild(aariContainer);
      }
      aariContainer.x = display.x;
      aariContainer.y = display.y;
      if (display.scale) { aariContainer.scale.x = display.scale.x; aariContainer.scale.y = display.scale.y; }
      outSprite.texture = outRT;
      outSprite.x = bx;
      outSprite.y = by;
      outSprite.visible = true;
      aariContainer.visible = true;
      tilasto.piirretytKehykset++;
    } catch (x) {
      piilota();
    }
    const dt = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0;
    tilasto.aikaMs = Math.round(dt * 1000) / 1000;
    tilasto.keskiMs = Math.round(((tilasto.keskiMs * (tilasto.kehykset - 1) + dt) / tilasto.kehykset) * 1000) / 1000;
    if (dt > tilasto.maxMs) tilasto.maxMs = Math.round(dt * 1000) / 1000;
  };
  const koukuta = () => {
    const rc = haeRc(); if (!rc) return false;
    if (koukutettuRc === rc && rc.update === koukkuFn) return true;
    try { if (typeof rc.__zombiAariSiivoa === 'function') rc.__zombiAariSiivoa(); } catch (x) {}
    const orig = typeof rc.update === 'function' ? rc.update : function () {};
    koukutettuRc = rc; alkupUpdate = orig;
    koukkuFn = function () {
      const r = orig.apply(this, arguments);
      viimeKoukkuMs = Date.now();
      try { aja(); } catch (x) {}
      return r;
    };
    rc.update = koukkuFn;
    rc.__zombiAariSiivoa = sulje;
    return true;
  };
  // kp 1.11. 23:52 valkoinen ruutu, toistettu robolla 2.11. 00:16: display.mask on huoneen valkoinen rajausmaski. Sen vapauttaminen toisesta kontista jättää includeInBuild=true, jolloin se piirtyy koko huoneen päälle kunnes kamera liikkuu. Vanhat instanssit tekevät tämän vielä pysähtyessään.
  const paranna = () => {
    const rc = haeRc(), master = rc && (rc.master || rc._master), display = rc && (rc.display || rc._display), m = display && display.mask;
    if (!m || m.includeInBuild !== true) return;
    m.includeInBuild = false;
    const g = master && (master.renderGroup || master.parentRenderGroup);
    if (g) g.structureDidChange = true;
  };
  const paivita = () => {
    if (suljettu) return;
    try { paranna(); } catch (x) {}
    if (!ASETUS.aariviivat) { piilota(); return; }
    const ok = koukuta();
    if (!ok || Date.now() - viimeKoukkuMs > 80) aja();
  };
  const sulje = () => {
    suljettu = true;
    try {
      if (koukutettuRc) {
        if (koukutettuRc.update === koukkuFn && alkupUpdate) koukutettuRc.update = alkupUpdate;
        if (koukutettuRc.__zombiAariSiivoa === sulje) delete koukutettuRc.__zombiAariSiivoa;
      }
    } catch (x) {}
    koukutettuRc = alkupUpdate = koukkuFn = null;
    try { if (aariContainer) { if (aariContainer.parent) aariContainer.parent.removeChild(aariContainer); if (aariContainer.destroy) aariContainer.destroy({ children: true }); } } catch (x) {}
    aariContainer = outSprite = null;
    try { if (occContainer && occContainer.destroy) occContainer.removeChildren(); } catch (x) {}
    try { if (avaContainer) { avaContainer.filters = null; avaContainer.removeChildren(); } } catch (x) {}
    for (const s of occPool) { try { if (s && s.destroy) s.destroy(); } catch (x) {} } occPool.length = 0;
    for (const s of avaPool) { try { if (s && s.destroy) s.destroy(); } catch (x) {} } avaPool.length = 0;
    try { if (occContainer && occContainer.destroy) occContainer.destroy(); } catch (x) {}
    try { if (avaContainer && avaContainer.destroy) avaContainer.destroy(); } catch (x) {}
    try { if (avaRoot && avaRoot.destroy) avaRoot.destroy(); } catch (x) {}
    occContainer = avaContainer = avaRoot = null;
    try { if (aariFilter && aariFilter.destroy) aariFilter.destroy(); } catch (x) {} aariFilter = null;
    try { if (occRT && occRT.destroy) occRT.destroy(true); } catch (x) {} occRT = null;
    try { if (outRT && outRT.destroy) outRT.destroy(true); } catch (x) {} outRT = null;
    rtW = rtH = 0;
  };
  return { paivita, sulje, tila: () => Object.assign({}, tilasto), vaihda: () => { omaPois = !omaPois; try { localStorage.setItem('zombit.aariviivat.pois', omaPois ? '1' : '0'); } catch (x) {} return !omaPois; } };
})();
tila.aariviivat = AARIVIIVAT;
const piirra = () => {
  // Zombikohtainen interpolointi: jokainen zombi interpoloidaan omasta viimeisestä askelajastaan (viimeAskelMs) omalla askelvälillään (piirtoAskelMs).
  // Kiinni jäänyt pelaaja EI näe omaa muuttunutta versiotaan (z.muuttunut && z.lahdeId === omaId()).
  const nyt = Date.now(), tikki = Math.max(50, Number(ASETUS.tikki) || 250), { z: Z } = ruudukko, minunId = omaId();
  const nakyvat = new Set();
  const kaikki = tila.zombit.concat(tila.muuttuneet || []);
  for (const z of kaikki) {
    if (z.muuttunut && z.lahdeId === minunId) continue;   // lähdepelaaja ei näe omaa muuttunutta versiotaan
    if (AMMUNTA && AMMUNTA.piilossa(z)) continue;   // 811: ampujan tappama zombi katoaa heti (ruumis piirretään erikseen)
    nakyvat.add(z.n);
    const askelMs = Math.max(1, Number(z.piirtoAskelMs || z.askelMs || tikki));
    const alkuMs = Number(z.viimeAskelMs ?? (SAILO.K * tikki));
    const p = Math.max(0, Math.min(1, (nyt - alkuMs) / askelMs));
    let g = piirretyt.get(z.n);
    const x = z.px + (z.x - z.px) * p, y = z.py + (z.y - z.py) * p, zz = Math.max(0, Z[Math.round(y) * ruudukko.W + Math.round(x)] || 0), sd = z.suunta * 45;
    const asu = (z.muuttunut && z.figuuri) ? z.figuuri : (z._asu || (z._asu = valitseAsu(z)));
    if (AMMUNTA) AMMUNTA.piirtoPaikat.set(z.n, { x, y, z: zz, sn: z.synty });
    if (g == null) {
      g = seuraavaId--;
      if (!e.addRoomObjectUser(huone, g, new V(x, y, zz), new V(sd), sd, 1, asu)) continue;
      piirretyt.set(z.n, g);
      SAILO.piirretytIdt.add(g);
      if (ASETUS.vaiheet) { const lz = LZ(); if (lz && lz.piirretty) lz.piirretty(z, g); }   // 1167: oma kuva
    }
    try {
      e.updateRoomObjectUserLocation(huone, g, new V(x, y, zz), null, false, 0, new V(sd), sd, true, false, 16);
      const liikkuu = (z.x !== z.px || z.y !== z.py) && p < 1, asento = z.kuoli >= 0 && !z.syo ? 'lay' : liikkuu ? 'mv' : 'std';
      if (piirrettyAsento.get(z.n) !== asento) { e.updateRoomObjectUserPosture(huone, g, asento, ''); piirrettyAsento.set(z.n, asento); }
    } catch (x) {}
  }
  for (const [n, g] of [...piirretyt.entries()]) {
    if (!nakyvat.has(n)) {
      try { e.removeRoomObjectUser(huone, g); } catch (x) {}
      piirretyt.delete(n);
      piirrettyAsento.delete(n);
      SAILO.piirretytIdt.delete(g);
      if (AMMUNTA) AMMUNTA.piirtoPaikat.delete(n);
    }
  }
  piirraLammikot();
  if (AMMUNTA) AMMUNTA.piirto();
  AARIVIIVAT.paivita();
};
tila.kuva = () => tila.zombit.concat(tila.muuttuneet || []).map(z => ({
  n: z.n, muuttunut: !!z.muuttunut, nimi: z.nimi || ('Zombi ' + z.n), lahdeId: z.lahdeId ?? null, lahdeNimi: z.lahdeNimi ?? null,
  x: z.x, y: z.y, kuoli: z.kuoli, syo: !!z.syo, syoId: z.syoId ?? null, kohde: z.kohdeId ?? null,
  odottaaSynkkaa: z.odottaaSynkkaa ?? null, poistumassa: !!z.poistumassa,
  huomaa: z.huomaa, luovutus: z.luovutus, meneta: z.meneta, kuulo: z.kuulo,
  perusAskelMs: z.perusAskelMs, askelMs: z.askelMs, reaktioMs: z.reaktioMs || 0,
  tila: z.syo ? 'syo' : z.kuoli >= 0 ? 'kuoli' : z.kohdeId != null ? ((z.reaktioMs || 0) > 0 ? 'reagoi' : 'jahtaa') : (z.vTaukoMs || 0) > 0 ? 'seisoo' : 'vaeltaa',
  kontakti: z.kontaktiMs ? (z.kontakti + 's/' + z.kontaktiRaja + 's') : null,
  id: piirretyt.get(z.n) ?? null,
}));

// ---- Huoneen julkisen chatin kuuntelu (RSCE_CHAT_EVENT, sama väylä kuin 681.js:238-247 ja 682.js:242-245) + salaisen sanan nielu
const SALAISET_SANAT = new Set((Array.isArray(ASETUS.salaisetSanat) ? ASETUS.salaisetSanat : []).map(s => String(s).toLowerCase()));   // huonekohtainen (HUONEET); 684: zk684, zl684, zc684, 73514k
let viimeChatAvain = '', viimeChatAika = 0;
const tallennaAani = (roomIndex, teksti, chatType) => {
  if (chatType !== 0 && chatType !== 2) return;   // vain julkinen puhe (0) ja huuto (2); kuiskaus (1) ohitetaan
  const viesti = String(teksti || '').trim();
  if (!viesti || viesti.startsWith(':')) return;
  const ala = viesti.toLowerCase();
  const omaSana = String(ASETUS.salasana || '').trim().toLowerCase();
  if ((omaSana && ala === omaSana) || SALAISET_SANAT.has(ala)) return;
  const nyt = Date.now(), avain = roomIndex + ':' + chatType + ':' + ala;
  if (avain === viimeChatAvain && nyt - viimeChatAika < 150) return;
  viimeChatAvain = avain; viimeChatAika = nyt;
  const P = pelaajat(), puhuja = P.find(p => p.i === Number(roomIndex));
  if (!puhuja || !onKohde(puhuja)) return;
  const tikki = Math.max(50, Number(ASETUS.tikki) || 250);
  // Kiinnitetään ääni tulevaan tikkiin floor(vastaanotto / tikki) + 2, jotta pieni vastaanottoajan ero ei hajota simulaatiota.
  const kAani = Math.floor(nyt / tikki) + 2, huuto = chatType === 2;
  SAILO.aanet.push({ id: puhuja.id, x: puhuja.x, y: puhuja.y, k: kAani, alkuMs: kAani * tikki, voima: huuto ? 1.5 : 1, huuto });
  if (SAILO.aanet.length > 60) SAILO.aanet.shift();
};
const kuuleChat = ev => {
  try {
    if (!ev || (ev.chatType !== 0 && ev.chatType !== 2)) return;
    if (ev.session && ev.session.roomId != null && Number(ev.session.roomId) !== huone) return;
    tallennaAani(ev.objectId, ev.message, ev.chatType);
  } catch (x) {}
};
const vayla = e && e.events;
if (vayla && typeof vayla.addEventListener === 'function') vayla.addEventListener('RSCE_CHAT_EVENT', kuuleChat);
tila._kuuleChat = kuuleChat;
// ---- maalisuoja (kp 30.10. 22:16 "tee teleportista nopeempi maaliin robo, res kuoli kun se pääs läpi. semmonen ei oo kivaa. ei kerennyt siis teleportata"):
//   wiredin voittokuiskaus "%user% pääsi radan N läpi!" (chatType 1, näkyy kaikille huoneessa) -> pelaaja on ASETUS.maaliSuojaMs (6 s) immuuni:
//   zombit eivät valitse häntä eivätkä kerrytä kontaktia (valitseKohde + paivitaKontaktit, sama sääntö johtajalla ja seuraajilla), eikä hänen oma kuole() aja.
//   Pelaaja tunnistetaan NIMESTÄ (ei objectId:stä, 684.js:n kuuleMaali reagoi vain omaan indeksiin). Suojan loppu kiinnitetään tikkiin
//   floor(vastaanotto / tikki) + 2 kuten äänet, jotta pieni vastaanottoajan ero ei hajota simulaatiota. Tilaan kajotaan vain tikissä (ei heti tässä).
const MAALI = /^(.+) pääsi radan \d+ läpi!$/;
const kuuleMaali = ev => {
  try {
    if (!ev || ev.chatType !== 1) return;
    if (ev.session && ev.session.roomId != null && Number(ev.session.roomId) !== huone) return;
    const m = MAALI.exec(String(ev.message || '').trim()); if (!m) return;
    const nimi = m[1].trim(), P = pelaajat();
    const p = P.find(q => q.nimi === nimi) || P.find(q => String(q.nimi || '').toLowerCase() === nimi.toLowerCase());
    if (!p) { lokiin({ maali: nimi, id: null, syy: 'nimeä ei löydy pelaajista' }); return; }
    const nyt = Date.now(), tikki = Math.max(50, Number(ASETUS.tikki) || 250), suojaMs = Math.max(0, Number(ASETUS.maaliSuojaMs ?? 6000));
    const vanha = SAILO.maalissa.get(p.id);
    if (vanha && nyt - vanha.saapui < 2000) return;   // sama kuiskaus kahdesti (tuplatoimitus) ei siirrä loppua
    for (const [pid, v] of SAILO.maalissa) if (!v || nyt - v.loppuMs > 60000) SAILO.maalissa.delete(pid);
    const loppuMs = (Math.floor(nyt / tikki) + 2) * tikki + suojaMs;
    SAILO.maalissa.set(p.id, { nimi, saapui: nyt, loppuMs });
    lokiin({ maali: nimi, id: p.id, suojaMs });
  } catch (x) {}
};
if (vayla && typeof vayla.addEventListener === 'function') vayla.addEventListener('RSCE_CHAT_EVENT', kuuleMaali);
tila._kuuleMaali = kuuleMaali; tila.maalissa = SAILO.maalissa;

// ---- wired-script-hybridi (682.js:153-206, 442): salaisen sanan lähetys + kaiun nielu (suu ei liiku) + puhekuplan piilotus
//   Piilotettavat sanat: salasana (684 kuolema) + aloitusSana (811 pelin aloitus) + lopetusSana (811 pelin loppu, vaihe 1c). Tyhjät pois -> 684:ssä sama joukko kuin ennen ([zk684]).
const piiloSanat = () => [ASETUS.salasana, ASETUS.aloitusSana, ASETUS.lopetusSana, ASETUS.voittoSana, ASETUS.vuoro && ASETUS.vuoro.eiPaaseSana].map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
// ---- ratoja_tehty -luku (var 5 -portti, kp 22:48-22:49): sama 7012-kysely ja vastaus kuin 682.js:153-178 (sendRawPacket(7012,[1,i]) -> parser { type 1, objectId, values [{id,value}], wiredIds }).
//   Muuttuja on huoneen OMAN viite-boksin id ('room:<boksi>'; boksi osoittaa 656:n ratoja_tehty-muuttujaan room:439263), joten id on huonekohtainen (ASETUS.vuoro.rataMuuttuja).
//   RM.luettu = aika jolloin vastaus SISALSI muuttujan; RM.vastasi = aika jolloin mika tahansa oma 7012-vastaus tuli (erottaa "ei vastausta" ja "vastaus ilman muuttujaa").
const RM = { odottaa: 0, arvo: null, luettu: 0, vastasi: 0, kysytty: 0 };
const rataKuule = p => { const V = ASETUS.vuoro; const id = V && V.rataMuuttuja; if (!id) return false;
  const meille = !!RM.odottaa && Date.now() - RM.odottaa < 5000; RM.vastasi = Date.now(); if (meille) RM.odottaa = 0;
  const r = p.values.find(x => x && x.id === id);
  if (r && r.value != null && isFinite(Number(r.value))) { RM.arvo = Number(r.value); RM.luettu = Date.now(); }
  return meille; };   // vain oma kysymys niellään (kuten 682.js), muiden vastausten annetaan kulkea
const kysyRata = () => { try { const V = ASETUS.vuoro; if (!V || !V.rataMuuttuja) return false;
  const c = koukku(), i = omaIndeksi(); if (!c || i == null || i < 0 || typeof c.sendRawPacket !== 'function') return false;
  RM.odottaa = Date.now(); RM.kysytty++; c.sendRawPacket(7012, [1, i], 'zj' + huone); return true;
} catch (x) { lokiin({ rata: 'kysely virhe', viesti: String(x) }); return false; } };
// kp 31.10. 23:57 liike kuten shooterissa :457, :460: palvelimen vahvistama paikka pelaajille (1640)
const palvelin = new Map(), tilaKuuntelijat = new Set(), tilaKoukut = [];
let tilaViimeinenRef = null;
const kasitteleTila = (st, ev) => {
  if (st && st === tilaViimeinenRef) return; tilaViimeinenRef = st;   // vertaa paketin statuses-taulukkoa, EI tapahtumaoliota: client käyttää yhtä 1640-oliota kaikille paketeille, joten ev===ref pudotti jokaisen paketin ensimmäisen jälkeen (palvelinruutu jäätyi -> väärä suunta, jumi)
  const s = istunto(), ud = s && s.userDataManager; if (!ud) return;
  const nyt = Date.now(), muuttui = [];
  for (const it of st) { const d = ud.getUserDataByIndex && ud.getUserDataByIndex(it.id); if (!d || !d.name || d.type !== 1) continue;
    palvelin.set(d.name, { x: it.didMove ? it.targetX : it.x, y: it.didMove ? it.targetY : it.y, liikkuu: !!it.didMove, t: nyt }); muuttui.push(d.name); }
  for (const n of muuttui) tilaKuuntelijat.forEach(f => { try { f(n); } catch (x) {} });
};
const koukutaTila = () => {
  try {
    const c = yhteys(), m = c && dv(c, '_messages'), byId = m && dv(m, '_messageInstancesById'), hs = byId && byId.get && byId.get(1640); if (!hs) return false;
    for (const h of hs) { if (h.__kshTila) continue; const cb = h._callBack; if (typeof cb !== 'function') continue; h.__kshTila = true; tilaKoukut.push([h, cb]);
      h._callBack = function (ev) { const r = cb.apply(this, arguments); try { const p = ev && (ev.getParser ? ev.getParser() : (ev.parser || ev._parser)), st = p && (p.statuses || p._statuses); if (st) kasitteleTila(st, ev); } catch (x) {} return r; }; }
    return true;
  } catch (x) { return false; }
};
let koukkuYhteys = null, koukkuOma = null, koukkuAlkup = null;
const koukku = () => {
  const c = yhteys(); if (!c || typeof c.handleMessages !== 'function') return null;
  if (koukkuYhteys === c && c.handleMessages === koukkuOma) return c;
  const alkup = c.handleMessages;
  const oma = function (...viestit) {
    const julkiset = [];
    try {
      const sanat = piiloSanat();   // 684: [zk684] (ennallaan) · 811: [za811] (aloitusSana; salasana tyhjä)
      const msgs = dv(c, '_messages');
      const kuiskausLuokat = new Set((msgs && msgs.getEvents && msgs.getEvents(2704) || []).map(x => x && x.constructor));
      const huutoLuokat = new Set((msgs && msgs.getEvents && msgs.getEvents(1036) || []).map(x => x && x.constructor));
      const puheLuokat = new Set((msgs && msgs.getEvents && msgs.getEvents(1446) || []).map(x => x && x.constructor));
      let i;
      viestit = viestit.filter(v => {
        const p = v && (v.getParser ? v.getParser() : (v.parser || v._parser));
        const st = p && (p.statuses || p._statuses);
        if (st) kasitteleTila(st, v);   // kp 31.10. 23:57 liike kuten shooterissa :463 (käyttäjätilapaketti 1640)
        // Palvelin kaiuttaa wf_trg_says_something (piilota=1) -koodin lähettäjälle kuiskauksena (2704) -> niellään, ettei suu liiku eikä kuplaa synny.
        if (sanat.length && p && typeof p.message === 'string' && sanat.includes(p.message.trim().toLowerCase())) {
          if (i === undefined) i = omaIndeksi();
          if (i == null || p.roomIndex === i) return false;
        }
        if (ASETUS.vuoro && ASETUS.vuoro.rataMuuttuja && p && p.type === 1 && Array.isArray(p.values) && Array.isArray(p.wiredIds)) {   // 7012-vastaus omalle indeksille -> ratoja_tehty
          if (i === undefined) i = omaIndeksi();
          if (i != null && p.objectId === i && rataKuule(p)) return false;
        }
        if (p && typeof p.message === 'string' && typeof p.roomIndex === 'number' && !kuiskausLuokat.has(v.constructor) && p.chatType !== 1) {
          const onHuuto = huutoLuokat.has(v.constructor) || p.chatType === 2;
          const onPuhe = puheLuokat.has(v.constructor) || p.chatType === 0 || (!kuiskausLuokat.size && p.chatType == null);
          if (onHuuto || onPuhe) julkiset.push([p.roomIndex, p.message, onHuuto ? 2 : 0]);
        }
        return true;
      });
      if (!viestit.length) return;
    } catch (x) {}
    const tulos = alkup.apply(this, viestit);
    for (const [ri, msg, ct] of julkiset) tallennaAani(ri, msg, ct);
    return tulos;
  };
  c.handleMessages = oma; koukkuYhteys = c; koukkuOma = oma; koukkuAlkup = alkup; return c;
};
const kuplaPiiloon = el => {
  try {
    for (const sana of piiloSanat()) {
      const esc = sana.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(':\\s*' + esc + '\\s*↩?\\s*$', 'i').test(el.textContent || '') && el.style.display !== 'none') { el.style.display = 'none'; return; }
    }
  } catch (x) {}
};
const kuplat = () => { for (const b of document.querySelectorAll('.bubble-container')) kuplaPiiloon(b); };
const kuplaVahti = new MutationObserver(kuplat);
if (document.body) kuplaVahti.observe(document.body, { childList: true, subtree: true, characterData: true });
const kuplaAjastimet = new Set();
// sanaIn: oletus ASETUS.salasana (684 kuolema); 811 kutsuu ASETUS.aloitusSana (pelin aloitus). Sama lähetys, kaiun nielu ja kuplan piilotus.
const sanoSalainen = (sanaIn) => {
  const sana = String(sanaIn == null ? (ASETUS.salasana || '') : sanaIn).trim(); if (!sana) return false;
  try {
    koukku();
    const s = istunto(); if (!s || typeof s.sendChatMessage !== 'function') return false;
    s.sendChatMessage(sana, 0);
    kuplat();
    for (const ms of [30, 300, 1000]) {
      const aj = setTimeout(kuplat, ms);
      if (aj && typeof aj.unref === 'function') aj.unref();
      kuplaAjastimet.add(aj);
    }
    return true;
  } catch (x) { lokiin({ salasanaVirhe: String(x) }); return false; }
};
tila._sanoSalainen = sanoSalainen;

// ---- voittosana kerran per pelaaja IKINA (kp 22:49-22:50 "semsi sai uudellee radan läpipääsy onnittelun · vaik oli päässy jo läpi · vaa kerta riittää"):
//   aiempi avain nro:run esti vain saman runin toiston, ja VT-muisti katoaa selaimen latauksessa. Pysyvät lähteet: (1) tämän selaimen localStorage (oma sanottu-lista + 811.js:n
//   h811.t3.<huone> -rivit joilla lapi), (2) VPS-tulostaulu ASETUS.tulosUrl (rivit { id, lapi }, jaettu kaikille selaimille; 811.js POSTaa sinne kun run päättyy).
//   VPS-luku epäonnistuu (verkko / esto, esim. B161) -> luotetaan vain paikalliseen (sanotaan), ettei ensimmäinen onnittelu jää kokonaan pois.
const VOITTO_AVAIN = 'zombit.' + huone + '.voitettu';
const lsLue = k => { try { return localStorage.getItem(k); } catch (x) { return null; } };
const voittoPaik = id => {
  try { const a = JSON.parse(lsLue(VOITTO_AVAIN) || '[]'); if (Array.isArray(a) && a.includes(id)) return true; } catch (x) {}
  try { const a = JSON.parse(lsLue('h811.t3.' + huone) || '[]'); if (Array.isArray(a) && a.some(r => r && Number(r.id) === id && r.lapi)) return true; } catch (x) {}
  return false; };
const voittoKirjaa = id => { try { const a = JSON.parse(lsLue(VOITTO_AVAIN) || '[]'); const l = Array.isArray(a) ? a : []; if (!l.includes(id)) { l.push(id); localStorage.setItem(VOITTO_AVAIN, JSON.stringify(l)); } } catch (x) {} };
const VP = { avain: null, tila: 'ei', jo: false, rivit: null };   // tila: ei | haetaan | valmis | virhe
const vpPelaaja = id => {
  if (Array.isArray(VP.rivit)) {
    const r = VP.rivit.find(x => x && Number(x.id) === Number(id));
    if (r) return r;
  }
  return null;
};
const voittoHae = (id, avain) => {
  VP.avain = avain; VP.tila = 'haetaan';
  const lopeta = (t, a) => {
    if (VP.avain !== avain && avain != null) return;
    VP.tila = t;
    if (Array.isArray(a)) {
      VP.rivit = a;
      if (id != null) VP.jo = a.some(r => r && Number(r.id) === Number(id) && (r.lapi === true || r.lapi === 1));
    } else {
      VP.jo = false;
    }
  };
  if (!ASETUS.tulosUrl || typeof fetch !== 'function') return lopeta('virhe');
  const aj = setTimeout(() => lopeta('virhe'), 8000);
  try { fetch(ASETUS.tulosUrl + '?t=' + Date.now(), { cache: 'no-store' }).then(r => (r && r.ok ? r.json() : null))
    .then(a => { clearTimeout(aj); if (!Array.isArray(a)) return lopeta('virhe'); lopeta('valmis', a); })
    .catch(() => { clearTimeout(aj); lopeta('virhe'); }); } catch (x) { clearTimeout(aj); lopeta('virhe'); } };
// true = pelaaja on jo läpäissyt aiemmin (ei sanota), false = ei (sano), null = VPS-luku kesken (odota)
const voittoJo = (id, avain) => {
  if (voittoPaik(id)) return true;
  const p = vpPelaaja(id);
  if (p && (p.lapi === true || p.lapi === 1)) return true;
  if (VP.avain !== avain) voittoHae(id, avain);
  if (VP.tila === 'haetaan') return null;
  if (VP.tila === 'virhe') lokiin({ voitto: 'tulostaulun luku epäonnistui, luotetaan paikalliseen', avain });
  return VP.tila === 'valmis' && VP.jo; };
tila._voittoJo = voittoJo; tila._voittoKirjaa = voittoKirjaa; tila._VP = VP;
if (ASETUS.tulosUrl && typeof fetch === 'function') voittoHae(null, 'init');
// kp 1.11. 16:11 'hiscoret näyttää erii ku mist toi wave laskettii': lista haettiin vain kerran, joten aloitusaalto laskettiin sivun latauksen aikaisesta ennätyksestä.
const vpPaivita = () => { if (!ASETUS.tulosUrl || typeof fetch !== 'function') return; try { fetch(ASETUS.tulosUrl + '?t=' + Date.now(), { cache: 'no-store' }).then(r => (r && r.ok ? r.json() : null)).then(a => { if (Array.isArray(a)) VP.rivit = a; }).catch(() => {}); } catch (x) {} };
const vpAjastin = setInterval(vpPaivita, 20000);

// ---- oma kiinnijäänti (kp 19:25: paikallinen 'lay' ASETUS.kuolemaMakuu ms ajan ennen zk684-salasanan lähetystä; kp 20:04: iso keskitetty KUOLIT-viesti)
const ilmoita = teksti => {
  const d = document.createElement('div'); d.textContent = teksti;
  d.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:99999;pointer-events:none;padding:8px 16px;'
    + 'background:rgba(90,0,0,.8);color:#fff;font:bold 15px sans-serif;border-radius:6px;transition:opacity .4s';
  document.body.appendChild(d); setTimeout(() => { d.style.opacity = '0'; }, 1600); setTimeout(() => d.remove(), 2100);
};
const naytaKuolit = () => {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  try {
    if (document.querySelectorAll) {
      for (const v of document.querySelectorAll('[data-zombit-kuolit]')) if (v && v.remove) v.remove();
    }
    const d = document.createElement('div');
    if (d.setAttribute) d.setAttribute('data-zombit-kuolit', '1');
    d.textContent = ASETUS.kuoliTeksti;
    if (d.style) {
      d.style.cssText = 'position:fixed;left:50%;top:42%;transform:translate(-50%,-50%);z-index:100000;pointer-events:none;'
        + 'color:#ff1a1a;font:900 72px/1.1 Impact,"Arial Black",sans-serif;letter-spacing:6px;text-transform:uppercase;'
        + 'text-shadow:0 0 18px rgba(180,0,0,.95),0 4px 12px #000,0 0 4px #000;opacity:1;transition:opacity .6s ease-out';
    }
    document.body.appendChild(d);
    const a1 = setTimeout(() => { kuplaAjastimet.delete(a1); if (d.style) d.style.opacity = '0'; }, 1500);
    const a2 = setTimeout(() => { kuplaAjastimet.delete(a2); if (d.remove) d.remove(); }, 2100);
    for (const a of [a1, a2]) {
      if (a && typeof a.unref === 'function') a.unref();
      kuplaAjastimet.add(a);
    }
  } catch (x) {}
};
const omaRuutu = () => {
  const i = omaIndeksi(); if (i == null || i < 0) return null;
  const o = e.getRoomObject(huone, i, 100), L = o && o.getLocation();
  return L ? { i, x: Math.round(L.x), y: Math.round(L.y) } : null;
};
let kuolemaKaynnissa = 0, safeIlmoitettu = 0, omaViimeSyoK = -1, odottavaKuolema = null, kavelyEstoAsti = 0, kavelyH = null, kavelyAlkup = null, kavelyOma = null;
// 811 (kp 31.10. "kuollessa pystyy kävelee"): shooter pitää kuolleena kävelyn, ammunnan ja klikit poissa koko kuollutAsti-ajan (shooter-1.15.2 :1043 ammu, :2081 wasdTick, :2210 pelikankaalle),
//   tässä kuolema + makuu (kavelyEstoAsti) PLUS odotus lopetus-teleporttiin (kuolemaLukkoAsti): vapautuu kun oma ruutu vaihtuu makuun jälkeen, uusi vuoro alkaa tai varaaika kuluu. Vain jos AMMUNTA (811); 684 ei aseta.
let kuolemaLukkoAsti = 0, kuolemaLukkoRuutu = null;
const kuolemaLukossa = (nyt) => nyt < kavelyEstoAsti || nyt < kuolemaLukkoAsti;
const asennaKavelyEsto = () => {
  try {
    const h = e && e.objectEventHandler; if (!h || typeof h.sendWalkUpdate !== 'function') return;
    if (kavelyH === h && h.sendWalkUpdate === kavelyOma) return;
    const alkup = h.sendWalkUpdate;
    kavelyOma = function (...a) { if (kuolemaLukossa(Date.now())) return; return alkup.apply(this, a); };
    h.sendWalkUpdate = kavelyOma; kavelyH = h; kavelyAlkup = alkup;
  } catch (x) {}
};
const puraKavelyEsto = () => { try { if (kavelyH && kavelyH.sendWalkUpdate === kavelyOma) kavelyH.sendWalkUpdate = kavelyAlkup; } catch (x) {} kavelyH = kavelyOma = kavelyAlkup = null; };
// kp 31.10. 12:41 "jos seisoit vaa paikallaa ja et kuollu nii on problem": syy miksi oma kuolema ei nyt voi alkaa (null = voi).
//   Sama ehto askel():ssä (ei paikallista makuuta/lammikkoa ilman kuolemaa) ja kuole():ssa; viimeisin syy näkyy tila.omaTila():ssa.
let omaSyy = null, omaSyyMs = 0;
const omaSyyKirjaa = (syy, x) => { const nyt = Date.now(); if (syy === omaSyy && nyt - omaSyyMs < 1000) return; omaSyy = syy; omaSyyMs = nyt; lokiin(Object.assign({ omaEiKuole: syy }, x || {})); };
const kuolemaEste = (nyt) => {
  if (ASETUS.vaiheet) { const o = omaRuutu(); if (!LZ() || !LZ().yo()) return 'paiva'; if (o && LZ().turvassa(o)) return 'turva'; }
  const makuuMs = Math.max(0, Number(ASETUS.kuolemaMakuu ?? 1500)), lukko = Math.max(1000, Number(ASETUS.kuolemaLukko) || 5000);
  if (nyt - ALKU < ARMO) return 'armo';
  if (nyt - kuolemaKaynnissa < Math.max(lukko, makuuMs)) return 'lukko';
  if (onMaalissa(omaId(), nyt)) return 'maali';
  if (safe && saaSafe()) return 'safe';
  return null;
};
const kuole = (syy, kaappari) => {
  const nyt = Date.now(), makuuMs = Math.max(0, Number(ASETUS.kuolemaMakuu ?? 1500));
  const este = kuolemaEste(nyt);
  if (este) {
    if (este === 'safe' && nyt - safeIlmoitettu > 5000) { safeIlmoitettu = nyt; ilmoita(syy + ' (:safe päällä, ei kuolemaa)'); lokiin({ kuolema: syy, safe: true }); }
    omaSyyKirjaa(este, { kuolema: syy });
    return false;
  }
  kuolemaKaynnissa = nyt; tila.kuolemat++; naytaKuolit(); omaSyy = 'kuoli'; omaSyyMs = nyt;
  // kp 21:21 "kuolema ei näkyny se :lay sun ruudul": muut näkivät kuoleman vasta teleportista (makuun JÄLKEEN) -> kerrotaan kuolema kanavalla heti (ensisijainen lähetys)
  try { SYNK.lahetaKuolema(kaappari); } catch (x) {}
  // kp 20:06 "kun makaa pysty kävellä samalla": oman hahmon kävelykomennot estetään makuun ajan (sendWalkUpdate-kääre, puretaan siivouksessa)
  kavelyEstoAsti = nyt + makuuMs + 300; asennaKavelyEsto();
  // kp 20:28 "hahmo edellee liukuu hetken ku kuolee · jos kuolee liikkees": esto pysäyttää vain UUDET kävelyt, palvelimen kesken
  //   oleva reitti jatkui -> kävelykomento omaan nykyruutuun (alkuperäisellä sendWalkUpdatella) pysäyttää hahmon heti.
  //   Tämä on kävelypyyntö palvelimelle pelaajan nimissä (ei hänen tekonsa), myös 1167:ssä (sama polku kuin 811; jätetty ennalleen 22.12.).
  try { const r0 = omaRuutu(); if (r0 && kavelyH && typeof kavelyAlkup === 'function') kavelyAlkup.call(kavelyH, r0.x, r0.y); } catch (x) {}
  const o = omaRuutu();
  if (o && o.i != null && makuuMs > 0) asetaHahmonAsento(o.i, 'lay');
  // 811 (ASETUS.salasana tyhjä, ei wiredejä): kuolema = makuu + run päättyy (AMMUNTA.omaKuolema), hahmo jää paikalleen eikä mitään sanota.
  if (!String(ASETUS.salasana || '').trim()) { try { if (AMMUNTA) { if (!ASETUS.vaiheet) { kuolemaLukkoAsti = nyt + makuuMs + 300 + Math.max(1000, Number(ASETUS.kuolemaLukkoMaxMs) || 12000); kuolemaLukkoRuutu = o ? { x: o.x, y: o.y } : null; } AMMUNTA.omaKuolema(); } } catch (x) {} }
  const laheta = () => {
    const o2 = omaRuutu() || o;
    if (!String(ASETUS.salasana || '').trim()) {
      if (o2 && o2.i != null) asetaHahmonAsento(o2.i, 'std');
      lokiin({ kuolema: syy, tapa: 'ei wirediä (huone ' + huone + '): makuu + run päättyi', ennen: o && [o.x, o.y], makuuMs });
      return;
    }
    const ok = sanoSalainen();
    if (o2 && o2.i != null) asetaHahmonAsento(o2.i, 'std');
    lokiin({ kuolema: syy, tapa: ok ? 'wired-salasana (' + ASETUS.salasana + ')' : 'salasanan lähetys epäonnistui', ennen: o && [o.x, o.y], makuuMs });
  };
  if (makuuMs > 0) {
    // kp 20:02 "mun hahmo ei teleportannu ollenkaa kuoleman jälkee": live-päivitys kesken makuun pyyhki ajastimen -> zk684 jäi lähtemättä.
    //   Odottava lähetys talteen; siivous lähettää sen heti (ks. return-siivous).
    const aj = setTimeout(() => { kuplaAjastimet.delete(aj); odottavaKuolema = null; laheta(); }, makuuMs);
    odottavaKuolema = { aj, laheta };
    if (aj && typeof aj.unref === 'function') aj.unref();
    kuplaAjastimet.add(aj);
  } else {
    laheta();
  }
  return true;
};
const tarkistaOma = () => {
  if (Date.now() - ALKU < ARMO) return;
  const id = omaId();
  if (!onKohde({ id })) return;
  const o = omaRuutu(); if (!o) return;
  const a = ansaRuutu();
  if (a && o.x === a.x && o.y === a.y) return kuole('Astuit ansaan!');
  const tikki = Math.max(50, Number(ASETUS.tikki) || 250);
  const ikkunaK = Math.max(2, Math.round(2500 / tikki));
  for (const z of tila.zombit.concat(tila.muuttuneet || [])) {
    if (z.muuttunut && z.lahdeId === id) continue;
    if (z.viimeSyoId === id && z.viimeSyoK > omaViimeSyoK && SAILO.K - z.viimeSyoK <= ikkunaK) {
      // F6: kulutetaan vasta kun kuole() oikeasti käynnistyi (este -> yritetään uudelleen ikkunan sisällä, ei hiljaista katoamista)
      if (kuole('Zombi sai sinut kiinni!', z)) omaViimeSyoK = z.viimeSyoK ?? SAILO.K;
      return;
    }
  }
};

// ---- synkka (kp 30.10. 20:45-20:52 "ei zombit oo nyt shared jos ei oo synkas · se oli essential"; SYNKKA-SPEKSI.md, RAPORTTI-SYNKKA.md)
//   Johtaja = pienin user id niistä joiden VALMIS-sydämenlyönti (hei v=1 tai snapshot) on kuultu viimeisen hiljaisuusMs (10 s) sisällä. Johtaja lähettää
//   350 ms välein VAIN snapshotin (tikki + zombit + muuttuneet + lammikot; toimii sydämenlyöntinä), ei-johtajat vain heitä ~2 s välein, kanavana
//   window.kuplaScripts (varalla VPS-WebSocket); muut asettavat oman SAILO-tilansa snapshotiin ja
//   jatkavat omaa simulaatiota + interpolointia. Ilman yhteyttä / johtajaa 10 s: nykyinen paikallinen simulaatio. Johtajuuden vaihtuessa mitään ei
//   nollata: uusi johtaja simuloi eteenpäin viimeksi omaksutusta tilasta. Kiinnijäänti pysyy uhrin omalla koneella.
const SY = (SAILO.synk && typeof SAILO.synk === 'object') ? SAILO.synk : (SAILO.synk = {});   // säilyy live-päivityksen yli
if (!(SY.sykkeet instanceof Map)) SY.sykkeet = new Map();   // id -> { t: viimeisin viesti, tv: viimeisin VALMIS-hei/snap } (paikallinen vastaanottoaika)
if (!(SY.liittynyt >= 0)) SY.liittynyt = 0;   // milloin ws avautui ensimmäisen kerran (nollautuu vain tahattomassa katkeamisessa, ei live-päivityksessä)
if (!(SY.snapAika >= 0)) SY.snapAika = 0;
if (!(SY.snapJohtaja >= 0)) SY.snapJohtaja = 0;
if (SY.maara === undefined) SY.maara = null;
SY.odottava = null;
if (!Array.isArray(SY.kuolemat)) SY.kuolemat = [];   // vastaanotetut {t:'kuoli'}-viestit; käsitellään tiki():ssä
let AMMUNTA = null;   // 811: ammuttavat zombit (määritellään SYNKin jälkeen; SYNK kutsuu sitä vain jos ASETUS.ammuttava)
const SYNK = (() => {
  const S = () => ASETUS.synkka || {};
  const AIHE = String((ASETUS.synkka && ASETUS.synkka.aihe) || 'z684.synk');   // kuplaScripts-aihe: [A-Za-z0-9_.:-] (huonekohtainen, HUONEET; 684: z684.synk)
  // Kanava: ensisijaisesti window.kuplaScripts (Resin palvelinpuolen skriptidatakanava, ei ulkoista palvelinta; sama jolla 681 miinat synkattiin),
  //   varakanavana kp:n VPS-WebSocket jos kuplaScripts puuttuu (vanha client). Ilman kumpaakaan: kanava 'ei' = paikallinen simulaatio.
  let ws = null, ksYht = null, kanava = 'ei', suljettu = false, uudelleenAjastin = null, snapAjastin = null, viimeHei = 0, viimeV = null, hidasAsti = 0, viimeSnapMs = 0;
  const lahetysAjat = [];
  const tilasto = {
    lahetettySnap: 0, lahetettyHei: 0, vastaanotettuSnap: 0, omaksuttuSnap: 0, ohitettu: 0, virhe: null, viimeKoko: 0, viimeKEro: null,
    kanavaVirheet: 0, viimeKanavaKoodi: null, hylattyRaja: 0, hylattyKoko: 0, kaikuMs: 0, typistetty: 0, kuunteluUudelleen: 0,
    lahetettyKuolema: 0, vastaanotettuKuolema: 0, omaksuttuKuolema: 0, kuolemaToistoa: 0, kuolemaOhitettu: 0, kuolemaHylatty: 0, kuolemaEiKanavaa: 0, kuolemaVanha: 0,
  };
  const kuoliJono = [];   // lähettämättä jääneet kuolemaviestit {msg, seuraava}: yksi uusinta 400 ms päästä (snapshotit väistyvät sillä välin)
  let kuoliViimeTs = 0, kuoliViimeData = null, kuoliPalvelinRetry = false;
  const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : d;
  const ksSaatavilla = () => { const ks = window.kuplaScripts; return (ks && typeof ks.subscribe === 'function' && typeof ks.send === 'function' && typeof ks.on === 'function') ? ks : null; };
  const auki = () => kanava === 'kuplaScripts' ? !!ksYht : !!(ws && ws.readyState === 1);
  const kelvollinenSim = () => !!ruudukko && Array.isArray(SAILO.zombit) && (SAILO.zombit.length > 0 || !!ASETUS.aallot || ASETUS.vaiheet) && SAILO.K >= 0;
  // 1167 (katselmus 22.12., K7): palvelin kaikuttaa oman viestin takaisin, joten hiljennyt kaiku = oma yhteys on ollut poikki. Silloin kuunnellaan alusta
  //   (ei valmis -> ei johtoa vanhalla saarekkeen tilalla, muiden snapshotit omaksutaan). Yhteydessä pysyneen tila voittaa; jos kaikki olivat poikki, kaikki kuuntelevat ja pienin id johtaa.
  const katkos = (nyt) => { if (ASETUS.vaiheet && SY.kaiku > 0 && nyt - SY.kaiku > Math.max(1000, num(S().hiljaisuusMs, 10000))) SY.liittynyt = nyt; };
  // Valmis johtajaksi: yhteys auki >= valmisMs (on ehtinyt kuulla kuka on paikalla ja omaksua johtajan snapshotit) ja oma simulaatio olemassa.
  const valmis = (nyt) => auki() && SY.liittynyt > 0 && nyt - SY.liittynyt >= Math.max(0, num(S().valmisMs, 3000)) && kelvollinenSim();
  const kelpaa = (id) => id > 0 && !(Array.isArray(S().eiJohtajaksi) && S().eiJohtajaksi.includes(id));
  // Mitattu 31.10.: piilotetun välilehden ajastimet pyörivät jopa 4 s välein -> zombit hyppivät ja osumaennuste ehtii umpeutua (katoaa + ilmestyy uudelleen). Piilotettu ei johda, jos joku muu voi.
  const piilotettu = () => { try { return !!ASETUS.ammuttava && typeof document !== 'undefined' && document.hidden === true; } catch (x) { return false; } };
  // kp 1.11. 14:15 "multa lähti kymmenii pisteitä randomisti": pienemmän id:n kone otti johtajuuden kesken vuoron omalla, mahdollisesti vanhalla tilalla (piilotetun välilehden ajastimet),
  //   ja muut omaksuivat sen pisteet ja zombit. Kesken vuoron elävää johtajaa ei syrjäytetä; palaava välilehti kuuntelee valmisMs ennen kuin voi johtaa.
  // kp 1.11. 14:22 "pitäskö se host olla se pelaaja itse": vuoron pelaaja johtaa, oma tappo on heti lopullinen eikä ennustetta tarvita. Muut siirtyvät vasta kun kuulevat pelaajan snapshotin (edellinen johtaja kertoo vuoron alkaneen),
  //   ja pelaaja johtaa hostAsti-ajan vuoron jälkeen, jotta muut saavat tiedon vuoron päättymisestä. Hiljainen tai piilotettu pelaaja -> tavallinen vaali.
  const vuoroPelaaja = () => { const vu = S().pelaajaHost !== false && ASETUS.vuoro && SAILO.ammunta && SAILO.ammunta.vuoro && SAILO.ammunta.vuoro.vu; return vu && kelpaa(vu.id) ? vu.id : 0; };
  const pidattyy = (nyt) => vuoroPelaaja() !== omaId() && !!ASETUS.vuoro && !!(SAILO.ammunta && SAILO.ammunta.vuoro && SAILO.ammunta.vuoro.vu) && SY.snapJohtaja > 0 && SY.snapJohtaja !== omaId() && nyt - SY.snapAika < Math.max(1000, num(S().hiljaisuusMs, 10000));
  if (!SY.nakyvaKuuntelu && typeof document !== 'undefined' && document.addEventListener) { SY.nakyvaKuuntelu = true;
    document.addEventListener('visibilitychange', () => { if (!document.hidden && SY.liittynyt > 0) SY.liittynyt = Date.now(); }); }
  // B167: lähettäjä pelaa itse vuoroaan eikä omaa vuoron pelaajaa ole tai se on hiljaa -> otetaan snapshot vastaan, vaikka oma johtajalaskelma sanoisi muuta.
  const vuoronOmistajaSnap = (id, m, nyt) => { if (ASETUS.vaiheet || !Array.isArray(m.vu) || (m.vu[0] | 0) !== id || !kelpaa(id)) return false; const vp = vuoroPelaaja(); if (vp === id) return true; if (!vp) return true; if (vp === omaId()) return false; const hp = SY.sykkeet.get(vp); return !(hp && hp.ts && nyt - hp.ts < Math.max(1000, num(S().hiljaisuusMs, 10000))); };
  const johtajaId = (nyt) => {
    nyt = nyt || Date.now();
    if (!S().kaytossa) return 0;
    const raja = Math.max(1000, num(S().hiljaisuusMs, 10000));
    const vp = vuoroPelaaja(), oma0 = omaId();
    if (vp && vp === oma0) { if (auki() && kelvollinenSim() && !piilotettu()) { SY.hostAsti = nyt + 1500; return oma0; } }
    else if (vp) { const hp = SY.sykkeet.get(vp); if (hp && hp.ts && nyt - hp.ts < raja) return vp; }
    else if (SY.hostAsti > nyt && oma0 && auki() && kelvollinenSim() && !piilotettu()) return oma0;
    let paras = 0;
    for (const [id, h] of SY.sykkeet) if (kelpaa(id) && h.tv && nyt - h.tv < raja && (!paras || id < paras)) paras = id;
    const oma = omaId();
    if (oma && kelpaa(oma) && valmis(nyt) && (!paras || (oma < paras && !piilotettu() && !pidattyy(nyt)))) paras = oma;
    return paras;
  };
  // Seuraaja = joku muu on johtaja JA sen snapshot on kuultu < hiljaisuusMs sitten. Muuten (ei yhteyttä / ei johtajaa / hiljaista) paikallinen simulaatio.
  const seuraa = (nyt) => {
    nyt = nyt || Date.now();
    if (!S().kaytossa) return false;
    const j = johtajaId(nyt);
    return !!j && j !== omaId() && SY.snapJohtaja === j && nyt - SY.snapAika < Math.max(1000, num(S().hiljaisuusMs, 10000));
  };
  // Lähetys ei koskaan heitä. kuplaScripts: palvelin rajoittaa 3 lähetystä / 1000 ms / käyttäjä -> oma raja maxLahetysS (3) ja 1004-virheen jälkeen hitaampi snapshot-väli (hidasMs).
  // kp 18:37 "miksi ei lähde samassa viestissä osumat ja suunta": viimeisin suunta (ka) lähtee minkä tahansa viestin mukana. Oma viesti vain jos 3/s rajassa on tilaa,
  //   ja yksi paikka jää osumille. Kanavan raja on silti 3 viestiä/s, joten suunta päivittyy muilla enintään sitä tahtia.
  //   kp 21:07 "en näe kans jerbanin healttia": vuoron pelaajan HP (hp: [hp, vuoronro]) kulkee samoin kuin ka: lähtee minkä tahansa viestin mukana, vain muuttuessa (hpOdottaa tyhjenee kun viesti lähti).
  //   Shooter-1.15.2 jViesti :554 (hp lähtee muutoksessa :634/:849/:942/:1735, vastaanotto :1076-1080, piirto :1909).
  //   kp 21:25 "zombi oli ammuttu ja otin dmg": osumia EI pudoteta (live 33/302 hävisi, ennuste umpeutui ja zombi palasi). Kaikki odottavat osumat kulkevat os-kentässä minkä tahansa viestin mukana.
  let katseOdottaa = null, laukauksetOdottaa = [], hpOdottaa = null, osumaOdottaa = [], osumaViime = null, osumaNro = Date.now() % 100000000, kasiOdottaa = null;
  const laheta = (o) => {
    if (!auki() || (LZ() && LZ().paikallinen())) return false;   // 1167: testipakotus on vain omassa näkymässä
    try {
      const nyt = Date.now(), ks = kanava === 'kuplaScripts';
      const ext = {};
      if (katseOdottaa != null) ext.ka = katseOdottaa;
      if (hpOdottaa != null) ext.hp = hpOdottaa;
      { const ot = AMMUNTA && AMMUNTA.otViesti(); if (ot) ext.ot = ot; }   // kp 1.11. 14:15: vuoron pelaajan oma lukema johtajalle, vanha johtaja ei voi pudottaa pisteitä
      if (kasiOdottaa != null) ext.ha = kasiOdottaa;   // kp 21:35: vuoron pelaajan käsiase muille (ei chat-komentoa)
      const laMukana = laukauksetOdottaa.length; if (laMukana) ext.la = laukauksetOdottaa.slice();   // kp 1.11. 19:34 ammus count: jono tyhjeni ennen tahtirajaa, joten hylätty lähetys kadotti laukaukset. Nyt tyhjennys vasta onnistuneen lähetyksen jälkeen.
      let osMukana = 0;
      if (osumaOdottaa.length) {   // ei yli maxTavuja: loput jäävät jonoon seuraavaan viestiin
        const tila = num(S().maxTavuja, 7500) - JSON.stringify(o).length - 300; let t = 0; const os = [];
        for (const q of osumaOdottaa) { const p = JSON.stringify(q.h).length + 1; if (t + p > tila) break; t += p; os.push(q.h); }
        if (os.length) { ext.os = os; osMukana = os.length; }
      }
      const s = JSON.stringify(Object.keys(ext).length ? Object.assign({}, o, ext) : o);
      if (s.length > num(S().maxTavuja, 7500)) { tilasto.hylattyKoko++; return false; }
      while (lahetysAjat.length && nyt - lahetysAjat[0] >= 1000) lahetysAjat.shift();
      if (lahetysAjat.length >= (ks ? Math.max(1, num(S().maxLahetysS, 3)) : 15)) { tilasto.hylattyRaja++; return false; }
      if (ks) ksYht.ks.send(AIHE, s); else ws.send(s);
      lahetysAjat.push(nyt); tilasto.viimeKoko = s.length; if (laMukana) laukauksetOdottaa.splice(0, laMukana); katseOdottaa = null; hpOdottaa = null; kasiOdottaa = null;
      if (osMukana) { osumaViime = { osat: osumaOdottaa.splice(0, osMukana), t: nyt }; tilasto.lahetettyOsuma = (tilasto.lahetettyOsuma || 0) + osMukana; }
      return true;
    } catch (x) { tilasto.virhe = String(x); return false; }
  };
  const heiLaheta = (kysy) => {
    const id = omaId(); if (!(id > 0)) return false;
    const nyt = Date.now(), v = valmis(nyt) && !piilotettu() && !pidattyy(nyt) ? 1 : 0;
    const ok = laheta({ t: 'hei', id, v, q: kysy ? 1 : 0, K: SAILO.K });
    if (ok) { viimeHei = nyt; viimeV = v; tilasto.lahetettyHei++; }
    return ok;
  };

  // ---- snapshot: rakennus (johtaja)
  // Langalla zombit ovat TAULUKOITA (ei avaimia, ~70 B / zombi): KENTAT-järjestys; null = ei arvoa; häntä-nullit karsitaan. l = muuttuneen lahdeId, f = asu.
  const KENTAT = ['n', 'x', 'y', 'px', 'py', 'su', 'ko', 'ku', 'sn', 'sm', 'an', 'pu', 'pk', 'se', 'vi', 'pi', 'va', 'vx', 'vy', 'vt', 're', 'sy', 'sa', 'l', 'f', 'hp'];
  const pakkaa = (o) => { const a = KENTAT.map(k => (o[k] === undefined ? null : o[k])); while (a.length && a[a.length - 1] === null) a.pop(); return a; };
  const pura = (a) => { const o = {}; if (!Array.isArray(a)) return o; for (let i = 0; i < KENTAT.length && i < a.length; i++) if (a[i] !== null && a[i] !== undefined) o[KENTAT[i]] = a[i]; return o; };
  // opt: { f: false = ei muuttuneiden asuja, l / m = enintään näin monta (UUSIMMAT) lammikkoa / muuttunutta }. Typistetty lista merkitään trl / trm
  //   -> seuraaja ei poista snapshotista puuttuvia paikallisia (puuttuminen ei silloin tarkoita poistoa).
  const rakennaSnap = (opt) => {
    opt = opt || {}; const lMax = opt.l ?? Infinity, mMax = opt.m ?? Infinity, fig = opt.f !== false;
    const tikki = Math.max(50, Number(ASETUS.tikki) || 250), K = SAILO.K, tB = K * tikki;
    const rel = v => (v == null || !isFinite(v)) ? null : Math.round(v - tB);
    const kuvaa = z => {
      const o = {
        n: z.n, x: z.x, y: z.y, px: z.px ?? z.x, py: z.py ?? z.y, su: z.suunta ?? 4, ko: z.kohdeId ?? null, ku: z.kuoli >= 0 ? z.kuoli : -1,
        sn: z.synty ?? 0, sm: rel(z.syntyMs), an: z.askelNro | 0, pu: z.puuskaAsk | 0, pk: Math.round((z.puuskaKerroin || 0) * 1000) / 1000,
        se: rel(z.seuraavaAskelMs), vi: rel(z.viimeAskelMs), pi: z.piirtoAskelMs ?? null,
        va: z.vAsk | 0, vx: z.vDx | 0, vy: z.vDy | 0, vt: z.vTaukoAsti > 0 ? rel(z.vTaukoAsti) : null, re: z.reaktioAsti > 0 ? rel(z.reaktioAsti) : null,
      };
      if (z.syo) { o.sy = z.syoId ?? null; o.sa = rel(z.syoAstiMs); }
      if (z.hp !== undefined) o.hp = z.hp;
      return o;
    };
    // 811 aallot: ammuttu zombi ei kuulu snapshotiin. Seuraajalla sen ku >= 0 ilman ammuttu-tietoa synnytti haamun satunnaiseen ruutuun (17/40 tappoa, mitattu 31.10.).
    const snap = { t: 'snap', id: omaId(), K, E: SAILO.E, z: SAILO.zombit.filter(z => z && !(ASETUS.aallot && z.ammuttu && z.kuoli >= 0)).map(z => pakkaa(kuvaa(z))), m: [], l: [] };
    const ms = (SAILO.muuttuneet || []).filter(m => m).sort((a, b) => (b.syntyMs ?? 0) - (a.syntyMs ?? 0));
    for (const m of ms.slice(0, mMax)) {
      const o = kuvaa(m); o.l = m.lahdeId; if (fig && m.figuuri) o.f = m.figuuri;
      snap.m.push(pakkaa(o));
    }
    if (ms.length > snap.m.length) snap.trm = 1;
    const ls = (SAILO.lammikot || []).filter(l => l).sort((a, b) => (b.syntyK ?? 0) - (a.syntyK ?? 0));
    for (const l of ls.slice(0, lMax)) snap.l.push([l.lahdeId ?? l.id, l.x, l.y, l.n, l.syntyK]);   // [lahdeId, x, y, n, syntyK]
    if (ls.length > snap.l.length) snap.trl = 1;
    if (ASETUS.ammuttava && AMMUNTA) AMMUNTA.snapLisaa(snap);   // 811: ta (pisteet), kz (tuoreet tapot), tu (päättyneet runit). 684: ei kenttiä -> snapshot ennallaan
    return snap;
  };
  const snapLaheta = () => {
    if (!kelvollinenSim()) return false;
    const max = num(S().maxTavuja, 7500), koko = o => JSON.stringify(o).length;
    const opt = { f: true, l: Infinity, m: Infinity };
    let snap = rakennaSnap(opt), typistys = false;
    // Liian iso: vanhimmat lammikot pois ensin (puolitus), sitten muuttuneiden asut (johdetaan siemenestä), sitten vanhimmat muuttuneet. Zombeja ei typistetä.
    for (let i = 0; i < 16 && koko(snap) > max; i++) {
      typistys = true;
      if (snap.l.length > 0) opt.l = Math.floor(snap.l.length / 2);
      else if (opt.f) opt.f = false;
      else if (snap.m.length > 0) opt.m = Math.floor(snap.m.length / 2);
      else break;
      snap = rakennaSnap(opt);
    }
    if (typistys) tilasto.typistetty++;
    if (koko(snap) > max) { tilasto.hylattyKoko++; return false; }
    if (!laheta(snap)) return false;
    tilasto.lahetettySnap++; return true;
  };

  // ---- snapshot: omaksuminen (seuraaja). Tilaan kajotaan vain tiki():n sisällä (viesti vain tallettaa odottavan snapshotin).
  const omaksuLiike = (z, s, tB, tikki, s0) => {
    if (ASETUS.vaiheet) { if (Number.isFinite(s.hp)) z.hp = Math.min(Math.max(0, s.hp), ASETUS.zombiHp); else delete z.hp; }
    const sn = num(s.sn, z.synty ?? 0);
    if (z.synty !== sn || z.huomaa == null || !z.perusAskelMs) {
      // synty-tikki on kaikkien siementen avain -> johdetaan huomaa/luovutus/kuulo/nopeus samoin kuin johtajalla
      z.synty = sn; z.huomaa = arvoHuomaa(s0, sn, z.n); z.luovutus = arvoLuovutus(s0, sn, z.n); z.kuulo = arvoKuulo(s0, sn, z.n);
      z.meneta = z.huomaa + hystereesiVali(z); delete z._asu;
      alustaNopeus(z, s0, sn, tB, tikki);
    }
    // kp 21:17 "nyt zombit tökkii vähä": snapshot nollasi askelen ajoituksen joka 350 ms (tikkikvantisointi ±250 ms).
    //   Sama ruutu ja ajoitus < 300 ms erossa, tai paikallinen täsmälleen askeleen edellä -> paikallinen liike jatkuu, vain tila päivitetään.
    const sSeur = s.se != null ? tB + s.se : tB;
    const sama = z.x === s.x && z.y === s.y && Math.abs(sSeur - (z.seuraavaAskelMs || 0)) < 300;
    const edella = (z.x !== s.x || z.y !== s.y) && z.px === s.x && z.py === s.y && Math.abs(z.x - s.x) <= 1 && Math.abs(z.y - s.y) <= 1;
    if (sama || edella) {
      z.kohdeId = s.ko ?? null; z.kuoli = num(s.ku, -1);
      if (s.sa != null) { z.syo = true; z.syoId = s.sy ?? null; z.syoAstiMs = tB + s.sa; } else { z.syo = false; z.syoId = null; z.syoAstiMs = 0; }
      z.odottaaSynkkaa = null; tilasto.pehmeat = (tilasto.pehmeat || 0) + 1;
      return;
    }
    z.askelNro = num(s.an, 0); z.puuskaAsk = num(s.pu, 0); z.puuskaKerroin = num(s.pk, 0);
    z.x = s.x; z.y = s.y; z.px = num(s.px, s.x); z.py = num(s.py, s.y); z.suunta = num(s.su, z.suunta ?? 4);
    if (s.sm != null) z.syntyMs = tB + s.sm;
    z.viimeAskelMs = s.vi != null ? tB + s.vi : tB; z.seuraavaAskelMs = s.se != null ? tB + s.se : tB;
    if (s.pi != null) z.piirtoAskelMs = s.pi;
    z.kohdeId = s.ko ?? null; z.kohde = null;
    z.vAsk = num(s.va, 0); z.vDx = num(s.vx, 0); z.vDy = num(s.vy, 0);
    z.vTaukoAsti = s.vt != null ? tB + s.vt : 0; z.vTaukoMs = Math.max(0, z.vTaukoAsti - tB); z.vTauko = Math.ceil(z.vTaukoMs / 1000);
    z.reaktioAsti = s.re != null ? tB + s.re : 0; z.reaktioMs = Math.max(0, z.reaktioAsti - tB); z.reaktio = Math.ceil(z.reaktioMs / 1000);
    z.kuoli = num(s.ku, -1);
    if (s.sa != null) { z.syo = true; z.syoId = s.sy ?? null; z.syoAstiMs = tB + s.sa; } else { z.syo = false; z.syoId = null; z.syoAstiMs = 0; }
    z.odottaaSynkkaa = null;
  };
  // Paikallinen syömisikkuna (uhrin oma kone päätti kiinnijäännin) voittaa snapshotin, jos johtaja ei itse kerro syömisestä.
  const paikallinenSyo = (z, s, tB) => !!(z.syo && tB < (z.syoAstiMs || 0) && s.sa == null);
  const omaksuSnap = (snap, P, tB) => {
    const tikki = Math.max(50, Number(ASETUS.tikki) || 250), s0 = perusSiemen(), sieto = Math.max(0, num(S().siedotaMs, 4000));
    const sx = s => s && isFinite(s.x) && isFinite(s.y) && (!ASETUS.vaiheet || (ruudukko && [s.x, s.y].every(Number.isInteger) && s.x >= 0 && s.y >= 0 && s.x < ruudukko.W && s.y < ruudukko.H
      && ['px', 'py', 'sn'].every(a => s[a] === undefined || Number.isFinite(s[a]))));
    if (ASETUS.vaiheet) { snap.z = snap.z.slice(0, Math.max(1, Math.floor(Number(ASETUS.maaraMax ?? 8)))); snap.m = []; }   // maaraMax = kp 30.10. 19:27 (sama raja jonka johtaja itse noudattaa)
    // 1) tavalliset zombit (paikallinen taulukko muokataan paikallaan; järjestys = johtajan järjestys)
    const Z = SAILO.zombit, vanhat = new Map(Z.map(z => [z.n, z])), uusi = [];
    for (const s of snap.z) {
      if (!sx(s) || !isFinite(s.n)) continue;
      let z = vanhat.get(s.n);
      if (z) vanhat.delete(s.n);
      // 811: oma tappo odottaa johtajan vahvistusta. Jo poistettua zombia ei rakenneta takaisin: elävänä se purisi piilosta. Jos johtaja ei vahvista, snapshot palauttaa sen ennusteen umpeuduttua.
      if (ASETUS.ammuttava && AMMUNTA && AMMUNTA.pidaPaikallinen(z, s)) { tilasto.ohitettuTappo = (tilasto.ohitettuTappo || 0) + 1; if (z) uusi.push(z); continue; }
      if (!z) z = rakennaPerusZombi(s.n, num(s.sn, SAILO.E), { x: s.x, y: s.y }, tB, tikki, s0);
      z.ammuttu = false;
      if (paikallinenSyo(z, s, tB)) tilasto.ohitettu++; else omaksuLiike(z, s, tB, tikki, s0);
      uusi.push(z);
    }
    if (!uusi.length && !ASETUS.aallot && !ASETUS.vaiheet) return;
    for (const z of vanhat.values()) if (z.syo && tB < (z.syoAstiMs || 0)) uusi.push(z);   // paikallinen syöminen saa loppua
    Z.length = 0; for (const z of uusi) Z.push(z);
    SY.maara = snap.z.length;
    // 2) lammikot (lahdeId, x, y + n ja syntyK -> sama väri ja pisarat siemenestä)
    const lmV = new Map((SAILO.lammikot || []).filter(l => l).map(l => [l.lahdeId ?? l.id, l])), lmU = [];
    for (const s of Array.isArray(snap.l) ? snap.l : []) {
      if (!sx(s) || !isFinite(s.l)) continue;
      const v = lmV.get(s.l); lmV.delete(s.l);
      if (v && v.n === s.n && v.x === s.x && v.y === s.y) { lmU.push(v); continue; }
      const pp = P.find(p => p.id === s.l), k = num(s.k, 0);
      lmU.push(luoLammikko(s.x, s.y, num(s.n, 0), { id: s.l, nimi: pp ? pp.nimi : null }, k, k * tikki, s0));
    }
    // juuri syntynyt paikallinen säilyy; typistetyssä snapshotissa (trl) puuttuminen ei tarkoita poistoa -> kaikki paikalliset säilyvät
    for (const v of lmV.values()) if (v && (snap.trl || tB - num(v.syntyMs, -1e15) < sieto) && !lmU.some(l => l.n === v.n)) lmU.push(v);
    SAILO.lammikot = lmU;
    // 3) muuttuneet
    const lmPer = new Map(lmU.map(l => [l.lahdeId ?? l.id, l]));
    const mV = new Map((SAILO.muuttuneet || []).filter(m => m).map(m => [m.lahdeId, m])), mU = [];
    for (const s of Array.isArray(snap.m) ? snap.m : []) {
      if (!sx(s) || !isFinite(s.l) || !isFinite(s.n)) continue;
      let m = mV.get(s.l); mV.delete(s.l);
      if (!m || m.n !== s.n || (typeof s.f === 'string' && s.f && m.figuuri !== s.f)) {   // EHDOTUS: sama n mutta eri asu (paikallinen muuttunut syntyi eri K:lla -> eri siemen) -> johtajan versio voittaa
        const pp = P.find(p => p.id === s.l), k = num(s.sn, 0);
        m = rakennaMuuttunut({ id: s.l, nimi: pp ? pp.nimi : null, figuuri: pp ? pp.figuuri : null, x: s.x, y: s.y }, s.l, num(s.su, 4), k, k * tikki, tikki, s0, lmPer.get(s.l) || null, s.n);
        if (typeof s.f === 'string' && s.f) m.figuuri = s.f;
      }
      if (paikallinenSyo(m, s, tB)) tilasto.ohitettu++; else omaksuLiike(m, s, tB, tikki, s0);
      mU.push(m);
    }
    for (const m of mV.values()) if (m && (snap.trm || tB - num(m.syntyMs, -1e15) < sieto) && !mU.some(q => q.n === m.n)) mU.push(m);
    const maxM = Math.max(1, Math.floor(Number(ASETUS.muuttuneitaMax ?? 4)));
    while (mU.length > maxM) mU.shift();
    SAILO.muuttuneet = mU;
    for (const q of mU) if (q.n > SAILO.seuraavaMuuttunutN) SAILO.seuraavaMuuttunutN = q.n;
    paivitaLammikot(P);
    if (ASETUS.ammuttava && AMMUNTA) AMMUNTA.omaksu(snap, P);
  };
  const kasitteleSnap = (P, K) => {
    const m = SY.odottava; if (!m) return;
    if (!ruudukko || !Array.isArray(SAILO.zombit) || (!SAILO.zombit.length && !ASETUS.aallot && !ASETUS.vaiheet)) return;   // odottaa kunnes oma ruudukko on valmis
    SY.odottava = null;
    const nyt = Date.now();
    if (m.id === omaId() || (m.id !== johtajaId(nyt) && !m.vuoroOtto)) return;
    try {
      omaksuSnap(m, P, K * Math.max(50, Number(ASETUS.tikki) || 250));
      tilasto.omaksuttuSnap++; tilasto.viimeKEro = K - num(m.K, K);
    } catch (x) { tilasto.virhe = String(x && x.stack || x).slice(0, 300); lokiin({ synkkaVirhe: tilasto.virhe }); }
  };

  // ---- kuolema (kp 21:21): uhrin kone kertoo kuolemansa kanavalla; muut näyttävät saman makuun + lammikon + syöjän pysähtymisen kuin uhrin kone
  const lahetaKuolema = (kaappari) => {
    const id = omaId(); if (!(id > 0)) return false;
    const mk = SAILO.makaavat instanceof Map ? SAILO.makaavat.get(id) : null;   // aloitaMakuu ehti tallettaa kiinnijäännin ruudun ja suunnan
    const o = mk || omaRuutu();
    if (!o || !isFinite(o.x) || !isFinite(o.y)) return false;
    const msg = { t: 'kuoli', id, x: o.x, y: o.y, su: num(mk ? mk.suunta : (kaappari && kaappari.suunta), 4), K: SAILO.K, zn: kaappari && isFinite(kaappari.n) ? kaappari.n : null };
    if (laheta(msg)) { tilasto.lahetettyKuolema++; kuoliViimeTs = Date.now(); kuoliViimeData = msg; kuoliPalvelinRetry = false; return true; }
    if (!auki()) { tilasto.kuolemaEiKanavaa++; return false; }
    kuoliJono.push({ msg, seuraava: Date.now() + 400 });   // paikallinen 3/s-raja kieltäytyi -> yksi uusinta 400 ms päästä
    return false;
  };
  // 811: oma osuma kanavalle. Paikallinen 3/s-raja kieltäytyi -> jonoon, uusinta 400 ms välein enintään 3 kertaa (vastaanottaja idempotentti: zn+sn).
  const osumaJono = [];
  const lahetaOsuma = (o) => {
    if (!(omaId() > 0)) return false;
    osumaOdottaa.push({ h: [o.zn, o.sn, o.d, o.w, o.x, o.y, ++osumaNro], t: Date.now() });
    return true;
  };
  // Odottavat osumat omassa viestissä heti kun 3/s-rajassa on tilaa. Jos tämä client on nyt johtaja, osumat käsitellään suoraan. Vain yli 8 s vanha osuma (kanava poikki) hylätään.
  const osumatTick = () => {
    if (!osumaOdottaa.length) return;
    const nyt = Date.now();
    while (osumaOdottaa.length && nyt - osumaOdottaa[0].t > 8000) { osumaOdottaa.shift(); tilasto.osumaVanheni = (tilasto.osumaVanheni || 0) + 1; }
    if (!osumaOdottaa.length) return;
    if (AMMUNTA && (valmis(nyt) || SY.hostAsti > nyt) && johtajaId(nyt) === omaId()) { AMMUNTA.osumatSaapui(omaId(), osumaOdottaa.splice(0).map(q => q.h), nyt); return; }
    if (!auki()) return;
    while (lahetysAjat.length && nyt - lahetysAjat[0] >= 1000) lahetysAjat.shift();
    if (lahetysAjat.length < (kanava === 'kuplaScripts' ? Math.max(1, num(S().maxLahetysS, 3)) : 15)) laheta({ t: 'osuma', id: omaId() });
  };
  // 811 vuoro: :aloitapeli / :lopetapeli seuraajalta johtajalle (sama jono ja uusinta kuin osumalla; johtaja tarkistaa kasky-listan ja tilan)
  const lahetaKatse = (k) => { katseOdottaa = k; const nyt = Date.now(); if (johtajaId(nyt) === omaId() && valmis(nyt)) return true; while (lahetysAjat.length && nyt - lahetysAjat[0] >= 1000) lahetysAjat.shift();
    if (kanava === 'kuplaScripts' && lahetysAjat.length >= Math.max(1, num(S().maxLahetysS, 3)) - 1) return false;
    return laheta({ t: 'katse', id: omaId() }); };
  // kp 21:07: vuoron pelaajan HP muille. a = [hp, vuoronro]. Oma viesti vain jos 3/s rajassa on tilaa (yksi paikka jää osumille), muuten a lähtee seuraavan viestin (snapshot / katse / hei) mukana.
  const lahetaHp = (a) => { hpOdottaa = a; const nyt = Date.now(); if (johtajaId(nyt) === omaId() && valmis(nyt)) return true; while (lahetysAjat.length && nyt - lahetysAjat[0] >= 1000) lahetysAjat.shift();
    if (kanava === 'kuplaScripts' && lahetysAjat.length >= Math.max(1, num(S().maxLahetysS, 3)) - 1) return false;
    return laheta({ t: 'hp', id: omaId() }); };
  const lahetaLaukaus = (l) => {
    if (l) laukauksetOdottaa.push(l);
    const nyt = Date.now(); if (johtajaId(nyt) === omaId() && valmis(nyt)) return true;   // johtajan snapshot vie laukauksen 350 ms sisällä, oma viesti veisi paikan snapshotilta
     while (lahetysAjat.length && nyt - lahetysAjat[0] >= 1000) lahetysAjat.shift();
    if (kanava === 'kuplaScripts' && lahetysAjat.length >= Math.max(1, num(S().maxLahetysS, 3)) - 1) return false;
    return laheta({ t: 'laukaus', id: omaId() });
  };
  const lahetaVuoro = (o) => {
    const msg = { t: 'vuoro', id: omaId(), q: o.q, K: SAILO.K };
    if (!(msg.id > 0)) return false;
    if (laheta(msg)) { tilasto.lahetettyVuoro = (tilasto.lahetettyVuoro || 0) + 1; return true; }
    if (!auki()) return false;
    osumaJono.push({ msg, seuraava: Date.now() + 400, yritys: 0 }); return true;
  };
  // 811 ensiapukitit (shooter :942 laheta({ a: 'p', i })): vuoron pelaaja otti kitin -> johtajalle t:'kitti'. Sama jono ja uusinta kuin osumalla; johtaja on idempotentti (kitti on tai ei ole).
  const lahetaKitti = (i) => {
    const msg = { t: 'kitti', id: omaId(), i: String(i).slice(0, 14), K: SAILO.K };
    if (!(msg.id > 0)) return false;
    if (laheta(msg)) { tilasto.lahetettyKitti = (tilasto.lahetettyKitti || 0) + 1; return true; }
    if (!auki()) return false;
    osumaJono.push({ msg, seuraava: Date.now() + 400, yritys: 0 }); return true;
  };
  const kasitteleKuolemat = (P, K) => {
    if (!SY.kuolemat.length || !ruudukko) return;
    const jono = SY.kuolemat.splice(0), nyt = Date.now(), tikki = Math.max(50, Number(ASETUS.tikki) || 250), tMs = K * tikki, s0 = perusSiemen(), omaI = omaIndeksi();
    for (const m of jono) {
      try {
        if (nyt - m.saapui > 3000) { tilasto.kuolemaVanha++; continue; }
        const p = (P || []).find(q => q && q.id === m.id);
        if (!p || m.id === omaId() || p.i === omaI) { tilasto.kuolemaOhitettu++; continue; }
        if (SAILO.makaavat.has(p.id)) { tilasto.kuolemaToistoa++; continue; }   // idempotentti: makuu jo käynnissä (tuplaviesti tai paikallinen polku)
        if ((SAILO.muuttuneet || []).some(q => q && q.lahdeId === p.id && tMs - (q.syntyMs ?? 0) < 3000)) { tilasto.kuolemaToistoa++; continue; }   // teleportti ehti jo luoda muuttuneen
        const suunta = num(m.su, 4), makuuMs = Math.max(0, Number(ASETUS.kuolemaMakuu ?? 1500)), loppuMs = tMs + makuuMs;
        const kp = { id: p.id, i: p.i, nimi: p.nimi, figuuri: p.figuuri, x: m.x, y: m.y };
        const kaikki = (SAILO.zombit || []).concat(SAILO.muuttuneet || []);
        // 1) syöjä pysyy paikallaan koko makuun (kuten uhrin koneella; viimeSyoId/K jätetään asettamatta -> ei laukaise kenenkään muun kuole()a)
        const z = isFinite(m.zn) ? kaikki.find(q => q && q.n === m.zn) : null;
        for (const zz of kaikki) {
          if (zz.kontaktit) delete zz.kontaktit[p.id];
          if (zz.kohdeId === p.id) { zz.kohdeId = null; zz.kohde = null; zz.reaktio = 0; zz.reaktioMs = 0; zz.reaktioAsti = 0; }
        }
        if (z) {
          if (kp.x !== z.x || kp.y !== z.y) z.suunta = suunnaksi(Math.sign(kp.x - z.x), Math.sign(kp.y - z.y));
          z.px = z.x; z.py = z.y;
          z.viimeAskelMs = tMs; z.seuraavaAskelMs = Math.max(tMs + tikki, loppuMs); z.piirtoAskelMs = tikki;
          z.syo = true; z.syoId = p.id; z.syoAstiMs = loppuMs;
          z.kohdeId = null; z.kohde = null; z.reaktio = 0; z.reaktioMs = 0; z.reaktioAsti = 0;
          z.vAsk = 0; z.vTauko = 0; z.vTaukoMs = 0; z.vTaukoAsti = 0; z.vDx = 0; z.vDy = 0; z.aaniKohde = null;
          z.kontaktit = {}; z.kontaktiId = null; z.kontakti = 0; z.kontaktiRaja = 0; z.kontaktiMs = 0; z.kontaktiRajaMs = 0;
          if (!z.muuttunut) z.kuoli = K;
        }
        // 2) makuu + lammikko + (makuun jälkeen) muuttunut: SAMA polku kuin uhrin koneella
        aloitaMakuu(kp, suunta, K, tMs, tikki, s0, P);
        tilasto.omaksuttuKuolema++;
        if (ASETUS.ammuttava && AMMUNTA) AMMUNTA.pelaajaKuoli(p.id, p.nimi);   // 811: auktoriteetti päättää kuolleen runin
      } catch (x) { tilasto.virhe = String(x && x.stack || x).slice(0, 300); }
    }
  };

  // ---- yhteys
  const viesti = (data, lahettaja) => {
    let m = null; try { m = JSON.parse(String(data)); } catch (x) { return; }
    if (!m || typeof m !== 'object') return;
    const id = Number(m.id); if (!(id > 0) || id === omaId()) return;
    if (ASETUS.vaiheet && ((LZ() && LZ().paikallinen()) || !pelaajat().some(p => p.id === id))) return;   // 1167: vain huoneessa olevan viestit
    if (lahettaja > 0 && id !== lahettaja) { tilasto.vaaraLahettaja = (tilasto.vaaraLahettaja || 0) + 1; return; }   // payloadin id on lähettäjän oma väite; kanavan senderId ratkaisee (kp 20:24: komento ei saa kulkea toisen id:llä)
    if (m.ka != null && AMMUNTA) AMMUNTA.katseSaapui(id, Number(m.ka));
    if (m.ot != null && AMMUNTA) AMMUNTA.otSaapui(id, m.ot);
    if (m.hp != null && AMMUNTA) AMMUNTA.hpSaapui(id, m.hp);   // kp 21:07: vuoron pelaajan HP-palkki muille
    if (m.ha != null && AMMUNTA) AMMUNTA.kasiSaapui(id, m.ha);   // kp 21:35: vuoron pelaajan käsiase muille
    if (m.la && Array.isArray(m.la) && AMMUNTA) AMMUNTA.laukauksetSaapui(id, m.la);
    if (Array.isArray(m.os) && ASETUS.ammuttava && AMMUNTA) { AMMUNTA.osumatSaapui(id, m.os, Date.now()); tilasto.vastaanotettuOsuma = (tilasto.vastaanotettuOsuma || 0) + m.os.length; }
    const nyt = Date.now(), raja = Math.max(1000, num(S().hiljaisuusMs, 10000));
    // 1167 ei käytä tätä sääntöä (se nollaisi myös yhteydessä pysyneen): ks. katkos().
    // Yksin oltuaan (kukaan muu ei kuulunut raja-ajan sisällä: verkkokatko / kanavalla ei katkeamisilmoitusta) ensimmäinen kontakti VALMIISEEN vertaiseen
    //   aloittaa 3 s kuuntelun alusta -> ei oteta johtajuutta vanhalla saarekkeen tilalla, vaan omaksutaan ensin vertaisen snapshotit.
    if (!ASETUS.vaiheet && (m.t === 'snap' || m.v) && SY.liittynyt > 0 && ![...SY.sykkeet].some(([pid, ph]) => pid !== id && nyt - ph.t < raja)) { SY.liittynyt = nyt; tilasto.kuunteluUudelleen++; }
    const h = SY.sykkeet.get(id) || { t: 0, tv: 0 };
    h.t = nyt; if (m.t === 'snap' || (m.t === 'hei' && m.v)) h.tv = nyt;
    if (m.t === 'snap') h.ts = nyt;
    SY.sykkeet.set(id, h);
    if (m.t === 'hei') { if (m.q && johtajaId(nyt) !== omaId()) heiLaheta(false); }   // uusi tulokas kysyy "kuka on paikalla" -> vastaa muut kuin johtaja (johtaja ei lähetä muuta kuin snapshotin)
    else if (m.t === 'snap' && Array.isArray(m.z) && (id === johtajaId(nyt) || vuoronOmistajaSnap(id, m, nyt))) {
      m.vuoroOtto = id !== johtajaId(nyt);   // kp 1.11. 20:47 B167: oma tila voi olla eri pelissä, muuten johtajan snapshotit hylättäisiin eikä tila palaisi koskaan
      m.z = m.z.map(pura); m.m = (Array.isArray(m.m) ? m.m : []).map(pura);
      m.l = (Array.isArray(m.l) ? m.l : []).map(a => Array.isArray(a) ? { l: a[0], x: a[1], y: a[2], n: a[3], k: a[4] } : {});
      SY.odottava = m; SY.snapAika = nyt; SY.snapJohtaja = id; tilasto.vastaanotettuSnap++;
    } else if (m.t === 'osuma' && m.zn != null && ASETUS.ammuttava && AMMUNTA) {   // 811: vanha yhden osuman muoto (uudet tulevat os-kentässä, ks. yllä); vain auktoriteetti (johtaja / paikallinen) hyväksyy, tiki():ssä
      AMMUNTA.vastaanota(id, m, nyt); tilasto.vastaanotettuOsuma = (tilasto.vastaanotettuOsuma || 0) + 1;
    } else if (m.t === 'katse') {
    } else if (m.t === 'vuoro' && ASETUS.vuoro && AMMUNTA) {   // 811: vuoropyyntö; vain auktoriteetti käsittelee (vuoroTick)
      AMMUNTA.vuoroVastaanota(id, m); tilasto.vastaanotettuVuoro = (tilasto.vastaanotettuVuoro || 0) + 1;
    } else if (m.t === 'kitti' && ASETUS.kitit && AMMUNTA) {   // 811 ensiapukitit: vuoron pelaaja otti kitin; vain auktoriteetti poistaa sen (snapshotin ki vie poiston muille)
      AMMUNTA.kittiVastaanota(id, m); tilasto.vastaanotettuKitti = (tilasto.vastaanotettuKitti || 0) + 1;
    } else if (m.t === 'kuoli' && isFinite(m.x) && isFinite(m.y)) {   // oma kaiku on jo suodatettu (id === omaId) ylempänä
      SY.kuolemat.push({ id, x: Math.round(m.x), y: Math.round(m.y), su: m.su, K: m.K, zn: m.zn, saapui: nyt });
      if (SY.kuolemat.length > 16) SY.kuolemat.shift();
      tilasto.vastaanotettuKuolema++;
    }
  };
  const ajastaUudelleen = () => {
    if (suljettu) return;
    if (uudelleenAjastin) clearTimeout(uudelleenAjastin);
    uudelleenAjastin = setTimeout(() => { uudelleenAjastin = null; yhdista(); }, Math.max(1000, num(S().uudelleenMs, 5000)));
  };
  // ---- varakanava: VPS-WebSocket (vain jos window.kuplaScripts puuttuu)
  const yhdista = () => {
    if (suljettu || ws || kanava === 'kuplaScripts' || !S().kaytossa || typeof WebSocket === 'undefined' || !S().url) return;
    let s = null;
    try { s = new WebSocket(S().url); } catch (x) { tilasto.virhe = String(x); ajastaUudelleen(); return; }
    ws = s;
    s.onopen = () => { if (ws !== s || suljettu) return; kanava = 'ws'; if (!(SY.liittynyt > 0)) SY.liittynyt = Date.now(); heiLaheta(true); };
    s.onmessage = ev => { if (ws === s && !suljettu) viesti(ev && ev.data); };
    s.onclose = () => { if (ws !== s) return; ws = null; if (kanava === 'ws') kanava = 'ei'; if (suljettu) return; SY.liittynyt = 0; ajastaUudelleen(); };
    s.onerror = () => { try { s.close(); } catch (x) {} };
  };
  const wsSulje = () => {
    const s = ws; ws = null; if (kanava === 'ws') kanava = 'ei';
    if (s) { try { s.onopen = s.onmessage = s.onclose = s.onerror = null; s.close(); } catch (x) {} }
  };
  // ---- ensisijainen kanava: window.kuplaScripts (subscribe/send/on/unsubscribe). Lähettäjä saa oman viestinsä takaisin (kaiku) -> senderId === oma ohitetaan.
  const ksViesti = (m) => {
    try {
      if (!m || m.topic !== AIHE || typeof m.data !== 'string') return;
      if (Number(m.senderId) === omaId()) { tilasto.kaikuMs = Date.now(); katkos(tilasto.kaikuMs); SY.kaiku = tilasto.kaikuMs; return; }
      katkos(Date.now());   // muiden viesti voi ehtiä ennen omaa ensimmäistä kaikua
      viesti(m.data, Number(m.senderId));
    } catch (x) { tilasto.virhe = String(x); }
  };
  const ksVirhe = (e) => {
    // koodi 1004 = kieltäytyi (rate). Ei uudelleenyritysten silmukkaa: lasketaan ja hidastetaan snapshot-väli hidasMs:ään hidasKestoMs ajaksi.
    tilasto.kanavaVirheet++; tilasto.viimeKanavaKoodi = e && e.code != null ? e.code : null;
    if (e && (e.code === 1004 || e.code === 429)) hidasAsti = Date.now() + Math.max(0, num(S().hidasKestoMs, 5000));
    // kuolemaviesti juuri lähetetty ja palvelin kieltäytyi (1004/429) -> yksi uusinta (vastaanottaja on idempotentti, tuplaviesti ei haittaa)
    if (e && (e.code === 1004 || e.code === 429) && kuoliViimeData && !kuoliPalvelinRetry && Date.now() - kuoliViimeTs < 700) {
      kuoliPalvelinRetry = true; kuoliJono.push({ msg: kuoliViimeData, seuraava: Date.now() + 400 });
    }
    // Palvelin kieltäytyi: viimeksi lähteneet osumat uudelleen jonon alkuun (vastaanottaja karsii tuplat osuman numerolla, kieltäytyminen ei kerro mikä viesti se oli)
    if (e && (e.code === 1004 || e.code === 429) && osumaViime && Date.now() - osumaViime.t < 700) { osumaOdottaa.unshift(...osumaViime.osat); osumaViime = null; }
  };
  const ksOta = () => {
    const ks = ksSaatavilla(); if (!ks) return false;
    const offs = [];
    try {
      const o1 = ks.on('message', ksViesti); if (typeof o1 === 'function') offs.push(o1);
      const o2 = ks.on('error', ksVirhe); if (typeof o2 === 'function') offs.push(o2);
      ks.subscribe(AIHE);
      // hot-reload: vanhan instanssin unsubscribe voi pudottaa uuden tilauksen (palvelimella yksi per käyttäjä+aihe) -> tilataan uudelleen 10 s välein
      const ri = setInterval(() => { try { if (!suljettu) ks.subscribe(AIHE); } catch (x) {} }, 10000); offs.push(() => clearInterval(ri));
      ksYht = { ks, offs }; kanava = 'kuplaScripts';
      if (!(SY.liittynyt > 0)) SY.liittynyt = Date.now();
      heiLaheta(true);
      return true;
    } catch (x) {
      tilasto.virhe = String(x); for (const o of offs) { try { o(); } catch (y) {} }
      return false;
    }
  };
  const ksSulje = () => {
    const y = ksYht; ksYht = null; if (kanava === 'kuplaScripts') kanava = 'ei';
    if (!y) return;
    for (const o of y.offs) { try { o(); } catch (x) {} }
    try { y.ks.unsubscribe(AIHE); } catch (x) {}
  };
  const valitseKanava = () => {
    if (suljettu || !S().kaytossa || kanava === 'kuplaScripts') return;
    if (ksSaatavilla() && ksOta()) {   // kuplaScripts löytyi (myös myöhemmin): vaihdetaan varakanavalta
      wsSulje(); if (uudelleenAjastin) { clearTimeout(uudelleenAjastin); uudelleenAjastin = null; }
      return;
    }
    if (!ws && !uudelleenAjastin) yhdista();
  };
  const ajastinTick = () => {
    try {
      const nyt = Date.now();
      for (const [id, h] of [...SY.sykkeet]) if (nyt - h.t > 60000) SY.sykkeet.delete(id);
      valitseKanava();
      if (!auki()) return;
      katkos(nyt);
      if (kuoliJono.length && nyt >= kuoliJono[0].seuraava) {   // kuolemaviestin uusinta (ensisijainen)
        const j = kuoliJono.shift();
        if (laheta(j.msg)) { tilasto.lahetettyKuolema++; kuoliViimeTs = nyt; kuoliViimeData = j.msg; }
        else if ((j.yritys = (j.yritys || 0) + 1) < 3) { j.seuraava = nyt + 400; kuoliJono.unshift(j); }   // paikallinen 3/s-raja (1 s ikkuna) täynnä: uusi yritys 400 ms päästä, enintään 3 uusintaa
        else tilasto.kuolemaHylatty++;
      }
      osumatTick();   // osumat ensin: katse, HP ja snapshot vasta tämän jälkeen
      if (osumaJono.length && nyt >= osumaJono[0].seuraava && !kuoliJono.length) {   // 811: vuoro- ja kittiviestien uusinta (kuolemaviesti ensin)
        const j = osumaJono.shift();
        if (laheta(j.msg)) tilasto.lahetettyOsuma = (tilasto.lahetettyOsuma || 0) + 1;
        else if (++j.yritys < 3) { j.seuraava = nyt + 400; osumaJono.unshift(j); }
        else tilasto.osumaHylatty = (tilasto.osumaHylatty || 0) + 1;
      }
      const v = valmis(nyt) ? 1 : 0;
      if ((v || SY.hostAsti > nyt) && johtajaId(nyt) === omaId()) {
        // johtaja: VAIN snapshot (toimii sydämenlyöntinä); 1004:n jälkeen hitaampi väli
        const vali = nyt < hidasAsti ? Math.max(num(S().snapMs, 350), num(S().hidasMs, 500)) : num(S().snapMs, 350);
        if (!kuoliJono.length && !osumaJono.length && nyt - viimeSnapMs >= vali - 20 && snapLaheta()) viimeSnapMs = nyt;   // jonossa oleva kuolemaviesti ohittaa snapshotin
      } else if (nyt - viimeHei >= Math.max(500, num(S().heiMs, 2000)) || v !== viimeV) heiLaheta(false);
    } catch (x) { tilasto.virhe = String(x && x.stack || x).slice(0, 300); }
  };
  const kaynnista = () => {
    if (!S().kaytossa) return;
    // kello tikittää tiheästi (50 ms) ja lähetysvälit (snapMs 350 / hidasMs 500 / heiMs 2000) tarkistetaan kuluneesta ajasta -> 500 ms ei pyöristy 700:ksi
    snapAjastin = setInterval(ajastinTick, Math.max(20, num(S().kelloMs, 50)));
    valitseKanava();
  };
  const sulje = () => {
    suljettu = true;
    if (snapAjastin) { clearInterval(snapAjastin); snapAjastin = null; }
    if (uudelleenAjastin) { clearTimeout(uudelleenAjastin); uudelleenAjastin = null; }
    ksSulje(); wsSulje();   // ks: off() jokaiselle on():lle + unsubscribe; ws: close
  };
  const tiedot = () => {
    const nyt = Date.now(), j = johtajaId(nyt), oma = omaId();
    return {
      kanava,   // 'kuplaScripts' | 'ws' | 'ei'
      rooli: !S().kaytossa ? 'pois' : !auki() ? 'yksin (ei kanavaa)' : j === oma ? 'johtaja' : (seuraa(nyt) ? 'seuraaja' : (j ? 'odottaa snapshotia' : 'yksin')),
      johtaja: j, oma, ws: ws ? ws.readyState : null, valmis: valmis(nyt), snapIkaMs: SY.snapAika ? nyt - SY.snapAika : null,
      kaikuIkaMs: tilasto.kaikuMs ? nyt - tilasto.kaikuMs : null,
      sykkeet: [...SY.sykkeet].map(([id, h]) => ({ id, ikaMs: nyt - h.t, valmisIkaMs: h.tv ? nyt - h.tv : null })), ...tilasto,
    };
  };
  return { seuraa, johtajaId, kasitteleSnap, kasitteleKuolemat, lahetaKuolema, lahetaOsuma, osumatTick, lahetaVuoro, lahetaKitti, lahetaKatse, lahetaHp, lahetaLaukaus, kasiLaita: (v) => { kasiOdottaa = v | 0; }, kaynnista, sulje, tiedot, snapLaheta, omaksuSnap, rakennaSnap };
})();
tila.synkka = SYNK.tiedot; tila._synk = SYNK;

// ---- AMMUNTA (huone 811, kp 31.10. 15:44-15:48 "tässä huoneessa ne on sit shootable" · "valikoidusti kupla shooter / left 4 kupla mekaniikkaa"
//   · "ASU KANAVAA EI KÄYTETÄ" · "käytetään room 5 kanavaa"; kp 16:02 "otetaan vanha bow ja gun ampumis nopeus siten miten ne oli jo tehty" ·
//   "sword voi kans pitää sellasenaan"). Lähde: D:/re-lab/tmp/shooter/shooter-1.15.2.user.js (Left 4 Kupla 1.15.2):
//   ASEET (:503-509) arvot sellaisenaan, vahinkoPohja (:829), sateella (:878), kaikkiKohteet/PYORAHDYS/lapiKerroin (:905-925), ammu (:1042),
//   luodiTick (projektiili radalta, :1745), veto/auto (:2133-2145), hiirenVektori (:2163), kamera (:487), WASD (:2037-2094), zHp 60 (:177).
//   EI shooterin verkkoa (datajako / asukanava / paketti 2730 / figure-kehykset / aula / tiimit / gist-lataaja) eikä raakapaketteja
//   (3320/3301/käsiesine): kävely clientin omalla sendWalkUpdatella, jaettu tila tämän tiedoston SYNK-kanavalla (window.kuplaScripts).
//   MALLI: ampujan client päättää osuman PIIRRETTYYN zombiin ja vahingon (kuten L4K 1.15.0 "ampujan client päättää osuman zombiin, isäntä pitää
//   HP:n"); AUKTORITEETTI (johtaja tai paikallinen simulaatio) pitää zombin HP:n (avain n:sn), tappaa kerran ja laskee pisteen -> tuplatappo ei
//   tuplaa (tapettu zombi syntyy uudella sn:llä). Run = pelaajan tapot viime kuolemasta; kuolema päättää runin, tulos talteen; läpi = tapot >= 25.
//   Rajapinta tulostaululle: window['__zombi' + huone] (811: window.__zombi811), ks. julkaise().
AMMUNTA = (() => {
  if (ASETUS.vaiheet) {   // 1167: miekka asuu huoneet/1167.js:ssä; vain välitys sinne
    const v = (nimi, oletus) => (...a) => { const m = LZ() && LZ().ammunta; return m && typeof m[nimi] === 'function' ? m[nimi](...a) : oletus; };
    const A = { piirtoPaikat: new Map() };
    for (const n of ['vuoroTick', 'kasittele', 'julkaise', 'piirto', 'sulje', 'omaKuolema', 'pelaajaKuoli', 'osumatSaapui', 'vastaanota', 'kasiSaapui', 'katseSaapui', 'laukauksetSaapui', 'otSaapui', 'hpSaapui', 'otViesti', 'snapLisaa', 'omaksu']) A[n] = v(n);
    A.purema = v('purema', false); A.piilossa = v('piilossa', false); A.pidaPaikallinen = v('pidaPaikallinen', false); A.kontaktiKerroin = v('kontaktiKerroin', 1);
    A.vuoro = () => null; A.ase = () => false; A.asetaAse = () => false;
    return A;
  }
  if (!ASETUS.ammuttava) return null;
  const AM = (SAILO.ammunta && typeof SAILO.ammunta === 'object') ? SAILO.ammunta : (SAILO.ammunta = {});   // säilyy live-päivityksen yli
  if (!AM.pisteet || typeof AM.pisteet !== 'object') AM.pisteet = {};   // pelaaja-id -> { nimi, tapot, lapi, run }
  if (!Array.isArray(AM.kz)) AM.kz = [];             // auktoriteetin hyväksymät tuoreet tapot { n, sn, a, x, y, K, ms }
  if (!Array.isArray(AM.tulokset)) AM.tulokset = []; // päättyneet runit { id, nimi, tapot, lapi, run, syy, t }
  if (!Array.isArray(AM.jono)) AM.jono = [];         // käsiteltävät osumat (omat + vastaanotetut), tiki():ssä
  if (!(AM.zhp instanceof Map)) AM.zhp = new Map();  // auktoriteetti: 'n:sn' -> jäljellä oleva HP (vain vahingoittuneet)
  if (!(AM.odottavat instanceof Map)) AM.odottavat = new Map();   // seuraajan oma tappo: n -> { sn, asti }
  if (!(AM.ennuste instanceof Map)) AM.ennuste = new Map();       // 'n:sn' -> asti (oma ennustettu tappo kunnes johtaja vahvistaa)
  if (!(AM.hpEnn instanceof Map)) AM.hpEnn = new Map();           // 'n:sn' -> { hp, asti } ampujan oma HP-ennuste (piilotus vasta kun <= 0)
  if (!(AM.osNahty instanceof Map)) AM.osNahty = new Map();       // ampujan id -> jo vastaanotetut osumanumerot
  if (!(AM.nahdyt instanceof Set)) AM.nahdyt = new Set();         // tappoavaimet joiden ruumis on jo näytetty tässä clientissä
  const tilasto = { ammuttu: 0, osui: 0, vahinko: 0, hyvaksytty: 0, hylatty: 0, tapettu: 0, vahvistettu: 0, ennusteVanheni: 0, kavely: 0, kavelyKiintio: 0, nollattu: 0 };
  const tikkiMs = () => Math.max(50, Number(ASETUS.tikki) || 250);
  const raja = () => Math.max(1, Number(ASETUS.tappoRaja) || 25);
  const zHpMax = () => Math.max(1, Number(ASETUS.zombiHp) || 60);
  const auktoriteetti = () => !SYNK.seuraa();   // johtaja tai yksin. Seuraaja ottaa pisteet ja HP:t johtajan snapshotista.
  const nimiId = (id, P) => { const p = (P || []).find(q => q && q.id === id); return p ? p.nimi : ((AM.pisteet[id] && AM.pisteet[id].nimi) || null); };
  const piste = (id, nimi) => { let p = AM.pisteet[id]; if (!p) p = AM.pisteet[id] = { nimi: nimi || null, tapot: 0, lapi: 0, run: 1 }; if (nimi) p.nimi = nimi; return p; };

  // ---- aseet: ASETUS.aseet (L4K arvot) + ASETUS.ase.valittu
  const ASEJARJ = ['luoti', 'jousi', 'miekka'];   // näppäimet 1 / 2 / 3
  const aseOf = (w) => (ASETUS.aseet && ASETUS.aseet[w]) || (ASETUS.aseet && ASETUS.aseet.luoti) || {};
  const aseNyt = () => aseOf(ASETUS.ase && ASETUS.ase.valittu);
  const valitseAse = (w) => { if (!ASETUS.aseet || !ASETUS.aseet[w]) return false; ASETUS.ase.valittu = w; veto = null; autoPois();
    if (aseAktiivinen()) kasiin(aseOf(w).kasi);   // vaihe 1c: L4K valitseAse (shooter :825) vaihtaa myös käden
    try { hudPaivita(); } catch (x) {} return true; };
  // ---- käsiesine (vaihe 1c, kp 17:00 "ase handitemit puuttuu"; kp 31.10. 21:35 "rendaa se vaa ruudulle"): EI chat-komentoa. ':handitem <id>' ilman oikeutta
  //   tulee julkisena puhekuplana (RoomChatManager.java:311, CommandHandler.java:75-101), joten ase piirretään vain clientissä: huoneen oma engine
  //   (RoomEngine.updateRoomObjectUserAction(huone, indeksi, 'figure_carry_object', id) = Nitro_Render_V3 RoomEngine.ts:2346/2371, sama kutsu jota
  //   RoomMessageHandler.ts:1918 käyttää palvelimen RoomUnitHandItem-paketille). Ei pakettia palvelimelle. Palvelin ei ylikirjoita: carry muuttuu vain
  //   RoomUnitHandItem-paketista, UNIT_STATUS ei koske siihen. Muille vuoron pelaajan ase kulkee kentällä ha (id, 0 = tyhjä) minkä tahansa lähtevän pelikanavaviestin
  //   mukana kuten ka / hp / la (EI asukanavaa 2730 / figure / datajako). Pyssy 1126, Jousi 1128, Miekka 1094.
  //   AM.kasiNyt = TOIVOTTU käsiesine (säilyy live-päivityksen yli); kasiTick korjaa jos avatar-olio syntyi uudelleen. Tyhjennys (0) vain jos tämä skripti asetti käden.
  const KASI_ID = () => Object.keys(ASETUS.aseet || {}).map(w => ASETUS.aseet[w] && ASETUS.aseet[w].kasi | 0).filter(v => v > 0);
  const kasiAseta = (i, v) => { try { if (i == null || i < 0 || !e || typeof e.updateRoomObjectUserAction !== 'function') return false; return !!e.updateRoomObjectUserAction(huone, i, 'figure_carry_object', v | 0); } catch (x) { return false; } };
  const kasiLue = (i) => { try { const o = e.getRoomObject(huone, i, 100); return o && o.model ? (Number(o.model.getValue('figure_carry_object')) || 0) : null; } catch (x) { return null; } };
  if (!(AM.muKasi instanceof Map)) AM.muKasi = new Map();   // pelaajan id -> { v, t } (muiden vuoron pelaajien käsiase)
  const kasiin = (id) => {
    id = Math.max(0, id | 0); if (AM.kasiNyt === id) return false;
    if (!id && !(AM.kasiNyt > 0)) return false;
    try { AM.kasiNyt = id; AM.kasiLahetetty = Date.now(); kasiAseta(omaIndeksi(), id); SYNK.kasiLaita(id); tilasto.kasi = (tilasto.kasi || 0) + 1; lokiin({ kasi: id }); return true; }
    catch (x) { return false; }
  };
  const KASI_VIRKISTYS_MS = 5000, KASI_VANHENEE_MS = 15000;
  const kasiSaapui = (pid, v) => {
    v = Number(v) | 0; if (pid === omaId() || !(pid > 0)) return;
    if (v !== 0 && !KASI_ID().includes(v)) return;   // vain tunnetut aseet (muu client ei saa asettaa mielivaltaista carry-arvoa)
    const p = (pelaajat() || []).find(q => q && q.id === pid);
    if (v) { AM.muKasi.set(pid, { v, t: Date.now() }); while (AM.muKasi.size > 8) AM.muKasi.delete(AM.muKasi.keys().next().value); }
    else AM.muKasi.delete(pid);
    if (p) kasiAseta(p.i, v);
  };
  const kasiTick = (nyt) => {
    if (nyt - (AM.kasiTickTs || 0) < 500) return; AM.kasiTickTs = nyt;
    if (AM.kasiNyt > 0) {
      const i = omaIndeksi(); if (i != null && i >= 0 && kasiLue(i) !== AM.kasiNyt) kasiAseta(i, AM.kasiNyt);
      if (nyt - (AM.kasiLahetetty || 0) >= KASI_VIRKISTYS_MS) { AM.kasiLahetetty = nyt; SYNK.kasiLaita(AM.kasiNyt); }   // myöhemmin liittyvät + hukkunut viesti
    }
    if (!AM.muKasi.size) return;
    const ps = pelaajat() || [];
    for (const [pid, r] of [...AM.muKasi]) {
      const p = ps.find(q => q && q.id === pid);
      if (!p) { AM.muKasi.delete(pid); continue; }
      if (nyt - r.t > KASI_VANHENEE_MS) { AM.muKasi.delete(pid); kasiAseta(p.i, 0); continue; }
      if (kasiLue(p.i) !== r.v) kasiAseta(p.i, r.v);
    }
  };
  const latausMs = A => A.lataus ? A.lataus[2] : A.lapi ? A.lapi[1] : 1000;   // shooter :913
  const lapiLyonti = (A, c) => !!(A && A.lapi && c != null && +c >= 1);       // shooter :919
  // shooter :829 vahinkoPohja (asetus.vahinko = 1): täysi miekka lapiVahinko · jousen lataus lineaarisesti · pistoolin lineaari etäisyydestä
  const vahinkoOf = (A, c, d) => {
    if (A.lapiVahinko && c != null && +c >= 1) return A.lapiVahinko;
    if (A.lapiVahinko && A.vahinko && c != null && isFinite(c) && +c > 0) return A.vahinko + (A.lapiVahinko - A.vahinko) * Math.min(1, +c);   // kp 31.10. 22:15: vajaakin lataus nostaa miekan vahinkoa latauksen mukaan
    if (A.lataus && c != null && isFinite(c)) { const q = Math.max(0, Math.min(1, +c)); if (q >= 1) return Math.max(A.lataus[1], zHpMax());   /* kp 19:30 täysi veto tappaa yhdellä */ return A.lataus[0] + (A.lataus[1] - A.lataus[0]) * q; }
    if (A.lineaari && d != null && isFinite(d)) { const [a0, L] = A.lineaari; return Math.max(0, a0 * (1 - Math.max(0, +d) / L)); }
    return Number(A.vahinko) || 12.5;
  };
  const TAKA_KERROIN = 0.75, OSUMA_SADE = 0.55, PYORAHDYS = -2;   // shooter :120, :913, :1049

  // ---- oma HP ja kiinnijäänti (kp 16:01: vaihtoehto A 'hp' tai B 'kontakti'; kp päättää, ASETUS.kiinnijaanti)
  const hpMax = () => Math.max(1, Number(ASETUS.hp && ASETUS.hp.max) || 100);
  if (!(AM.hp >= 0)) AM.hp = hpMax();
  if (!(AM.hpMuutos >= 0)) AM.hpMuutos = 0;
  const hpTila = () => ASETUS.kiinnijaanti === 'hp';
  // askel(): oma kiinnijäänti. true = selvisi (laskuri nollataan, ei kuolemaa), false = kuolema etenee (kuole()). Vain uhrin oma kone (kuten 684).
  const purema = (pid) => {
    if (!hpTila() || pid !== omaId()) return false;
    AM.hp = Math.max(0, AM.hp - Math.max(0, Number(ASETUS.hp.purema) || 15)); AM.hpMuutos = Date.now(); if (veto) veto.t0 = AM.hpMuutos;   // kp 1.11. 15:04-15:28: vain purema aloittaa latauksen alusta, kontakti ei ("sitä ei saa chargettuu ollenkaa kontaktis")
    lokiin({ purema: pid, hp: AM.hp });
    if (AM.hp > 0) { try { ilmoita('Zombi puri! HP ' + Math.round(AM.hp) + '/' + hpMax()); } catch (x) {} return true; }
    return false;
  };
  // Heal-lähteen kytkentäkohta. Toteutettu: ASETUS.hp.heal = { tapa: 'aika', hpS, viiveMs }. Muut lähteet (safe house, poimittava, tappo)
  //   kutsuvat AMMUNTA.paranna(maara).
  const paranna = (maara) => { const ennen = AM.hp; AM.hp = Math.min(hpMax(), AM.hp + Math.max(0, Number(maara) || 0)); return AM.hp - ennen; };
  let viimeHeal = Date.now();
  const healTick = (nyt) => {
    const h = ASETUS.hp && ASETUS.hp.heal, dt = nyt - viimeHeal; viimeHeal = nyt;
    if (!hpTila() || !h || h.tapa !== 'aika' || AM.hp >= hpMax() || nyt - AM.hpMuutos < Math.max(0, Number(h.viiveMs) || 0)) return;
    paranna((Number(h.hpS) || 0) * dt / 1000);
  };
  // Kiinnijäännin rajan kerroin oman aseen mukaan (vaihtoehto B, esim. miekka iso). Vain oma pelaaja (uhrin kone päättää).
  const kontaktiKerroin = (pid) => { if (pid !== omaId()) return 1; const k = Number(aseNyt().kontaktiKerroin); return k > 0 ? k : 1; };
  // kp 16:01 "miekan käyttö nollais aina kiinni jäämis laskurin": pelaajan kontaktilaskuri pois kaikilta zombeilta (myös muuttuneilta).
  // kp 1.11. 15:03 "vain osuessa ... vaan sen vihun osalta johon osuu": zn = vain osuman saanut zombi (spämmi ei enää nollaa koko laumaa)
  const auk0 = () => auktoriteetti();
  const nollaaKontakti = (pid, zn) => {
    let n = 0;
    for (const z of (SAILO.zombit || []).concat(SAILO.muuttuneet || [])) if (z && z.kontaktit && z.kontaktit[pid] && (zn == null || z.n === zn)) {
      delete z.kontaktit[pid]; n++; if (z.kontaktiId === pid) { z.kontaktiId = null; z.kontakti = 0; z.kontaktiMs = 0; } }
    tilasto.nollattu += n; if (n) lokiin({ nollaaKontakti: pid, zombeja: n });
    return n;
  };
  // VAIHE 2 -koukut (kp 16:00, eivät vaikuta vaiheessa 1: kaikilla aseilla aani/aggroSade null):
  //   aggro: auktoriteetti hyväksyessään osuman asettaa osutun zombin lähellä (BFS <= A.aggroSade) olevien zombien kohteeksi ampujan.
  //   Deterministinen, koska vain auktoriteetti tekee sen ja snapshot vie kohteen (ko) muille.
  const aggro = (A, z, ampuja, P) => {
    if (!A || !(A.aggroSade > 0) || !ruudukko || !z) return 0;
    const p = (P || []).find(q => q && q.id === ampuja); if (!p || !onKohde(p)) return 0;
    const d = kentta(z.x, z.y), W = ruudukko.W; let n = 0;
    for (const q of SAILO.zombit || []) { if (!q || q === z || q.kuoli >= 0 || q.muuttunut) continue; const et = d[q.y * W + q.x];
      if (et >= 0 && et <= A.aggroSade) { q.kohdeId = ampuja; q.kohde = p; q.reaktioAsti = 0; q.reaktioMs = 0; q.reaktio = 0; q.vAsk = 0; q.vTaukoAsti = 0; n++; } }
    return n;
  };
  //   aani: laukauksen ääniveto (room 5:n kuuloVali/tutkiRaja). SAILO.aanet on deterministinen vain koska jokainen client kuulee saman chatin;
  //   laukauksen tietää vain ampuja -> toteutus vaatii kanavaviestin (osuma-viestin 'a'-kenttä tai harvennettu 'aani'-viesti, palvelimen
  //   raja 3 lähetystä/s) ja auktoriteetin lisäyksen kAani-tikkiin kuten tallennaAani. Vaiheessa 1 kirjataan vain lokiin.
  const aaniLaukaus = (A, minä) => { if (!A || !A.aani || !minä) return false; lokiin({ vaihe2: 'aani', ase: A.nimi }); return false; };

  // ---- auktoriteetti: osuman hyväksyntä (HP 'n:sn'; idempotentti tappo: kuollut/uudelleensyntynyt zombi ei ota osumaa)
  const hyvaksy = (o, K, P) => {
    // 811 vuoro: vain vuoron pelaajan osumat pelin aikana (katsojan / vanhan clientin laukaus ei vahingoita eikä tuo pisteitä)
    if (ASETUS.vuoro && !(AM.vuoro && AM.vuoro.vu && AM.vuoro.vu.id === o.id && AM.vuoro.vu.vaihe === 1)) { tilasto.hylatty++; tilasto.hylattyVuoro = (tilasto.hylattyVuoro || 0) + 1; return false; }
    const z = (SAILO.zombit || []).find(q => q && !q.muuttunut && q.n === o.zn);
    if (!z || z.synty !== o.sn || z.kuoli >= 0) { tilasto.hylatty++; return false; }
    const avain = z.n + ':' + o.sn, dmg = Math.max(0, Math.min(1000, Number(o.d) || 0)); if (!(dmg > 0)) { tilasto.hylatty++; return false; }
    const hp = Math.max(0, (AM.zhp.has(avain) ? AM.zhp.get(avain) : zHpMax()) - dmg);
    tilasto.hyvaksytty++; tilasto.vahinko += dmg;
    aggro(aseOf(o.w), z, o.id, P);   // vaihe 2 -koukku
    if (hp > 0) { AM.zhp.set(avain, Math.round(hp * 10) / 10); return true; }
    AM.zhp.delete(avain);
    z.ammuttu = true; if (AM.aalto && AM.aalto.n) AM.aalto.ku++;
    z.kuoli = K; z.syo = false; z.syoId = null; z.syoAstiMs = 0; z.kohdeId = null; z.kohde = null; z.reaktio = 0; z.reaktioMs = 0; z.reaktioAsti = 0;
    z.kontaktit = {}; z.kontaktiId = null; z.kontakti = 0; z.kontaktiRaja = 0; z.kontaktiMs = 0; z.kontaktiRajaMs = 0;
    const p = piste(o.id, nimiId(o.id, P)); p.tapot++; tilasto.tapettu++;
    if (p.tapot >= raja() && !p.lapi) { p.lapi = 1; lokiin({ lapi: o.id, nimi: p.nimi, tapot: p.tapot }); }
    AM.kz.push({ n: z.n, sn: o.sn, a: o.id, x: z.x, y: z.y, K, ms: K * tikkiMs() });
    while (AM.kz.length > 12) AM.kz.shift();
    if (o.id === omaId()) { AM.ennuste.delete(avain); ilmoitaTappo(p.tapot); }
    if (!AM.nahdyt.has(avain)) { AM.nahdyt.add(avain); ruumis(z.n, o.sn, z.x, z.y); }
    lokiin({ tappo: z.n, sn: o.sn, ampuja: o.id, tapot: p.tapot });
    return true;
  };
  const runLoppu = (id, nimi, syy) => {
    const p = piste(id, nimi);
    AM.tulokset.push({ id, nimi: p.nimi, tapot: p.tapot, lapi: p.lapi, run: p.run, syy, t: Date.now(), aalto: (AM.aalto && AM.aalto.n) | 0 });
    while (AM.tulokset.length > 20) AM.tulokset.shift();
    lokiin({ runLoppu: id, tapot: p.tapot, lapi: p.lapi, syy });
    p.tapot = 0; p.lapi = 0; p.run++; AM.alkuAalto = 1;
    // L4K: kaikki kaatuneet = peli ohi. 811:ssä kuolema päättää runin -> aallot alusta zTaukoMs:n jälkeen (kaikki zombit pois)
    // 811 vuoro: vuoron pelaajan run päättyi -> vuoro päättyy (aallot nollaan, seuraava vuoro aloittaa; ei automaattista uutta aaltoa)
    if (ASETUS.vuoro) { if (auktoriteetti() && AM.vuoro && AM.vuoro.vu && AM.vuoro.vu.id === id) vuoroLopeta(syy, false); return; }
    if (ASETUS.aallot && auktoriteetti()) { const tMs = SAILO.K * tikkiMs(); AM.aalto = { n: 0, k: 0, sp: 0, ku: 0, tauko: 0, alku: tMs + Math.max(0, Number(ASETUS.aallot.taukoMs) || 6000), seur: 0, idx: 0 }; if (Array.isArray(SAILO.zombit)) SAILO.zombit.length = 0; }
  };
  // tiki(): omat ja vastaanotetut osumat. Auktoriteetti hyväksyy; seuraaja tekee vain OMAN tappavan osumansa paikallisesti (optimistinen) ja
  //   lähettää jokaisen oman osumansa johtajalle.
  const kasittele = (P, K) => {
    const nyt = Date.now();
    healTick(nyt);
    kasiTick(nyt);   // kp 21:35: käsiase clientissä (oma + vuoron pelaajan muille)
    hpLahetaTick();   // kp 21:07: vuoron pelaajan HP muille
    kitTick(nyt, P);   // ensiapukitit (811/817)
    for (const [n, v] of [...AM.odottavat]) if (nyt > v.asti) AM.odottavat.delete(n);
    for (const [a, asti] of [...AM.ennuste]) if (nyt > asti) { AM.ennuste.delete(a); tilasto.ennusteVanheni++; }
    for (const [a, v] of [...AM.hpEnn]) if (nyt > v.asti) AM.hpEnn.delete(a);
    // kp 1.11. 15:21 "tonne jäi zombi kentälle · peli ei oo käynnis": johtajan vaihtuessa vuoron lopussa zombi voi jäädä; ilman vuoroa kentällä ei kuulu olla zombeja
    if (ASETUS.vuoro && auk0() && !(AM.vuoro && AM.vuoro.vu) && (SAILO.zombit || []).some(z => z && !z.muuttunut)) { nollaaPeli(); lokiin({ jaanyt: 1 }); }
    if (!AM.jono.length) return;
    const jono = AM.jono.splice(0), auk = auktoriteetti();
    for (const o of jono) {
      if (o.nollaa) { nollaaKontakti(o.id, o.zn); continue; }   // aseen käyttö (A.nollaaKontakti), käsitellään tiki():ssä
      if (nyt - o.saapui > 3000) { tilasto.hylatty++; continue; }
      if (auk) { hyvaksy(o, K, P); continue; }
      if (!o.oma) continue;   // seuraaja ei päätä muiden osumia (johtaja päättää)
      if (o.tappava) {
        const z = (SAILO.zombit || []).find(q => q && !q.muuttunut && q.n === o.zn);
        if (z && z.synty === o.sn && z.kuoli < 0) { z.kuoli = K; z.ammuttu = true; z.kohdeId = null; z.kohde = null; z.kontaktit = {}; }
        AM.odottavat.set(o.zn, { sn: o.sn, asti: nyt + 2500 });
        AM.ennuste.set(o.zn + ':' + o.sn, nyt + 2500);
      }
      SYNK.lahetaOsuma(o);
    }
    SYNK.osumatTick();   // saman tikin osumat (miekkapyörähdys) yhdessä viestissä
  };
  // kp 19:23: vastaanottaja pitää toisen pelaajan katseen myös tämän kävelyaskelten aikana (moottori palauttaa suunnan joka askeleella): muisti 2500 ms, tasaus 30 ms tikillä.
  //   Miekkapyörähdyksen (pyoriiNyt, PYOR_MS = 360 ms) aikana katseKertaa/katseSaapui EI ylikirjoita pyörivän hahmon suuntaa, jotta koko 8 suunnan animaatio näkyy muillekin.
  const katseMuisti = new Map();
  const pyoriiNyt = (i, nyt = Date.now()) => i != null && jaljet.some(j => j && j.lapi && !j.palautettu && j.i === i && nyt - j.t0 < PYOR_MS);
  const katseKertaa = () => {
    if (!katseMuisti.size) return; const nyt = Date.now();
    for (const [id, m] of katseMuisti) {
      if (nyt - m.t > 2500) { katseMuisti.delete(id); continue; }
      try { const p = (pelaajat() || []).find(q => q && q.id === id); if (!p || pyoriiNyt(p.i, nyt)) continue; const o = e.getRoomObject(huone, p.i, 100), d = o && o.getDirection(); if (d && d.x !== m.k) { o.setDirection(new d.constructor(m.k, d.y, d.z)); o.model.setValue('head_direction', m.k); } } catch (x) {}
    }
  };
  const katseSaapui = (id, k) => { if (!isFinite(k) || id === omaId()) return; const nyt = Date.now(); katseMuisti.set(id, { k, t: nyt }); const p = (pelaajat() || []).find(q => q && q.id === id); if (!p) return;
    if (pyoriiNyt(p.i, nyt)) { for (const j of jaljet) if (j && j.lapi && !j.palautettu && j.i === p.i && nyt - j.t0 < PYOR_MS) { j.suunta0 = k; j.paa0 = k; } return; }
    try { const o = e.getRoomObject(huone, p.i, 100), d = o && o.getDirection(); if (d) { o.setDirection(new d.constructor(k, d.y, d.z)); o.model.setValue('head_direction', k); } } catch (x) {} };
  const laukauksetSaapui = (id, lista) => {
    if (id === omaId() || !Array.isArray(lista)) return;
    const nyt = Date.now(), p = (pelaajat() || []).find(q => q && q.id === id);
    for (const item of lista) {
      if (!Array.isArray(item)) continue;
      const tyyppi = item[0], w = typeof item[1] === 'string' ? item[1] : 'luoti';
      const x = Number(item[2]), y = Number(item[3]), z = Number(item[4]) || (p ? p.z : 0);
      const dx = Number(item[5]), dy = Number(item[6]), c = item[7] != null ? Number(item[7]) : undefined;
      if (!isFinite(x) || !isFinite(y) || !isFinite(dx) || !isFinite(dy)) continue;
      const A = aseOf(w);
      if (tyyppi === 'p') {
        const LL = item[8] != null ? Number(item[8]) : (A.lento || 12);
        const este = item[9] != null ? Number(item[9]) : esteMatka(x, y, dx, dy, 40, { z });
        luodit.push({ x, y, z, dx, dy, t0: nyt, w, c, LL, este, pm: null, piirtoVain: true });
      } else if (tyyppi === 'h') {
        const lapi = !!item[8], pituus = item[9] != null ? Number(item[9]) : (A.kantama || 12);
        jaljet.push({ x, y, z, dx, dy, pituus, t0: nyt, vari: A.vari, lapi, w, i: p ? p.i : null });
        while (jaljet.length > 20) jaljet.shift();
      }
    }
  };
  const vastaanota = (id, m, nyt) => {
    if (!isFinite(m.zn) || !isFinite(m.sn)) return;
    AM.jono.push({ id, oma: false, zn: Number(m.zn), sn: Number(m.sn), d: Number(m.d) || 0, x: Number(m.x), y: Number(m.y), saapui: nyt, w: typeof m.w === 'string' ? m.w.slice(0, 12) : 'luoti' });
    if (AM.jono.length > 256) AM.jono.shift();
  };
  // os-kenttä: [zn, sn, d, w, x, y, numero]. Numero karsii uudelleenlähetyksen tuplat (palvelimen 1004 ei kerro mikä viesti kiellettiin).
  const osumatSaapui = (id, lista, nyt) => {
    let nahty = AM.osNahty.get(id); if (!nahty) AM.osNahty.set(id, nahty = new Set());
    for (const a of lista) {
      if (!Array.isArray(a)) continue;
      if (a[6] != null) { if (nahty.has(a[6])) continue; nahty.add(a[6]); }
      vastaanota(id, { zn: a[0], sn: a[1], d: a[2], w: a[3], x: a[4], y: a[5] }, nyt);
    }
    if (nahty.size > 400) AM.osNahty.set(id, new Set([...nahty].slice(-200)));
  };
  // seuraaja: snapshotissa vielä elossa oleva zombi, jonka tämä client juuri tappoi (sama sn), ei herää henkiin ennen vahvistusta
  const pidaPaikallinen = (z, s) => {
    const v = AM.odottavat.get(s.n);
    if (!v) return false;
    if (Number(s.sn) !== v.sn) { AM.odottavat.delete(s.n); return false; }   // johtaja on jo synnyttänyt sen uudelleen -> omaksutaan
    return Date.now() <= v.asti && !(Number(s.ku) >= 0);
  };
  // seuraaja: pisteet, HP:t, tuoreet tapot (ruumis kaikille) ja päättyneet runit johtajan snapshotista
  const omaksu = (snap, P) => {
    vuoroOmaksu(snap);   // 811 vuoro: johtajan päätös voittaa
    kitOmaksu(snap);   // ensiapukitit (ki) vuoron jälkeen: kitPeli() lukee VT:tä
    if (ASETUS.safeHouse && Array.isArray(snap.sh)) { const S = safeHouseTila(); if (S) { S.hp = Math.max(0, Number(snap.sh[0]) || 0); S.max = Math.max(1, Number(snap.sh[1]) || S.max); S.iskut = snap.sh[2] | 0; S.ix = snap.sh[3]; S.iy = snap.sh[4]; } }   // vaihe 1c
    if (ASETUS.aidat && Array.isArray(snap.ai)) {
      const AT = aitaTila();
      if (AT && Array.isArray(snap.ai[0])) {
        let aitaMuuttui = false;
        for (let i = 0; i < snap.ai[0].length && i < AT.palat.length; i++) {
          AT.palat[i].hp = Number(snap.ai[0][i]) || 0;
          if (AT.palat[i].hp <= 0) {
            if (!AT.tuhoutuneetIds.has(AT.palat[i].id)) aitaMuuttui = true;
            AT.tuhoutuneetIds.add(AT.palat[i].id);
            AT.tuhoutuneetRuudut.add(AT.palat[i].x + ',' + AT.palat[i].y);
          } else if (AT.tuhoutuneetIds.has(AT.palat[i].id)) {
            // kp 20:16 "aidoilta puuttuu health bar kokonaa": johtaja nollasi portit (nollaaAidat) -> seuraajan tuhoutuneet-joukko tyhjenee myös
            //   (ennen vain lisättiin: gateHpPalkit "tuhoutuneita > 0 -> ei palkkeja" piilotti palkit seuraajalta kaikista myöhemmistä peleistä)
            aitaMuuttui = true; AT.tuhoutuneetIds.delete(AT.palat[i].id); AT.tuhoutuneetRuudut.delete(AT.palat[i].x + ',' + AT.palat[i].y);
            try { for (const o of e.getRoomObjects(huone, 10) || []) { if (!o || o.id !== AT.palat[i].id) continue;
              for (const q of (o.visualization && o.visualization.sprites) || []) if (q.alpha === 0) { q.alpha = 255; if (q.increaseUpdateCounter) q.increaseUpdateCounter(); } } } catch (x) {}
          }
        }
        AT.iskut = snap.ai[1] | 0;
        if (aitaMuuttui) {
          kitEsteMuisti = null;
          if (ruudukko) { const uusiR = rakenna(); if (uusiR && uusiR.ruudut.length) ruudukko = uusiR; }
        }
      }
    }   // vaihe 1c
    if (snap.ta && typeof snap.ta === 'object') {
      const uusi = {};
      for (const [k, a] of Object.entries(snap.ta)) { const id = Number(k); if (!(id > 0) || !Array.isArray(a)) continue;
        uusi[id] = { nimi: (typeof a[3] === 'string' && a[3]) || nimiId(id, P), tapot: Math.max(0, a[0] | 0), lapi: a[1] ? 1 : 0, run: Math.max(1, a[2] | 0) }; }
      const vanhaOma = AM.pisteet[omaId()];
      // kp 1.11. 14:15: saman runin tapot eivät koskaan laske snapshotista, vanhempi run ei korvaa uudempaa (run++ on ainoa nollaus).
      for (const id of Object.keys(uusi)) { const v = AM.pisteet[id], u = uusi[id]; if (!v) continue;
        if (v.run > u.run) uusi[id] = v; else if (v.run === u.run && v.tapot > u.tapot) { u.tapot = v.tapot; u.lapi = u.lapi || v.lapi; } }
      AM.pisteet = uusi;
      if (vanhaOma && !uusi[omaId()]) AM.pisteet[omaId()] = vanhaOma;   // oma rivi ei katoa vaikka johtaja ei sitä vielä tunne
    }
    if (ASETUS.aallot && Array.isArray(snap.aa)) {
      const tB = SAILO.K * tikkiMs(), ab = v => v ? tB + v : 0, [n, k, sp, ku, ta, al, se, idx] = snap.aa, vanha = AM.aalto.n;
      AM.aalto = { n: n | 0, k: k | 0, sp: sp | 0, ku: ku | 0, tauko: ab(ta), alku: ab(al), seur: ab(se), idx: idx | 0 };
      if (AM.aalto.n > vanha) aaltoIlmoitus(AM.aalto);
    }
    if (Array.isArray(snap.zh)) { AM.zhp = new Map(); for (const a of snap.zh) if (Array.isArray(a)) AM.zhp.set(a[0] + ':' + a[1], Number(a[2]) || 0); }
    if (Array.isArray(snap.tu)) AM.tulokset = snap.tu.filter(Array.isArray).map(a => ({ id: a[0] | 0, nimi: (typeof a[4] === 'string' && a[4]) || nimiId(a[0] | 0, P), tapot: a[1] | 0, lapi: a[2] ? 1 : 0, run: a[3] | 0, syy: 'kuoli', t: null, aalto: a[5] | 0 }));
    if (Array.isArray(snap.kz)) for (const a of snap.kz) {
      if (!Array.isArray(a)) continue;
      const [n, sn, ampuja, x, y] = a, avain = n + ':' + sn;
      // oma ennuste puretaan kun johtaja kertoo tapon: oma -> vahvistettu, toisen -> hävitty kilpa (sama zombi tapettu samaan aikaan, piste toiselle)
      if (AM.ennuste.has(avain)) { AM.ennuste.delete(avain); if (Number(ampuja) === omaId()) tilasto.vahvistettu++; else tilasto.havittyKilpa = (tilasto.havittyKilpa || 0) + 1; }
      if (!AM.nahdyt.has(avain)) { AM.nahdyt.add(avain); ruumis(n, sn, x, y); }
    }
    if (AM.nahdyt.size > 200) AM.nahdyt = new Set([...AM.nahdyt].slice(-100));
  };
  const snapLisaa = (snap) => {
    vuoroSnap(snap);   // 811 vuoro (vu, vn, vv)
    kitSnapLisaa(snap);   // ensiapukitit (ki), vain jos ASETUS.kitit
    if (ASETUS.safeHouse) { const S = safeHouseTila(); if (S) snap.sh = [Math.round(S.hp * 10) / 10, S.max, S.iskut | 0, S.ix, S.iy]; }   // vaihe 1c
    if (ASETUS.aidat) { const AT = aitaTila(); if (AT) snap.ai = [AT.palat.map(p => Math.round(p.hp * 10) / 10), AT.iskut | 0]; }   // vaihe 1c
    const ta = {}, P = pelaajat(), lasna = new Set(P.map(p => p.id));
    for (const [k, p] of Object.entries(AM.pisteet)) { const id = Number(k); if (!lasna.has(id) && !(p.tapot > 0)) continue;
      ta[id] = [p.tapot | 0, p.lapi ? 1 : 0, p.run | 0, String(p.nimi || '').slice(0, 24)]; }
    snap.ta = ta;
    const rajaMs = SAILO.K * tikkiMs() - 3000;
    snap.kz = AM.kz.filter(t => t.ms >= rajaMs).slice(-8).map(t => [t.n, t.sn, t.a, t.x, t.y]);
    snap.tu = AM.tulokset.slice(-10).map(t => [t.id, t.tapot, t.lapi, t.run, String(t.nimi || '').slice(0, 24), t.aalto | 0]);
    const elossa = new Set((SAILO.zombit || []).filter(z => z && z.kuoli < 0).map(z => z.n + ':' + z.synty));
    for (const a of [...AM.zhp.keys()]) if (!elossa.has(a)) AM.zhp.delete(a);
    if (ASETUS.aallot) { const a = AM.aalto, tB = SAILO.K * tikkiMs(), rel = v => v ? Math.round(v - tB) : 0; snap.aa = [a.n, a.k, a.sp, a.ku, rel(a.tauko), rel(a.alku), rel(a.seur), a.idx]; }
    snap.zh = [...AM.zhp].slice(0, 16).map(([a, hp]) => { const [n, sn] = a.split(':').map(Number); return [n, sn, hp]; });
  };
  const pelaajaKuoli = (id, nimi) => { if (auktoriteetti()) runLoppu(id, nimi, 'kuoli'); };
  const omaKuolema = () => { if (auktoriteetti()) runLoppu(omaId(), null, 'kuoli'); AM.ennuste.clear(); AM.hp = hpMax(); AM.hpMuutos = 0; veto = null; autoPois(); kasiin(0); };   // vaihe 1c: L4K :835 kasiin(0) kuollessa
  const omaTapot = () => { const p = AM.pisteet[omaId()]; return (p ? p.tapot : 0) + AM.ennuste.size; };
  // vaihe 1c, sona 17:14 "Poista tuo 'Kaadoit zombin (x/25)' Ei sellasta käyttöliittymään ollenkaan.": ei tappoilmoitusta (pisteet näkyvät vuorokerroksessa).
  //   ASETUS.tappoIlmoitus === true palauttaa vanhan (oletus pois). AMMUNTA on vain ammuttavissa huoneissa (811) -> 684 ei muutu.
  const ilmoitaTappo = (t) => { tilasto.tappoIlmoitus = (tilasto.tappoIlmoitus || 0) + 1; if (ASETUS.tappoIlmoitus !== true) return; try { ilmoita(t === raja() ? 'LÄPI! ' + t + ' zombia' : t > raja() ? 'Kaadoit zombin (' + t + ')' : 'Kaadoit zombin (' + t + '/' + raja() + ')'); } catch (x) {} };

  // ---- ENSIAPUKITIT (811/817, kp "tarvitaan ne health kit random spawnit tänne"). Kopio shooter-1.15.2.user.js:930-955 (kitTick) ja :1876-1902 (piirto);
  //   ASETUS.kitit { valiMs, max, ikaMs, hp } = shooterin kitValiMs/kitMax/kitIkaMs/kitHp. Erot shooterista:
  //   (a) jakaja = auktoriteetti() (johtaja tai yksin); kitit kulkevat snapshotin kentässä ki [[id, x, y, ikaMs]] eikä 'h'-viesteinä (kanavan raja 3 viestiä/s),
  //   (b) vain vuoron pelaaja ottaa, vain pelin aikana (vuoron vaihe 1), ei kuolleena, HP < max (shooter :941 sama ehto),
  //   (c) otto: oma HP + paranna(hp) omalla koneella (HP on clientin oma); seuraaja kertoo johtajalle t:'kitti' (shooterin 'p'); AM.kitOtetut estää snapshotia herättämästä otettua (shooter :1111),
  //   (d) ruutu = ruudukko.ok (zombien kävelyalue, ei !canStandOn-kalusteita) + kuljettava() + ei pelaajan eikä kitin ruutu. 684: ASETUS.kitit null -> ei tehdä mitään, snapshotiin ei lisätä.
  if (!(AM.kitit instanceof Map)) AM.kitit = new Map();   // id -> { x, y, t0 }
  if (!(AM.kitOtetut instanceof Set)) AM.kitOtetut = new Set();
  if (!(AM.kitViimeksi >= 0)) AM.kitViimeksi = 0;
  if (!(AM.kitN >= 0)) AM.kitN = 0;
  const kitAsetus = () => { const K = ASETUS.kitit; if (!K || typeof K !== 'object') return null;
    return { valiMs: Math.max(0, Number(K.valiMs ?? 20000)), max: Math.max(0, Math.floor(Number(K.max ?? 2))), ikaMs: Math.max(1, Number(K.ikaMs ?? 60000)), hp: Math.max(0, Number(K.hp ?? 50)) }; };
  const kitPeli = () => !!(hpTila() && VA() && VT.vu && VT.vu.vaihe === 1);   // vain pelin aikana
  const kitOtettu = (i) => { AM.kitOtetut.add(i); if (AM.kitOtetut.size > 60) AM.kitOtetut = new Set([...AM.kitOtetut].slice(-30)); };
  const kitKorkeus = (x, y) => { try { return e.getFurnitureStackingHeightMap(huone).getTileHeight(x, y) || 0; } catch (x2) { return 0; } };   // shooter :1032
  const kitTick = (nyt, P) => {
    const KA = kitAsetus(); if (!KA) return;
    if (!kitPeli()) { if (AM.kitit.size) AM.kitit.clear(); return; }
    for (const [i, k] of [...AM.kitit]) if (nyt - k.t0 > KA.ikaMs) AM.kitit.delete(i);   // shooter :940
    const minä = omaPaikka();
    if (minä && VT.vu.id === omaId() && !kuolemaLukossa(nyt) && AM.hp > 0 && AM.hp < hpMax()) for (const [i, k] of [...AM.kitit]) if (Math.hypot(minä.x - k.x, minä.y - k.y) < 0.8) {   // shooter :941
      AM.kitit.delete(i); kitOtettu(i); tilasto.kitteja = (tilasto.kitteja || 0) + 1;
      paranna(KA.hp); lokiin({ kitti: i, hp: Math.round(AM.hp) });
      if (!auktoriteetti()) SYNK.lahetaKitti(i);
      try { ilmoita('Ensiapu +' + KA.hp + ' (HP ' + Math.ceil(AM.hp) + ')'); } catch (x) {}   // shooter :942
      break; }
    if (!auktoriteetti() || !ruudukko || AM.kitit.size >= KA.max || nyt - AM.kitViimeksi < KA.valiMs) return;   // shooter :943-945
    AM.kitViimeksi = nyt;
    try {
      const W = ruudukko.W, H = ruudukko.H, varatut = new Set((P || []).map(q => Math.round(q.x) + ',' + Math.round(q.y)));
      for (const [, k] of AM.kitit) varatut.add(k.x + ',' + k.y);
      for (let n = 0; n < 80; n++) {   // shooter :951-954
        const x = Math.floor(Math.random() * W), y = Math.floor(Math.random() * H);
        if (!ruudukko.ok[y * W + x] || varatut.has(x + ',' + y) || !kuljettava(x, y)) continue;
        const i = 'k' + nyt.toString(36) + (AM.kitN++).toString(36);
        AM.kitit.set(i, { x, y, t0: nyt }); lokiin({ kittiSpawn: i, x, y }); return;
      }
    } catch (x) {}
  };
  // johtaja: seuraajan t:'kitti' (vain vuoron pelaajalta) poistaa kitin; snapshotin ki vie poiston muille
  const kittiVastaanota = (id, m) => {
    if (!kitAsetus() || !auktoriteetti() || !VA() || !(VT.vu && VT.vu.id === id)) return false;
    const i = String(m.i || '').slice(0, 14); if (!i) return false;
    kitOtettu(i); return AM.kitit.delete(i);
  };
  const kitSnapLisaa = (snap) => { if (!kitAsetus()) return; const nyt = Date.now(); snap.ki = [...AM.kitit].slice(0, 4).map(([i, k]) => [i, k.x, k.y, Math.max(0, Math.round(nyt - k.t0))]); };
  const kitOmaksu = (snap) => {
    if (!kitAsetus() || !Array.isArray(snap.ki)) return;
    const nyt = Date.now(), uusi = new Map();
    for (const a of snap.ki) { if (!Array.isArray(a)) continue; const i = String(a[0] || '').slice(0, 14); if (!i || AM.kitOtetut.has(i)) continue;
      uusi.set(i, { x: a[1] | 0, y: a[2] | 0, t0: nyt - Math.max(0, Number(a[3]) || 0) }); }
    AM.kitit = uusi;
  };
  // piirto (shooter :1876-1902): valkoinen laatikko, punainen risti, kevyt keinunta; esineen takana vain peittyvä osa läpikuultava (peittoLaatikot);
  //   kp 22:1x: hahmon pyyhintä poistettu kokonaan (laatikko peitti kitin epäluonnollisesti; avatar-pikselit vaatisivat GPU-hitMapin/readPixels, jota ei ole saatavilla). Oma kangas -> jkanvas.
  const kitKoko = (typeof document !== 'undefined' && document.createElement) ? document.createElement('canvas') : null;
  const kitKokoCtx = kitKoko && kitKoko.getContext ? kitKoko.getContext('2d') : null;
  const kitApu = (typeof document !== 'undefined' && document.createElement) ? document.createElement('canvas') : null;   // yhden kitin apukangas (shooter 1.11.3)
  const kitApuCtx = kitApu && kitApu.getContext ? kitApu.getContext('2d') : null;
  const kitPiirrettavat = () => (kitAsetus() && AM.kitit.size) ? [...AM.kitit].map(([i, k]) => ({ i, x: k.x, y: k.y, z: kitKorkeus(k.x, k.y) })) : [];
  const piirraKitit = (p, nyt, W, H, lista) => {
    if (!lista.length || !kitKoko || !kitKokoCtx || !kitApu || !kitApuCtx) return 0;
    const rctx = kitKokoCtx, kctx = kitApuCtx;
    const hahmot = []; for (const h of piirtoPaikat.values()) hahmot.push(h);
    try { for (const o of e.getRoomObjects(huone, 100) || []) { if (!o || o.id < 0 || String(o.type) !== 'user') continue; const L = o.getLocation(); if (L) hahmot.push({ x: Number(L.x), y: Number(L.y), z: Number(L.z) || 0 }); } } catch (x) {}
    if (kitKoko.width !== W || kitKoko.height !== H) { kitKoko.width = W; kitKoko.height = H; }
    rctx.clearRect(0, 0, W, H); let n = 0;
    for (const k of lista) { const a = p(k.x, k.y, k.z), q = p(k.x + 1, k.y, k.z); if (!a || !q) continue;
      const hw = Math.max(8, Math.abs(q.x - a.x)), r = 0.38 * hw, y0 = a.y - r - 2 - Math.sin(nyt / 300) * 2;
      const piirraKit = (c, ox, oy) => {
        c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(a.x - ox, a.y - oy, r * 1.1, r * 0.45, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#fff'; c.strokeStyle = '#7a0a10'; c.lineWidth = 2; c.beginPath(); c.roundRect ? c.roundRect(a.x - ox - r, y0 - oy - r, 2 * r, 2 * r, 3) : c.rect(a.x - ox - r, y0 - oy - r, 2 * r, 2 * r); c.fill(); c.stroke();
        c.fillStyle = '#e5242f'; c.fillRect(a.x - ox - r * 0.18, y0 - oy - r * 0.65, r * 0.36, r * 1.3); c.fillRect(a.x - ox - r * 0.65, y0 - oy - r * 0.18, r * 1.3, r * 0.36); };
      // kp 22:54 "vaa se alue joka ei oo hidden tavaran takana" (shooter 1.11.3): edessä olevan esineen ja hahmon kuva-alueen sisään jäävä osa on läpikuultava, muu täysin näkyvä.
      const pr = kitPeitto(p, k.x, k.y);
      for (const h of hahmot) { if (h.x + h.y < k.x + k.y) continue; const s = p(h.x, h.y, h.z), q2 = s && p(h.x + 1, h.y, h.z); if (!s || !q2) continue; const hh = Math.max(8, Math.abs(q2.x - s.x)), bx = s.x - 0.5 * hh, by = s.y - 3.25 * hh, bh = 3.4 * hh;
        if (bx < a.x + r * 1.2 && bx + hh > a.x - r * 1.2 && by < a.y + r && by + bh > y0 - r) pr.push({ x: bx, y: by, w: hh, h: bh }); }
      if (!pr.length) { piirraKit(rctx, 0, 0); n++; continue; }
      const kx = Math.floor(a.x - r * 1.2 - 4), ky = Math.floor(y0 - r - 4), kw = Math.ceil(r * 2.4 + 8), kh = Math.max(1, Math.ceil(a.y + r * 0.5 + 4 - ky));
      kitApu.width = kw; kitApu.height = kh; piirraKit(kctx, kx, ky);
      rctx.globalAlpha = 0.5; rctx.drawImage(kitApu, kx, ky); rctx.globalAlpha = 1;
      kctx.save(); kctx.beginPath(); for (const q2 of pr) kctx.rect(q2.x - kx, q2.y - ky, q2.w, q2.h); kctx.clip(); kctx.clearRect(0, 0, kw, kh); kctx.restore();
      rctx.drawImage(kitApu, kx, ky); n++; }
    if (!n) return 0;
    jctx.drawImage(kitKoko, 0, 0); return n;
  };

  // ---- AALLOT (kp 16:03: Left 4 Kuplasta sellaisinaan; shooter-1.15.2.user.js zIsantaTick :1573-1582, zSynnyta :1529, zAloitaAalto :1544,
  //   zSyntyRuutu :1507, zOvenTila :1491, zReunaRuudut :1203). Vain auktoriteetti synnyttää; seuraaja ottaa zombit ja aaltotilan snapshotista (aa).
  //   aalto n = aloitus + kasvu * (n - 1) zombia (6, 9, 12, ...), yksi kerrallaan max(300 ms, zombin askelaika) välein, enintään katto elossa;
  //   aalto selvä kun kaikki synnytetty ja kaikki kuolleet -> tauko taukoMs -> seuraava. Ensimmäinen alkaa alkuMs kun huoneessa on kohde.
  //   Syntyruutu: aallot.syntyRuudut kiertäen (ensimmäinen vapaa), muuten oviruutu (varattu -> vapaa naapuri; L4K odottaa 3 s, tässä heti),
  //   muuten kävelyalueen reunaruutu arvottuna (deterministinen siemenestä).
  if (!AM.aalto || typeof AM.aalto !== 'object') AM.aalto = { n: 0, k: 0, sp: 0, ku: 0, tauko: 0, alku: 0, seur: 0, idx: 0 };
  const aaltoK = (n) => { const A = ASETUS.aallot || {}, M = A.maarat;   // kp 20:14 "waven lopussa 100 pistettä": 22+33+45, sitten kasvu viimeisestä
    if (Array.isArray(M) && M.length) return n <= M.length ? M[Math.max(1, n) - 1] : Math.min(999, M[M.length - 1] + (Number(A.kasvu) || 0) * (n - M.length));
    return Math.max(1, Math.min(999, Math.round((Number(A.aloitus) || 6) + (Number(A.kasvu) || 0) * (n - 1)))); };
  // kp 1.11. 18:27 'jos päässy pelin läpi nii peli alkaa 100 pts kohdalta, eli rollback ei voi viedä sen pidemmälle. wave 15 jälkeen menee vaan -1'
  const alkuAaltoPelaajalle = (best, lapaissyt, miinus) => { let eka = best > 0 ? Math.max(1, Math.round(best - (best > 15 ? 1 : Number(miinus)))) : 1;
    if (lapaissyt) { let w = 1, pts = 0; while (pts < raja() && w < 500) pts += aaltoK(w++); eka = Math.max(eka, w); }
    return eka; };
  const aaltoIlmoitus = (a) => { lokiin({ aalto: a.n, zombeja: a.k }); try { ilmoita('🧟 Aalto ' + a.n + ': ' + a.k + (a.k === 1 ? ' zombi' : ' zombia')); } catch (x) {} };
  const aloitaAalto = (n, tMs) => { AM.aalto = { n, k: aaltoK(n), sp: 0, ku: 0, tauko: 0, alku: 0, seur: tMs + 800, idx: AM.aalto.idx || 0 }; aaltoIlmoitus(AM.aalto); };
  const syntyRuutu = (Z, k) => {
    const { W, H, ok, ovi } = ruudukko, varattu = new Set(Z.filter(z => z && z.kuoli < 0).map(z => z.y * W + z.x));
    const kelpaa = (x, y) => x >= 0 && y >= 0 && x < W && y < H && ok[y * W + x] && !varattu.has(y * W + x) && !eiSpawnia(x, y);
    const omat = ((ASETUS.aallot && ASETUS.aallot.syntyRuudut) || []).filter(p => Array.isArray(p) && kelpaa(p[0], p[1]));
    if (omat.length) { const a = AM.aalto, i = (a.idx || 0) % omat.length; a.idx = i + 1; return { x: omat[i][0], y: omat[i][1] }; }
    // kp 16:28 puolet (811): kierretään puolia synty synnyltä (a.idx, snapshotissa aa[7] -> sama kierto johtajan vaihtuessa). Puoli = 'ovi'
    //   (oviruutu tai vapaa naapuri) tai lista ruutuja (ensimmäinen kelvollinen). Ei kelvollista ruutua -> seuraava puoli.
    const puolet = ASETUS.aallot && Array.isArray(ASETUS.aallot.puolet) ? ((AM.aalto.n === 1 && ASETUS.aallot.puoletEka) || ASETUS.aallot.puolet) : null;
    if (puolet && puolet.length) {
      const a = AM.aalto, i0 = a.idx || 0;
      const kierto = l => { const o = Math.floor((a.sp || 0) / puolet.length) % l.length; return [...l.slice(o), ...l.slice(0, o)]; };   // kp 1.11. 16:28 'vois tulle vierekkäisistä ruuduista': alkukohta vaihtuu, ennen aina listan ensimmäinen vapaa
      for (let j = 0; j < puolet.length; j++) {
        const pu = puolet[(i0 + j) % puolet.length]; let r = null;
        if (pu === 'ovi') { if (ovi) { const q = kierto([[ovi.x, ovi.y], ...NAAP.map(([dx, dy]) => [ovi.x + dx, ovi.y + dy])]).find(p => kelpaa(p[0], p[1])); if (q) r = { x: q[0], y: q[1] }; } }
        else if (Array.isArray(pu)) { const q = kierto(pu).find(p => Array.isArray(p) && kelpaa(p[0], p[1])); if (q) r = { x: q[0], y: q[1] }; }
        if (r) { a.idx = (i0 + j + 1) % puolet.length; r.puoli = (i0 + j) % puolet.length; return r; }
      }
    }
    if (ovi) {
      if (kelpaa(ovi.x, ovi.y)) return { x: ovi.x, y: ovi.y };
      for (const [dx, dy] of NAAP) if (kelpaa(ovi.x + dx, ovi.y + dy)) return { x: ovi.x + dx, y: ovi.y + dy };
      return null;
    }
    const reunat = [];
    for (const i of ruudukko.ruudut) { const x = i % W, y = (i - x) / W; if (!kelpaa(x, y)) continue;
      if (!(x + 1 < W && ok[i + 1]) || !(x > 0 && ok[i - 1]) || !(y + 1 < H && ok[i + W]) || !(y > 0 && ok[i - W])) reunat.push({ x, y }); }
    if (!reunat.length) return null;
    return reunat[Math.floor(arpa(perusSiemen() * 7577 + k * 131 + AM.aalto.sp * 17)() * reunat.length)];
  };
  const aaltoTick = (Z, P, k) => {
    if (SYNK.seuraa() || !ruudukko) return;   // seuraaja: johtajan snapshot
    const A = ASETUS.aallot || {}, tikki = tikkiMs(), tMs = (k ?? 0) * tikki, a = AM.aalto;
    const kohteet = (P || []).filter(p => onKohde(p) && tavoitettava(p) && !onMakaava(p.id, tMs));
    if (!a.n) { if (!kohteet.length) return; if (!a.alku) a.alku = tMs + Math.max(0, Number(A.alkuMs) || 1500); else if (tMs >= a.alku) aloitaAalto(AM.alkuAalto || 1, tMs); return; }
    if (a.sp >= a.k && !Z.length) { if (!a.tauko) a.tauko = tMs + Math.max(0, Number(A.taukoMs) || 6000); else if (tMs >= a.tauko) aloitaAalto(a.n + 1, tMs); return; }
    a.tauko = 0;
    const katto = Math.max(1, Number(A.katto) || Number(ASETUS.maaraMax) || 8);
    if (a.sp >= a.k || tMs < a.seur || Z.length >= katto) return;
    for (let era = 1 + Math.floor(a.n / 10); era > 0 && a.sp < a.k && Z.length < katto; era--) {   // kp 1.11. 16:53 'monta kerrallaan': aallosta 10 kaksi, 20 kolme
      const r = syntyRuutu(Z, k); if (!r) break;
      const kaytossa = new Set(Z.map(z => z.n)); let n = 0; while (kaytossa.has(n)) n++;
      const z = rakennaPerusZombi(n, k, r, tMs, tikki, perusSiemen());
      z.vTauko = 0; z.vTaukoMs = 0; z.vTaukoAsti = 0;
      Z.push(z); a.sp++;
      a.seur = tMs + Math.max(300, (Number(z.perusAskelMs) || 1000) * Math.max(0.3, 1 - 0.03 * (a.n - 1)));   // kp 1.11. 16:02 'lasketaan hitaasti tota spawni väliä per wave': -3 % per aalto
      lokiin({ aaltoSynty: n, aalto: a.n, ruutu: r.x + ',' + r.y, puoli: r.puoli ?? null, sp: a.sp + '/' + a.k });
    }
  };

  // ---- VUORO (811, ASETUS.vuoro): yksi pelaaja kerrallaan. sona 16:25 "Pelaaja joka on siinä rollerilssa on seuraava pelaaja. Sitten kun edellisen
  //   peli loppuu, niin seuraava aloittaa." · kp 16:25 "Ase pitää olla käytössä vaan pelaajalle" · sona 16:28-16:29 "Peli alkaa" 5 -> 1, "Pelaaja Sona
  //   pisteet 0." · kp 16:43 ":aloitapeli komento alkuun testaamista varten" · kp 16:45 "Script vahtii ehtoja koska client lähettää sen".
  //   PÄÄTÖS VAIN AUKTORITEETILLA (johtaja tai yksin): vuoro vu = { id, nimi, vaihe 0 laskenta / 1 peli, alku (peli alkaa, ms), nro, tapa }.
  //   Snapshot kantaa sen (vu), seuraaja omaksuu -> kaksi clientia eivät voi pitää eri pelaajaa vuorossa niin kauan kuin johtaja kuuluu.
  //   Kaikki clientit asettavat ASETUS.kohteet = [vuoron pelaaja] pelin aikana ja [] muuten -> katsojia ei jahdata eikä tapeta (onKohde).
  //   Vuoron pelaajan OMA client sanoo ASETUS.aloitusSanan kerran per vuoro (sanoSalainen: 684:n zk684-mekanismi) -> wired teleporttaa aloitusruutuun.
  if (!AM.vuoro || typeof AM.vuoro !== 'object') AM.vuoro = { vu: null, nro: 0, lepo: 0, poissa: 0, sanottu: 0, kavelty: 0, viimeinen: null, pyynnot: [] };
  if (!Array.isArray(AM.vuoro.pyynnot)) AM.vuoro.pyynnot = [];
  const VT = AM.vuoro;
  const VA = () => ASETUS.vuoro || null;
  // kohde 6 (kp 18:09-18:10 "tos pelin alotuksessa toi peli HUD pitäs tulla heti" · "ei oo vaa ammuttavaa ennen ku peli alkaa" · "HUD heti etee" · "ja ase kätee"):
  //   vuoron pelaajalla ase, HUD ja käsiesine (clientin carry) ovat käytössä heti kun vuoro alkaa (vaihe 0: siirto + laskenta), eivät vasta vaiheessa 1. Ennen: vu.vaihe === 1.
  //   Zombeja ei vaiheessa 0 vielä ole (ASETUS.kohteet = [] kunnes peli alkaa, nollaaPeli), joten ammuttavaa ei ole; osuman auktoriteettitarkistus (vaihe === 1) ennallaan.
  const vuoroSallii = () => { if (!VA()) return true; const vu = VT.vu; return !!vu && vu.id === omaId() && (vu.vaihe === 1 || VT.siirtynyt === vu.nro); };   // kp 19:51: ase ja HUD vasta kun pelaaja on siirtynyt
  const nollaaPeli = () => {   // zombit pois ja aallot alkuun (ei automaattista uutta aaltoa: seuraava vuoro aloittaa)
    if (Array.isArray(SAILO.zombit)) SAILO.zombit.length = 0;
    AM.zhp.clear(); AM.aalto = { n: 0, k: 0, sp: 0, ku: 0, tauko: 0, alku: 0, seur: 0, idx: 0 };
    if (ASETUS.safeHouse) { const S = safeHouseTila(); if (S) { S.hp = S.max; S.iskut = 0; S.viime = 0; } }
    if (ASETUS.aidat) nollaaAidat();   // vaihe 1c: safe house ehjäksi uuden pelin alussa
  };
  const vuoroAloita = (p, tapa, tMs) => {
    const V = VA(), laskenta = Math.max(0, Number(V.laskentaMs ?? 5000));
    const pp = piste(p.id, p.nimi);
    if (pp.tapot > 0) runLoppu(p.id, p.nimi, 'keskeytyi'); else { pp.tapot = 0; pp.lapi = 0; }
    nollaaPeli();
    let ekaAalto = 1;
    const miinus = ASETUS.aallot && ASETUS.aallot.aloitusPbMiinus;
    const pInfo = vpPelaaja(p.id);
    if (miinus != null && Number(miinus) >= 0) {
      ekaAalto = alkuAaltoPelaajalle(pInfo ? Number(pInfo.aalto) : 0, !!(pInfo && (pInfo.lapi === true || pInfo.lapi === 1)) || voittoPaik(p.id), miinus);
    }
    let alkupisteet = 0;
    for (let w = 1; w < ekaAalto; w++) {
      alkupisteet += aaltoK(w);
    }
    pp.tapot = alkupisteet;
    pp.lapi = (pInfo && (pInfo.lapi === true || pInfo.lapi === 1)) || voittoPaik(p.id) ? 1 : 0;
    AM.alkuAalto = ekaAalto;
    const alku = tMs + Math.max(0, Number(V.siirtoMs ?? 0)) + laskenta;   // siirto ensin, sitten laskenta (sona 16:59)
    AM.aalto.alku = alku;   // aalto 1 heti kun peli alkaa (aaltoTick: kohde olemassa ja tMs >= alku)
    VT.vu = { id: p.id, nimi: p.nimi || null, vaihe: laskenta > 0 ? 0 : 1, alku, nro: ++VT.nro, tapa, i: p.i };   // i = pelaajan huoneindeksi: poistuminen + paluu antaa uuden indeksin -> vuoro ei jatku (kp 20:24 huijaus)
    VT.poissa = 0;
    lokiin({ vuoro: 'alkaa', id: p.id, nimi: p.nimi, tapa, nro: VT.vu.nro, ekaAalto, alkupisteet });
  };
  // kirjaa: true = tulos talteen runLoppu:lla (poistui / lopetettu). Kuolema on jo kirjattu runLoppussa (joka kutsuu tätä kirjaa=false).
  const vuoroLopeta = (syy, kirjaa, tMs) => {
    const vu = VT.vu; if (!vu) return false;
    VT.vu = null; VT.poissa = 0; VT.lepo = (tMs ?? SAILO.K * tikkiMs()) + Math.max(0, Number((VA() || {}).lepoMs ?? 4000));
    if (kirjaa) runLoppu(vu.id, vu.nimi, syy);
    VT.viimeinen = { id: vu.id, nimi: vu.nimi, syy, nro: vu.nro, t: Date.now() };
    nollaaPeli(); ASETUS.kohteet = [];
    lokiin({ vuoro: 'päättyi', id: vu.id, syy, nro: vu.nro });
    return true;
  };
  const kaskySallittu = (id) => { const l = Array.isArray(ASETUS.komennotSaa) ? ASETUS.komennotSaa : (VA() || {}).kasky; return !Array.isArray(l) || l.includes(id); };
  const kasittelePyynto = (r, P, tMs) => {
    if (!kaskySallittu(r.id)) { lokiin({ vuoroPyynto: r.q, id: r.id, hylatty: 'ei kasky-listalla' }); return; }
    if (r.q === 'reset') { if (!vuoroLopeta('reset', false, tMs)) nollaaPeli(); VT.viimeinen = null; VT.lepo = 0; lokiin({ vuoro: 'reset', id: r.id }); return; }   // kp 19:51 :resetpeli, ei tulosta
    if (r.q === 'lopeta') { vuoroLopeta('lopetettu', true, tMs); return; }
    if (r.q !== 'aloita') return;
    if (VT.vu) { lokiin({ vuoroPyynto: 'aloita', id: r.id, hylatty: 'peli käynnissä (' + VT.vu.id + ')' }); return; }
    const p = (P || []).find(q => q && q.id === r.id); if (!p) { lokiin({ vuoroPyynto: 'aloita', id: r.id, hylatty: 'ei huoneessa' }); return; }
    vuoroAloita(p, 'kasky', tMs);
  };
  // :aloitapeli / :lopetapeli tältä clientilta: auktoriteetti käsittelee itse, seuraaja lähettää johtajalle (t:'vuoro')
  const vuoroPyyda = (q) => {
    const id = omaId(); if (!(id > 0) || !VA()) return false;
    if (auktoriteetti()) { VT.pyynnot.push({ id, q, saapui: Date.now() }); return true; }
    return SYNK.lahetaVuoro({ t: 'vuoro', id, q });
  };
  const vuoroVastaanota = (id, m) => { if (!VA() || (m.q !== 'aloita' && m.q !== 'lopeta' && m.q !== 'reset')) return; VT.pyynnot.push({ id, q: m.q, saapui: Date.now() }); if (VT.pyynnot.length > 8) VT.pyynnot.shift(); };
  let viimeSallii = null;
  const vuoroTick = (P, k) => {
    const V = VA(); if (!V) return;
    const tMs = (k ?? 0) * tikkiMs();
    if (auktoriteetti()) {
      const nyt = Date.now();
      for (const r of VT.pyynnot.splice(0)) if (nyt - r.saapui < 5000) kasittelePyynto(r, P, tMs);
      const vu = VT.vu;
      if (vu) {
        const S0 = ASETUS.safeHouse ? safeHouseTila() : null;   // kp 19:47: safe house 0 HP päättää pelin
        if (vu.vaihe === 1 && S0 && S0.hp <= 0) vuoroLopeta('safehouse', true, tMs);
        else if (!(P || []).some(q => q && q.id === vu.id)) { if (!VT.poissa) VT.poissa = tMs; else if (tMs - VT.poissa >= Math.max(0, Number(V.poissaMs ?? 4000))) vuoroLopeta('poistui', true, tMs); }
        else {
          // kp 20:24 "peli jatku kun tulin huoneesee uusiks · nii voi huijaa": läsnäolo = huoneen oma pelaajaobjekti (ei välilehden fokus). Poistuminen + paluu = uusi huoneindeksi -> vuoro päättyy 'poistui'.
          //   Lyhyt verkkokatko ilman uudelleenliittymistä ei vaihda indeksiä (poissaMs-toleranssi ennallaan). Indeksi kulkee snapshotissa (vu[6]) -> uusi johtaja tietää sen.
          const pe = (P || []).find(q => q && q.id === vu.id);
          if (vu.i == null) vu.i = pe.i;
          else if (pe.i !== vu.i) { lokiin({ vuoro: 'pelaaja poistui ja palasi (indeksi ' + vu.i + ' -> ' + pe.i + '): vuoro päättyy', id: vu.id }); vuoroLopeta('poistui', true, tMs); }
          else VT.poissa = 0;
        }
      } else if (V.jonostaAloitus && V.jono && tMs >= (VT.lepo || 0)) {
        // sona 16:25: jonon etupään ruudussa (queue_tile1 462161 @15,3) seisova on seuraava. Pienin id jos useampi (deterministinen).
        const p = (P || []).find(q => q && q.x === V.jono.x && q.y === V.jono.y);
        if (p) vuoroAloita(p, 'jono', tMs);
      }
    } else VT.pyynnot.length = 0;
    const vu = VT.vu;
    if (vu && vu.vaihe === 0 && tMs >= vu.alku) { vu.vaihe = 1; lokiin({ vuoro: 'peli alkoi', id: vu.id, nro: vu.nro }); }   // kaikki: sama alku-aika
    ASETUS.kohteet = vu && vu.vaihe === 1 ? [vu.id] : [];
    const s = vuoroSallii(); if (viimeSallii !== null && s !== viimeSallii) blur(); viimeSallii = s;   // ase pois / päälle kesken: pidetyt napit nollaan
    if (kuolemaLukkoAsti) {   // vapautus: varaaika, uusi vuoro, tai oma ruutu vaihtunut makuun jälkeen (= lopetus-teleportti)
      const n2 = Date.now(), o2 = (P || []).find(q => q && q.id === omaId());
      if (n2 >= kuolemaLukkoAsti || (VT.vu && VT.vu.id === omaId() && VT.omaNro && VT.vu.nro !== VT.omaNro) || (n2 >= kavelyEstoAsti && kuolemaLukkoRuutu && o2 && (o2.x !== kuolemaLukkoRuutu.x || o2.y !== kuolemaLukkoRuutu.y))) { kuolemaLukkoAsti = 0; kuolemaLukkoRuutu = null; }
    }
    omaVuoro(P);
    omaLoppu(P);
    omaJono(P);
  };
  // Vaihe 1c (sona 17:01-17:02 "kun pelaaja kuolee niin hän menee takaisin ylös" · "Siihen se teleportataan kun peli loppuu"): kun OMA vuoro
  //   päättyy millä tavalla tahansa (kuoli / lopetettu / jokin muu loppu), oma client sanoo ASETUS.lopetusSanan KERRAN per vuoro (VT.lopetusSanottu = nro)
  //   -> wired teleporttaa Matolle 511793 @2,2. Kuolemassa odotetaan makuun loppuun (kavelyEstoAsti), ettei teleport katkaise kuolema-animaatiota.
  //   Ei sanota jos hahmo ei ole huoneessa (poistui) tai on jo kohderuudussa. Sama piilotus (piiloSanat) kuin za811:llä.
  const omaLoppu = (P) => {
    const V = VA(), vu = VT.vu, id = omaId(); if (!V || !(id > 0)) return;
    if (vu && vu.id === id) { VT.omaNro = vu.nro; return; }
    const nro = VT.omaNro; if (!nro || VT.lopetusSanottu === nro) return;
    const sana = String(ASETUS.lopetusSana || '').trim(); if (!sana) { VT.lopetusSanottu = nro; return; }
    if (Date.now() < kavelyEstoAsti) return;
    const o = (P || []).find(q => q && q.id === id), L = V.loppu || {};
    if (!o) { VT.lopetusSanottu = nro; lokiin({ vuoro: 'loppu: ei huoneessa, lopetussanaa ei sanota', nro }); return; }
    if (L.x != null && o.x === L.x && o.y === L.y) { VT.lopetusSanottu = nro; lokiin({ vuoro: 'loppu: jo kohderuudussa, ei sanaa', nro }); return; }
    if (sanoSalainen(sana)) { VT.lopetusSanottu = nro; lokiin({ vuoro: 'lopetussana sanottu', sana, nro }); }
  };
  // Var 5 -portti (kp 22:48-22:49): kun OMA pelaaja astuu jonorullariville ja ratoja_tehty < rataRaja, oma client sanoo eiPaaseSanan KERRAN per astuminen -> wired says [1,1,0]
  //   teleporttaa matolle + show_message. Joka astumisella luetaan TUORE arvo (7012), vanhaa lukemaa ei käytetä. Lukema puuttuu (ei vastausta tai vastaus ilman muuttujaa) ->
  //   kysytään uudelleen JP.kerrat kertaa, sitten luovutetaan ILMAN koodia: tuntematon arvo ei saa heittää pois pelaajaa, jolla on var 5. Vuoron pelaajaa ei koskaan siirretä.
  const JP = { rivilla: false, alku: 0, sanottu: false, valmis: false, kysytty: 0, kerrat: 0 };
  const omaJono = (P) => {
    const V = VA(), R = V && V.jonoRivi, kood = V && String(V.eiPaaseSana || '').trim(); if (!V || !V.rataMuuttuja || !R || !kood) return;
    const id = omaId(), o = id > 0 ? (P || []).find(q => q && q.id === id) : null, nyt = Date.now();
    const rivilla = !!o && o.y === R.y && o.x >= R.x1 && o.x <= R.x2;
    if (!rivilla) { if (JP.rivilla) { JP.rivilla = false; JP.sanottu = false; JP.valmis = false; } return; }
    if (VT.vu && VT.vu.id === id) return;   // oma vuoro käynnissä: ei kosketa
    if (!JP.rivilla) { JP.rivilla = true; JP.alku = nyt; JP.sanottu = false; JP.valmis = false; JP.kerrat = 0; JP.kysytty = 0; lokiin({ jono: 'astui rullariville', ruutu: o.x + ',' + o.y }); }
    if (JP.sanottu || JP.valmis) return;
    if (RM.luettu >= JP.alku) {   // tuore lukema tältä astumiselta
      const raja = Number(V.rataRaja) || 5;
      if (RM.arvo >= raja) { JP.valmis = true; lokiin({ jono: 'ratoja_tehty ' + RM.arvo + ' >= ' + raja + ', ei koodia' }); return; }
      if (sanoSalainen(kood)) { JP.sanottu = true; lokiin({ jono: 'ratoja_tehty ' + RM.arvo + ' < ' + raja + ', koodi sanottu', sana: kood }); }
      return;
    }
    if (!JP.kysytty || nyt - JP.kysytty >= 1500) {
      if (JP.kerrat >= 6) { JP.valmis = true; lokiin({ jono: 'lukema puuttuu (' + (RM.vastasi >= JP.alku ? 'vastaus ilman muuttujaa' : 'ei vastausta') + '), ei koodia' }); return; }
      JP.kysytty = nyt; JP.kerrat++; kysyRata();
    }
  };
  tila.jono = JP; tila.rata = RM;
  // Vuoron pelaajan oma client: ehdot skriptissä (kp 16:45), viesti on vain wiredin laukaisin. tapa 'jono' -> sanotaan vain jos oma hahmo on yhä
  //   jonon etupään ruudussa (kp 16:43 "script kattoo onko rollejonon alussa oikeassa ruudussa"); tapa 'kasky' (:aloitapeli) -> missä tahansa.
  //   Kerran per vuoro (VT.sanottu = nro, säilyy live-päivityksen yli). Varakävely aloitusruutuun jos teleport ei tullut kavelyVaraMs:ssä.
  const omaVuoro = (P) => {
    const V = VA(), vu = VT.vu, id = omaId(); if (!V || !vu || vu.id !== id) return;
    const o = (P || []).find(q => q && q.id === id); if (!o) return;
    const nyt = Date.now(), alku = V.alku || {};
    if (o.x === alku.x && o.y === alku.y) VT.siirtynyt = vu.nro;
    if (VT.pbAsetettu !== vu.nro) {
      VT.pbAsetettu = vu.nro;
      const miinus = ASETUS.aallot && ASETUS.aallot.aloitusPbMiinus;
      if (miinus != null && Number(miinus) >= 0) {
        const pInfo = vpPelaaja(id);
        {
          const eka = alkuAaltoPelaajalle(pInfo ? Number(pInfo.aalto) : 0, !!(pInfo && (pInfo.lapi === true || pInfo.lapi === 1)) || voittoPaik(id), miinus);
          if (eka > 1) {
            let pts = 0;
            for (let w = 1; w < eka; w++) pts += aaltoK(w);
            const pOma = piste(id, omaNimi());
            if (pOma.tapot < pts) pOma.tapot = pts;
            if (!pOma.lapi && ((pInfo && (pInfo.lapi === true || pInfo.lapi === 1)) || voittoPaik(id))) pOma.lapi = 1;
            AM.alkuAalto = Math.max(AM.alkuAalto || 1, eka);
          }
        }
      }
    }
    if (ASETUS.voittoSana && vu.vaihe === 1) {   // kp 20:26: voittosana kerran per run, vain vuoron pelaajan oma client; peli jatkuu (hyvaksy vain asettaa p.lapi)
      const pp = AM.pisteet[id], avain = vu.nro + ':' + (pp ? pp.run : 0), lapi = !!pp && !!pp.lapi;
      if (pp && !lapi) VT.voittoNahty = avain;   // nähty rajan alla tässä clientissä -> ylitys on todellinen tapahtuma (ei toistoa uudelleenliittyjälle)
      else if (lapi && VT.voittoSanottu !== avain) {
        if (VT.voittoNahty !== avain) { VT.voittoSanottu = avain; lokiin({ voitto: 'jo läpi kun client liittyi, ei sanota', avain }); }
        else {   // kp 22:49: kerran per pelaaja ikinä (paikallinen muisti + VPS-tulostaulu), ei vain per run
          const jo = voittoJo(id, avain);
          if (jo === null) { /* VPS-luku kesken, kysytään seuraavalla tikillä */ }
          else if (jo) { VT.voittoSanottu = avain; lokiin({ voitto: 'pelaaja on jo läpäissyt aiemmin, ei sanota', avain }); }
          else if (sanoSalainen(ASETUS.voittoSana)) { VT.voittoSanottu = avain; voittoKirjaa(id); tilasto.voittoSanottu = (tilasto.voittoSanottu || 0) + 1; lokiin({ voitto: 'voittosana sanottu', sana: ASETUS.voittoSana, avain }); }
        }
      }
    }
    if (VT.hpNollattu !== vu.nro) { VT.hpNollattu = vu.nro; AM.hp = hpMax(); AM.hpMuutos = 0; }   // kp 19:50: täydet HP vuoron alussa myös jos edellinen ei päättynyt kuolemaan
    if (VT.sanottu !== vu.nro) {
      if (vu.tapa === 'jono' && V.jono && !(o.x === V.jono.x && o.y === V.jono.y)) { if (!VT.eiJonossa || VT.eiJonossa.nro !== vu.nro) { VT.eiJonossa = { nro: vu.nro }; lokiin({ vuoro: 'ei jonon etupäässä, aloitussanaa ei sanota', ruutu: o.x + ',' + o.y }); } }
      else if (o.x === alku.x && o.y === alku.y) { VT.sanottu = vu.nro; VT.sanottuMs = nyt; lokiin({ vuoro: 'jo aloitusruudussa, ei sanaa' }); }
      else if (sanoSalainen(ASETUS.aloitusSana)) { VT.sanottu = vu.nro; VT.sanottuMs = nyt; lokiin({ vuoro: 'aloitussana sanottu', sana: ASETUS.aloitusSana, nro: vu.nro }); }
    }
    const vara = V.kavelyVaraMs;
    if (vara != null && VT.kavelty !== vu.nro && (VT.sanottu === vu.nro || vu.tapa === 'jono') && nyt - (VT.sanottuMs || nyt) >= Math.max(0, Number(vara)) && alku.x != null && !(o.x === alku.x && o.y === alku.y)) {
      VT.kavelty = vu.nro;
      lokiin({ vuoro: 'teleport ei näkynyt ' + vara + ' ms, varakävely', ruutu: o.x + ',' + o.y, ok: kavele(alku.x, alku.y) });
    }
  };
  const vuoroSnap = (snap) => {
    if (!VA()) return;
    const vu = VT.vu, tB = SAILO.K * tikkiMs();
    snap.vu = vu ? [vu.id, String(vu.nimi || '').slice(0, 24), vu.vaihe, Math.round(vu.alku - tB), vu.nro, vu.tapa === 'jono' ? 1 : 0, vu.i == null ? null : vu.i] : null;
    snap.vn = VT.nro; if (VT.viimeinen) snap.vv = [VT.viimeinen.id, String(VT.viimeinen.nimi || '').slice(0, 24), VT.viimeinen.nro, String(VT.viimeinen.syy || ''), Date.now() - (VT.viimeinen.t || 0)];
  };
  const vuoroOmaksu = (snap) => {
    if (!VA() || !('vu' in snap)) return;
    const a = snap.vu, tB = SAILO.K * tikkiMs();
    if (Array.isArray(a)) VT.vu = { id: a[0] | 0, nimi: a[1] || null, vaihe: a[2] ? 1 : 0, alku: tB + (Number(a[3]) || 0), nro: a[4] | 0, tapa: a[5] ? 'jono' : 'kasky', i: a[6] == null ? null : a[6] | 0 };
    else VT.vu = null;
    if (isFinite(snap.vn)) VT.nro = Math.max(VT.nro, snap.vn | 0);
    if (Array.isArray(snap.vv)) VT.viimeinen = { id: snap.vv[0] | 0, nimi: snap.vv[1] || null, nro: snap.vv[2] | 0, syy: snap.vv[3] || '', t: Date.now() - (Number(snap.vv[4]) || 1e9) };
  };
  // Näyttö kaikille (sona 16:28-16:29): oma DOM-kerros pelin päällä, ei 811.js-ikkunassa (ikkuna on sonan tulostaulu; tila myös window.__zombi811.vuoro)
  let vEl = null;
  try { if (document.querySelectorAll) for (const v of document.querySelectorAll('[data-zombit-vuoro]')) v.remove(); } catch (x) {}
  // sona 17:53: naamakuva nimen vasemmalle, pisteet omassa laatikossa päälaatikon sisällä. Kuva-elementti talteen: pisteen vaihtuessa ei uutta latausta.
  const vuoroNaamat = new Map();
  const vuoroPelaaja = (vu, n) => { const p = (pelaajat() || []).find(q => q && q.id === vu.id); return { nimi: String(vu.nimi || nimiId(vu.id) || vu.id), fig: (p && p.figuuri) || '', n }; };
  const vuoroNaama = (fig) => { let im = vuoroNaamat.get(fig); if (im) return im; im = document.createElement('img'); im.alt = '';
    im.src = 'https://kupla.cc/avatarimage?figure=' + encodeURIComponent(fig) + '&headonly=1&direction=2&head_direction=2';
    if (im.style) im.style.cssText = 'width:34px;height:38px;object-fit:contain;object-position:center bottom;flex:none;margin:0 6px';
    vuoroNaamat.set(fig, im); return im; };
  const vuoroTeksti = () => {
    const vu = VT.vu, nyt = Date.now();
    if (vu && vu.vaihe === 0 && vu.alku - nyt > Math.max(0, Number((VA() || {}).laskentaMs ?? 5000))) return { rivi1: 'Pelaaja ' + (vu.nimi || nimiId(vu.id) || vu.id), rivi2: '', pelaaja: vuoroPelaaja(vu) };   // siirtovaihe
    if (vu && vu.vaihe === 0) return { rivi1: 'Peli alkaa', rivi2: String(Math.max(1, Math.min(5, Math.ceil((vu.alku - nyt) / 1000)))) };
    if (vu) { const n = vu.id === omaId() ? omaTapot() : ((AM.pisteet[vu.id] || {}).tapot | 0); return { rivi1: 'Pelaaja ' + (vu.nimi || nimiId(vu.id) || vu.id) + ' pisteet ' + n, rivi2: '', osat: [['Pelaaja ', 0], [String((vu.nimi || nimiId(vu.id) || vu.id)), 1], [' pisteet ', 0], [String(n), 1]], pelaaja: vuoroPelaaja(vu, n) }; }   // sona 17:01 nimi ja pisteet paksummalla
    const vv = VT.viimeinen;
    if (vv && VT.naytaLoppu === vv.nro && nyt < (VT.loppuAsti || 0)) {
      const t = [...AM.tulokset].reverse().find(q => q && q.id === vv.id), n = t ? t.tapot : 0, nimi = String(vv.nimi || nimiId(vv.id) || vv.id);
      // vaihe 1c, sona 17:06-17:07: kuolemassa "<nimi> kuoli" + pisteet ISOLLA + häivytys. Muut loput (:lopetapeli, poistui): ennallaan.
      if (vv.syy === 'kuoli') return { rivi1: nimi + ' kuoli', rivi2: String(n), kuoli: true, osat: [[nimi, 1], [' kuoli', 0]] };
      return { rivi1: 'Peli päättyi: ' + nimi + ' ' + n + ' pistettä', rivi2: '' };
    }
    return null;
  };
  const vuoroNaytto = () => {
    if (!VA()) return;
    const loppuMs = Math.max(0, Number((VA() || {}).loppuNakyyMs ?? 6000)), haivytysMs = Math.max(0, Number((VA() || {}).haivytysMs ?? 1500));   // sona 17:07-17:08 "näkyvillä 6 sec kun peli loppuu" + häivytys
    const vv = VT.viimeinen; if (vv && VT.nahtyLoppu !== vv.nro) { VT.nahtyLoppu = vv.nro; if (VT.alustettu && Date.now() - (vv.t || 0) < loppuMs + haivytysMs) { VT.naytaLoppu = vv.nro;   /* kp 18:39 vanha kuolema ei näy uudelleen huoneeseen tullessa tai skriptin päivittyessä */ VT.loppuAsti = Date.now() + loppuMs + haivytysMs; } }
    VT.alustettu = true;
    const t = vuoroTeksti();
    if (!t) { if (vEl && vEl.style) vEl.style.display = 'none'; return; }
    if (typeof document === 'undefined' || !document.body || !document.createElement) return;
    if (!vEl) {
      vEl = document.createElement('div'); if (vEl.setAttribute) vEl.setAttribute('data-zombit-vuoro', String(huone));
      if (vEl.style) vEl.style.cssText = 'position:fixed;left:50%;top:7%;transform:translateX(-50%);z-index:99998;pointer-events:none;text-align:center;'
        + 'color:#fff;font:600 26px/1.15 "Arial",sans-serif;letter-spacing:1px;text-shadow:0 2px 4px #000;white-space:nowrap;'
        + 'background:rgba(26,10,12,.88);border:2px solid #6e1f26;border-radius:10px;padding:8px 20px;box-shadow:0 3px 12px rgba(0,0,0,.7)';   // sona 17:01 "taustalle laatikko"
    }
    if (vEl.parentNode !== document.body && document.body.appendChild) document.body.appendChild(vEl);
    // häivytys loppunäytölle: täysi näkyvyys loppuNakyyMs, sitten opacity 1 -> 0 haivytysMs:ssä (sona 17:06 "fade-out animaatio")
    const loppuva = !VT.vu && VT.viimeinen && VT.naytaLoppu === VT.viimeinen.nro, jaljella = (VT.loppuAsti || 0) - Date.now();
    const op = loppuva && haivytysMs > 0 ? Math.max(0, Math.min(1, jaljella / haivytysMs)) : 1;
    if (vEl.style) { vEl.style.opacity = String(Math.round(op * 100) / 100); vEl.style.transition = 'opacity .25s linear'; }
    VT.nayttoOpacity = op;
    const sis = t.rivi1 + (t.rivi2 ? '\n' + t.rivi2 : '') + (t.pelaaja ? '|' + t.pelaaja.fig : '');
    if (vEl.dataset ? vEl.dataset.sis !== sis : vEl.textContent !== sis) {
      if (vEl.dataset) vEl.dataset.sis = sis;
      if (t.pelaaja && vEl.appendChild) { vEl.textContent = ''; const P = t.pelaaja, PAKSU = 'font:700 30px/1.15 "Arial",sans-serif;letter-spacing:1px;color:#ffb347';
        const sp = (teksti, css) => { const x = document.createElement('span'); x.textContent = teksti; if (css && x.style) x.style.cssText = css; return x; };
        const rivi = document.createElement('div'); if (rivi.style) rivi.style.cssText = 'display:flex;align-items:center;justify-content:center';
        rivi.appendChild(sp('Pelaaja')); if (P.fig) rivi.appendChild(vuoroNaama(P.fig)); else rivi.appendChild(sp(' ')); rivi.appendChild(sp(P.nimi, PAKSU));
        if (P.n != null) { const lt = document.createElement('div'); if (lt.style) lt.style.cssText = 'margin-left:14px;padding:2px 12px;background:rgba(0,0,0,.45);border:1px solid #6e1f26;border-radius:7px';
          lt.appendChild(sp('pisteet ')); lt.appendChild(sp(String(P.n), PAKSU)); rivi.appendChild(lt); }
        vEl.appendChild(rivi); }
      else if (t.osat && vEl.appendChild) { vEl.textContent = '';   // sona 17:01: nimi ja pisteet paksummalla, muu teksti ohuempi
        for (const [teksti, paksu] of t.osat) { const sp = document.createElement('span'); sp.textContent = teksti;
          if (paksu && sp.style) sp.style.cssText = 'font:700 30px/1.15 "Arial",sans-serif;letter-spacing:1px;color:#ffb347'; vEl.appendChild(sp); }
        if (t.kuoli && t.rivi2) {   // sona 17:06-17:07: pisteet ISOLLA omalla rivillään (sama oranssi kuin nimi)
          const br = document.createElement('div'); br.textContent = t.rivi2;
          if (br.style) br.style.cssText = 'display:block;font:700 72px/1 "Arial",sans-serif;letter-spacing:1px;color:#ffb347;margin-top:4px'; vEl.appendChild(br); } }
      else vEl.textContent = sis;
      if (vEl.style) { vEl.style.whiteSpace = 'pre'; const kk = Math.min(1, ((typeof window !== 'undefined' && window.innerWidth) || 1920) / 1500);   /* sona 31.10. 23:23 "pienennä fonttii ja divii", G: pienellä näytöllä vie liikaa tilaa */ vEl.style.fontSize = Math.max(12, Math.round((t.rivi2 ? 26 : 20) * kk)) + 'px'; vEl.style.padding = Math.max(3, Math.round(5 * kk)) + 'px ' + Math.max(8, Math.round(14 * kk)) + 'px'; vEl.style.fontWeight = t.osat ? '600' : '900'; } }
    if (vEl.style) vEl.style.display = '';
    VT.naytto = sis;
  };

  // ---- piirto: ruumis (tapettu zombi makaa ASETUS.ase.ruumisMs), piilotus (ampujan tappama zombi katoaa heti), välähdys osumasta
  const ruumiit = new Map();     // avain -> { g, asti }
  const piilotetut = new Map();  // n -> { sn, asti }
  const valahdys = new Map();    // n -> asti
  const ruumis = (n, sn, x, y) => {
    const avain = n + ':' + sn; if (ruumiit.has(avain) || !V || !ruudukko || !isFinite(x) || !isFinite(y)) return;
    try {
      const g = seuraavaId--, zz = Math.max(0, ruudukko.z[Math.round(y) * ruudukko.W + Math.round(x)] || 0), asu = valitseAsu({ n, synty: sn });
      if (!e.addRoomObjectUser(huone, g, new V(x, y, zz), new V(90), 90, 1, asu)) return;
      SAILO.piirretytIdt.add(g);
      try { e.updateRoomObjectUserPosture(huone, g, 'lay', ''); } catch (x2) {}
      ruumiit.set(avain, { g, asti: Date.now() + Math.max(200, Number(ASETUS.ase.ruumisMs) || 1400) });
    } catch (x2) {}
  };
  // tapettu (kuoli >= 0, ei syö) piilotetaan kunnes se syntyy uudelleen seuraavassa tikissä (<= ~350 ms): ruumis-olio näyttää kuoleman
  const piilossa = (z) => { if (!z.muuttunut && z.kuoli >= 0 && !z.syo) return true; const p = piilotetut.get(z.n); return !!p && p.sn === z.synty && Date.now() < p.asti; };
  // kp 17:59 "laita et vilkkuu punasena samanlail ku pelaaja ku ottaa dmg": S.iskut kasvaa -> rakennuksen spritet vuorottelevat kuten paivitaValahdys.
  //   Seuraajakin näkee, koska iskut tulevat snapshotista.
  //   kp 18:12 "vaan se seinä vilkkuu minkä edessä zombi on": vain iskun lähin rakennuspala.
  let shIskut = null; const shPalat = new Map();   // kalusteen id -> vilkku asti
  const shSavy = (id, vari) => { try { const o = e.getRoomObject(huone, id, 10); for (const q of (o && o.visualization && o.visualization.sprites) || []) {
    if (q.alpha !== 255 || q.blendMode === 'add') continue; if (q.color !== vari) { q.color = vari; if (q.increaseUpdateCounter) q.increaseUpdateCounter(); } } } catch (x) {} };
  const shLahin = (x, y) => { const nimi = ASETUS.safeHouse && ASETUS.safeHouse.rakennus; let par = null, pm = Infinity; if (!nimi || !isFinite(x) || !isFinite(y)) return null;
    try { for (const o of e.getRoomObjects(huone, 10) || []) { if (!o || String(o.type) !== nimi) continue; const L = o.getLocation(), m = Math.hypot(L.x + 0.5 - x, L.y + 0.5 - y); if (m < pm) { pm = m; par = o.id; } } } catch (x2) {}
    return par; };
  const shValahdys = (nyt) => { const S = safeHouseTila(); if (!S) return;
    if (shIskut != null && S.iskut > shIskut) { const id = shLahin(S.ix, S.iy); if (id != null) shPalat.set(id, nyt + Math.max(50, Number(ASETUS.safeHouse.valahdysMs) || 300)); }
    shIskut = S.iskut;
    for (const [id, asti] of [...shPalat]) { if (nyt < asti) shSavy(id, Math.floor(nyt / 120) % 2 ? 0xff9090 : 0xff2a2a); else { shSavy(id, 0xffffff); shPalat.delete(id); } } };
  const piirto = () => {
    shValahdys(Date.now());
    aitaValahdys(Date.now());
    paivitaAitaPiilotukset();
    const nyt = Date.now();
    for (const [a, r] of [...ruumiit]) if (nyt >= r.asti) { try { e.removeRoomObjectUser(huone, r.g); } catch (x) {} SAILO.piirretytIdt.delete(r.g); ruumiit.delete(a); }
    for (const [n, p] of [...piilotetut]) if (nyt >= p.asti) piilotetut.delete(n);
    for (const [n, asti] of [...valahdys]) { const g = piirretyt.get(n); if (g == null) { valahdys.delete(n); continue; }
      if (nyt >= asti) { savyta(g, 0xffffff); valahdys.delete(n); } else savyta(g, 0xff5050); }
    luotiTick(nyt);
    piirraJaljet(nyt);
  };

  // ---- kamera ja tähtäys (shooter :487 kamera, :2163 hiirenVektori; zombit ovat klikattavia kohteita kuten L4K:n hahmot)
  const piirtoPaikat = new Map();   // n -> { x, y, z, sn }: piirra() kirjoittaa, osumatesti lukee
  const suurinKanvas = () => { let paras = null, ala = 0; for (const c of document.querySelectorAll('canvas')) { if (c.hasAttribute && (c.hasAttribute('data-zombit-lammikko') || c.hasAttribute('data-zombit-ammunta'))) continue; const b = c.getBoundingClientRect(); if (b.width * b.height > ala) { ala = b.width * b.height; paras = c; } } return paras; };
  const kamera = () => {
    const rc = e.getRoomInstanceRenderingCanvas && e.getRoomInstanceRenderingCanvas(huone, 1); if (!rc) return null;
    const g = rc.geometry, cv = huoneKanvas() || suurinKanvas(); if (!g || !cv || typeof g.getScreenPoint !== 'function') return null;
    const rect = cv.getBoundingClientRect(), w = rc._width || rc.width || rect.width, h = rc._height || rc.height || rect.height;
    const kx = rect.width / (w || rect.width || 1), ky = rect.height / (h || rect.height || 1);
    const Vc = (g.direction && g.direction.constructor) || V, sc = rc._scale || rc.scale || 1, ox = rc._screenOffsetX ?? rc.screenOffsetX ?? 0, oy = rc._screenOffsetY ?? rc.screenOffsetY ?? 0;
    const f = (x, y, z) => { const p = g.getScreenPoint(new Vc(x, y, z)); return p ? { x: rect.left + ((p.x + w / 2) * sc + ox) * kx, y: rect.top + ((p.y + h / 2) * sc + oy) * ky } : null; };   // L4K 1.6.5: zoom kertoo myös w/2:n
    f.laatikko = bb => bb && bb.width > 0 ? { x: rect.left + bb.x * kx, y: rect.top + bb.y * ky, w: bb.width * kx, h: bb.height * ky } : null;   // shooter :487 kamera (kohde 1: peitto)
    return f;
  };
  const omaPaikka = () => { const i = omaIndeksi(); if (i == null || i < 0) return null; const o = e.getRoomObject(huone, i, 100), L = o && o.getLocation(); return L ? { i, x: Number(L.x), y: Number(L.y), z: Number(L.z) || 0 } : null; };
  let hiiriX = null, hiiriY = null;
  const hiirenVektori = (px, py, minä) => {
    if (px == null) { px = hiiriX; py = hiiriY; } if (px == null) return null;
    const p = kamera(); if (!minä || !p) return null;
    const o = p(minä.x, minä.y, minä.z), ex = p(minä.x + 1, minä.y, minä.z), ey = p(minä.x, minä.y + 1, minä.z); if (!o || !ex || !ey) return null;
    const ax = ex.x - o.x, ay = ex.y - o.y, bx = ey.x - o.x, by = ey.y - o.y, det = ax * by - bx * ay; if (!det) return null;
    let osu = null;   // L4K 1.8.1: klikki zombin kuvan päälle (jalat -> pää, z+3) tähtää sen ruutuun
    for (const [, h] of piirtoPaikat) { const f = p(h.x, h.y, h.z), t = p(h.x, h.y, h.z + 3); if (!f || !t) continue; const k = f.y - t.y; if (k <= 0) continue;
      if (Math.abs(px - f.x) < 0.6 * k && py >= t.y && py <= f.y + 0.6 * k) { const et = Math.hypot(px - f.x, py - (f.y - 0.5 * k)); if (!osu || et < osu.et) osu = { et, x: h.x, y: h.y }; } }
    if (osu) { const ux = osu.x - minä.x, uy = osu.y - minä.y, ul = Math.hypot(ux, uy); if (ul > 0.3) return { dx: ux / ul, dy: uy / ul }; }
    const mx = px - o.x, my = py - o.y, u = (mx * by - bx * my) / det, v = (ax * my - mx * ay) / det, L = Math.hypot(u, v);
    return L < 0.35 ? null : { dx: u / L, dy: v / L };
  };
  // shooter :878 sateella (suora säde, osumasäde R; PYORAHDYS = kaikki suunnat säteellä K). Seinäeste: ruutu joka ei ole huoneen lattiaa.
  // kp 31.10. 22:52 "jos zombi pääsee alle nii ase ei enää osu" · "pitäs pystyy ampuu ilman et liikkuu": kiinni oleva kohde osuu suunnasta riippumatta.
  const PISTE_SADE = 0.6;
  const sateella = (x, y, dx, dy, mx, my, K, R) => { const l2 = dx * dx + dy * dy; if (!l2) return null;
    { const lahella = Math.hypot(mx - x, my - y); if (lahella < PISTE_SADE) return lahella; }
    if (R === PYORAHDYS) { const m = Math.hypot(mx - x, my - y); return m >= 0.3 && m <= K ? m : null; }
    const s = ((mx - x) * dx + (my - y) * dy) / l2, matka = s * Math.sqrt(l2);
    if (matka < 0.3 || matka > K) return null; return Math.hypot(x + dx * s - mx, y + dy * s - my) < R ? matka : null; };
  const lattiaa = (x, y) => { try { const wg = e.getLegacyWallGeometry(huone); return !wg || wg.isRoomTile(Math.round(x), Math.round(y)); } catch (x2) { return true; } };
  // ---- kohde 1 (kp 18:05 "miks bullet collision puuttuu" · "ettei voi ampuu seinien läpi"): L4K:n estelogiikka SELLAISENAAN
  //   (shooter-1.15.2.user.js: ESTE_KORKEUS :963, esteKartta :965-984, esteMatka :987-1000, peittoLaatikot :1006-1014, peitossa :1015-1017, lentoZ :2151).
  //   Sovitus (ei logiikkaa): RE() -> e, rid -> huone, inst.getRoomObjectsForCategory(10) -> e.getRoomObjects(huone, 10), asetus.esteKorkeus -> ASETUS.esteKorkeus,
  //   sisäinen `e` -> `ent` (varjostus), huoneRuutu: jos validPosition puuttuu (testimock) lattiaa() ratkaisee, ei muuta.
  const lentoZ = (z0, hz, hd, st) => { if (hz == null || !(hd > 0.3)) return z0; return Math.max(Math.min(0, hz), Math.min(Math.max(4, hz + 1), z0 + (hz - z0) * st / hd)); };   // shooter :2151
  let esteMuisti = null;
  const esteKartta = () => {   // shooter :965
    const nyt = Date.now(); if (esteMuisti && esteMuisti.ek === ASETUS.esteKorkeus && nyt - esteMuisti.t < 1000) return esteMuisti;
    const out = { ek: ASETUS.esteKorkeus, t: nyt, ruudut: new Set(), vahvat: new Set(), idt: new Map(), hm: null, seinat: true, peittajat: [], kitPeittajat: [] };
    try {
      const cv = e.getRoomInstanceRenderingCanvas(huone, 1), g = cv && cv.geometry, oc = cv && cv._objectCache && cv._objectCache._data; out.hm = e.getFurnitureStackingHeightMap(huone);
      try { const ro = e.getRoomObject(huone, -1, 0), v = ro && ro.model.getValue('room_wall_visibility'); if (v === false || v === 0) out.seinat = false; } catch (x) {}
      if (g) { const Vk = g.direction.constructor, a = g.getScreenPoint(new Vk(0, 0, 0)), b = g.getScreenPoint(new Vk(0, 0, 1)), yks = (a.y - b.y) * (cv._scale || 1);
        if (yks > 0) for (const o of e.getRoomObjects(huone, 10) || []) {
          const eiEste = lapiAmmuttava(o);   // kp 19:58 ammukset eivät osu valotolppiin
          const bb = e.getRoomObjectBoundingRectangle(huone, o.id, 10, 1), sp = e.getRoomObjectScreenLocation(huone, o.id, 10, 1); if (!bb || !sp || !(bb.height > 0)) continue; const nousu = (sp.y - bb.y) / yks; if (nousu <= 1) continue;
          { const ent = oc && oc.get(String(o.instanceId)), ss = ent && ent._sprites && ent._sprites._sprites; let ala = -1e9, yla = 1e9;   // shooter 1.11.4 zoom + 1.10.7 katosta roikkuva ei ulotu luodin korkeudelle
            if (ss) for (const q of ss) { const t = q._sprite; if (!t || !t._visible || !t._texture) continue; yla = Math.min(yla, q._y); if (/_sd_|shadow/i.test(t._libraryAssetName || '')) continue; ala = Math.max(ala, q._y + t._height); }
            if (ala > -1e9 && (sp.y - (bb.y + (ala - yla) * (cv._scale || 1))) / yks > 1) continue; }
          const l = o.getLocation(), m = o.model, r = Math.round(((o.getDirection() && o.getDirection().x) || 0) / 45) % 4; let sx = m.getValue('furniture_size_x') || 1, sy = m.getValue('furniture_size_y') || 1; if (r === 2) [sx, sy] = [sy, sx];   // shooter 1.11.3
          if (nousu >= 1) out.kitPeittajat.push({ id: o.id, x0: Math.round(l.x), y0: Math.round(l.y), x1: Math.round(l.x) + sx - 1, y1: Math.round(l.y) + sy - 1 });   // kp 22:54: kitin peitto ei riipu siitä, meneekö luoti esineen läpi
          if (eiEste || nousu <= ASETUS.esteKorkeus) continue;   // shooter 1.10.9: peittäjiksi vain esteet (matala ruoho ei estä)
          const osLapi = !!(ASETUS.osittainLapi && (ASETUS.osittainLapi.tyypit || []).includes(String(o.type)));
          const x0 = Math.round(l.x), y0 = Math.round(l.y); out.peittajat.push({ id: o.id, x0, y0, x1: x0 + sx - 1, y1: y0 + sy - 1 });
          for (let i = 0; i < sx; i++) for (let j = 0; j < sy; j++) { const kk = (Math.round(l.x) + i) + ',' + (Math.round(l.y) + j); out.ruudut.add(kk); if (!osLapi) out.vahvat.add(kk); out.idt.set(kk, o.id); } } }
    } catch (x) {}
    return esteMuisti = out;
  };
  const esteMatka = (x, y, dx, dy, L = 40, rata = null) => {   // shooter :987
    const k = esteKartta(), hm = k.hm; if (!hm || !(dx || dy)) return Infinity;
    const P = rata ? kamera() : null;
    const kuvassa = (s, kk) => { if (!P || !P.laatikko) return true; const id = k.idt.get(kk); if (id == null) return true; let r = null; try { r = P.laatikko(e.getRoomObjectBoundingRectangle(huone, id, 10, 1)); } catch (x2) {} if (!r) return true;
      const q = P(x + dx * s, y + dy * s, rata.z + lentoZ(1, rata.hz, rata.hd, s)); return !q || (q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h); };
    const huoneRuutu = (tx, ty) => { try { if (typeof hm.validPosition !== 'function') return lattiaa(tx, ty); return tx >= 0 && ty >= 0 && tx < hm.width && ty < hm.height && hm.validPosition(tx, ty); } catch (x2) { return false; } };
    let px = Math.round(x), py = Math.round(y), ex = px, ey = py, ulkona = !huoneRuutu(px, py);
    for (let s = 0.05; s <= L; s += 0.05) {
      const tx = Math.round(x + dx * s), ty = Math.round(y + dy * s); if (tx === ex && ty === ey) continue; ex = tx; ey = ty;
      if (!huoneRuutu(tx, ty)) { if (!ulkona && k.seinat && (tx < px || ty < py)) return Math.max(0, s - 0.05); ulkona = true; continue; }
      ulkona = false; px = tx; py = ty; if (k.ruudut.has(tx + ',' + ty) && !(rata && rata.lapiAita && !k.vahvat.has(tx + ',' + ty))) { if (!rata) return s; const kk = tx + ',' + ty; for (let s2 = s; s2 <= L && Math.round(x + dx * s2) === tx && Math.round(y + dy * s2) === ty; s2 += 0.05) if (kuvassa(s2, kk)) return s2; }
    }
    return Infinity;
  };
  const peittoLaatikot = (f, bx, by) => {   // shooter :1006
    const k = esteKartta(), syv = bx + by, out = []; if (!f.laatikko) return out;
    for (const q of k.peittajat) {
      if (q.x1 + q.y1 <= syv + 0.25 || bx < q.x0 - 4 || bx > q.x1 + 4 || by < q.y0 - 4 || by > q.y1 + 4) continue;
      try { if (lapiAmmuttava(e.getRoomObject(huone, q.id, 10))) continue; } catch (x) {}   // kp 19:29 ammus katoaa lampun kohdalla: suorakaide on paljon tolppaa leveämpi
      let r = null; try { r = f.laatikko(e.getRoomObjectBoundingRectangle(huone, q.id, 10, 1)); } catch (x) {}
      if (r) out.push(r);
    }
    return out;
  };
  const kitPeitto = (f, bx, by) => { const k = esteKartta(), syv = bx + by, out = []; if (!f.laatikko) return out;
    for (const q of k.kitPeittajat) { if (q.x1 + q.y1 <= syv + 0.25 || bx < q.x0 - 4 || bx > q.x1 + 4 || by < q.y0 - 4 || by > q.y1 + 4) continue; let r = null; try { r = f.laatikko(e.getRoomObjectBoundingRectangle(huone, q.id, 10, 1)); } catch (x) {} if (r) out.push(r); }
    return out; };
  const peitossa = (f, bx, by, a) => peittoLaatikot(f, bx, by).some(r => a.x >= r.x && a.x <= r.x + r.w && a.y >= r.y && a.y <= r.y + r.h);   // shooter :1015
  const nakyy = (x, y, tx, ty) => { const m = Math.hypot(tx - x, ty - y); if (m < 0.6) return true; try { return esteMatka(x, y, (tx - x) / m, (ty - y) / m, m) >= m - 0.5; } catch (x2) { return true; } };   // shooter :904
  // Elävät, piirretyt zombit kohteina (tavalliset; muuttuneita ei 811:ssä synny)
  const kohteet = () => {
    const out = [];
    for (const z of SAILO.zombit || []) {
      if (!z || z.muuttunut || z.kuoli >= 0 || piilossa(z)) continue;
      const q = piirtoPaikat.get(z.n), ok = q && q.sn === z.synty;
      out.push({ z, x: ok ? q.x : z.x, y: ok ? q.y : z.y });
    }
    return out;
  };
  // Oma osuma zombiin: ennuste (välähdys / piilotus jos tappava), jonoon tiki():lle. Auktoriteetti päättää HP:n.
  const osuma = (k, A, w, c, d, kerroin) => {
    const z = k.z, avain = z.n + ':' + z.synty, dmg = Math.round(vahinkoOf(A, c, d) * (kerroin == null ? 1 : kerroin) * 10) / 10; if (!(dmg > 0)) return;
    // kp 2.11. 01:15 'jos niitä hyökkää niin kyl ne sit saa reagoida normaalisti'
    z.osunutId = omaId(); z.hammennysAsti = 0; z.hammennysKesto = 0; z.hammennysKohdeId = null;
    tilasto.osui++;
    const nyt = Date.now(), e0 = AM.hpEnn.get(avain), pohja = e0 && nyt < e0.asti ? e0.hp : (AM.zhp.has(avain) ? AM.zhp.get(avain) : zHpMax());
    const hpE = Math.max(0, pohja - dmg), tappava = hpE <= 0;
    AM.hpEnn.set(avain, { hp: hpE, asti: nyt + 900 });
    valahdys.set(z.n, nyt + 120);
    if (tappava) {
      piilotetut.set(z.n, { sn: z.synty, asti: nyt + 2500 });
      AM.nahdyt.add(avain); ruumis(z.n, z.synty, Math.round(k.x), Math.round(k.y));
      if (!auktoriteetti()) ilmoitaTappo(omaTapot() + 1);   // ennuste; auktoriteetti ilmoittaa hyväksyessään
    }
    if (A && A.nollaaKontakti) AM.jono.push({ nollaa: true, id: omaId(), saapui: nyt, zn: z.n });
    AM.jono.push({ id: omaId(), oma: true, zn: z.n, sn: z.synty, d: dmg, x: Math.round(k.x), y: Math.round(k.y), saapui: nyt, w, tappava });
  };

  // ---- laukaus (shooter :1042 ammu, valikoiden). Testit kutsuvat suoraan: tila.ammunta.ammuSuuntaan(dx, dy, c)
  const jaljet = [], luodit = [];
  let viimeLaukaus = 0, veto = null, autoT = null, wasdSuunta = [0, 0];
  const autoPois = () => { if (autoT) { clearInterval(autoT); autoT = null; } };
  const ammuSuuntaan = (dx, dy, cIn) => {
    const nyt = Date.now(), w = (ASETUS.ase && ASETUS.ase.valittu) || 'luoti', A = aseNyt();
    if (nyt - viimeLaukaus < Math.max(0, Number(A.cd) || 400)) return { syy: 'cooldown' };
    if (kuolemaLukossa(nyt)) return { syy: 'makaa' };   // kuolemamakuun aikana ei ammuta
    if (!vuoroSallii()) return { syy: 'ei vuoroa' };      // 811 vuoro: vain vuoron pelaaja ampuu
    const minä = omaPaikka(); if (!minä || !(Math.hypot(dx, dy) > 0)) return { syy: 'ei paikkaa' };
    const l = Math.hypot(dx, dy); dx /= l; dy /= l;
    // shooter 0.9.1: WASD-kävelyn aikana yli 120° kävelysuunnasta = ei laukausta (ei jännittäessä / latausaseella)
    // kp 19:20 "ei voi ampuu taakseppäin, sallitaan se": shooterin 0.9.1 rajoitus pois
    viimeLaukaus = nyt; tilasto.ammuttu++;
    const c = (A.lataus || A.lapi) ? (cIn != null ? Math.max(0, Math.min(1, +cIn)) : 0) : undefined;
    aaniLaukaus(A, minä);
    const x = Math.round(minä.x), y = Math.round(minä.y);
    if (A.m === 'p') {   // projektiili (jousi, pistooli): lentää, osuma lasketaan radalta luotiTickissä (shooter :1745)
      const LL = A.latausLento && c != null ? A.latausLento[0] + (A.latausLento[1] - A.latausLento[0]) * c : (A.lento || 12);
      const este = esteMatka(minä.x, minä.y, dx, dy, 40, { z: minä.z, lapiAita: !!(ASETUS.osittainLapi && Math.random() < ASETUS.osittainLapi.osuus) });
      luodit.push({ x: minä.x, y: minä.y, z: minä.z, dx, dy, t0: nyt, w, c, LL, este, pm: null });   // shooter :1054 (rata: kuva-alueen sisällä)
      try { SYNK.lahetaLaukaus(['p', w, Math.round(minä.x * 100) / 100, Math.round(minä.y * 100) / 100, minä.z, Math.round(dx * 1000) / 1000, Math.round(dy * 1000) / 1000, c, Math.round(LL * 100) / 100, Math.round(este * 100) / 100]); } catch (x) {}
      return { lensi: w, c };
    }
    // hitscan (miekka): normaalisti ensimmäinen kohde kantamalla; täysi lataus = pyörähdys, kaikki säteellä lapi[0] (shooter :1049-1062)
    const lapi = lapiLyonti(A, c), KA = lapi ? A.lapi[0] : (A.kantama || 12);
    let osumat = [];
    for (const k of kohteet()) { const m = sateella(x, y, dx, dy, k.x, k.y, KA, lapi ? PYORAHDYS : OSUMA_SADE); if (m != null && nakyy(x, y, k.x, k.y)) osumat.push(Object.assign({ m }, k)); }
    osumat.sort((a, b) => a.m - b.m);
    if (!lapi) osumat = osumat.slice(0, 1);
    const jPituus = lapi ? KA : osumat[0] ? osumat[0].m : KA;
    jaljet.push({ x: minä.x, y: minä.y, z: minä.z, dx, dy, pituus: jPituus, t0: nyt, vari: A.vari, lapi, w, i: minä.i });
    try { SYNK.lahetaLaukaus(['h', w, Math.round(minä.x * 100) / 100, Math.round(minä.y * 100) / 100, minä.z, Math.round(dx * 1000) / 1000, Math.round(dy * 1000) / 1000, c, lapi ? 1 : 0, Math.round(jPituus * 100) / 100]); } catch (x) {}
    while (jaljet.length > 20) jaljet.shift();
    const lapiKerroin = (k) => {   // shooter :923 varjossa: linjalla lähempänä toinen kohde -> lapiLapi %
      const p = A.lapiLapi != null ? +A.lapiLapi : 100; if (p >= 100) return 1;
      const tx = k.x - x, ty = k.y - y, m = Math.hypot(tx, ty); if (m < 0.6) return 1;
      for (const o of osumat) { if (o === k) continue; const ox = o.x - x, oy = o.y - y, s = (ox * tx + oy * ty) / (m * m); if (s <= 0 || s >= 1) continue;
        if (Math.hypot(ox - tx * s, oy - ty * s) < 0.5 && Math.hypot(ox, oy) < m - 0.3) return Math.max(0, p) / 100; }
      return 1;
    };
    osumat.forEach((k, ix) => osuma(k, A, w, c, undefined, lapi ? lapiKerroin(k) : (ix ? TAKA_KERROIN : 1)));
    return { osui: osumat.map(k => k.z.n), lapi };
  };
  const luotiTick = (nyt) => {
    for (let i = luodit.length - 1; i >= 0; i--) {
      const b = luodit[i], A = aseOf(b.w), matka = (nyt - b.t0) / 1000 * (A.nopeus || 8);
      const m0 = b.pm == null ? 0.5 : b.pm; b.pm = matka; const m1 = Math.min(matka, b.LL, b.este);
      let paras = null;
      for (const k of kohteet()) { const m = sateella(b.x, b.y, b.dx, b.dy, k.x, k.y, m1, OSUMA_SADE); if (m != null && (m < PISTE_SADE || (matka > 0.5 && m >= m0 - OSUMA_SADE && m > 0.5)) && (!paras || m < paras.m)) paras = Object.assign({ m }, k); }
      if (paras) { luodit.splice(i, 1); if (!b.piirtoVain) osuma(paras, A, b.w, b.c, paras.m, 1); continue; }
      if (matka > b.LL || matka > b.este) luodit.splice(i, 1);
    }
  };
  const ammu = (px, py, c) => { const minä = omaPaikka(); const hv = hiirenVektori(px, py, minä); return hv ? ammuSuuntaan(hv.dx, hv.dy, c) : { syy: 'ei suuntaa' }; };

  // ---- jäljet ja lentävät ammukset omalla kanvaksella, huoneen päällä, ei hiirtä
  const jkanvas = (typeof document !== 'undefined' && document.createElement) ? document.createElement('canvas') : null;
  const jctx = jkanvas && jkanvas.getContext ? jkanvas.getContext('2d') : null;
  try { if (document.querySelectorAll) for (const v of document.querySelectorAll('canvas[data-zombit-ammunta]')) v.remove(); } catch (x) {}
  if (jkanvas) { if (jkanvas.setAttribute) jkanvas.setAttribute('data-zombit-ammunta', String(huone)); if (jkanvas.style) jkanvas.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2'; }
  // ---- zombien HP-palkit (vaihe 1c, kp 17:00 "health bar puuttuu zombeilta"): L4K zombiPiirto (shooter :1683-1688) sellaisenaan:
  //   vain vahingoittuneelle (hp < max tai oma ennuste voimassa; ennusteesta pienempi kuten L4K hpEnn), 30 px, tausta #000a 32x6,
  //   vihreä #8bd24a 4 px, korkeus z + 2.7. HP = auktoriteetin AM.zhp (seuraajalla johtajan snapshotista 'zh') -> näkyy kaikilla, myös katsojilla.
  const hpPalkit = (nyt) => {
    const out = [], max = zHpMax();
    for (const z of SAILO.zombit || []) {
      if (!z || z.muuttunut || z.kuoli >= 0 || piilossa(z)) continue;
      const avain = z.n + ':' + z.synty, e0 = AM.hpEnn.get(avain), hp = AM.zhp.has(avain) ? AM.zhp.get(avain) : max;
      const hh = e0 && nyt < e0.asti ? Math.min(hp, e0.hp) : hp; if (!(hh < max)) continue;
      const q = piirtoPaikat.get(z.n), ok = q && q.sn === z.synty;
      out.push({ n: z.n, x: ok ? q.x : z.x, y: ok ? q.y : z.y, z: ok ? (Number(q.z) || 0) : 0, os: Math.max(0, Math.min(1, hh / max)) });
    }
    return out;
  };
  function nuoli(a, b, karki) {   // shooter :1770-1781 sellaisenaan
    const ctx = jctx, kulma = Math.atan2(a.y - b.y, a.x - b.x), L = 22, K = 7, c = Math.cos(kulma), s = Math.sin(kulma);
    const hx = a.x - c * L, hy = a.y - s * L;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(a.x, a.y); ctx.stroke();
    ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(a.x, a.y); ctx.stroke();
    ctx.fillStyle = karki; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(a.x + c * 3, a.y + s * 3);
    ctx.lineTo(a.x - Math.cos(kulma - 0.5) * K, a.y - Math.sin(kulma - 0.5) * K); ctx.lineTo(a.x - Math.cos(kulma + 0.5) * K, a.y - Math.sin(kulma + 0.5) * K); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#eee'; ctx.lineWidth = 2;
    for (const sivu of [-0.6, 0.6]) { ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - Math.cos(kulma + sivu) * 6, hy - Math.sin(kulma + sivu) * 6); ctx.stroke(); }
  }
  // shooter :1805-1822 pyörähdys: kaari kiertää 360° PYOR_MS:ssa, perässä häipyvä vana, lopuksi rengas häipyy; hahmo pyörii 8 suunnan läpi paikallisesti.
  const PYOR_MS = 360, PYOR_KUVA = 2;
  function pyorahdysPiirto(j, nyt, p) {
    const ctx = jctx, ika = nyt - j.t0, vari = j.vari || '#e8eef7', k0 = Math.atan2(j.dy, j.dx); if (ika > PYOR_MS + 350) return;
    const o = j.i != null ? (() => { try { return e.getRoomObject(huone, j.i, 100); } catch (x) { return null; } })() : null;
    if (o) { try { const d = o.getDirection(); if (j.suunta0 == null) { j.suunta0 = d.x; if (o.model && o.model.getValue) j.paa0 = o.model.getValue('head_direction'); }
      if (ika < PYOR_MS) { const uusi = (Math.round(j.suunta0 / 45) * 45 + 45 * Math.floor(ika / (PYOR_MS / 8))) % 360;
        if (d.x !== uusi) { o.setDirection(new d.constructor(uusi, d.y, d.z)); if (o.model && o.model.setValue) o.model.setValue('head_direction', uusi); if (j.i !== omaIndeksi() && o.visualization && typeof o.visualization._timeIncrease === 'number') o.visualization._timeIncrease = 0; } }
      else if (!j.palautettu) { j.palautettu = true; const pal = j.suunta0, paa = j.paa0 != null && j.paa0 !== '' ? j.paa0 : pal; o.setDirection(new d.constructor(pal, d.y, d.z)); if (o.model && o.model.setValue) o.model.setValue('head_direction', paa); if (j.i !== omaIndeksi() && o.visualization && typeof o.visualization._timeIncrease === 'number') o.visualization._timeIncrease = 0; } } catch (x) {} }
    let L = null; if (o) { try { L = o.getLocation(); } catch (x) {} }   // kp 1.11. 19:57: rengas seuraa pelaajaa eikä jää lyöntipaikkaan
    const kx = L ? L.x : j.x, ky = L ? L.y : j.y, kz = L ? L.z : j.z;
    const RK = PYOR_KUVA, piste = k => p(kx + RK * Math.cos(k), ky + RK * Math.sin(k), kz + 0.8);
    const kaari = (a0, a1, n) => { ctx.beginPath(); for (let i = 0; i <= n; i++) { const q = piste(a0 + (a1 - a0) * i / n); if (q) i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); } ctx.stroke(); };
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = vari; ctx.shadowColor = vari;
    if (ika < PYOR_MS) {
      const kulku = k0 + 2 * Math.PI * (ika / PYOR_MS);
      for (const [pit, lev, alfa] of [[Math.PI * 0.9, 2, 0.25], [Math.PI * 0.55, 3, 0.5], [Math.PI * 0.25, 4, 0.95]]) { ctx.globalAlpha = alfa; ctx.lineWidth = lev; ctx.shadowBlur = 6; kaari(kulku - pit, kulku, 40); }
    } else { ctx.globalAlpha = Math.max(0, 0.6 * (1 - (ika - PYOR_MS) / 350)); ctx.lineWidth = 2; ctx.shadowBlur = 4; kaari(k0, k0 + 2 * Math.PI, 72); }
    ctx.restore();
  }
  // ---- kohde 2 (kp 18:07 "omalle pelaajalle tosiaa health bar"): oman pelaajan HP-palkki hahmon yläpuolelle, shooter-1.15.2 `palkki` :1862-1866 sellaisenaan
  //   (z+2.9, leveys 40, tausta #000a 42x7, väri >0.5 #3ddc5a / >0.25 #f5c542 / muuten #e5484d, arvo <= 0 -> 💀; osuus = HP / max kuten shooter 1.12.0). HP = AM.hp.
  //   Piirretään kun oma pelaaja on pelissä (vuoroSallii); shooter piirtää omankin palkin aina (:1909). Huom: kiinnijaanti 'kontakti' -tilassa AM.hp ei muutu (täynnä).
  const safeHouseHpPalkki = () => {
    if (!ASETUS.safeHouse || (VA() && !VT.vu)) return null;   // kp 19:50: vain pelin aikana
    const S = safeHouseTila(); if (!S || !(S.max > 0)) return null;
    const r = (ASETUS.safeHouse.ruudut && ASETUS.safeHouse.ruudut[0]) || [15, 11];
    return { x: r[0], y: r[1], z: 7, hp: Math.max(0, S.hp), max: S.max, os: Math.min(1, Math.max(0, S.hp) / S.max) };
  };
  // kp 31.10. "portille health bar": kunkin portin (ASETUS.aidat.palat) HP-palkki portin yläpuolelle; sama tyyli kuin omaP / shP (40 px, 42x7 tausta, väri >0.5/>0.25).
  //   HP aitaTila().palat[i].hp (seuraajilla snap.ai); ei palkkia tuhoutuneelle palalle eikä vuoropelin ulkopuolella (VA() ilman VT.vu). 684: ASETUS.aidat null -> [].
  const gateZ = new Map();   // palan id -> { t, z }: ruudun korkeus object-haulla korkeintaan 2 s välein
  // sama ehto kuin kohtiAitaa: portti on tiellä niin kauan kuin jollain zombilla ei ole reittiä safe houselle (d < 0). Kenttä välimuistiin tuhojen määrän ja ruudukon mukaan (kutsutaan joka ruudulla).
  let tieMuisti = null;
  const porttiYhaTiella = AT => { const SH = ASETUS.safeHouse; if (!ruudukko || !SH || !Array.isArray(SH.ruudut)) return true;
    if (!tieMuisti || tieMuisti.n !== AT.tuhoutuneetIds.size || tieMuisti.r !== ruudukko) tieMuisti = { n: AT.tuhoutuneetIds.size, r: ruudukko, d: bfsKentta(ruudukko.W, ruudukko.H, ruudukko.ok, SH.ruudut.filter(r => Array.isArray(r)).map(r => ({ x: r[0], y: r[1] }))).d };
    const { W } = ruudukko, zt = SAILO.zombit || []; if (!zt.length) return true;
    return zt.some(z => z && tieMuisti.d[Math.round(z.y) * W + Math.round(z.x)] < 0); };
  const gateHpPalkit = () => {
    const out = []; if (!ASETUS.aidat || (VA() && !VT.vu)) return out;
    const AT = aitaTila(); if (AT && AT.tuhoutuneetIds && AT.tuhoutuneetIds.size > 0 && !porttiYhaTiella(AT)) return [];   // kp 19:45 'kun yksi on tuhottu, muille ei palkkia', tarkennus 31.10. 23:48: yksi tuho ei aina avaa reittiä, joten palkit piiloon vasta kun reitti on auki
    if (!AT) return out; const nyt = Date.now();
    for (const pa of AT.palat || []) {
      if (!(pa.hp > 0) || (AT.tuhoutuneetIds && AT.tuhoutuneetIds.has(pa.id))) continue;
      let c = gateZ.get(pa.id); if (!c || nyt - c.t > 2000) { let z = c ? c.z : 0; try { z = Number(e.getRoomObject(huone, pa.id, 10).getLocation().z) || 0; } catch (x) {} c = { t: nyt, z }; gateZ.set(pa.id, c); }
      out.push({ x: pa.x + 0.5, y: pa.y + 0.5, z: c.z + 2.4, os: Math.min(1, Math.max(0, pa.hp) / (pa.max || ASETUS.aidat.hp || 1)) });
    }
    return out;
  };
  const omaHpPalkki = () => { if (!vuoroSallii()) return null; const m = omaPaikka(); return m ? { x: m.x, y: m.y, z: m.z, hp: AM.hp } : null; };
  // kp 21:07 "en näe kans jerbanin healttia · se pitäs näkyy muille pelaajille": vuoron pelaajan HP (AM.hp on hänen OMALLA clientillään, purema vaatii pid === omaId())
  //   lähtee muille hp: [hp, vuoronro] -viestissä (SYNK.lahetaHp, vain muuttuessa) ja piirretään muilla saman palkkina kuin omaP. Vuoronro suojaa vanhentuneelta arvolta:
  //   palkki näkyy vain jos viestin nro = VT.vu.nro ja id = VT.vu.id (viesti voi saapua ennen vuoron snapshotia tai sen jälkeen). Vuoron päättyessä muisti tyhjenee. 684: ei vuoroa/hp-tilaa -> ei lähetystä eikä palkkia.
  if (!(AM.muHp instanceof Map)) AM.muHp = new Map();
  let hpLahetetty = '';
  const otViesti = () => { const id = omaId(), vu = AM.vuoro && AM.vuoro.vu; if (!ASETUS.vuoro || !vu || vu.id !== id) return null; const p = AM.pisteet[id]; return p ? [p.tapot | 0, p.run | 0] : null; };
  const otSaapui = (id, a) => { if (!Array.isArray(a) || !auktoriteetti() || !(AM.vuoro && AM.vuoro.vu && AM.vuoro.vu.id === id)) return;
    const t = Math.max(0, a[0] | 0), r = a[1] | 0, p = piste(id); if (r < p.run || (r === p.run && t <= p.tapot)) return;
    p.run = r; p.tapot = t; if (t >= raja()) p.lapi = 1; lokiin({ otKorjaus: id, tapot: t, run: r }); };
  const hpSaapui = (id, a) => {
    if (id === omaId() || !Array.isArray(a)) return;
    const hp = Number(a[0]), nro = Number(a[1]); if (!isFinite(hp) || !isFinite(nro)) return;
    AM.muHp.set(id, { hp: Math.min(hpMax(), Math.max(0, hp)), nro, t: Date.now() });
    while (AM.muHp.size > 8) AM.muHp.delete(AM.muHp.keys().next().value);
  };
  const hpLahetaTick = () => {
    const vu = VT.vu;
    if (!hpTila() || !VA() || !vu || vu.id !== omaId() || vu.vaihe !== 1) { hpLahetetty = ''; return; }
    const avain = Math.round(AM.hp) + ':' + vu.nro;
    if (avain === hpLahetetty) return;
    hpLahetetty = avain;
    try { SYNK.lahetaHp([Math.round(AM.hp), vu.nro]); } catch (x) {}
  };
  const muHpPalkki = () => {
    const vu = VT.vu;
    if (!hpTila() || !VA() || !vu || vu.vaihe !== 1 || vu.id === omaId() || vu.i == null) { if (AM.muHp.size && (!vu || vu.vaihe !== 1)) AM.muHp.clear(); return null; }
    for (const [id, r] of [...AM.muHp]) if (r.nro < vu.nro) AM.muHp.delete(id);
    const r = AM.muHp.get(vu.id); if (!r || r.nro !== vu.nro) return null;
    let L = null; try { const o = e.getRoomObject(huone, vu.i, 100); L = o && o.getLocation(); } catch (x) {}
    return L ? { x: Number(L.x), y: Number(L.y), z: Number(L.z) || 0, hp: r.hp } : null;
  };
  const piirraJaljet = (nyt) => {
    const kesto = Math.max(50, Number(ASETUS.ase.jalkiMs) || 450);
    while (jaljet.length && nyt - jaljet[0].t0 > (jaljet[0].lapi ? 750 : kesto)) jaljet.shift();
    if (!jkanvas || !jctx || !document.body) return;
    const W = window.innerWidth || 0, H = window.innerHeight || 0;
    const palkit = hpPalkit(nyt), omaP = omaHpPalkki() || muHpPalkki(), shP = safeHouseHpPalkki(), gP = gateHpPalkit(), kitL = kitPiirrettavat();
    if (!jaljet.length && !luodit.length && !palkit.length && !veto && !omaP && !shP && !gP.length && !kitL.length) { if (jkanvas.width) jctx.clearRect(0, 0, jkanvas.width, jkanvas.height); return; }
    if (jkanvas.parentNode !== document.body) document.body.appendChild(jkanvas);
    if (jkanvas.width !== W || jkanvas.height !== H) { jkanvas.width = W; jkanvas.height = H; jkanvas.style.width = W + 'px'; jkanvas.style.height = H + 'px'; }
    jctx.clearRect(0, 0, W, H);
    const p = kamera(); if (!p) return;
    piirraKitit(p, nyt, W, H, kitL);   // ensiapukitit lattialle ensin: luodit, palkit ym. piirtyvät niiden päälle
    for (const j of jaljet) {   // miekka: shooter :1853-1858 sellaisenaan
      if (j.lapi) { pyorahdysPiirto(j, nyt, p); continue; }
      const ika = nyt - j.t0; if (ika > 300) continue; const k0 = Math.atan2(j.dy, j.dx); jctx.save(); jctx.globalAlpha = 1 - ika / 300; jctx.strokeStyle = j.vari || '#e8eef7'; jctx.lineWidth = 4; jctx.lineCap = 'round'; jctx.beginPath();
      for (let i = 0; i <= 12; i++) { const k = k0 - Math.PI / 3 + i * Math.PI / 18, q = p(j.x + 1.2 * Math.cos(k), j.y + 1.2 * Math.sin(k), j.z + 0.8); if (q) i ? jctx.lineTo(q.x, q.y) : jctx.moveTo(q.x, q.y); }
      jctx.stroke(); jctx.restore();
    }
    for (const b of luodit) {   // shooter :1842-1851: lentävä luoti = hehkuva viiru + kärki, jousi = nuoli
      const A = aseOf(b.w), matka = Math.min((nyt - b.t0) / 1000 * (A.nopeus || 8), b.LL, b.este), bx = b.x + b.dx * matka, by = b.y + b.dy * matka;
      if (A.tyyli === 'luoti') {
        const v = Math.min(0.7, matka), a = p(bx, by, b.z + 1), t = p(bx - b.dx * v, by - b.dy * v, b.z + 1); if (!a || !t || peitossa(p, bx, by, a)) continue;   // shooter :1845 peitossa: ei piirretä esteen takana
        jctx.lineCap = 'round'; jctx.strokeStyle = 'rgba(255,200,80,.5)'; jctx.lineWidth = 5; jctx.beginPath(); jctx.moveTo(t.x, t.y); jctx.lineTo(a.x, a.y); jctx.stroke();
        jctx.strokeStyle = '#fff6d0'; jctx.lineWidth = 2; jctx.beginPath(); jctx.moveTo((t.x + a.x) / 2, (t.y + a.y) / 2); jctx.lineTo(a.x, a.y); jctx.stroke();
        jctx.fillStyle = '#fff'; jctx.beginPath(); jctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2); jctx.fill(); continue;
      }
      const a = p(bx, by, b.z + 1), t = p(bx - b.dx * 0.3, by - b.dy * 0.3, b.z + 1); if (a && t && !peitossa(p, bx, by, a)) nuoli(a, t, A.vari);   // shooter :1850
    }
    if (veto) {   // shooter :1867-1868 latauspalkki
      const A = aseNyt(), m = omaPaikka(), sc = m && (A.lataus || A.lapi) && p(m.x, m.y, m.z + 3.3);
      if (sc) { const q = Math.min(1, (nyt - veto.t0) / latausMs(A)), w = 40; jctx.fillStyle = '#000a'; jctx.fillRect(sc.x - w / 2 - 1, sc.y - 1, w + 2, 6); jctx.fillStyle = q >= 1 ? '#ffd23f' : '#9ecbff'; jctx.fillRect(sc.x - w / 2, sc.y, w * q, 4); }
    }
    for (const b of palkit) {   // L4K :1685-1687
      const sc = p(b.x, b.y, b.z + 2.7); if (!sc) continue; const w = 30;
      jctx.fillStyle = '#000a'; jctx.fillRect(sc.x - w / 2 - 1, sc.y - 1, w + 2, 6); jctx.fillStyle = '#8bd24a'; jctx.fillRect(sc.x - w / 2, sc.y, w * b.os, 4);
    }
    if (omaP) {   // shooter :1862-1866 palkki(omaNimi(), hp)
      const sc = p(omaP.x, omaP.y, omaP.z + 2.9);
      if (sc) { const w = 40; jctx.fillStyle = '#000a'; jctx.fillRect(sc.x - w / 2 - 1, sc.y - 1, w + 2, 7);
        const os = Math.min(1, Math.max(0, omaP.hp) / hpMax());
        jctx.fillStyle = os > 0.5 ? '#3ddc5a' : os > 0.25 ? '#f5c542' : '#e5484d'; jctx.fillRect(sc.x - w / 2, sc.y, w * os, 5);
        if (omaP.hp <= 0) { jctx.font = '16px sans-serif'; jctx.fillText('💀', sc.x - 8, sc.y - 4); } }
    }
    if (shP) {   // Safe House HP-palkki: rakennuksen yläpuolella (x 15, y 11, z 7) tai vuorolaatikon alla (kp: "ei näy mistään safe house health")
      let sc = p(shP.x, shP.y, shP.z + 1.5); if (sc) sc = { x: sc.x, y: sc.y + 40 };   // kp 20:38 "vähän alemmas"
      if (!sc && vEl && vEl.getBoundingClientRect) {
        const vr = vEl.getBoundingClientRect();
        if (vr && vr.width > 0) sc = { x: vr.left + vr.width / 2, y: vr.bottom + 12 };
      }
      if (sc) {
        const w = 120;   // kp 19:50 leveämpi
        jctx.fillStyle = '#000a'; jctx.fillRect(sc.x - w / 2 - 1, sc.y - 1, w + 2, 7);
        const os = shP.os;
        jctx.fillStyle = os > 0.5 ? '#3ddc5a' : os > 0.25 ? '#f5c542' : '#e5484d'; jctx.fillRect(sc.x - w / 2, sc.y, w * os, 5);
        if (shP.hp <= 0) { jctx.font = '16px sans-serif'; jctx.fillText('💀', sc.x - 8, sc.y - 4); }
      }
    }
    for (const g of gP) {   // portit
      const sc = p(g.x, g.y, g.z); if (!sc) continue; const w = 40;
      jctx.fillStyle = '#000a'; jctx.fillRect(sc.x - w / 2 - 1, sc.y - 1, w + 2, 7);
      jctx.fillStyle = g.os > 0.5 ? '#3ddc5a' : g.os > 0.25 ? '#f5c542' : '#e5484d'; jctx.fillRect(sc.x - w / 2, sc.y, w * g.os, 5);
    }
  };

  // ---- WASD (shooter :2037-2094, valikoiden): pidetyt näppäimet joukkona, suunta = summa (W+D vino), maali = oma ruutu + suunta,
  //   uusi maali kun pyöristetty ruutu vaihtuu tai suunta vaihtuu. Kävely clientin omalla sendWalkUpdatella (sama kuin lattiaklikkaus;
  //   kuolemamakuun kävelyesto pätee). Palvelimen raja 10 kävelyä / 2 s (shooter 1.10.0). Ruudun suuntainen tila (shooter 1.6.2 oletus).
  const WASD = { w: [-1, -1], a: [-1, 1], s: [1, 1], d: [1, -1], arrowup: [-1, -1], arrowleft: [-1, 1], arrowdown: [1, 1], arrowright: [1, -1] };
  const pidetyt = new Set(), kavelyAjat = [];
  let wasdMaali = null, chatTila = false;
  const MUISTI_ASE = 'zombit.' + huone + '.ase';
  let aseOn = true; try { aseOn = sessionStorage.getItem(MUISTI_ASE) !== '0'; } catch (x) {}
  // 811 vuoro (kp 16:25 "Ase pitää olla käytössä vaan pelaajalle"): WASD + hiiriammunta vain vuoron pelaajalle pelin aikana; muut kävelevät klikkaamalla.
  const aseAktiivinen = () => aseOn && vuoroSallii();
  const kuljettava = (x, y) => { try { const h = e.getFurnitureStackingHeightMap(huone); if (!h) return false; if (typeof h.validPosition === 'function' && !h.validPosition(x, y)) return false; return h.getTileHeight(x, y) < 60 && lattiaa(x, y); } catch (x2) { return false; } };
  // kp 31.10. 23:57 liike kuten shooterissa :476: palvelimen vahvistama ruutu (didMove ? target : x,y); ennen ensimmäistä 1640-tilaa piirretty paikka pyöristettynä
  const omaPalvelin = () => { const n = omaNimi(), p = n && (palvelin.get(n) || palvelin.get(n.toLowerCase())); if (p) return p; const o = omaPaikka(); return o ? { x: Math.round(o.x), y: Math.round(o.y), liikkuu: false, t: 0 } : null; };
  let kavelyUusinta = 0, maaliOdottaa = false;   // kp 31.10. 23:57 liike kuten shooterissa :2057, :2068
  const kavele = (x, y) => {
    const nyt = Date.now(); while (kavelyAjat.length && nyt - kavelyAjat[0] >= 2000) kavelyAjat.shift();
    if (kavelyAjat.length >= 10) {
      tilasto.kavelyKiintio++;
      if (!kavelyUusinta) kavelyUusinta = setTimeout(() => { kavelyUusinta = 0; wasdTick(); }, kavelyAjat[0] + 2000 - nyt + 1);   // kp 31.10. 23:57 liike kuten shooterissa :2060: uusinta kiintiön vapautuessa
      return false;
    }
    const h = e && e.objectEventHandler; if (!h || typeof h.sendWalkUpdate !== 'function') return false;
    kavelyAjat.push(nyt); tilasto.kavely++; maaliOdottaa = true;
    try { h.sendWalkUpdate(x, y); } catch (x2) { return false; }
    return true;
  };
  let wasdEste = false;   // shooter :2051 wasdEste (kävelyn este: seinää vasten seistessä katse vapaana)
  const wasdTick = () => {
    wasdEste = false;   // shooter :2079
    if (!aseAktiivinen() || chatTila || !pidetyt.size || kuolemaLukossa(Date.now())) { wasdMaali = null; maaliOdottaa = false; return; }
    const A = aseNyt(); if (veto && !(A.hidasKavely || A.lataus)) { wasdMaali = null; return; }   // shooter 1.7.6 / 1.10.17
    let dx = 0, dy = 0; for (const k of pidetyt) { dx += WASD[k][0]; dy += WASD[k][1]; }
    dx = Math.sign(dx); dy = Math.sign(dy); if (!dx && !dy) { wasdMaali = null; return; }
    const p = omaPalvelin(); if (!p) return;   // kp 31.10. 23:57 liike kuten shooterissa :2086: omaPalvelin, ei pyöristetty piirretty paikka
    koukutaTila(); wasdSuunta = [dx, dy];
    const tx = p.x + dx, ty = p.y + dy;
    if (ASETUS.tormays && (tila.zombit || []).some(z => z && z.kuoli < 0 && z.x === tx && z.y === ty)) { wasdEste = !p.liikkuu; wasdMaali = null; return; }   // kp 1.11. 16:35 'zombeihin törmää': WASD ei astu zombin ruutuun. Pois: tormays false
    if (!kuljettava(tx, ty)) { wasdEste = !p.liikkuu; wasdMaali = null; return; }   // kp 31.10. 23:57 liike kuten shooterissa :2089 (wasdEste = !p.liikkuu)
    const avain = tx + ',' + ty; if (avain === wasdMaali) return;
    if (kavele(tx, ty)) wasdMaali = avain;
  };
  const wasdAjastin = setInterval(() => { try { wasdTick(); } catch (x) {} }, 100);
  const omaTilaKuuntelija = n => { const o = omaNimi(); if (n === o || (n && o && n.toLowerCase() === o.toLowerCase())) { maaliOdottaa = false; if (pidetyt.size) wasdTick(); } };   // kp 31.10. 23:57 liike kuten shooterissa :2093: tick heti kun palvelin raportoi askeleen
  tilaKuuntelijat.add(omaTilaKuuntelija);
  // ---- kohde 7 (kp 18:22 "hahmo ei pyöri siis hiiren suuntaa" · "niinku og shooteris"): hahmo kääntyy hiiren suuntaan. shooter-1.15.2.user.js:
  //   hiirenKulma :2193 (8 suuntaa: round(atan2(dx,-dy)/45)*45), kääntösilmukka setInterval 30 ms :2194-2203, paikallinen käännös :2201-2202
  //   (o.setDirection(new d.constructor(k, d.y, d.z)); o.model.setValue('head_direction', k)). Ehdot sellaisenaan: ei kun WASD pidossa (paitsi seinää vasten, wasdEste),
  //   ei kuolleena (kavelyEstoAsti), uusi lähetys vain jos kulma vaihtuu tai hahmon oikea suunta eroaa (viimeKatse, 50 / 400 ms).
  //   EI KOPIOITU: lahetaPaketti(3301, ...) (katsepaketti palvelimelle; paketit kielletty, testi G1) -> käännös on vain tällä clientilla (shooter :1804: palvelimen seuraava tilaviesti korjaa),
  //   muut eivät näe suuntaa. wasdIrti (shooter :2194 350 ms) on shooterissa aina 0 (ei koskaan asetettu) -> jätetty pois.
  let viimeKatse = null, viimeKatseAika = 0;
  const hiirenKulma = () => { const h = hiirenVektori(null, null, omaPaikka()); return h ? ((Math.round(Math.atan2(h.dx, -h.dy) * 180 / Math.PI / 45) * 45) % 360 + 360) % 360 : null; };   // shooter :2193
  // kp 18:33 "lähetetään se omaa kanavaa pitkin": suunta muille SYNK-kanavalla (raakapaketti 3301 ei löydy kaikilta, istunnossa ei ole yhteyttä).
  const lahetaKatse = (minä, k) => { try { return SYNK.lahetaKatse(k); } catch (x) { return false; } };
  // kp 19:23: WASD-kävelyn aikana hahmo pitää katseensa hiiren suunnassa. Moottori asettaa suunnan joka askeleella -> oma näkymä: tasataan paikallisesti joka 30 ms tikillä (ei verkkoon),
  //   muille: lähetys kulman vaihtuessa ja virkistys 1000 ms välein (vastaanottaja pitää muistin 2500 ms, katseSaapui + katseKertaa).
  const katseKavellessa = (k) => {
    const nyt = Date.now(), minä = omaPaikka(); if (!minä || pyoriiNyt(minä.i, nyt)) return;
    let o = null, d = null; try { o = e.getRoomObject(huone, minä.i, 100); d = o && o.getDirection(); } catch (x) {} if (!o || !d) return;
    if (d.x !== k) { try { o.setDirection(new d.constructor(k, d.y, d.z)); o.model.setValue('head_direction', k); tilasto.katseKavellessa = (tilasto.katseKavellessa || 0) + 1; } catch (x) {} }
    if (k !== viimeKatse || nyt - viimeKatseAika >= 1000) { lahetaKatse(minä, k); viimeKatse = k; viimeKatseAika = nyt; }
  };
  const katseTick = () => {
    if (!aseAktiivinen() || kuolemaLukossa(Date.now())) return;   // shooter :2194 (ohjausOn, kuollut). `pidetyt`-ehto POISTETTU tarkoituksella (kp 19:23): shooter ei käännä WASD-kävelyn aikana, tämä kääntää.
    const k = hiirenKulma(); if (k == null) return;
    if (pidetyt.size && !wasdEste) return katseKavellessa(k);   // kp 19:23 "hahmon pitää kävellä takaperin jos ampuu taaksepäin": ei shooterissa (:2194 ohittaa), uusi
    if (Date.now() - viimeKatseAika < 50) return;
    const minä = omaPaikka(); if (!minä || pyoriiNyt(minä.i, Date.now())) return;
    let o = null, d = null; try { o = e.getRoomObject(huone, minä.i, 100); d = o && o.getDirection(); } catch (x) {} if (!o || !d) return;
    if (k === viimeKatse && (d.x == null || d.x === k || Date.now() - viimeKatseAika < 400)) return;   // shooter :2198 (minä.suunta = hahmon oikea suunta)
    lahetaKatse(minä, k);   // kp 18:32 "saa käyttää 3301 pakettia": muutkin näkevät suunnan (shooter :2200)
    try { o.setDirection(new d.constructor(k, d.y, d.z)); o.model.setValue('head_direction', k); viimeKatse = k; viimeKatseAika = Date.now(); tilasto.katse = (tilasto.katse || 0) + 1; } catch (x) {}   // shooter :2201-2202
  };
  const katseAjastin = setInterval(() => { try { katseTick(); katseKertaa(); } catch (x) {} }, 30);   // shooter :2203
  const onKentta = el => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  const chatPois = () => { chatTila = false; try { if (onKentta(document.activeElement)) document.activeElement.blur(); } catch (x) {} try { hudPaivita(); } catch (x) {} };
  // Vaihe 1c (kp 17:02 "nyt täs ei oo sitä vaihtoo chatin ja pelin välil" · "eli ei voi kirjottaa wasd kontrollien takii samalla"):
  //   L4K:n liike/chat-tila (shooter :2228-2291) sellaisenaan, vain vuoron pelaajalle (aseAktiivinen; katsojien näppäimiin ei kosketa):
  //   PELI (oletus): WASD liikkuu, 1-3 / Q vaihtaa asetta, MUUT tulostuvat näppäimet pysäytetään ennen clientiä (L4K 1.6.3: muuten client
  //   fokusoi chatin ja kirjain jää sinne) ja valitun chat-kentän kirjaimet estetään. CHAT: Enter fokusoi chat-kentän (.nitro-chat-input-container),
  //   Enter lähettää ja chat JÄÄ auki (L4K 1.13.0, fokus palautetaan 0/80/200 ms), Esc tai klikkaus chat-alueen ulkopuolelle palaa peliin,
  //   klikkaus chat-kenttään avaa chatin. Tila näkyy HUD:n sirussa (🎮 PELI / 💬 CHAT).
  const chatKentta = () => { try { return document.querySelector ? document.querySelector('.nitro-chat-input-container input, .nitro-chat-input-container textarea') : null; } catch (x) { return null; } };
  const chatAlueella = el => { try { return !!(el && el.closest && el.closest('.nitro-chat-input-container')); } catch (x) { return false; } };
  const ASEJARJ_N = () => ASEJARJ.filter(w => ASETUS.aseet && ASETUS.aseet[w]);
  const vaihdaAse = (suunta) => { const L = ASEJARJ_N(), i = L.indexOf(ASETUS.ase.valittu); const w = L[((i < 0 ? 0 : i) + suunta + L.length) % L.length]; if (w && valitseAse(w)) { try { ilmoita(aseOf(w).ikoni + ' ' + aseOf(w).nimi); } catch (x) {} } };   // L4K :822 (Q)
  const nappain = ev => {
    const k = String(ev.key || '').toLowerCase();
    if (ev.altKey && k === 'k' && VA()) { if (ev.preventDefault) ev.preventDefault(); kameraVaihda(); return; }   // L4K :2034 Alt+K
    if (!aseAktiivinen() || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if ((k === 'enter' || k === 'numpadenter') && !ev.isComposing) {
      if (!chatTila) { chatTila = true; const c = chatKentta(); if (c) { ev.preventDefault(); ev.stopImmediatePropagation(); try { c.focus(); } catch (x) {} } try { hudPaivita(); } catch (x) {} }
      else for (const ms of [0, 80, 200]) setTimeout(() => { if (!chatTila) return; const c = chatKentta(); if (c && document.activeElement !== c) try { c.focus(); } catch (x) {} }, ms);
      return;
    }
    if (k === 'escape') { if (chatTila) { if (ev.preventDefault) ev.preventDefault(); chatPois(); } return; }
    if (chatTila) return;
    const tulostuva = String(ev.key || '').length === 1;
    if (WASD[k]) { ev.preventDefault(); ev.stopImmediatePropagation(); if (!pidetyt.has(k)) { pidetyt.add(k); wasdTick(); } return; }
    if (tulostuva && ev.code !== 'Space') {
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (ev.repeat) return;
      if (k === '1' || k === '2' || k === '3') { const w = ASEJARJ_N()[+k - 1]; if (valitseAse(w)) { try { ilmoita(aseOf(w).ikoni + ' ' + aseOf(w).nimi); } catch (x) {} } }
      else if (k === 'q') vaihdaAse(1);
      return;
    }
    if (tulostuva && onKentta(ev.target)) ev.preventDefault();   // välilyönti valittuun kenttään ei kirjoita peli-tilassa
  };
  const nosto = ev => { const k = String(ev.key || '').toLowerCase(); if (pidetyt.delete(k)) { ev.preventDefault(); ev.stopImmediatePropagation(); if (!(pidetyt.size && maaliOdottaa)) wasdTick(); } };   // kp 31.10. 23:57 liike kuten shooterissa :2100: ei korvata odottavaa vinoa maalia suoralla
  // kp 31.10. 23:25 oikean klikkauksen menu (SurfaceWalkMenuView) sulkeutuu vain document-mousedownista, jota ampuminen ei päästä perille -> vasen klikkaus painaa sen Peruuta-riviä ja ampuu silti
  const suljeOikeaMenu = () => { try { for (const el of document.querySelectorAll('.nitro-context-menu .menu-item')) if ((el.textContent || '').trim() === 'Peruuta') { el.click(); return; } } catch (x) {} };
  const huoneeseen = ev => !!ev && ev.button === 0 && ev.target && ev.target.tagName === 'CANVAS' && !(ev.target.hasAttribute && ev.target.hasAttribute('data-zombit-ammunta'));
  // Hiiri (shooter :2133-2145, :2211): veto-ase (jousi, miekka) jännittyy painettaessa ja laukeaa irrotettaessa (c = lataus 0..1),
  //   auto-ase (pistooli) tulittaa cd:n tahtiin niin kauan kuin nappi on pohjassa, muut laukeavat painettaessa.
  const hiiri = ev => {
    if (!ev) return;
    if (ev.type === 'pointermove' || ev.type === 'mousemove') { hiiriX = ev.clientX; hiiriY = ev.clientY; return; }
    if ((ev.type === 'pointerdown' || ev.type === 'mousedown') && aseAktiivinen()) {   // L4K :2287-2291
      if (onKentta(ev.target)) { if (!chatTila) { chatTila = true; try { hudPaivita(); } catch (x) {} } return; }
      if (!chatAlueella(ev.target) && (chatTila || onKentta(document.activeElement))) chatPois();
    }
    if (ev.type === 'pointerup' || ev.type === 'mouseup') {
      if (veto && aseAktiivinen()) { const A = aseNyt(), c = Math.min(1, (Date.now() - veto.t0) / latausMs(A)); veto = null; ammu(ev.clientX, ev.clientY, c); wasdTick(); }
      autoPois();
    }
    if (!aseAktiivinen() || !huoneeseen(ev)) return;
    ev.preventDefault(); ev.stopImmediatePropagation();   // vasen klikkaus huoneeseen ampuu eikä kävele (shooter :2211)
    if (ev.type !== 'pointerdown') return;
    suljeOikeaMenu();
    if (chatTila) chatPois();
    hiiriX = ev.clientX; hiiriY = ev.clientY;
    const A = aseNyt();
    if (A.veto) { if (!veto && !kuolemaLukossa(Date.now())) veto = { t0: Date.now() }; return; }
    ammu(ev.clientX, ev.clientY);
    if (A.auto && !autoT) autoT = setInterval(() => { if (!aseAktiivinen() || !aseNyt().auto) return autoPois(); ammu(); }, 40);
  };
  // kp 20:40 "laita et scrollilla voi vaihtaa asetta": hiiren rulla vaihtaa asetta (vain huoneen ASEJARJ_N). Kopio shooter-1.15.2.user.js:2280-2286 (rullaHuoneessa + wheel-kuuntelija,
  //   capture + passive:false, 150 ms kuristus, deltaY > 0 = seuraava). Estää pelin oman zoomin VAIN kun ase on käytössä (aseAktiivinen = oma vuoro) eikä chat-tilassa.
  let rullaViime = 0;
  const rullaHuoneessa = el => { for (let d = 0; el && el !== document.body && d < 12; el = el.parentElement, d++) {
    if (/nitro-card|draggable-window/.test(String(el.className || ''))) return false;   // shooter :2281 (ikkunat vierittävät itse)
    let o = ''; try { o = getComputedStyle(el).overflowY; } catch (x) {}
    if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return false; } return true; };   // shooter :2282
  const rulla = ev => {
    if (!ev || !aseAktiivinen() || chatTila || !ev.deltaY || !rullaHuoneessa(ev.target)) return;   // shooter :2284
    if (ev.preventDefault) ev.preventDefault(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    const nyt = Date.now(); if (nyt - rullaViime < 150) return; rullaViime = nyt; vaihdaAse(ev.deltaY > 0 ? 1 : -1);   // shooter :2285
  };
  addEventListener('wheel', rulla, { capture: true, passive: false });
  const HIIRI_T = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'pointermove'];
  addEventListener('keydown', nappain, true); addEventListener('keyup', nosto, true);
  for (const t of HIIRI_T) addEventListener(t, hiiri, true);
  const blur = () => { pidetyt.clear(); wasdMaali = null; maaliOdottaa = false; if (kavelyUusinta) { clearTimeout(kavelyUusinta); kavelyUusinta = 0; } veto = null; autoPois(); };
  addEventListener('blur', blur);
  const asetaAse = (v) => { aseOn = !!v; try { sessionStorage.setItem(MUISTI_ASE, aseOn ? '1' : '0'); } catch (x) {} blur(); return aseOn; };

  // ---- kameralukko (vaihe 1c, kp 17:01 "eiks meil ollu robo shooteris kameran keskitys pelaajaa" · 17:02 "ku ei voi samaa aikaa drag ja ampuu"):
  //   shooter-1.15.2 :1994-2034 kameraLukitse + kameraKaari sellaisenaan: oman hahmon jalkapiste ruudun keskelle (opittu jalka->laatikon keskusero
  //   per huone+zoom), ajo moottorin _roomManager.update-kääreessä ennen piirtoa, clientin oma updateRoomCameras ohitetaan kun lukko on päällä.
  //   AKTIIVINEN vain kun tämä client on vuorossa (vu.id === oma, laskenta + peli), ja vapautuu itsestään kun vuoro päättyy.
  //   Omat liput (rm.__zombitKamera, e.__zombitKameraCam) ja globaalit (window.__zombitKameraFn/Akt), joten L4K:n oma kääre (__shooterKamera2) ei törmää.
  //   Alt+K vaihtaa (localStorage 'zombit.<huone>.kamera'). ASETUS.vuoro.kamera === false = pois. Chat-kerroksen siirto (kameralukko 1.7.0) jätetty pois kuten L4K:ssa.
  const KAMERA_MUISTI = 'zombit.' + huone + '.kamera';
  let kameraPaalla = true; try { kameraPaalla = localStorage.getItem(KAMERA_MUISTI) !== 'off'; } catch (x) {}
  // kp 1.11. 15:18 "saisko spectatoreille kameralukon pelaajaa · sama hotkey · on/off": katsojan oma kytkin, oletus pois
  const KATSOJA_MUISTI = 'zombit.' + huone + '.katsojaKamera';
  let katsojaKamera = false; try { katsojaKamera = localStorage.getItem(KATSOJA_MUISTI) === 'on'; } catch (x) {}
  const kameraOpittu = {};
  let kameraSuljettu = false;
  const kameraAktiivinen = () => { if (kameraSuljettu) return false; const V = VA(); if (!V || V.kamera === false) return false; const vu = VT.vu; if (!vu) return false; return vu.id === omaId() ? kameraPaalla : (katsojaKamera && vu.i >= 0); };
  const kameraLukitse = () => {
    if (!kameraAktiivinen()) return;
    try {
      const oma = VT.vu && VT.vu.id !== omaId() ? VT.vu.i : omaIndeksi(); if (oma == null || oma < 0) return;
      const kangas = e.getRoomInstanceRenderingCanvas(huone, 1); if (!kangas) return;
      const S = e.getRoomObjectScreenLocation(huone, oma, 100, 1); if (!S) return;
      const sk = kangas.scale || 1, cx = kangas.width / sk / 2, cy = kangas.height / sk / 2, avain = huone + ':' + sk;
      if (!kameraOpittu[avain]) { const b = e.getRoomObjectBoundingRectangle(huone, oma, 100, 1); if (b && b.width > 0) kameraOpittu[avain] = [S.x - (b.x + b.width / 2), S.y - (b.y + b.height / 2)]; }
      const k = kameraOpittu[avain]; if (!k) return;
      const dx = Math.round(cx + k[0] - S.x), dy = Math.round(cy + k[1] - S.y); if (!dx && !dy) return;
      const o = e.getRoomInstanceRenderingCanvasOffset(huone, 1); if (!o) return;
      o.x += dx; o.y += dy; e.setRoomInstanceRenderingCanvasOffset(huone, 1, o);
      tilasto.kamera = (tilasto.kamera || 0) + 1;
    } catch (x) {}
  };
  const kameraKaari = () => {
    const rm = e && e._roomManager; if (!rm || typeof rm.update !== 'function') return false;
    window.__zombitKameraFn = kameraLukitse; window.__zombitKameraAkt = kameraAktiivinen;   // kääre kutsuu aina uusinta asennusta (L4K 0.7.1)
    if (!rm.__zombitKamera) { const alkup = rm.update; rm.__zombitKamera = true; rm.update = function () { try { if (window.__zombitKameraFn) window.__zombitKameraFn(); } catch (x) {} return alkup.apply(this, arguments); }; }
    if (typeof e.updateRoomCameras === 'function' && !e.__zombitKameraCam) {
      const alkupCam = e.updateRoomCameras; e.__zombitKameraCam = true;
      e.updateRoomCameras = function () { if (window.__zombitKameraAkt && window.__zombitKameraAkt()) return; return alkupCam.apply(this, arguments); };
    }
    return true;
  };
  let kameraKaaritty = false;
  const kameraRuutu = () => { if (kameraSuljettu) return; requestAnimationFrame(kameraRuutu); if (!kameraKaaritty) kameraKaaritty = kameraKaari(); if (!kameraKaaritty) kameraLukitse(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(kameraRuutu);
  const kameraVaihda = () => { if (VT.vu && VT.vu.id !== omaId()) { katsojaKamera = !katsojaKamera; try { localStorage.setItem(KATSOJA_MUISTI, katsojaKamera ? 'on' : 'off'); } catch (x) {} try { ilmoita('Pelaajan seuranta ' + (katsojaKamera ? 'päällä' : 'pois') + ' (Alt+K)'); } catch (x) {} return; }
    kameraPaalla = !kameraPaalla; try { localStorage.setItem(KAMERA_MUISTI, kameraPaalla ? 'on' : 'off'); } catch (x) {} try { ilmoita('Kameralukko ' + (kameraPaalla ? 'päällä' : 'pois') + ' (Alt+K)'); } catch (x) {} lokiin({ kamera: kameraPaalla }); return kameraPaalla; };

  // ---- HUD (vaihe 1c, kp 17:01 "missä se ase selector on"): L4K 1.11.0 #kupla-shooter-hud (shooter :2360-2375 tyylit, :2526-2543 rakenne,
  //   :3168-3179 päivitys) valikoiden: alhaalla keskellä aseslotit 62x62 numeroineen (näppäin = numero), valittu korostettu sinisellä, klikkaus
  //   valitsee. HP-palkki vain kiinnijaanti 'hp' -tilassa (kontakti-tilassa ei HP:ta). K-siru = tämän runin tapot. L4K:n D-sirua ja tapposyötettä
  //   ei ole (yksi pelaaja, kuolema päättää vuoron). LISÄYS (ei L4K:n HUD:ssa, L4K näytti chat-tilan paneelin otsikossa :3167): tilasiru 🎮 PELI / 💬 CHAT.
  //   Näkyy vain vuoron pelaajalle pelin aikana (aseAktiivinen).
  let hudEl = null; const hudO = { slotit: {}, hp: null, hpI: null, hpT: null, k: null, tila: null, kamera: null };
  try { if (document.querySelectorAll) for (const v of document.querySelectorAll('[data-zombit-hud]')) v.remove(); } catch (x) {}
  const tyyli = (el, t) => { if (el && el.style) el.style.cssText = t; return el; };
  const PISTOOLI_SVG = '<svg width="44" height="38" viewBox="0 0 30 26" style="display:block;margin:1px auto"><path d="M2 5h24v3h2v3h-2v2H13l-1 2h-2l-2 8H2l3-11-3-1z" fill="#3b4048" stroke="#10141a" stroke-width="1"/><path d="M4 7h21" stroke="#8d96a3" stroke-width="1.5"/><path d="M10 15c1 3 4 3 5 0" fill="none" stroke="#10141a" stroke-width="1.5"/></svg>';   // kp 23:04 "lelupyssy": emoji piirtyy vesipyssynä
  const SLOT = 'width:62px;min-height:62px;border-radius:9px;background:#1b2c45;border:2px solid #0b1320;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;color:#dce6f2;padding:0;font:inherit;pointer-events:auto';
  const SLOT_ON = SLOT + ';border-color:#8fb6ff;background:linear-gradient(180deg,#3d7be0,#2a5db5);box-shadow:0 0 12px rgba(61,123,224,.7)';
  const SIRU = 'background:rgba(14,24,40,.94);border:2px solid #283f5d;border-radius:8px;padding:3px 9px;font-weight:bold;font-size:12px;text-align:center;min-width:44px';
  // kp 31.10. 22:17 "laitetaanko transparentiks · koskee vaa pelaajaa · 50% läpinäkyvyys": chat-kuplat puoliksi läpi vain vuorossa olevan omalla ruudulla. kp 22:20 "ei saa osuu chattii pelaajal": klikit menevät kuplien läpi.
  let kuplaTyyli = null;
  const kuplatLapi = (paalla) => { try {
    if (paalla && !kuplaTyyli && (document.head || document.body)) { kuplaTyyli = document.createElement('style'); if (kuplaTyyli.setAttribute) kuplaTyyli.setAttribute('data-zombit-kuplat', '1'); kuplaTyyli.textContent = '.nitro-chat-widget .bubble-container{opacity:.5 !important;pointer-events:none !important}.nitro-chat-widget .bubble-container *{pointer-events:none !important}'; (document.head || document.body).appendChild(kuplaTyyli); }
    else if (!paalla && kuplaTyyli) { if (kuplaTyyli.remove) kuplaTyyli.remove(); kuplaTyyli = null; }
  } catch (x) {} };
  try { if (document.querySelectorAll) for (const v of document.querySelectorAll('[data-zombit-kuplat]')) v.remove(); } catch (x) {}
  const luoHud = () => {
    if (typeof document === 'undefined' || !document.createElement || !document.body) return null;
    const d = t => document.createElement(t), lisaa = (a, b) => { if (a && a.appendChild) a.appendChild(b); return b; };
    const h = tyyli(d('div'), 'position:fixed;left:50%;bottom:92px;transform:translateX(-50%);z-index:99997;display:none;flex-direction:column;align-items:center;gap:6px;font:12px Ubuntu,sans-serif;color:#dce6f2;user-select:none;pointer-events:none');
    if (h.setAttribute) h.setAttribute('data-zombit-hud', String(huone));
    // kp 21:53-22:00 "safehouse health bar näkyy jossai koko aja" + "toi on iha jees": safe house oman HP:n yläpuolelle, sama tyyli sinisenä.
    hudO.sh = lisaa(h, tyyli(d('div'), 'width:330px;height:18px;border-radius:9px;background:#0b1320;border:2px solid #283f5d;position:relative;overflow:hidden;box-shadow:0 3px 10px rgba(0,0,0,.5);display:none'));
    hudO.shI = lisaa(hudO.sh, tyyli(d('i'), 'position:absolute;left:0;top:0;bottom:0;transition:width .15s;background:linear-gradient(180deg,#5b9bf0,#2f6fc4)'));
    hudO.shT = lisaa(hudO.sh, tyyli(d('span'), 'position:absolute;inset:0;text-align:center;line-height:14px;font-weight:bold;font-size:11px;text-shadow:0 1px 2px #000'));
    hudO.hp = lisaa(h, tyyli(d('div'), 'width:330px;height:18px;border-radius:9px;background:#0b1320;border:2px solid #283f5d;position:relative;overflow:hidden;box-shadow:0 3px 10px rgba(0,0,0,.5)'));
    hudO.hpI = lisaa(hudO.hp, tyyli(d('i'), 'position:absolute;left:0;top:0;bottom:0;transition:width .15s'));
    hudO.hpT = lisaa(hudO.hp, tyyli(d('span'), 'position:absolute;inset:0;text-align:center;line-height:14px;font-weight:bold;font-size:11px;text-shadow:0 1px 2px #000'));
    const ala = lisaa(h, tyyli(d('div'), 'display:flex;align-items:stretch;gap:8px;width:334px'));   // kp 22:57 "toi gap" + 23:05 "tyhjä tila pistoolin ja miekan alla": aseruudut täyttävät korkeuden, alaosa palkkien levyinen
    const slotit = lisaa(ala, tyyli(d('div'), 'display:flex;gap:8px;padding:6px;background:rgba(14,24,40,.94);border:2px solid #283f5d;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.55)'));
    ASEJARJ_N().forEach((w, i) => {   // vain huoneen aseet, numerointi ilman aukkoa
      const A = aseOf(w), b = tyyli(d('button'), SLOT);
      const nro = lisaa(b, tyyli(d('b'), 'position:absolute;left:4px;top:2px;font-size:10px;color:#8ea3bf')); nro.textContent = String(i + 1);
      const ik = lisaa(b, tyyli(d('em'), 'font-style:normal;font-size:38px;line-height:40px')); if (w === 'luoti') ik.innerHTML = PISTOOLI_SVG; else ik.textContent = A.ikoni || '';
      const ni = lisaa(b, tyyli(d('small'), 'font-size:10px;color:#8ea3bf;margin-top:2px')); ni.textContent = A.nimi || w;
      const seis = ev => { if (ev && ev.stopPropagation) ev.stopPropagation(); };
      for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup']) if (b.addEventListener) b.addEventListener(t, seis);   // L4K :2531
      b.onclick = ev => { seis(ev); valitseAse(w); try { b.blur(); } catch (x) {} };
      hudO.slotit[w] = b; lisaa(slotit, b);
    });
    const kd = lisaa(ala, tyyli(d('div'), 'display:flex;flex-direction:column;justify-content:space-between;gap:4px;flex:1'));
    hudO.k = lisaa(kd, tyyli(d('div'), SIRU));
    hudO.tila = lisaa(kd, tyyli(d('div'), SIRU));
    hudO.kamera = lisaa(kd, tyyli(d('div'), SIRU + ';font-weight:normal;font-size:10px'));
    if (ASETUS.vuoro) { const v = lisaa(kd, tyyli(d('div'), SIRU + ';font-weight:normal;font-size:10px')); v.textContent = 'Q / rulla: vaihda ase'; }   // kp 20:44 "laitetaan se johonkin hudiin"
    return h;
  };
  const hudTila = () => ({ nakyy: aseAktiivinen(), ase: ASETUS.ase.valittu, chat: chatTila, kamera: kameraAktiivinen(), k: omaTapot(), hp: hpTila() ? Math.round(AM.hp) : null, sh: safeHouseHpPalkki(), kuplat: !!kuplaTyyli,
    tilaTeksti: chatTila ? '💬 CHAT · Esc = peli' : '🎮 PELI · Enter = chat' });
  // kp 1.11. 21:03-21:16: safe house ottaa vahinkoa -> HUD-palkki vilkkuu punainen/valkoinen 1,2 s viimeisestä iskusta, vain vuoron pelaajalle
  let shHudHp = null, shHudAnim = null;
  const shHudVilku = () => {
    const el = hudO.sh; if (!el || typeof el.animate !== 'function') return;
    if (shHudAnim && shHudAnim.playState === 'running') { shHudAnim.currentTime = Number(shHudAnim.currentTime) % 240; return; }
    const a = { background: '#ff2a2a', borderColor: '#fff', boxShadow: '0 0 18px 5px #ff2a2a' }, b = { background: '#5a0000', borderColor: '#ff2a2a', boxShadow: '0 0 6px 1px #ff2a2a' };
    shHudAnim = el.animate([{ ...a, offset: 0, easing: 'step-end' }, { ...b, offset: 0.5, easing: 'step-end' }, { ...b, offset: 1 }], { duration: 240, iterations: 5 });
  };
  const hudPaivita = () => {
    const t = hudTila(); tila.hud = t; kuplatLapi(!!t.nakyy);
    if (!t.nakyy) { if (hudEl && hudEl.style) hudEl.style.display = 'none'; return t; }
    if (!hudEl) hudEl = luoHud(); if (!hudEl) return t;
    if (hudEl.parentNode !== document.body && document.body.appendChild) document.body.appendChild(hudEl);
    if (hudEl.style) hudEl.style.display = 'flex';
    for (const [w, b] of Object.entries(hudO.slotit)) { const css = w === t.ase ? SLOT_ON : SLOT; if (b.style && b.dataset ? b.dataset.on !== String(w === t.ase) : true) { tyyli(b, css); if (b.dataset) b.dataset.on = String(w === t.ase); } }
    if (hudO.sh && hudO.sh.style) hudO.sh.style.display = t.sh ? '' : 'none';
    if (t.sh) { if (hudO.shI && hudO.shI.style) hudO.shI.style.width = t.sh.os * 100 + '%'; if (hudO.shT) hudO.shT.textContent = 'Safe house ' + Math.round(t.sh.hp) + ' / ' + t.sh.max; if (shHudHp != null && t.sh.hp < shHudHp - 0.001 && vuoroSallii()) shHudVilku(); shHudHp = t.sh.hp; } else shHudHp = null;
    if (hudO.hp && hudO.hp.style) hudO.hp.style.display = t.hp == null ? 'none' : '';
    if (t.hp != null && hudO.hpI && hudO.hpI.style) { const os = Math.max(0, Math.min(1, t.hp / hpMax())); hudO.hpI.style.width = os * 100 + '%';
      hudO.hpI.style.background = os > 0.5 ? 'linear-gradient(180deg,#5ee37c,#2fb34f)' : os > 0.25 ? 'linear-gradient(180deg,#ffd75e,#e0a91e)' : 'linear-gradient(180deg,#ff6b6f,#d83a3f)';   // L4K :3175
      if (hudO.hpT) hudO.hpT.textContent = 'HP ' + t.hp + ' / ' + hpMax(); }
    if (hudO.k) hudO.k.textContent = 'K ' + t.k;
    if (hudO.tila) { hudO.tila.textContent = t.tilaTeksti; if (hudO.tila.style) hudO.tila.style.borderColor = t.chat ? '#e0a91e' : '#283f5d'; }
    if (hudO.kamera) hudO.kamera.textContent = '🎥 ' + (t.kamera ? 'seuraa' : 'vapaa') + ' · Alt+K';
    return t;
  };
  // Ohjauksen vaiheen vaihto (L4K vaiheVahti :2241-2246 + gmPelinAjaksi :2104-2107): kun ase tulee käyttöön / poistuu käytöstä, pidetyt napit,
  //   jännitys ja automaattitulitus pois; käyttöön tullessa chat-tila vain jos chat-kentässä on keskeneräistä tekstiä (L4K 1.15.2), muuten peli.
  //   Clientin oma game mode (kuplafix.gameMode) pois pelin ajaksi, EI palauteta (L4K 0.9.5: palautus lähetti joka kirjaimen omana viestinään).
  //   Käsiesine: käyttöön tullessa valittu ase käteen, poistuessa käsi tyhjäksi (kasiin(0); L4K :835), vain clientissä.
  let ohjausOli = null;
  const GM_AVAIN = 'kuplafix.gameMode';
  const gmPois = () => { try { if (JSON.parse(localStorage.getItem(GM_AVAIN)) === true) { localStorage.setItem(GM_AVAIN, 'false'); window.dispatchEvent(new StorageEvent('storage', { key: GM_AVAIN })); lokiin({ gameMode: 'pois pelin ajaksi' }); } } catch (x) {} };
  const ohjausVahti = () => {
    const nyt = aseAktiivinen(); if (nyt === ohjausOli) return; const oli = ohjausOli; ohjausOli = nyt;
    pidetyt.clear(); wasdMaali = null; veto = null; autoPois();
    if (nyt) {
      let a = null; try { a = document.activeElement; } catch (x) {}
      if (onKentta(a) && String(a.value || a.textContent || '').trim()) chatTila = true; else chatPois();
      gmPois(); kasiin(aseNyt().kasi);
    } else { chatTila = false; if (oli !== null) kasiin(0); }
    hudPaivita();
  };

  // ---- julkaisu tulostaululle (811.js voi lukea myöhemmin): window.__zombi811
  const GLOBAALI = '__zombi' + huone;
  const julkaise = () => {
    const id = omaId(), p = AM.pisteet[id] || { tapot: 0, lapi: 0, run: 1 };
    const pel = {}; for (const [k, q] of Object.entries(AM.pisteet)) pel[k] = { nimi: q.nimi, tapot: q.tapot, lapi: !!q.lapi, run: q.run };
    window[GLOBAALI] = {
      versio: 1, huone, raja: raja(), pelaaja: id, tapot: omaTapot(), vahvistetut: p.tapot, lapi: !!p.lapi, run: p.run,
      pelaajat: pel, tulokset: AM.tulokset.map(t => Object.assign({}, t)), ase: aseAktiivinen(), aseNimi: ASETUS.ase.valittu,
      aalto: ASETUS.aallot ? { n: AM.aalto.n, zombeja: AM.aalto.k, jaljella: Math.max(0, AM.aalto.k - AM.aalto.ku), tauko: !!AM.aalto.tauko } : null,
      kiinnijaanti: ASETUS.kiinnijaanti, hp: Math.round(AM.hp), hpMax: hpMax(), rooli: auktoriteetti() ? 'auktoriteetti' : 'seuraaja',
      safeHouse: ASETUS.safeHouse ? (() => { const S = safeHouseTila() || {}; return { hp: S.hp, max: S.max, iskut: S.iskut, iskee: (SAILO.zombit || []).filter(z => z && z.safe === 'iskee' && z.kuoli < 0 && z.kohdeId == null).length }; })() : null,
      aidat: ASETUS.aidat ? (() => { const A = aitaTila() || {}; return { palat: (A.palat || []).map(p => ({ id: p.id, x: p.x, y: p.y, hp: p.hp })), iskut: A.iskut, tuhoutuneet: Array.from(A.tuhoutuneetIds || []) }; })() : null,   // vaihe 1c
      // 811 vuoro: kuka pelaa, vaihe, laskuri (5..1) ja pisteet; teksti = mitä kerros näyttää. null jos huoneessa ei ole vuoroja.
      vuoro: ASETUS.vuoro ? (VT.vu ? { pelaaja: VT.vu.id, nimi: VT.vu.nimi, vaihe: VT.vu.vaihe ? 'peli' : 'laskenta', laskuri: VT.vu.vaihe ? 0 : Math.max(1, Math.min(5, Math.ceil((VT.vu.alku - Date.now()) / 1000))),
        pisteet: VT.vu.id === id ? omaTapot() : ((AM.pisteet[VT.vu.id] || {}).tapot | 0), oma: VT.vu.id === id, nro: VT.vu.nro, tapa: VT.vu.tapa, teksti: VT.naytto || '' }
        : { pelaaja: null, vaihe: null, viimeinen: VT.viimeinen ? Object.assign({}, VT.viimeinen) : null, nro: VT.nro }) : null,
    };
    vuoroNaytto();
    ohjausVahti(); hudPaivita();
  };
  const sulje = () => {
    kameraSuljettu = true; if (window.__zombitKameraFn === kameraLukitse) { window.__zombitKameraFn = null; window.__zombitKameraAkt = null; }   // kääre jää, mutta ei tee mitään
    if (hudEl && hudEl.remove) hudEl.remove();
    kuplatLapi(false);
    clearInterval(wasdAjastin); clearInterval(katseAjastin); autoPois();
    if (kavelyUusinta) { clearTimeout(kavelyUusinta); kavelyUusinta = 0; }   // kp 31.10. 23:57 liike kuten shooterissa
    tilaKuuntelijat.delete(omaTilaKuuntelija);
    for (const [h, cb] of tilaKoukut) { try { h._callBack = cb; delete h.__kshTila; } catch (x) {} } tilaKoukut.length = 0;
    removeEventListener('keydown', nappain, true); removeEventListener('keyup', nosto, true); removeEventListener('blur', blur);
    for (const t of HIIRI_T) removeEventListener(t, hiiri, true);
    removeEventListener('wheel', rulla, { capture: true });
    for (const r of ruumiit.values()) { try { e.removeRoomObjectUser(huone, r.g); } catch (x) {} SAILO.piirretytIdt.delete(r.g); }
    ruumiit.clear();
    for (const n of valahdys.keys()) { const g = piirretyt.get(n); if (g != null) savyta(g, 0xffffff); }
    for (const id of shPalat.keys()) shSavy(id, 0xffffff); shPalat.clear();
    if (jkanvas && jkanvas.remove) jkanvas.remove();
    if (vEl && vEl.remove) vEl.remove();
    if (window[GLOBAALI] && window[GLOBAALI].huone === huone) delete window[GLOBAALI];
  };
  return { aaltoTick, aalto: () => AM.aalto, kasittele, vastaanota, osumatSaapui, katseSaapui, laukauksetSaapui, pidaPaikallinen, omaksu, snapLisaa, pelaajaKuoli, omaKuolema, piirto, piilossa, piirtoPaikat, julkaise, sulje,
    ammu, ammuSuuntaan, asetaAse, ase: () => aseOn, valitseAse, aseNyt, runLoppu, tilasto, AM, auktoriteetti, luodit: () => luodit.length, jaljet: () => jaljet.length,
    purema, paranna, kontaktiKerroin, nollaaKontakti, hp: () => AM.hp, wasd: { pidetyt, tick: wasdTick, nappain, nosto }, hiiri,
    vuoroTick, vuoroPyyda, vuoroVastaanota, vuoro: () => VT.vu, VT, vuoroSallii, aseKaytossa: aseAktiivinen, vuoroTeksti,
    omaHpPalkki, muHpPalkki, hpSaapui, otViesti, otSaapui, hpLahetaTick, kasiSaapui, kasiTick, safeHouseHpPalkki, gateHpPalkit,
    aseJarj: () => ASEJARJ_N(), rulla, kitit: () => AM.kitit, kitTick, kittiVastaanota, kitPeli, kitPiirrettavat,   // ensiapukitit (testausta varten)
    katse: { tick: katseTick, kulma: hiirenKulma },
    este: { esteMatka, esteKartta, peitossa, peittoLaatikot, lentoZ, kamera },   // kohde 1 (testausta varten, kuten shooter :1018 __kshEste)
    // vaihe 1c
    hpPalkit, kasiin, kasi: () => AM.kasiNyt, kameraAktiivinen, kameraLukitse, kameraVaihda, hudPaivita, hudTila, chat: () => chatTila, vaihdaAse };
})();
tila.ammunta = AMMUNTA;
// Diagnostiikka pelaajan konsoliin: window.zombit.omaTila() -> miksi oma välkky ei johda kuolemaan
tila.omaTila = () => {
  const id = omaId(), omaI = omaIndeksi(), nyt = Date.now();
  let pI = null; try { const P = pelaajat(); const p = (P || []).find(q => q && q.id === id); pI = p ? p.i : null; } catch (x) {}
  const kontaktit = [];
  for (const z of (tila.zombit || []).concat(tila.muuttuneet || [])) { const t = z && z.kontaktit && z.kontaktit[id]; if (t) kontaktit.push({ n: z.n, ms: Math.round(t.ms), raja: t.rajaMs, et: t.et }); }
  const ti = SYNK.tiedot();
  return { omaId: id, omaI, pI, indeksiOk: omaI === pI, kohde: onKohde({ id }), este: kuolemaEste(nyt), viimeSyy: omaSyy, viimeSyyIka: omaSyy ? nyt - omaSyyMs : null,
    hyppy: liike(id).hyppy, kontaktit, kuolemat: tila.kuolemat, virheet: tila.virheet, ajastinElossa: tila.virheet <= 50, rooli: ti.rooli, viimeKEro: ti.viimeKEro };
};

// ---- kello
const ALKU = Date.now(), ARMO = 6000;   // käynnistyksen jälkeen 6 s armoaika
const tiki = () => {
  const nyt = Date.now(), tikki = Math.max(50, Number(ASETUS.tikki) || 250), k = Math.floor(nyt / tikki), e1 = Math.floor(nyt / ASETUS.epookki);
  if (!ruudukko) { ruudukko = rakenna(); if (!ruudukko || !ruudukko.ruudut.length || !valmistele()) { ruudukko = null; return; } }
  koukku();
  const P = pelaajat();
  paivitaLammikot(P);
  if (AMMUNTA) AMMUNTA.vuoroTick(P, k);   // 811 vuoro: ennen zombimäärää ja askelia -> ASETUS.kohteet (vain vuoron pelaaja) on voimassa tämän tikin askelissa
  const maxKirittava = Math.max(30, Math.round(30000 / tikki));
  if (!Array.isArray(SAILO.zombit) || (!SAILO.zombit.length && !ASETUS.aallot && !ASETUS.vaiheet) || SAILO.E < 0) {   // 811 aallot: tyhjä lista on laillinen tila (aaltojen välissä)
    SAILO.E = e1;
    tila.zombit = SAILO.zombit = synny(e1, P, k);
    paivitaLammikot(P);
    historia.clear();
    SAILO.K = k - 1;
    lokiin({ epookki: e1, syntyi: tila.zombit.map(z => z.x + ',' + z.y).join(' '), ovi: ruudukko.ovi });
  } else {
    if (tila.zombit !== SAILO.zombit) {
      tila.zombit = SAILO.zombit;
      // kp 19:11: Päivityksen yhteydessä ei saa laukaista vanhaa kiinnijääntiä/zk684:ää (omaViimeSyoK alustetaan nykyiseen SAILO.K-arvoon)
      omaViimeSyoK = SAILO.K;
      lokiin({ jatkettu: SAILO.K });
    }
    if (k - SAILO.K >= maxKirittava) {
      const ohitettuMs = (k - 1 - SAILO.K) * tikki;
      const siirraSynty = ohitettuMs >= Math.max(300000, (Number(ASETUS.epookki) || 1800000) * 0.5);
      for (const z of SAILO.zombit.concat(SAILO.muuttuneet)) {
        if (!z) continue;
        if (siirraSynty && z.syntyMs != null) z.syntyMs += ohitettuMs;
        if (z.viimeAskelMs != null) z.viimeAskelMs += ohitettuMs;
        if (z.seuraavaAskelMs != null) z.seuraavaAskelMs += ohitettuMs;
        if (z.vTaukoAsti > 0) z.vTaukoAsti += ohitettuMs;
        if (z.reaktioAsti > 0) z.reaktioAsti += ohitettuMs;
        if (z.hammennysAsti > 0) z.hammennysAsti += ohitettuMs;
      }
      SAILO.K = k - 1;
    }
    if (SAILO.E !== e1) {
      SAILO.E = e1;
      if (!SYNK.seuraa() && !ASETUS.aallot && !ASETUS.vaiheet) for (const z of SAILO.zombit) if (z && !z.muuttunut) z.odottaaSynkkaa = e1;   // synkka: seuraaja ei aloita omaa epookkisynkkaa
      synkkaaPimeatZombit(SAILO.zombit, P, Math.max(k, SAILO.K));
      lokiin({
        epookki: e1,
        valaistut: tila.zombit.filter(z => z.odottaaSynkkaa != null).map(z => z.n),
        synkatut: tila.zombit.filter(z => z.odottaaSynkkaa == null).map(z => z.n),
        muuttuneita: SAILO.muuttuneet.length,
        lammikoita: SAILO.lammikot.length,
      });
    } else if (SAILO.zombit.some(z => z && z.odottaaSynkkaa != null)) {
      synkkaaPimeatZombit(SAILO.zombit, P, Math.max(k, SAILO.K));
    }
    sopeutaMaara(SAILO.zombit, P, Math.max(k, SAILO.K));
  }
  while (SAILO.K < k) { SAILO.K++; tila.kohde = askel(SAILO.K, tila.zombit, P); }
  if (AMMUNTA) AMMUNTA.kasittele(P, SAILO.K);   // 811: osumat (auktoriteetti hyväksyy / seuraaja ennustaa + lähettää) ennen snapshotia
  SYNK.kasitteleKuolemat(P, SAILO.K);   // kuolemaviestit ENNEN snapshotia: makuu + syöjän pysäytys on jo voimassa kun johtajan tila omaksutaan (paikallinenSyo suojaa)
  SYNK.kasitteleSnap(P, SAILO.K);   // synkka: johtajan snapshot omaksutaan catch-upin JÄLKEEN (muuten uusi tila ajettaisiin vielä kerran eteenpäin)
  paivitaMakaavat(P, SAILO.K * tikki);
  tila.k = SAILO.K;
  if (AMMUNTA) AMMUNTA.julkaise();
};
let rafKaynnissa = true;
const kehys = () => { if (!rafKaynnissa) return; try { if (ruudukko) piirra(); } catch (x) {} requestAnimationFrame(kehys); };
requestAnimationFrame(kehys);
const ajastin = setInterval(() => {
  try { tiki(); if (ruudukko) tarkistaOma(); }
  catch (x) { tila.virheet++; lokiin({ virhe: String(x && x.stack || x).slice(0, 300) }); if (tila.virheet > 50) clearInterval(ajastin); }
}, 100);
const uusiKartta = setInterval(() => { try { if (ruudukko) { const r = rakenna(); if (r && r.ruudut.length) ruudukko = r; } } catch (x) {} }, 5000);
SYNK.kaynnista();   // synkka: kanavan valinta (kuplaScripts / WebSocket-vara) + snapshot/hei-ajastin (purkautuu return-siivouksessa)

// ---- :safe (vain ASETUS.turvassa-listalla oleville; rivi ei lähde palvelimelle)
const KENTTA = 'input.nitro-chat-input-control', KOMENTO = /^:(?:safe|kuolematon)(?:\s+(pois|päälle|paalle|on|off))?$/i;
const kuule = ev => {
  if (ev.key !== 'Enter' && ev.key !== 'NumpadEnter') return;
  const el = ev.target; if (!(el instanceof HTMLInputElement) || !el.matches(KENTTA)) return;
  const mv = AMMUNTA && ASETUS.vuoro && /^:(aloita ?peli|peli ?aloitus|lopeta ?peli|reset ?peli)$/i.exec((el.value || '').trim());
  if (mv) {   // 811 (kp 16:43): käsky aloittaa pelin kirjoittajalle / lopettaa käynnissä olevan. Sallittu ASETUS.vuoro.kasky-listalla; rivi ei lähde palvelimelle.
    ev.preventDefault(); ev.stopImmediatePropagation();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true }));
    const q = /^lopeta/i.test(mv[1]) ? 'lopeta' : /^reset/i.test(mv[1]) ? 'reset' : 'aloita', l = Array.isArray(ASETUS.komennotSaa) ? ASETUS.komennotSaa : ASETUS.vuoro.kasky;   // kp 18:56, 19:17 kirjoitti :pelialoitus ja :aloita peli; kp 20:24 komennotSaa
    if (Array.isArray(l) && !l.includes(omaId())) { ilmoita(':' + mv[1] + ' ei ole sallittu sinulle'); return; }
    const vu = AMMUNTA.vuoro();
    if (q === 'aloita' && vu) { ilmoita('Peli on jo käynnissä: ' + (vu.nimi || vu.id)); return; }
    if (q === 'lopeta' && !vu) { ilmoita('Peliä ei ole käynnissä'); return; }
    ilmoita(AMMUNTA.vuoroPyyda(q) ? (q === 'aloita' ? 'Peli alkaa...' : q === 'reset' ? 'Peli nollataan' : 'Peli lopetetaan') : 'Pyyntö ei lähtenyt (ei kanavaa)'); return;
  }
  const ma = AMMUNTA && !ASETUS.vaiheet && /^:ase(?:\s+(pois|päälle|paalle|on|off))?$/i.exec((el.value || '').trim());
  if (ma) {   // 811: ase (WASD + hiiriammunta) päälle/pois tälle clientille, kaikille sallittu (katsoja voi kävellä klikkaamalla); rivi ei lähde palvelimelle
    ev.preventDefault(); ev.stopImmediatePropagation();
    const s = (ma[1] || '').toLowerCase(), on = AMMUNTA.asetaAse(s ? !(s === 'pois' || s === 'off') : !AMMUNTA.ase());
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true }));
    ilmoita(on ? ':ase päällä: WASD liikkuu, hiiri ampuu (' + AMMUNTA.aseJarj().map((w, i) => (i + 1) + ' ' + String((ASETUS.aseet[w] || {}).nimi || w).toLowerCase()).join(', ') + ')' : ':ase pois: klikkaus kävelee'); return;
  }
  const m = KOMENTO.exec((el.value || '').trim()); if (!m || !saaSafe()) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  const s = (m[1] || '').toLowerCase(), uusi = s ? !(s === 'pois' || s === 'off') : !safe;
  tila.safe(uusi); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true }));
  ilmoita(uusi ? ':kuolematon päällä: zombit eivät tapa sinua' : ':kuolematon pois: zombit tappavat');
};
addEventListener('keydown', kuule, true); tila._kuule = kuule;
lokiin({ alku: huone, safe: safe && saaSafe() });

return () => {
  rafKaynnissa = false; clearInterval(ajastin); clearInterval(uusiKartta); clearInterval(vpAjastin); removeEventListener('keydown', kuule, true);
  try { AARIVIIVAT.sulje(); } catch (x) {}
  try { if (AMMUNTA) AMMUNTA.sulje(); } catch (x) {}   // 811: näppäin/hiiri-kuuntelijat, WASD-ajastin, ruumiit, jälkikanvas, window.__zombi811
  try { SYNK.sulje(); } catch (x) {}   // synkka: kuplaScripts off()+unsubscribe, WebSocket, uudelleenyhdistys- ja snapshot-ajastimet
  if (vayla && typeof vayla.removeEventListener === 'function') vayla.removeEventListener('RSCE_CHAT_EVENT', kuuleChat);
  if (vayla && typeof vayla.removeEventListener === 'function') vayla.removeEventListener('RSCE_CHAT_EVENT', kuuleMaali);
  if (lammikkoKanvas && lammikkoKanvas.remove) lammikkoKanvas.remove();
  try {
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      for (const v of document.querySelectorAll('[data-zombit-kuolit]')) if (v && v.remove) v.remove();
    }
  } catch (x) {}
  kuplaVahti.disconnect();
  puraKavelyEsto();
  for (const id of savytetyt.keys()) savyta(id, 0xffffff); savytetyt.clear();
  if (odottavaKuolema) { const k = odottavaKuolema; odottavaKuolema = null; clearTimeout(k.aj); try { k.laheta(); } catch (x) {} }   // ei jätetä kuolemaa lähtemättä
  for (const a of kuplaAjastimet) clearTimeout(a); kuplaAjastimet.clear();
  for (const a of makuuAjastimet) clearTimeout(a); makuuAjastimet.clear();
  try {
    if (koukkuYhteys && koukkuYhteys.handleMessages === koukkuOma) {
      if (koukkuAlkup === Object.getPrototypeOf(koukkuYhteys).handleMessages) delete koukkuYhteys.handleMessages;
      else koukkuYhteys.handleMessages = koukkuAlkup;
    }
  } catch (x) {}
  for (const g of piirretyt.values()) {
    try { e.removeRoomObjectUser(huone, g); } catch (x) {}
    SAILO.piirretytIdt.delete(g);
  }
  piirretyt.clear();
  try {
    for (const g of SAILO.piirretytIdt) try { e.removeRoomObjectUser(huone, g); } catch (x) {}
    SAILO.piirretytIdt.clear();
  } catch (x) {}
  if (window.zombit === tila) delete window.zombit;
};
