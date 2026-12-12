'use strict';
// Le périmètre et les caches sont réservés au carnet de Prague.
const ROOT = new URL('./', self.location.href);
const EDITION = '20261212-a';
const SHELL = 'prague-a-deux-shell-' + EDITION;
const DATA = 'prague-a-deux-streets-v1';
const local = file => new URL(file, ROOT).href;
const streetsURL = local('rues-prague.json');
const FILES = [
  'mobile.html', 'mobile.js', 'itinerary.js', 'guide.js', 'program-map.js', 'program-map.css',
  'map-location.js', 'map-location.css', 'leaflet.js', 'leaflet.css', 'leaflet-LICENSE.txt',
  'offline.js', 'offline.css', 'city-map.js', 'restaurants.html', 'bars.html', 'decouvertes.html',
  'index.html', 'style.css', 'app.js', 'overview-lock.js', 'assets/prague-map.webp',
  'credits-photos.html', 'carte-credits.html', 'manifest.webmanifest', 'prague-icon.png', 'prague-icon.svg'
].map(local);
const allow = new Set(FILES);
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // Installation atomique : une mise à jour interrompue garde la version précédente.
    await cache.addAll(FILES.map(url => new Request(url, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const key of await caches.keys()) {
      if (key.startsWith('prague-a-deux-shell-') && key !== SHELL) await caches.delete(key);
    }
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
  // Les variantes ?v=, ?visite= et les raccourcis iOS utilisent les mêmes fichiers.
  const key = url.pathname === ROOT.pathname ? local('index.html') : url.origin + url.pathname;
  if (!allow.has(key) && key !== streetsURL) return;
  event.respondWith((async () => {
    const cache = await caches.open(key === streetsURL ? DATA : SHELL);
    const hit = await cache.match(key);
    if (hit) return hit;
    if (key === streetsURL) return new Response('[]', {headers:{'Content-Type':'application/json'}});
    const response = await fetch(request);
    if (response.ok && !response.redirected) await cache.put(key, response.clone()).catch(() => {});
    return response;
  })());
});

// Extrait de voies nommées © contributeurs OpenStreetMap, ODbL 1.0.
// Le fichier source est figé. Seules les rues du séjour sont conservées.
// Aucun appel de préchargement aux serveurs de tuiles cartographiques.
const sources = [
  'https://raw.githubusercontent.com/krystofskala/prague-tracking/d44429b56f498156a3a404da788ad45f1c22d0ac/App/Resources/prague_streets.json',
  'https://cdn.jsdelivr.net/gh/krystofskala/prague-tracking@d44429b56f498156a3a404da788ad45f1c22d0ac/App/Resources/prague_streets.json'
];
function extractStreets(data) {
  const nodes = new Map(), roads = [];
  if (!Array.isArray(data.elements)) throw Error('Format géographique inconnu');
  for (const e of data.elements) {
    if (e.type !== 'node') continue;
    const {lat, lon} = e;
    if ((lat > 50.054 && lat < 50.117 && lon > 14.35 && lon < 14.47) ||
        (lat > 50.092 && lat < 50.119 && lon > 14.24 && lon <= 14.35)) {
      nodes.set(e.id, [Math.round(lat * 1e5), Math.round(lon * 1e5)]);
    }
  }
  for (const way of data.elements) {
    if (way.type !== 'way' || !way.tags?.name) continue;
    let line = [way.tags.name];
    for (const id of way.nodes) {
      const node = nodes.get(id);
      if (node) line.push(...node);
      else {
        if (line.length >= 5) roads.push(line);
        line = [way.tags.name];
      }
    }
    if (line.length >= 5) roads.push(line);
  }
  if (roads.length < 200 || !roads.some(r => r[0] === 'Kaprova')) throw Error('Extrait incomplet');
  return roads;
}
let preparing;
async function saveStreets() {
  const cache = await caches.open(DATA);
  if (await cache.match(streetsURL)) return true;
  for (const url of sources) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch(url, {signal: controller.signal, credentials:'omit', referrerPolicy:'no-referrer'});
      if (!response.ok) continue;
      const roads = extractStreets(await response.json());
      await cache.put(streetsURL, new Response(JSON.stringify(roads), {headers:{'Content-Type':'application/json;charset=utf-8'}}));
      return true;
    } catch { /* Essayer le miroir, tout en conservant le plan simplifié. */ }
    finally { clearTimeout(timeout); }
  }
  return false;
}
self.addEventListener('message', event => {
  if (event.data !== 'prepare' && event.data !== 'check') return;
  const port = event.ports[0];
  if (!port) return;
  event.waitUntil((async () => {
    try {
      const shell = await caches.open(SHELL);
      const keys = new Set((await shell.keys()).map(req => req.url));
      const missing = FILES.filter(url => !keys.has(url));
      if (missing.length && event.data === 'prepare') await shell.addAll(missing);
      else if (missing.length) throw Error('Programme incomplet');
      const saved = !!(await (await caches.open(DATA)).match(streetsURL));
      if (saved || event.data === 'check') {
        port.postMessage({shell:true, streets:saved, done:true});
        return;
      }
      port.postMessage({shell:true, streets:false, done:false});
      if (!preparing) preparing = saveStreets().finally(() => { preparing = null; });
      const streets = await preparing;
      port.postMessage({shell:true, streets, done:true});
    } catch { port.postMessage({shell:false, streets:false, done:true}); }
  })());
});
