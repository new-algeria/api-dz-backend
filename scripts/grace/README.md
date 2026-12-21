# Synchronisation de « Nappes et réserves d'eau vues par satellite (GRACE) » (NASA JPL)

Publie la donnée `reserves-eau-grace` : variations de l'eau stockée (nappes, sols, lacs, neige) dans les 69 wilayas,
chaque mois depuis avril 2002, d'après les satellites GRACE (2002–2017) et GRACE-FO (depuis 2018).

- **Source** : solution « mascons » du JPL, RL06.3 version 4 CRI (`TELLUS_GRAC-GRFO_MASCON_CRI_GRID_RL06.3_V4`, repli
  sur RL06.1 V3), un seul fichier NetCDF mondial à 0,5° republié chaque mois (`GRCTellus.JPL.200204_AAAAMM…nc`,
  ≈ 300 Mo), trouvé par le CMR (sans clé) et téléchargé chez PO.DAAC avec le secret GitHub `EARTHDATA_TOKEN` (le même
  que la neige, la végétation et les lumières). Variable `lwe_thickness` (cm d'eau, écart à la moyenne 2004–2009).
- **Calcul** (`calculer.py`, h5py) : cadre de l'Algérie (38 × 43 cellules de 0,5°), recopié dans le cadre commun de
  0,05° de `scripts/teledetection/commun.py`, moyenne par wilaya pondérée par la surface ; tendance = droite des
  moindres carrés sur tous les mois mesurés ; années de 6 mois mesurés au moins ; variation depuis 2003 (première année
  complète) ; volumes = cm × surface. Mois absents jamais complétés. Résolution réelle ≈ 300 km : toujours le dire.
- **Licence** : données de la NASA sans restriction ; calcul par wilaya publié sous CC BY 4.0 (contours GeoAlgeria).
  Nouvelle source data-dz `nasa-grace`, catégorie `environnement`.
- **Synchronisation** : ligne `grace` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20270102000072_synchro_priere_grace.sql`. Workflow `.github/workflows/grace-sync.yml` (le mardi, ne travaille qu'à
  l'échéance ; contrôle des PR : tests Python seulement).

## Fichiers publiés

- `reserves-eau-tendances-wilayas` (principal) : une ligne par wilaya : `tendance_cm_par_an`, `tendance_km3_par_an`,
  variation 2003 → dernière année complète (cm, km³), surface (carte des wilayas colorée).
- `reserves-eau-wilayas` : wilaya × année : écart moyen (cm), variation depuis 2003 (cm, km³), mois mesurés.
- `reserves-eau-nationale` : format long `date` (AAAA-MM), `indicateur`, `valeur`, `unite` (cm et km³).
- `reserves-eau-mensuelle-wilayas` : wilaya × mois, écart (cm).

## À savoir

Ce n'est pas seulement la nappe : toute l'eau stockée. Dans le Sahara, le signal vient surtout des nappes (Système
aquifère du Sahara septentrional) ; à distinguer des niveaux piézométriques de l'ANRH.

## Essai local

    python -m unittest discover -s scripts/grace
    EARTHDATA_TOKEN=… python scripts/grace/calculer.py --sortie /tmp/grace     # ou --fichier GRCTellus….nc
    npx tsx scripts/grace/publier.ts --essai --sortie /tmp/grace
