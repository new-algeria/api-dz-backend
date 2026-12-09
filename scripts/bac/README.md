# Moyennes minimales d'orientation du BAC

Robot de la donnée `moyennes-min-orientation-bac-2026` (titre « Moyennes minimales d'orientation du BAC, 2023 à … »).

- `calculer.py` télécharge les PDF officiels « Moyennes minimales BAC AAAA » du MESRS (repris par l'ESI et l'UMMTO, liste `EDITIONS`), lit les tableaux case par case avec pdfplumber et écrit :
  - `series-phares` (principal) : format long `annee` / `indicateur` / `valeur` / `unite` pour les filières de `SERIES_PHARES` (Min1, sur 20) : la fiche affiche une courbe avec un sélecteur de filière ;
  - `moyennes-minimales` : toutes les lignes de toutes les années (même colonnes que la proposition d'origine, plus `source_pdf`).
- `contenu.ts` : textes de la fiche et contrôles ; `publier.ts` : publication avec `lancerPublication()`.

```bash
pip install -r scripts/bac/requirements.txt
python -m unittest discover -s scripts/bac
python scripts/bac/calculer.py --cache /tmp/bac/cache --sortie /tmp/bac/sortie   # ≈ 2 min
npx tsx scripts/bac/publier.ts --essai --sortie /tmp/bac/sortie
```

## Chaque été
Ajouter la nouvelle édition dans `EDITIONS` (adresse du PDF, phase annoncée par la page qui le publie), vérifier en essai, fusionner, puis lancer l'action « Synchro moyennes du BAC » avec « forcer ». Une série phare dont le code change bloque la publication : corriger `SERIES_PHARES`.

## Limites
- Les PDF n'indiquent pas la phase d'affectation (`phase_affectation` vide pour 2024).
- Avant 2023, les codes de filière étaient différents (« 700 » pour Médecine) : pas repris.
- BAC 2022 : seulement sur services.mesrs.dz, injoignable depuis l'étranger (et depuis GitHub Actions).
- Pour le BAC 2026, la lecture est identique (codes et moyennes) aux 5 063 lignes de la proposition d'origine.
