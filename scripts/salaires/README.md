# Les salaires en Algérie, par secteur et par niveau

Publie `salaires-algerie` : salaire net moyen (DA par mois, en mai) dans 11 secteurs, pour les cadres, les agents de
maîtrise et les agents d'exécution, dans les entreprises publiques et privées, d'après l'enquête annuelle de l'ONS.

Les chiffres sont relevés à la main dans `releve-ons.json` (`année → ensemble / public / prive → secteur → [cadres,
maîtrise, exécution, ensemble]`). Le robot ne télécharge rien : le certificat de `www.ons.dz` est incomplet.

## Sources
| Années | Publication |
|---|---|
| 2011, 2012, 2018 à 2022 | « Résultats de l'enquête annuelle sur les salaires auprès des entreprises », tableaux 1, 3 et 5 |
| 2013 à 2015 | Annuaire statistique de l'Algérie n° 33, chapitre XX, tableau 3 |
| 2017 | Rappel de l'année précédente dans l'édition 2018, tableaux 7 à 9 |
| 2016 | Publication introuvable : année absente |

## Coquilles de l'ONS
Chaque salaire a été comparé entre les tableaux d'une même édition et avec l'édition suivante.
- **Annuaire, 2015, cadres du privé** : colonne décalée d'une ligne à partir de l'électricité. Remise en place : chaque
  valeur redevient compatible avec le public et l'ensemble.
- **Annuaire, 2015, agents de maîtrise du privé, ensemble** : 41 823 est la valeur de la santé, recopiée. Mise à `null`.
- **Édition 2019, tableau 9, agents de maîtrise du privé** : ne correspond pas au tableau 5, que l'édition 2020 confirme.
- **Édition 2021, tableau 7, agents de maîtrise 2020** : répète 2019. Valeurs de l'édition 2020 gardées.

## Mettre à jour
1. Ajouter l'année à `releve-ons.json` et à `ENQUETES` (`contenu.ts`), et refaire `HAUSSE_PRIX`.
2. `npm test`, puis lancer la GitHub Action « Synchro salaires » avec « forcer ».

```bash
npx tsx scripts/salaires/calculer.ts --sortie /tmp/salaires
npx tsx scripts/salaires/publier.ts --essai --sortie /tmp/salaires
```

Synchronisation `salaires` (365 jours), migration data-dz `20270114000084`.
