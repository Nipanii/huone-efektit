// Testit huoneet/1369.js -skriptille (ilman selainta, Node.js).
// Ajo: node tyokalut/testi-1369.js
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(ROOT, 'huoneet', '1369.js');
const code = fs.readFileSync(SCRIPT_PATH, 'utf8');

class Vec3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
}

function createEnv(roomId = 1369, opts = {}) {
  const players = [];
  const wallObjects = [];
  const floorObjects = [];
  const floorAdded = new Map();
  let now = opts.startTime || 0;
  let nextRafId = 1;
  const rafs = new Map();
  let nextTimerId = 1;
  const timers = new Map();
  let randValues = opts.randValues ? [...opts.randValues] : null;
  let randIdx = 0;

  const mathObj = Object.create(Math);
  mathObj.random = () => {
    if (randValues && randValues.length) {
      const v = randValues[randIdx % randValues.length];
      randIdx++;
      return v;
    }
    return 0.5;
  };

  const makeModel = (values) => ({
    getValue(k) { return values[k]; },
    setValue(k, v) { values[k] = v; },
  });

  const addPlayer = (id, x, y, z = 0) => {
    const p = {
      id,
      _loc: new Vec3(x, y, z),
      getLocation() { return this._loc; },
      move(nx, ny, nz = this._loc.z) { this._loc = new Vec3(nx, ny, nz); },
    };
    players.push(p);
    return p;
  };

  const addClock = (state = 0, typeId = 3645, x = 6, y = 5, category = 10) => {
    const c = {
      id: 9001,
      _state: state,
      model: makeModel({ furniture_type_id: typeId, furniture_data: String(state) }),
      getLocation() { return new Vec3(x, y, 0); },
      getState(i = 0) { return i === 0 ? this._state : 0; },
      setState(s) {
        this._state = s;
        this.model.setValue('furniture_data', String(s));
      },
    };
    if (category === 10) floorObjects.push(c);
    else wallObjects.push(c);
    return c;
  };

  const roomEngine = {
    activeRoomId: roomId,
    getRoomObject() { return null; },
    getRoomObjects(rid, cat) {
      if (rid !== roomId) return [];
      if (cat === 100) return players;
      if (cat === 20) return wallObjects;
      if (cat === 10) return [...floorObjects, ...floorAdded.values()];
      return [];
    },
    addFurnitureFloorByTypeName(rid, id, typeName, loc, dir, state, data) {
      if (rid !== roomId) return false;
      const modelVals = {};
      if (data && typeof data.writeRoomObjectModel === 'function') {
        data.writeRoomObjectModel(makeModel(modelVals));
      }
      floorAdded.set(id, { id, typeName, loc, dir, state, modelVals });
      return true;
    },
    removeRoomObjectFloor(rid, id) {
      if (rid !== roomId) return false;
      return floorAdded.delete(id);
    },
  };

  const windowObj = {
    NitroDevTools: { roomEngine },
  };
  const kuplaObj = {
    roomId: () => roomId,
  };

  const sandbox = {
    window: windowObj,
    kupla: kuplaObj,
    Math: mathObj,
    Number,
    String,
    Set,
    Map,
    Array,
    Object,
    console,
    performance: { now: () => now },
    requestAnimationFrame(fn) {
      const id = nextRafId++;
      rafs.set(id, fn);
      return id;
    },
    cancelAnimationFrame(id) {
      rafs.delete(id);
    },
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      timers.set(id, { kind: 'timeout', fn, ms });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    setInterval(fn, ms) {
      const id = nextTimerId++;
      timers.set(id, { kind: 'interval', fn, ms });
      return id;
    },
    clearInterval(id) { timers.delete(id); },
  };

  const wrapped = `(function(kupla){\n${code}\n})(kupla)`;
  const cleanup = vm.runInNewContext(wrapped, sandbox, { filename: 'huoneet/1369.js' });

  const tick = (dtMs = 16) => {
    now += dtMs;
    const cbs = [...rafs.entries()];
    rafs.clear();
    for (const [, fn] of cbs) fn();
  };

  const advance = (ms) => { now += ms; };

  return {
    window: windowObj,
    roomEngine,
    players,
    wallObjects,
    floorObjects,
    floorAdded,
    rafs,
    timers,
    addPlayer,
    addClock,
    tick,
    advance,
    getNow: () => now,
    cleanup,
    setRandValues(vals) { randValues = [...vals]; randIdx = 0; },
  };
}

