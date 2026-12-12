// Le contrôle « Ma position » utilise la même instance Leaflet sur les trois pages.
let map = null;
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const panel = byId('carte');
  const filter = byId('map-day');
  const airport = byId('map-airport');
  if (typeof PRAGUE_DAYS === 'undefined') return;
  panel.hidden = false;
  if (!window.L) {
    panel.textContent = 'Carte indisponible. Les liens « Itinéraire » restent accessibles dans le programme.';
    return;
  }

  // Coordonnées géographiques indépendantes du plan dessiné. Plusieurs visites
  // peuvent partager un lieu et une promenade peut comporter plusieurs lieux.
  const places = [
    ['kaprova', 'Kaprova 13', 50.08807, 14.41869],
    ['oldtown', 'Place de la Vieille-Ville', 50.08756, 14.42090],
    ['oldtown', 'Horloge astronomique', 50.08711, 14.42069],
    ['oldtown', 'Notre-Dame du Týn', 50.08773, 14.42269],
    ['oldtown', 'Monument à Jan Hus', 50.08773, 14.42112],
    ['maitrea', 'Maitrea', 50.08839, 14.42245],
    ['bridge', 'Pont Charles', 50.08650, 14.41140],
    ['malostranska', 'Métro Malostranská', 50.09081, 14.40963, 'Sortie du métro, près de la fontaine.'],
    ['castle', 'Château de Prague', 50.09023, 14.39960, 'Rendez-vous avec le guide au métro Malostranská.'],
    ['castle', 'Cathédrale Saint-Guy', 50.09088, 14.40054],
    ['castle', 'Ancien palais royal', 50.09054, 14.40175],
    ['castle', 'Basilique Saint-Georges', 50.09115, 14.40241],
    ['castle', 'Ruelle d’Or', 50.09197, 14.40389],
    ['nerudova', 'Vegan’s Prague · Nerudova 36', 50.08858, 14.39825],
    ['nicholas', 'Saint-Nicolas de Malá Strana', 50.08810, 14.40380],
    ['kampa', 'Mur John Lennon', 50.08624, 14.40695],
    ['kampa', 'Čertovka · moulin du Grand Prieuré', 50.08625, 14.40759],
    ['kampa', 'Île de Kampa', 50.08460, 14.40840],
    ['j1_6', 'Tours de Malá Strana', 50.08724, 14.40684],
    ['j1_6', 'Tour de la Vieille-Ville', 50.08622, 14.41364],
    ['lehka', 'Lehká Hlava', 50.08409, 14.41451],
    ['smetana', 'Maison municipale · salle Smetana', 50.08770, 14.42772],
    ['louvre', 'Café Louvre', 50.08207, 14.41873],
    ['kafka', 'Tête de Franz Kafka', 50.08166, 14.42082],
    ['moto-meeting', 'Accueil du trike', 50.07982, 14.42629, 'Štěpánská 622/36, à l’intérieur du passage.'],
    ['moto-tour', 'Garage du trike', 50.08037, 14.42612, 'Štěpánská 55. Passer d’abord à l’agence au 36.'],
    ['ujezd', 'Újezd · station basse', 50.08263, 14.40346],
    ['petrin', 'Tour de Petřín', 50.08351, 14.39510],
    ['cruise', 'Prague Boats · jetée 4', 50.09196, 14.41652, 'Quai près du pont Čech. Repère approximatif, suivre les panneaux vers la jetée 4.'],
    ['marina', 'Marina Ristorante', 50.08914, 14.41381],
    ['josefov', 'Josefov · synagogue Pinkas', 50.08917, 14.41707],
    ['josefov', 'Ancien cimetière juif', 50.08993, 14.41544],
    ['josefov', 'Synagogue espagnole', 50.09028, 14.42083],
    ['josefov', 'Synagogue Vieille-Nouvelle', 50.09008, 14.41862],
    ['airport', 'Aéroport de Prague · terminal 2', 50.10530, 14.26705]
  ].map(([key, name, lat, lng, note]) => ({key, name, point: L.latLng(lat, lng), note, visits: []}));

  const node = (tag, cls, label) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = label;
    return el;
  };
  const labels = PRAGUE_DAYS.map(day => day.day.split(' ').slice(0, 2).join(' '));
  const links = new Map();
  PRAGUE_DAYS.forEach((day, i) => {
    const option = node('option', '', labels[i]);
    option.value = String(i);
    filter.append(option);
    const steps = day.steps.slice();
    if (i === 0) steps.unshift({id: 'vol-aller', place: 'airport', time: 'Arrivée à 14:45'});
    if (i === 3) steps.push({id: 'vol-retour', place: 'airport', time: 'Vol à 16:45'});
    for (const step of steps) {
      const key = step.place === 'petrin-transfer' ? 'cruise' : step.place;
      for (const place of places) {
        if (place.key !== key && place.key !== step.id) continue;
        place.visits.push({day: i, step});
        if (!links.has(step.id)) links.set(step.id, {day: i, place});
      }
    }
  });

  map = L.map('map', {scrollWheelZoom: false, zoomAnimation: false, markerZoomAnimation: false, zoomSnap: 0.25});
  window.praguePlan(map, L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '© OpenStreetMap contributors'
  }));
  const pins = L.layerGroup().addTo(map);
  const terminal = places.find(p => p.key === 'airport');
  let visible = [];
  let selected = null;
  const included = visit => filter.value === 'all' || visit.day === Number(filter.value);
  const padding = {paddingTopLeft: [28, 82], paddingBottomRight: [28, 38], animate: false};

  function popup(place) {
    const content = node('div', 'place-detail', '');
    content.append(node('strong', 'popup-title', place.name));
    if (place.note) content.append(node('p', 'popup-note', place.note));
    const visits = place.visits.filter(included);
    for (const {day, step} of visits) {
      const btn = node('button', 'popup-step', labels[day] + ' · ' + step.time);
      if (visits.length === 1) btn.append(node('small', '', 'Voir l’étape'));
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Voir l’étape du ' + labels[day] + ' · ' + step.time);
      btn.addEventListener('click', () => {
        const card = byId('etape-' + step.id);
        card.open = true;
        map.closePopup();
        card.querySelector('summary').focus({preventScroll: true});
        card.scrollIntoView({block: 'start'});
      });
      content.append(btn);
    }
    const route = node('a', 'popup-route', 'Itinéraire ↗');
    const destination = place.key === 'cruise' ? 'Prague Boats, Dvořákovo nábřeží, Pier 4, Prague' :
      place.point.lat + ',' + place.point.lng;
    route.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination);
    route.target = '_blank';
    route.rel = 'noopener noreferrer';
    content.append(route);
    return content;
  }

  function show(place) {
    map.closePopup();
    selected = place;
    map.setView(place.point, Math.max(map.getZoom(), 18), {animate: false});
    draw();
    L.popup({
      maxWidth: Math.min(255, map.getSize().x - 65), maxHeight: map.getSize().y - 138, minWidth: 130,
      autoPanPaddingTopLeft: [6, 56], autoPanPaddingBottomRight: [6, 18],
      offset: [0, -11]
    }).setLatLng(place.point).setContent(popup(place)).openOn(map);
  }

  // Regrouper les repères trop proches à l'écran sans déplacer les lieux eux-mêmes.
  function groups() {
    const result = visible.map(p => ({items: [p], xy: map.project(p.point)}));
    for (let i = 0; i < result.length; i++) {
      const a = result[i];
      for (let j = i + 1; j < result.length; j++) {
        const b = result[j];
        if (a.xy.distanceTo(b.xy) >= 36 || map.getZoom() === map.getMaxZoom()) continue;
        a.xy = a.xy.multiplyBy(a.items.length).add(b.xy.multiplyBy(b.items.length))
          .divideBy(a.items.length + b.items.length);
        a.items.push(...b.items);
        result.splice(j, 1);
        i = -1;
        break;
      }
    }
    return result;
  }

  function draw() {
    pins.clearLayers();
    for (const {items, xy} of groups()) {
      const multiple = items.length > 1;
      const title = multiple ? 'Zoomer sur ' + items.length + ' lieux' : items[0].name;
      const style = multiple ? ' group' : items[0] === selected ? ' selected' : '';
      const icon = L.divIcon({className: 'stop-pin' + style, iconSize: [36, 36],
        html: '<span>' + (multiple ? items.length : '') + '</span>'});
      const pin = L.marker(map.unproject(xy), {title, icon, riseOnHover: true}).addTo(pins);
      pin.getElement().setAttribute('aria-label', title);
      pin.on('click', () => {
        if (!multiple) return show(items[0]);
        map.closePopup();
        const bounds = L.latLngBounds(items.map(p => p.point));
        map.fitBounds(bounds, {...padding, maxZoom: 18});
      });
    }
  }
  function overview() {
    selected = null;
    map.closePopup();
    visible = places.filter(place => place.visits.some(included));
    airport.hidden = !visible.includes(terminal);
    byId('place-count').textContent = visible.length + ' lieux';
    const downtown = visible.filter(p => p !== terminal);
    map.fitBounds(downtown.map(p => p.point), {...padding, maxZoom: 16});
    draw();
  }

  filter.addEventListener('change', overview);
  byId('map-center').addEventListener('click', overview);
  airport.addEventListener('click', () => show(terminal));
  map.on('popupclose', () => {
    selected = null;
    panel.querySelector('.stop-pin.selected')?.classList.remove('selected');
  });
  byId('map-tab').hidden = false;
  for (const [id, {day, place}] of links) {
    const actions = document.querySelector('#etape-' + id + ' .actions');
    if (!actions) continue;
    const link = node('a', 'on-map', 'Voir sur la carte');
    link.href = '#carte';
    link.addEventListener('click', () => {
      filter.value = String(day);
      overview();
      show(place);
    });
    actions.append(link);
  }
  overview();
  map.on('zoomend', draw);
})();
