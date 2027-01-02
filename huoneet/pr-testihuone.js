'use strict';

// Huoneskripti: PR-testiversioiden valitsin ja kehys (iframe).
// Ajetaan huoneskriptimoottorilla: new Function('kupla', koodi)(api).
// Palauttaa purkufunktion, joka poistaa kaikki DOM-elementit ja kuuntelijat.
//
// Ei sisällä avaimia, pelaajien nimiä eikä keksittyjä rajoja.

const PALVELIN = 'https://49-12-45-218.sslip.io';
const PR_HUONE_ID = 295;
const SALLITUT = new Set([1, 245, 282, 426]);
const AVAIN_SAILYTA_KAYTTAJAT = new Set([1, 282]);
const KOMENTO_TILA = typeof kupla !== 'undefined' && Boolean(kupla && kupla.komentoTila);
const AVAIN_LS = 'kuplaPrTesti.avain';
const AVAIN_TUNNISTE = 'prtesti:';
const KATEGORIAT = [10, 20];
const PR_NAPPI_PAIKKA_LS = 'kuplaPrTesti.prNappiPaikka';
const ROOT_ID = 'kupla-pr-testi-root';
const KEHYS_ID = 'kupla-pr-testi-kehys';
const KEHYS_NIMI = 'kupla-pr-testi-kehys';
const KEHYS_SRC = 'https://kupla.cc/robots.txt';
const ALLOW_ATTR = 'autoplay; clipboard-read; clipboard-write; microphone; camera; display-capture; fullscreen';
const TILA_VALI_MS = 5000; // Kyselyväli 5 s (omistaja 31.12.2026)
const PR_LINKKI_ETULIITE = 'https://github.com/0-es/kupla-cc/pull/';
const VAIHE_TEKSTIT = {
    jonossa: 'Jonossa',
    yhdistaa: 'Yhdistetään',
    rakentaa: 'Rakennetaan',
    lahettaa: 'Lähetetään palvelimelle',
    valmis: 'Valmis',
    ristiriita: 'Ristiriita',
    virhe: 'Virhe'
};
const KESKEN_VAIHEET = new Set(['jonossa', 'yhdistaa', 'rakentaa', 'lahettaa']);

