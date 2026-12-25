# Synchronisation de « Les diplômés en Algérie : quels domaines d'études ? » (UNESCO, UIS)

Publie la donnée `diplomes-superieur-algerie` : part de 10 grands domaines d'études parmi les diplômés du supérieur,
femmes et hommes, depuis 2007, et une photo des effectifs publiée par le ministère.

- **Source** : API publique de l'Institut de statistique de l'UNESCO (UIS), sans clé, une seule requête (`urlDonnees()`,
  codes `FOSGP.5T8.*`, `FGP.5T8.*`, `GGR.6T7*`). Un code inconnu de l'UIS ou une valeur hors de 0–100 % bloque la publication.
- **Licence** : CC BY-SA 3.0 IGO. Source data-dz `unesco` (existante), catégorie `education`.
- **Effectifs du ministère** (`EFFECTIFS_MESRS` dans `contenu.ts`) : relevés **à la main** le 25 décembre 2026 sur
  https://www.mesrs.dz/agregats-2024-2025/ (page lente, compteurs dans des attributs HTML). Fichier
  `effectifs-diplomes-ministere` publié avec sa propre source (`mesrs`) et sa licence (`non-precisee`), par l'option
  `autresSources` de `lancerPublication()`. À mettre à jour quand le ministère change la page, puis lancer avec « forcer ».
- **Synchronisation** : ligne `diplomes` de `synchronisations` (30 jours), migration data-dz
  `20270110000080_synchro_diplomes_emploi.sql`. Workflow `.github/workflows/diplomes-sync.yml` (le 5 de chaque mois).

## Fichiers publiés

- `diplomes-par-domaine` (principal) : format long, `indicateur` = domaine, `valeur` en %.
- `diplomes-femmes-hommes` : part du domaine parmi tous les diplômés, les femmes diplômées, les hommes diplômés.
- `indicateurs-diplomes` : sciences, technologies et ingénierie, part des femmes, taux brut d'obtention.
- `effectifs-diplomes-ministere` : nombre de diplômés par grand domaine et par type d'établissement (MESRS).

## À savoir

- **Des parts, pas des effectifs** : une part qui baisse ne veut pas dire moins de diplômés.
- 2020 est incomplète chez l'UIS (pas de valeur pour « Services ») ; les années absentes ne sont jamais complétées.
- La page du ministère ne dit pas quelle promotion est comptée, et ses deux découpages n'ont pas le même total.
- Pas de détail par spécialité ni par université.

## Lancer en local

```bash
npx tsx scripts/diplomes/calculer.ts --sortie /tmp/diplomes
npx tsx scripts/diplomes/publier.ts --essai --sortie /tmp/diplomes
```
