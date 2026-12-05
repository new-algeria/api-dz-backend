# Synchronisation des lumières de la nuit (NASA Black Marble)

Publie la donnée `lumieres-nuit-wilayas` : lumière nocturne de chacune des 69 wilayas, chaque année depuis 2012,
d'après le composite annuel NASA Black Marble **VNP46A4** (collection 2, instrument VIIRS, 15 secondes d'arc ≈ 460 m,
corrigé de la lune, des nuages, de la neige et de la lumière parasite).

- **Source** : LAADS DAAC de la NASA, `https://ladsweb.modaps.eosdis.nasa.gov/archive/allData/5200/VNP46A4/<année>/001/`
  (listes publiques en `.json`, fichiers HDF5 avec un **jeton Earthdata**, secret GitHub `EARTHDATA_TOKEN`, jamais dans
  le dépôt ; sans jeton valide, le LAADS renvoie vers la page de connexion et le script s'arrête avec un message clair).
  9 tuiles de 10° × 10° couvrent l'Algérie (h17–h19 × v05–v07 ; 6 touchent une wilaya), ≈ 80 Mo chacune, supprimées
  après lecture (`--garder` pour les conserver).
- **Licence** : données de la NASA, sans restriction (citer Román et al., 2018, et le DOI
  https://doi.org/10.5067/VIIRS/VNP46A4.002). Le masque de population GHS-POP 2020 (JRC) est sous CC BY 4.0 : la
  donnée publiée est sous CC BY 4.0.
- **Synchronisation** : ligne `lumieres-nuit` de `synchronisations` (mode `interne`, 365 jours), migration data-dz
  `20261210000049_synchro_lumieres_nuit.sql`. Workflow `.github/workflows/lumieres-nuit-sync.yml` (le 11 de chaque mois,
  ne travaille qu'à l'échéance ou si « forcer »).

## Calcul (`calculer.py`, Python : h5py, rasterio, numpy, scipy)

1. Couche `AllAngle_Composite_Snow_Free` (cherchée par son nom dans le fichier), `scale_factor` / `add_offset` /
   `_FillValue` lus dans ses attributs, qualité 255 (pas de donnée) écartée, valeurs négatives ou > 10 000 écartées.
   La structure lue est écrite dans le journal et dans `rapport.json` (`structure_hdf5`).
2. Grille de chaque tuile : coin nord-ouest (−180 + 10h, 90 − 10v), 2 400 × 2 400 cellules ; wilayas rastérisées une
   fois par tuile ; chaque cellule compte pour sa surface (selon la latitude).
3. Cellule « peuplée » : une cellule GHS-POP 2020 voisine (≈ 500 m) compte au moins 20 habitants. La lumière des autres
   cellules (torchères, sites pétroliers et industriels isolés, routes) est publiée à part. Séparation approximative :
   une torchère proche d'une base de vie reste dans les zones peuplées (mesuré à Rhourde Nouss et In Amenas).
4. Par wilaya et par année : lumière des zones peuplées (radiance × km²), indice base 100 la première année, part
   nationale, surface éclairée (≥ 1 nW/cm²/sr) et sa part, lumière pour 1 000 habitants (population de data-dz,
   2015–2030), lumière des zones sans habitants, part de la surface mesurée.

## Lancer en local

```bash
python -m venv .venv && .venv/bin/pip install -r scripts/lumieres-nuit/requirements.txt
.venv/bin/python -m unittest discover -s scripts/lumieres-nuit
EARTHDATA_TOKEN=… .venv/bin/python scripts/lumieres-nuit/calculer.py --annees 2024 --sortie /tmp/nuit
npx tsx scripts/lumieres-nuit/publier.ts --essai --sortie /tmp/nuit
```
