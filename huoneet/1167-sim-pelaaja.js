// Huone 1167, peli v5: pelaajan sääntö-osa (hp, nälkä, lyönti ja jousi, vahinko, kuolema ja herätys, sängyt ja aamu, tulostaulu).
// Isomorfinen (node require / huoneskripti). Omistaja: työ 5. Suunnitelma: re-lab tmp/minecraft/v5-suunnitelma.md (P4-P6, 3.1).
// Julkinen tila: elama = [[id, 1, hp, kuollut 0|1]] (vain liittyneet paikalla; rungon muoto), tulostaulu = null | { n, kaadot: [[id, nimi, n]], alku }.
// Oma tila: liittynyt, hp, nalka, kylla, kuollut, nousu (kuollut saa nousta Respawn-napilla: teko 'nouse').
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
    kyllaMs: 500,            // Food.wiki rivi 79: saturation boost, täydellä nälällä (20) ja kylläisyydellä 1 hp 0,5 s (10 tikkiä) välein, kuluttaa 1,5 kylläisyyttä (= 6 uupumusta)
    lahelleVaaka: 8, lahelleKorkeus: 5,   // Bed.wiki rivi 183: hirviö 8 palikan sisällä vaakaan ja 5 pystyyn -> ei voi nukkua
    uupumusHyppy: 0.05,       // Food.wiki uupumustaulukko: "Jumping" 0,05; askel ylös palikalle on hyppy (orkku 22.12.)
    uupumusLouhinta: 0.005,  // Food.wiki uupumustaulukko: "Breaking a block" 0,005 per palikka
    parannusRaja: 18,        // Food.wiki rivi 28: nälkä >= 18 tai kylläisyys > 0
    nalkaPohja: 1,           // Food.wiki rivi 38: Normal, nälkävahinko pysähtyy 1 hp:hen
    uupumusKynnys: 4,        // Food.wiki rivi 468: 4 uupumusta -> -1 kylläisyys (tai nälkä)
    uupumusParannus: 6,      // Food.wiki uupumustaulukko: luonnollinen parantuminen 6,0 / hp
    uupumusIsku: 0.1,        // Food.wiki uupumustaulukko: "Attacking an entity" 0,1 per osuma
    uupumusVahinko: 0.1,     // Food.wiki uupumustaulukko: vahinko 0,1 per kerta
    suojaMs: 500,            // Damage.wiki "Invulnerability timer": 10 tikkiä
    syntymaMs: 3000,         // Damage.wiki rivi 1138: 3 s suoja heti respawnin jälkeen (Java 1.21.1 = projektin jar; Player.wiki rivi 876: poistettu 1.21.4)
    tikkiMs: 50,             // Tick.wiki: 20 tikkiä/s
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
    myrkkyTikit: { 2: 12 },  // Poison.wiki "Effect": taso II, 1 hp 12 tikin välein; ei tapa (rivi 12: alimmillaan 1 hp)
    nalkaVaikutus: 0.005,    // Hunger_(effect).wiki "Effect": uupumusta 0,005 x taso per tikki
    ruoat: ['cooked_porkchop', 'cooked_mutton', 'cooked_chicken', 'cooked_cod', 'cooked_salmon', 'cooked_beef'],   // suunnitelma kohta 0
  };
  // Bow.wiki rivit 12-13, 82-88: vetoaika -> vahinko; 1 s = kriittinen 6..11 (rivi 64).
  const jousiPerus = ms => (ms >= 900 ? 6 : ms >= 200 ? 5 : 1);

  // Näköyhteys lyönnille (orkku 22.12.): palikkaruudut pisteestä a pisteeseen b, este = aine 1 (0 ilma, 2 vesi ja 3 varjokatto eivät estä).
  //   Sama ruutukulku kuin 1167-sim-mobit.js vapaa(); maailma-moduulissa ei ole näköfunktiota.
  const nakyy = (M, a, b) => {
    const p = [a.x + 0.5, a.y + 0.5, a.z], q = [b.x + 0.5, b.y + 0.5, b.z];
    const c = p.map(Math.floor), loppu = q.map(Math.floor), askel = [0, 0, 0], seur = [Infinity, Infinity, Infinity], vali = [Infinity, Infinity, Infinity];
    for (let i = 0; i < 3; i++) { const d = q[i] - p[i]; if (!d) continue; askel[i] = d > 0 ? 1 : -1; vali[i] = Math.abs(1 / d); seur[i] = (d > 0 ? c[i] + 1 - p[i] : p[i] - c[i]) * vali[i]; }
    for (;;) {
      if (M.peittaa ? M.peittaa(c[0], c[1], c[2], p, q) : M.aine(c[0], c[1], c[2]) === 1) return false;   // palikka, lasi tai talon seinä
      if (c[0] === loppu[0] && c[1] === loppu[1] && c[2] === loppu[2]) return true;
      const i = seur[0] <= seur[1] ? (seur[0] <= seur[2] ? 0 : 2) : (seur[1] <= seur[2] ? 1 : 2);
      if (seur[i] > 1) return true;
      c[i] += askel[i]; seur[i] += vali[i];
    }
  };
  const SILMA = 1.5;   // 1167-sim-mobit.js ASETUS.nuoli.silma (Player.wiki 1,62; ruutumallissa ylemmän ruudun keskikohta)

  MC5SIM.moduulit.pelaaja = ctx => {
    const tietueet = new Map();   // id -> pelitila
    const kaadot = new Map();     // id -> { nimi, n } edellisen aamun jälkeen
    let taulu = null, nukkuuAlkaen = 0;

    const uusi = () => ({ liittynyt: false, hp: A.hp, nalka: A.nalka, kylla: A.kylla, uupumus: 0, kuollut: false, maassa: false, syntymaAsti: 0,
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

    const heraa = r => Object.assign(r, { vuode: null, kuollut: false, maassa: false, syntymaAsti: 0, hp: A.hp, nalka: A.nalka, kylla: A.kylla, uupumus: 0, ajastin: 0, suojaAsti: 0, suojaMaara: 0, vaikutukset: null });
    const irrota = id => { if (ctx.mobit && ctx.mobit.irrota) ctx.mobit.irrota(id, ctx.pelaajat.get(id)); };
    const nouse = (id, syy) => { heraa(t(id)); if (syy !== 'kaveri') irrota(id); ctx.tapahtuma({ e: 'herasi', id, syy }); ctx.merkitse(); };

    // Pyöristys: 40 x 0,1 ei saa jäädä 3,9999999:ään.
    const uuvuta = (r, n) => {
      r.uupumus = Math.round((r.uupumus + n) * 1000) / 1000;
      while (r.uupumus >= A.uupumusKynnys) {
        r.uupumus = Math.round((r.uupumus - A.uupumusKynnys) * 1000) / 1000;
        if (r.kylla > 0) r.kylla = Math.max(0, r.kylla - 1); else r.nalka = Math.max(0, r.nalka - 1);
      }
    };

    // Tilavaikutukset (ruoat): r.vaikutukset = null | { nalka?: { taso, ms }, myrkky?: { taso, ms, tikit } }, ms = jäljellä. Aika kuluu kokonaisina tikkeinä.
    const vaikutusTikki = (id, r, dt) => {
      const v = r.vaikutukset; if (!v) return;
      r.vaikutusAika = (r.vaikutusAika || 0) + dt;
      for (; r.vaikutusAika >= A.tikkiMs; r.vaikutusAika -= A.tikkiMs) {
        if (v.nalka) { uuvuta(r, A.nalkaVaikutus * v.nalka.taso); if ((v.nalka.ms -= A.tikkiMs) <= 0) { delete v.nalka; ctx.merkitse(); } }
        if (v.myrkky) {
          if (++v.myrkky.tikit >= A.myrkkyTikit[v.myrkky.taso]) { v.myrkky.tikit = 0; if (r.hp > 1) osuma(id, 1, 'myrkky'); }
          if ((v.myrkky.ms -= A.tikkiMs) <= 0) { delete v.myrkky; ctx.merkitse(); }
        }
        if (!v.nalka && !v.myrkky) { r.vaikutukset = null; r.vaikutusAika = 0; return; }
      }
    };

    // v4-sääntö (orkku K9): kuolema pudottaa vain miekan.
    const pudotaMiekat = id => {
      const T = talous(); if (!T) return [];
      const menetetyt = [];
      for (const a of Object.keys(A.vahinko)) if (a.endsWith('_sword')) { const n = T.maara(id, a); if (n > 0) { T.ota(id, a, n); menetetyt.push(a); } }
      return menetetyt;
    };
    // Päivällä ei jäädä auttajaa odottamaan (dawn ja day, myös luolassa), vaan ruudulle tulee heti Respawn (orkku 22.12.).
    const paivalla = () => { const n = ctx.vaihe().nimi; return n === 'day' || n === 'dawn'; };
    const kuole = (id, syy) => {
      const r = t(id), maassa = auttajia(id) && !paivalla();
      const menetti = pudotaMiekat(id);
      r.hp = 0; r.kuollut = true; r.maassa = maassa; r.vuode = null;
      ctx.tapahtuma({ e: 'kuoli', id, pelaaja: true, maassa, syy, menetti });
      if (!maassa) irrota(id);   // häntä jahdanneet hirviöt katoavat; kuollut pysyy kuolleena, kunnes painaa Respawn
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
      if (ctx.nyt < r.syntymaAsti) return false;
      let d = maara;
      if (ctx.nyt < r.suojaAsti) {   // suojan aikana vain suuremman vahingon erotus (Damage.wiki "Invulnerability timer")
        if (maara <= r.suojaMaara) return false;
        d = maara - r.suojaMaara;
      } else r.suojaAsti = ctx.nyt + A.suojaMs;
      r.suojaMaara = maara;
      uuvuta(r, A.uupumusVahinko);
      osuma(id, d, syy);
      { const p = ctx.pelaajat.get(id); if (p && sangyssaNyt(p)) { r.heratty = true; r.vuode = null; nukkuuAlkaen = 0; } }   // Bed.wiki rivi 219: vahinko herättää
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
      r.liittynyt = false; r.vuode = null; if (r.kuollut) heraa(r);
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
      liity: (c, p) => { if (liittynyt(p.id) && !elossa(p.id)) return { ok: false, syy: 'kuollut' }; const uusi = !liittynyt(p.id); liita(p.id); if (uusi && talous() && talous().varusta) talous().varusta(p.id); return { ok: true }; },   // kuollut nousee vain Respawnilla (nouse)
      poistu: (c, p) => { poistuPelista(p.id); return { ok: true }; },
      lyo: (c, p, teko) => {
        const este = voiToimia(p); if (este) return este;
        const m = teko.elain != null ? ctx.mobit && ctx.mobit.elain(teko.elain) : mobi(teko.kohde);
        if (!m) return { ok: false, syy: 'tuntematon_kohde' };
        if (MC5SIM.etaisyys(p, MC5SIM.mobit.hitbox(m.laji, m.x, m.y, m.z)) > MC5SIM.YLTYY.lyonti) return { ok: false, syy: 'liian_kaukana' };
        // Mobin ala- tai yläruutu silmästä, tai mobin oma hyökkäyssäde (1167-sim-mobit.js nakee): jos se näkee lyödä pelaajaa, pelaaja yltää
        //   siihen (kp 22.12. hämähäkit). Täsmälleen särmän kautta kulkeva jana käy eri ruudut eri suunnista (ulokkeen alla oleva hämähäkki).
        const L = MC5SIM.mobit.ASETUS.lajit[m.laji];   // eläimillä ei ole hyökkäystä
        const nakyvissa = () => [0.5, 1.5].some(h => nakyy(ctx.maailma, { x: p.x, y: p.y, z: p.z + SILMA }, { x: m.x, y: m.y, z: m.z + h }))
          || !!L && nakyy(ctx.maailma, { x: m.x, y: m.y, z: m.z + L.korkeus - 0.5 }, { x: Math.round(p.x), y: Math.round(p.y), z: Math.floor(p.z + 0.01) + SILMA });
        if (ctx.maailma && typeof ctx.maailma.aine === 'function' && !nakyvissa()) return { ok: false, syy: 'ei_nakyvissa' };
        const r = t(p.id), dmg = lyontiVahinko(r, seuraaAsetta(p.id, r));
        r.lyontiAt = ctx.nyt;
        if (ctx.mobit.vahinko(m.id, dmg, p.id, { x: p.x, y: p.y })) {   // neljäs: lyöjän paikka työntöä varten
          uuvuta(r, A.uupumusIsku);
          // Osuma mobiin tai eläimeen: miekka 1 käyttö, hakku 2 (Durability.wiki rivit 123 ja 138).
          const ase = r.ase || '';
          if (talous() && talous().kuluta) talous().kuluta(p.id, ase.endsWith('_sword') ? 1 : ase.endsWith('_pickaxe') ? 2 : 0);
        }
        return { ok: true };
      },
      ammu: (c, p, teko) => {
        const este = voiToimia(p); if (este) return este;
        if (kasi(p.id) !== 'bow') return { ok: false, syy: 'ei_kadessa' };
        const veto = Number(teko.vetoMs);
        if (!(veto >= A.vetoMinMs)) return { ok: false, syy: 'virhe_parametri' };
        { const r0 = t(p.id); if (r0.ammuttuAt != null && ctx.nyt - r0.ammuttuAt < veto) return { ok: false, syy: 'liian_aikaisin' }; }   // veto alkaa aikaisintaan edellisestä laukauksesta (palvelin valvoo)
        const s = teko.suunta, suuntaOk = s && [s.x, s.y, s.z].every(Number.isFinite);
        const elain = teko.elain != null ? ctx.mobit && ctx.mobit.elain(teko.elain) : null;   // eläin on kaluste: kohde = kalusteen id
        if (teko.elain != null ? !elain : teko.kohde != null ? !mobi(teko.kohde) : !suuntaOk) return { ok: false, syy: 'tuntematon_kohde' };
        if (!talous().ota(p.id, 'arrow', 1)) return { ok: false, syy: 'aineet_puuttuu' };
        const perus = jousiPerus(veto);
        const osumaArvo = veto >= 1000 ? perus + Math.floor(ctx.rnd() * 6) : perus;   // 6..11
        const nuoli = {
          lahto: { x: p.x, y: p.y, z: p.z }, ampuja: p.id, vahinko: osumaArvo,
          nopeus: perus / 2,   // palikkaa/tikki: Arrow.wiki rivi 220 (vahinko = 2 x nopeus), rivi 87 (täysi veto 3)
        };
        if (elain) nuoli.kohde = elain.id; else if (teko.kohde != null) nuoli.kohde = teko.kohde; else nuoli.suunta = { x: s.x, y: s.y, z: s.z };
        ctx.mobit.nuoli(nuoli); t(p.id).ammuttuAt = ctx.nyt;
        if (talous().kuluta) talous().kuluta(p.id, 1);   // Durability.wiki "Bows": laukaus = 1 käyttö
        return { ok: true };
      },
      // Sängyn klikkaus (kp 22.12.): riittää, että yltää sänkyyn; hahmon ei tarvitse päästä sängyn ruutuun. Nukkuu, kunnes liikkuu.
      nuku: (c, p, teko) => {
        const este = voiToimia(p); if (este) return este;
        const s = sangyt().find(q => q.id === teko.sanky); if (!s) return { ok: false, syy: 'tuntematon_kohde' };
        if (MC5SIM.etaisyys(p, s) > MC5SIM.YLTYY.sanky) return { ok: false, syy: 'liian_kaukana' };
        if (ctx.vaihe().nimi !== 'night') return { ok: false, syy: 'vain_yolla' };   // Bed.wiki rivi 177
        if (hirvioLahella(s)) return { ok: false, syy: 'hirvioita' };   // Bed.wiki rivi 183
        const r = t(p.id); r.vuode = { id: s.id, x: p.x, y: p.y }; r.heratty = false; r.unessa = true; ctx.merkitse();
        return { ok: true };
      },
      // Respawn-nappi: vain kuolleelle, joka ei odota auttajaa.
      nouse: (c, p) => {
        if (!liittynyt(p.id)) return { ok: false, syy: 'ei_liittynyt' };
        const r = t(p.id);
        if (!r.kuollut) return { ok: false, syy: 'ei_kuollut' };
        if (r.maassa && auttajia(p.id) && !paivalla()) return { ok: false, syy: 'odottaa_auttajaa' };
        nouse(p.id, 'nouse');
        r.syntymaAsti = ctx.nyt + A.syntymaMs;
        return { ok: true };
      },
      herata: (c, p, teko) => {
        const este = voiToimia(p); if (este) return este;
        const id = Number(teko.kohde), q = ctx.pelaajat.get(id);
        if (!paikalla(q) || !liittynyt(id) || !t(id).kuollut) return { ok: false, syy: 'tuntematon_kohde' };
        if (MC5SIM.etaisyys(p, { x: q.x, y: q.y, z: q.z }) > MC5SIM.YLTYY.lyonti) return { ok: false, syy: 'liian_kaukana' };
        if (!A.ruoat.some(f => talous() && talous().ota(p.id, f, 1))) return { ok: false, syy: 'aineet_puuttuu' };
        nouse(id, 'kaveri');
        return { ok: true };
      },
    };

    // ---- nukkuminen: kaikki sängyt käytössä TAI kaikki hereillä olevat (ei idle) liittyneet sängyssä (kp 22.12. 06:01)
    const sangyt = () => (ctx.maailma ? ctx.maailma.paikat('sanky') : []);
    const sangyssa = (p, s) => p.x >= s.x && p.x < s.x + (s.sx || 1) && p.y >= s.y && p.y < s.y + (s.sy || 1);
    // Vahinko herättää (Bed.wiki rivi 219): herätetty ei nuku ennen kuin on käynyt pois sängystä ja palannut (= sängyn klikkaus uudelleen).
    const vuodeNyt = p => { const v = t(p.id).vuode; return v ? sangyt().find(s => s.id === v.id) || null : null; };
    const sangyssaNyt = p => !!vuodeNyt(p) || sangyt().some(s => sangyssa(p, s));
    const nukkuu = (p, s) => (sangyssa(p, s) || (vuodeNyt(p) || {}).id === s.id) && !t(p.id).heratty;
    // Hirviö lähellä (Bed.wiki rivi 183): 8 vaakaan, 5 pystyyn. Kaikki ctx.mobit.kaikki():n mobit ovat hirviöitä (eläimet ovat kalusteita).
    const hirvioLahella = p => (ctx.mobit && ctx.mobit.kaikki ? ctx.mobit.kaikki() : []).some(m =>
      Math.abs(m.x - p.x) <= A.lahelleVaaka && Math.abs(m.y - p.y) <= A.lahelleVaaka && Math.abs(m.z - p.z) <= A.lahelleKorkeus);
    const nukkuvat = () => {
      const S = sangyt(), P = mukana().filter(sijaittu);
      if (!S.length || !P.length) return false;
      if (S.every(s => P.some(p => nukkuu(p, s)))) return true;
      const hereilla = P.filter(p => !p.idle);
      return hereilla.length > 0 && hereilla.every(p => S.some(s => nukkuu(p, s)));
    };
    const nukkumisTikki = () => {
      const yo = ctx.vaihe().nimi === 'night';
      for (const p of mukana()) {
        const r = t(p.id);
        if (r.vuode && (!yo || p.x !== r.vuode.x || p.y !== r.vuode.y)) { r.vuode = null; ctx.merkitse(); }   // liikkuminen nostaa sängystä
        if (r.heratty && !sangyssaNyt(p)) r.heratty = false;
        if (r.unessa && (r.heratty || !sangyssaNyt(p))) r.unessa = false;
      }
      if (ctx.vaihe().nimi !== 'night' || !nukkuvat()) { nukkuuAlkaen = 0; return; }   // Bed.wiki rivi 177: vain yöllä
      const estetyt = mukana().filter(p => sijaittu(p) && sangyssaNyt(p) && !t(p.id).unessa && hirvioLahella(vuodeNyt(p) || p));
      if (estetyt.length) {   // "You may not rest now; there are monsters nearby" (Bed.wiki rivi 183), vain sänkyyn mennessä: nukkuvan herättää vasta vahinko (rivi 219)
        for (const p of estetyt) { const r = t(p.id); if (!r.eiLepoa) { r.eiLepoa = true; ctx.yksityinen(p.id, { e: 'ei_lepoa', syy: 'monsters_nearby' }); } }
        nukkuuAlkaen = 0; return;
      }
      for (const p of mukana()) { const r = t(p.id); r.eiLepoa = false; if (sangyssaNyt(p)) r.unessa = true; }
      if (!nukkuuAlkaen) { nukkuuAlkaen = ctx.nyt; return; }
      if (ctx.nyt - nukkuuAlkaen < A.nukkuuMs) return;
      nukkuuAlkaen = 0;
      ctx.hyppaaAamuun();
    };

    // ---- nälkä ja luonnollinen parantuminen (Food.wiki)
    const ruokaTikki = (id, r, dt) => {
      const paranee = r.hp < A.hp && (r.nalka >= A.parannusRaja || r.kylla > 0);
      const kylla = paranee && r.nalka >= A.nalka && r.kylla > 0;   // saturation boost (Food.wiki rivi 79)
      const nalkii = r.nalka <= 0 && r.hp > A.nalkaPohja;
      if (!paranee && !nalkii) { r.ajastin = 0; return; }
      r.ajastin += dt;
      if (r.ajastin < (kylla ? A.kyllaMs : A.ruokaMs)) return;
      r.ajastin = 0;
      if (paranee) { r.hp = Math.min(A.hp, r.hp + 1); uuvuta(r, A.uupumusParannus); ctx.merkitse(); }
      else osuma(id, 1, 'nalka');
    };

    const tikki = () => {
      for (const p of ctx.pelaajat.values()) {
        const r = tietueet.get(p.id); if (!r || !r.liittynyt) continue;
        if (!p.yhteys) { r.edellinen = null; continue; }   // poissa ollessa vaikutukset ja ajastimet eivät etene
        const dt = r.edellinen == null ? 0 : ctx.nyt - r.edellinen; r.edellinen = ctx.nyt;
        if (r.kuollut) {   // auttajaa odottava: aamu nostaa; jos auttaja lähtee tai kaatuu, hän saa Respawn-napin. Muut odottavat painallusta.
          if (r.maassa) { if (paivalla()) nouse(p.id, 'aamu'); else if (!auttajia(p.id)) { r.maassa = false; ctx.merkitse(); } }
          continue;
        }
        seuraaAsetta(p.id, r);
        vaikutusTikki(p.id, r, dt);
        ruokaTikki(p.id, r, dt);
      }
      nukkumisTikki();
      if (taulu && ctx.nyt - taulu.alku >= A.tauluMs) { taulu = null; ctx.merkitse(); }
    };

    const aamu = () => {
      for (const [id, r] of tietueet) { r.vuode = null; if (r.kuollut && r.maassa) nouse(id, 'aamu'); }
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
      // Ruoan sivuvaikutus. Sama vaikutus uudelleen ei kertaudu vaan aika alkaa alusta (Rotten_Flesh.wiki rivi 37); vahvempi taso syrjäyttää heikomman.
      vaikuta: (id, q) => {
        if (!elossa(id)) return;
        const r = t(id), v = r.vaikutukset || (r.vaikutukset = {});
        for (const laji of ['nalka', 'myrkky']) {
          const u = q[laji], nyk = v[laji]; if (!u || (nyk && (nyk.taso > u.taso || (nyk.taso === u.taso && nyk.ms > u.ms)))) continue;
          v[laji] = { taso: u.taso, ms: u.ms, tikit: nyk && nyk.taso === u.taso ? nyk.tikit || 0 : 0 };
        }
        ctx.merkitse();
      },
      // Uupumus muiden moduulien teoista (Food.wiki uupumustaulukko); laji, ei lukua, jotta luvut pysyvät tässä tiedostossa.
      uuvuta: (id, laji) => { const n = { louhinta: A.uupumusLouhinta, hyppy: A.uupumusHyppy }[laji]; if (n == null) throw new Error('pelaaja.uuvuta: tuntematon laji ' + laji); if (elossa(id)) { uuvuta(t(id), n); ctx.merkitse(); } },
      tietue: id => t(id),
    };

    return {
      api, teot, tikki, aamu,
      // Yhteyden katkeaminen (poistui) EI lopeta peliä: lyhyt verkkokatko tai palvelimen uudelleenkäynnistys ei pudota pelistä,
      //   ja paikalla() jättää yhteydettömän jo pois kohteista ja tilasta. Huoneesta lähtö = teko 'poistu' (1167-ydin.js lähettää sen).
      //   v5-suunnitelma kohta 6, testi-runko.js R8 ja R8b.
      tila: () => {
        const elama = [];
        for (const [id, r] of tietueet) if (r.liittynyt && paikalla(ctx.pelaajat.get(id))) elama.push([id, 1, r.hp, r.kuollut ? 1 : 0]);
        return { elama, tulostaulu: taulu };
      },
      oma: (c, id) => {
        const r = tietueet.get(id);
        return r && r.liittynyt ? Object.assign({ liittynyt: true, hp: r.hp, nalka: r.nalka, kylla: r.kylla, kuollut: r.kuollut, nousu: r.kuollut && !r.maassa, nukkuu: !!r.vuode },
            r.vaikutukset ? { vaikutukset: Object.keys(r.vaikutukset) } : null)
          : { liittynyt: false, hp: r ? r.hp : A.hp, nalka: r ? r.nalka : A.nalka, kylla: r ? r.kylla : A.kylla, kuollut: false, nousu: false, nukkuu: false };
      },
      tallenne: () => ({
        p: [...tietueet].map(([id, r]) => [id, r.hp, r.nalka, r.kylla, r.uupumus, r.liittynyt ? 1 : 0, r.kuollut ? 1 : 0, r.vaikutukset ? JSON.parse(JSON.stringify(r.vaikutukset)) : null, r.maassa ? 1 : 0]),
        k: [...kaadot].map(([id, k]) => [id, k.nimi, k.n]),
      }),
      palauta: (c, d) => {
        // kuollut palautuu kuolleena (ei koskaan 0 hp:llä elossa). Vanhassa tallenteessa ei ole maassa-kenttää: silloin kuollut odotti aina auttajaa.
        for (const [id, hp, nalka, kylla, uupumus, l, k, v, m] of (d && d.p) || []) Object.assign(t(id), { hp, nalka, kylla, uupumus, liittynyt: !!l, kuollut: !!k || !(hp > 0), maassa: (!!k || !(hp > 0)) && m !== 0, vaikutukset: v ? JSON.parse(JSON.stringify(v)) : null });
        for (const [id, nimi, n] of (d && d.k) || []) kaadot.set(id, { nimi, n });
      },
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
