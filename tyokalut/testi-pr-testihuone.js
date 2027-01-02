'use strict';
// testi-pr-testihuone.js — offline-testi huoneet/pr-testihuone.js:lle ja tyokalut/pr-testi-paketti.js:lle.
// Ajetaan ilman verkkoa ja selainta: node tyokalut/testi-pr-testihuone.js
//
// Testaa myös mutaatioilla, että jokainen testi kaatuu, kun sen suojaama koodi rikotaan.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { muunnaIndexHtml, paketoitava, poistaVersio, lueArgumentit } = require('./pr-testi-paketti');

const JUURI = path.join(__dirname, '..');
const SKRIPTI_POLKU = path.join(JUURI, 'huoneet', 'pr-testihuone.js');
const SKRIPTI_KOODI = fs.readFileSync(SKRIPTI_POLKU, 'utf8');
const DIST_KOE_INDEX = process.env.PR_TESTI_DIST || '';

// ---- Minimaalinen DOM + Window-ympäristö Nodea varten ----
function luoMokkisolmu(tag, doc) {
    const solmu = {
        tagName: String(tag || '').toUpperCase(),
        id: '',
        name: '',
        className: '',
        type: '',
        value: '',
        checked: false,
        disabled: false,
        placeholder: '',
        title: '',
        src: '',
        href: '',
        target: '',
        rel: '',
        scrollTop: 0,
        selectionStart: 0,
        selectionEnd: 0,
        _textContent: '',
        get textContent() { return this._textContent; },
        set textContent(v) {
            this._textContent = v == null ? '' : String(v);
            this.children.length = 0;
        },
        style: {},
        attrs: {},
        children: [],
        parentNode: null,
        shadowRoot: null,
        listeners: [],
        contentWindow: null,
        contentDocument: null,
        get isConnected() {
            let p = this;
            while (p) {
                if (p === doc.documentElement || p === doc.body) return true;
                p = p.parentNode || p.host;
            }
            return false;
        },
        setAttribute(k, v) {
            this.attrs[k] = String(v);
            if (k === 'id') this.id = String(v);
            if (k === 'href') this.href = String(v);
            if (k === 'target') this.target = String(v);
            if (k === 'rel') this.rel = String(v);
        },
        getAttribute(k) {
            return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
        },
        removeAttribute(k) {
            delete this.attrs[k];
        },
        contains(target) {
            if (!target) return false;
            if (target === this) return true;
            for (const c of this.children || []) {
                if (c.contains && c.contains(target)) return true;
            }
            return false;
        },
        focus() {
            doc.activeElement = this;
            let p = this;
            while (p) {
                if (p.tagName === '#SHADOW-ROOT') {
                    p.activeElement = this;
                    break;
                }
                p = p.parentNode;
            }
        },
        setSelectionRange(a, b) {
            this.selectionStart = a;
            this.selectionEnd = b;
        },
        attachShadow() {
            const sr = luoMokkisolmu('#shadow-root', doc);
            sr.host = this;
            this.shadowRoot = sr;
            return sr;
        },
        appendChild(child) {
            if (!child) return child;
            if (child.parentNode && child.parentNode.children) {
                const i = child.parentNode.children.indexOf(child);
                if (i >= 0) child.parentNode.children.splice(i, 1);
            }
            child.parentNode = this;
            this.children.push(child);
            return child;
        },
        remove() {
            if (this.parentNode && this.parentNode.children) {
                const i = this.parentNode.children.indexOf(this);
                if (i >= 0) this.parentNode.children.splice(i, 1);
                this.parentNode = null;
            }
        },
        addEventListener(type, fn, opt) {
            this.listeners.push({ type, fn, opt });
            doc._allListeners.push({ target: this, type, fn, opt });
        },
        removeEventListener(type, fn) {
            this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn));
            doc._allListeners = doc._allListeners.filter((l) => !(l.target === this && l.type === type && l.fn === fn));
        },
        dispatchEvent(ev) {
            const event = ev || { type: '', target: this, preventDefault() {}, stopPropagation() {} };
            if (!event.stopPropagation) {
                event.stopPropagation = () => { event.propagationStopped = true; };
            }
            if (!event.preventDefault) {
                event.preventDefault = () => { event.defaultPrevented = true; };
            }
            const copy = this.listeners.slice();
            const evType = event.type || '';
            for (const l of copy) {
                if (!evType || l.type === evType) {
                    l.fn.call(this, event);
                }
            }
            return event;
        },
        querySelector(sel) {
            return etsiEnsimmainen(this, sel);
        },
        querySelectorAll(sel) {
            const ulos = [];
            etsiKaikki(this, sel, ulos);
            return ulos;
        },
        getBoundingClientRect() {
            return { left: 10, top: 10, right: 110, bottom: 50, width: 100, height: 40 };
        },
        classList: {
            add() {},
            remove() {}
        }
    };
    return solmu;
}

function tasmaaSelektori(el, sel) {
    if (!el || !sel) return false;
    if (sel.startsWith('#')) return el.id === sel.slice(1);
    if (sel.startsWith('.')) return String(el.className || '').split(/\s+/).includes(sel.slice(1));
    return el.tagName === sel.toUpperCase();
}

function etsiEnsimmainen(juuri, sel) {
    for (const c of juuri.children || []) {
        if (tasmaaSelektori(c, sel)) return c;
        const ala = c.shadowRoot ? etsiEnsimmainen(c.shadowRoot, sel) : null;
        if (ala) return ala;
        const syva = etsiEnsimmainen(c, sel);
        if (syva) return syva;
    }
    return null;
}

function etsiKaikki(juuri, sel, ulos) {
    for (const c of juuri.children || []) {
        if (tasmaaSelektori(c, sel)) ulos.push(c);
        if (c.shadowRoot) etsiKaikki(c.shadowRoot, sel, ulos);
        etsiKaikki(c, sel, ulos);
    }
}

function keraaTeksti(el) {
    let t = el.textContent || '';
    if (el.shadowRoot) t += ' ' + keraaTeksti(el.shadowRoot);
    for (const c of el.children || []) t += ' ' + keraaTeksti(c);
    return t;
}

function luoYmparisto(opt = {}) {
    const lsMap = new Map(Object.entries(opt.localStorage || {}));
    const fetchHaut = [];
    let reloadKutsut = 0;
    let disposeKutsut = 0;
    let connDisposeKutsut = 0;
    let rootUnmountKutsut = 0;
    let hsPysaytaKutsut = 0;
    let tapahtumaJarjestys = [];
    let radioTuneKutsut = [];
    let abortKutsut = 0;
    let nytMs = opt.startTimeMs !== undefined ? opt.startTimeMs : Date.parse('2026-12-31T20:00:00.000Z');
    let seuraavaAjastinId = 1;
    const intervallit = new Map();
    const ajastimet = new Map();

    const mockSetInterval = (fn, ms) => {
        const id = seuraavaAjastinId++;
        intervallit.set(id, { id, fn, ms: Number(ms) || 0, nextAt: nytMs + (Number(ms) || 0) });
        return id;
    };
    const mockClearInterval = (id) => {
        intervallit.delete(id);
    };
    const mockSetTimeout = (fn, ms) => {
        const id = seuraavaAjastinId++;
        ajastimet.set(id, { id, fn, ms: Number(ms) || 0, runAt: nytMs + (Number(ms) || 0) });
        return id;
    };
    const mockClearTimeout = (id) => {
        ajastimet.delete(id);
    };
    class MockDate extends Date {
        constructor(...args) {
            if (args.length === 0) super(nytMs);
            else super(...args);
        }
        static now() { return nytMs; }
    }
    class MockAbortController {
        constructor() {
            this.signal = { aborted: false };
        }
        abort() {
            this.signal.aborted = true;
            abortKutsut += 1;
        }
    }
    const advanceTime = async (ms) => {
        const target = nytMs + ms;
        while (true) {
            let seuraava = null;
            for (const item of intervallit.values()) {
                if (item.nextAt <= target && (!seuraava || item.nextAt < seuraava.at)) {
                    seuraava = { type: 'interval', at: item.nextAt, item };
                }
            }
            for (const item of ajastimet.values()) {
                if (item.runAt <= target && (!seuraava || item.runAt < seuraava.at)) {
                    seuraava = { type: 'timeout', at: item.runAt, item };
                }
            }
            if (!seuraava) break;
            nytMs = seuraava.at;
            if (seuraava.type === 'interval') {
                seuraava.item.nextAt = nytMs + seuraava.item.ms;
                try { seuraava.item.fn(); } catch {}
            } else {
                ajastimet.delete(seuraava.item.id);
                try { seuraava.item.fn(); } catch {}
            }
            await flush();
        }
        nytMs = target;
        await flush();
    };

    const doc = {
        _allListeners: [],
        listeners: [],
        activeElement: null,
        documentElement: null,
        body: null,
        addEventListener(type, fn, opt) {
            this.listeners.push({ type, fn, opt });
            this._allListeners.push({ target: this, type, fn, opt });
        },
        removeEventListener(type, fn) {
            this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn));
            this._allListeners = this._allListeners.filter((l) => !(l.target === this && l.type === type && l.fn === fn));
        },
        dispatchEvent(ev) {
            const event = ev || { type: '', target: this };
            const copy = this.listeners.slice();
            for (const l of copy) {
                if (!event.type || l.type === event.type) l.fn.call(this, event);
            }
            return event;
        },
        createElement(tag) {
            const el = luoMokkisolmu(tag, doc);
            if (String(tag).toLowerCase() === 'iframe') {
                const kirjoitettu = [];
                el.contentWindow = { __kuplaPrTestiKehys: false, __kuplaPrTestiVersio: null };
                el.contentDocument = {
                    open() { kirjoitettu.length = 0; el._opened = true; },
                    write(html) { kirjoitettu.push(html); el._writtenHtml = kirjoitettu.join(''); },
                    close() { el._closed = true; }
                };
            }
            return el;
        },
        getElementById(id) {
            return etsiEnsimmainen(doc.documentElement, '#' + id);
        },
        querySelectorAll(sel) {
            const ulos = [];
            etsiKaikki(doc.documentElement, sel, ulos);
            return ulos;
        }
    };
    doc.documentElement = luoMokkisolmu('html', doc);
    doc.body = luoMokkisolmu('body', doc);
    const rootEl = luoMokkisolmu('div', doc);
    rootEl.id = 'root';
    doc.body.appendChild(rootEl);
    doc.documentElement.appendChild(doc.body);

    const mockConn = {
        _cryptoState: {},
        _intentionalClose: false,
        _reconnectTimer: null,
        dispose() {
            connDisposeKutsut += 1;
            tapahtumaJarjestys.push('conn.dispose');
        }
    };

    const floorObjects = (opt.floorObjects || []).slice();
    const wallObjects = (opt.wallObjects || []).slice();
    const consoleCalls = [];
    const mockConsole = {
        log(...a) { consoleCalls.push(a.join(' ')); },
        warn(...a) { consoleCalls.push(a.join(' ')); },
        error(...a) { consoleCalls.push(a.join(' ')); },
        info(...a) { consoleCalls.push(a.join(' ')); }
    };

    const windowObj = {
        innerWidth: opt.innerWidth || 390,
        innerHeight: opt.innerHeight || 844,
        name: opt.windowName || '',
        __kuplaPrTestiKehys: Boolean(opt.kehysLippu),
        __kuplaPrTestiVersio: opt.kehysVersio || null,
        __kuplaRadioPlayer: { tune(v) { radioTuneKutsut.push(v); } },
        __kuplaRoot: { unmount() { rootUnmountKutsut += 1; tapahtumaJarjestys.push('root.unmount'); } },
        huoneskriptit: opt.onHsPysayta === null ? undefined : {
            pysayta() {
                hsPysaytaKutsut += 1;
                tapahtumaJarjestys.push('hs.pysayta');
                if (typeof opt.onHsPysayta === 'function') opt.onHsPysayta();
            }
        },
        localStorage: {
            getItem(k) { return lsMap.has(k) ? lsMap.get(k) : null; },
            setItem(k, v) { lsMap.set(k, String(v)); },
            removeItem(k) { lsMap.delete(k); }
        },
        location: {
            href: opt.href || 'https://kupla.cc/',
            reload() { reloadKutsut += 1; }
        },
        NitroDevTools: {
            roomEngine: {
                activeRoomId: opt.roomId !== undefined ? opt.roomId : 49,
                _sessionDataManager: { userId: opt.userId !== undefined ? opt.userId : 282 },
                _roomSessionManager: { nested: { connection: mockConn } },
                getRoomObjects(roomId, category) {
                    if (category === 10) return floorObjects;
                    if (category === 20) return wallObjects;
                    return [];
                },
                objectsInitialized() {},
                addFurnitureFloor(roomId, obj) { if (obj) floorObjects.push(obj); return true; },
                updateRoomObjectFloor() { return true; },
                addFurnitureWall(roomId, obj) { if (obj) wallObjects.push(obj); return true; },
                updateRoomObjectWall() { return true; },
                dispose() {
                    disposeKutsut += 1;
                    tapahtumaJarjestys.push('re.dispose');
                }
            }
        },
        listeners: [],
        addEventListener(type, fn, o) {
            this.listeners.push({ type, fn, o });
            doc._allListeners.push({ target: this, type, fn, o });
        },
        removeEventListener(type, fn) {
            this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn));
            doc._allListeners = doc._allListeners.filter((l) => !(l.target === this && l.type === type && l.fn === fn));
        }
    };
    windowObj.self = windowObj;
    windowObj.top = opt.inIframe ? { location: { reload() { reloadKutsut += 1; } } } : windowObj;
    windowObj.parent = opt.inIframe ? {
        __kuplaPrTestiPiilotaTunniste() {},
        __kuplaPrTestiAvaaTiedot() { if (typeof opt.onParentAvaaTiedot === 'function') opt.onParentAvaaTiedot(); }
    } : windowObj;

    const fetchFn = async (url, init) => {
        fetchHaut.push({ url, init });
        if (opt.fetchHandler) return opt.fetchHandler(url, init);
        return { ok: true, status: 200, async json() { return []; }, async text() { return ''; } };
    };

    const konteksti = vm.createContext({
        window: windowObj,
        document: doc,
        fetch: fetchFn,
        encodeURIComponent,
        URL,
        Set,
        Map,
        Array,
        Object,
        Number,
        String,
        Boolean,
        JSON,
        Math,
        Error,
        Promise,
        Date: MockDate,
        AbortController: MockAbortController,
        setInterval: mockSetInterval,
        clearInterval: mockClearInterval,
        setTimeout: mockSetTimeout,
        clearTimeout: mockClearTimeout,
        console: mockConsole
    });

    function aja(koodi) {
        const fn = vm.runInContext('(function(kupla){' + koodi + '\n})', konteksti);
        return fn({ roomId: () => 49, moottori: '0.8.1' });
    }

    return {
        window: windowObj,
        document: doc,
        fetchHaut,
        lsMap,
        floorObjects,
        wallObjects,
        consoleCalls,
        aja,
        advanceTime,
        stats: () => ({
            reloadKutsut,
            disposeKutsut,
            connDisposeKutsut,
            rootUnmountKutsut,
            hsPysaytaKutsut,
            tapahtumaJarjestys: tapahtumaJarjestys.slice(),
            radioTuneKutsut,
            listenerCount: doc._allListeners.length,
            activeIntervals: intervallit.size,
            activeTimeouts: ajastimet.size,
            abortKutsut
        })
    };
}

