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
  const userData = new Map();
  const floorObjects = new Map();
  const floorAdded = new Map();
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

  const addPlayer = (id, name, x, y, z = 0) => {
    const p = {
      id,
      _loc: new Vec3(x, y, z),
      getLocation() { return this._loc; },
      move(nx, ny, nz = this._loc.z) { this._loc = new Vec3(nx, ny, nz); },
    };
    players.push(p);
    userData.set(id, { name, webID: id });
    return p;
  };

  const addFurni = (id, x, y, z = 0) => {
    const f = {
      id,
      _loc: new Vec3(x, y, z),
      getLocation() { return this._loc; },
    };
    floorObjects.set(id, f);
    return f;
  };

  const session = {
    userDataManager: {
      getUserDataByIndex: (id) => userData.get(id) || null,
    },
  };

  const roomEngine = {
    activeRoomId: roomId,
    _roomSessionManager: {
      getSession: (rid) => (rid === roomId ? session : null),
    },
    getRoomObject(rid, id, cat) {
      if (rid !== roomId) return null;
      if (cat === 10) return floorObjects.get(id) || null;
      if (cat === 100) return players.find((p) => p.id === id) || null;
      return null;
    },
    getRoomObjects(rid, cat) {
      if (rid !== roomId) return [];
      if (cat === 100) return players;
      if (cat === 10) return [...floorObjects.values(), ...floorAdded.values()];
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
  if (opts.squidVeri) windowObj.squidVeri = opts.squidVeri;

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
  };

  const wrapped = `(function(kupla){\n${code}\n})(kupla)`;
  const cleanup = vm.runInNewContext(wrapped, sandbox, { filename: 'huoneet/1369.js' });

  return {
    window: windowObj,
    roomEngine,
    players,
    floorObjects,
    floorAdded,
    addPlayer,
    addFurni,
    cleanup,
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

testi('a) laukaus-viesti kentälle 12,20 tekee 4 lätäkköä ja hakee z:n hahmon nimen perusteella', () => {
  const env = createEnv(1369, { randValues: [0.1, 0.9, 0.0, 0.3, 1.0, 0.8, 0.4, 0.6, 0.2, 0.5] });
  env.addPlayer(1, 'Matti', 12, 20, 1.75);

  const ok = env.window.squid1369.laukaus({
    t: 'laukaus',
    kohdeId: 1,
    kohdeNimi: 'Matti',
    ampuja: 'npc',
    ampujaId: null,
    sniperit: [1031897],
    x: 12,
    y: 20,
    d: 0,
    pudotusX: 12,
    pudotusY: 43,
  });

  assert.strictEqual(ok, true);
  const list = [...env.floorAdded.values()];
  assert.strictEqual(list.length, 4, `Odotettiin 4 lätäkköä, saatiin ${list.length}`);
  assert.strictEqual(env.window.squid1369.latakot(), 4);
  assert.ok(list.every((o) => o.typeName === 'hp_blood'));
  assert.ok(list.every((o) => o.loc.z === 1.75));
  assert.ok(list.some((o) => o.loc.x === 12 && o.loc.y === 20 && o.loc.z === 1.75));
  assert.ok(list.every((o) => o.loc.x >= 5 && o.loc.x <= 23 && o.loc.y >= 10 && o.loc.y <= 40));
  env.cleanup();
});

testi('b) laukaus välittää ampumasuunnan window.squidVeri.osuma:lle NPC-sniperin paikasta', () => {
  const osumat = [];
  let tyhjennetty = 0;
  const env = createEnv(1369, {
    squidVeri: {
      osuma: (x, y, z, suunta) => osumat.push({ x, y, z, suunta }),
      tyhjenna: () => { tyhjennetty++; },
    },
  });
  env.addPlayer(1, 'Liisa', 10, 22, 0.5);
  env.addFurni(1031897, 24, 12, 0);

  env.window.squid1369.laukaus({
    t: 'laukaus',
    kohdeId: 2,
    kohdeNimi: 'Liisa',
    ampuja: 'npc',
    ampujaId: null,
    sniperit: [1031897],
    x: 10,
    y: 22,
  });

  assert.strictEqual(osumat.length, 1);
  assert.strictEqual(osumat[0].x, 10);
  assert.strictEqual(osumat[0].y, 22);
  assert.strictEqual(osumat[0].z, 0.5);
  assert.strictEqual(osumat[0].suunta.dx, -14);
  assert.strictEqual(osumat[0].suunta.dy, 10);
  assert.strictEqual(env.floorAdded.size, 0, 'squidVeri hoitaa piirron hp_bloodin sijaan');

  env.window.squid1369.tyhjenna();
  assert.strictEqual(tyhjennetty, 1);
  env.cleanup();
});

testi('c) laukaus alueen ulkopuolelle (esim. maali y=8) ei tee lätäköitä', () => {
  const env = createEnv(1369);
  env.addPlayer(1, 'Voittaja', 12, 8, 1.0);
  const ok = env.window.squid1369.laukaus({
    t: 'laukaus',
    kohdeId: 1,
    kohdeNimi: 'Voittaja',
    ampuja: 'npc',
    sniperit: [1031897],
    x: 12,
    y: 8,
  });
  assert.strictEqual(ok, false);
  assert.strictEqual(env.floorAdded.size, 0);
  env.cleanup();
});

testi('d) tyhjenna() ja pois() poistavat kaikki lätäköt', () => {
  const env = createEnv(1369);
  env.addPlayer(1, 'A', 12, 20, 0.5);
  env.addPlayer(2, 'B', 15, 25, 0.8);
  env.window.squid1369.laukaus({ kohdeId: 1, kohdeNimi: 'A', ampuja: 'npc', sniperit: [], x: 12, y: 20 });
  env.window.squid1369.laukaus({ kohdeId: 2, kohdeNimi: 'B', ampuja: 'pelaaja', sniperit: [], x: 15, y: 25 });
  assert.strictEqual(env.floorAdded.size, 8);

  env.window.squid1369.tyhjenna();
  assert.strictEqual(env.floorAdded.size, 0);
  assert.strictEqual(env.window.squid1369.latakot(), 0);

  env.window.squid1369.laukaus({ kohdeId: 1, kohdeNimi: 'A', ampuja: 'npc', sniperit: [], x: 12, y: 20 });
  assert.strictEqual(env.floorAdded.size, 4);
  env.window.squid1369.pois();
  assert.strictEqual(env.floorAdded.size, 0);
  assert.strictEqual(env.window.squid1369, undefined);
});

testi('e) väärässä huoneessa skripti ei tee mitään', () => {
  const env = createEnv(656);
  assert.strictEqual(env.window.squid1369, undefined);
  assert.strictEqual(env.floorAdded.size, 0);
  env.cleanup();
});

console.log(tulokset.join('\n'));
if (virheet.length) {
  console.log(`Epäonnistui ${virheet.length}/${tulokset.length} testiä.`);
  process.exit(1);
}
console.log(`Kaikki ${tulokset.length} testiä läpi.`);
