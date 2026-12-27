// Testit huoneet/1240.js -skriptille (ilman selainta, Node.js).
// Ajo: node tyokalut/testi-1240.js
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(ROOT, 'huoneet', '1240.js');
const HUONEET_JSON_PATH = path.join(ROOT, 'huoneet.json');
const code = fs.readFileSync(SCRIPT_PATH, 'utf8');
const huoneetJsonRaw = fs.readFileSync(HUONEET_JSON_PATH, 'utf8');

// Kevyt DOM-mock
function createElement(tag) {
  const classes = new Set();
  const children = [];
  const attrs = new Map();
  let text = '';
  const el = {
    tagName: String(tag).toUpperCase(),
    id: '',
    dataset: {},
    style: {},
    parentNode: null,
    children,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    set className(v) {
      classes.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
    },
    get className() {
      return [...classes].join(' ');
    },
    set textContent(v) {
      text = String(v == null ? '' : v);
    },
    get textContent() {
      if (children.length && !text) return children.map((c) => c.textContent).join('');
      return text;
    },
    set innerHTML(v) {
      if (v === '') {
        children.length = 0;
        text = '';
      }
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) || null,
    appendChild: (c) => {
      c.parentNode = el;
      children.push(c);
      return c;
    },
    append: (...nodes) => {
      for (const n of nodes) el.appendChild(n);
    },
    removeChild: (c) => {
      const i = children.indexOf(c);
      if (i >= 0) {
        children.splice(i, 1);
        c.parentNode = null;
      }
    },
    remove: () => {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
  };
  return el;
}

function createEnv() {
  const byId = () => {
    const map = new Map();
    const walk = (n) => {
      if (n.id) map.set(n.id, n);
      for (const c of n.children || []) walk(c);
    };
    walk(head);
    walk(body);
    return map;
  };
  const head = createElement('head');
  const body = createElement('body');
  const document = {
    head,
    body,
    createElement,
    getElementById: (id) => byId().get(id) || null,
  };

  // Fake timers
  let nextTimerId = 1;
  const timeouts = new Map();
  const intervals = new Map();
  const setTimeoutFake = (fn, ms) => {
    const id = nextTimerId++;
    timeouts.set(id, { fn, ms });
    return id;
  };
  const clearTimeoutFake = (id) => { timeouts.delete(id); };
  const setIntervalFake = (fn, ms) => {
    const id = nextTimerId++;
    intervals.set(id, { fn, ms });
    return id;
  };
  const clearIntervalFake = (id) => { intervals.delete(id); };

  // Chairs from p2.json (8 nft_h26_cardchair) + 1 edice (typeId 239)
  const floorItems = [
    { id: 101, type: 'nft_h26_cardchair', x: 7, y: 8 },
    { id: 102, type: 'nft_h26_cardchair', x: 7, y: 11 },
    { id: 103, type: 'nft_h26_cardchair', x: 14, y: 8 },
    { id: 104, type: 'nft_h26_cardchair', x: 14, y: 11 },
    { id: 105, type: 'nft_h26_cardchair', x: 9, y: 6 },
    { id: 106, type: 'nft_h26_cardchair', x: 12, y: 6 },
    { id: 107, type: 'nft_h26_cardchair', x: 9, y: 14 },
    { id: 108, type: 'nft_h26_cardchair', x: 12, y: 14 },
    { id: 900, type: 'edice*0', typeId: 239, x: 11, y: 12, state: 4 },
  ].map((it) => ({
    id: it.id,
    type: it.type,
    _x: it.x,
    _y: it.y,
    _state: it.state != null ? it.state : 0,
    model: { getValue: (k) => (k === 'furniture_type_id' ? (it.typeId || 0) : null) },
    getLocation() { return { x: this._x, y: this._y, z: 0 }; },
    getState() { return this._state; },
  }));

  const users = new Map();
  const roomUsers = [];
  const addUser = (roomIndex, name, x, y, posture = 'sit', type = 1) => {
    users.set(roomIndex, { roomIndex, name, webID: 1000 + roomIndex, type });
    const obj = {
      id: roomIndex,
      _x: x,
      _y: y,
      _posture: posture,
      model: { getValue: (k) => (k === 'figure_posture' ? obj._posture : null) },
      getLocation() { return { x: this._x, y: this._y, z: 0 }; },
    };
    roomUsers.push(obj);
    return obj;
  };

  // Packet connection mock
  const msgListeners = new Map(); // header -> Set<instance>
  class FakeEvent3776 {
    constructor(cb) { this.cb = cb; this.header = 3776; }
  }
  class FakeEvent2376 {
    constructor(cb) { this.cb = cb; this.header = 2376; }
  }
  const base3776 = new FakeEvent3776(() => {});
  const base2376 = new FakeEvent2376(() => {});

  const conn = {
    _cryptoState: {},
    _messages: {
      getEvents: (h) => (h === 3776 ? [base3776] : h === 2376 ? [base2376] : []),
    },
    addMessageEvent: (ev) => {
      if (!msgListeners.has(ev.header)) msgListeners.set(ev.header, new Set());
      msgListeners.get(ev.header).add(ev);
    },
    removeMessageEvent: (ev) => {
      const s = msgListeners.get(ev.header);
      if (s) s.delete(ev);
    },
    emit3776: (itemId, state, x, y) => {
      const dice = floorItems.find((f) => f.id === itemId);
      if (dice) {
        dice._state = state;
        if (x != null) dice._x = x;
        if (y != null) dice._y = y;
      }
      const evObj = { getParser: () => ({ item: { itemId, state, x, y } }) };
      for (const l of [...(msgListeners.get(3776) || [])]) l.cb(evObj);
    },
    emit2376: (itemId, state) => {
      const dice = floorItems.find((f) => f.id === itemId);
      if (dice) dice._state = state;
      const evObj = { getParser: () => ({ itemId, state }) };
      for (const l of [...(msgListeners.get(2376) || [])]) l.cb(evObj);
    },
  };

  // Room event dispatcher mock
  const roomEvents = new Map();
  const events = {
    addEventListener: (t, fn) => {
      if (!roomEvents.has(t)) roomEvents.set(t, new Set());
      roomEvents.get(t).add(fn);
    },
    removeEventListener: (t, fn) => {
      const s = roomEvents.get(t);
      if (s) s.delete(fn);
    },
    dispatch: (t) => {
      for (const fn of [...(roomEvents.get(t) || [])]) fn({ type: t });
    },
  };

  const session = {
    userDataManager: {
      getUserDataByIndex: (i) => users.get(i) || null,
    },
    _connection: conn,
  };

  const roomEngine = {
    activeRoomId: 1240,
    _roomSessionManager: {
      getSession: (id) => (id === 1240 ? session : null),
      _conn: conn,
    },
    getRoomObjects: (id, cat) => (id !== 1240 ? [] : cat === 10 ? floorItems : cat === 100 ? roomUsers : []),
    events,
  };

  const windowObj = { NitroDevTools: { roomEngine } };
  const kupla = { roomId: () => 1240, moottori: '0.8.1' };

  const start = () => new Function(
    'window', 'document', 'kupla', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
    code
  )(windowObj, document, kupla, setTimeoutFake, clearTimeoutFake, setIntervalFake, clearIntervalFake);

  return {
    window: windowObj,
    document,
    conn,
    events,
    floorItems,
    roomUsers,
    addUser,
    timeouts,
    intervals,
    msgListeners,
    roomEvents,
    start,
  };
}

const results = [];
const run = (name, fn) => {
  try {
    fn();
    results.push({ name, ok: true });
    console.log('PASS:', name);
  } catch (err) {
    results.push({ name, ok: false, err: err.message });
    console.error('FAIL:', name, '-', err.message);
  }
};

// 1. Staattiset tarkistukset
run('ei Unicode-viivoja (1240.js ja huoneet.json)', () => {
  const bad = /[\u2013\u2014\u2212]/;
  assert.strictEqual(bad.test(code), false, 'huoneet/1240.js sisaltaa Unicode-viivan');
  assert.strictEqual(bad.test(huoneetJsonRaw), false, 'huoneet.json sisaltaa Unicode-viivan');
});

run('ei pakettien tai chatin lahetyskutsuja', () => {
  for (const forbidden of ['sendPacket', 'sendRawPacket', 'sendChatMessage', 'sendShoutMessage', 'sendWhisperMessage']) {
    assert.strictEqual(code.includes(forbidden), false, 'kielletty kutsu loytyi: ' + forbidden);
  }
});

run('huoneet.json sisaltaa huoneen 1240', () => {
  const json = JSON.parse(huoneetJsonRaw);
  assert.ok(json.huoneet && json.huoneet['1240'], 'huone 1240 puuttuu huoneet.json:sta');
  assert.deepStrictEqual(json.huoneet['1240'].skriptit, ['huoneet/1240.js']);
  assert.ok(json.tiivisteet && json.tiivisteet['huoneet/1240.js'], 'tiiviste puuttuu huoneet/1240.js');
});

// 2. Huoneeseen tulo: vanha tulos (4) ei nay, eika tyhja pelaajalista
run('huoneeseen tulo: vanha tulos ei nay', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  const stop = env.start();
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];
  assert.strictEqual(banner.classList.contains('is-visible'), false, 'banneri ei saa nakya huoneeseen tullessa');
  assert.strictEqual(env.window.pankki1240.tila().aktiivinenTulos, null);
  assert.strictEqual('heittoNro' in env.window.pankki1240.tila(), false, 'heittoNro ei saa olla API:ssa');
  stop();
});

