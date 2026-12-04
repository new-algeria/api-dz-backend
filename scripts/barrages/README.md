# Synchronisation de la surface en eau des grands barrages (Sentinel-2, Copernicus)

Publie la donnée `barrages-surface-eau` : surface en eau (km²) de 11 grands lacs de barrage, chaque mois depuis
janvier 2017, mesurée sur les images Sentinel-2 L2A. **Surface, pas volume** : la courbe hauteur–volume de chaque
barrage n'est pas publiée, la fiche ne parle donc jamais de « taux de remplissage ».

- **Images** : COG publics `sentinel-s2-l2a-cogs` d'AWS (Registry of Open Data, Element 84), lus sans compte
  (`AWS_NO_SIGN_REQUEST`) ; liste des scènes par `ListObjectsV2` sur le bucket (pas de STAC). Bandes B03 (10 m,
  moyennée à 20 m), B11 et SCL (20 m), seulement sur le cadre de chaque lac (lecture partielle des COG).
- **Licence** : données Copernicus Sentinel en accès libre, tout usage permis avec la mention « Contient des données
  Copernicus Sentinel modifiées (années) ». Calcul data-dz publié sous CC BY 4.0. Coordonnées des barrages : Wikidata (CC0).
- **Synchronisation** : ligne `barrages` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20261205000044_synchro_barrages_sentinel2.sql`. Workflow `.github/workflows/barrages-sync.yml` (le 6 de chaque mois,
  ne travaille qu'à l'échéance ou si « forcer »). Toute la série est recalculée à chaque passage (≈ 5 min par barrage).

## Calcul (`calculer.py`, Python : rasterio, numpy, scipy)

1. **Cadre** : grille fixe en UTM (20 m) autour du barrage (`BARRAGES` : coordonnées Wikidata, `demi` = demi-largeur en
   degrés, `centre` si le lac est très allongé). Tuiles Sentinel-2 calculées (`tuile_mgrs()`) ; un lac à cheval sur deux
   tuiles (Taksebt, Tilesdit) est assemblé à partir des scènes d'un même passage (`passages_du_mois()`).
2. **Contour du lac** : sur une scène claire (97 % de pixels valides) de mars à mai de chaque année, plus grand plan d'eau
   qui touche un disque de 2 km autour du barrage (`plan_eau_du_barrage()` : ni la mer ni un lac voisin) ; réunion des
   années, élargie de 3 pixels.
3. **Mois** : médiane de 3 scènes au plus où le lac est visible à 98 % (SCL sans nuage, ombre ni cirrus). Eau = B03 > B11
   (MNDWI > 0, insensible au décalage de réflectance des images de 2022 et après) ou classe 6 du SCL (eau trouble).
4. **Mois aberrant** : chute isolée sous 75 % de ses deux voisins, eux-mêmes à 15 % l'un de l'autre
   (`signaler_aberrants()`) ; gardé dans `mesures-detaillees`, retiré de la série principale.
5. **Contrôles** : un lac doit être trouvé et mesuré au moins un mois sur trois, sinon le calcul s'arrête (coordonnées
   ou tuiles à vérifier) ; `publier.ts` vérifie les sorties (dates, codes de wilaya, surfaces de 0 à 200 km²).

## Fichiers publiés

- `surface-eau-barrages` (principal) : `date` (AAAA-MM), `barrage`, `code_wilaya`, `valeur` (km²), `unite`,
  `part_surface_max_pct`, `nb_images`. Format long : une seule colonne texte (`barrage`), courbe avec sélecteur sur la fiche.
- `mesures-detaillees` : en plus `code_barrage`, `wilaya`, `wilaya_ar`, `ecart_km2`, `aberrant`, `dates_images`.
- `barrages` (GeoJSON) : un point par barrage, dernière surface, maximum et minimum observés, identifiant Wikidata.

## Ajouter un barrage

Une entrée dans `BARRAGES` (coordonnées de l'ouvrage sur Wikidata), puis un essai local sur quelques mois : le contour
du lac (`contour_lac_km2` du rapport) doit correspondre à la surface connue du lac. Les barrages du Sahara (Djorf Torba…)
sont souvent clairs mais très variables : vérifier le contour avant de les ajouter.

## Lancer en local

```bash
python -m venv .venv && .venv/bin/pip install -r scripts/barrages/requirements.txt
.venv/bin/python -m unittest discover -s scripts/barrages
.venv/bin/python scripts/barrages/calculer.py --barrages taksebt --debut 2024-01 --sortie /tmp/barrages
npx tsx scripts/barrages/publier.ts --essai --sortie /tmp/barrages
```
