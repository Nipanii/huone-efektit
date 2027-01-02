// ==UserScript==
// @name         3D missä tahansa huoneessa (nappi)
// @namespace    https://re-lab.local/kupla
// @match        https://kupla.cc/*
// @run-at       document-idle
// @grant        none
// @version      0.2.0
// @description  Pieni 3D-nappi vasemmassa reunassa kaikissa huoneissa: kävele ja katsele huonetta 3D:nä. Vain oma näkymä. kp 22.12.2026 21:21, 23.12. 02:48
// @author       re-lab
// ==/UserScript==
//
// Lataus vasta napista: three.js, laskenta ja näkymä ovat huoneen 1167 tiedostot, huoneen lattia ja seinät tulevat tiedostosta 3d-huone.js.
// Sama skripti toimii myös huoneskriptinä yhden huoneen kaikille kävijöille (huoneet/3d-nappi.js antaa huoneen numeron muuttujassa vainHuone):
//   silloin nappi näkyy vain siinä huoneessa, olio on window.kupla3dHuone, ja nappi väistää, jos kävijällä on oma nappi (window.kupla3d).
// Huoneessa 1167 nappia ei ole, koska pelillä on oma (1167-hud.js). Näkymä sulkee itsensä, kun huone vaihtuu.
// Kosketusnäytöllä ohjaus tulee tiedostosta 3d-kosketus.js (tikku, katse, napautus). Kaksoisnapautus käyttää kalustetta (3d-kaytto.js). Konsoli: kupla3d.avaa() · kupla3d.sulje() · kupla3d.nakyma.tila()
(() => {
  'use strict';
  const VAIN = typeof vainHuone === 'number' ? vainHuone : 0, NIMI = VAIN ? 'kupla3dHuone' : 'kupla3d', TOINEN = VAIN ? 'kupla3d' : 'kupla3dHuone';
  const VERSIO = '0.3.0', PELI = 1167, ESIKATSELU = 0x7FFF0000;   // ESIKATSELU: katalogin ja inventaarion esikatseluhuoneet (moottori.js)
  const NAYTA_LS = 'kupla3d.nayta', KENTTA = 'input.nitro-chat-input-control';
  const POHJA = window.__mc3dPohja || 'https://nipanii.github.io/huone-efektit/';   // testisivu vaihtaa paikalliseksi
  if (window[NIMI] && typeof window[NIMI].pois === 'function') window[NIMI].pois();
  const lueNayta = () => { try { return window.localStorage.getItem(NAYTA_LS) === '1'; } catch { return false; } };
  let nakyvissa = VAIN ? true : lueNayta();

  const moottori = () => window.NitroDevTools && window.NitroDevTools.roomEngine;
  const huone = () => { const e = moottori(), r = e ? Number(e.activeRoomId) : 0; return r > 0 && r !== PELI && r < ESIKATSELU && (!VAIN || r === VAIN) ? r : 0; };
  // yksi nappi kerrallaan: käyttäjän oma nappi menee huoneen napin edelle, ja auki oleva näkymä pitää nappinsa sulkemiseen asti
  const vaistaa = () => { const t = window[TOINEN]; return !api.nakyma && !!t && (!!VAIN || !!t.nakyma || !!t.haetaan); };
  const kosketus = () => window.matchMedia('(pointer: coarse)').matches;
  const hae = async polku => { const v = await fetch(POHJA + 'huoneet/' + polku, { cache: 'no-cache' }); if (!v.ok) throw new Error('HTTP ' + v.status + ' ' + polku); return v.text(); };
  let lataus = null, pysaytetty = false, ohjain = null, kaytto = null;
  // Kalusteet kappaleina on lisä: 3D aukeaa odottamatta näitä, ja kappaleet tulevat kuvien tilalle, kun tiedostot ovat perillä. Jos jokin
  //   puuttuu tai on rikki, kalusteet jäävät kuviksi ja seuraava avaus hakee tiedostot uudestaan.
  let kappaleet = null;
  const haeKalusteet = async () => {
    const [ka, ky, mu] = await Promise.all(['3d-kalusteet.js', '3d-kalusteet-kytkenta.js', '3d-kalusteet-muodot.json'].map(hae));
    return new Function(ky)().kytke({ K: new Function(ka)(), koodi: ka, muodot: JSON.parse(mu), hae });
  };
  const kalusteet = apu => {
    let k = null, tila = { jonossa: 1, virheet: [], lajit: {} }, kiinni = false;
    (kappaleet || (kappaleet = haeKalusteet())).then(f => { if (!kiinni) { k = f(apu); apu.valmis(); } }).catch(x => { kappaleet = null; tila = null; console.warn('kupla3d: kalusteet jäävät kuviksi', x); });
    // Näkymä kutsuu näitä kaikkia: puuttuva kaatoi koko huoneen rakennuksen, ja kaikki kalusteet jäivät kuviksi (24.12.2026, testi: tyokalut/testi-3d-valikerros.js)
    return { piirra: (r, kohde) => !!k && k.piirra(r, kohde), liikkuva: (r, kohde) => (k ? k.liikkuva(r, kohde) : null), paivita: r => (k ? k.paivita(r) : null), sijoita: (kaikki, vuoro) => (k && k.sijoita ? k.sijoita(kaikki, vuoro) : []), tila: () => (k ? k.tila() : tila), sulje() { kiinni = true; if (k) k.sulje(); } };   // tila null = kalusteita ei saatu
  };
  const lataa = () => lataus || (lataus = (async () => {
    const [t, l, n, h, kt, k] = await Promise.all(['1167-3d-three.js', '1167-3d-laskenta.js', '1167-3d-nakyma.js', '3d-huone.js', '3d-kaytto.js', ...(kosketus() ? ['3d-kosketus.js'] : [])].map(hae));
    const m = { exports: {} }; new Function('exports', 'module', 'define', t)(m.exports, m, undefined);   // three UMD: oma moduuliolio, ei globaalia
    return { THREE: m.exports, L: new Function(l)(), tee: new Function('THREE', 'L', 'ymparisto', n), huone3d: new Function(h)().luo, kaytto: new Function(kt)(), ohjaus: k ? new Function(k)() : null };
  })().catch(x => { lataus = null; throw x; }));

  // ---- napit: 3D (auki: 2D) ja 3D:n aikana katselutapa. z 60 = clientin työkalupalkin (70) ja ikkunoiden alla, huoneen päällä ------------
  const rivi = document.createElement('div'); rivi.setAttribute('data-kupla3d', 'napit');
  rivi.style.cssText = 'position:fixed;left:calc(8px + env(safe-area-inset-left, 0px));top:42%;z-index:60;display:none;flex-direction:column;gap:6px';   // ulkonäköarvot
  const nappi = fn => {
    const b = document.createElement('button'); b.type = 'button';
    b.style.cssText = 'min-width:44px;height:44px;padding:0 8px;box-sizing:border-box;border:1px solid rgba(255,255,255,.35);border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font:bold 13px system-ui,sans-serif;cursor:pointer;touch-action:manipulation';   // 44 px = clientin mobiilipainikkeiden koko (mobile.scss)
    b.addEventListener('click', ev => { ev.stopPropagation(); b.blur(); fn(ev); }); rivi.appendChild(b); return b;
  };
  const avaus = nappi(() => (api.nakyma ? api.sulje() : api.avaa()));
  const katselu = nappi(() => { if (api.nakyma) api.nakyma.vaihdaSilmat({ pointerType: kosketus() ? 'touch' : 'mouse' }); paivita(); });
  document.body.appendChild(rivi);

  const paivita = () => {
    const n = api.nakyma;
    if (n && !n.ohjaus.elementti.isConnected) { n.sulje(); return; }   // client rakensi huonenäkymän uudestaan
    const nayta = huone() && nakyvissa && !vaistaa() ? 'flex' : 'none'; if (rivi.style.display !== nayta) rivi.style.display = nayta;
    const teksti = n ? '2D' : api.haetaan ? '…' : api.virhe ? '3D !' : '3D', ohje = n ? 'Takaisin tavalliseen näkymään (Esc)' : api.virhe ? '3D ei auennut: ' + api.virhe.split('\n')[0] + '. Yritä uudestaan' : 'Katso huonetta 3D:nä';
    if (avaus.textContent !== teksti) avaus.textContent = teksti; if (avaus.title !== ohje) { avaus.title = ohje; avaus.setAttribute('aria-label', ohje); }
    const k = n && n.cam.silmat ? 'Kierto' : 'Silmistä'; if (katselu.textContent !== k) katselu.textContent = k;
    const kn = n ? '' : 'none'; if (katselu.style.display !== kn) katselu.style.display = kn;
  };

  const ilmoita = teksti => {
    const d = document.createElement('div'); d.textContent = teksti;
    d.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:99999;background:rgba(20,25,30,.95);color:#fff;padding:6px 12px;border-radius:6px;font:13px sans-serif;pointer-events:none';
    document.body.appendChild(d); setTimeout(() => d.remove(), 2500);
  };

  const api = window[NIMI] = {
    versio: VERSIO, nakyma: null, virhe: null, haetaan: false,
    nakyy() { return nakyvissa; },
    asetaNayta(tila) {
      if (VAIN) return true;
      nakyvissa = Boolean(tila);
      try { window.localStorage.setItem(NAYTA_LS, nakyvissa ? '1' : '0'); } catch {}
      if (!nakyvissa) api.sulje();
      paivita();
      return nakyvissa;
    },
    vaihda() { return api.asetaNayta(!nakyvissa); },
    async avaa() {
      const r = huone(); if (pysaytetty || api.nakyma || api.haetaan || !r || vaistaa()) return api.nakyma;
      api.haetaan = true; api.virhe = null; paivita();
      try {
        const k = await lataa();
        if (!pysaytetty && huone() === r) {   // huone ei vaihtunut latauksen aikana
          let h3 = null;
          const n = k.tee(k.THREE, k.L, { e: moottori(), HUONE: r, huone3d: y => (h3 = k.huone3d(y)), kalusteet, suljettu: () => { if (kaytto) { kaytto.pois(); kaytto = null; } if (ohjain) { const o = ohjain; ohjain = null; o.pois(); } api.nakyma = null; paivita(); } });
          api.nakyma = n;
          kaytto = k.kaytto({ nakyma: n, e: moottori(), HUONE: r, THREE: k.THREE, huone3d: h3 });
          if (k.ohjaus) {
            ohjain = k.ohjaus({ nakyma: Object.assign(Object.create(n), { kohdista: (x, y) => ({ kavely: n.ohjaus.napautettu(x, y) }) }), L: k.L, vanhempi: n.ohjaus.kerros, suunta: n.ohjaus.askel, kavele: n.ohjaus.kavele });
            ohjain.nappirivi.style.display = 'none';   // samat napit ovat tämän skriptin rivissä
          }
        }
      } catch (x) { api.virhe = String(x && x.stack || x); console.error('kupla3d', x); }
      api.haetaan = false; paivita();
      return api.nakyma;
    },
    sulje() { if (api.nakyma) api.nakyma.sulje(); },
    pois() {
      if (pysaytetty) return;
      if (!VAIN) removeEventListener('keydown', kuule, true);
      api.sulje(); pysaytetty = true; clearInterval(ajastin); rivi.remove();
      if (window[NIMI] === api) delete window[NIMI];
    },
  };
  const kuule = ev => {
    if (ev.key !== 'Enter' && ev.key !== 'NumpadEnter' && ev.keyCode !== 13) return;
    if (ev.isComposing) return;
    const el = ev.target;
    if (!el || el.tagName !== 'INPUT' || (el.matches && !el.matches(KENTTA))) return;
    if (String(el.value || '').trim().toLowerCase() !== ':3d') return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (ev.repeat) return;
    const proto = window.HTMLInputElement && window.HTMLInputElement.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, ''); else el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    const uusi = api.vaihda();
    ilmoita(uusi ? '3D-nappi näkyvissä.' : '3D-nappi piilotettu.');
  };
  if (!VAIN) addEventListener('keydown', kuule, true);
  const ajastin = setInterval(paivita, 250);   // sama tahti kuin näkymän huoneluku (1167-3d-nakyma.js LUKU_MS)
  paivita();
})();
