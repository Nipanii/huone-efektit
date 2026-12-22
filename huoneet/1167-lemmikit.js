// Huone 1167: lemmikkien puhe piiloon vain tässä näkymässä (kp 22.12.2026 03:55 "let's mute pets with a custom script" · "so no need for manual command").
// Saapuva puheviesti, jonka puhuja on lemmikki (userType 2), ei koskaan päädy pelille: ei puhekuplaa eikä suun liikettä. Ei paketteja, ei komentoja.
// Sama kaappaus kuin moottori.js:n :pussi-vastaanotossa (SocketConnection.handleMessages -kääre).
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== 1167) return () => {};

const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const yhteys = () => {
  const nahty = new Set(); let c = null;
  const etsi = (o, d) => { if (!o || c || d > 4 || typeof o !== 'object' || nahty.has(o)) return; nahty.add(o);
    if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
    for (const k of Object.getOwnPropertyNames(o)) { const x = Object.getOwnPropertyDescriptor(o, k); if (x && !x.get && x.value && typeof x.value === 'object') etsi(x.value, d + 1); } };
  etsi(dv(e, '_roomSessionManager'), 0); return c;
};
const lemmikki = indeksi => {
  const sm = dv(e, '_roomSessionManager'), s = sm && sm.getSession && sm.getSession(huone), ud = s && s.userDataManager;
  const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(indeksi);
  return !!u && Number(u.type) === 2;
};

let paalla = true, koukussa = null, alkup = null, oma = null;
const tila = window.mc1167pets = { muted: 0 };
const kytke = () => {   // yhteysolio voi vaihtua (katko) -> kääritään uusi, kuten moottori.js vastaanottoKytke
  const c = yhteys(); if (!c || typeof c.handleMessages !== 'function' || c === koukussa) return;
  if (koukussa && koukussa.handleMessages === oma) koukussa.handleMessages = alkup;
  const a = c.handleMessages;
  const o = function (...viestit) {
    if (paalla) try {
      viestit = viestit.filter(v => { const p = v && v.parser; if (p && typeof p.message === 'string' && typeof p.roomIndex === 'number' && lemmikki(p.roomIndex)) { tila.muted++; return false; } return true; });
      if (!viestit.length) return;
    } catch (x) {}
    return a.apply(this, viestit);
  };
  c.handleMessages = o; koukussa = c; alkup = a; oma = o;
};
kytke();
const ajastin = setInterval(kytke, 1000);   // yhteys ei välttämättä ole valmis ladattaessa

return () => {
  paalla = false; clearInterval(ajastin);   // jos joku muu kääriytyi päälle, oma kerros jää läpinäkyväksi
  if (koukussa && koukussa.handleMessages === oma) koukussa.handleMessages = alkup;
  if (window.mc1167pets === tila) delete window.mc1167pets;
};
