// 3D-nappi huoneen jokaiselle kävijälle (kp 23.12.2026 12:54). Yleinen huoneskripti: uusi huone = lisää polku "huoneet/3d-nappi.js" sen
//   skriptit-listaan huoneet.json:iin. Ei huoneeseen 1167 (pelillä on oma nappi).
// Nappi ja näkymä ovat samat kuin tiedostossa kayttajat/kp/3d-nappi.user.js: se ajetaan tässä vain tälle huoneelle (vainHuone). Jos kävijällä
//   on oma nappi, tämä väistää. Moottori kutsuu palautettua funktiota, kun huoneesta lähdetään: nappi ja näkymä pois.
'use strict';
const SKRIPTI = 'kayttajat/kp/3d-nappi.user.js', POHJA = 'https://nipanii.github.io/huone-efektit/', HUONE = kupla.roomId();
const YRITYS_MS = 30000;   // sama tahti kuin moottorin oma haku (moottori.js _tiki)
let pois = false, oma = null, ajastin = 0;
const hae = async () => {
  const hs = window.huoneskriptit; if (hs && hs.hae) return hs.hae(SKRIPTI);   // moottorin muistista, kun tiiviste täsmää
  const v = await fetch(POHJA + SKRIPTI, { cache: 'no-cache' }); if (!v.ok) throw new Error('HTTP ' + v.status + ' ' + SKRIPTI); return v.text();
};
const kaynnista = () => hae().then(koodi => {
  if (pois) return;
  new Function('vainHuone', koodi)(HUONE); oma = window.kupla3dHuone;
}).catch(x => { console.warn('3D-nappi ei käynnistynyt, uusi yritys', x); if (!pois) ajastin = setTimeout(kaynnista, YRITYS_MS); });
kaynnista();
return () => { pois = true; clearTimeout(ajastin); if (oma) oma.pois(); oma = null; };
