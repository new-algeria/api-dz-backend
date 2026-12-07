# Le réseau routier de l'Algérie (OpenStreetMap)

`calculer.py` lit l'extrait Geofabrik de l'Algérie avec pyosmium (≈ 300 Mo, comme le robot OpenStreetMap ; **jamais
Overpass**), garde les voies `highway` de circulation et additionne la longueur de chaque tronçon (haversine) dans la
commune qui contient son milieu (grille des communes de 0,004°, contours GeoAlgeria). Les wilayas sont la somme de leurs
communes ; population des wilayas : donnée `population-wilayas`.

Classes publiées : autoroutes, voies express, routes principales, secondaires, tertiaires, rues et routes locales, pistes
(`CLASSES`). `routes_km` = total sans les pistes ; routes nationales = tronçons dont la `ref` est « RN… » (`MOTIF_RN`).
Le tracé des autoroutes et voies express est publié en GeoJSON (`grands-axes`, un point tous les 50 m au plus).

```bash
pip install -r scripts/routes/requirements.txt
python -m unittest discover -s scripts/routes
python scripts/routes/calculer.py --sortie /tmp/routes           # ou --pbf extrait.osm.pbf
npx tsx scripts/routes/publier.ts --essai --sortie /tmp/routes
```

Donnée `routes-algerie` (ODbL, source `openstreetmap`, catégorie `transport`) ; longueurs **estimées** (carte
collaborative, chaussées séparées comptées deux fois). Workflow `routes-sync.yml`, synchronisation `routes` (30 jours).
