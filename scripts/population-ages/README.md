# Synchronisation de la population par âge et par sexe (ONU, World Population Prospects)

Publie la donnée `population-ages-algerie` : la pyramide des âges et 14 indicateurs démographiques de l'Algérie de 1950
à 2100 (estimations jusqu'à l'année qui précède la révision, projections ensuite).

- **Source** : World Population Prospects de la Division de la population des Nations unies, variante moyenne.
  Deux CSV compressés (`WPP<révision>_Demographic_Indicators_Medium.csv.gz`, ≈ 17 Mo, et
  `WPP<révision>_PopulationByAge5GroupSex_Medium.csv.gz`, ≈ 30 Mo), lus en flux : seules les lignes de l'Algérie
  (LocID 12) sont gardées. La révision la plus récente est trouvée seule (`revisionsCandidates()`, `--revision` pour forcer).
- **Licence** : CC BY 3.0 IGO. Nouvelle source data-dz `onu-population`, catégorie `administratif`.
- **Synchronisation** : ligne `population-ages` de `synchronisations` (mode `interne`, 365 jours), migration data-dz
  `20261213000052_synchro_quatre_donnees.sql`. Workflow `.github/workflows/population-ages-sync.yml` (le 1er de chaque
  mois, ne travaille qu'à l'échéance ou si « forcer »).

## Fichiers publiés

- `indicateurs-demographiques` (principal) : format long `annee`, `indicateur`, `valeur`, `unite`, `type`
  (`estimation` / `projection` : la fiche trace les projections en pointillés). Indicateurs dans `INDICATEURS`.
- `pyramide-des-ages` : groupes de 5 ans (0–4 … 100 et plus), hommes, femmes, total en personnes, `type`.

## Contrôles

1950 → 2100 complet, 21 groupes d'âge par année, population de l'année en cours entre 30 et 80 millions, somme des
groupes d'âge égale à la population à 1 % près.

## À savoir

Estimations harmonisées de l'ONU : elles peuvent différer des chiffres de l'ONS, référence officielle pour l'Algérie.

## Lancer en local

```bash
npx tsx scripts/population-ages/calculer.ts --sortie /tmp/wpp
npx tsx scripts/population-ages/publier.ts --essai --sortie /tmp/wpp
```
