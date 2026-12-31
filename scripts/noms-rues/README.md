# Les noms de rues de l'Algérie

Publie la donnée `noms-de-rues` : quel nom revient le plus dans les rues d'Algérie, et où ?

- **Source** : voies d'OpenStreetMap lues dans la dernière édition d'Overture Maps (stockage S3 public, sans clé, moins
  d'une minute pour tout le pays). **Jamais Overpass.** Contours des communes : `divisions-administratives` (GeoAlgeria).
- **Licence** : ODbL 1.0. Source data-dz `openstreetmap`, catégorie `culture-tourisme`. Exclue des décomptes de
  `/v1/wilayas` (`DONNEES_NON_COMPTEES`).
- **Synchronisation** : ligne `noms-rues` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
  `20270127000097_synchro_noms_rues.sql`. Workflow `.github/workflows/noms-rues-sync.yml`.

## Méthode

1. `calculer.py` lit les voies nommées et la commune du milieu de chacune (grille de `scripts/routes/`).
2. `noms.py` sépare le français et l'arabe, retire le type de voie (rue, avenue, نهج…) et écarte ce qui n'est pas un nom
   de rue : numéros de route, évitements, pistes, bretelles, cités, trajets.
3. Deux écritures d'un même nom ont la même clé : accents, titres (chahid, colonel…), dates de vie, lettres doublées,
   transcriptions (`ou / u`, `ch / sh`, `dj / j`) et ordre des mots ne comptent pas. Dans une même commune, une lettre
   d'écart est acceptée pour un nom long. Une rue bilingue relie son nom français à son nom arabe.
4. `reference.txt` fixe, **à la main**, le nom affiché, l'arabe, le thème et une phrase pour les noms les plus portés, avec
   les écritures que la règle ne rapproche pas. Une écriture précédée de `*` ne compte qu'avec un titre : « Colonel
   Bouguerra » est M'hamed Bougara, « Rue Bouguerra » non.
5. `classer.py` donne le thème et le genre par des règles prudentes : au moindre doute, « Non classé » ou vide.

**Une rue** = un nom et un type de voie dans une commune. Le rang suit le **nombre de communes**.

## Limites, à rappeler partout

- Environ 4 % des kilomètres de rues ont un nom sur OpenStreetMap (14 % à Alger) : « dans au moins N communes », jamais
  un inventaire complet. `couverture-wilayas` donne la part de chaque wilaya.
- Même nom ne veut pas dire même personne : seuls les noms de `reference.txt` ont été relus à la main.

## Fichiers publiés (JSON et CSV)

- `noms-les-plus-portes` (principal) : 50 personnes, dates et symboles. `nom` reste la première colonne : le site en fait
  un graphique en barres.
- `tous-les-noms` : rang, thème, genre, écritures regroupées (8 au plus).
- `rues` : une ligne par rue, avec commune, wilaya, longueur, `lat`, `lon`. Pas de GeoJSON : la carte prendrait la place du
  graphique ; l'API le convertit à la demande.
- `noms-par-wilaya` (20 premiers), `couverture-wilayas`, `themes`.

## Corriger un nom

Deux écritures à réunir, un nom mal classé, une phrase à ajouter : une ligne dans `reference.txt`
(`nom|nom arabe|thème|genre|qui|écritures latines;…|écritures arabes;…`), puis les tests.

## Lancer en local

```bash
pip install -r scripts/noms-rues/requirements.txt
python -m unittest discover -s scripts/noms-rues
python scripts/noms-rues/calculer.py --sortie /tmp/noms-rues
npx tsx scripts/noms-rues/publier.ts --essai --sortie /tmp/noms-rues
```
