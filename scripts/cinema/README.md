# Le cinéma algérien, film par film

Publie la donnée `cinema-algerien` à partir de listes **tenues à la main**, relevées sur Wikidata (CC0) et recoupées avec les articles de Wikipédia en français.

| Fichier | Contenu |
|---|---|
| `films.json` | Un film par ligne ; `sources` : qui compte l'Algérie parmi les pays de production |
| `prix.json` | Grandes récompenses (sélection) |
| `oscars.json` | Films envoyés par l'Algérie aux Oscars |
| `images.json` | Images de Wikimedia Commons, avec auteur et licence : par film (`affiche` ou `photo`), par personne (`portraits`, pour ses films sans image) |
| `ecartes.json` | Films relus et non retenus, avec la raison (ils ne sont plus proposés) |

## Règles
- Un film de cinéma **produit ou coproduit par l'Algérie** depuis 1962 : ni série, ni téléfilm, ni émission, ni film étranger seulement tourné ici.
- Année et réalisation obligatoires. Une durée ou un titre arabe inconnu reste `null`, jamais deviné.
- `annee` : sortie ou première présentation publique. Quand les sources diffèrent, lire l'article et trancher.
- **Images** : regarder l'image (P18 de Wikidata n'est pas toujours le film : une rue, un logo…) et sa licence sur Commons. Une affiche dite « domaine public » n'est reprise que jusqu'à 1976 (50 ans, droit algérien) : pour les suivantes, l'étiquette de Commons est souvent fausse, il faut une vraie licence libre. Le site héberge une copie : la même image dans `public/cinema/` de data-dz (`python3 scripts/images-cinema.py`).
- Jamais de résumé copié. Jamais « tous les films algériens » : la liste est incomplète.

## Ajouter un film
À chaque passage, le robot relit Wikidata et liste les films inconnus dans le rapport (`a_relire`), sans rien ajouter. Pour chacun : une ligne dans `films.json` ou dans `ecartes.json`, puis `npm test` et la GitHub Action « Synchro cinéma » avec « forcer ».
Chaque année : prix de la saison, film envoyé aux Oscars (`oscars.json`, remplacer « À venir » après la cérémonie).

```bash
npx tsx scripts/cinema/calculer.ts --sortie /tmp/cinema
npx tsx scripts/cinema/publier.ts --essai --sortie /tmp/cinema
```

Synchronisation `cinema` (365 jours), source `compilation-data-dz`, migration data-dz `20270129000099`.
