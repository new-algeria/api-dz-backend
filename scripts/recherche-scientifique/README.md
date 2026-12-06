# Synchronisation de la recherche scientifique algérienne (OpenAlex)

Publie la donnée `recherche-scientifique-algerie` : les publications scientifiques dont au moins un auteur est rattaché
à un établissement algérien, depuis 2000, par année, par domaine, par pays partenaire et par établissement.

- **Source** : API d'[OpenAlex](https://openalex.org) (`https://api.openalex.org`), données **CC0**, sans clé.
  Une clé gratuite peut être fournie dans le secret GitHub facultatif `OPENALEX_API_KEY` (budget quotidien plus large) ;
  le robot fait une soixantaine d'appels `group_by`, très légers.
- **Filtre** : `authorships.institutions.country_code:DZ`, `is_paratext:false`, types `article`, `review`,
  `conference-paper`, `book-chapter`, `book` (`FILTRE_BASE` de `contenu.ts`). Dernière année = année civile précédente
  (`--derniere-annee` pour changer).
- **Source data-dz** : `openalex` (nouvelle), licence `CC0-1.0`, catégorie `education`.
- **Synchronisation** : ligne `recherche-scientifique` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20261212000051_synchro_recherche_scientifique.sql`. Workflow `.github/workflows/recherche-scientifique-sync.yml`
  (chaque mardi, ne travaille qu'à l'échéance ou si « forcer »).

## Fichiers publiés

- `publications-annuelles` (principal, JSON + CSV) : format long `annee`, `indicateur`, `valeur`, `unite`
  (5 indicateurs : publications, accès ouvert, copublications internationales, et leurs parts en %).
- `publications-par-domaine` : domaine principal (26 domaines d'OpenAlex, noms français dans `DOMAINES`) par année.
- `pays-de-copublication` : 40 premiers pays par année (noms fr / ar par `Intl.DisplayNames`, Palestine imposée,
  Israël exclu : `PAYS_EXCLUS`, demande du responsable).
- `etablissements` (GeoJSON) : établissements algériens d'OpenAlex (position = ville), wilaya par `localiser()` sur les
  contours `wilaya-boundaries`, publications (total et 5 dernières années), part en accès ouvert, citations, indice h,
  ROR, Wikidata. Nom français d'OpenAlex s'il existe, sinon nom anglais mis en français (`franciser()`), l'original dans
  `nom_openalex`.

## À savoir

- **Creux de 2022** : la baisse apparente (≈ 23 800 → 13 800) vient surtout des revues nationales (ASJP) moins bien
  indexées par OpenAlex à partir de 2022 ; les grandes maisons d'édition et les copublications internationales continuent
  de progresser. Le README de la donnée le dit.
- Une publication cosignée par plusieurs établissements compte pour chacun (la somme des établissements dépasse le total).
- Contrôles avant publication : total de la dernière année entre 5 000 et 200 000, sous-totaux ≤ total, au moins
  50 établissements localisés, lignes attendues (années × 5 indicateurs).

## Lancer en local

```bash
npx tsx scripts/recherche-scientifique/calculer.ts --sortie /tmp/openalex
npx tsx scripts/recherche-scientifique/publier.ts --essai --sortie /tmp/openalex
```
