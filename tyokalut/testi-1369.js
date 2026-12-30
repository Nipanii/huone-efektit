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
  const floorAdded = new Map();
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

  const addClock = (state = 0, typeId = 3645, x = 6, y = 5) => {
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
    wallObjects.push(c);
    return c;
  };

  const roomEngine = {
    activeRoomId: roomId,
    getRoomObjects(rid, cat) {
      if (rid !== roomId) return [];
      if (cat === 100) return players;
      if (cat === 20) return wallObjects;
      if (cat === 10) return [...floorAdded.values()];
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

  const tick = () => {
    const cbs = [...rafs.entries()];
    rafs.clear();
    for (const [, fn] of cbs) fn();
  };

  return {
    window: windowObj,
    roomEngine,
    players,
    wallObjects,
    floorAdded,
    rafs,
    timers,
    addPlayer,
    addClock,
    tick,
    cleanup,
    setRandValues(vals) { randValues = [...vals]; randIdx = 0; },
  };
}

const tulokset = [];
function testi(nimi, fn) {
  fn();
  tulokset.push(`OK: ${nimi}`);
}

// a) kävely ruutu kerrallaan kentältä riville 43 ei tee lätäkköä
testi('a) kävely ruutu kerrallaan kentältä riville 43 ei tee lätäkköä', () => {
  const env = createEnv(1369);
  env.addClock(0);
  const p = env.addPlayer(1, 12, 37, 0.5);
  for (let y = 37; y <= 43; y++) {
    p.move(12, y, 0.5);
    env.tick();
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
  kello.setState(2);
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

console.log(tulokset.join('\n'));
console.log(`Kaikki ${tulokset.length} testiä läpi.`);
