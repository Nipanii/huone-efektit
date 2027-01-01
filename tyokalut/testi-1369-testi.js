// Testit huoneet/1369-testi.js: synteettisten testipelaajien luonti, liike, asennot, tunnukset ja purku.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const KOODI = fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1369-testi.js'), 'utf8');

let lapaisseet = 0;
const testi = (nimi, fn) => {
  fn();
  lapaisseet++;
  console.log('OK:', nimi);
};

function luoYmp({ huone = 1369 } = {}) {
  const oliot = new Map();
  const loki = [];
  const ajastimet = new Set();
  const ruudut = new Map(); // requestAnimationFrame-kutsut
  let seuraavaTimer = 1;
  let nytMs = 1000;

  function Vec3(x, y, z) { this.x = x; this.y = y || 0; this.z = z || 0; }

  const roomEngine = {
    activeRoomId: huone,
    getRoomObjects: () => [...oliot.values()],
    getRoomObject: (r, id) => oliot.get(id) || null,
    getFurnitureStackingHeightMap: () => ({ getTileHeight: () => 0 }),
    addRoomObjectUser: (r, id, loc, dir, headDir, type, figure) => {
      const o = {
        id,
        type: 'user',
        loc: new Vec3(loc.x, loc.y, loc.z),
        dir: { x: dir.x, y: dir.y, z: dir.z },
        figure,
        sex: 'M',
        posture: 'std',
        getLocation: function () { return this.loc; },
        getDirection: function () { return this.dir; },
      };
      oliot.set(id, o);
      loki.push({ t: 'add', id, x: loc.x, y: loc.y, figure });
      return true;
    },
    updateRoomObjectUserFigure: (r, id, figure, sex) => {
      const o = oliot.get(id);
      if (o) { o.figure = figure; o.sex = sex; }
      loki.push({ t: 'figure', id, figure, sex });
    },
    updateRoomObjectUserLocation: (r, id, loc, _a, _b, _c, dir) => {
      const o = oliot.get(id);
      if (o) {
        o.loc = new Vec3(loc.x, loc.y, loc.z);
        if (dir) o.dir = { x: dir.x, y: dir.y, z: dir.z };
      }
      loki.push({ t: 'loc', id, x: loc.x, y: loc.y, dir: dir ? dir.x : null });
    },
    updateRoomObjectUserPosture: (r, id, posture) => {
      const o = oliot.get(id);
      if (o) o.posture = posture;
      loki.push({ t: 'posture', id, posture });
    },
    updateRoomObjectUserAction: (r, id, key, value) => {
      const o = oliot.get(id);
      if (o) {
        if (!o.actions) o.actions = {};
        o.actions[key] = value;
      }
      loki.push({ t: 'action', id, key, value });
    },
    removeRoomObjectUser: (r, id) => {
      oliot.delete(id);
      loki.push({ t: 'remove', id });
    },
  };

  const sandbox = {
    window: { NitroDevTools: { roomEngine } },
    kupla: { roomId: () => huone },
    Date: { now: () => nytMs },
    setTimeout: (fn) => {
      const id = seuraavaTimer++;
      ajastimet.add(id);
      return id;
    },
    clearTimeout: (id) => { ajastimet.delete(id); },
    requestAnimationFrame: (fn) => {
      const id = seuraavaTimer++;
      ajastimet.add(id);
      ruudut.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => { ajastimet.delete(id); },
    console,
  };
  sandbox.window.window = sandbox.window;

  const pois = vm.runInNewContext(`(function () {\n${KOODI}\n})()`, sandbox, { filename: 'huoneet/1369-testi.js' });
  return {
    window: sandbox.window,
    api: sandbox.window.squid1369Testi,
    oliot,
    loki,
    ajastimet,
    pois,
    etene: (ms) => { nytMs += ms; },
    // Kello ja piirtoruudut 16 ms välein.
    eteneAika: (ms) => {
      for (let t = 0; t < ms; t += 16) {
        nytMs += 16;
        const ajo = [...ruudut].filter(([id]) => ajastimet.has(id));
        ruudut.clear();
        for (const [id, fn] of ajo) { ajastimet.delete(id); fn(nytMs); }
      }
    },
  };
}

testi('ei asennu väärään huoneeseen', () => {
  const ymp = luoYmp({ huone: 424 });
  assert.strictEqual(ymp.api, undefined);
  assert.strictEqual(typeof ymp.pois, 'function');
  ymp.pois();
});

testi('luo testihahmot omalle tunnusalueelle ja erottaa ne ihmisistä sekä apuhahmoista', () => {
  const ymp = luoYmp();
  assert.ok(ymp.api);
  ymp.api.paivita({
    pelaajat: [
      { id: 1, nimi: 'Oikea', x: 10, y: 50, d: 0 },
      { id: 2, nimi: 'Testi-1', botti: true, x: 9, y: 53, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false },
      { id: 3, nimi: 'Testi-2', botti: true, x: 14, y: 53, d: 0, figure: 'hr-515-33', sex: 'F', makaa: false },
    ],
  });
  assert.strictEqual(ymp.api.maara(), 2);
  const idt = ymp.api.idt();
  assert.strictEqual(idt.length, 2);
  for (const id of idt) {
    assert.ok(id < -10000000, 'tunnuksen on oltava < -10000000');
    assert.notStrictEqual(id, -960001, 'ei saa törmätä 1369-veri.js:ään');
    assert.strictEqual(ymp.api.onBotti(id), true);
  }
  assert.strictEqual(ymp.api.onBotti(-960001), false, '1369-veri.js apuhahmo ei ole testibotti');
  assert.strictEqual(ymp.api.onBotti(1), false, 'oikea pelaaja ei ole testibotti');
  assert.strictEqual(ymp.api.tiedot(idt[0]).name, 'Testi-1');
  assert.strictEqual(ymp.api.tiedot(idt[1]).name, 'Testi-2');
  ymp.pois();
});

testi('liike asettaa kävelyanimaation (mv) ja kulkusuunnan, kaatuminen asettaa lay', () => {
  const ymp = luoYmp();
  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Testi-1', botti: true, x: 10, y: 53, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false },
    ],
  });
  const id = ymp.api.idt()[0];
  assert.strictEqual(ymp.oliot.get(id).posture, 'std');

  ymp.etene(120);
  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Testi-1', botti: true, x: 10, y: 52.5, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false },
    ],
  });
  ymp.eteneAika(230); // 1381 lähtee pienen puskurin jälkeen
  assert.strictEqual(ymp.oliot.get(id).posture, 'mv', 'liikkuva botti käyttää mv-asentoa');
  assert.strictEqual(ymp.oliot.get(id).dir.x, 0, 'pohjoiseen (y pienenee) suunta on 0');
  assert.ok(ymp.ajastimet.size > 0, 'animaatiosilmukka käynnissä liikkeen aikana');

  ymp.etene(120);
  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Testi-1', botti: true, x: 10, y: 52.5, d: 0, figure: 'hr-115-42', sex: 'M', makaa: true },
    ],
  });
  assert.strictEqual(ymp.oliot.get(id).posture, 'lay', 'ammuttu botti kaatuu lay-asentoon');
  ymp.pois();
  assert.strictEqual(ymp.ajastimet.size, 0, 'purku siivoaa kaikki ajastimet');
});

