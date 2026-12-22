// Huone 1161 (Robon Catwalk): lavalla näkyvän asun kopiointi omalle hahmolle, oman asun palautus ja lavahahmon ulkonäön vaihto
// vain katsojan omalla ruudulla. Napit ovat arviopaneelissa (1161-arvio.js), joka käyttää tätä vain window.puku1161:n kautta:
//   kopioi(figure) -> Promise {tulos: 'puettu'|'osittain'|'ei', puuttuu: [osatyypit], syy}   palauta() -> sama   vanha() -> figure|null
//   nayta(figure, sukupuoli) / nayta(null)   pois()
// Pukeminen lähtee clientin omalla composerilla (sama kuin vaatekaapissa, DarkUI AvatarEditorView.tsx:270) ja tulos luetaan
// hotellin FigureUpdate-vastauksesta. Hotelli tallentaa saamansa asun sellaisenaan (re-lab: main-live
// server/daybreak/look-text-20261009.sql:11-12), joten vaatekaapin rajaukset (HC, ostettavat, sukupuoli) tehdään tässä.
// Toimii moottorissa (new Function('kupla', koodi)(api)) ja palauttaa siivousfunktion.

const HUONE = 1161;
const MALLI = 'Klankku';   // näytöksen mannekiini, sama nimi kuin 1161-arvio.js:ssä
const KOMPOSOINTI = 2730;  // lähtevä USER_FIGURE (client OutgoingHeader.ts:295)
const VASTAUS = 2429;      // saapuva USER_FIGURE (client IncomingHeader.ts:285)
const AVAIN = 'puku1161:oma:';

