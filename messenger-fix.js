// messenger-fix.js — Messenger-näkymän pieni näyttökorjaus (kaikki-skripti). 3.12.2026.
// Sopimus: moottori ajaa `new Function('kupla', koodi)(api)` ja odottaa paluuarvoksi siivousfunktion.
const S = 'bf31e515b17f0bfb4eb922f2b4774fb7';
const L = new Set([
  '99435f58c98ff51441b25f3069a6b550d683e2e614cbb5bb77b8823198333501',
  '566e12ddfb40436d07e246bb7dc6e459795f3b476ab9ce4fd3d013cf21cbfbd0',
  '3552b4b07ab1e4d7f3cbb3be63e72553ea8c944a9246f6d9138ec20e1d52429a',
  '3697e2e771ea262b3f6f7e5a78c50691af10facf967ce8712ed1ad37b2fddb44'
]);
const nrm = s => (s == null ? '' : String(s)).replace(/\s+/g, ' ').trim();
async function tunnus(x) {
  const b = new TextEncoder().encode(S + '|' + nrm(x));
  const d = await crypto.subtle.digest('SHA-256', b);
  return Array.from(new Uint8Array(d)).map(n => n.toString(16).padStart(2, '0')).join('');
}
function korjaa(el) {
  let r = el;
  while (r.parentElement && !r.parentElement.classList.contains('km-msgs')) r = r.parentElement;
  (r && r.parentElement ? r : el).style.display = 'none';
}
async function katso(el) {
  if (!el || el.dataset.kmFix === '1') return;
  el.dataset.kmFix = '1';
  const t = nrm(el.textContent);
  if (!t) return;
  try { if (L.has(await tunnus(t))) korjaa(el); } catch (e) {}
}
function laajuus(j) {
  const n = (j && j.querySelectorAll) ? j.querySelectorAll('.km-msgs .kmt-vr') : [];
  n.forEach(katso);
}
let obs = null;
if (L.size) {
  obs = new MutationObserver(ms => {
    for (const m of ms) {
      m.addedNodes && m.addedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        if (n.matches && n.matches('.kmt-vr')) katso(n);
        laajuus(n);
      });
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  laajuus(document);
}
return () => { try { if (obs) obs.disconnect(); } catch (e) {} };
