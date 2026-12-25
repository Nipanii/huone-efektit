// Huone 1161 (Robon Catwalk): arviopaneeli, yleisö antaa lavalla olevalle asulle 1-5 (Res 22.12. 11:14 "saisko gui missä
// klikkaa 1234 tai 5" · "deadlock feedback survey tyylillä" · "tai painaa ite 1-5" · "näppiksestä"; kp "hyvä idea").
// Näppäimet 1-5 = arvosana. Ne äänestävät vain, kun paneeli näkyy eikä mikään tekstikenttä ole
// fokuksessa. Poikkeus: hotellin chattikenttä on lähes aina fokuksessa (Res 22.12. 12:15 "miksei toi arviointi nappaa 012345 inputteja"),
// joten TYHJÄSTÄ chattikentästä numero äänestää. Muuten numero kirjoittuu chattiin. Uusi numero vaihtaa arvosanan
// niin kauan kuin asu on lavalla (kp 25.12.2026 07:37 "nyt se rekisteröi vaa ekan numeron"); oman arvosanan numero menee chattiin.
// Hyväksytty ääni nostaa pelaajan hahmolle arvosanakyltin, ellei valintaruutu ole pois.
// "Oma asu": pelaaja lähettää nykyisen asunsa lavalle ja voi poistaa omansa (kp 22.12. 14:59). Paneeli lähettää oman figuren, sukupuolen ja
// nimen, joten erillistä näytöskonetta ei tarvita; jos sellainen on yhteydessä, palvelin välittää pyynnön sille.
// "Kopioi asu": näkyvän tai top-listalta valitun asun voi pukea omalle hahmolle ja oman palauttaa (kp 22.12. 15:14). Pukemisen tekee
// huoneet/1161-puku.js (window.puku1161); ilman sitä napit eivät näy.
// "Ihminen | Robo": katsoja valitsee kumman version asusta näkee, paneelissa ja omalla ruudullaan lavalla (kp 22.12. 15:14).
// Seuraava asu tulee lavalle, kun edellinen poistuu (kp 23.12. 12:02), joten lavalla voi hetken olla kaksi. Paneeli arvioi yhtä: poistuvaa
// siihen asti kun se on verhon takana, tai uutta heti, jos poistuva on jo arvioitu. Mallia painamalla sen voi valita itse; nuoli mallin
// yllä näyttää silloin, kumpaa arvioidaan.
// Top-listalla on kaikki asut: rivin avaamalla voi antaa tai vaihtaa arvosanan ja kommentoida, ja järjestyksen voi valita (kp 25.12.2026 "jos vois
// kommentoida/äänestää myös sen kautta" · "filtteröidä kans äänien mukaa"). Muuttunut asu on uusi arvioitava (palvelin: asun figuurin tiiviste).
// "Ehdota asua": vapaa tekstikenttä Oma asu -osiossa (kp 25.12.2026 04:58). Näkyy vain, kun palvelin kertoo tuen (virran kenttä ehdotus).
// Palvelin: re-lab vps/kupla-arvio.js. Sinne lähtee vain oma käyttäjä-id, arvosana, vapaaehtoinen kommentti, asuehdotus ja oman asun pyyntö
// (lähetä, poista, listaa). Hotellin palvelimelle lähtee vain arvosanakyltti.
// Toimii moottorissa (new Function('kupla', koodi)(api)): palauttaa siivousfunktion. Konsolissa: arvio1161.pois()

const HUONE = 1161;
// Sama palvelin kahdella nimellä: jotkut DNS-estolistat estävät ||sslip.io^ (yksi pelaaja 22.12. 12:29), silloin kokeillaan toista.
const OSOITTEET = ['https://49-12-45-218.sslip.io/arvio/1161', 'https://static.218.45.12.49.clients.your-server.de/arvio/1161'];
const TEKSTI_MAX = 100;            // kommentin pituus = hotellin chattikentän raja: DarkUI/public/ui-config.json:339 "chat.input.maxlength"
const MALLI = 'Klankku';          // näytöksen mannekiini, jonka hahmo näytetään paneelissa
const ASKEL_MS = 1000;            // ulkoasu: hahmo pyörii hitaasti, yksi kahdeksasta suunnasta kerrallaan (Res 22.12. 12:27)
const CHAT = 'darkui-chat-input';   // hotellin chattikentän id (client DarkUI ChatInputView.tsx:928, sama työpöydällä ja puhelimella)
const ESTETTY = 'Et voi äänestää tässä huoneessa.';   // palvelin: 403 {virhe:'estetty'}
const UUSINTA_MS = 3000;          // Chromen EventSourcen oma oletusväli; tarvitaan vain kun selain luovuttaa (ei-200-vastaus, esim. palvelin alhaalla)
const VALI = 8;                   // ulkoasu: paneelin rako reunoihin ja alapalkkiin, px
const KOKO = 0.8;                 // ulkoasu: paneelin koko, yksi luku muuttaa leveyden, fontit ja välit (Res 22.12. 12:06 "sais olla vähän pienempi")
const LEVEYS = 360;               // ulkoasu: paneelin leveys koossa 1, px

