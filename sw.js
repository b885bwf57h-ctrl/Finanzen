// =====================================================================
// Service Worker: macht die App offline nutzbar und installierbar.
//
// Nur die eigenen Dateien der App werden zwischengespeichert – niemals Finanzdaten
// (die liegen im localStorage) und niemals Abrufe an Eurostat, EZB oder Kursanbieter.
// Strategie „zuerst Netz“: Online gibt es immer die neueste Version, offline die gespeicherte.
// =====================================================================

'use strict';

const CACHE_NAME = 'finanzplaner-app-v2';
const APP_DATEIEN = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './inflationsdaten.js', './livedaten.js', './diagramme.js', './effekte.js', './app.js', './erfassung.js', './sparen.js',
  './analyse.js', './marktdaten.js', './kursdiagramm.js', './investieren.js',
  './vwldaten.js', './vwlanalyse.js', './volkswirtschaft.js', './vwlmodelle.js', './planlogik.js', './investmentplan.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
  './bilder/hero.jpg', './bilder/finanzstatus.jpg', './bilder/sparen.jpg', './bilder/investieren.jpg',
  './bilder/volkswirtschaft.jpg', './bilder/plan.jpg',
];

self.addEventListener('install', (ereignis) => {
  ereignis.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(APP_DATEIEN)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ereignis) => {
  ereignis.waitUntil(caches.keys()
    .then((namen) => Promise.all(namen.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (ereignis) => {
  const anfrage = ereignis.request;
  // Nur eigene Dateien behandeln; Datenabrufe ins Internet laufen unverändert am Service Worker vorbei
  if (anfrage.method !== 'GET' || new URL(anfrage.url).origin !== self.location.origin) return;
  ereignis.respondWith(
    fetch(anfrage)
      .then((antwort) => {
        if (antwort.ok) { const kopie = antwort.clone(); caches.open(CACHE_NAME).then((c) => c.put(anfrage, kopie)); }
        return antwort;
      })
      .catch(() => caches.match(anfrage, { ignoreSearch: true }).then((treffer) => treffer || caches.match('./index.html'))),
  );
});
