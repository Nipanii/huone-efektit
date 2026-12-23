// ==UserScript==
// @name         :hidechat (kp)
// @namespace    https://re-lab.local/kupla
// @match        https://kupla.cc/*
// @run-at       document-idle
// @grant        none
// @version      1.0.0
// @description  :hidechat piilottaa puhekuplat omasta näkymästä kuvia varten, sama komento tuo ne takaisin. Robon herätyslaput pois. kp 24.12. 01:20
// @author       re-lab
// ==/UserScript==

(() => {
  'use strict';

  const VERSIO = '1.0.0';
  if (window.__kuplaHidechat && typeof window.__kuplaHidechat.pois === 'function') {
    try { window.__kuplaHidechat.pois(); } catch (e) { console.warn('[hidechat] vanhan purku', e); }
  }

  // Läpinäkyvyys eikä display: kuplien paikat lasketaan niiden mitoista, joten ne ovat oikeilla paikoillaan kun chat palaa.
  // 3D-näkymä käyttää samoja kuplia, joten sama sääntö riittää sielläkin. Tila ei säily sivun latauksen yli.
  const LUOKKA = 'kp-hidechat';
  const tyyli = document.createElement('style');
  tyyli.textContent = `html.${LUOKKA} .nitro-chat-widget { opacity: 0 !important; }
    html.${LUOKKA} .nitro-chat-widget, html.${LUOKKA} .nitro-chat-widget * { pointer-events: none !important; }`;
  document.head.appendChild(tyyli);

  const juuri = document.documentElement;
  const vaihda = () => juuri.classList.toggle(LUOKKA) ? 'Chat piilossa. :hidechat tuo sen takaisin.' : 'Chat näkyy taas.';

  // Komennot-lisäosa sieppaa rekisteröidyn komennon ennen chattia: mitään ei lähde huoneeseen.
  (window.kuplaKomennotJono = window.kuplaKomennotJono || []).push([['hidechat'], vaihda, 'piilota tai näytä puhekuplat (vain sinulle)', 'Hidechat']);

  // kp 24.12. 01:20 "ja nää vois piilottaa mun clientist": ohjaimen herätyslaput (🔥 ja 🧠) pois kerran, asetus on ohjaimen oma.
  try {
    if (!localStorage.getItem('kp.kuumat-pois')) { localStorage.setItem('ohj-kuumat', 'off'); localStorage.setItem('kp.kuumat-pois', '1'); }
  } catch (e) { console.warn('[hidechat] herätyslaput', e); }

  window.__kuplaHidechat = { versio: VERSIO, vaihda, pois: () => { juuri.classList.remove(LUOKKA); tyyli.remove(); delete window.__kuplaHidechat; } };
})();