if (window.arvio1161) window.arvio1161.pois();   // uudelleenlataus korvaa vanhan
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('arvio1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }
const omaId = e._sessionDataManager && e._sessionDataManager.userId;

// Pienennys säilyy sivun latauksen asti ikkunassa: skriptin päivitys ei avaa pelaajan pienentämää paneelia.
let paalla = true, suljettu = window.arvio1161Pieni === true, listaAuki = false, data = null, tulokset = [], virta = null, uusinta = 0, raf = 0, haku = 0, syoty = null, annettu = null;   // annettu = viimeksi näppäimellä annettu { nimi, arvo }
let valinta = null, lavaTila = '';   // arvioitavan asun tunnus; lavalla olevat, kun näkymä viimeksi laskettiin
const arvioidut = new Set();   // lavalla olevien nimet, joille ääni on juuri annettu (ennen palvelimen vastausta)
let kylttiPaalla = true;
let figure = '', sukupuoli = 'M', mallinIndeksi = null, suunta = 2, askelAika = 0, kaannos = false;
let osoite = 0, toimi = false, yhteysvirhe = false;   // toimi = virrasta on tullut viesti; sen jälkeen osoite ei enää vaihdu
// kohde = asu, jonka kommenttikenttä on auki. Lukittuu heti äänestä (ja kun kenttään mennään), ettei asun vaihto vie kenttää alta.
// Vapautuu, kun kommentti on lähetetty, seuraava asu on arvioitu tai asu on verhon takana (ei, jos kirjoittaminen on alkanut) tai kenttä on suljettu.
let kohde = null, jonossa = null, kiinni = null;   // jonossa = kirjoittamisen aikana arvioitu asu · kiinni = asu, jonka kenttä suljettiin
const luonnokset = new Map();       // asu -> kesken oleva teksti; kirjoitettua ei hävitetä
const kommentoidut = new Map();     // omat lähetetyt kommentit tällä käynnillä (palvelin ei palauta niitä)
let avattu = null, jarjestys = null, hakuTeksti = '';   // top-listan auki oleva rivi ja sen aikana lukittu järjestys; haku = suodatus
let omaAuki = false, omat = null, omaMax = null, omaViesti = '', omaKysely = null;   // oma asu -osio; omaKysely = kesken oleva pyyntö
let pukuNro = 0, pukuViesti = '', kopioitu = null;   // viimeisin kopiointi/palautus ja sen asu
const VERSIO_AVAIN = 'arvio1161.versio';
const KYLTTI_AVAIN = 'arvio1161.kyltti';   // '0' = arvosanaa ei näytetä kyltillä
const LAJI_AVAIN = 'arvio1161.lajittelu';   // Top-listan järjestys: 'arvosana' (oletus) tai 'maara' (äänten määrä)
const POISTO_AVAIN = 'arvio1161.poisto.' + omaId;   // { nro: poistotunnus } omille lähetetyille asuille
let raaka = null, omaSuljettu = false;   // raaka = palvelimen viimeisin viesti; data = sama valitun asun kannalta (nakyma)
let versio = null, aito = '', lavalla = null;   // valittu versio (muistissa selaimessa), mannekiinin oikea figure, puvulle annettu lavahahmo
try { const v = localStorage.getItem(VERSIO_AVAIN); if (v === 'ihminen' || v === 'robo') versio = v; } catch (x) {}
try { kylttiPaalla = localStorage.getItem(KYLTTI_AVAIN) !== '0'; } catch (x) {}
let lajittelu = 'arvosana';
try { if (localStorage.getItem(LAJI_AVAIN) === 'maara') lajittelu = 'maara'; } catch (x) {}
let ohjeAuki = false;   // "?"-osio (kp 22.12. 16:13 "info nappi mis kerrotaan säännöt ja toiminnallisuus")
let asuTieto = null;   // top-listalta valittu asu: { nimi, haettu, figure, sp, url, valmis }

const tyyli = document.createElement('style');
tyyli.textContent = `
#arvio1161{--a-koko:${KOKO};position:fixed;left:calc(8px*var(--a-koko));bottom:calc(80px*var(--a-koko));z-index:30;box-sizing:border-box;width:calc(360px*var(--a-koko));display:flex;flex-direction:column;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#4d8a6c transparent;padding:calc(8px*var(--a-koko)) calc(10px*var(--a-koko)) calc(9px*var(--a-koko));pointer-events:auto;
  background:linear-gradient(115deg,rgba(33,66,62,.97),rgba(30,48,60,.97));color:#e9e0cc;border:1px solid #35594d;border-radius:calc(5px*var(--a-koko));
  box-shadow:0 calc(6px*var(--a-koko)) calc(20px*var(--a-koko)) rgba(0,0,0,.55);font:calc(13px*var(--a-koko))/1.3 Ubuntu,system-ui,sans-serif;user-select:none;touch-action:manipulation}
#arvio1161 [hidden]{display:none!important}
#arvio1161>*{flex-shrink:0}
#arvio1161>[data-o="lista"]{display:flex;flex-direction:column;flex-shrink:1;min-height:calc(100px*var(--a-koko))}
#arvio1161 button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
#arvio1161 .a-ylä{display:flex;align-items:center;gap:calc(8px*var(--a-koko));font-size:calc(11px*var(--a-koko));font-weight:700;letter-spacing:.6px;color:#5fae82}
#arvio1161 .a-ylä b{flex:1}
#arvio1161 .a-x{font-size:calc(17px*var(--a-koko));line-height:1;width:calc(22px*var(--a-koko));height:calc(22px*var(--a-koko));color:#8fc9a8}
#arvio1161 .a-x[aria-pressed="true"]{background:rgba(99,189,140,.3);border-radius:calc(4px*var(--a-koko))}
#arvio1161 .a-ohjeet{margin:calc(4px*var(--a-koko)) 0 0;padding:0;list-style:none;font-size:calc(12px*var(--a-koko))}
#arvio1161 .a-ohjeet li{margin-top:calc(4px*var(--a-koko))}
#arvio1161 .a-ohjeet b{color:#a5f0c6}
#arvio1161 kbd{display:inline-block;min-width:calc(16px*var(--a-koko));text-align:center;border:1px solid #63bd8c;border-radius:calc(3px*var(--a-koko));font:700 calc(11px*var(--a-koko))/calc(16px*var(--a-koko)) Ubuntu,system-ui,sans-serif;color:#a5f0c6}
#arvio1161 .a-kysymys{display:flex;align-items:center;gap:calc(8px*var(--a-koko));margin-top:calc(2px*var(--a-koko))}
#arvio1161 .a-kysymys b{flex:1;font-size:calc(15px*var(--a-koko));color:#6ff0a6}
#arvio1161 .a-näppäin{display:inline-block;box-sizing:border-box;min-width:calc(24px*var(--a-koko));height:calc(26px*var(--a-koko));line-height:calc(22px*var(--a-koko));text-align:center;border:calc(2px*var(--a-koko)) solid #63bd8c;border-radius:calc(5px*var(--a-koko));color:#a5f0c6;font-weight:700}
#arvio1161 .a-asu{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:calc(8px*var(--a-koko));align-items:center;margin-top:calc(6px*var(--a-koko));min-height:calc(126px*var(--a-koko))}
#arvio1161 .a-hahmo{grid-column:1;grid-row:1/span 4;align-self:stretch;position:relative;width:calc(60px*var(--a-koko))}
#arvio1161 .a-hahmo img{position:absolute;left:50%;bottom:0;transform:translateX(-50%);width:calc(90px*var(--a-koko));max-width:none;height:auto;pointer-events:none}   /* pelin kuva on 90x130, jossa leveät tyhjät reunat */
#arvio1161 .a-oikea{display:contents}
#arvio1161 .a-nimi,#arvio1161 .a-asteikko,#arvio1161 .a-kyltti,#arvio1161 .a-rivi{grid-column:2}
#arvio1161 .a-poista{grid-column:2;justify-self:start;margin-top:calc(5px*var(--a-koko))}
#arvio1161 .a-poista[hidden]{display:none}
#arvio1161 .a-kyltti{display:flex;align-items:center;gap:calc(6px*var(--a-koko));margin-top:calc(5px*var(--a-koko));font-size:calc(12px*var(--a-koko));color:#9db8ad;cursor:pointer}
#arvio1161 .a-kyltti input{flex:none;margin:0;accent-color:#8ff5bd}
#arvio1161 .a-nimi{font-size:calc(21px*var(--a-koko));line-height:1.2;overflow-wrap:anywhere}
#arvio1161 .a-asteikko{display:flex;align-items:center;gap:calc(6px*var(--a-koko));margin-top:calc(6px*var(--a-koko));font-size:calc(10px*var(--a-koko));font-weight:700;color:#5fae82}
#arvio1161 .a-arvo{width:calc(30px*var(--a-koko));height:calc(32px*var(--a-koko));line-height:calc(28px*var(--a-koko));font-size:calc(15px*var(--a-koko))}
#arvio1161 .a-arvo:hover{background:rgba(99,189,140,.25)}
#arvio1161 .a-arvo[aria-pressed="true"]{background:#8ff5bd;border-color:#8ff5bd;color:#10281f}
#arvio1161 .a-rivi{margin-top:calc(6px*var(--a-koko));min-height:1.3em;color:#a5f0c6}
#arvio1161 .a-ala{display:flex;align-items:center;gap:calc(8px*var(--a-koko));margin-top:calc(6px*var(--a-koko));font-size:calc(12px*var(--a-koko));color:#9db8ad}
#arvio1161 .a-ala span{flex:1;min-width:0}
#arvio1161 .a-nappi{padding:calc(3px*var(--a-koko)) calc(9px*var(--a-koko));border:1px solid #4d8a6c;border-radius:calc(4px*var(--a-koko));color:#a5f0c6;font-size:calc(12px*var(--a-koko))}
#arvio1161 .a-virhe p{margin:calc(6px*var(--a-koko)) 0;color:#ffcb78;overflow-wrap:anywhere}
#arvio1161 .a-virhe div{display:flex;gap:calc(8px*var(--a-koko));flex-wrap:wrap}
#arvio1161 .a-palaute{margin-top:calc(6px*var(--a-koko))}
#arvio1161 .a-kenelle{display:flex;align-items:center;gap:calc(8px*var(--a-koko));font-size:calc(11px*var(--a-koko));color:#ffcb78}
#arvio1161 .a-kenelle span{flex:1;min-width:0;overflow-wrap:anywhere}
#arvio1161 .a-rivi2{display:flex;gap:calc(6px*var(--a-koko))}
#arvio1161 input{flex:1;min-width:0;box-sizing:border-box;font:inherit;color:#e9e0cc;background:rgba(0,0,0,.28);border:1px solid #4d8a6c;border-radius:calc(4px*var(--a-koko));padding:calc(3px*var(--a-koko)) calc(6px*var(--a-koko));user-select:text}
#arvio1161 .a-kiitos{margin-top:calc(4px*var(--a-koko));color:#a5f0c6}
#arvio1161 .a-huomio{margin-top:calc(5px*var(--a-koko));font-size:calc(12px*var(--a-koko));color:#ffcb78}
#arvio1161 .a-otsikko{margin-top:calc(8px*var(--a-koko));font-weight:700;color:#6ff0a6}
#arvio1161 ol{margin:calc(4px*var(--a-koko)) 0 0;padding:0;list-style:none;max-height:calc(220px*var(--a-koko));min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#4d8a6c transparent}
#arvio1161 li{border-left:3px solid transparent}
#arvio1161 ol>li{content-visibility:auto;contain-intrinsic-size:auto calc(22px*var(--a-koko))}   /* satoja rivejä: näkymättömiä ei aseteta eikä piirretä */
#arvio1161 .a-lajittelu{display:flex;align-items:center;gap:calc(6px*var(--a-koko));margin-top:calc(4px*var(--a-koko));font-size:calc(11px*var(--a-koko));color:#9db8ad}
#arvio1161 .a-lajittelu .a-nappi[aria-pressed="true"]{background:#8ff5bd;border-color:#8ff5bd;color:#10281f}
#arvio1161 .a-haku{align-items:center;margin-top:calc(4px*var(--a-koko))}
#arvio1161 .a-tyhja{padding:calc(6px*var(--a-koko)) 0;font-size:calc(12px*var(--a-koko));color:#9db8ad}
#arvio1161 .a-muuttunut{padding-left:calc(32px*var(--a-koko));font-size:calc(11px*var(--a-koko));color:#ffcb78}
#arvio1161 .a-tulos{display:flex;align-items:center;gap:calc(8px*var(--a-koko));width:100%;height:calc(22px*var(--a-koko));text-align:left;white-space:nowrap}
#arvio1161 .a-tulos:hover{background:rgba(99,189,140,.18)}
#arvio1161 .a-tulos i{width:calc(24px*var(--a-koko));text-align:right;font-style:normal;color:#5fae82}
#arvio1161 .a-tulos span{flex:1;overflow:hidden;text-overflow:ellipsis}
#arvio1161 .a-tulos small{min-width:calc(48px*var(--a-koko));font-size:calc(11px*var(--a-koko));color:#9db8ad}
#arvio1161 .a-kulta{border-left-color:#ffd24a}
#arvio1161 .a-kulta i,#arvio1161 .a-kulta span,#arvio1161 .a-kulta b{color:#ffd24a;font-weight:700}
#arvio1161 .a-hopea{border-left-color:#cfd8e6}
#arvio1161 .a-hopea i,#arvio1161 .a-hopea span,#arvio1161 .a-hopea b{color:#cfd8e6;font-weight:700}
#arvio1161 .a-pronssi{border-left-color:#d9955a}
#arvio1161 .a-pronssi i,#arvio1161 .a-pronssi span,#arvio1161 .a-pronssi b{color:#d9955a;font-weight:700}
#arvio1161 .a-tulos em{font-style:normal;font-size:calc(12px*var(--a-koko))}
#arvio1161 .a-ryhma{margin-top:calc(6px*var(--a-koko));font-size:calc(11px*var(--a-koko));font-weight:700;color:#5fae82}
#arvio1161 .a-omat{margin:calc(4px*var(--a-koko)) 0 0;padding:0;list-style:none}
#arvio1161 .a-omat li{display:flex;align-items:center;gap:calc(8px*var(--a-koko));margin-top:calc(4px*var(--a-koko))}
#arvio1161 .a-omat span{flex:1;min-width:0;overflow-wrap:anywhere}
#arvio1161 .a-laheta-oma{display:block;width:100%;margin-top:calc(6px*var(--a-koko));padding:calc(5px*var(--a-koko)) calc(9px*var(--a-koko));background:rgba(99,189,140,.22);font-weight:700}
#arvio1161 .a-ehdotus{margin-top:calc(8px*var(--a-koko))}
#arvio1161 .a-oma-viesti{margin-top:calc(5px*var(--a-koko));font-size:calc(12px*var(--a-koko));color:#ffcb78}
#arvio1161 button:disabled{opacity:.5;cursor:default}
#arvio1161 .a-versiot{display:inline-flex}
#arvio1161 .a-versiot .a-nappi[aria-pressed="true"]{background:#8ff5bd;border-color:#8ff5bd;color:#10281f}
#arvio1161 .a-versiot .a-nappi:first-child{border-radius:calc(4px*var(--a-koko)) 0 0 calc(4px*var(--a-koko))}
#arvio1161 .a-versiot .a-nappi:last-child{border-radius:0 calc(4px*var(--a-koko)) calc(4px*var(--a-koko)) 0;border-left:0}
#arvio1161 .a-puku{display:flex;flex-wrap:wrap;align-items:center;gap:calc(6px*var(--a-koko));margin-top:calc(6px*var(--a-koko))}
#arvio1161 .a-puku-viesti{margin-top:calc(4px*var(--a-koko));font-size:calc(12px*var(--a-koko));color:#a5f0c6}
#arvio1161 .a-rivi-asu{display:flex;align-items:center;justify-content:center;gap:calc(12px*var(--a-koko));font-size:calc(12px*var(--a-koko));color:#9db8ad}
#arvio1161 .a-rivi-asu img{width:calc(90px*var(--a-koko));height:auto;margin:calc(-12px*var(--a-koko)) calc(-16px*var(--a-koko)) 0;pointer-events:none}   /* pelin kuvassa on leveät tyhjät reunat */
#arvio1161 .a-muokkaa{display:flex;justify-content:center;gap:calc(6px*var(--a-koko));padding:calc(4px*var(--a-koko)) 0}
#arvio1161-nuoli{position:fixed;left:0;top:0;z-index:2;pointer-events:none;width:0;height:0;border:8px solid transparent;border-top:11px solid #ffd24a;border-bottom:0;filter:drop-shadow(0 1px 1px #000)}   /* huoneen valojen (z 1) päällä, puhekuplien (z 20) alla */
/* Ruksi pienentää paneelin napiksi, josta sen saa takaisin (kp 22.12. 14:48 "ei oo tapaa saada sitä ikkunaa takas et voi äänestää"). */
#arvio1161.a-pieni{padding:0}
#arvio1161.a-pieni>:not(.a-auki),#arvio1161:not(.a-pieni)>.a-auki{display:none!important}
#arvio1161 .a-auki{padding:calc(8px*var(--a-koko)) calc(14px*var(--a-koko));font-size:calc(15px*var(--a-koko));font-weight:700;color:#6ff0a6}
#arvio1161 .a-auki:hover{background:rgba(99,189,140,.25)}
/* Kosketusnäytöllä numeronapit pysyvät täysikokoisina (sormi), ja asteikko saa koko paneelin leveyden. */
@media (pointer:coarse){
#arvio1161 .a-näppäin{min-width:24px;height:26px;line-height:22px;font-size:13px}
#arvio1161 .a-arvo{width:30px;height:32px;line-height:28px;font-size:15px}
#arvio1161 .a-näppäinohje{display:none}   /* puhelimella ei ole näppäimistöä */
#arvio1161 .a-asteikko{flex-wrap:wrap;width:calc(150px + 24px*var(--a-koko))}   /* viisi nappia ja niiden välit; selitteet omalle rivilleen */
#arvio1161 .a-selite{order:1;flex:1 1 40%}
#arvio1161 .a-selite:last-child{text-align:right}
#arvio1161 .a-tulos{height:32px}
#arvio1161 ol>li{contain-intrinsic-size:auto 32px}
#arvio1161 .a-lajittelu .a-nappi{min-height:32px}
#arvio1161 .a-kyltti{min-height:32px}
#arvio1161 .a-auki{padding:9px 16px;font-size:15px}
#arvio1161 .a-omat .a-nappi,#arvio1161 .a-ehdotus .a-nappi,#arvio1161 .a-laheta-oma,#arvio1161 .a-puku .a-nappi,#arvio1161 .a-rivi-asu .a-nappi,#arvio1161 .a-versiot .a-nappi{min-height:32px}
#arvio1161 input{font-size:16px}   /* pienempi fontti zoomaa sivun iOS:ssä kenttään mentäessä */
#arvio1161 input::placeholder{font-size:12px}
#arvio1161 .a-haku .a-x{min-width:32px;min-height:32px;font-size:18px}
#arvio1161 ol{max-height:320px}
}
`;
document.head.appendChild(tyyli);

const juuri = document.createElement('div');
juuri.id = 'arvio1161';
juuri.style.display = 'none';
juuri.innerHTML = `
<div class="a-ylä"><b>CATWALK-ARVIO</b><span data-o="nro"></span><button type="button" class="a-x" data-o="ohjeNappi" title="Ohje" aria-label="Ohje" aria-pressed="false">?</button><button type="button" class="a-x" data-o="x" title="Pienennä napiksi">×</button></div>
<div class="a-virhe" data-o="virhe" hidden><p>Arviointi ei saa yhteyttä palvelimeen. Mainoksenesto tai selaimen suojaus voi estää osoitteen ${new URL(OSOITTEET[0]).host}.</p>
  <div><button type="button" class="a-nappi" data-o="salli">Salli tästä</button><button type="button" class="a-nappi" data-o="uudestaan">Kokeile uudestaan</button></div></div>
<div data-o="kysely">
  <div class="a-kysymys"><b>Miten hyvä asu tämä on?</b></div>
  <div class="a-asu"><div class="a-hahmo" data-o="hahmo" hidden></div>
    <div class="a-oikea"><div class="a-nimi" data-o="nimi"></div>
      <div class="a-asteikko"><span class="a-selite">KAMALA</span>${[1, 2, 3, 4, 5].map(n => `<button type="button" class="a-näppäin a-arvo" data-arvo="${n}" aria-pressed="false">${n}</button>`).join('')}<span class="a-selite">UPEA</span></div>
      <label class="a-kyltti"><input type="checkbox" data-o="kyltti">Näytä arvosana kyltillä</label>
      <div class="a-rivi" data-o="ka"></div>
      <button type="button" class="a-nappi a-poista" data-o="poistaAani" title="Ottaa oman arvosanasi pois" hidden>Poista ääni</button>
    </div>
  </div>
</div>
<div data-o="pukuOsa" hidden><div class="a-puku"><span class="a-versiot" data-o="versiot" role="group" aria-label="Asun versio"><button type="button" class="a-nappi" data-versio="ihminen" aria-pressed="false">Ihminen</button><button type="button" class="a-nappi" data-versio="robo" aria-pressed="false">Robo</button></span><button type="button" class="a-nappi" data-o="kopioi">Kopioi asu</button><button type="button" class="a-nappi" data-o="palauta">Palauta oma asuni</button></div>
  <div class="a-puku-viesti" data-o="pukuViesti" role="status"></div></div>
<div class="a-palaute" data-o="palaute" data-kuplafix-keyboard-block="true" hidden><div class="a-kenelle"><span data-o="kenelle"></span><button type="button" class="a-x" data-o="kenttaKiinni" title="Sulje kommenttikenttä" aria-label="Sulje kommenttikenttä">×</button></div>
  <div class="a-rivi2"><input type="text" data-o="teksti" maxlength="${TEKSTI_MAX}" placeholder="Kommentti asusta (vapaaehtoinen)" autocomplete="off" enterkeyhint="send"><button type="button" class="a-nappi" data-o="laheta">Lähetä</button></div></div>
<div class="a-kiitos" data-o="kiitos" hidden>Kiitos!</div>
<div class="a-ala" data-o="ala"><span data-o="edellinen"></span><button type="button" class="a-nappi" data-o="omaNappi">Oma asu</button><button type="button" class="a-nappi" data-o="listaNappi">Top-lista</button></div>
<div class="a-huomio" data-o="huomio" hidden></div>
<div data-o="lista" hidden><div class="a-otsikko" data-o="listaOtsikko"></div>
  <div class="a-lajittelu" role="group" aria-label="Listan järjestys"><span>Järjestys:</span><button type="button" class="a-nappi" data-lajittelu="arvosana" aria-pressed="false">Arvosana</button><button type="button" class="a-nappi" data-lajittelu="maara" aria-pressed="false">Äänten määrä</button></div>
  <div class="a-rivi2 a-haku" data-kuplafix-keyboard-block="true"><input type="text" data-o="haku" placeholder="Hae asua" autocomplete="off" aria-label="Hae asua"><button type="button" class="a-x" data-o="hakuTyhjenna" title="Tyhjennä haku" aria-label="Tyhjennä haku" hidden>×</button></div>
  <ol data-o="rivit"></ol></div>
<div data-o="oma" hidden><div class="a-otsikko" data-o="omaOtsikko"></div><ul class="a-omat" data-o="omaRivit"></ul>
  <button type="button" class="a-nappi a-laheta-oma" data-o="omaLisaa">Lähetä nykyinen asuni lavalle</button><div class="a-oma-viesti" data-o="omaViestiRivi" role="status"></div>
  <div class="a-ehdotus" data-o="ehdotusOsa" data-kuplafix-keyboard-block="true" hidden><div class="a-rivi2"><input type="text" data-o="ehdotus" maxlength="${TEKSTI_MAX}" placeholder="Ehdota uutta asua" aria-label="Ehdota uutta asua" autocomplete="off" enterkeyhint="send"><button type="button" class="a-nappi" data-o="ehdotusLaheta">Lähetä</button></div>
    <div class="a-puku-viesti" data-o="ehdotusViesti" role="status"></div></div></div>
<div data-o="ohje" hidden><div class="a-otsikko">Ohje</div><ul class="a-ohjeet">
  <li class="a-näppäinohje"><kbd>1</kbd>–<kbd>5</kbd> arvosana: 1 kamala, 5 upea. Uusi numero vaihtaa arvosanan. Toimii, kun chattikenttä on tyhjä.</li>
  <li>Kun <b>Näytä arvosana kyltillä</b> on päällä, hahmosi nostaa numeron, kun arvioit lavalla olevaa asua.</li>
  <li>Kun lavalla on kaksi mallia, keltainen nuoli näyttää, kumpaa arvioit. Voit vaihtaa painamalla mallia.</li>
  <li><b>Top-listalla</b> voit avata minkä tahansa asun, antaa tai vaihtaa arvosanan ja kirjoittaa kommentin. <b>Poista ääni</b> ottaa oman arvosanasi pois.</li>
  <li>Oman numerosi painaminen uudestaan poistaa äänesi.</li>
  <li>Jos asu muuttuu, voit arvioida sen uudelleen.</li>
  <li>Lavalla olevaa asua voi kommentoida arvosanan antamisen jälkeen.</li>
  <li><b>×</b> pienentää ikkunan, pienestä napista sen saa takaisin.</li>
  <li><b>Oma asu</b>: lähetä nykyinen asusi lavalle (enintään 3). Poistaa voit vain omiasi.</li>
  <li>Top-listan järjestys on <b>arvosanan</b> tai <b>äänten määrän</b> mukaan.</li>
  <li><b>Hae asua</b> suodattaa top-listaa asun tai tekijän nimellä.</li>
  <li><b>Ihminen / Robo</b> vaihtaa, kumman version näet (vain sinun ruudullasi). Näkyy, kun asusta on molemmat.</li>
  <li data-o="ohjePuku"><b>Kopioi asu</b> pukee lavan asun hahmollesi, <b>Palauta oma asuni</b> tuo vanhan takaisin.</li>
  <li data-o="ohjeMusiikki"><b>♪</b> näytöksen musiikki päälle ja pois.</li>
</ul></div>
<button type="button" class="a-auki" data-o="auki" title="Avaa arviointi"></button>`;
const osa = {};
for (const el of juuri.querySelectorAll('[data-o]')) osa[el.dataset.o] = el;
osa.kyltti.checked = kylttiPaalla;
osa.kyltti.addEventListener('change', () => { kylttiPaalla = osa.kyltti.checked; try { localStorage.setItem(KYLTTI_AVAIN, kylttiPaalla ? '1' : '0'); } catch (x) {} });
const napit = [...juuri.querySelectorAll('[data-arvo]')];
document.body.appendChild(juuri);
const nuoli = document.createElement('div');   // lavalla sen hahmon yllä, jota arvioidaan
nuoli.id = 'arvio1161-nuoli'; nuoli.style.display = 'none';
document.body.appendChild(nuoli);

const luku = x => x.toFixed(1).replace('.', ',');
// Pelaajan lähettämä asu näytetään "Oma asu 1 (tekijä)" (kp 22.12. 15:15 "top listalla pitäs näkyä suluissa tekijän nimi"). Asun nimi
// palvelimella (äänten avain) pysyy "<tekijä>, oma asu 1", joten vanhat äänet säilyvät. Tekijää ei toisteta, jos nimi on jo tekijä.
const naytaNimi = (nimi, tekija) => {
  const om = /^(.+), oma asu (\d+)$/.exec(nimi), t = tekija || (om && om[1]);
  if (!t || nimi.toLowerCase() === t.toLowerCase()) return nimi;
  return (om && om[1] === t ? 'Oma asu ' + om[2] : nimi) + ' (' + t + ')';
};
const normalisoi = s => String(s || '').toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o');
const aania = n => n + (n === 1 ? ' ääni' : ' ääntä');
const huomio = t => { osa.huomio.textContent = t; osa.huomio.hidden = !t; };

// Koko hahmo kaikista kahdeksasta suunnasta (Res 22.12. 12:08 "koko figure", 12:27), piirrettynä pelin omalla avatar-renderöijällä
// (resepti: re-lab nitro/avatar-kuva.js; hotellin /avatarimage vastasi 503, kun kaikki pyysivät 8 kuvaa kerralla, 22.12. 13:11).
// Suunta piirretään vasta kun sitä tarvitaan, ja se piirretään uudestaan joka kierroksella, kunnes kaksi peräkkäistä piirtoa on samat (kp 22.12. 13:35 "joku retry loop pitää olla"):
// ensimmäinen piirto voi olla vajaa, vaikka isPlaceholder() on false (mitattu 22.12. 13:39: 3834 -> 5030 merkkiä). Renderöijän olio vapautetaan heti piirron jälkeen.
const vahemmanLiiketta = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const naytaSuunta = () => { [...osa.hahmo.children].forEach((k, i) => { k.hidden = !k.getAttribute('src'); k.style.visibility = i === suunta ? '' : 'hidden'; }); };
const kayttajat = () => { try { return e._roomSessionManager.getSession(HUONE).userDataManager.getRoomUserListSnapshot(); } catch (x) { return []; } };
// Renderöijä saadaan mistä tahansa huoneen hahmosta; mannekiini ensin.
const renderoija = () => {
  for (const i of [mallinIndeksi, ...kayttajat().map(u => u.roomIndex)]) {
    try { const rm = e.getRoomObject(HUONE, i, 100).visualization._avatarImage._assets._avatarRenderManager; if (rm) return rm; } catch (x) {}
  }
  return null;
};
const kuvaUrl = (fig, sp, d) => {   // null = ei vielä kuvaa
  let kuva = null;
  try {
    kuva = renderoija().createAvatarImage(fig, 'h', sp);
    if (!kuva || (kuva.isPlaceholder && kuva.isPlaceholder())) return null;   // vaatteiden grafiikka vielä latautuu: uusi yritys seuraavalla kierroksella
    kuva.setDirection('full', d); kuva.initActionAppends(); kuva.appendAction('posture', 'std'); kuva.endActionAppends();
    return kuva.processAsImageUrl('full', 1) || null;
  } catch (x) { return null; }
  finally { try { if (kuva && kuva.dispose) kuva.dispose(); } catch (x) {} }
};
const piirraSuunta = d => {   // true = suunnasta on näytettävä kuva
  const k = osa.hahmo.children[d];
  if (!k) return false;
  if (k.dataset.valmis) return true;
  const url = kuvaUrl(figure, sukupuoli, d);
  if (!url) return false;
  if (k.getAttribute('src') === url) k.dataset.valmis = '1'; else k.src = url;
  return true;
};
const tyhjennaHahmo = () => { figure = ''; osa.hahmo.replaceChildren(); };
// Asun versiot. pari = asu, josta on kaksi eri versiota; kelpaa = mannekiinin oikea asu kuuluu niihin (palvelin voi karsia osia).
// Kun mannekiini on jo vaihtanut seuraavaan asuun eikä uutta tietoa ole vielä tullut, näytetään oikea asu eikä edellisen versiota.
const osat = f => String(f || '').split('.').filter(x => x && !/^q[0-9A-Za-z]{10,}-0$/.test(x));   // .q...-0 on tiedonsiirtokehys
const pari = () => { const v = data && data.nyt && data.nyt.versiot; return v && v.ihminen && v.robo && v.ihminen !== v.robo ? v : null; };
const kelpaa = v => { const kaikki = new Set([...osat(v.ihminen), ...osat(v.robo)]); return !!aito && osat(aito).every(o => kaikki.has(o)); };
// Oikea näytös: hahmo on Klankku. Muuten feikit (1161-naytos.js) kävelevät, vaikka Klankku olisi huoneessa.
const oikeaNaytos = () => !(raaka && raaka.naytos) || !!raaka.naytos.oikea;
const feikki = tunnus => { try { return (window.naytos1161 && window.naytos1161.asu(tunnus)) || null; } catch (x) { return null; } };
// Lavahahmo vain tällä ruudulla. Klankulle puetaan figure (window.puku1161, null = oikea asu takaisin), feikille (window.naytos1161)
// annetaan versio, jonka se muistaa asusta toiseen. Kutsutaan vain kun valinta muuttuu.
const naytaLavalla = (fig, sp) => {
  if (fig === null) feikinVersio(null);
  const p = window.puku1161;
  if (!p) { lavalla = null; return; }
  if (lavalla === null ? fig === null : lavalla.p === p && lavalla.fig === fig) return;
  lavalla = fig === null ? null : { p, fig };
  try { if (fig === null) p.nayta(null); else p.nayta(fig, sp); } catch (x) {}
};
const feikinVersio = v => { try { if (window.naytos1161) window.naytos1161.nayta(v); } catch (x) {} };
const piirraVersiot = () => {
  const v = pari();
  osa.versiot.hidden = !v;
  if (!v) return;
  const nakyva = versio || (/(^|\.)hd-3704(-|\.|$)/.test(aito) ? 'robo' : 'ihminen');   // hd-3704 = robon pää
  for (const b of osa.versiot.children) b.setAttribute('aria-pressed', String(b.dataset.versio === nakyva));
};
const paivitaHahmo = () => {
  const u = oikeaNaytos() ? kayttajat().find(x => x.name === MALLI) : null;
  if (!u) {
    if (lavalla) { try { lavalla.p.nayta(null); } catch (x) {} lavalla = null; }   // Klankulle puettu versio pois, kun feikit jatkavat
    feikinVersio(versio);
  }
  const f0 = u ? null : feikki(data && data.nyt && data.nyt.asu);
  aito = (u ? u.figure : f0 && f0.oletus) || '';
  if (u) { mallinIndeksi = u.roomIndex; sukupuoli = u.sex || 'M'; }
  else if (f0) { mallinIndeksi = f0.id; sukupuoli = f0.sukupuoli; }
  const v = versio && pari();
  const valittu = f0 ? (v ? v[versio] : null) : (v && kelpaa(v) ? v[versio] : null);
  if (valittu) sukupuoli = data.nyt.sukupuoli || sukupuoli;
  if (u) naytaLavalla(valittu, sukupuoli);
  const f = valittu || aito;
  if (f === figure) return;
  tyhjennaHahmo();
  figure = f; suunta = 2; askelAika = performance.now(); kaannos = false;
  osa.hahmo.hidden = !f;
  if (!f) return;
  osa.hahmo.replaceChildren(...[0, 1, 2, 3, 4, 5, 6, 7].map(() => { const k = document.createElement('img'); k.alt = ''; k.hidden = true; return k; }));
  if (!document.hidden) piirraSuunta(suunta);
  naytaSuunta();
};
// Yksi piirto maksaa noin 5 ms (mitattu pelissä 25.12.): nykyisen suunnan vahvistus ja seuraavan ensimmäinen piirto tehdään peräkkäisissä ruuduissa, ei samassa.
const pyorita = () => {
  const t = performance.now();
  if (document.hidden || !figure || !kaannos && t - askelAika < ASKEL_MS) return;
  if (!kaannos) {
    askelAika = t;
    const valmis = osa.hahmo.children[suunta].dataset.valmis;
    kaannos = piirraSuunta(suunta);
    if (!valmis) return naytaSuunta();
  }
  if (kaannos && !(vahemmanLiiketta && vahemmanLiiketta.matches)) {
    const seuraava = (suunta + 1) % 8;
    if (piirraSuunta(seuraava)) suunta = seuraava;
  }
  kaannos = false;
  naytaSuunta();
};

const piirra = () => {
  if (!paalla) return;
  const nyt = data && data.nyt;
  const nakyy = yhteysvirhe || (!!data && (!!nyt || tulokset.length > 0 || kohde !== null || omaAuki || ohjeAuki));
  juuri.style.display = nakyy ? '' : 'none';
  juuri.classList.toggle('a-pieni', suljettu);
  // Lavahahmo oikeaksi, kun paneeli ei näytä asua: piilossa, pienennetty, yhteysvirhe tai näytös päättynyt.
  if (!nakyy || suljettu || yhteysvirhe || !nyt) naytaLavalla(null);
  osa.auki.textContent = nyt || yhteysvirhe ? 'Arvioi asu' : 'Top-lista';
  if (!nakyy || suljettu) return;
  osa.virhe.hidden = !yhteysvirhe;
  if (yhteysvirhe) { for (const k of ['kysely', 'ala', 'lista', 'huomio', 'palaute', 'kiitos', 'oma', 'pukuOsa', 'ohje']) osa[k].hidden = true; osa.nro.textContent = ''; return; }
  osa.ala.hidden = false;
  // Kommenttikenttä näkyy lavan asulle ja Top-listan avatulle riville heti, myös ilman ääntä (kp 25.12.2026 03:38 "miks en voi kommentoida ilman ääntä"); kesken oleva teksti pysyy
  // vaikka asu vaihtuu.
  const muuOsio = omaAuki || ohjeAuki, lista = !muuOsio && (!nyt || listaAuki), rivilla = lista && avattu !== null;
  // Jo lähetetty kommentti ei pidä kenttää, kun sen asu on poistunut (kp 25.12.2026 04:30 "kommentti aiemmalle asulle jää tohon vaikka lähetin sen jo").
  // Lähetyksen jälkeen annettu ääni lukitsi kentän takaisin samaan asuun. Lähettämätön muutos ja auki oleva kenttä pysyvät.
  // Sama, kun asu on jo verhon takana eikä kenttään ole kirjoitettu: muuten seuraavasta asusta kirjoitettu kommentti menisi edelliselle.
  const lavalla = lavallaOlevat(), poissa = lavalla.length > 0 && !lavalla.some(x => x.nyt.nimi === kohde);
  if (kohde !== null && (kommentoidut.has(kohde) || poissa) && !kirjoittaa() && !osa.teksti.matches(':focus') && !(nyt && nyt.nimi === kohde) && !(rivilla && avattu === kohde)) { kohde = jonossa; jonossa = null; }
  const asu = kohde !== null ? kohde : rivilla && avattu !== kiinni ? avattu : (!rivilla && nyt && nyt.nimi !== kiinni ? nyt.nimi : null);
  // Avatun rivin kenttä on listan alla. Siirretään vain kun paikka vaihtuu, koska siirto veisi fokuksen kesken kirjoituksen.
  const ennen = rivilla ? osa.oma : osa.ala;
  if (osa.kiitos.nextElementSibling !== ennen) { juuri.insertBefore(osa.palaute, ennen); juuri.insertBefore(osa.kiitos, ennen); }
  const tekija = n => (tulokset.find(t => t.nimi === n) || (nyt && nyt.nimi === n ? nyt : {})).tekija;
  osa.palaute.hidden = asu === null;
  if (asu !== null) {
    osa.kenelle.textContent = 'Kommentti asulle: ' + naytaNimi(asu, tekija(asu));
    osa.teksti.setAttribute('aria-label', 'Kommentti asulle ' + naytaNimi(asu, tekija(asu)));
    const oli = osa.teksti.dataset.asu;
    if (oli !== asu) {   // kenttä siirtyy toiselle asulle: kesken ollut teksti talteen
      if (oli !== undefined) { if (osa.teksti.value === (kommentoidut.get(oli) || '')) luonnokset.delete(oli); else luonnokset.set(oli, osa.teksti.value); }
      osa.teksti.dataset.asu = asu;
      osa.teksti.value = luonnokset.get(asu) ?? kommentoidut.get(asu) ?? '';
    }
  }
  osa.kysely.hidden = !nyt;
  osa.nro.textContent = nyt ? (nyt.sija ? 'FINAALI · SIJA ' + nyt.sija : 'ASU ' + nyt.nro + ' / ' + nyt.yht) : 'NÄYTÖS PÄÄTTYI';
  if (nyt) {
    osa.nimi.textContent = naytaNimi(nyt.nimi, nyt.tekija);
    for (const b of napit) b.setAttribute('aria-pressed', String(Number(b.dataset.arvo) === data.oma));
    osa.poistaAani.hidden = !data.oma;   // kp 25.12.2026 03:31 "ei voi muuten poistaa ääntä"
    // Sijoitus ja pisteet näkyvät aina, myös ennen omaa ääntä (kp 22.12. 12:41).
    osa.ka.textContent = data.n ? (data.sija ? '#' + data.sija + '/' + data.sijoja + (data.jaettu ? ' jaettu' : '') + ' · ' : '') + luku(data.ka) + ' · ' + aania(data.n) : 'ei vielä ääniä';
    paivitaHahmo();
  }
  piirraPuku();
  const ed = nyt && data.edellinen;
  osa.edellinen.textContent = ed ? 'Edellinen: ' + naytaNimi(ed.nimi, ed.tekija) + ' ' + (ed.n ? luku(ed.ka) : '(ei ääniä)') : '';
  osa.omaNappi.hidden = !omaId;
  osa.omaNappi.textContent = omaAuki ? 'Sulje oma asu' : 'Oma asu';
  osa.oma.hidden = !omaAuki;
  if (omaAuki) piirraOma();
  osa.ehdotusOsa.hidden = !raaka.ehdotus;
  osa.ohje.hidden = !ohjeAuki;
  osa.ohjeNappi.setAttribute('aria-pressed', String(ohjeAuki));
  osa.ohjePuku.hidden = !window.puku1161;
  osa.ohjeMusiikki.hidden = !window.musiikki1161;
  // Näytöksen jälkeen top-lista on näkyvissä ilman nappia; muun osion ollessa auki nappi vie takaisin listaan.
  osa.listaNappi.hidden = !nyt && !muuOsio;
  osa.listaNappi.textContent = nyt && listaAuki ? 'Sulje top-lista' : 'Top-lista';
  osa.lista.hidden = !lista;
  if (!lista && (hakuTeksti || osa.haku.value)) { hakuTeksti = ''; osa.haku.value = ''; osa.hakuTyhjenna.hidden = true; }
  if (lista) {
    osa.listaOtsikko.textContent = 'Top-lista';
    piirraLista();
  }
};

// Oma asu -osio. Rivit rakennetaan uudestaan vain kun sisältö muuttuu, ettei virran viesti vie nappia klikkauksen alta.
const OMA_VIESTI = { 'lisätty': 'Asusi on rosterissa ja tulee lavalle kohta.', 'poistettu': 'Asu poistettu.', 'sama': 'Tämä asu on jo listalla.',
  'täynnä': 'Listalla ei ole enää tilaa. Poista ensin yksi.', 'ei-asua': 'Asuasi ei saatu luettua. Kokeile hetken päästä uudestaan.',
  'ei-huoneessa': 'Näytös ei näe sinua huoneessa. Kokeile hetken päästä uudestaan.', 'väärä-numero': 'Sitä asua ei enää ole listalla.',
  'ei-omia': 'Sinulla ei ole asuja listalla.', 'lista': '', 'suljettu': '', 'ei-tunnusta': 'Tämän asun voi poistaa vain siitä selaimesta, josta se lähetettiin.', 'virhe': 'Jokin meni pieleen. Kokeile uudestaan.' };
const piirraOma = () => {
  const taynna = !!omat && omat.length >= omaMax;
  osa.omaOtsikko.textContent = omat ? 'Omat asusi ' + omat.length + '/' + omaMax : 'Omat asusi';
  const avain = JSON.stringify(omat);
  if (osa.omaRivit.dataset.avain !== avain) {
    osa.omaRivit.dataset.avain = avain;
    osa.omaRivit.replaceChildren(...(omat || []).map(a => {
      const li = document.createElement('li'), nimi = document.createElement('span'), b = document.createElement('button');
      nimi.textContent = naytaNimi(a.nimi); b.type = 'button'; b.className = 'a-nappi'; b.dataset.poista = a.nro; b.textContent = 'Poista';
      li.append(nimi, b); return li;
    }));
  }
  for (const b of osa.omaRivit.querySelectorAll('button')) b.disabled = !!omaKysely;
  osa.omaLisaa.hidden = taynna || omaSuljettu;
  osa.omaLisaa.disabled = !!omaKysely;
  osa.omaViestiRivi.textContent = omaKysely ? 'Odotetaan näytöstä…' : omaViesti || (omaSuljettu ? 'Oman asun lähetys ei ole juuri nyt käytössä.' : taynna ? 'Poista ensin yksi, niin voit lähettää uuden.' : '');
};
// Yksi pyyntö kerrallaan (tuplaklikkaus ei lähetä kahta). Vastausta odotetaan ilman aikarajaa; osion sulkeminen katkaisee odotuksen.
const omaPyynto = async (teko, nro) => {
  if (omaKysely) return;
  const oma = omaKysely = new AbortController();
  omaViesti = ''; piirra();
  let viesti;
  const tunnukset = () => { try { return JSON.parse(localStorage.getItem(POISTO_AVAIN)) || {}; } catch (x) { return {}; } };
  try {
    const avain = teko === 'pois' ? tunnukset()[nro] : undefined;
    // Oma figure mukaan vain palvelimelle, joka kertoo ottavansa sen vastaan (vanhempi hylkää ison pyynnön).
    const u = raaka && raaka.naytos && raaka.naytos.omaSuora ? kayttajat().find(x => Number(x.webID) === Number(omaId) && (x.type === undefined || x.type === 1)) : null;
    const oman = u ? { figure: u.figure, sp: String(u.sex || '').toUpperCase(), nimi: u.name } : {};
    const r = await fetch(OSOITTEET[osoite] + '/oma', { method: 'POST', signal: oma.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: omaId, teko, nro, tunnus: avain, ...oman }) });
    if (r.status === 503) viesti = 'Näytös ei ole nyt käynnissä.';
    else if (await estetty(r)) viesti = ESTETTY;
    else if (!r.ok) throw new Error('HTTP ' + r.status);
    else {
      const d = await r.json();
      if (d.tunnus) { try { localStorage.setItem(POISTO_AVAIN, JSON.stringify({ ...tunnukset(), [d.nro]: d.tunnus })); } catch (x) {} }
      omaSuljettu = !!d.suljettu;
      if (d.omat && d.tulos !== 'ei-huoneessa') { omat = d.omat; omaMax = d.max; }
      viesti = OMA_VIESTI[d.tulos] ?? OMA_VIESTI.virhe;
    }
  } catch (x) { viesti = 'Pyyntö ei mennyt perille, yritä uudestaan.'; }
  if (!paalla || omaKysely !== oma) return;
  omaKysely = null; omaViesti = viesti; piirra();
};
const omaKiinni = () => { osa.ehdotusViesti.textContent = ''; omaAuki = false; if (omaKysely) omaKysely.abort(); omaKysely = null; omaViesti = ''; };

