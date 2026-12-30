'use strict';
// Testi: huoneen 1259 ajopelin kielikäännökset (huoneet/1259-kieli.js).
// Ajo: node --test tyokalut/testi-1259-kieli.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const juuri = path.resolve(__dirname, '..');
const huoneetDir = path.join(juuri, 'huoneet');

// Lataa 1259-kieli.js uudelleen annetulla mock-ikkunalla.
function lataaKieli(userId, tapa = 'sdm_priv') {
  const tiedosto = path.join(huoneetDir, '1259-kieli.js');
  const koodi = fs.readFileSync(tiedosto, 'utf8');
  const re = { activeRoomId: 1259 };
  if (tapa === 'sdm_priv') {
    re._sessionDataManager = { _userId: userId };
  } else if (tapa === 'sdm_pub') {
    re._sessionDataManager = { userId };
  } else if (tapa === 'session_webid') {
    re._roomSessionManager = {
      getSession: h => (h === 1259 ? {
        ownRoomIndex: 7,
        userDataManager: { getUserDataByIndex: i => (i === 7 ? { webID: userId } : null) },
      } : null),
    };
  }
  const fakeWindow = {
    NitroDevTools: { roomEngine: re },
    kupla: { roomId: () => 1259 },
  };
  const fn = new Function('window', 'globalThis', 'module', koodi);
  const mod = { exports: {} };
  fn(fakeWindow, fakeWindow, mod);
  return mod.exports;
}

// Kerää kaikki 1259-*.js tiedostot (pl. 1259-kieli.js).
function hae1259Tiedostot() {
  return fs.readdirSync(huoneetDir)
    .filter(f => /^1259-.*\.js$/.test(f) && f !== '1259-kieli.js')
    .sort()
    .map(f => ({ nimi: f, polku: path.join(huoneetDir, f), sisalto: fs.readFileSync(path.join(huoneetDir, f), 'utf8') }));
}

// Pura yksinkertainen JS-merkkijonoliteraali (single/double quotes).
function puraLiteraali(raw) {
  const q = raw[0];
  let s = raw.slice(1, -1);
  s = s.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t').replace(/\\\\/g, '\\');
  if (q === "'") s = s.replace(/\\'/g, "'");
  else s = s.replace(/\\"/g, '"');
  return s;
}

// Etsi kaikki t('...') ja t("...") kutsut lähdekoodista.
function etsiTKutsut(sisalto) {
  const ulos = [];
  const re = /\bt\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;
  let m;
  while ((m = re.exec(sisalto)) !== null) {
    ulos.push(puraLiteraali(m[1]));
  }
  return ulos;
}

// Etsi objektin literaaliarvot tyyliin const NIMI = { k: 'v', ... };
function etsiObjektinArvot(sisalto, nimi) {
  const re = new RegExp(`const\\s+${nimi}\\s*=\\s*\\{([^}]*)\\}`);
  const m = re.exec(sisalto);
  if (!m) return [];
  const arvot = [];
  const strRe = /:\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;
  let s;
  while ((s = strRe.exec(m[1])) !== null) arvot.push(puraLiteraali(s[1]));
  return arvot;
}

function paikkamerkit(teksti) {
  return [...String(teksti).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m => m[1]).sort();
}

test('userId 282: jokainen t(x) palauttaa x:n merkilleen samana', () => {
  const kieli = lataaKieli(282, 'sdm_priv');
  assert.equal(kieli.omaUserId(), 282);
  assert.equal(kieli.onEnglanti(), false);
  for (const fi of Object.keys(kieli.SANAKIRJA)) {
    assert.equal(kieli.t(fi), fi, `userId 282 muutti tekstiä: ${fi}`);
  }
  assert.equal(kieli.t('Tuntematon teksti'), 'Tuntematon teksti');
});

test('userId 555 tunnistetaan kaikilla tuetuilla lukutavoilla', () => {
  for (const tapa of ['sdm_priv', 'sdm_pub', 'session_webid']) {
    const kieli = lataaKieli(555, tapa);
    assert.equal(kieli.omaUserId(), 555, `tapa ${tapa}`);
    assert.equal(kieli.onEnglanti(), true, `tapa ${tapa}`);
    assert.equal(kieli.t('Sulje'), 'Close', `tapa ${tapa}`);
  }
});

test('userId 555: jokaisella lähdekoodin t()-tekstillä on englanninnos ja samat paikkamerkit', () => {
  const kieli = lataaKieli(555, 'sdm_priv');
  const Ajo = require(path.join(huoneetDir, '1259-sim.js'));
  const tiedostot = hae1259Tiedostot();

  const avaimet = new Set();
  for (const f of tiedostot) {
    if (f.nimi === '1259-sim.js') continue;
    for (const txt of etsiTKutsut(f.sisalto)) avaimet.add(txt);
    if (f.nimi === '1259-kierros.js') {
      for (const v of etsiObjektinArvot(f.sisalto, 'LAJIT')) avaimet.add(v);
      for (const v of etsiObjektinArvot(f.sisalto, 'SYYT')) avaimet.add(v);
    }
  }
  // 1259-sim.js:stä näytölle menevät tekstit (osat ja kalat)
  for (const o of Object.values(Ajo.OSAT)) {
    avaimet.add(o.nimi);
    avaimet.add(o.kuvaus);
  }
  for (const k of Ajo.ONGINTA.kalat) {
    avaimet.add(k.nimi);
  }

  assert.ok(avaimet.size > 40, `liian vähän avaimia löydetty: ${avaimet.size}`);

  for (const fi of avaimet) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(kieli.SANAKIRJA, fi),
      `Sanakirjasta puuttuu englanninnos: ${JSON.stringify(fi)}`
    );
    const en = kieli.SANAKIRJA[fi];
    assert.equal(typeof en, 'string');
    assert.ok(en.length > 0, `Tyhjä englanninnos: ${JSON.stringify(fi)}`);
    assert.deepEqual(
      paikkamerkit(en),
      paikkamerkit(fi),
      `Paikkamerkit eivät täsmää: ${JSON.stringify(fi)} -> ${JSON.stringify(en)}`
    );
    assert.equal(kieli.t(fi), en);
  }
});