async function flush() {
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
}

function luoAvainKaluste(arvo, kentta = 'clickUrl') {
    const m = { furniture_data: { imageUrl: '', [kentta]: arvo } };
    if (kentta === 'clickUrl') m.furniture_branding_url = arvo;
    return {
        model: {
            getValue(k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : undefined; }
        }
    };
}

// ---- Testit ----
const TESTIT = [
    {
        nimi: 'ei-sallittu käyttäjä ei näe eikä hae mitään',
        aja: async (koodi) => {
            const env = luoYmparisto({ userId: 999, floorObjects: [luoAvainKaluste('prtesti:salainen')] });
            const pura = env.aja(koodi);
            await flush();
            assert.strictEqual(env.fetchHaut.length, 0, 'fetch-kutsuja ei saa olla');
            assert.strictEqual(env.document.getElementById('kupla-pr-testi-root'), null, 'UI-elementtiä ei saa luoda');
            assert.strictEqual(typeof pura, 'function', 'purkufunktio on palautettava');
            pura();
        }
    },
    {
        nimi: 'palvelimen 404 näyttää suomenkielisen virheen ja Yritä uudelleen -napin ilman avainlomaketta',
        aja: async (koodi) => {
            const salaisuus = 'salainen-404-avain';
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:' + salaisuus)],
                fetchHandler: async () => ({ ok: false, status: 404, async json() { return []; }, async text() { return ''; } })
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            assert.ok(host, 'rootti puuttuu');
            const teksti = keraaTeksti(host);
            assert.ok(/Testiversioiden lista ei aukea juuri nyt/i.test(teksti), 'virheteksti puuttuu: ' + teksti);
            assert.ok(/Yritä uudelleen/i.test(teksti), 'Yritä uudelleen -nappi puuttuu: ' + teksti);
            assert.strictEqual(host.shadowRoot.querySelector('.kentta'), null, 'avainkenttää ei saa olla');
            assert.ok(!/Vaihda avain/i.test(teksti), 'Vaihda avain -nappia ei saa olla');
            assert.ok(!teksti.includes(salaisuus), 'avain ei saa näkyä virhetekstissä');
            assert.strictEqual(env.lsMap.has('kuplaPrTesti.avain'), false, 'avainta ei saa tallentaa localStorageen');
            pura();
        }
    },
    {
        nimi: 'osoitteiden vaihto kaikissa index.html:n omissa viitteissä eikä /api-osoitteisiin kosketa',
        aja: async (koodi) => {
            const esimerkkHtml = fs.existsSync(DIST_KOE_INDEX)
                ? fs.readFileSync(DIST_KOE_INDEX, 'utf8')
                : '<!doctype html><html><head><script type="module" crossorigin src="./assets/index-1.js"></script><link rel="stylesheet" href="./src/assets/index-1.css"><link rel="stylesheet" href="/api/style.css"></head><body><script src="./src/assets/chat-media-icons.js?v=1"></script><a href="/api/test">api</a></body></html>';
            const paketoitu = muunnaIndexHtml(esimerkkHtml);
            assert.ok(paketoitu.muutetut >= 3, 'vähintään 3 viitettä pitäisi muuttua, oli: ' + paketoitu.muutetut);
            assert.ok(!/(?:src|href)\s*=\s*["']\.\/(?:assets|src)\//i.test(paketoitu.html), 'yhtään ./assets tai ./src viitettä ei saa jäädä');
            assert.ok(!/<base\b/i.test(paketoitu.html), '<base>-elementtiä ei saa lisätä');
            assert.ok(paketoitu.html.includes('/api/auth/remember') || paketoitu.html.includes('/api/'), '/api-osoitteiden pitää säilyä');

            // Testataan myös että skripti korvaa {{POHJA}} oikealla testipalvelinosoitteella avauksen yhteydessä.
            const env = luoYmparisto({
                userId: 1,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() { return [{ id: 'pr-1', nimi: 'PR 1', kuvaus: 'Testi', muutokset: ['Muutos A'] }]; }
                        };
                    }
                    if (url.endsWith('/pr-1/index.html')) {
                        return { ok: true, status: 200, async text() { return paketoitu.html; } };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const avaaNappi = host.shadowRoot.querySelector('.kortti-avaa');
            assert.ok(avaaNappi, 'Avaa tämä versio -nappi puuttuu');
            avaaNappi.dispatchEvent({ type: 'click', target: avaaNappi });
            await flush();
            const iframe = env.document.getElementById('kupla-pr-testi-kehys');
            assert.ok(iframe, 'iframe puuttuu');
            assert.strictEqual(iframe.src, 'https://kupla.cc/robots.txt', 'iframe src pitää olla robots.txt');
            iframe.dispatchEvent({ type: 'load', target: iframe });
            const kirjoitettu = iframe._writtenHtml || '';
            assert.ok(kirjoitettu.includes('https://49-12-45-218.sslip.io/pr/ok-avain/pr-1/assets/'), 'assets-polku pitää osoittaa testipalvelimelle');
            assert.ok(kirjoitettu.includes('https://49-12-45-218.sslip.io/pr/ok-avain/pr-1/src/'), 'src-polku pitää osoittaa testipalvelimelle');
            assert.ok(!kirjoitettu.includes('{{POHJA}}'), '{{POHJA}} ei saa jäädä HTML:ään');
            assert.ok(!/<base\b/i.test(kirjoitettu), 'kehyksen HTML:ssä ei saa olla <base>-elementtiä');
            assert.ok(kirjoitettu.includes('/api/auth/remember') || kirjoitettu.includes('/api/'), '/api-osoitteisiin ei saa koskea');
            const st = env.stats();
            assert.ok(st.connDisposeKutsut >= 1, 'vanhan clientin yhteys pitää sulkea dispose():lla');
            assert.ok(st.rootUnmountKutsut >= 1, 'vanhan clientin React-juuri pitää purkaa');
            assert.ok(st.radioTuneKutsut.includes(null), 'radio pitää sammuttaa');
            pura();
        }
    },
    {
        nimi: 'ei sisäkkäistä kehystä: kehyksessä näkyy vain tunniste eikä tehdä hakuja',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                inIframe: true,
                windowName: 'kupla-pr-testi-kehys',
                kehysLippu: true,
                kehysVersio: { id: 'pr-7', nimi: 'Mobiili-kaverit' },
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')]
            });
            const pura = env.aja(koodi);
            await flush();
            assert.strictEqual(env.fetchHaut.length, 0, 'kehyksessä ei saa hakea mitään');
            assert.strictEqual(env.document.getElementById('kupla-pr-testi-kehys'), null, 'sisäkkäistä iframea ei saa syntyä');
            const host = env.document.getElementById('kupla-pr-testi-root');
            assert.ok(host, 'tunnisteen rootti puuttuu');
            const teksti = keraaTeksti(host);
            assert.ok(teksti.includes('Mobiili-kaverit'), 'version nimi pitää näkyä tunnisteessa');
            assert.ok(teksti.includes('Takaisin'), 'Takaisin-nappi pitää näkyä tunnisteessa');
            assert.strictEqual(host.shadowRoot.querySelector('.paneeli'), null, 'listapaneelia ei saa näyttää kehyksessä');
            pura();
        }
    },
    {
        nimi: 'purku poistaa kaikki elementit ja kuuntelijat',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async () => ({
                    ok: true,
                    status: 200,
                    async json() { return [{ id: 'v1', nimi: 'Versio 1', kuvaus: 'Kuvaus', muutokset: ['a'] }]; }
                })
            });
            const pura = env.aja(koodi);
            await flush();
            assert.ok(env.document.getElementById('kupla-pr-testi-root'), 'rootti ennen purkua');
            assert.ok(env.stats().listenerCount > 0, 'kuuntelijoita pitää olla ennen purkua');
            pura();
            assert.strictEqual(env.document.getElementById('kupla-pr-testi-root'), null, 'rootti pitää poistaa purussa');
            assert.strictEqual(env.document.getElementById('kupla-pr-testi-kehys'), null, 'kehys pitää poistaa purussa');
            assert.strictEqual(env.stats().listenerCount, 0, 'kaikki kuuntelijat pitää poistaa purussa');
        }
    },
    {
        nimi: 'latausvirhe näyttää selkeän tekstin ja palautusnapin ilman avainta',
        aja: async (koodi) => {
            const salaisuus = 'salainen-lataus-avain';
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:' + salaisuus)],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) {
                        return { ok: true, status: 200, async json() { return [{ id: 'rikki', nimi: 'Rikkinäinen', kuvaus: '', muutokset: [] }]; } };
                    }
                    throw new Error('Failed to fetch https://49-12-45-218.sslip.io/pr/' + salaisuus + '/rikki/index.html');
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const avaaNappi = host.shadowRoot.querySelector('.kortti-avaa');
            assert.ok(avaaNappi, 'Avaa tämä versio -nappi puuttuu');
            avaaNappi.dispatchEvent({ type: 'click', target: avaaNappi });
            await flush();
            const teksti = keraaTeksti(host);
            assert.ok(/epäonnistui/i.test(teksti), 'virheteksti puuttuu: ' + teksti);
            assert.ok(!teksti.includes(salaisuus), 'avain ei saa näkyä latausvirheessä');
            const palaa = host.shadowRoot.querySelector('.paanappi');
            assert.ok(palaa, 'palautusnappi puuttuu');
            palaa.dispatchEvent({ type: 'click', target: palaa });
            assert.ok(env.stats().reloadKutsut >= 1, 'palautusnapin pitää kutsua location.reload()');
            pura();
        }
    },
    {
        nimi: 'moottorin purku avauksen aikana ei estä latausta eikä poista kehystä tai tunnistetta',
        aja: async (koodi) => {
            let puraRef = null;
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                onHsPysayta: () => { if (puraRef) puraRef(); },
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() { return [{ id: 'pr-2', nimi: 'PR 2', kuvaus: 'Testi', muutokset: ['M1'], testattava: ['T1'] }]; }
                        };
                    }
                    if (url.endsWith('/pr-2/index.html')) {
                        return {
                            ok: true,
                            status: 200,
                            async text() { return '<!doctype html><html><head><script src="{{POHJA}}assets/app.js"></script></head><body>ok</body></html>'; }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            puraRef = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const avaaNappi = host.shadowRoot.querySelector('.kortti-avaa');
            assert.ok(avaaNappi, 'Avaa tämä versio -nappi puuttuu');
            avaaNappi.dispatchEvent({ type: 'click', target: avaaNappi });
            await flush();

            // Moottori kutsuu purkua ennen kehyksen load-tapahtumaa.
            puraRef();
            const st = env.stats();
            assert.strictEqual(st.hsPysaytaKutsut, 1, 'moottori.pysayta() pitää kutsua avauksen aikana');
            assert.strictEqual(st.tapahtumaJarjestys[0], 'hs.pysayta', 'moottori pitää pysäyttää ennen yhteyden ja roomEnginen purkua: ' + st.tapahtumaJarjestys.join(','));

            const iframe = env.document.getElementById('kupla-pr-testi-kehys');
            assert.ok(iframe, 'kehys ei saa poistua ennen load-tapahtumaa');
            iframe.dispatchEvent({ type: 'load', target: iframe });
            assert.ok(iframe._writtenHtml && iframe._writtenHtml.includes('/pr/ok-avain/pr-2/assets/app.js'), 'versio pitää kirjoittaa kehykseen purkukutsun jälkeen');

            // Moottori kutsuu purkua myös load-tapahtuman jälkeen.
            puraRef();
            assert.ok(env.document.getElementById('kupla-pr-testi-kehys'), 'kehyksen pitää jäädä purun jälkeen');
            const hostJalkeen = env.document.getElementById('kupla-pr-testi-root');
            assert.ok(hostJalkeen, 'tunnisteen rootin pitää jäädä purun jälkeen');
            const teksti = keraaTeksti(hostJalkeen);
            assert.ok(teksti.includes('PR 2'), 'tunnisteen version nimen pitää jäädä');
            assert.ok(teksti.includes('Takaisin'), 'Takaisin-napin pitää jäädä');
        }
    },
    {
        nimi: 'käyttäjät 245 ja 426 (testirobotit) ovat sallittuja',
        aja: async (koodi) => {
            for (const id of [245, 426]) {
                const env = luoYmparisto({ userId: id });
                const pura = env.aja(koodi);
                await flush();
                const host = env.document.getElementById('kupla-pr-testi-root');
                assert.ok(host, 'käyttäjän ' + id + ' pitää nähdä PR-testi-nappi');
                assert.ok(host.shadowRoot.querySelector('.avausnappi'), 'PR-testi-nappi puuttuu käyttäjältä ' + id);
                pura();
            }
        }
    },
    {
        nimi: 'kortissa näkyy "Mitä muuttui" ja numeroitu "Mitä testataan", ja vain nappi avaa version',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return [{
                                    id: 'pr-3',
                                    nimi: 'PR 3',
                                    kuvaus: 'Kuvaus',
                                    muutokset: ['Muutos yksi'],
                                    testattava: ['Avaa kaverilista', 'Kokeile chattia']
                                }];
                            }
                        };
                    }
                    if (url.endsWith('/pr-3/index.html')) {
                        return { ok: true, status: 200, async text() { return '<!doctype html><html><body>ok</body></html>'; } };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const kortti = host.shadowRoot.querySelector('.kortti');
            assert.ok(kortti, 'kortti puuttuu');
            assert.strictEqual(kortti.tagName, 'DIV', 'kortti ei saa olla <button>');

            const teksti = keraaTeksti(kortti);
            const mIdx = teksti.indexOf('Mitä muuttui');
            const tIdx = teksti.indexOf('Mitä testataan');
            assert.ok(mIdx >= 0, 'Mitä muuttui -otsikko puuttuu');
            assert.ok(tIdx > mIdx, 'Mitä testataan -otsikon pitää olla Mitä muuttui -osion jälkeen');
            const ol = kortti.querySelector('ol');
            assert.ok(ol, 'Mitä testataan -listan pitää olla numeroitu (<ol>)');
            assert.strictEqual(ol.children.length, 2, 'testattavia rivejä pitää olla 2');
            assert.ok(keraaTeksti(ol).includes('Avaa kaverilista'), 'ensimmäinen testattava puuttuu');

            // Kortin painallus ei saa avata versiota.
            kortti.dispatchEvent({ type: 'click', target: kortti });
            await flush();
            assert.strictEqual(env.document.getElementById('kupla-pr-testi-kehys'), null, 'kortin painallus ei saa avata versiota');
            assert.strictEqual(env.fetchHaut.filter((h) => h.url.endsWith('/index.html')).length, 0, 'index.html ei saa latautua kortin painalluksesta');

            // Vain "Avaa tämä versio" -nappi avaa version.
            const avaaNappi = kortti.querySelector('.kortti-avaa');
            assert.ok(avaaNappi, 'Avaa tämä versio -nappi puuttuu');
            assert.strictEqual(avaaNappi.textContent, 'Avaa tämä versio', 'napin tekstin pitää olla "Avaa tämä versio"');
            avaaNappi.dispatchEvent({ type: 'click', target: avaaNappi });
            await flush();
            assert.ok(env.document.getElementById('kupla-pr-testi-kehys'), 'napin painalluksen pitää avata kehys');
            pura();
        }
    },
    {
        nimi: 'avain löytyy heti huoneesta: valikko aukeaa itsestään ja vanha localStorage-avain poistetaan',
        aja: async (koodi) => {
            const salaisuus = 'huone-heti-avain';
            const env = luoYmparisto({
                userId: 245,
                localStorage: { 'kuplaPrTesti.avain': 'vanha-poistettava' },
                floorObjects: [luoAvainKaluste('prtesti:' + salaisuus)],
                fetchHandler: async () => ({
                    ok: true,
                    status: 200,
                    async json() { return [{ id: 'pr-8', nimi: 'PR 8', kuvaus: 'Kuvaus', muutokset: [] }]; }
                })
            });
            const pura = env.aja(koodi);
            await flush();
            assert.strictEqual(env.lsMap.has('kuplaPrTesti.avain'), false, 'vanha kuplaPrTesti.avain pitää poistaa localStoragesta');
            const host = env.document.getElementById('kupla-pr-testi-root');
            assert.ok(host.shadowRoot.querySelector('.paneeli'), 'paneelin pitää aueta itsestään kun avain löytyy heti');
            assert.strictEqual(env.fetchHaut.filter((h) => h.url.endsWith('/versiot.json')).length, 1, 'versiot.json pitää hakea kerran');
            assert.strictEqual(env.fetchHaut.filter((h) => h.url.endsWith('/api/tila')).length, 1, 'api/tila pitää hakea kerran');
            assert.ok(env.fetchHaut.some((h) => h.url.includes('/pr/' + salaisuus + '/versiot.json')), 'oikea avain pitää hakea huoneesta');
            const teksti = keraaTeksti(host);
            assert.ok(teksti.includes('PR 8'), 'version nimi pitää näkyä');
            assert.ok(!teksti.includes(salaisuus), 'avain ei saa näkyä ruudulla');
            assert.ok(!env.consoleCalls.join(' ').includes(salaisuus), 'avain ei saa näkyä lokissa');
            pura();
        }
    },
    {
        nimi: 'avain löytyy myöhemmin tapahtumasta: valikko aukeaa silloin ilman kiinteää odotusta',
        aja: async (koodi) => {
            const salaisuus = 'huone-myohemmin-avain';
            const env = luoYmparisto({
                userId: 282,
                fetchHandler: async () => ({
                    ok: true,
                    status: 200,
                    async json() { return [{ id: 'pr-9', nimi: 'PR 9', kuvaus: 'Myöhemmin', muutokset: [] }]; }
                })
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            assert.strictEqual(host.shadowRoot.querySelector('.paneeli'), null, 'paneeli ei saa aueta ennen avainta');
            assert.ok(host.shadowRoot.querySelector('.avausnappi'), 'pieni PR-testi-nappi pitää näkyä');

            // Esine saapuu huoneeseen tapahtumalla (addFurnitureFloor).
            env.window.NitroDevTools.roomEngine.addFurnitureFloor(49, luoAvainKaluste('prtesti:' + salaisuus));
            await flush();
            assert.ok(host.shadowRoot.querySelector('.paneeli'), 'paneelin pitää aueta kun esine saapuu');
            const teksti = keraaTeksti(host);
            assert.ok(teksti.includes('PR 9'), 'listan pitää latautua esineen saavuttua');
            assert.ok(!teksti.includes(salaisuus), 'avain ei saa näkyä ruudulla');
            pura();
        }
    },
    {
        nimi: 'ilman avainta vain PR-testi-nappi näkyy, avattaessa selvä suomenkielinen virhe ja Yritä uudelleen',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                fetchHandler: async () => ({
                    ok: true,
                    status: 200,
                    async json() { return [{ id: 'pr-12', nimi: 'PR 12', kuvaus: '', muutokset: [] }]; }
                })
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            assert.ok(host, 'rootti puuttuu');
            assert.strictEqual(host.shadowRoot.querySelector('.paneeli'), null, 'paneeli ei saa peittää peliä ilman avainta');
            const nappi = host.shadowRoot.querySelector('.avausnappi');
            assert.ok(nappi, 'pieni PR-nappi puuttuu');
            assert.strictEqual(nappi.textContent, 'PR', 'napin teksti pitää olla PR');
            assert.ok((nappi.getAttribute('aria-label') || '').includes('PR-testiversiot'), 'aria-label puuttuu');
            assert.strictEqual(nappi.getAttribute('aria-expanded'), 'false', 'aria-expanded pitää olla false');
            nappi.dispatchEvent({ type: 'click', target: nappi });
            await flush();
            assert.ok(host.shadowRoot.querySelector('.paneeli'), 'paneelin pitää aueta napista');
            const teksti = keraaTeksti(host);
            assert.ok(/Testiversioiden lista ei aukea juuri nyt/i.test(teksti), 'virheteksti puuttuu: ' + teksti);
            assert.ok(/Yritä uudelleen/i.test(teksti), 'Yritä uudelleen -nappi puuttuu');
            assert.strictEqual(host.shadowRoot.querySelector('.kentta'), null, 'avainkenttää ei saa näkyä');
            assert.strictEqual(env.fetchHaut.length, 0, 'fetch ei saa lähteä ilman avainta');

            // Lisätään esine ja painetaan Yritä uudelleen.
            env.floorObjects.push(luoAvainKaluste('prtesti:myoh-nappi-avain'));
            const yrita = host.shadowRoot.querySelector('.paanappi');
            yrita.dispatchEvent({ type: 'click', target: yrita });
            await flush();
            assert.ok(keraaTeksti(host).includes('PR 12'), 'Yritä uudelleen -napin pitää hakea lista');
            assert.ok(!keraaTeksti(host).includes('myoh-nappi-avain'), 'avain ei saa näkyä ruudulla');
            pura();
        }
    },
    {
        nimi: 'pr-testi-paketti: --testaa ja --poista toimivat ja id/polku tarkistetaan',
        aja: async () => {
            const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-testi-paketti-'));
            try {
                const dist = path.join(tmp, 'dist');
                const ulos = path.join(tmp, 'ulos');
                fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
                fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><head><script src="./assets/a.js"></script></head><body></body></html>', 'utf8');
                fs.writeFileSync(path.join(dist, 'assets', 'a.js'), 'console.log(1);', 'utf8');

                const optLisaa = lueArgumentit([
                    '--dist=' + dist,
                    '--id=pr-10',
                    '--nimi=PR 10',
                    '--kuvaus=Kuvaus',
                    '--muutos=Muutos A',
                    '--testaa=Testi 1',
                    '--testaa=Testi 2',
                    '--ulos=' + ulos
                ]);
                paketoitava(optLisaa);
                paketoitava({ ...optLisaa, id: 'pr-11', nimi: 'PR 11', testattava: ['Toinen'] });

                const versiotPolku = path.join(ulos, 'versiot.json');
                const lista1 = JSON.parse(fs.readFileSync(versiotPolku, 'utf8'));
                assert.strictEqual(lista1.length, 2, 'molemmat versiot pitää olla listassa');
                assert.deepStrictEqual(lista1[0].testattava, ['Testi 1', 'Testi 2'], '--testaa rivit pitää tallentua');
                assert.ok(fs.existsSync(path.join(ulos, 'pr-10', 'index.html')), 'pr-10 kansio puuttuu');

                // Virheelliset id:t eivät saa mennä läpi.
                for (const paha of ['..', '.', '../ulos', 'a/b', 'a\\b']) {
                    assert.throws(() => poistaVersio({ poista: paha, ulos }), 'pahan id:n pitää kaatua: ' + paha);
                }

                // Oikea poisto poistaa vain pr-10 kansion ja rivin.
                const tulos = poistaVersio({ poista: 'pr-10', ulos });
                assert.strictEqual(tulos.kansioPoistettu, true, 'pr-10 kansio pitää poistaa');
                assert.strictEqual(tulos.rivitPoistettu, 1, 'pr-10 rivi pitää poistaa');
                assert.strictEqual(fs.existsSync(path.join(ulos, 'pr-10')), false, 'pr-10 kansio ei saa jäädä');
                assert.ok(fs.existsSync(path.join(ulos, 'pr-11')), 'pr-11 kansio pitää jäädä');
                const lista2 = JSON.parse(fs.readFileSync(versiotPolku, 'utf8'));
                assert.strictEqual(lista2.length, 1, 'vain pr-11 rivi saa jäädä');
                assert.strictEqual(lista2[0].id, 'pr-11', 'jäljelle jäävä rivi pitää olla pr-11');
            } finally {
                fs.rmSync(tmp, { recursive: true, force: true });
            }
        }
    },
    {
        nimi: 'Tee oma testiversio: avoimet PR:t, luonnos-merkintä, 44 px rivi ja napin tila',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) {
                        return { ok: true, status: 200, async json() { return [{ id: 'pr-1', nimi: 'PR 1', kuvaus: '', muutokset: [] }]; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [
                                        { nro: 1425, otsikko: 'Korjaa valikko', tekija: 'kehittaja', luonnos: false },
                                        { nro: 1427, otsikko: 'Uusi nappi', tekija: 'toinen', luonnos: true }
                                    ],
                                    tyo: null,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const teksti = keraaTeksti(host);
            assert.ok(teksti.includes('Tee oma testiversio'), 'otsikko puuttuu');
            const osio = host.shadowRoot.querySelector('.rakenna-osio');
            assert.ok(osio, 'rakenna-osio puuttuu');
            const rivit = osio.querySelectorAll('.pr-rivi');
            assert.strictEqual(rivit.length, 2, 'pitää olla 2 PR-riviä');
            assert.strictEqual(rivit[0].tagName, 'DIV', 'pr-rivi pitää olla DIV jotta Tiedot-nappi ei ole labelin sisällä');
            const valintaAlue = rivit[0].querySelector('.pr-valinta-alue');
            assert.ok(valintaAlue && valintaAlue.tagName === 'LABEL', 'valinta-alueen pitää olla napautettava <label>');
            assert.ok(keraaTeksti(rivit[0]).includes('PR 1425'), 'ensimmäisen rivin PR-numero puuttuu');
            assert.ok(keraaTeksti(rivit[0]).includes('Korjaa valikko'), 'ensimmäisen rivin nimi puuttuu');
            assert.strictEqual(rivit[0].querySelector('.pr-luonnos'), null, 'ei-luonnoksella ei saa olla luonnos-merkintää');
            assert.ok(keraaTeksti(rivit[1]).includes('PR 1427'), 'toisen rivin PR-numero puuttuu');
            assert.ok(keraaTeksti(rivit[1]).includes('Uusi nappi'), 'toisen rivin nimi puuttuu');
            assert.strictEqual(keraaTeksti(rivit[1].querySelector('.pr-luonnos')).trim(), 'luonnos', 'luonnos-merkintä puuttuu');
            assert.ok(rivit[0].querySelector('.pr-tiedot-nappi'), 'erillinen Tiedot-nappi puuttuu');
            const tyyli = host.shadowRoot.querySelector('style').textContent;
            assert.ok(/\.pr-rivi\s*\{[^}]*min-height:\s*44px/i.test(tyyli), 'PR-rivin min-height pitää olla vähintään 44px');

            const nappi = osio.querySelector('.rakenna-nappi');
            assert.ok(nappi, 'rakennusnappi puuttuu');
            assert.strictEqual(nappi.disabled, true, 'nappi pitää olla pois käytöstä kun mitään ei ole valittu');
            assert.strictEqual(nappi.textContent, 'Rakenna valituista (0)', 'napin teksti 0 valinnalla väärin');

            const ruudut = osio.querySelectorAll('.pr-valinta');
            ruudut[0].checked = true;
            ruudut[0].dispatchEvent({ type: 'change', target: ruudut[0] });
            ruudut[1].checked = true;
            ruudut[1].dispatchEvent({ type: 'change', target: ruudut[1] });
            assert.strictEqual(nappi.disabled, false, 'nappi pitää olla käytössä kun 2 on valittu');
            assert.strictEqual(nappi.textContent, 'Rakenna valituista (2)', 'napin tekstin pitää olla Rakenna valituista (2)');
            pura();
        }
    },
    {
        nimi: 'rakennus etenee vaiheiden läpi, näyttää ajan ja ohjeen, ja valmis nostaa uuden version ylimmäksi',
        aja: async (koodi) => {
            const alkoi = '2026-12-31T20:00:00.000Z';
            let vaiheIndeksi = 0;
            const vaiheet = [
                { id: 'tyo-1', prt: [1425, 1427], vaihe: 'jonossa', alkoi, viesti: '', ristiriidat: [], versio: '' },
                { id: 'tyo-1', prt: [1425, 1427], vaihe: 'yhdistaa', alkoi, viesti: '', ristiriidat: [], versio: '' },
                { id: 'tyo-1', prt: [1425, 1427], vaihe: 'rakentaa', alkoi, viesti: '', ristiriidat: [], versio: '' },
                { id: 'tyo-1', prt: [1425, 1427], vaihe: 'lahettaa', alkoi, viesti: '', ristiriidat: [], versio: '' },
                { id: 'tyo-1', prt: [1425, 1427], vaihe: 'valmis', alkoi, viesti: '', ristiriidat: [], versio: 'pr-1425-1427' }
            ];
            let tyoKaynnissa = false;
            let versioLista = [{ id: 'vanha-1', nimi: 'Vanha 1', kuvaus: '', muutokset: [] }];
            let rakennaBody = null;

            const env = luoYmparisto({
                userId: 282,
                startTimeMs: Date.parse(alkoi),
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url, init) => {
                    if (url.endsWith('/versiot.json')) {
                        return { ok: true, status: 200, async json() { return versioLista; } };
                    }
                    if (url.endsWith('/api/rakenna')) {
                        rakennaBody = JSON.parse(init.body);
                        tyoKaynnissa = true;
                        return { ok: true, status: 200, async json() { return { id: 'tyo-1' }; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        let tyo = null;
                        if (tyoKaynnissa) {
                            tyo = vaiheet[Math.min(vaiheIndeksi, vaiheet.length - 1)];
                            if (tyo.vaihe === 'valmis') {
                                versioLista = [
                                    { id: 'vanha-1', nimi: 'Vanha 1', kuvaus: '', muutokset: [] },
                                    { id: 'pr-1425-1427', nimi: 'PR 1425 + 1427', kuvaus: 'Yhdistetty', muutokset: [] }
                                ];
                            }
                            vaiheIndeksi += 1;
                        }
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [
                                        { nro: 1427, otsikko: 'Uusi nappi', tekija: 'a', luonnos: false },
                                        { nro: 1425, otsikko: 'Korjaa valikko', tekija: 'b', luonnos: false }
                                    ],
                                    tyo,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const ruudut = host.shadowRoot.querySelectorAll('.pr-valinta');
            ruudut[0].checked = true;
            ruudut[0].dispatchEvent({ type: 'change', target: ruudut[0] });
            ruudut[1].checked = true;
            ruudut[1].dispatchEvent({ type: 'change', target: ruudut[1] });
            const nappi = host.shadowRoot.querySelector('.rakenna-nappi');
            nappi.dispatchEvent({ type: 'click', target: nappi });
            await flush();

            assert.deepStrictEqual(rakennaBody, { prt: [1425, 1427] }, 'POST body pitää olla järjestetty prt-lista');
            let teksti = keraaTeksti(host.shadowRoot.querySelector('.rakenna-osio'));
            assert.ok(teksti.includes('Jonossa'), 'Jonossa-vaihe puuttuu');
            assert.ok(teksti.includes('Rakentaminen kestää noin neljä minuuttia. Voit sulkea valikon.'), 'kesto-ohje puuttuu');

            await env.advanceTime(5000);
            teksti = keraaTeksti(host.shadowRoot.querySelector('.rakenna-osio'));
            assert.ok(teksti.includes('Jonossa'), 'ensimmäinen tilakysely: Jonossa');
            assert.ok(teksti.includes('5 s'), 'kulunut aika ei päivittynyt: ' + teksti);

            await env.advanceTime(5000);
            assert.ok(keraaTeksti(host.shadowRoot.querySelector('.rakenna-osio')).includes('Yhdistetään'), 'Yhdistetään-vaihe puuttuu');
            await env.advanceTime(5000);
            assert.ok(keraaTeksti(host.shadowRoot.querySelector('.rakenna-osio')).includes('Rakennetaan'), 'Rakennetaan-vaihe puuttuu');
            await env.advanceTime(5000);
            assert.ok(keraaTeksti(host.shadowRoot.querySelector('.rakenna-osio')).includes('Lähetetään palvelimelle'), 'Lähetetään palvelimelle -vaihe puuttuu');

            await env.advanceTime(5000);
            const kortit = host.shadowRoot.querySelectorAll('.kortti');
            assert.strictEqual(kortit.length, 2, 'molemmat versiot pitää näkyä listassa');
            assert.ok(keraaTeksti(kortit[0]).includes('PR 1425 + 1427'), 'uusi versio pitää olla ylimpänä');
            assert.strictEqual(kortit[0].querySelector('.kortti-avaa').textContent, 'Avaa tämä versio', 'uuden version kortissa pitää olla Avaa tämä versio -nappi');
            pura();
        }
    },
    {
        nimi: 'ristiriita näyttää PR-numerot ja tiedostot ja säilyttää valinnat',
        aja: async (koodi) => {
            let tyo = null;
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
                    if (url.endsWith('/api/rakenna')) {
                        tyo = {
                            id: 'tyo-ristiriita',
                            prt: [1425, 1427],
                            vaihe: 'ristiriita',
                            alkoi: '2026-12-31T20:00:00.000Z',
                            viesti: 'PR 1427 ei sovi yhteen PR 1425:n kanssa.',
                            ristiriidat: [{ nro: 1427, tiedostot: ['src/App.tsx', 'src/Chat.tsx'] }],
                            versio: ''
                        };
                        return { ok: true, status: 200, async json() { return { id: 'tyo-ristiriita' }; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [
                                        { nro: 1425, otsikko: 'Yksi', tekija: 'a', luonnos: false },
                                        { nro: 1427, otsikko: 'Kaksi', tekija: 'b', luonnos: false }
                                    ],
                                    tyo,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const ruudut = host.shadowRoot.querySelectorAll('.pr-valinta');
            ruudut[0].checked = true;
            ruudut[0].dispatchEvent({ type: 'change', target: ruudut[0] });
            ruudut[1].checked = true;
            ruudut[1].dispatchEvent({ type: 'change', target: ruudut[1] });
            const nappi = host.shadowRoot.querySelector('.rakenna-nappi');
            nappi.dispatchEvent({ type: 'click', target: nappi });
            await env.advanceTime(5000);

            const osio = host.shadowRoot.querySelector('.rakenna-osio');
            const teksti = keraaTeksti(osio);
            assert.ok(teksti.includes('Ristiriita'), 'Ristiriita-otsikko puuttuu');
            assert.ok(teksti.includes('1427'), 'ristiriitainen PR puuttuu');
            assert.ok(teksti.includes('src/App.tsx') && teksti.includes('src/Chat.tsx'), 'ristiriitaiset tiedostot puuttuvat');
            const ruudutJalkeen = osio.querySelectorAll('.pr-valinta');
            assert.strictEqual(ruudutJalkeen[0].checked, true, 'PR 1425 valinnan pitää säilyä');
            assert.strictEqual(ruudutJalkeen[1].checked, true, 'PR 1427 valinnan pitää säilyä');
            assert.strictEqual(osio.querySelector('.rakenna-nappi').textContent, 'Rakenna valituista (2)', 'valintojen määrän pitää säilyä');
            pura();
        }
    },
    {
        nimi: 'rakennusvirhe näyttää viestin ja Yritä uudelleen -napin, joka lähettää uudelleen',
        aja: async (koodi) => {
            let tyo = null;
            let rakennaKutsut = 0;
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
                    if (url.endsWith('/api/rakenna')) {
                        rakennaKutsut += 1;
                        if (rakennaKutsut === 1) {
                            tyo = {
                                id: 'tyo-virhe',
                                prt: [1425],
                                vaihe: 'virhe',
                                alkoi: '2026-12-31T20:00:00.000Z',
                                viesti: 'Käännös kaatui tyyppivirheeseen.',
                                ristiriidat: [],
                                versio: ''
                            };
                            return { ok: true, status: 200, async json() { return { id: 'tyo-virhe' }; } };
                        }
                        tyo = { id: 'tyo-2', prt: [1425], vaihe: 'jonossa', alkoi: '2026-12-31T20:00:10.000Z', viesti: '', ristiriidat: [], versio: '' };
                        return { ok: true, status: 200, async json() { return { id: 'tyo-2' }; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [{ nro: 1425, otsikko: 'Yksi', tekija: 'a', luonnos: false }],
                                    tyo,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const ruutu = host.shadowRoot.querySelector('.pr-valinta');
            ruutu.checked = true;
            ruutu.dispatchEvent({ type: 'change', target: ruutu });
            const nappi = host.shadowRoot.querySelector('.rakenna-nappi');
            nappi.dispatchEvent({ type: 'click', target: nappi });
            await env.advanceTime(5000);

            const osio = host.shadowRoot.querySelector('.rakenna-osio');
            assert.ok(keraaTeksti(osio).includes('Käännös kaatui tyyppivirheeseen.'), 'virheviesti puuttuu');
            const yrita = osio.querySelector('.sivunappi');
            assert.ok(yrita && yrita.textContent === 'Yritä uudelleen', 'Yritä uudelleen -nappi puuttuu');
            yrita.dispatchEvent({ type: 'click', target: yrita });
            await flush();
            assert.strictEqual(rakennaKutsut, 2, 'Yritä uudelleen pitää kutsua api/rakenna uudelleen');
            pura();
        }
    },
    {
        nimi: 'kone pois päältä näyttää ilmoituksen ja poistaa rakennusnapin käytöstä',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
                    if (url.endsWith('/api/tila')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: false,
                                    avoimet: [{ nro: 1425, otsikko: 'Yksi', tekija: 'a', luonnos: false }],
                                    tyo: null,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const osio = host.shadowRoot.querySelector('.rakenna-osio');
            assert.ok(keraaTeksti(osio).includes('Rakennuskone ei ole juuri nyt päällä.'), 'kone pois -teksti puuttuu');
            const ruutu = osio.querySelector('.pr-valinta');
            ruutu.checked = true;
            ruutu.dispatchEvent({ type: 'change', target: ruutu });
            const nappi = osio.querySelector('.rakenna-nappi');
            assert.strictEqual(nappi.disabled, true, 'nappi pitää olla pois käytöstä kun kone on false');
            pura();
        }
    },
    {
        nimi: 'api/tila ei vastaa: PR-osiossa virhe, mutta vanha versiolista toimii normaalisti',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) {
                        return { ok: true, status: 200, async json() { return [{ id: 'vanha-7', nimi: 'Vanha 7', kuvaus: 'Toimii', muutokset: [] }]; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        throw new Error('offline');
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            assert.ok(keraaTeksti(host.shadowRoot.querySelector('.versio-osio')).includes('Vanha 7'), 'versiolistan pitää toimia');
            assert.ok(host.shadowRoot.querySelector('.kortti-avaa'), 'Avaa tämä versio -napin pitää näkyä');
            assert.ok(keraaTeksti(host.shadowRoot.querySelector('.rakenna-osio')).includes('PR-lista ei aukea juuri nyt'), 'PR-virheteksti puuttuu');
            pura();
        }
    },
    {
        nimi: 'kyselyväli 5 s vain valikko auki tai oma työ kesken, Valmis näkyy napissa ja kaikki ajastimet loppuvat',
        aja: async (koodi) => {
            let tyo = null;
            let tilaHaut = 0;
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return [{ id: 'v1', nimi: 'V1', kuvaus: '', muutokset: [] }]; } };
                    if (url.endsWith('/pr-1425/index.html')) return { ok: true, status: 200, async text() { return '<!doctype html><html><body>ok</body></html>'; } };
                    if (url.endsWith('/api/rakenna')) {
                        tyo = { id: 'tyo-tausta', prt: [1425], vaihe: 'rakentaa', alkoi: '2026-12-31T20:00:00.000Z', viesti: '', ristiriidat: [], versio: '' };
                        return { ok: true, status: 200, async json() { return { id: 'tyo-tausta' }; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        tilaHaut += 1;
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [{ nro: 1425, otsikko: 'Yksi', tekija: 'a', luonnos: false }],
                                    tyo,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');

            // Suljetaan paneeli ilman omaa työtä -> kysely loppuu.
            const sulje = host.shadowRoot.querySelector('.sulje');
            sulje.dispatchEvent({ type: 'click', target: sulje });
            const hautSuljettaessa = tilaHaut;
            assert.strictEqual(env.stats().activeIntervals, 0, 'ajastimien pitää pysähtyä kun valikko suljetaan ilman omaa työtä');
            await env.advanceTime(15000);
            assert.strictEqual(tilaHaut, hautSuljettaessa, 'api/tila ei saa kysyä suljetussa valikossa ilman omaa työtä');

            // Avataan uudelleen ja aloitetaan työ.
            const avausNappi = host.shadowRoot.querySelector('.avausnappi');
            avausNappi.dispatchEvent({ type: 'click', target: avausNappi });
            await flush();
            const ruutu = host.shadowRoot.querySelector('.pr-valinta');
            ruutu.checked = true;
            ruutu.dispatchEvent({ type: 'change', target: ruutu });
            const rakennaNappi = host.shadowRoot.querySelector('.rakenna-nappi');
            rakennaNappi.dispatchEvent({ type: 'click', target: rakennaNappi });
            await flush();

            // Suljetaan paneeli työn ollessa kesken -> taustakysely jatkuu 5 s välein.
            const sulje2 = host.shadowRoot.querySelector('.sulje');
            sulje2.dispatchEvent({ type: 'click', target: sulje2 });
            const ennenTausta = tilaHaut;
            await env.advanceTime(4999);
            assert.strictEqual(tilaHaut, ennenTausta, 'kyselyväli ei saa olla alle 5 s');
            await env.advanceTime(1);
            assert.strictEqual(tilaHaut, ennenTausta + 1, 'taustakyselyn pitää tapahtua 5 s kohdalla');

            // Työ valmistuu valikon ollessa kiinni -> napissa "Valmis" ja kysely loppuu.
            tyo = { id: 'tyo-tausta', prt: [1425], vaihe: 'valmis', alkoi: '2026-12-31T20:00:00.000Z', viesti: '', ristiriidat: [], versio: 'pr-1425' };
            await env.advanceTime(5000);
            const nappiValmis = host.shadowRoot.querySelector('.avausnappi');
            assert.ok(nappiValmis && keraaTeksti(nappiValmis).includes('Valmis'), 'PR-napissa pitää näkyä Valmis');
            assert.ok((nappiValmis.getAttribute('aria-label') || '').toLowerCase().includes('valmis'), 'aria-labelissa pitää näkyä valmis');
            assert.strictEqual(env.stats().activeIntervals, 0, 'ajastimien pitää loppua kun työ valmistuu ja valikko on kiinni');

            // Avataan valikko ja avataan versio -> ajastimet ja pyynnöt loppuvat.
            nappiValmis.dispatchEvent({ type: 'click', target: nappiValmis });
            await flush();
            assert.ok(env.stats().activeIntervals >= 1, 'kyselyn pitää käynnistyä kun valikko aukeaa');
            const avaaVersioNappi = host.shadowRoot.querySelector('.kortti-avaa');
            avaaVersioNappi.dispatchEvent({ type: 'click', target: avaaVersioNappi });
            await flush();
            assert.strictEqual(env.stats().activeIntervals, 0, 'kaikkien ajastimien pitää loppua kun testiversio avataan');

            pura();
            assert.strictEqual(env.stats().activeIntervals, 0, 'kaikkien ajastimien pitää loppua purussa');
        }
    },
    {
        nimi: 'PR-otsikot ja ristiriitatiedostot lisätään textContentilla eikä innerHTML:ää käytetä',
        aja: async (koodi) => {
            assert.strictEqual(/innerHTML/.test(koodi), false, 'skripti ei saa käyttää innerHTML:ää');
            const xssOtsikko = '<img src=x onerror=alert(1)>';
            const xssTiedosto = '<script>bad()</script>.tsx';
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
                    if (url.endsWith('/api/tila')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [{ nro: 1499, otsikko: xssOtsikko, tekija: 'x', luonnos: false }],
                                    tyo: {
                                        id: 'tyo-xss',
                                        prt: [1499],
                                        vaihe: 'ristiriita',
                                        alkoi: '2026-12-31T20:00:00.000Z',
                                        viesti: '',
                                        ristiriidat: [{ nro: 1499, tiedostot: [xssTiedosto] }],
                                        versio: ''
                                    },
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const osio = host.shadowRoot.querySelector('.rakenna-osio');
            assert.ok(osio.querySelector('.pr-otsikko').textContent.includes(xssOtsikko), 'otsikon pitää näkyä sellaisenaan textContentissa');
            assert.ok(keraaTeksti(osio.querySelector('.ristiriita-lista')).includes(xssTiedosto), 'tiedostonimen pitää näkyä sellaisenaan textContentissa');
            assert.strictEqual(osio.querySelector('img'), null, 'img-tagia ei saa syntyä');
            assert.strictEqual(osio.querySelector('script'), null, 'script-tagia ei saa syntyä');
            pura();
        }
    },
    {
        nimi: 'V2 PR-lista: suomeksi/otsikko, Tiedot ei vaihda valintaa, linkki, testattava, huomiot ja koko PR-teksti',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
                    if (url.endsWith('/api/tila')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [
                                        {
                                            nro: 1427,
                                            otsikko: 'Phone: free pinch zoom',
                                            suomeksi: 'Vapaa nipistyszoom puhelimelle',
                                            kuvaus: 'Huonetta voi nyt zoomata vapaasti.',
                                            tekija: 'dev',
                                            luonnos: true,
                                            linkki: 'https://github.com/0-es/kupla-cc/pull/1427',
                                            testattava: ['Zoomaa ulos 0.25 asti', 'Zoomaa sisään'],
                                            runko: 'Rivi 1\nRivi 2\n<script>xss()</script>'
                                        },
                                        {
                                            nro: 1428,
                                            otsikko: 'Fallback english title',
                                            suomeksi: '',
                                            kuvaus: '',
                                            tekija: 'dev2',
                                            luonnos: false,
                                            linkki: 'javascript:alert(1)',
                                            testattava: [],
                                            runko: ''
                                        }
                                    ],
                                    huomiot: [
                                        { id: 'h1', kohde: 'pr-1427', laji: 'testaus', teksti: 'Kokeile myös iPhonella', aika: '2026-12-31T18:00:00.000Z' },
                                        { id: 'h2', kohde: 'pr-1427', laji: 'huomio', teksti: 'Saattaa nykiä vanhalla laitteella', aika: '2026-12-31T18:05:00.000Z' }
                                    ],
                                    tyo: null,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const osio = host.shadowRoot.querySelector('.rakenna-osio');
            const rivit = osio.querySelectorAll('.pr-rivi');
            assert.ok(keraaTeksti(rivit[0]).includes('PR 1427'), 'PR 1427 numero puuttuu');
            assert.ok(keraaTeksti(rivit[0]).includes('Vapaa nipistyszoom puhelimelle'), 'suomenkielinen nimi puuttuu');
            assert.ok(keraaTeksti(rivit[1]).includes('Fallback english title'), 'otsikko-fallback puuttuu kun suomeksi on tyhjä');

            const valinta0 = rivit[0].querySelector('.pr-valinta');
            assert.strictEqual(valinta0.checked, false, 'ei valittuna alussa');

            // Avataan PR 1427 tiedot -> valinta EI saa vaihtua.
            const tiedotNappi0 = rivit[0].querySelector('.pr-tiedot-nappi');
            tiedotNappi0.dispatchEvent({ type: 'click', target: tiedotNappi0 });
            const valinta0Jalkeen = osio.querySelectorAll('.pr-valinta')[0];
            assert.strictEqual(valinta0Jalkeen.checked, false, 'Tiedot-napin painallus ei saa vaihtaa valintaa');

            const tiedot0 = osio.querySelector('.pr-tiedot');
            assert.ok(tiedot0, 'PR-tiedot laatikko puuttuu');
            const tTeksti = keraaTeksti(tiedot0);
            assert.ok(tTeksti.includes('Huonetta voi nyt zoomata vapaasti.'), 'kuvaus puuttuu');
            assert.ok(tTeksti.includes('Mitä testataan'), 'Mitä testataan otsikko puuttuu');
            assert.ok(tTeksti.includes('Zoomaa ulos 0.25 asti'), 'testattava rivi puuttuu');
            assert.ok(tTeksti.includes('Kokeile myös iPhonella'), 'testaus-huomio puuttuu Mitä testataan -osiosta');
            assert.ok(tTeksti.includes('Huomiot'), 'Huomiot otsikko puuttuu');
            assert.ok(tTeksti.includes('Saattaa nykiä vanhalla laitteella'), 'huomio puuttuu');

            const linkki = tiedot0.querySelector('a');
            assert.ok(linkki, 'GitHub-linkki puuttuu');
            assert.strictEqual(linkki.href, 'https://github.com/0-es/kupla-cc/pull/1427', 'linkin osoite väärin');
            assert.strictEqual(linkki.target, '_blank', 'linkin target pitää olla _blank');
            assert.strictEqual(linkki.rel, 'noopener noreferrer', 'linkin rel pitää olla noopener noreferrer');

            // Koko PR-teksti näkyviin.
            const runkoNappi = tiedot0.querySelectorAll('button').find((b) => b.textContent === 'Näytä koko PR-teksti');
            assert.ok(runkoNappi, 'Näytä koko PR-teksti nappi puuttuu');
            runkoNappi.dispatchEvent({ type: 'click', target: runkoNappi });
            const pre = osio.querySelector('.pr-runko');
            assert.ok(pre, 'runko <pre> puuttuu');
            assert.ok(pre.textContent.includes('Rivi 1\nRivi 2\n<script>xss()</script>'), 'runko pitää näkyä textContentilla sellaisenaan');
            assert.strictEqual(osio.querySelector('script'), null, 'runkoon ei saa syntyä script-tagia');
            const tyyli = host.shadowRoot.querySelector('style').textContent;
            assert.ok(/\.pr-runko\s*\{[^}]*white-space:\s*pre-wrap/i.test(tyyli), 'pr-runko CSS:ssä pitää olla white-space: pre-wrap');

            // Paha linkki PR 1428:ssa ei saa muuttua <a>-elementiksi.
            const tiedotNappi1 = osio.querySelectorAll('.pr-tiedot-nappi')[1];
            tiedotNappi1.dispatchEvent({ type: 'click', target: tiedotNappi1 });
            const tiedot1 = osio.querySelectorAll('.pr-tiedot')[1];
            assert.strictEqual(tiedot1.querySelector('a'), null, 'javascript:-linkki ei saa renderöityä <a>-elementtinä');
            pura();
        }
    },
    {
        nimi: 'V2 Buildilista: otsikko "Valmiit testiversiot", PR-rivit, linkit, rakennusaika, vanha rivi ilman prt ja PR-huomion näkyvyys buildissa',
        aja: async (koodi) => {
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return [
                                    {
                                        id: 'pr-1425-1427',
                                        nimi: 'PR 1425 + 1427',
                                        kuvaus: '',
                                        muutokset: [],
                                        testattava: [],
                                        rakennettu: '2026-12-31T19:30:00.000Z',
                                        prt: [
                                            {
                                                nro: 1425,
                                                otsikko: 'Friends button',
                                                suomeksi: 'Kaverit-nappi',
                                                kuvaus: 'Kuvaus 1425',
                                                luonnos: false,
                                                linkki: 'https://github.com/0-es/kupla-cc/pull/1425',
                                                testattava: ['Avaa kaverit'],
                                                runko: 'PR 1425 runko'
                                            }
                                        ]
                                    },
                                    {
                                        id: 'mobiili',
                                        nimi: 'Mobiiliversio',
                                        kuvaus: 'Vanha käsin tehty',
                                        muutokset: ['Muutos X'],
                                        testattava: ['Testi X']
                                    }
                                ];
                            }
                        };
                    }
                    if (url.endsWith('/api/tila')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [],
                                    huomiot: [
                                        { id: 'hb1', kohde: 'pr-1425', laji: 'huomio', teksti: 'Tarkista myös pystyruutu', aika: '2026-12-31T19:35:00.000Z' }
                                    ],
                                    tyo: null,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const versioOsa = host.shadowRoot.querySelector('.versio-osio');
            assert.ok(keraaTeksti(versioOsa).includes('Valmiit testiversiot'), 'otsikko Valmiit testiversiot puuttuu');

            const kortit = versioOsa.querySelectorAll('.kortti');
            assert.strictEqual(kortit.length, 2, 'pitää olla 2 versiokorttia');
            const k0Teksti = keraaTeksti(kortit[0]);
            assert.ok(k0Teksti.includes('Rakennettu:'), 'rakennusaika puuttuu');
            assert.ok(k0Teksti.includes('PR 1425 Kaverit-nappi'), 'PR-rivi buildissa puuttuu');
            assert.ok(k0Teksti.includes('Tarkista myös pystyruutu'), 'pr-1425 huomion pitää näkyä myös buildissa jossa PR on');
            const linkki = kortit[0].querySelector('a');
            assert.ok(linkki && linkki.href === 'https://github.com/0-es/kupla-cc/pull/1425', 'buildin PR-linkki puuttuu');

            const buildTiedotNappi = kortit[0].querySelector('.pr-tiedot-nappi');
            assert.ok(buildTiedotNappi, 'buildin PR-riviltä puuttuu Tiedot-nappi');
            buildTiedotNappi.dispatchEvent({ type: 'click', target: buildTiedotNappi });
            assert.ok(keraaTeksti(versioOsa.querySelectorAll('.kortti')[0]).includes('Kuvaus 1425'), 'buildin PR-tiedot eivät auenneet');

            const k1Teksti = keraaTeksti(versioOsa.querySelectorAll('.kortti')[1]);
            assert.ok(k1Teksti.includes('Mobiiliversio') && k1Teksti.includes('Vanha käsin tehty') && k1Teksti.includes('Muutos X') && k1Teksti.includes('Testi X'), 'vanha versio ilman prt-kenttää ei näy kuten ennen');
            pura();
        }
    },
    {
        nimi: 'V2 Huomion lisäys, virhe säilyttää tekstin, inline-poisto ilman confirm, näppäinesto ja font-size 16px',
        aja: async (koodi) => {
            assert.strictEqual(/\bconfirm\s*\(/.test(koodi), false, 'selaimen confirm()-ikkunaa ei saa käyttää');
            let ekaTallennus = true;
            let tallennusBody = null;
            let poistoBody = null;
            const huomiot = [];
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url, init) => {
                    if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
                    if (url.endsWith('/api/huomio')) {
                        tallennusBody = JSON.parse(init.body);
                        if (ekaTallennus) {
                            ekaTallennus = false;
                            return { ok: false, status: 400, async json() { return { virhe: 'Palvelimen virhe tallennuksessa.' }; } };
                        }
                        const uusi = { id: 'uusi-1', kohde: tallennusBody.kohde, laji: tallennusBody.laji, teksti: tallennusBody.teksti, aika: '2026-12-31T20:01:00.000Z' };
                        huomiot.push(uusi);
                        return { ok: true, status: 200, async json() { return { id: 'uusi-1' }; } };
                    }
                    if (url.endsWith('/api/huomio/poista')) {
                        poistoBody = JSON.parse(init.body);
                        return { ok: true, status: 200, async json() { return { ok: true }; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [{ nro: 1427, otsikko: 'Zoom', tekija: 'a', luonnos: false }],
                                    huomiot: huomiot.slice(),
                                    tyo: null,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const tyyli = host.shadowRoot.querySelector('style').textContent;
            assert.ok(/\.huomio-kentta\s*\{[^}]*font-size:\s*16px/i.test(tyyli), 'huomio-kentän font-size pitää olla vähintään 16px');

            // Avataan PR:n tiedot ja huomion lisäys.
            const tiedotNappi = host.shadowRoot.querySelector('.pr-tiedot-nappi');
            tiedotNappi.dispatchEvent({ type: 'click', target: tiedotNappi });
            const lisaaNappi = host.shadowRoot.querySelectorAll('button').find((b) => b.textContent === 'Lisää huomio tai testausohje');
            assert.ok(lisaaNappi, 'Lisää huomio tai testausohje nappi puuttuu');
            lisaaNappi.dispatchEvent({ type: 'click', target: lisaaNappi });

            const kentta = host.shadowRoot.querySelector('.huomio-kentta');
            assert.ok(kentta, 'tekstikenttä puuttuu');
            // Näppäintapahtumat eivät saa edetä pelille.
            for (const t of ['keydown', 'keyup', 'keypress']) {
                const ev = kentta.dispatchEvent({ type: t, target: kentta, key: 'w' });
                assert.strictEqual(ev.propagationStopped, true, t + ' tapahtuman eteneminen pitää pysäyttää kentässä');
            }

            kentta.value = 'Tämä teksti säilyy';
            kentta.dispatchEvent({ type: 'input', target: kentta });
            const laji = host.shadowRoot.querySelector('.huomio-laji');
            laji.value = 'testaus';
            laji.dispatchEvent({ type: 'change', target: laji });

            // Ensimmäinen tallennus epäonnistuu -> virhe näkyy ja teksti säilyy.
            const tallenna = host.shadowRoot.querySelectorAll('button').find((b) => b.textContent === 'Tallenna');
            tallenna.dispatchEvent({ type: 'click', target: tallenna });
            await flush();
            assert.ok(keraaTeksti(host).includes('Palvelimen virhe tallennuksessa.'), 'virheviesti puuttuu');
            assert.strictEqual(host.shadowRoot.querySelector('.huomio-kentta').value, 'Tämä teksti säilyy', 'teksti ei saa kadota virheen jälkeen');

            // Toinen tallennus onnistuu.
            const tallenna2 = host.shadowRoot.querySelectorAll('button').find((b) => b.textContent === 'Tallenna');
            tallenna2.dispatchEvent({ type: 'click', target: tallenna2 });
            await flush();
            assert.deepStrictEqual(tallennusBody, { kohde: 'pr-1427', laji: 'testaus', teksti: 'Tämä teksti säilyy' }, 'POST api/huomio body väärin');
            assert.ok(keraaTeksti(host).includes('Tämä teksti säilyy'), 'tallennetun huomion pitää näkyä');

            // Poisto vahvistuksella samassa kohdassa.
            const poista = host.shadowRoot.querySelectorAll('button').find((b) => b.textContent === 'Poista');
            assert.ok(poista, 'Poista-nappi puuttuu');
            poista.dispatchEvent({ type: 'click', target: poista });
            assert.ok(keraaTeksti(host).includes('Poistetaanko?'), 'inline-vahvistus puuttuu');
            const kylla = host.shadowRoot.querySelectorAll('button').find((b) => b.textContent === 'Kyllä, poista');
            kylla.dispatchEvent({ type: 'click', target: kylla });
            await flush();
            assert.deepStrictEqual(poistoBody, { id: 'uusi-1' }, 'POST api/huomio/poista body väärin');
            assert.ok(!keraaTeksti(host).includes('Tämä teksti säilyy'), 'poistetun huomion pitää hävitä');
            pura();
        }
    },
    {
        nimi: 'V2 5 s kysely: ei piirrä uudelleen jos data ei muuttunut; muuttuneessa datassa tila, scroll, teksti, focus ja valinnat säilyvät',
        aja: async (koodi) => {
            let tilaVersio = 1;
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) return { ok: true, status: 200, async json() { return []; } };
                    if (url.endsWith('/api/tila')) {
                        const huomiot = tilaVersio === 1
                            ? []
                            : [{ id: 'u1', kohde: 'pr-1427', laji: 'huomio', teksti: 'Uusi huomio palvelimelta', aika: '2026-12-31T20:00:05.000Z' }];
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [{ nro: 1427, otsikko: 'Zoom', tekija: 'a', luonnos: false }],
                                    huomiot,
                                    tyo: null,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const sisalto = host.shadowRoot.querySelector('.sisalto');
            sisalto.scrollTop = 180;

            // Valitaan PR, avataan tiedot ja huomion lomake, kirjoitetaan teksti ja fokusoidaan.
            const ruutu = host.shadowRoot.querySelector('.pr-valinta');
            ruutu.checked = true;
            ruutu.dispatchEvent({ type: 'change', target: ruutu });
            const tiedotNappi = host.shadowRoot.querySelector('.pr-tiedot-nappi');
            tiedotNappi.dispatchEvent({ type: 'click', target: tiedotNappi });
            const lisaaNappi = host.shadowRoot.querySelectorAll('button').find((b) => b.textContent === 'Lisää huomio tai testausohje');
            lisaaNappi.dispatchEvent({ type: 'click', target: lisaaNappi });

            const kenttaEnnen = host.shadowRoot.querySelector('.huomio-kentta');
            kenttaEnnen.value = 'Kesken oleva viesti';
            kenttaEnnen.dispatchEvent({ type: 'input', target: kenttaEnnen });
            kenttaEnnen.focus();
            kenttaEnnen.setSelectionRange(6, 11);

            // 5 s kysely samalla datalla -> EI saa piirtää uudelleen (sama DOM-elementti).
            await env.advanceTime(5000);
            assert.strictEqual(host.shadowRoot.querySelector('.huomio-kentta'), kenttaEnnen, 'muuttumaton data ei saa piirtää DOMia uudelleen');

            // 5 s kysely uudella datalla -> piirtää uudelleen, mutta kaikki säilyy.
            tilaVersio = 2;
            await env.advanceTime(5000);
            assert.ok(keraaTeksti(host).includes('Uusi huomio palvelimelta'), 'uuden huomion pitää ilmestyä');
            assert.strictEqual(sisalto.scrollTop, 180, 'vierityskohdan pitää säilyä');
            assert.strictEqual(host.shadowRoot.querySelector('.pr-valinta').checked, true, 'PR-valinnan pitää säilyä');
            assert.ok(host.shadowRoot.querySelector('.pr-tiedot'), 'avatun tiedot-laatikon pitää säilyä');
            const kenttaJalkeen = host.shadowRoot.querySelector('.huomio-kentta');
            assert.ok(kenttaJalkeen, 'avoimen lomakkeen pitää säilyä');
            assert.strictEqual(kenttaJalkeen.value, 'Kesken oleva viesti', 'kirjoitettavan tekstin pitää säilyä');
            assert.strictEqual(host.shadowRoot.activeElement, kenttaJalkeen, 'kohdistuksen pitää säilyä kentässä');
            assert.strictEqual(kenttaJalkeen.selectionStart, 6, 'kursorin alun pitää säilyä');
            assert.strictEqual(kenttaJalkeen.selectionEnd, 11, 'kursorin lopun pitää säilyä');
            pura();
        }
    },
    {
        nimi: 'V2 4b: avatun testiversion päällä Tiedot-nappi avaa paneelin ilman iframen uudelleenlatausta ja hakee huomiot kerran',
        aja: async (koodi) => {
            let tilaHaut = 0;
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url) => {
                    if (url.endsWith('/versiot.json')) {
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return [{
                                    id: 'pr-1425',
                                    nimi: 'PR 1425 testi',
                                    kuvaus: 'Kuvaus',
                                    muutokset: [],
                                    testattava: [],
                                    prt: [{ nro: 1425, otsikko: 'Friends', suomeksi: 'Kaverit', kuvaus: 'Kaverikuvaus', luonnos: false, linkki: 'https://github.com/0-es/kupla-cc/pull/1425', testattava: ['Avaa kaverit'], runko: '' }]
                                }];
                            }
                        };
                    }
                    if (url.endsWith('/pr-1425/index.html')) {
                        return { ok: true, status: 200, async text() { return '<!doctype html><html><body>peli</body></html>'; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        tilaHaut += 1;
                        return {
                            ok: true,
                            status: 200,
                            async json() {
                                return {
                                    kone: true,
                                    avoimet: [],
                                    huomiot: [{ id: 'ov1', kohde: 'pr-1425', laji: 'testaus', teksti: 'Pelin päältä näkyvä ohje', aika: '2026-12-31T20:00:00.000Z' }],
                                    tyo: null,
                                    jonossa: []
                                };
                            }
                        };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const avaaNappi = host.shadowRoot.querySelector('.kortti-avaa');
            avaaNappi.dispatchEvent({ type: 'click', target: avaaNappi });
            await flush();
            const iframe = env.document.getElementById('kupla-pr-testi-kehys');
            assert.ok(iframe, 'iframe pitää olla auki');
            iframe.dispatchEvent({ type: 'load', target: iframe });

            // Tunnisteessa on sekä Tiedot että Takaisin.
            const tunniste = host.shadowRoot.querySelector('.tunniste');
            assert.ok(tunniste, 'tunniste puuttuu');
            const tiedotNappi = tunniste.querySelector('.tunniste-tiedot');
            assert.ok(tiedotNappi && tiedotNappi.textContent === 'Tiedot', 'Tiedot-nappi puuttuu tunnisteesta');
            assert.ok(keraaTeksti(tunniste).includes('Takaisin'), 'Takaisin-nappi puuttuu tunnisteesta');

            const hautEnnen = tilaHaut;
            await env.advanceTime(10000);
            assert.strictEqual(tilaHaut, hautEnnen, 'tila-kysely ei saa pyöriä kun tieto-paneeli on kiinni');

            // Avataan tieto-paneeli pelin päälle.
            tiedotNappi.dispatchEvent({ type: 'click', target: tiedotNappi });
            await flush();
            assert.strictEqual(tilaHaut, hautEnnen + 1, 'huomiot pitää hakea kerran paneelia avattaessa');
            const tietoPaneeli = host.shadowRoot.querySelector('.tieto-paneeli');
            assert.ok(tietoPaneeli, 'tieto-paneeli puuttuu');
            const pTeksti = keraaTeksti(tietoPaneeli);
            assert.ok(pTeksti.includes('PR 1425 testi'), 'version nimi puuttuu paneelista');
            assert.ok(pTeksti.includes('PR 1425 Kaverit'), 'PR puuttuu paneelista');
            assert.ok(pTeksti.includes('Pelin päältä näkyvä ohje'), 'huomio puuttuu paneelista');
            assert.ok(pTeksti.includes('Lisää huomio tai testausohje'), 'huomion lisäys puuttuu paneelista');

            // Suljetaan paneeli -> iframe ei ole muuttunut eikä latautunut uudelleen.
            const sulje = tietoPaneeli.querySelector('.sulje');
            sulje.dispatchEvent({ type: 'click', target: sulje });
            assert.strictEqual(host.shadowRoot.querySelector('.tieto-paneeli'), null, 'paneelin pitää sulkeutua');
            assert.strictEqual(env.document.getElementById('kupla-pr-testi-kehys'), iframe, 'iframe ei saa vaihtua tai latautua uudelleen');
            pura();
        }
    },
    {
        nimi: 'pyöreä PR-nappi: oletuksena kiinni, avaus/Pienennä/ulkoklikki/Esc, uusi tallennusavain ja resize-rajaus',
        aja: async (koodi) => {
            let tiedotKutsut = 0;
            const env = luoYmparisto({
                userId: 282,
                inIframe: true,
                windowName: 'kupla-pr-testi-kehys',
                kehysLippu: true,
                kehysVersio: { id: 'pr-77', nimi: 'Testiversio 77' },
                innerWidth: 390,
                innerHeight: 844,
                localStorage: {
                    'kuplaPrTesti.tunnistePaikka': JSON.stringify({ x: 250, y: 8 }),
                    'kuplaPrTesti.nappiPaikka': JSON.stringify({ x: 8, y: 58 })
                },
                onParentAvaaTiedot: () => { tiedotKutsut += 1; }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const tunniste = host.shadowRoot.querySelector('.tunniste');
            assert.ok(tunniste, 'tunniste puuttuu');
            // Vanha tallennettu paikka ei saa viedä uutta nappia yläreunaan.
            assert.strictEqual(tunniste.style.left, undefined, 'vanha tunnistePaikka ei saa asettaa left-tyyliä');
            assert.strictEqual(tunniste.style.top, undefined, 'vanha tunnistePaikka ei saa asettaa top-tyyliä');

            const prNappi = tunniste.querySelector('.tunniste-nappi');
            const valikko = tunniste.querySelector('.tunniste-valikko');
            assert.ok(prNappi && prNappi.textContent === 'PR', 'PR-nappi puuttuu');
            assert.ok((prNappi.getAttribute('aria-label') || '').includes('Testiversio 77'), 'aria-label puuttuu PR-napista');
            assert.strictEqual(prNappi.getAttribute('aria-expanded'), 'false', 'aria-expanded pitää olla aluksi false');
            assert.strictEqual(valikko.hidden, true, 'valikon pitää olla aluksi kiinni, ettei Takaisin-nappi näy');

            // Napautus avaa valikon.
            prNappi.dispatchEvent({ type: 'click', target: prNappi });
            assert.strictEqual(valikko.hidden, false, 'valikon pitää aueta PR-napista');
            assert.strictEqual(prNappi.getAttribute('aria-expanded'), 'true', 'aria-expanded pitää olla true kun auki');
            const valikkoTeksti = keraaTeksti(valikko);
            assert.ok(valikkoTeksti.includes('Testiversio 77'), 'version nimi puuttuu valikosta');
            assert.ok(valikkoTeksti.includes('Tiedot'), 'Tiedot-nappi puuttuu valikosta');
            assert.ok(valikkoTeksti.includes('Takaisin'), 'Takaisin-nappi puuttuu valikosta');
            assert.ok(valikkoTeksti.includes('Pienennä'), 'Pienennä-nappi puuttuu valikosta');

            // Pienennä sulkee valikon.
            const pienenna = valikko.querySelector('.tunniste-pienenna');
            pienenna.dispatchEvent({ type: 'click', target: pienenna });
            assert.strictEqual(valikko.hidden, true, 'Pienennä pitää sulkea valikon');
            assert.strictEqual(prNappi.getAttribute('aria-expanded'), 'false', 'aria-expanded pitää palata falseksi');

            // Napautus muualle sulkee valikon.
            prNappi.dispatchEvent({ type: 'click', target: prNappi });
            assert.strictEqual(valikko.hidden, false, 'valikon pitää aueta uudelleen');
            env.document.dispatchEvent({ type: 'pointerdown', target: env.document.body });
            assert.strictEqual(valikko.hidden, true, 'ulkoklikki pitää sulkea valikon');

            // Escape sulkee valikon.
            prNappi.dispatchEvent({ type: 'click', target: prNappi });
            assert.strictEqual(valikko.hidden, false, 'valikon pitää aueta uudelleen');
            env.document.dispatchEvent({ type: 'keydown', key: 'Escape' });
            assert.strictEqual(valikko.hidden, true, 'Escape pitää sulkea valikon');

            // Tiedot sulkee minivalikon ja kutsuu onTiedot.
            prNappi.dispatchEvent({ type: 'click', target: prNappi });
            const tiedot = valikko.querySelector('.tunniste-tiedot');
            tiedot.dispatchEvent({ type: 'click', target: tiedot });
            assert.strictEqual(valikko.hidden, true, 'Tiedot pitää sulkea minivalikon');
            assert.strictEqual(tiedotKutsut, 1, 'Tiedot-napin pitää kutsua parent.__kuplaPrTestiAvaaTiedot');

            // Raahaus tallentaa uuteen avaimeen ja ei avaa valikkoa.
            prNappi.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 10, clientY: 400, target: prNappi });
            prNappi.dispatchEvent({ type: 'pointermove', clientX: 60, clientY: 600, target: prNappi });
            prNappi.dispatchEvent({ type: 'pointerup', target: prNappi });
            assert.ok(env.lsMap.has('kuplaPrTesti.prNappiPaikka'), 'uuden tallennusavaimen pitää tallentua raahauksen jälkeen');
            prNappi.dispatchEvent({ type: 'click', target: prNappi });
            assert.strictEqual(valikko.hidden, true, 'raahauksen jälkeinen click ei saa avata valikkoa');

            // Ruudun kääntö / resize pitää napin ruudulla.
            env.window.innerWidth = 320;
            env.window.innerHeight = 200;
            for (const l of env.window.listeners.slice()) {
                if (l.type === 'orientationchange') l.fn();
            }
            const topPx = parseFloat(tunniste.style.top);
            assert.ok(topPx <= 200 - 44 - 4, 'napin pitää pysyä ruudulla käännön jälkeen, top=' + topPx);
            pura();
        }
    },
    {
        nimi: 'V3 vanhentumisen päättely: kaikki 4 syytä, puuttuvat tiedot, useampi syy ja Päivitä ilman suljettuja PR:iä',
        aja: async (koodi) => {
            const tilaVastaus = {
                kone: true,
                pohja: 'pohja-uusi',
                haarat: { 'koe-paketti-v5': 'haara-uusi' },
                avoimet: [
                    { nro: 101, otsikko: 'PR 101', tekija: 'd', luonnos: false, kommitti: 'c101-sama' },
                    { nro: 102, otsikko: 'PR 102', tekija: 'd', luonnos: false, kommitti: 'c102-uusi' },
                ],
                tyo: null,
                jonossa: [],
                huomiot: []
            };
            const versiotVastaus = [
                {
                    id: 'ajantasainen',
                    nimi: 'Ajantasainen',
                    pohja: 'pohja-uusi',
                    prt: [{ nro: 101, otsikko: 'PR 101', kommitti: 'c101-sama' }]
                },
                {
                    id: 'puuttuva-tieto',
                    nimi: 'Puuttuva tieto',
                    prt: [{ nro: 101, otsikko: 'PR 101' }]
                },
                {
                    id: 'moni-syy',
                    nimi: 'Moni syy',
                    pohja: 'pohja-vanha',
                    prt: [
                        { nro: 102, otsikko: 'PR 102', kommitti: 'c102-vanha' },
                        { nro: 103, otsikko: 'PR 103', kommitti: 'c103-vanha' }
                    ]
                },
                {
                    id: 'vain-suljetut',
                    nimi: 'Vain suljetut',
                    pohja: 'pohja-uusi',
                    prt: [{ nro: 104, otsikko: 'PR 104', kommitti: 'c104-vanha' }]
                },
                {
                    id: 'mobiilipaketti',
                    nimi: 'Mobiilipaketti',
                    haara: 'koe-paketti-v5',
                    kommitti: 'haara-vanha'
                }
            ];
            const rakennaKutsut = [];
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url, init) => {
                    if (url.endsWith('/versiot.json')) {
                        return { ok: true, status: 200, async json() { return versiotVastaus; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        return { ok: true, status: 200, async json() { return tilaVastaus; } };
                    }
                    if (url.endsWith('/api/rakenna')) {
                        rakennaKutsut.push(JSON.parse(init.body));
                        return { ok: true, status: 200, async json() { return { id: 'tyo-paiv-' + rakennaKutsut.length }; } };
                    }
                    return { ok: false, status: 404 };
                }
            });
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const kortit = host.shadowRoot.querySelectorAll('.kortti');
            assert.strictEqual(kortit.length, 5);

            // Ajantasainen: ei Vanhentunut-merkkiä
            assert.strictEqual(kortit[0].querySelector('.vanhentunut-merkki'), null, 'ajantasainen ei saa olla vanhentunut');
            assert.strictEqual(kortit[0].querySelector('.kortti-paivita-nappi'), null, 'ajantasaisessa ei saa olla Päivitä-nappia');

            // Puuttuva tieto: ei väitetä vanhentuneeksi
            assert.strictEqual(kortit[1].querySelector('.vanhentunut-merkki'), null, 'puuttuva kommitti/pohja ei saa olla vanhentunut');

            // Moni syy: kaikki 3 syytä näkyvissä + Päivitä lähettää vain avoimen PR 102
            assert.ok(kortit[2].querySelector('.vanhentunut-merkki'), 'moni-syy pitää olla vanhentunut');
            const moniTeksti = keraaTeksti(kortit[2]);
            assert.ok(moniTeksti.includes('Peliin on tullut uusi versio'), 'pohja-syy puuttuu');
            assert.ok(moniTeksti.includes('PR 102 on muuttunut'), 'PR muuttunut -syy puuttuu');
            assert.ok(moniTeksti.includes('PR 103 on suljettu tai jo pelissä'), 'PR suljettu -syy puuttuu');
            const paivitaNappi = kortit[2].querySelector('.kortti-paivita-nappi');
            assert.ok(paivitaNappi, 'Päivitä-nappi puuttuu moni-syy kortista');
            assert.strictEqual(paivitaNappi.textContent, 'Päivitä');
            paivitaNappi.dispatchEvent({ type: 'click', target: paivitaNappi });
            await flush();
            assert.deepStrictEqual(rakennaKutsut[0], { prt: [102] }, 'Päivitä pitää jättää suljetut PR:t pois');

            // Vain suljetut: vanhentunut, mutta EI Päivitä-nappia
            const kortitLoppu = host.shadowRoot.querySelectorAll('.kortti');
            assert.ok(kortitLoppu[3].querySelector('.vanhentunut-merkki'), 'vain-suljetut pitää olla vanhentunut');
            assert.ok(keraaTeksti(kortitLoppu[3]).includes('PR 104 on suljettu tai jo pelissä'));
            assert.strictEqual(kortitLoppu[3].querySelector('.kortti-paivita-nappi'), null, 'Päivitä-nappia ei saa olla kun 0 avointa PR:ää');

            // Käsin koottu versio (haara): "Paketti on muuttunut" + Päivitä lähettää { versio: 'mobiilipaketti' }
            assert.ok(kortitLoppu[4].querySelector('.vanhentunut-merkki'), 'mobiilipaketti pitää olla vanhentunut');
            assert.ok(keraaTeksti(kortitLoppu[4]).includes('Paketti on muuttunut'), 'haaran muutos-syy puuttuu');
            const haaraPaivita = kortitLoppu[4].querySelector('.kortti-paivita-nappi');
            assert.ok(haaraPaivita, 'mobiilipaketilla pitää olla Päivitä-nappi');
            pura();
        }
    },
    {
        nimi: 'V3 kortin Poista-nappi: kortin sisäinen vahvistus, ei window.confirm, Peruuta ja Poista',
        aja: async (koodi) => {
            const poistoKutsut = [];
            const versiotVastaus = [
                { id: 'pr-201', nimi: 'PR 201', prt: [{ nro: 201, otsikko: 'A' }] }
            ];
            const env = luoYmparisto({
                userId: 282,
                floorObjects: [luoAvainKaluste('prtesti:ok-avain')],
                fetchHandler: async (url, init) => {
                    if (url.endsWith('/versiot.json')) {
                        return { ok: true, status: 200, async json() { return versiotVastaus; } };
                    }
                    if (url.endsWith('/api/tila')) {
                        return { ok: true, status: 200, async json() { return { kone: true, avoimet: [], pohja: '', haarat: {}, tyo: null, jonossa: [], huomiot: [] }; } };
                    }
                    if (url.endsWith('/api/versio/poista')) {
                        poistoKutsut.push(JSON.parse(init.body));
                        return { ok: true, status: 200, async json() { return { ok: true, id: 'pr-201' }; } };
                    }
                    return { ok: false, status: 404 };
                }
            });
            env.window.confirm = () => { throw new Error('window.confirm kielletty'); };
            const pura = env.aja(koodi);
            await flush();
            const host = env.document.getElementById('kupla-pr-testi-root');
            const poistaNappi = host.shadowRoot.querySelector('.kortti-poista-nappi');
            assert.ok(poistaNappi, 'Poista-nappi puuttuu kortista');
            poistaNappi.dispatchEvent({ type: 'click', target: poistaNappi });
            await flush();

            const varmistus = host.shadowRoot.querySelector('.versio-poisto-varmistus');
            assert.ok(varmistus, 'kortin sisäinen varmistus puuttuu');
            assert.ok(keraaTeksti(varmistus).includes('Poistetaanko build? Sen voi rakentaa uudelleen.'), 'varmistusteksti puuttuu');

            const vahvista = varmistus.querySelector('.versio-poisto-vahvista');
            assert.ok(vahvista, 'vahvistusnappi puuttuu');
            vahvista.dispatchEvent({ type: 'click', target: vahvista });
            await flush();

            assert.deepStrictEqual(poistoKutsut, [{ id: 'pr-201' }]);
            assert.strictEqual(host.shadowRoot.querySelectorAll('.kortti').length, 0, 'poistetun kortin pitää kadota listasta');
            pura();
        }
    },
    {
        nimi: 'Testiversio ei löydä live-versiota: index.html ja manifest.json vastaavat 404, muu liikenne menee läpi',
        aja: async (koodi) => {
            const alku = koodi.indexOf('const LIVE_TARKISTUS');
            const loppu = koodi.indexOf('const korvaaPohja');
            assert.ok(alku > 0 && loppu > alku);
            const esta = new Function(koodi.slice(alku, loppu) + '; return estaLiveVaihto;')();
            const menneet = [];
            const cw = { Response: class { constructor(b, o) { this.status = o.status; this.ok = o.status < 400; } }, fetch: async (u) => { menneet.push(String(u)); return { ok: true, status: 200 }; } };
            esta(cw);
            for (const u of ['https://kupla.cc/index.html?_=1798781748032', 'https://kupla.cc/manifest.json?t=1798781748032']) {
                assert.strictEqual((await cw.fetch(u, {})).status, 404);
            }
            for (const u of ['https://kupla.cc/api/user', 'https://49-12-45-218.sslip.io/pr/x/v/manifest.json?t=1', new URL('https://kupla.cc/gamedata/manifest.json')]) {
                assert.strictEqual((await cw.fetch(u)).status, 200);
            }
            assert.strictEqual(menneet.length, 3);
            assert.ok(/doc\.open\(\);\s+estaLiveVaihto\(cw\);/.test(koodi));
        }
    }
];

const MUTAATIOT = [
    {
        testiIndeksi: 0,
        kuvaus: 'sallittu-tarkistus ohitettu',
        muuta: (k) => k.replace('if (!SALLITUT.has(userId)) {', 'if (false && !SALLITUT.has(userId)) {')
    },
    {
        testiIndeksi: 1,
        kuvaus: '404-tarkistus poistettu',
        muuta: (k) => k.replace('    if (!res.ok) {\n        kasittele404Avain(res);\n        naytaListaVirhe(versioOsa);', '    if (false) {\n        naytaListaVirhe(versioOsa);')
    },
    {
        testiIndeksi: 2,
        kuvaus: '{{POHJA}}-korvaus poistettu',
        muuta: (k) => k.replace("out = out.replace(/\\{\\{POHJA\\}\\}/g, pohja);", '// poistettu')
    },
    {
        testiIndeksi: 3,
        kuvaus: 'kehystunnistus poistettu',
        muuta: (k) => k.replace('if (onkoKehyksessa()) {', 'if (false && onkoKehyksessa()) {')
    },
    {
        testiIndeksi: 4,
        kuvaus: 'kuuntelijoiden poisto purettu',
        muuta: (k) => k.replace('while (siivoukset.length) {', 'while (false && siivoukset.length) {')
    },
    {
        testiIndeksi: 5,
        kuvaus: 'latausvirheruutu poistettu',
        muuta: (k) => k.replace('naytaVirheRuutu(', '(() => {})(')
    },
    {
        testiIndeksi: 5,
        kuvaus: 'raaka virheviesti (joka voi sisältää avaimen) näytetään käyttäjälle',
        muuta: (k) => k.replace('} catch {\n        const syy = httpVirhe ?', '} catch (err) {\n        const syy = (err && err.message) ? err.message : httpVirhe ?')
    },
    {
        testiIndeksi: 6,
        kuvaus: 'avattu-suoja poistettu purkufunktiosta',
        muuta: (k) => k.replace('if (purettu || avattu || (pysyva && !pakota)) return;', 'if (purettu || (pysyva && !pakota)) return;')
    },
    {
        testiIndeksi: 6,
        kuvaus: 'moottorin pysäytys poistettu avauksesta',
        muuta: (k) => k.replace('window.huoneskriptit.pysayta();', '// poistettu')
    },
    {
        testiIndeksi: 7,
        kuvaus: 'käyttäjä 426 poistettu sallituista',
        muuta: (k) => k.replace('const SALLITUT = new Set([1, 245, 282, 426]);', 'const SALLITUT = new Set([1, 245, 282]);')
    },
    {
        testiIndeksi: 8,
        kuvaus: 'Mitä testataan -lista muutettu numeroimattomaksi',
        muuta: (k) => k.replace(
            "        if (vTestattava.length) {\n            const ol = tee('ol', 'testattava');",
            "        if (vTestattava.length) {\n            const ol = tee('ul', 'testattava');"
        )
    },
    {
        testiIndeksi: 8,
        kuvaus: 'koko kortti avaa version klikkauksesta',
        muuta: (k) => k.replace(
            "const kortti = tee('div', 'kortti');",
            "const kortti = tee('div', 'kortti'); kuuntele(kortti, 'click', () => { void avaaVersio(avain, v); });"
        )
    },
    {
        testiIndeksi: 9,
        kuvaus: 'vanhan localStorage-avaimen poisto poistettu',
        muuta: (k) => k.replace('if (!sailytaAvain) {\n    lsDel(AVAIN_LS);\n}', '// poistettu')
    },
    {
        testiIndeksi: 10,
        kuvaus: 'huonetapahtumakoukku poistettu',
        muuta: (k) => k.replace('kytkeHuoneTapahtumat(tarkistaAvain);', '// poistettu')
    },
    {
        testiIndeksi: 11,
        kuvaus: 'paneeli avautuu itsestään myös ilman avainta',
        muuta: (k) => k.replace('if (etsiAvainHuoneesta(sailytaAvain)) {', 'if (true || etsiAvainHuoneesta(sailytaAvain)) {')
    },
    {
        testiIndeksi: 13,
        kuvaus: 'luonnos-merkintä poistettu PR-riviltä',
        muuta: (k) => k.replace("valintaAlue.appendChild(tee('span', 'pr-luonnos', 'luonnos'));", '// poistettu')
    },
    {
        testiIndeksi: 13,
        kuvaus: 'rakenna-nappi ei ole pois käytöstä 0 valinnalla',
        muuta: (k) => k.replace('rakennaNappi.disabled = !konePaalla || lkm === 0 || rakennaLahetetaan || onkoOmaTyoKesken();', 'rakennaNappi.disabled = !konePaalla;')
    },
    {
        testiIndeksi: 14,
        kuvaus: 'uutta valmistunutta versiota ei nosteta ylimmäksi',
        muuta: (k) => k.replace('if (!korostettuVersioId) return lista;', 'return lista;')
    },
    {
        testiIndeksi: 14,
        kuvaus: 'kesto-ohje poistettu rakennusnäkymästä',
        muuta: (k) => k.replace("'Rakentaminen kestää noin neljä minuuttia. Voit sulkea valikon.'", "''")
    },
    {
        testiIndeksi: 15,
        kuvaus: 'valinnat tyhjennetään ristiriidassa',
        muuta: (k) => k.replace("if (vaihe === 'ristiriita') {", "if (vaihe === 'ristiriita') { valitutPrt.clear();")
    },
    {
        testiIndeksi: 16,
        kuvaus: 'Yritä uudelleen -nappi poistettu virhenäkymästä',
        muuta: (k) => k.replace("const yrita = tee('button', 'sivunappi', 'Yritä uudelleen');\n        yrita.type = 'button';\n        kuuntele(yrita, 'click', () => {\n            if (!valitutPrt.size && Array.isArray(tyo.prt)) {\n                for (const n of tyo.prt) {\n                    if (Number.isFinite(Number(n))) valitutPrt.add(Number(n));\n                }\n            }\n            omaTyoId = null;\n            omaTyo = null;\n            void rakennaValituista(avain);\n        });\n        osio.appendChild(yrita);", '// poistettu')
    },
    {
        testiIndeksi: 17,
        kuvaus: 'kone-pois-tarkistus ohitettu',
        muuta: (k) => k.replace('const konePaalla = tilaData.kone !== false;', 'const konePaalla = true;')
    },
    {
        testiIndeksi: 18,
        kuvaus: 'PR-listan virheteksti poistettu kun api/tila ei vastaa',
        muuta: (k) => k.replace("'PR-lista ei aukea juuri nyt.'", "''")
    },
    {
        testiIndeksi: 19,
        kuvaus: 'Valmis-merkintä poistettu PR-napista',
        muuta: (k) => k.replace(
            "    if (valmisIlmoitus) {\n        avausNappi.appendChild(tee('span', 'pr-valmis-merkki', 'Valmis'));\n    }",
            "    // poistettu"
        )
    },
    {
        testiIndeksi: 19,
        kuvaus: 'kyselyväli muutettu 1 s:ksi 5 s:n sijaan',
        muuta: (k) => k.replace('const TILA_VALI_MS = 5000;', 'const TILA_VALI_MS = 1000;')
    },
    {
        testiIndeksi: 19,
        kuvaus: 'ajastimia ei lopeteta paneelin sulkeutuessa',
        muuta: (k) => k.replace('if (!onkoOmaTyoKesken()) {\n        lopetaTilaKysely();\n    }', '// poistettu')
    },
    {
        testiIndeksi: 20,
        kuvaus: 'innerHTML lisätty koodiin',
        muuta: (k) => k.replace("osio.appendChild(tee('h3', 'rakenna-otsikko', 'Tee oma testiversio'));", "osio.innerHTML = '<h3>Tee oma testiversio</h3>';")
    },
    {
        testiIndeksi: 21,
        kuvaus: 'paha GitHub-linkki hyväksytään',
        muuta: (k) => k.replace(
            "const onkoSallittuPrLinkki = (url) => typeof url === 'string' && url.startsWith(PR_LINKKI_ETULIITE);",
            "const onkoSallittuPrLinkki = (url) => typeof url === 'string' && url.length > 0;"
        )
    },
    {
        testiIndeksi: 21,
        kuvaus: 'valinta vaihtuu PR-tietoja avatessa',
        muuta: (k) => k.replace(
            "                if (avatutPrTiedot.has(tiedotAvain)) avatutPrTiedot.delete(tiedotAvain);\n                else avatutPrTiedot.add(tiedotAvain);\n                piirraAktiivisetNakyma(false);",
            "                valitutPrt.add(nro);\n                if (avatutPrTiedot.has(tiedotAvain)) avatutPrTiedot.delete(tiedotAvain);\n                else avatutPrTiedot.add(tiedotAvain);\n                piirraAktiivisetNakyma(false);"
        )
    },
    {
        testiIndeksi: 22,
        kuvaus: 'PR-huomio ei näy buildissa jossa PR on',
        muuta: (k) => k.replace(
            "        for (const h of haeHuomiotKohteelle(prKohde, 'huomio', onOverlay)) {\n            prHuomioRivit.push({ h, etuliite: 'PR ' + nro });\n        }",
            "        // poistettu"
        )
    },
    {
        testiIndeksi: 23,
        kuvaus: 'selaimen confirm() lisätty poiston vahvistukseen',
        muuta: (k) => k.replace("poistoVahvistusId = h.id;", "if (!confirm('Poista?')) return; poistoVahvistusId = h.id;")
    },
    {
        testiIndeksi: 23,
        kuvaus: 'stopPropagation poistettu huomion tekstikentästä',
        muuta: (k) => k.replace("if (e && typeof e.stopPropagation === 'function') e.stopPropagation();", "// poistettu")
    },
    {
        testiIndeksi: 23,
        kuvaus: 'huomion tallennusvirhe tyhjentää tekstikentän',
        muuta: (k) => k.replace(
            "        tila.virhe = (data && typeof data.virhe === 'string' && data.virhe.trim())",
            "        tila.teksti = '';\n        tila.virhe = (data && typeof data.virhe === 'string' && data.virhe.trim())"
        )
    },
    {
        testiIndeksi: 23,
        kuvaus: 'huomion tekstikentän font-size alle 16px',
        muuta: (k) => k.replace("    font-size: 16px;\n    line-height: 1.4;", "    font-size: 14px;\n    line-height: 1.4;")
    },
    {
        testiIndeksi: 24,
        kuvaus: 'data-muutumattomuustarkistus ohitettu (piirtää aina uudelleen)',
        muuta: (k) => k.replace(
            "const dataMuuttui = !tilaHaettu || tilaVirhe || uusiTilaAvain !== viimeisinTilaAvain;",
            "const dataMuuttui = true;"
        )
    },
    {
        testiIndeksi: 24,
        kuvaus: 'piirto tuhoaa kirjoitettavan tekstin kasitteleTila-polussa',
        muuta: (k) => k.replace(
            "    if (paneeliTausta && dataMuuttui) {",
            "    if (paneeliTausta && dataMuuttui) { huomioLomakkeet.clear();"
        )
    },
    {
        testiIndeksi: 25,
        kuvaus: 'Tiedot-nappi poistettu tunnisteesta',
        muuta: (k) => k.replace("napit.appendChild(tiedotNappi);", "// poistettu")
    },
    {
        testiIndeksi: 25,
        kuvaus: 'tieto-paneeli lataa iframen uudelleen',
        muuta: (k) => k.replace(
            "    const tausta = tee('div', 'tausta tieto-tausta');",
            "    if (aktiivinenKehys) aktiivinenKehys.remove();\n    const tausta = tee('div', 'tausta tieto-tausta');"
        )
    },
    {
        testiIndeksi: 26,
        kuvaus: 'valikko auki oletuksena tunnisteessa',
        muuta: (k) => k.replace("    valikko.hidden = true;", "    valikko.hidden = false;")
    },
    {
        testiIndeksi: 26,
        kuvaus: 'vanha tallennusavain tunnistePaikka käytössä',
        muuta: (k) => k.replace("const PR_NAPPI_PAIKKA_LS = 'kuplaPrTesti.prNappiPaikka';", "const PR_NAPPI_PAIKKA_LS = 'kuplaPrTesti.tunnistePaikka';")
    },
    {
        testiIndeksi: 26,
        kuvaus: 'aria-expanded ei päivity PR-napissa',
        muuta: (k) => k.replace("prNappi.setAttribute('aria-expanded', auki ? 'true' : 'false');", "// poistettu")
    },
    {
        testiIndeksi: 26,
        kuvaus: 'ulkoklikki ei sulje minivalikkoa',
        muuta: (k) => k.replace("kuuntele(document, 'pointerdown', (e) => {", "if (false) kuuntele(document, 'pointerdown', (e) => {")
    },
    {
        testiIndeksi: 27,
        kuvaus: 'V3 pohja-vanhentumisen ehto poistettu',
        muuta: (k) => k.replace("syyt.push('Peliin on tullut uusi versio');", "// poistettu")
    },
    {
        testiIndeksi: 27,
        kuvaus: 'V3 PR muuttunut -ehto poistettu',
        muuta: (k) => k.replace("syyt.push('PR ' + nro + ' on muuttunut');", "// poistettu")
    },
    {
        testiIndeksi: 27,
        kuvaus: 'V3 PR suljettu -ehto poistettu',
        muuta: (k) => k.replace("syyt.push('PR ' + nro + ' on suljettu tai jo pelissä');", "// poistettu")
    },
    {
        testiIndeksi: 27,
        kuvaus: 'V3 haara muuttunut -ehto poistettu',
        muuta: (k) => k.replace("syyt.push('Paketti on muuttunut');", "// poistettu")
    },
    {
        testiIndeksi: 27,
        kuvaus: 'V3 Päivitä-nappi näytetään vaikka 0 avointa PR:ää',
        muuta: (k) => k.replace("if (avoimetPrt.length > 0) {", "if (true) {")
    },
    {
        testiIndeksi: 28,
        kuvaus: 'V3 kortin Poista-nappi käyttää window.confirm',
        muuta: (k) => k.replace("versioPoistoVahvistusId = versioId;", "if (!window.confirm('Poista?')) return; versioPoistoVahvistusId = versioId;")
    },
    {
        testiIndeksi: 29,
        kuvaus: 'Live-version tarkistus päästetään läpi kehyksessä',
        muuta: (k) => k.replace("if (LIVE_TARKISTUS.test(osoite))", "if (false)")
    }
];

(async () => {
    let virheita = 0;
    console.log('--- Normaalitestit ---');
    for (const t of TESTIT) {
        try {
            await t.aja(SKRIPTI_KOODI);
            console.log('PASS ' + t.nimi);
        } catch (err) {
            virheita += 1;
            console.log('FAIL ' + t.nimi + ' -> ' + (err && err.message ? err.message : err));
        }
    }

    console.log('--- Mutaatiotestit (jokaisen pitää kaatua) ---');
    for (const m of MUTAATIOT) {
        const mutatoitu = m.muuta(SKRIPTI_KOODI);
        if (mutatoitu === SKRIPTI_KOODI) {
            virheita += 1;
            console.log('FAIL mutaatio ei osunut: ' + m.kuvaus);
            continue;
        }
        const t = TESTIT[m.testiIndeksi];
        let kaatui = false;
        try {
            await t.aja(mutatoitu);
        } catch {
            kaatui = true;
        }
        if (kaatui) {
            console.log('PASS mutaatio kaatoi testin: ' + m.kuvaus);
        } else {
            virheita += 1;
            console.log('FAIL mutaatio EI kaatanut testiä: ' + m.kuvaus);
        }
    }

    // Tarkistus: ei em-viivaa (U+2014) huoneet/pr-testihuone.js:ssä.
    const emOsumat = SKRIPTI_KOODI.match(/\u2014/g);
    if (emOsumat) {
        virheita += 1;
        console.log('FAIL em-viiva löytyi skriptistä');
    } else {
        console.log('PASS ei em-viivaa skriptissä');
    }

    process.exit(virheita === 0 ? 0 : 1);
})();