// Asun kopiointi (window.puku1161). Uudempi pyyntö voittaa: vanhan vastaus ei kirjoita sen päälle. Nappeja ei lukita odotuksen ajaksi.
const OSAT = { hd: 'pää', hr: 'hiukset', ha: 'hattu', he: 'päähine', ea: 'silmälasit', fa: 'naamari tai parta', ch: 'paita', cc: 'takki', cp: 'paidan kuvio', ca: 'koru', wa: 'vyö', lg: 'housut', sh: 'kengät' };
const pukuTeksti = (r, palautus) => {
  if (r.tulos === 'puettu') return palautus ? 'Oma asusi on taas päälläsi.' : 'Asu on nyt päälläsi.';
  if (r.tulos === 'osittain') return (r.puuttuu || []).length ? 'Asu on päälläsi, mutta nämä jäivät pois: ' + r.puuttuu.map(t => OSAT[t] || t).join(', ') + '.' : 'Asu on päälläsi osittain: ' + r.syy + '.';
  return (palautus ? 'Omaa asua ei voitu palauttaa: ' : 'Asua ei voitu pukea: ') + (r.syy || 'tuntematon syy') + '.';
};
const puvunTeko = async fig => {   // fig = null: palauta oma
  const p = window.puku1161;
  if (!p) return;
  const oma = ++pukuNro;
  pukuViesti = ''; piirra();
  let r;
  try { r = await (fig ? p.kopioi(fig) : p.palauta()); } catch (x) { r = { tulos: 'ei', puuttuu: [], syy: 'jokin meni pieleen' }; }
  if (!paalla || oma !== pukuNro) return;
  if (r.tulos !== 'ei') kopioitu = fig;
  pukuViesti = pukuTeksti(r, !fig); piirra();
};
const piirraPuku = () => {
  piirraVersiot();
  const p = window.puku1161, nyt = data && data.nyt;
  let vanha = null;
  try { vanha = p ? p.vanha() : null; } catch (x) {}
  osa.kopioi.hidden = !p || !nyt || !figure || kopioitu === figure;
  osa.palauta.hidden = vanha === null;
  osa.pukuViesti.textContent = pukuViesti;
  osa.pukuOsa.hidden = osa.versiot.hidden && osa.kopioi.hidden && osa.palauta.hidden && !pukuViesti;
};

