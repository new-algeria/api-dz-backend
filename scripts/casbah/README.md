# La Casbah d'Alger en 3D

Donnée `casbah-alger-3d` : la Casbah sur son relief, avec ses patios et ses monuments nommés, à explorer sur la fiche du
site ou à ouvrir dans Blender et SketchUp.

| Étape | Fichier | Ce qu'il fait |
|---|---|---|
| 1 | `contours.py` | Bâtiments, patios, périmètre et trait de côte d'OpenStreetMap, lus dans Overture Maps |
| 2 | `../batiments-3d/hauteurs.py` | Hauteur estimée de chaque bâtiment (Google Open Buildings 2.5D Temporal, 2023) |
| 3 | `relief.py` | Sol estimé d'après Copernicus DEM GLO-30, sans les toits |
| 4 | `modele.py`, `monuments.py` | Le modèle web et la maquette (`.glb`, `.obj`, `.stl`), à partir de la même géométrie |
| — | `calculer.py` | Enchaîne le tout et écrit `rapport.json` |
| 5 | `contenu.ts`, `publier.ts` | Textes de la fiche, contrôles, publication par l'API |

```bash
pip install -r scripts/casbah/requirements.txt
python -m unittest discover -s scripts/casbah
python scripts/casbah/calculer.py --cache CACHE --sortie SORTIE     # moins d'une minute
npx tsx scripts/casbah/publier.ts --essai --sortie SORTIE           # ne publie rien
```

## À savoir
- **OpenStreetMap et non Google** pour les contours : dans des ruelles aussi serrées, la détection automatique fond les
  maisons ensemble et ne voit pas les patios.
- **Monuments** : un contour redessiné peut changer d'identifiant dans OpenStreetMap. La publication s'arrête alors et
  nomme le monument ; il suffit de corriger `monuments.py`.
- **Relief** : une ouverture morphologique retire les bosses des toits. Contrôle de décembre 2026 : 120 m à la Citadelle,
  pour 118 m de dénivelé annoncés dans la documentation du site.
- **Pour aller plus loin** : dessiner dans OpenStreetMap les maisons des grands pâtés de la haute Casbah améliore la
  maquette au passage suivant, sans rien changer ici.