run('pelaajalista nakyy vain kun joku istuu pelituolilla', () => {
  const env = createEnv();
  const stop = env.start();
  const panel = env.document.getElementById('kupla-pankki-1240').children[1];
  assert.strictEqual(panel.style.display, 'none', 'tyhjan listan pitaa olla piilossa');

  // Seisova pelaaja ei riita nayttamaan tuolilistaa
  const u1 = env.addUser(1, 'PelaajaA', 11, 13, 'std');
  env.window.pankki1240.paivita();
  assert.strictEqual(panel.style.display, 'none', 'seisova pelaaja ei nayta tuolilistaa');

  // Istuu pelituolille -> lista nakyy
  u1._x = 12;
  u1._y = 14;
  u1._posture = 'sit';
  env.window.pankki1240.paivita();
  assert.strictEqual(panel.style.display, '', 'istuva pelaaja nayttaa tuolilistan');

  // Nousee pois -> lista piiloon
  u1._x = 12;
  u1._y = 15;
  u1._posture = 'std';
  env.window.pankki1240.paivita();
  assert.strictEqual(panel.style.display, 'none', 'lista piiloon kun viimeinen nousee');
  stop();
});

// 3. Tulokset 1-6 (kierros 2 kokonaiset tekstit, ei "Heitto #")
run('tulokset 1-6 nayttavat kokonaiset selitykset ilman Heitto-numeroa', () => {
  const expected = {
    1: 'Saat kolikon pankista',
    2: 'Menetät kolikon pankkiin',
    3: 'Anna kolikko toiselle',
    4: 'Ota kolikko toiselta',
    5: 'Pudota joku pelistä',
    6: 'Putoat pelistä',
  };
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  const stop = env.start();
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];

  for (let n = 1; n <= 6; n++) {
    env.conn.emit2376(900, -1);
    assert.strictEqual(banner.dataset.state, 'spinning');
    env.conn.emit3776(900, n, 11, 12);
    assert.strictEqual(banner.dataset.state, 'result');
    assert.strictEqual(banner.dataset.value, String(n));
    assert.strictEqual(banner.classList.contains('is-visible'), true);
    assert.ok(banner.textContent.includes(expected[n]), 'puuttuu teksti ' + expected[n]);
    assert.strictEqual(banner.textContent.includes('Heitto #'), false, 'Heitto #1 ei saa nakya');
    assert.strictEqual(banner.dataset.roll, undefined, 'data-roll ei saa olla olemassa');
  }
  stop();
});

