# Les ports algériens (PortWatch, FMI et université d'Oxford)

Publie la donnée `activite-ports-algerie` : escales de navires et tonnes estimées dans neuf ports, par mois depuis 2019.

**Aucun téléchargement automatique.** Les conditions du FMI (licence `fmi-conditions`) permettent de publier ses données
transformées en citant la source, sauf usage commercial, mais demandent un accord pour les téléchargements automatisés.
Le robot part donc de `trafic-mensuel.csv` : totaux par port et par mois, calculés par data-dz. Le fichier quotidien
d'origine ne va jamais dans le dépôt. Ne pas ajouter d'appel à l'API de PortWatch sans accord écrit (copyright@imf.org).

Fichiers : `trafic-mensuel` (principal, format long), `ports` (GeoJSON), `trafic-mensuel-par-port`, `trafic-annuel-par-port`
(années complètes seulement).

## Mettre à jour (quelques fois par an)
1. Télécharger à la main le CSV de l'Algérie :
   https://data.humdata.org/dataset/algeria-daily-port-activity-data-and-shipment-estimates
2. Refaire l'extrait (les mois incomplets sont retirés ; un port inconnu ou un jour en double arrête tout) :
   `npx tsx scripts/ports/extraire.ts CHEMIN_DU_FICHIER.csv`
3. Committer `trafic-mensuel.csv`, puis lancer la GitHub Action « Synchro ports » avec « forcer ».

```bash
npx tsx scripts/ports/calculer.ts --sortie /tmp/ports
npx tsx scripts/ports/publier.ts --essai --sortie /tmp/ports
```

Synchronisation `ports` (365 jours), migration data-dz `20270204000105`.
Extrait actuel : fichier téléchargé le 1er janvier 2027 (jours du 1er janvier 2019 au 25 décembre 2026).
