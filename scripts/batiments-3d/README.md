# POC Bâtiments 3D d'Algérie

Premier incrément du POC pour Alger, Oran et Constantine. Le traitement enrichit des empreintes individuelles avec les hauteurs du produit annuel **Google Open Buildings 2.5D Temporal**. Il ne modifie pas le dataset existant `batiments-communes`.

## État de ce premier incrément

- [x] Agrégation robuste des pixels de hauteur dans chaque empreinte.
- [x] Conservation de la médiane, du 90e percentile, de l'écart-type et du nombre de pixels.
- [x] Valeur manquante conservée comme `null`, jamais remplacée par zéro.
- [x] Export GeoParquet.
- [ ] Acquisition automatisée des rasters et empreintes des trois zones pilotes.
- [ ] Validation des licences et de la compatibilité des sources fusionnées.
- [ ] Génération 3D Tiles et visualiseur CesiumJS.
- [ ] Publication catalogue/API après validation du POC.

## Préparer les entrées

Le pipeline attend une AOI GeoJSON par ville (Polygon/MultiPolygon, CRS explicite) et produit les deux fichiers d'entrée du calcul :

1. un GeoJSON ou GeoParquet contenant les empreintes individuelles de la ville ;
2. un GeoTIFF annuel de la bande de hauteur Google Open Buildings Temporal, en mètres.

Les entrées doivent porter un CRS explicite. Les empreintes doivent être découpées sur le périmètre urbain voulu avant le traitement. Le script ne télécharge pas encore les données et ne devine pas les limites administratives des trois agglomérations.

La bande est configurable : vérifier les métadonnées du GeoTIFF et sélectionner explicitement la bande de hauteur. Ne pas lui passer une bande de présence ou de comptage.

## Exécution

Installer les dépendances dans un environnement Python isolé :

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r scripts/batiments-3d/requirements.txt
python -m unittest discover -s scripts/batiments-3d
```

Exemple pour Alger :

```bash
python scripts/batiments-3d/hauteurs.py \
  --empreintes /chemin/alger-empreintes.geojson \
  --raster-hauteur /chemin/alger-hauteur-2023.tif \
  --ville alger \
  --annee 2023 \
  --bande 1 \
  --sortie /chemin/sortie/alger-batiments.parquet
```

Pour valider rapidement un échantillon, ajouter `--limite 1000`.

Répéter pour `oran` et `constantine`. Le résultat contient notamment :

- `building_id`, `city`, `reference_year`
- `height_m` : médiane des pixels valides dans l'empreinte
- `height_p90_m`, `height_std_m`, `height_pixel_count`
- `height_source`, `height_method`

## Interprétation et limites

La hauteur est une **estimation raster**, pas une mesure individuelle certifiée. Le masque `building_presence` est appliqué (seuil par défaut 0,5, score non calibré). La médiane peut être absente si aucun pixel exploitable ne tombe dans l'empreinte. Une petite empreinte peut ne contenir aucun centre de pixel : elle reste sans hauteur plutôt que de recevoir une valeur inventée.

Le POC doit encore vérifier les unités, les bandes, les valeurs nodata et la période de référence de chaque GeoTIFF réel avant traitement massif. La résolution effective annoncée du produit ne garantit pas une mesure précise à l'échelle de chaque bâtiment.

Les données Google, Overture et OpenStreetMap ne doivent pas être fusionnées ou redistribuées sans vérifier les conditions de licence de chaque source et celles applicables aux bases dérivées. Les attributs OSM/Overture ne sont pas encore fusionnés dans ce premier incrément.

## Suite

1. Stabiliser les périmètres pilotes et les fichiers sources.
2. Exécuter sur un échantillon réel et examiner les distributions de hauteur dans QGIS.
3. Générer les géométries extrudées et les 3D Tiles.
4. Ajouter la publication versionnée au moyen des conventions de `scripts/commun/publication.ts`.
5. Ajouter le chargement progressif CesiumJS dans le site data-dz.
