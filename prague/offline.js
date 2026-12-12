(() => {
  'use strict';
  const mobile = document.querySelector('.program-panel');
  const box = document.createElement('div');
  box.className = 'net-box';
  box.innerHTML = '<div class="net-row"><span role="status" class="net-status">Préparation hors ligne…</span><button type="button" class="net-retry" hidden>Réessayer</button><button type="button" class="net-toggle" hidden>Plan hors ligne</button></div>';
  if (mobile) mobile.append(box);
  else if (document.querySelector('.map-wrap, .map-panel')) document.querySelector('.map-wrap, .map-panel').append(box);
  else document.querySelector('.site-footer')?.prepend(box);
  const text = box.querySelector('.net-status');
  const retry = box.querySelector('.net-retry');
  const toggle = box.querySelector('.net-toggle');
  let activeMap, online, plan, forced = false, autoFallback = false;
  let shell = false, streets = false, preparing = false, rows;
  let serial = 0, pending, limit;
  const manual = () => forced || autoFallback || !navigator.onLine;
  function refresh() {
    const off = manual();
    document.body.classList.toggle('local-mode', off);
    if (activeMap) {
      if (off && activeMap.hasLayer(online)) online.remove();
      if (!off && !activeMap.hasLayer(online)) online.addTo(activeMap);
      toggle.hidden = !navigator.onLine;
      toggle.textContent = off ? 'Plan en ligne' : 'Plan hors ligne';
      toggle.setAttribute('aria-pressed', String(off));
    }
    const ready = shell && streets;
    box.dataset.ready = String(ready);
    retry.hidden = ready || preparing || !navigator.onLine;
    if (ready) text.textContent = off ? 'Hors ligne · rues enregistrées' : 'Prêt hors ligne';
    else if (shell) text.textContent = preparing ? 'Programme prêt · chargement des rues…' : 'Programme prêt · plan simplifié';
    else text.textContent = preparing ? 'Préparation hors ligne…' : 'Hors ligne non préparé';
  }
  window.praguePlan = (map, tileLayer) => {
    activeMap = map;
    online = tileLayer;
    map.setMaxZoom(online.options.maxZoom || 19);
    plan = window.drawCityMap(map);
    if (rows) plan.setRoads(rows);
    // Le plan local reste visible derrière une carte en ligne qui tarde à charger.
    let errors = 0;
    online.on('tileload', () => { errors = 0; });
    online.on('tileerror', () => {
      if (++errors >= 3 && !manual()) { autoFallback = true; refresh(); }
    });
    refresh();
  };
  toggle.addEventListener('click', () => {
    forced = !manual();
    autoFallback = false;
    refresh();
  });
  async function prepare() {
    const id = ++serial;
    pending?.close();
    clearTimeout(limit);
    preparing = true;
    refresh();
    function finish() {
      if (id !== serial) return;
      clearTimeout(limit);
      pending?.close();
      preparing = false;
      refresh();
    }
    limit = setTimeout(finish, 115000);
    try {
      if (!('serviceWorker' in navigator) || !('caches' in window)) throw Error('Cache indisponible');
      const sw = navigator.serviceWorker;
      if (!sw.controller) await sw.register('./sw.js', {scope:'./', updateViaCache:'none'});
      else if (navigator.onLine) sw.register('./sw.js', {scope:'./', updateViaCache:'none'}).catch(() => {});
      const registration = await sw.ready;
      if (id !== serial) return;
      const channel = new MessageChannel();
      pending = channel.port1;
      pending.onmessage = async event => {
        if (id !== serial) return;
        shell = event.data.shell;
        if (event.data.streets) {
          try {
            const data = await (await caches.open('prague-a-deux-streets-v1')).match(new URL('./rues-prague.json', location.href).href);
            const roads = await data.json();
            if (id !== serial) return;
            if (roads.length) {
              rows = roads;
              plan?.setRoads(rows);
              streets = true;
            }
          } catch { streets = false; }
        }
        if (event.data.done) finish();
        else refresh();
      };
      registration.active.postMessage(navigator.onLine ? 'prepare' : 'check', [channel.port2]);
    } catch { finish(); }
  }
  window.addEventListener('online', () => { autoFallback = false; refresh(); prepare(); });
  window.addEventListener('offline', () => { refresh(); prepare(); });
  window.addEventListener('pageshow', e => { if (e.persisted) prepare(); });
  retry.addEventListener('click', prepare);
  prepare();
})();