// 4. Sama tulos kahdesti perakkain nakyy kahdesti
run('sama tulos kahdesti perakkain nakyy kahdesti', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  const stop = env.start();
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];

  env.conn.emit2376(900, -1);
  env.conn.emit3776(900, 4, 11, 12);
  assert.strictEqual(banner.dataset.state, 'result');
  assert.strictEqual(banner.dataset.value, '4');
  assert.ok(banner.textContent.includes('Ota kolikko toiselta'));
  assert.strictEqual(banner.classList.contains('is-visible'), true);

  // Toinen heitto: -1 -> 4
  env.conn.emit2376(900, -1);
  assert.strictEqual(banner.dataset.state, 'spinning');
  assert.strictEqual(banner.classList.contains('is-spinning'), true);
  env.conn.emit3776(900, 4, 11, 12);
  assert.strictEqual(banner.dataset.state, 'result');
  assert.strictEqual(banner.dataset.value, '4');
  assert.ok(banner.textContent.includes('Ota kolikko toiselta'));
  assert.strictEqual(banner.classList.contains('is-visible'), true);
  stop();
});

// 5. Pyorii (-1)
run('pyorii (-1) nayttaa pyorimistilan ilman vanhaa tulosta', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  const stop = env.start();
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];

  env.conn.emit2376(900, -1);
  assert.strictEqual(banner.dataset.state, 'spinning');
  assert.strictEqual(banner.classList.contains('is-spinning'), true);
  assert.strictEqual(banner.classList.contains('is-visible'), true);
  assert.ok(banner.textContent.includes('Noppa pyörii...'));
  assert.strictEqual(env.window.pankki1240.tila().aktiivinenTulos, null);
  stop();
});

