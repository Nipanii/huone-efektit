// Huone 1167, peli v5: maailma (kartta, seisontapaikat, askel, reitit, valo). Isomorfinen: sama koodi ajetaan VPS-palvelimella
//   (node: require) ja clientin yksin-tilassa (huoneskripti: globalThis.MC5SIM). Ei DOMia eikä kelloa.
// Rajapinta: re-lab tmp/minecraft/v5-suunnitelma.md kohdat P3 ja 3.2. Testit: tmp/minecraft/v5/testi-maailma.js (työ 2).
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};

  const ASKEL_YLOS = 1;   // Jumping.wiki rivi 14: hyppy 1,2522 palikkaa -> yksi kokonainen palikka
  const ASKEL_ALAS = 3;   // Damage.wiki rivi 529: putoamisvahinko alkaa yli 3 palikan pudotuksesta (Creeper.wiki rivi 80: hyppää jos selviää)
  const SIVUT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const VIISTOT = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

  // ---- kartan koodaus (WS-viesti ja palvelimen levytiedosto): aine base64-merkkijonona -----------------------------------
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const base64 = a => {
    const r = [];
    for (let i = 0; i < a.length; i += 3) {
      const n = (a[i] << 16) | ((a[i + 1] || 0) << 8) | (a[i + 2] || 0);
      r.push(B64[n >> 18], B64[n >> 12 & 63], i + 1 < a.length ? B64[n >> 6 & 63] : '=', i + 2 < a.length ? B64[n & 63] : '=');
    }
    return r.join('');
  };
  const base64Tavuiksi = s => {
    let pit = s.length; while (pit && s[pit - 1] === '=') pit--;
    const a = new Uint8Array(Math.floor(pit * 3 / 4));
    for (let i = 0, j = 0, n = 0, bitit = 0; i < pit; i++) {
      const v = B64.indexOf(s[i]); if (v < 0) throw new Error('kartta: aine ei ole base64');
      n = ((n << 6) | v) & 0xFFFFFF; bitit += 6;
      if (bitit >= 8) { bitit -= 8; a[j++] = n >> bitit & 255; }
    }
    return a;
  };
  // FNV-1a 32 bit kartan sisällöstä (mitat + aine + lähteet + paikat): sama kartta -> sama tiiviste clientissä ja palvelimella.
  const tiiviste = k => {
    let h = 0x811c9dc5 >>> 0; const lisaa = b => { h ^= b & 255; h = Math.imul(h, 0x01000193) >>> 0; };
    for (const n of [k.W, k.H, k.Z]) { lisaa(n); lisaa(n >> 8); }
    for (let i = 0; i < k.aine.length; i++) lisaa(k.aine[i]);
    const s = JSON.stringify([k.lahteet || [], k.paikat || {}]); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); lisaa(c); lisaa(c >> 8); }
    return ('0000000' + h.toString(16)).slice(-8);
  };
  const tarkistaKoko = (k, pituus) => {
    if (![k.W, k.H, k.Z].every(n => Number.isInteger(n) && n > 0)) throw new Error('kartta: mitat W, H, Z puuttuvat');
    if (pituus !== k.W * k.H * k.Z) throw new Error('kartta: ' + pituus + ' ruutua, odotettiin ' + k.W * k.H * k.Z);
  };
  const koodaa = k => {
    tarkistaKoko(k, k.aine.length);
    return { W: k.W, H: k.H, Z: k.Z, aine: base64(k.aine), lahteet: k.lahteet || [], paikat: k.paikat || {}, tiiviste: tiiviste(k) };
  };
  // Verkosta ja levyltä tuleva kartta: jokainen kenttä tarkistetaan ennen kuin simulaatio näkee sen.
  const olio = q => !!q && typeof q === 'object' && !Array.isArray(q);
  const valilla = (n, ylaraja) => Number.isInteger(n) && n >= 0 && n < ylaraja;
  const tarkistaSisalto = k => {
    const { W, H, Z } = k, A = k.aine;
    for (let i = 0; i < A.length; i++) if (A[i] > VARJOKATTO) throw new Error('kartta: tuntematon aine ' + A[i]);
    if (!Array.isArray(k.lahteet)) throw new Error('kartta: lahteet ei ole taulukko');
    for (const l of k.lahteet) if (!Array.isArray(l) || l.length !== 4 || !valilla(l[0], W) || !valilla(l[1], H) || !valilla(l[2], Z) || !valilla(l[3], 16)) throw new Error('kartta: lähde ei ole [x, y, z, taso 0..15] kartan sisällä');   // 16: Minecraft Wiki "Light", tasot 0..15
    if (!olio(k.paikat)) throw new Error('kartta: paikat ei ole olio');
    for (const [laji, lista] of Object.entries(k.paikat)) {
      if (!Array.isArray(lista)) throw new Error('kartta: paikat.' + laji + ' ei ole taulukko');
      for (const q of lista) {
        const vika = () => { throw new Error('kartta: paikat.' + laji + ' alkio on virheellinen'); };
        if (!olio(q) || !valilla(q.x, W) || !valilla(q.y, H) || (q.z !== undefined && !(Number.isFinite(q.z) && q.z >= 0 && q.z < Z))) vika();
        if (q.sx !== undefined && !(Number.isInteger(q.sx) && q.sx > 0 && q.x + q.sx <= W)) vika();
        if (q.sy !== undefined && !(Number.isInteger(q.sy) && q.sy > 0 && q.y + q.sy <= H)) vika();
        if (q.id !== undefined && typeof q.id !== 'string' && !Number.isFinite(q.id)) vika();
        if (q.typeId !== undefined && !Number.isFinite(q.typeId)) vika();
        if ([q.luokka, q.type].some(t => t !== undefined && typeof t !== 'string')) vika();
      }
    }
  };
  const pura = v => {
    if (!olio(v) || typeof v.aine !== 'string') throw new Error('kartta: aine puuttuu');
    const a = base64Tavuiksi(v.aine); tarkistaKoko(v, a.length);
    const k = { W: v.W, H: v.H, Z: v.Z, aine: a, lahteet: v.lahteet === undefined ? [] : v.lahteet, paikat: v.paikat === undefined ? {} : v.paikat };
    tarkistaSisalto(k);
    k.tiiviste = tiiviste(k); return k;
  };

  // Aine: 0 ilma, 1 kiinteä, 2 vesi, 3 varjokatto (liikkeelle ja lohkovalolle ilmaa, taivaan valo pysähtyy; orkku 22.12.)
  const VARJOKATTO = 3, onIlma = a => a === 0 || a === VARJOKATTO;

  // ---- maailma ------------------------------------------------------------------------------------------------------------
  const maailma = kartta => {
    const k = ArrayBuffer.isView(kartta.aine) ? kartta : pura(kartta);   // isView: Uint8Array toisesta vm-kontekstista (valjas, iframe) ei ole instanceof
    tarkistaKoko(k, k.aine.length);
    const { W, H, Z } = k, A = k.aine, N = W * H * Z, idx = (x, y, z) => x + W * (y + H * z);
    const sisalla = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const aine = (x, y, z) => { if (z < 0) return 1; if (!sisalla(x, y) || z >= Z) return 0; return A[idx(x, y, z)]; };

    // ---- seisontapaikat ja askel ----
    const korkeusRuutuina = k2 => { if (!(k2 > 0)) throw new Error('maailma: korkeus puuttuu'); return Math.ceil(k2); };
    // Aidat (kartan paikat.aita): este vain liikkumiselle, ei valolle eikä näköyhteydelle. Jumping.wiki rivi 62: aita on 1,5 palikkaa korkea ja
    //   hyppy 1,25, joten sen yli ei pääse; ruutumallissa aita varaa oman tasonsa ja sen yläpuolisen.
    const aidat = new Set();
    for (const q of (k.paikat && k.paikat.aita) || [])
      for (let i = 0; i < (q.sx || 1); i++) for (let j = 0; j < (q.sy || 1); j++) for (let dz = 0; dz < 2; dz++) {
        const z = Math.floor(q.z + 0.01) + dz; if (z < Z) aidat.add(idx(q.x + i, q.y + j, z));
      }
    const aita = (x, y, z) => sisalla(x, y) && z >= 0 && z < Z && aidat.has(idx(x, y, z));
    // Lasi (kartan paikat.lasi): valolle ilmaa, näkyvyydelle ja ammuksille este (kp 22.12. "ei voi ampuu seinien läpi"). Ei uutta aine-arvoa,
    //   koska vanha palvelin hylkäisi sen (tarkistaSisalto).
    const lasit = new Set();
    for (const q of (k.paikat && k.paikat.lasi) || [])
      for (let i = 0; i < (q.sx || 1); i++) for (let j = 0; j < (q.sy || 1); j++) { const z = Math.floor(q.z + 0.01); if (z < Z) lasit.add(idx(q.x + i, q.y + j, z)); }
    const lasi = (x, y, z) => sisalla(x, y) && z >= 0 && z < Z && lasit.has(idx(x, y, z));
    const este = (x, y, z) => aine(x, y, z) === 1 || lasi(x, y, z);
    // Talot (kartan paikat.talo): talon suorakaiteen lattiatason palikka tai lasi on seinä, joka jatkuu ylös asti (muuri). Huoneen etu- ja
    //   oikea seinä ovat kameran takia yhden palikan korkuisia; ilman tätä zombi hyppäsi ja nuoli lensi niiden yli.
    const talot = (k.paikat && k.paikat.talo) || [], muurit = new Map();
    for (const t of talot) { const z = Math.floor(t.z + 0.01); for (let x = t.x; x < t.x + t.sx; x++) for (let y = t.y; y < t.y + t.sy; y++) if (este(x, y, z)) muurit.set(x + W * y, z); }
    const muuri = (x, y, z) => sisalla(x, y) && z >= muurit.get(x + W * y);
    const talossa = (x, y, z) => talot.some(t => x >= t.x && x < t.x + t.sx && y >= t.y && y < t.y + t.sy && z >= Math.floor(t.z + 0.01));
    // Näkö- ja ammuseste janalla a-b: päätepisteiden omassa pystyrivissä muuri ei peitä (pelaaja matalan seinän päällä näkee ja näkyy).
    const peittaa = (x, y, z, a, b) => este(x, y, z) || (muuri(x, y, z) && !(x === Math.floor(a[0]) && y === Math.floor(a[1])) && !(x === Math.floor(b[0]) && y === Math.floor(b[1])));
    const vapaa = (x, y, z0, z1) => { for (let z = z0; z <= z1; z++) if (!onIlma(aine(x, y, z)) || aita(x, y, z) || lasi(x, y, z) || muuri(x, y, z)) return false; return true; };
    const jalansija = (x, y, z, kor) => sisalla(x, y) && z >= 0 && z < Z && (z === 0 || este(x, y, z - 1)) && vapaa(x, y, z, z + kor - 1);
    const seisoo = (x, y, z, korkeus) => jalansija(x, y, z, korkeusRuutuina(korkeus));
    // hämähäkin seinä: kiinteä palikka jollakin neljästä sivusta
    const seina = (x, y, z) => z >= 0 && SIVUT.some(([dx, dy]) => sisalla(x + dx, y + dy) && este(x + dx, y + dy, z));
    // kiipeäjä pysyy ruudussa: jalansija, seinä vieressä tai seinän yläreuna (josta astutaan seinän päälle)
    const pitaa = (x, y, z, kor) => sisalla(x, y) && z >= 0 && z < Z && vapaa(x, y, z, z + kor - 1)
      && (z === 0 || este(x, y, z - 1) || seina(x, y, z) || seina(x, y, z - 1));

    const naapurit = (p, o = {}) => {
      const kor = korkeusRuutuina(o.korkeus), out = [], { x: px, y: py, z: pz } = p;
      const maassa = jalansija(px, py, pz, kor);
      if (o.kiipeaa) {
        // ylös seinää pitkin mihin tahansa korkeuteen (Spider.wiki rivi 24 "wall-climbing")
        if (seina(px, py, pz) && pz + 1 < Z && vapaa(px, py, pz + 1, pz + kor)) out.push({ x: px, y: py, z: pz + 1 });
        if (!maassa) {   // seinällä: takaisin alas tai seinän päälle samalta korkeudelta
          if (pitaa(px, py, pz - 1, kor)) out.push({ x: px, y: py, z: pz - 1 });
          for (const [dx, dy] of SIVUT) if (jalansija(px + dx, py + dy, pz, kor)) out.push({ x: px + dx, y: py + dy, z: pz });
          return out;
        }
      }
      for (const [dx, dy] of SIVUT) {
        const x = px + dx, y = py + dy;
        if (!sisalla(x, y)) continue;
        // kiipeäjä astuu reunan yli seinälle ja laskeutuu sitä pitkin mihin tahansa syvyyteen (orkku 22.12.)
        if (o.kiipeaa && !jalansija(x, y, pz, kor) && pitaa(x, y, pz, kor)) out.push({ x, y, z: pz });
        if (este(x, y, pz)) {   // hyppy: kohde yhtä ylempänä ja lähtöruudussa tilaa pään yläpuolella
          const z = pz + ASKEL_YLOS;
          if (jalansija(x, y, z, kor) && vapaa(px, py, pz + kor, z + kor - 1)) out.push({ x, y, z });
          continue;
        }
        if (!vapaa(x, y, pz, pz + kor - 1)) continue;
        for (let z = pz; z >= pz - ASKEL_ALAS && z >= 0 && vapaa(x, y, z, z); z--) {   // ensimmäinen pohja alaspäin
          if (z === 0 || este(x, y, z - 1)) { out.push({ x, y, z }); break; }
        }
      }
      // viistoaskel vain tasaisella: kohde ja molemmat sivuruudut seisontapaikkoja samalla korkeudella (ei kulmien läpi)
      for (const [dx, dy] of VIISTOT) {
        const x = px + dx, y = py + dy;
        if (jalansija(x, y, pz, kor) && jalansija(x, py, pz, kor) && jalansija(px, y, pz, kor)) out.push({ x, y, z: pz });
      }
      return out;
    };

    // ---- reitti: A*, askeleen hinta ja arvio = suora etäisyys ----
    let g = null, tulo = null, leima = null, haku = 0;
    const etaisyys = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const reitti = (a, b, o = {}) => {
      const kor = korkeusRuutuina(o.korkeus), kantama = o.kantama === undefined ? Infinity : o.kantama;
      if (!(kantama >= 0)) throw new Error('maailma: kantama ei ole luku');
      if (a.x === b.x && a.y === b.y && a.z === b.z) return [{ x: a.x, y: a.y, z: a.z }];
      if (!sisalla(a.x, a.y) || !(a.z >= 0 && a.z < Z)) return null;
      // lahin: kohdetta ei tarvitse tavoittaa, palautetaan reitti sitä lähimpään saavutettuun paikkaan
      if (!o.lahin && (etaisyys(a, b) > kantama || !(o.kiipeaa ? pitaa(b.x, b.y, b.z, kor) : jalansija(b.x, b.y, b.z, kor)))) return null;
      if (!g) { g = new Float64Array(N); tulo = new Int32Array(N); leima = new Int32Array(N); }
      haku += 2;   // leima: haku = jonossa, haku + 1 = käsitelty
      const alku = idx(a.x, a.y, a.z), maali = jalansija(b.x, b.y, b.z, kor) || (o.kiipeaa && pitaa(b.x, b.y, b.z, kor)) ? idx(b.x, b.y, b.z) : -1, keko = [];
      let paras = alku, parasMatka = etaisyys(a, b);
      const polku = i => { const r = []; for (let q = i; q >= 0; q = tulo[q]) r.push(ruutu(q)); return r.reverse(); };
      const vie = (f, i) => {
        let n = keko.length; keko.push(null);
        while (n > 0) { const yla = (n - 1) >> 1; if (keko[yla][0] <= f) break; keko[n] = keko[yla]; n = yla; }
        keko[n] = [f, i];
      };
      const ota = () => {
        const eka = keko[0], vika = keko.pop();
        if (keko.length) {
          let n = 0;
          for (;;) {
            let l = 2 * n + 1; if (l >= keko.length) break;
            if (l + 1 < keko.length && keko[l + 1][0] < keko[l][0]) l++;
            if (keko[l][0] >= vika[0]) break;
            keko[n] = keko[l]; n = l;
          }
          keko[n] = vika;
        }
        return eka[1];
      };
      const ruutu = i => ({ x: i % W, y: Math.floor(i / W) % H, z: Math.floor(i / (W * H)) });
      g[alku] = 0; leima[alku] = haku; tulo[alku] = -1; vie(etaisyys(a, b), alku);
      while (keko.length) {
        const i = ota();
        if (leima[i] === haku + 1) continue;
        if (i === maali) return polku(i);
        leima[i] = haku + 1;
        const p = ruutu(i), jaljella = etaisyys(p, b);
        if (jaljella < parasMatka || (jaljella === parasMatka && g[i] < g[paras])) { paras = i; parasMatka = jaljella; }
        for (const n of naapurit(p, o)) {
          if (etaisyys(a, n) > kantama) continue;   // haku pysyy mobin kantaman sisällä (follow range)
          const j = idx(n.x, n.y, n.z), matka = g[i] + etaisyys(p, n);
          if (leima[j] === haku + 1 || (leima[j] === haku && g[j] <= matka)) continue;
          leima[j] = haku; g[j] = matka; tulo[j] = i; vie(matka + etaisyys(n, b), j);
        }
      }
      return o.lahin ? polku(paras) : null;
    };

    // ---- pelialue: seisontapaikat, joihin mobi pääsee kartan lähtöpisteistä (paikat.ovi) omilla askelsäännöillään -----------
    // Lähtöpisteitä voi olla useita; jokaisella on x, y ja z. Huoneen oma ovi (3,29) ei yksin riitä: sieltä ei kävellä maastoon.
    const alueet = {};
    const pelialue = (x, y, z, o = {}) => {
      const laji = o.kiipeaa ? 'hamahakki' : 'kavelija';
      const s = o.kiipeaa ? { korkeus: 1, kiipeaa: true } : { korkeus: 2 };   // Spider.wiki rivi 11 (0,9), Zombie.wiki rivi 14 (1,95)
      if (!alueet[laji]) {
        const ovet = (k.paikat && k.paikat.ovi) || [];
        if (!ovet.length) throw new Error('maailma: kartan paikka ovi puuttuu');
        const nahty = new Uint8Array(N), jono = [];
        for (const q of ovet) {
          if (!sisalla(q.x, q.y) || !(q.z >= 0 && q.z < Z)) throw new Error('maailma: kartan paikalta ovi puuttuu kelvollinen x, y, z');
          let z = q.z; while (z < Z && aine(q.x, q.y, z) === 1) z++;   // ruudun päälle on rakennettu (22.12. 11:46 hiekka 34,25): lähtöpiste nousee pinnan päälle
          if (z >= Z) continue;   // koko pylväs täynnä: muut lähtöpisteet riittävät
          nahty[idx(q.x, q.y, z)] = 1; jono.push({ x: q.x, y: q.y, z });
        }
        if (!jono.length) throw new Error('maailma: kartan paikalta ovi puuttuu kelvollinen x, y, z');
        for (let n = 0; n < jono.length; n++) for (const q of naapurit(jono[n], s)) { const i = idx(q.x, q.y, q.z); if (!nahty[i]) { nahty[i] = 1; jono.push(q); } }
        alueet[laji] = nahty;
      }
      return jalansija(x, y, z, korkeusRuutuina(s.korkeus)) && alueet[laji][idx(x, y, z)] === 1;
    };

    // ---- valo: sama laskenta kuin 1167-taivas.js (rakennaMaailma, levita, paivitaValo, taso) -----------------------------
    let taivasValo = null, lohkoValo = null, liikkuva, uusi, lika, kohta, merkki, merkkiNro = 0;
    const valot = new Map();    // tunnus -> { x, y, z, taso, ruudut, arvot, kentat }
    const kentat = new Map();   // ruutu * 16 + taso -> { ruudut, etaisyys } (yhden ruudun levitys, käytössä olevat)
    let likaiset = [];
    const viereiset = (i, f) => {
      const x = i % W, y = (i / W | 0) % H, z = i / (W * H) | 0;
      if (x > 0) f(i - 1); if (x < W - 1) f(i + 1); if (y > 0) f(i - W); if (y < H - 1) f(i + W);
      if (z > 0) f(i - W * H); if (z < Z - 1) f(i + W * H);
    };
    const levita = (taso, jonot, este) => {   // jonot[L] = ruudut, joiden taso on L; este = aine, jonka läpi tämä valo ei kulje (1 aina)
      for (let L = 15; L > 1; L--) for (const i of jonot[L]) {
        if (taso[i] !== L) continue;
        viereiset(i, j => { if (A[j] !== 1 && A[j] !== este && taso[j] < L - 1) { taso[j] = L - 1; jonot[L - 1].push(j); } });
      }
    };
    const uudetJonot = () => Array.from({ length: 16 }, () => []);
    const rakennaValo = () => {
      taivasValo = new Uint8Array(N); lohkoValo = new Uint8Array(N); liikkuva = new Float32Array(N); uusi = new Float32Array(N);
      lika = new Uint8Array(N); kohta = new Int32Array(N); merkki = new Int32Array(N);
      // taivaan valo: 15 suoraan alas (vedessä -1 per palikka), sitten sivuille
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let l = 15;
        for (let z = Z - 1; z >= 0 && l > 0; z--) { const i = idx(x, y, z); if (A[i] === 1 || A[i] === VARJOKATTO) break; if (A[i] === 2) l--; taivasValo[i] = l; }
      }
      const tj = uudetJonot();
      for (let i = 0; i < N; i++) {
        const L = taivasValo[i]; if (L < 2) continue;
        let tarve = false; viereiset(i, j => { if (A[j] !== 1 && A[j] !== VARJOKATTO && taivasValo[j] < L - 1) tarve = true; });
        if (tarve) tj[L].push(i);
      }
      levita(taivasValo, tj, VARJOKATTO);
      // lohkovalo kartan kiinteistä lähteistä
      const lj = uudetJonot();
      for (const [x, y, z, taso] of k.lahteet || []) {
        if (!sisalla(x, y) || z < 0 || z >= Z) continue;
        const i = idx(x, y, z); if (lohkoValo[i] < taso) { lohkoValo[i] = taso; lj[taso].push(i); }
      }
      levita(lohkoValo, lj, 1);
    };
    const kentta = (i, taso) => {
      const avain = i * 16 + taso; let f = kentat.get(avain);
      if (f) return f;
      const ruudut = [i], askeleet = [0]; merkkiNro++; merkki[i] = merkkiNro;
      for (let n = 0; n < ruudut.length; n++) {
        const d = askeleet[n] + 1; if (d >= taso) continue;
        viereiset(ruudut[n], j => { if (A[j] !== 1 && merkki[j] !== merkkiNro) { merkki[j] = merkkiNro; ruudut.push(j); askeleet.push(d); } });
      }
      kentat.set(avain, f = { ruudut, etaisyys: askeleet });
      return f;
    };
    const merkitseLikaiseksi = ruudut => { for (let n = 0; n < ruudut.length; n++) { const i = ruudut[n]; if (!lika[i]) { lika[i] = 1; likaiset.push(i); } } };
    // Yhden liikkuvan lähteen valo: ruutujen välissä oleva lähde painotetaan ympäröivistä ilmaruuduista.
    const paivitaValo = v => {
      merkitseLikaiseksi(v.ruudut);
      const ruudut = [], arvot = [], avaimet = [], mukana = [];
      const x0 = Math.floor(v.x), y0 = Math.floor(v.y), z0 = Math.floor(v.z + 0.01), fz = Math.max(0, v.z - z0), taso = Math.ceil(v.taso);
      for (let n = 0; n < 8; n++) {
        const x = x0 + (n & 1), y = y0 + (n >> 1 & 1), z = z0 + (n >> 2);
        if ((n & 1 && v.x === x0) || (n >> 1 & 1 && v.y === y0) || (n >> 2 && fz < 0.01)) continue;
        if (!sisalla(x, y) || z < 0 || z >= Z) continue;
        const i = idx(x, y, z); if (A[i] === 1) continue;
        avaimet.push(i * 16 + taso);
        mukana.push([kentta(i, taso), Math.abs(v.x - x) + Math.abs(v.y - y) + (n >> 2 ? 1 - fz : fz)]);
      }
      merkkiNro++; const yhdiste = merkkiNro;   // kentta() käyttää samaa merkkiä, joten yhdisteen numero otetaan sen jälkeen
      for (const [f, vali] of mukana) for (let n = 0; n < f.ruudut.length; n++) {
        const a = v.taso - vali - f.etaisyys[n]; if (a <= 0) continue;
        const i = f.ruudut[n];
        if (merkki[i] !== yhdiste) { merkki[i] = yhdiste; kohta[i] = ruudut.length; ruudut.push(i); arvot.push(a); }
        else if (a > arvot[kohta[i]]) arvot[kohta[i]] = a;
      }
      v.ruudut = ruudut; v.arvot = arvot; v.kentat = avaimet;
      merkitseLikaiseksi(ruudut);
    };
    // Muuttuneiden ruutujen liikkuva valo = suurin kaikista lähteistä.
    const huuhtele = () => {
      if (!likaiset.length) return;
      for (const i of likaiset) uusi[i] = 0;
      for (const v of valot.values()) { const r = v.ruudut, a = v.arvot; for (let n = 0; n < r.length; n++) { const i = r[n]; if (lika[i] && a[n] > uusi[i]) uusi[i] = a[n]; } }
      for (const i of likaiset) { lika[i] = 0; liikkuva[i] = uusi[i]; }
      likaiset = [];
      const kaytossa = new Set(); for (const v of valot.values()) for (const a of v.kentat) kaytossa.add(a);
      for (const a of kentat.keys()) if (!kaytossa.has(a)) kentat.delete(a);
    };
    const valmis = () => { if (!taivasValo) { rakennaValo(); for (const v of valot.values()) paivitaValo(v); } };

    const lahde = (tunnus, l) => {
      const avain = String(tunnus), vanha = valot.get(avain);
      if (l === null || l === undefined) { if (!vanha) return false; valot.delete(avain); if (taivasValo) merkitseLikaiseksi(vanha.ruudut); return true; }
      const v = { x: Number(l.x), y: Number(l.y), z: Number(l.z), taso: Math.max(0, Math.min(15, Number(l.taso))),
        ruudut: vanha ? vanha.ruudut : [], arvot: vanha ? vanha.arvot : [], kentat: vanha ? vanha.kentat : [] };
      if (![v.x, v.y, v.z, v.taso].every(Number.isFinite)) throw new Error('maailma: lähteeltä ' + avain + ' puuttuu x, y, z tai taso');
      if (vanha && vanha.x === v.x && vanha.y === v.y && vanha.z === v.z && vanha.taso === v.taso) return true;
      valot.set(avain, v); if (taivasValo) paivitaValo(v);
      return true;
    };
    // liikkuvat lähteet: uusi maailma (kartta vaihtui) perii ne näillä
    const lahteet = () => [...valot].map(([tunnus, v]) => ({ tunnus, x: v.x, y: v.y, z: v.z, taso: v.taso }));
    // k = päivänvalo-osuus 0..1 (1167-taivas.js valoOsuus). sisainen = taivaan valo juuri nyt (Wiki "Light": yöllä 15 -> 4).
    const valo = (x, y, z, k2) => {
      if (!Number.isFinite(k2)) throw new Error('maailma: valo() tarvitsee päivänvalo-osuuden k');
      valmis(); huuhtele();
      const cx = Math.round(x), cy = Math.round(y), cz = Math.floor(z + 0.01);
      let lohko = 0, taivas = 15;
      if (sisalla(cx, cy) && cz >= 0 && cz < Z) { const i = idx(cx, cy, cz); taivas = taivasValo[i]; lohko = Math.floor(Math.max(lohkoValo[i], liikkuva[i])); }
      else if (cz < 0) taivas = 0;
      return { lohko, taivas, sisainen: Math.max(0, taivas - Math.round(11 * (1 - k2))) };
    };

    // korkein paikka, jossa avatar voi seistä (kiinteä alla, ruutu itse ilmaa)
    const pinta = (x, y) => { for (let z = Z - 1; z >= 0; z--) if (jalansija(x, y, z, 1)) return z; return null; };
    const piilotetut = new Set();
    return {
      W, H, Z, tiiviste: k.tiiviste || tiiviste(k), kartta: k,
      aine, aita, este, muuri, talossa, peittaa, seisoo, naapurit, reitti, pelialue, valo, lahde, lahteet, pinta,
      paikat: laji => (k.paikat && k.paikat[laji]) || [],
      piilota: (id, v) => { if (v) piilotetut.add(id); else piilotetut.delete(id); },   // ei muuta kiinteyttä
      piilossa: id => piilotetut.has(id),
    };
  };
  maailma.koodaa = koodaa; maailma.pura = pura; maailma.tiiviste = tiiviste;
  MC5SIM.maailma = maailma;
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