// Top-listalta valitun asun tiedot haetaan vasta kun rivi valitaan; kuva piirretään kuten paneelin hahmo (kunnes kaksi samaa).
const haeAsu = async nimi => {
  const oma = asuTieto = { nimi, haettu: false, figure: '', sp: 'M', url: '', valmis: false };
  try {
    const t = tunnus(nimi);
    const r = await fetch(OSOITTEET[osoite] + '/asu?' + (t ? 'asu=' + encodeURIComponent(t) : 'nimi=' + encodeURIComponent(nimi)));
    if (r.ok) { const d = await r.json(), v = d.versiot || {}; oma.figure = v[versio] || v.ihminen || v.robo || ''; oma.sp = d.sukupuoli || 'F'; }   // F: näytöksen asut ovat naisen asuja (show.js), pelaajan asulla on oma tieto
  } catch (x) {}
  oma.haettu = true;
  if (paalla && asuTieto === oma) { piirraRiviKuva(); piirra(); }
};
const piirraRiviKuva = () => {
  const t = asuTieto;
  if (!t || !t.figure || t.valmis) return;
  const url = kuvaUrl(t.figure, t.sp, 2);   // suunta 2 = sama kuin paneelin hahmon alkusuunta
  if (!url) return;
  if (t.url === url) { t.valmis = true; return; }
  t.url = url;
  const img = osa.rivit.querySelector('.a-rivi-asu img');
  if (img) { img.src = url; img.hidden = false; }
};

