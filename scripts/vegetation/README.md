# Synchronisation de la végétation et du Barrage vert (NASA MODIS + CHIRPS)

Publie deux données à partir du même calcul :

- `vegetation-wilayas` : verdure (NDVI) de chacune des 69 wilayas, chaque mois depuis février 2000 et chaque année
  complète : moyenne, pic et mois le plus vert, écart à la normale 2001–2020, surface végétalisée (NDVI moyen de
  l'année ≥ 0,2), pluie de l'année.
- `barrage-vert-algerie` : verdure et pluie de la zone du Barrage vert, chaque mois et chaque année, part de chaque
  wilaya dans la zone, contour de la zone (GeoJSON).

## Sources

- **NDVI** : NASA MODIS Terra **MOD13C2** collection 6.1 (NDVI mensuel, grille mondiale de 0,05° ≈ 5 km), LAADS DAAC,
  `https://ladsweb.modaps.eosdis.nasa.gov/archive/allData/61/MOD13C2/<année>/<jour>/` (listes publiques en `.json`,
  fichiers HDF4 de ≈ 95 Mo avec un **jeton Earthdata**, secret GitHub `EARTHDATA_TOKEN`, le même que pour les lumières
  de la nuit). Données de la NASA, sans restriction (Didan, 2021, https://doi.org/10.5067/MODIS/MOD13C2.061).
- **Pluie** : totaux annuels **CHIRPS 2.0** (Climate Hazards Center, UCSB, domaine public ; Funk et al., 2015),
  `https://data.chc.ucsb.edu/products/CHIRPS/v2.0/global_annual/tifs/`, même grille de 0,05°, sans compte.
- Contours et noms des wilayas : `divisions-administratives` de data-dz (GeoAlgeria, ODbL).

Donnée publiée sous CC BY 4.0, source data-dz `nasa-modis`. Synchronisation `vegetation` (mode `interne`, 30 jours),
migration data-dz `20261211000050_synchro_vegetation.sql`, workflow `.github/workflows/vegetation-sync.yml`.

## La zone du Barrage vert

La liste officielle des communes du Barrage vert n'est pas publiée sous une forme exploitable (seul le nombre de
wilayas, 13, est cité lors de la relance de 2023). La zone suit donc sa définition historique : la **bande steppique
entre les isohyètes 200 et 300 mm** (pluie annuelle moyenne CHIRPS 1991–2020), au nord du 31e parallèle, sans les
îlots de moins de 20 cellules (≈ 500 km², `sieve` de rasterio). C'est une approximation, plus large que les seules
surfaces plantées, et la fiche le dit. Un essai avec les normales de NASA POWER (maille ≈ 50 km, trop grossière, d'où
CHIRPS) donnait ≈ 71 000 km², surtout Naâma, El Bayadh, Bou Saâda, El Abiodh Sidi Cheikh et Biskra ; la zone réelle
calculée par l'Action est écrite dans le journal et dans `rapport.json` (`surface_zone_km2`, `wilayas_zone`) :
la vérifier au premier passage, en essai.

## Calcul (`calculer.py`, Python : pyhdf, rasterio, numpy)

1. Pour chaque mois publié, le fichier MOD13C2 est téléchargé une fois ; seul le cadre de l'Algérie
   (−9° → 12,5° E, 18,5° → 37,5° N, 380 × 430 cellules) est gardé dans `cache/ndvi/AAAA-MM.npz`, puis le fichier
   est supprimé. Jeux cherchés par leur nom (`… NDVI`, `… pixel reliability`), NDVI brut / 10 000, valeurs absentes
   (−3000) ou hors de −2000…10000 écartées, fiabilité « neige » (2) ou « nuages » (3) écartée. La structure du
   premier fichier est écrite dans le journal et dans `rapport.json` (`structure_hdf4`).
2. Avant tout téléchargement, le jeton est vérifié sur les 4 premiers octets d'un fichier (signature HDF4) : un jeton
   refusé arrête tout de suite le robot, avec la liste des causes possibles.
3. Moyennes pondérées par la surface des cellules (selon la latitude) dans les wilayas, la zone et le pays. Moyenne
   de l'année d'une cellule avec au moins 6 mois valides ; seules les années de 12 mois sont dans les fichiers annuels.
4. Évolution citée dans la fiche : 5 dernières années complètes contre les 5 premières, toujours avec la pluie à côté
   (la verdure de la steppe suit d'abord la pluie).

Dans la GitHub Action, `cache/ndvi` et `cache/chirps` sont gardés dans le cache d'Actions (même après un échec) :
seuls les nouveaux mois sont téléchargés aux passages suivants.

## Lancer en local

```bash
python -m venv .venv && .venv/bin/pip install -r scripts/vegetation/requirements.txt
.venv/bin/python -m unittest discover -s scripts/vegetation
EARTHDATA_TOKEN=… .venv/bin/python scripts/vegetation/calculer.py --sortie /tmp/vegetation
npx tsx scripts/vegetation/publier.ts --essai --sortie /tmp/vegetation
```
