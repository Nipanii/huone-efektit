// ==UserScript==
// @name         Kupla chat translator (fi -> en)
// @namespace    https://re-lab.local/kupla
// @match        https://kupla.cc/*
// @run-at       document-idle
// @grant        none
// @version      1.1.2
// @description  :translate toggles English (:translate on / :translate off also work; off disables hover translation too): room chat (Chrome Translator API, locally in your browser) and the game interface (built-in dictionary). Nothing is sent to the server.
// @author       re-lab
// ==/UserScript==
// Pyynto 22.12.2026 02:37-02:41: "translates all finnish messages to english" · "keep same as now" ·
//   "let's add :translate command that toggles it on/off" · ei omaa pysyvaa UI:ta ("turns sloppy easily").
// Vain fi -> en, Chromen oma laitteella ajettava Translator + LanguageDetector. Ei paketteja palvelimelle; ainoa verkkohaku on
// sanakirjatiedosto. Chat-kaannokset muistissa sivun ajan; on/off localStoragessa.
// 1.1.0 (22.12.2026): kayttoliittyma englanniksi sanakirjalla. Sanakirja on erillinen tiedosto samassa kansiossa, nimessa sisallon
//   tiiviste; haetaan kerran ja sailytetaan IndexedDB:ssa. Rakennus: tee.js (kirjoittaa tiedoston nimen tahan skriptiin).
(() => {
  'use strict';
  const VERSIO = '1.1.2';
  const AVAIN = 'kupla-chat-translator';
  const KENTTA = 'input.nitro-chat-input-control';
  const KIELET = { sourceLanguage: 'fi', targetLanguage: 'en' };
  const ALUE = '.nitro-chat-widget, .nitro-chat-pulldown';
  // vain pelaajan teksti: ei "GIF hidden" -rivia eika -nappia
  const TEKSTIT = 'span.message:not([role="status"]), .chat-reply-quote-text';
  // Tunnistin ei lue lyhyita puhekielen riveja suomeksi (mitattu Chrome 159, 22.12.2026: "moi" ar, "joo" hi, "ei oo" nl,
  // "res tuu tänne" fr, "sa oot paras" en). Jarjestys: 1) yksikin listan sana = suomea, 2) tunnistin: fi = suomea, en = ei,
  // 3) a/o-umlaut missa tahansa rivissa = suomea (myos kun tunnistin sanoo en: englanti seassa). Ei varmuusrajaa. Listalla ei ole sanoja jotka ovat myos englantia (on, no, me, sit, sun).
  const SANAT = new Set(('moi moikka moro hei heippa terve joo jep jees ei kiitos kiitti kiva ihan sitten nyt kyl kyllä mitä ' +
    'mita mitäs miks miksi missä missa mihin kuka koska miten millon paljon vaan vai ja että etta jos kun ' +
    'niin noin mä sä mun mulla sulla mulle sulle minä sinä minun sinun hän han tää toi tän ton tässä tos ' +
    'tossa oon oot onko onks ootko ootte oli ollaan tuu tuun tuutko tule mee meen menee mennään haluu ' +
    'haluun haluutko haluatko voi voin voitko voiko saa saanko annatko anna ostan myyn vaihdan huone ' +
    'huoneeseen kaveri hyvä hyva huono tosi vielä viela taas aina koskaan kanssa kaa nähään öitä huomenta ' +
    'iltaa anteeksi sori jaksa tiiä tiedä emt eiku eikö mut mutta siis nii juuh okei juu odota kerro ' +
    'anteeks lopeta ihana ootas kauan lisää lisaa tänne tanne noniin enkuks suomeks suomea ' +
    // sekakieliset rivit (kp 22.12. 03:35, "toinen mappi on aika mid tier update")
    'toinen toiset aika se ne jo tuo noi nuo yks yksi kaks kaksi kolme uus uusi uudet vanha iso pieni paras parempi ' +
    'huonompi hieno siisti melko oikee oikein koko peli mappi kai varmaan ehkä ehka pitää pitaa pitäis pitais ois oisko ' +
    'olis olisi olla olen olet ole tein teet teki tehdä tehda saada saisko vaikka eli eikä eika meidän meidan teidän ' +
    'teidan niitä niita tätä tata sitä sita mikä mika mitään mitaan jotain joku kukaan nii ku sitku kyllä tosiaan ' +
    'aivan liian muuten sentään vähän vahan ihme pelkkä pelkka jälkeen jalkeen ennen ' +
    'kautta kohta heti joskus yleensä yleensa samaa sama').split(' '));

  // Slangi yleiskieleksi VAIN kaantajalle menevaan tekstiin (kp 22.12.2026 03:57). Kuplassa ja vihjeessa nakyy alkuperainen.
  // Vain kokonaiset sanat. Jokainen rivi on koeteltu: tmp/chat-kaantaja/esikoe.js.
  const SLANGI = [
    ['lagaa ku hell', 'lagaa tosi paljon'],
    ['emt ihan sama', 'en minä tiedä, ihan sama'],
    ['emt', 'en minä tiedä'],
    ['oisko sul', 'olisiko sinulla'],
    ['oliks sul', 'oliko sinulla'],
    ['meen nukkuu', 'menen nukkumaan'],
    ['tosi siisti', 'todella hieno'],
    ['suomea', 'suomen kieltä'],
    ['englantia', 'englannin kieltä'],
    ['enkuks', 'englanniksi'],
    ['suomeks', 'suomeksi'],
    ['noniin', 'no niin'],
    ['mappi', 'kartta'], ['mapin', 'kartan'], ['mappia', 'karttaa'], ['mapissa', 'kartassa'], ['mappiin', 'karttaan'], ['mapit', 'kartat'],
    ['onks', 'onko'], ['mis', 'missä'], ['sul', 'sinulla'], ['vaik', 'vaikka'], ['emmä', 'en minä'], ['jotenki', 'jotenkin'],
    ['keru', 'harvinainen esine'], ['kerut', 'harvinaiset esineet'],
  ];
  // "aika" on "melko" vain laatusanan edella; muuten se on aikaa (aika menee, hetki aikaa).
  const AIKA_EDELLA = 'hyvä|hyva|huono|siisti|hieno|kiva|iso|pieni|outo|paha|paljon|vähän|vahan|nopea|hidas|ruma|kaunis|tylsä|hauska|mid|cool|nice|random';
  const sananen = s => new RegExp('(?<![\\p{L}\\p{N}_/.:;@-])(?:' + s + ')(?![\\p{L}\\p{N}_/@-]|\\.\\p{L})', 'giu');
  const SAANNOT = SLANGI.map(([a, b]) => [sananen(a), b]).concat([[sananen('aika(?=\\s+(?:' + AIKA_EDELLA + ')(?![\\p{L}]))'), 'melko']]);
  const yleiskieli = teksti => SAANNOT.reduce((t, [re, b]) => t.replace(re, m => /^\p{Lu}/u.test(m) ? b[0].toUpperCase() + b.slice(1) : b), teksti);

  try { if (window.__kuplaChatKaantaja) window.__kuplaChatKaantaja.pois(); } catch (e) { console.warn('[translator]', e); }

  let paalla = false, sukupolvi = 0, kaantaja = null, tunnistin = null, ilmoitus = null, ajastin = 0, ruutu = 0, poissa = false;
  const solmut = new WeakMap();        // tekstisolmu -> { alku, kaannos }
  const kaannokset = new Map();        // lahdeteksti -> kaannos tai Promise
  const suomiko = new Map();           // koko viesti -> boolean tai Promise

  // Kaannetyn rivin lopussa pieni FI-merkki (pyynto 22.12.2026 03:16-03:22). Vain tyyli, ei uusia elementteja eika tekstia kuplaan.
  const tyyli = document.createElement('style');
  tyyli.id = 'kupla-translator-tyyli';
  // kuvio eika kirjaimet: kursiivi ja fontin pyoristys eivat vaikuta (kp 22.12. 03:45); 14x10 px, kirjaimet 6 px, marginaali 2 px ylos ja alas
  tyyli.textContent = 'span.message[data-kk-tr]::after{content:"";display:inline-block;width:14px;height:10px;margin-left:4px;border-radius:3px;vertical-align:-1px;background:rgba(0,0,0,.45) url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2014%2010%22%20shape-rendering%3D%22crispEdges%22%3E%3Cpath%20fill%3D%22%23fff%22%20d%3D%22M3%202h5v2H5v1h2v1H5v2H3zM9%202h2v6H9z%22%2F%3E%3C%2Fsvg%3E") 0 0/14px 10px no-repeat}';
  tyyli.textContent += '.bubble-container[data-kk-alku] span.message[data-kk-tr]::after{opacity:.25}';
  document.head.appendChild(tyyli);

  const tallenna = v => { try { localStorage.setItem(AVAIN, v); } catch (e) {} };
  // ':translate off' (kp 27.12.2026 14:43): myos hiirikaannos pois. Pelkka ':translate' jattaa sen (arvo 'off').
  const kaikkiPois = () => { try { return localStorage.getItem(AVAIN) === 'off-all'; } catch (e) { return false; } };
  const haluttu = () => { try { return localStorage.getItem(AVAIN) === 'on'; } catch (e) { return false; } };

  // Ohimeneva ilmoitus chat-kentan ylapuolella (sama tapa kuin komennot.user.js:n ja kayttajaskriptit.js:n ilmoitus).
  const ilmoita = (teksti, ms) => {
    clearTimeout(ajastin);
    if (!ilmoitus || !ilmoitus.isConnected) {
      ilmoitus = document.createElement('div');
      ilmoitus.id = 'kupla-translator-toast';
      const r = document.querySelector(KENTTA)?.getBoundingClientRect();
      ilmoitus.style.cssText = 'position:fixed;z-index:99999;padding:4px 10px;border-radius:6px;background:rgba(20,20,30,.9);color:#fff;font:12px sans-serif;pointer-events:none;'
        + (r && r.width ? 'left:' + Math.round(r.left) + 'px;bottom:' + Math.round(innerHeight - r.top + 14) + 'px' : 'left:50%;bottom:64px;transform:translateX(-50%)');
      document.body.appendChild(ilmoitus);
    }
    ilmoitus.textContent = teksti;
    if (ms) ajastin = setTimeout(() => ilmoitus?.remove(), ms);
  };

  // muistiin vain onnistunut tulos; virhe poistaa rivin, joten seuraava kerta yrittaa uudestaan
  const muistista = (kartta, avain, tee) => {
    let v = kartta.get(avain);
    if (v === undefined) {
      v = tee().then(x => { kartta.set(avain, x); return x; }, e => { kartta.delete(avain); throw e; });
      kartta.set(avain, v);
    }
    return v;
  };

  const onSuomea = teksti => {
    const sanat = teksti.toLowerCase().match(/\p{L}+/gu);
    if (!sanat) return false;
    if (sanat.some(s => SANAT.has(s)) || /[äö]/i.test(teksti)) return true;
    return muistista(suomiko, teksti, () => tunnistin.detect(teksti).then(r => r[0]?.detectedLanguage === 'fi'));
  };

  // Hiiri kaannetyn kuplan paalle: alkuperainen nakyviin 3 s ajaksi (kp 22.12.2026 04:02, "kun hiiri menee paalle nakee original
  // 3s ajan"). LEPO = mita kuplassa nakyy muuten; 'alku' kaantaisi suunnan (idea I389, ei pyydetty).
  const LEPO = 'kaannos';
  const HOVER_MS = 3000;
  const HOVER = LEPO === 'alku' ? 'kaannos' : 'alku';
  const nakyma = new WeakMap();        // kupla -> 'alku' | 'kaannos'
  const hoverit = new Map();           // kupla -> ajastin
  const varattavat = new Set();
  let varausRuutu = 0;
  const kaannetyt = kupla => [...kupla.querySelectorAll('[data-kk-tr]')].flatMap(tekstisolmut).filter(n => solmut.has(n));
  const aseta = (kupla, mika) => {
    for (const n of kaannetyt(kupla)) {
      const s = solmut.get(n), toinen = mika === 'alku' ? 'kaannos' : 'alku';
      if (n.nodeValue === s[toinen]) n.nodeValue = s[mika];
    }
  };
  const nayta = (kupla, mika) => {
    nakyma.set(kupla, mika);
    aseta(kupla, mika);
    kupla.toggleAttribute('data-kk-alku', mika === 'alku');   // FI-merkki himmenee
  };
  // Varataan kuplalle isomman tekstin koko heti kaannettaessa, joten vaihto ei liikuta mitaan (client asettelee kuplat
  // uudestaan aina kun koko muuttuu). Kaikki odottavat kuplat kerralla: kaksi asettelua, ei kahta per kupla.
  const varaa = () => {
    varausRuutu = 0;
    const lista = [...varattavat].filter(k => k.isConnected).map(k => ({ k, b: k.querySelector('.chat-bubble') })).filter(x => x.b);
    varattavat.clear();
    for (const x of lista) { x.b.style.minWidth = x.b.style.minHeight = ''; }
    const mitta = mika => {
      lista.forEach(x => aseta(x.k, mika));
      return lista.map(x => { const c = getComputedStyle(x.b); return [parseFloat(c.width) || 0, parseFloat(c.height) || 0]; });
    };
    const a = mitta('alku'), b = mitta('kaannos');
    lista.forEach((x, i) => {
      aseta(x.k, nakyma.get(x.k) || LEPO);
      const w = Math.max(a[i][0], b[i][0]), h = Math.max(a[i][1], b[i][1]);
      if (w && h) { x.b.style.minWidth = Math.ceil(w) + 'px'; x.b.style.minHeight = Math.ceil(h) + 'px'; }
    });
    if (lista.some(x => x.k.closest('.nitro-chat-pulldown'))) asetteleHistoria();
  };
  // :translate POIS: kupla suomeksi, hiiri nayttaa kaannoksen 3 s (kp 22.12.2026 04:08). Kaannetaan vasta hoverista, ja
  // levossa kuplaan ei jaa mitaan. Pidempi kaannos kasvattaa kuplaa nuo 3 s: tilaa ei voi varata kaantamatta etukateen.
  const kurkistukset = new Map();      // kupla -> { ajastin, solmut: [[el, n, alku, kaannos]] }
  let odottaaElea = false;
  const tue = () => 'Translator' in self && 'LanguageDetector' in self;
  const hae = () => Promise.all([
    kaantaja || LUO(() => Translator.create(KIELET)),
    tunnistin || LUO(() => LanguageDetector.create()),
  ]).then(([a, b]) => { kaantaja = kaantaja || a; tunnistin = tunnistin || b; });
  // Mallin lataus vaatii kayttajan eleen, hiiren vienti ei kelpaa: ladataan seuraavasta klikkauksesta tai nappaimesta.
  const ele = () => {
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    eleKuuntelu(false);
    hae().catch(e => console.warn('[translator]', e));
  };
  const eleKuuntelu = paalle => {
    if (paalle === odottaaElea) return;
    odottaaElea = paalle;
    for (const t of ['mousedown', 'keydown']) (paalle ? addEventListener : removeEventListener)(t, ele, true);
  };
  const mallitValmiina = async () => {
    if (kaantaja && tunnistin) return true;
    const tila = await Promise.all([Translator.availability(KIELET), LanguageDetector.availability()]);
    if (tila.every(t => t === 'available')) { await hae(); return true; }
    return tila.includes('unavailable') ? false : null;
  };
  const kurkistusPois = kupla => {
    const k = kurkistukset.get(kupla);
    if (!k) return;
    kurkistukset.delete(kupla);
    clearTimeout(k.ajastin);
    for (const [el, n, alku, kaannos] of k.solmut) {
      if (n.nodeValue === kaannos) n.nodeValue = alku;
      solmut.delete(n);
      el.removeAttribute('data-kk-tr');
    }
  };
  const kurkistuksetPois = () => [...kurkistukset.keys()].forEach(kurkistusPois);
  const kurkkaa = async kupla => {
    if (!tue()) return;
    const vanha = kurkistukset.get(kupla);
    if (vanha) {
      if (vanha.ajastin) { clearTimeout(vanha.ajastin); vanha.ajastin = setTimeout(kurkistusPois, HOVER_MS, kupla); }
      return;
    }
    const osat = [...kupla.querySelectorAll(TEKSTIT)].flatMap(el => tekstisolmut(el).map(n => [el, n, n.nodeValue]));
    const koko = osat.map(o => o[2]).join(' ').trim();
    if (!koko) return;
    const k = { ajastin: 0, solmut: [] };
    kurkistukset.set(kupla, k);
    const voimassa = () => !poissa && !paalla && !kaikkiPois() && kurkistukset.get(kupla) === k && kupla.isConnected;
    try {
      const valmiina = await mallitValmiina();
      if (valmiina === null) {
        // malli puuttuu: vain selvasti suomenkielinen kupla pyytaa latauksen
        const sanat = koko.toLowerCase().match(/\p{L}+/gu) || [];
        if (voimassa() && (/[äö]/i.test(koko) || sanat.some(s => SANAT.has(s)))) eleKuuntelu(true);
      }
      if (!valmiina || !voimassa() || !await onSuomea(koko)) { if (kurkistukset.get(kupla) === k) kurkistukset.delete(kupla); return; }
      const kaannetyt = await Promise.all(osat.map(([, , alku]) => muistista(kaannokset, alku.trim(), () => kaantaja.translate(yleiskieli(alku.trim())))));
      if (!voimassa()) return;
      osat.forEach(([el, n, alku], i) => {
        const valmis = alku.match(/^\s*/)[0] + kaannetyt[i].trim() + alku.match(/\s*$/)[0];
        if (n.nodeValue !== alku || runko(valmis) === runko(alku)) return;
        el.setAttribute('data-kk-tr', 'ei');
        solmut.set(n, { alku, kaannos: valmis });
        n.nodeValue = valmis;
        k.solmut.push([el, n, alku, valmis]);
      });
      if (k.solmut.length) k.ajastin = setTimeout(kurkistusPois, HOVER_MS, kupla);
      else kurkistukset.delete(kupla);
    } catch (e) {
      kurkistukset.delete(kupla);
      console.warn('[translator] hover', e);
    }
  };
  const hiiri = ev => {
    const kupla = ev.target.closest?.('.bubble-container');
    if (!kupla || !kupla.closest(ALUE) || kupla.contains(ev.relatedTarget)) return;
    if (!paalla) { if (!kaikkiPois()) kurkkaa(kupla); return; }
    if (!kupla.querySelector('[data-kk-tr]')) return;
    clearTimeout(hoverit.get(kupla));
    nayta(kupla, HOVER);
    hoverit.set(kupla, setTimeout(() => { hoverit.delete(kupla); nayta(kupla, LEPO); }, HOVER_MS));
  };
  const hoveritPois = () => {
    cancelAnimationFrame(varausRuutu); varausRuutu = 0; varattavat.clear();
    hoverit.forEach(clearTimeout); hoverit.clear();
    for (const kupla of document.querySelectorAll('.bubble-container')) {
      nakyma.delete(kupla); kupla.removeAttribute('data-kk-alku');
      const b = kupla.querySelector('.chat-bubble');
      if (b) b.style.minWidth = b.style.minHeight = '';
    }
  };
  addEventListener('mouseover', hiiri, true);

  // Kuplan korkeus muuttui historiassa: clientin pulldown asettelee uudelleen kun siella latautuu kuva
  // (ChatHistoryPulldownView.tsx:905-937). Live-kuplat hoitaa clientin oma ResizeObserver.
  const asetteleHistoria = () => {
    if (ruutu) return;
    ruutu = requestAnimationFrame(() => {
      ruutu = 0;
      const pohja = document.querySelector('.chat-pulldown-canvas'); if (!pohja) return;
      const kuva = document.createElement('img'); kuva.style.display = 'none';
      pohja.appendChild(kuva); kuva.dispatchEvent(new Event('load')); kuva.remove();
    });
  };

  // Vain tekstisolmut vaihtuvat: emojikuvat, linkit ja @-maininnat jaavat paikalleen.
  const tekstisolmut = el => {
    const tulos = [], kavelija = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = kavelija.nextNode());) if (!n.parentElement.closest('a') && /\p{L}/u.test(n.nodeValue)) tulos.push(n);
    return tulos;
  };
  const lahde = n => { const s = solmut.get(n); return s && s.kaannos === n.nodeValue ? s.alku : n.nodeValue; };

  const runko = t => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const vaihda = (el, n, alku, kaannos) => {
    const kupla = el.closest('.bubble-container');
    if (n.nodeValue !== alku) return;
    const valmis = alku.match(/^\s*/)[0] + kaannos.trim() + alku.match(/\s*$/)[0];
    if (runko(valmis) === runko(alku)) return;   // vain isot kirjaimet tai valimerkit muuttuivat: rivi jatetaan rauhaan
    if (!el.hasAttribute('data-kk-tr') && kupla) el.setAttribute('data-kk-tr', 'ei');
    if (!el.hasAttribute('data-kk-tr')) {
      el.setAttribute('data-kk-tr', el.hasAttribute('title') ? 'title' : '');
      if (el.hasAttribute('title')) el.setAttribute('data-kk-title', el.getAttribute('title'));
      el.setAttribute('title', el.textContent);
    }
    solmut.set(n, { alku, kaannos: valmis });
    if (!kupla || (nakyma.get(kupla) || LEPO) === 'kaannos') n.nodeValue = valmis;
    if (kupla) {
      varattavat.add(kupla);
      if (!varausRuutu) varausRuutu = requestAnimationFrame(varaa);
      return;
    }
    if (el.closest('.nitro-chat-pulldown')) asetteleHistoria();
  };

  const kasittele = el => {
    if (!paalla) return;
    const lista = tekstisolmut(el);
    const kupla = el.closest('.bubble-container');
    const uudet = lista.filter(n => {
      const s = solmut.get(n);
      return !s || (s.kaannos !== n.nodeValue && !(s.alku === n.nodeValue && nakyma.get(kupla) === 'alku'));
    });
    if (!uudet.length) return;
    // React kirjoitti sisallon uudestaan: vihje otetaan uudesta alkuperaisesta
    if (uudet.length === lista.length && el.hasAttribute('data-kk-tr')) palautaVihje(el);
    const koko = lista.map(lahde).join(' ').trim();
    const oma = sukupolvi, jatka = () => paalla && oma === sukupolvi;
    const kaanna = () => {
      for (const n of uudet) {
        const alku = n.nodeValue, avain = alku.trim();
        const t = muistista(kaannokset, avain, () => kaantaja.translate(yleiskieli(avain)));
        if (typeof t === 'string') vaihda(el, n, alku, t);
        else t.then(x => { if (jatka()) vaihda(el, n, alku, x); }, e => console.warn('[translator] translate', e));
      }
    };
    const fi = onSuomea(koko);
    if (fi === true) kaanna();
    else if (fi !== false) fi.then(x => { if (x && jatka()) kaanna(); }, e => console.warn('[translator] detect', e));
  };

  const kuplat = kupla => { if (kupla.closest(ALUE)) kupla.querySelectorAll(TEKSTIT).forEach(kasittele); };

  // Vain lapsimuutokset: omat muutokset (nodeValue, title) eivat herata havainnoijaa, joten silmukkaa ei synny.
  const havainnoija = new MutationObserver(muutokset => {
    const loydot = new Set();
    for (const m of muutokset) {
      const k = m.target.closest?.('.bubble-container');
      if (k) { loydot.add(k); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches('.bubble-container')) loydot.add(n);
        else n.querySelectorAll('.bubble-container').forEach(x => loydot.add(x));
      }
    }
    loydot.forEach(kuplat);
  });

  function palautaVihje(el) {
    if (el.getAttribute('data-kk-tr') === 'ei') { el.removeAttribute('data-kk-tr'); return; }
    if (el.getAttribute('data-kk-tr') === 'title') el.setAttribute('title', el.getAttribute('data-kk-title'));
    else el.removeAttribute('title');
    el.removeAttribute('data-kk-tr'); el.removeAttribute('data-kk-title');
  }

  const sammuta = () => {
    paalla = false; sukupolvi++;
    uiPalauta();
    havainnoija.disconnect();
    hoveritPois();
    let historia = false;
    for (const el of document.querySelectorAll('[data-kk-tr]')) {
      for (const n of tekstisolmut(el)) n.nodeValue = lahde(n);
      palautaVihje(el);
      if (el.closest('.nitro-chat-pulldown')) historia = true;
    }
    if (historia) asetteleHistoria();
  };

  // ===== Muu kayttoliittyma: VAIN sanakirja (ei konekaannosta). Teksti vaihtuu vain kun se on sanakirjassa tasmalleen
  // (tai sopii kirjastoon lahteesta poimittuun muuttujamalliin); muu jaa suomeksi. Pelaajan teksti ei koskaan muutu.
  const ATTRIT = ['title', 'placeholder', 'aria-label'];
  // koko alipuu ohi, myos vihjeet (vihje voi olla pelaajan teksti)
  const OHI = 'script, style, noscript, svg, canvas, .nitro-chat-widget, .nitro-chat-pulldown, #kupla-translator-toast, ' +
    '.nitro-stickie, .nitro-layout-trophy, .nitro-gift-opening, .kmt-vq, td.name-column, td.owner-column';
  // tekstia ei muuteta (vihjeet saa kaantaa): pelaajien tekstit ja nimet, komponentit DarkUI:n lahteesta (main-live 22.12.2026)
  const EI = [
    'textarea', '[contenteditable]:not([contenteditable="false"])',
    // yksityis- ja ryhmaviestit, chat-historia, kelluva chat
    '.kmt-vr', '.kmt-vk b', '.kmt-lainaus b', '.kmt-lainaus span', '.km-sys-text', '.km-name', '.km-nm', '.km-who', '.km-profile-link',
    '.km-mention-room', '.km-mh-title b', '[class*="messages-group-"]', '.nitro-friends-messenger .text-break', 'optgroup option',
    '.nitro-friends-messenger .friend-head', '.klc-rows', '.klc-text', '.klc-label b', '.klc-room-title', '.klc-room-list button', '.klc-tabs button', '.klc-quote', '.klc-head', '.klc-room-name', '.klc-look-name',
    '.bubble-container', '.chat-history-entry span.message', '.chat-history-reply-excerpt', '.chat-history-reply-name',
    '.chat-history-room-link', '.chat-history-session-divider', '.nitro-chat-reply-card-name',
    // foorumi, opas, ilmoitukset
    '.kf-forum-message', '.kf-forum-thread-title', '.group-forum-message-author', '.group-forum-message-text',
    '.kf-forum-message-author-name', '.nitro-guide-tool', '.mention-bubble-room', '.mention-bubble-message',
    '.ui-update-notification-message', '.nitro-help .layout-grid-item',
    // nimet, mottot, ryhmat, huoneet
    '.username', '.friend-username', '.hfl-friend-name', '.hfl-request-name', '.hfl-search-name', '.kp-name', '.motto-content',
    '.motto-input', '.nitro-infostand .icon-none ~ div', '.group-description', '.group-information .fw-bold', '.member-list-item',
    '.nitro-room-tools-info', '.nitro-room-info .d-inline.text-white', '.hud-room-card__text h1', '.hud-room-card__text a', '.navigator-item',
    '.nav-discovery__copy strong', '.nav-discovery__copy small', '.nav-discovery__home-picker', '.hv-room__copy strong',
    '.hv-room__copy small', '.hv-village__home-picker', '.builder-room', '.legacy-rooms__row-copy strong',
    '.legacy-rooms__review-message', '.owner-select-container option', '.kuplafix-welcome-friend-name',
    '.kuplafix-welcome-row-main', '.kuplafix-welcome-row strong', '.kuplafix-welcome-muted', '.kuplafix-welcome-room-name',
    '.kuplafix-mention-row-room', '.lotto-winner-name', '.stranger-reveal-name', '.outfit-contest__podium-name',
    '.hub-outfit-contest__name', '.rare-book-owner-chip', '.rare-tracker__bubble-name', '.gotchi-switcher-name',
    // pelaajien tekemat sisallot
    '.wired-leaderboard', '.wired-leaderboard__user', '.nitro-habbo-poll__headline', '.nitro-habbo-poll__text',
    '.nitro-habbo-poll__content label', '.support-board__ticket strong', '.support-board__details h2',
    '.support-board__description', '.support-board__comment', '.staff-desk-chatlog', '.playlist-container', '.visit-paper p',
    '.visit-paper strong', '.signature-row', '.ks-name', '.ks-room', '.ks-soapstone', '.ks-detail', '.kupla-radio-song',
    '.kupla-radio-artist', '.kupla-radio-songs-text', '.kupla-radio-toast-text',
    // 22.12.2026 katselmus (census.js): komponentit joiden pelaajan tekstia datatarkistus ei varmasti nae
    '.gift-message', '.chest-description-text', '.menu-header', '.list-container', '.nitro-mannequin .fw-bold', '.wordquiz-question',
    '.animate__fadeInDown > div:nth-child(2)', '.gotchi-talk__speech', '.hut-parrot__lines span', '.hut-row__text b', '.gotchi2-room-card h3',
    '.gotchi2-room-card p', '.bazaar-gotchi-name', '.room-builder__row-head strong', '.copy-stack__preview li', '.room-corner-tool__active p',
    '[class*="wired-link"] td', '.wired-link__summary', '.kuplayer-chat-line', '.kuplayer-media-title', '.kuplayer-media-by',
    '.kuplayer-queue-item', '.kp-row b', '.kupla-recap-room-card', '.kr-rank-list__name', '.kupla-recap-word-chip',
    '.kupla-recap-word-card__badge', '.kr-choices button', '.kupla-recap-persona-card strong', '.builder-card__room-row',
    '.builder-card select option', '.infostand-entry-row', '.workshop-remove-dialog h2', '.workshop-remove-dialog label',
    '.kf-forum-card-title', '.kf-forum-card-description', '.ks-market-name',
    // 27.12.2026 katselmus (poker, avatar-editor, pokemon, catalog, support-tools, wired, muut)
    '.poker-seat b', '.poker-tourney-roster b', '.poker-tourney-table td:nth-child(2)',
    '.legacy-looks__identity', '.outfit-contest__theme p',
    '.pokemon-leaderboard-name', '.pokemon-battle-log-line i',
    '.k-cat-palette-trigger', '.k-cat-palette-opt span',
    '.support-leaderboards__player strong', '.definition-change-detail-title b', '.definition-change-reason-quote',
    '.definition-change-history li b', '.definition-change-history li q', '.hotel-diary__row b',
    '.hotel-diary__entry p', '.staff-desk-detail blockquote', '.staff-desk-link',
    '.poll-manager-response header strong', '.poll-manager-response ol li p',
    '.wired-inspect-subject', '.wired-inspect-table tbody tr:not(.wired-inspect-empty) td',
    '.nitro-wired__variable-picker-row-label', '.wired-menu-subtitle',
    '.wired-menu-table-wrap tbody tr td:first-child', '.wired-menu-table-wrap tbody tr td:nth-child(4)',
    '.k-chips .k-chip', '.nitro-widget-doorbell .striped-children .g-col-6:first-child',
    '.nitro-chat-cmd-option > span:first-child', '.kr-commands__name',
    '.kuplafix-mentions-mute-row span', '.kuplafix-mention-row-heading strong',
    '.kuplafix-mention-row-message', '.km-mention-text', '.kuplafix-welcome-friend-room',
  ].join(', ');
  // EI:n sisalla oleva clientin oma teksti (ei koskaan pelaajan): aktiivisuusrivi navigaattorin huonekortissa
  const VAPAA = '.navigator-item .navigator-activity-label:not(.kuplayer)';
  // ja yksittaiset clientin varatekstit suojatun alueen sisalla; datatarkistus koskee naitakin
  const VARATEKSTIT = [['.navigator-item', 'Ei kuvausta']];

  const uiSolmut = new WeakMap();      // tekstisolmu -> { alku, kaannos }
  const uiAttrit = new WeakMap();      // elementti -> { attribuutti: { alku, kaannos } }
  const koskettu = new Set();          // WeakRef muutettuihin, myos irrotettuihin, palautusta varten
  const viitteet = new WeakMap();
  const vapautus = new FinalizationRegistry(r => koskettu.delete(r));
  let uiPaalla = false;

  // --- sanakirja ---
  const SANAKIRJA_NIMI = 'kaantaja-sanakirja.5790ab3090bcc8e9.json';
  const SANAKIRJA_POHJA = window.__kuplaSanakirjaPohja || 'https://nipanii.github.io/huone-efektit/kayttajat/kaantaja/';
  const tauko = () => new Promise(r => setTimeout(r));
  // IndexedDB: yksi rivi, avaimena tiedoston nimi. Virhe kannassa ei esta: silloin haetaan verkosta.
  const kanta = (tila, tee) => new Promise((ok, ei) => {
    const avaus = indexedDB.open('kupla-translator', 1);
    avaus.onupgradeneeded = () => avaus.result.createObjectStore('sanakirja');
    avaus.onerror = () => ei(avaus.error);
    avaus.onsuccess = () => {
      const db = avaus.result, t = db.transaction('sanakirja', tila), pyynto = tee(t.objectStore('sanakirja'));
      t.oncomplete = () => { db.close(); ok(pyynto.result); };
      t.onabort = t.onerror = () => { db.close(); ei(t.error); };
    };
  });
  const sanakirjaTeksti = async () => {
    try {
      const v = await kanta('readonly', s => s.get(SANAKIRJA_NIMI));
      if (typeof v === 'string') return v;
    } catch (e) { console.warn('[translator] cache', e); }
    const v = await fetch(SANAKIRJA_POHJA + SANAKIRJA_NIMI);
    if (!v.ok) throw new Error('HTTP ' + v.status);
    const tavut = await v.arrayBuffer();
    // nimessa on sisallon tiiviste: katkennutta tai vaaraa vastausta ei talleteta
    const tiiviste = [...new Uint8Array(await crypto.subtle.digest('SHA-256', tavut))].map(x => x.toString(16).padStart(2, '0')).join('');
    if (!SANAKIRJA_NIMI.includes('.' + tiiviste.slice(0, 16) + '.')) throw new Error('dictionary hash mismatch');
    const teksti = new TextDecoder().decode(tavut);
    try { await kanta('readwrite', s => { s.clear(); return s.put(teksti, SANAKIRJA_NIMI); }); } catch (e) { console.warn('[translator] cache', e); }
    return teksti;
  };
  // Yksi rivi = yksi pala JSONia; jokaisen jalkeen paasaie vapautetaan.
  const lataaSanakirja = async () => {
    const teksti = await sanakirjaTeksti();
    const yl = { e: new Map(), m: [] }, p = [];
    for (let alku = 0; alku < teksti.length;) {
      let loppu = teksti.indexOf('\n', alku);
      if (loppu < 0) loppu = teksti.length;
      const pala = JSON.parse(teksti.slice(alku, loppu));
      alku = loppu + 1;
      const kohde = pala.i === undefined ? yl : p[pala.i] || (p[pala.i] = { s: pala.s, e: new Map(), m: [] });
      for (const [fi, en] of pala.e || []) kohde.e.set(fi, en);
      for (const x of pala.m || []) kohde.m.push(x);
      await tauko();
    }
    const kokoa = s => ({ tarkat: s.e, mallit: kokoaMallit(s.m), muisti: new Map() });
    yleinen = kokoa(yl);
    await tauko();
    paikalliset = p.map(kokoa);
    paikkaValitsimet = p.map(x => x.s);
  };
  let latausLupaus = null;
  // epaonnistunut haku unohdetaan: seuraava :translate tai sivun lataus yrittaa uudestaan
  const sanakirja = () => latausLupaus || (latausLupaus = lataaSanakirja().catch(e => { latausLupaus = null; throw e; }));
  const normi = t => t.replace(/\\[nr]/g, ' ').trim().replace(/\s+/g, ' ');
  const PM = /(\{\d+\}|%[A-Za-z0-9_.]+%)/;
  const kokoaMallit = lista => {
    const kaikki = lista.map(([fi, en]) => {
      const osat = fi.split(PM), nimet = [];
      let re = '', pituus = 0;
      osat.forEach((o, i) => {
        if (i % 2) {
          nimet.push(o);
          // sanaan liimattu muuttuja (paate "viesti{1}") ei saa niella lausetta
          const liimattu = /\p{L}$/u.test(osat[i - 1]) || /^\p{L}/u.test(osat[i + 1] || '');
          re += liimattu ? '(\\S*?)' : '(.+?)';
        } else { re += o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); pituus += o.length; }
      });
      return { re: new RegExp('^' + re + '$'), nimet, en, alku: osat[0].slice(0, 2), pituus,
        eka: osat[0], vika: osat[osat.length - 1], ydin: osat.reduce((p, o, i) => i % 2 || o.length <= p.length ? p : o, '') };
    }).sort((a, b) => b.pituus - a.pituus);
    const korit = new Map(), muut = [];
    kaikki.forEach(x => {
      if (x.alku.length < 2) muut.push(x);
      else (korit.get(x.alku) || korit.set(x.alku, []).get(x.alku)).push(x);
    });
    return { korit, muut };
  };
  let yleinen = null, paikalliset = null, paikkaValitsimet = [], uiSukupolvi = 0;
  const etsi = (s, teksti) => {
    const tarkka = s.tarkat.get(teksti);
    if (tarkka !== undefined) return tarkka;
    let v = s.muisti.get(teksti);
    if (v !== undefined) return v;
    v = null;
    let paras = 0;
    for (const lista of [s.mallit.korit.get(teksti.slice(0, 2)) || [], s.mallit.muut]) {
      for (const x of lista) {
        if (x.pituus <= paras && v !== null) continue;
        // halpa ehto ennen lauseketta: mallin kiinteat osat on pakko loytya tekstista
        if (!teksti.includes(x.ydin) || !teksti.startsWith(x.eka) || !teksti.endsWith(x.vika)) continue;
        const m = x.re.exec(teksti);
        if (!m) continue;
        // saadut arvot sellaisinaan: nimia ja lukuja ei kaanneta
        v = x.en.split(PM).map((o, i) => i % 2 ? (x.nimet.indexOf(o) >= 0 ? m[x.nimet.indexOf(o) + 1] : o) : o).join('');
        paras = x.pituus;
        break;
      }
    }
    s.muisti.set(teksti, v);
    return v;
  };

  // --- onko pelaajan dataa: teksti on sellaisenaan komponentin saaman henkilo-/huonedatan arvo ---
  // loppuosa riittaa: senderUsername, reporterUserName, currentUsername, sourceRoomName, hostName, replyToName...
  const AINA = /(?:user_?name|room_?name|owner_?name|group_?name|guild_?name|chest_?name|motto|(?:added_?by|admin|controller|renter|host|friend|reply_?to|requester|sender|author|creator|actor|picker|target)_?name|event_?(?:name|description)|^_?owner)$/i;
  const NIMIAVAIN = /^_?(?:name|(?:sender|pet|bot|creator|author|target|real|figure|requester|replyTo|visitor|builder)_?name)$/i;
  const TEKSTIAVAIN = /^_?(?:description|room_?description|subject|message|title|text|header|quote)$/i;
  const HENKILOTUNNUS = /^_?(?:(?:user|web|owner|room|flat|group|guild|pet|bot|member|visitor|builder)_?id|owner_?name|creator|author|sender|requester\w*|figure(?:_?string)?|look|motto|species|avatar\w*|created_?at|creator_?\w*|web_?id|user_?type|room_?index|online)$/i;
  const olio = v => v && typeof v === 'object' && !v.$$typeof && !(v instanceof Node) && v !== window && !ArrayBuffer.isView(v);
  let komponentit = new WeakMap(), tyhjennys = false;
  // avaimen nimen luokka muistiin: samat nimet toistuvat tuhansia kertoja
  const avainLuokat = new Map();
  const avainLuokka = a => {
    let v = avainLuokat.get(a);
    if (v === undefined) avainLuokat.set(a, v = (AINA.test(a) ? 1 : NIMIAVAIN.test(a) || TEKSTIAVAIN.test(a) ? 2 : 0) | (HENKILOTUNNUS.test(a) ? 4 : 0));
    return v;
  };
  const poimi = (o, ulos) => {
    // kaverin kirjautumisilmoitus: clientin itse kokoama lause (nimi + vakioteksti), malli sailyttaa nimen
    const laji = o._notificationType;
    if (laji === 'friendonline' || laji === 'friendoffline') return;
    // komentopaletin huone-, kaveri- ja profiilirivit: label on huoneen tai pelaajan nimi
    if (typeof o.key === 'string' && typeof o.label === 'string' && /^[rfp]:/.test(o.key)) ulos.add(normi(o.label));
    const avaimet = Object.keys(o);
    let henkilo = null;
    for (const a of avaimet) {
      const l = avainLuokka(a) & 3, aina = l === 1;
      if (!l) continue;
      const v = o[a];
      if (typeof v !== 'string' || !v.trim()) continue;
      if (!aina) { if (henkilo === null) henkilo = avaimet.some(x => avainLuokka(x) & 4); if (!henkilo) continue; }
      ulos.add(normi(v));
    }
  };
  const tutki = (o, ulos) => {
    if (!olio(o)) return;
    const yksi = v => { if (Array.isArray(v)) v.forEach(x => olio(x) && poimi(x, ulos)); else if (olio(v)) poimi(v, ulos); };
    if (Array.isArray(o)) { yksi(o); return; }
    poimi(o, ulos);
    for (const a of Object.keys(o)) yksi(o[a]);
  };
  const komponentinDataa = f => {
    let s = komponentit.get(f);
    if (s) return s;
    s = new Set();
    komponentit.set(f, s);
    try {
      tutki(f.memoizedProps, s);
      if (typeof f.type === 'function') for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) tutki(h.memoizedState, s);
    } catch (e) { console.warn('[translator] data', e); }
    return s;
  };
  const fiberit = new WeakMap();       // elementti -> Reactin fiber tai null
  const fiberi = el => {
    let f = fiberit.get(el);
    if (f === undefined) {
      const a = Object.keys(el).find(k => k.startsWith('__reactFiber$'));
      f = a ? el[a] : null;
      if (f) fiberit.set(el, f);
    }
    return f;
  };
  // Vain clientin itse piirtama: toisten userscriptien paneeleissa ei ole Reactin kahvaa (paitsi Reactin HTML-sisalto).
  const reactin = el => {
    for (let e = el; e; e = e.parentElement) {
      const f = fiberi(e);
      if (f) return e === el || !!f.memoizedProps?.dangerouslySetInnerHTML;
    }
    return false;
  };
  const onDataa = (el, teksti) => {
    // komponenttien data luetaan kerran per muutoskierros
    if (!tyhjennys) { tyhjennys = true; setTimeout(() => { tyhjennys = false; komponentit = new WeakMap(); }); }
    let e = el;
    while (e && !fiberi(e)) e = e.parentElement;
    for (let f = e && fiberi(e); f; f = f.return) if (komponentinDataa(f).has(teksti)) return true;
    return false;
  };

  // bitit: 1 = koko alipuu ohi, 2 = teksti ei muutu, 4... = paikallinen sanakirja. Muistetaan yhden muutoskierroksen ajan.
  let luokat = new WeakMap();
  const luokka = el => {
    let v = luokat.get(el);
    if (v === undefined) {
      v = (el.parentElement ? luokka(el.parentElement) : 0) | (el.matches(OHI) ? 1 : 0) | (el.matches(EI) ? 2 : 0);
      if (el.matches(VAPAA)) v &= ~2;
      paikkaValitsimet.forEach((s, i) => { if (el.matches(s)) v |= 4 << i; });
      luokat.set(el, v);
    }
    return v;
  };

  const merkitse = o => {
    if (viitteet.has(o)) return;
    const r = new WeakRef(o);
    viitteet.set(o, r); koskettu.add(r); vapautus.register(o, r);
  };
  // ensin halpa sanakirjahaku; luokat ja komponenttien data vasta kun tekstille on kaannos
  const vaihdaUi = (solmu, attr, el) => {
    const nyt = attr ? solmu.getAttribute(attr) : solmu.nodeValue;
    if (nyt === null || (attr ? uiAttrit.get(solmu)?.[attr] : uiSolmut.get(solmu))?.kaannos === nyt) return;
    const teksti = normi(nyt);
    if (!/\p{L}/u.test(teksti)) return;
    const yl = etsi(yleinen, teksti), pk = paikalliset.map(p => etsi(p, teksti));
    if (yl === null && pk.every(x => x === null)) return;
    const l = luokka(el);
    if (l & 1 || (!attr && l & 2 && !VARATEKSTIT.some(([s, t]) => t === teksti && el.closest(s)))) return;
    const i = pk.findIndex((x, i) => x !== null && l & (4 << i)), en = i >= 0 ? pk[i] : yl;
    if (en === null || en === teksti || !reactin(el) || onDataa(el, teksti)) return;
    const valmis = nyt.match(/^\s*/)[0] + en + nyt.match(/\s*$/)[0];
    const tieto = { alku: nyt, kaannos: valmis };
    merkitse(solmu);
    if (attr) {
      const kaikki = uiAttrit.get(solmu) || {};
      kaikki[attr] = tieto; uiAttrit.set(solmu, kaikki);
      solmu.setAttribute(attr, valmis);
    } else { uiSolmut.set(solmu, tieto); solmu.nodeValue = valmis; }
  };
  const uiTeksti = n => {
    const el = n.parentElement;
    // option ilman value-attribuuttia: teksti on myos lomakkeen arvo
    if (el && !(el.tagName === 'OPTION' && !el.hasAttribute('value'))) vaihdaUi(n, null, el);
  };
  const uiAttribuutti = (el, attr) => { if (el.hasAttribute(attr)) vaihdaUi(el, attr, el); };
  const uiElementti = el => ATTRIT.forEach(a => uiAttribuutti(el, a));
  const uiPuu = juuri => {
    if (juuri.nodeType === 3) { uiTeksti(juuri); return; }
    if (juuri.nodeType !== 1 || juuri.closest(OHI)) return;
    uiElementti(juuri);
    const kavelija = document.createTreeWalker(juuri, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      { acceptNode: n => n.nodeType === 1 && n.matches(OHI) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n; (n = kavelija.nextNode());) n.nodeType === 3 ? uiTeksti(n) : uiElementti(n);
  };
  const uiHavainnoija = new MutationObserver(muutokset => {
    luokat = new WeakMap();
    for (const m of muutokset) {
      if (m.type === 'childList') m.addedNodes.forEach(n => n.isConnected && uiPuu(n));
      else if (!m.target.isConnected) continue;
      else if (m.type === 'characterData') uiTeksti(m.target);
      else uiAttribuutti(m.target, m.attributeName);
    }
  });
  // Koko sivun ensimmainen kaannos paloina: yksi 60 Hz kuvaruutu (16 ms) tyota, sitten paasaie vapaaksi.
  const uiKoko = async oma => {
    const solmuLista = [];
    const kavelija = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      { acceptNode: n => n.nodeType === 1 && n.matches(OHI) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n = document.body; n; n = kavelija.nextNode()) solmuLista.push(n);
    let alku = performance.now();
    for (const n of solmuLista) {
      if (oma !== uiSukupolvi) return;
      if (n.isConnected) n.nodeType === 3 ? uiTeksti(n) : uiElementti(n);
      if (performance.now() - alku > 16) { await tauko(); alku = performance.now(); }
    }
  };
  // uiPaalla = kayttaja haluaa kaannoksen; sanakirja voi viela olla matkalla
  const uiPaalle = () => {
    if (uiPaalla) return;
    uiPaalla = true;
    const oma = ++uiSukupolvi;
    sanakirja().then(() => {
      if (oma !== uiSukupolvi) return;
      uiHavainnoija.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIT });
      luokat = new WeakMap();
      return uiKoko(oma);
    }).catch(e => {   // ilman sanakirjaa kayttoliittyma jaa suomeksi; ei ilmoitusta
      if (oma === uiSukupolvi) uiPaalla = false;
      console.warn('[translator] dictionary', e);
    });
  };
  const uiPalauta = () => {
    uiPaalla = false;
    uiSukupolvi++;
    uiHavainnoija.disconnect();
    for (const r of koskettu) {
      const o = r.deref();
      if (!o) continue;
      if (o.nodeType === 3) {
        const s = uiSolmut.get(o);
        if (s && o.nodeValue === s.kaannos) o.nodeValue = s.alku;
        uiSolmut.delete(o);
      } else {
        for (const [a, s] of Object.entries(uiAttrit.get(o) || {})) if (o.getAttribute(a) === s.kaannos) o.setAttribute(a, s.alku);
        uiAttrit.delete(o);
      }
      viitteet.delete(o);
    }
    koskettu.clear();
  };

  // Kutsuttava suoraan nappainpainalluksesta: ensimmainen create() lataa mallin ja vaatii kayttajan eleen.
  const kaynnista = hiljaa => {
    uiPaalle();   // sanakirja ei tarvitse mallia: kayttoliittyma heti
    if (!('Translator' in self) || !('LanguageDetector' in self)) { ilmoita('Translator: Needs desktop Chrome for chat; interface only', 7000); return; }
    kurkistuksetPois(); eleKuuntelu(false);
    paalla = true; const oma = ++sukupolvi;
    const seuranta = nimi => m => m.addEventListener('downloadprogress', e => {
      if (!hiljaa && paalla && oma === sukupolvi && e.loaded < 1) ilmoita('Translator: downloading ' + nimi + ' ' + Math.round(e.loaded * 100) + '%');
    });
    if (!hiljaa) ilmoita('Translator: starting...');
    const k = kaantaja || LUO(() => Translator.create({ ...KIELET, monitor: seuranta('translation model') }));
    const t = tunnistin || LUO(() => LanguageDetector.create({ monitor: seuranta('language detector') }));
    Promise.all([k, t]).then(([a, b]) => {
      kaantaja = a; tunnistin = b;
      if (poissa || !paalla || oma !== sukupolvi) return;
      havainnoija.observe(document.body, { childList: true, subtree: true });
      document.querySelectorAll('.bubble-container').forEach(kuplat);
      if (!hiljaa) ilmoita('Translator ON (Finnish to English). :translate turns it off', 3000);
    }, e => {
      if (oma !== sukupolvi) return;
      paalla = false;
      uiPalauta();
      console.warn('[translator]', e);
      if (!hiljaa) ilmoita('Translator failed: ' + (e?.message || e), 7000);
    });
  };
  function LUO(tee) { try { return tee(); } catch (e) { return Promise.reject(e); } }

  // Enter kaapataan window-capturessa ennen clientia (ChatInputView.tsx:840 kuuntelee documentia), rivi ei lahde palvelimelle.
  const kuule = ev => {
    if (ev.key !== 'Enter' || ev.isComposing) return;
    const el = ev.target;
    if (!(el instanceof HTMLInputElement) || !el.matches(KENTTA)) return;
    const komento = el.value.trim().toLowerCase().replace(/\s+/g, ' ');
    if (![':translate', ':translate on', ':translate off'].includes(komento)) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (ev.repeat) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    // kp 27.12.2026 14:41, 14:43: on = automaattinen paalle, off = kaikki pois, pelkka komento vaihtaa automaattisen
    if (komento === ':translate off') {
      tallenna('off-all');
      kurkistuksetPois(); eleKuuntelu(false);
      if (paalla || uiPaalla) sammuta();
      ilmoita('Translator OFF, hover too. :translate on turns it on', 3000);
    } else if (komento === ':translate on' ? paalla : paalla || uiPaalla) {
      if (komento === ':translate on') { ilmoita('Translator is already ON', 3000); return; }
      sammuta(); tallenna('off'); ilmoita('Auto-translate OFF. Hover a bubble to translate it', 3000);
    } else { tallenna('on'); kaynnista(false); }
  };
  addEventListener('keydown', kuule, true);

  window.__kuplaChatKaantaja = {
    versio: VERSIO,
    pois() {
      poissa = true;
      removeEventListener('keydown', kuule, true);
      removeEventListener('mouseover', hiiri, true);
      kurkistuksetPois(); eleKuuntelu(false);
      sammuta();
      cancelAnimationFrame(ruutu); ruutu = 0;
      clearTimeout(ajastin); ilmoitus?.remove(); tyyli.remove();
      try { kaantaja?.destroy(); tunnistin?.destroy(); } catch (e) {}
      delete window.__kuplaChatKaantaja;
    },
  };

  // Muistettu "on": kaynnistyy itse vain jos mallit ovat jo koneella (muuten tarvitaan uusi :translate).
  if (haluttu()) uiPaalle();
  if (haluttu() && 'Translator' in self && 'LanguageDetector' in self) {
    Promise.all([Translator.availability(KIELET), LanguageDetector.availability()]).then(([a, b]) => {
      if (!poissa && !paalla && haluttu() && a === 'available' && b === 'available') kaynnista(true);
    }, e => console.warn('[translator]', e));
  }
})();
