// Huoneen 1167 valot eivät saa clientiä piirtämään paikallaan olevia palikoita joka kuvassa, eikä valaistuksen ulkonäkö muutu.
//   node tyokalut/testi-1167-lepo.js [työpuu]     oletus tämä työpuu; exit 1, jos jokin kohta ei mene läpi. Ei selainta, ei hotellia.
// Vika 24.12.2026: valojen koukku vaihtoi joka palikan update-funktion. Client tunnistaa paikallaan olevan kalusteen siitä, että update on sen oma
//   (FurnitureVisualization.isAtRest), joten se kävi läpi 3 900 esinettä kuvaa kohti eikä 750. Hahmojen valo kirjoitettiin piirtokierroksen
//   ulkopuolella, jolloin client kopioi koko huoneen piirtolistan (RoomSpriteCanvas: changeVersion eri kuin edellisen kierroksen lopussa).
// Jäljitelmä on clientin säännöistä vain nämä: isAtRest, spriten muutoslaskuri ja piirtokierros (jos sprite muuttui kierroksen ulkopuolella,
//   koko lista kopioidaan näytölle, muuten vain läpi käydyt oliot). Nopeus ja kuva mitataan pelissä.
'use strict';
const fs = require('fs'), path = require('path');
const PUU = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const koodi = fs.readFileSync(path.join(PUU, 'huoneet/1167-taivas.js'), 'utf8');

let muutoksia = 0;   // clientin RoomObjectSprite.changeVersion
class Sprite {
  constructor(vari) { this._c = vari; this.blendMode = 'normal'; this.alpha = 255; this.visible = true; }
  get color() { return this._c; }
  set color(v) { if (v !== this._c) { this._c = v; muutoksia++; } }
}
class Kaluste {   // FurnitureVisualization: update muuttaa jotain vain, kun olion laskuri on muuttunut, ja asettaa silloin värit uudestaan
  constructor(o, vari) { this.object = o; this.vari = vari; this.sprites = [new Sprite(vari)]; this.updateSpriteCounter = 0; this.nahty = o.updateCounter; }
  update() { if (this.nahty === this.object.updateCounter) return; this.nahty = this.object.updateCounter; this.sprites[0].color = this.vari; this.updateSpriteCounter++; }
  isAtRest() { return this.nahty === this.object.updateCounter && this.update === Kaluste.prototype.update; }
}
class Hahmo {
  constructor(o) { this.object = o; this.sprites = [new Sprite(0xFFFFFF), new Sprite(0xFFFFFF)]; this.updateSpriteCounter = 0; }
  update() {}
  isAtRest() { return false; }
}
const olio = (id, type, x, y, z, Laji, vari) => {
  const o = { id, type, updateCounter: 1, paikka: { x, y, z }, model: { getValue: k => (k === 'furniture_size_z' ? 1 : k.startsWith('furniture_size') ? 1 : undefined) } };
  o.getLocation = () => o.paikka; o.getDirection = () => ({ x: 0 }); o.visualization = new Laji(o, vari); return o;
};