const lsGet = (k) => { try { return window.localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { window.localStorage.setItem(k, v); } catch {} };
const lsDel = (k) => { try { window.localStorage.removeItem(k); } catch {} };

const onkoKehyksessa = () => {
    try {
        if (window.self !== window.top && window.name === KEHYS_NIMI) return true;
        if (window.self !== window.top && window.__kuplaPrTestiKehys) return true;
    } catch {
        // Eri originin parent: ei meidän testikehys.
    }
    return false;
};

const haeKayttajaId = () => {
    try {
        const re = window.NitroDevTools && window.NitroDevTools.roomEngine;
        const id = re && re._sessionDataManager ? Number(re._sessionDataManager.userId) : 0;
        return Number.isFinite(id) ? id : 0;
    } catch {
        return 0;
    }
};

const haeHuoneId = () => {
    try {
        if (typeof kupla !== 'undefined' && kupla && typeof kupla.roomId === 'function') {
            const id = Number(kupla.roomId());
            if (Number.isFinite(id) && id > 0) return id;
        }
    } catch {}
    try {
        const re = window.NitroDevTools && window.NitroDevTools.roomEngine;
        const id = re ? Number(re.activeRoomId) : 0;
        return Number.isFinite(id) && id > 0 ? id : 0;
    } catch {
        return 0;
    }
};

const poimiAvainArvosta = (arvo) => {
    if (typeof arvo !== 'string') return null;
    if (!arvo.startsWith(AVAIN_TUNNISTE)) return null;
    const avain = arvo.slice(AVAIN_TUNNISTE.length).trim();
    return avain ? avain : null;
};

const etsiAvainObjektista = (obj) => {
    if (!obj || !obj.model || typeof obj.model.getValue !== 'function') return null;
    try {
        const brandingUrl = obj.model.getValue('furniture_branding_url');
        const suora = poimiAvainArvosta(brandingUrl);
        if (suora) return suora;
    } catch {}
    let data;
    try {
        data = obj.model.getValue('furniture_data');
    } catch {
        return null;
    }
    const tekstista = poimiAvainArvosta(data);
    if (tekstista) return tekstista;
    if (data && typeof data === 'object') {
        if (Object.prototype.hasOwnProperty.call(data, 'clickUrl')) {
            const klik = poimiAvainArvosta(data.clickUrl);
            if (klik) return klik;
        }
        let kentat;
        try { kentat = Object.keys(data); } catch { return null; }
        for (const k of kentat) {
            const osuma = poimiAvainArvosta(data[k]);
            if (osuma) return osuma;
        }
    }
    return null;
};

const etsiAvainHuoneesta = (sailyta) => {
    try {
        const re = window.NitroDevTools && window.NitroDevTools.roomEngine;
        if (!re || typeof re.getRoomObjects !== 'function') return null;
        const roomId = haeHuoneId();
        if (!(roomId > 0)) return null;
        if (KOMENTO_TILA && roomId !== PR_HUONE_ID) return null;
        for (const kategoria of KATEGORIAT) {
            let oliot;
            try { oliot = re.getRoomObjects(roomId, kategoria); } catch { continue; }
            if (!Array.isArray(oliot)) continue;
            for (const obj of oliot) {
                const avain = etsiAvainObjektista(obj);
                if (avain) {
                    // Kaluste ilman kuvaa näkyy harmaana laatikkona huoneen takana.
                    try { obj.model.setValue('furniture_branding_alpha', 0); } catch {}
                    if (sailyta) lsSet(AVAIN_LS, avain);
                    return avain;
                }
            }
        }
    } catch {}
    return null;
};

// Kaikki CSS on shadow DOMissa, joten se ei vuoda pelin tyyleihin eikä päinvastoin.
const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif; }
  .avausnappi,
  .tunniste-nappi {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    border: 1.5px solid #d4a020;
    border-radius: 999px;
    background: rgba(23, 23, 27, 0.92);
    color: #ffd56b;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1;
    cursor: grab;
    touch-action: none;
    user-select: none;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
  }
  .avausnappi {
    position: fixed;
    left: max(8px, env(safe-area-inset-left));
    top: 50%;
    transform: translateY(-50%);
    z-index: 2147483646;
  }
  .avausnappi.vetaa,
  .tunniste.vetaa .tunniste-nappi { cursor: grabbing; }
  .avausnappi:focus-visible,
  .tunniste-nappi:focus-visible,
  .tunniste-valikko button:focus-visible {
    outline: 2px solid #ffd56b;
    outline-offset: 2px;
  }
  .pr-valmis-merkki {
    position: absolute;
    left: calc(100% + 6px);
    top: 50%;
    transform: translateY(-50%);
    padding: 3px 8px;
    border: 1px solid #ffd56b;
    border-radius: 999px;
    background: rgba(23, 23, 27, 0.95);
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    pointer-events: none;
  }
  .tausta {
    position: fixed;
    inset: 0;
    z-index: 2147483646;
    background: rgba(8, 8, 12, 0.72);
    display: flex;
    align-items: center;
    justify-content: center;
    padding:
      max(8px, env(safe-area-inset-top))
      max(8px, env(safe-area-inset-right))
      max(8px, env(safe-area-inset-bottom))
      max(8px, env(safe-area-inset-left));
  }
  .paneeli {
    width: min(520px, calc(100vw - 16px));
    max-height: min(85vh, 85dvh);
    display: flex;
    flex-direction: column;
    background: #16161b;
    color: #f2f2f5;
    border: 1px solid #3a3a46;
    border-radius: 14px;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.65);
    overflow: hidden;
  }
  .yla {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 14px;
    border-bottom: 1px solid #2b2b36;
  }
  .yla h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
    color: #ffd56b;
  }
  .sulje {
    min-width: 44px;
    min-height: 44px;
    border: 1px solid #3a3a46;
    border-radius: 10px;
    background: #22222a;
    color: #f2f2f5;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
    touch-action: manipulation;
  }
  .sisalto {
    padding: 12px 14px;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .komento-ohje { margin: 0 0 14px; padding-left: 20px; }
  .teksti {
    margin: 0;
    font-size: 14px;
    line-height: 1.45;
    color: #d6d6de;
  }
  .virhe {
    margin: 0;
    padding: 10px 12px;
    border: 1px solid #b54545;
    border-radius: 10px;
    background: #351818;
    color: #ffd6d6;
    font-size: 14px;
    line-height: 1.4;
  }
  .lomake {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .kentta {
    width: 100%;
    min-height: 46px;
    padding: 10px 12px;
    border: 1px solid #484857;
    border-radius: 10px;
    background: #0e0e12;
    color: #fff;
    font-size: 16px;
  }
  .paanappi {
    min-height: 46px;
    padding: 10px 16px;
    border: 0;
    border-radius: 10px;
    background: #d4a020;
    color: #141414;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
    touch-action: manipulation;
  }
  .sivunappi {
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid #3a3a46;
    border-radius: 10px;
    background: #23232c;
    color: #e4e4ec;
    font-size: 14px;
    cursor: pointer;
    touch-action: manipulation;
  }
  .lista {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .kortti {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    width: 100%;
    min-height: 56px;
    padding: 14px;
    border: 1px solid #3a3a46;
    border-radius: 12px;
    background: #202028;
    color: #f4f4f8;
    text-align: left;
  }
  .kortti-nimi {
    font-size: 16px;
    font-weight: 700;
    color: #fff;
  }
  .kortti-kuvaus {
    font-size: 14px;
    line-height: 1.4;
    color: #c8c8d4;
  }
  .kortti-otsikko {
    margin: 4px 0 0;
    font-size: 13px;
    font-weight: 700;
    color: #d6d6e2;
  }
  .kortti-otsikko-testaa {
    color: #ffd56b;
  }
  .muutokset {
    margin: 2px 0 0;
    padding-left: 18px;
    font-size: 13px;
    line-height: 1.4;
    color: #b5b5c2;
  }
  .testattava {
    margin: 2px 0 0;
    padding-left: 20px;
    font-size: 13px;
    line-height: 1.45;
    color: #f2e4bd;
  }
  .kortti-avaa {
    width: 100%;
    min-height: 48px;
    margin-top: 6px;
  }
  .kortti-yla {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }
  .vanhentunut-merkki {
    display: inline-flex;
    align-items: center;
    padding: 3px 9px;
    border: 1px solid #d4a020;
    border-radius: 999px;
    background: #33270d;
    color: #ffd56b;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
  }
  .vanhentunut-laatikko {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    border: 1px solid #8a6914;
    border-radius: 10px;
    background: #241d0f;
    font-size: 13px;
    line-height: 1.4;
    color: #f2e4bd;
  }
  .vanhentunut-syyt {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .kortti-toiminnot {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 2px;
  }
  .kortti-toiminnot .paanappi,
  .kortti-toiminnot .sivunappi {
    min-height: 44px;
    flex: 1 1 120px;
  }
  .kortti-poista-nappi {
    border-color: #6b3333;
    color: #ffd6d6;
  }
  .versio-poisto-varmistus {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid #b54545;
    border-radius: 10px;
    background: #2c1616;
    font-size: 13px;
    line-height: 1.4;
    color: #ffd6d6;
  }
  .versio-poisto-napit {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .versio-poisto-napit button {
    min-height: 44px;
    flex: 1 1 100px;
  }
  .versio-poisto-vahvista {
    border: 1px solid #b54545;
    background: #5a2222;
    color: #fff;
    font-weight: 700;
  }
  .rakenna-osio {
    margin-top: 6px;
    padding-top: 12px;
    border-top: 1px solid #2b2b36;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .rakenna-otsikko {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: #ffd56b;
  }
  .osio-otsikko {
    margin: 0 0 8px;
    font-size: 16px;
    font-weight: 700;
    color: #ffd56b;
  }
  .kortti-aika {
    font-size: 12px;
    color: #b5b5c2;
  }
  .build-prt {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 2px;
  }
  .build-pr-kohta {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border: 1px solid #32323e;
    border-radius: 10px;
    background: #1a1a22;
    padding: 8px 10px;
  }
  .build-pr-rivi {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-height: 36px;
  }
  .build-pr-nimi {
    flex: 1 1 140px;
    min-width: 0;
    font-size: 13px;
    line-height: 1.35;
    color: #f4f4f8;
    word-break: break-word;
  }
  .build-pr-toiminnot {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
  }
  .pr-lista {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .pr-kohta {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .pr-rivi {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 44px;
    padding: 4px 8px 4px 12px;
    border: 1px solid #3a3a46;
    border-radius: 10px;
    background: #202028;
    color: #f4f4f8;
    font-size: 14px;
    line-height: 1.35;
  }
  .pr-rivi-valittu {
    border-color: #d4a020;
    background: #262319;
  }
  .pr-valinta-alue {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 44px;
    padding: 6px 0;
    cursor: pointer;
    touch-action: manipulation;
  }
  .pr-valinta {
    width: 20px;
    height: 20px;
    margin: 0;
    flex: 0 0 auto;
    accent-color: #d4a020;
    cursor: pointer;
  }
  .pr-nro {
    font-weight: 700;
    color: #ffd56b;
    white-space: nowrap;
  }
  .pr-otsikko {
    flex: 1 1 auto;
    min-width: 0;
    word-break: break-word;
  }
  .pr-luonnos {
    flex: 0 0 auto;
    padding: 2px 7px;
    border: 1px solid #484857;
    border-radius: 999px;
    color: #c8c8d4;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }
  .pr-tiedot-nappi {
    flex: 0 0 auto;
    min-height: 36px;
    padding: 6px 10px;
    font-size: 13px;
    white-space: nowrap;
  }
  .pr-tiedot {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid #32323e;
    border-radius: 10px;
    background: #17171f;
    font-size: 13px;
    line-height: 1.45;
    color: #d6d6de;
  }
  .pr-tiedot-toiminnot {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .pr-linkki {
    display: inline-flex;
    align-items: center;
    min-height: 36px;
    padding: 6px 10px;
    border: 1px solid #d4a020;
    border-radius: 10px;
    color: #ffd56b;
    font-size: 13px;
    font-weight: 600;
    text-decoration: none;
    touch-action: manipulation;
  }
  .pr-runko {
    margin: 0;
    padding: 10px;
    border: 1px solid #2b2b36;
    border-radius: 8px;
    background: #0e0e12;
    color: #e4e4ec;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 12px;
    line-height: 1.4;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 320px;
    overflow-y: auto;
  }
  .huomio-lista {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 2px 0 0;
    padding: 0;
    list-style: none;
  }
  .huomio-rivi {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px;
    border: 1px solid #32323e;
    border-radius: 8px;
    background: #1c1c25;
    font-size: 13px;
    line-height: 1.4;
    color: #f2f2f5;
  }
  .huomio-rivi-testaus {
    border-color: #6b5820;
    color: #f2e4bd;
  }
  .huomio-teksti {
    white-space: pre-wrap;
    word-break: break-word;
  }
  .huomio-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 11px;
    color: #b5b5c2;
  }
  .huomio-toiminnot {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .huomio-pieni-nappi {
    min-height: 30px;
    padding: 4px 8px;
    border: 1px solid #484857;
    border-radius: 8px;
    background: #23232c;
    color: #e4e4ec;
    font-size: 12px;
    cursor: pointer;
    touch-action: manipulation;
  }
  .huomio-vaara-nappi {
    border-color: #b54545;
    background: #351818;
    color: #ffd6d6;
  }
  .huomio-lomake-alue {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 2px;
  }
  .huomio-lomake {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px solid #3a3a46;
    border-radius: 10px;
    background: #14141c;
  }
  .huomio-kentta {
    width: 100%;
    min-height: 76px;
    padding: 10px;
    border: 1px solid #484857;
    border-radius: 8px;
    background: #0e0e12;
    color: #fff;
    font-size: 16px;
    line-height: 1.4;
    resize: vertical;
  }
  .huomio-laji {
    width: 100%;
    min-height: 44px;
    padding: 8px 10px;
    border: 1px solid #484857;
    border-radius: 8px;
    background: #0e0e12;
    color: #fff;
    font-size: 16px;
  }
  .huomio-napit {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .rakenna-nappi {
    width: 100%;
    min-height: 48px;
  }
  .paanappi:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .tyo-tila {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px;
    border: 1px solid #3a3a46;
    border-radius: 10px;
    background: #202028;
    font-size: 14px;
    line-height: 1.4;
    color: #f4f4f8;
  }
  .tyo-vaihe {
    font-weight: 700;
    color: #ffd56b;
  }
  .tyo-aika {
    font-size: 13px;
    color: #c8c8d4;
  }
  .tyo-ohje {
    font-size: 13px;
    color: #b5b5c2;
  }
  .ristiriita-lista {
    margin: 4px 0 0;
    padding-left: 18px;
    font-size: 13px;
    line-height: 1.4;
    color: #ffd6d6;
  }
  .avausnappi-valmis {
    border-color: #ffd56b;
    color: #fff;
  }
  .ala {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 14px;
    border-top: 1px solid #2b2b36;
  }
  .tunniste {
    position: fixed;
    left: max(8px, env(safe-area-inset-left));
    top: 50%;
    transform: translateY(-50%);
    z-index: 2147483647;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100vw - 16px);
    touch-action: none;
    user-select: none;
  }
  .tunniste.tunniste-oikealla {
    flex-direction: row-reverse;
  }
  .tunniste.vetaa { cursor: grabbing; }
  .tunniste-nappi {
    flex: 0 0 auto;
  }
  .tunniste-valikko {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
    max-width: calc(100vw - 68px);
    padding: 8px 10px;
    border: 1px solid #d4a020;
    border-radius: 14px;
    background: rgba(20, 20, 26, 0.95);
    color: #f4f4f8;
    font-size: 12px;
    font-weight: 600;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.55);
  }
  .tunniste-valikko[hidden] {
    display: none;
  }
  .tunniste-nimi {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
    color: #ffd56b;
  }
  .tunniste-napit {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .tunniste-valikko button {
    min-height: 36px;
    padding: 0 12px;
    border: 0;
    border-radius: 999px;
    background: #d4a020;
    color: #141414;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    touch-action: manipulation;
    white-space: nowrap;
  }
  .tunniste-valikko button.tunniste-tiedot,
  .tunniste-valikko button.tunniste-pienenna {
    border: 1px solid #d4a020;
    background: #23232c;
    color: #ffd56b;
  }
  .tunniste-valikko button.tunniste-pienenna {
    border-color: #484857;
    color: #e4e4ec;
  }
  .lataus {
    position: fixed;
    inset: 0;
    z-index: 2147483645;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding: 20px;
    background: #101014;
    color: #f2f2f5;
    text-align: center;
  }
  .lataus h2 {
    margin: 0;
    font-size: 18px;
    color: #ffd56b;
  }
  .lataus p {
    margin: 0;
    max-width: 440px;
    font-size: 14px;
    line-height: 1.45;
    color: #d4d4dc;
  }
`;

const tee = (tag, cls, txt) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (txt != null) el.textContent = String(txt);
    return el;
};

// Muuttaa mahdolliset jäljellä olevat suhteelliset build-polut {{POHJA}}-paikkamerkin kautta testipalvelimelle.
// Ei koske /api-, /avatarimage- tai muihin palvelupolkuihin eikä lisää <base>-elementtiä.
// Testiversio vertaa itseään kupla.cc:n live-versioon ja vaihtaisi itsensä siihen (live swap).
// Kehyksessä näille kahdelle tarkistukselle vastataan 404, jolloin päivitystä ei löydy. Muu liikenne ei muutu.
const LIVE_TARKISTUS = /^https:\/\/kupla\.cc\/(index\.html\?_=|manifest\.json\?t=)\d+$/;
const estaLiveVaihto = (cw) => {
    if (!cw || typeof cw.fetch !== 'function') return;
    const alkuperainen = cw.fetch;
    cw.fetch = function (kohde, asetukset) {
        const osoite = typeof kohde === 'string' ? kohde : String((kohde && (kohde.url || kohde.href)) || '');
        if (LIVE_TARKISTUS.test(osoite)) return Promise.resolve(new cw.Response('', { status: 404 }));
        return alkuperainen.call(cw, kohde, asetukset);
    };
};

const korvaaPohja = (html, pohja) => {
    let out = String(html || '');
    out = out.replace(/\{\{POHJA\}\}/g, pohja);
    // Varmuuden vuoksi myös mahdolliset raa'at suhteelliset ./assets/ ja ./src/ viittaukset.
    out = out.replace(/(["'])\.\/(assets|src)\//g, '$1' + pohja + '$2/');
    return out;
};

// Etsii SocketConnection-olion roomEngine._roomSessionManager-puusta (sama tunnistus kuin SKRIPTIT-OHJE.md:ssä: _cryptoState + dispose).
const etsiYhteys = (juuri) => {
    if (!juuri || typeof juuri !== 'object') return null;
    const nahty = new Set();
    const jono = [juuri];
    while (jono.length) {
        const nyt = jono.shift();
        if (!nyt || typeof nyt !== 'object' || nahty.has(nyt)) continue;
        nahty.add(nyt);
        if (Object.prototype.hasOwnProperty.call(nyt, '_cryptoState') && typeof nyt.dispose === 'function') {
            return nyt;
        }
        let avaimet;
        try { avaimet = Object.keys(nyt); } catch { continue; }
        for (const k of avaimet) {
            if (k === 'parent' || k === 'window' || k === 'document' || k === 'top') continue;
            let v;
            try { v = nyt[k]; } catch { continue; }
            if (v && typeof v === 'object' && !nahty.has(v)) jono.push(v);
        }
    }
    return null;
};

const pysaytaVanhaClient = () => {
    // 0. Huoneskriptimoottori pois päältä ensin (pysaytetty=true, ajastimet pois, koukut palautettu),
    //    jotta se ei käynnistä tai pura mitään yhteyden tai roomEnginen purun aikana eikä myöhemmin.
    //    Tämä skripti pysyy avaamassa kehystä, koska avattu=true estää purun.
    try {
        if (window.huoneskriptit && typeof window.huoneskriptit.pysayta === 'function') {
            window.huoneskriptit.pysayta();
        }
    } catch {}

    // 1. Äänet pois: Kupla Radio ja kaikki mediaelementit.
    try {
        if (window.__kuplaRadioPlayer && typeof window.__kuplaRadioPlayer.tune === 'function') {
            window.__kuplaRadioPlayer.tune(null);
        }
    } catch {}
    try {
        for (const media of document.querySelectorAll('audio, video')) {
            try { media.pause(); media.muted = true; } catch {}
        }
    } catch {}

    // 2. WebSocket hallitusti kiinni: _intentionalClose = true + dispose() estää uudelleenyhdistämisen.
    try {
        const re = window.NitroDevTools && window.NitroDevTools.roomEngine;
        const conn = re && (etsiYhteys(re._roomSessionManager) || etsiYhteys(re));
        if (conn) {
            try { conn._intentionalClose = true; } catch {}
            try { if (conn._reconnectTimer) { clearTimeout(conn._reconnectTimer); conn._reconnectTimer = null; } } catch {}
            try { conn.dispose(); } catch {}
        }
    } catch {}

    // 3. React-juuren purku sammuttaa App.tsx:n ajastimet (mm. rememberToken-uudistuksen) ja katkosruudun.
    try {
        if (window.__kuplaRoot && typeof window.__kuplaRoot.unmount === 'function') {
            window.__kuplaRoot.unmount();
        }
    } catch {}

    // 4. Huonemoottorin purku pysäyttää huoneobjektit ja poistaa kuuntelijat.
    try {
        const re = window.NitroDevTools && window.NitroDevTools.roomEngine;
        if (re && typeof re.dispose === 'function') re.dispose();
    } catch {}

    // 5. Piilotetaan vanha #root, ettei siitä jää mitään näkyviin.
    try {
        const rootEl = document.getElementById('root');
        if (rootEl && rootEl.style) rootEl.style.display = 'none';
    } catch {}
};

// Yhdistetty purkufunktio kaikille kuuntelijoille ja elementeille.
const siivoukset = [];
const rekisteroi = (fn) => siivoukset.push(fn);
const kuuntele = (kohde, tyyppi, fn, opt) => {
    kohde.addEventListener(tyyppi, fn, opt);
    rekisteroi(() => kohde.removeEventListener(tyyppi, fn, opt));
};

let purettu = false;
let avattu = false;
let pysyva = KOMENTO_TILA;
const pura = (pakota) => {
    if (purettu || avattu || (pysyva && !pakota)) return;
    purettu = true;
    while (siivoukset.length) {
        const fn = siivoukset.pop();
        try { fn(); } catch {}
    }
};

// Yksi valikko kerrallaan: jos ohjain on jo ajossa, ei luoda toista käyttöliittymää.
if (!onkoKehyksessa() && window.__kuplaPrTesti && !window.__kuplaPrTesti.purettu) {
    if (KOMENTO_TILA && typeof window.__kuplaPrTesti.pidata === 'function') {
        window.__kuplaPrTesti.pidata();
    } else if (typeof window.__kuplaPrTesti.tarkistaAvain === 'function') {
        try { window.__kuplaPrTesti.tarkistaAvain(); } catch {}
    }
    return () => {};
}

// Jos samanniminen vanha rootti on jostain syystä jäänyt, poistetaan se.
const aiempi = document.getElementById(ROOT_ID);
if (aiempi && aiempi.remove) aiempi.remove();

const host = document.createElement('div');
host.id = ROOT_ID;
const shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
const styleEl = document.createElement('style');
styleEl.textContent = CSS;
const juurisailio = document.createElement('div');
shadow.appendChild(styleEl);
shadow.appendChild(juurisailio);

const liitaHost = () => {
    if (!host.isConnected) {
        (document.documentElement || document.body).appendChild(host);
    }
};
rekisteroi(() => {
    if (host.remove) host.remove();
});

const teeRaahattava = (el, paikkaAvain, vetoKahva) => {
    const aseta = (x, y) => {
        const w = el.offsetWidth || 44;
        const h = el.offsetHeight || 44;
        const nx = Math.min(Math.max(4, x), Math.max(4, window.innerWidth - w - 4));
        const ny = Math.min(Math.max(4, y), Math.max(4, window.innerHeight - h - 4));
        el.style.left = nx + 'px';
        el.style.top = ny + 'px';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.transform = 'none';
    };
    const tallennettu = lsGet(paikkaAvain);
    if (tallennettu) {
        try {
            const p = JSON.parse(tallennettu);
            if (p && typeof p.x === 'number' && typeof p.y === 'number') {
                aseta(p.x, p.y);
            }
        } catch {}
    }
    const kahva = vetoKahva || el;
    let veto = null;
    let siirretty = false;
    kuuntele(kahva, 'pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        const nappi = e.target && e.target.closest ? e.target.closest('button') : null;
        if (nappi && nappi !== kahva) return;
        const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 0, top: 0 };
        veto = { sx: e.clientX, sy: e.clientY, left: r.left, top: r.top };
        siirretty = false;
        if (kahva.setPointerCapture && e.pointerId !== undefined) {
            try { kahva.setPointerCapture(e.pointerId); } catch {}
        }
    });
    kuuntele(kahva, 'pointermove', (e) => {
        if (!veto) return;
        const dx = e.clientX - veto.sx;
        const dy = e.clientY - veto.sy;
        if (!siirretty && Math.hypot(dx, dy) < 5) return;
        siirretty = true;
        if (el.classList) el.classList.add('vetaa');
        aseta(veto.left + dx, veto.top + dy);
    });
    const lopeta = () => {
        if (veto && siirretty && el.getBoundingClientRect) {
            const r = el.getBoundingClientRect();
            lsSet(paikkaAvain, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) }));
        }
        veto = null;
        if (el.classList) el.classList.remove('vetaa');
    };
    kuuntele(kahva, 'pointerup', lopeta);
    kuuntele(kahva, 'pointercancel', lopeta);
    const rajaaRuudulle = () => {
        if (el.getBoundingClientRect && el.style.left) {
            const r = el.getBoundingClientRect();
            aseta(r.left, r.top);
        }
    };
    kuuntele(window, 'resize', rajaaRuudulle);
    kuuntele(window, 'orientationchange', rajaaRuudulle);
    // Vedon jälkeinen click ei saa avata listaa tai valikkoa.
    return { siirrettiin: () => siirretty, rajaaRuudulle };
};

const lataaTakaisin = () => {
    try {
        window.top.location.reload();
    } catch {
        window.location.reload();
    }
};

const naytaTunniste = (nimiTeksti, onTiedot) => {
    const vanha = juurisailio.querySelector && juurisailio.querySelector('.tunniste');
    if (vanha && vanha.remove) vanha.remove();
    const versioOtsikko = nimiTeksti || 'Testiversio';
    const palkki = tee('div', 'tunniste');
    const prNappi = tee('button', 'tunniste-nappi', 'PR');
    prNappi.type = 'button';
    prNappi.title = 'Testiversion valikko. Vedä siirtääksesi.';
    prNappi.setAttribute('aria-label', 'Testiversion valikko: ' + versioOtsikko);
    prNappi.setAttribute('aria-expanded', 'false');

    const valikko = tee('div', 'tunniste-valikko');
    valikko.hidden = true;
    valikko.setAttribute('hidden', '');
    valikko.setAttribute('role', 'group');
    valikko.setAttribute('aria-label', 'Testiversion toiminnot');

    const nimiEl = tee('span', 'tunniste-nimi', versioOtsikko);
    const napit = tee('div', 'tunniste-napit');
    const tiedotNappi = tee('button', 'tunniste-tiedot', 'Tiedot');
    tiedotNappi.type = 'button';
    const takaisin = tee('button', 'tunniste-takaisin', 'Takaisin');
    takaisin.type = 'button';
    const pienenna = tee('button', 'tunniste-pienenna', 'Pienennä');
    pienenna.type = 'button';
    pienenna.setAttribute('aria-label', 'Pienennä');

    let auki = false;
    let raahaus = null;
    const asetaAuki = (tila) => {
        auki = Boolean(tila);
        prNappi.setAttribute('aria-expanded', auki ? 'true' : 'false');
        valikko.hidden = !auki;
        if (auki) {
            if (typeof valikko.removeAttribute === 'function') valikko.removeAttribute('hidden');
            else if (valikko.attrs) delete valikko.attrs.hidden;
            if (palkki.classList && palkki.getBoundingClientRect) {
                const r = palkki.getBoundingClientRect();
                if (r.left > window.innerWidth / 2) palkki.classList.add('tunniste-oikealla');
                else palkki.classList.remove('tunniste-oikealla');
            }
            if (raahaus && raahaus.rajaaRuudulle) raahaus.rajaaRuudulle();
        } else {
            valikko.setAttribute('hidden', '');
        }
    };

    kuuntele(prNappi, 'click', () => {
        if (raahaus && raahaus.siirrettiin()) return;
        asetaAuki(!auki);
    });
    kuuntele(tiedotNappi, 'click', () => {
        asetaAuki(false);
        if (typeof onTiedot === 'function') onTiedot();
    });
    kuuntele(takaisin, 'click', lataaTakaisin);
    kuuntele(pienenna, 'click', () => {
        asetaAuki(false);
        if (typeof prNappi.focus === 'function') {
            try { prNappi.focus(); } catch {}
        }
    });

    if (document && typeof document.addEventListener === 'function') {
        kuuntele(document, 'pointerdown', (e) => {
            if (!auki || !palkki.isConnected) return;
            if (e && typeof e.composedPath === 'function') {
                if (e.composedPath().includes(palkki)) return;
            } else if (palkki.contains && e && e.target && palkki.contains(e.target)) {
                return;
            }
            asetaAuki(false);
        }, true);
        kuuntele(document, 'keydown', (e) => {
            if (!auki || !palkki.isConnected || !e || e.key !== 'Escape') return;
            asetaAuki(false);
            if (typeof prNappi.focus === 'function') {
                try { prNappi.focus(); } catch {}
            }
        });
    }

    napit.appendChild(tiedotNappi);
    napit.appendChild(takaisin);
    napit.appendChild(pienenna);
    valikko.appendChild(nimiEl);
    valikko.appendChild(napit);
    palkki.appendChild(prNappi);
    palkki.appendChild(valikko);
    juurisailio.appendChild(palkki);
    liitaHost();
    raahaus = teeRaahattava(palkki, PR_NAPPI_PAIKKA_LS, prNappi);
    return palkki;
};

// Kehyksessä ajava kopio: ei sisäkkäistä kehystä, ei hakuja, vain tunniste.
if (onkoKehyksessa()) {
    let versioNimi = 'Testiversio';
    try {
        if (window.__kuplaPrTestiVersio && window.__kuplaPrTestiVersio.nimi) {
            versioNimi = window.__kuplaPrTestiVersio.nimi;
        }
    } catch {}
    // Pyydetään pääikkunaa piilottamaan oma tunnisteensa, ettei niitä ole kahta päällekkäin.
    try {
        if (window.parent && typeof window.parent.__kuplaPrTestiPiilotaTunniste === 'function') {
            window.parent.__kuplaPrTestiPiilotaTunniste();
        }
    } catch {}
    naytaTunniste(versioNimi, () => {
        try {
            if (window.parent && typeof window.parent.__kuplaPrTestiAvaaTiedot === 'function') {
                window.parent.__kuplaPrTestiAvaaTiedot();
            }
        } catch {}
    });
    return pura;
}

// Vain sallituille käyttäjille: muille ei näy mitään eikä mitään haeta.
const userId = haeKayttajaId();
if (!SALLITUT.has(userId)) {
    return pura;
}

const sailytaAvain = AVAIN_SAILYTA_KAYTTAJAT.has(userId);
const haeAvain = () => {
    const huoneAvain = etsiAvainHuoneesta(sailytaAvain);
    if (huoneAvain) return huoneAvain;
    if (sailytaAvain) {
        const tallennettu = lsGet(AVAIN_LS);
        if (typeof tallennettu === 'string' && tallennettu.trim()) return tallennettu.trim();
    }
    return null;
};
const kasittele404Avain = (res) => {
    if (res && res.status === 404) {
        lsDel(AVAIN_LS);
        aktiivinenAvain = null;
        return true;
    }
    return false;
};
const avainKuuntelijat = new Set();
const ilmoitaAvainKuuntelijoille = () => {
    for (const fn of Array.from(avainKuuntelijat)) {
        try { fn(); } catch {}
    }
};

// Poistetaan mahdollinen vanha selaimen muistiin jäänyt avain muilta käyttäjiltä.
if (!sailytaAvain) {
    lsDel(AVAIN_LS);
}

let aktiivinenKehys = null;
let paneeliTausta = null;
let aktiivinenSisalto = null;
let aktiivinenVersioOsa = null;
let aktiivinenRakennaOsa = null;
let avausNappi = null;
let latausEl = null;
let automaattisestiAvattu = false;
let virheNakyvissa = false;
let aktiivinenAvain = null;
let tilaData = null;
let tilaVirhe = false;
let tilaHaettu = false;
let tilaAjastin = null;
let aikaAjastin = null;
let tilaOhjain = null;
let tilaHakuNro = 0;
let versioHakuNro = 0;
let rakennaLahetetaan = false;
let rakennaVirhe = '';
let valitutPrt = new Set();
let omaTyoId = null;
let omaTyo = null;
let omaTyoAlkoiMs = 0;
let korostettuVersioId = '';
let valmisIlmoitus = false;
let viimeisinVersioLista = null;
let avatutPrTiedot = new Set();
let avatutPrRungot = new Set();
let huomioLomakkeet = new Map();
let poistoVahvistusId = '';
let poistoVirheMap = new Map();
let poistoLahetetaanId = '';
let versioPoistoVahvistusId = '';
let versioPoistoVirheMap = new Map();
let versioPoistoLahetetaanId = '';
let viimeisinTilaAvain = '';
let viimeisinVersioAvain = '';
let avattuVersio = null;
let tietoPaneeliTausta = null;
let tietoPaneeliSisalto = null;
let tietoPaneeliHuomiot = [];
let tietoPaneeliTila = null;
let tietoPaneeliLadataan = false;
let tietoPaneeliVirhe = '';
let haetaanSuoraanId = '';

const apiOsoite = (avain, polku) => PALVELIN + '/pr/' + encodeURIComponent(avain) + '/api/' + polku;

const onkoSallittuPrLinkki = (url) => typeof url === 'string' && url.startsWith(PR_LINKKI_ETULIITE);

const prNimi = (pr) => {
    if (!pr || typeof pr !== 'object') return '';
    if (typeof pr.suomeksi === 'string' && pr.suomeksi.trim()) return pr.suomeksi.trim();
    return typeof pr.otsikko === 'string' ? pr.otsikko : '';
};

const muotoileAika = (iso) => {
    if (!iso || typeof iso !== 'string') return '';
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    try {
        const d = new Date(ms);
        if (typeof d.toLocaleString === 'function') {
            return d.toLocaleString('fi-FI', {
                year: 'numeric',
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        }
        return d.toString();
    } catch {
        return '';
    }
};

const pysaytaNappaimet = (el) => {
    for (const tyyppi of ['keydown', 'keyup', 'keypress']) {
        kuuntele(el, tyyppi, (e) => {
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        });
    }
};

const teePrLinkki = (url, teksti = 'Avaa GitHubissa') => {
    if (!onkoSallittuPrLinkki(url)) return null;
    const a = tee('a', 'pr-linkki', teksti);
    a.href = url;
    a.setAttribute('href', url);
    a.target = '_blank';
    a.setAttribute('target', '_blank');
    a.rel = 'noopener noreferrer';
    a.setAttribute('rel', 'noopener noreferrer');
    return a;
};

const laskeTilaAvain = (data) => {
    try {
        return JSON.stringify(data || null);
    } catch {
        return String(Date.now());
    }
};

const tarkistaVanhentuminen = (v, tila) => {
    const syyt = [];
    const avoimetPrt = [];
    if (!v || typeof v !== 'object' || !tila || typeof tila !== 'object') {
        return { vanhentunut: false, syyt, avoimetPrt, voiPaivittaa: false, paivitysTyyppi: '' };
    }

    // 1. Pohja (origin/main)
    if (typeof v.pohja === 'string' && v.pohja && typeof tila.pohja === 'string' && tila.pohja) {
        if (v.pohja !== tila.pohja) {
            syyt.push('Peliin on tullut uusi versio');
        }
    }

    // 2 & 3. PR:t (jos versiorivillä on prt-taulukko)
    const prt = Array.isArray(v.prt) ? v.prt.filter((p) => p && Number.isFinite(Number(p.nro))) : [];
    const avoimetSaatavilla = Array.isArray(tila.avoimet);
    const avoimetMap = new Map();
    if (avoimetSaatavilla) {
        for (const a of tila.avoimet) {
            if (a && Number.isFinite(Number(a.nro))) {
                avoimetMap.set(Number(a.nro), a);
            }
        }
    }
    if (prt.length && avoimetSaatavilla) {
        for (const pr of prt) {
            const nro = Number(pr.nro);
            const avoin = avoimetMap.get(nro);
            if (!avoin) {
                syyt.push('PR ' + nro + ' on suljettu tai jo pelissä');
            } else {
                avoimetPrt.push(nro);
                if (typeof pr.kommitti === 'string' && pr.kommitti && typeof avoin.kommitti === 'string' && avoin.kommitti) {
                    if (pr.kommitti !== avoin.kommitti) {
                        syyt.push('PR ' + nro + ' on muuttunut');
                    }
                }
            }
        }
    }

    // 4. Käsin koottu versio (haara)
    if (typeof v.haara === 'string' && v.haara && typeof v.kommitti === 'string' && v.kommitti) {
        const haarat = tila.haarat && typeof tila.haarat === 'object' ? tila.haarat : null;
        const nykyCommit = haarat && typeof haarat[v.haara] === 'string' ? haarat[v.haara] : '';
        if (nykyCommit && v.kommitti !== nykyCommit) {
            syyt.push('Paketti on muuttunut');
        }
    }

    const vanhentunut = syyt.length > 0;
    let voiPaivittaa = false;
    let paivitysTyyppi = '';
    if (vanhentunut) {
        if (prt.length > 0) {
            if (avoimetPrt.length > 0) {
                voiPaivittaa = true;
                paivitysTyyppi = 'prt';
            }
        } else if (typeof v.haara === 'string' && v.haara) {
            voiPaivittaa = true;
            paivitysTyyppi = 'versio';
        }
    }

    return { vanhentunut, syyt, avoimetPrt, voiPaivittaa, paivitysTyyppi };
};

const laskeVersioTilaAvain = (data) => {
    if (!data || typeof data !== 'object') return '';
    const avoimet = Array.isArray(data.avoimet)
        ? data.avoimet.map((a) => (a ? [Number(a.nro), typeof a.kommitti === 'string' ? a.kommitti : ''] : null))
        : null;
    try {
        return JSON.stringify({
            pohja: typeof data.pohja === 'string' ? data.pohja : '',
            haarat: data.haarat && typeof data.haarat === 'object' ? data.haarat : {},
            avoimet,
            kone: data.kone !== false,
            kesken: onkoOmaTyoKesken(),
            lahetetaan: rakennaLahetetaan
        });
    } catch {
        return '';
    }
};

const laskeVersioAvain = (lista, huomiot) => {
    try {
        return JSON.stringify({
            lista: Array.isArray(lista) ? lista : [],
            huomiot: Array.isArray(huomiot) ? huomiot : [],
            tilaAvain: laskeVersioTilaAvain(tilaData),
            korostettuVersioId
        });
    } catch {
        return String(Date.now());
    }
};

const haeKaikkiHuomiot = (onOverlay) => {
    if (onOverlay) return Array.isArray(tietoPaneeliHuomiot) ? tietoPaneeliHuomiot : [];
    return (tilaData && Array.isArray(tilaData.huomiot)) ? tilaData.huomiot : [];
};

const haeHuomiotKohteelle = (kohde, laji, onOverlay) => {
    const lista = haeKaikkiHuomiot(onOverlay);
    return lista.filter((h) => h && h.kohde === kohde && (!laji || h.laji === laji));
};

const haeLomakeTila = (lomakeAvain) => {
    if (!huomioLomakkeet.has(lomakeAvain)) {
        huomioLomakkeet.set(lomakeAvain, {
            auki: false,
            teksti: '',
            laji: 'huomio',
            virhe: '',
            lahetetaan: false
        });
    }
    return huomioLomakkeet.get(lomakeAvain);
};

const talletaVieritysJaKohdistus = (sailio) => {
    if (!sailio) return null;
    let aktiivinen = null;
    try {
        if (shadow && shadow.activeElement) aktiivinen = shadow.activeElement;
        else if (document && document.activeElement) aktiivinen = document.activeElement;
    } catch {}
    let lomakeAvain = '';
    let lajiValinta = false;
    let selStart = null;
    let selEnd = null;
    if (aktiivinen && typeof aktiivinen.getAttribute === 'function') {
        lomakeAvain = aktiivinen.getAttribute('data-lomake-avain') || '';
        lajiValinta = aktiivinen.getAttribute('data-lomake-laji') === '1';
        if (typeof aktiivinen.selectionStart === 'number') selStart = aktiivinen.selectionStart;
        if (typeof aktiivinen.selectionEnd === 'number') selEnd = aktiivinen.selectionEnd;
    }
    return {
        scrollTop: typeof sailio.scrollTop === 'number' ? sailio.scrollTop : 0,
        lomakeAvain,
        lajiValinta,
        selStart,
        selEnd
    };
};

const palautaVieritysJaKohdistus = (sailio, talletettu) => {
    if (!sailio || !talletettu) return;
    if (typeof talletettu.scrollTop === 'number') {
        sailio.scrollTop = talletettu.scrollTop;
    }
    if (!talletettu.lomakeAvain || !sailio.querySelectorAll) return;
    const tag = talletettu.lajiValinta ? 'select' : 'textarea';
    const ehdokkaat = sailio.querySelectorAll(tag);
    for (const el of ehdokkaat) {
        if (el && typeof el.getAttribute === 'function' && el.getAttribute('data-lomake-avain') === talletettu.lomakeAvain) {
            if (typeof el.focus === 'function') {
                try { el.focus(); } catch {}
            }
            if (!talletettu.lajiValinta && typeof talletettu.selStart === 'number' && typeof talletettu.selEnd === 'number' && typeof el.setSelectionRange === 'function') {
                try { el.setSelectionRange(talletettu.selStart, talletettu.selEnd); } catch {}
            }
            break;
        }
    }
};

const onkoOmaTyoKesken = () => Boolean(omaTyoId && omaTyo && KESKEN_VAIHEET.has(omaTyo.vaihe));

const muotoileKulunutAika = (alkoiIso, varaMs) => {
    let alkoiMs = Number.isFinite(varaMs) ? varaMs : 0;
    if (alkoiIso) {
        const parsed = Date.parse(alkoiIso);
        if (Number.isFinite(parsed) && parsed > 0) alkoiMs = parsed;
    }
    if (!(alkoiMs > 0)) return '0 s';
    const sek = Math.max(0, Math.floor((Date.now() - alkoiMs) / 1000));
    const min = Math.floor(sek / 60);
    const jaljella = sek % 60;
    return min > 0 ? (min + ' min ' + jaljella + ' s') : (jaljella + ' s');
};

const lopetaTilaKysely = () => {
    if (tilaAjastin !== null) {
        try { clearInterval(tilaAjastin); } catch {}
        tilaAjastin = null;
    }
    if (tilaOhjain) {
        try { tilaOhjain.abort(); } catch {}
        tilaOhjain = null;
    }
};

const lopetaAikaAjastin = () => {
    if (aikaAjastin !== null) {
        try { clearInterval(aikaAjastin); } catch {}
        aikaAjastin = null;
    }
};

const lopetaKaikkiAjastimet = () => {
    lopetaTilaKysely();
    lopetaAikaAjastin();
};

const paivitaAvausNappiTeksti = () => {
    if (!avausNappi) return;
    avausNappi.textContent = 'PR';
    avausNappi.setAttribute('aria-label', valmisIlmoitus ? 'Avaa PR-testiversiot, uusi versio valmis' : 'Avaa PR-testiversiot');
    avausNappi.setAttribute('aria-expanded', paneeliTausta ? 'true' : 'false');
    if (valmisIlmoitus) {
        avausNappi.appendChild(tee('span', 'pr-valmis-merkki', 'Valmis'));
    }
    if (avausNappi.classList) {
        if (valmisIlmoitus) avausNappi.classList.add('avausnappi-valmis');
        else avausNappi.classList.remove('avausnappi-valmis');
    }
};

const jarjestaVersiot = (lista) => {
    if (!Array.isArray(lista)) return [];
    if (!korostettuVersioId) return lista;
    const osuma = [];
    const muut = [];
    for (const v of lista) {
        if (v && v.id === korostettuVersioId) osuma.push(v);
        else muut.push(v);
    }
    return osuma.concat(muut);
};

rekisteroi(() => {
    lopetaKaikkiAjastimet();
    if (aktiivinenKehys && aktiivinenKehys.remove) aktiivinenKehys.remove();
    aktiivinenKehys = null;
    try { delete window.__kuplaPrTestiPiilotaTunniste; } catch {}
    try { delete window.__kuplaPrTestiAvaaTiedot; } catch {}
});

window.__kuplaPrTestiPiilotaTunniste = () => {
    const t = juurisailio.querySelector && juurisailio.querySelector('.tunniste');
    if (t && t.remove) t.remove();
};

const naytaVirheRuutu = (otsikko, kuvaus) => {
    if (latausEl && latausEl.remove) latausEl.remove();
    if (aktiivinenKehys && aktiivinenKehys.remove) {
        aktiivinenKehys.remove();
        aktiivinenKehys = null;
    }
    const r = tee('div', 'lataus');
    r.appendChild(tee('h2', '', otsikko));
    r.appendChild(tee('p', '', kuvaus));
    const nappi = tee('button', 'paanappi', 'Palaa tavalliseen versioon');
    nappi.type = 'button';
    kuuntele(nappi, 'click', lataaTakaisin);
    r.appendChild(nappi);
    latausEl = r;
    juurisailio.appendChild(r);
    liitaHost();
};

const naytaLatausRuutu = (otsikko, kuvaus) => {
    if (latausEl && latausEl.remove) latausEl.remove();
    const r = tee('div', 'lataus');
    r.appendChild(tee('h2', '', otsikko));
    r.appendChild(tee('p', '', kuvaus));
    const nappi = tee('button', 'sivunappi', 'Peruuta ja palaa');
    nappi.type = 'button';
    kuuntele(nappi, 'click', lataaTakaisin);
    r.appendChild(nappi);
    latausEl = r;
    juurisailio.appendChild(r);
    liitaHost();
};

const avaaVersio = async (avain, versio) => {
    if (avattu) return;
    avattu = true;
    avattuVersio = versio || null;
    lopetaKaikkiAjastimet();
    const nimi = versio && versio.nimi ? versio.nimi : (versio && versio.id ? versio.id : 'Testiversio');
    if (paneeliTausta && paneeliTausta.remove) { paneeliTausta.remove(); paneeliTausta = null; }
    if (avausNappi && avausNappi.remove) { avausNappi.remove(); avausNappi = null; }

    window.__kuplaPrTestiAvaaTiedot = () => {
        void avaaVersioTietoPaneeli();
    };

    naytaLatausRuutu('Avataan testiversiota: ' + nimi, 'Haetaan version sivua...');
    naytaTunniste(nimi, () => {
        void avaaVersioTietoPaneeli();
    });

    const pohja = PALVELIN + '/pr/' + encodeURIComponent(avain) + '/' + encodeURIComponent(versio.id) + '/';
    let indexHtml;
    let httpVirhe = 0;
    let kelvotonHtml = false;
    try {
        const res = await fetch(pohja + 'index.html', { cache: 'no-store' });
        if (!res.ok) {
            httpVirhe = res.status;
            kasittele404Avain(res);
            throw new Error('HTTP');
        }
        indexHtml = await res.text();
        if (!indexHtml || !/<html|<!doctype/i.test(indexHtml)) {
            kelvotonHtml = true;
            throw new Error('HTML');
        }
    } catch {
        const syy = httpVirhe ? ('HTTP ' + httpVirhe) : (kelvotonHtml ? 'Sivu ei ollut kelvollista HTML:ää.' : 'Yhteys epäonnistui.');
        naytaVirheRuutu('Testiversion lataus epäonnistui', 'Version "' + nimi + '" lataaminen epäonnistui (' + syy + '). Tavallinen versio palautuu napista.');
        return;
    }

    const kasiteltyHtml = korvaaPohja(indexHtml, pohja);
    pysaytaVanhaClient();

    const kehys = document.createElement('iframe');
    kehys.id = KEHYS_ID;
    kehys.name = KEHYS_NIMI;
    kehys.src = KEHYS_SRC;
    kehys.setAttribute('allow', ALLOW_ATTR);
    kehys.setAttribute('allowfullscreen', '');
    kehys.style.position = 'fixed';
    kehys.style.inset = '0';
    kehys.style.width = '100%';
    kehys.style.height = '100%';
    kehys.style.border = '0';
    kehys.style.margin = '0';
    kehys.style.padding = '0';
    kehys.style.zIndex = '2147483644';
    kehys.style.background = '#101014';

    let kirjoitettu = false;
    kuuntele(kehys, 'load', () => {
        if (kirjoitettu || purettu) return;
        kirjoitettu = true;
        try {
            const cw = kehys.contentWindow;
            const doc = kehys.contentDocument || (cw && cw.document);
            if (!doc) throw new Error('Kehyksen dokumentti ei ole saatavilla.');
            if (cw) {
                cw.__kuplaPrTestiKehys = true;
                cw.__kuplaPrTestiVersio = { id: versio.id, nimi };
            }
            doc.open();
            estaLiveVaihto(cw);
            doc.write(kasiteltyHtml);
            doc.close();
            if (latausEl && latausEl.remove) { latausEl.remove(); latausEl = null; }
        } catch (err) {
            const syy = err && err.message ? err.message : String(err);
            naytaVirheRuutu('Testiversion käynnistys epäonnistui', 'Kehyksen kirjoitus epäonnistui (' + syy + '). Palaa tavalliseen versioon napista.');
        }
    });
    kuuntele(kehys, 'error', () => {
        if (purettu) return;
        naytaVirheRuutu('Kehyksen lataus epäonnistui', 'Sivun kehystä ei voitu ladata. Palaa tavalliseen versioon napista.');
    });

    aktiivinenKehys = kehys;
    (document.documentElement || document.body).appendChild(kehys);
};

const suljePaneeli = () => {
    lopetaAikaAjastin();
    if (!onkoOmaTyoKesken()) {
        lopetaTilaKysely();
    }
    if (paneeliTausta && paneeliTausta.remove) {
        paneeliTausta.remove();
        paneeliTausta = null;
    }
    aktiivinenSisalto = null;
    aktiivinenVersioOsa = null;
    aktiivinenRakennaOsa = null;
    virheNakyvissa = false;
    if (!avattu && !KOMENTO_TILA) naytaAvausNappi();
};

const naytaAvausNappi = () => {
    if (avausNappi && avausNappi.isConnected) {
        paivitaAvausNappiTeksti();
        return;
    }
    avausNappi = tee('button', 'avausnappi', 'PR');
    avausNappi.type = 'button';
    avausNappi.title = 'Avaa testiversioiden lista. Vedä siirtääksesi.';
    paivitaAvausNappiTeksti();
    let raahaus = null;
    kuuntele(avausNappi, 'click', () => {
        if (raahaus && raahaus.siirrettiin()) return;
        void avaaPaneeli();
    });
    juurisailio.appendChild(avausNappi);
    liitaHost();
    raahaus = teeRaahattava(avausNappi, PR_NAPPI_PAIKKA_LS);
};

const naytaListaVirhe = (versioOsa) => {
    virheNakyvissa = true;
    versioOsa.textContent = '';
    versioOsa.appendChild(tee('p', 'virhe', 'Testiversioiden lista ei aukea juuri nyt.'));
    const yrita = tee('button', 'paanappi', 'Yritä uudelleen');
    yrita.type = 'button';
    kuuntele(yrita, 'click', () => {
        const avain = haeAvain();
        if (avain) {
            aktiivinenAvain = avain;
            void lataaVersiot(versioOsa, avain);
            if (aktiivinenRakennaOsa) {
                kaynnistaTilaKysely(avain);
                void haeTila(avain);
            }
        } else {
            naytaListaVirhe(versioOsa);
        }
    });
    versioOsa.appendChild(yrita);
};

const piirraAktiivisetNakyma = (onOverlay) => {
    if (onOverlay) {
        piirraVersioTietoPaneeli();
        return;
    }
    const talletettu = talletaVieritysJaKohdistus(aktiivinenSisalto);
    if (aktiivinenVersioOsa && viimeisinVersioLista !== null) {
        naytaVersiolista(aktiivinenVersioOsa, aktiivinenAvain, viimeisinVersioLista, true);
    }
    if (aktiivinenRakennaOsa) {
        piirraRakennaOsio(true);
    }
    palautaVieritysJaKohdistus(aktiivinenSisalto, talletettu);
};

const tallennaHuomio = async (avain, kohde, lomakeAvain, onOverlay) => {
    const tila = haeLomakeTila(lomakeAvain);
    if (tila.lahetetaan) return;
    const teksti = String(tila.teksti || '').trim();
    if (!teksti) {
        tila.virhe = 'Kirjoita huomion teksti ennen tallennusta.';
        piirraAktiivisetNakyma(onOverlay);
        return;
    }
    if (!avain) {
        tila.virhe = 'Avainta ei löydy huoneesta. Huomiota ei voitu tallentaa.';
        piirraAktiivisetNakyma(onOverlay);
        return;
    }
    tila.lahetetaan = true;
    tila.virhe = '';
    piirraAktiivisetNakyma(onOverlay);

    let res;
    try {
        res = await fetch(apiOsoite(avain, 'huomio'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kohde, laji: tila.laji, teksti })
        });
    } catch {
        tila.lahetetaan = false;
        tila.virhe = 'Huomion tallennus epäonnistui. Tarkista yhteys ja yritä uudelleen.';
        piirraAktiivisetNakyma(onOverlay);
        return;
    }

    let data = null;
    try { data = await res.json(); } catch {}
    tila.lahetetaan = false;

    if (!res.ok) {
        tila.virhe = (data && typeof data.virhe === 'string' && data.virhe.trim())
            ? data.virhe.trim()
            : 'Huomion tallennus epäonnistui.';
        piirraAktiivisetNakyma(onOverlay);
        return;
    }

    const uusiId = data && typeof data.id === 'string' ? data.id : '';
    const uusiHuomio = {
        id: uusiId || ('local-' + Date.now()),
        kohde,
        laji: tila.laji,
        teksti,
        aika: new Date().toISOString()
    };
    if (onOverlay) {
        tietoPaneeliHuomiot = Array.isArray(tietoPaneeliHuomiot) ? tietoPaneeliHuomiot.concat([uusiHuomio]) : [uusiHuomio];
    } else if (tilaData && typeof tilaData === 'object') {
        tilaData.huomiot = Array.isArray(tilaData.huomiot) ? tilaData.huomiot.concat([uusiHuomio]) : [uusiHuomio];
        viimeisinTilaAvain = laskeTilaAvain(tilaData);
    }

    tila.auki = false;
    tila.teksti = '';
    tila.virhe = '';
    piirraAktiivisetNakyma(onOverlay);
};

const poistaHuomio = async (avain, huomioId, onOverlay) => {
    if (!huomioId || poistoLahetetaanId === huomioId) return;
    if (!avain) {
        poistoVirheMap.set(huomioId, 'Avainta ei löydy huoneesta. Huomiota ei voitu poistaa.');
        piirraAktiivisetNakyma(onOverlay);
        return;
    }
    poistoLahetetaanId = huomioId;
    poistoVirheMap.delete(huomioId);
    piirraAktiivisetNakyma(onOverlay);

    let res;
    try {
        res = await fetch(apiOsoite(avain, 'huomio/poista'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: huomioId })
        });
    } catch {
        poistoLahetetaanId = '';
        poistoVirheMap.set(huomioId, 'Huomion poisto epäonnistui. Tarkista yhteys.');
        piirraAktiivisetNakyma(onOverlay);
        return;
    }

    let data = null;
    try { data = await res.json(); } catch {}
    poistoLahetetaanId = '';

    if (!res.ok) {
        const msg = (data && typeof data.virhe === 'string' && data.virhe.trim())
            ? data.virhe.trim()
            : 'Huomion poisto epäonnistui.';
        poistoVirheMap.set(huomioId, msg);
        piirraAktiivisetNakyma(onOverlay);
        return;
    }

    if (onOverlay) {
        tietoPaneeliHuomiot = (Array.isArray(tietoPaneeliHuomiot) ? tietoPaneeliHuomiot : []).filter((h) => h && h.id !== huomioId);
    } else if (tilaData && Array.isArray(tilaData.huomiot)) {
        tilaData.huomiot = tilaData.huomiot.filter((h) => h && h.id !== huomioId);
        viimeisinTilaAvain = laskeTilaAvain(tilaData);
    }
    poistoVahvistusId = '';
    poistoVirheMap.delete(huomioId);
    piirraAktiivisetNakyma(onOverlay);
};

const piirraHuomioRivi = (h, avain, onOverlay, etuliite) => {
    const rivi = tee('li', h.laji === 'testaus' ? 'huomio-rivi huomio-rivi-testaus' : 'huomio-rivi');
    const teksti = etuliite ? (etuliite + ': ' + (h.teksti || '')) : (h.teksti || '');
    rivi.appendChild(tee('div', 'huomio-teksti', teksti));

    const meta = tee('div', 'huomio-meta');
    const aikaTeksti = muotoileAika(h.aika);
    const lajiTeksti = h.laji === 'testaus' ? 'Testausohje' : 'Huomio';
    meta.appendChild(tee('span', '', aikaTeksti ? (lajiTeksti + ' · ' + aikaTeksti) : lajiTeksti));

    if (h.id) {
        const toiminnot = tee('div', 'huomio-toiminnot');
        if (poistoVahvistusId === h.id) {
            toiminnot.appendChild(tee('span', '', 'Poistetaanko?'));
            const kylla = tee('button', 'huomio-pieni-nappi huomio-vaara-nappi', poistoLahetetaanId === h.id ? 'Poistetaan...' : 'Kyllä, poista');
            kylla.type = 'button';
            kylla.disabled = poistoLahetetaanId === h.id;
            kuuntele(kylla, 'click', () => {
                void poistaHuomio(avain, h.id, onOverlay);
            });
            const peru = tee('button', 'huomio-pieni-nappi', 'Peruuta');
            peru.type = 'button';
            peru.disabled = poistoLahetetaanId === h.id;
            kuuntele(peru, 'click', () => {
                poistoVahvistusId = '';
                poistoVirheMap.delete(h.id);
                piirraAktiivisetNakyma(onOverlay);
            });
            toiminnot.appendChild(kylla);
            toiminnot.appendChild(peru);
        } else {
            const poista = tee('button', 'huomio-pieni-nappi', 'Poista');
            poista.type = 'button';
            kuuntele(poista, 'click', () => {
                poistoVahvistusId = h.id;
                poistoVirheMap.delete(h.id);
                piirraAktiivisetNakyma(onOverlay);
            });
            toiminnot.appendChild(poista);
        }
        meta.appendChild(toiminnot);
    }
    rivi.appendChild(meta);

    if (h.id && poistoVirheMap.has(h.id)) {
        rivi.appendChild(tee('div', 'virhe', poistoVirheMap.get(h.id)));
    }
    return rivi;
};

const piirraHuomioLomake = (kohde, lomakeAvain, avain, onOverlay) => {
    const alue = tee('div', 'huomio-lomake-alue');
    const tila = haeLomakeTila(lomakeAvain);

    if (!tila.auki) {
        const avaa = tee('button', 'sivunappi', 'Lisää huomio tai testausohje');
        avaa.type = 'button';
        kuuntele(avaa, 'click', () => {
            tila.auki = true;
            tila.virhe = '';
            piirraAktiivisetNakyma(onOverlay);
        });
        alue.appendChild(avaa);
        return alue;
    }

    const lomake = tee('div', 'huomio-lomake');
    const kentta = document.createElement('textarea');
    kentta.className = 'huomio-kentta';
    kentta.placeholder = 'Kirjoita huomio tai testausohje...';
    kentta.value = tila.teksti;
    kentta.setAttribute('data-lomake-avain', lomakeAvain);
    pysaytaNappaimet(kentta);
    kuuntele(kentta, 'input', () => {
        tila.teksti = kentta.value;
    });
    lomake.appendChild(kentta);

    const lajiValinta = document.createElement('select');
    lajiValinta.className = 'huomio-laji';
    lajiValinta.setAttribute('data-lomake-avain', lomakeAvain);
    lajiValinta.setAttribute('data-lomake-laji', '1');
    const optHuomio = document.createElement('option');
    optHuomio.value = 'huomio';
    optHuomio.textContent = 'Huomio';
    const optTestaus = document.createElement('option');
    optTestaus.value = 'testaus';
    optTestaus.textContent = 'Testausohje';
    lajiValinta.appendChild(optHuomio);
    lajiValinta.appendChild(optTestaus);
    lajiValinta.value = tila.laji;
    pysaytaNappaimet(lajiValinta);
    kuuntele(lajiValinta, 'change', () => {
        tila.laji = lajiValinta.value === 'testaus' ? 'testaus' : 'huomio';
    });
    lomake.appendChild(lajiValinta);

    if (tila.virhe) {
        lomake.appendChild(tee('div', 'virhe', tila.virhe));
    }

    const napit = tee('div', 'huomio-napit');
    const tallenna = tee('button', 'paanappi', tila.lahetetaan ? 'Tallennetaan...' : 'Tallenna');
    tallenna.type = 'button';
    tallenna.disabled = tila.lahetetaan;
    kuuntele(tallenna, 'click', () => {
        tila.teksti = kentta.value;
        void tallennaHuomio(avain, kohde, lomakeAvain, onOverlay);
    });
    const peruuta = tee('button', 'sivunappi', 'Peruuta');
    peruuta.type = 'button';
    peruuta.disabled = tila.lahetetaan;
    kuuntele(peruuta, 'click', () => {
        tila.auki = false;
        tila.virhe = '';
        piirraAktiivisetNakyma(onOverlay);
    });
    napit.appendChild(tallenna);
    napit.appendChild(peruuta);
    lomake.appendChild(napit);
    alue.appendChild(lomake);
    return alue;
};

const piirraPrTiedot = (pr, tiedotAvain, avain, onOverlay) => {
    const laatikko = tee('div', 'pr-tiedot');
    const nro = Number(pr.nro);
    const kohde = 'pr-' + nro;

    if (pr.kuvaus) {
        laatikko.appendChild(tee('div', 'kortti-kuvaus', pr.kuvaus));
    }

    const testattava = Array.isArray(pr.testattava) ? pr.testattava : [];
    const testausHuomiot = haeHuomiotKohteelle(kohde, 'testaus', onOverlay);
    if (testattava.length || testausHuomiot.length) {
        laatikko.appendChild(tee('div', 'kortti-otsikko kortti-otsikko-testaa', 'Mitä testataan'));
        if (testattava.length) {
            const ol = tee('ol', 'testattava');
            for (const t of testattava) {
                ol.appendChild(tee('li', '', t));
            }
            laatikko.appendChild(ol);
        }
        if (testausHuomiot.length) {
            const ul = tee('ul', 'huomio-lista');
            for (const h of testausHuomiot) {
                ul.appendChild(piirraHuomioRivi(h, avain, onOverlay, ''));
            }
            laatikko.appendChild(ul);
        }
    }

    const muutHuomiot = haeHuomiotKohteelle(kohde, 'huomio', onOverlay);
    if (muutHuomiot.length) {
        laatikko.appendChild(tee('div', 'kortti-otsikko', 'Huomiot'));
        const ul = tee('ul', 'huomio-lista');
        for (const h of muutHuomiot) {
            ul.appendChild(piirraHuomioRivi(h, avain, onOverlay, ''));
        }
        laatikko.appendChild(ul);
    }

    const toiminnot = tee('div', 'pr-tiedot-toiminnot');
    const linkki = teePrLinkki(pr.linkki, 'Avaa GitHubissa');
    if (linkki) toiminnot.appendChild(linkki);

    const runkoTeksti = typeof pr.runko === 'string' ? pr.runko : '';
    const runkoAvain = tiedotAvain + ':runko';
    if (runkoTeksti) {
        const runkoAuki = avatutPrRungot.has(runkoAvain);
        const runkoNappi = tee('button', 'sivunappi', runkoAuki ? 'Piilota PR-teksti' : 'Näytä koko PR-teksti');
        runkoNappi.type = 'button';
        kuuntele(runkoNappi, 'click', () => {
            if (avatutPrRungot.has(runkoAvain)) avatutPrRungot.delete(runkoAvain);
            else avatutPrRungot.add(runkoAvain);
            piirraAktiivisetNakyma(onOverlay);
        });
        toiminnot.appendChild(runkoNappi);
    }
    if (toiminnot.children.length) {
        laatikko.appendChild(toiminnot);
    }

    if (runkoTeksti && avatutPrRungot.has(runkoAvain)) {
        const pre = tee('pre', 'pr-runko', runkoTeksti);
        laatikko.appendChild(pre);
    }

    laatikko.appendChild(piirraHuomioLomake(kohde, tiedotAvain + ':lomake', avain, onOverlay));
    return laatikko;
};

const poistaVersio = async (avain, versioId) => {
    if (!versioId || versioPoistoLahetetaanId === versioId) return;
    if (!avain) {
        versioPoistoVirheMap.set(versioId, 'Avainta ei löydy huoneesta. Buildia ei voitu poistaa.');
        piirraAktiivisetNakyma(false);
        return;
    }
    versioPoistoLahetetaanId = versioId;
    versioPoistoVirheMap.delete(versioId);
    piirraAktiivisetNakyma(false);

    let res;
    try {
        res = await fetch(apiOsoite(avain, 'versio/poista'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: versioId })
        });
    } catch {
        versioPoistoLahetetaanId = '';
        versioPoistoVirheMap.set(versioId, 'Buildin poisto epäonnistui. Tarkista yhteys.');
        piirraAktiivisetNakyma(false);
        return;
    }

    let data = null;
    try { data = await res.json(); } catch {}
    versioPoistoLahetetaanId = '';

    if (!res.ok) {
        const msg = (data && typeof data.virhe === 'string' && data.virhe.trim())
            ? data.virhe.trim()
            : 'Buildin poisto epäonnistui.';
        versioPoistoVirheMap.set(versioId, msg);
        piirraAktiivisetNakyma(false);
        return;
    }

    if (Array.isArray(viimeisinVersioLista)) {
        viimeisinVersioLista = viimeisinVersioLista.filter((x) => !(x && x.id === versioId));
    }
    if (tilaData && Array.isArray(tilaData.huomiot)) {
        tilaData.huomiot = tilaData.huomiot.filter((h) => !(h && h.kohde === versioId && !/^pr-d+$/.test(versioId)));
        viimeisinTilaAvain = laskeTilaAvain(tilaData);
    }
    versioPoistoVahvistusId = '';
    versioPoistoVirheMap.delete(versioId);
    piirraAktiivisetNakyma(false);
};

const paivitaVersio = async (avain, payload) => {
    if (purettu || avattu || !avain || rakennaLahetetaan) return;
    if (tilaData && tilaData.kone === false) return;
    rakennaLahetetaan = true;
    rakennaVirhe = '';
    valmisIlmoitus = false;
    paivitaAvausNappiTeksti();
    piirraAktiivisetNakyma(false);

    let res;
    try {
        res = await fetch(apiOsoite(avain, 'rakenna'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    } catch {
        rakennaLahetetaan = false;
        if (purettu || avattu) return;
        rakennaVirhe = 'Päivityspyyntö epäonnistui. Tarkista yhteys ja yritä uudelleen.';
        piirraAktiivisetNakyma(false);
        return;
    }

    let data = null;
    try { data = await res.json(); } catch {}
    rakennaLahetetaan = false;
    if (purettu || avattu) return;

    if (!res.ok) {
        rakennaVirhe = (data && typeof data.virhe === 'string' && data.virhe.trim())
            ? data.virhe.trim()
            : 'Päivityspyyntö epäonnistui.';
        piirraAktiivisetNakyma(false);
        return;
    }

    const id = data && typeof data.id === 'string' ? data.id : '';
    if (!id) {
        rakennaVirhe = 'Palvelin ei palauttanut rakennustyön tunnistetta.';
        piirraAktiivisetNakyma(false);
        return;
    }

    omaTyoId = id;
    omaTyoAlkoiMs = Date.now();
    omaTyo = {
        id,
        prt: Array.isArray(payload.prt) ? payload.prt.slice() : [],
        vaihe: 'jonossa',
        alkoi: new Date(omaTyoAlkoiMs).toISOString(),
        viesti: '',
        ristiriidat: [],
        versio: typeof payload.versio === 'string' ? payload.versio : ''
    };
    rakennaVirhe = '';
    synkronoiAikaAjastin();
    kaynnistaTilaKysely(avain);
    piirraAktiivisetNakyma(false);
};

const piirraVersioKortti = (v, avain, onOverlay) => {
    const kortti = tee('div', 'kortti');
    const versioId = v && v.id ? String(v.id) : '';
    const tila = onOverlay ? (tietoPaneeliTila || tilaData) : tilaData;
    const vanhentuma = tarkistaVanhentuminen(v, tila);

    const ylaRivi = tee('div', 'kortti-yla');
    ylaRivi.appendChild(tee('span', 'kortti-nimi', (v && v.nimi) || versioId));
    if (vanhentuma.vanhentunut) {
        ylaRivi.appendChild(tee('span', 'vanhentunut-merkki', 'Vanhentunut'));
    }
    kortti.appendChild(ylaRivi);

    if (vanhentuma.vanhentunut) {
        const laatikko = tee('div', 'vanhentunut-laatikko');
        const syyLista = tee('ul', 'vanhentunut-syyt');
        for (const syy of vanhentuma.syyt) {
            syyLista.appendChild(tee('li', '', syy));
        }
        laatikko.appendChild(syyLista);
        kortti.appendChild(laatikko);
    }

    const rakennettuTeksti = v && v.rakennettu ? muotoileAika(v.rakennettu) : '';
    if (rakennettuTeksti) {
        kortti.appendChild(tee('span', 'kortti-aika', 'Rakennettu: ' + rakennettuTeksti));
    }

    if (v && v.kuvaus) {
        kortti.appendChild(tee('span', 'kortti-kuvaus', v.kuvaus));
    }

    if (v && Array.isArray(v.muutokset) && v.muutokset.length) {
        kortti.appendChild(tee('div', 'kortti-otsikko', 'Mitä muuttui'));
        const ul = tee('ul', 'muutokset');
        for (const m of v.muutokset) {
            ul.appendChild(tee('li', '', m));
        }
        kortti.appendChild(ul);
    }

    const prt = v && Array.isArray(v.prt) ? v.prt.filter((p) => p && Number.isFinite(Number(p.nro))) : [];
    const buildTestausHuomiot = versioId ? haeHuomiotKohteelle(versioId, 'testaus', onOverlay) : [];
    const buildMuutHuomiot = versioId ? haeHuomiotKohteelle(versioId, 'huomio', onOverlay) : [];

    const prTestausRivit = [];
    const prHuomioRivit = [];
    for (const pr of prt) {
        const nro = Number(pr.nro);
        const prKohde = 'pr-' + nro;
        for (const h of haeHuomiotKohteelle(prKohde, 'testaus', onOverlay)) {
            prTestausRivit.push({ h, etuliite: 'PR ' + nro });
        }
        for (const h of haeHuomiotKohteelle(prKohde, 'huomio', onOverlay)) {
            prHuomioRivit.push({ h, etuliite: 'PR ' + nro });
        }
    }

    const vTestattava = v && Array.isArray(v.testattava) ? v.testattava : [];
    if (vTestattava.length || buildTestausHuomiot.length || prTestausRivit.length) {
        kortti.appendChild(tee('div', 'kortti-otsikko kortti-otsikko-testaa', 'Mitä testataan'));
        if (vTestattava.length) {
            const ol = tee('ol', 'testattava');
            for (const t of vTestattava) {
                ol.appendChild(tee('li', '', t));
            }
            kortti.appendChild(ol);
        }
        if (buildTestausHuomiot.length || prTestausRivit.length) {
            const ul = tee('ul', 'huomio-lista');
            for (const h of buildTestausHuomiot) ul.appendChild(piirraHuomioRivi(h, avain, onOverlay, ''));
            for (const r of prTestausRivit) ul.appendChild(piirraHuomioRivi(r.h, avain, onOverlay, r.etuliite));
            kortti.appendChild(ul);
        }
    }

    if (buildMuutHuomiot.length || prHuomioRivit.length) {
        kortti.appendChild(tee('div', 'kortti-otsikko', 'Huomiot'));
        const ul = tee('ul', 'huomio-lista');
        for (const h of buildMuutHuomiot) ul.appendChild(piirraHuomioRivi(h, avain, onOverlay, ''));
        for (const r of prHuomioRivit) ul.appendChild(piirraHuomioRivi(r.h, avain, onOverlay, r.etuliite));
        kortti.appendChild(ul);
    }

    if (prt.length) {
        const prLista = tee('div', 'build-prt');
        for (const pr of prt) {
            const nro = Number(pr.nro);
            const tiedotAvain = (onOverlay ? 'overlay:' : 'build:') + versioId + ':' + nro;
            const auki = avatutPrTiedot.has(tiedotAvain);
            const kohta = tee('div', 'build-pr-kohta');
            const rivi = tee('div', 'build-pr-rivi');
            const nimi = prNimi(pr);
            rivi.appendChild(tee('span', 'build-pr-nimi', nimi ? ('PR ' + nro + ' ' + nimi) : ('PR ' + nro)));
            if (pr.luonnos) {
                rivi.appendChild(tee('span', 'pr-luonnos', 'luonnos'));
            }
            const toiminnot = tee('div', 'build-pr-toiminnot');
            const linkki = teePrLinkki(pr.linkki, 'Avaa GitHubissa');
            if (linkki) toiminnot.appendChild(linkki);
            const tiedotNappi = tee('button', 'sivunappi pr-tiedot-nappi', auki ? 'Piilota' : 'Tiedot');
            tiedotNappi.type = 'button';
            tiedotNappi.setAttribute('aria-expanded', auki ? 'true' : 'false');
            kuuntele(tiedotNappi, 'click', () => {
                if (avatutPrTiedot.has(tiedotAvain)) avatutPrTiedot.delete(tiedotAvain);
                else avatutPrTiedot.add(tiedotAvain);
                piirraAktiivisetNakyma(onOverlay);
            });
            toiminnot.appendChild(tiedotNappi);
            rivi.appendChild(toiminnot);
            kohta.appendChild(rivi);
            if (auki) {
                kohta.appendChild(piirraPrTiedot(pr, tiedotAvain, avain, onOverlay));
            }
            prLista.appendChild(kohta);
        }
        kortti.appendChild(prLista);
    }

    if (versioId) {
        kortti.appendChild(piirraHuomioLomake(versioId, (onOverlay ? 'overlay:' : 'build:') + versioId + ':lomake', avain, onOverlay));
    }

    if (!onOverlay) {
        const avaaNappi = tee('button', 'paanappi kortti-avaa', 'Avaa tämä versio');
        avaaNappi.type = 'button';
        kuuntele(avaaNappi, 'click', () => {
            void avaaVersio(avain, v);
        });
        kortti.appendChild(avaaNappi);

        if (versioId) {
            const toiminnot = tee('div', 'kortti-toiminnot');
            if (vanhentuma.vanhentunut && vanhentuma.voiPaivittaa) {
                const konePaalla = !tilaData || tilaData.kone !== false;
                const paivitaNappi = tee('button', 'sivunappi kortti-paivita-nappi', 'Päivitä');
                paivitaNappi.type = 'button';
                paivitaNappi.disabled = !konePaalla || rakennaLahetetaan || onkoOmaTyoKesken();
                kuuntele(paivitaNappi, 'click', () => {
                    if (paivitaNappi.disabled) return;
                    if (vanhentuma.paivitysTyyppi === 'prt') {
                        void paivitaVersio(avain, { prt: vanhentuma.avoimetPrt });
                    } else if (vanhentuma.paivitysTyyppi === 'versio') {
                        void paivitaVersio(avain, { versio: versioId });
                    }
                });
                toiminnot.appendChild(paivitaNappi);
            }
            if (versioPoistoVahvistusId !== versioId) {
                const poistaNappi = tee('button', 'sivunappi kortti-poista-nappi', 'Poista');
                poistaNappi.type = 'button';
                kuuntele(poistaNappi, 'click', () => {
                    versioPoistoVahvistusId = versioId;
                    versioPoistoVirheMap.delete(versioId);
                    piirraAktiivisetNakyma(false);
                });
                toiminnot.appendChild(poistaNappi);
            }
            if (toiminnot.children.length) {
                kortti.appendChild(toiminnot);
            }

            if (versioPoistoVahvistusId === versioId) {
                const varmistus = tee('div', 'versio-poisto-varmistus');
                varmistus.appendChild(tee('div', '', v && v.haara ? 'Poistetaanko build? Sitä ei voi rakentaa uudelleen valikosta.' : 'Poistetaanko build? Sen voi rakentaa uudelleen.'));
                const napit = tee('div', 'versio-poisto-napit');
                const vahvista = tee('button', 'sivunappi versio-poisto-vahvista', versioPoistoLahetetaanId === versioId ? 'Poistetaan...' : 'Poista');
                vahvista.type = 'button';
                vahvista.disabled = versioPoistoLahetetaanId === versioId;
                kuuntele(vahvista, 'click', () => {
                    void poistaVersio(avain, versioId);
                });
                const peruuta = tee('button', 'sivunappi', 'Peruuta');
                peruuta.type = 'button';
                peruuta.disabled = versioPoistoLahetetaanId === versioId;
                kuuntele(peruuta, 'click', () => {
                    versioPoistoVahvistusId = '';
                    versioPoistoVirheMap.delete(versioId);
                    piirraAktiivisetNakyma(false);
                });
                napit.appendChild(vahvista);
                napit.appendChild(peruuta);
                varmistus.appendChild(napit);
                kortti.appendChild(varmistus);
            }

            if (versioPoistoVirheMap.has(versioId)) {
                kortti.appendChild(tee('div', 'virhe', versioPoistoVirheMap.get(versioId)));
            }
        }
    }

    return kortti;
};

const suljeVersioTietoPaneeli = () => {
    if (tietoPaneeliTausta && tietoPaneeliTausta.remove) {
        tietoPaneeliTausta.remove();
    }
    tietoPaneeliTausta = null;
    tietoPaneeliSisalto = null;
};

const piirraVersioTietoPaneeli = () => {
    if (!tietoPaneeliSisalto || !avattuVersio) return;
    const talletettu = talletaVieritysJaKohdistus(tietoPaneeliSisalto);
    tietoPaneeliSisalto.textContent = '';

    if (tietoPaneeliLadataan) {
        tietoPaneeliSisalto.appendChild(tee('p', 'teksti', 'Haetaan huomioita...'));
    } else if (tietoPaneeliVirhe) {
        tietoPaneeliSisalto.appendChild(tee('p', 'virhe', tietoPaneeliVirhe));
    }

    tietoPaneeliSisalto.appendChild(piirraVersioKortti(avattuVersio, aktiivinenAvain, true));
    palautaVieritysJaKohdistus(tietoPaneeliSisalto, talletettu);
};

const avaaVersioTietoPaneeli = async () => {
    if (!avattuVersio) return;
    if (tietoPaneeliTausta) {
        suljeVersioTietoPaneeli();
        return;
    }

    const tausta = tee('div', 'tausta tieto-tausta');
    const paneeli = tee('div', 'paneeli tieto-paneeli');
    const yla = tee('div', 'yla');
    const otsikko = (avattuVersio && avattuVersio.nimi) ? avattuVersio.nimi : 'Version tiedot';
    yla.appendChild(tee('h2', '', otsikko));
    const sulje = tee('button', 'sulje', '×');
    sulje.type = 'button';
    sulje.setAttribute('aria-label', 'Sulje');
    kuuntele(sulje, 'click', suljeVersioTietoPaneeli);
    yla.appendChild(sulje);

    const sisalto = tee('div', 'sisalto');
    paneeli.appendChild(yla);
    paneeli.appendChild(sisalto);
    tausta.appendChild(paneeli);
    kuuntele(tausta, 'click', (e) => {
        if (e.target === tausta) suljeVersioTietoPaneeli();
    });

    tietoPaneeliTausta = tausta;
    tietoPaneeliSisalto = sisalto;
    juurisailio.appendChild(tausta);
    liitaHost();

    tietoPaneeliHuomiot = (tilaData && Array.isArray(tilaData.huomiot)) ? tilaData.huomiot.slice() : [];
    tietoPaneeliTila = tilaData;
    tietoPaneeliVirhe = '';
    if (aktiivinenAvain) {
        tietoPaneeliLadataan = true;
        piirraVersioTietoPaneeli();
        try {
            const res = await fetch(apiOsoite(aktiivinenAvain, 'tila'), { cache: 'no-store' });
            if (res.ok) {
                const data = await res.json();
                if (data && typeof data === 'object' && !Array.isArray(data)) {
                    tietoPaneeliTila = data;
                    if (Array.isArray(data.huomiot)) {
                        tietoPaneeliHuomiot = data.huomiot;
                    }
                }
            } else {
                kasittele404Avain(res);
                tietoPaneeliVirhe = 'Huomioiden haku epäonnistui.';
            }
        } catch {
            tietoPaneeliVirhe = 'Huomioiden haku epäonnistui.';
        }
        tietoPaneeliLadataan = false;
    }
    piirraVersioTietoPaneeli();
};

const naytaVersiolista = (versioOsa, avain, lista, pakota) => {
    virheNakyvissa = false;
    viimeisinVersioLista = Array.isArray(lista) ? lista.slice() : [];
    const uusiAvain = laskeVersioAvain(viimeisinVersioLista, haeKaikkiHuomiot(false));
    if (!pakota && uusiAvain === viimeisinVersioAvain && versioOsa.children.length > 0) {
        return;
    }
    viimeisinVersioAvain = uusiAvain;
    const talletettu = pakota ? null : talletaVieritysJaKohdistus(aktiivinenSisalto);
    const jarjestetty = jarjestaVersiot(viimeisinVersioLista);
    versioOsa.textContent = '';
    versioOsa.appendChild(tee('h3', 'osio-otsikko', 'Ohje'));
    const ohje = tee('ul', 'komento-ohje');
    for (const rivi of [
        'Kirjoita chattiin :pr missä huoneessa tahansa: valikko aukeaa, ja toinen :pr sulkee sen.',
        ':pr superbundle avaa suoraan mobiilipaketin.',
        'Ensimmäisellä kerralla :pr käy PR-huoneessa noin sekunnin ja palaa itse takaisin.',
        'Avaa tämä versio käynnistää pelin testiversiona. Muut pelaajat eivät näe eroa.',
        'Testiversiossa PR-nappi avaa valikon ja Takaisin palaa tavalliseen peliin. Sivun päivitys tekee saman.',
        'Vanhentunut tarkoittaa, että pelistä on tullut uudempi versio. Testiversion voi silti avata.'
    ]) ohje.appendChild(tee('li', 'teksti', rivi));
    versioOsa.appendChild(ohje);
    versioOsa.appendChild(tee('h3', 'osio-otsikko', 'Valmiit testiversiot'));
    if (!jarjestetty.length) {
        versioOsa.appendChild(tee('p', 'teksti', 'Testiversioita ei ole juuri nyt saatavilla.'));
        if (talletettu) palautaVieritysJaKohdistus(aktiivinenSisalto, talletettu);
        return;
    }
    versioOsa.appendChild(tee('p', 'teksti', 'Valitse testiversio.'));
    const k = tee('div', 'lista');
    for (const v of jarjestetty) {
        k.appendChild(piirraVersioKortti(v, avain, false));
    }
    versioOsa.appendChild(k);
    if (talletettu) palautaVieritysJaKohdistus(aktiivinenSisalto, talletettu);
};

const lataaVersiot = async (versioOsa, avain) => {
    const hakuId = ++versioHakuNro;
    virheNakyvissa = false;
    if (!viimeisinVersioLista) {
        versioOsa.textContent = '';
        versioOsa.appendChild(tee('p', 'teksti', 'Haetaan testiversioita...'));
    }
    let res;
    try {
        res = await fetch(PALVELIN + '/pr/' + encodeURIComponent(avain) + '/versiot.json', { cache: 'no-store' });
    } catch {
        if (purettu || avattu || hakuId !== versioHakuNro || versioOsa !== aktiivinenVersioOsa) return;
        naytaListaVirhe(versioOsa);
        return;
    }
    if (purettu || avattu || hakuId !== versioHakuNro || versioOsa !== aktiivinenVersioOsa) return;
    if (!res.ok) {
        kasittele404Avain(res);
        naytaListaVirhe(versioOsa);
        return;
    }
    let data;
    try {
        data = await res.json();
    } catch {
        if (purettu || avattu || hakuId !== versioHakuNro || versioOsa !== aktiivinenVersioOsa) return;
        naytaListaVirhe(versioOsa);
        return;
    }
    if (purettu || avattu || hakuId !== versioHakuNro || versioOsa !== aktiivinenVersioOsa) return;
    if (!Array.isArray(data)) {
        naytaListaVirhe(versioOsa);
        return;
    }
    naytaVersiolista(versioOsa, avain, data);
};

const synkronoiAikaAjastin = () => {
    if (paneeliTausta && !purettu && !avattu && onkoOmaTyoKesken()) {
        if (aikaAjastin === null && typeof setInterval === 'function') {
            aikaAjastin = setInterval(() => {
                if (purettu || avattu || !paneeliTausta || !onkoOmaTyoKesken()) {
                    lopetaAikaAjastin();
                    return;
                }
                const aikaEl = aktiivinenRakennaOsa && aktiivinenRakennaOsa.querySelector
                    ? aktiivinenRakennaOsa.querySelector('.tyo-aika')
                    : null;
                if (aikaEl && omaTyo) {
                    aikaEl.textContent = 'Kulunut aika: ' + muotoileKulunutAika(omaTyo.alkoi, omaTyoAlkoiMs);
                }
            }, 1000); // Kello päivittyy kerran sekunnissa kun paneeli on auki ja työ on kesken
        }
    } else {
        lopetaAikaAjastin();
    }
};

const kaynnistaTilaKysely = (avain) => {
    if (purettu || avattu || !avain) return;
    if (tilaAjastin !== null) return;
    if (typeof setInterval !== 'function') return;
    tilaAjastin = setInterval(() => {
        if (purettu || avattu) {
            lopetaKaikkiAjastimet();
            return;
        }
        if (!paneeliTausta && !onkoOmaTyoKesken()) {
            lopetaTilaKysely();
            return;
        }
        const nytAvain = haeAvain() || aktiivinenAvain;
        if (!nytAvain) return;
        void haeTila(nytAvain);
    }, TILA_VALI_MS);
};

const rakennaValituista = async (avain) => {
    if (purettu || avattu || !avain || rakennaLahetetaan) return;
    const prt = Array.from(valitutPrt).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    if (!prt.length) return;
    if (tilaData && tilaData.kone === false) return;

    rakennaLahetetaan = true;
    rakennaVirhe = '';
    valmisIlmoitus = false;
    paivitaAvausNappiTeksti();
    piirraRakennaOsio();

    let res;
    try {
        res = await fetch(apiOsoite(avain, 'rakenna'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prt })
        });
    } catch {
        rakennaLahetetaan = false;
        if (purettu || avattu) return;
        rakennaVirhe = 'Rakennuspyyntö epäonnistui. Tarkista yhteys ja yritä uudelleen.';
        piirraRakennaOsio();
        return;
    }

    let data = null;
    try { data = await res.json(); } catch {}
    rakennaLahetetaan = false;
    if (purettu || avattu) return;

    if (!res.ok) {
        rakennaVirhe = (data && typeof data.virhe === 'string' && data.virhe.trim())
            ? data.virhe.trim()
            : 'Rakennuspyyntö epäonnistui.';
        piirraRakennaOsio();
        return;
    }

    const id = data && typeof data.id === 'string' ? data.id : '';
    if (!id) {
        rakennaVirhe = 'Palvelin ei palauttanut rakennustyön tunnistetta.';
        piirraRakennaOsio();
        return;
    }

    omaTyoId = id;
    omaTyoAlkoiMs = Date.now();
    omaTyo = {
        id,
        prt,
        vaihe: 'jonossa',
        alkoi: new Date(omaTyoAlkoiMs).toISOString(),
        viesti: '',
        ristiriidat: [],
        versio: ''
    };
    rakennaVirhe = '';
    synkronoiAikaAjastin();
    kaynnistaTilaKysely(avain);
    piirraRakennaOsio();
};

const piirraTyoLaatikko = (osio, avain) => {
    const tyo = omaTyo || (tilaData && tilaData.tyo ? tilaData.tyo : null);
    if (!tyo) return;
    const onOma = Boolean(omaTyoId && tyo.id === omaTyoId);
    const vaihe = String(tyo.vaihe || '');

    if (KESKEN_VAIHEET.has(vaihe)) {
        const laatikko = tee('div', 'tyo-tila');
        const vaiheNimi = VAIHE_TEKSTIT[vaihe] || vaihe;
        laatikko.appendChild(tee('div', 'tyo-vaihe', vaiheNimi));
        laatikko.appendChild(tee('div', 'tyo-aika', 'Kulunut aika: ' + muotoileKulunutAika(tyo.alkoi, onOma ? omaTyoAlkoiMs : 0)));
        if (tyo.viesti) {
            laatikko.appendChild(tee('div', 'teksti', tyo.viesti));
        }
        laatikko.appendChild(tee('div', 'tyo-ohje', 'Rakentaminen kestää noin neljä minuuttia. Voit sulkea valikon.'));
        osio.appendChild(laatikko);
        return;
    }

    if (vaihe === 'ristiriita') {
        const laatikko = tee('div', 'virhe');
        laatikko.appendChild(tee('div', 'tyo-vaihe', 'Ristiriita'));
        if (tyo.viesti) {
            laatikko.appendChild(tee('div', '', tyo.viesti));
        } else {
            laatikko.appendChild(tee('div', '', 'Valitut PR:t eivät sovi yhteen.'));
        }
        const ristiriidat = Array.isArray(tyo.ristiriidat) ? tyo.ristiriidat : [];
        if (ristiriidat.length) {
            const ul = tee('ul', 'ristiriita-lista');
            for (const r of ristiriidat) {
                const nroTeksti = r && r.nro != null ? ('PR ' + r.nro) : 'PR';
                const tiedostot = r && Array.isArray(r.tiedostot) ? r.tiedostot.filter(Boolean) : [];
                const rivi = tiedostot.length ? (nroTeksti + ': ' + tiedostot.join(', ')) : nroTeksti;
                ul.appendChild(tee('li', '', rivi));
            }
            laatikko.appendChild(ul);
        }
        osio.appendChild(laatikko);
        return;
    }

    if (vaihe === 'virhe') {
        const laatikko = tee('div', 'virhe');
        laatikko.appendChild(tee('div', '', tyo.viesti || 'Rakennus epäonnistui.'));
        osio.appendChild(laatikko);
        const yrita = tee('button', 'sivunappi', 'Yritä uudelleen');
        yrita.type = 'button';
        kuuntele(yrita, 'click', () => {
            if (!valitutPrt.size && Array.isArray(tyo.prt)) {
                for (const n of tyo.prt) {
                    if (Number.isFinite(Number(n))) valitutPrt.add(Number(n));
                }
            }
            omaTyoId = null;
            omaTyo = null;
            void rakennaValituista(avain);
        });
        osio.appendChild(yrita);
        return;
    }

    if (vaihe === 'valmis' && onOma) {
        const laatikko = tee('div', 'tyo-tila');
        laatikko.appendChild(tee('div', 'tyo-vaihe', 'Valmis'));
        laatikko.appendChild(tee('div', 'teksti', tyo.viesti || 'Uusi testiversio on listan ylimpänä.'));
        osio.appendChild(laatikko);
    }
};

const piirraRakennaOsio = (pakota) => {
    const osio = aktiivinenRakennaOsa;
    if (!osio || purettu || avattu) return;
    const talletettu = pakota ? null : talletaVieritysJaKohdistus(aktiivinenSisalto);
    const avain = haeAvain() || aktiivinenAvain;
    osio.textContent = '';
    osio.appendChild(tee('h3', 'rakenna-otsikko', 'Tee oma testiversio'));

    if (!tilaHaettu && !tilaVirhe) {
        osio.appendChild(tee('p', 'teksti', 'Haetaan avoimia PR:iä...'));
        if (talletettu) palautaVieritysJaKohdistus(aktiivinenSisalto, talletettu);
        return;
    }

    if (tilaVirhe || !tilaData) {
        osio.appendChild(tee('p', 'virhe', 'PR-lista ei aukea juuri nyt.'));
        if (omaTyo || rakennaVirhe) {
            piirraTyoLaatikko(osio, avain);
        }
        if (talletettu) palautaVieritysJaKohdistus(aktiivinenSisalto, talletettu);
        return;
    }

    const konePaalla = tilaData.kone !== false;
    if (!konePaalla) {
        osio.appendChild(tee('p', 'virhe', 'Rakennuskone ei ole juuri nyt päällä.'));
    }

    if (rakennaVirhe) {
        osio.appendChild(tee('p', 'virhe', rakennaVirhe));
        const yrita = tee('button', 'sivunappi', 'Yritä uudelleen');
        yrita.type = 'button';
        kuuntele(yrita, 'click', () => {
            void rakennaValituista(avain);
        });
        osio.appendChild(yrita);
    }

    piirraTyoLaatikko(osio, avain);

    const avoimet = Array.isArray(tilaData.avoimet) ? tilaData.avoimet : [];
    let rakennaNappi = null;
    const paivitaNappi = () => {
        if (!rakennaNappi) return;
        const lkm = valitutPrt.size;
        rakennaNappi.textContent = 'Rakenna valituista (' + lkm + ')';
        rakennaNappi.disabled = !konePaalla || lkm === 0 || rakennaLahetetaan || onkoOmaTyoKesken();
    };

    if (!avoimet.length) {
        osio.appendChild(tee('p', 'teksti', 'Avoimia PR:iä ei ole juuri nyt.'));
    } else {
        const lista = tee('div', 'pr-lista');
        for (const pr of avoimet) {
            if (!pr || !Number.isFinite(Number(pr.nro))) continue;
            const nro = Number(pr.nro);
            const tiedotAvain = 'pr:' + nro;
            const tiedotAuki = avatutPrTiedot.has(tiedotAvain);
            const kohta = tee('div', 'pr-kohta');
            const rivi = tee('div', valitutPrt.has(nro) ? 'pr-rivi pr-rivi-valittu' : 'pr-rivi');
            const valintaAlue = tee('label', 'pr-valinta-alue');
            const valinta = document.createElement('input');
            valinta.type = 'checkbox';
            valinta.className = 'pr-valinta';
            valinta.checked = valitutPrt.has(nro);
            valinta.value = String(nro);
            kuuntele(valinta, 'change', () => {
                if (valinta.checked) valitutPrt.add(nro);
                else valitutPrt.delete(nro);
                rivi.className = valinta.checked ? 'pr-rivi pr-rivi-valittu' : 'pr-rivi';
                paivitaNappi();
            });
            valintaAlue.appendChild(valinta);
            valintaAlue.appendChild(tee('span', 'pr-nro', 'PR ' + nro));
            const nimiTeksti = prNimi(pr);
            if (nimiTeksti) {
                valintaAlue.appendChild(tee('span', 'pr-otsikko', nimiTeksti));
            }
            if (pr.luonnos) {
                valintaAlue.appendChild(tee('span', 'pr-luonnos', 'luonnos'));
            }
            rivi.appendChild(valintaAlue);

            const tiedotNappi = tee('button', 'sivunappi pr-tiedot-nappi', tiedotAuki ? 'Piilota' : 'Tiedot');
            tiedotNappi.type = 'button';
            tiedotNappi.setAttribute('aria-expanded', tiedotAuki ? 'true' : 'false');
            kuuntele(tiedotNappi, 'click', () => {
                if (avatutPrTiedot.has(tiedotAvain)) avatutPrTiedot.delete(tiedotAvain);
                else avatutPrTiedot.add(tiedotAvain);
                piirraAktiivisetNakyma(false);
            });
            rivi.appendChild(tiedotNappi);
            kohta.appendChild(rivi);

            if (tiedotAuki) {
                kohta.appendChild(piirraPrTiedot(pr, tiedotAvain, avain, false));
            }
            lista.appendChild(kohta);
        }
        osio.appendChild(lista);
    }

    rakennaNappi = tee('button', 'paanappi rakenna-nappi', '');
    rakennaNappi.type = 'button';
    paivitaNappi();
    kuuntele(rakennaNappi, 'click', () => {
        if (rakennaNappi.disabled) return;
        void rakennaValituista(avain);
    });
    osio.appendChild(rakennaNappi);
    if (talletettu) palautaVieritysJaKohdistus(aktiivinenSisalto, talletettu);
};

const kasitteleTila = (avain, data) => {
    const aiemminKesken = onkoOmaTyoKesken();
    const uusiTilaAvain = laskeTilaAvain(data);
    const dataMuuttui = !tilaHaettu || tilaVirhe || uusiTilaAvain !== viimeisinTilaAvain;
    const aiemmatHuomiot = (tilaData && Array.isArray(tilaData.huomiot)) ? JSON.stringify(tilaData.huomiot) : '[]';
    const uudetHuomiot = (data && Array.isArray(data.huomiot)) ? JSON.stringify(data.huomiot) : '[]';
    const huomiotMuuttuivat = aiemmatHuomiot !== uudetHuomiot;
    const aiempiVersioTila = laskeVersioTilaAvain(tilaData);

    tilaData = data;
    tilaHaettu = true;
    tilaVirhe = false;
    viimeisinTilaAvain = uusiTilaAvain;

    if (omaTyoId) {
        const tyo = data.tyo;
        const jonossa = Array.isArray(data.jonossa) ? data.jonossa : [];
        const jonossaOsuma = jonossa.find((j) => j && j.id === omaTyoId);
        if (tyo && tyo.id === omaTyoId) {
            omaTyo = tyo;
        } else if (jonossaOsuma) {
            omaTyo = {
                id: omaTyoId,
                prt: Array.isArray(jonossaOsuma.prt) ? jonossaOsuma.prt : (omaTyo ? omaTyo.prt : []),
                vaihe: 'jonossa',
                alkoi: omaTyo ? omaTyo.alkoi : '',
                viesti: '',
                ristiriidat: [],
                versio: ''
            };
        }

        if (aiemminKesken && omaTyo && omaTyo.vaihe === 'valmis') {
            korostettuVersioId = omaTyo.versio || '';
            if (paneeliTausta && aktiivinenVersioOsa) {
                valmisIlmoitus = false;
                void lataaVersiot(aktiivinenVersioOsa, avain);
            } else {
                valmisIlmoitus = true;
                paivitaAvausNappiTeksti();
            }
        }
    }

    synkronoiAikaAjastin();
    if (!paneeliTausta && !onkoOmaTyoKesken()) {
        lopetaTilaKysely();
    }
    if (paneeliTausta && dataMuuttui) {
        const talletettu = talletaVieritysJaKohdistus(aktiivinenSisalto);
        const uusiVersioTila = laskeVersioTilaAvain(tilaData);
        if ((huomiotMuuttuivat || uusiVersioTila !== aiempiVersioTila) && aktiivinenVersioOsa && viimeisinVersioLista !== null) {
            naytaVersiolista(aktiivinenVersioOsa, avain, viimeisinVersioLista, true);
        }
        piirraRakennaOsio(true);
        palautaVieritysJaKohdistus(aktiivinenSisalto, talletettu);
    }
};

const haeTila = async (avain) => {
    if (purettu || avattu || !avain) return;
    const hakuId = ++tilaHakuNro;
    if (tilaOhjain) {
        try { tilaOhjain.abort(); } catch {}
        tilaOhjain = null;
    }
    const ohjain = typeof AbortController === 'function' ? new AbortController() : null;
    tilaOhjain = ohjain;
    let res;
    try {
        const init = { cache: 'no-store' };
        if (ohjain) init.signal = ohjain.signal;
        res = await fetch(apiOsoite(avain, 'tila'), init);
    } catch {
        if (tilaOhjain === ohjain) tilaOhjain = null;
        if (purettu || avattu || hakuId !== tilaHakuNro) return;
        tilaVirhe = true;
        if (paneeliTausta) piirraRakennaOsio();
        return;
    }
    if (tilaOhjain === ohjain) tilaOhjain = null;
    if (purettu || avattu || hakuId !== tilaHakuNro) return;
    if (!res.ok) {
        kasittele404Avain(res);
        tilaVirhe = true;
        if (paneeliTausta) piirraRakennaOsio();
        return;
    }
    let data;
    try {
        data = await res.json();
    } catch {
        if (purettu || avattu || hakuId !== tilaHakuNro) return;
        tilaVirhe = true;
        if (paneeliTausta) piirraRakennaOsio();
        return;
    }
    if (purettu || avattu || hakuId !== tilaHakuNro) return;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        tilaVirhe = true;
        if (paneeliTausta) piirraRakennaOsio();
        return;
    }
    kasitteleTila(avain, data);
};

const avaaPaneeli = async () => {
    if (avattu || paneeliTausta) return;
    if (avausNappi && avausNappi.remove) { avausNappi.remove(); avausNappi = null; }
    valmisIlmoitus = false;

    const tausta = tee('div', 'tausta');
    const paneeli = tee('div', 'paneeli');
    const yla = tee('div', 'yla');
    yla.appendChild(tee('h2', '', 'PR-testiversiot'));
    const sulje = tee('button', 'sulje', '×');
    sulje.type = 'button';
    sulje.setAttribute('aria-label', 'Sulje');
    kuuntele(sulje, 'click', suljePaneeli);
    yla.appendChild(sulje);

    const sisalto = tee('div', 'sisalto');
    const versioOsa = tee('div', 'versio-osio');
    const rakennaOsa = tee('div', 'rakenna-osio');
    sisalto.appendChild(versioOsa);
    sisalto.appendChild(rakennaOsa);

    const ala = tee('div', 'ala');
    const paivitaLista = tee('button', 'sivunappi', 'Päivitä lista');
    paivitaLista.type = 'button';
    kuuntele(paivitaLista, 'click', () => {
        const avain = haeAvain();
        if (avain) {
            aktiivinenAvain = avain;
            void lataaVersiot(versioOsa, avain);
            kaynnistaTilaKysely(avain);
            void haeTila(avain);
        } else {
            naytaListaVirhe(versioOsa);
        }
    });
    ala.appendChild(paivitaLista);

    paneeli.appendChild(yla);
    paneeli.appendChild(sisalto);
    paneeli.appendChild(ala);
    tausta.appendChild(paneeli);
    kuuntele(tausta, 'click', (e) => {
        if (e.target === tausta) suljePaneeli();
    });

    paneeliTausta = tausta;
    aktiivinenSisalto = sisalto;
    aktiivinenVersioOsa = versioOsa;
    aktiivinenRakennaOsa = rakennaOsa;
    juurisailio.appendChild(tausta);
    liitaHost();

    const avain = haeAvain();
    if (!avain) {
        naytaListaVirhe(versioOsa);
    } else {
        aktiivinenAvain = avain;
        piirraRakennaOsio();
        kaynnistaTilaKysely(avain);
        synkronoiAikaAjastin();
        void haeTila(avain);
        await lataaVersiot(versioOsa, avain);
    }
};

const kytkeHuoneTapahtumat = (onPaivitys) => {
    let re;
    try { re = window.NitroDevTools && window.NitroDevTools.roomEngine; } catch { return; }
    if (!re) return;
    const metodit = ['objectsInitialized', 'addFurnitureFloor', 'updateRoomObjectFloor', 'addFurnitureWall', 'updateRoomObjectWall'];
    for (const nimi of metodit) {
        const alkup = re[nimi];
        if (typeof alkup !== 'function') continue;
        const oma = Object.prototype.hasOwnProperty.call(re, nimi);
        const kaare = function () {
            const tulos = alkup.apply(this, arguments);
            if (!purettu && !avattu) {
                try { onPaivitys(); } catch {}
            }
            return tulos;
        };
        re[nimi] = kaare;
        rekisteroi(() => {
            if (re[nimi] === kaare) {
                if (oma) re[nimi] = alkup;
                else delete re[nimi];
            }
        });
    }
};

const avaaVersioId = async (versioId) => {
    const kohdeId = String(versioId || '').trim();
    if (!kohdeId) return { ok: false, tila: 'virhe', viesti: 'Version tunnus puuttuu.' };
    if (avattu) {
        return {
            ok: true,
            tila: 'jo-auki',
            id: avattuVersio && avattuVersio.id ? String(avattuVersio.id) : ''
        };
    }
    if (haetaanSuoraanId) {
        return { ok: true, tila: 'jo-auki', id: haetaanSuoraanId };
    }
    const avain = haeAvain();
    if (!avain) {
        return { ok: false, tila: 'ei-avainta' };
    }
    aktiivinenAvain = avain;
    haetaanSuoraanId = kohdeId;
    try {
        let res;
        try {
            res = await fetch(PALVELIN + '/pr/' + encodeURIComponent(avain) + '/versiot.json', { cache: 'no-store' });
        } catch {
            return { ok: false, tila: 'virhe', viesti: 'Testiversioiden lista ei aukea juuri nyt.' };
        }
        if (res.status === 404) {
            kasittele404Avain(res);
            return { ok: false, tila: 'avain-vanhentunut' };
        }
        if (!res.ok) {
            return { ok: false, tila: 'virhe', viesti: 'Testiversioiden lista ei aukea juuri nyt.' };
        }
        let data;
        try { data = await res.json(); } catch {
            return { ok: false, tila: 'virhe', viesti: 'Testiversioiden lista ei aukea juuri nyt.' };
        }
        if (!Array.isArray(data)) {
            return { ok: false, tila: 'virhe', viesti: 'Testiversioiden lista ei aukea juuri nyt.' };
        }
        const versio = data.find((v) => v && v.id === kohdeId);
        if (!versio) {
            return { ok: false, tila: 'ei-loydy', viesti: 'Versiota ' + kohdeId + ' ei löytynyt.' };
        }
        if (avattu) {
            return {
                ok: true,
                tila: 'jo-auki',
                id: avattuVersio && avattuVersio.id ? String(avattuVersio.id) : ''
            };
        }
        void avaaVersio(avain, versio);
        return { ok: true, tila: 'avataan', id: kohdeId, nimi: versio.nimi || kohdeId };
    } finally {
        haetaanSuoraanId = '';
    }
};

const tarkistaAvain = () => {
    if (purettu || avattu) return false;
    const huoneAvain = etsiAvainHuoneesta(sailytaAvain);
    if (huoneAvain) {
        aktiivinenAvain = huoneAvain;
        ilmoitaAvainKuuntelijoille();
    }
    const avain = huoneAvain || haeAvain();
    if (!avain) return false;
    if (paneeliTausta && virheNakyvissa && aktiivinenVersioOsa) {
        virheNakyvissa = false;
        aktiivinenAvain = avain;
        void lataaVersiot(aktiivinenVersioOsa, avain);
        kaynnistaTilaKysely(avain);
        void haeTila(avain);
        return true;
    }
    if (!KOMENTO_TILA && !automaattisestiAvattu && !paneeliTausta) {
        automaattisestiAvattu = true;
        void avaaPaneeli();
    }
    return true;
};

const ohjainApi = {
    versio: '1.0',
    get purettu() { return purettu; },
    onkoPaneeliAuki: () => Boolean(paneeliTausta),
    onkoVersioAuki: () => Boolean(avattu),
    avattuVersioId: () => (avattuVersio && avattuVersio.id ? String(avattuVersio.id) : ''),
    onkoAvain: () => Boolean(haeAvain()),
    avaaPaneeli: () => avaaPaneeli(),
    suljePaneeli: () => suljePaneeli(),
    vaihdaPaneeli: () => (paneeliTausta ? (suljePaneeli(), false) : (void avaaPaneeli(), true)),
    avaaVersioId,
    tarkistaAvain,
    onAvain: (cb) => {
        if (typeof cb !== 'function') return () => {};
        avainKuuntelijat.add(cb);
        return () => { avainKuuntelijat.delete(cb); };
    },
    pidata: () => { pysyva = true; },
    pura: () => pura(true)
};
window.__kuplaPrTesti = ohjainApi;
rekisteroi(() => {
    avainKuuntelijat.clear();
    if (window.__kuplaPrTesti === ohjainApi) {
        try { delete window.__kuplaPrTesti; } catch {}
    }
});

kytkeHuoneTapahtumat(tarkistaAvain);

// Komentotilassa ei avata paneelia eikä näytetä leijuvaa nappia ennen komentoa.
// Huoneessa 295: jos avain löytyy heti esineistä, avataan lista kerran näkyviin.
// Muuten näytetään pieni PR-testi-nappi ja odotetaan esineen saapumista tapahtumasta.
if (!KOMENTO_TILA) {
    if (etsiAvainHuoneesta(sailytaAvain)) {
        automaattisestiAvattu = true;
        void avaaPaneeli();
    } else {
        naytaAvausNappi();
    }
}

return pura;
