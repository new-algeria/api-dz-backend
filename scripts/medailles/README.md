# Médailles de l'Algérie aux Jeux olympiques et paralympiques

Publie la donnée `medailles-olympiques-algerie` à partir d'une liste **tenue à la main** (`contenu.ts`), sans téléchargement.

- **Jeux olympiques** : les 20 médailles (1984–2024), une par une, vérifiées sur deux sources indépendantes :
  Wikidata (participants des épreuves avec leur rang, `P710` / `P1352`) et l'article « Algérie aux Jeux olympiques » de Wikipédia.
- **Jeux paralympiques** : bilans par édition et par sport du Comité international paralympique (96 médailles, 1992–2024).

Fichiers : `medailles-par-annee` (principal, format long), `medailles-olympiques`, `bilan-par-edition`, `bilan-par-sport`.

## Mettre à jour (après chaque olympiade)
1. Ajouter les médailles olympiques dans `MEDAILLES_OLYMPIQUES`, l'édition dans `EDITIONS` (olympiques et paralympiques),
   le bilan paralympique dans `PARALYMPIQUES_PAR_ANNEE` et `PARALYMPIQUES_PAR_SPORT`.
2. Vérifier chaque médaille sur Wikidata et sur les résultats officiels (olympics.com, paralympic.org).
3. Mettre à jour les totaux attendus dans `test/medailles.test.ts`, puis lancer la GitHub Action « Synchro médailles » avec « forcer ».

```bash
npx tsx scripts/medailles/calculer.ts --sortie /tmp/medailles
npx tsx scripts/medailles/publier.ts --essai --sortie /tmp/medailles
```

Synchronisation `medailles` (365 jours), migration data-dz `20261214000053`.
