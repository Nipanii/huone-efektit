// ==UserScript==
// @name         Kupla chat translator (fi -> en)
// @namespace    https://re-lab.local/kupla
// @match        https://kupla.cc/*
// @run-at       document-idle
// @grant        none
// @version      1.0.6
// @description  :translate toggles translating Finnish room chat to English, locally in your own browser (Chrome Translator API). Nothing is sent to the server.
// @author       re-lab
// ==/UserScript==
// Pyynto 22.12.2026 02:37-02:41: "translates all finnish messages to english" · "keep same as now" ·
//   "let's add :translate command that toggles it on/off" · ei omaa pysyvaa UI:ta ("turns sloppy easily").
// Vain fi -> en, Chromen oma laitteella ajettava Translator + LanguageDetector. Ei verkkokutsuja, ei paketteja, ei tallennusta
// (vain on/off localStoragessa; kaannokset muistissa sivun ajan).
(() => {
  'use strict';
  const VERSIO = '1.0.6';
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
  document.head.appendChild(tyyli);

  const tallenna = v => { try { localStorage.setItem(AVAIN, v); } catch (e) {} };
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
    if (n.nodeValue !== alku) return;
    const valmis = alku.match(/^\s*/)[0] + kaannos.trim() + alku.match(/\s*$/)[0];
    if (runko(valmis) === runko(alku)) return;   // vain isot kirjaimet tai valimerkit muuttuivat: rivi jatetaan rauhaan
    if (!el.hasAttribute('data-kk-tr')) {
      el.setAttribute('data-kk-tr', el.hasAttribute('title') ? 'title' : '');
      if (el.hasAttribute('title')) el.setAttribute('data-kk-title', el.getAttribute('title'));
      el.setAttribute('title', el.textContent);
    }
    solmut.set(n, { alku, kaannos: valmis });
    n.nodeValue = valmis;
    if (el.closest('.nitro-chat-pulldown')) asetteleHistoria();
  };

  const kasittele = el => {
    if (!paalla) return;
    const lista = tekstisolmut(el);
    const uudet = lista.filter(n => solmut.get(n)?.kaannos !== n.nodeValue);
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
    if (el.getAttribute('data-kk-tr') === 'title') el.setAttribute('title', el.getAttribute('data-kk-title'));
    else el.removeAttribute('title');
    el.removeAttribute('data-kk-tr'); el.removeAttribute('data-kk-title');
  }

  const sammuta = () => {
    paalla = false; sukupolvi++;
    havainnoija.disconnect();
    let historia = false;
    for (const el of document.querySelectorAll('[data-kk-tr]')) {
      for (const n of tekstisolmut(el)) n.nodeValue = lahde(n);
      palautaVihje(el);
      if (el.closest('.nitro-chat-pulldown')) historia = true;
    }
    if (historia) asetteleHistoria();
  };

  // Kutsuttava suoraan nappainpainalluksesta: ensimmainen create() lataa mallin ja vaatii kayttajan eleen.
  const kaynnista = hiljaa => {
    if (!('Translator' in self) || !('LanguageDetector' in self)) { ilmoita('Translator: Needs desktop Chrome', 7000); return; }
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
      console.warn('[translator]', e);
      if (!hiljaa) ilmoita('Translator failed: ' + (e?.message || e), 7000);
    });
  };
  function LUO(tee) { try { return tee(); } catch (e) { return Promise.reject(e); } }

  // Enter kaapataan window-capturessa ennen clientia (ChatInputView.tsx:840 kuuntelee documentia), rivi ei lahde palvelimelle.
  const kuule = ev => {
    if (ev.key !== 'Enter' || ev.isComposing) return;
    const el = ev.target;
    if (!(el instanceof HTMLInputElement) || !el.matches(KENTTA) || el.value.trim().toLowerCase() !== ':translate') return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (ev.repeat) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (paalla) { sammuta(); tallenna('off'); ilmoita('Translator OFF', 3000); }
    else { tallenna('on'); kaynnista(false); }
  };
  addEventListener('keydown', kuule, true);

  window.__kuplaChatKaantaja = {
    versio: VERSIO,
    pois() {
      poissa = true;
      removeEventListener('keydown', kuule, true);
      sammuta();
      cancelAnimationFrame(ruutu); ruutu = 0;
      clearTimeout(ajastin); ilmoitus?.remove(); tyyli.remove();
      try { kaantaja?.destroy(); tunnistin?.destroy(); } catch (e) {}
      delete window.__kuplaChatKaantaja;
    },
  };

  // Muistettu "on": kaynnistyy itse vain jos mallit ovat jo koneella (muuten tarvitaan uusi :translate).
  if (haluttu() && 'Translator' in self && 'LanguageDetector' in self) {
    Promise.all([Translator.availability(KIELET), LanguageDetector.availability()]).then(([a, b]) => {
      if (!poissa && !paalla && haluttu() && a === 'available' && b === 'available') kaynnista(true);
    }, e => console.warn('[translator]', e));
  }
})();
