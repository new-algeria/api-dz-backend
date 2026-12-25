# Synchronisation de « L'emploi en Algérie, par secteur et par métier » (OIT, ILOSTAT)

Publie la donnée `emploi-secteurs-algerie` : personnes en emploi dans 21 secteurs et 8 groupes de métiers depuis 1991,
part des femmes, chômage et activité.

- **Source** : API de téléchargement d'ILOSTAT, sans clé (`https://rplumber.ilo.org/data/indicator/?id=…_A&ref_area=DZA`),
  un appel par indicateur de `INDICATEURS_OIT`, l'un après l'autre.
- **Licence** : CC BY 4.0 (bases de données de l'OIT publiées depuis le 3 mai 2023, voir « Rights and permissions » sur
  ilo.org). Nouvelle source data-dz `oit-ilostat`, catégorie `emploi`.
- **Synchronisation** : ligne `emploi-secteurs` de `synchronisations` (30 jours), migration data-dz
  `20270110000080_synchro_diplomes_emploi.sql`. Workflow `.github/workflows/emploi-sync.yml` (le 7 de chaque mois).

## Fichiers publiés

- `emploi-par-secteur` (principal) : format long, `indicateur` = secteur, `valeur` en personnes, `type` = `estimation` ou
  `projection` (pointillés sur la courbe).
- `emploi-par-metier` : la même chose par groupe de métiers.
- `emploi-femmes-hommes` : ensemble, femmes, hommes et part des femmes par secteur.
- `chomage-et-activite` : taux de chômage, d'activité et d'emploi ; `code_statut` = `enquete` ou `modelise`.
- `enquetes-emploi` : ce que les enquêtes ont mesuré, par grand secteur, sans modèle.

## Contrôles

21 secteurs et 8 groupes de métiers présents, somme des secteurs à 1 % près du total, total à 5 % près de la dernière
enquête, chaque taux de `SERIES_MARCHE` présent la dernière année estimée. L'année de l'édition est lue dans le libellé de
l'OIT (« Nov. 2026 ») ; s'il change de forme, le calcul s'arrête.

## À savoir

- **Dernière enquête reprise par l'OIT : 2017.** Ensuite, ce sont des estimations d'un modèle, puis des projections à
  partir de l'année de l'édition : toujours le dire. L'ONS a publié depuis d'autres enquêtes, qui restent la référence.
- **Personnes en emploi, pas embauches** : ni recrutements, ni offres (données de l'ANEM non disponibles).
- Enquêtes de 2013 et 2014 : une partie des emplois n'est pas classée par secteur.

## Lancer en local

```bash
npx tsx scripts/emploi/calculer.ts --sortie /tmp/emploi
npx tsx scripts/emploi/publier.ts --essai --sortie /tmp/emploi
```
