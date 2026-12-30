'use strict';

// Pieni malli huoneen 1369 wired-skriptilaatikon säännöille.
// Käyttö: node tyokalut/testi-1369-saannot.js <skripti.json>
// Ei sisällä paikallisia polkuja eikä pelaajanimiä.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const polku = process.argv[2];
if (!polku) {
  console.error('Käyttö: node tyokalut/testi-1369-saannot.js <skripti.json>');
  process.exit(1);
}

const SKRIPTI = JSON.parse(fs.readFileSync(polku, 'utf8'));

function vertaa(a, cmp, b) {
  switch (cmp) {
    case 0: return a < b;
    case 1: return a === b;
    case 2: return a > b;
    case 3: return a <= b;
    case 4: return a !== b;
    case 5: return a >= b;
    default: throw new Error(`Tuntematon vertailu: ${cmp}`);
  }
}

function luoSimulaattori(skripti) {
  const roomVars = {};
  for (const v of skripti.vars || []) {
    if (v.type === 'wf_var_room') roomVars[v.name] = 0;
  }
  const users = new Map(); // id -> { id, type, x, y, dir, vars: {} }
  const furnis = new Map(); // id -> { id, x, y, state }
  const viestit = [];
  let kello = 0;
  let rnd = 0; // deterministinen satunnaisluku (0 = pienin arvo)

  const annaVar = (kohde, avain) => {
    const nimi = avain.startsWith('$') ? avain.slice(1) : avain;
    if (kohde === -10) return roomVars[nimi] ?? 0;
    return null;
  };

  const luePelaajaVar = (u, avain) => {
    if (!u) return 0;
    if (avain === 'internal:1:@position.x') return u.x;
    if (avain === 'internal:1:@position.y') return u.y;
    if (avain === 'internal:1:@direction') return u.dir;
    const nimi = avain.startsWith('$') ? avain.slice(1) : avain;
    return u.vars[nimi] ?? 0;
  };

  const asetaPelaajaVar = (u, avain, arvo) => {
    const nimi = avain.startsWith('$') ? avain.slice(1) : avain;
    const vanha = u.vars[nimi] ?? 0;
    u.vars[nimi] = arvo;
    if (arvo !== vanha) laukaiseMuutos('$' + nimi, u);
  };

  const suoritaValitsimet = (select) => {
    let valitutU = [];
    let valitutF = [];
    let onU = false;
    let onF = false;

    for (const s of select || []) {
      if (s.type === 'wf_slc_furni_area') {
        const [x, y, w, h] = s.intParams;
        const hit = [...furnis.values()].filter((f) => f.x >= x && f.x < x + w && f.y >= y && f.y < y + h);
        valitutF = s.isFilter ? valitutF.filter((f) => s.isInvert ? !hit.includes(f) : hit.includes(f)) : hit;
        onF = true;
        continue;
      }
      const match = (u) => {
        if (s.type === 'wf_slc_users_area') {
          const [x, y, w, h] = s.intParams;
          return u.x >= x && u.x < x + w && u.y >= y && u.y < y + h;
        }
        if (s.type === 'wf_slc_users_bytype') {
          // 2 = user (ei botti)
          return s.intParams[0] === 2 ? u.type === 'user' : u.type === 'bot';
        }
        if (s.type === 'wf_slc_users_with_var') {
          const nimi = s.variableIds[0].slice(1);
          return Object.prototype.hasOwnProperty.call(u.vars, nimi);
        }
        throw new Error(`Tuntematon valitsin: ${s.type}`);
      };

      const pass = (u) => (s.isInvert ? !match(u) : match(u));
      if (s.isFilter) {
        valitutU = valitutU.filter(pass);
      } else {
        valitutU = [...users.values()].filter(pass);
        onU = true;
      }
    }
    return { users: valitutU, furnis: valitutF, onU, onF };
  };

  const tarkistaEhdot = (ifList, trigUser, slc) => {
    for (const c of ifList || []) {
      if (c.type === 'wf_cnd_var_val_match') {
        const kohde = c.intParams[0];
        const cmp = c.intParams[1];
        const target = c.intParams[4];
        const avain = c.variableIds[0];
        const val = kohde === -10 ? annaVar(-10, avain) : luePelaajaVar(trigUser, avain);
        if (!vertaa(val, cmp, target)) return false;
      } else if (c.type === 'wf_cnd_slc_quantity') {
        const [, maara, cmp] = c.intParams;
        if (!vertaa(slc.users.length, cmp, maara)) return false;
      } else {
        throw new Error(`Tuntematon ehto: ${c.type}`);
      }
    }
    return true;
  };

  const suoritaToiminnot = (doList, trigUser, slc) => {
    for (const a of doList || []) {
      if (a.type === 'wf_act_change_var_val') {
        const [kohde, op, , , n] = a.intParams;
        const nimi = a.variableIds[0].slice(1);
        if (kohde === -10) {
          const vanha = roomVars[nimi] ?? 0;
          if (op === 0) roomVars[nimi] = n;
          else if (op === 1) roomVars[nimi] = vanha + n;
          else if (op === 2) roomVars[nimi] = vanha - n;
          else if (op === 50) roomVars[nimi] = Math.floor(rnd * (n + 1));
        } else if (kohde === 1) {
          const u = trigUser;
          if (!u) continue;
          const vanha = u.vars[nimi] ?? 0;
          const uusi = op === 0 ? n : op === 1 ? vanha + n : op === 2 ? vanha - n : vanha;
          asetaPelaajaVar(u, a.variableIds[0], uusi);
        } else if (kohde === 0) {
          for (const f of slc.furnis) f.state = n;
        }
      } else if (a.type === 'wf_act_give_var') {
        const [, , n = 1] = a.intParams;
        const nimi = a.variableIds[0].slice(1);
        const kohteet = (a.userSourceTypes || [0])[0] === 200 ? slc.users : (trigUser ? [trigUser] : []);
        for (const u of kohteet) u.vars[nimi] = n;
      } else if (a.type === 'wf_act_remove_var') {
        const nimi = a.variableIds[0].slice(1);
        const kohteet = (a.userSourceTypes || [0])[0] === 200 ? slc.users : (trigUser ? [trigUser] : []);
        for (const u of kohteet) delete u.vars[nimi];
      } else if (a.type === 'wf_act_adjust_clock') {
        const [sek, min, puol, op] = a.intParams;
        const puolia = min * 120 + sek * 2 + puol;
        kello = op === 2 ? puolia : op === 1 ? Math.max(0, kello - puolia) : kello;
      } else if (a.type === 'wf_act_show_message') {
        if (trigUser) viestit.push({ id: trigUser.id, text: a.stringParam });
      } else if (a.type === 'wf_act_kupla_teleport_column') {
        const rivi = a.intParams[0];
        const kohteet = (a.userSourceTypes || [0])[0] === 200 ? slc.users : (trigUser ? [trigUser] : []);
        for (const u of kohteet) u.y = rivi;
      } else {
        throw new Error(`Tuntematon toiminto: ${a.type}`);
      }
    }
  };

  const ajaSaanto = (r, trigUser) => {
    const slc = suoritaValitsimet(r.select);
    if (!tarkistaEhdot(r.if, trigUser, slc)) return;
    suoritaToiminnot(r.do, trigUser, slc);
  };

  const laukaiseMuutos = (avain, u) => {
    for (const r of skripti.rules) {
      if (r.on && r.on.type === 'wf_trg_var_changed' && r.on.variableIds[0] === avain) {
        ajaSaanto(r, u);
      }
    }
  };

  const tikki = () => {
    for (const r of skripti.rules) {
      if (r.on && r.on.type === 'wf_trg_periodically') ajaSaanto(r, null);
    }
  };

  const lisaa = (id, x, y, type = 'user') => {
    const u = { id, type, x, y, dir: 0, vars: {} };
    users.set(id, u);
    return u;
  };

  const liiku = (id, x, y) => {
    const u = users.get(id);
    const ex = u.x;
    const ey = u.y;
    u.x = x;
    u.y = y;
    if (x !== ex) laukaiseMuutos('internal:1:@position.x', u);
    if (y !== ey) laukaiseMuutos('internal:1:@position.y', u);
  };

  furnis.set(1, { id: 1, x: 13, y: 5, state: 0 });
  roomVars.jaljella = 60;
  kello = 60;

  return {
    roomVars,
    users,
    furnis,
    viestit,
    kello: () => kello,
    lisaa,
    liiku,
    tikki,
    asetaRnd: (v) => { rnd = v; },
    onVar: (id, nimi) => Object.prototype.hasOwnProperty.call(users.get(id).vars, nimi),
  };
}