// 6. Myotapaivaan jarjestys
run('myotapaivaan jarjestys tuoleilla istuvista', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  env.addUser(2, 'PelaajaB', 9, 14, 'sit');
  env.addUser(3, 'PelaajaC', 9, 6, 'sit');
  env.addUser(4, 'PelaajaD', 12, 6, 'sit');
  const stop = env.start();
  const tila = env.window.pankki1240.tila();
  assert.strictEqual(tila.istujat.length, 4);
  // Myotapaivaan nayttotasolla klo 12 alkaen: (9,6) -> (12,6) -> (12,14) -> (9,14)
  assert.deepStrictEqual(tila.istujat.map((p) => p.name), ['PelaajaC', 'PelaajaD', 'PelaajaA', 'PelaajaB']);
  stop();
});

// 7. Vierusruutu-heittajasaanto (kierros 2)
run('heittaja seisoo vieressa (kulma) kun toinen istuu lahempana', () => {
  const env = createEnv();
  // Siirretaan noppa (11,12), tuoli (11,14) -> suoraan 2 ruudun paassa (d2=4, mutta ei vieressa)
  env.floorItems[7]._x = 11; env.floorItems[7]._y = 14;
  env.addUser(1, 'PelaajaA', 11, 14, 'sit'); // istuu d=2 (ei vieressa)
  // PelaajaB seisoo kulmaruudussa (10,11) -> vieressa (|dx|=1, |dy|=1)
  const uB = env.addUser(2, 'PelaajaB', 10, 11, 'std');
  const stop = env.start();
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];
  const sub = banner.children[1].children[1];
  const panel = env.document.getElementById('kupla-pankki-1240').children[1];
  const note = panel.children[2];

  env.conn.emit2376(900, -1);
  assert.strictEqual(env.window.pankki1240.tila().heittaja.name, 'PelaajaB');
  assert.strictEqual(sub.textContent, 'Heittäjä: PelaajaB');
  assert.strictEqual(sub.style.display, '');

  // Vaikka seisova kavelysi pois ennen tulosta, heiton alussa lukittu heittaja sailyy
  uB._x = 8; uB._y = 8;
  env.conn.emit3776(900, 3, 11, 12);
  assert.strictEqual(sub.textContent, 'Heittäjä: PelaajaB');
  assert.strictEqual(note.textContent, 'Heittäjä: PelaajaB');
  assert.strictEqual(note.style.display, '');
  assert.strictEqual(banner.textContent.includes('PelaajaA'), false);
  stop();
});

