# La terre sous nos pieds : relief, surfaces brûlées, sols

Trois données de data-dz calculées commune par commune (contours `commune-boundaries` de la donnée
`divisions-administratives`, GeoAlgeria, ODbL, chargés par `scripts/communes/calculer.py`), puis additionnées par wilaya.
Les noms et contours des communes venant de GeoAlgeria, les trois données sont publiées sous **ODbL 1.0**.

| Calcul | Donnée | Source | Accès | Fréquence |
|---|---|---|---|---|
| `relief.py` | `relief-wilayas` | Copernicus DEM GLO-90 (ESA, DLR, Airbus), ≈ 90 m | bucket public AWS, COG lus à distance, sans clé | 365 jours |
| `brulures.py` | `surfaces-brulees-algerie` | NASA MODIS MCD64A1 v6.1 (500 m, mensuel) | LAADS DAAC, **jeton `EARTHDATA_TOKEN`** | 30 jours |
| `sols.py` | `sols-wilayas` | ISRIC SoilGrids 2.0 (1 km), CC BY 4.0 | files.isric.org, COG lus à distance, sans clé | 365 jours |

Textes des fiches et contrôles : `contenu.ts` (testé par `test/terre.test.ts`). Publication : `publier.ts <relief|brulures|sols>`
(module commun `scripts/commun/publication.ts`). Tests Python : `python -m unittest discover -s scripts/terre`.

```bash
pip install -r scripts/terre/requirements.txt
python scripts/terre/relief.py --sortie /tmp/relief            # ≈ 2 min, ≈ 1,9 Go lus à distance
python scripts/terre/sols.py --sortie /tmp/sols                # ≈ 1 min
EARTHDATA_TOKEN=… python scripts/terre/brulures.py --sortie /tmp/brulures   # ≈ 1 h la première fois
npx tsx scripts/terre/publier.ts relief --essai --sortie /tmp/relief
```

## Relief (`relief.py`)
- Tuiles de 1° × 1° de `copernicus-dem-90m` (liste `tileList.txt` : pas de tuile en mer), 4 lectures à la fois, rangée
  N37 comprise (le cap Bougaroun dépasse 37° N).
- Cellules pondérées par leur surface ; médiane par histogramme de 25 m ; pente par différences finies dans chaque tuile
  (bords calculés d'un seul côté) ; point le plus haut de chaque wilaya avec sa position (`points-culminants`).
- Modèle de **surface** (bâtiments et arbres compris) ; sommets arrondis vers le bas par la maille de 90 m.

## Surfaces brûlées (`brulures.py`)
- Tuiles h17–h19 × v05–v07 de la grille sinusoïdale ; les contours des communes sont projetés dans cette grille
  (x = R·λ·cos φ, y = R·φ, R = 6 371 007,181 m) puis rasterisés une fois par tuile.
- Pixel brûlé le mois du fichier si `Burn Date` est entre 1 et 366 ; 21,47 ha par pixel.
- Résultat de chaque fichier (hectares par commune) gardé dans `cache/mcd64a1/` (cache d'Actions) ; seules les années
  complètes sont publiées. Le LAADS répond parfois 404 un instant à un fichier listé : 4 essais.
- Estimations satellite : petits feux souvent manqués, chaumes et steppes comptés ; différent des chiffres de la DGF.

## Sols (`sols.py`)
- Cartes agrégées à 1 km (`data_aggregated/1000m`), projection homolosine de Goode (cellules de 1 km²) ; seule la
  fenêtre de l'Algérie est lue ; contours des communes projetés avec pyproj (`+proj=igh`).
- Couche 0–30 cm = moyenne des couches 0–5, 5–15, 15–30 cm pondérée par leur épaisseur ; stock de carbone `ocs_0-30cm`.
- Texture : triangle de l'USDA sur les parts moyennes. Pas de valeur sous les villes (17 communes du centre d'Alger).
