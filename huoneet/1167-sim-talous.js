// Huone 1167, peli v5: tavarat, reppu, reseptit, louhinta, uuni, ruoka, kalastus ja soihdut (työ 6a). Isomorfinen: node require ja huoneskripti.
//   Ei DOMia eikä Date.now():ia: aika on ctx.nyt. Rajapinta clientille: re-lab tmp/minecraft/v5/talous-rajapinta.md.
//   Luvut: Minecraft Wiki (sivu ja rivi samalla rivillä, kopiot re-lab tmp/minecraft/*.wiki), v4 1167.js tai kp:n päätös.
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};

  const PAIKKOJA = 36;               // Inventory.wiki rivi 12: 27 varastopaikkaa + 9 pikapalkkia
  const PIKAPALKKI = 9;              // Inventory.wiki rivi 12: "9 hotbar slots" (indeksit 0..8)
  const PINO = 64;                   // Inventory.wiki rivi 14: "Most items stack up to 64"
  const VIEREEN = 1;                 // v4 1167.js ASETUS.viereen (kp:n pelit: peliesineitä käytetään viereisestä ruudusta)
  const ALOITUSSOIHTUJA = 1;         // v4 1167.js soihtujaAluksi (kp 06:36)
  const SOIHDUN_VALO = 14;           // Torch.wiki / v4 ASETUS.valo.soihtu
  const SULATUS_MS = 10000;          // Smelting.wiki rivi 9: 10 s (200 tikkiä) per esine
  const TAANTUMA = 2;                // Smelting.wiki (1.8, 14w04a): polttoaineen loppuessa edistyminen kelautuu kaksinkertaisella nopeudella
  const SYONTI_MS = 1600;            // Food.wiki rivi 627: 32 tikkiä (1,6 s)
  const NALKA_TAYSI = 20;            // Food.wiki: nälän enimmäisarvo 20; rivi 17: täydellä nälällä ei voi syödä
  const ODOTUS_MIN_S = 5, ODOTUS_MAX_S = 30;   // Fishing.wiki: "a random period between 5 and 30 seconds"
  const EI_TAIVASTA_KERROIN = 2;     // Fishing.wiki: ilman suoraa taivasta odotus noin kaksinkertainen
  const VETO_MIN_S = 1, VETO_MAX_S = 2;        // Fishing.wiki (Java): "evenly-distributed one to two seconds"
  const SIIMA_MAX = 32;              // Fishing.wiki: yli 32 palikan päässä kohosta koho ja siima katoavat
  const AVOVESI_SADE = 2;            // Fishing.wiki "open water": 5x4x5, 2 palikkaa vaakaan, 2 kerrosta ylös ja 2 alas

  const TYOKALUT = {                 // Breaking.wiki nopeudet; kaivuutaso: malmisivut (puu 1, kivi 2, rauta 3; kulta kaivaa kuin puu)
    wooden_pickaxe: { taso: 1, nopeus: 2 }, stone_pickaxe: { taso: 2, nopeus: 4 }, iron_pickaxe: { taso: 3, nopeus: 6 },
    golden_pickaxe: { taso: 1, nopeus: 12 }, diamond_pickaxe: { taso: 4, nopeus: 8 },
  };
  // Käyttökerrat (Java). Durability.wiki rivit 188-196 ja Sword.wiki taulukko: puu 59, kivi 131, rauta 250, kulta 32, timantti 1561
  //   (Stone_Sword.wiki infoboksi sanoo 130; käytössä 131). Bow.wiki rivi 15: 384. Fishing_Rod.wiki rivi 7: 64.
  const KESTO = {
    wooden_pickaxe: 59, stone_pickaxe: 131, iron_pickaxe: 250, golden_pickaxe: 32, diamond_pickaxe: 1561,
    wooden_sword: 59, stone_sword: 131, iron_sword: 250, golden_sword: 32, diamond_sword: 1561, bow: 384, fishing_rod: 64,
  };
  // Palikan rikkominen: hakku 1 käyttö, miekka 2 (Durability.wiki rivit 118-119 ja 137-139).
  const palikkaKulutus = t => (/_pickaxe$/.test(t || '') ? 1 : /_sword$/.test(t || '') ? 2 : 0);
  // Asetetun palikan poiminta. Uuni: Hardness_values.lua 'furnace' 3,5 ja Furnace.wiki rivi 22 (vain hakulla itse takaisin).
  //   Työpöytä: Hardness_values.lua 'crafting table' 2,5 ja Crafting_Table.wiki rivi 16 (käsinkin; kirves nopeuttaisi, pelissä ei ole).
  const ASETETUT = { furnace: { taso: 1, hakku: true, kovuus: 3.5 }, crafting_table: { taso: 0, hakku: false, kovuus: 2.5 } };
  const YKSITTAIN = new Set(['wooden_pickaxe', 'stone_pickaxe', 'iron_pickaxe', 'golden_pickaxe', 'diamond_pickaxe', 'wooden_sword', 'stone_sword', 'iron_sword', 'golden_sword', 'diamond_sword',
    'bow', 'fishing_rod', 'leather_boots', 'water_bottle', 'enchanted_book', 'saddle']);   // Inventory.wiki rivi 14: kestävyyttä käyttävät eivät pinoudu; muut esinesivujen mukaan
  const pino = t => (YKSITTAIN.has(t) ? 1 : PINO);

  // Louhittavat: kovuus Hardness_values.lua; hakku = hakku nopeuttaa; taso = vaadittu kaivuutaso (0 = käsin saa); n = pudotus [min, max].
  const malmi = (tavara, taso, n = [1, 1], kovuus = 3) => ({ tavara, taso, n, kovuus, hakku: true, katoaa: true });
  const MALMIT = {                   // typeId: huoneen bc_stone-värit (v5-työ 6 spec)
    5656: malmi('coal', 1),                          // Coal_Ore.wiki rivi 12: puuhakku
    5652: malmi('raw_iron', 2),                      // Iron_Ore.wiki rivi 11: kivihakku
    5658: malmi('raw_gold', 3),                      // Gold_Ore.wiki rivi 11: rautahakku
    5661: malmi('redstone', 3, [4, 5]),              // Redstone_Ore.wiki rivi 28: rautahakku, 4-5
    5654: malmi('lapis_lazuli', 2, [4, 9]),          // Lapis_Lazuli_Ore.wiki rivi 28: kivihakku, 4-9
    5655: malmi('diamond', 3),                       // Diamond_Ore.wiki rivi 10: rautahakku
    5664: malmi('emerald', 3),                       // Emerald_Ore.wiki rivi 29: rautahakku
    5653: Object.assign(malmi('amethyst_shard', 0, [4, 4], 1.5), { kasin: 2 }),   // Amethyst_Cluster.wiki rivi 32 ja 165: hakulla 4, muuten 2
  };
  const MUKULAKIVI = { tavara: 'cobblestone', taso: 1, n: [1, 1], kovuus: 2, hakku: true, katoaa: false };   // Cobblestone.wiki rivi 18; ei katoa (K5)
  const PUU = { tavara: 'oak_log', taso: 0, n: [1, 1], kovuus: 2, hakku: false, katoaa: false };              // Hardness_values.lua log = 2; ei katoa (K5)

  // Reseptit (Crafting.wiki ja esinesivujen Crafting-ruudukot). poyta = ruudukko ei mahdu 2x2:een (Crafting.wiki).
  // Nuoli (Arrow.wiki: piikivi + tikku + sulka) puuttuu: huoneessa ei ole soraa eikä muuta piikiven lähdettä (orkku: resepti vain jos lähde on).
  const resepti = (id, n, aineet, poyta) => ({ id, ulos: id, n, aineet, poyta });
  const RESEPTIT = [
    resepti('oak_planks', 4, { oak_log: 1 }, false), resepti('stick', 4, { oak_planks: 2 }, false), resepti('crafting_table', 1, { oak_planks: 4 }, false),
    resepti('torch', 4, { coal: 1, stick: 1 }, false),
    { id: 'torch_charcoal', ulos: 'torch', n: 4, aineet: { charcoal: 1, stick: 1 }, poyta: false },   // Charcoal.wiki rivi 9: soihtuun kuten hiili
    resepti('furnace', 1, { cobblestone: 8 }, true), resepti('bow', 1, { stick: 3, string: 3 }, true),
    resepti('fishing_rod', 1, { stick: 3, string: 2 }, true),
  ];
  for (const [aine, etu] of [['oak_planks', 'wooden'], ['cobblestone', 'stone'], ['iron_ingot', 'iron'], ['gold_ingot', 'golden'], ['diamond', 'diamond']]) {
    RESEPTIT.push(resepti(etu + '_pickaxe', 1, { [aine]: 3, stick: 2 }, true), resepti(etu + '_sword', 1, { [aine]: 2, stick: 1 }, true));
  }

  const SULATUS = { raw_iron: 'iron_ingot', raw_gold: 'gold_ingot', raw_porkchop: 'cooked_porkchop', raw_beef: 'cooked_beef', raw_mutton: 'cooked_mutton', raw_chicken: 'cooked_chicken', raw_cod: 'cooked_cod', raw_salmon: 'cooked_salmon', oak_log: 'charcoal' };   // Smelting.wiki (tukki -> puuhiili: rivit 298-301)
  // Polttoaineet: montako esinettä yksi riittää sulattamaan.
  const POLTTO = { coal: 8 /* Coal.wiki rivi 42 */, charcoal: 8 /* Charcoal.wiki, Fuel: 8 esinettä */, oak_planks: 1.5 /* Planks.wiki rivi 142 */, oak_log: 1.5 /* Log.wiki rivi 343 */, crafting_table: 1.5 /* Crafting_Table.wiki rivi 53 */, stick: 0.5 /* Stick.wiki rivi 53 */ };

  const ruoka = (nalka, kyllaisyys) => ({ nalka, kyllaisyys });   // Food.wiki: Food hunger values ja Food saturation values -taulukot
  const RUUAT = {
    cooked_porkchop: ruoka(8, 12.8), cooked_beef: ruoka(8, 12.8), cooked_chicken: ruoka(6, 7.2), cooked_mutton: ruoka(6, 9.6), cooked_salmon: ruoka(6, 9.6),
    cooked_cod: ruoka(5, 6), bread: ruoka(5, 6), apple: ruoka(4, 2.4), rotten_flesh: ruoka(4, 0.8), raw_beef: ruoka(3, 1.8), raw_porkchop: ruoka(3, 1.8),
    raw_chicken: ruoka(2, 1.2), raw_mutton: ruoka(2, 1.2), raw_cod: ruoka(2, 0.4), raw_salmon: ruoka(2, 0.4), pufferfish: ruoka(1, 0.2), tropical_fish: ruoka(1, 0.2),
  };
  // Sivuvaikutukset: p = todennäköisyys. Hunger_(effect).wiki "Causes"-taulukko; Pufferfish_(item).wiki rivit 12-14 (Nausea on pelkkä näkymäefekti, ei tehty).
  const VAIKUTUKSET = {};
  VAIKUTUKSET.rotten_flesh = { p: 0.8, nalka: { taso: 1, ms: 30000 } };
  VAIKUTUKSET.raw_chicken = { p: 0.3, nalka: { taso: 1, ms: 30000 } };
  VAIKUTUKSET.pufferfish = { p: 1, nalka: { taso: 3, ms: 15000 }, myrkky: { taso: 2, ms: 60000 } };

  // Fishing.wiki "Default catch possibilities in Java Edition": luokan paino ja luokan sisäiset painot.
  const roska = (p, n = 1) => ({ p, n });
  const SAALIS = {
    kala: { paino: 85, tavarat: { raw_cod: 60, raw_salmon: 25, pufferfish: 13, tropical_fish: 2 } },
    roska: { paino: 10, tavarat: { lily_pad: roska(17), bone: roska(10), bowl: roska(10), leather: roska(10), leather_boots: roska(10), rotten_flesh: roska(10), tripwire_hook: roska(10), water_bottle: roska(10), stick: roska(5), string: roska(5), fishing_rod: roska(2), ink_sac: roska(1, 10) } },
    aarre: { paino: 5, tavarat: { bow: 1, enchanted_book: 1, fishing_rod: 1, name_tag: 1, nautilus_shell: 1, saddle: 1 } },   // kukin 1/6
  };

  MC5SIM.talous = { RESEPTIT, SULATUS, POLTTO, RUUAT, SAALIS, TYOKALUT, KESTO, VAIKUTUKSET, PINO: pino, PIKAPALKKI, PAIKKOJA };

  const kopio = o => JSON.parse(JSON.stringify(o));
  const painotettu = (lista, rnd) => { let r = rnd() * lista.reduce((s, [, p]) => s + p, 0); for (const [k, p] of lista) { r -= p; if (r < 0) return k; } return lista[lista.length - 1][0]; };

  // ---- reppu: taulukko, jossa 36 x (null | { t, n })
  const maaraRepussa = (paikat, t) => paikat.reduce((s, q) => s + (q && q.t === t ? q.n : 0), 0);
  const lisaaReppuun = (paikat, t, n) => {   // ensin vajaat pinot, sitten tyhjät paikat (pikapalkki ensin); palauttaa mahtuneet
    let jaljella = n;
    for (const q of paikat) if (jaljella > 0 && q && q.t === t && q.n < pino(t)) { const k = Math.min(jaljella, pino(t) - q.n); q.n += k; jaljella -= k; }
    for (let i = 0; i < paikat.length && jaljella > 0; i++) if (!paikat[i]) { const k = Math.min(jaljella, pino(t)); paikat[i] = { t, n: k }; jaljella -= k; }
    return n - jaljella;
  };
  const otaRepusta = (paikat, t, n) => {   // kaikki tai ei mitään; varastosta ensin, käsi viimeisenä mahdollisimman pitkään
    if (maaraRepussa(paikat, t) < n) return false;
    for (let i = paikat.length - 1; i >= 0 && n > 0; i--) { const q = paikat[i]; if (!q || q.t !== t) continue; const k = Math.min(n, q.n); q.n -= k; n -= k; if (!q.n) paikat[i] = null; }
    return true;
  };

  MC5SIM.moduulit.talous = ctx => {
    const reput = new Map();      // id -> { p: paikat, v: valittu, aloitus: aloitussoihtu annettu }
    let soihdut = [], asetetut = [], seuraava = 1;
    const uunit = new Map();      // kohde (merkkijono) -> { sisaan, polttoaine, tulos, palo, edistyma, kello }
    const louhitut = new Set();   // louhittujen malmien kaluste-id:t (palaavat aamulla)
    const louhinnat = new Map(), syonnit = new Map(), kohot = new Map(), kadenValot = new Map();   // kesken olevat teot (eivät säily)
    let tunnettuMaailma = null;

    const uusiReppu = () => ({ p: Array(PAIKKOJA).fill(null), v: 0, aloitus: false });
    const reppu = id => { let q = reput.get(id); if (!q) reput.set(id, q = uusiReppu()); return q; };
    const lue = id => reput.get(id) || uusiReppu();
    const kasi = id => { const q = lue(id), s = q.p[q.v]; return s ? s.t : null; };
    const elossa = id => !(ctx.pelaaja && ctx.pelaaja.elossa && !ctx.pelaaja.elossa(id));
    const liittynyt = id => !(ctx.pelaaja && ctx.pelaaja.liittynyt && !ctx.pelaaja.liittynyt(id));

    const api = {
      anna: (id, tavara, n = 1) => { const k = lisaaReppuun(reppu(id).p, tavara, n); if (k) ctx.merkitse(); return k; },
      ota: (id, tavara, n = 1) => { const ok = otaRepusta(reppu(id).p, tavara, n); if (ok) ctx.merkitse(); return ok; },
      maara: (id, tavara) => maaraRepussa(lue(id).p, tavara),
      kasi,
      // Kädessä olevan työkalun kuluminen; paikan kenttä kulunut = käytetyt kerrat (puuttuu = uusi, myös vanhassa tallenteessa). Loppuun kulunut katoaa.
      kuluta: (id, n = 1) => {
        const q = reppu(id), s = q.p[q.v]; if (!s || !KESTO[s.t] || !(n > 0)) return;
        s.kulunut = (s.kulunut || 0) + n;
        if (s.kulunut >= KESTO[s.t]) q.p[q.v] = null;
        ctx.merkitse();
      },
      // Mobien ja eläinten saalis suoraan tappajalle (orkku 22.12.). Paikkaa (x, y, z) ei käytetä: maahan putoavia tavaroita ei ole.
      pudota: (x, y, z, tavara, n = 1, tappaja = null) => { if (tappaja != null) saa(tappaja, tavara, n); },
      piilotetut: () => [...louhitut],
      varusta: id => varusta(id),   // 1167-sim-pelaaja.js liity (Play-nappi): sama kuin arkku antaa
    };
    const saa = (id, tavara, n) => {
      const k = api.anna(id, tavara, n);
      if (k) ctx.yksityinen(id, { e: 'saatu', tavara, n: k });
      if (k < n) ctx.yksityinen(id, { e: 'taynna', tavara, n: n - k });
    };

    // Liittyjän varusteet (arkku ja liity): puumiekka, jos ei ole miekkaa; aloitussoihtu kerran.
    const varusta = id => {
      const q = reppu(id);
      if (!q.p.some(s => s && s.t.endsWith('_sword'))) saa(id, 'wooden_sword', 1);   // v4: arkku antaa miekan, jos ei ole
      if (!q.aloitus) { q.aloitus = true; saa(id, 'torch', ALOITUSSOIHTUJA); }
    };

    // ---- paikat ja etäisyydet
    const kaluste = (lajit, id) => { const M = ctx.maailma; if (!M) return null; for (const laji of lajit) { const k = M.paikat(laji).find(q => String(q.id) === String(id)); if (k) return Object.assign({ laji }, k); } return null; };
    // Palikan louhinta ja käyttö: silmästä kohteeseen enintään MC5SIM.YLTYY.kaytto (4,5; 1167-sim.js). Asettaminen pysyy viereisessä ruudussa (uusiRuutu).
    const yltaa = (p, k) => MC5SIM.etaisyys(p, { x: k.x, y: k.y, z: k.z, sx: k.sx, sy: k.sy }) <= MC5SIM.YLTYY.kaytto;
    const korkeus = () => (ctx.maailma && ctx.maailma.Z) || 0;
    // Maahan isketyn olion taso: seisontapaikka, joka on lähimpänä pelaajan korkeutta.
    const lattia = (x, y, pz) => { const z0 = Math.floor(pz); for (let d = 0; d <= korkeus(); d++) for (const z of d ? [z0 + d, z0 - d] : [z0]) if (z >= 0 && ctx.maailma.seisoo(x, y, z, 1)) return z; return null; };
    const varattu = (x, y) => soihdut.some(s => s.x === x && s.y === y) || asetetut.some(a => a.x === x && a.y === y) ||
      ['malmi', 'kivi', 'puu', 'uuni', 'arkku', 'sanky', 'elain', 'hamahakki', 'soihtu'].some(l => ctx.maailma.paikat(l).some(k => x >= k.x && x < k.x + (k.sx || 1) && y >= k.y && y < k.y + (k.sy || 1)));
    // Ruudussa tai sen yllä on vettä ennen ensimmäistä palikkaa: lattia() löytää veden alta onton tason, jossa esine ei näy (soihtu 31,11).
    const vedenAlla = (x, y, z) => { for (let k = z; k < korkeus(); k++) { const a = ctx.maailma.aine(x, y, k); if (a === 1) break; if (a === 2) return true; } return false; };
    const uusiRuutu = (p, t) => {   // viereinen (ei oma) vapaa ruutu, jossa on lattia -> { x, y, z } tai syy
      const x = Number(t.x), y = Number(t.y);
      if (!Number.isInteger(x) || !Number.isInteger(y)) return { syy: 'virhe_parametri' };
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) > VIEREEN || (x === p.x && y === p.y)) return { syy: 'ei_vieressa' };
      if (varattu(x, y)) return { syy: 'ruutu_varattu' };
      const z = lattia(x, y, p.z);
      if (z != null && vedenAlla(x, y, z)) return { syy: 'vedessa' };   // Wiki "Torch": ei veteen; pöytä ja uuni samoin
      return z == null ? { syy: 'ruutu_varattu' } : { x, y, z };
    };

    // ---- reseptit
    const poytaVieressa = p => !!p && p.x != null && asetetut.some(a => a.tavara === 'crafting_table' && yltaa(p, a));
    const kokeileResepti = (id, p, r) => {   // { paikat } jos onnistuu, muuten { syy }
      if (r.poyta && !poytaVieressa(p)) return { syy: 'tyopoyta_puuttuu' };
      const paikat = kopio(lue(id).p);
      for (const [t, n] of Object.entries(r.aineet)) if (!otaRepusta(paikat, t, n)) return { syy: 'aineet_puuttuu' };
      return lisaaReppuun(paikat, r.ulos, r.n) === r.n ? { paikat } : { syy: 'reppu_taynna' };
    };

    // ---- uuni
    const sulaa = u => !!(u.sisaan && SULATUS[u.sisaan.t] && (!u.tulos || (u.tulos.t === SULATUS[u.sisaan.t] && u.tulos.n < pino(u.tulos.t))));
    const vahenna = (u, k) => { if (!--u[k].n) u[k] = null; };
    const sytyta = u => { u.palo += POLTTO[u.polttoaine.t] * SULATUS_MS; vahenna(u, 'polttoaine'); ctx.merkitse(); };
    const edista = (u, nyt) => {   // uunin tila hetkeen nyt; tikin pituus ei vaikuta tulokseen
      while (u.kello < nyt) {
        const dt = nyt - u.kello;
        if (!sulaa(u)) { u.palo = Math.max(0, u.palo - dt); u.edistyma = 0; u.kello = nyt; break; }   // liekki palaa loppuun, vaikka uuni on tyhjä
        if (u.palo <= 0) {
          if (!u.polttoaine) { u.edistyma = Math.max(0, u.edistyma - TAANTUMA * dt); u.kello = nyt; break; }
          sytyta(u);
        }
        const d = Math.min(dt, u.palo, SULATUS_MS - u.edistyma);
        u.kello += d; u.palo -= d; u.edistyma += d;
        if (u.edistyma >= SULATUS_MS) {
          const t = SULATUS[u.sisaan.t]; u.tulos = { t, n: (u.tulos ? u.tulos.n : 0) + 1 }; vahenna(u, 'sisaan'); u.edistyma = 0; ctx.merkitse();
        }
      }
      if (sulaa(u) && u.palo <= 0 && u.polttoaine) sytyta(u);
    };
    const uuniKohde = id => asetetut.find(a => a.tavara === 'furnace' && a.id === id) || kaluste(['uuni'], id);
    const uuniOma = u => ({ sisaan: u.sisaan, polttoaine: u.polttoaine, tulos: u.tulos,
      loppuu: u.palo > 0 ? u.kello + u.palo : null, valmis: u.palo > 0 && sulaa(u) ? u.kello + SULATUS_MS - u.edistyma : null });

    // ---- asetetun työpöydän ja uunin poiminta: palikka itse (jos työkalu riittää) ja uunin sisältö suoraan reppuun (maahan putoavia ei ole)
    const poiminnanTavarat = (a, itse) => {
      const u = uunit.get(a.id); if (u) edista(u, ctx.nyt);
      return (itse ? [{ t: a.tavara, n: 1 }] : []).concat(u ? [u.sisaan, u.polttoaine, u.tulos].filter(Boolean) : []);
    };
    const mahtuu = (id, tavarat) => { const paikat = kopio(lue(id).p); return tavarat.every(q => lisaaReppuun(paikat, q.t, q.n) === q.n); };

    // ---- keskeneräiset teot
    const lopetaLouhinta = id => { const l = louhinnat.get(id); if (!l) return; louhinnat.delete(id); ctx.tapahtuma({ e: 'halkeama', id, kaluste: l.kaluste, vaihe: null }); };
    const poistaKoho = id => { if (kohot.delete(id)) ctx.tapahtuma({ e: 'koho', id, pois: true }); };
    const sammutaKasi = id => { if (kadenValot.delete(id) && ctx.maailma) ctx.maailma.lahde('kasi:' + id, null); };
    const keskeyta = id => { lopetaLouhinta(id); syonnit.delete(id); poistaKoho(id); };
    const soihtuValo = s => { if (ctx.maailma) ctx.maailma.lahde('soihtu:' + s.x + ',' + s.y, { x: s.x, y: s.y, z: s.z, taso: SOIHDUN_VALO }); };

    // ---- kalastus
    const ilmaa = a => a === 0 || a === 3;   // kartan aine: 0 ilma, 3 varjokatto (liikkeelle ilmaa; v5-suunnitelma kohta 5)
    const vedenPinta = (x, y) => { for (let z = korkeus() - 1; z >= 0; z--) if (ctx.maailma.aine(x, y, z) === 2 && ilmaa(ctx.maailma.aine(x, y, z + 1))) return z; return null; };   // ylin vesiruutu, jonka yllä ilmaa (myös katon alla)
    const taivasNakyy = k => { for (let z = k.z + 1; z < korkeus(); z++) { const a = ctx.maailma.aine(k.x, k.y, z); if (a === 1 || a === 3) return false; } return true; };   // 3 varjokatto: ei taivasta
    const avovesi = k => {
      for (let dz = -(AVOVESI_SADE - 1); dz <= AVOVESI_SADE; dz++) for (let dx = -AVOVESI_SADE; dx <= AVOVESI_SADE; dx++) for (let dy = -AVOVESI_SADE; dy <= AVOVESI_SADE; dy++)
        { const a = ctx.maailma.aine(k.x + dx, k.y + dy, k.z + dz); if (dz > 0 ? !ilmaa(a) : a !== 2) return false; }
      return true;
    };
    const uusiOdotus = k => { k.vaihe = 'odottaa'; delete k.asti; k.t = ctx.nyt + (ODOTUS_MIN_S + ctx.rnd() * (ODOTUS_MAX_S - ODOTUS_MIN_S)) * 1000 * (taivasNakyy(k) ? 1 : EI_TAIVASTA_KERROIN); };
    const siimanPituus = (p, k) => Math.hypot(k.x - p.x, k.y - p.y, k.z - (p.z || 0));
    const nosta = (id, k) => {
      const luokat = ['kala', 'roska'].concat(avovesi(k) ? ['aarre'] : []);   // aarre vain avovedestä (Fishing.wiki)
      const luokka = painotettu(luokat.map(l => [l, SAALIS[l].paino]), ctx.rnd);
      const tavara = painotettu(Object.entries(SAALIS[luokka].tavarat).map(([t, q]) => [t, typeof q === 'number' ? q : q.p]), ctx.rnd);
      const q = SAALIS[luokka].tavarat[tavara];
      saa(id, tavara, (typeof q === 'object' && q.n) || 1);
    };

    // ---- teot
    const teko = (fn, vaatiiLiittymisen = true) => (c, p, t) => {
      // ctx.pelaaja.elossa = liittynyt ja ei kuollut (1167-sim-pelaaja.js), joten liittymätön ei ole "kuollut" (arkku = liittyminen)
      if (vaatiiLiittymisen && !liittynyt(p.id)) return { ok: false, syy: 'ei_liittynyt' };
      if (liittynyt(p.id) && !elossa(p.id)) return { ok: false, syy: 'kuollut' };
      if (p.x == null || p.y == null) return { ok: false, syy: 'ei_sijaintia' };
      const syy = fn(p, t);
      if (syy) return { ok: false, syy };
      ctx.merkitse(); return { ok: true };
    };
    const teot = {
      arkku: teko((p, t) => {
        const k = kaluste(['arkku'], t.kaluste);
        // kartta, jossa ei ole arkkuja (tai karttaa ei ole vielä): arkkua ei voi tarkistaa -> kelpaa, kuten rungon tynkä (työ 3:n testit nojaavat tähän)
        if (!k && ctx.maailma && ctx.maailma.paikat('arkku').length) return 'tuntematon_kohde';
        if (k && !yltaa(p, k)) return 'ei_vieressa';
        varusta(p.id);
        if (ctx.pelaaja && ctx.pelaaja.liita) ctx.pelaaja.liita(p.id);
      }, false),
      valitse: teko((p, t) => {
        if (!Number.isInteger(t.paikka) || t.paikka < 0 || t.paikka >= PIKAPALKKI) return 'virhe_parametri';
        const q = reppu(p.id); if (q.v !== t.paikka) { q.v = t.paikka; keskeyta(p.id); }
      }),
      siirra: teko((p, t) => {
        const ok = i => Number.isInteger(i) && i >= 0 && i < PAIKKOJA;
        if (!ok(t.mista) || !ok(t.mihin)) return 'virhe_parametri';
        const q = reppu(p.id), ennen = kasi(p.id), a = q.p[t.mista];
        q.p[t.mista] = q.p[t.mihin]; q.p[t.mihin] = a;
        if (kasi(p.id) !== ennen) keskeyta(p.id);
      }),
      tee: teko((p, t) => {
        const r = RESEPTIT.find(q => q.id === t.resepti); if (!r) return 'tuntematon_resepti';
        const tulos = kokeileResepti(p.id, p, r); if (tulos.syy) return tulos.syy;
        reppu(p.id).p = tulos.paikat;
      }),
      louhi: teko((p, t) => {
        if (t.loppu) { lopetaLouhinta(p.id); return; }
        const a = asetetut.find(q => q.id === t.kaluste);
        const k = a || kaluste(['malmi', 'kivi', 'puu'], t.kaluste);
        const b = a ? ASETETUT[a.tavara] : k && (k.laji === 'puu' ? PUU : k.laji === 'kivi' ? MUKULAKIVI : MALMIT[k.typeId]);
        if (!b) return 'tuntematon_kohde';
        if (louhitut.has(k.id)) return 'louhittu';
        if (!yltaa(p, k)) return 'ei_vieressa';
        lopetaLouhinta(p.id);
        const tyokalu = TYOKALUT[kasi(p.id)];
        const saaliin = b.taso === 0 || !!(tyokalu && tyokalu.taso >= b.taso);
        const nopeus = saaliin && b.hakku && tyokalu ? tyokalu.nopeus : 1;
        if (a && !mahtuu(p.id, poiminnanTavarat(a, saaliin))) return 'reppu_taynna';
        // Breaking.wiki: kovuus * 1,5 (sopiva työkalu) tai * 5, jaettuna työkalun nopeudella
        louhinnat.set(p.id, { kaluste: k.id, k, a, b, kasi: kasi(p.id), saaliin, hakulla: !!tyokalu, alku: ctx.nyt, kesto: b.kovuus * (saaliin ? 1.5 : 5) / nopeus * 1000, vaihe: -1 });
      }),
      soihtu: teko((p, t) => {
        if (!ctx.maailma) return 'tuntematon_kohde';
        if (t.pois) {
          const i = soihdut.findIndex(s => s.x === t.x && s.y === t.y); if (i < 0) return 'tuntematon_kohde';
          if (!yltaa(p, soihdut[i])) return 'ei_vieressa';
          if (!api.anna(p.id, 'torch', 1)) return 'reppu_taynna';
          const [s] = soihdut.splice(i, 1); ctx.maailma.lahde('soihtu:' + s.x + ',' + s.y, null); return;
        }
        if (kasi(p.id) !== 'torch') return 'ei_kadessa';
        const r = uusiRuutu(p, t); if (r.syy) return r.syy;
        const q = reppu(p.id); vahenna(q.p, q.v);
        soihdut.push(r); soihtuValo(r);
      }),
      aseta: teko((p, t) => {
        if (t.tavara !== 'crafting_table' && t.tavara !== 'furnace') return 'ei_voi';
        if (!ctx.maailma) return 'tuntematon_kohde';
        if (kasi(p.id) !== t.tavara) return 'ei_kadessa';
        const r = uusiRuutu(p, t); if (r.syy) return r.syy;
        const q = reppu(p.id); vahenna(q.p, q.v);
        asetetut.push({ id: 'a' + seuraava++, tavara: t.tavara, x: r.x, y: r.y, z: r.z });
      }),
      uuni: teko((p, t) => {
        const k = uuniKohde(t.kohde); if (!k) return 'tuntematon_kohde';
        if (!yltaa(p, k)) return 'ei_vieressa';
        const avain = String(t.kohde);
        let u = uunit.get(avain); if (!u) uunit.set(avain, u = { sisaan: null, polttoaine: null, tulos: null, palo: 0, edistyma: 0, kello: ctx.nyt });
        edista(u, ctx.nyt);
        if (t.ota !== undefined) {
          if (!['tulos', 'sisaan', 'polttoaine'].includes(t.ota)) return 'virhe_parametri';
          const s = u[t.ota]; if (!s) return 'aineet_puuttuu';
          const m = api.anna(p.id, s.t, s.n); if (!m) return 'reppu_taynna';
          s.n -= m; if (!s.n) u[t.ota] = null;
          return;
        }
        // tarkistetaan kaikki ennen kuin mitään siirretään
        const laitot = [['sisaan', t.sisaan, SULATUS], ['polttoaine', t.polttoaine, POLTTO]].filter(([, a]) => a);
        for (const [paikka, a, sallitut] of laitot) {
          if (!Number.isInteger(a.n) || a.n <= 0) return 'virhe_parametri';
          if (!sallitut[a.tavara]) return 'ei_voi';
          const s = u[paikka]; if (s && s.t !== a.tavara) return 'ei_voi';
          if ((s ? s.n : 0) + a.n > pino(a.tavara)) return 'ei_voi';
          if (api.maara(p.id, a.tavara) < a.n) return 'aineet_puuttuu';
        }
        for (const [paikka, a] of laitot) { api.ota(p.id, a.tavara, a.n); u[paikka] = { t: a.tavara, n: (u[paikka] ? u[paikka].n : 0) + a.n }; }
        edista(u, ctx.nyt);
      }),
      syo: teko((p, t) => {
        if (t.loppu) { syonnit.delete(p.id); return; }
        const tavara = kasi(p.id); if (!tavara) return 'ei_kadessa';
        if (!RUUAT[tavara]) return 'ei_voi';
        const r = ctx.pelaaja && ctx.pelaaja.tietue ? ctx.pelaaja.tietue(p.id) : null;   // työ 5: tietue(id).nalka
        if (r && r.nalka >= NALKA_TAYSI) return 'nalka_taynna';
        syonnit.set(p.id, { tavara, alku: ctx.nyt, kesto: SYONTI_MS });
      }),
      onki: teko((p, t) => {
        if (t.veda) {
          const k = kohot.get(p.id); if (!k) return 'ei_kohoa';
          if (k.vaihe === 'nykays' && ctx.nyt <= k.asti) { api.kuluta(p.id, 1); nosta(p.id, k); }   // Fishing.wiki rivit 481-482
          poistaKoho(p.id); return;
        }
        const h = t.heita; if (!h || !Number.isInteger(h.x) || !Number.isInteger(h.y)) return 'virhe_parametri';
        if (kasi(p.id) !== 'fishing_rod') return 'ei_kadessa';
        if (kohot.has(p.id)) return 'koho_vedessa';
        const z = ctx.maailma ? vedenPinta(h.x, h.y) : null; if (z == null) return 'ei_vetta';
        const k = { x: h.x, y: h.y, z };
        if (siimanPituus(p, k) > SIIMA_MAX) return 'liian_kaukana';
        uusiOdotus(k); kohot.set(p.id, k);
        ctx.tapahtuma({ e: 'koho', id: p.id, x: k.x, y: k.y, z: k.z });
      }),
    };

    const jatkaLouhintaa = (id, l) => {
      const p = ctx.pelaajat.get(id);
      if (!p || !p.yhteys || !elossa(id) || !yltaa(p, l.k) || kasi(id) !== l.kasi || louhitut.has(l.kaluste) || (l.a && !asetetut.includes(l.a))) return lopetaLouhinta(id);
      const osa = (ctx.nyt - l.alku) / l.kesto;
      if (osa < 1) {   // Breaking.wiki: 10 halkeamavaihetta (0..9)
        const vaihe = Math.floor(osa * 10);
        if (vaihe !== l.vaihe) { l.vaihe = vaihe; ctx.tapahtuma({ e: 'halkeama', id, kaluste: l.kaluste, vaihe }); }
        return;
      }
      lopetaLouhinta(id);
      if (!l.saaliin) {   // syy heti, kun palikka hajoaa ilman saalista (kp 22.12. 21.56); hakku ja nimi louhintataulukoista
        const hakku = l.b.taso > 1 ? Object.keys(TYOKALUT).find(t => TYOKALUT[t].taso === l.b.taso) : 'pickaxe';
        const nimi = l.a ? l.a.tavara : l.b.katoaa ? l.b.tavara.replace(/^raw_/, '') + ' ore' : l.b.tavara;
        ctx.yksityinen(id, { e: 'tyokalu_puuttuu', tyokalu: hakku, nimi });
      }
      if (l.a) {
        const tavarat = poiminnanTavarat(l.a, l.saaliin);
        if (!mahtuu(id, tavarat)) { for (const q of tavarat) ctx.yksityinen(id, { e: 'taynna', tavara: q.t, n: q.n }); return; }   // mitään ei katoa: palikka jää paikalleen
        asetetut.splice(asetetut.indexOf(l.a), 1); uunit.delete(l.a.id);
        api.kuluta(id, palikkaKulutus(l.kasi));   // ennen saaliin lisäystä: kulutus osuu kädessä olleeseen
        for (const q of tavarat) saa(id, q.t, q.n);
        if (ctx.pelaaja && ctx.pelaaja.uuvuta) ctx.pelaaja.uuvuta(id, 'louhinta');
        ctx.tapahtuma({ e: 'louhittu', id, kaluste: l.kaluste, piiloon: true });
        ctx.merkitse(); return;
      }
      api.kuluta(id, palikkaKulutus(l.kasi));
      if (l.saaliin) {
        const [a, b] = l.b.kasin && !l.hakulla ? [l.b.kasin, l.b.kasin] : l.b.n;
        saa(id, l.b.tavara, a + Math.floor(ctx.rnd() * (b - a + 1)));
      }
      if (l.b.katoaa) { louhitut.add(l.kaluste); if (ctx.maailma) ctx.maailma.piilota(l.kaluste, true); }
      if (ctx.pelaaja && ctx.pelaaja.uuvuta) ctx.pelaaja.uuvuta(id, 'louhinta');   // Food.wiki uupumus: palikan rikkominen
      ctx.tapahtuma({ e: 'louhittu', id, kaluste: l.kaluste, piiloon: l.b.katoaa });
      ctx.merkitse();
    };

    return {
      api, teot,
      tikki: () => {
        const M = ctx.maailma, nyt = ctx.nyt;
        if (M !== tunnettuMaailma) {   // uusi kartta (tai tallenteen jälkeen ensimmäinen tikki): piilot ja valot takaisin
          tunnettuMaailma = M; kadenValot.clear();
          if (M) {
            // aiemmin veden alle asetetut pois (omistajaa ei ole tallessa, joten niitä ei voi palauttaa kenellekään)
            const kuivat = q => !vedenAlla(q.x, q.y, q.z);
            if (!soihdut.every(kuivat) || !asetetut.every(kuivat)) { soihdut = soihdut.filter(kuivat); asetetut = asetetut.filter(kuivat); ctx.merkitse(); }
            for (const id of louhitut) M.piilota(id, true); soihdut.forEach(soihtuValo);
          }
        }
        for (const [id, l] of [...louhinnat]) jatkaLouhintaa(id, l);
        for (const u of uunit.values()) edista(u, nyt);
        for (const [id, s] of [...syonnit]) {
          if (!elossa(id) || kasi(id) !== s.tavara) { syonnit.delete(id); continue; }
          if (nyt - s.alku < s.kesto) continue;
          syonnit.delete(id);
          const q = reppu(id); vahenna(q.p, q.v);
          const r = RUUAT[s.tavara];
          if (ctx.pelaaja && ctx.pelaaja.ruoki) ctx.pelaaja.ruoki(id, r.nalka, r.kyllaisyys);
          const v = VAIKUTUKSET[s.tavara]; if (v && ctx.pelaaja && ctx.pelaaja.vaikuta && ctx.rnd() < v.p) ctx.pelaaja.vaikuta(id, v);
          ctx.tapahtuma({ e: 'syo', id }); ctx.yksityinen(id, { e: 'syoty', tavara: s.tavara }); ctx.merkitse();
        }
        for (const [id, k] of [...kohot]) {
          const p = ctx.pelaajat.get(id);
          if (!p || !p.yhteys || !elossa(id) || kasi(id) !== 'fishing_rod' || siimanPituus(p, k) > SIIMA_MAX) { poistaKoho(id); continue; }
          if (k.vaihe === 'odottaa' && nyt >= k.t) {
            k.vaihe = 'nykays'; k.asti = nyt + (VETO_MIN_S + ctx.rnd() * (VETO_MAX_S - VETO_MIN_S)) * 1000;
            ctx.tapahtuma({ e: 'nykays', id, x: k.x, y: k.y, z: k.z });
          } else if (k.vaihe === 'nykays' && nyt > k.asti) uusiOdotus(k);
        }
        // kädessä oleva soihtu valaisee ja seuraa pelaajaa
        if (M) for (const [id, p] of ctx.pelaajat) {
          if (!p.yhteys || p.x == null || !elossa(id) || kasi(id) !== 'torch') { sammutaKasi(id); continue; }
          const avain = p.x + ',' + p.y + ',' + p.z;
          if (kadenValot.get(id) !== avain) { kadenValot.set(id, avain); M.lahde('kasi:' + id, { x: p.x, y: p.y, z: p.z, taso: SOIHDUN_VALO }); }
        }
      },
      tila: () => {
        return { soihdut: soihdut.map(s => ({ x: s.x, y: s.y, z: s.z })), asetetut: asetetut.map(a => Object.assign({}, a)), piilotetut: [...louhitut] };   // kädessä oleva tavara: kokoaja lukee ctx.talous.kasi() -> pelaajat[].kasi
      },
      oma: (c, id) => {
        const q = lue(id), p = ctx.pelaajat.get(id), l = louhinnat.get(id), s = syonnit.get(id), k = kohot.get(id), lahella = {};
        if (p && p.x != null) for (const [avain, u] of uunit) { const kohde = uuniKohde(avain); if (kohde && yltaa(p, kohde)) lahella[avain] = uuniOma(u); }
        return kopio({
          paikat: q.p, valittu: q.v,
          voi: liittynyt(id) && elossa(id) ? RESEPTIT.filter(r => !kokeileResepti(id, p, r).syy).map(r => r.id) : [],
          louhinta: l ? { kaluste: l.kaluste, alku: l.alku, kesto: l.kesto } : null,
          syonti: s || null,
          kalastus: k ? { vaihe: k.vaihe, x: k.x, y: k.y, z: k.z, asti: k.asti } : null,
          uunit: lahella,
        });
      },
      poistui: (c, p) => { keskeyta(p.id); sammutaKasi(p.id); },
      aamu: () => {
        if (ctx.maailma) for (const id of louhitut) ctx.maailma.piilota(id, false);
        louhitut.clear(); ctx.merkitse();
      },
      tallenne: () => kopio({ reput: [...reput], soihdut, asetetut, seuraava, uunit: [...uunit], louhitut: [...louhitut] }),
      palauta: (c, data) => {
        if (!data) return;
        const d = kopio(data);
        for (const [id, q] of d.reput || []) reput.set(id, q);
        soihdut = d.soihdut || []; asetetut = d.asetetut || []; seuraava = d.seuraava || 1;
        for (const [avain, u] of d.uunit || []) uunit.set(avain, u);
        for (const id of d.louhitut || []) louhitut.add(id);
      },
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
