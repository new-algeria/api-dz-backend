# Synchronisation du potentiel solaire et du potentiel éolien

Publie deux données distinctes, calculées par le même code :

| Donnée | Synchronisation | Atlas (Banque mondiale, ESMAP) | Licence |
|---|---|---|---|
| `potentiel-solaire-wilayas` | `solaire` (workflow `solaire-sync.yml`) | Global Solar Atlas 2.0 (Solargis), moyennes 1994–2018 | CC BY 4.0, © 2019 Solargis |
| `potentiel-eolien-wilayas` | `eolien` (workflow `eolien-sync.yml`) | Global Wind Atlas 4.0 (DTU, données Vortex) | CC BY 4.0 |

Migration data-dz `20261209000048_synchro_solaire_eolien.sql` (sources `global-solar-atlas` et `global-wind-atlas`,
synchronisations `solaire` et `eolien`, 365 jours), **à appliquer avant de lancer les GitHub Actions**.

## Sources (sans compte ni clé)

- **Solaire** : `https://api.globalsolaratlas.info/download/Algeria/Algeria_GISdata_LTAym_YearlyMonthlyTotals_GlobalSolarAtlas-v2_GEOTIFF.zip`
  (≈ 230 Mo). L'API répond par une redirection vers un lien S3 signé (`worldbank-atlas.s3.us-east-1.amazonaws.com`) ;
  une requête `HEAD` répond 404, seul `GET` fonctionne. Couches annuelles `PVOUT` (kWh/kWc, ≈ 1 km), `GHI`, `DNI`,
  `DIF`, `GTI` (kWh/m², ≈ 250 m), `TEMP` (°C), `OPTA` (degrés), et `monthly/PVOUT_01…12`. Licence et unités dans les
  fiches PDF de l'archive.
- **Éolien** : `https://globalwindatlas.info/api/gis/country/DZA/<couche>` (redirection vers
  `gwa.cdn.nazkamapps.com/country_tifs_v4/…`, ≈ 125 Mo par grille, ≈ 250 m) : `wind-speed/50`, `wind-speed/100`,
  `wind-speed/150` (m/s), `power-density/100` (W/m²), `capacity-factor_IEC1`, `_IEC2`, `_IEC3` (fraction, publiée en %).

## Calcul (`calculer.py` et `commun.py`, Python : rasterio, numpy)

1. Contours et noms des 69 wilayas depuis l'API de data-dz (`divisions-administratives`).
2. Chaque grille est lue par blocs ; les wilayas sont rastérisées une fois par grille (`Masques`) ; chaque cellule
   valide (finie, dans une plage plausible) compte pour sa surface, qui dépend de la latitude (`surface_lignes()`).
3. Solaire : moyenne de chaque couche, production par jour, part de la wilaya au-dessus de 1 800 kWh/kWc ; production
   de chaque mois (nationale, min / max des wilayas, et par wilaya).
4. Éolien : moyenne de chaque couche, moyenne des 10 % de la surface les plus ventés (histogramme par pas de
   0,05 m/s, `moyenne_haute()`), surface et part au-dessus de 7 m/s à 100 m ; répartition du pays par classe de vent.
5. Contrôles : 69 wilayas avec une valeur, moyenne nationale plausible (1 500–2 300 kWh/kWc, 4–9 m/s).

Résultats de décembre 2026 : 1 869 kWh/kWc par an en moyenne (Djanet en tête, 1 982), 89,9 % du territoire au-dessus
de 1 800 ; vent moyen de 7,0 m/s à 100 m (In Salah en tête, 7,9), 60,6 % du territoire au-dessus de 7 m/s.

## Fichiers publiés

- Solaire : `potentiel-solaire-wilayas` (principal, carte des wilayas colorée), `production-solaire-mensuelle`
  (courbe des 12 mois), `production-solaire-mensuelle-wilayas`.
- Éolien : `potentiel-eolien-wilayas` (principal, carte des wilayas colorée), `repartition-vitesse-vent` (barres).

## Lancer en local

```bash
python -m venv .venv && .venv/bin/pip install -r scripts/energies-renouvelables/requirements.txt
.venv/bin/python -m unittest discover -s scripts/energies-renouvelables
.venv/bin/python scripts/energies-renouvelables/calculer.py solaire --sortie /tmp/solaire
npx tsx scripts/energies-renouvelables/publier.ts solaire --essai --sortie /tmp/solaire
```
