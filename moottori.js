// ==UserScript==
// @name         Huoneskriptit (moottori)
// @version      0.8.1
// @match        https://kupla.cc/*
// @grant        none
// ==/UserScript==
// Moottori on pelkkä huoneskriptien LATAAJA. Siinä ei ole yhdenkään huoneen logiikkaa (kp 27.10. 17:04 "ne ei kuulu moottoriin",
// 17:05 "moottori piti olla se koodi joka loadaa scriptit"). Client (roomScripts.ts) hakee tämän tiedoston ja ajaa sen, jos
// // @version on uudempi kuin edellinen ajettu.
//
// Huoneeseen tullessa: hakee huoneet.json:n, ja jos huoneella on skriptejä, hakee ne ja ajaa: new Function('kupla', koodi)(api).
//   Sama sopimus kuin Resin Messenger-moottorissa (client/DarkUI/messenger-scripts/moottori.js), joten skriptit voi myöhemmin
//   siirtää sinne sellaisenaan. Skripti palauttaa funktion (tai olion jolla dispose()), jota kutsutaan kun huoneesta lähdetään.
// 30 s välein (0.7.3, kp 3.11. 18:28; ennen 15 s) missä tahansa huoneessa: muuttunut tai huoneet.json:iin lisätty skripti käynnistetään (versiota ei tarvitse nostaa).
// Tiivisteet (0.8.0): huoneet.json "tiivisteet", ks. koodin kommentti hae-funktion kohdalla.
// 30 s välein aina: uudempi moottori (// @version) ajetaan tämän tilalle.
// Kaikissa huoneissa ajettavat (0.6.2, kp 28.10. 15:07 "tarjoillaan automaattisesti moottorin kautta"): huoneet.json:n ylätason "kaikki": { "skriptit": [polut] }.
//   Ne käynnistetään kerran (avain "*:polku"), huoneen vaihto ei pysäytä niitä, uudelleenkäynnistys vain kun haettu koodi muuttuu,
//   pysäytys kun polku poistuu listasta tai moottori pysähtyy. Moottori ei tiedä niistä mitään muuta: käyttäjälogiikka on skriptissä.
// Verho (0.6.5, I173, kp 28.10. 16:57:06 "verho VAIN huoneissa joilla on huoneskripti" · 16:57:15 myös lobby 656 · 17:50:22 "se piilotettu
//   alue kerkee tosin vilahtaa. verho ei toimi?"): huoneeseen jolla on huoneskriptejä tullessa musta verho pelin kanvaksen päälle (sama
//   paikka kuin 684:n pimeys, UI jää näkyviin) createRoomInstancessa ennen ensimmäistä ruutua. Pois kun skriptit on käynnistetty ja
//   huoneen furnien määrä on pysynyt samana VERHO.vakaa ms (skriptien omat ajastimet ehtivät käsitellä ne), aikaisintaan VERHO.min,
//   viimeistään VERHO.max. Furnit tulevat omana pakettinaan kartan jälkeen, siksi määrän vakaus eikä pelkkä skriptin käynnistys.
//   hs.verho.viimeisin = { huone, ms, syy } (todennus). Huoneet ilman skriptejä: ei verhoa.
// Esikatseluhuoneet (0.6.6, kp 28.10. 19:03 "huonescriptit ei saa feilaa"): pelin RoomPreviewer (katalogi, inventaario) luo oman
//   createRoomInstancen id:llä >= 0x7FFF0000. Moottori luuli sitä huoneen vaihdoksi: 682 pysähtyi 18:56:04 (huone 2147418113) ja
//   esikatselun sulkeutuessa huone oli 0, vaikka kp oli koko ajan 682:ssa. Nyt esikatselu-id:t ohitetaan, ja 15 s tiki korjaa
//   itsensä roomEngine.activeRoomId:stä (pelin oma, -1 kun sessio päättyy) jos huone on silti mennyt ristiin.
// Chat-komennot :pussi ja :showrooms (0.7.0, kp 29.10. 15:0x): ks. koodi, "Chat-komento :hw<N>" -osion jälkeen. Samalla kaappauksella ja
//   samalla sallittu-id-listalla kuin :hw<N>. :pussi N = pussin ulkonäkö (hs.pussiVariantti → kupla683.variantti), :pussi N NIMI = kuiskaus
//   NIMI:lle jonka moottori vastaanottajalla nielee ja toteuttaa, :showrooms = piilotetut huonealueet näkyviin (hs.naytaPiilot).
// Konsolissa: huoneskriptit.ajossa (mitä ajetaan) · huoneskriptit.loki · huoneskriptit.paivita(true) (hae ja käynnistä uudelleen)
(() => {
  const hs = { versio: '0.8.1', huone: 0, ajossa: new Map(), loki: [], pysaytetty: false, kalusteetValmis: 0 };   // versio: myös 0.4.x:n itsepäivitys lukee tämän
  const POHJA = 'https://nipanii.github.io/huone-efektit/';
  const uudempi = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

  // 0.4.x-moottori (miinat moottorin sisällä) pysäytetään: sen ajastimet pois ja window.miina pois, jolloin sen koukut tyhjenevät.
  const m = window.miina; let vanhaPois = false;
  if (m && (m._ajastin || m.ajastin)) { clearInterval(m.ajastin); clearInterval(m._ajastin); clearInterval(m._paivitys); if (window.miina === m) delete window.miina; vanhaPois = true; }

  // Sama tai uudempi moottori jo ajossa -> ei toista kopiota (client ja 0.4.x:n itsepäivitys voivat ajaa saman version kahdesti).
  const ed = window.huoneskriptit;
  if (ed && ed.versio && !ed.pysaytetty) {
    if (!uudempi(hs.versio, ed.versio)) { if (vanhaPois && ed.paivita) ed.paivita(true); return; }
    try { ed.pysayta(); } catch (err) { console.warn('[huoneskriptit] edellisen moottorin pysäytys epäonnistui', err); }
    // 0.7.0: moottorin itsepäivitys ei saa nollata :pussi / :showrooms -valintoja (muistissa vain selainistunnon ajan)
    if (ed.pussiVariantti != null) hs.pussiVariantti = ed.pussiVariantti;
    if (ed.naytaPiilot) hs.naytaPiilot = true;
  }
  window.huoneskriptit = hs;

  // 0.7.2: ei ?t=-ohitusta eikä no-storea. no-cache = selain kysyy joka kerta ETagilla ja Pages vastaa 304 ilman runkoa, kun tiedosto ei
  //   muuttunut (kp 3.11. 18:24; ennen ~280 kB gzip / 15 s / pelaaja, koska haetaan kaikkien huoneiden skriptit). Julkaisu tyhjentää CDN:n.
  // 0.8.0: 304:kin luovuttaa sivulle koko tekstin, joten kaikkien skriptien haku 30 s välein toi sivulle noin 4 Mt tekstiä minuutissa. Nyt haetaan
  //   vain huoneet.json, ja skriptit vasta kun jokin julkaistiin: huoneet.json:n Last-Modified vaihtuu JOKAISESSA julkaisussa (Pages leimaa
  //   kaikki tiedostot), myös silloin kun julkaisija ei päivittänyt tiivisteitä. Siksi mikään työkalu ei voi jättää pelaajaa vanhaan versioon.
  //   Tiiviste (huoneet.json "tiivisteet", tyokalut/tiivisteet.js) kertoo, että haettu sisältö on perillä: CDN voi antaa uuden json:n ennen uutta
  //   skriptiä. Polku haetaan joka kierroksella kuten ennen (0.7.5), kunnes sisältö täsmää tiivisteeseen JA tiedosto on uudesta julkaisusta.
  //   Polku ilman tiivistettä tai väärällä tiivisteellä: haetaan aina kuten ennen, ja uusi sisältö ajetaan.
  const hae = async (polku) => { const v = await fetch(POHJA + polku, { cache: 'no-cache' });
    if (!v.ok) throw new Error('HTTP ' + v.status + ' ' + polku); return v; };
  const haeTeksti = async (polku) => (await hae(polku)).text();
  const leima = (v) => v.headers.get('last-modified');
  // Muisti siirtyy moottorin itsepäivityksessä uudelle moottorille.
  const vanha = ed && ed.muisti;
  //   koodit: polku -> teksti · tiivisteet: polku -> todennettu tiiviste · ajat: polku -> Last-Modified · vanhatAjat: ajat ennen viimeisintä julkaisua
  const M = hs.muisti = { koodit: new Map(vanha && vanha.koodit), tiivisteet: new Map(vanha && vanha.tiivisteet), ajat: new Map(vanha && vanha.ajat),
    vanhatAjat: new Map(vanha && vanha.vanhatAjat), julkaisu: (vanha && vanha.julkaisu) || null, kesken: new Map() };
  const muisti = M.koodit;
  let lista = (ed && ed.lista) || null;
  const sha256 = async (puskuri) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', puskuri))].map(x => x.toString(16).padStart(2, '0')).join('');
  const lataa = async (polku, t) => {
    const v = await hae(polku), aika = leima(v), b = await v.arrayBuffer(), k = new TextDecoder().decode(b), on = t ? await sha256(b) : null;
    if (t && on !== t && muisti.get(polku) !== k) merkitse({ virhe: 'tiiviste ' + polku, viesti: 'odotettu ' + t.slice(0, 12) + ', saatu ' + on.slice(0, 12) });
    muisti.set(polku, k);
    if (t && on === t && aika && aika !== M.vanhatAjat.get(polku)) M.tiivisteet.set(polku, t); else M.tiivisteet.delete(polku);
    if (aika) M.ajat.set(polku, aika);
    return k;
  };
  // Skriptin sisältö: muistista jos tiiviste täsmää, muuten haku (sama polku vain kerran yhtä aikaa). pakota = hae aina.
  const haePolku = (polku, pakota) => {
    const t = ((lista && lista.tiivisteet) || {})[polku];
    if (!pakota && t && M.tiivisteet.get(polku) === t) return Promise.resolve(muisti.get(polku));
    const avain = polku + ' ' + (t || '') + (pakota ? ' !' : '');
    let p = M.kesken.get(avain);
    if (!p) { p = lataa(polku, t).finally(() => M.kesken.delete(avain)); M.kesken.set(avain, p); }
    return p;
  };
  // Muille huone-efektien skripteille (kayttajaskriptit): sama tiivistemuisti ja ilmoitus, kun jotain on julkaistu.
  hs.hae = (polku) => haePolku(polku, false);
  const listaKuuntelijat = new Set();
  hs.onLista = (fn) => { listaKuuntelijat.add(fn); return () => listaKuuntelijat.delete(fn); };
  const merkitse = (rivi) => { rivi.aika = new Date().toTimeString().slice(0, 8); hs.loki.push(rivi); if (hs.loki.length > 200) hs.loki.shift(); };

  const pysaytaSkripti = (avain) => { const s = hs.ajossa.get(avain); if (!s) return; hs.ajossa.delete(avain);
    try { if (s.stop) s.stop(); merkitse({ pysaytetty: avain }); } catch (err) { console.warn('[huoneskriptit] ' + avain + ' pysäytys epäonnistui', err); } };
  const KAIKKI = '*:';   // avainetuliite huoneista riippumattomille skripteille
  const pysaytaKaikki = (myosKaikki) => { for (const k of [...hs.ajossa.keys()]) if (myosKaikki || !k.startsWith(KAIKKI)) pysaytaSkripti(k); };
  const kaynnista = (avain, koodi, r) => {   // r === null: huoneesta riippumaton ("kaikki")
    pysaytaSkripti(avain);
    let stop = null;
    const api = { roomId: r === null ? () => hs.huone : () => r, moottori: hs.versio };
    try { const t = new Function('kupla', koodi)(api);
      stop = typeof t === 'function' ? t : (t && typeof t.dispose === 'function') ? () => t.dispose() : null; merkitse({ kaynnistetty: avain }); }
    catch (err) { console.warn('[huoneskriptit] ' + avain + ' kaatui', err); merkitse({ virhe: avain, viesti: String(err) }); }
    hs.ajossa.set(avain, { koodi, stop });
  };

  // Latausjärjestys (0.8.1): ensin huoneet.json, nykyisen huoneen skriptit ja "kaikki"-skriptit (ajetaan heti). Muiden huoneiden
  //   skriptit haetaan vasta, kun nykyisen huoneen kalusteet ovat latautuneet (RoomEngine.objectsInitialized), hotellinäkymässä
  //   (huone <= 0) tai olemassa olevan 30 s tikin kohdalla (tyhjä huone, jossa objectsInitialized ei koskaan laukea).
  //   "vainOmaHuone"-listan skriptejä (esim. huoneet/zombit-jaettu.js) ei esiladata muihin huoneisiin lainkaan.
  const vainOma = (l = lista) => new Set((l && l.vainOmaHuone) || []);
  const huoneenPolut = (r, l = lista) => (r > 0 && l && l.huoneet && l.huoneet[String(r)] && l.huoneet[String(r)].skriptit) || [];
  const kaikkiPolut = (l = lista) => (l && l.kaikki && l.kaikki.skriptit) || [];
  const muutPolut = (r, l = lista) => {
    const vo = vainOma(l), pois = new Set([...huoneenPolut(r, l), ...kaikkiPolut(l)]), s = new Set();
    for (const h of Object.values((l && l.huoneet) || {}))
      for (const p of (h.skriptit || [])) if (!vo.has(p) && !pois.has(p)) s.add(p);
    return [...s];
  };
  const haePolut = (polut, pakota) => Promise.all([...new Set(polut)].map(p => haePolku(p, pakota).catch(err => { merkitse({ virhe: 'haku ' + p, viesti: String(err) }); })));
  let esilatausOdottaa = false, esilatausPakota = false;
  const esilataa = async (pakota) => {
    if (hs.pysaytetty || !lista) return;
    esilatausOdottaa = false; esilatausPakota = false;
    const mp = muutPolut(hs.huone, lista);
    if (mp.length) await haePolut(mp, pakota);
  };
  const vapautaEsilataus = (syy) => {
    if (!esilatausOdottaa || hs.pysaytetty) return;
    if (syy) merkitse({ esilataus: syy, huone: hs.huone });
    esilataa(esilatausPakota).catch(() => {});
  };
  const haeLista = async () => {
    const v = await hae('huoneet.json'), aika = leima(v), l = JSON.parse(await v.text());
    const julkaistu = !aika || aika !== M.julkaisu;
    if (julkaistu) { M.tiivisteet.clear(); M.vanhatAjat = new Map(M.ajat); M.julkaisu = aika; }   // kaikki todennetaan uudestaan
    const edLista = lista; lista = l;   // haePolku lukee uudet tiivisteet; muisti pysyy vanhana kunnes uusi sisältö on tullut
    hs.lista = lista;
    return { l, julkaistu, eka: !edLista };
  };
  const ilmoitaLista = (julkaistu, eka) => {
    if (julkaistu || eka) for (const f of listaKuuntelijat) try { f(); } catch (err) { merkitse({ virhe: 'lista-kuuntelija', viesti: String(err) }); }
  };
  const aja = (r, pakota, valmis = false) => {
    const polut = huoneenPolut(r, lista);
    const avaimet = new Set(polut.map(p => r + ':' + p));
    for (const k of [...hs.ajossa.keys()]) if (!k.startsWith(KAIKKI) && !avaimet.has(k)) pysaytaSkripti(k);
    // Jos huoneella on vainOmaHuone-skripti jota ei vielä ole muistissa, odotetaan sen tuloa
    // ennen muiden skriptien käynnistystä, jotta huoneet.json:n järjestys säilyy.
    if (!valmis) {
      const vo = vainOma(lista);
      if (polut.some(p => vo.has(p) && !muisti.has(p))) return;
    }
    for (const p of polut) {
      const koodi = muisti.get(p); if (koodi == null) continue;
      const k = r + ':' + p, nyt = hs.ajossa.get(k);
      if (!pakota && nyt && nyt.koodi === koodi) continue;
      kaynnista(k, koodi, r);
    }
  };

  // "kaikki"-skriptit: käynnistetään kerran, uudelleen vain kun koodi muuttuu; poistuneet pysäytetään. Huoneesta riippumaton.
  const ajaKaikki = () => {
    const polut = kaikkiPolut(lista);
    const avaimet = new Set(polut.map(p => KAIKKI + p));
    for (const k of [...hs.ajossa.keys()]) if (k.startsWith(KAIKKI) && !avaimet.has(k)) pysaytaSkripti(k);
    for (const p of polut) {
      const koodi = muisti.get(p); if (koodi == null) continue;
      const k = KAIKKI + p, nyt = hs.ajossa.get(k);
      if (nyt && nyt.koodi === koodi) continue;
      kaynnista(k, koodi, null);
    }
  };

  // Vain uusin haku saa käynnistää: huone voi vaihtua kesken haun, ja 30 s tiki voi osua huoneen vaihdon päälle.
  let kierros = 0;
  const paivita = hs.paivita = async (pakota, salliEsilataus = false) => {
    const oma = ++kierros, r = hs.huone, voimassa = () => oma === kierros && r === hs.huone && !hs.pysaytetty;
    try {
      // Jos lista on jo muistissa ja uuden huoneen skriptejä puuttuu (esilataus kesken tai vainOmaHuone), hae ne heti etusijalla.
      let pikahaku = null;
      if (r > 0 && lista) {
        const hp = huoneenPolut(r, lista);
        if (hp.some(p => !muisti.has(p))) {
          pikahaku = haePolut(hp, pakota).then(() => { if (voimassa()) aja(r, pakota, true); });
        }
      }
      const { l, julkaistu, eka } = await haeLista();
      if (hs.pysaytetty) return true;
      const ensiPolut = [...new Set([...kaikkiPolut(l), ...huoneenPolut(r, l)])];
      await Promise.all([haePolut(ensiPolut, pakota), pikahaku].filter(Boolean));
      if (!hs.pysaytetty) ajaKaikki();
      if (voimassa() && r > 0) aja(r, pakota, true);
      ilmoitaLista(julkaistu, eka);
      if (voimassa()) {
        if (r <= 0 || hs.kalusteetValmis === r || salliEsilataus) await esilataa(pakota);
        else { esilatausOdottaa = true; esilatausPakota = esilatausPakota || !!pakota; }
      }
      return true;
    }
    catch (err) { console.warn('[huoneskriptit] haku epäonnistui', err); merkitse({ virhe: 'haku', viesti: String(err) }); }
  };

  // Huoneen vaihto (0.6.1): pelin oma RoomEngine.createRoomInstance laukaisee, ei kysely (kp 28.10. 11:11 "250ms on just liian
  //   hidas" · "etkä hookkaa jotain pelin omaa actionia triggeriks"). createRoomInstance ajetaan kun huoneen kartta saapuu, ennen
  //   kuin huonetta piirretään, joten muistissa oleva skripti on käynnissä ennen ensimmäistä ruutua. removeRoomInstance pysäyttää.
  //   hs.mitta = ms createRoomInstance-kutsusta skriptien käynnistykseen (todennus).
  const VERHO = hs.verho = { min: 400, vakaa: 400, max: 3000, viimeisin: null, _el: null, _ajastin: 0 };
  const verhoPois = (syy) => { clearInterval(VERHO._ajastin); VERHO._ajastin = 0; const el = VERHO._el; VERHO._el = null; if (!el) return;
    if (syy) VERHO.viimeisin = { huone: el._huone, ms: Math.round(performance.now() - el._t0), syy };
    el.style.opacity = '0'; setTimeout(() => el.remove(), 180); };
  const verhoPaalle = (r) => {
    verhoPois(null);
    const h = ((lista && lista.huoneet) || {})[String(r)] || {};
    const polut = h.skriptit || []; if (!polut.length || h.verho !== true) return;   // 0.7.5 kp 7.11. 11:11 "huoneverho tosiaan vaan halloween huoneisiin ellei eriksee sanota": vain huoneet.json "verho": true (0.7.4: Res 07:24 poisti zen denistä)
    const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; if (!cv || !cv.parentNode) return;
    const el = document.createElement('div'); el._huone = r; el._t0 = performance.now();
    el.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:1;background:#000;opacity:1;transition:opacity .15s';
    cv.parentNode.insertBefore(el, cv.nextSibling); VERHO._el = el;
    const e = window.NitroDevTools && window.NitroDevTools.roomEngine; let ed = -1, vakaaAlkaen = 0;
    VERHO._ajastin = setInterval(() => {
      const nyt = performance.now(), kulunut = nyt - el._t0;
      if (hs.huone !== r || VERHO._el !== el) return verhoPois('huone vaihtui');
      if (kulunut >= VERHO.max) return verhoPois('aikaraja');
      let n = 0; try { n = ((e && e.getRoomObjects(r, 10)) || []).length + ((e && e.getRoomObjects(r, 20)) || []).length; } catch (x) {}
      if (n !== ed) { ed = n; vakaaAlkaen = nyt; return; }
      const vo = vainOma(lista);
      const kaynnissa = polut.every(p => hs.ajossa.has(r + ':' + p) || (!muisti.has(p) && !vo.has(p)));
      if (kaynnissa && kulunut >= VERHO.min && nyt - vakaaAlkaen >= VERHO.vakaa) verhoPois('valmis, furneja ' + n);
    }, 50);
  };
  const esikatselu = r => r >= 0x7FFF0000;   // RoomPreviewer-instanssit, ei oikea huone
  const vaihda = (r) => {
    const t0 = performance.now(); pysaytaKaikki(); hs.huone = r;
    if (r !== hs.kalusteetValmis) hs.kalusteetValmis = 0;
    if (r > 0) { try { verhoPaalle(r); } catch (err) {} } else { kierros++; verhoPois('huoneesta pois'); vapautaEsilataus('hotellinäkymä'); }
    if (r > 0) { if (lista) aja(r, true); hs.mitta = Math.round((performance.now() - t0) * 10) / 10; merkitse({ huone: r, muistista: !!lista, ms: hs.mitta }); paivita(false); }
  };
  const kytke = () => {
    const e = window.NitroDevTools && window.NitroDevTools.roomEngine; if (!e) return false; if (hs._palauta) return true;
    const omaLuo = Object.prototype.hasOwnProperty.call(e, 'createRoomInstance'), omaPoista = Object.prototype.hasOwnProperty.call(e, 'removeRoomInstance'), omaInit = Object.prototype.hasOwnProperty.call(e, 'objectsInitialized');
    const luo = e.createRoomInstance, poista = e.removeRoomInstance, init = e.objectsInitialized;
    const uusiLuo = function (roomId) { const t = luo.apply(this, arguments); try { if (!hs.pysaytetty && !esikatselu(roomId)) vaihda(roomId); } catch (err) { console.warn('[huoneskriptit] huoneen vaihto', err); } return t; };
    const uusiPoista = function (roomId) { try { if (!hs.pysaytetty && roomId === hs.huone) vaihda(0); } catch (err) {} return poista.apply(this, arguments); };
    const uusiInit = typeof init === 'function' ? function (roomIdString) {
      const t = init.apply(this, arguments);
      try {
        const r = parseInt(String(roomIdString).split('_')[0], 10) || 0;
        if (!hs.pysaytetty && r > 0 && !esikatselu(r) && r === hs.huone) { hs.kalusteetValmis = r; vapautaEsilataus('kalusteet valmiit'); }
      } catch (err) { console.warn('[huoneskriptit] objectsInitialized', err); }
      return t;
    } : null;
    e.createRoomInstance = uusiLuo; e.removeRoomInstance = uusiPoista;
    if (uusiInit) e.objectsInitialized = uusiInit;
    hs._palauta = () => {   // vain jos kukaan ei ole kääriytynyt päälle
      if (e.createRoomInstance === uusiLuo) { if (omaLuo) e.createRoomInstance = luo; else delete e.createRoomInstance; }
      if (e.removeRoomInstance === uusiPoista) { if (omaPoista) e.removeRoomInstance = poista; else delete e.removeRoomInstance; }
      if (uusiInit && e.objectsInitialized === uusiInit) { if (omaInit) e.objectsInitialized = init; else delete e.objectsInitialized; }
    };
    const r = e.activeRoomId || 0; if (r > 0 && r !== hs.huone) vaihda(r);   // moottori ladattiin kesken huoneen
    return true;
  };
  const edHuone = ed && ed.huone > 0 ? ed.huone : 0;
  hs.kalusteetValmis = edHuone ? (ed.kalusteetValmis != null ? ed.kalusteetValmis : edHuone) : 0;
  if (!kytke()) merkitse({ virhe: 'koukku', viesti: 'roomEngine puuttui, yritetään 30 s välein' });
  if (edHuone && edHuone === hs.huone) hs.kalusteetValmis = ed.kalusteetValmis != null ? ed.kalusteetValmis : edHuone;
  if (lista) { ajaKaikki(); if (hs.huone > 0) aja(hs.huone, false); }
  if (hs.huone <= 0) paivita(false);
  else if (hs.kalusteetValmis === hs.huone) vapautaEsilataus('itsepäivitys');

  hs._tiki = setInterval(async () => {
    if (hs.pysaytetty) return;
    if (!kytke()) return;
    try { const a = window.NitroDevTools.roomEngine.activeRoomId; if (a > 0 && !esikatselu(a) && a !== hs.huone) { merkitse({ korjattu: 'huone ' + hs.huone + ' -> ' + a }); vaihda(a); } } catch (err) {}
    if (hs.vastaanottoKytke) hs.vastaanottoKytke();   // 0.7.0: :pussi-kuiskauksen vastaanotto, jos yhteys ei ollut vielä valmis latauksessa
    const ok = await paivita(false, true);   // myös tyhjässä huoneessa: uusi huoneet.json-rivi käynnistyy ilman huoneen vaihtoa, ja esilataus vapautuu jos objectsInitialized ei laukea
    // Jos huoneet.json ei auennut, moottori haetaan ilman tiivistettä, jotta rikkinäinen lista ei estä korjausta.
    try { const t = ok ? await haePolku('moottori.js') : await haeTeksti('moottori.js'), v = ((t.match(/\/\/\s*@version\s+([^\r\n]+)/) || [])[1] || '').trim();
      if (v && !hs.pysaytetty && uudempi(v, hs.versio)) { const L = window.huoneEfektiLataaja; if (L) L.koodi = t; (0, eval)(t); console.info('[huoneskriptit] moottori päivitetty', v); } } catch (err) {}
  }, 30000);

  // Chat-komento :hw<N> (0.6.1, kp 28.10. 11:16): vie kp:n, Resin, sonan ja robon Halloween-radalle N. Toimii kaikissa huoneissa, joten kuuluu
  //   moottoriin eikä huoneskriptiin. Sama kaappaus kuin huoneet/684.js:70-86 (Enter ennen pelin käsittelijää, kenttä tyhjennetään,
  //   rivi ei lähde palvelimelle). Sallitut tarkistetaan käyttäjä-id:llä (_sessionDataManager._userId), ei nimellä; muille rivi menee chattiin kuten ennen.
  //   Siirto = pelin oma RoomSessionManager.createSession(huone[, salasana]), sama kuin DaybreakShell.tsx ja nitro/enter-room.js. Ei pakettia käsin.
  //   hs.hw.kuiva = true -> ei siirrä, vain palauttaa tuloksen (testi). Salasanat: hs.hw.salasanat[huone], EI kovakoodattuna (repo on julkinen).
  const HW = hs.hw = { huoneet: { 0: 656, 1: 650, 2: 681, 3: 682, 4: 683, 5: 684, 6: 817 }, sallitut: [1, 281, 282, 245], salasanat: {}, kuiva: false };   // 0.6.3: kaikki 6 rataa (navigaattorihaku owner:sona 28.10.) · 0.6.4: :hw0 = lobby 656 (kp 16:10:33 "lisää robo :hw0 sinne lobbyyn menoon")
  const HW_KOMENTO = /^:hw\s*(\d+)$/i, HW_KENTTA = 'input.nitro-chat-input-control';
  const dvh = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
  const omaId = () => { const re = window.NitroDevTools && window.NitroDevTools.roomEngine, u = dvh(dvh(re, '_sessionDataManager'), '_userId'); return u > 0 ? u : 0; };
  const siirry = (n) => { const id = omaId(); if (!HW.sallitut.includes(id)) return { ok: false, syy: 'ei oikeutta', id };
    const r = HW.huoneet[n]; if (!r) return { ok: false, syy: 'rata ' + n + ': huonetta ei tiedossa', id };
    if (HW.kuiva) return { ok: true, kuiva: true, huone: r, id };
    const sm = dvh(window.NitroDevTools.roomEngine, '_roomSessionManager');
    if (!sm || typeof sm.createSession !== 'function') return { ok: false, syy: 'createSession puuttuu', id };
    sm.createSession(r, HW.salasanat[r] || null); return { ok: true, huone: r, id }; };
  const hwIlmoita = (teksti) => { const d = document.createElement('div'); d.textContent = teksti;
    d.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:99999;pointer-events:none;padding:8px 16px;'
      + 'background:rgba(0,0,0,.75);color:#fff;font:bold 15px sans-serif;border-radius:6px;transition:opacity .4s';
    document.body.appendChild(d); setTimeout(() => { d.style.opacity = '0'; }, 1600); setTimeout(() => d.remove(), 2100); };
  hs.hwKomento = (teksti) => { const m = HW_KOMENTO.exec(String(teksti || '').trim()); return m ? siirry(Number(m[1])) : null; };
  // Chat-komennot (0.7.0): yksi kaappaus, komentotaulukko. :hw<N> käyttäytyy täsmälleen kuten ennen; :pussi ja :showrooms käyttävät samaa
  //   kaappausta, kenttää, tyhjennystä ja sallittu-id-tarkistusta (HW.sallitut), joten uutta kaappausta ei ole. Muille käyttäjille rivi menee chattiin kuten ennen.
  const PUSSI_KOMENTO = /^:pussi\s*(\d+)(?:\s+(\S+))?$/i, NAYTA_KOMENTO = /^:showrooms$/i, PUSSI_VIESTI = /^:pussi\s*(\d+)$/i;
  const KOMENNOT = [
    { re: HW_KOMENTO, aja: (rivi) => {
      const t = hs.hwKomento(rivi); merkitse({ hw: rivi, tulos: JSON.stringify(t) });
      hwIlmoita(t && t.ok ? (t.huone === HW.huoneet[0] ? 'Halloween-lobby -> huone ' : 'Halloween-rata -> huone ') + t.huone : 'Halloween-rata: ' + (t && t.syy)); } },
    { re: PUSSI_KOMENTO, aja: (rivi) => { const m = PUSSI_KOMENTO.exec(rivi), n = Number(m[1]);
      if (m[2]) { const t = hs.pussiLahetaMuille(n, m[2]); merkitse({ pussi: rivi, tulos: JSON.stringify(t) }); hwIlmoita(t.ok ? 'Pussi: vaihtoehto ' + n + ' -> ' + m[2] : 'Pussi: ' + t.syy); }
      else { hs.pussiAseta(n); merkitse({ pussi: rivi }); hwIlmoita('Pussi: vaihtoehto ' + n); } } },
    { re: NAYTA_KOMENTO, aja: (rivi) => { const v = hs.naytaPiilotVaihda(); merkitse({ showrooms: rivi, naytaPiilot: v }); hwIlmoita(v ? 'Piilohuoneet: näkyvissä' : 'Piilohuoneet: piilossa'); } },
  ];
  const hwKuule = (ev) => {
    if (ev.key !== 'Enter' && ev.key !== 'NumpadEnter') return;
    const el = ev.target; if (!(el instanceof HTMLInputElement) || !el.matches(HW_KENTTA)) return;
    const rivi = (el.value || '').trim(); const k = KOMENNOT.find(x => x.re.test(rivi)); if (!k || !HW.sallitut.includes(omaId())) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true }));
    try { k.aja(rivi); } catch (x) { merkitse({ komentoVirhe: rivi, viesti: String(x) }); hwIlmoita('Komento epäonnistui: ' + x); }
  };
  addEventListener('keydown', hwKuule, true);

  // :pussi (0.7.0, kp 29.10. 15:0x): pussin ulkonäkövaihtoehto huoneeseen 683. Arvo vain muistissa (hs.pussiVariantti = window.huoneskriptit.pussiVariantti,
  //   ei localStorageen), joten se pätee kun 683:een tullaan myöhemmin: 250 ms ajastin syöttää sen window.kupla683.variantti(N):lle aina kun
  //   kupla683 on uusi tai arvo muuttui. 683.js:ää ei muokata; kupla683.variantti puuttuessa vain muistetaan.
  hs.pussiVariantti = hs.pussiVariantti == null ? null : hs.pussiVariantti;
  const PUSSI = hs.pussi = { sovellettu: null, sovellettuArvo: null };
  PUSSI.sovella = () => { const t = window.kupla683, n = hs.pussiVariantti;
    if (n == null || !t || typeof t.variantti !== 'function') return false;
    if (PUSSI.sovellettu === t && PUSSI.sovellettuArvo === n) return false;
    PUSSI.sovellettu = t; PUSSI.sovellettuArvo = n; try { t.variantti(n); } catch (x) { merkitse({ pussi: 'variantti() kaatui', viesti: String(x) }); } return true; };
  hs.pussiAseta = (n) => { hs.pussiVariantti = Number(n); PUSSI.sovella(); return hs.pussiVariantti; };

  // :pussi N NIMI -> toiselle pelaajalle. Lähetys = pelin oma RoomSession.sendWhisperMessage(nimi, teksti, tyyli) (Nitro_Render_V3 session/RoomSession.ts:89-92,
  //   sama jota DarkUI useChatInputWidget.ts:258 kutsuu), ei käsin rakennettua pakettia. Teksti on pelkkä markkeri ":pussi N".
  //   Vastaanotto: pelin chat-viesti kulkee SocketConnection.handleMessages(...) → message.callBack (SocketConnection.ts:1141-1152) → sekä chat-kupla
  //   (RoomChatHandler.ts:14,42) että huonemoottorin suu/ele (RoomMessageHandler.ts:130). Moottori kääriytyy handleMessagesiin täsmälleen kuten
  //   huoneet/682.js:149-170 (toimiva ennakkotapaus: "niellään vain se yksi viesti"), jolloin markkeri-viesti ei koskaan saavu kumpaankaan = ei kuplaa.
  //   Vain sallitun lähettäjän (id roomIndexistä: session.userDataManager.getUserDataByIndex(i).webID) markkeri nielaistaan ja toteutetaan; muiden
  //   saman näköinen viesti menee läpi tavallisena puheena. Omasta kaiusta (palvelin kaiuttaa kuiskauksen lähettäjälle) nielaistaan, ei toteuteta uudestaan.
  //   RAJOITE: kuiskaus/puhe/huuto jakavat saman parserin eikä luokkanimeä voi lukea (minifioituu), joten myös sallitun julkinen ":pussi N" nielaistaisiin.
  const lahettajaId = (indeksi) => { const e = window.NitroDevTools && window.NitroDevTools.roomEngine, sm = e && dvh(e, '_roomSessionManager'), s = sm && sm.getSession && sm.getSession(hs.huone);
    const u = s && s.userDataManager && s.userDataManager.getUserDataByIndex && s.userDataManager.getUserDataByIndex(indeksi); return u ? { id: Number(u.webID) || 0, nimi: String(u.name || '') } : null; };
  hs.pussiLahetaMuille = (n, nimi) => { const id = omaId(); if (!HW.sallitut.includes(id)) return { ok: false, syy: 'ei oikeutta', id };
    const e = window.NitroDevTools && window.NitroDevTools.roomEngine, sm = e && dvh(e, '_roomSessionManager'), s = sm && sm.getSession && sm.getSession(hs.huone);
    if (!s || typeof s.sendWhisperMessage !== 'function') return { ok: false, syy: 'ei huonetta / sendWhisperMessage puuttuu', id };
    s.sendWhisperMessage(String(nimi), ':pussi ' + Number(n), 0); return { ok: true, id, nimi: String(nimi) }; };
  // Vastaanotto, erillään kääreestä testattavaksi: palauttaa true = nielaise viesti.
  hs.pussiViesti = (p) => { if (!p || typeof p.message !== 'string' || typeof p.roomIndex !== 'number') return false;
    const m = PUSSI_VIESTI.exec(p.message.trim()); if (!m) return false;
    const l = lahettajaId(p.roomIndex); if (!l || !HW.sallitut.includes(l.id)) return false;
    if (l.id === omaId()) return true;   // oma kaiku
    hs.pussiAseta(Number(m[1])); merkitse({ pussi: 'vastaanotettu', n: Number(m[1]), lahettaja: l.nimi });
    hwIlmoita('Pussi: vaihtoehto ' + m[1] + ' (lähetti ' + l.nimi + ')'); return true; };
  const yhteysEtsi = () => { const e = window.NitroDevTools && window.NitroDevTools.roomEngine; if (!e) return null; const nahty = new Set(); let c = null;
    const etsi = (o, d) => { if (!o || c || d > 4 || typeof o !== 'object' || nahty.has(o)) return; nahty.add(o);
      if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
      for (const k of Object.getOwnPropertyNames(o)) { const de = Object.getOwnPropertyDescriptor(o, k); if (de && !de.get && de.value && typeof de.value === 'object') etsi(de.value, d + 1); } };
    etsi(dvh(e, '_roomSessionManager'), 0); return c; };
  const VASTAANOTTO = hs.vastaanotto = { yhteys: null, alkup: null, oma: null };
  hs.vastaanottoKytke = () => { try { const c = yhteysEtsi(); if (!c || typeof c.handleMessages !== 'function' || VASTAANOTTO.yhteys === c) return !!c;
    const alkup = c.handleMessages, oma = function (...viestit) {
      if (!hs.pysaytetty && window.huoneskriptit === hs) { try { viestit = viestit.filter(v => !(v && hs.pussiViesti(v.parser))); if (!viestit.length) return; } catch (x) {} }
      return alkup.apply(this, viestit); };
    c.handleMessages = oma; VASTAANOTTO.yhteys = c; VASTAANOTTO.alkup = alkup; VASTAANOTTO.oma = oma; return true; } catch (x) { return false; } };
  hs.vastaanottoPura = () => { const c = VASTAANOTTO.yhteys; if (c && c.handleMessages === VASTAANOTTO.oma) c.handleMessages = VASTAANOTTO.alkup; VASTAANOTTO.yhteys = null; };

  // :showrooms (0.7.0, kp 29.10. 15:0x): piilotetut huonealueet näkyviin omalla koneella testausta varten. Moottori vain pitää lipun ja kertoo siitä;
  //   huoneskripti päättää mitä "piilotettu alue" on (huoneet/682.js). Skriptit voivat lukea hs.naytaPiilot (kysely joka kierroksella) tai tilata
  //   hs.onNaytaPiilot(fn) (kutsutaan heti muutoksessa; palauttaa peruutusfunktion). Lisäksi window-tapahtuma 'huoneskriptit:naytaPiilot' {detail:{nakyvissa}}.
  hs.naytaPiilot = !!hs.naytaPiilot;
  const NAYTA_KUUNTELIJAT = hs._naytaKuuntelijat = new Set();
  hs.onNaytaPiilot = (fn) => { if (typeof fn !== 'function') return () => {}; NAYTA_KUUNTELIJAT.add(fn); return () => NAYTA_KUUNTELIJAT.delete(fn); };
  hs.naytaPiilotAseta = (v) => { hs.naytaPiilot = !!v;
    for (const f of [...NAYTA_KUUNTELIJAT]) try { f(hs.naytaPiilot); } catch (x) { merkitse({ virhe: 'naytaPiilot-kuuntelija', viesti: String(x) }); }
    try { if (typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('huoneskriptit:naytaPiilot', { detail: { nakyvissa: hs.naytaPiilot } })); } catch (x) {}
    return hs.naytaPiilot; };
  hs.naytaPiilotVaihda = () => hs.naytaPiilotAseta(!hs.naytaPiilot);
  hs._pussiAjastin = setInterval(() => { try { PUSSI.sovella(); } catch (x) {} }, 250);
  hs.vastaanottoKytke();

  // Oma hahmo (0.6.7, kp 29.10. 00:15 "Bibble ei näe itteään" · 00:24 "Korjaa se ongelma pysyvästi" · 00:34 "Vastaava bugi ei sit saa
  //   toistua kun tehdään loput huoneet"): huoneskripti ei saa koskaan piilottaa pelaajaa itseltään. 682.js mykisti oman hahmon
  //   (figure_is_muted IGNORED|HIDDEN) kun ownRoomIndex oli vielä -1, koska Daybreak voi lähettää hahmolistan ennen omaa käyttäjätietoa
  //   (IsOwnRoomUser.ts:14-17), eikä palauttanut sitä koskaan. Moottori valvoo tätä nyt kaikille skripteille, joten uusi huoneskripti
  //   ei voi toistaa virhettä: 250 ms välein, kun jokin skripti on ajossa, oman hahmon mykistysbitit nollataan ja visualisoinnin
  //   instanssikohtainen piilotusohitus (updateIgnoreHiddenState, kuten 682:n zombeilla) poistetaan, jolloin pelin oma
  //   AvatarVisualization.updateIgnoreHiddenState laskee näkyvyyden mallista seuraavassa ruudussa.
  //   hs.oma(huone) = oma huoneindeksi myös ennen ownRoomIndexiä (käyttäjä-id tai nimi kuten clientin IsOwnRoomUser), skripteille.
  //   hs.itse = { korjattu, viimeisin, tarkista } (todennus: tarkista() ajaa yhden kierroksen heti).
  //   TAHALLINEN PIILOTUS (0.6.8, kp 00:40 "jos toinen huone haluu piilottaa pelaajan?"): skripti joka OIKEASTI haluaa piilottaa
  //   pelaajan itseltään (näkymättömyys tms.) kutsuu huoneskriptit.itse.salli('<syy>') ennen piilotusta ja itse.kiella() kun loppuu.
  //   Lupa koskee vain sitä huonetta jossa se annettiin ja raukeaa itsestään huoneen vaihtuessa, ettei unohtunut lupa vuoda.
  const MYKKA = 6;   // ObjectAvatarMutedUpdateMessage IGNORED 2 | HIDDEN 4
  const omaArvo = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
  hs.oma = (r) => { const e = window.NitroDevTools && window.NitroDevTools.roomEngine; if (!e || !(r > 0)) return null;
    const sm = omaArvo(e, '_roomSessionManager'), s = sm && sm.getSession && sm.getSession(r); if (!s) return null;
    const i = s.ownRoomIndex; if (i != null && i >= 0) return i;
    const ud = s.userDataManager, sd = omaArvo(e, '_sessionDataManager') || {}, id = Number(sd._userId || 0), nimi = String(sd._name || '').trim().toLowerCase();
    if (!ud || !ud.getUserDataByIndex || (!id && !nimi)) return null;
    for (const o of e.getRoomObjects(r, 100) || []) { const u = o && ud.getUserDataByIndex(o.id);
      if (u && ((id > 0 && Number(u.webID) === id) || (nimi && String(u.name || '').trim().toLowerCase() === nimi))) return o.id; }
    return null; };
  const ITSE = hs.itse = { korjattu: 0, viimeisin: null, sallittu: null };
  ITSE.salli = (syy) => { ITSE.sallittu = { huone: hs.huone, syy: String(syy || 'ei syytä'), aika: new Date().toTimeString().slice(0, 8) }; merkitse({ itse: 'piilotus sallittu', ...ITSE.sallittu }); };
  ITSE.kiella = () => { if (ITSE.sallittu) merkitse({ itse: 'piilotuslupa pois', huone: ITSE.sallittu.huone }); ITSE.sallittu = null; };
  ITSE.tarkista = () => { const r = hs.huone; if (hs.pysaytetty || !(r > 0) || !hs.ajossa.size) return false;
    if (ITSE.sallittu) { if (ITSE.sallittu.huone === r) return false; ITSE.sallittu = null; }
    const e = window.NitroDevTools && window.NitroDevTools.roomEngine, i = hs.oma(r); if (!e || i == null) return false;
    const o = e.getRoomObject(r, i, 100); if (!o || !o.model) return false;
    let m = 0; try { m = o.model.getValue('figure_is_muted') || 0; } catch (x) {}
    const v = o.visualization, ohitus = !!v && Object.prototype.hasOwnProperty.call(v, 'updateIgnoreHiddenState');
    if (!(m & MYKKA) && !ohitus) return false;
    if (m & MYKKA) try { e.updateRoomObjectUserAction(r, i, 'figure_is_muted', m & ~MYKKA); } catch (x) {}
    if (ohitus) try { delete v.updateIgnoreHiddenState; for (const k of Object.keys(v)) if (k.startsWith('__piilo')) delete v[k]; } catch (x) {}
    ITSE.korjattu++; ITSE.viimeisin = { huone: r, indeksi: i, mykistys: m, ohitus, aika: new Date().toTimeString().slice(0, 8) };
    merkitse({ itse: 'oma hahmo palautettu näkyviin', huone: r, mykistys: m, ohitus, skriptit: [...hs.ajossa.keys()].join(' ') });
    // 0.6.9 (kp 29.10. 02:07 "Hahmo ei pysy piilossa ehkä kun lisäsit moottoriin hahmon epäpiilotuksen"): kaukoputki piilotti
    //   oman hahmon tahallaan ja tämä palautti sen 209 ms:ssa hiljaa. Ääneen, jotta seuraava törmäys näkyy konsolista heti.
    console.warn('[huoneskriptit] oma hahmo palautettu näkyviin huoneessa ' + r + ' (mykistys ' + m + (ohitus ? ', ohitus' : '') + '). Ajossa: '
      + [...hs.ajossa.keys()].join(', ') + '. Tahallinen piilotus: huoneskriptit.itse.salli("<syy>") ennen ja itse.kiella() jälkeen.');
    return true; };
  hs._itseAjastin = setInterval(() => { try { ITSE.tarkista(); } catch (x) {} }, 250);

  hs.pysayta = () => { hs.pysaytetty = true; clearInterval(hs._tiki); clearInterval(hs._itseAjastin); clearInterval(hs._pussiAjastin); if (hs.vastaanottoPura) hs.vastaanottoPura(); verhoPois('moottori pysäytetty'); if (hs._palauta) hs._palauta(); pysaytaKaikki(true); removeEventListener('keydown', hwKuule, true);
    if (window.huoneskriptit === hs) delete window.huoneskriptit; };
})();
