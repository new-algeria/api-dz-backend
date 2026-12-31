# Les villes d'Algérie en 3D

Donnée `batiments-3d` (Alger, Oran, Constantine, Béjaïa) : un peu plus d'un million de bâtiments avec leur hauteur estimée, en un modèle 3D par
agglomération, affiché sur la fiche du site avec CesiumJS, et une maquette du centre à ouvrir dans un logiciel de 3D ou à imprimer. Indépendante de `batiments-communes` (`scripts/batiments/`),
qui ne garde que des totaux par commune.

## Fonctionnement

| Étape | Fichier | Ce qu'il fait |
|---|---|---|
| 1 | `collecter.py` | Empreintes Google Open Buildings v3 autour de chaque ville, périmètre de l'agglomération, commune de chaque bâtiment |
| 2 | `hauteurs.py` | Hauteur de chaque bâtiment, lue à distance dans Open Buildings 2.5D Temporal (2023) |
| 3 | `sol.py` | Couleur de chaque toit (Sentinel-2) et sol dessiné (OpenStreetMap, lu dans Overture Maps) |
| 4 | `tuiles.py` | Modèle 3D Tiles 1.1 dans une archive `.3tz`, avec son sol |
| 5 | `maquette.py`, `formats.py` | Centre de la ville (4 km de côté) en `.glb`, `.obj` et `.stl` |
| — | `calculer.py` | Enchaîne le tout, écrit un `.3tz` et les trois maquettes de chaque ville, et `rapport.json` |
| 6 | `contenu.ts`, `publier.ts` | Textes de la fiche, contrôles, publication par l'API |
| à la main | `calculer.py --controle`, `verifier_hauteurs.py` | Compare les hauteurs aux étages connus dans OpenStreetMap ; rien n'est publié |

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r scripts/batiments-3d/requirements.txt
python -m unittest discover -s scripts/batiments-3d
python scripts/batiments-3d/calculer.py --cache CACHE --sortie SORTIE     # quatre villes : environ 8 min, 5 Go de mémoire
npx tsx scripts/batiments-3d/publier.ts --essai --sortie SORTIE           # ne publie rien
```

Le premier passage télécharge trois tuiles d'empreintes (1,8 Go) dans `CACHE`. Workflow : `batiments-3d-sync.yml`.

## Choix techniques

- **Périmètre.** Règle de l'ONS (*Armature urbaine 2008*, 4.2.4) appliquée au bâti d'aujourd'hui : au moins 100 constructions, aucune à
  plus de 200 m de la plus proche, contour à 200 m. Calcul sur une grille de 10 m (distance au bâti), pas par réunion de tampons : la
  mémoire ne dépend pas du nombre de bâtiments. Le calcul s'arrête si l'agglomération touche le bord du cadre de recherche.
- **Villes satellites.** La règle stricte laisse dehors Ali Mendjeli et El Khroub, à quelques centaines de mètres de Constantine. On ajoute
  les ensembles d'au moins 10 000 bâtiments à moins de 1,5 km (`zone` = `satellite`). C'est **notre** choix, pas celui de l'ONS. Blida, à
  plus de 2 km de l'agglomération d'Alger, n'en fait pas partie.
- **Identifiants.** Le « plus code » fourni par Google : il ne dépend ni de l'ordre de lecture ni du périmètre. Deux bâtiments qui
  partagent un code sont départagés par leurs coordonnées (`-2`).
- **Hauteurs.** Raster fourni à 0,5 m, précision réelle d'environ 4 m : on lit la vue réduite à 2 m, moyenne exacte des pixels d'origine,
  16 fois plus légère. Médiane des pixels de présence ≥ 0,5. Sans pixel exploitable, la hauteur reste **vide**.
- **3D Tiles.** Carreaux de 4 km puis quarts ; chaque tuile garde ses 1 200 plus gros bâtiments et passe les autres (raffinement ADD) :
  aucun bâtiment n'est envoyé deux fois. Positions au pas de 10 cm, compression meshopt puis zip. L'ombrage est dessiné dans le modèle,
  donc la couleur d'un toit est exactement celle de la légende.
- **Mode « Réaliste » du site** (demande du responsable) : trois ajouts au `.3tz`, sans nouveau fichier publié.
  - *Toits* : propriété `toit` (rouge, vert, bleu) de chaque bâtiment, relevée sur une image Copernicus Sentinel-2 L2A du printemps 2026,
    choisie à la main sans nuage (`SCENES`, dépôt public d'AWS, sans clé). Un pixel fait 10 m : une petite maison est mêlée à ses voisines.
  - *Façades* : attribut `_FACADE` (travées, étages) par sommet, dans deux octets jusque-là vides. Le site y dessine des fenêtres
    régulières : **une illustration**, aucune donnée libre ne décrit les vraies. Rien pour une hauteur inconnue.
  - *Sol* : `sol.json`, puis par tuile Web Mercator `sol_<z>_<x>_<y>.webp` (teinte Sentinel-2, un pixel de bord) et `.json` (rues, rails,
    parcs, eau, arbres en unités de 1/4096 de tuile, premier point puis écarts). Zoom 14 à moins de 1,5 km d'un bâtiment, zoom 12 autour.
    Le navigateur dessine les tracés à la taille voulue : nets partout, pour 2 à 4 Mo par ville, alors que des images nettes en
    pèseraient des centaines. Les noms de `SURFACES` et `LIGNES` sont lus par `src/lib/sol-3d.ts` du site : à changer des deux côtés.
  - Pas de photo aérienne : celles qui sont nettes (Esri, Google, Airbus) ne sont pas libres.
- **Une archive par ville** plutôt que des centaines de fichiers : l'API lit chaque tuile par morceau dans R2
  (`/v1/datasets/batiments-3d/3d/…`, `src/lib/modele-3d.ts`), R2 reste privé, et une version se publie d'un bloc.
- **Seulement les modèles 3D et les maquettes** (choix du responsable) : ni GeoParquet, ni tableau par commune, ni contours. Chaque bâtiment porte déjà son
  identifiant, sa hauteur et sa surface dans le modèle. La donnée n'a donc ni lignes, ni colonnes, ni aperçu.
- **Maquette du centre (GLB).** Le `.3tz` ne s'ouvre pas dans un logiciel de modélisation. `centre-<ville>.glb` est un glTF 2.0 **sans aucune
  extension** (ni compression, ni quantification) : 11 000 à 17 000 bâtiments, 3 à 5 Mo. En mètres, origine au centre du carré, nord exact
  (projection centrée sur la ville, pas l'UTM). Volumes fermés, un objet par classe de hauteur. Contrôlé avec le validateur de Khronos
  (aucune erreur) et ouvert dans Blender 5.3 en décembre 2026 ; pas essayé dans SketchUp, dont la version actuelle importe le GLB.
- **OBJ et STL** (`formats.py`, partagé avec la Casbah), demandés par un utilisateur : la même géométrie que le GLB. OBJ en mètres, couleur
  sur chaque sommet (pas de `.mtl` à côté, il se perdrait). STL en millimètres à l'échelle 1:20 000 (20 cm de côté), sur une plaque de
  2 mm où les bâtiments s'enfoncent un peu. Ouverts dans Blender 5 : mêmes dimensions, volumes fermés. Pas imprimés.
- **Taille.** Quatre villes font environ 190 Mo ; au-delà de 200 Mo, l'API ne propose plus le paquet complet (`TAILLE_MAX_PAQUET`).
- **Reproductible.** Mêmes sources, mêmes fichiers à l'octet près (Overture Maps publie une édition par mois : le sol suit) : une version n'est publiée que si l'empreinte SHA-256 d'un modèle change,
  ou si la version en ligne porte des fichiers en trop.

## Limites, à toujours rappeler

- Hauteurs **estimées**, jamais mesurées : 4 m d'écart en moyenne avec les étages connus à Alger (8 518 bâtiments, décembre 2026).
- Périmètre **calculé**, ni officiel ni identique aux cartes de l'ONS de 2008.
- Volumes simplifiés (toit plat) sur un **sol plat** : ni les collines d'Alger, ni les gorges du Rhumel, ni la montagne au-dessus de Béjaïa.
- Mode réaliste : couleurs relevées à 10 m près, façades et fenêtres **illustratives**, largeur des rues approximative.
- Dans un port, un navire ou une grue peut être pris pour un bâtiment.

## Étendre à une autre ville

Ajouter une ligne à `VILLES` (`collecter.py`), à `SCENES` (`sol.py`), à `CENTRES` (`maquette.py`), à `VILLES` et `ATTENDUS` et `NOMS` (`contenu.ts`), et une vue de départ dans `VUES_VILLES` du site
(`src/lib/batiments-3d.ts`, dépôt data-dz), avec son nom dans les trois langues et ses deux images. Fusionner le site avant de publier. Pour tout le pays : un fichier par wilaya, les limites de taille de l'API (100 Mo) étant déjà
à moitié atteintes par Alger.

## Licences

Google Open Buildings v3 et 2.5D Temporal : CC BY 4.0 ou ODbL 1.0 au choix. Communes : GeoAlgeria, ODbL 1.0. Sol : © contributeurs
OpenStreetMap, ODbL 1.0, lu dans Overture Maps. Couleurs : « Contient des données Copernicus Sentinel modifiées ». L'ensemble est publié
sous **ODbL 1.0**, comme `batiments-communes`.