test('Sanakirjassa ei ole ajatusviivaa (U+2014)', () => {
  const kieli = lataaKieli(555, 'sdm_priv');
  for (const [fi, en] of Object.entries(kieli.SANAKIRJA)) {
    assert.equal(en.includes('\u2014'), false, `U+2014 englanninnoksessa: ${fi} -> ${en}`);
  }
});

test('Ei kääntämättömiä suomenkielisiä nappi-/textContent/innerText/title/aria-label-tekstejä', () => {
  // Tunnetut poikkeukset: '1259-sim.js' ajetaan myös palvelimella (käännetään vasta näytössä).
  const POIKKEUKSET = new Set(['1259-sim.js']);
  const tiedostot = hae1259Tiedostot().filter(f => !POIKKEUKSET.has(f.nimi));
  const osumat = [];

  for (const f of tiedostot) {
    const rivit = f.sisalto.split(/\r?\n/);
    for (let i = 0; i < rivit.length; i++) {
      // Poista yksinkertainen //-rivikommentti tarkistuksesta
      const rivi = rivit[i].replace(/\/\/.*$/, '');
      if (!/(?:textContent|innerText|\.title\b|aria-label|nappi\(|kirjoita\()/.test(rivi)) continue;
      // Etsi merkkijonoliteraalit, joissa on ä/ö/å ja joita EI ympäröi t(
      const strRe = /('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)/g;
      let m;
      while ((m = strRe.exec(rivi)) !== null) {
        const s = m[1];
        if (!/[äöåÄÖÅ]/.test(s)) continue;
        const ennen = rivi.slice(0, m.index).trimEnd();
        if (/\bt\($/.test(ennen)) continue;
        osumat.push(`${f.nimi}:${i + 1}: ${s}`);
      }
    }
  }

  assert.deepEqual(osumat, [], `Kääntämättömiä suomenkielisiä UI-tekstejä:\n${osumat.join('\n')}`);
});
