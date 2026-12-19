# Synchronisation de « L'école en Algérie en chiffres » (UNESCO, Institut de statistique)

Publie la donnée `education-algerie` : 42 indicateurs de l'éducation en Algérie depuis 1971 (scolarisation du primaire
au supérieur, filles et garçons, élèves par enseignant, effectifs, achèvement, enfants hors de l'école,
alphabétisation, dépenses publiques d'éducation).

- **Source** : API publique de l'Institut de statistique de l'UNESCO (UIS), sans clé :
  `https://api.uis.unesco.org/api/public/data/indicators?geoUnit=DZA&indicator=…` (une seule requête pour tous les
  indicateurs) et `/versions/default` (version des données, gardée dans `infos_source.version_uis`). Les codes de
  `INDICATEURS` ont été vérifiés sur `/definitions/indicators` ; un code que l'UIS ne connaît plus bloque la publication.
- **Licence** : CC BY-SA 3.0 IGO. Source data-dz `unesco` (existante), catégorie `education`.
- **Synchronisation** : ligne `education` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20270101000071_synchro_transports_education.sql`. Workflow `.github/workflows/education-sync.yml` (le 3 de chaque
  mois, ne travaille qu'à l'échéance ou si « forcer » ; contrôle des PR seulement quand le robot change).

## Fichiers publiés

- `indicateurs-education` (principal) : format long `annee`, `indicateur`, `valeur`, `unite`, `code_indicateur`,
  `code_statut` (`estimation-uis`, `modelise` ou vide). `indicateur` est la seule colonne texte lue par la courbe.
- `effectifs-scolaires` : une ligne par année, élèves et enseignants par niveau.
- `dictionnaire` : code UIS, nom français et anglais, unité, thème, années couvertes.

## Contrôles

Chaque valeur dans sa plage plausible (`plage` de `INDICATEURS`), au moins 30 indicateurs avec des valeurs, et une
valeur de moins de 8 ans pour la scolarisation au primaire et au supérieur, les effectifs du primaire et les élèves
par enseignant.

## À savoir

- Taux **brut** de scolarisation : il peut dépasser 100 % (redoublements, entrées tardives).
- Enfants hors de l'école : séries **modélisées** de l'UIS (`ROFST.MOD.*`).
- Chiffres harmonisés pour comparer les pays : ils peuvent différer de ceux des ministères et de l'ONS.
- Année = année où finit l'année scolaire.

## Lancer en local

```bash
npx tsx scripts/education/calculer.ts --sortie /tmp/education
npx tsx scripts/education/publier.ts --essai --sortie /tmp/education
```