const tulokset = [];
const virheet = [];
function testi(nimi, fn) {
  try {
    fn();
    tulokset.push(`OK: ${nimi}`);
  } catch (err) {
    tulokset.push(`FAIL: ${nimi} -> ${err.message}`);
    virheet.push(nimi);
  }
}

// a) kävely ruutu kerrallaan kentältä riville 43 (2 ruutua/s) ei tee lätäkköä
testi('a) kävely ruutu kerrallaan kentältä riville 43 ei tee lätäkköä', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 12, 37, 0.5);
  for (let y = 37; y <= 43; y++) {
    p.move(12, y, 0.5);
    env.tick(500);
  }
  assert.strictEqual(env.floorAdded.size, 0, `Odotettiin 0 lätäkköä, saatiin ${env.floorAdded.size}`);
  assert.strictEqual(env.window.squid1369.latakot(), 0);
  env.cleanup();
});

// b) hyppy kentältä 12,20 riville 43 tekee 4 lätäkköä, joista yksi täsmälleen 12,20:ssä ja oikealla z:lla
testi('b) hyppy kentältä 12,20 riville 43 tekee 4 lätäkköä, yksi täsmälleen 12,20 oikealla z:lla', () => {
  const env = createEnv(1369, { randValues: [0.1, 0.9, 0.0, 0.3, 1.0, 0.8, 0.4, 0.6, 0.2, 0.5] });
  env.addClock(0);
  const p = env.addPlayer(1, 12, 20, 1.75);
  env.tick();
  p.move(12, 43, 0);
  env.tick();

  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 4, `Odotettiin 4 lätäkköä, saatiin ${list.length}`);
  assert.strictEqual(env.window.squid1369.latakot(), 4);
  assert.ok(list.every((o) => o.typeName === 'hp_blood'), 'Kaikkien lätäköiden typeName tulee olla hp_blood');
  assert.ok(list.every((o) => o.loc.z === 1.75), 'Kaikkien lätäköiden korkeus tulee olla viimeinen kenttä-z 1.75');
  assert.ok(list.some((o) => o.loc.x === 12 && o.loc.y === 20 && o.loc.z === 1.75), 'Yksi lätäkkö tulee olla täsmälleen 12,20 z=1.75');
  assert.ok(list.every((o) => o.loc.x >= 5 && o.loc.x <= 23 && o.loc.y >= 10 && o.loc.y <= 40), 'Kaikki lätäköt alueella x 5-23, y 10-40');
  env.cleanup();
});

// c) kaksi pelaajaa samassa päivityksessä: 8 lätäkköä oikeissa paikoissa
testi('c) kaksi pelaajaa samassa päivityksessä: 8 lätäkköä oikeissa paikoissa', () => {
  const env = createEnv(1369, { randValues: [0.0, 0.0, 0.0, 0.2, 1.0, 1.0, 1.0, 0.8] });
  env.addClock(0);
  const p1 = env.addPlayer(1, 5, 10, 0.2);
  const p2 = env.addPlayer(2, 23, 40, 2.4);
  env.tick();
  p1.move(10, 43, 0);
  p2.move(18, 43, 0);
  env.tick();

  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 8, `Odotettiin 8 lätäkköä, saatiin ${list.length}`);
  assert.strictEqual(env.window.squid1369.latakot(), 8);
  assert.ok(list.some((o) => o.loc.x === 5 && o.loc.y === 10 && o.loc.z === 0.2), 'Pelaajan 1 päälätäkkö puuttuu');
  assert.ok(list.some((o) => o.loc.x === 23 && o.loc.y === 40 && o.loc.z === 2.4), 'Pelaajan 2 päälätäkkö puuttuu');
  const z02 = list.filter((o) => o.loc.z === 0.2);
  const z24 = list.filter((o) => o.loc.z === 2.4);
  assert.strictEqual(z02.length, 4, 'Pelaajalta 1 tulee tulla 4 lätäkköä');
  assert.strictEqual(z24.length, 4, 'Pelaajalta 2 tulee tulla 4 lätäkköä');
  assert.ok(list.every((o) => o.loc.x >= 5 && o.loc.x <= 23 && o.loc.y >= 10 && o.loc.y <= 40), 'Hajalle menevät eivät saa mennä alueen x 5-23, y 10-40 ulkopuolelle');
  env.cleanup();
});

