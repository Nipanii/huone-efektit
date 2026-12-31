'use strict';

// Huoneskripti: PR-testiversioiden valitsin ja kehys (iframe).
// Ajetaan huoneskriptimoottorilla: new Function('kupla', koodi)(api).
// Palauttaa purkufunktion, joka poistaa kaikki DOM-elementit ja kuuntelijat.
//
// Ei sisällä avaimia, pelaajien nimiä eikä keksittyjä rajoja.

const PALVELIN = 'https://49-12-45-218.sslip.io';
const SALLITUT = new Set([1, 245, 282, 426]);
const AVAIN_LS = 'kuplaPrTesti.avain';
const AVAIN_TUNNISTE = 'prtesti:';
const KATEGORIAT = [10, 20];
const PAIKKA_LS = 'kuplaPrTesti.tunnistePaikka';
const NAPPI_PAIKKA_LS = 'kuplaPrTesti.nappiPaikka';
const ROOT_ID = 'kupla-pr-testi-root';
const KEHYS_ID = 'kupla-pr-testi-kehys';
const KEHYS_NIMI = 'kupla-pr-testi-kehys';
const KEHYS_SRC = 'https://kupla.cc/robots.txt';
const ALLOW_ATTR = 'autoplay; clipboard-read; clipboard-write; microphone; camera; display-capture; fullscreen';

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

