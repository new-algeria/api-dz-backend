# La Terre vue du ciel : forêts, occupation du sol, neige, poussières

Quatre données de data-dz calculées à partir d'images satellite, toutes ramenées aux 69 wilayas (contours
`wilaya-boundaries` de la donnée `divisions-administratives`, cellules pondérées par leur surface réelle).

| Calcul | Donnée | Source | Accès | Fréquence |
|---|---|---|---|---|
| `forets.py` | `forets-wilayas` | Global Forest Change (Hansen, université du Maryland), ≈ 30 m, CC BY 4.0 | bucket public Google, sans clé | 365 jours |
| `occupation_sol.py` | `occupation-sol-wilayas` | ESA WorldCover (10 m, lu à ≈ 90 m), CC BY 4.0 | bucket public AWS, COG lus à distance | 365 jours |
| `neige.py` | `neige-algerie` | NASA MODIS MOD10CM (0,05°), NSIDC | CMR + NSIDC, **jeton `EARTHDATA_TOKEN`** | 30 jours |
| `poussieres.py` | `poussieres-wilayas` | NASA MODIS MOD08_M3 (1°), LAADS DAAC | OPeNDAP du LAADS, sans jeton | 30 jours |

Code commun (réseau, wilayas, surfaces, sorties) : `commun.py`. Textes des fiches et contrôles : `contenu.ts` (testé par
`test/teledetection.test.ts`). Publication : `publier.ts <calcul>` (module commun `scripts/commun/publication.ts`).

```bash
python -m venv .venv && .venv/bin/pip install -r scripts/teledetection/requirements.txt
.venv/bin/python -m unittest discover -s scripts/teledetection
.venv/bin/python scripts/teledetection/forets.py --sortie /tmp/forets          # ≈ 860 Mo téléchargés puis supprimés
.venv/bin/python scripts/teledetection/occupation_sol.py --sortie /tmp/sol    # ≈ 40 s
.venv/bin/python scripts/teledetection/poussieres.py --sortie /tmp/poussieres # ≈ 70 min la première fois
EARTHDATA_TOKEN=… .venv/bin/python scripts/teledetection/neige.py --sortie /tmp/neige
npx tsx scripts/teledetection/publier.ts forets --essai --sortie /tmp/forets
```

## Forêts (`forets.py`)
- Dernière version `GFC-AAAA-v1.N` trouvée seule dans le bucket ; 9 tuiles de 10° × 10° (3 couches : `treecover2000`,
  `lossyear`, `gain`) lues par bandes de 1 000 lignes ; les bandes sans arbre (désert) sont sautées.
- Couvert arboré = couvert ≥ 30 % en 2000 (seuil de Global Forest Watch) ; perte de l'année = cellule de ce couvert dont
  la perte est datée de l'année ; gain = arbres apparus de 2000 à 2012 (seule période publiée).
- **Perte de couvert arboré ≠ déforestation** : en Algérie, surtout des incendies ; toujours le dire.

## Occupation du sol (`occupation_sol.py`)
- Dernière version `vNNN/AAAA` du bucket (v200 = 2021) ; tuiles de 3° × 3° lues à 3 600 × 3 600 cellules (aperçus
  intégrés des COG) : les parts par wilaya ne changent pas, et on lit ≈ 200 Mo au lieu de ≈ 4 Go.
- Une seule carte (ESA déconseille de comparer v100 et v200). Mention obligatoire : « © ESA WorldCover project / Contient
  des données Copernicus Sentinel modifiées ».

## Neige (`neige.py`)
- Fichiers trouvés par le CMR (`NSIDC_CPRD`, sinon `NSIDC_ECS`), téléchargés avec le jeton ; une redirection vers un lien
  signé S3 est suivie sans renvoyer le jeton, un renvoi vers la connexion Earthdata arrête le calcul avec une aide.
- Le compte Earthdata doit avoir autorisé le NSIDC (télécharger une fois un fichier depuis https://nsidc.org/data/mod10cm).
- Hiver « 2024 » = octobre 2023 → mai 2024 ; neige cumulée = somme des surfaces enneigées des 8 mois (km² × mois).

## Poussières (`poussieres.py`)
- Deux variables seulement (`AOD_550_Dark_Target_Deep_Blue_Combined_Mean_Mean`, `Deep_Blue_Angstrom_Exponent_Land_Mean_Mean`),
  cadre 38° N → 18° N, 9° O → 13° E, demandées en `.ascii` au serveur OPeNDAP : **une requête à la fois**, pause d'une
  seconde, mois gardés dans le cache (même après un échec). Les fichiers complets font ≈ 370 Mo par mois.
- L'AOD mesure toute la colonne d'air (surtout des poussières du Sahara), pas les particules respirées au sol.