run('kaksi vieressa -> ei heittajarivia eika epaselva-tekstia', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  env.addUser(2, 'PelaajaB', 10, 12, 'std'); // vieressa
  env.addUser(3, 'PelaajaC', 11, 13, 'std'); // vieressa
  const stop = env.start();
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];
  const sub = banner.children[1].children[1];
  const panel = env.document.getElementById('kupla-pankki-1240').children[1];
  const note = panel.children[2];

  env.conn.emit2376(900, -1);
  assert.strictEqual(sub.style.display, 'none', 'sub-rivi piilossa kun kaksi vieressa');
  assert.strictEqual(sub.textContent, '');
  assert.strictEqual(banner.textContent.includes('epäselvä'), false);

  env.conn.emit3776(900, 2, 11, 12);
  assert.strictEqual(env.window.pankki1240.tila().heittaja, null);
  assert.strictEqual(sub.style.display, 'none');
  assert.strictEqual(note.style.display, 'none');
  assert.strictEqual(panel.textContent.includes('epäselvä'), false);
  assert.strictEqual(banner.textContent.includes('PelaajaB'), false);
  assert.strictEqual(banner.textContent.includes('PelaajaC'), false);
  stop();
});

run('kukaan ei vieressa -> ei heittajarivia eika epaselva-tekstia', () => {
  const env = createEnv();
  // p2.json: noppa (11,12), lahin tuoli (12,14) ei ole vierusruutu (|dy|=2)
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  env.addUser(2, 'PelaajaB', 9, 14, 'sit');
  const stop = env.start();
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];
  const sub = banner.children[1].children[1];
  const panel = env.document.getElementById('kupla-pankki-1240').children[1];
  const note = panel.children[2];

  env.conn.emit2376(900, -1);
  env.conn.emit3776(900, 5, 11, 12);
  assert.strictEqual(env.window.pankki1240.tila().heittaja, null);
  assert.strictEqual(sub.style.display, 'none');
  assert.strictEqual(sub.textContent, '');
  assert.strictEqual(note.style.display, 'none');
  assert.strictEqual(note.textContent, '');
  assert.strictEqual(panel.textContent.includes('epäselvä'), false);
  assert.strictEqual(banner.textContent.includes('PelaajaA'), false);
  stop();
});

run('botit eivat ole poikkeus vierustarkistuksessa', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit', 1);
  env.addUser(2, 'PelaajaB', 10, 12, 'std', 1); // pelaaja vieressa
  env.addUser(3, 'HahmoBot', 12, 12, 'std', 4); // botti vieressa
  const stop = env.start();
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];
  const sub = banner.children[1].children[1];

  env.conn.emit2376(900, -1);
  env.conn.emit3776(900, 1, 11, 12);
  assert.strictEqual(env.window.pankki1240.tila().heittaja, null, 'pelaaja + botti vieressa = 2 hahmoa -> null');
  assert.strictEqual(sub.style.display, 'none');
  stop();
});

run('yksi botti vieressa -> botti nimetään heittajaksi', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit', 1);
  env.addUser(2, 'HahmoBot', 12, 12, 'std', 4);
  const stop = env.start();
  env.conn.emit2376(900, -1);
  env.conn.emit3776(900, 6, 11, 12);
  assert.strictEqual(env.window.pankki1240.tila().heittaja.name, 'HahmoBot');
  stop();
});

// 8. Pelaaja nousee tuolilta -> poistuu listalta
run('pelaaja nousee tuolilta -> poistuu listalta', () => {
  const env = createEnv();
  const uA = env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  env.addUser(2, 'PelaajaB', 9, 14, 'sit');
  const stop = env.start();
  assert.strictEqual(env.window.pankki1240.tila().istujat.length, 2);

  uA._posture = 'std';
  uA._x = 12;
  uA._y = 15;
  env.window.pankki1240.paivita();
  const tila = env.window.pankki1240.tila();
  assert.strictEqual(tila.istujat.length, 1);
  assert.strictEqual(tila.istujat[0].name, 'PelaajaB');
  stop();
});

