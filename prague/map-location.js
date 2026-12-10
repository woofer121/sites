// Les cartes des restaurants et des bars partagent cette commande Leaflet.
(function addLocationControl(map) {
  if (!map) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'locate-me';
  button.innerHTML = '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/></svg><span>Ma position</span>';
  const label = button.querySelector('span');
  const control = L.control({position: 'topright'});
  control.onAdd = () => {
    L.DomEvent.disableClickPropagation(button);
    return button;
  };
  control.addTo(map);

  const info = document.createElement('div');
  info.className = 'location-info';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.textContent = 'Arrêter';
  stop.setAttribute('aria-label', 'Arrêter la localisation');
  stop.hidden = true;
  info.append(status, stop);
  map.getContainer().before(info);

  let watchId = null;
  let marker, accuracy;
  let session = 0;

  function reset(message = '') {
    session++;
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    marker?.remove();
    accuracy?.remove();
    marker = accuracy = null;
    button.disabled = false;
    label.textContent = 'Ma position';
    stop.hidden = true;
    status.textContent = message;
  }

  function center() {
    map.closePopup();
    map.setView(marker.getLatLng(), Math.max(15, map.getZoom()), {animate: false});
  }

  function showPosition({coords}) {
    const point = [coords.latitude, coords.longitude];
    const radius = Math.max(1, Math.round(coords.accuracy));
    if (!marker) {
      accuracy = L.circle(point, {
        radius, color: '#1672e8', weight: 1, fillOpacity: 0.09, interactive: false
      }).addTo(map).bringToBack();
      // Garder le point au-dessus des adresses, même après un changement de filtre.
      marker = L.circleMarker(point, {
        pane: 'markerPane', radius: 8, color: 'white', weight: 3,
        fillColor: '#0969e8', fillOpacity: 1, interactive: false
      }).addTo(map);
      button.disabled = false;
      label.textContent = 'Recentrer';
      center();
    } else {
      marker.setLatLng(point);
      accuracy.setLatLng(point).setRadius(radius);
    }
    status.textContent = 'Ma position · précision ± ' + radius + ' m';
  }

  button.addEventListener('click', () => {
    if (marker) return center();
    if (watchId !== null) return;
    if (!navigator.geolocation) {
      reset('Localisation indisponible dans ce navigateur. Essayez dans Safari.');
      return;
    }
    button.disabled = true;
    label.textContent = 'Recherche…';
    stop.hidden = false;
    status.textContent = 'Recherche de votre position…';
    const current = ++session;
    try {
      watchId = navigator.geolocation.watchPosition(
        position => { if (current === session) showPosition(position); },
        error => {
          if (current !== session) return;
          if (error.code === 1) {
            reset('Accès refusé. Autorisez la localisation pour ce site et votre navigateur, puis réessayez.');
          } else if (error.code === 3) {
            reset('Délai dépassé. Touchez « Ma position » pour réessayer.');
          } else {
            reset('Position indisponible. Vérifiez que la localisation est activée, puis réessayez.');
          }
        },
        {enableHighAccuracy: true, timeout: 15000, maximumAge: 5000}
      );
    } catch {
      reset('Localisation bloquée. Vérifiez les autorisations de votre navigateur.');
    }
  });

  stop.addEventListener('click', () => reset());
  window.addEventListener('pagehide', () => reset());
})(map);
