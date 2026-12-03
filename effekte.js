// =====================================================================
// Effekte: kleine Bewegungen für das Aussehen (Lichtkegel auf den Kacheln,
// leichte Tiefenwirkung im Titelbild). Rein optisch – keine Daten, kein Netz.
// Bei „Bewegung reduzieren“ (Systemeinstellung) und auf Touch-Geräten bleibt alles ruhig.
// =====================================================================

'use strict';

function starteEffekte() {
  const ruhig = window.matchMedia('(prefers-reduced-motion: reduce)');
  const maus = window.matchMedia('(hover: hover) and (pointer: fine)');
  if (ruhig.matches || !maus.matches) return;

  // Lichtkegel folgt dem Mauszeiger auf den Menü-Kacheln (CSS liest --mx/--my)
  document.querySelectorAll('a.menue-kachel').forEach((kachel) => {
    kachel.addEventListener('pointermove', (ereignis) => {
      const r = kachel.getBoundingClientRect();
      kachel.style.setProperty('--mx', `${ereignis.clientX - r.left}px`);
      kachel.style.setProperty('--my', `${ereignis.clientY - r.top}px`);
    });
  });

  // Titelbild bewegt sich leicht mit der Maus (Werte −1 … 1, CSS rechnet daraus die Verschiebung)
  const held = document.querySelector('.held');
  if (held) {
    let geplant = false;
    let px = 0;
    let py = 0;
    held.addEventListener('pointermove', (ereignis) => {
      const r = held.getBoundingClientRect();
      px = ((ereignis.clientX - r.left) / r.width) * 2 - 1;
      py = ((ereignis.clientY - r.top) / r.height) * 2 - 1;
      if (geplant) return;
      geplant = true;
      requestAnimationFrame(() => {
        held.style.setProperty('--px', px.toFixed(3));
        held.style.setProperty('--py', py.toFixed(3));
        geplant = false;
      });
    });
    held.addEventListener('pointerleave', () => {
      held.style.setProperty('--px', '0');
      held.style.setProperty('--py', '0');
    });
  }
}

document.addEventListener('DOMContentLoaded', starteEffekte);