const etsiAvainHuoneesta = () => {
    try {
        const re = window.NitroDevTools && window.NitroDevTools.roomEngine;
        if (!re || typeof re.getRoomObjects !== 'function') return null;
        const roomId = haeHuoneId();
        if (!(roomId > 0)) return null;
        for (const kategoria of KATEGORIAT) {
            let oliot;
            try { oliot = re.getRoomObjects(roomId, kategoria); } catch { continue; }
            if (!Array.isArray(oliot)) continue;
            for (const obj of oliot) {
                const avain = etsiAvainObjektista(obj);
                if (avain) {
                    // Kaluste ilman kuvaa näkyy harmaana laatikkona huoneen takana.
                    try { obj.model.setValue('furniture_alpha_multiplier', 0); } catch {}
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
  .avausnappi {
    position: fixed;
    left: max(8px, env(safe-area-inset-left));
    top: max(8px, env(safe-area-inset-top));
    z-index: 2147483646;
    min-width: 44px;
    min-height: 44px;
    padding: 0 12px;
    border: 1px solid #d4a020;
    border-radius: 10px;
    background: #17171be8;
    color: #ffd56b;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    touch-action: none;
    user-select: none;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
  }
  /* Puhelimessa valuuttapalkki on ylhäällä: nappi sen alle, ei alapalkin päälle. */
  @media (max-width: 768px) {
    .avausnappi { top: calc(max(8px, env(safe-area-inset-top)) + 50px); }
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
  .ala {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 14px;
    border-top: 1px solid #2b2b36;
  }
  .tunniste {
    position: fixed;
    top: max(8px, env(safe-area-inset-top));
    right: max(8px, env(safe-area-inset-right));
    z-index: 2147483647;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100vw - 16px);
    padding: 4px 6px 4px 10px;
    border: 1px solid #d4a020;
    border-radius: 999px;
    background: rgba(20, 20, 26, 0.92);
    color: #f4f4f8;
    font-size: 12px;
    font-weight: 600;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  .tunniste.vetaa { cursor: grabbing; }
  .tunniste-nimi {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 52vw;
    color: #ffd56b;
  }
  .tunniste button {
    min-height: 30px;
    padding: 0 10px;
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
const pura = () => {
    if (purettu || avattu) return;
    purettu = true;
    while (siivoukset.length) {
        const fn = siivoukset.pop();
        try { fn(); } catch {}
    }
};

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

const teeRaahattava = (el, paikkaAvain) => {
    const aseta = (x, y) => {
        const w = el.offsetWidth || 120;
        const h = el.offsetHeight || 38;
        const nx = Math.min(Math.max(4, x), Math.max(4, window.innerWidth - w - 4));
        const ny = Math.min(Math.max(4, y), Math.max(4, window.innerHeight - h - 4));
        el.style.left = nx + 'px';
        el.style.top = ny + 'px';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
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
    let veto = null;
    let siirretty = false;
    kuuntele(el, 'pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        const nappi = e.target && e.target.closest ? e.target.closest('button') : null;
        if (nappi && nappi !== el) return;
        const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 0, top: 0 };
        veto = { sx: e.clientX, sy: e.clientY, left: r.left, top: r.top };
        siirretty = false;
        if (el.setPointerCapture && e.pointerId !== undefined) {
            try { el.setPointerCapture(e.pointerId); } catch {}
        }
    });
    kuuntele(el, 'pointermove', (e) => {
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
    kuuntele(el, 'pointerup', lopeta);
    kuuntele(el, 'pointercancel', lopeta);
    kuuntele(window, 'resize', () => {
        if (el.getBoundingClientRect && el.style.left) {
            const r = el.getBoundingClientRect();
            aseta(r.left, r.top);
        }
    });
    // Vedon jälkeinen click ei saa avata listaa.
    return { siirrettiin: () => siirretty };
};

const lataaTakaisin = () => {
    try {
        window.top.location.reload();
    } catch {
        window.location.reload();
    }
};

const naytaTunniste = (nimiTeksti) => {
    const vanha = juurisailio.querySelector && juurisailio.querySelector('.tunniste');
    if (vanha && vanha.remove) vanha.remove();
    const palkki = tee('div', 'tunniste');
    palkki.title = 'Vedä siirtääksesi tunnistetta';
    const nimiEl = tee('span', 'tunniste-nimi', nimiTeksti || 'Testiversio');
    const takaisin = tee('button', '', 'Takaisin');
    takaisin.type = 'button';
    kuuntele(takaisin, 'click', lataaTakaisin);
    palkki.appendChild(nimiEl);
    palkki.appendChild(takaisin);
    juurisailio.appendChild(palkki);
    liitaHost();
    teeRaahattava(palkki, PAIKKA_LS);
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
    naytaTunniste(versioNimi);
    return pura;
}

// Vain sallituille käyttäjille: muille ei näy mitään eikä mitään haeta.
const userId = haeKayttajaId();
if (!SALLITUT.has(userId)) {
    return pura;
}

// Poistetaan mahdollinen vanha selaimen muistiin jäänyt avain.
lsDel(AVAIN_LS);

let aktiivinenKehys = null;
let paneeliTausta = null;
let aktiivinenSisalto = null;
let avausNappi = null;
let latausEl = null;
let automaattisestiAvattu = false;
let virheNakyvissa = false;

rekisteroi(() => {
    if (aktiivinenKehys && aktiivinenKehys.remove) aktiivinenKehys.remove();
    aktiivinenKehys = null;
    try { delete window.__kuplaPrTestiPiilotaTunniste; } catch {}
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
    const nimi = versio && versio.nimi ? versio.nimi : (versio && versio.id ? versio.id : 'Testiversio');
    if (paneeliTausta && paneeliTausta.remove) { paneeliTausta.remove(); paneeliTausta = null; }
    if (avausNappi && avausNappi.remove) { avausNappi.remove(); avausNappi = null; }

    naytaLatausRuutu('Avataan testiversiota: ' + nimi, 'Haetaan version sivua...');
    naytaTunniste(nimi);

    const pohja = PALVELIN + '/pr/' + encodeURIComponent(avain) + '/' + encodeURIComponent(versio.id) + '/';
    let indexHtml;
    let httpVirhe = 0;
    let kelvotonHtml = false;
    try {
        const res = await fetch(pohja + 'index.html', { cache: 'no-store' });
        if (!res.ok) {
            httpVirhe = res.status;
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
    if (paneeliTausta && paneeliTausta.remove) {
        paneeliTausta.remove();
        paneeliTausta = null;
    }
    aktiivinenSisalto = null;
    virheNakyvissa = false;
    if (!avattu) naytaAvausNappi();
};

const naytaAvausNappi = () => {
    if (avausNappi && avausNappi.isConnected) return;
    avausNappi = tee('button', 'avausnappi', 'PR-testi');
    avausNappi.type = 'button';
    avausNappi.title = 'Avaa testiversioiden lista. Vedä siirtääksesi.';
    let raahaus = null;
    kuuntele(avausNappi, 'click', () => {
        if (raahaus && raahaus.siirrettiin()) return;
        void avaaPaneeli();
    });
    juurisailio.appendChild(avausNappi);
    liitaHost();
    raahaus = teeRaahattava(avausNappi, NAPPI_PAIKKA_LS);
};

const naytaListaVirhe = (sisalto) => {
    virheNakyvissa = true;
    sisalto.textContent = '';
    sisalto.appendChild(tee('p', 'virhe', 'Testiversioiden lista ei aukea juuri nyt.'));
    const yrita = tee('button', 'paanappi', 'Yritä uudelleen');
    yrita.type = 'button';
    kuuntele(yrita, 'click', () => {
        const avain = etsiAvainHuoneesta();
        if (avain) {
            void lataaVersiot(sisalto, avain);
        } else {
            naytaListaVirhe(sisalto);
        }
    });
    sisalto.appendChild(yrita);
};

const naytaVersiolista = (sisalto, avain, lista) => {
    virheNakyvissa = false;
    sisalto.textContent = '';
    if (!lista.length) {
        sisalto.appendChild(tee('p', 'teksti', 'Testiversioita ei ole juuri nyt saatavilla.'));
        return;
    }
    sisalto.appendChild(tee('p', 'teksti', 'Valitse testiversio. Sivun päivitys palauttaa tavallisen version.'));
    const k = tee('div', 'lista');
    for (const v of lista) {
        const kortti = tee('div', 'kortti');
        kortti.appendChild(tee('span', 'kortti-nimi', v.nimi || v.id));
        if (v.kuvaus) {
            kortti.appendChild(tee('span', 'kortti-kuvaus', v.kuvaus));
        }
        if (Array.isArray(v.muutokset) && v.muutokset.length) {
            kortti.appendChild(tee('div', 'kortti-otsikko', 'Mitä muuttui'));
            const ul = tee('ul', 'muutokset');
            for (const m of v.muutokset) {
                ul.appendChild(tee('li', '', m));
            }
            kortti.appendChild(ul);
        }
        if (Array.isArray(v.testattava) && v.testattava.length) {
            kortti.appendChild(tee('div', 'kortti-otsikko kortti-otsikko-testaa', 'Mitä testataan'));
            const ol = tee('ol', 'testattava');
            for (const t of v.testattava) {
                ol.appendChild(tee('li', '', t));
            }
            kortti.appendChild(ol);
        }
        const avaaNappi = tee('button', 'paanappi kortti-avaa', 'Avaa tämä versio');
        avaaNappi.type = 'button';
        kuuntele(avaaNappi, 'click', () => {
            void avaaVersio(avain, v);
        });
        kortti.appendChild(avaaNappi);
        k.appendChild(kortti);
    }
    sisalto.appendChild(k);
};

const lataaVersiot = async (sisalto, avain) => {
    virheNakyvissa = false;
    sisalto.textContent = '';
    sisalto.appendChild(tee('p', 'teksti', 'Haetaan testiversioita...'));
    let res;
    try {
        res = await fetch(PALVELIN + '/pr/' + encodeURIComponent(avain) + '/versiot.json', { cache: 'no-store' });
    } catch {
        naytaListaVirhe(sisalto);
        return;
    }
    if (!res.ok) {
        naytaListaVirhe(sisalto);
        return;
    }
    let data;
    try {
        data = await res.json();
    } catch {
        naytaListaVirhe(sisalto);
        return;
    }
    if (!Array.isArray(data)) {
        naytaListaVirhe(sisalto);
        return;
    }
    naytaVersiolista(sisalto, avain, data);
};

const avaaPaneeli = async () => {
    if (avattu || paneeliTausta) return;
    if (avausNappi && avausNappi.remove) { avausNappi.remove(); avausNappi = null; }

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
    const ala = tee('div', 'ala');
    const paivitaLista = tee('button', 'sivunappi', 'Päivitä lista');
    paivitaLista.type = 'button';
    kuuntele(paivitaLista, 'click', () => {
        const avain = etsiAvainHuoneesta();
        if (avain) void lataaVersiot(sisalto, avain);
        else naytaListaVirhe(sisalto);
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
    juurisailio.appendChild(tausta);
    liitaHost();

    const avain = etsiAvainHuoneesta();
    if (!avain) {
        naytaListaVirhe(sisalto);
    } else {
        await lataaVersiot(sisalto, avain);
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

const tarkistaAvain = () => {
    if (purettu || avattu) return;
    const avain = etsiAvainHuoneesta();
    if (!avain) return;
    if (paneeliTausta && virheNakyvissa && aktiivinenSisalto) {
        virheNakyvissa = false;
        void lataaVersiot(aktiivinenSisalto, avain);
        return;
    }
    if (!automaattisestiAvattu && !paneeliTausta) {
        automaattisestiAvattu = true;
        void avaaPaneeli();
    }
};

kytkeHuoneTapahtumat(tarkistaAvain);

// Jos avain löytyy heti huoneen esineistä, avataan lista kerran näkyviin.
// Muuten näytetään pieni PR-testi-nappi ja odotetaan esineen saapumista tapahtumasta.
if (etsiAvainHuoneesta()) {
    automaattisestiAvattu = true;
    void avaaPaneeli();
} else {
    naytaAvausNappi();
}

return pura;