// d) maalista (y 8-9) siirtyvä ei tee lätäkköä
testi('d) maalista (y 8-9) siirtyvä ei tee lätäkköä', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 12, 8, 1.0);
  env.tick();
  p.move(12, 9, 1.0);
  env.tick();
  p.move(12, 43, 0);
  env.tick();
  assert.strictEqual(env.floorAdded.size, 0, `Odotettiin 0 lätäkköä, saatiin ${env.floorAdded.size}`);
  assert.ok(env.window.squid1369.loki.some((r) => r && r.pudotus === 'lähtöpaikka puuttuu'), 'Lähtöpaikan puuttumisesta tulee lokimerkintä');
  env.cleanup();
});

// e) kellon tilan kasvu poistaa kaikki, pieneneminen ei poista
testi('e) kellon tilan kasvu poistaa kaikki, pieneneminen ei poista', () => {
  const env = createEnv(1369);
  const kello = env.addClock(3);
  const p = env.addPlayer(1, 12, 20, 0.5);
  env.tick();
  p.move(12, 43, 0);
  env.tick();
  assert.strictEqual(env.floorAdded.size, 4, 'Alkuun 4 lätäkköä');

  // Pieneneminen ei poista
  kello.setState(1);
  env.tick();
  assert.strictEqual(env.floorAdded.size, 4, 'Kellon tilan pieneneminen ei saa poistaa lätäköitä');

  // Kasvu poistaa kaikki
  // Pelin lopussa kello palaa 10:een: lätäköt jäävät
  kello.setState(10);
  env.tick();
  assert.strictEqual(env.floorAdded.size, 4, 'Paluu 10:een ei saa poistaa lätäköitä');

  kello.setState(120);
  env.tick();
  assert.strictEqual(env.floorAdded.size, 0, 'Kellon tilan kasvu tulee poistaa kaikki lätäköt');
  assert.strictEqual(env.window.squid1369.latakot(), 0);
  env.cleanup();
});

// f) pois() jättää huoneeseen 0 lätäkköä eikä yhtään ajastinta
testi('f) pois() jättää huoneeseen 0 lätäkköä eikä yhtään ajastinta', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 12, 20, 0.5);
  env.tick();
  p.move(12, 43, 0);
  env.tick();
  assert.strictEqual(env.floorAdded.size, 4);
  assert.ok(env.rafs.size > 0, 'Ennen pois() tulee olla ajastettu raf');

  env.window.squid1369.pois();
  assert.strictEqual(env.floorAdded.size, 0, 'pois() jälkeen tulee olla 0 lätäkköä');
  assert.strictEqual(env.rafs.size, 0, 'pois() jälkeen ei saa jäädä raf-kutsuja');
  assert.strictEqual(env.timers.size, 0, 'pois() jälkeen ei saa jäädä ajastimia');
  assert.strictEqual(env.window.squid1369, undefined, 'pois() poistaa window.squid1369');
});

// g) väärässä huoneessa skripti ei tee mitään
testi('g) väärässä huoneessa skripti ei tee mitään', () => {
  const env = createEnv(656);
  env.addClock(0);
  const p = env.addPlayer(1, 12, 20, 0.5);
  env.tick();
  p.move(12, 43, 0);
  env.tick();
  assert.strictEqual(env.window.squid1369, undefined, 'Väärässä huoneessa window.squid1369 ei saa asettua');
  assert.strictEqual(env.floorAdded.size, 0);
  assert.strictEqual(env.rafs.size, 0);
  assert.strictEqual(env.timers.size, 0);
  env.cleanup();
});

// h) huoneeseen kesken tuleva pelaaja, joka ilmestyy suoraan riville 43, ei tee lätäkköä
testi('h) huoneeseen kesken tuleva pelaaja suoraan riville 43 ei tee lätäkköä', () => {
  const env = createEnv(1369);
  env.addClock(0);
  env.tick();
  env.addPlayer(9, 12, 43, 0);
  env.tick();
  env.tick();
  assert.strictEqual(env.floorAdded.size, 0, `Odotettiin 0 lätäkköä, saatiin ${env.floorAdded.size}`);
  env.cleanup();
});

