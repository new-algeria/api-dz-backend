# Synchronisation de « Heures de prière et du Ramadan dans chaque wilaya » (calcul astronomique)

Publie la donnée `horaires-priere-ramadan` : les six heures de chaque jour (Fajr, lever du soleil, Dhuhr, Asr,
Maghrib, Isha) au chef-lieu des 69 wilayas pour l'année en cours et la suivante, et le calendrier du Ramadan en cours ou
à venir avec la durée du jeûne.

- **Calcul** (`contenu.ts`, sans dépendance ni source extérieure) : position du soleil d'après les formules de
  l'Almanach nautique de l'USNO, deux passes par heure. Convention des calendriers algériens : Fajr à 18°, Isha à 17°,
  Asr malékite (facteur d'ombre 1), lever et coucher à 0,833°, UTC+1 sans heure d'été, arrondi à la minute. Aucune
  minute de précaution (ihtiyat) : écart d'une à trois minutes possible avec les calendriers officiels, toujours le
  dire. Vérifié à 1 minute près sur 2027 et les 69 chefs-lieux contre la bibliothèque `adhan` (mêmes paramètres).
- **Points** : chef-lieu de chaque wilaya, fichier ouvert `wilayas` (GeoJSON) de `divisions-administratives`, lu par
  l'API publique ; coordonnées jamais republiées.
- **Ramadan** : calendrier Umm al-Qura (`Intl`, `islamic-umalqura`) ; en Algérie, le début suit l'observation du
  croissant et peut arriver un jour plus tard (toujours « date prévue »).
- **Licence** : CC BY 4.0 (calcul data-dz). Nouvelle source data-dz `calcul-data-dz`, catégorie `culture-tourisme`.
- **Synchronisation** : ligne `priere` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20270102000072_synchro_priere_grace.sql`. Workflow `.github/workflows/priere-sync.yml`. Une nouvelle version n'est
  publiée qu'au changement d'année ou après la fin d'un Ramadan (fichiers identiques sinon).

## Fichiers publiés

- `ramadan-wilayas` (principal) : une ligne par wilaya : Fajr et iftar du premier et du dernier jour, durée du jeûne
  (`_minutes`), décalage de l'iftar avec Alger le premier jour (carte des wilayas colorée).
- `ramadan-par-jour` : wilaya × jour du Ramadan, six heures et durée du jeûne.
- `horaires-priere` (CSV seulement, ≈ 50 000 lignes) : wilaya × jour, six heures, deux années civiles.

## Essai local

    npx tsx scripts/priere/calculer.ts --sortie /tmp/priere [--date 2027-02-20]
    npx tsx scripts/priere/publier.ts --essai --sortie /tmp/priere