if (window.puku1161) window.puku1161.pois();   // uudelleenlataus korvaa vanhan
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('puku1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }

let paalla = true, naytto = null, raf = 0, odottava = null;
const korvatut = new Set();   // ohitettujen lähetysten asut: niiden myöhästynyt vastaus ei kuulu uudemmalle pyynnölle

// ---- asujen yhdistäminen (puhtaat funktiot) ----
const jasenna = figure => String(figure || '').split('.').map(s => { const o = s.split('-'); return { tyyppi: o[0], id: Number(o[1]), teksti: s, ok: o.length > 1 }; }).filter(o => o.ok);
// tieto(tyyppi) -> null tai { pakollinen, osa(id) -> null tai {gender, clubLevel, isSelectable, isSellable} }
const yhdista = (oma, asu, sukupuoli, kerho, tieto) => {
  const omat = jasenna(oma), puuttuu = new Set(), otetut = [];
  const puettava = o => {
    const t = tieto(o.tyyppi), s = t && t.osa(o.id);
    if (!s) return false;
    if (s.gender !== 'U' && s.gender !== sukupuoli) return false;
    if (omat.some(m => m.tyyppi === o.tyyppi && m.id === o.id)) return true;   // jo päällä = pelaaja saa käyttää sitä
    // Vaatekaapin säännöt (client AvatarEditorUtilities.ts:150-152). Ostettujen vaatteiden listaa skripti ei saa, joten
    // ostettava osa jätetään pois, ellei se ole jo päällä.
    return s.isSelectable && s.clubLevel <= kerho && !s.isSellable;
  };
  for (const o of jasenna(asu)) {
    if (o.tyyppi === 'hd' || o.tyyppi === 'hr') continue;   // pää, ihonväri ja hiukset ovat aina pelaajan omat
    if (puettava(o)) otetut.push(o); else puuttuu.add(o.tyyppi);
  }
  const loytyy = tyyppi => otetut.some(o => o.tyyppi === tyyppi);
  const jaa = omat.filter(o => {
    if (o.tyyppi === 'hd' || o.tyyppi === 'hr') return true;
    if (loytyy(o.tyyppi)) return false;
    if (o.tyyppi === 'fa') return true;   // parta, maski, meikki: asun osa jos on, muuten oma jää
    // Pakollinen vaate (paita, housut), jonka asun versiota ei voi pukea: oma jää, ettei pelaaja jää ilman.
    const t = tieto(o.tyyppi);
    return puuttuu.has(o.tyyppi) && !!t && t.pakollinen;
  });
  const paa = jaa.filter(o => o.tyyppi === 'hd' || o.tyyppi === 'hr');
  return { figure: [...paa, ...otetut, ...jaa.filter(o => !paa.includes(o))].map(o => o.teksti).join('.'), puuttuu: [...puuttuu], otettu: otetut.length };
};

// ---- clientin tiedot ----
const sdm = () => e._sessionDataManager || {};
const istunto = () => { try { return e._roomSessionManager.getSession(HUONE); } catch (x) { return null; } };
const kayttajat = () => { try { return istunto().userDataManager.getRoomUserListSnapshot(); } catch (x) { return []; } };
const omaId = () => Number(sdm().userId) || 0;
const omaHahmo = () => { const id = omaId(); return id ? kayttajat().find(u => Number(u.webID) === id && (u.type === undefined || u.type === 1)) : null; };
// Huoneen käyttäjätieto päivittyy myös vaihdoista, joista hotelli ei lähetä FigureUpdatea; istunnon tieto on vara.
const nykyinen = () => { const u = omaHahmo(); return u && u.figure ? { figure: u.figure, sp: u.sex || sdm().gender } : { figure: sdm().figure || '', sp: sdm().gender }; };
const figureData = () => {
  for (const u of kayttajat()) {
    try { const d = e.getRoomObject(HUONE, u.roomIndex, 100).visualization._avatarImage._assets._avatarRenderManager.structureData; if (d) return d; } catch (x) {}
  }
  return null;
};
const yhteys = () => {
  const nahty = new Set(); let c = null;
  const etsi = (o, d) => {
    if (!o || c || d > 4 || typeof o !== 'object' || nahty.has(o)) return;   // syvyys 4: re-lab SKRIPTIT-OHJE.md kohta 2.8.6
    nahty.add(o);
    if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
    for (const k of Object.getOwnPropertyNames(o)) { const p = Object.getOwnPropertyDescriptor(o, k); if (p && !p.get && p.value && typeof p.value === 'object') etsi(p.value, d + 1); }
  };
  etsi(e._roomSessionManager, 0);
  return c;
};

// ---- talletettu oma asu ----
const lue = () => { try { const t = JSON.parse(localStorage.getItem(AVAIN + omaId())); return t && t.oma && t.sp && Array.isArray(t.puetut) ? t : null; } catch (x) { return null; } };
const kirjoita = t => { try { localStorage.setItem(AVAIN + omaId(), JSON.stringify(t)); return true; } catch (x) { return false; } };
const unohda = () => { try { localStorage.removeItem(AVAIN + omaId()); } catch (x) {} };
// Palautettava on vain kun päällä on jokin tämän skriptin pukema asu. Muuten pelaaja on jo omassaan tai vaihtanut itse.
const vanha = () => {
  const t = lue(); if (!t) return null;
  const nyt = nykyinen().figure;
  return !nyt || t.puetut.includes(nyt) ? t.oma : null;
};

// ---- lähetys ja vastaus ----
const tulos = (t, puuttuu = [], syy = '') => ({ tulos: t, puuttuu, syy });
const paata = r => {
  const o = odottava; if (!o) return;
  odottava = null;
  try { o.yhteys.removeMessageEvent(o.kuuntelija); } catch (x) {}
  o.valmis(r);
};
// Ei aikarajaa: pyyntö päättyy hotellin vastaukseen, uudempaan pyyntöön tai skriptin sulkemiseen (huoneesta poistuminen).
const laheta = (c, figure, sp, puuttuu, onnistui) => new Promise(valmis => {
  let C = null, Tapahtuma = null;
  try {
    for (const [k, v] of c._messages._messageIdByComposer) if (v === KOMPOSOINTI && !C) C = k;
    Tapahtuma = c._messages.getEvents(VASTAUS)[0].constructor;
  } catch (x) {}
  if (!C || !Tapahtuma) return valmis(tulos('ei', puuttuu, 'pukemisen viestiä ei löytynyt clientista'));
  const ennen = nykyinen().figure;
  const kuuntelija = new Tapahtuma(ev => {
    if (!odottava || odottava.kuuntelija !== kuuntelija) return;
    const saatu = ev.getParser().figure;
    if (saatu !== figure) {
      if (korvatut.has(saatu)) return;
      if (saatu === ennen) return paata(tulos('ei', puuttuu, 'hotelli ei vaihtanut asua'));
      const on = new Set(jasenna(saatu).map(o => o.tyyppi + '-' + o.id));   // hotelli muutti asua: kerrotaan mikä jäi pois
      const pois_ = [...new Set([...puuttuu, ...jasenna(figure).filter(o => !on.has(o.tyyppi + '-' + o.id)).map(o => o.tyyppi)])];
      onnistui(saatu, false);
      return paata(tulos('osittain', pois_, 'hotelli muutti asua'));
    }
    onnistui(saatu, true);
    paata(tulos(puuttuu.length ? 'osittain' : 'puettu', puuttuu));
  });
  try {
    c.addMessageEvent(kuuntelija);
    odottava = { yhteys: c, kuuntelija, valmis, figure, puuttuu };
    if (c.send(new C(sp, figure)) === false) paata(tulos('ei', puuttuu, 'lähetys ei onnistunut'));
  } catch (x) {
    if (odottava && odottava.kuuntelija === kuuntelija) paata(tulos('ei', puuttuu, 'lähetys ei onnistunut'));
    else valmis(tulos('ei', puuttuu, 'lähetys ei onnistunut'));
  }
});
const korvaa = () => { if (odottava) { korvatut.add(odottava.figure); paata(tulos('ei', odottava.puuttuu, 'uudempi pyyntö tuli ennen vastausta')); } };

const kopioi = async figure => {
  if (!paalla) return tulos('ei', [], 'skripti on suljettu');
  const nyt = nykyinen(), d = figureData(), c = yhteys();
  if (!omaId() || !nyt.figure || !nyt.sp) return tulos('ei', [], 'omaa asua ei saatu luettua');
  if (!d || !c) return tulos('ei', [], !d ? 'vaatetietoja ei saatu' : 'yhteyttä ei löytynyt');
  const sp = String(nyt.sp).toUpperCase(), kerho = Number(sdm().clubLevel) || 0;
  const tieto = tyyppi => {
    const s = d.getSetType(tyyppi);
    return s ? { pakollinen: !!s.isMandatory(sp, kerho), osa: id => s.getPartSet(id) || null } : null;
  };
  const u = yhdista(nyt.figure, figure, sp, kerho, tieto);
  if (!u.otettu) return tulos('ei', u.puuttuu, 'asussa ei ole yhtään osaa, jonka voit pukea');
  // Oma asu talteen ENNEN lähetystä. Jos päällä on jokin aiemmin pukemamme, talletettu oma säilyy.
  const t = lue(), sama = t && (nyt.figure === t.oma || t.puetut.includes(nyt.figure));
  const talletus = sama ? t : { oma: nyt.figure, sp: nyt.sp, puetut: [] };
  if (!talletus.puetut.includes(u.figure) && u.figure !== talletus.oma) talletus.puetut.push(u.figure);
  if (!kirjoita(talletus)) return tulos('ei', u.puuttuu, 'omaa asua ei saatu talteen, joten mitään ei vaihdettu');
  korvaa();
  return laheta(c, u.figure, sp, u.puuttuu, saatu => {
    const x = lue();
    if (x && saatu !== x.oma && !x.puetut.includes(saatu)) { x.puetut.push(saatu); kirjoita(x); }
  });
};

const palauta = async () => {
  if (!paalla) return tulos('ei', [], 'skripti on suljettu');
  const t = lue();
  // Odottava kopiointi: päällä on vielä oma asu, mutta vaihto on matkalla, joten oma lähetetään perään.
  if (!t || (!vanha() && !odottava)) return tulos('ei', [], t ? 'olet jo omassa asussasi tai vaihtanut sen itse' : 'omaa asua ei ole talletettu');
  const c = yhteys();
  if (!c) return tulos('ei', [], 'yhteyttä ei löytynyt');
  korvaa();
  return laheta(c, t.oma, t.sp, [], (saatu, sama) => {
    if (sama) return unohda();
    const x = lue();   // hotelli muutti palautettavaa asua: talletus jää
    if (x && !x.puetut.includes(saatu)) { x.puetut.push(saatu); kirjoita(x); }
  });
};

// ---- lavahahmo vain tällä ruudulla ----
const alkup = e.updateRoomObjectUserFigure, omaOminaisuus = Object.prototype.hasOwnProperty.call(e, 'updateRoomObjectUserFigure');
const malli = () => {
  const u = kayttajat().find(x => x.name === MALLI);
  if (!u) return null;
  const s = istunto(), oma = omaHahmo();
  if ((oma && oma.roomIndex === u.roomIndex) || (s && s.ownRoomIndex === u.roomIndex)) return null;   // omaa hahmoa ei koskaan muuteta
  return u;
};
// Kun hotelli (client) vaihtaa mallin asun, valittu ulkonäkö menee perille samassa kutsussa, joten väärä versio ei välähdä.
const kaare = function (roomId, objectId, figure, gender, subType, isRiding) {
  if (paalla && naytto && roomId === HUONE) {
    const u = malli();
    if (u && u.roomIndex === objectId) return alkup.call(this, roomId, objectId, naytto.figure, naytto.sp, subType, isRiding);
  }
  return alkup.apply(this, arguments);
};
e.updateRoomObjectUserFigure = kaare;
const pue = (u, figure, sp) => { try { alkup.call(e, HUONE, u.roomIndex, figure, sp, null, !!u.isRiding); } catch (x) {} };
// Uusi roomIndex (malli lähtee ja palaa): käyttäjätieto voi tulla vasta huoneolion jälkeen, joten tarkistus joka ruudussa.
const tarkista = () => {
  raf = 0;
  if (!paalla || !naytto) return;
  const u = malli();
  if (u) {
    let on = null;
    try { on = e.getRoomObject(HUONE, u.roomIndex, 100).model.getValue('figure'); } catch (x) {}
    if (on !== null && on !== naytto.figure) pue(u, naytto.figure, naytto.sp);
  }
  raf = requestAnimationFrame(tarkista);
};
const nayta = (figure, sukupuoli) => {
  if (!paalla) return;
  const oli = naytto, u = malli();
  naytto = figure ? { figure, sp: sukupuoli || (u && u.sex) || 'M' } : null;
  if (u) {
    if (naytto) pue(u, naytto.figure, naytto.sp);
    else if (oli && u.figure) pue(u, u.figure, u.sex);
  }
  if (naytto && !raf) raf = requestAnimationFrame(tarkista);
};

function pois() {
  if (!paalla) return;
  nayta(null);
  paalla = false;
  cancelAnimationFrame(raf); raf = 0;
  if (e.updateRoomObjectUserFigure === kaare) { if (omaOminaisuus) e.updateRoomObjectUserFigure = alkup; else delete e.updateRoomObjectUserFigure; }
  if (odottava) paata(tulos('ei', odottava.puuttuu, 'skripti suljettiin ennen vastausta'));
  if (window.puku1161 && window.puku1161.pois === pois) delete window.puku1161;
}
window.puku1161 = { kopioi, palauta, vanha, nayta, pois, yhdista };
return pois;
