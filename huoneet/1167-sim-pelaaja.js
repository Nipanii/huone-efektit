// Huone 1167, peli v5: pelaajan sääntö-osa (hp, nälkä, lyönti ja jousi, vahinko, kuolema ja herätys, sängyt ja aamu, tulostaulu).
// Isomorfinen (node require / huoneskripti). Omistaja: työ 5. Suunnitelma: re-lab tmp/minecraft/v5-suunnitelma.md (P4-P6, 3.1).
// Julkinen tila: elama = [[id, 1, hp, kuollut 0|1]] (vain liittyneet paikalla; rungon muoto), tulostaulu = null | { n, kaadot: [[id, nimi, n]], alku }.
// Oma tila: liittynyt, hp, nalka, kylla, kuollut.
// Tapahtumat: { e:'osuma', id, pelaaja:true, maara, hp, syy } · { e:'kuoli', id, pelaaja:true, maassa, syy } · { e:'herasi', id, syy } ·
//   { e:'tulostaulu', n, kaadot }.
// ctx.pelaaja: kohteet, vahinko, elossa, liittynyt, paranna, ruoki, liita, kaato(id) (työ 3 kutsuu, kun pelaaja kaataa mobin), tietue.
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};

  const A = {
    hp: 20,                  // Health.wiki "Health bar": 20 health points
    nalka: 20,               // Food.wiki rivi 465: foodLevel alussa ja respawnissa 20
    kylla: 5,                // Food.wiki rivi 466: foodSaturationLevel alussa ja respawnissa 5
    ruokaMs: 4000,           // Food.wiki rivit 28 ja 36: parantuminen ja nälkävahinko 4 s (80 tikkiä) välein
    parannusRaja: 18,        // Food.wiki rivi 28: nälkä >= 18 tai kylläisyys > 0
    nalkaPohja: 1,           // Food.wiki rivi 38: Normal, nälkävahinko pysähtyy 1 hp:hen
    uupumusKynnys: 4,        // Food.wiki rivi 468: 4 uupumusta -> -1 kylläisyys (tai nälkä)
    uupumusParannus: 6,      // Food.wiki uupumustaulukko: luonnollinen parantuminen 6,0 / hp
    uupumusIsku: 0.1,        // Food.wiki uupumustaulukko: "Attacking an entity" 0,1 per osuma
    uupumusVahinko: 0.1,     // Food.wiki uupumustaulukko: vahinko 0,1 per kerta
    suojaMs: 500,            // Damage.wiki "Invulnerability timer": 10 tikkiä
    tikkiMs: 50,             // Tick.wiki: 20 tikkiä/s
    kantama: 3,              // Wooden_Sword.wiki attackrange 3; Melee_attack.wiki rivi 283: oletus 3 (myös nyrkki)
    // Java-vahingot: <Ase>.wiki attackdamage (ensimmäinen arvo); muu tai tyhjä käsi 1 (Damage.wiki rivi 217 ja 226)
    vahinko: {
      wooden_sword: 4, stone_sword: 5, iron_sword: 6, golden_sword: 4, diamond_sword: 7,
      wooden_pickaxe: 2, stone_pickaxe: 3, iron_pickaxe: 4, golden_pickaxe: 2, diamond_pickaxe: 5,
    },
    nyrkki: 1,
    miekkaNopeus: 1.6,       // Sword.wiki rivi 153
    hakkuNopeus: 1.2,        // Melee_attack.wiki rivi 242
    nyrkkiNopeus: 4,         // Melee_attack.wiki rivi 230
    nukkuuMs: 5000,          // Bed.wiki rivi 227: 5 s (100 tikkiä)
    tauluMs: 20000,          // v4 1167.js palaaMs
    vetoMinMs: 100,          // Bow.wiki rivit 12-13 ja 80-88: 0,1 s on lyhin veto
    ruoat: ['cooked_porkchop', 'cooked_mutton', 'cooked_chicken', 'cooked_cod', 'cooked_salmon', 'cooked_beef'],   // suunnitelma kohta 0
    viereen: 1,              // v4 1167.js: viereisestä ruudusta
  };
  // Bow.wiki rivit 12-13, 82-88: vetoaika -> vahinko; 1 s = kriittinen 6..11 (rivi 64).
  const jousiPerus = ms => (ms >= 900 ? 6 : ms >= 200 ? 5 : 1);

  MC5SIM.moduulit.pelaaja = ctx => {
    const tietueet = new Map();   // id -> pelitila
    const kaadot = new Map();     // id -> { nimi, n } edellisen aamun jälkeen
    let taulu = null, nukkuuAlkaen = 0;

    const uusi = () => ({ liittynyt: false, hp: A.hp, nalka: A.nalka, kylla: A.kylla, uupumus: 0, kuollut: false,
      ajastin: 0, edellinen: null, lyontiAt: null, ase: undefined, suojaAsti: 0, suojaMaara: 0 });
    const t = id => { let r = tietueet.get(id); if (!r) tietueet.set(id, r = uusi()); return r; };
    const liittynyt = id => !!(tietueet.get(id) && tietueet.get(id).liittynyt);
    const elossa = id => liittynyt(id) && !tietueet.get(id).kuollut;
    const paikalla = p => !!(p && p.yhteys);
    const sijaittu = p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
    const mukana = () => [...ctx.pelaajat.values()].filter(p => paikalla(p) && elossa(p.id));
    const kohteet = () => mukana().filter(p => !p.idle && sijaittu(p));
    const auttajia = id => mukana().some(p => p.id !== id && !p.idle);
    const talous = () => ctx.talous;
    const kasi = id => (talous() && talous().kasi(id)) || null;

    const heraa = r => Object.assign(r, { kuollut: false, hp: A.hp, nalka: A.nalka, kylla: A.kylla, uupumus: 0, ajastin: 0, suojaAsti: 0, suojaMaara: 0 });
    const nouse = (id, syy) => { heraa(t(id)); ctx.tapahtuma({ e: 'herasi', id, syy }); ctx.merkitse(); };

    // Pyöristys: 40 x 0,1 ei saa jäädä 3,9999999:ään.
    const uuvuta = (r, n) => {
      r.uupumus = Math.round((r.uupumus + n) * 1000) / 1000;
      while (r.uupumus >= A.uupumusKynnys) {
        r.uupumus = Math.round((r.uupumus - A.uupumusKynnys) * 1000) / 1000;
        if (r.kylla > 0) r.kylla = Math.max(0, r.kylla - 1); else r.nalka = Math.max(0, r.nalka - 1);
      }
    };

    // v4-sääntö (orkku K9): kuolema pudottaa vain miekan.
    const pudotaMiekat = id => {
      const T = talous(); if (!T) return;
      for (const a of Object.keys(A.vahinko)) if (a.endsWith('_sword')) { const n = T.maara(id, a); if (n > 0) T.ota(id, a, n); }
    };
    const kuole = (id, syy) => {
      const r = t(id), maassa = auttajia(id);
      pudotaMiekat(id);
      r.hp = 0; r.kuollut = true;
      ctx.tapahtuma({ e: 'kuoli', id, pelaaja: true, maassa, syy });
      if (!maassa) heraa(r);
    };
    const osuma = (id, maara, syy) => {
      const r = t(id);
      r.hp = Math.max(0, r.hp - maara);
      ctx.tapahtuma({ e: 'osuma', id, pelaaja: true, maara, hp: r.hp, syy });
      ctx.merkitse();
    };
    const vahinko = (id, maara, syy) => {
      if (!elossa(id) || !(maara > 0)) return false;
      const r = t(id);
      let d = maara;
      if (ctx.nyt < r.suojaAsti) {   // suojan aikana vain suuremman vahingon erotus (Damage.wiki "Invulnerability timer")
        if (maara <= r.suojaMaara) return false;
        d = maara - r.suojaMaara;
      } else r.suojaAsti = ctx.nyt + A.suojaMs;
      r.suojaMaara = maara;
      uuvuta(r, A.uupumusVahinko);
      osuma(id, d, syy);
      if (r.hp <= 0) kuole(id, syy);
      return true;
    };

    const liita = id => {
      const r = t(id);
      if (r.kuollut || !(r.hp > 0)) heraa(r);
      r.liittynyt = true; r.ase = undefined; r.edellinen = null;
      ctx.merkitse();
    };
    const poistuPelista = id => {
      const r = tietueet.get(id); if (!r || !r.liittynyt) return;
      r.liittynyt = false; if (r.kuollut) heraa(r);
      ctx.merkitse();
    };

    // Esineen vaihto nollaa hyökkäysjäähyn (Melee_attack.wiki rivi 263).
    const seuraaAsetta = (id, r) => {
      const k = kasi(id);
      if (r.ase !== undefined && k !== r.ase) r.lyontiAt = ctx.nyt;
      r.ase = k; return k;
    };
    const lyontiVahinko = (r, ase) => {
      const nopeus = ase && ase.endsWith('_sword') ? A.miekkaNopeus : ase && ase.endsWith('_pickaxe') ? A.hakkuNopeus : A.nyrkkiNopeus;
      const T = 20 / nopeus;   // Damage.wiki rivi 339: T = 20 / attack_speed tikkiä
      const tikit = r.lyontiAt == null ? Infinity : Math.floor((ctx.nyt - r.lyontiAt) / A.tikkiMs);
      const p = Math.min(1, (tikit + 0.5) / T);   // Melee_attack.wiki rivi 267
      return (A.vahinko[ase] || A.nyrkki) * (0.2 + 0.8 * p * p);   // rivi 269
    };
    const voiToimia = p => (!liittynyt(p.id) ? { ok: false, syy: 'ei_liittynyt' } : !elossa(p.id) ? { ok: false, syy: 'kuollut' } : !sijaittu(p) ? { ok: false, syy: 'ei_sijaintia' } : null);
    const mobi = id => (ctx.mobit && ctx.mobit.kaikki().find(m => m.id === id)) || null;

    const teot = {
      liity: (c, p) => { liita(p.id); return { ok: true }; },
      poistu: (c, p) => { poistuPelista(p.id); return { ok: true }; },
      lyo: (c, p, teko) => {
        const este = voiToimia(p); if (este) return este;
        const m = teko.elain != null ? ctx.mobit && ctx.mobit.elain(teko.elain) : mobi(teko.kohde);
        if (!m) return { ok: false, syy: 'tuntematon_kohde' };
        if (Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) > A.kantama) return { ok: false, syy: 'liian_kaukana' };
        const r = t(p.id), dmg = lyontiVahinko(r, seuraaAsetta(p.id, r));
        r.lyontiAt = ctx.nyt;
        if (ctx.mobit.vahinko(m.id, dmg, p.id)) uuvuta(r, A.uupumusIsku);
        return { ok: true };
      },
      ammu: (c, p, teko) => {
        const este = voiToimia(p); if (este) return este;
        if (kasi(p.id) !== 'bow') return { ok: false, syy: 'ei_kadessa' };
        const veto = Number(teko.vetoMs);
        if (!(veto >= A.vetoMinMs)) return { ok: false, syy: 'virhe_parametri' };
        const s = teko.suunta, suuntaOk = s && [s.x, s.y, s.z].every(Number.isFinite);
        if (teko.kohde != null ? !mobi(teko.kohde) : !suuntaOk) return { ok: false, syy: 'tuntematon_kohde' };
        if (!talous().ota(p.id, 'arrow', 1)) return { ok: false, syy: 'aineet_puuttuu' };
        const perus = jousiPerus(veto);
        const osumaArvo = veto >= 1000 ? perus + Math.floor(ctx.rnd() * 6) : perus;   // 6..11
        const nuoli = {
          lahto: { x: p.x, y: p.y, z: p.z }, ampuja: p.id, vahinko: osumaArvo,
          nopeus: perus / 2,   // palikkaa/tikki: Arrow.wiki rivi 220 (vahinko = 2 x nopeus), rivi 87 (täysi veto 3)
        };
        if (teko.kohde != null) nuoli.kohde = teko.kohde; else nuoli.suunta = { x: s.x, y: s.y, z: s.z };
        ctx.mobit.nuoli(nuoli);
        return { ok: true };
      },
      herata: (c, p, teko) => {
        const este = voiToimia(p); if (este) return este;
        const id = Number(teko.kohde), q = ctx.pelaajat.get(id);
        if (!paikalla(q) || !liittynyt(id) || !t(id).kuollut) return { ok: false, syy: 'tuntematon_kohde' };
        if (Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)) > A.viereen) return { ok: false, syy: 'ei_vieressa' };
        if (!A.ruoat.some(f => talous() && talous().ota(p.id, f, 1))) return { ok: false, syy: 'aineet_puuttuu' };
        nouse(id, 'kaveri');
        return { ok: true };
      },
    };

    // ---- nukkuminen: kaikki sängyt käytössä TAI kaikki hereillä olevat (ei idle) liittyneet sängyssä (kp 22.12. 06:01)
    const sangyt = () => (ctx.maailma ? ctx.maailma.paikat('sanky') : []);
    const sangyssa = (p, s) => p.x >= s.x && p.x < s.x + (s.sx || 1) && p.y >= s.y && p.y < s.y + (s.sy || 1);
    const nukkuvat = () => {
      const S = sangyt(), P = mukana().filter(sijaittu);
      if (!S.length || !P.length) return false;
      if (S.every(s => P.some(p => sangyssa(p, s)))) return true;
      const hereilla = P.filter(p => !p.idle);
      return hereilla.length > 0 && hereilla.every(p => S.some(s => sangyssa(p, s)));
    };
    const nukkumisTikki = () => {
      if (ctx.vaihe().nimi !== 'night' || !nukkuvat()) { nukkuuAlkaen = 0; return; }   // Bed.wiki rivi 177: vain yöllä
      if (!nukkuuAlkaen) { nukkuuAlkaen = ctx.nyt; return; }
      if (ctx.nyt - nukkuuAlkaen < A.nukkuuMs) return;
      nukkuuAlkaen = 0;
      ctx.hyppaaAamuun();
    };

    // ---- nälkä ja luonnollinen parantuminen (Food.wiki)
    const ruokaTikki = (id, r, dt) => {
      const paranee = r.hp < A.hp && (r.nalka >= A.parannusRaja || r.kylla > 0);
      const nalkii = r.nalka <= 0 && r.hp > A.nalkaPohja;
      if (!paranee && !nalkii) { r.ajastin = 0; return; }
      r.ajastin += dt;
      if (r.ajastin < A.ruokaMs) return;
      r.ajastin = 0;
      if (paranee) { r.hp = Math.min(A.hp, r.hp + 1); uuvuta(r, A.uupumusParannus); ctx.merkitse(); }
      else osuma(id, 1, 'nalka');
    };

    const tikki = () => {
      for (const p of ctx.pelaajat.values()) {
        const r = tietueet.get(p.id); if (!r || !r.liittynyt || !p.yhteys) continue;
        const dt = r.edellinen == null ? 0 : ctx.nyt - r.edellinen; r.edellinen = ctx.nyt;
        if (r.kuollut) { if (!auttajia(p.id)) nouse(p.id, 'ei muita'); continue; }
        seuraaAsetta(p.id, r);
        ruokaTikki(p.id, r, dt);
      }
      nukkumisTikki();
      if (taulu && ctx.nyt - taulu.alku >= A.tauluMs) { taulu = null; ctx.merkitse(); }
    };

    const aamu = () => {
      for (const [id, r] of tietueet) if (r.kuollut) nouse(id, 'aamu');
      const lista = [...kaadot].map(([id, k]) => [id, k.nimi, k.n]).sort((a, b) => b[2] - a[2]);
      kaadot.clear();
      taulu = { n: ctx.aika().n, kaadot: lista, alku: ctx.nyt };
      ctx.tapahtuma({ e: 'tulostaulu', n: taulu.n, kaadot: lista });
      ctx.merkitse();
    };

    const api = {
      kohteet, vahinko, elossa, liittynyt, liita,
      paranna: (id, hp) => { if (!elossa(id)) return; const r = t(id); r.hp = Math.min(A.hp, r.hp + hp); ctx.merkitse(); },
      // Kylläisyys ei ylitä nälkää (Food.wiki rivi 74).
      ruoki: (id, nalka, kyllaisyys) => { if (!elossa(id)) return; const r = t(id); r.nalka = Math.min(A.nalka, r.nalka + nalka); r.kylla = Math.min(r.nalka, r.kylla + kyllaisyys); ctx.merkitse(); },
      kaato: id => {
        if (!liittynyt(id)) return;
        const p = ctx.pelaajat.get(id), k = kaadot.get(id) || { nimi: (p && p.nimi) || ('player ' + id), n: 0 };
        k.n++; kaadot.set(id, k); ctx.merkitse();
      },
      tietue: id => t(id),
    };

    return {
      api, teot, tikki, aamu,
      poistui: (c, p) => poistuPelista(p.id),   // huoneesta lähtö = pois pelistä (suunnitelma P5)
      tila: () => {
        const elama = [];
        for (const [id, r] of tietueet) if (r.liittynyt && paikalla(ctx.pelaajat.get(id))) elama.push([id, 1, r.hp, r.kuollut ? 1 : 0]);
        return { elama, tulostaulu: taulu };
      },
      oma: (c, id) => {
        const r = tietueet.get(id);
        return r && r.liittynyt ? { liittynyt: true, hp: r.hp, nalka: r.nalka, kylla: r.kylla, kuollut: r.kuollut }
          : { liittynyt: false, hp: r ? r.hp : A.hp, nalka: r ? r.nalka : A.nalka, kylla: r ? r.kylla : A.kylla, kuollut: false };
      },
      tallenne: () => ({
        p: [...tietueet].map(([id, r]) => [id, r.hp, r.nalka, r.kylla, r.uupumus]),
        k: [...kaadot].map(([id, k]) => [id, k.nimi, k.n]),
      }),
      palauta: (c, d) => {
        for (const [id, hp, nalka, kylla, uupumus] of (d && d.p) || []) Object.assign(t(id), { hp, nalka, kylla, uupumus });
        for (const [id, nimi, n] of (d && d.k) || []) kaadot.set(id, { nimi, n });
      },
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
