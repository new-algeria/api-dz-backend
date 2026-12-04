# Patrimoine de l'Algérie à l'UNESCO

Publie la donnée `patrimoine-unesco-algerie` : les biens du **patrimoine mondial** et les éléments du **patrimoine
culturel immatériel** inscrits pour l'Algérie, avec l'année, la liste, la wilaya et une carte.

- `inscriptions.ts` : la liste, **tenue à la main** et vérifiée sur les pages officielles :
  - patrimoine mondial : https://whc.unesco.org/en/statesparties/dz ;
  - immatériel : https://ich.unesco.org/en/state/algeria-DZ?info=elements-on-the-lists.

  Jamais Wikidata pour la liste elle-même : il range par exemple le melhoun parmi les éléments algériens. Wikidata ne
  sert qu'aux coordonnées (CC0).
- `publier.ts` : lit les contours des wilayas (`divisions-administratives`), construit
  - `inscriptions-unesco` (principal, JSON + CSV) ;
  - `lieux-unesco` (GeoJSON).

  Il ne publie une version que si les fichiers ont changé.

## Mettre à jour (après chaque session du Comité, en décembre)
1. Ajouter les nouvelles lignes dans `INSCRIPTIONS` (titre officiel anglais, traduction française, année, adresse de la
   page UNESCO, lieu seulement si la région est citée dans le titre ou la fiche).
2. `npx vitest run test/patrimoine-unesco.test.ts` (adapter les nombres attendus).
3. Après la fusion : action « Synchro patrimoine-unesco », `essai` décoché, `forcer` coché.

## Commandes
```
npx tsx scripts/patrimoine-unesco/publier.ts --essai --sortie /tmp/unesco   # fichiers locaux, rien n'est publié
npx tsx scripts/patrimoine-unesco/publier.ts --verifier                     # échéance (365 jours)
```
Migration data-dz : `20261206000045_patrimoine_unesco.sql` (source `unesco`, synchronisation `patrimoine-unesco`).
