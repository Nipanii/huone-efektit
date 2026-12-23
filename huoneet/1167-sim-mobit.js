// Huone 1167, peli v5: mobit (synty, zombi, luuranko, creeper, hämähäkki, nuolet, räjähdys, eläimet). Työ 3.
//   Isomorfinen (node require / huoneskripti): ei DOMia, ei Date.now():ia, satunnaisuus vain ctx.rnd():stä.
// Suunnitelma: re-lab tmp/minecraft/v5-suunnitelma.md (3.1, 3.2, 3.5), työmääräys v5-tyo-3-mobit.md. Luvut: Minecraft Wiki (Java, Normal).
// Julkinen tila: mobit: [[id, laji, x,y,z, tx,ty,tz, alku, kesto, tila, suunta, hp]] · piilotetutElaimet: [kalusteId]
//   (viestimuodot.md: kaadetut eläimet kuuluvat `piilotetut`-listaan. Oma avain, koska kokoaja yhdistää moduulien tilat Object.assignilla
//   ja `piilotetut` ylikirjoittaisi talouden listan: kokoajan pitää liittää nämä kaksi listaa.)
// Tapahtumat: nuoli {lahto,kohde,alku,kesto} · rajahdys {x,y,z,voima} · osuma {id,maara} · sihina {id} · kuoli {id,laji,tappaja}
//   · pudotus {id: pelaaja, tavara, n, x,y,z} · elain {kaluste, piiloon}
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};

  // Nopeus: Wikissä ei ole kelvollista muunnosta mobin speed-arvosta (Attribute.wiki "43 x" antaisi zombille 9,9 palikkaa/s).
  //   Orkku 22.12.: zombi = v4:n askelVali 800-1400 ms/ruutu (zombit-jaettu.js ASETUS.askelVali) keskiarvo, muut Wikin speed-arvojen suhteessa.
  const ZOMBI_ASKEL_MS = 1100, ZOMBI_SPEED = 0.23;   // Zombie.wiki rivi 17: speed 0.23

  const ASETUS = {
    ylaraja: 8,          // kp 30.10.2026 (huone 684): enintään 8 vihamielistä yhtä aikaa. Wikin kaava (Mob_spawning rivi 551): 70 * 16 / 289 = 3,9 -> 3
    lajit: {
      // hp, vahinko, speed, koko: mobien .wiki-sivujen infobox. paino: Plains.wiki rivit 48-52 (Java). korkeus = ruutuja (työ 2 kohta 2).
      zombi:    { hp: 20, speed: ZOMBI_SPEED, korkeus: 2, korkeusP: 1.95, leveys: 0.6, paino: 95, seuraa: 35, vahinko: 3, pudotus: [['rotten_flesh', 0, 2]] },
      //           Zombie.wiki rivit 9, 13, 14, 115, 151
      luuranko: { hp: 20, speed: 0.25, korkeus: 2, korkeusP: 1.99, leveys: 0.6, paino: 100, seuraa: 16, vahinko: [3, 5], pudotus: [['bone', 0, 2], ['arrow', 0, 2]] },
      //           Skeleton.wiki rivit 9-30, 81-82, 93
      creeper:  { hp: 20, speed: 0.25, korkeus: 2, korkeusP: 1.7, leveys: 0.6, paino: 100, seuraa: 16, pudotus: [['gunpowder', 0, 2]] },
      //           Creeper.wiki rivit 24, 27, 56, 70
      hamahakki:{ hp: 16, speed: 0.3, korkeus: 1, korkeusP: 0.9, leveys: 1.4, paino: 100, seuraa: 16, vahinko: 2, kiipeaa: true, pudotus: [['string', 0, 2]] },
      //           Spider.wiki rivit 9-12, 58, 69, 71
      // Vauvazombi: Zombie.wiki rivi 16 (korkeus 0,98, leveys 0,49), 17 (speed 0,345), 39 ja 75 (5 % zombeista). Ei omaa painoa: arvotaan zombin tilalle.
      vauvazombi: { hp: 20, speed: 0.345, korkeus: 1, korkeusP: 0.98, leveys: 0.49, paino: 0, seuraa: 35, vahinko: 3, pudotus: [['rotten_flesh', 0, 2]] },
    },
    // Metsän hämähäkit (kp 23.12. 01:46 "hämähäkit ei liiku ollenkaan"; 22.12. "add some spiders to the woods"): oikeat mobit, koti
    //   entisten koristekalusteiden ruuduissa [x, y, z] (huonekopio nitro/data/huoneet/1167-kopio.json). Vaeltavat kotinsa lähellä
    //   (vaellus.vaaka/pysty), myös päivällä ja ilman liittyneitä, kun huoneesta on yhteys. Eivät häviä; tapettu palaa aamulla.
    //   Eivät vie paikkaa ylarajasta, elleivät jahtaa pelaajaa.
    kotihamahakit: [[57, 49, 1], [15, 8, 9], [12, 14, 10], [9, 10, 10], [32, 12, 7], [50, 8, 8]],
    vauva: 0.05,         // Zombie.wiki rivit 39 ja 75
    // Vaeltelu: Mob.wiki rivi 32 (vaeltelevat, jos pelaaja on 32 palikan sisällä). Luvut, joita Wikissä ei ole: Mojang 1.21.1 -pelijar + viralliset mappingit:
    //   RandomStrollGoal interval 120 tikkiä, kohde +-10 vaakaan ja +-7 pystyyn; RandomPos 10 arvontaa; Monster.getWalkTargetValue suosii pimeää.
    //   nopeus = WaterAvoidingRandomStrollGoalin kerroin (Zombie, AbstractSkeleton 1,0; Creeper, Spider 0,8).
    vaellus: { pelaajaSade: 32, valiTikkeja: 120, vaaka: 10, pysty: 7, arvontoja: 10, nopeus: { zombi: 1, vauvazombi: 1, luuranko: 1, creeper: 0.8, hamahakki: 0.8 } },
    // Luurangon liike ampuessa: Skeleton.wiki rivi 106 (kiertää; perääntyy, jos pelaaja on alle 4 palikan päässä), rivi 107 (lähestyy, jos >= 14).
    //   Pelijar 1.21.1: RangedBowAttackGoal aloittaa sivuliikkeen 20 tikin näköyhteyden jälkeen ja kääntää suunnan 20 tikin välein tn 0,3;
    //   MoveControl.strafe: nopeuskerroin 0,25 ja syöte 0,5 + 0,5 -> askel sqrt(0,5) x kävelyvauhti (speed 0,25).
    sivuliike: { perauntyy: 4, lahestyy: 14, alkuMs: 1000, kaantoMs: 1000, kaantoTn: 0.3, nopeus: Math.SQRT1_2 },
    // Hyppy: Spider.wiki rivi 69 (hyppää läheltä). Pelijar 1.21.1: LeapAtTargetGoal etäisyys 2..4, maassa, tn 1/3 joka 2. tikki, vaakanopeus 0,4, pystynopeus 0,4.
    //   Lentorata: Entity.wiki rivit 325-358 (paikka, painovoima 0,08, vastus pysty 0,98 ja vaaka 0,91; maasta lähtiessä vaaka x kitka 0,6).
    hyppy: { min: 2, max: 4, tn: 1 / 3, tarkistusMs: 100, vaaka: 0.4, pysty: 0.4, g: 0.08, vastusPysty: 0.98, vastusVaaka: 0.91, kitka: 0.6 },
    ryhma: 4,            // Mob_spawning "Pack spawn size": 4 yritystä ryhmää kohti
    hajonta: 6,          // Mob_spawning "Pack spawning": siirtymä +-5 kolmiojakaumana = rnd(6) - rnd(6)
    syntyEtaisyys: 24,   // Mob_spawning rivi 743: ei pelaajaa 24 palikan sisällä
    syntyValo: 7,        // Mob_spawning rivi 783: sisäinen taivaanvalo <= satunnainen 0..7, lohkovalo 0
    nousuMs: 1000,       // v4 nousuMs = zombit-jaettu.js alkuTaukoMs 1000 (kp hyväksyi 06:12)
    ruumisMs: 1400,      // zombit-jaettu.js ASETUS.ase.ruumisMs
    immuuniMs: 500,      // Damage.wiki "Invulnerability timer": 10 tikkiä
    lyontiMs: 1000,      // Melee_attack.wiki rivi 413: "Most mobs perform one melee attack per second"
    lyontiEtaisyys: 1,   // viereinen ruutu, kuten v4 1167.js ASETUS.viereen
    tyonto: 1.552,       // lyönnin perustyöntö palikkoina ilman lumousta: minecraft.wiki "Knockback (enchantment)"
    jousi: { jannitysMs: 1000, valiMs: 3000, kantama: 15, nopeus: 1.6 },
    //       Bow.wiki rivi 13: täysi veto 1 s · Skeleton.wiki rivi 95: 15 palikkaa, 3 s välein · nopeus 1,6 palikkaa/tikki: Java AbstractSkeleton
    //       performRangedAttack shoot(..., 1.6F, ...) (orkku 22.12.; Arrow.wiki rivi 87:n 3 on pelaajan täysi veto)
    nuoli: { vastus: 0.99, silma: 1.5 },   // Arrow.wiki rivi 79 drag · Player.wiki: silmät 1,62 palikkaa (ruutumallissa ylemmän ruudun keskikohta)
    creeper: { sade: 3, peru: 7, sytytysMs: 1500, voima: 3 },   // Creeper.wiki rivit 72, 254-255
    pelaaja: { korkeusP: 1.8, leveys: 0.6, korkeus: 2 },        // Player.wiki rivi 27
    neutraaliValo: 11,   // Spider.wiki rivi 65: vihamielinen, kun valo <= 11
    aurinkoValo: 11,     // Skeleton.wiki rivi 133: ei pala, jos sunlight level <= 11 (Zombie.wiki rivi 179 sanoo 14: raportin kysymys)
    aurinkoAste: 15,     // Skeleton.wiki rivi 131: aurinko yli 15 astetta
    paloMs: 1000,        // v4 1167.js palaaMs-perustelu, Wiki "Fire": 1 hp sekunnissa
    haviaminen: { lahella: 32, kaukana: 128, odotusMs: 30000, valoisaOdotusMs: 10000, valoisa: 12, todennakoisyys: 1 / 800 },
    //       Mob_spawning rivit 1386 ja 1397
    elaimet: [
      // [luokkanimen osa, laji, hp, pudotus]: Pig.wiki rivit 20, 84 · Sheep.wiki rivit 78, 240 · Chicken.wiki rivit 15, 102 · Cow.wiki rivit 16, 80 (kopiossa ei lehmää)
      // koko = [leveys, korkeus] (hitbox, Java): Chicken.wiki rivi 20 · Sheep.wiki rivi 82 · Pig.wiki rivi 25 · Cow.wiki rivi 20
      [/chicken/i, 'kana', 4, ['raw_chicken', 1, 1], [0.4, 0.7]],
      [/sheep/i, 'lammas', 8, ['raw_mutton', 1, 2], [0.9, 1.3]],
      [/pig/i, 'sika', 10, ['raw_porkchop', 1, 3], [0.9, 0.9]],
      [/(^|_)cow|^bsstonino_furni1002$/i, 'lehma', 10, ['raw_beef', 1, 3], [0.9, 1.4]],
      // koristehämähäkki: kaluste, ei liiku eikä hyökkää. Spider.wiki rivit 6 (16 hp), 11 (koko), 58 (string 0-2); hämähäkinsilmää pelissä ei ole.
      [/^hp_spider$/i, 'koristehamahakki', 16, ['string', 0, 2], [1.4, 0.9]],
    ],
    // vaiheiden pituudet tikin laskentaan: Wiki "Daylight cycle" (sama kuin 1167-sim.js)
    kierto: [['day', 600], ['dusk', 90], ['night', 420], ['dawn', 90]],
  };

  // Hypyn lento tasamaalla: tikit ja vaakamatka (Entity.wiki rivit 325-358).
  const lento = () => {
    const H = ASETUS.hyppy; let x = 0, y = 0, vx = H.vaaka, vy = H.pysty, tikit = 0;
    do { x += vx; y += vy; vy = (vy - H.g) * H.vastusPysty; vx *= H.vastusVaaka * (tikit ? 1 : H.kitka); tikit++; } while (y > 0);
    return { tikit, matka: x };
  };

  // Päivän tikki 0..24000, päivänvalo-osuus ja taivaankulma: samat kaavat kuin huoneet/1167-taivas.js.
  const tikkiVaiheesta = v => { let alku = 0; for (const [n, s] of ASETUS.kierto) { if (n === v.nimi) return (alku + Math.max(0, Math.min(1, v.osa || 0)) * s) * 20; alku += s; } return 0; };
  const pehmea = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const valoOsuus = t => t < 12000 ? 1 : t < 13800 ? 1 - pehmea((t - 12000) / 1800) : t < 22200 ? 0 : pehmea((t - 22200) / 1800);
  const kulma = t => { const m1 = (((t - 6000) / 24000) % 1 + 1) % 1, m4 = (((t - 6000) / 6000) % 4 + 4) % 4; return (1 - Math.cos(Math.PI * m1) + m4) * 60; };
  const aurinkoYlhaalla = t => { const a = ((kulma(t) % 360) + 360) % 360; return Math.min(a, 360 - a) < 90 - ASETUS.aurinkoAste; };

  // Näköyhteys: käydään läpi kaikki palikkaruudut pisteestä a pisteeseen b (x/y: ruudun keskipiste = kokonaisluku).
  //   Sääntö kuten Kupla-shooterissa (kp 22.12. "ota se logiikka siitä"; shooter-1.15.2.user.js:906 ja 987-1000: kohde vain, jos säde ei
  //   pysähdy esteeseen sitä ennen), tässä palikkaruutuina ja korkeus huomioiden. Palauttaa janan osuuden 0..1 ensimmäiseen esteeseen tai null.
  const esteeseen = (M, a, b) => {
    const p = [a.x + 0.5, a.y + 0.5, a.z], q = [b.x + 0.5, b.y + 0.5, b.z];
    const c = p.map(Math.floor), loppu = q.map(Math.floor), askel = [0, 0, 0], seur = [Infinity, Infinity, Infinity], vali = [Infinity, Infinity, Infinity];
    for (let i = 0; i < 3; i++) {
      const d = q[i] - p[i]; if (!d) continue;
      askel[i] = d > 0 ? 1 : -1; vali[i] = Math.abs(1 / d); seur[i] = (d > 0 ? c[i] + 1 - p[i] : p[i] - c[i]) * vali[i];
    }
    for (let t = 0;;) {
      if (M.peittaa ? M.peittaa(c[0], c[1], c[2], p, q) : M.aine(c[0], c[1], c[2]) === 1) return t;
      if (c[0] === loppu[0] && c[1] === loppu[1] && c[2] === loppu[2]) return null;
      const i = seur[0] <= seur[1] ? (seur[0] <= seur[2] ? 0 : 2) : (seur[1] <= seur[2] ? 1 : 2);
      if (seur[i] > 1) return null;
      t = seur[i]; c[i] += askel[i]; seur[i] += vali[i];
    }
  };
  const vapaa = (M, a, b) => esteeseen(M, a, b) === null;

  // Explosion.wiki "Exposure": näytepisteet hitboxissa, osuus niistä joihin räjähdyksen keskipisteestä on suora viiva.
  const altistus = (M, keski, kohde, leveys, korkeus) => {
    let nakyy = 0, kaikki = 0;
    const sx = 1 / (2 * leveys + 1), sy = 1 / (2 * korkeus + 1);
    for (let fx = 0; fx <= 1; fx += sx) for (let fy = 0; fy <= 1; fy += sy) for (let fz = 0; fz <= 1; fz += sx) {
      kaikki++;
      if (vapaa(M, keski, { x: kohde.x + (fx - 0.5) * leveys, y: kohde.y + (fz - 0.5) * leveys, z: kohde.z + fy * korkeus })) nakyy++;
    }
    return nakyy / kaikki;
  };
  // Explosion.wiki "Damage" rivit 38-57 (Normal = perusarvo)
  const rajahdysVahinko = (etaisyys, alt, voima) => {
    if (etaisyys > 2 * voima) return 0;
    const i = (1 - etaisyys / (2 * voima)) * alt;
    return Math.floor((i * i + i) / 2 * 7 * (2 * voima) + 1);
  };

  MC5SIM.moduulit.mobit = ctx => {
    const A = ASETUS;
    const mobit = new Map();      // id -> mobi (muisti; suunnitelma P6)
    const nuolet = [];
    const elaimet = new Map();    // kalusteId -> { hp, kuollut }  (levylle)
    const kuolleetKodit = new Set();   // tapettujen kotihämähäkkien kodit aamuun asti (levylle tallenteeseen id:nä -1 - koti)
    let seuraavaId = 1;

    const M = () => ctx.maailma;
    const rndInt = n => Math.floor(ctx.rnd() * n);
    const valilta = (a, b) => a + rndInt(b - a + 1);
    const ruutu = q => ({ x: Math.round(q.x), y: Math.round(q.y), z: Math.floor(q.z + 0.01) });
    const etaisyys = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const osa = (m, nyt) => m.kesto > 0 ? Math.min(1, Math.max(0, (nyt - m.alku) / m.kesto)) : 1;
    const liikkuu = m => m.tx !== m.x || m.ty !== m.y || m.tz !== m.z;
    // Missä mobi nyt on (ruutuina): askeleen puolivälin jälkeen kohderuudussa.
    const paikka = m => liikkuu(m) && ctx.nyt - m.alku >= m.askelMs / 2 ? { x: m.tx, y: m.ty, z: m.tz } : { x: m.x, y: m.y, z: m.z };
    const elossa = () => [...mobit.values()].filter(m => m.kuoli === null);
    // Kaksi mobia ei mene päällekkäin (Minecraft työntää ne erilleen: Mob.wiki "pushed"): ruutu on varattu sille, joka seisoo siinä tai on
    //   menossa siihen. Lähtöruutu vapautuu heti, joten jonossa voi kulkea perässä, mutta paikkoja ei voi vaihtaa läpi.
    const varattu = (m, laji, p) => elossa().some(o => o !== m && o.tx === p.x && o.ty === p.y
      && o.tz < p.z + A.lajit[laji].korkeus && p.z < o.tz + A.lajit[o.laji].korkeus);
    const vaiheNyt = () => { const t = tikkiVaiheesta(ctx.vaihe()); return { t, k: valoOsuus(t) }; };
    const valo = (p, k) => M().valo(p.x, p.y, p.z, k);
    const huoneessa = () => [...ctx.pelaajat.values()].filter(p => p.yhteys && p.x !== null).map(ruutu);
    const liittynytPaikalla = () => !!ctx.pelaaja && [...ctx.pelaajat.values()].some(p => p.yhteys && ctx.pelaaja.liittynyt(p.id));
    const kohteet = () => {
      const lista = ctx.pelaaja ? ctx.pelaaja.kohteet() : [];
      return lista.map(q => typeof q === 'number' ? ctx.pelaajat.get(q) : q).filter(p => p && p.x !== null && p.x !== undefined).map(p => Object.assign(ruutu(p), { id: p.id }));
    };
    const silma = (p, korkeus) => ({ x: p.x, y: p.y, z: p.z + korkeus - 0.5 });   // ylimmän ruudun keskikohta
    const nakee = (p, korkeus, t) => vapaa(M(), silma(p, korkeus), silma(t, A.pelaaja.korkeus));
    const suuntaan = (dx, dy, oletus) => {   // Habbon suunnat: 0 = y-, 2 = x+, 4 = y+, 6 = x-
      const sx = Math.sign(dx), sy = Math.sign(dy);
      const s = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].findIndex(([a, b]) => a === sx && b === sy);
      return s < 0 ? oletus : s;
    };

    // ---- eläimet (kalusteita, eivät liiku) ----
    const elainPaikat = () => (M() ? M().paikat('elain') : []);
    const elainTiedot = kalusteId => {
      const q = elainPaikat().find(a => a.id === kalusteId); if (!q) return null;
      const laji = A.elaimet.find(([re]) => re.test(String(q.luokka || q.type || ''))); if (!laji) return null;
      let tila = elaimet.get(kalusteId); if (!tila) elaimet.set(kalusteId, tila = { hp: laji[2], kuollut: false, immuuniAsti: 0, viimeVahinko: 0 });
      return { kalusteId, laji: laji[1], maxHp: laji[2], pudotus: laji[3], x: q.x, y: q.y, z: Math.floor(q.z + 0.01), tila };
    };
    const elain = kalusteId => {
      const q = elainTiedot(kalusteId); if (!q || q.tila.kuollut) return null;
      return { id: 'e' + kalusteId, laji: q.laji, x: q.x, y: q.y, z: q.z, hp: q.tila.hp };
    };

    // ---- vahinko ja kuolema ----
    const pudota = (p, tappaja, tavara, n) => {   // saalis suoraan tappajalle (orkku 22.12.)
      if (!n || tappaja == null || !ctx.talous) return;
      if (ctx.talous.anna) ctx.talous.anna(tappaja, tavara, n); else ctx.talous.pudota(p.x, p.y, p.z, tavara, n, tappaja);
      ctx.tapahtuma({ e: 'pudotus', id: tappaja, tavara, n, x: p.x, y: p.y, z: p.z });
    };
    // Damage.wiki "Invulnerability timer": 10 tikin ajan vain aiempaa suurempi isku vaikuttaa, ja siitä vain erotus.
    const immuuni = (q, maara) => {
      if (ctx.nyt < q.immuuniAsti) {
        if (maara <= q.viimeVahinko) return 0;
        const ero = maara - q.viimeVahinko; q.viimeVahinko = maara; return ero;
      }
      q.immuuniAsti = ctx.nyt + A.immuuniMs; q.viimeVahinko = maara; return maara;
    };
    const kuole = (m, tappaja) => {
      const p = paikka(m);
      m.x = m.tx = p.x; m.y = m.ty = p.y; m.z = m.tz = p.z;
      if (m.koti !== undefined) { kuolleetKodit.add(m.koti); ctx.merkitse(); }
      m.hp = 0; m.kuoli = ctx.nyt; m.tila = 'kuolee'; m.alku = ctx.nyt; m.kesto = A.ruumisMs;
      ctx.tapahtuma({ e: 'kuoli', id: m.id, laji: m.laji, tappaja: tappaja == null ? null : tappaja });
      if (tappaja != null) {
        if (ctx.pelaaja && ctx.pelaaja.kaato) ctx.pelaaja.kaato(tappaja);
        for (const [tavara, a, b] of A.lajit[m.laji].pudotus) pudota(p, tappaja, tavara, valilta(a, b));
      }
    };
    // Työntö lyöjästä poispäin lähimpään kahdeksasta suunnasta: lähin ruutumäärä 1,552 palikkaan (suoraan 2, viistoon 1). Seinä, aita,
    //   nousu tai toinen mobi pysäyttää; reunalta pudotaan kuten askeleessa. Kesto = osuman suoja-aika (Knockback.wiki rivi 19), ei askelta.
    const tyonna = (m, lyoja) => {
      const a = paikka(m), x = a.x - lyoja.x, y = a.y - lyoja.y;
      const [sx, sy] = x || y ? (s => [Math.round(Math.cos(s)), Math.round(Math.sin(s))])(Math.round(Math.atan2(y, x) / (Math.PI / 4)) * (Math.PI / 4)) : [0, 0];
      let p = a;
      for (let i = Math.round(A.tyonto / (Math.hypot(sx, sy) || Infinity)); i > 0; i--) {
        const n = M().naapurit(p, { korkeus: A.lajit[m.laji].korkeus }).find(q => q.x === p.x + sx && q.y === p.y + sy && q.z <= p.z);
        if (!n || varattu(m, m.laji, n)) break;
        p = n;
      }
      m.x = a.x; m.y = a.y; m.z = a.z; m.tx = p.x; m.ty = p.y; m.tz = p.z; m.alku = ctx.nyt; m.askelMs = m.kesto = A.immuuniMs;
      m.tyonto = liikkuu(m); m.hyppy = false; m.jumi = null; m.seur = null; m.polku = null;
      if (m.tyonto) { m.tila = 'kavelee'; m.syntyi = Math.min(m.syntyi, ctx.nyt - A.nousuMs); }
    };
    const vahinko = (mobId, maara, lahdeId, lyoja) => {
      if (!(maara > 0)) return false;
      const m = mobit.get(mobId);
      if (m) {
        if (m.kuoli !== null) return false;
        const suojassa = ctx.nyt < m.immuuniAsti;   // suoja-aikana ei työntöä (Knockback.wiki rivi 19)
        const d = immuuni(m, maara); if (!d) return false;
        m.hp -= d;
        if (lahdeId != null) m.provosoitu = lahdeId;   // Spider.wiki rivi 65: hyökkää valoisassakin, jos sitä lyödään
        ctx.tapahtuma({ e: 'osuma', id: m.id, maara: d });
        if (m.hp <= 0) kuole(m, lahdeId); else if (lyoja && !suojassa) tyonna(m, lyoja);
        ctx.merkitse(); return true;
      }
      if (typeof mobId !== 'string' || mobId[0] !== 'e') return false;
      const q = elainTiedot(Number(mobId.slice(1))); if (!q || q.tila.kuollut) return false;
      const d = immuuni(q.tila, maara); if (!d) return false;
      q.tila.hp -= d;
      ctx.tapahtuma({ e: 'osuma', id: mobId, maara: d });
      if (q.tila.hp <= 0) {
        q.tila.hp = 0; q.tila.kuollut = true;
        M().piilota(q.kalusteId, true);
        ctx.tapahtuma({ e: 'elain', kaluste: q.kalusteId, piiloon: true });
        const [tavara, a, b] = q.pudotus; pudota(q, lahdeId, tavara, valilta(a, b));
      }
      ctx.merkitse(); return true;
    };

    // ---- nuolet ----
    // Lentoaika vastuksella (Arrow.wiki rivit 135-136): matka n tikissä = v * (1 - 0,99^n) / 0,01.
    const lentoMs = (matka, nopeus) => Math.max(1, Math.ceil(Math.log(1 - matka * (1 - A.nuoli.vastus) / nopeus) / Math.log(A.nuoli.vastus))) * 50;
    const kantoMatka = nopeus => nopeus / (1 - A.nuoli.vastus);   // fysiikan raja: matka, jota vastuksellinen nuoli ei ylitä
    // Generaattori: pisteitä lasketaan vain sinne asti, kunnes kutsuja katkaisee (huoneen reuna tai palikka).
    const viivaPisteet = function* (a, b) {
      const n = Math.max(1, Math.ceil(etaisyys(a, b) * 4));   // neljä näytettä palikkaa kohden (geometrian tarkkuus, ei raja)
      for (let i = 1; i <= n; i++) yield { x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n, z: a.z + (b.z - a.z) * i / n };
    };
    const ammuNuoli = ({ lahto, loppu, nopeus, vahinko: maara, ampuja, mobista }) => {
      // Lyhennetään huoneen reunaan tai ensimmäiseen esteeseen (palikka tai lasi); sama ruutukulku kuin näköyhteydessä.
      let u = 1;
      for (const [k, koko] of [['x', M().W], ['y', M().H]]) { const d = loppu[k] - lahto[k]; if (d) u = Math.min(u, ((d > 0 ? koko - 0.5 : -0.5) - lahto[k]) / d); }
      u = Math.max(0, u);   // lähtö jo kartan ulkopuolella: nuoli ei etene
      // este haetaan vain kartan sisäiseltä osalta: ruutukulku kaukaiseen pisteeseen ei saa kestää
      const t = esteeseen(M(), lahto, { x: lahto.x + (loppu.x - lahto.x) * u, y: lahto.y + (loppu.y - lahto.y) * u, z: lahto.z + (loppu.z - lahto.z) * u }); if (t !== null) u *= t;
      if (u < 1) u = Math.max(0, u - 0.001 / (etaisyys(lahto, loppu) || 1));   // 0.001 palikkaa: päätepiste jää esteen ulkopuolelle (liukuluku)
      const paate = u < 1 ? { x: lahto.x + (loppu.x - lahto.x) * u, y: lahto.y + (loppu.y - lahto.y) * u, z: lahto.z + (loppu.z - lahto.z) * u } : loppu;
      const matka = etaisyys(lahto, paate);
      if (matka >= kantoMatka(nopeus)) return null;
      const nuoli = { lahto, loppu: paate, nopeus, matka, kuljettu: 0, alku: ctx.nyt, kesto: matka ? lentoMs(matka, nopeus) : 50, vahinko: maara, ampuja, mobista };
      nuolet.push(nuoli);
      ctx.tapahtuma(Object.assign({ e: 'nuoli', lahto, kohde: paate, alku: nuoli.alku, kesto: nuoli.kesto }, mobista ? { ampuja } : {}));   // viestimuodot.md: ampuja = mobin id
      return nuoli;
    };
    // Pelaajan jousi (työ 5): nopeus palikkaa/tikki, kohde = mobId tai suunta = { x, y, z }.
    const nuoli = ({ lahto, kohde, suunta, nopeus = A.jousi.nopeus, vahinko: maara, ampuja }) => {
      if (!M() || !lahto || !(nopeus > 0)) return null;
      const alku = { x: lahto.x, y: lahto.y, z: lahto.z + A.nuoli.silma };
      let loppu = null;
      if (kohde !== undefined && kohde !== null && typeof kohde !== 'object') {
        const m = mobit.get(kohde), e = !m && typeof kohde === 'string' ? elain(Number(kohde.slice(1))) : null;
        if (m) { const p = paikka(m); loppu = { x: p.x, y: p.y, z: p.z + A.lajit[m.laji].korkeusP / 2 }; }
        else if (e) loppu = { x: e.x, y: e.y, z: e.z + 0.5 };
      } else if (kohde) loppu = { x: kohde.x, y: kohde.y, z: kohde.z };
      else if (suunta) {
        const l = Math.hypot(suunta.x, suunta.y, suunta.z || 0);
        if (l > 0) { const d = kantoMatka(nopeus) * 0.99 / l; loppu = { x: alku.x + suunta.x * d, y: alku.y + suunta.y * d, z: alku.z + (suunta.z || 0) * d }; }
      }
      if (!loppu) return null;
      return ammuNuoli({ lahto: alku, loppu, nopeus, vahinko: maara, ampuja, mobista: false });
    };
    // Nuoli etenee tikki kerrallaan; osuu ensimmäiseen, joka on juuri kuljetulla pätkällä. Palauttaa true, kun nuoli on poissa.
    const nuoliEtenee = n => {
      const tikkeja = (ctx.nyt - n.alku) / 50, perilla = ctx.nyt >= n.alku + n.kesto;
      const nyt = perilla ? n.matka : Math.min(n.matka, n.nopeus * (1 - Math.pow(A.nuoli.vastus, tikkeja)) / (1 - A.nuoli.vastus));
      const kohta = d => { const u = n.matka ? d / n.matka : 1; return { x: n.lahto.x + (n.loppu.x - n.lahto.x) * u, y: n.lahto.y + (n.loppu.y - n.lahto.y) * u, z: n.lahto.z + (n.loppu.z - n.lahto.z) * u }; };
      const ehdokkaat = n.mobista
        ? kohteet().map(t => ({ t, h: A.pelaaja.korkeus, osu: () => ctx.pelaaja.vahinko(t.id, n.vahinko, 'luuranko') }))
        : elossa().map(m => ({ t: paikka(m), h: A.lajit[m.laji].korkeus, osu: () => vahinko(m.id, n.vahinko, n.ampuja) }))
          .concat(elainPaikat().map(q => elain(q.id)).filter(Boolean).map(q => ({ t: q, h: 1, osu: () => vahinko(q.id, n.vahinko, n.ampuja) })));
      for (const p of viivaPisteet(kohta(n.kuljettu), kohta(nyt))) {
        const x = Math.round(p.x), y = Math.round(p.y);
        const osuma = ehdokkaat.find(c => c.t.x === x && c.t.y === y && p.z >= c.t.z && p.z < c.t.z + c.h);
        if (osuma) { osuma.osu(); return true; }
      }
      n.kuljettu = nyt; return perilla;
    };

    // ---- räjähdys (kalusteet ja kartta eivät muutu: kp) ----
    const rajahda = m => {
      const c = paikka(m), voima = A.creeper.voima, keski = { x: c.x, y: c.y, z: c.z };
      mobit.delete(m.id);
      ctx.tapahtuma({ e: 'rajahdys', x: c.x, y: c.y, z: c.z, voima });
      const isku = (t, leveys, korkeus) => { const d = etaisyys(c, t); return d > 2 * voima ? 0 : rajahdysVahinko(d, altistus(M(), keski, t, leveys, korkeus), voima); };
      for (const t of kohteet()) { const v = isku(t, A.pelaaja.leveys, A.pelaaja.korkeusP); if (v) ctx.pelaaja.vahinko(t.id, v, 'creeper'); }
      for (const o of elossa()) { const L = A.lajit[o.laji], v = isku(paikka(o), L.leveys, L.korkeusP); if (v) vahinko(o.id, v, null); }
      for (const q of elainPaikat()) { const e = elain(q.id); if (!e) continue; const v = isku(e, 0.9, 0.9); if (v) vahinko(e.id, v, null); }   // Pig.wiki koko 0,9 x 0,9
      ctx.merkitse();
    };

    // ---- synty ----
    const chunkit = () => { const out = []; for (let y = 0; y < M().H; y += 16) for (let x = 0; x < M().W; x += 16) out.push({ x, y }); return out; };
    const arvoLaji = () => {
      const lista = Object.entries(A.lajit).filter(([, l]) => l.paino > 0); let r = ctx.rnd() * lista.reduce((s, [, l]) => s + l.paino, 0);
      for (const [nimi, l] of lista) { if ((r -= l.paino) < 0) return nimi; }
      return lista[lista.length - 1][0];
    };
    const sopii = (laji, p, k, pelaajat) => {
      const L = A.lajit[laji], W = M();
      if (p.x < 0 || p.y < 0 || p.x >= W.W || p.y >= W.H || !W.seisoo(p.x, p.y, p.z, L.korkeus)) return false;
      if (pelaajat.some(q => etaisyys(q, p) < A.syntyEtaisyys)) return false;
      // vain pelialueelle (työ 2): maaston alle jäävään onttoon tasoon syntyneet söisivät ylärajan näkymättöminä
      // Kaikki lajit kävelijän alueelle: hämähäkin oma alue sisältää onton z0-tason (rajaton laskeutuminen, raportti-maailma.md).
      if (!W.pelialue(p.x, p.y, p.z)) return false;
      if (W.talossa && W.talossa(p.x, p.y, p.z)) return false;   // taloon ei synny (kp 22.12.: talo suojaa; Minecraftissa valaistu talo ei synnytä)
      if (laji === 'hamahakki') {   // Spider.wiki rivi 15: 3x1x3 tila, rivi 27: yläpuolella ei täyttä palikkaa
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const a = W.aine(p.x + dx, p.y + dy, p.z); if (a === 1 || a === 2) return false; }
        if (W.aine(p.x, p.y, p.z + 1) === 1) return false;
      }
      if (varattu(null, laji, p)) return false;
      const v = valo(p, k);
      return v.lohko === 0 && v.sisainen <= rndInt(A.syntyValo + 1);
    };
    const luo = (laji, p) => {
      const m = { id: seuraavaId++, laji, x: p.x, y: p.y, z: p.z, tx: p.x, ty: p.y, tz: p.z, alku: ctx.nyt, kesto: A.nousuMs, askelMs: 0,
        tila: 'nousee', syntyi: ctx.nyt, suunta: rndInt(8), hp: A.lajit[laji].hp, kuoli: null, kohde: null, provosoitu: null,
        lyontiAika: 0, ampumaAika: null, sihinaAlku: null, seur: null, polku: null, nahty: null, kiertoAika: 0, kierto: 1, hyppy: false, hyppyTarkistus: 0, palaa: false, paloAika: null, immuuniAsti: 0, viimeVahinko: 0, kaukanaAlku: null };
      mobit.set(m.id, m); ctx.merkitse();
      return m;
    };
    const synnyta = k => {
      if (!liittynytPaikalla()) return;
      const pelaajat = huoneessa(), W = M();
      for (const c of chunkit()) {
        let n = elossa().filter(m => m.koti === undefined || m.kohde !== null).length; if (n >= A.ylaraja) return;
        let x = c.x + rndInt(16), y = c.y + rndInt(16);
        if (x >= W.W || y >= W.H) continue;
        const ylin = W.pinta(x, y); if (ylin === null || ylin === undefined) continue;
        const z = rndInt(ylin + 1);   // Mob_spawning "Pack spawning": satunnainen korkeus pohjasta pinnan päälle
        const laji = arvoLaji();
        for (let i = 0; i < A.ryhma && n < A.ylaraja; i++) {
          x += rndInt(A.hajonta) - rndInt(A.hajonta); y += rndInt(A.hajonta) - rndInt(A.hajonta);
          const yksilo = laji === 'zombi' && ctx.rnd() < A.vauva ? 'vauvazombi' : laji;
          if (sopii(yksilo, { x, y, z }, k, pelaajat)) { luo(yksilo, { x, y, z }); n++; }
        }
      }
    };

    // ---- kotihämähäkit ----
    const kotiRuutu = i => ({ x: A.kotihamahakit[i][0], y: A.kotihamahakit[i][1], z: A.kotihamahakit[i][2] });
    // Kodin ruutu; jos siinä ei voi seistä (15,8: kaluste oli veden päällä), lähin pelialueen ruutu (korkeudeltaan lähin).
    const kotiPaikka = i => {
      const q = kotiRuutu(i), W = M(), h = A.lajit.hamahakki.korkeus;
      if (W.seisoo(q.x, q.y, q.z, h)) return q;
      for (let r = 1; r < Math.max(W.W, W.H); r++) {
        let paras = null;
        for (let x = q.x - r; x <= q.x + r; x++) for (let y = q.y - r; y <= q.y + r; y++) {
          if (Math.max(Math.abs(x - q.x), Math.abs(y - q.y)) !== r || x < 0 || y < 0 || x >= W.W || y >= W.H) continue;
          for (let z = 0; z < W.Z; z++) if ((!paras || Math.abs(z - q.z) < Math.abs(paras.z - q.z)) && W.seisoo(x, y, z, h) && W.pelialue(x, y, z)) paras = { x, y, z };
        }
        if (paras) return paras;
      }
      return null;
    };
    // Vain huoneen kartalla (kaikki kodit sen sisällä) ja kun joku on yhteydessä huoneesta.
    const kotihamahakit = () => {
      if (!A.kotihamahakit.every(([x, y]) => x < M().W && y < M().H) || ![...ctx.pelaajat.values()].some(p => p.yhteys)) return;
      const elavat = new Set([...mobit.values()].map(m => m.koti));
      A.kotihamahakit.forEach((q, i) => {
        if (kuolleetKodit.has(i) || elavat.has(i)) return;
        const p = kotiPaikka(i);
        if (p && !varattu(null, 'hamahakki', p)) luo('hamahakki', p).koti = i;
      });
    };

    // ---- häviäminen ----
    const haviaako = (m, pelaajat, k) => {
      const H = A.haviaminen; if (!pelaajat.length) return false;
      const p = paikka(m), d = Math.min(...pelaajat.map(q => etaisyys(q, p)));
      if (d > H.kaukana) return true;
      if (d <= H.lahella) { m.kaukanaAlku = null; return false; }
      if (m.kaukanaAlku === null) m.kaukanaAlku = ctx.nyt;
      const v = valo(p, k), odotus = Math.max(v.lohko, v.sisainen) > H.valoisa ? H.valoisaOdotusMs : H.odotusMs;
      return ctx.nyt - m.kaukanaAlku > odotus && ctx.rnd() < H.todennakoisyys;
    };

    // ---- liike ----
    const askelMs = laji => Math.round(ZOMBI_ASKEL_MS * ZOMBI_SPEED / A.lajit[laji].speed);
    const lahella1 = (p, t) => Math.max(Math.abs(p.x - t.x), Math.abs(p.y - t.y)) <= A.lyontiEtaisyys && Math.abs(p.z - t.z) <= 1;
    const liikeAsetus = m => { const L = A.lajit[m.laji]; return { korkeus: L.korkeus, kiipeaa: !!L.kiipeaa, kantama: L.seuraa }; };
    // Aloittaa askeleen viereiseen ruutuun; kerroin = osuus lajin kävelyvauhdista.
    const astu = (m, n, kerroin = 1) => {
      const a = { x: m.x, y: m.y, z: m.z };
      m.tx = n.x; m.ty = n.y; m.tz = n.z; m.alku = ctx.nyt;
      m.askelMs = m.kesto = Math.round(askelMs(m.laji) / kerroin * Math.max(1, Math.hypot(n.x - a.x, n.y - a.y, n.z - a.z)));
      m.suunta = suuntaan(n.x - a.x, n.y - a.y, m.suunta);
      return true;
    };
    const liiku = (m, t) => {
      const a = { x: m.x, y: m.y, z: m.z }, asetus = Object.assign(liikeAsetus(m), { lahin: true });   // lahin: lähin saavutettu paikka, jos kohteeseen ei pääse (työ 2)
      // Kartta ei muutu: jos samasta ruudusta samaan kohteeseen ei päästy liikkeelle, hakua ei toisteta joka tikillä.
      const avain = [a.x, a.y, a.z, t.x, t.y, t.z].join();
      if (m.jumi && m.jumi.avain === avain && m.jumi.maailma === M()) return false;
      let n = null;
      // Sama haku antaa saman askeleen: toisen mobin takana odottava ei laske reittiä uudestaan joka tikillä.
      if (m.seur && m.seur.avain === avain && m.seur.maailma === M()) n = m.seur.n;
      else {
        const reitti = M().reitti(a, { x: t.x, y: t.y, z: t.z }, asetus);
        if (reitti) n = reitti.find(q => q.x !== a.x || q.y !== a.y || q.z !== a.z) || null;
        else {   // Spider.wiki rivi 71: jos reittiä ei ole, mennään niin lähelle kuin päästään
          let paras = etaisyys(a, t);
          for (const q of M().naapurit(a, asetus)) { const d = etaisyys(q, t); if (d < paras) { paras = d; n = q; } }
        }
        m.seur = { avain, maailma: M(), n };
      }
      if (!n || (n.x === t.x && n.y === t.y && n.z === t.z)) { m.jumi = { avain, maailma: M() }; return false; }
      if (varattu(m, m.laji, n)) {   // toinen mobi edessä: kierretään, jos jokin vapaa naapuri vie lähemmäs, muuten odotetaan
        let paras = etaisyys(a, t); n = null;
        for (const q of M().naapurit(a, asetus)) { const d = etaisyys(q, t); if (d < paras && (q.x !== t.x || q.y !== t.y) && !varattu(m, m.laji, q)) { paras = d; n = q; } }
        if (!n) return false;
      }
      return astu(m, n);
    };

    // ---- vaeltelu (Mob.wiki rivi 32) ----
    const arvoKohde = (m, k) => {
      const V = A.vaellus, asetus = liikeAsetus(m), W = M(); let paras = null, pimein = Infinity;
      const k0 = m.koti === undefined ? m : kotiRuutu(m.koti);   // kotihämähäkki arpoo kohteensa kotinsa ympäriltä
      for (let i = 0; i < V.arvontoja; i++) {
        const x = k0.x + rndInt(2 * V.vaaka + 1) - V.vaaka, y = k0.y + rndInt(2 * V.vaaka + 1) - V.vaaka;
        let z = k0.z + rndInt(2 * V.pysty + 1) - V.pysty;
        if (x < 0 || y < 0 || x >= W.W || y >= W.H || z < 0) continue;
        while (W.aine(x, y, z) === 1) z++;   // palikan sisällä: noustaan sen päälle
        if ((x === m.x && y === m.y && z === m.z) || !W.seisoo(x, y, z, asetus.korkeus) || !W.pelialue(x, y, z)) continue;
        const v = valo({ x, y, z }, k), l = Math.max(v.lohko, v.sisainen);
        if (l < pimein) { pimein = l; paras = { x, y, z }; }
      }
      return paras;
    };
    const vaella = (m, pelaajat, k) => {
      const V = A.vaellus, a = { x: m.x, y: m.y, z: m.z };
      if (m.polku && m.polku.maailma !== M()) m.polku = null;
      // takaa-ajon jälkeen kauas jäänyt kotihämähäkki palaa kotiaan kohti (arvontasäteen ulkopuolelta)
      if (m.koti !== undefined && [...ctx.pelaajat.values()].some(p => p.yhteys)) {
        const q = kotiRuutu(m.koti);
        if (Math.max(Math.abs(q.x - a.x), Math.abs(q.y - a.y)) > V.vaaka) { m.polku = null; return liiku(m, q); }
      }
      if (!m.polku) {
        const katsoja = m.koti === undefined ? pelaajat.some(q => etaisyys(q, a) <= V.pelaajaSade) : [...ctx.pelaajat.values()].some(p => p.yhteys);
        if (!katsoja || ctx.rnd() >= 1 / V.valiTikkeja) return false;
        const kohde = arvoKohde(m, k), reitti = kohde && M().reitti(a, kohde, liikeAsetus(m));
        if (!reitti) return false;
        m.polku = { maailma: M(), ruudut: reitti.slice(1) };
      }
      const n = m.polku.ruudut.shift();
      if (!n || varattu(m, m.laji, n)) { m.polku = null; return false; }   // perillä tai toinen mobi edessä
      return astu(m, n, V.nopeus[m.laji]);
    };

    // ---- luurangon sivuliike (Skeleton.wiki rivit 106-107) ----
    const sivuliike = (m, t, d) => {
      const S = A.sivuliike, nyt = ctx.nyt, a = { x: m.x, y: m.y, z: m.z };
      if (m.nahty === null) { m.nahty = nyt; m.kiertoAika = nyt + S.alkuMs; }
      if (nyt - m.nahty < S.alkuMs || d >= S.lahestyy) { if (!lahella1(a, t)) liiku(m, t); }
      else {
        if (nyt >= m.kiertoAika) { if (ctx.rnd() < S.kaantoTn) m.kierto = -m.kierto; m.kiertoAika = nyt + S.kaantoMs; }
        const l = Math.hypot(a.x - t.x, a.y - t.y) || 1, rx = (a.x - t.x) / l, ry = (a.y - t.y) / l;   // poispäin pelaajasta
        let wx = -ry * m.kierto, wy = rx * m.kierto;   // tangentti
        if (d < S.perauntyy) { wx += rx; wy += ry; }
        let paras = 0, n = null;
        for (const q of M().naapurit(a, liikeAsetus(m))) {
          const dx = q.x - a.x, dy = q.y - a.y, pit = Math.hypot(dx, dy); if (!pit) continue;
          const osuvuus = (dx * wx + dy * wy) / pit;
          if (osuvuus > paras && !varattu(m, m.laji, q)) { paras = osuvuus; n = q; }
        }
        if (n) astu(m, n, S.nopeus);
      }
      if (liikkuu(m)) m.suunta = suuntaan(t.x - m.x, t.y - m.y, m.suunta);
    };

    // ---- hämähäkin hyppy (Spider.wiki rivi 69) ----
    const hyppaa = (m, t) => {
      const H = A.hyppy, W = M(), a = paikka(m), d = etaisyys(a, t);
      if (d < H.min || d > H.max || ctx.nyt - m.hyppyTarkistus < H.tarkistusMs) return false;
      m.hyppyTarkistus = ctx.nyt;
      if (ctx.rnd() >= H.tn) return false;   // tn 1/3 joka 2. tikki (myös kesken askeleen)
      if (W.aine(a.x, a.y, a.z - 1) !== 1) return false;   // vain maasta
      const vaaka = Math.hypot(t.x - a.x, t.y - a.y); if (!vaaka) return false;
      const L = lento();
      for (const matka of [L.matka, vaaka - 1]) {   // pelaajan ruutuun ei laskeuduta: silloin ruutu ennen sitä
        if (!(matka > 0)) continue;
        const x = Math.round(a.x + (t.x - a.x) / vaaka * matka), y = Math.round(a.y + (t.y - a.y) / vaaka * matka);
        if ((x === a.x && y === a.y) || (x === t.x && y === t.y)) continue;
        let z = a.z; if (W.aine(x, y, z) === 1) z++; else while (z > 0 && W.aine(x, y, z - 1) !== 1) z--;
        const n = { x, y, z };
        if (!W.seisoo(x, y, z, A.lajit[m.laji].korkeus) || varattu(m, m.laji, n) || !vapaa(W, { x: a.x, y: a.y, z: a.z + 1 }, { x, y, z: z + 1 })
          || !vapaa({ aine: (i, j, l) => (W.aita && W.aita(i, j, l) ? 1 : 0) }, { x: a.x, y: a.y, z: a.z + 1 }, { x, y, z: z + 1 })) continue;   // aidan yli ei hypätä
        m.x = a.x; m.y = a.y; m.z = a.z; m.tx = x; m.ty = y; m.tz = z; m.alku = ctx.nyt; m.askelMs = m.kesto = L.tikit * 50; m.hyppy = true; m.polku = null;
        m.suunta = suuntaan(x - a.x, y - a.y, m.suunta);
        return true;
      }
      return false;
    };

    // ---- tekoäly ----
    const valitseKohde = (m, lista, k) => {
      const L = A.lajit[m.laji], p = { x: m.x, y: m.y, z: m.z };
      if (m.laji === 'hamahakki' && (m.provosoitu === null || m.koti !== undefined)) {   // neutraali valossa > 11
        const v = valo(p, k);
        if (Math.max(v.lohko, v.sisainen) > A.neutraaliValo) {
          if (m.provosoitu === null) return null;
          lista = lista.filter(t => t.id === m.provosoitu);   // kotihämähäkki valossa: vain lyöjän kimppuun
        }
      }
      const vanha = lista.find(t => t.id === m.kohde);
      if (vanha && etaisyys(p, vanha) <= L.seuraa) return vanha;
      // Creeper.wiki rivi 70: säde riittää; muut näkevät (Zombie.wiki 151, Skeleton.wiki 93, Spider.wiki 69)
      const uudet = lista.filter(t => etaisyys(p, t) <= L.seuraa && (m.laji === 'creeper' || t.id === m.provosoitu || nakee(p, L.korkeus, t)));
      uudet.sort((a, b) => etaisyys(p, a) - etaisyys(p, b));
      return uudet[0] || null;
    };
    const ajattele = (m, lista, pelaajat, k) => {
      const L = A.lajit[m.laji], nyt = ctx.nyt;
      let liikkeessa = false;
      if (liikkuu(m)) {
        if (osa(m, nyt) < 1) {
          if (m.tyonto) return 'kavelee';   // lennossa ei lyödä, hypätä eikä ammuta
          if (m.hyppy) return 'hyppaa';
          // hämähäkki voi hypätä kesken askeleen; luuranko ampuu myös liikkuessaan
          if (m.laji === 'hamahakki' && m.kohde !== null) { const q = lista.find(u => u.id === m.kohde); if (q && nakee(paikka(m), L.korkeus, q) && hyppaa(m, q)) return 'hyppaa'; }
          if (m.laji !== 'luuranko' || m.kohde === null) return 'kavelee';
          liikkeessa = true;
        } else { m.x = m.tx; m.y = m.ty; m.z = m.tz; m.hyppy = false; m.tyonto = false; }
      }
      const p = liikkeessa ? paikka(m) : { x: m.x, y: m.y, z: m.z };
      const t = valitseKohde(m, lista, k); m.kohde = t ? t.id : null;
      if (!t) { m.ampumaAika = null; m.sihinaAlku = null; m.nahty = null; return liikkeessa || vaella(m, pelaajat, k) ? 'kavelee' : 'seisoo'; }
      m.polku = null;
      const nakyy = nakee(p, L.korkeus, t), d = etaisyys(p, t);

      if (m.laji === 'creeper') {
        const C = A.creeper;
        if (m.sihinaAlku !== null && (d > C.peru || !nakyy)) m.sihinaAlku = null;
        if (m.sihinaAlku === null && d <= C.sade && nakyy) { m.sihinaAlku = nyt; m.alku = nyt; m.kesto = C.sytytysMs; ctx.tapahtuma({ e: 'sihina', id: m.id }); }
        if (m.sihinaAlku !== null) {
          m.alku = m.sihinaAlku; m.kesto = C.sytytysMs;   // työntö kirjoitti liikkeen ajat: sytytysanimaatio jatkuu omasta alustaan
          m.suunta = suuntaan(t.x - m.x, t.y - m.y, m.suunta);
          if (nyt - m.sihinaAlku >= C.sytytysMs) { rajahda(m); return null; }
          return 'sihisee';
        }
      } else if (m.laji === 'luuranko') {
        const J = A.jousi;
        if (d <= J.kantama && nakyy) {
          if (!liikkeessa) sivuliike(m, t, d);
          m.suunta = suuntaan(t.x - m.x, t.y - m.y, m.suunta);
          if (m.ampumaAika === null) m.ampumaAika = nyt + J.jannitysMs;
          if (nyt >= m.ampumaAika) {
            const lahto = silma(p, L.korkeus);
            ammuNuoli({ lahto, loppu: silma(t, A.pelaaja.korkeus), nopeus: J.nopeus, vahinko: valilta(L.vahinko[0], L.vahinko[1]), ampuja: m.id, mobista: true });
            m.ampumaAika = nyt + J.valiMs;
          }
          return 'jannittaa';
        }
        m.ampumaAika = null; m.nahty = null;
        if (liikkeessa) return 'kavelee';
      } else if (lahella1(p, t) && nakyy) {
        m.suunta = suuntaan(t.x - m.x, t.y - m.y, m.suunta);
        if (nyt >= m.lyontiAika) { ctx.pelaaja.vahinko(t.id, L.vahinko, m.laji); m.lyontiAika = nyt + A.lyontiMs; }
        return 'lyo';
      }
      if (lahella1(p, t) && nakyy) return 'seisoo';
      if (m.laji === 'hamahakki' && nakyy && hyppaa(m, t)) return 'hyppaa';
      return liiku(m, t) ? 'kavelee' : 'seisoo';
    };

    // ---- aurinko ----
    const palavaLaji = m => m.laji === 'zombi' || m.laji === 'vauvazombi' || m.laji === 'luuranko';   // Zombie.wiki rivi 534; Creeper ja hämähäkki eivät pala
    // Suora taivas (taivas 15: ei mitään yläpuolella eikä vettä) ja tarpeeksi päivänvaloa (Skeleton.wiki rivit 131-137)
    const auringossa = (m, k) => { const p = paikka(m), v = valo(p, k); return M().aine(p.x, p.y, p.z) !== 2 && v.taivas === 15; };
    const pala = (m, t, k) => {
      const paistaa = palavaLaji(m) && aurinkoYlhaalla(t) && auringossa(m, k) && valo(paikka(m), k).sisainen > A.aurinkoValo;
      if (!paistaa && !m.palaa) { m.paloAika = null; return false; }
      if (m.paloAika === null) m.paloAika = ctx.nyt + A.paloMs;
      if (ctx.nyt >= m.paloAika) {
        m.paloAika += A.paloMs; m.hp -= 1; ctx.merkitse();   // tuli ohittaa iskuimmuniteetin kirjanpidon
        if (m.hp <= 0) kuole(m, null);
      }
      return true;
    };

    const tikki = () => {
      if (!M()) return;
      const nyt = ctx.nyt, { t, k } = vaiheNyt();
      for (let i = 0; i < nuolet.length;) {
        if (nuoliEtenee(nuolet[i])) nuolet.splice(i, 1); else i++;
      }
      const pelaajat = huoneessa();
      for (const m of [...mobit.values()]) {
        if (!mobit.has(m.id)) continue;
        if (m.kuoli !== null) { if (nyt - m.kuoli >= A.ruumisMs) { mobit.delete(m.id); ctx.merkitse(); } continue; }
        if (m.koti === undefined && haviaako(m, pelaajat, k)) { mobit.delete(m.id); ctx.merkitse(); continue; }
        const tulessa = pala(m, t, k);
        if (m.kuoli !== null) continue;
        let tila = 'nousee';
        if (nyt - m.syntyi >= A.nousuMs) { tila = ajattele(m, kohteet(), pelaajat, k); if (tila === null) continue; }
        if (tulessa && (tila === 'kavelee' || tila === 'seisoo')) tila = 'palaa';
        // Ei ctx.merkitse(): mobeja ei tallenneta (tallenne = eläimet), ja merkintä kirjoitti tallennetiedoston joka tikillä, kun jokin liikkui.
        //   Muutokset lähtevät clienteille tila()-vertailusta.
        m.tila = tila;
      }
      synnyta(k);
      kotihamahakit();
    };

    // Aamu: auringolle alttiit syttyvät heti (v4: zombit palavat aamulla), eläimet palaavat.
    const aamu = () => {
      if (M()) {
        const { k } = vaiheNyt();
        for (const m of elossa()) if (palavaLaji(m) && auringossa(m, k)) m.palaa = true;
        for (const [kalusteId, q] of elaimet) if (q.kuollut) { M().piilota(kalusteId, false); ctx.tapahtuma({ e: 'elain', kaluste: kalusteId, piiloon: false }); }
      }
      elaimet.clear(); kuolleetKodit.clear(); ctx.merkitse();
    };

    return {
      api: {
        vahinko, nuoli, elain,
        // Pelaaja nousi kuolleista samassa paikassa (hahmoa ei voi siirtää): Minecraftissa hän syntyisi muualla, eikä 24 palikan sisällä
        //   olisi hirviöitä (Mob_spawning rivi 743). Häntä jahtaavat pois siltä säteeltä, kauempana olevat unohtavat hänet (orkku 22.12.).
        irrota: (id, p) => { for (const m of elossa()) if (m.kohde === id) { if (p && etaisyys(paikka(m), p) <= A.syntyEtaisyys) mobit.delete(m.id); else m.kohde = null; if (m.provosoitu === id && m.koti !== undefined) m.provosoitu = null; } ctx.merkitse(); },
        lahella: (p, sade) => elossa().map(m => Object.assign({ id: m.id, laji: m.laji, hp: m.hp }, paikka(m))).filter(m => etaisyys(m, p) <= sade),
        kaikki: () => elossa().map(m => Object.assign({ id: m.id, laji: m.laji, hp: m.hp }, paikka(m))),
      },
      teot: {},
      tikki,
      aamu,
      tila: () => ({
        mobit: [...mobit.values()].map(m => [m.id, m.laji, m.x, m.y, m.z, m.tx, m.ty, m.tz, m.alku, m.kesto, m.tila, m.suunta, m.hp]),
        piilotetutElaimet: [...elaimet].filter(([, q]) => q.kuollut).map(([id]) => id),
      }),
      tallenne: () => [...elaimet].map(([id, q]) => [id, q.hp, q.kuollut ? 1 : 0]).concat([...kuolleetKodit].map(i => [-1 - i, 0, 1])),
      palauta: (c, data) => {
        for (const [id, hp, kuollut] of data || []) {
          if (id < 0) { kuolleetKodit.add(-1 - id); continue; }
          elaimet.set(id, { hp, kuollut: !!kuollut, immuuniAsti: 0, viimeVahinko: 0 });
          if (kuollut && M()) M().piilota(id, true);
        }
      },
      // testien käyttöön: tietyn mobin lisäys ilman arvontaa
      _testi: { luo: (laji, p) => luo(laji, p), mobit, nuolet },
    };
  };

  // Mobin tai eläimen hitbox ruudussa (x, y, z), lyöntimatkan mittaukseen (MC5SIM.etaisyys). kuka = mobin laji tai eläimen kalusteluokka.
  const hitbox = (kuka, x, y, z) => {
    const e = ASETUS.elaimet.find(q => q[1] === kuka) || ASETUS.elaimet.find(q => q[0].test(String(kuka))), L = ASETUS.lajit[kuka];
    const [w, h] = L ? [L.leveys, L.korkeusP] : e ? e[4] : [1, 1];
    return { x: x + 0.5 - w / 2, y: y + 0.5 - w / 2, z, sx: w, sy: w, sz: h };
  };
  MC5SIM.mobit = { ASETUS, hitbox, apu: { vapaa, altistus, rajahdysVahinko, lento, askelMsZombi: ZOMBI_ASKEL_MS } };
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
