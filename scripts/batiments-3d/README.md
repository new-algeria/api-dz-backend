# POC Bâtiments 3D d'Algérie

POC isolé du dataset existant `batiments-communes`. Le pilote vise Alger, Oran et Constantine. Le moteur de visualisation retenu pour la suite est CesiumJS.

## État d'avancement

- [x] Enrichissement des empreintes individuelles par les pixels de hauteur.
- [x] Filtrage avec la bande de confiance `building_presence`.
- [x] Collecteur des empreintes Open Buildings v3 et des rasters Temporal.
- [x] Préparation d'AOI depuis les limites communales data-dz.
- [x] Tests unitaires et workflow CI dédié.
- [ ] Définir et valider les périmètres urbains exacts des trois villes.
- [ ] Exécuter le collecteur sur les AOI réelles et contrôler les volumes.
- [ ] Générer les 3D Tiles et tester les performances CesiumJS.
- [ ] Publier les fichiers téléchargeables et leurs métadonnées.
- [ ] En dernier : intégrer le visualiseur 3D à la page d'un dataset dans le frontend `data-dz`, uniquement lorsqu'un fichier 3D est disponible.

## Préparer les zones pilotes

Les AOI doivent représenter les agglomérations urbaines réellement retenues, pas automatiquement toute la wilaya. Le script peut lister les communes d'une wilaya puis unir celles choisies depuis les contours officiels `divisions-administratives / commune-boundaries` de data-dz (GeoAlgeria).

Lister les communes et leurs codes :

```bash
python scripts/batiments-3d/collecter.py --wilaya 16 --lister-communes
python scripts/batiments-3d/collecter.py --wilaya 31 --lister-communes
python scripts/batiments-3d/collecter.py --wilaya 25 --lister-communes
```

Après validation du périmètre urbain, fournir les codes de communes retenus. Exemple de syntaxe (codes à choisir à partir de la liste précédente) :

```bash
python scripts/batiments-3d/collecter.py \
  --wilaya 16 \
  --codes-communes CODE1,CODE2 \
  --sortie-aoi data/aoi-alger.geojson
```

Répéter pour Oran (31) et Constantine (25). Il est aussi possible de fournir un AOI GeoJSON préparé par une autre source, à condition qu'il porte un CRS explicite ; le collecteur le reprojette en EPSG:4326.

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