test('a & d) laskenta alkaa 30 s:stä (60 tikkiä) ja peli alkaa vasta kun lähtöalueella on pelaaja', () => {
  const s = luoSimulaattori(SKRIPTI);
  const p = s.lisaa(1, 10, 20); // kentällä, ei lähtöalueella
  s.roomVars.jaljella = 1;
  s.tikki(); // tyhja_lahto palauttaa jaljella-arvon laskennan alkuun
  assert.equal(s.roomVars.jaljella, 60, 'tyhja_lahto palauttaa 30 s (60 tikkiä)');

  s.roomVars.jaljella = 0;
  s.tikki();
  assert.equal(s.roomVars.vaihe, 0, 'ei ala jos kukaan ei ole lähtöalueella');

  s.liiku(p.id, 10, 39); // lähtöalueella
  s.roomVars.jaljella = 60;
  s.tikki();
  assert.equal(s.roomVars.vaihe, 0);
  assert.equal(s.roomVars.jaljella, 59, 'laskee yhden tikin');
  for (let i = 0; i < 59; i++) s.tikki();
  assert.equal(s.roomVars.vaihe, 2, 'alkaa vasta 60 tikin (30 s) päästä');
});

test('c) pakollinen: kaikki huoneen pelaajat maalialueen ulkopuolella tulevat mukaan, botti ja maalissa oleva eivät', () => {
  const s = luoSimulaattori(SKRIPTI);
  s.lisaa(1, 10, 39); // lähtöalue
  s.lisaa(2, 10, 42); // odotusrivillä (ei maalissa)
  s.lisaa(3, 10, 8);  // maalialueella (esim. ohjaava pelaaja)
  s.lisaa(4, 13, 8, 'bot'); // botti maalialueella
  s.lisaa(5, 10, 20, 'bot'); // botti kentällä
  s.roomVars.jaljella = 0;
  s.tikki(); // aloita
  s.tikki(); // mukaan

  assert.equal(s.roomVars.vaihe, 2);
  assert.equal(s.onVar(1, 'mukana'), true, 'lähtöalueella oleva mukana');
  assert.equal(s.onVar(2, 'mukana'), true, 'odotusrivillä oleva mukana');
  assert.equal(s.onVar(3, 'mukana'), false, 'maalialueella seisova pelaaja ei mukana');
  assert.equal(s.onVar(4, 'mukana'), false, 'botti maalissa ei mukana');
  assert.equal(s.onVar(5, 'mukana'), false, 'botti kentällä ei mukana');

  // Ajan loppuessa kaikki mukana olevat merkitään ammuttaviksi (ohjain > 0 estää välittömän siirron)
  s.roomVars.ohjain = 10;
  s.roomVars.aika = 3;
  s.tikki();
  assert.equal(s.roomVars.vaihe, 1);
  assert.equal(s.onVar(1, 'merkitty'), true);
  assert.equal(s.onVar(2, 'merkitty'), true);
  assert.equal(s.onVar(3, 'merkitty'), false);
});