// Merkit (kp 22.12. 12:44): kiistellyin = suurin keskihajonta (yli 0, tasapelissä enemmän ääniä), eniten ääniä = suurin n.
// Sama sääntö kuin re-labin nitro/arvio.js:ssä.
const hajonta = j => { const n = j.reduce((s, x) => s + x, 0); if (!n) return 0; const ka = j.reduce((s, x, i) => s + x * (i + 1), 0) / n; return Math.sqrt(j.reduce((s, x, i) => s + x * (i + 1 - ka) ** 2, 0) / n); };
const merkit = lista => {
  let kiistelty = null, suosittu = null, paras = 0;
  for (const t of lista) {
    const h = t.jakauma ? hajonta(t.jakauma) : 0;
    if (h > 1e-9 && (h > paras + 1e-9 || (h > paras - 1e-9 && t.n > kiistelty.n))) { kiistelty = t; paras = h; }
    if (t.n && (!suosittu || t.n > suosittu.n)) suosittu = t;
  }
  return { kiistelty: kiistelty && kiistelty.nimi, suosittu: suosittu && suosittu.nimi };
};

// Palvelimen järjestys on paras ensin, äänettömät lopussa; äänten määrän mukaan lajiteltuna tasapelit pysyvät siinä järjestyksessä.
// Kun rivi on auki, rivit pysyvät paikallaan vaikka oma ääni muuttaa järjestystä.
const lajiteltu = () => (lajittelu === 'maara' ? [...tulokset].sort((a, b) => b.n - a.n) : tulokset);
const lukitse = () => lajiteltu().map(t => ({ nimi: t.nimi, aaneton: !t.n }));
const piirraLista = () => {
  const t0 = avattu && asuTieto && asuTieto.nimi === avattu ? asuTieto : null;
  for (const b of juuri.querySelectorAll('[data-lajittelu]')) b.setAttribute('aria-pressed', String(b.dataset.lajittelu === lajittelu));
  const q = normalisoi(hakuTeksti.trim());
  const avain = JSON.stringify([tulokset, avattu, jarjestys, lajittelu, q, !!window.puku1161, t0 && [t0.haettu, t0.figure, kopioitu === t0.figure]]);
  if (osa.rivit.dataset.avain === avain) return;
  osa.rivit.dataset.avain = avain;
  let lista = lajiteltu();
  const lukittu = new Map((jarjestys || []).map((j, i) => [j.nimi, { ...j, i }]));
  if (jarjestys) { const paikka = t => (lukittu.has(t.nimi) ? lukittu.get(t.nimi).i : jarjestys.length); lista = [...lista].sort((a, b) => paikka(a) - paikka(b)); }
  const aaneton = t => (lukittu.has(t.nimi) ? lukittu.get(t.nimi).aaneton : !t.n);
  const luo = (laji, luokka, teksti) => { const el = document.createElement(laji); if (luokka) el.className = luokka; if (teksti !== undefined) el.textContent = teksti; return el; };
  const rivit = [];
  const k = merkit(tulokset);
  let ryhma = false;
  const suodatettu = lista.map((t, i) => ({ t, i })).filter(({ t }) => !q || normalisoi(naytaNimi(t.nimi, t.tekija)).includes(q) || normalisoi(t.nimi).includes(q) || (t.tekija && normalisoi(t.tekija).includes(q)));
  suodatettu.forEach(({ t, i }) => {
    const sija = lajittelu === 'maara' ? 1 + tulokset.filter(x => x.n > t.n).length : t.sija || i + 1;   // tasapisteillä ja samalla äänimäärällä sama sija
    if (aaneton(t) && !ryhma) { ryhma = true; rivit.push(luo('li', 'a-ryhma', 'Ei vielä ääniä')); }
    const li = luo('li', ryhma || lajittelu !== 'arvosana' ? '' : ['a-kulta', 'a-hopea', 'a-pronssi'][sija - 1] || '');   // mitali = arvosanan mukaan
    const rivi = luo('button', 'a-tulos');
    rivi.type = 'button'; rivi.dataset.asu = t.nimi; rivi.setAttribute('aria-expanded', String(avattu === t.nimi));
    rivi.title = naytaNimi(t.nimi, t.tekija);   // pitkä nimi katkeaa rivillä
    rivi.append(luo('i', '', ryhma ? '' : sija + '.'), luo('span', '', naytaNimi(t.nimi, t.tekija)));
    for (const [on, kuva, selite] of [[t.nimi === k.kiistelty, '⚡', 'Kiistellyin: mielipiteet hajoavat eniten'], [t.nimi === k.suosittu, '🔥', 'Eniten ääniä']])
      if (on) { const m = luo('em', '', kuva); m.title = selite; m.setAttribute('aria-label', selite); rivi.append(m); }
    rivi.append(luo('b', '', t.n ? luku(t.ka) : '–'), luo('small', '', aania(t.n)));
    li.append(rivi);
    if (t.muuttunut && !t.oma) li.append(luo('div', 'a-muuttunut', 'Asu on muuttunut, voit äänestää uudelleen'));
    if (avattu === t.nimi) {
      const napisto = luo('div', 'a-muokkaa');
      for (const n of [1, 2, 3, 4, 5]) {
        const b = luo('button', 'a-näppäin a-arvo', String(n));
        b.type = 'button'; b.dataset.asu = t.nimi; b.dataset.aani = n; b.setAttribute('aria-pressed', String(t.oma === n));
        napisto.append(b);
      }
      if (t.oma) {   // sama kuin oman numeron painaminen, mutta näkyvissä
        const b = luo('button', 'a-nappi', 'Poista ääni');
        b.type = 'button'; b.dataset.aaniPois = t.nimi; b.title = 'Ottaa oman arvosanasi pois'; napisto.append(b);
      }
      li.append(napisto);
      if (t0 && t0.haettu) {
        const asu = luo('div', 'a-rivi-asu');
        if (!t0.figure) asu.textContent = 'Tämän asun kuvaa ei ole vielä tallessa.';
        else {
          const img = luo('img'); img.alt = ''; img.hidden = !t0.url; if (t0.url) img.src = t0.url;
          asu.append(img);
          if (window.puku1161) { const b = luo('button', 'a-nappi', kopioitu === t0.figure ? 'Asu on päälläsi' : 'Kopioi asu'); b.type = 'button'; b.dataset.kopioi = t.nimi; b.disabled = kopioitu === t0.figure; asu.append(b); }
        }
        li.append(asu);
      }
    }
    rivit.push(li);
  });
  if (q && !suodatettu.length) rivit.push(luo('li', 'a-tyhja', 'Ei löytynyt asua haulla ' + hakuTeksti.trim()));
  const vieritys = osa.rivit.scrollTop;
  osa.rivit.replaceChildren(...rivit);
  osa.rivit.scrollTop = vieritys;
};

