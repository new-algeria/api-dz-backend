# API data-dz

API publique de [data-dz.com](https://data-dz.com), servie sur **https://api.data-dz.com**.
Hono + TypeScript, déployée sur Vercel (Fluid compute), documentation interactive sur `/docs`, spécification sur `/openapi.json`.

```
Navigateur / applications ──► api.data-dz.com (cette API)
                                 ├── Supabase   clé publishable (RLS) pour les lectures,
                                 │              clé secrète seulement après vérification admin
                                 └── R2 (data-dz) par l'API S3 : liens signés de 10 min,
                                                  conversions rangées dans exports/
Script de synchronisation GeoAlgeria ──► /v1/admin/* (CLE_SYNCHRO)
```

## Démarrer

Node 22 (`.nvmrc`). Copier `.env.example` en `.env` et le remplir.

```bash
npm install
npm run dev        # http://localhost:3000, docs sur /docs
npm test           # vitest (aucun appel réseau)
npm run typecheck
```

## Routes

| Route | Rôle | Cache CDN | Limite / IP |
|---|---|---|---|
| `GET /v1/datasets?q=&category=&source=&wilaya=&sort=top\|recent\|name&page=&limit=` | Catalogue publié, paginé. Chaque donnée porte aussi `infos_source`, `version.colonnes` et `ressources` (fichiers et liens de téléchargement, comme la fiche) pour les cartes du site | 15 s | 120/min |
| `GET /v1/datasets/:slug/share?lng=` | Page d'aperçu pour les réseaux sociaux (balises Open Graph / Twitter, puis renvoi vers la fiche). Servie aux robots (WhatsApp, Facebook, X, LinkedIn, Slack, Discord, Telegram…) par `vercel.json` du site | 1 h / 1 j | 120/min |
| `GET /v1/datasets/:slug/preview.png?lng=&v=` | Image d'aperçu 1200 × 630 (satori + resvg ; illustration WebP convertie par sharp ; polices Inter et logo dans `assets/`). Code dans `src/lib/image-apercu.ts`, **chargé à la demande** (`await import`) : jamais importé au démarrage, sinon un module natif absent fait tomber toute l'API (`test/resilience.test.ts`). `harfbuzzjs`, utilisé par satori, lit `hb.wasm` avec un chemin calculé à l'exécution : la référence écrite en entier dans `chargerRessources()` est ce qui le fait copier dans la fonction Vercel (`functions` / `includeFiles` de `vercel.json` est ignoré, sans erreur, avec le framework `hono`). En cas d'échec : 302 vers l'image générale du site, jamais en cache, et une ligne de journal | 1 h / 1 j | 120/min |
| `GET /v1/datasets/:slug/thumbnail.webp?v=` | Vignette 720 × 300 sans texte, fond transparent (survol des cartes du catalogue) : points ou formes (zoom sur la zone où ils se trouvent, du 4e au 96e centile), wilayas colorées (tout le pays), sinon courbe (série la plus importante, moyenne par année au-delà de 60 dates) ou barres. Même priorité que le visuel de la fiche ; jusqu'à 3 fichiers essayés. Dessin pur dans `src/lib/vignette.ts` (testé), lecture, sharp et cache R2 (`exports/vignettes/v2/<slug>/<empreinte>.webp`, marqueur `.vide` sinon) dans `src/lib/vignette-image.ts`, **chargé à la demande**. 404 `no_thumbnail` s'il n'y a rien à dessiner, 403 pour une donnée non redistribuable | 1 h / 1 j | 120/min |
| `GET /v1/datasets/:slug` | Fiche : métadonnées, version, colonnes, aperçu, `ressources` (fichiers et liens) | 15 s | 120/min |
| `GET /v1/datasets/:slug/data?file=&offset=&limit=&fields=&wilaya=&q=&sort=&order=asc\|desc&geometry=none\|wkt` | Enregistrements en JSON paginé (≤ 1000, ≤ 4 Mo). `q` : recherche dans toutes les colonnes (chaque mot, casse et accents ignorés), `sort` / `order` : tri sur une colonne (nombres par valeur, vides à la fin), après le filtre `wilaya` et avant la pagination (`src/lib/lignes.ts`, testé). `pagination.total` = lignes après filtres, `total_fichier` = lignes du fichier, `filtres` rappelle `q` / `sort` / `order` (le site s'en sert pour savoir que l'API les applique). Utilisé par l'explorateur plein écran de la fiche | 30 min | 30/min |
| `GET /v1/datasets/:slug/sample?file=&n=&random=` | Échantillon | 30 min | 30/min |
| `GET /v1/datasets/:slug/3d/:file/:version/:tile` | Tuile d'un modèle 3D (`.3tz`), à partir de l'adresse `tileset` de la fiche | 30 jours (adresse versionnée) | 1 500/min |
| `POST /v1/datasets/:slug/view` | Compter une consultation de fiche (depuis le site) : compteur `nb_vues` et vue datée dans `evenements_donnees` (sans compte) | aucun | 120/min |
| `GET /v1/datasets/:slug/download?format=csv\|xlsx\|json\|geojson&file=&inline=` | 302 vers un lien R2 signé (10 min) | 60 s | 30/min |
| `POST /v1/datasets/:slug/download-link?format=&file=` | Bouton « Télécharger » du site : lien signé en JSON (`{ url, format, fichier }`), un seul téléchargement enregistré, avec le compte si `Authorization: Bearer <jeton de session>` (sinon anonyme). 422 en problem+json si la conversion est impossible | aucun | 30/min |
| `…/download?format=package` et `…/download-link?format=package` | **Paquet complet** : zip de tous les fichiers d'origine de la version (`<slug>/data/…`) avec `README.md` (source, licence, mentions obligatoires, readme de la fiche), `LICENCE.txt` et `datapackage.json` (Frictionless). Fabriqué une fois par version dans `exports/<slug>/paquet/<empreinte>/`, puis lien signé ; un seul téléchargement compté (format `package`). 413 `package_too_large` au-delà de 200 Mo de fichiers, 403 pour une donnée non redistribuable | comme ci-dessus | 30/min |
| `GET /v1/categories`, `/v1/licences`, `/v1/sources`, `/v1/stats` | Référentiels. `/v1/stats` : données publiées, catégories, lignes, membres inscrits, vues et téléchargements cumulés des données publiées (site et API, `nb_vues`, `nb_telechargements`), questions auxquelles DjazAI a répondu (`nb_questions_djazai`, sans les réponses de la recherche ; `null` si le compteur est illisible), dépense de l'IA de DjazAI ce mois-ci et plafond en dollars (`budget_djazai`, `null` si illisible) ; lus aussi par les cartes des projets de New Algeria | 1 h | 120/min |
| `GET /v1/wilayas`, `/v1/wilayas/{code}` | Chiffres par wilaya : nombre de lieux de chaque donnée dans les 69 wilayas, population, rangs (page « Ma wilaya en chiffres » du site) | 6 h (30 s si partiel) | 120/min |
| `GET /v1/cleanup-map`, `/v1/cleanup-map/summary` | Carte « Où nettoyer en premier ? » du site : dépôts sauvages signalés sur [Twiza](https://www.twiza.dz) (avec son accord, sans licence ouverte), croisés avec écoles, santé, plages et surfaces brûlées, du plus au moins prioritaire (`src/lib/twiza.ts`). Twiza lu une fois toutes les 6 h, dernière carte connue en cas de panne | 30 min | 120/min |
| `GET /v1/satellites` | Dernières orbites publiques des satellites algériens (deux lignes TLE par satellite, à donner à un modèle SGP4), pour le globe de la fiche `satellites-algeriens` (`src/lib/satellites.ts`). Lues sur [SatNOGS](https://db.satnogs.org) (CC BY-SA 4.0) toutes les 8 h, rangées dans R2, dernières connues en cas de panne | 5 min | 120/min |
| `GET /v1/assistant/quota` | Quota quotidien DjazAI du compte connecté | aucun | 30/min/IP |
| `POST /v1/assistant/query` | DjazAI : réponse Markdown, images et sources, calculée sur les fichiers du catalogue (sans compte pour les questions simples) | aucun | 30/min/IP |
| `GET /v1/assistant/direct?q=&lng=` | Réponse immédiate à une question simple, sans IA (`reponse: null` sinon) : affichée sous la recherche du site | 30 min | 120/min/IP |
| `POST /v1/assistant/share` | Crée la page publique d'une réponse signée par l'API | aucun | 10/min/IP |
| `GET /v1/assistant/shared/:id` (`/share`, `/preview.png?format=lien\|post`) | Réponse partagée : JSON, page pour les robots des réseaux sociaux, image | 10 min | 120/min/IP |
| `POST /mcp` | **Connecteur pour les assistants IA** (Claude, ChatGPT…, protocole MCP) : 4 outils en lecture seule, sans compte (voir « Connecteur pour les assistants IA »). `GET` dans un navigateur : page de l'API du site | aucun | 300/min/IP |
| `POST /v1/members/registered` | Signale une nouvelle inscription à l'équipe par email (data-dz et New Algeria, connexion requise) | aucun | 10/min/IP |
| `/v1/admin/*` | Administration (voir plus bas) | aucun | 60/min |

Les fiches et le catalogue exposent `nb_vues` et `nb_telechargements`. Le site enregistre au plus une vue par onglet et par jeu de données; les téléchargements comptent les redirections réussies hors accès inline.

**Migration requise** : appliquer `supabase/migrations/20261102000015_compteurs_datasets.sql` du dépôt `data-dz` avant le déploiement. La clé `SUPABASE_SECRET_KEY` est utilisée côté API pour appeler la fonction RPC réservée à `service_role`.

Les réponses servies par le CDN ne comptent pas dans les limites. Les erreurs suivent la RFC 9457 (`application/problem+json`, avec `code` et `requestId`).

### DjazAI

`GET /v1/assistant/quota` nécessite `Authorization: Bearer <jeton de session Supabase>`. `POST /v1/assistant/query` répond aussi **sans compte** aux questions simples calculées sans IA (`quota` vaut alors `null`) ; une question qui demande l'IA, ou une réponse gardée en mémoire, répond 401 `assistant_login_required`. Rien de ce qu'écrit un visiteur n'est envoyé au fournisseur d'IA. `POST /v1/assistant/query` accepte une question, jusqu'à 8 messages récents et 4 données déjà citées. La réponse contient `answer_markdown`, `images[]` (0 à 3 données à montrer), `sources[]`, `zone` (wilaya citée), `mode` et `quota`. L'équipe reçoit en plus `cout_usd` et la dépense du mois (`quota.budget`).

**Du moins cher au plus cher** (`src/routes/assistant.ts`, `src/lib/djazai/`) :

1. **Calcul direct, sans IA** (`chiffres.ts`) : nombre de lieux, population, comparaison ou classement par wilaya, liste du catalogue, en français, arabe, darja simple et anglais. Un seul mot non compris et la question passe à la suite : pas de réponse à côté. Gratuit, hors quota.
2. **Mémoire commune** (`memoire.ts`) : réponse déjà donnée à la même question, gardée 7 jours tant que les données citées n'ont pas changé. Gratuit, hors quota.
3. **Modèle** (`conversation.ts`) : il choisit parmi 3 outils (`outils.ts` : `lire_fiche`, `chiffres_wilayas`, `interroger_fichier`), 3 appels au plus ; c'est notre code qui lit, filtre et calcule sur toutes les lignes, le modèle rédige.

**Contrôle de la réponse** (`conversation.ts`) : un chiffre absent de tout ce que le modèle a lu (`chiffresSansSource()`) ou un caractère abîmé renvoie la réponse au modèle, une fois, pour correction. Une réponse encore illisible devient une erreur.

**Erreurs du fournisseur** : `details` donne son statut, son code et le modèle, jamais la clé. Clé refusée : 503 `assistant_unconfigured` ; modèle ou requête refusés : 502 `assistant_provider_error`.

**Budget** (`budget.ts`) : `DJAZAI_BUDGET_MENSUEL` dollars par mois civil (heure d'Alger, 5 par défaut). Chaque question réserve 0,02 $ dans Supabase avant l'appel, puis la réserve est corrigée avec le coût réel. Au-delà du plafond, ou si OpenAI refuse pour cause de limite de dépense ou de crédit : 503 `assistant_budget_reached` avec la date de reprise. Si le compteur est indisponible, aucun appel payant ne part. Régler aussi une limite ferme chez OpenAI (Project settings → Limits) : c'est le second garde-fou.

**Quota** : 5 questions au modèle par jour (heure d'Alger), 10 avec une école ; aucun pour les administrateurs et la permission `djazai.illimite`. Limite de débit de 30 requêtes par minute et par IP (une adresse est souvent partagée : réseau mobile, campus).

**Accès** : ouvert à tous par défaut (`DJAZAI_ACCES=membres`) : tous les comptes et, pour les questions simples, les visiteurs. `DJAZAI_ACCES=equipe` le referme en urgence (administrateurs et permission `djazai.illimite` seulement).

**Changer de modèle** : tout passe par `fournisseur.ts`, au format de l'API Responses (`store: false`), servi aussi par Ollama et vLLM. `DJAZAI_MODEL` suffit pour un autre modèle OpenAI ; pour un autre serveur, `DJAZAI_URL`, `DJAZAI_CLE`, `DJAZAI_EFFORT=aucun` si le modèle ne raisonne pas, et les prix `DJAZAI_PRIX_*` (0 pour un serveur à nous). La clé OpenAI n'est jamais envoyée à une autre adresse.

**Depuis une fiche** : `dataset` (slug de la donnée affichée) dans `POST /v1/assistant/query`. Une question sans sujet (« Combien à Oran ? », « Quelle wilaya en compte le plus ? ») porte alors sur cette donnée, avec ou sans IA ; la mémoire commune en tient compte.

**Partage** (`partage.ts`, `image-reponse.ts`) : chaque réponse qui cite au moins une donnée part avec `partage.signature` (HMAC tiré de `SUPABASE_SECRET_KEY`). `POST /v1/assistant/share` refuse toute réponse modifiée (403 `invalid_signature`) : personne ne peut publier un faux chiffre au nom de data-dz. Jamais de signature pour une question qui contient un email ou un numéro. Même réponse = même lien ; aucun compte enregistré. Une question posée depuis une fiche se partage avec le nom de la donnée devant (`partage.question`). L'image (1200 × 630, ou 1080 × 1350 avec `format=post`) montre toujours la réserve (recensement partiel, estimation) et dit si la réponse vient d'une IA ; elle est dessinée par resvg, qui lie correctement l'arabe (polices Inter et IBM Plex Sans Arabic dans `assets/`, licence OFL).

**Rapidité** : le résultat complet de `/v1/wilayas` est rangé d'un bloc dans R2 (`exports/wilayas/ensemble/<empreinte>.json`) ; une instance qui démarre le relit en une fois au lieu d'ouvrir une soixantaine de fichiers.

**Migrations** (dépôt `data-dz`) : `20261101000012_djazai_quota.sql`, `20270107000077_djazai_budget.sql`, à appliquer avant ce code ; puis `20270108000078_djazai_partages.sql` (partage), qui peut arriver après : sans elle, partager répond 503 `share_unavailable` et le reste marche. `SUPABASE_SECRET_KEY` et `OPENAI_API_KEY` dans les variables Vercel.

**Évaluation** : `npx tsx scripts/djazai/evaluer.ts` pose 50 questions (français, arabe, darja, anglais, pièges) par l'API publique et contrôle sources, images et formulations ; `--sans-ia` ne vérifie que les réponses gratuites. À relancer après un changement de modèle ou d'instructions, en augmentant `VERSION_REPONSES` (`memoire.ts`).

### Connecteur pour les assistants IA (`/mcp`)

`https://api.data-dz.com/mcp` : une personne colle cette adresse dans son assistant (Claude : Réglages → Connecteurs → Ajouter un connecteur personnalisé, sans connexion), qui vient ensuite lire et calculer sur nos données. C'est l'assistant de la personne qui rédige : aucun appel à un modèle, aucun coût d'IA, aucun lien avec le budget ni le quota de DjazAI.

- **Outils** (`src/lib/connecteur.ts`, testés avec le client officiel par `test/connecteur.test.ts`) : `search_datasets`, `get_dataset`, `get_wilaya_figures`, `query_dataset`. Ce sont ceux de DjazAI (`src/lib/djazai/outils.ts`) sous d'autres noms, donc les mêmes calculs, les mêmes limites et le même refus des données non redistribuables. Chaque résultat porte `sources` : page data-dz (ouverte sur la wilaya demandée), source d'origine, licence, mentions obligatoires, avertissement (recensement partiel, estimation).
- **Protocole** (`src/routes/connecteur.ts`, `@modelcontextprotocol/server` v2, chargé au premier appel) : sans état, une réponse par requête (flux refermé aussitôt pour les anciens clients) ; versions 2025 et 2026-07-28 de la norme sur la même adresse. Lots et abonnements refusés, 64 Ko au plus par requête.
- **Limite** : 300 requêtes par minute et par adresse, car Claude et ChatGPT appellent depuis quelques adresses communes à tous leurs utilisateurs. Un résultat déjà calculé est gardé 10 minutes par instance.
- **Vie privée** : ni la question ni les arguments ne sont enregistrés ; le journal ne contient que le nom de l'outil et l'issue.
- **Essayer** : `npm run dev`, puis `npx @modelcontextprotocol/inspector` sur `http://localhost:3000/mcp`.

### Données non redistribuables
Colonne `datasets.diffusion_restreinte` (migration `20261031000011_diffusion_restreinte.sql` du dépôt data-dz, **à appliquer avant de déployer**), écrite à la main dans le SQL Editor (aujourd'hui : `poste`, `protection-civile`). La fiche reste publique (métadonnées, colonnes, nombre de lignes), mais `ressources` est vide, `version.apercu` vaut `null`, et `/data`, `/sample`, `/download` répondent **403 `not_redistributable`** sans jamais lire R2. Le catalogue et la fiche portent `diffusion_restreinte` et `lien_paquet` (paquet npm de la source, tiré de `infos_source.paquet`, sinon de `url_source` si c'est une page npm) : le site l'affiche à la place du téléchargement.

`datasets.licence_manuelle` (même migration) : une licence corrigée à la main n'est plus réécrite par la synchro (`PUT /v1/admin/datasets/:slug` ignore alors `licence_code` et `licence_details`, `champsSynchronises()`). Sans la migration, ces deux colonnes sont lues comme `false` (`avecColonnesRecentes()`).

### Conversions
Un fichier existe sur R2 dans un ou plusieurs formats d'origine (JSON, GeoJSON, CSV). Un autre format est produit **une seule fois par version** du fichier, rangé dans `exports/<empreinte>/<nom>.<format>`, puis servi par lien signé. Une nouvelle version change l'empreinte, donc les exports se renouvellent seuls.

- GeoJSON → CSV / XLSX / JSON : propriétés à plat + `longitude` / `latitude` pour les points, `geometry_wkt` pour les autres géométries.
- JSON / CSV → GeoJSON : seulement avec des colonnes latitude / longitude (`lat`, `lng`, `lon`, `latitude`, `longitude`), sinon 422.
- CSV avec BOM UTF-8 (arabe lisible dans Excel), protection contre l'injection de formules (les numéros `+213…` restent intacts).
- XLSX : feuille `data` + feuille `about` (titre, source, licence, lien vers la fiche).

## Limite de débit

`src/middleware/limite-debit.ts` : par adresse IP (préfixe /64 en IPv6) et par famille de routes, fenêtre fixe de 60 s. Au-delà : 429 `rate_limited`, avec `RateLimit`, `RateLimit-Policy` et `Retry-After`.

| Familles | Où l'on compte | Commandes Upstash par requête |
|---|---|---|
| `assistant`, `compte`, `admin` (`FAMILLES_REDIS`) | Upstash Redis, commun à toutes les instances | 2 (3 pour la première de la minute, 0 une fois l'adresse refusée) |
| `lecture`, `donnees`, `telechargement`, `connecteur` | Mémoire de l'instance | 0 |

- **Le compteur en mémoire est propre à chaque instance Vercel, donc approximatif** : avec deux instances, une adresse peut faire jusqu'à deux fois plus de requêtes. La règle *Rate limit* du Firewall Vercel reste devant toute l'API. 10 000 adresses au plus par famille : au-delà, la plus ancienne est oubliée.
- **Redis en panne** (erreur, quota épuisé, ou pas de réponse en 1 s) : la même limite est tenue en mémoire. Redis n'est plus appelé pendant 60 s, puis une seule requête l'essaie. Une ligne de journal par panne et par instance, avec sa cause, sans jeton, URL ni adresse IP.
- Offre gratuite d'Upstash : 500 000 commandes par mois. Ajouter une famille à `FAMILLES_REDIS` seulement si elle coûte de l'argent, envoie un email ou touche à l'administration.

## Administration et synchronisation

`Authorization: Bearer <jeton>` : session Supabase d'un membre `admin` (ou dont le rôle porte la permission de la route : `synchro.gerer` pour `/v1/admin/sync`, sinon `donnees.gerer` ; rôles personnalisés de la migration `20261102000016` du dépôt data-dz, lus par `droitsMembre()`), ou `CLE_SYNCHRO` pour les scripts de synchronisation (GeoAlgeria, OpenStreetMap).

**Migrations requises avant de déployer cette version** (dépôt data-dz, dans l'ordre) : `20261102000016_roles_personnalises.sql`, `20261102000017_sources_fichiers_synchronisations.sql`. Sans elles, l'API se replie (admins seulement, fichiers sans source, `/v1/admin/sync` en 503 `schema_outdated`) au lieu de casser.

| Route | Rôle |
|---|---|
| `GET /v1/admin/datasets?q=&statut=` | Toutes les données, tous statuts |
| `POST /v1/admin/datasets` | Créer (brouillon par défaut) |
| `PATCH /v1/admin/datasets/:slug` | Modifier ; masquer = `{"statut": "archive"}` ou `"brouillon"` ; `mise_en_avant` (vrai par défaut : badge « Nouveau », accueil, tête du catalogue) ; `publication_prevue` (date ISO à venir, `null` pour annuler) : la base publie la donnée à cette date (`pg_cron`, migration data-dz `20270128000098`) |
| `PUT /v1/admin/datasets/:slug` | Créer ou mettre à jour (synchro) : ne change jamais le statut ni l'illustration d'une donnée existante, ni sa licence si `licence_manuelle` |
| `GET /v1/admin/slugs/:slug` | L'identifiant est-il libre ? (`utilise_par` : donnée qui le porte ou l'a porté) |
| `POST /v1/admin/datasets/:slug/rename` | Changer l'identifiant `{"slug", "illustration_actuelle"?}` : l'ancien est gardé dans `anciens_slugs` (migration `20261029000010`), la fiche et ses sous-routes y redirigent en 307, les liens des notifications sont réécrits ; 409 `slug_taken` ou `synchronized_source` (la synchro retrouve ses données par leur identifiant) |
| `DELETE /v1/admin/datasets/:slug?files=true` | Suppression définitive (409 si la base refuse : archiver alors) |
| `POST /v1/admin/datasets/:slug/uploads` | URL `PUT` signée (15 min) pour envoyer un fichier directement à R2 |
| `POST /v1/admin/datasets/:slug/versions` | Publie une version à partir des fichiers envoyés (lignes, colonnes, aperçu calculés). `source_slug` différent de la source de la donnée (ex. `openstreetmap` sur une donnée GeoAlgeria) + `licence_code` : les fichiers envoyés remplacent seulement ceux de cette source, ne sont jamais principaux, la version reprend lignes, colonnes et aperçu de la version courante ; la base recopie les fichiers des autres sources (trigger `conserver_fichiers_autres_sources`) |
| `GET /v1/admin/datasets/:slug/files/:file?format=` | 302 vers le fichier d'origine de la version courante (tous statuts) : un script relit ses données avant de les compléter |
| `GET /v1/admin/datasets/:slug/preview` | Aperçu d'une donnée non publiée : même réponse que la fiche publique, avec `statut` ; adresses de lecture en liens signés d'une heure, tuiles 3D par la route admin |
| `GET /v1/admin/datasets/:slug/data` et `/sample`, `POST …/download-link`, `GET …/3d/:file/:version/:tile` | Mêmes paramètres et réponses que les routes publiques, tous statuts, sans rien compter dans les statistiques |
| `POST` / `DELETE /v1/admin/datasets/:slug/illustration` | Illustration (multipart `image`, PNG / JPEG / WebP, 2 Mo) dans `web-assets/datasets/` |
| `GET /v1/admin/sources` | Toutes les sources, sans cache (le public `/v1/sources` est en cache 1 h) |
| `POST /v1/admin/sources` | Créer une source `{"nom", "url"?, "description"?}` : slug tiré du nom, type repris de la source `communaute` ; 409 `source_exists` (`details.slug`) si le nom existe déjà (casse et accents ignorés) |
| `POST /v1/admin/submissions/:id/publish` | Met en ligne une proposition `acceptee` (session admin uniquement, pas `CLE_SYNCHRO`), voir ci-dessous ; mêmes `mise_en_avant` et `publication_prevue` pour une nouvelle donnée |
| `GET /v1/admin/sync`, `GET /v1/admin/sync/:code` | Synchronisations (tables `synchronisations`, `synchro_executions`) : réglages, `prochaine_execution`, `a_faire`, 10 dernières exécutions, dernières versions des données de la source |
| `PATCH /v1/admin/sync/:code` | `{"actif"?, "intervalle_jours"? (1-365), "forcer"?}` (page `/admin/sync` du site) |
| `GET\|PUT\|PATCH\|DELETE /v1/admin/sync/openstreetmap/flux[/:flux]` | Flux OpenStreetMap (table `osm_flux`) : `PUT {"dataset_slug", "fichier", "cle", "valeurs": [], "exige"?, "rayon_m"?, "actif"?, "ordre"?}` ; la donnée doit exister |
| `GET\|PATCH\|POST /v1/admin/sync/openstreetmap/tags` | Inventaire des tags (table `osm_tags`) : lecture (`flux` = flux qui l'extrait déjà), `PATCH {"cle", "valeur", "etat"}` (nouveau, a_etudier, ecarte), `POST {"tags", "flux"}` déposé par le robot |
| `GET /v1/admin/sync/openstreetmap/count?cle=&valeurs=` | Bouton « tester » : nombre d'objets en Algérie, depuis l'inventaire, sinon une requête Overpass `out count` |
| `POST /v1/admin/sync/:code/runs` | Rapport d'une exécution `{"statut": "reussie"\|"partielle"\|"echec"\|"essai", "declencheur"?, "debut"?, "fin"?, "resume"?, "rapport"?}` : réussie ou partielle → dernière exécution (point de départ de l'échéance), « forcer » retombe |

### Synchronisation OpenStreetMap (`scripts/osm/`)

GitHub Action `.github/workflows/osm-sync.yml`, chaque jour à 5 h 17 UTC, mais elle ne travaille qu'à l'échéance réglée sur `/admin/sync` (`GET /v1/admin/sync/openstreetmap` → `a_faire`). Tant que la route ou la migration manquent : un passage tous les `OSM_SYNC_INTERVAL_DAYS` jours.

1. Un seul téléchargement de l'extrait Geofabrik de l'Algérie (~300 Mo, mis à jour chaque nuit) : **aucun appel à Overpass**, aucune limite d'API publique.
2. `osmium tags-filter` puis `osmium export` (une passe, ~2 s) ; chaque objet est rangé dans les **flux réglés sur `/admin/sync`** (table `osm_flux` : étiquettes, conditions, donnée et fichier cibles, rayon de rapprochement). `scripts/osm/categories.ts` ne sert plus que de secours (base pas à jour, lecture publique) et de modèle des 11 nouvelles données (`NOUVELLES_DONNEES`). Un flux qui ne trouve rien et n'a rien publié est ignoré (« aucun objet trouvé » dans le rapport) ; une expression invalide est écartée sans bloquer les autres.
   Inventaire : `osmium tags-count` (≥ 30 objets) sur les clés d'équipements (`CLES_INVENTAIRE`) et celles des flux, déposé dans `osm_tags` ; les tags apparus depuis le passage précédent sont « nouveaux » sur `/admin/sync` et listés dans le rapport. Inventaire de départ : `scripts/osm/tags-algerie.md`.
3. Fusion avec le fichier déjà publié (`scripts/osm/fusion.ts`, testé dans `test/osm-fusion.test.ts`) : on ajoute, on met à jour, **on ne supprime jamais** (`osm_ajoute_le`, `osm_absent_depuis`). Format overpass-turbo (`@id`, étiquettes, point au centre). Dans une donnée d'une autre source (GeoAlgeria), le fichier OSM est un complément (`hospitals-osm`…) et chaque objet porte `geoalgeria_id` quand il correspond à un objet GeoAlgeria (même identifiant OSM, ou proche avec un nom proche).
4. Nettoyage (`scripts/osm/nettoyage.ts`, testé dans `test/osm-nettoyage.test.ts`), sur l'extrait et sur le fichier déjà publié :
   - **wilaya** : chaque objet reçoit `code_wilaya`, `wilaya`, `wilaya_ar` d'après les contours de `divisions-administratives` (lus au début du passage ; sans eux, rien n'est publié). Contours simplifiés : un objet juste dehors est rattaché à la wilaya la plus proche à moins de 120 m, ou à moins de 15 km sur la côte méditerranéenne (`surLaCote()` : ports, plages, îles Habibas) ; sinon il est **hors d'Algérie** (débord de l'extrait Geofabrik sur le Maroc, la Tunisie, la Libye…) et retiré, y compris des fichiers déjà publiés. Un objet saisi à la main (sans identifiant OSM) n'est jamais retiré.
   - **doublons** : même nom (casse, accents et ponctuation ignorés, chiffres comptés), à moins de 50 m et de types OSM différents (point + bâtiment), ou deux points à moins de 10 m (sauf distributeurs, `SANS_DOUBLONS_POINTS`) → `doublon_probable` = identifiant de l'objet le plus complet, gardé comme référence. Rien n'est supprimé ; la marque est recalculée à chaque passage et ne compte pas comme une modification. `/v1/wilayas` ne compte ni les doublons probables ni les objets absents d'OSM.
   - **harmonisation** (calculée à partir des étiquettes OSM, qui restent telles quelles) : `nom_affiche` (`name` remis en forme seulement s'il est tout en majuscules ou tout en minuscules ; sigles comme BNA, CHU, EPH, initiales et chiffres romains gardés), `telephone_normalise` (`phone`, `contact:phone`, `mobile`, `contact:mobile` au format `+213…` : mobile 9 chiffres en 5/6/7, fixe 8 chiffres en 2/3/4, VoIP 9 chiffres en 9 ; numéros courts 17, 1055, 1548… gardés tels quels ; numéros impossibles écartés), `qualite` (0 à 3 : nom, adresse `addr:*`, contact valide : téléphone normalisé, email ou site).
   Mesuré sur les 33 fichiers publiés (61 588 objets, novembre 2026) : 202 objets rattachés par la marge, 101 par la côte, 62 hors d'Algérie, 276 doublons probables, 3 569 noms remis en forme, 3 062 fiches avec un téléphone normalisé (28 numéros inexploitables), qualité 0 : 18 523, 1 : 25 867, 2 : 14 825, 3 : 2 311.
5. Contrôles : baisse de plus de 10 % des objets d'un fichier → donnée non publiée (anomalie dans le rapport).
6. Publication seulement si le fichier a changé (empreinte stable : aucune date de passage sur un objet inchangé), via `/uploads` puis `/versions` (`source_slug: openstreetmap`, numéro `x.y.AAAAMMJJ` pour un complément). Nouvelles données créées publiées par `PUT`.
7. Rapport : console, résumé de l'Action, `POST /v1/admin/sync/openstreetmap/runs` (lu par `/admin/sync`), avec par fichier les objets hors d'Algérie écartés, ceux rattachés par proximité et les doublons probables.
8. Bilan (`scripts/osm/bilan.ts`, testé) : l'Action finit en **rouge** dès qu'une donnée a un problème. Une erreur (publication refusée, réseau…) donne le statut `echec`, même si d'autres données sont publiées : l'échéance ne bouge pas et le passage du lendemain reprend. Une anomalie seule (point 5) donne `partielle`.

Pour tous les robots (`ClientApi`) : un passage planifié sans `CLE_SYNCHRO`, ou un 503 de l'API autre que `schema_outdated` (migration absente), arrête l'Action en rouge au lieu de finir en « rien à faire ».

Lancement manuel : GitHub → Actions → « Synchro OpenStreetMap » → Run workflow (essai coché par défaut : rien n'est publié). En local : `npx tsx scripts/osm/synchro.ts --essai` (osmium requis : `brew install osmium-tool` ; sans `CLE_SYNCHRO`, lecture publique et essai seulement ; `--extrait=<pbf>`, `--seulement=sante,gas-stations`, `--forcer`). Secrets du dépôt : `API_URL`, `CLE_SYNCHRO` (même valeur que dans Vercel).


### Détections thermiques NASA FIRMS (`scripts/wildfires/`)

Donnée `wildfires` : détections d'anomalies thermiques MODIS et VIIRS sur les 69 wilayas, à partir des flux NRT NASA FIRMS. La période est une fenêtre glissante de sept jours UTC ; chaque demande à l'API Area respecte la limite de cinq jours. Les détections sont des alertes thermiques, pas des incendies confirmés ni des périmètres ou surfaces brûlées.

- Fichiers NASA : `wildfires-raw` (JSON + CSV), source NASA FIRMS, CC0-1.0.
- Fichiers enrichis par wilaya : `wildfires-enriched` (JSON + CSV) et `wildfires` (GeoJSON), source GeoAlgeria, ODbL-1.0 ; source et licence sont affectées au niveau des fichiers.
- Calcul : `npx tsx scripts/wildfires/calculer.ts` ; publication / essai / échéance : `scripts/wildfires/publier.ts`.
- Clé NASA requise : secret GitHub `FIRMS_MAP_KEY`. Action quotidienne : `.github/workflows/wildfires-sync.yml`, réglée par la ligne `wildfires` de `synchronisations` via `/admin/sync`.

### Population par wilaya (`scripts/population/`)
Donnée `population-wilayas` : habitants des 69 wilayas, chaque année de 2015 à 2030, à partir de la grille **WorldPop Global 2** (R2025A v1, 100 m, « constrained », licence CC BY 4.0, https://doi.org/10.5258/SOTON/WP00839) additionnée dans les contours `wilaya-boundaries` de `divisions-administratives` (GeoAlgeria, ODbL). Estimations par modèle jusqu'en 2025, projections ensuite (colonne `type`) : ce n'est pas un recensement. Dans R2025A, la répartition entre wilayas bouge très peu d'une année à l'autre (toutes progressent d'environ 1,75 % par an) : la donnée sert à comparer les wilayas et à suivre le total, pas à comparer leurs croissances.

1. **Calcul** (Python 3.11+, environ 1 Go de grilles téléchargées une fois dans `scripts/population/cache/`) :
   ```bash
   python -m venv .venv && .venv/bin/pip install -r scripts/population/requirements.txt
   .venv/bin/python scripts/population/calculer.py            # --annees 2015-2030 par défaut
   ```
   Écrit `scripts/population/sortie/` : `population-wilayas.json` et `.csv` (format long : `code_wilaya`, `wilaya`, `wilaya_ar`, `annee`, `valeur` en habitants, `unite`, `type`) et `rapport.json` (totaux nationaux, part hors contours). Hôtes nécessaires : `data.worldpop.org`, `api.data-dz.com`.
2. **Publication** : `CLE_SYNCHRO=… npx tsx scripts/population/publier.ts` (`--essai` : tout vérifier, rien publier). Une donnée nouvelle est créée **en brouillon** (catégorie `administratif`, source `worldpop`) : la relire puis la publier depuis `/admin/datasets`. Ensuite, une version (JSON principal + CSV) n'est ajoutée que si les chiffres ont changé. Chaque exécution dépose son rapport dans `/admin/sync`.

**Synchronisation automatique** : ligne `population` de la table `synchronisations` (migration `20261114000022_synchro_population.sql` de data-dz, mode `interne`, 365 jours) et `.github/workflows/population-sync.yml`, qui passe le 3 de chaque mois mais ne travaille qu'à l'échéance ou si « Lancer au prochain passage » est demandé dans `/admin/sync` (`publier.ts --verifier`), puis calcule, publie et rapporte (`--echec` en cas d'erreur). Lancement manuel : GitHub → Actions → « Synchro population » (essai coché par défaut). Mêmes secrets que la synchro OpenStreetMap (`API_URL`, `CLE_SYNCHRO`). Sans la migration, l'Action ne lance rien toute seule.

### Sécheresse, précipitations et humidité des sols (`scripts/secheresse/`)

Donnée `secheresse` : suivi mensuel des 69 wilayas à partir de la réanalyse **Copernicus ERA5-Land monthly averaged**, grille régulière 0,1° (environ 9 km), depuis janvier 1981. La référence climatologique est 1991–2020.

- Précipitations mensuelles (mm), normales par mois calendaire et anomalies (%).
- SPI-3 et SPI-12 (cumuls glissants standardisés par ajustement Gamma avec masse en zéro, par wilaya et mois de fin).
- Humidité volumique des quatre couches ERA5-Land (0–7, 7–28, 28–100 et 100–289 cm), composites pondérés 0–100 cm et 0–289 cm, percentile saisonnier 0–100 cm.
- Température moyenne mensuelle à 2 m (°C).

**Précautions scientifiques :** ERA5-Land est une réanalyse modélisée, pas un relevé de station. Les moyennes par wilaya lissent les différences locales ; le SPI mesure le déficit de précipitations, pas la disponibilité des barrages ou des nappes. Les indices et percentiles sont `null` quand la référence est insuffisante ; les mois manquants ne sont jamais remplacés par zéro.

**Précipitations corrigées :** ECMWF signale des accumulations erronées dans le produit mensuel standard entre septembre 2022 et février 2024. Le pipeline remplace uniquement les précipitations de cette fenêtre à partir de `monthly_averaged_reanalysis_by_hour_of_day` à 00:00 ; les autres variables restent dans le produit mensuel standard. Voir la documentation ERA5-Land d'ECMWF.

- `secheresse-wilayas` JSON + CSV : 60 derniers mois, sélection de wilaya/indicateur/période sur la carte du site.
- `secheresse-historique` JSON + CSV : archive complète depuis 1981, utilisée lors des mises à jour.
- Attribution : Copernicus Climate Change Service (C3S), ERA5-Land, CC BY 4.0, DOI https://doi.org/10.24381/cds.68d2bb30. Mention visible : « Contains modified Copernicus Climate Change Service information 2026. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains. »
- Les contours `wilaya-boundaries` utilisés pour l'agrégation proviennent de GeoAlgeria (ODbL-1.0) ; leurs géométries ne sont pas redistribuées dans les fichiers climatiques.

**Calcul local :**

```bash
python -m venv .venv
.venv/bin/pip install -r scripts/secheresse/requirements.txt
export CDS_API_KEY="<jeton personnel Climate Data Store>"
export API_URL="https://api.data-dz.com"
export CLE_SYNCHRO="<clé de synchronisation>"
.venv/bin/python scripts/secheresse/calculer.py --cache /tmp/secheresse/cache --sortie /tmp/secheresse/sortie
npx tsx scripts/secheresse/publier.ts --essai --sortie /tmp/secheresse/sortie
```

La première exécution télécharge les grilles par blocs de cinq années. Les suivantes relisent l'archive complète publiée, redemandent les deux derniers mois pour intégrer les révisions Copernicus et ne calculent que les nouveaux mois. Le pipeline se limite au dernier mois civil complet ; l'Action planifiée passe le 10 de chaque mois.

**Accès Copernicus :** créer un compte CDS, accepter manuellement les conditions du jeu ERA5-Land dans son formulaire de téléchargement, puis copier le jeton personnel API dans le secret GitHub `CDS_API_KEY`. L'action écrit un `~/.cdsapirc` privé à l'exécution. Les secrets `API_URL` et `CLE_SYNCHRO` restent requis pour la publication et la reprise de l'archive.

La migration `20261114000024_synchro_secheresse_era5_land.sql` du dépôt `data-dz` ajoute la source Copernicus, la licence CC BY 4.0 et la synchronisation `secheresse` (mode interne, intervalle 30 jours). Nouvelle fiche créée en brouillon ; une fiche existante conserve son statut.

### Mise en ligne d'une proposition

Bouton « Mettre en ligne » de la page de revue du site (`/moderation/submissions/:id`, admins). Corps facultatif : `{"slug": "…", "source_slug": "…"}` (slug tiré du titre sinon, `-2`, `-3`… s'il est pris ; source choisie par l'admin sur le site, `communaute` par défaut).
1. **Nouvelle donnée** : créée en brouillon avec le contenu de la proposition (source `source_slug`, `url_source` = page de la source, `infos_source` : `soumission_id`, `source_nom`, `periode`). Titre français repris de l'anglais ou de l'arabe s'il manque.
   **Mise à jour** : nouvelle version de la donnée visée (métadonnées inchangées ; refusée pour une source synchronisée).
2. Fichiers lus dans le bucket privé Supabase `soumissions` et copiés (3 à la fois) dans `datasets/<slug>/proposition-<id>/` : CSV, JSON, GeoJSON tels quels, Excel converti en CSV (première feuille) ; PDF, ZIP, XML ignorés (listés dans `fichiers_ignores`). Principal : le premier GeoJSON, sinon CSV, sinon JSON. Aucun fichier lisible : 422 `no_usable_file`.
3. Version publiée (`/versions`), donnée passée en `publie`, puis `rpc("marquer_soumission_publiee")` : la base notifie l'auteur (et l'email part si configuré).
En cas d'erreur, une nouvelle donnée à moitié créée est supprimée avec ses fichiers : on peut relancer.
**Reprise** : si Vercel coupe la requête (504, gros fichiers), relancer reprend le brouillon de cette proposition (retrouvé par `infos_source.soumission_id`) au lieu d'en créer un autre, et ne recopie que les fichiers absents de R2 ou de taille différente. Si sa version existe déjà, il ne reste qu'à publier et marquer la proposition.

### Script de synchronisation : séquence

```bash
API=https://api.data-dz.com; AUTH="Authorization: Bearer $CLE_SYNCHRO"
# 1. Métadonnées (idempotent)
curl -X PUT "$API/v1/admin/datasets/pharmacies" -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"titre":{"fr":"Pharmacies d'\''Algérie"},"source_slug":"geoalgeria","categorie_slug":"sante","licence_code":"ODbL-1.0"}'
# 2. Pour chaque fichier : URL d'envoi, puis PUT direct vers R2
curl -X POST "$API/v1/admin/datasets/pharmacies/uploads" -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"nom":"pharmacies","format":"geojson"}'          # → { cle, url, content_type }
curl -X PUT "<url>" -H "Content-Type: application/geo+json" --data-binary @pharmacies.geojson
# 3. Version (le premier fichier est principal par défaut)
curl -X POST "$API/v1/admin/datasets/pharmacies/versions" -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"numero":"2.4.0","notes":"Version 2.4.0 du paquet geoalgeria.","fichiers":[{"cle":"<cle>","nom":"pharmacies","format":"geojson","principal":true}]}'
```

### Email « nouvel inscrit »

Au premier passage d'un nouveau membre connecté, data-dz et New Algeria appellent `POST /v1/members/registered` avec son jeton de session et `{ "site": "data-dz" | "new-algeria" }`. L'API relit le compte dans Supabase Auth et envoie **une seule fois** à `EMAIL_ADMIN` (défaut `newalgeria.org@gmail.com`) un email avec le site, le nom, le pseudo, l'email, le mode de connexion et la date (heure d'Alger).

- Une seule fois : marqueur `app_metadata.inscription_signalee` (écrit avec la clé secrète, le membre ne peut pas le modifier) et clé d'idempotence Resend `inscription-<id>`.
- Seuls les comptes de moins de 7 jours sont signalés : pas d'avalanche d'emails pour les membres d'avant cette fonction.
- Inscription par email : le signalement part à la confirmation de l'adresse (première session).
- Configuration : `RESEND_API_KEY` dans les variables Vercel de l'API (même compte Resend que la fonction Edge `envoyer-email`). Sans elle, la route répond `{ "sent": false, "reason": "unconfigured" }` et rien ne casse. Facultatif : `EMAIL_EXPEDITEUR` (défaut `data-dz <notifications@data-dz.com>`, domaine vérifié chez Resend), `EMAIL_ADMIN`.
- CORS : origines de `ORIGINES_ADMIN` plus `newalgeria.org`, `www.newalgeria.org` et `localhost:8080`.

### Résumé du lundi (`POST /v1/admin/weekly-summary`)

Chaque lundi à 8 h 13 (heure d'Alger), le workflow `.github/workflows/resume-hebdo.yml` appelle la route avec `CLE_SYNCHRO` ; l'API envoie à `EMAIL_ADMIN` le résumé de la semaine écoulée (lundi → lundi, heure d'Alger) : vues et téléchargements avec l'évolution par rapport à la semaine précédente, nouveaux inscrits (et combien ont déjà téléchargé), membres qui ont téléchargé, total des membres, 5 données les plus téléchargées, 3 données en hausse, recherches sans résultat. Code : `src/lib/resume-hebdo.ts` (testé).

- **Migration data-dz `20261207000046_statistiques_avancees.sql` requise** : elle crée `analytics_donnees`, `analytics_membres`, `analytics_recherches` et les ouvre au `service_role`. Sans elle : 503 `schema_outdated`.
- Une seule fois par semaine : clé d'idempotence Resend `resume-hebdo-<date du lundi>` (relancer le workflow le même jour n'envoie rien de plus).
- `{"dry_run": true}` renvoie le sujet et le texte sans rien envoyer (option « Essai » du lancement manuel, cochée par défaut). Session d'un membre : administrateurs seulement (la permission `donnees.gerer` ne suffit pas).
- Sans `RESEND_API_KEY` : `{ "sent": false, "reason": "unconfigured" }`.

## Mise en production (une fois)

1. **Vercel** (projet déjà relié à `api.data-dz.com`) : Settings → Build & Deployment → Framework Preset **Hono** (aussi fixé par `vercel.json`), sans commande de build ni dossier de sortie personnalisés. Settings → Functions → **région** = celle de la base Supabase. Ajouter les variables de `.env.example`, dont `OPENAI_API_KEY` pour activer DjazAI.
2. **Upstash** (recommandé) : Vercel → Storage → Upstash Redis, relié au projet. Sert aux familles sensibles seulement (voir « Limite de débit »).
3. **Vercel Firewall** → règle *Rate limit* (1 incluse en Hobby) : par IP, 300 requêtes / 60 s, action 429, devant toute l'API.
4. **R2 → bucket `data-dz` → Settings → CORS** :
   ```json
   [
     { "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 86400 },
     { "AllowedOrigins": ["https://data-dz.com", "https://www.data-dz.com", "http://localhost:5173"],
       "AllowedMethods": ["PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }
   ]
   ```
   `*` en lecture est nécessaire : après la redirection de l'API, le navigateur envoie `Origin: null`. Les liens sont signés et expirent, rien n'est listable.
5. **Fermer l'accès public aux données** : Cloudflare → zone `data-dz.com` → Security → WAF → Custom rule
   `(http.host eq "files.data-dz.com" and not starts_with(http.request.uri.path, "/web-assets/"))` → **Block**.
   À faire **après** la mise en ligne du site qui passe par l'API. L'API, elle, passe par l'endpoint S3 et n'est pas concernée.
6. Supabase : appliquer la migration `20261025000009_illustrations.sql` du dépôt data-dz (colonne `datasets.illustration_url`).


## Synchronisation des séismes en Algérie (scripts/seismes/)

La donnée seismes-algerie interroge le catalogue USGS NEIC/PDE avec catalog=us et contributor=us, depuis le 1er janvier 1973, avec une magnitude minimale de 2,5. Elle ne mélange pas les contributions d'autres réseaux ComCat. Les événements sont filtrés par point-dans-polygone sur les 69 contours GeoAlgeria.

Fichiers :
- seismes-usgs (JSON et CSV) et seismes-annuels (JSON et CSV) : source NEIC/PDE, CC0-1.0.
- seismes-algerie (JSON, CSV et GeoJSON) : événements enrichis de leur wilaya ; seismes-wilayas (JSON et CSV) : 69 comptes par année. Fichiers dérivés des contours GeoAlgeria, ODbL-1.0.
- rapport.json : périodes, nombres par année et wilaya, extrêmes et contrôles.

Le script calcule toute la période à chaque passage pour intégrer les révisions de paramètres. Si l'API atteint sa limite de 20 000 lignes, les plages sont automatiquement découpées. Le workflow est quotidien et peut aussi être lancé manuellement en essai. Aucune clé USGS n'est requise.

Limites : couverture NEIC/PDE non exhaustive par rapport au CRAAG ; événements de magnitude inférieure à 2,5 exclus ; complétude variable selon les époques et les zones ; année courante partielle. Les catalogues historiques du CRAAG ne sont pas redistribués faute de licence ouverte affichée. Voir scripts/seismes/README.md.



## Statistiques datées (evenements_donnees)

Chaque vue de fiche (`/view`, origine `site`, jamais de compte) et chaque téléchargement (`/download`, origine `api` ; `/download-link`, origine `site`, avec le compte du membre connecté) passe par `compterEvenementDonnee()` (`src/lib/catalogue.ts`), qui appelle `enregistrer_evenement_donnee` : compteur cumulé `nb_vues` / `nb_telechargements` et ligne datée dans `evenements_donnees` (fichier, format, origine). Migration data-dz `20261120000032_evenements_donnees.sql` ; tant qu'elle manque, l'ancienne fonction `compter_evenement_donnee` prend le relais (compteurs seuls). La page `/admin/analytics` du site lit ces données par les fonctions `analytics_*` de la base (admins seulement). Rétention de 12 mois.

## Synchronisation « L'Algérie et ses partenaires » (scripts/partenaires/)

La donnée `partenaires-algerie` donne, pour chaque pays, les échanges de biens avec l'Algérie (repris de `commerce-exterieur-algerie`), l'aide publique au développement versée à l'Algérie (OCDE, CAD 2a, CC BY 4.0) et les étudiants algériens accueillis (UNESCO-UIS, CC BY-SA 3.0 IGO), avec le contour Natural Earth, l'identifiant Wikidata et le drapeau (P41) de chaque pays. Fichier principal `partenaires` (GeoJSON), puis `pays-par-annee`, `aide-au-developpement` et `etudiants-a-l-etranger`, chacun avec sa source et sa licence.

- Workflow : `.github/workflows/partenaires-sync.yml`, chaque lundi, réglé via la ligne `partenaires` de `synchronisations` (30 jours).
- Migration data-dz : `20261208000047_synchro_partenaires.sql` (source `ocde`, licences et ligne de synchronisation).
- Détails : `scripts/partenaires/README.md`.

## Synchronisation de l'équipe d'Algérie de football (scripts/football/)

La donnée `equipe-algerie-foot-m` reprend tous les matchs de l'équipe A masculine depuis 1963 à partir de *International football results from 1872* (Mart Jürisoo, domaine public CC0) : fichier principal `bilan-annuel`, puis `matchs`, `bilan-adversaires`, `bilan-competitions`, `tirs-au-but` et `buteurs` (partiels, environ 30 % des buts), en JSON et CSV.

- Workflow : `.github/workflows/football-sync.yml`, chaque mardi, réglé via la ligne `equipe-algerie-foot-m` de `synchronisations`.
- Migration data-dz : `20261120000031_synchro_equipe_algerie_foot.sql` (source, licence et ligne de synchronisation).
- Détails : `scripts/football/README.md`.

## Synchronisation de l'électricité en Algérie (scripts/electricite/)

La donnée `electricite-algerie` extrait les lignes DZA du fichier mondial annuel « Yearly Electricity Data » d'Ember (CC BY 4.0) : production totale et par filière, demande, échanges nets, capacité installée, émissions et intensité. Le pipeline conserve les agrégats en les signalant (`source_agregee`) afin d'éviter les doubles comptes. La plage temporelle est détectée dans le fichier source et peut différer de celle des autres pays ; elle n'est pas extrapolée.

- Fichiers : `electricite-algerie` (détail par année/source) et `electricite-algerie-indicateurs` (synthèse par année), chacun en JSON et CSV ; `rapport.json` contient l'empreinte source et les contrôles.
- Source : https://ember-energy.org/data/yearly-electricity-data/ ; fichier global CSV, mise à jour environ deux fois par mois, licence CC BY 4.0.
- Workflow : `.github/workflows/electricite-sync.yml`, lancé deux fois par mois et réglé via la ligne `electricite` de `synchronisations`.
- Migration data-dz : `20261115000027_synchro_electricite_ember.sql` (source, licence et ligne de synchronisation).
- Limites : série annuelle nationale sans ventilation par wilaya ni mesure horaire ; la demande est celle publiée par Ember, et les dernières années peuvent être révisées ou estimées. Voir `scripts/electricite/README.md`.

## Licence

- **Code** : [GNU AGPL v3 ou ultérieure](./LICENSE), © 2025-2026 New Algeria et ses contributeurs. Tu peux l'utiliser, le modifier et le redistribuer. Si tu mets une version modifiée en ligne, propose son code source à ses utilisateurs, sous la même licence. **Appeler l'API publique ne t'oblige à rien** pour le code de ton application.
- **Données** : elles ne sont pas couvertes par cette licence. Chacune garde celle de sa source, indiquée sur sa fiche et dans l'API, y compris les extraits gardés dans `scripts/`.
- **Nom, logos et mascotte** : « data-dz », « DjazAI », « New Algeria », leurs logos et le fennec ne sont pas couverts par cette licence. Une version modifiée doit porter un autre nom et une autre identité.
- **Polices** : Inter et IBM Plex Sans Arabic gardent leur licence (`assets/LICENCE-*.txt`).
- **Contributions** : en ouvrant une pull request, tu acceptes que ton code soit publié sous la licence du dépôt.
