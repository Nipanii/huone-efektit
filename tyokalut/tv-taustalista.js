// tv-taustalista.js — tallentaa huoneen 1161 kalustelistan TV:n taustakuvien viereen, jotta myöhemmin nähdään, mikä huoneessa on muuttunut kuvien jälkeen.
// Käyttö: node tyokalut/tv-taustalista.js <vienti.json> <kamerat.json>     (3d-huonekopion vienti ja kuvauksen kamerat) -> kuvat/<taustojen nimi>-kalusteet.json
// MILLOIN: aina kun taustat vaihdetaan, heti kun 1161-tv.js:n KUVAT osoittaa uusiin kuviin.
// Rivi: [tunnus, luokka, x, y, korkeus, suunta, tila], seinäesineen tila null. pois = kalusteet, jotka on jätetty kameran kuvasta, koska ne peittäisivät mallin.
// Tuulettimet (runway_fan) puuttuvat kuvista tarkoituksella: TV piirtää ne itse.
'use strict';
const fs = require('fs'), path = require('path'), [vienti, kamerat] = process.argv.slice(2);
if (!vienti || !kamerat || process.argv.length !== 4) { console.error('käyttö: node tyokalut/tv-taustalista.js <vienti.json> <kamerat.json>'); process.exit(2); }
const d = JSON.parse(fs.readFileSync(vienti, 'utf8')), K = JSON.parse(fs.readFileSync(kamerat, 'utf8')); if (d.huone !== 1161) throw new Error('vienti on huoneesta ' + d.huone);
const nimi = /const KUVAT = '[^']*\/([^'/]+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'huoneet', '1161-tv.js'), 'utf8'))[1], ulos = path.join(__dirname, '..', 'kuvat', nimi + '-kalusteet.json');
if (!fs.existsSync(path.join(__dirname, '..', 'kuvat', nimi + '1.webp'))) throw new Error('taustaa ' + nimi + '1.webp ei ole');
const rivit = [...d.esineet.map(([id, n, x, y, z, suunta]) => [id, d.tyypit[n].type, x, y, z, suunta, d.tyypit[n].tila]), ...d.seina.map(([id, luokka, x, y, z, suunta]) => [id, luokka, x, y, z, suunta, null])];
const alku = { huone: 1161, taustat: nimi, aika: d.aika, pois: Object.fromEntries(K.map((k, i) => ['CAM ' + (i + 1), k.pois])) };
fs.writeFileSync(ulos, JSON.stringify(alku).slice(0, -1) + ',"kalusteet":[\n' + rivit.map(r => JSON.stringify(r)).join(',\n') + '\n]}\n'); JSON.parse(fs.readFileSync(ulos, 'utf8')); console.log(rivit.length + ' kalustetta -> ' + ulos);
