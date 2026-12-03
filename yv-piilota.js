// yv-piilota.js — "kaikki"-huoneskripti (rekisteröity huoneet.json "kaikki".skriptit). Piilottaa nimetyt YV-kuplat
//   JOKAISEN clientin näkymästä (myös vastaanottajan), kun client ajaa huone-efektit-moottorin. kp 3.12.2026.
// SISÄLTÄÄ VAIN HASHIT — ei viestitekstiä, joten skriptin lukeminen ei paljasta viestejä. Salt julkinen; silti
//   pitkän uniikin lauseen hashia ei voi kääntää takaisin, vain vahvistaa jo arvatun lauseen.
// 🔴 RAJA: client-piilotus on KOSMEETTINEN. Viestit jäävät palvelimelle (messenger_private_messages + chatlogs_private),
//   ja teksti lähetetään clientille ennen piilotusta (devtools/aiempi loki näkee sen). Aito poisto = palvelimen rivien poisto.
// Sopimus: moottori ajaa `new Function('kupla', koodi)(api)` ja odottaa paluuarvoksi dispose-funktion.
const SALT = 'bf31e515b17f0bfb4eb922f2b4774fb7';
const BLOCKED = new Set([
  // kp 3.12.2026 10:28 __yvHashPick(7,8,9,10) — 4 viestiä, ei tekstiä. Salattu SHA-256 (SALT yllä).
  '99435f58c98ff51441b25f3069a6b550d683e2e614cbb5bb77b8823198333501',
  '566e12ddfb40436d07e246bb7dc6e459795f3b476ab9ce4fd3d013cf21cbfbd0',
  '3552b4b07ab1e4d7f3cbb3be63e72553ea8c944a9246f6d9138ec20e1d52429a',
  '3697e2e771ea262b3f6f7e5a78c50691af10facf967ce8712ed1ad37b2fddb44'
]);
const norm = s => (s == null ? '' : String(s)).replace(/\s+/g, ' ').trim();
async function sha(text) {
  const buf = new TextEncoder().encode(SALT + '|' + norm(text));
  const d = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function piilotaRivi(span) {
  let rivi = span;
  while (rivi.parentElement && !rivi.parentElement.classList.contains('km-msgs')) rivi = rivi.parentElement;
  (rivi && rivi.parentElement ? rivi : span).style.display = 'none';
}
async function kasittele(span) {
  if (!span || span.dataset.yvTark === '1') return;
  span.dataset.yvTark = '1';
  const t = norm(span.textContent);
  if (!t) return;
  try { if (BLOCKED.has(await sha(t))) piilotaRivi(span); } catch (e) { /* crypto.subtle puuttuu -> ohi */ }
}
function pyyhi(juuri) {
  const nodet = (juuri && juuri.querySelectorAll) ? juuri.querySelectorAll('.km-msgs .kmt-vr') : [];
  nodet.forEach(kasittele);
}
let obs = null;
if (BLOCKED.size) {
  obs = new MutationObserver(muts => {
    for (const m of muts) {
      m.addedNodes && m.addedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        if (n.matches && n.matches('.kmt-vr')) kasittele(n);
        pyyhi(n);
      });
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  pyyhi(document);                      // alkupyyhkäisy jo auki oleville säikeille
}
return () => { try { if (obs) obs.disconnect(); } catch (e) {} };