testi('tyhjä lista ja pois() poistavat kaikki hahmot ja ajastimet', () => {
  const ymp = luoYmp();
  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Testi-1', botti: true, x: 10, y: 53, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false },
      { id: 3, nimi: 'Testi-2', botti: true, x: 14, y: 53, d: 0, figure: 'hr-515-33', sex: 'F', makaa: false },
    ],
  });
  assert.strictEqual(ymp.oliot.size, 2);
  ymp.api.paivita({ pelaajat: [] });
  assert.strictEqual(ymp.oliot.size, 0, 'tyhjä lista poisti kaikki hahmot');
  assert.strictEqual(ymp.api.maara(), 0);
  assert.strictEqual(ymp.ajastimet.size, 0, 'ajastimia ei jäänyt');

  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Testi-1', botti: true, x: 10, y: 53, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false },
    ],
  });
  ymp.etene(120);
  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Testi-1', botti: true, x: 10, y: 52.5, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false },
    ],
  });
  ymp.pois();
  assert.strictEqual(ymp.oliot.size, 0, 'pois() poisti kaikki hahmot');
  assert.strictEqual(ymp.ajastimet.size, 0, 'pois() perui kaikki ajastimet');
  assert.strictEqual(ymp.window.squid1369Testi, undefined, 'globaali viite poistettu');
});

