// ==UserScript==
// @name         :pr -komennot
// @namespace    https://re-lab.local/kupla
// @match        https://kupla.cc/*
// @run-at       document-idle
// @grant        none
// @version      1.0.0
// @description  :pr avaa ja sulkee PR-testivalikon missä huoneessa tahansa. :pr superbundle avaa suoraan version mobiilipaketti.
// @author       re-lab
// ==/UserScript==
//
// Käyttö (vain käyttäjät 1 ja 282):
//   :pr                 avaa tai sulkee PR-testivalikon missä huoneessa tahansa
//   :pr superbundle     avaa suoraan version mobiilipaketti (myös :pr super bundle, :pr bundle)
// Ei sisällä avaimia, pelaajien nimiä eikä paikallisia polkuja.
(() => {
  'use strict';

  const VERSIO = '1.0.0';
  const SALLITUT_ID = new Set([1, 282]);
  const PR_HUONE_ID = 295;
  const SUPERBUNDLE_ID = 'mobiilipaketti';
  const SKRIPTI = 'huoneet/pr-testihuone.js';
  const POHJA = window.__kuplaPrPohja || 'https://nipanii.github.io/huone-efektit/';
  const KENTTA = 'input.nitro-chat-input-control';
  const HAETAAN_VIESTI = 'Haetaan valikko PR-huoneesta';

  if (window.__kuplaPrKomento && typeof window.__kuplaPrKomento.pois === 'function') {
    window.__kuplaPrKomento.pois();
  }

  let purettu = false;
  let kaynnistysLupaus = null;
  let odotusPurku = null;
  let odotettuKomento = null;
  let paluuHuone = 0;
  let ilmoitusEl = null;
  let ilmoitusAjastin = 0;

  const dv = (o, k) => {
    const d = o && Object.getOwnPropertyDescriptor(o, k);
    return d && !d.get ? d.value : undefined;
  };
  const moottori = () => window.NitroDevTools && window.NitroDevTools.roomEngine;
  const kayttajaId = () => {
    try {
      const re = moottori();
      const sdm = re && (re._sessionDataManager || dv(re, '_sessionDataManager'));
      const id = sdm ? Number(sdm.userId != null ? sdm.userId : dv(sdm, '_userId')) : 0;
      return Number.isFinite(id) ? id : 0;
    } catch {
      return 0;
    }
  };
  const nykyinenHuone = () => {
    try {
      const re = moottori();
      const id = re ? Number(re.activeRoomId != null ? re.activeRoomId : dv(re, '_activeRoomId')) : 0;
      return Number.isFinite(id) && id > 0 ? id : 0;
    } catch {
      return 0;
    }
  };
  const siirryHuoneeseen = (roomId) => {
    if (!(roomId > 0)) return false;
    try {
      const re = moottori();
      const rsm = re && (re.roomSessionManager || re._roomSessionManager || dv(re, '_roomSessionManager'));
      if (!rsm || typeof rsm.createSession !== 'function') return false;
      rsm.createSession(roomId);
      return true;
    } catch {
      return false;
    }
  };

  const ilmoita = (teksti, kestoMs = 3500) => {
    if (purettu || !document.body) return;
    if (ilmoitusEl && ilmoitusEl.remove) ilmoitusEl.remove();
    clearTimeout(ilmoitusAjastin);
    const d = document.createElement('div');
    d.textContent = teksti;
    d.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:2147483647;background:rgba(20,25,30,.95);color:#fff;padding:8px 14px;border-radius:8px;font:14px system-ui,sans-serif;pointer-events:none;max-width:calc(100vw - 24px);text-align:center';
    document.body.appendChild(d);
    ilmoitusEl = d;
    if (kestoMs > 0) {
      ilmoitusAjastin = setTimeout(() => {
        if (ilmoitusEl === d) {
          d.remove();
          ilmoitusEl = null;
        }
      }, kestoMs);
    }
  };

  const lopetaOdotus = () => {
    if (odotusPurku) {
      const fn = odotusPurku;
      odotusPurku = null;
      try { fn(); } catch {}
    }
    odotettuKomento = null;
    paluuHuone = 0;
  };

  const solmunTeksti = (solmu) => {
    if (!solmu) return '';
    let t = solmu.textContent || '';
    if (!t && solmu.children && solmu.children.length) {
      for (const c of solmu.children) t += ' ' + solmunTeksti(c);
    }
    return t;
  };

  const onkoOmaSolmu = (solmu) => {
    if (!solmu) return true;
    if (ilmoitusEl && (solmu === ilmoitusEl || (ilmoitusEl.contains && ilmoitusEl.contains(solmu)))) return true;
    if (solmu.id === 'kupla-pr-testi-root') return true;
    return false;
  };

  const tunnistaEstodialogi = (solmu) => {
    if (onkoOmaSolmu(solmu)) return '';
    if (typeof solmu.nodeType === 'number' && solmu.nodeType !== 1) return '';
    const teksti = solmunTeksti(solmu);
    if (!teksti) return '';
    if (/salasana|password/i.test(teksti)) return 'PR-huone vaatii salasanan.';
    if (/ovikello|doorbell/i.test(teksti)) return 'PR-huoneeseen tarvitaan ovikello.';
    if (/huone on t[äa]ynn[äa]|room is full|t[äa]ynn[äa]/i.test(teksti)) return 'PR-huone on täynnä.';
    return '';
  };

  const tulkitseKomento = (raakateksti) => {
    const s = String(raakateksti || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (s === ':pr') return { tyyppi: 'valikko' };
    if (s === ':pr superbundle' || s === ':pr super bundle' || s === ':pr bundle') {
      return { tyyppi: 'versio', id: SUPERBUNDLE_ID };
    }
    return null;
  };

  const haePrKoodi = async () => {
    const hs = window.huoneskriptit;
    if (hs && typeof hs.hae === 'function') return hs.hae(SKRIPTI);
    const res = await fetch(POHJA + SKRIPTI, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.text();
  };

  const varmistaOhjain = () => {
    if (window.__kuplaPrTesti && !window.__kuplaPrTesti.purettu) {
      window.__kuplaPrTesti.pidata();
      return Promise.resolve(window.__kuplaPrTesti);
    }
    if (kaynnistysLupaus) return kaynnistysLupaus;
    kaynnistysLupaus = haePrKoodi().then((koodi) => {
      kaynnistysLupaus = null;
      if (purettu) return null;
      if (window.__kuplaPrTesti && !window.__kuplaPrTesti.purettu) {
        window.__kuplaPrTesti.pidata();
        return window.__kuplaPrTesti;
      }
      const api = {
        roomId: nykyinenHuone,
        moottori: (window.huoneskriptit && window.huoneskriptit.versio) || '0.8.1',
        komentoTila: true
      };
      new Function('kupla', koodi)(api);
      if (window.__kuplaPrTesti && !window.__kuplaPrTesti.purettu) {
        window.__kuplaPrTesti.pidata();
        return window.__kuplaPrTesti;
      }
      return null;
    }).catch((err) => {
      kaynnistysLupaus = null;
      throw err;
    });
    return kaynnistysLupaus;
  };

  const aloitaHuoneHaku = (ohjain, komento) => {
    const lahto = nykyinenHuone();
    lopetaOdotus();
    odotettuKomento = komento;
    paluuHuone = lahto && lahto !== PR_HUONE_ID ? lahto : 0;
    ilmoita(HAETAAN_VIESTI);

    const poistaAvainKuuntelija = typeof ohjain.onAvain === 'function'
      ? ohjain.onAvain(() => {
        if (purettu || !odotettuKomento) return;
        if (!ohjain.onkoAvain()) return;
        const jatkettava = odotettuKomento;
        const paluu = paluuHuone;
        lopetaOdotus();
        void jatkaKomentoa(ohjain, jatkettava, false).then(() => {
          if (!purettu && paluu > 0 && paluu !== PR_HUONE_ID) {
            siirryHuoneeseen(paluu);
          }
        });
      })
      : () => {};

    let observer = null;
    if (typeof MutationObserver === 'function' && document.body) {
      observer = new MutationObserver((mutaatiot) => {
        if (purettu || !odotettuKomento) return;
        for (const m of mutaatiot || []) {
          for (const solmu of m.addedNodes || []) {
            const viesti = tunnistaEstodialogi(solmu);
            if (viesti) {
              lopetaOdotus();
              ilmoita(viesti);
              return;
            }
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }

    odotusPurku = () => {
      try { poistaAvainKuuntelija(); } catch {}
      if (observer) {
        try { observer.disconnect(); } catch {}
        observer = null;
      }
    };

    if (!siirryHuoneeseen(PR_HUONE_ID)) {
      lopetaOdotus();
      ilmoita('PR-huoneeseen siirtyminen epäonnistui.');
    }
  };

  const jatkaKomentoa = async (ohjain, komento, saaHakea = true) => {
    if (purettu || !ohjain) return;
    if (komento.tyyppi === 'valikko') {
      if (!ohjain.onkoPaneeliAuki()) {
        await ohjain.avaaPaneeli();
      }
      return;
    }
    if (komento.tyyppi === 'versio') {
      if (ohjain.onkoVersioAuki()) {
        const aukiId = ohjain.avattuVersioId();
        ilmoita(aukiId === komento.id ? 'Superbundle on jo auki.' : 'Toinen testiversio on jo auki.');
        return;
      }
      const tulos = await ohjain.avaaVersioId(komento.id);
      if (!tulos) {
        ilmoita('Testiversion avaus epäonnistui.');
        return;
      }
      if (tulos.tila === 'jo-auki') {
        ilmoita(tulos.id === komento.id ? 'Superbundle on jo auki.' : 'Toinen testiversio on jo auki.');
        return;
      }
      if (tulos.tila === 'avain-vanhentunut' || tulos.tila === 'ei-avainta') {
        if (saaHakea) {
          aloitaHuoneHaku(ohjain, komento);
        } else {
          ilmoita('PR-avainta ei löytynyt huoneesta.');
        }
        return;
      }
      if (!tulos.ok) {
        ilmoita(tulos.viesti || 'Testiversion avaus epäonnistui.');
      }
    }
  };

  const suorita = async (komento) => {
    if (purettu || !komento) return;
    if (!SALLITUT_ID.has(kayttajaId())) return;
    let ohjain;
    try {
      ohjain = await varmistaOhjain();
    } catch {
      ilmoita('PR-valikon lataus epäonnistui.');
      return;
    }
    if (purettu || !ohjain) {
      ilmoita('PR-valikko ei ole käytettävissä.');
      return;
    }

    if (komento.tyyppi === 'valikko' && ohjain.onkoPaneeliAuki()) {
      ohjain.suljePaneeli();
      return;
    }

    if (komento.tyyppi === 'versio' && ohjain.onkoVersioAuki()) {
      const aukiId = ohjain.avattuVersioId();
      ilmoita(aukiId === komento.id ? 'Superbundle on jo auki.' : 'Toinen testiversio on jo auki.');
      return;
    }

    if (typeof ohjain.tarkistaAvain === 'function') {
      ohjain.tarkistaAvain();
    }

    if (ohjain.onkoAvain()) {
      await jatkaKomentoa(ohjain, komento, true);
      return;
    }

    aloitaHuoneHaku(ohjain, komento);
  };

  const kuule = (ev) => {
    if (purettu) return;
    if (ev.key !== 'Enter' && ev.key !== 'NumpadEnter' && ev.keyCode !== 13) return;
    if (ev.isComposing) return;
    const el = ev.target;
    if (!el || el.tagName !== 'INPUT' || (el.matches && !el.matches(KENTTA))) return;
    const komento = tulkitseKomento(el.value);
    if (!komento) return;
    if (!SALLITUT_ID.has(kayttajaId())) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (ev.repeat) return;
    const proto = window.HTMLInputElement && window.HTMLInputElement.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, '');
    else el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    void suorita(komento);
  };

  addEventListener('keydown', kuule, true);

  window.__kuplaPrKomento = {
    versio: VERSIO,
    tulkitseKomento,
    suorita,
    pois() {
      if (purettu) return;
      purettu = true;
      removeEventListener('keydown', kuule, true);
      lopetaOdotus();
      clearTimeout(ilmoitusAjastin);
      if (ilmoitusEl && ilmoitusEl.remove) ilmoitusEl.remove();
      ilmoitusEl = null;
      if (window.__kuplaPrKomento) delete window.__kuplaPrKomento;
    }
  };
})();