test('b & d) mukaan kesken pelin: punaisella juuri tullut saa $mukana mutta ei putoa tuloaskeleesta', () => {
  const s = luoSimulaattori(SKRIPTI);
  s.lisaa(1, 10, 39);
  s.roomVars.jaljella = 0;
  s.tikki(); // aloita -> vaihe 2
  s.roomVars.vaihe = 3;
  s.roomVars.punaika = 10;

  // Uusi pelaaja tulee ovelle (4,42) ja kävelee lähtöalueelle (5,40) punaisella
  s.lisaa(2, 4, 42);
  s.liiku(2, 5, 40);
  assert.equal(s.onVar(2, 'merkitty'), false, 'tuloaskel ei pudota');
  assert.equal(s.onVar(2, 'mukana'), false, 'ei vielä mukana ennen tikkiä');

  s.tikki(); // mukaan-sääntö lisää pelaajan 2
  assert.equal(s.onVar(2, 'mukana'), true, 'tikillä pelaaja 2 otetaan mukaan');
  assert.equal(s.onVar(2, 'merkitty'), false, 'ei pudonnut mukaanotossa');

  // Jos hän liikkuu uudelleen punaisella armon jälkeen -> putoaa
  s.liiku(2, 6, 40);
  assert.equal(s.onVar(2, 'merkitty'), true, 'seuraava liike punaisella pudottaa');
  assert.equal(s.onVar(2, 'mukana'), false);
});

test('e) pudonnut ei putoa toista kertaa samalla kierroksella ja $ohi nollataan vaiheessa 0', () => {
  const s = luoSimulaattori(SKRIPTI);
  s.lisaa(1, 10, 20);
  s.lisaa(2, 10, 39);
  s.roomVars.jaljella = 0;
  s.tikki(); // aloita
  s.tikki(); // mukaan
  s.roomVars.vaihe = 3;
  s.roomVars.punaika = 10;

  // Pelaaja 1 putoaa
  s.liiku(1, 11, 20);
  assert.equal(s.onVar(1, 'merkitty'), true);
  assert.equal(s.onVar(1, 'mukana'), false);
  const viestitEnnen = s.viestit.filter((v) => v.id === 1).length;

  // Pudonnut siirretään riville 43 ja kävelee riveillä 42-43
  s.liiku(1, 11, 43);
  s.tikki(); // siirretty poistaa merkinnän; mukaan ei saa palauttaa pelaajaa 1!
  assert.equal(s.onVar(1, 'mukana'), false, 'pudonnut ei tule takaisin mukaan samalla kierroksella');
  s.liiku(1, 12, 42);
  s.tikki();
  assert.equal(s.onVar(1, 'merkitty'), false, 'ei putoa toista kertaa riveillä 42-43');
  assert.equal(s.viestit.filter((v) => v.id === 1).length, viestitEnnen, 'ei uutta pudotusviestiä');

  // Uusi kierros alkaa vaiheessa 0 -> $ohi nollataan
  s.roomVars.vaihe = 0;
  s.tikki();
  assert.equal(s.onVar(1, 'ohi'), false, '$ohi nollataan vaiheessa 0');
});
