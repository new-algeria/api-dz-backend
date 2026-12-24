# Synchronisation de « Ce qu'on mange en Algérie » (FAO, bilans alimentaires)

Publie la donnée `alimentation-algerie` : 41 aliments en kilos disponibles par habitant depuis 2010, la part produite en
Algérie, la comparaison avec la moyenne mondiale et l'origine des calories.

- **Source** : trois archives groupées de FAOSTAT, sans clé (≈ 23 Mo), lues en flux avec `unzip` :
  `SUA_Crops_Livestock_E_Africa.zip` (domaine SCL, aliment par aliment), `FoodBalanceSheets_E_Africa.zip` (FBS, familles
  d'aliments) et `FoodBalanceSheets_E_All_Area_Groups.zip` (moyenne mondiale). Zones : Algérie `4`, monde `5000`.
- **Licence** : CC BY 4.0. Source data-dz `fao` (existante), catégorie `agriculture`.
- **Synchronisation** : ligne `alimentation` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20270109000079_synchro_alimentation_fao.sql`. Workflow `.github/workflows/alimentation-sync.yml` (le 9 de chaque
  mois, ne travaille qu'à l'échéance ou si « forcer » ; contrôle des PR seulement quand le robot change).

## Fichiers publiés

- `consommation-par-aliment` (principal) : format long `annee`, `indicateur`, `valeur`, `unite`, `code_fao`,
  `code_statut`. `indicateur` est la seule colonne texte lue par la courbe.
- `aliments` : une ligne par aliment (noms fr / en / ar, famille, moyennes sur 3 ans, évolution).
- `part-produite-en-algerie` : production, échanges et quantité disponible en tonnes, part produite dans le pays.
- `comparaison-monde` : kilos par habitant, Algérie et monde, sur la période de référence.
- `calories` : kilocalories par jour et par groupe d'aliments.

## Choix

- **Aliments** (`ALIMENTS`) : reconnaissables et stables en moyenne sur 3 ans. Écartés : ingrédients, catégories
  fourre-tout, doublons et séries trop irrégulières pour l'Algérie (banane, lentilles, dinde, chèvre, chameau). Lait,
  viande bovine et poisson viennent du domaine FBS, qui les exprime en équivalent de produit de base.
- **Dernière année officielle** : dernière année où au moins 20 % des productions ont le statut « A » (chiffre
  officiel). Les années suivantes portent `code_statut` = `estimation-fao`.
- **Période de référence** : les 3 dernières années officielles ; c'est elle que citent les textes.

## Contrôles

Les 41 aliments ont une valeur la dernière année ; calories, farine, lait, dattes et part de blé produite dans une plage
plausible ; chaque aliment entre 0,2 et 250 kg.

## À savoir

- **Nourriture disponible, pas une enquête** : ce qui est jeté à la maison est compté.
- Moyennes nationales seulement.
- L'huile de soja n'est pas dans la part produite : elle peut être fabriquée ici avec des graines importées.

## Lancer en local

```bash
npx tsx scripts/alimentation/calculer.ts --sortie /tmp/alimentation --cache /tmp/alimentation-cache
npx tsx scripts/alimentation/publier.ts --essai --sortie /tmp/alimentation
```