// Lisätarkistus: puuttuva kello jättää lätäköt ja kirjaa lokiin
testi('kello puuttuu: lätäköt jäävät ja loki kertoo sen', () => {
  const env = createEnv(1369);
  const p = env.addPlayer(1, 12, 20, 1.0);
  env.tick();
  p.move(12, 43, 0);
  env.tick();
  assert.strictEqual(env.floorAdded.size, 4);
  assert.ok(env.window.squid1369.loki.some((r) => r && r.kello === 'ei löydy'), 'Puuttuvasta kellosta tulee lokimerkintä');
  env.cleanup();
});

// Mitatut sarjat huoneesta 1369 (30.12. 07:30)
const SARJA_A = [
  [0, 5, 37],
  [50, 5, 37.4],
  [83, 5, 38],
  [150, 5, 38.8],
  [250, 5, 40.0],
  [350, 5, 41.2],
  [450, 5, 42.4],
  [500, 5, 43],
];

const SARJA_B = [
  [0, 5, 35],
  [34, 5, 35.5],
  [200, 5, 38.2],
  [400, 5, 41.4],
  [500, 5, 43],
];

function ajaSarja(env, p, sarja, zLoppu = 0) {
  let prev = 0;
  for (const [t, x, y] of sarja) {
    const dt = t - prev;
    p.move(x, y, zLoppu);
    env.tick(dt);
    prev = t;
  }
}

function interpoloi(sarja, t) {
  if (t <= sarja[0][0]) return [sarja[0][1], sarja[0][2]];
  for (let i = 1; i < sarja.length; i++) {
    const [t0, x0, y0] = sarja[i - 1];
    const [t1, x1, y1] = sarja[i];
    if (t <= t1) {
      const k = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
      return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
    }
  }
  const last = sarja[sarja.length - 1];
  return [last[1], last[2]];
}

// i) sarja A: 4 lätäkköä, yksi täsmälleen 8,37 oikealla z:lla
testi('i) sarja A: 4 lätäkköä, yksi täsmälleen 8,37 oikealla z:lla', () => {
  const env = createEnv(1369, { randValues: [0.1, 0.9, 0.0, 0.3, 1.0, 0.8, 0.4, 0.6, 0.2, 0.5] });
  env.addClock(0);
  const p = env.addPlayer(1, 8, 37, 1.25);
  env.tick(16);
  env.tick(16);
  ajaSarja(env, p, SARJA_A, 0);

  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 4, `Odotettiin 4 lätäkköä, saatiin ${list.length}`);
  assert.ok(list.some((o) => o.loc.x === 8 && o.loc.y === 37 && o.loc.z === 1.25), 'Päälätäkkö puuttuu ruudusta 8,37 z=1.25');
  assert.ok(list.every((o) => o.loc.z === 1.25), 'Kaikkien lätäköiden korkeus tulee olla 1.25');
  env.cleanup();
});

// j) sarja B: 12,35
testi('j) sarja B: 12,35', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 12, 35, 0.75);
  env.tick(16);
  env.tick(16);
  ajaSarja(env, p, SARJA_B, 0);

  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 4, `Odotettiin 4 lätäkköä, saatiin ${list.length}`);
  assert.ok(list.some((o) => o.loc.x === 12 && o.loc.y === 35 && o.loc.z === 0.75), 'Päälätäkkö puuttuu ruudusta 12,35 z=0.75');
  env.cleanup();
});

// k) sama sarake: 5,30 -> 5,43 liukuna 500 ms, lätäkkö 5,30
testi('k) sama sarake: 5,30 -> 5,43 liukuna 500 ms, lätäkkö 5,30', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 5, 30, 0.5);
  for (let i = 0; i < 10; i++) env.tick(16);
  const kesto = 500;
  const askel = 16;
  for (let t = askel; t <= kesto; t += askel) {
    const y = 30 + (13 * t) / kesto;
    p.move(5, y, 0);
    env.tick(askel);
  }
  p.move(5, 43, 0);
  env.tick(askel);

  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 4, `Odotettiin 4 lätäkköä, saatiin ${list.length}`);
  assert.ok(list.some((o) => o.loc.x === 5 && o.loc.y === 30 && o.loc.z === 0.5), 'Päälätäkkö puuttuu ruudusta 5,30 z=0.5');
  env.cleanup();
});

