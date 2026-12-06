# Les Algériens dans le monde (ONU, International Migrant Stock)

Publie la donnée `diaspora-algerienne` à partir de l'*International Migrant Stock 2024* de la Division de la population
des Nations unies (CC BY 3.0 IGO). Le site de l'ONU refuse les téléchargements automatiques : les lignes de l'Algérie
(pays d'origine 12 ou pays de destination 12) du classeur « Destination and origin » (`Table 1`) sont gardées dans
`ims-2024-algerie.json`, avec le code ISO alpha-2 de chaque pays. Aucun téléchargement au moment du calcul.

Fichiers : `emigres-par-annee` (principal, format long), `emigres-par-pays`, `pays-de-residence`, `immigres-en-algerie`.
Israël est exclu de tous les fichiers et retiré des totaux « monde » et « Asie » (`PAYS_EXCLUS`) ; la Palestine est nommée « Palestine ».

## Nouvelle révision de l'ONU (tous les 4 ou 5 ans)
1. Télécharger `undesa_pd_<année>_ims_stock_by_sex_destination_and_origin.xlsx` sur
   https://www.un.org/development/desa/pd/content/international-migrant-stock (à la main).
2. Refaire l'extrait (lignes dont le code d'origine ou de destination vaut 12 ; pays = code < 900, plus les régions
   Monde 900, Afrique 903, Europe 908, Amérique latine 904, Amérique du Nord 905, Asie 935, Océanie 909) et changer `revision`.
3. Lancer la GitHub Action « Synchro diaspora » avec « forcer ».

```bash
npx tsx scripts/diaspora/calculer.ts --sortie /tmp/diaspora
npx tsx scripts/diaspora/publier.ts --essai --sortie /tmp/diaspora
```

Synchronisation `diaspora` (365 jours), migration data-dz `20261214000053`.
