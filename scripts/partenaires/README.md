# Synchronisation « L'Algérie et ses partenaires, pays par pays »

Publie la donnée `partenaires-algerie` : pour chaque pays, les échanges de biens avec l'Algérie, l'aide publique au
développement versée à l'Algérie et les étudiants algériens accueillis, avec son contour, son identifiant Wikidata et
son drapeau (le site affiche le drapeau dans la popup de la carte et dans l'aperçu).

## Sources

| Relation | Source | Licence |
|---|---|---|
| Commerce de biens | fichier `partenaires` de la donnée data-dz `commerce-exterieur-algerie` (CEPII BACI, tous les partenaires, chaque année) | Etalab 2.0 |
| Aide au développement | OCDE, tableau CAD 2a (`OECD.DCD.FSD,DSD_DAC2@DF_DAC2A`, receveur DZA), mesures 206 (APD nette, versements) et 240 (APD brute), dollars courants, depuis 1960 | CC BY 4.0 |
| Étudiants | Institut de statistique de l'UNESCO, indicateur 26421 (étudiants en mobilité internationale venant d'Algérie, par pays d'accueil), API publique sans clé | CC BY-SA 3.0 IGO |
| Contours | Natural Earth, pays au 1:50 m (`ne_50m_admin_0_countries.geojson`), coordonnées arrondies à 3 décimales | domaine public |
| Wikidata et drapeaux | colonne `WIKIDATAID` de Natural Earth, puis propriété P41 de Wikidata (drapeau actuel : rang préféré sans date de fin, jamais déprécié) | CC0 |

Les hôtes `sdmx.oecd.org` et `api.uis.unesco.org` doivent être joignables (ils le sont depuis GitHub Actions).
En local derrière un proxy : `NODE_USE_ENV_PROXY=1 npx tsx scripts/partenaires/calculer.ts`.

## Fichiers publiés

- `partenaires` (principal, GeoJSON) : un pays par entité, seulement s'il a au moins une relation enregistrée (ni
  l'Algérie, ni l'Antarctique). Propriétés dans cet ordre, car la popup du site montre les trois premiers champs texte :
  `nom`, `resume` (« Échanges 2024 : … M$ · aide 2024 : … M$ · N étudiants algériens (2024) »), `nom_ar`, `resume_ar`,
  puis `continent`, `code_iso3`, dernières valeurs et leur année, `wikidata`, `wikimedia_commons` (« File:Flag of … »).
- `pays-par-annee` (JSON, CSV) : une ligne par pays et par année.
- `aide-au-developpement` (JSON, CSV ; source `ocde`, CC BY 4.0) : chaque donneur (pays, organisation, et le total
  `ALLD`), sans les regroupements de l'OCDE (`DAC`, `G7`, `1UN0`…, `estRegroupementOcde()`).
- `etudiants-a-l-etranger` (JSON, CSV ; source `unesco`, CC BY-SA 3.0 IGO) : avec `estimation` (valeur estimée par l'UIS).

La carte et la vue par pays reprennent les chiffres de l'UIS : elles sont publiées sous CC BY-SA 4.0 (licence de la
donnée), avec la source `cepii-baci`. Chaque groupe de fichiers est publié dans sa propre version (`source_slug`,
`licence_code`) ; la base garde les fichiers des autres sources.

## À savoir

- Noms tirés du code ISO (`Intl.DisplayNames`), sauf `NOMS_IMPOSES` (Palestine : l'Algérie reconnaît l'État de Palestine).
- Pays exclus de tous les fichiers (`PAYS_EXCLUS`, demande du responsable) : Israël.
- Année de référence d'une source (`anneeReference()`) : la dernière année bien couverte. L'UIS et l'OCDE publient
  l'année en cours au fil de l'eau (3 pays seulement pour l'UIS en 2026), qui ne doit pas désigner « le premier pays ».
- Étudiants : tous les pays ne déclarent pas chaque année, un total mondial serait incomplet.
- Wikidata limite le débit : lots de 50 entités, pause d'une seconde, attente de `Retry-After` sur 429, cache local.

## Synchronisation

Ligne `partenaires` de `synchronisations` (mode `interne`, 30 jours), migration data-dz
`20261208000047_synchro_partenaires.sql` (source `ocde`, licences `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-SA-3.0-IGO`).
Workflow `.github/workflows/partenaires-sync.yml` (chaque lundi ; ne travaille qu'à l'échéance ou si « forcer » ;
contrôle des PR qui touchent ce robot). Tests : `test/partenaires.test.ts`.