// l) hahmo seissyt 10 s paikallaan ennen sarjaa A: lätäkkö 8,37
testi('l) hahmo seissyt 10 s paikallaan ennen sarjaa A: lätäkkö 8,37', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 8, 37, 2.0);
  for (let t = 0; t < 10000; t += 100) {
    env.tick(100);
  }
  ajaSarja(env, p, SARJA_A, 0);

  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 4, `Odotettiin 4 lätäkköä, saatiin ${list.length}`);
  assert.ok(list.some((o) => o.loc.x === 8 && o.loc.y === 37 && o.loc.z === 2.0), 'Päälätäkkö puuttuu ruudusta 8,37 z=2.0');
  env.cleanup();
});

// m) pudotus kesken kävelyn (2 ruutua/s)
testi('m) pudotus kesken kävelyn (2 ruutua/s)', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 8, 35, 1.5);
  // Kävely 8,35 -> 8,37 nopeudella 2 ruutua/s (1000 ms, 50 ms ruudunpäivitys)
  for (let t = 0; t <= 1000; t += 50) {
    p.move(8, 35 + (2 * t) / 1000, 1.5);
    env.tick(50);
  }
  // Pudotus ruudusta 8,37 sarjana A
  ajaSarja(env, p, SARJA_A, 0);

  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 4, `Odotettiin 4 lätäkköä, saatiin ${list.length}`);
  assert.ok(list.some((o) => o.loc.x === 8 && o.loc.y === 37 && o.loc.z === 1.5), 'Päälätäkkö puuttuu ruudusta 8,37 z=1.5');
  env.cleanup();
});

// n) lähtöriviltä 14,40 liukuna
testi('n) lähtöriviltä 14,40 liukuna', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 14, 40, 0.25);
  for (let i = 0; i < 10; i++) env.tick(20);
  const kesto = 330;
  for (let t = 20; t <= kesto; t += 20) {
    const y = 40 + (3 * Math.min(t, kesto)) / kesto;
    p.move(14, y, y <= 40.5 ? 0.25 : 0);
    env.tick(20);
  }
  p.move(14, 43, 0);
  env.tick(20);

  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 4, `Odotettiin 4 lätäkköä, saatiin ${list.length}`);
  assert.ok(list.some((o) => o.loc.x === 14 && o.loc.y === 40 && o.loc.z === 0.25), 'Päälätäkkö puuttuu ruudusta 14,40 z=0.25');
  env.cleanup();
});

// o) kävely 37 -> 43 nopeudella 2 ruutua/s ja vinottain 2,8: ei lätäkköä
testi('o) kävely 37 -> 43 nopeudella 2 ruutua/s ja vinottain 2,8: ei lätäkköä', () => {
  // Suora kävely 2 ruutua/s
  const env1 = createEnv(1369);
  env1.addClock(0);
  const p1 = env1.addPlayer(1, 12, 37, 0.5);
  for (let t = 0; t <= 3000; t += 50) {
    p1.move(12, 37 + (2 * t) / 1000, 0.5);
    env1.tick(50);
  }
  assert.strictEqual(env1.floorAdded.size, 0, `Suora kävely: odotettiin 0 lätäkköä, saatiin ${env1.floorAdded.size}`);
  env1.cleanup();

  // Vinottainen kävely ~2,8 ruutua/s (dx = dy = 2 ruutua/s -> hypot = 2.828)
  const env2 = createEnv(1369);
  env2.addClock(0);
  const p2 = env2.addPlayer(1, 10, 37, 0.5);
  for (let t = 0; t <= 3000; t += 50) {
    const d = (2 * t) / 1000;
    p2.move(10 + d, 37 + d, 0.5);
    env2.tick(50);
  }
  assert.strictEqual(env2.floorAdded.size, 0, `Vinottainen kävely: odotettiin 0 lätäkköä, saatiin ${env2.floorAdded.size}`);
  env2.cleanup();
});

