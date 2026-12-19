# Métro, tramways et téléphériques de l'Algérie (OpenStreetMap)

Publie la donnée `transports-urbains-algerie` : le tracé, les stations et la longueur de chaque ligne de métro, de
tramway et de téléphérique, d'après OpenStreetMap.

Le robot OpenStreetMap (`scripts/osm/`) ne publie que des points : les lignes ont donc leur propre robot, en Python
avec pyosmium comme `scripts/routes/`, dont il reprend la grille des communes, le téléchargement et l'allègement du
tracé.

- **Source** : extrait Geofabrik de l'Algérie (≈ 300 Mo, sans clé ; **jamais Overpass**). Geofabrik est refusé par le
  proxy des sessions cloud : le robot ne tourne que dans GitHub Actions, essai local avec `--pbf` sur un extrait.
- **Lecture** en deux passages : (1) relations `route=subway|tram|light_rail|monorail` et leurs `route_master` ;
  (2) nœuds et voies `railway`, `aerialway`, `public_transport`, `station` (tracés, téléphériques
  `aerialway=cable_car|gondola|mixed_lift`, stations).
- **Une ligne** = un `route_master`, sinon les relations de même mode, réseau et `ref`, sinon toutes les relations d'un
  mode dans une wilaya. **Longueur** = plus long trajet dans un sens (les deux voies d'un tramway ne comptent pas double).
  Une wilaya qui a des voies de tram ou de métro (sans `service`) mais aucune relation reçoit une ligne « tracé seul »
  (`ligne_nommee` à faux), longueur de toutes ses voies.
- **Stations** : `railway=station` + `station=subway|light_rail`, `railway=tram_stop`, `public_transport=station` +
  `subway|tram=yes`, `aerialway=station` ; un même nom dans le même mode et la même wilaya = une station. Gares SNTF
  exclues.
- **Licence** : ODbL 1.0 (OpenStreetMap, contours GeoAlgeria). Source data-dz `openstreetmap`, catégorie `transport`.
  Exclue des décomptes de `/v1/wilayas` (`DONNEES_NON_COMPTEES`).
- **Synchronisation** : ligne `transports-urbains` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20270101000071_synchro_transports_education.sql`. Workflow `.github/workflows/transports-urbains-sync.yml`.

## Fichiers publiés

- `lignes` (principal, GeoJSON) : une entité `MultiLineString` par ligne ; `nom`, `resume`, `nom_ar`, `resume_ar` en
  tête (popup), puis mode, wilaya, `longueur_km`, `nb_stations`, exploitant, réseau, couleur, `ligne_nommee`, `osm`.
- `lignes-tableau` : les mêmes colonnes sans le tracé.
- `stations` (GeoJSON) : nom, mode, commune, wilaya, `osm`.
- `transports-wilayas` : une ligne par wilaya desservie (km et lignes par mode, stations).

## Contrôles

Une ligne de métro à Alger, au moins 4 lignes de tramway, chaque ligne entre 0,2 et 60 km, au moins 30 stations de
métro et de tramway.

## Lancer en local

```bash
pip install -r scripts/transports-urbains/requirements.txt
python -m unittest discover -s scripts/transports-urbains
python scripts/transports-urbains/calculer.py --pbf extrait.osm.pbf --sortie /tmp/transports
npx tsx scripts/transports-urbains/publier.ts --essai --sortie /tmp/transports
```
