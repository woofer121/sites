#!/usr/bin/env bash
# Render's static CDN applies redirects only when no file exists at that path.
# This runs ONLY in the old DASOCO Render build checkout, never on o2switch.
# Every listed path was confirmed to return HTTP 200 on https://dasoco.fr/.
# Keep index.html (Render does not support a root redirect), assets, videos,
# private/admin and other unverified paths unchanged. No source deletion/push.
set -euo pipefail
test "${DASOCO_RENDER_REDIRECT_BUILD:-}" = 1
test -f dasoco/index.html
for path in \
  confidentialite.html \
  demonstrations.html \
  methode.html \
  demos/cartographie-besoins.html \
  demos/declaration-incident.html \
  demos/devis-chantier.html \
  demos/generateur-devis.html \
  demos/gestion-commerciale.html \
  demos/mini-gmao.html \
  demos/simulateur-temps.html \
  demos/suivi-demandes.html \
  demos/tableau-de-bord.html \
  conseils/application-metier-sur-mesure.html \
  conseils/application-suivi-interventions.html \
  conseils/automatisation-taches-entreprise.html \
  conseils/creation-application-web-entreprise.html \
  conseils/developpement-logiciel-metier-devis.html \
  conseils/index.html \
  conseils/logiciel-maintenance-sur-mesure.html \
  conseils/outil-declaration-incident.html \
  conseils/portail-client-sur-mesure.html \
  conseils/remplacer-fichiers-excel-par-application.html \
  conseils/tableau-de-bord-entreprise-sur-mesure.html; do
  test -f "dasoco/$path"
done
for path in \
  confidentialite.html \
  demonstrations.html \
  methode.html \
  demos/cartographie-besoins.html \
  demos/declaration-incident.html \
  demos/devis-chantier.html \
  demos/generateur-devis.html \
  demos/gestion-commerciale.html \
  demos/mini-gmao.html \
  demos/simulateur-temps.html \
  demos/suivi-demandes.html \
  demos/tableau-de-bord.html \
  conseils/application-metier-sur-mesure.html \
  conseils/application-suivi-interventions.html \
  conseils/automatisation-taches-entreprise.html \
  conseils/creation-application-web-entreprise.html \
  conseils/developpement-logiciel-metier-devis.html \
  conseils/index.html \
  conseils/logiciel-maintenance-sur-mesure.html \
  conseils/outil-declaration-incident.html \
  conseils/portail-client-sur-mesure.html \
  conseils/remplacer-fichiers-excel-par-application.html \
  conseils/tableau-de-bord-entreprise-sur-mesure.html; do
  rm -- "dasoco/$path"
done
echo 'Legacy Render output prepared for path-preserving CDN redirects.'
