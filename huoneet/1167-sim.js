// Huone 1167 (robon Minecraft-huone), peli v5: simulaation kokoaja. Sama koodi ajetaan VPS-palvelimella (node: require) ja
//   clientin yksin-tilassa (huoneskripti: globalThis.MC5SIM). Ei DOMia eikä Date.now():ia: aika tulee aina parametrina.
// Suunnitelma: re-lab tmp/minecraft/v5-suunnitelma.md (kohdat 3.1 ja 3.5). Omistaja: työ 1. Moduulit: 1167-sim-maailma.js (työ 2),
//   1167-sim-mobit.js (työ 3), 1167-sim-pelaaja.js (työ 5), 1167-sim-talous.js (työ 6) rekisteröityvät MC5SIM.moduulit-olioon.
// Moduulin muoto: MC5SIM.moduulit.<nimi> = ctx => ({ tikki(ctx), teot: { <laji>: (ctx, pelaaja, teko) => ({ ok, syy }) },
//   tila(ctx) -> julkiset avaimet, oma(ctx, id) -> yksityiset avaimet, tallenne(ctx), palauta(ctx, data), aamu(ctx), api: {...} -> ctx.<nimi> })
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};

  const ASETUS = {
    kierto: [['day', 600], ['dusk', 90], ['night', 420], ['dawn', 90]],   // Minecraft Wiki "Daylight cycle" (sama kuin 1167.js ja 1167-taivas.js), sekunteina
    tikkiMs: 50,                       // Minecraft Wiki "Tick": 20 tikkiä sekunnissa
    jarjestys: ['pelaaja', 'talous', 'mobit'],   // tikin järjestys: pelaajan tila ensin, mobit viimeisenä (näkevät saman tikin tavarat ja hp:n)
    versio: 5,
  };
  const KIERTO_S = ASETUS.kierto.reduce((a, [, s]) => a + s, 0);

  // Deterministinen satunnaisluku (mulberry32): sama siemen ja samat syötteet -> sama peli palvelimella ja valjaassa.
  const satunnainen = tila => () => { let t = (tila.r = (tila.r + 0x6D2B79F5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  const vaiheAt = t => { for (const [nimi, s] of ASETUS.kierto) { if (t < s) return { nimi, osa: t / s, s: t }; t -= s; } return { nimi: 'day', osa: 0, s: 0 }; };
  // Vaihe hetkellä nyt (ms) ja siirtymällä s (ms): sama kaava kuin v4 1167.js kiertoKohta().
  MC5SIM.vaihe = (nyt, s) => vaiheAt((((nyt + (s || 0)) / 1000) % KIERTO_S + KIERTO_S) % KIERTO_S);
  MC5SIM.ASETUS = ASETUS;

  // ---- yltäminen: Minecraft Javan tapaan silmästä kohteen laatikkoon (palikka = ruutu 1 x 1 x 1) ----
  MC5SIM.SILMA = 1.62;   // Player.wiki: silmät 1,62 palikkaa jalkojen yläpuolella
  // Lyöntimatka: Melee_attack.wiki rivi 283 (attack range 3); sama olion käytölle (Attribute.wiki entity_interaction_range). Palikan louhinta ja
  //   käyttö 4,5: Breaking.wiki rivi 11 (Attribute.wiki block_interaction_range). Sänky: Bed.wiki rivi 181 (Java: enintään 3 palikan päässä).
  MC5SIM.YLTYY = { lyonti: 3, kaytto: 4.5, sanky: 3 };
  // p = pelaajan ruutu (x, y) ja jalkojen korkeus z; k = { x, y, z, sx?, sy?, sz? } ruudun kulmasta laskettuna.
  MC5SIM.etaisyys = (p, k) => {
    const d = (a, alku, koko) => Math.max(alku - a, 0, a - (alku + koko));
    return Math.hypot(d(p.x + 0.5, k.x, k.sx || 1), d(p.y + 0.5, k.y, k.sy || 1), d(p.z + MC5SIM.SILMA, k.z, k.sz || 1));
  };

  // Sama virhe kirjataan kerran per syy, toistot vain lasketaan.
  MC5SIM.virheloki = (kirjaa = t => console.error(t)) => {
    const laskurit = new Map();
    const f = (missa, e) => {
      const syy = missa + ': ' + ((e && e.message) || String(e)), n = (laskurit.get(syy) || 0) + 1;
      laskurit.set(syy, n);
      if (n === 1) kirjaa('mc5 virhe ' + syy + (e && e.stack ? '\n' + e.stack : ''));
    };
    f.laskurit = laskurit;
    return f;
  };

  MC5SIM.luo = ({ kartta = null, tallenne = null, siemen = 1167, virhe = MC5SIM.virheloki() } = {}) => {
    const T = tallenne && tallenne.v === ASETUS.versio ? tallenne : null;
    const aika = { s: T ? Number(T.aika.s) || 0 : 0, n: T ? Number(T.aika.n) || 0 : 0 };
    const rnd = { r: T && Number.isFinite(T.r) ? T.r >>> 0 : siemen >>> 0 };
    const pelaajat = new Map();     // id -> { id, nimi, yhteys, x, y, z, idle, sanky } (yhteys ja sijainti; pelitila on moduuleilla)
    let julkinen = [], yksityinen = new Map(), likainen = false, edellinenVaihe = null, tikkiNro = 0, nytMs = 0;

    const ctx = {
      asetus: ASETUS, pelaajat, maailma: null,
      get nyt() { return nytMs; }, get tikkiNro() { return tikkiNro; },
      rnd: satunnainen(rnd),
      tapahtuma: o => { julkinen.push(o); },
      yksityinen: (id, o) => { const v = yksityinen.get(id) || []; v.push(o); yksityinen.set(id, v); },
      vaihe: () => MC5SIM.vaihe(nytMs, aika.s),
      aika: () => ({ s: aika.s, n: aika.n }),
      // Aamuun hyppy (nukkuminen): seuraavan päivän alkuun, kuten v4 nukkumisTick (+1 ms, jotta vaihe on varmasti 'day').
      hyppaaAamuun: () => { const t = (((nytMs + aika.s) / 1000) % KIERTO_S + KIERTO_S) % KIERTO_S; aika.s += Math.round((KIERTO_S - t) * 1000) + 1; likainen = true; },
      merkitse: () => { likainen = true; },
    };

    const moduulit = [];
    // Yhden moduulin virhe ei estä muita.
    const jokaiselle = (koukku, fn) => { for (const m of moduulit) if (m[koukku]) { try { fn(m); } catch (e) { virhe(m.nimi + '.' + koukku, e); } } };
    const liittynyt = id => !ctx.pelaaja || ctx.pelaaja.liittynyt(id);
    const asetaKartta = k => {
      const vanha = ctx.maailma, valot = vanha && vanha.lahteet ? vanha.lahteet() : [];
      ctx.maailma = k && typeof MC5SIM.maailma === 'function' ? MC5SIM.maailma(k) : null;
      // liikkuvat valot (soihdut kädessä ja maassa) perii uusi maailma (1167-sim-maailma.js lahteet)
      if (ctx.maailma && ctx.maailma.lahde) for (const l of valot) ctx.maailma.lahde(l.tunnus, l);
      // ennen karttaa tai vanhalla kartalla saatu sijainti, joka jää uuden kartan ulkopuolelle, unohdetaan
      if (ctx.maailma) for (const p of pelaajat.values()) if (p.x !== null && !kartalla(p)) p.x = p.y = p.z = null;
    };
    const kartalla = s => { const M = ctx.maailma; return ['x', 'y', 'z'].every(k => s[k] === null || s[k] === undefined || (s[k] >= 0 && !(M && s[k] >= M[k === 'x' ? 'W' : k === 'y' ? 'H' : 'Z']))); };
    asetaKartta(kartta);
    for (const nimi of ASETUS.jarjestys) {
      const tehdas = MC5SIM.moduulit[nimi]; if (typeof tehdas !== 'function') continue;
      const m = tehdas(ctx); m.nimi = nimi; moduulit.push(m);
      if (m.api) ctx[nimi] = m.api;
    }
    // Tekojen jako: jokainen laji täsmälleen yhdelle moduulille. Päällekkäisyys on ohjelmointivirhe -> heti näkyviin.
    const tekijat = new Map();
    for (const m of moduulit) for (const laji of Object.keys(m.teot || {})) {
      if (tekijat.has(laji)) throw new Error('MC5SIM: teko "' + laji + '" kahdella moduulilla: ' + tekijat.get(laji).nimi + ' ja ' + m.nimi);
      tekijat.set(laji, m);
    }
    if (T && T.osat) for (const m of moduulit) if (m.palauta && T.osat[m.nimi] !== undefined) m.palauta(ctx, T.osat[m.nimi]);

    const pelaaja = (id, nimi) => { let p = pelaajat.get(id); if (!p) pelaajat.set(id, p = { id, nimi: nimi || ('player ' + id), yhteys: false, x: null, y: null, z: null, idle: false, sanky: null }); if (nimi) p.nimi = nimi; return p; };

    const api = {
      asetus: ASETUS, ctx,
      asetaKartta: k => { asetaKartta(k); likainen = true; jokaiselle('kartta', m => m.kartta(ctx)); },   // moduuli tarkistaa omat paikkansa uutta karttaa vasten
      liity: (id, nimi, nyt) => { nytMs = nyt; pelaaja(id, nimi).yhteys = true; likainen = true; },
      poistu: (id, nyt) => { nytMs = nyt; const p = pelaajat.get(id); if (!p) return; p.yhteys = false; jokaiselle('poistui', m => m.poistui(ctx, p)); if (!liittynyt(id)) pelaajat.delete(id); likainen = true; },   // liittymätön kävijä ei jätä tietuetta
      sijainti: (id, s, nyt) => {
        nytMs = nyt; const p = pelaajat.get(id); if (!p || !s) return;
        // Annettujen koordinaattien on oltava äärellisiä lukuja kartan sisällä, muuten koko viesti hylätään.
        if (['x', 'y', 'z'].some(k => s[k] !== undefined && !Number.isFinite(s[k])) || !kartalla(s)) return;
        const e = { x: p.x, y: p.y, z: p.z };
        for (const k of ['x', 'y', 'z']) if (s[k] !== undefined) p[k] = s[k];
        p.idle = !!s.idle; p.sanky = s.sanky == null ? null : s.sanky;
        // Askel viereiseen ruutuun yli 0,6 palikkaa ylemmäs on hyppy (Wiki "Player": 0,6 palikkaa noustaan hyppäämättä).
        if (e.x != null && Math.max(Math.abs(p.x - e.x), Math.abs(p.y - e.y)) === 1 && p.z - e.z > 0.6 && ctx.pelaaja && ctx.pelaaja.uuvuta) ctx.pelaaja.uuvuta(id, 'hyppy');
      },
      teko: (id, teko, nyt) => {
        nytMs = nyt; const p = pelaajat.get(id);
        if (!p || !p.yhteys) return { ok: false, syy: 'ei yhteyttä' };
        if (!teko || typeof teko.laji !== 'string') return { ok: false, syy: 'laji puuttuu' };
        const m = tekijat.get(teko.laji); if (!m) return { ok: false, syy: 'tuntematon teko ' + teko.laji };
        const r = m.teot[teko.laji](ctx, p, teko) || { ok: false, syy: 'ei vastausta' };
        if (r.ok) likainen = true;   // hylätty teko ei kirjoita tallennetta
        return r;
      },
      // Yksi tikki. Palauttaa julkiset tapahtumat ja yksityiset viestit; kokoaja (palvelin tai yksin-tila) laskee muutokset tila():sta.
      tikki: nyt => {
        nytMs = nyt; tikkiNro++;
        const v = ctx.vaihe().nimi;
        if (edellinenVaihe === 'night' && v !== 'night') {   // yö selvitty (myös nukkumalla hypätty): aamu kaikille moduuleille
          aika.n++; likainen = true; julkinen.push({ e: 'aamu', n: aika.n });
          jokaiselle('aamu', m => m.aamu(ctx));
        }
        edellinenVaihe = v;
        jokaiselle('tikki', m => m.tikki(ctx));
        const ulos = { julkinen, yksityinen, likainen };
        julkinen = []; yksityinen = new Map(); likainen = false;
        return ulos;
      },
      // Julkinen tila (avain -> arvo). Kokoaja vertaa avaimittain edelliseen ja lähettää muuttuneet.
      tila: () => {
        const o = { aika: { s: aika.s, n: aika.n, kierto: ASETUS.kierto }, pelaajat: [...pelaajat.values()].filter(p => p.yhteys && liittynyt(p.id)).map(p => ({ id: p.id, nimi: p.nimi, kasi: ctx.talous && ctx.talous.kasi ? ctx.talous.kasi(p.id) : null, x: p.x, y: p.y, z: p.z })), kartta: ctx.maailma ? ctx.maailma.tiiviste || null : null };   // pelaajat: v5/viestimuodot.md
        jokaiselle('tila', m => Object.assign(o, m.tila(ctx)));
        return o;
      },
      oma: id => { const o = {}; jokaiselle('oma', m => Object.assign(o, m.oma(ctx, id))); return o; },
      tallenne: () => {
        const osat = {}; for (const m of moduulit) if (m.tallenne) osat[m.nimi] = m.tallenne(ctx);
        return { v: ASETUS.versio, aika: { s: aika.s, n: aika.n }, r: rnd.r, osat };
      },
      moduulit: () => moduulit.map(m => m.nimi),
    };
    return api;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
