# POC Bâtiments 3D d'Algérie

POC isolé du dataset existant `batiments-communes`. Le pilote vise les agglomérations complètes d'Alger, Oran et Constantine (pas les seules communes-centres ni les wilayas entières). Le moteur de visualisation retenu pour la suite est CesiumJS.

## État d'avancement

- [x] Enrichissement des empreintes individuelles par les pixels de hauteur.
- [x] Filtrage avec la bande de confiance `building_presence`.
- [x] Collecteur des empreintes Open Buildings v3 et des rasters Temporal.
- [x] Préparation d'AOI par continuité des empreintes bâties, avec le seuil de 200 m et le minimum de 100 constructions inspirés de la définition ONS des agglomérations.
- [x] Tests unitaires et workflow CI dédié.
- [ ] Exécuter la délimitation automatique pour les trois villes, puis vérifier visuellement les contours et les éventuels satellites urbains.
- [ ] Exécuter le collecteur sur les AOI réelles et contrôler les volumes.
- [ ] Générer les 3D Tiles et tester les performances CesiumJS.
- [ ] Publier les fichiers téléchargeables et leurs métadonnées.
- [ ] En dernier : intégrer le visualiseur 3D à la page d'un dataset dans le frontend `data-dz`, uniquement lorsqu'un fichier 3D est disponible.

## Délimiter les agglomérations complètes

L'ONS définit une agglomération comme un ensemble d'au moins 100 constructions, aucune n'étant séparée de la plus proche de plus de 200 m. Son contour est placé à 200 m des dernières constructions, indépendamment des limites administratives. Cette règle est décrite dans le rapport ONS *Armature urbaine 2008* (section 4.2.4).

Le mode `--agglomeration-auto` applique une approximation géométrique reproductible à partir des empreintes Google Open Buildings v3 :
- zone de recherche de 40 km autour du centre de référence de chaque ville ;
- détections avec confiance ≥ 0,75 ;
- fusion des empreintes dont les bords sont séparés d'au plus 200 m (tampon de 100 m de chaque côté) ;
- sélection du plus grand cluster d'au moins 100 empreintes dans le voisinage de 5 km du centre ;
- contour final placé à 200 m du bâti retenu.

Cette méthode suit le principe ONS, mais ne prétend pas reproduire exactement la cartographie officielle de 2008 : la source d'empreintes et l'année sont différentes. Les AOI générées doivent être contrôlées sur une carte avant le traitement complet, en particulier pour les quartiers périphériques et les éventuelles extensions bâties.

Générer les trois AOI :

```bash
python scripts/batiments-3d/collecter.py --ville alger --agglomeration-auto --cache /chemin/cache-batiments-3d --sortie /chemin/sortie/alger --empreintes-seulement
python scripts/batiments-3d/collecter.py --ville oran --agglomeration-auto --cache /chemin/cache-batiments-3d --sortie /chemin/sortie/oran --empreintes-seulement
python scripts/batiments-3d/collecter.py --ville constantine --agglomeration-auto --cache /chemin/cache-batiments-3d --sortie /chemin/sortie/constantine --empreintes-seulement
```

Le GeoJSON AOI est écrit dans `<sortie>/aoi-<ville>.geojson` par défaut. On peut ensuite relancer la collecte complète avec le même mode en retirant `--empreintes-seulement`, ou fournir le GeoJSON généré avec `--aoi`.

Le mode manuel `--wilaya / --codes-communes` reste disponible pour des périmètres administratifs explicitement choisis, mais ce n'est pas le mode retenu pour les trois agglomérations du POC.

## Collecter les données Google

Le collecteur :
- télécharge uniquement les tuiles d'empreintes Google Open Buildings v3 qui intersectent l'AOI ;
- conserve les géométries individuelles et les détections de confiance ≥ 0,75 ;
- recherche les manifestes S2 du produit Temporal pour l'année demandée ;
- télécharge les COG publics par HTTP Range, les découpe à l'AOI et mosaïque les rasters ;
- garde un cache réutilisable et écrit les fichiers temporaires dans le dossier de sortie.

```bash
python scripts/batiments-3d/collecter.py \
  --aoi data/aoi-alger.geojson \
  --ville alger \
  --annee 2023 \
  --cache /chemin/cache-batiments-3d \
  --sortie /chemin/sortie/alger
```

Sorties attendues :
- `alger-empreintes.geoparquet`
- `alger-hauteur-2023.tif`

Options `--empreintes-seulement` et `--hauteurs-seulement` pour relancer indépendamment une étape. Les fichiers téléchargés sont conservés dans le cache ; prévoir un espace disque suffisant.

## Enrichir les empreintes avec les hauteurs

Ordre des bandes du produit Google Temporal :
1. `building_fractional_count`
2. `building_height` (mètres)
3. `building_presence` (score de confiance non calibré, de 0 à 1)

Le script utilise par défaut les bandes 2 et 3, avec un seuil de présence de 0,5.

```bash
python scripts/batiments-3d/hauteurs.py \
  --empreintes /chemin/sortie/alger/alger-empreintes.geoparquet \
  --raster-hauteur /chemin/sortie/alger/alger-hauteur-2023.tif \
  --ville alger \
  --annee 2023 \
  --bande 2 \
  --presence-bande 3 \
  --seuil-presence 0.5 \
  --sortie /chemin/sortie/alger/alger-batiments.parquet
```

Pour valider rapidement un échantillon, ajouter `--limite 1000`. Répéter pour `oran` et `constantine`.

Le GeoParquet enrichi contient notamment :
- `building_id`, `city`, `reference_year`
- `height_m` : médiane des pixels valides de hauteur dans l'empreinte
- `height_p90_m`, `height_std_m`, `height_pixel_count`
- `height_source`, `height_method`, `height_presence_threshold`

## Installer et tester

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r scripts/batiments-3d/requirements.txt
python -m unittest discover -s scripts/batiments-3d
```

Le workflow `.github/workflows/batiments-3d-ci.yml` exécute ces tests sur les pull requests touchant au POC.

## Interprétation, licences et limites

La hauteur est une **estimation raster**, pas une mesure individuelle certifiée. Le produit Google Open Buildings 2.5D Temporal est annuel (2016–2023), issu d'images Sentinel-2, avec une résolution spatiale effective annoncée d'environ 4 m malgré des rasters fournis à 0,5 m. Le score `building_presence` n'est pas une probabilité calibrée ; son seuil sert à filtrer relativement les pixels. Une petite empreinte peut ne contenir aucun pixel exploitable et restera sans hauteur (`null`), jamais avec une valeur inventée.

Les empreintes individuelles viennent de Google Open Buildings v3. Les hauteurs viennent du produit Google Open Buildings 2.5D Temporal. Les deux produits proposent CC BY 4.0 ou ODbL 1.0 ; la licence et les attributions de chaque fichier/base dérivée doivent être arrêtées explicitement avant publication. Ne pas mélanger Overture ou OpenStreetMap sans conserver leur provenance et vérifier les obligations de licences.

## Suite

1. Valider les limites des trois agglomérations et lancer le collecteur.
2. Examiner les distributions de hauteur, les valeurs nulles et des échantillons QGIS.
3. Produire les géométries extrudées et les 3D Tiles.
4. Publier les fichiers téléchargeables, la fiche dataset et les métadonnées.
5. En dernier, dans le dépôt frontend `data-dz`, ajouter sur la page dataset un accès au visualiseur CesiumJS si une ressource 3D compatible (3D Tiles) est publiée.
