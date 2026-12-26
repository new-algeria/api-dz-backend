# Les animaux d'Algérie

Publie la donnée `animaux-algerie` (une ligne par animal) à partir d'une liste **tenue à la main** (`animaux.ts`).
Les signalements (nombre, dernière année) sont relus dans la donnée `faune-algerie` du catalogue (GBIF).

Le site affiche ce fichier en galerie de photos ; les photos sont hébergées par le site (`public/animaux/<id>.webp`, dépôt data-dz).

## Ajouter un animal
1. Une entrée dans `animaux.ts` : textes en français, anglais et arabe, zone **large** (jamais un lieu précis pour une espèce
   menacée), statut mondial de l'UICN, photo libre de Wikimedia Commons avec son auteur et sa licence (ou `null`).
2. La photo dans le dépôt data-dz : `public/animaux/<id>.webp`, entière (jamais recadrée), 500 px de large.
3. `npm test`, puis la GitHub Action « Synchro animaux » avec « forcer ».

```bash
npx tsx scripts/animaux/calculer.ts --sortie /tmp/animaux
npx tsx scripts/animaux/publier.ts --essai --sortie /tmp/animaux
```

Synchronisation `animaux` (365 jours), source `compilation-data-dz`, migration data-dz `20270111000081`.