function huone() {
  const kalusteet = []; for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) kalusteet.push(olio(100 + kalusteet.length, 'bc_block_grass', x, y, 0, Kaluste, 0x80C040));
  const soihtu = olio(200, 'Yvess5_Mine_Torche', 1, 1, 1, Kaluste, 0xFFFFFF); kalusteet.push(soihtu);
  const hahmo = olio(0, 'user', 1, 2, 1, Hahmo), mobi = olio(-710001, 'user', 5, 5, 1, Hahmo), hahmot = [hahmo, mobi];
  const nuoli = olio(-5, 'nuoli', 3, 3, 1, Kaluste, 0xFFFFFF);
  const vaihe = { nimi: 'night', osa: 0.5 }, ajastetut = [], virheet = [];
  const e = { activeRoomId: 1167, getRoomObjects: (h, k) => (k === 100 ? hahmot : [...kalusteet, nuoli]), getFurnitureStackingHeightMap: () => ({ width: 8, height: 8 }),
    getLegacyWallGeometry: () => ({ isRoomTile: () => true, getHeight: () => 0 }) };
  Object.defineProperty(e, '_roomSessionManager', { value: { getSession: () => ({}) } });
  const w = { NitroDevTools: { roomEngine: e }, mc1167: { phase: () => ({ name: vaihe.nimi, phase: vaihe.nimi, nimi: vaihe.nimi, progress: vaihe.osa, osa: vaihe.osa, forced: true }) } };
  const el = () => ({ style: {}, getContext: () => null, querySelector: () => null, appendChild() {} });
  const pois = new Function('window', 'globalThis', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'setInterval', 'clearInterval', 'fetch', 'location', 'console', 'kupla', koodi)(
    w, w, { querySelector: () => null, createElement: el, body: el() }, f => ajastetut.push(f), () => { ajastetut.length = 0; }, () => 0, () => {}, undefined, { origin: '' }, { error: (...a) => virheet.push(a.join(' ')), log() {}, warn() {} }, { roomId: () => 1167 });
  let kierroksenLopussa = muutoksia; const naytto = new Map(), laskut = { kokokopioita: 0 };
  // Yksi kuva: skriptin silmukka, sitten clientin piirtokierros. Palauttaa, muuttuiko sprite kierroksen ulkopuolella ja mitkä kalusteet käytiin läpi.
  const kuva = (animaatio = true) => {
    for (const f of ajastetut.splice(0)) f(performance.now());
    const ulkoa = muutoksia !== kierroksenLopussa, lapi = [];
    if (animaatio) for (const o of [...kalusteet, nuoli, ...hahmot]) if (!o.visualization.isAtRest({})) { o.visualization.update({}, 0, false, false); lapi.push(o); }
    if (ulkoa) laskut.kokokopioita++;
    for (const o of ulkoa ? [...kalusteet, nuoli, ...hahmot] : lapi) for (const q of o.visualization.sprites) naytto.set(q, q.color);
    kierroksenLopussa = muutoksia; return { ulkoa, lapi };
  };
  return { w, e, kalusteet, soihtu, hahmo, mobi, nuoli, vaihe, virheet, pois, kuva, naytto, laskut };
}

let vikoja = 0;
const kohta = (nimi, ok, tieto) => { if (!ok) vikoja++; console.log((ok ? 'ok   ' : 'VIKA ') + nimi + (ok || tieto === undefined ? '' : ' (' + tieto + ')')); };
const naytolla = h => [...h.kalusteet, h.nuoli, h.hahmo, h.mobi].filter(o => o.visualization.sprites.some(q => h.naytto.get(q) !== q.color)).length;   // olioita, joiden näytöllä on vanha väri
const vari = o => o.visualization.sprites[0].color, hex = v => v.toString(16);
console.log('työpuu ' + PUU);

