# Où aller avec un passeport algérien ?

Publie la donnée `passeport-algerien` : ce que chaque pays demande à un Algérien pour un court séjour.

- `releve.ts` : relevé de la page Wikipédia « Visa requirements for Algerian citizens » (CC BY-SA 4.0), sans correction.
- `destinations.ts` : ce que data-dz ajoute — règles plus récentes (avec date et source), notes en trois langues, pays à confirmer.

Chaque mois, la page est comparée au relevé. **Rien n'est repris tout seul** : la GitHub Action publie la liste relue, puis passe en rouge avec le nom des pays qui ont changé.

## Mettre à jour
1. Vérifier le pays signalé auprès d'une source officielle ou d'un article qui la cite.
2. Changer sa ligne dans `releve.ts` (et retirer sa correction de `destinations.ts` si la page est redevenue juste), ses notes, `VERSION_PAGE` et `VERIFIE_LE`.
3. `npm test`, puis la GitHub Action « Synchro passeport algérien » avec « forcer ».

```bash
npx tsx scripts/passeport/calculer.ts --sortie /tmp/passeport
npx tsx scripts/passeport/publier.ts --essai --sortie /tmp/passeport
```

Les fichiers « Passport Index » que l'on trouve sur GitHub ne sont **pas** libres : leur licence MIT ne couvre que le code.

Synchronisation `passeport` (30 jours), source `wikipedia`, migration data-dz `20270126000096`.