const avaaRivi = nimi => {
  avattu = avattu === nimi ? null : nimi;
  osa.kiitos.hidden = true;
  if (!avattu) { jarjestys = null; if (!kirjoittaa()) kohde = null; }
  else {
    if (!jarjestys) jarjestys = lukitse();
    kohde = avattu; jonossa = null; if (kiinni === avattu) kiinni = null;   // kesken ollut toisen asun teksti jää talteen (luonnokset)
  }
  if (avattu) haeAsu(avattu); else asuTieto = null;
  piirra();
  const nakyviin = avattu && osa.rivit.querySelector('.a-muokkaa');
  if (nakyviin && nakyviin.scrollIntoView) nakyviin.scrollIntoView({ block: 'nearest' });
};

// Lista kiinni muun osion tai napin takia: rivin mukana avattu kommenttikenttä sulkeutuu, ellei siihen ole kirjoitettu.
const suljeRivi = () => { if (avattu !== null && !kirjoittaa()) kohde = null; avattu = jarjestys = null; };
const haeTulokset = async () => {
  const oma = ++haku;
  try {
    const r = await fetch(OSOITTEET[osoite] + '/tulokset?kaikki=1' + (omaId ? '&id=' + omaId : ''));   // vanha palvelin ohittaa kaikki-kentän
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const t = await r.json();
    if (paalla && oma === haku) { tulokset = t; piirra(); }
  } catch (x) { if (paalla && oma === haku && (listaAuki || !(data && data.nyt))) huomio('Tuloksia ei saatu haettua.'); }
};