{
  const h = huone(), T = h.w.taivas1167; h.kuva(); h.kuva(); const r = h.kuva();
  kohta('valot ovat päällä: palikka on yöllä tummempi kuin oma värinsä', vari(h.kalusteet[35]) !== 0x80C040, hex(vari(h.kalusteet[35])) + ' ' + h.virheet[0]);
  kohta('paikallaan olevat kalusteet jäävät clientiltä väliin', r.lapi.filter(o => h.kalusteet.includes(o)).length === 0, r.lapi.filter(o => h.kalusteet.includes(o)).length + '/' + h.kalusteet.length + ' käytiin läpi');
  kohta('koukku jää paikalleen lepokysymyksen jälkeen', h.kalusteet[0].visualization.update !== Kaluste.prototype.update);

  const p = h.kalusteet[35], tumma = vari(p); p.updateCounter++;
  const r2 = h.kuva(); kohta('muuttunut kaluste käydään läpi ja se saa valon samassa kutsussa', r2.lapi.includes(p) && vari(p) === tumma, hex(vari(p)));

  // toisen skriptin koukku (1167-piirto.js piilottaa näin kalusteita) ei saa jäädä väliin, oli se alla tai päällä
  const q = h.kalusteet[3].visualization, oma = q.update; let kutsuttu = 0; q.update = function (...a) { kutsuttu++; return oma.apply(this, a); };
  h.kuva(); kohta('päälle kääritty toisen skriptin koukku ajetaan joka kierroksella', kutsuttu === 1, kutsuttu); q.update = oma;

  h.kuva(); const h0 = vari(h.hahmo), m0 = vari(h.mobi); h.hahmo.paikka = { x: 4.5, y: 4.5, z: 1 }; h.mobi.paikka = { x: 1.5, y: 1.5, z: 1 };
  const r3 = h.kuva();
  kohta('hahmon ja mobin valo muuttuu askeleella samassa animaatioruudussa', vari(h.hahmo) !== h0 && vari(h.mobi) !== m0, [h0, vari(h.hahmo), m0, vari(h.mobi)].map(hex));
  kohta('kävelevän hahmon valo ei muuta spritejä piirtokierroksen ulkopuolella', !r3.ulkoa);
  h.hahmo.paikka = { x: 1, y: 2, z: 1 }; h.kuva(false); h.kuva(); kohta('valo odottaa seuraavaan animaatioruutuun ja on silloin sama kuin ennen', vari(h.hahmo) === h0, hex(vari(h.hahmo)));

  const s = h.mobi.visualization.sprites[0], ennen = s.color; s.color = 0xFF6060; h.kuva(false);
  kohta('osuman välähdys sävytetään heti, myös kuvassa ilman animaatioruutua', s.color !== 0xFF6060 && s.color !== ennen && T.pohjavari(s) === 0xFF6060, hex(s.color));
  h.mobi.visualization.sprites.push(new Sprite(0xFFFFFF)); h.kuva(false);
  kohta('uusi sprite saa valon heti', h.mobi.visualization.sprites[2].color === m0 || h.mobi.visualization.sprites[2].color !== 0xFFFFFF, hex(h.mobi.visualization.sprites[2].color));

  h.nuoli.paikka = { x: 1, y: 1, z: 2 }; const n0 = vari(h.nuoli); h.kuva(false); kohta('paikallinen esine (nuoli, soihtu) sävytetään heti kuten ennen', vari(h.nuoli) !== n0);

  T.asetus.valot = false; h.kuva();
  const v = h.kalusteet.map(o => o.visualization);
  kohta('valot pois: värit, update ja isAtRest ovat clientin omat', v.every(x => x.sprites[0].color === x.vari && !Object.prototype.hasOwnProperty.call(x, 'update') && !Object.prototype.hasOwnProperty.call(x, 'isAtRest')) && vari(h.hahmo) === 0xFFFFFF);
  T.asetus.valot = true; h.kuva(); h.kuva(); kohta('valot takaisin: sama väri, kalusteet yhä levossa', vari(p) === tumma && !h.kuva().lapi.some(o => h.kalusteet.includes(o)));
  h.pois(); kohta('skriptin purku palauttaa kaiken', v.every(x => x.sprites[0].color === x.vari && !Object.prototype.hasOwnProperty.call(x, 'isAtRest')));
}
{   // valo vaihtuu, kun palikat ovat levossa: uusi väri on näytöllä samassa kuvassa, ja se on sama kuin alusta asti uudessa ajassa olleessa huoneessa
  const h = huone(); h.kuva(); h.kuva(); const yo = vari(h.kalusteet[35]);
  const uusi = (nimi, osa) => { const g = huone(); g.vaihe.nimi = nimi; g.vaihe.osa = osa; g.kuva(); g.kuva(); return g; };
  for (const [nimi, osa] of [['dawn', 0.5], ['day', 0.5], ['dusk', 0.5], ['night', 0.5]]) {
    h.w.taivas1167.asetus.hyppyS = 1e-9; h.vaihe.nimi = nimi; h.vaihe.osa = osa; h.kuva(false); const g = uusi(nimi, osa);
    kohta('vaihe ' + nimi + ': levossa olevien palikoiden uusi väri on heti näytöllä', h.kalusteet.every((o, i) => h.naytto.get(o.visualization.sprites[0]) === vari(g.kalusteet[i])), hex(h.naytto.get(h.kalusteet[35].visualization.sprites[0])) + ' eikä ' + hex(vari(g.kalusteet[35])));
    h.kuva(); h.kuva(); kohta('vaihe ' + nimi + ': jokainen väri sama kuin huoneessa, jossa tämä aika oli tullessa', h.kalusteet.every((o, i) => vari(o) === vari(g.kalusteet[i])) && vari(h.hahmo) === vari(g.hahmo) && naytolla(h) === 0, hex(vari(h.kalusteet[35])) + ' ' + hex(vari(g.kalusteet[35])) + ' vanhoja ' + naytolla(h));
    if (nimi === 'day') kohta('päivällä kirkkaampi kuin yöllä', vari(h.kalusteet[35]) !== yo);
  }
  const valo = h.w.mcValo1167, k = h.kalusteet[35], ennen = vari(k); valo.lahde('koe', { x: 5, y: 5, z: 1, taso: 14 }); h.kuva(false);
  kohta('kannettu soihtu valaisee levossa olevan palikan samassa kuvassa', vari(k) !== ennen && h.naytto.get(k.visualization.sprites[0]) === vari(k), hex(vari(k)));
  valo.lahde('koe', null); h.kuva(false); kohta('soihtu pois: palikan entinen väri samassa kuvassa', vari(k) === ennen && h.naytto.get(k.visualization.sprites[0]) === ennen, hex(vari(k)));

  // päälukemat: mobi ja hahmo kävelevät 100 kuvaa
  h.kuva(); h.kuva(); h.laskut.kokokopioita = 0; let lapi = 0;
  for (let i = 0; i < 100; i++) { h.mobi.paikka = { x: 1 + i * 0.04, y: 5 - i * 0.04, z: 1 }; h.hahmo.paikka = { x: 5 - i * 0.04, y: 2, z: 1 }; lapi += h.kuva().lapi.length; if (naytolla(h)) lapi = NaN; }
  kohta('100 kuvaa, hahmot kävelevät: ei yhtään koko listan kopiota, kuten valot pois', h.laskut.kokokopioita === 0, h.laskut.kokokopioita);
  kohta('100 kuvaa: läpi käydään vain hahmot ja nuoli, näytöllä ei vanhoja värejä', lapi === 300, lapi / 100 + ' oliota kuvaa kohti');
  h.pois();
}
{   // huoneesta lähtö: skripti purkaa itsensä seuraavassa kuvassa
  const h = huone(); h.kuva(); h.kuva(); h.e.activeRoomId = 354; h.kuva();
  kohta('huoneesta lähtö palauttaa värit, update- ja isAtRest-funktiot', [...h.kalusteet, h.nuoli, h.hahmo, h.mobi].every(o => { const x = o.visualization; return !Object.prototype.hasOwnProperty.call(x, 'update') && !Object.prototype.hasOwnProperty.call(x, 'isAtRest') && x.sprites[0].color === (x.vari === undefined ? 0xFFFFFF : x.vari); }));
}
{   // vanha client tai huonekuvan sivu: visualisoinnilla ei ole isAtRest-funktiota, eikä skripti lisää sellaista
  const oma = Kaluste.prototype.isAtRest; delete Kaluste.prototype.isAtRest;
  try { const g = huone(); g.kuva(false); g.kuva(false); kohta('ilman clientin isAtRest-funktiota sellaista ei lisätä, valot toimivat', g.kalusteet.every(o => o.visualization.isAtRest === undefined) && vari(g.kalusteet[35]) !== 0x80C040); g.pois(); } finally { Kaluste.prototype.isAtRest = oma; }
}
console.log(vikoja ? vikoja + ' kohtaa ei mene läpi' : 'kaikki läpi'); process.exitCode = vikoja ? 1 : 0;
