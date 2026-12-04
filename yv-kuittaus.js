// @version      0.2.2
(() => {
  'use strict';
  const VERSIO = '0.2.2';
  const ASENNUS = { relayHuone: "k3d67d373b305aef12799", salaisuus: "0990d2d0fce752febc8ce40a7ca1c501" };
  const PAKETTI_SAAPUVA_YV = 1587;
  const PAKETTI_LAHETA_YV = 3567;
  const MAX_VIESTI_PITUUS = 255;
  const PALVELIN_MIN_VALI_MS = 100;
  const SPEC_MIN_VALI_MS = 150;
  const OLETUS_VALI_MS = 200;
  const RELAY_POHJA = 'wss://49-12-45-218.sslip.io/r/';
  const OLETUS = {
    dryRun: true,
    omaUserId: 130,
    lahettajaUserId: 282,
    lahettajaNimi: 'kp',
    valiMs: OLETUS_VALI_MS,
    rivit: [
      'hyvä kun huomaan nää',
      'viestit tälleee hyvissä ajoin',
      ':DDDDDDDD',
    ],
    lueAjonaikaisesti: false,
    huone: null,
    salaisuus: null,
    saapuvaPakettiId: PAKETTI_SAAPUVA_YV,
    lahetaPakettiId: PAKETTI_LAHETA_YV,
  };
  let pysaytetty = false;
  let koukkuYhteys = null;
  let koukkuAlkup = null;
  let koukkuOma = null;
  let relayWs = null;
  let aktiivinenAbort = null;
  let lukittuAjoId = null;
  let aktiivinenSalaisuus = null;
  let vastaanotettuLaskuri = 0;
  let katkeamisIlmoitettu = false;
  let poistaElinkaariKuuntelijat = null;
  const tila = {
    versio: VERSIO,
    dryRun: OLETUS.dryRun,
    vaimennusPaalla: false,
    nieltyMaara: 0,
    lahetetty: 0,
    relayTila: 'kiinni',
    loki: [],
  };
  const logi = (...a) => {
    const rivi = a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
    tila.loki.push({ aika: new Date().toISOString().slice(11, 19), viesti: rivi });
    if (typeof console !== 'undefined' && console.log) console.log('[yv-kuittaus]', ...a);
  };
  const odota = (ms) => new Promise((resolve, reject) => {
    if (pysaytetty) return reject(new Error('pysäytetty'));
    const t = setTimeout(resolve, ms);
    const prevAbort = aktiivinenAbort;
    aktiivinenAbort = () => { clearTimeout(t); reject(new Error('pysäytetty')); if (prevAbort) prevAbort(); };
  });
  const dvh = (o, k) => {
    const d = o && Object.getOwnPropertyDescriptor(o, k);
    return d && !d.get ? d.value : undefined;
  };
  const omaId = () => {
    if (typeof window === 'undefined') return 0;
    const re = window.NitroDevTools && window.NitroDevTools.roomEngine;
    const u = dvh(dvh(re, '_sessionDataManager'), '_userId');
    return u > 0 ? u : 0;
  };
  const etsiYhteys = () => {
    if (typeof window === 'undefined') return null;
    const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
    if (!e) return null;
    const nahty = new Set();
    let c = null;
    const etsi = (o, d) => {
      if (!o || c || d > 4 || typeof o !== 'object' || nahty.has(o)) return;
      nahty.add(o);
      if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
      for (const k of Object.getOwnPropertyNames(o)) {
        const de = Object.getOwnPropertyDescriptor(o, k);
        if (de && !de.get && de.value && typeof de.value === 'object') etsi(de.value, d + 1);
      }
    };
    etsi(dvh(e, '_roomSessionManager'), 0);
    return c;
  };
  const etsiComposer = (conn, headerId) => {
    const msgs = dvh(conn, '_messages');
    const map = dvh(msgs, '_messageIdByComposer');
    if (!map || typeof map[Symbol.iterator] !== 'function') return null;
    for (const [ctor, id] of map) {
      if (id === headerId) return ctor;
    }
    return null;
  };
  const onVaimennettavaYv = (viesti, conn, lahettajaUserId, saapuvaPakettiId) => {
    if (!viesti) return false;
    const p = viesti.parser || (typeof viesti.getParser === 'function' ? viesti.getParser() : null);
    if (!p || p.senderId !== lahettajaUserId) return false;
    if (typeof p.messageText !== 'string' || typeof p.secondsSinceSent !== 'number') return false;
    try {
      const msgs = dvh(conn, '_messages');
      const byId = dvh(msgs, '_messageInstancesById');
      const lista1587 = byId && byId.get && byId.get(saapuvaPakettiId);
      if (lista1587 && lista1587.length) {
        const osuma = lista1587.some(inst => inst === viesti || (inst && inst.constructor === viesti.constructor));
        if (!osuma) return false;
      }
    } catch (e) {}
    return true;
  };
  const kytkeKoukku = (asetukset = {}) => {
    const cfg = Object.assign({}, OLETUS, asetukset);
    const conn = etsiYhteys();
    if (!conn || typeof conn.handleMessages !== 'function') return false;
    if (koukkuYhteys === conn && conn.handleMessages === koukkuOma) return true;
    const alkup = conn.handleMessages;
    const nahtyIdt = new Set();
    const oma = function (...viestit) {
      if (!pysaytetty && tila.vaimennusPaalla) {
        try {
          const suodatetut = [];
          const pakettiOsumat = new Map();
          let uusiaPaketteja = 0;
          for (const v of viestit) {
            if (onVaimennettavaYv(v, conn, cfg.lahettajaUserId, cfg.saapuvaPakettiId)) {
              const p = v.parser || (typeof v.getParser === 'function' ? v.getParser() : null);
              const vid = p && (p.messageId != null ? p.messageId : (p.id != null ? p.id : v.id));
              if (vid != null) {
                const avainId = String(vid);
                if (!nahtyIdt.has(avainId)) {
                  nahtyIdt.add(avainId);
                  uusiaPaketteja += 1;
                }
              } else if (p) {
                const avain = p.senderId + '|' + p.messageText + '|' + p.secondsSinceSent + '|' + (p.extraData || '');
                pakettiOsumat.set(avain, (pakettiOsumat.get(avain) || 0) + 1);
              } else {
                uusiaPaketteja += 1;
              }
            } else {
              suodatetut.push(v);
            }
          }
          if (pakettiOsumat.size > 0) {
            let instansseja = 0;
            try {
              const msgs = dvh(conn, '_messages');
              const byId = dvh(msgs, '_messageInstancesById');
              const lista = byId && byId.get && byId.get(cfg.saapuvaPakettiId);
              if (lista && lista.length > 0) instansseja = lista.length;
            } catch (e) {}
            for (const osumia of pakettiOsumat.values()) {
              uusiaPaketteja += instansseja > 0 ? Math.ceil(osumia / instansseja) : 1;
            }
          }
          for (let i = 0; i < uusiaPaketteja; i++) {
            vastaanotettuLaskuri += 1;
            if (relayWs && relayWs.readyState === 1 && lukittuAjoId && aktiivinenSalaisuus) {
              try {
                relayWs.send(JSON.stringify({
                  tyyppi: 'sain',
                  ajoId: lukittuAjoId,
                  salaisuus: aktiivinenSalaisuus,
                  nro: vastaanotettuLaskuri,
                }));
              } catch (e) {}
            }
            tila.nieltyMaara += 1;
          }
          viestit = suodatetut;
          if (!viestit.length) return;
        } catch (e) {}
      }
      return alkup.apply(this, viestit);
    };
    conn.handleMessages = oma;
    koukkuYhteys = conn;
    koukkuAlkup = alkup;
    koukkuOma = oma;
    return true;
  };
  const muodostaRelayUrl = (huone) => {
    const h = typeof huone === 'string' ? huone.trim() : '';
    return h ? RELAY_POHJA + encodeURIComponent(h) : null;
  };
  const ilmoitaVaimennusKatkesi = (syy) => {
    if (katkeamisIlmoitettu) return;
    if (!relayWs || relayWs.readyState !== 1 || !lukittuAjoId || !aktiivinenSalaisuus) return;
    katkeamisIlmoitettu = true;
    try {
      relayWs.send(JSON.stringify({
        tyyppi: 'vaimennus-katkesi',
        ajoId: lukittuAjoId,
        salaisuus: aktiivinenSalaisuus,
        syy: syy || 'tuntematon',
      }));
    } catch (e) {}
  };
  const puraElinkaariKuuntelijat = () => {
    if (poistaElinkaariKuuntelijat) {
      try { poistaElinkaariKuuntelijat(); } catch (e) {}
      poistaElinkaariKuuntelijat = null;
    }
  };
  const kytkeElinkaariKuuntelijat = (cfg = OLETUS) => {
    puraElinkaariKuuntelijat();
    const lahetaRelay = (obj) => {
      if (!relayWs || relayWs.readyState !== 1 || !lukittuAjoId || !aktiivinenSalaisuus) return;
      try {
        relayWs.send(JSON.stringify(Object.assign({}, obj, {
          ajoId: lukittuAjoId,
          salaisuus: aktiivinenSalaisuus,
        })));
      } catch (e) {}
    };
    const onVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden && tila.vaimennusPaalla) {
        logi('Välilehti piilossa — lähetetään vaimennus-tauko (koukku pidetään kiinni).');
        lahetaRelay({ tyyppi: 'vaimennus-tauko', syy: 'hidden' });
      } else if (!document.hidden && lukittuAjoId) {
        const nykyYhteys = etsiYhteys();
        const koukkuKiinni = Boolean(koukkuYhteys && nykyYhteys === koukkuYhteys && koukkuYhteys.handleMessages === koukkuOma);
        let koukkuKunnossa = koukkuKiinni;
        let uudelleenKiinnitetty = false;
        if (!koukkuKiinni) {
          const ok = kytkeKoukku(cfg);
          koukkuKunnossa = Boolean(ok);
          uudelleenKiinnitetty = Boolean(ok);
        }
        lahetaRelay({ tyyppi: 'vaimennus-jatka', koukkuKunnossa, uudelleenKiinnitetty });
        if (koukkuKunnossa) {
          logi('Välilehti esillä — lähetetty vaimennus-jatka' + (uudelleenKiinnitetty ? ' (koukku uudelleenkiinnitetty)' : '') + '.');
        } else {
          logi('Välilehti esillä — koukun uudelleenkiinnitys epäonnistui, pysäytetään vaimennus.');
          puraKoukku(false, 'visibilitychange-koukku-katosi');
        }
      }
    };
    const onPageHide = () => {
      if (tila.vaimennusPaalla) {
        puraKoukku(false, 'pagehide');
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', onPageHide);
    }
    poistaElinkaariKuuntelijat = () => {
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', onPageHide);
      }
    };
  };
  const puraKoukku = (odotettu = false, syy = 'puraKoukku') => {
    const oliPaalla = tila.vaimennusPaalla;
    if (!odotettu && oliPaalla && lukittuAjoId) {
      ilmoitaVaimennusKatkesi(syy);
    }
    tila.vaimennusPaalla = false;
    puraElinkaariKuuntelijat();
    if (koukkuYhteys && koukkuYhteys.handleMessages === koukkuOma) {
      koukkuYhteys.handleMessages = koukkuAlkup;
    }
    koukkuYhteys = null;
    koukkuAlkup = null;
    koukkuOma = null;
  };
  const vaimenna = (paalla, asetukset = {}, opt = {}) => {
    const cfg = Object.assign({}, OLETUS, asetukset);
    const dryRun = cfg.dryRun !== false;
    tila.dryRun = dryRun;
    if (dryRun) {
      logi('DRY-RUN: vaimenna(' + Boolean(paalla) + ') — ei koukuteta handleMessagesia (suodattaisi header ' + cfg.saapuvaPakettiId + ' lähettäjältä ' + cfg.lahettajaUserId + ')');
      return { ok: true, dryRun: true, vaimennusPaalla: false };
    }
    if (paalla) {
      const ok = kytkeKoukku(cfg);
      tila.vaimennusPaalla = ok;
      if (ok) {
        katkeamisIlmoitettu = false;
        kytkeElinkaariKuuntelijat(cfg);
      }
      logi(ok ? 'Vaimennus PÄÄLLÄ (niellyt tähän asti: ' + tila.nieltyMaara + ')' : 'Vaimennuskoukku epäonnistui (SocketConnection puuttuu)');
      return { ok, dryRun: false, vaimennusPaalla: tila.vaimennusPaalla };
    }
    puraKoukku(Boolean(opt && opt.odotettu), (opt && opt.syy) || 'vaimenna-pois');
    logi('Vaimennus POIS (nielty yhteensä ' + tila.nieltyMaara + ' viestiä)');
    return { ok: true, dryRun: false, vaimennusPaalla: false, nieltyMaara: tila.nieltyMaara };
  };
  const lueOmatRivitDomista = (maara) => {
    if (typeof document === 'undefined') return [];
    const omat = [...document.querySelectorAll('.km-msgs .km-m.is-own')];
    const rivit = [];
    for (const el of omat) {
      const txtEl = el.querySelector('.km-txt') || el.querySelector('.kmt-vr');
      const t = txtEl ? String(txtEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
      if (t) rivit.push(t);
    }
    return rivit.slice(-maara);
  };
  const rakennaLahetyslista = (asetukset = {}) => {
    const cfg = Object.assign({}, OLETUS, asetukset);
    const virheet = [];
    let rivit = Array.isArray(cfg.rivit) ? cfg.rivit.slice() : OLETUS.rivit.slice();
    if (cfg.lueAjonaikaisesti) {
      const domRivit = lueOmatRivitDomista(rivit.length || 3);
      if (domRivit.length) rivit = domRivit;
    }
    if (typeof cfg.valiMs !== 'number' || !Number.isFinite(cfg.valiMs) || cfg.valiMs < SPEC_MIN_VALI_MS) {
      virheet.push('valiMs (' + JSON.stringify(cfg.valiMs) + ') täytyy olla numero >= ' + SPEC_MIN_VALI_MS + ' ms (palvelimen gate ' + PALVELIN_MIN_VALI_MS + ' ms)');
    }
    if (!rivit.length) virheet.push('rivit-lista on tyhjä');
    const viestit = rivit.map((teksti, idx) => {
      const s = String(teksti || '').trim();
      if (!s) virheet.push('Rivi #' + (idx + 1) + ' on tyhjä');
      if (s.length > MAX_VIESTI_PITUUS) virheet.push('Rivi #' + (idx + 1) + ' ylittää ' + MAX_VIESTI_PITUUS + ' merkkiä (' + s.length + ')');
      return { nro: idx + 1, teksti: s, pituus: s.length };
    });
    return {
      ok: virheet.length === 0,
      virheet,
      kuka: 'Bronxi (' + cfg.omaUserId + ')',
      kenelle: cfg.lahettajaNimi + ' (' + cfg.lahettajaUserId + ')',
      montako: viestit.length,
      valiMs: cfg.valiMs,
      viestit,
    };
  };
  const lahetaRivit = async (asetukset = {}) => {
    const cfg = Object.assign({}, OLETUS, asetukset);
    const dryRun = cfg.dryRun !== false;
    tila.dryRun = dryRun;
    const suunnitelma = rakennaLahetyslista(cfg);
    if (dryRun) {
      logi('=== DRY-RUN (EI LÄHETETÄ YHTÄÄN VIESTIÄ) ===');
      logi('Lähettäjä: ' + suunnitelma.kuka + ' → Vastaanottaja: ' + suunnitelma.kenelle);
      logi('Määrä: ' + suunnitelma.montako + ' | Väli: ' + suunnitelma.valiMs + ' ms');
      if (!suunnitelma.ok) {
        logi('VALIDOINTIVIRHEET:', suunnitelma.virheet);
      } else {
        for (const v of suunnitelma.viestit) {
          logi('[' + v.nro + '/' + suunnitelma.montako + '] (' + v.pituus + ' ch, +' + suunnitelma.valiMs + 'ms) ' + suunnitelma.kuka + ' -> ' + suunnitelma.kenelle + ': ' + v.teksti);
        }
      }
      logi('=== DRY-RUN LOPPU (' + suunnitelma.montako + ' viestiä listattu, 0 lähetetty) ===');
      return Object.assign({ dryRun: true, lahetetty: 0 }, suunnitelma);
    }
    if (!suunnitelma.ok) {
      logi('KESKEYTETTY: validointivirheet:', suunnitelma.virheet);
      return Object.assign({ dryRun: false, lahetetty: 0 }, suunnitelma);
    }
    const id = omaId();
    if (id !== cfg.omaUserId) {
      return { ok: false, dryRun: false, syy: 'väärä käyttäjä: omaId=' + id + ', odotettu ' + cfg.omaUserId };
    }
    const conn = etsiYhteys();
    if (!conn) return { ok: false, dryRun: false, syy: 'SocketConnection puuttuu' };
    const SendCtor = etsiComposer(conn, cfg.lahetaPakettiId);
    if (!SendCtor) return { ok: false, dryRun: false, syy: 'SendMessageComposer (header ' + cfg.lahetaPakettiId + ') puuttuu' };
    tila.lahetetty = 0;
    for (let i = 0; i < suunnitelma.viestit.length; i++) {
      if (pysaytetty) throw new Error('pysäytetty');
      conn.send(new SendCtor(cfg.lahettajaUserId, suunnitelma.viestit[i].teksti));
      tila.lahetetty = i + 1;
      if (i + 1 < suunnitelma.viestit.length) await odota(cfg.valiMs);
    }
    logi('Lähetetty ' + tila.lahetetty + '/' + suunnitelma.montako + ' Bronxin riviä kp:lle.');
    return { ok: true, dryRun: false, lahetetty: tila.lahetetty };
  };
  const lahetaYksiRivi = (teksti, asetukset = {}) => {
    const cfg = Object.assign({}, OLETUS, asetukset);
    const dryRun = cfg.dryRun !== false;
    tila.dryRun = dryRun;
    const s = String(teksti || '').trim();
    if (!s) return { ok: false, dryRun, lahetetty: 0, syy: 'teksti on tyhjä' };
    if (s.length > MAX_VIESTI_PITUUS) {
      return { ok: false, dryRun, lahetetty: 0, syy: 'teksti ylittää ' + MAX_VIESTI_PITUUS + ' merkkiä (' + s.length + ')' };
    }
    if (dryRun) {
      logi('DRY-RUN: lahetaYksiRivi (' + s.length + ' ch) Bronxi -> ' + cfg.lahettajaNimi + ': ' + s);
      return { ok: true, dryRun: true, lahetetty: 0 };
    }
    const id = omaId();
    if (id !== cfg.omaUserId) {
      return { ok: false, dryRun: false, lahetetty: 0, syy: 'väärä käyttäjä: omaId=' + id + ', odotettu ' + cfg.omaUserId };
    }
    const conn = etsiYhteys();
    if (!conn) return { ok: false, dryRun: false, lahetetty: 0, syy: 'SocketConnection puuttuu' };
    const SendCtor = etsiComposer(conn, cfg.lahetaPakettiId);
    if (!SendCtor) return { ok: false, dryRun: false, lahetetty: 0, syy: 'SendMessageComposer (header ' + cfg.lahetaPakettiId + ') puuttuu' };
    conn.send(new SendCtor(cfg.lahettajaUserId, s));
    tila.lahetetty += 1;
    logi('Lähetetty 1 Bronxin rivi kp:lle:', s);
    return { ok: true, dryRun: false, lahetetty: 1 };
  };
  const yhdistaRelay = (asetukset = {}) => {
    const cfg = Object.assign({}, OLETUS, asetukset);
    if (cfg.dryRun !== false) {
      logi('DRY-RUN: yhdistaRelay() ei avaa WebSocketia dryRun:true -tilassa');
      return { ok: true, dryRun: true, relayTila: 'kiinni' };
    }
    const huone = typeof cfg.huone === 'string' ? cfg.huone.trim() : '';
    const salaisuus = typeof cfg.salaisuus === 'string' ? cfg.salaisuus.trim() : '';
    if (!huone || !salaisuus) {
      return { ok: false, dryRun: false, syy: 'huone ja salaisuus annettava live-ajossa' };
    }
    const relayUrl = muodostaRelayUrl(huone);
    const id = omaId();
    if (id !== cfg.omaUserId) {
      return { ok: false, syy: 'väärä käyttäjä: omaId=' + id + ', odotettu ' + cfg.omaUserId };
    }
    if (typeof WebSocket === 'undefined') return { ok: false, syy: 'WebSocket puuttuu' };
    if (relayWs) { try { relayWs.close(); } catch (e) {} relayWs = null; }
    lukittuAjoId = null;
    aktiivinenSalaisuus = salaisuus;
    katkeamisIlmoitettu = false;
    const ws = new WebSocket(relayUrl);
    relayWs = ws;
    tila.relayTila = 'yhdistää';
    const laheta = (obj) => {
      try {
        if (ws.readyState === 1) ws.send(JSON.stringify(Object.assign({}, obj, { salaisuus })));
      } catch (e) {}
    };
    ws.onopen = () => {
      tila.relayTila = 'auki';
      logi('VPS-relay auki:', relayUrl);
    };
    ws.onmessage = async (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || !msg.tyyppi || msg.salaisuus !== salaisuus) return;
      const ajoId = msg.ajoId || null;
      if (msg.tyyppi === 'ping') {
        laheta({ tyyppi: 'pong', ajoId, bronxiId: cfg.omaUserId, dryRun: false, vaimennusPaalla: tila.vaimennusPaalla });
      } else if (msg.tyyppi === 'vaimenna-paalle') {
        if (!ajoId) return;
        if (lukittuAjoId !== null && ajoId !== lukittuAjoId) return;
        lukittuAjoId = ajoId;
        vastaanotettuLaskuri = 0;
        katkeamisIlmoitettu = false;
        const res = vaimenna(true, cfg);
        laheta({ tyyppi: 'vaimenna-ok', ajoId, vaimennusPaalla: res.vaimennusPaalla, dryRun: res.dryRun });
      } else if (msg.tyyppi === 'laheta-bronxi') {
        if (lukittuAjoId === null || ajoId !== lukittuAjoId) return;
        const res = await lahetaRivit(cfg);
        laheta({ tyyppi: 'bronxi-ok', ajoId, ok: res.ok, lahetetty: res.lahetetty || 0, dryRun: res.dryRun });
      } else if (msg.tyyppi === 'laheta-bronxi-rivi') {
        if (lukittuAjoId === null || ajoId !== lukittuAjoId) return;
        const res = lahetaYksiRivi(msg.teksti, cfg);
        laheta({ tyyppi: 'bronxi-rivi-ok', ajoId, riviNro: msg.riviNro, ok: res.ok, syy: res.syy || null, dryRun: res.dryRun });
      } else if (msg.tyyppi === 'vaimenna-pois') {
        if (lukittuAjoId === null || ajoId !== lukittuAjoId) return;
        const res = vaimenna(false, cfg, { odotettu: true });
        laheta({ tyyppi: 'valmis', ajoId, nieltyMaara: res.nieltyMaara || tila.nieltyMaara });
        lukittuAjoId = null;
        vastaanotettuLaskuri = 0;
      }
    };
    ws.onclose = () => {
      if (relayWs === ws) {
        relayWs = null;
        tila.relayTila = 'kiinni';
        lukittuAjoId = null;
        vastaanotettuLaskuri = 0;
        if (tila.vaimennusPaalla || koukkuYhteys) {
          puraKoukku(true, 'relay-onclose');
          logi('VPS-relay sulkeutui — 1587-koukku ja vaimennus purettu.');
        }
      }
    };
    ws.onerror = () => { tila.relayTila = 'virhe'; };
    return { ok: true, dryRun: false, relayTila: tila.relayTila };
  };
  const pysayta = () => {
    pysaytetty = true;
    if (aktiivinenAbort) { try { aktiivinenAbort(); } catch (e) {} aktiivinenAbort = null; }
    puraKoukku(false, 'dispose');
    if (relayWs) { try { relayWs.close(); } catch (e) {} relayWs = null; tila.relayTila = 'kiinni'; }
    lukittuAjoId = null;
    aktiivinenSalaisuus = null;
    vastaanotettuLaskuri = 0;
  };
  const dispose = () => {
    pysayta();
    if (typeof window !== 'undefined') {
      if (window.huoneskriptit && window.huoneskriptit.yvKuittaus === api) delete window.huoneskriptit.yvKuittaus;
      if (window.yvKuittaus === api) delete window.yvKuittaus;
    }
  };
  const api = {
    versio: VERSIO,
    ASENNUS,
    OLETUS,
    tila,
    onVaimennettavaYv,
    vaimenna,
    rakennaLahetyslista,
    lahetaRivit,
    lahetaYksiRivi,
    yhdistaRelay,
    pysayta,
    pois: dispose,
  };
  if (typeof window !== 'undefined') {
    if (window.huoneskriptit) window.huoneskriptit.yvKuittaus = api;
    window.yvKuittaus = api;
    if (ASENNUS.relayHuone && omaId() === OLETUS.omaUserId) {
      yhdistaRelay({
        dryRun: false,
        huone: ASENNUS.relayHuone,
        salaisuus: ASENNUS.salaisuus || ASENNUS.relayHuone,
      });
    }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    if (typeof require !== 'undefined' && require.main === module) {
      api.lahetaRivit({ dryRun: true }).catch(err => {
        console.error(err);
        process.exit(1);
      });
    }
  }
})();