// Lavalla olevat asut uusin ensin: { nyt, ka, n, sija, sijoja, oma }. Edellinen on mukana, kunnes sen hahmo on verhon takana
// (1161-naytos.js tietää sen). Vanhempi palvelin ja oikea näytös: yksi.
const viela = tunnus => { try { return window.naytos1161.lavalla().includes(tunnus); } catch (x) { return false; } };
const lavallaOlevat = () => (raaka && raaka.nyt ? [raaka, ...(raaka.toinen && raaka.toinen.nyt && viela(raaka.toinen.nyt.asu) ? [raaka.toinen] : [])] : []);
const tunnusOn = x => x.nyt.asu || x.nyt.nimi;
const kesken = x => !x.oma && !arvioidut.has(x.nyt.nimi);   // odottaa vielä katsojan arviota
// Näkymä valitun asun kannalta: muu koodi lukee data.nyt, data.oma ja data.n tietämättä toisesta.
const paivitaData = () => {
  const x = lavallaOlevat().find(l => tunnusOn(l) === valinta), nimi = data && data.nyt && data.nyt.nimi;
  data = { ...raaka, ...(x ? { nyt: x.nyt, ka: x.ka, n: x.n, sija: x.sija, sijoja: x.sijoja, oma: x.oma } : {}), edellinen: x && x === raaka.toinen ? raaka.lahtenyt : raaka.edellinen };
  if (!data.nyt || data.nyt.nimi !== nimi) { osa.kiitos.hidden = true; pukuViesti = ''; }
};
// Katsojan oma valinta (mallin painallus lavalla).
const valitse = tunnus => {
  const x = lavallaOlevat().find(l => tunnusOn(l) === tunnus);
  if (!x) return;
  valinta = tunnus; paivitaData(); piirra();
};
const ota = saatu => {
  const ennen = lavaTila.split('|')[0];   // uusin asu viime kerralla
  raaka = saatu;
  const l = lavallaOlevat(), nimet = l.map(x => x.nyt.nimi), on = l.map(tunnusOn);
  for (const n of arvioidut) if (!nimet.includes(n)) arvioidut.delete(n);
  lavaTila = on.join('|');
  // Valinta vaihtuu itsestään vain, kun valittu lähti lavalta tai uusi asu tuli ja valittu on jo arvioitu. Kesken olevaa ei viedä alta.
  const nykyinen = l.find(x => tunnusOn(x) === valinta);
  if (!nykyinen || (on[0] !== ennen && !kesken(nykyinen))) valinta = l.length ? tunnusOn([...l].reverse().find(kesken) || l[0]) : null;
  paivitaData();
  piirra();
  if (!data.nyt || listaAuki) haeTulokset();
};

const yhdista = () => {
  if (!paalla) return;
  const oma = virta = new EventSource(OSOITTEET[osoite] + '/virta' + (omaId ? '?id=' + omaId : ''));
  oma.onmessage = ev => { if (oma !== virta) return; let d; try { d = JSON.parse(ev.data); } catch (x) { return; } toimi = true; yhteysvirhe = false; huomio(''); ota(d); };
  oma.onerror = () => {
    if (oma !== virta) return;
    if (!toimi) {   // ensimmäinen yhteys: seuraava osoite heti; jos kumpikaan ei vastaa, kerrotaan syy ja yritetään taas
      oma.close(); osoite = (osoite + 1) % OSOITTEET.length;
      if (osoite) return yhdista();
      yhteysvirhe = true; piirra(); clearTimeout(uusinta); uusinta = setTimeout(yhdista, UUSINTA_MS); return;
    }
    huomio('Yhteys katkesi, yhdistetään…');
    if (oma.readyState === 2) { clearTimeout(uusinta); uusinta = setTimeout(yhdista, UUSINTA_MS); }   // selain ei enää yritä itse
  };
};

// Asun julkinen tunnus nimelle (lavalla oleva tai top-listan rivi); ilman sitä palvelin ratkaisee nimellä.
const tunnus = nimi => (data && data.nyt && data.nyt.nimi === nimi ? data.nyt : tulokset.find(t => t.nimi === nimi) || {}).asu;
const kirjoittaa = () => kohde !== null && osa.teksti.dataset.asu === kohde && osa.teksti.value !== (kommentoidut.get(kohde) || '');
const estetty = async r => r.status === 403 && (await r.json().catch(() => null))?.virhe === 'estetty';
// nimi = lavalla oleva asu, tai Top-listan riviltä mikä tahansa asu (listalta = true: ei kylttiä)
const aanesta = async (arvo, nimi = data && data.nyt && data.nyt.nimi, listalta = false) => {
  if (!nimi) return;
  huomio('');
  const ennen = kohde;
  if (arvo) {   // kenttä tälle asulle heti, ettei seuraavaksi lavalle tuleva vie sitä
    if (kiinni === nimi) kiinni = null;
    if (kirjoittaa() && kohde !== nimi) jonossa = nimi;
    else { if (kohde !== nimi) osa.kiitos.hidden = true; kohde = nimi; jonossa = null; }
  } else if (kohde === nimi && !kirjoittaa()) kohde = null;
  const peru = () => {   // ääni ei mennyt perille: kenttä takaisin, ellei siihen ole jo kirjoitettu
    if (jonossa === nimi) jonossa = null;
    if (arvo && kohde === nimi && !kirjoittaa()) kohde = ennen;
    piirra();
  };
  if (lavallaOlevat().some(x => x.nyt.nimi === nimi)) { if (arvo) arvioidut.add(nimi); else arvioidut.delete(nimi); }   // heti, ettei seuraava numero (esim. "10") jää paneelille ennen palvelimen vastausta
  piirra();
  try {
    const r = await fetch(OSOITTEET[osoite] + '/aani', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: omaId, arvo, nimi, asu: tunnus(nimi), ...(listalta ? { lista: true } : {}) }) });
    if (r.status === 409) { arvioidut.delete(nimi); return peru(); }   // asu ehti vaihtua, virta tuo uuden
    if (await estetty(r)) { arvioidut.delete(nimi); if (paalla) { huomio(ESTETTY); peru(); } return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    if (!paalla) return;
    if (arvo && kylttiPaalla && !listalta) { try { e._roomSessionManager.getSession(HUONE).sendSignMessage(arvo); } catch (x) {} }
    if (raaka.nyt && d.nyt && raaka.nyt.nimi === d.nyt.nimi) { raaka = d; paivitaData(); piirra(); }
    if (!data.nyt || listaAuki) haeTulokset();
  } catch (x) { arvioidut.delete(nimi); if (paalla) { huomio('Ääni ei mennyt perille, yritä uudestaan.'); peru(); } }
};

const lahetaPalaute = async () => {
  const nimi = kohde !== null ? kohde : osa.teksti.dataset.asu;   // asu jonka nimi kentän yllä lukee
  if (!nimi) return;
  const teksti = osa.teksti.value.trim();
  huomio('');
  try {
    const r = await fetch(OSOITTEET[osoite] + '/palaute', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: omaId, nimi, asu: tunnus(nimi), teksti }) });
    if (await estetty(r)) { if (paalla) huomio(ESTETTY); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (!paalla) return;
    kommentoidut.set(nimi, teksti); luonnokset.delete(nimi);
    if (kohde === nimi && osa.teksti.value.trim() !== teksti) return;   // kirjoitus jatkui lähetyksen aikana
    if (osa.teksti.dataset.asu === nimi) osa.teksti.value = teksti;
    if (kohde === nimi || kohde === null) { kohde = jonossa; jonossa = null; }
    osa.teksti.blur(); osa.kiitos.hidden = false; piirra();
  } catch (x) { if (paalla) huomio('Kommentti ei mennyt perille, yritä uudestaan.'); }
};
const lahetaEhdotus = async () => {
  const teksti = osa.ehdotus.value.trim();
  if (!teksti || osa.ehdotusLaheta.disabled) return;
  osa.ehdotusLaheta.disabled = true; osa.ehdotusViesti.textContent = '';   // tuplapainallus ei lähetä kahta
  let viesti = 'Ehdotus ei mennyt perille, yritä uudestaan.';
  try {
    const r = await fetch(OSOITTEET[osoite] + '/ehdotus', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: omaId, teksti }) });
    if (await estetty(r)) viesti = ESTETTY;
    else if (r.ok) { viesti = 'Kiitos!'; if (osa.ehdotus.value.trim() === teksti) osa.ehdotus.value = ''; }
  } catch (x) {}
  if (!paalla) return;
  osa.ehdotusLaheta.disabled = false; osa.ehdotusViesti.textContent = viesti;
};
osa.ehdotus.addEventListener('input', () => { osa.ehdotusViesti.textContent = ''; });
for (const laji of ['keydown', 'keypress', 'keyup']) osa.ehdotus.addEventListener(laji, ev => {
  ev.stopPropagation();
  if (laji === 'keydown' && ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); if (!ev.repeat) lahetaEhdotus(); }
});
osa.teksti.addEventListener('focus', () => { if (kohde === null) kohde = osa.teksti.dataset.asu ?? (data && data.nyt ? data.nyt.nimi : null); osa.kiitos.hidden = true; });
const suljeKentta = () => { kiinni = osa.teksti.dataset.asu ?? null; kohde = jonossa = null; osa.teksti.blur(); piirra(); };
// Näppäily kentässä ei kuplaudu hotellin kuuntelijoille; window-capture-kuuntelijat (mm. pelitila) ohittavat kentän keyboard-block-merkinnästä.
for (const laji of ['keydown', 'keypress', 'keyup']) osa.teksti.addEventListener(laji, ev => {
  ev.stopPropagation();
  if (laji === 'keydown' && ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); if (!ev.repeat) lahetaPalaute(); }
});
const tyhjennaHaku = (fokusoi = false) => {
  hakuTeksti = ''; osa.haku.value = ''; osa.hakuTyhjenna.hidden = true;
  piirraLista();
  if (fokusoi) osa.haku.focus();
};
osa.haku.addEventListener('input', () => {
  hakuTeksti = osa.haku.value;
  osa.hakuTyhjenna.hidden = !hakuTeksti;
  piirraLista();
});
for (const laji of ['keydown', 'keypress', 'keyup']) osa.haku.addEventListener(laji, ev => {
  ev.stopPropagation();
  if (laji === 'keydown' && ev.key === 'Escape' && !ev.isComposing && (hakuTeksti || osa.haku.value)) { ev.preventDefault(); tyhjennaHaku(); }
});

