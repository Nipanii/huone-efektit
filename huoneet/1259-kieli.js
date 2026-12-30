// Huone 1259 ajopeli: käyttöliittymän kieli. Oletus on suomi; listassa oleville userId-numeroille näytetään englanti.
'use strict';
(function (juuri, tehdas) {
  const api = tehdas(juuri);
  if (typeof module === 'object' && module.exports) module.exports = api;
  juuri.A1259Kieli = api;
})(typeof window !== 'undefined' ? window : globalThis, function (w) {
  // userId-numerot, joille käyttöliittymä näytetään englanniksi.
  const ENGLANTI = new Set([555]);

  // Sanakirja: suomi -> englanti. Älä käytä ajatusviivaa (U+2014), pelin fontti näyttää sen nuottina.
  const SANAKIRJA = {
    // Yleiset / napit
    'Sulje': 'Close',
    'Osta': 'Buy',
    'Peru': 'Cancel',
    'Liity': 'Join',

    // Autovalikko (1259-autot.js)
    'Valitse auto': 'Choose car',

    // Talli (1259-talli.js) ja osat (1259-sim.js OSAT)
    'Talli': 'Garage',
    'Moottori': 'Engine',
    'Lisää huippunopeutta ja kiihdytystä': 'Raises top speed and acceleration',
    'Turbo': 'Turbo',
    'Boosti kestää pidempään ja latautuu nopeammin': 'Boost lasts longer and recharges faster',
    'Renkaat': 'Tires',
    'Pitävät soralla ja nurmella': 'Better grip on gravel and grass',
    'Korjaamo': 'Repair',
    'Kolarit kolhivat autoa ja hidastavat sitä enintään {pct} %. 1v1:ssä ja rallissa ei tule vaurioita.': 'Crashes dent the car and slow it by up to {pct}%. No damage in 1v1 or rally.',
    'Kierros maaliin tuo {lap}, oma ennätys {pb} lisää, ja kisassa jokainen voitettu kuski {win}. 1v1 ja ralli ajetaan vakioautoilla. Rallirahaa on vain tässä pelissä, eikä sillä ole mitään tekemistä kolikoiden kanssa.': 'Finish a lap for {lap}, a personal best adds {pb}, and each beaten driver in a race gives {win}. 1v1 and rally use stock cars. Rally cash is only for this game and unrelated to coins.',
    '{rahat} rallirahaa': '{rahat} rally cash',
    'Täysi': 'Max',
    'Osta {hinta}': 'Buy {hinta}',
    'kunto {pct} %': 'condition {pct}%',
    'Kunnossa': 'Good',
    'Korjaa {hinta}': 'Repair {hinta}',
    'Korjaa osa {rahat}': 'Repair part {rahat}',

    // Kalastus (1259-kalastus.js) ja kalojen nimet (1259-sim.js ONGINTA)
    'Särki': 'Roach',
    'Ahven': 'Perch',
    'Hauki': 'Pike',
    'Kuha': 'Zander',
    'Vanha saapas': 'Old boot',
    '{kala}! +{raha} rallirahaa': '{kala}! +{raha} rally cash',
    '{kala}, ei rahaa': '{kala}, no cash',
    'Kala karkasi': 'The fish got away',
    'Nykäisee! Vedä (F)': 'Bite! Pull (F)',
    'Odota nykäisyä': 'Wait for a bite',
    'Kalasta (F)': 'Fish (F)',

    // Kierros, kisat ja ennätykset (1259-kierros.js)
    'Kierros': 'Lap',
    '1v1': '1v1',
    'Ralli': 'Rally',
    'Kierros hylättiin: liian nopea': 'Lap invalid: too fast',
    'Kierros keskeytetty': 'Lap canceled',
    'Kierros vaihtui kisaan': 'Lap switched to a race',
    'Helikopterilla ei voi ajaa kierrosta': 'Cannot run a lap in a helicopter',
    'Kierros päättyi': 'Lap ended',
    'Aloita kierros': 'Start lap',
    'Siirry lähtöviivalle ja aja kierros aikaa vastaan': 'Go to the start line and run a timed lap',
    'Keskeytä': 'Cancel',
    'Takaisin tielle': 'Back on road',
    'Palauta auto radalle (R)': 'Return car to the track (R)',
    'Töötti': 'Horn',
    'Tööttää niin kauan kuin pidät pohjassa (H)': 'Honk while held down (H)',
    'Kutsu yksi kuski kisaan': 'Invite one driver to a race',
    'Kutsu kaikki kuskit ralliin': 'Invite all drivers to a rally',
    'Ennätykset': 'Records',
    'Nopeimmat kierrokset': 'Fastest laps',
    'Aja millä tahansa pelin autolla': 'Drive any car in the game',
    'Ulos autosta': 'Exit car',
    'Autoon': 'Enter car',
    'Kyytiin': 'Hop in',
    'Kävele autosta pois tai nouse takaisin (E tai välilyönti)': 'Step out or get back in (E or Space)',
    'Lopeta ajo': 'Stop driving',
    'Takaisin huoneeseen (Esc)': 'Back to room (Esc)',
    'Takaisin huoneeseen': 'Back to room',
    'Kävele': 'Walk',
    'Kävele minne vain ilman autoa (WASD tai klikkaa karttaa)': 'Walk anywhere without a car (WASD or click the map)',
    'Osta autoon parempia osia kierroksista saaduilla rahoilla': 'Buy better car parts with lap earnings',
    'Tule mukaan': 'Join in',
    'Lähtö!': 'Go!',
    'Aloita ralli': 'Start rally',
    'Pois kutsusta': 'Leave invite',
    'AJA!': 'GO!',
    'Väärä suunta': 'Wrong way',
    '{laji}, {pct} %': '{laji}, {pct}%',
    '{laji}, {pct} %, sija {sija}/{yhteensa}': '{laji}, {pct}%, pos {sija}/{yhteensa}',
    'Sija {sija}/{yhteensa}. ': 'Pos {sija}/{yhteensa}. ',
    'Uusi oma ennätys!': 'New personal best!',
    'Oma ennätys {aika}': 'Personal best {aika}',
    ' +{rahaa} rallirahaa': ' +{rahaa} rally cash',
    '{laji}: {ajajat}': '{laji}: {ajajat}',
    '{laji}: {ajajat}. Odotetaan kuskia': '{laji}: {ajajat}. Waiting for driver',
    '{laji}: {ajajat}. Kutsuja lähettää matkaan': '{laji}: {ajajat}. Host starts the race',
    '{laji}, maalissa {valmiit}/{yhteensa}\n{sijat}': '{laji}, finished {valmiit}/{yhteensa}\n{sijat}',
    'Nopeimmat kierrokset\n{sijat}': 'Fastest laps\n{sijat}',
    'Ei vielä ajettuja kierroksia': 'No laps driven yet',

    // Minikartta ja kunto (1259-naytto.js)
    'Kunto {pct} %, korjaa tallissa': 'Condition {pct}%, repair in garage',

    // Tehosteet / töötti (1259-tehosteet.js)
    'Töötti: pois': 'Horn: off',
    'Töötti: päällä': 'Horn: on',
    'Töötti mykistetty, ota ääni käyttöön': 'Horn muted, turn sound on',
    'Mykistä töötti': 'Mute horn',
    'TÖÖT!': 'HONK!',

    // Pääskripti (1259-ajopeli.js)
    'Vaihda ohjaustapa': 'Switch steering mode',
    'Ohjaus: W suoraan ylös ↑': 'Steering: W straight up ↑',
    'Ohjaus: W tien suuntaan ↗': 'Steering: W along road ↗',
    'Boosti (Shift)': 'Boost (Shift)',
    'auto on varattu': 'car is taken',
    'auto poistui huoneesta': 'car left the room',
    'nousit autosta': 'you left the car',
    'siirryit pois autolta': 'you moved away from the car',
  };

  const dvh = (o, k) => {
    const d = o && Object.getOwnPropertyDescriptor(o, k);
    return d && !d.get ? d.value : undefined;
  };

  function omaUserId() {
    const re = w.NitroDevTools && w.NitroDevTools.roomEngine;
    if (!re) return 0;
    const sdm = dvh(re, '_sessionDataManager') || re._sessionDataManager;
    const u = sdm && (dvh(sdm, '_userId') || sdm.userId);
    if (Number(u) > 0) return Number(u);
    try {
      const huone = Number((w.kupla && w.kupla.roomId && w.kupla.roomId()) || re.activeRoomId);
      const sm = dvh(re, '_roomSessionManager') || re._roomSessionManager;
      const ses = sm && sm.getSession && sm.getSession(huone);
      const i = ses && ses.ownRoomIndex;
      const ud = ses && ses.userDataManager && i != null && i >= 0 && ses.userDataManager.getUserDataByIndex(i);
      if (ud && Number(ud.webID) > 0) return Number(ud.webID);
    } catch (err) {}
    return 0;
  }

  function onEnglanti() {
    return ENGLANTI.has(omaUserId());
  }

  function t(teksti, arvot) {
    if (teksti == null) return '';
    const alku = String(teksti);
    let ulos = onEnglanti() && Object.prototype.hasOwnProperty.call(SANAKIRJA, alku) ? SANAKIRJA[alku] : alku;
    if (arvot) {
      ulos = ulos.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, k) => (arvot[k] !== undefined ? String(arvot[k]) : m));
    }
    return ulos;
  }

  return { ENGLANTI, SANAKIRJA, omaUserId, onEnglanti, t };
});