// p) sarja A ruudunpäivityksellä 10, 30, 60 ja 144 kertaa sekunnissa: aina 8,37
testi('p) sarja A ruudunpäivityksellä 10, 30, 60 ja 144 Hz: aina 8,37', () => {
  for (const hz of [10, 30, 60, 144]) {
    const dt = 1000 / hz;
    const env = createEnv(1369);
    env.addClock(0);
    const p = env.addPlayer(1, 8, 37, 1.0);
    for (let t = 0; t < 300; t += dt) {
      env.tick(dt);
    }
    p.move(5, 37, 0);
    env.tick(dt);
    for (let t = dt; t <= 500 + dt; t += dt) {
      const [x, y] = interpoloi(SARJA_A, Math.min(t, 500));
      p.move(x, y, 0);
      env.tick(dt);
      if (t >= 500) break;
    }
    const list = [...env.floorAdded.values()];
    assert.strictEqual(list.length, 4, `${hz} Hz: odotettiin 4 lätäkköä, saatiin ${list.length}`);
    assert.ok(list.some((o) => o.loc.x === 8 && o.loc.y === 37 && o.loc.z === 1.0), `${hz} Hz: päälätäkkö puuttuu ruudusta 8,37`);
    env.cleanup();
  }
});

// q) kaksi pelaajaa liukuu yhtä aikaa: 8 lätäkköä oikeissa paikoissa
testi('q) kaksi pelaajaa liukuu yhtä aikaa: 8 lätäkköä oikeissa paikoissa', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p1 = env.addPlayer(1, 8, 37, 0.4);
  const p2 = env.addPlayer(2, 12, 35, 1.8);
  env.tick(16);
  env.tick(16);
  for (let t = 0; t <= 500; t += 25) {
    const [x1, y1] = interpoloi(SARJA_A, t);
    const [x2, y2] = interpoloi(SARJA_B, t);
    p1.move(x1, y1, 0);
    p2.move(x2, y2, 0);
    env.tick(t === 0 ? 16 : 25);
  }
  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 8, `Odotettiin 8 lätäkköä, saatiin ${list.length}`);
  assert.ok(list.some((o) => o.loc.x === 8 && o.loc.y === 37 && o.loc.z === 0.4), 'Pelaajan 1 päälätäkkö puuttuu (8,37 z=0.4)');
  assert.ok(list.some((o) => o.loc.x === 12 && o.loc.y === 35 && o.loc.z === 1.8), 'Pelaajan 2 päälätäkkö puuttuu (12,35 z=1.8)');
  assert.strictEqual(list.filter((o) => o.loc.z === 0.4).length, 4);
  assert.strictEqual(list.filter((o) => o.loc.z === 1.8).length, 4);
  env.cleanup();
});

// r) kello luokassa 10 löytyy, luokassa 20 ei
testi('r) kello luokassa 10 löytyy, luokassa 20 ei', () => {
  // Luokka 10: löytyy ja nollaa lätäköt kun tila kasvaa
  const env10 = createEnv(1369);
  const k10 = env10.addClock(116, 3645, 6, 5, 10);
  const p10 = env10.addPlayer(1, 12, 20, 0.5);
  env10.tick();
  p10.move(12, 43, 0);
  env10.tick();
  assert.strictEqual(env10.floorAdded.size, 4, 'Ennen nollausta 4 lätäkköä');
  k10.setState(0);
  env10.tick();
  assert.strictEqual(env10.floorAdded.size, 4, 'Tilan pieneneminen ei poista');
  k10.setState(120);
  env10.tick();
  assert.strictEqual(env10.floorAdded.size, 0, 'Luokan 10 kellon tilan kasvu poistaa lätäköt');
  assert.ok(!env10.window.squid1369.loki.some((r) => r && r.kello === 'ei löydy'), 'Luokan 10 kello ei saa lokittaa puuttumista');
  env10.cleanup();

  // Luokka 20: ei löydy
  const env20 = createEnv(1369);
  const k20 = env20.addClock(116, 3645, 6, 5, 20);
  const p20 = env20.addPlayer(1, 12, 20, 0.5);
  env20.tick();
  p20.move(12, 43, 0);
  env20.tick();
  assert.strictEqual(env20.floorAdded.size, 4);
  k20.setState(0);
  env20.tick();
  k20.setState(120);
  env20.tick();
  assert.strictEqual(env20.floorAdded.size, 4, 'Luokan 20 kelloa ei saa käyttää lätäköiden poistoon');
  assert.ok(env20.window.squid1369.loki.some((r) => r && r.kello === 'ei löydy'), 'Luokan 20 kello tulee lokittaa puuttuvaksi');
  env20.cleanup();
});

console.log(tulokset.join('\n'));
if (virheet.length) {
  console.log(`Epäonnistui ${virheet.length}/${tulokset.length} testiä.`);
  process.exit(1);
}
console.log(`Kaikki ${tulokset.length} testiä läpi.`);
