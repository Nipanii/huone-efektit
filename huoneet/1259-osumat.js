// Huone 1259 ajopeli: auton osumat kävelijöihin (paikallinen lento + makaaminen, sama mekanismi kuin huoneet/656.js).
//   Ei riippuvuuksia, ei omaa requestAnimationFrame-silmukkaa eikä palvelinyhteyttä.
//   Peli kutsuu paivita(performance.now()) joka kuvassa ja pura() lopetuksessa.
(function (juuri, tehdas) {
  if (typeof module === 'object' && module.exports) module.exports = tehdas();
  juuri.A1259Osumat = tehdas();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const LEPO = 4000;          // ms: makaamisaika laskeutumisen jälkeen (huoneet/656.js:15)
  const NOPEUS_RAJA = 0.5;    // ruutua/s: pysähtyneen auton raja (huoneet/1259-ajopeli.js:948)
  const NOPEUS_RAJA_2 = NOPEUS_RAJA * NOPEUS_RAJA;
  const HAHMO_PUOLI = 0.35;   // ruutua: hahmon törmäyslaatikon puolikas (vrt. 1259-ajopeli.js:771)
  const SIVU_HAJAUTUS = 1.6;  // rad: satunnainen kulmapoikkeama auton kulkusuunnasta (huoneet/656.js:87)
  const PAIKKA_RAJA = 0.01;   // ruutua: pienempi ero tulkitaan paikallaan seisomiseksi
  const ALKU_HAAMU_ID = -1259001;

  function luoOsumat({ e, HUONE, Ajo, tila }) {
    let purettu = false;
    let haamuId = ALKU_HAAMU_ID;
    let V = null;
    const kaatuneet = new Map(); // oid -> { g, x, y, z, oikeaX, oikeaY, talteen, koskee, lento, maassa, loppuu }
    const hahmoMuoto = { x: 0, y: 0, d: 0, pit: HAHMO_PUOLI, lev: HAHMO_PUOLI };

    const luoV = (x, y, z) => {
      if (!V) {
        const objs = e && e.getRoomObjects(HUONE, 100);
        const l = objs && objs[0] && objs[0].getLocation && objs[0].getLocation();
        if (l && l.constructor && l.constructor !== Object) V = l.constructor;
      }
      return V ? new V(x, y, z) : { x, y, z };
    };

    const piilota = (o, talteen) => {
      const sp = (o && o.visualization && o.visualization.sprites) || [];
      for (const s of sp) {
        if (!talteen.has(s)) talteen.set(s, s.alpha);
        if (s.alpha !== 0) {
          s.alpha = 0;
          if (s.increaseUpdateCounter) s.increaseUpdateCounter();
        }
      }
    };

    const palauta = talteen => {
      for (const [s, a] of talteen) {
        s.alpha = a > 0 ? a : 255;
        if (s.increaseUpdateCounter) s.increaseUpdateCounter();
      }
      talteen.clear();
    };

    const esto = zA => {
      try {
        const m = e.getFurnitureStackingHeightMap(HUONE);
        return (px, py) => {
          const tx = Math.round(px), ty = Math.round(py);
          if (!m || !m.validPosition(tx, ty)) return true;
          return m.getTileHeight(tx, ty) - zA > 2;
        };
      } catch (x) {
        return () => false;
      }
    };

    const poistaKaatunut = (oid, k) => {
      try { e.removeRoomObjectUser(HUONE, k.g); } catch (x) {}
      palauta(k.talteen);
      kaatuneet.delete(oid);
    };

    const autoOsuu = (auto, x, y) => {
      if (auto.h > 0) return false;
      hahmoMuoto.x = x;
      hahmoMuoto.y = y;
      return !!Ajo.limitys(auto, hahmoMuoto);
    };

    const lennata = (o, auto, nyt) => {
      const oid = o.id;
      let k = kaatuneet.get(oid);
      const fig = o.model && o.model.getValue('figure');
      if (!fig) return;
      const alkuL = o.getLocation();
      if (!alkuL) return;
      const L = k ? { x: k.x, y: k.y, z: k.z } : alkuL;

      if (!k) {
        const g = haamuId--;
        if (!e.addRoomObjectUser(HUONE, g, luoV(L.x, L.y, L.z), luoV(90, 0, 0), 90, 1, fig)) return;
        k = {
          g,
          x: L.x,
          y: L.y,
          z: L.z,
          oikeaX: alkuL.x,
          oikeaY: alkuL.y,
          talteen: new Map(),
          koskee: new Set(),
          lento: null,
          maassa: 0,
          loppuu: 0,
        };
        kaatuneet.set(oid, k);
      }

      const matka = 1 + Math.random() * 2;       // 1-3 ruutua
      const h = 1.5 + Math.random() * 2.5;       // huoneet/656.js:86
      const ms = 650 + Math.random() * 500;      // huoneet/656.js:86
      const kulma = Math.atan2(auto.vy, auto.vx) + (Math.random() - 0.5) * SIVU_HAJAUTUS;
      const x0 = k.x, y0 = k.y, z0 = k.z;
      const osuu = esto(z0);
      let lento = matka;
      for (let d = 0.1; d <= matka; d += 0.1) {
        if (osuu(x0 + Math.cos(kulma) * d, y0 + Math.sin(kulma) * d)) {
          lento = Math.max(0, d - 0.6);
          break;
        }
      }
      const dx = Math.cos(kulma) * lento;
      const dy = Math.sin(kulma) * lento;
      const kierr = (0.4 + Math.random() * 0.8) * (Math.random() < 0.5 ? -1 : 1);
      const lepoSuunta = (dx - dy) < 0 ? 0 : 90;

      k.lento = { alku: nyt, ms, x0, y0, z0, dx, dy, h, kierr, lepoSuunta };
      k.maassa = 0;
      k.loppuu = 0;
      k.koskee.add(auto.avain);
      piilota(o, k.talteen);
    };

    const paivitaKaatuneet = (nyt, autot) => {
      for (const [oid, k] of kaatuneet) {
        const o = e.getRoomObject(HUONE, oid, 100);
        if (!o) {
          poistaKaatunut(oid, k);
          continue;
        }
        const l = o.getLocation();
        if (!l || Math.abs(l.x - k.oikeaX) > PAIKKA_RAJA || Math.abs(l.y - k.oikeaY) > PAIKKA_RAJA) {
          poistaKaatunut(oid, k);
          continue;
        }

        piilota(o, k.talteen);

        // Poistetaan kosketuksesta autot, jotka ovat irtautuneet tai hypänneet.
        if (k.koskee.size) {
          for (const avain of k.koskee) {
            let loytyi = false;
            if (autot) {
              for (let i = 0; i < autot.length; i++) {
                const a = autot[i];
                if (a.avain === avain) {
                  loytyi = autoOsuu(a, k.x, k.y);
                  break;
                }
              }
            }
            if (!loytyi) k.koskee.delete(avain);
          }
        }

        const f = k.lento;
        if (f && !k.maassa) {
          const t = Math.min(1, (nyt - f.alku) / f.ms);
          const suunta = (((Math.round(t * 8 * f.kierr) % 8) + 8) % 8) * 45;
          k.x = f.x0 + t * f.dx;
          k.y = f.y0 + t * f.dy;
          k.z = f.z0 + 4 * f.h * t * (1 - t);
          e.updateRoomObjectUserLocation(HUONE, k.g, luoV(k.x, k.y, k.z), null, false, 0, luoV(suunta, 0, 0), suunta, true, false, 16);
          if (t >= 1) {
            k.z = f.z0;
            k.maassa = nyt;
            k.loppuu = nyt + LEPO;
            e.updateRoomObjectUserLocation(HUONE, k.g, luoV(k.x, k.y, k.z), null, false, 0, luoV(f.lepoSuunta, 0, 0), f.lepoSuunta, true, false, 30);
          }
        }

        const ho = e.getRoomObject(HUONE, k.g, 100);
        if (k.maassa && ho && ho.model && ho.model.getValue('figure_posture') !== 'lay') {
          e.updateRoomObjectUserPosture(HUONE, k.g, 'lay', '');
        }
        if (k.maassa && nyt >= k.loppuu) {
          poistaKaatunut(oid, k);
        }
      }
    };

    const api = {
      paivita(nyt) {
        if (purettu || !e) return;
        const autot = tila();
        let liikkuu = false;
        if (autot) {
          for (let i = 0; i < autot.length; i++) {
            const a = autot[i];
            if (!(a.h > 0) && a.vx * a.vx + a.vy * a.vy > NOPEUS_RAJA_2) {
              liikkuu = true;
              break;
            }
          }
        }
        if (!liikkuu && kaatuneet.size === 0) return;

        if (kaatuneet.size > 0) paivitaKaatuneet(nyt, autot);

        if (liikkuu) {
          const hahmot = e.getRoomObjects(HUONE, 100);
          if (!hahmot || !hahmot.length) return;
          for (let i = 0; i < autot.length; i++) {
            const a = autot[i];
            if (a.h > 0 || a.vx * a.vx + a.vy * a.vy <= NOPEUS_RAJA_2) continue;
            for (let j = 0; j < hahmot.length; j++) {
              const o = hahmot[j];
              if (!o || o.id < 0 || !o.model || !o.model.getValue('figure')) continue;
              if (o.model.getValue('figure_posture') === 'sit') continue;
              const k = kaatuneet.get(o.id);
              if (k) {
                if (k.lento && !k.maassa) continue;
                if (k.koskee.has(a.avain)) continue;
              }
              const pos = k || o.getLocation();
              if (!pos) continue;
              if (!autoOsuu(a, pos.x, pos.y)) continue;
              lennata(o, a, nyt);
            }
          }
        }
      },

      pura() {
        if (purettu) return;
        purettu = true;
        for (const [oid, k] of kaatuneet) {
          poistaKaatunut(oid, k);
        }
        kaatuneet.clear();
      },

      kaatunut: oid => kaatuneet.has(oid),

      get kaatuneita() {
        return kaatuneet.size;
      },
    };

    return api;
  }

  return { luoOsumat };
});