// 9. Nopan pelkka siirto ei laukaise tulosselitysta
run('nopan pelkka siirto ilman heittoa ei nayta tulosta', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  env.addUser(2, 'PelaajaB', 9, 14, 'sit');
  const stop = env.start();
  // Siirretaan noppa sama tila (4) PelaajaB:n luo (9,13)
  env.conn.emit3776(900, 4, 9, 13);
  const banner = env.document.getElementById('kupla-pankki-1240').children[0];
  assert.strictEqual(banner.classList.contains('is-visible'), false, 'pelkka siirto ei saa nayttaa banneria');
  assert.strictEqual(env.window.pankki1240.tila().aktiivinenTulos, null);
  assert.strictEqual(env.window.pankki1240.tila().heittaja, null);
  stop();
});

// 10. Ilman -1-alkua ei arvata heittajaa
run('tulos ilman edeltavaa -1-tilaa ei nimea heittajaa', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  env.addUser(2, 'PelaajaB', 11, 13, 'std');
  const stop = env.start();
  env.conn.emit3776(900, 2, 11, 12);
  assert.strictEqual(env.window.pankki1240.tila().heittaja, null);
  stop();
});

// 11. Tyyli ja sijainti Hud.scss-tokenien mukaan
run('tyyli ja sijainti noudattavat Hud.scss-tokeneita eivatka osu oikeaan palkkiin', () => {
  assert.ok(code.includes('rgba(16, 16, 19, .92)'), 'k-glass puuttuu');
  assert.ok(code.includes('--k-radius, 10px'), 'k-radius puuttuu');
  assert.ok(code.includes('--k-radius-sm, 7px'), 'k-radius-sm puuttuu');
  assert.ok(code.includes('Ubuntu, "Segoe UI", sans-serif'), 'k-font puuttuu');
  assert.ok(code.includes('var(--k-side, 290px) + 6px + var(--k-gutter, 16px)'), 'oikean palkin vaisto puuttuu');
  assert.ok(code.includes('var(--k-side, 272px) + 6px + var(--k-gutter, 16px)'), '720p oikean palkin vaisto puuttuu');
});

// 9. Huoneesta lahto (siivous)
run('huoneesta lahto siivoaa kuuntelijat, ajastimet ja DOMin', () => {
  const env = createEnv();
  env.addUser(1, 'PelaajaA', 12, 14, 'sit');
  const stop = env.start();
  env.conn.emit2376(900, -1);
  env.conn.emit3776(900, 5, 11, 12);
  assert.ok(env.document.getElementById('kupla-pankki-1240'));
  assert.ok(env.document.getElementById('kupla-pankki-1240-tyyli'));
  assert.strictEqual((env.msgListeners.get(3776) || new Set()).size, 1);
  assert.strictEqual((env.msgListeners.get(2376) || new Set()).size, 1);
  assert.strictEqual(env.intervals.size, 1);

  stop();
  assert.strictEqual(env.document.getElementById('kupla-pankki-1240'), null);
  assert.strictEqual(env.document.getElementById('kupla-pankki-1240-tyyli'), null);
  assert.strictEqual((env.msgListeners.get(3776) || new Set()).size, 0);
  assert.strictEqual((env.msgListeners.get(2376) || new Set()).size, 0);
  assert.strictEqual((env.roomEvents.get('REOE_ADDED') || new Set()).size, 0);
  assert.strictEqual((env.roomEvents.get('REOE_REMOVED') || new Set()).size, 0);
  assert.strictEqual((env.roomEvents.get('RMUDUE_USER_DATA_UPDATED') || new Set()).size, 0);
  assert.strictEqual(env.intervals.size, 0);
  assert.strictEqual(env.timeouts.size, 0);
  assert.strictEqual(env.window.pankki1240, undefined);
});

const failed = results.filter((r) => !r.ok);
console.log('\nYhteensa:', results.length, '| OK:', results.length - failed.length, '| FAIL:', failed.length);
if (failed.length) process.exit(1);