const lopetaYhteys = () => { clearTimeout(uusinta); if (virta) virta.close(); };
const alustaYhteys = () => { lopetaYhteys(); osoite = 0; yhdista(); };
// Pienennettynä virta pysyy auki, joten avattu paneeli näyttää heti lavalla olevan asun. Jos yhteyttä ei saatu, yritetään taas vasta avattaessa.
const sulje = () => { suljettu = window.arvio1161Pieni = true; if (yhteysvirhe) lopetaYhteys(); tyhjennaHahmo(); piirra(); };
const avaa = () => { suljettu = window.arvio1161Pieni = false; if (yhteysvirhe) alustaYhteys(); piirra(); };

juuri.addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.arvo) aanesta(data && data.oma === Number(b.dataset.arvo) ? 0 : Number(b.dataset.arvo));   // oman numeron painallus uudestaan poistaa äänen, kuten Top-listalla (kp 25.12.2026 05:54)
  else if (b === osa.poistaAani) aanesta(0);
  else if (b.dataset.aaniPois) aanesta(0, b.dataset.aaniPois, true);
  else if (b.dataset.aani) { const t = tulokset.find(x => x.nimi === b.dataset.asu); aanesta(t && t.oma === Number(b.dataset.aani) ? 0 : Number(b.dataset.aani), b.dataset.asu, true); }   // oman äänen painaminen peruu
  else if (b.dataset.asu !== undefined) avaaRivi(b.dataset.asu);
  else if (b === osa.x) sulje();
  else if (b === osa.auki) avaa();
  else if (b === osa.laheta) lahetaPalaute();
  else if (b === osa.kenttaKiinni) suljeKentta();
  else if (b === osa.ehdotusLaheta) lahetaEhdotus();
  else if (b === osa.hakuTyhjenna) tyhjennaHaku(true);
  else if (b === osa.salli) window.open(OSOITTEET[0] + '/', '_blank', 'noopener');
  else if (b === osa.uudestaan) alustaYhteys();
  else if (b.dataset.lajittelu) {
    lajittelu = b.dataset.lajittelu;
    try { localStorage.setItem(LAJI_AVAIN, lajittelu); } catch (x) {}
    if (jarjestys) jarjestys = lukitse();
    piirra(); osa.rivit.scrollTop = 0;
  }
  else if (b === osa.listaNappi) { listaAuki = omaAuki || ohjeAuki ? true : !listaAuki; omaKiinni(); ohjeAuki = false; suljeRivi(); piirra(); if (listaAuki) haeTulokset(); }
  else if (b === osa.omaNappi) { if (omaAuki) omaKiinni(); else { omaAuki = true; ohjeAuki = listaAuki = false; suljeRivi(); } piirra(); if (omaAuki) omaPyynto('asut'); }
  else if (b === osa.ohjeNappi) { ohjeAuki = !ohjeAuki; if (ohjeAuki) { omaKiinni(); listaAuki = false; suljeRivi(); } piirra(); }
  else if (b === osa.omaLisaa) omaPyynto('lisää');
  else if (b.dataset.poista !== undefined) omaPyynto('pois', Number(b.dataset.poista));
  else if (b.dataset.versio) {
    versio = b.dataset.versio;
    try { localStorage.setItem(VERSIO_AVAIN, versio); } catch (x) {}
    if (asuTieto) haeAsu(asuTieto.nimi);
    piirra();
  }
  else if (b === osa.kopioi) puvunTeko(figure);
  else if (b === osa.palauta) puvunTeko(null);
  else if (b.dataset.kopioi !== undefined) { if (asuTieto && asuTieto.nimi === b.dataset.kopioi) puvunTeko(asuTieto.figure); }
});
// Klikkaus paneeliin ei mene huoneeseen eikä vie fokusta chat-kentästä.
for (const laji of ['pointerdown', 'mousedown', 'click', 'touchstart', 'wheel']) juuri.addEventListener(laji, ev => ev.stopPropagation(), { passive: true });
juuri.addEventListener('mousedown', ev => { if (ev.target !== osa.teksti && ev.target !== osa.haku && ev.target !== osa.ehdotus) ev.preventDefault(); });

// Kuplan client vie näppäimet chat-kenttään (document, bubble), joten kuunnellaan window-tasolla capture-vaiheessa
// ja pysäytetään vain näppäin joka käytettiin.
const KENTTA = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="dialog"],[aria-modal="true"],[data-kuplafix-keyboard-block="true"]';
const matkalla = nimi => !!annettu && annettu.nimi === nimi;
const nappain = ev => {
  if (ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey || ev.isComposing || !/^[1-5]$/.test(ev.key)) return;
  const syo = () => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  if (ev.repeat && ev.key === syoty) return syo();   // pohjaan jäänyt näppäin ei valu chattiin
  syoty = null;
  if (suljettu || juuri.style.display === 'none' || !(data && data.nyt)) return;
  const arvo = Number(ev.key), nimi = data.nyt.nimi;
  if (data.oma === arvo && !matkalla(nimi) || matkalla(nimi) && annettu.arvo === arvo) return;   // sama arvosana on jo annettu tai matkalla
  const tyhjaChat = el => el.id === CHAT && el.value === '';
  for (const el of [document.activeElement, ev.target]) if (el && el.closest && (el.isContentEditable || el.closest(KENTTA)) && !tyhjaChat(el)) return;
  syo();
  if (ev.repeat) return;
  syoty = ev.key;
  const oma = annettu = { nimi, arvo };
  aanesta(arvo).finally(() => { if (annettu === oma) annettu = null; });
};
window.addEventListener('keydown', nappain, true);

// Nuoli valitun hahmon yllä, kun lavalla on kaksi. Korkeus kuten pelin omassa nimikuplassa (ContextMenuView.tsx): korkein nähty yläreuna,
// joka laskee 3 px ruudussa, ettei nuoli hypi animaation mukana.
let nuolenAsu = null, nuolenKorkeus = 0;
// Elävät kokoelmat: selain pitää ne ajan tasalla, joten dokumentista ei haeta mitään joka ruudulla.
const luokka = c => document.getElementsByClassName(c);
const HUONENAKYMA = luokka('roomView-background'), RAIL = luokka('hud-rail'), ESTELUOKAT = ['nitro-toolbar', 'nitro-chat-input-container', 'hud-room-card', 'hud-room-card__hide', 'hud-room-card__reveal', 'hud-purse'].map(luokka);
const huonekangas = () => { for (const n of HUONENAKYMA) for (const c of n.children) if (c.tagName === 'CANVAS') return c; return null; };
const rektit = elementit => [...new Set(elementit)].map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
const sijoitaNuoli = () => {
  let paikka = '';
  if (!suljettu && juuri.style.display !== 'none' && data && data.nyt && !oikeaNaytos() && lavallaOlevat().length > 1) {
    const f = feikki(data.nyt.asu), cv = f && f.id !== null && huonekangas();
    try {
      const p = cv && e.getRoomObjectScreenLocation(HUONE, f.id, 100, 1), b = p && e.getRoomObjectBoundingRectangle(HUONE, f.id, 100, 1);
      if (b) {
        if (nuolenAsu !== valinta) { nuolenAsu = valinta; nuolenKorkeus = 0; }
        nuolenKorkeus = Math.max(p.y - b.y, nuolenKorkeus - 3);
        const r = cv.getBoundingClientRect();
        paikka = 'translate(' + Math.round(r.left + p.x - 8) + 'px,' + Math.round(r.top + p.y - nuolenKorkeus - 13) + 'px)';   // 8 = nuolen puolikas, 13 = nuolen korkeus ja rako
      }
    } catch (x) {}
  }
  const nakyy = paikka ? '' : 'none';
  if (nuoli.style.display !== nakyy) nuoli.style.display = nakyy;
  if (paikka && nuoli.style.transform !== paikka) nuoli.style.transform = paikka;
};
// Paikka: vasen alakulma alapalkin ja chat-kentän yläpuolella; jos työkalupalkki on vasempana pystypalkkina, sen viereen.
const sijoita = () => {
  if (!paalla) return;
  raf = requestAnimationFrame(sijoita);
  if (raaka && raaka.toinen && lavallaOlevat().map(tunnusOn).join('|') !== lavaTila) ota(raaka);   // edellinen ehti verhon taakse
  sijoitaNuoli();
  if (juuri.style.display === 'none') return;   // piilossa ei myöskään pyöritetä
  if (!suljettu && data && data.nyt) { const oli = figure; paivitaHahmo(); pyorita(); if (figure !== oli) piirraPuku(); }   // asu voi vaihtua vasta virran viestin jälkeen
  if (!suljettu && !osa.lista.hidden) piirraRiviKuva();
  const W = window.innerWidth, H = window.innerHeight;
  const rail = [...RAIL], chat = document.getElementById('toolbar-chat-input-container');
  let vasen = VALI, ala = VALI;
  for (const r of rektit(rail.filter(el => el.classList.contains('is-rail')))) vasen = Math.max(vasen, r.right + VALI);
  const leveys = Math.min(LEVEYS * KOKO, W - vasen - VALI);
  // Esteet (client main-live: hud/HudViews.tsx, hud/Hud.scss): alapalkki, chat-kenttä ja huoneen tietokortti palkin yläpuolella.
  // Pienennettynä kortti on display:none ja tilalla reunakieleke (__reveal); auki sen oikealla puolella on kieleke (__hide).
  // Puhelimella kortti ja kukkaro ovat ylhäällä, jolloin ne rajaavat vain paneelin korkeutta.
  let ylä = 0;
  for (const r of rektit([...rail.filter(el => !el.classList.contains('is-rail')), ...(chat ? [chat] : []), ...ESTELUOKAT.flatMap(k => [...k])])) {
    if (r.left >= vasen + leveys || r.right <= vasen) continue;
    if ((r.top + r.bottom) / 2 > H / 2) ala = Math.max(ala, H - r.top + VALI); else ylä = Math.max(ylä, r.bottom);
  }
  const uusi = { left: vasen + 'px', bottom: ala + 'px', width: suljettu ? 'auto' : leveys + 'px', maxHeight: Math.max(0, H - ala - ylä - VALI) + 'px' };
  for (const k in uusi) if (juuri.style[k] !== uusi[k]) juuri.style[k] = uusi[k];
};

function pois() {
  if (!paalla) return;
  paalla = false;
  naytaLavalla(null);
  omaKiinni();
  cancelAnimationFrame(raf); clearTimeout(uusinta); tyhjennaHahmo();
  if (virta) virta.close();
  window.removeEventListener('keydown', nappain, true);
  juuri.remove(); tyyli.remove(); nuoli.remove();
  if (window.arvio1161 && window.arvio1161.pois === pois) delete window.arvio1161;
}
window.arvio1161 = { pois, valitse };   // valitse(asun tunnus): 1161-naytos.js, kun hahmoa klikataan

yhdista();
raf = requestAnimationFrame(sijoita);
return pois;
