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
        placeholder: '',
        title: '',
        src: '',
        textContent: '',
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
                p = p.parentNode;
            }
            return false;
        },
        setAttribute(k, v) {
            this.attrs[k] = String(v);
            if (k === 'id') this.id = String(v);
        },
        getAttribute(k) {
            return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
        },
        attachShadow() {
            const sr = luoMokkisolmu('#shadow-root', doc);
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
            const copy = this.listeners.slice();
            const evType = ev && ev.type ? ev.type : '';
            for (const l of copy) {
                if (!evType || l.type === evType) {
                    l.fn.call(this, ev || { type: '', target: this, preventDefault() {} });
                }
            }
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

    const doc = {
        _allListeners: [],
        documentElement: null,
        body: null,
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
    windowObj.parent = opt.inIframe ? { __kuplaPrTestiPiilotaTunniste() {} } : windowObj;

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
        clearTimeout,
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
        stats: () => ({
            reloadKutsut,
            disposeKutsut,
            connDisposeKutsut,
            rootUnmountKutsut,
            hsPysaytaKutsut,
            tapahtumaJarjestys: tapahtumaJarjestys.slice(),
            radioTuneKutsut,
            listenerCount: doc._allListeners.length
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
                userId: 282,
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
            assert.strictEqual(env.fetchHaut.length, 1, 'versiot.json pitää hakea kerran');
            assert.ok(env.fetchHaut[0].url.includes('/pr/' + salaisuus + '/versiot.json'), 'oikea avain pitää hakea huoneesta');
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
            assert.ok(nappi, 'pieni PR-testi-nappi puuttuu');
            assert.strictEqual(nappi.textContent, 'PR-testi', 'napin teksti pitää olla PR-testi');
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
        muuta: (k) => k.replace('    if (!res.ok) {\n        naytaListaVirhe(sisalto);', '    if (false) {\n        naytaListaVirhe(sisalto);')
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
        muuta: (k) => k.replace('if (purettu || avattu) return;', 'if (purettu) return;')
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
        muuta: (k) => k.replace("const ol = tee('ol', 'testattava');", "const ol = tee('ul', 'testattava');")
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
        muuta: (k) => k.replace('lsDel(AVAIN_LS);', '// poistettu')
    },
    {
        testiIndeksi: 10,
        kuvaus: 'huonetapahtumakoukku poistettu',
        muuta: (k) => k.replace('kytkeHuoneTapahtumat(tarkistaAvain);', '// poistettu')
    },
    {
        testiIndeksi: 11,
        kuvaus: 'paneeli avautuu itsestään myös ilman avainta',
        muuta: (k) => k.replace('if (etsiAvainHuoneesta()) {', 'if (true || etsiAvainHuoneesta()) {')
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
