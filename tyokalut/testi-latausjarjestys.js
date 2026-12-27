'use strict';
// Offline-testi: moottori.js latausjärjestys + vainOmaHuone (zombit-jaettu.js).
// Ajo:
//   node tyokalut/testi-latausjarjestys.js             (testaa työpuun moottori.js + huoneet.json)
//   node tyokalut/testi-latausjarjestys.js --vanha     (testaa HEAD:moottori.js + HEAD:huoneet.json)
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const juuri = path.resolve(__dirname, '..');
const vanha = process.argv.includes('--vanha');
const src = vanha
  ? cp.execFileSync('git', ['show', 'HEAD:moottori.js'], { cwd: juuri, encoding: 'utf8' })
  : fs.readFileSync(path.join(juuri, 'moottori.js'), 'utf8');
const huoneetRaw = vanha
  ? cp.execFileSync('git', ['show', 'HEAD:huoneet.json'], { cwd: juuri, encoding: 'utf8' })
  : fs.readFileSync(path.join(juuri, 'huoneet.json'), 'utf8');
const huoneetJson = JSON.parse(huoneetRaw);

const POHJA = 'https://nipanii.github.io/huone-efektit/';
const sha = (s) => crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex');

const luoOletusSkriptit = () => ({
  'kayttajat/kayttajaskriptit.js': `window.__logi.push('run:*:kayttajat/kayttajaskriptit.js');`,
  'huoneet/temp-tavara-esto.js': `window.__logi.push('run:*:huoneet/temp-tavara-esto.js');`,
  'messenger-fix.js': `window.__logi.push('run:*:messenger-fix.js');`,
  'huoneet/hween-wired.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/hween-wired.js');`,
  'huoneet/684.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/684.js');`,
  'huoneet/811.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/811.js');`,
  'huoneet/zombit-jaettu.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/zombit-jaettu.js');`,
  'huoneet/1161.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/1161.js');`,
  'huoneet/424.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/424.js');`,
  'huoneet/656.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/656.js');`,
  'huoneet/1167-ydin.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/1167-ydin.js');`,
  'huoneet/1177.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/1177.js');`,
  'huoneet/1180.js': `window.__logi.push('run:' + kupla.roomId() + ':huoneet/1180.js');`,
});

const luoPieniLista = (skriptit, { julkaisu = 'Mon, 01 Jan 2026 00:00:00 GMT', vainOma = true } = {}) => {
  const tiivisteet = {};
  for (const [k, v] of Object.entries(skriptit)) tiivisteet[k] = sha(v);
  const lista = {
    huoneet: {
      '424': { nimi: 'zen den', skriptit: ['huoneet/424.js'] },
      '656': { nimi: 'lobby', verho: true, skriptit: ['huoneet/hween-wired.js', 'huoneet/656.js'] },
      '684': { nimi: 'rata 5', verho: true, skriptit: ['huoneet/hween-wired.js', 'huoneet/684.js', 'huoneet/zombit-jaettu.js'] },
      '811': { nimi: 'rata 6', verho: true, skriptit: ['huoneet/hween-wired.js', 'huoneet/811.js', 'huoneet/zombit-jaettu.js'] },
      '817': { nimi: 'rata 6 B', verho: true, skriptit: ['huoneet/hween-wired.js', 'huoneet/811.js', 'huoneet/zombit-jaettu.js'] },
      '1161': { nimi: 'catwalk', skriptit: ['huoneet/1161.js'] },
      '1167': { nimi: 'mc', skriptit: ['huoneet/1167-ydin.js'] },
      '1177': { nimi: 'ff', skriptit: ['huoneet/1177.js'] },
      '1180': { nimi: 'snake', skriptit: ['huoneet/1180.js'] },
    },
    kaikki: {
      skriptit: ['kayttajat/kayttajaskriptit.js', 'huoneet/temp-tavara-esto.js', 'messenger-fix.js'],
    },
    tiivisteet,
  };
  if (vainOma && !vanha) lista.vainOmaHuone = ['huoneet/zombit-jaettu.js'];
  return { lista, julkaisu };
};

const flush = async (n = 8) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};

const luoVastaus = (teksti, lastModified) => ({
  ok: true,
  status: 200,
  headers: { get: (k) => (String(k).toLowerCase() === 'last-modified' ? lastModified : null) },
  text: async () => teksti,
  arrayBuffer: async () => {
    const b = Buffer.from(teksti, 'utf8');
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  },
});

const kasaa = ({ alkuHuone = 0, skriptit = {}, listaObj = null, julkaisu = 'Mon, 01 Jan 2026 00:00:00 GMT', kasitteleHaku = null, edellinen = null } = {}) => {
  const haut = [];
  const logi = [];
  const verhot = [];
  const intervallit = [];
  const ajastinFn = [];
  const roomObjects = {};

  const fakeCanvas = {
    width: 1000,
    height: 800,
    parentNode: {
      insertBefore(el) { verhot.push(el); return el; },
    },
  };
  const fakeDoc = {
    body: { appendChild() {} },
    querySelectorAll: (sel) => (sel === 'canvas' ? [fakeCanvas] : []),
    createElement: () => ({
      style: { opacity: '1', cssText: '' },
      textContent: '',
      remove() { this._removed = true; },
    }),
  };

  class FakeInput {}
  class FakeEvent { constructor(t, init) { this.type = t; Object.assign(this, init || {}); } }
  class FakeCustomEvent extends FakeEvent {}

  const e = {
    activeRoomId: alkuHuone,
    _sessionDataManager: { _userId: 99, _name: 'test' },
    _roomSessionManager: { getSession: () => null },
    createRoomInstance(r) { this.activeRoomId = r; return 1; },
    removeRoomInstance(r) { if (this.activeRoomId === r) this.activeRoomId = 0; return 1; },
    objectsInitialized() {},
    getRoomObjects: (r, cat) => (roomObjects[r + ':' + cat] || []),
    getRoomObject: () => null,
  };

  const win = {
    NitroDevTools: { roomEngine: e },
    dispatchEvent: () => true,
    huoneskriptit: edellinen,
    __logi: logi,
  };

  const fetchImpl = (url) => {
    const polku = url.startsWith(POHJA) ? url.slice(POHJA.length) : url;
    haut.push(polku);
    if (kasitteleHaku) {
      const r = kasitteleHaku(polku, haut.length);
      if (r) return r;
    }
    if (polku === 'huoneet.json') {
      return Promise.resolve(luoVastaus(JSON.stringify(listaObj.lista), listaObj.julkaisu || julkaisu));
    }
    if (Object.prototype.hasOwnProperty.call(skriptit, polku)) {
      return Promise.resolve(luoVastaus(skriptit[polku], listaObj.julkaisu || julkaisu));
    }
    return Promise.resolve(luoVastaus('', listaObj.julkaisu || julkaisu));
  };

  let idSeq = 1;
  const setIntervalFake = (fn, ms) => {
    const id = idSeq++;
    const rec = { id, fn, ms, cleared: false };
    intervallit.push(rec);
    ajastinFn.push(rec);
    return id;
  };
  const clearIntervalFake = (id) => {
    const rec = intervallit.find((x) => x.id === id);
    if (rec) rec.cleared = true;
  };
  let nowMs = 0;
  const setTimeoutFake = (fn) => { fn(); return 0; };

  const prevWin = globalThis.window;
  globalThis.window = win;
  const f = new Function(
    'window', 'document', 'addEventListener', 'removeEventListener',
    'HTMLInputElement', 'Event', 'CustomEvent', 'fetch',
    'setInterval', 'clearInterval', 'setTimeout', 'performance', 'crypto',
    'TextDecoder', 'console',
    src
  );

  f(
    win, fakeDoc, () => {}, () => {},
    FakeInput, FakeEvent, FakeCustomEvent, fetchImpl,
    setIntervalFake, clearIntervalFake, setTimeoutFake,
    { now: () => nowMs },
    crypto.webcrypto,
    TextDecoder,
    { warn: () => {}, info: () => {}, log: () => {}, error: () => {} }
  );

  const hs = win.huoneskriptit;
  const ajaTiki = async () => {
    const tiki = intervallit.find((x) => !x.cleared && x.ms === 30000);
    if (tiki) await tiki.fn();
  };
  const ajaVerho = () => {
    for (const r of intervallit) if (!r.cleared && r.ms === 50) r.fn();
  };
  const verhoNakyy = () => !!(hs.verho && hs.verho._el);
  const etene = (ms) => { nowMs += ms; };
  const lopeta = () => { try { hs.pysayta(); } catch (_) {} if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin; };
  return { hs, win, e, haut, logi, verhot, intervallit, ajaTiki, ajaVerho, verhoNakyy, etene, lopeta };
};

const tulokset = [];
const ajaTesti = async (nimi, fn) => {
  try {
    await fn();
    tulokset.push({ nimi, ok: true });
    console.log('PASS ' + nimi);
  } catch (err) {
    tulokset.push({ nimi, ok: false, viesti: err.message });
    console.log('FAIL ' + nimi + ' -> ' + err.message);
  }
};
const assert = (ehto, viesti) => { if (!ehto) throw new Error(viesti); };

(async () => {
  // 1. huoneet.json-merkintä ja versionumero
  await ajaTesti('huoneet.json merkitsee zombit-jaettu.js:n vainOmaHuone-listaan ja versio on noussut 0.8.0 -> 0.8.1+', async () => {
    assert(Array.isArray(huoneetJson.vainOmaHuone) && huoneetJson.vainOmaHuone.includes('huoneet/zombit-jaettu.js'),
      'huoneet.json:vainOmaHuone puuttuu tai ei sisällä huoneet/zombit-jaettu.js');
    const vm1 = (src.match(/\/\/\s*@version\s+([^\r\n]+)/) || [])[1];
    const vm2 = (src.match(/versio:\s*'([^']+)'/) || [])[1];
    assert(vm1 && vm2 && vm1 === vm2, 'versiot eivät täsmää: ' + vm1 + ' vs ' + vm2);
    assert(vm1 !== '0.8.0', 'versio on yhä 0.8.0');
  });

  // 2. Latausjärjestys huoneeseen tultaessa: ensin huoneet.json + oma huone + kaikki, muut vasta objectsInitialized jälkeen
  await ajaTesti('Latausjärjestys: ensin huoneet.json, oma huone (1161) ja kaikki; muut vasta objectsInitialized jälkeen', async () => {
    const skriptit = luoOletusSkriptit();
    const listaObj = luoPieniLista(skriptit);
    const t = kasaa({ alkuHuone: 1161, skriptit, listaObj });
    await flush();

    // Ennen objectsInitialized: vain huoneet.json, kaikki ja 1161
    assert(t.haut[0] === 'huoneet.json', 'ensimmäinen haku ei ollut huoneet.json: ' + t.haut[0]);
    assert(t.haut.includes('huoneet/1161.js'), 'oman huoneen 1161.js ei latautunut heti');
    assert(t.haut.includes('kayttajat/kayttajaskriptit.js'), 'kaikki-skripti ei latautunut heti');
    assert(!t.haut.includes('huoneet/424.js'), 'muun huoneen 424.js haettiin ennen objectsInitialized:ia: ' + t.haut.join(', '));
    assert(!t.haut.includes('huoneet/1167-ydin.js'), 'muun huoneen 1167-ydin.js haettiin ennen objectsInitialized:ia');
    assert(!t.haut.includes('huoneet/zombit-jaettu.js'), 'zombit-jaettu.js haettiin huoneessa 1161');
    assert(t.logi.includes('run:1161:huoneet/1161.js'), '1161.js ei käynnistynyt heti');
    assert(t.logi.includes('run:*:kayttajat/kayttajaskriptit.js'), 'kaikki-skripti ei käynnistynyt heti');

    // Nyt objectsInitialized('1161') laukeaa -> muut huoneet haetaan, mutta ei zombit-jaettu.js
    t.e.objectsInitialized('1161');
    await flush();
    assert(t.haut.includes('huoneet/424.js'), 'muut huoneet eivät latautuneet objectsInitialized:n jälkeen');
    assert(t.haut.includes('huoneet/1167-ydin.js'), '1167-ydin.js ei latautunut objectsInitialized:n jälkeen');
    assert(!t.haut.includes('huoneet/zombit-jaettu.js'), 'zombit-jaettu.js haettiin huoneessa 1161 myös esilatauksen jälkeen');
    t.lopeta();
  });

  // 3. Hotellinäkymä (huone 0): muut huoneet esiladataan ilman objectsInitialized:ia, mutta ei zombeja
  await ajaTesti('Hotellinäkymä (huone 0): esilataa muut huoneet heti, mutta ei zombit-jaettu.js:ää', async () => {
    const skriptit = luoOletusSkriptit();
    const listaObj = luoPieniLista(skriptit);
    const t = kasaa({ alkuHuone: 0, skriptit, listaObj });
    await flush();

    assert(t.haut.includes('huoneet/424.js'), 'muita huoneita ei esiladattu hotellinäkymässä');
    assert(t.haut.includes('huoneet/1161.js'), '1161.js ei esiladattu hotellinäkymässä');
    assert(!t.haut.includes('huoneet/zombit-jaettu.js'), 'zombit-jaettu.js haettiin hotellinäkymässä');
    t.lopeta();
  });

  // 4. Tyhjä huone (objectsInitialized ei koskaan laukea): 30 s tiki vapauttaa esilatauksen, mutta ei zombeja
  await ajaTesti('Tyhjä huone (ei objectsInitialized): olemassa oleva 30 s tiki vapauttaa esilatauksen ilman zombeja', async () => {
    const skriptit = luoOletusSkriptit();
    const listaObj = luoPieniLista(skriptit);
    const t = kasaa({ alkuHuone: 1161, skriptit, listaObj });
    await flush();
    assert(!t.haut.includes('huoneet/424.js'), '424.js haettiin liian aikaisin');

    await t.ajaTiki();
    await flush();
    assert(t.haut.includes('huoneet/424.js'), '424.js jäi hakematta tyhjässä huoneessa tikin jälkeen');
    assert(!t.haut.includes('huoneet/zombit-jaettu.js'), 'zombit-jaettu.js haettiin tyhjässä huoneessa 1161');
    t.lopeta();
  });

  // 5. Huoneisiin 684, 811 ja 817 tultaessa skriptit käynnistyvät järjestyksessä vasta zombin tultua ja verho pysyy
  for (const r of [684, 811, 817]) {
    await ajaTesti('Huone ' + r + ': zombit-jaettu.js haetaan vasta huoneessa, järjestys säilyy ja verho pysyy kunnes zombi on käynnissä', async () => {
      const skriptit = luoOletusSkriptit();
      const listaObj = luoPieniLista(skriptit);
      let paastaZombi = null;
      const t = kasaa({
        alkuHuone: 0,
        skriptit,
        listaObj,
        kasitteleHaku: (polku) => {
          if (polku === 'huoneet/zombit-jaettu.js') {
            return new Promise((res) => { paastaZombi = () => res(luoVastaus(skriptit[polku], listaObj.julkaisu)); });
          }
          return null;
        },
      });
      await flush();
      assert(!t.haut.includes('huoneet/zombit-jaettu.js'), 'zombit-jaettu.js haettiin jo hotellinäkymässä ennen huonetta ' + r);

      t.logi.length = 0;
      t.e.createRoomInstance(r);
      await flush();
      assert(typeof paastaZombi === 'function', 'zombit-jaettu.js hakua ei aloitettu huoneeseen ' + r + ' tultaessa');

      // Zombi ei ole vielä tullut: muiden skriptien ei pidä käynnistyä ennen zombia
      const muutEnnen = t.logi.filter((x) => x.startsWith('run:' + r + ':'));
      assert(muutEnnen.length === 0, 'skriptit käynnistyivät ennen zombin tuloa: ' + muutEnnen.join(', '));

      // Verho pysyy päällä vaikka kulunut >= VERHO.min ja >= VERHO.vakaa
      t.etene(500); t.ajaVerho();
      t.etene(500); t.ajaVerho();
      assert(t.verhoNakyy(), 'verho poistui ennen kuin zombit-jaettu.js saapui huoneeseen ' + r);

      // Päästä zombit-jaettu.js -> kaikki kolme käynnistyvät huoneet.json:n järjestyksessä
      paastaZombi();
      await flush(12);
      const ajetut = t.logi.filter((x) => x.startsWith('run:' + r + ':'));
      const odotettu = listaObj.lista.huoneet[String(r)].skriptit.map((p) => 'run:' + r + ':' + p);
      assert(JSON.stringify(ajetut) === JSON.stringify(odotettu),
        'väärä käynnistysjärjestys: ' + JSON.stringify(ajetut) + ' !== ' + JSON.stringify(odotettu));

      // Nyt verho voi poistua kun vakaus täyttyy
      t.etene(500); t.ajaVerho();
      t.etene(500); t.ajaVerho();
      assert(!t.verhoNakyy(), 'verho jäi päälle vaikka zombit-jaettu.js käynnistyi');
      t.lopeta();
    });
  }

  // 6. Pelaaja lähtee huoneesta 684 kesken zombihaun -> zombia ei käynnistetä väärässä huoneessa
  await ajaTesti('Huoneesta 684 poistuminen kesken haun ei käynnistä zombia väärässä huoneessa', async () => {
    const skriptit = luoOletusSkriptit();
    const listaObj = luoPieniLista(skriptit);
    let paastaZombi = null;
    const t = kasaa({
      alkuHuone: 0,
      skriptit,
      listaObj,
      kasitteleHaku: (polku) => {
        if (polku === 'huoneet/zombit-jaettu.js') {
          return new Promise((res) => { paastaZombi = () => res(luoVastaus(skriptit[polku], listaObj.julkaisu)); });
        }
        return null;
      },
    });
    await flush();
    t.logi.length = 0;

    t.e.createRoomInstance(684);
    await flush();
    assert(typeof paastaZombi === 'function', 'zombin hakua ei aloitettu');

    // Pelaaja vaihtaa huoneeseen 656 ennen kuin zombit-jaettu.js valmistuu
    t.e.createRoomInstance(656);
    await flush();
    paastaZombi();
    await flush(12);

    assert(!t.logi.some((x) => x.includes('zombit-jaettu.js')), 'zombit-jaettu.js käynnistyi väärässä huoneessa: ' + t.logi.join(', '));
    assert(t.hs.huone === 656, 'huone ei ole 656');
    t.lopeta();
  });

  // 7. Huoneeseen mennään ennen kuin sen skriptit on esiladattu -> haetaan heti etusijalla
  await ajaTesti('Siirtyminen esilataamattomaan huoneeseen hakee sen skriptit heti etusijalla', async () => {
    const skriptit = luoOletusSkriptit();
    const listaObj = luoPieniLista(skriptit);
    let paastaJson = null;
    let jsonNro = 0;
    const t = kasaa({
      alkuHuone: 1161,
      skriptit,
      listaObj,
      kasitteleHaku: (polku) => {
        // Ensimmäinen huoneet.json päästetään heti; toinen (vaihdon yhteydessä) jumitetaan hetkeksi
        if (polku === 'huoneet.json') {
          jsonNro++;
          if (jsonNro === 2) {
            return new Promise((res) => { paastaJson = () => res(luoVastaus(JSON.stringify(listaObj.lista), listaObj.julkaisu)); });
          }
        }
        return null;
      },
    });
    await flush();
    assert(!t.haut.includes('huoneet/424.js'), '424.js oli jo esiladattu');

    // Vaihdetaan huoneeseen 424 ennen objectsInitialized:ia ja ennen toisen huoneet.json:n vastausta
    t.haut.length = 0;
    t.e.createRoomInstance(424);
    await flush();
    assert(t.haut.includes('huoneet/424.js'), '424.js:ää ei haettu heti etusijalla ennen huoneet.json:n valmistumista: ' + t.haut.join(', '));
    assert(t.logi.includes('run:424:huoneet/424.js'), '424.js ei käynnistynyt heti pikahaun jälkeen');
    assert(!t.haut.includes('huoneet/1167-ydin.js'), 'muun huoneen 1167-ydin.js haettiin ennen 424:n kalusteita');
    if (paastaJson) paastaJson();
    await flush();
    t.lopeta();
  });

  // 8. Julkaisun jälkeinen uudelleentarkistus (tiivisteet + 30 s tiki) ei hae zombeja muualla
  await ajaTesti('Julkaisun jälkeinen uudelleentarkistus huoneessa 1161 ei hae zombit-jaettu.js:ää, mutta päivittää muun muuttuneen', async () => {
    const skriptit = luoOletusSkriptit();
    const listaObj = luoPieniLista(skriptit, { julkaisu: 'Mon, 01 Jan 2026 00:00:00 GMT' });
    const t = kasaa({ alkuHuone: 1161, skriptit, listaObj });
    await flush();
    t.e.objectsInitialized('1161');
    await flush();
    t.haut.length = 0;

    // Uusi julkaisu: 1161.js ja 424.js muuttuvat (ja zombit-jaettu.js myös), Last-Modified vaihtuu
    skriptit['huoneet/1161.js'] = `window.__logi.push('run:1161:v2');`;
    skriptit['huoneet/zombit-jaettu.js'] = `window.__logi.push('run:z:v2');`;
    const uusiLista = luoPieniLista(skriptit, { julkaisu: 'Mon, 01 Jan 2026 00:01:00 GMT' });
    listaObj.lista = uusiLista.lista;
    listaObj.julkaisu = uusiLista.julkaisu;

    await t.ajaTiki();
    await flush();

    assert(t.haut.includes('huoneet/1161.js'), 'päivitetty 1161.js ei latautunut julkaisun jälkeen');
    assert(t.logi.includes('run:1161:v2'), 'päivitetty 1161.js ei käynnistynyt julkaisun jälkeen');
    assert(t.haut.includes('huoneet/424.js'), 'muun huoneen 424.js ei tarkistunut julkaisun jälkeen');
    assert(!t.haut.includes('huoneet/zombit-jaettu.js'), 'zombit-jaettu.js haettiin huoneessa 1161 julkaisun jälkeen');
    t.lopeta();
  });

  // 9. Itsepäivitys kesken huoneen ei jätä esilatausta jumiin
  await ajaTesti('Huoneessa 684 julkaisun jälkeinen uudelleentarkistus hakee myös zombit-jaettu.js:n', async () => {
    const skriptit = luoOletusSkriptit();
    const listaObj = luoPieniLista(skriptit, { julkaisu: 'Mon, 01 Jan 2026 00:00:00 GMT' });
    const t = kasaa({ alkuHuone: 684, skriptit, listaObj });
    await flush();
    assert(t.haut.includes('huoneet/zombit-jaettu.js'), 'zombit-jaettu.js ei latautunut huoneessa 684');
    t.e.objectsInitialized('684');
    await flush();
    t.haut.length = 0;

    skriptit['huoneet/zombit-jaettu.js'] = `window.__logi.push('run:684:z:v2');`;
    const uusiLista = luoPieniLista(skriptit, { julkaisu: 'Mon, 01 Jan 2026 00:02:00 GMT' });
    listaObj.lista = uusiLista.lista;
    listaObj.julkaisu = uusiLista.julkaisu;

    await t.ajaTiki();
    await flush();
    assert(t.haut.includes('huoneet/zombit-jaettu.js'), 'päivitetty zombit-jaettu.js ei latautunut huoneessa 684');
    assert(t.logi.includes('run:684:z:v2'), 'päivitetty zombit-jaettu.js ei käynnistynyt huoneessa 684');
    t.lopeta();
  });

  const ohi = tulokset.filter((x) => !x.ok).length;
  console.log((vanha ? '[VANHA] ' : '[UUSI] ') + (tulokset.length - ohi) + '/' + tulokset.length + ' läpi');
  process.exit(ohi ? 1 : 0);
})();
