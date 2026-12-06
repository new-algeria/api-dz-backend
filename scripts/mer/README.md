# Synchronisation de la température de la mer (NOAA OISST)

Publie la donnée `temperature-mer-algerie` : la température de surface de la Méditerranée devant les 14 wilayas
côtières depuis 1982, avec l'écart à la normale 1991–2020 et les vagues de chaleur marines.

- **Source** : NOAA OISST v2.1 quotidienne (0,25°), servie par l'ERDDAP de NOAA CoastWatch
  (`ncdcOisst21Agg_LonPM180`), sans clé. **Une seule requête à la fois** (sinon ERDDAP met l'adresse sur liste noire ;
  sur un 403 « blacklist », le robot s'arrête : relancer plus tard, ou renseigner la variable de dépôt `ERDDAP_URL`
  avec un autre serveur ERDDAP qui publie ce jeu). Une requête CSV par année sur le cadre 35–37,75° N, −2–8,625° E
  (≈ 8 Mo, ≈ 20 s de préparation côté serveur, 4 années à la fois). Les années passées sont gardées dans `--cache`
  (cache d'Actions) ; l'année écoulée est toujours relue (données provisoires).
- **Licence** : domaine public (gouvernement des États-Unis), citation demandée (Huang et al., 2021). Nouvelle source
  data-dz `noaa-oisst`, licence `PDM-1.0`, catégorie `environnement`.
- **Synchronisation** : ligne `temperature-mer` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20261213000052_synchro_quatre_donnees.sql`. Workflow `.github/workflows/mer-sync.yml` (chaque mercredi).

## Méthode

- Chaque maille de mer est rattachée à la wilaya la plus proche si la côte est à moins de 60 km
  (`rattacherMailles()`, distance aux sommets des contours `wilaya-boundaries`).
- Série quotidienne par wilaya et pour toute la côte (moyenne des mailles), climatologie 1991–2020 jour par jour
  (fenêtre ±5 jours, lissage sur 31 jours), seuil = 90e centile.
- Vague de chaleur marine (Hobday et al., 2016) : au moins 5 jours au-dessus du seuil, épisodes séparés de 2 jours ou
  moins fusionnés.

## Fichiers publiés

- `temperature-mer-wilayas` (principal) : wilaya × année (carte des wilayas côtières colorée).
- `temperature-mer-nationale` (format long), `temperature-mer-mensuelle`, `vagues-de-chaleur-marines`.

## Lancer en local

```bash
npx tsx scripts/mer/calculer.ts --sortie /tmp/mer --cache /tmp/mer-cache
npx tsx scripts/mer/publier.ts --essai --sortie /tmp/mer
```