testi('eleet välitetään figure_dance- ja figure_expression-arvoilla ja nollataan loppuessa tai kaatuessa', () => {
  const ymp = luoYmp();
  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Pelaaja 067', botti: true, x: 10, y: 53, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false, ele: 'heilutus' },
    ],
  });
  const id = ymp.api.idt()[0];
  assert.strictEqual(ymp.oliot.get(id).actions.figure_expression, 1, 'heilutus = 1');

  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Pelaaja 067', botti: true, x: 10, y: 53, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false, ele: 'tanssi' },
    ],
  });
  assert.strictEqual(ymp.oliot.get(id).actions.figure_dance, 1, 'tanssi = 1');
  assert.strictEqual(ymp.oliot.get(id).actions.figure_expression, 0, 'vanha ele nollattu');

  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Pelaaja 067', botti: true, x: 10, y: 53, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false, ele: 'hyppy' },
    ],
  });
  assert.strictEqual(ymp.oliot.get(id).actions.figure_dance, 0, 'tanssi nollattu');
  assert.strictEqual(ymp.oliot.get(id).actions.figure_expression, 6, 'hyppy = 6');

  ymp.api.paivita({
    pelaajat: [
      { id: 2, nimi: 'Pelaaja 067', botti: true, x: 10, y: 53, d: 0, figure: 'hr-115-42', sex: 'M', makaa: true, ele: 'tanssi' },
    ],
  });
  assert.strictEqual(ymp.oliot.get(id).actions.figure_dance, 0, 'kaatuessa ei tanssita');
  assert.strictEqual(ymp.oliot.get(id).actions.figure_expression, 0, 'kaatuessa ei elehditä');
  ymp.pois();
});

testi('kävelyasento ei katkea, kun tilaviesti myöhästyy tai toistaa saman paikan', () => {
  const ymp = luoYmp();
  const tila = (y) => ({ pelaajat: [{ id: 2, nimi: 'Pelaaja 067', botti: true, x: 10, y, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false }] });
  ymp.api.paivita(tila(50));
  const id = ymp.api.idt()[0];
  let y = 50;
  const vaihdot = () => ymp.loki.filter((l) => l.t === 'posture' && l.id === id).map((l) => l.posture);
  for (const vali of [100, 100, 160, 100, 230, 100]) {
    y -= 0.2;
    ymp.api.paivita(tila(y));
    ymp.eteneAika(vali / 2);
    ymp.api.paivita(tila(y));
    ymp.eteneAika(vali / 2);
  }
  assert.deepStrictEqual(vaihdot(), ['mv'], 'yksi yhtenäinen kävely');
  ymp.eteneAika(600);
  assert.deepStrictEqual(vaihdot(), ['mv', 'std'], 'pysähtyy');
});

// Vain 1381: 1369-testi.js venyttää askeleen viestivälin mittaiseksi.
if (KOODI.includes('PUSKURI_MS')) {
  testi('kävelyn nopeus on tasainen, vaikka tilaviestit tulevat epätasaisesti (omistaja 1.1.2027 19:19)', () => {
    const ymp = luoYmp();
    const tila = (y) => ({ pelaajat: [{ id: 2, nimi: 'Pelaaja 067', botti: true, x: 10, y, d: 0, figure: 'hr-115-42', sex: 'M', makaa: false }] });
    ymp.api.paivita(tila(50));
    const id = ymp.api.idt()[0];
    let y = 50;
    for (const vali of [100, 60, 190, 50, 100, 220, 40, 90, 130, 30, 170, 100]) {
      y -= 0.2;
      ymp.api.paivita(tila(y));
      ymp.eteneAika(vali);
    }
    ymp.eteneAika(800);
    const ys = ymp.loki.filter((l) => l.t === 'loc' && l.id === id).map((l) => l.y);
    const askeleet = ys.slice(1).map((v, i) => ys[i] - v).slice(1, -1);
    assert.ok(Math.max(...askeleet) < 0.042 && Math.min(...askeleet) > 0.01, `${Math.min(...askeleet)}-${Math.max(...askeleet)} ruutua / 16 ms`);
    assert.ok(Math.abs(ys[ys.length - 1] - y) < 1e-6, 'perille asti');
    ymp.pois();
  });
}

console.log(`\nKAIKKI ${lapaisseet} TESTIÄ LÄPI`);
