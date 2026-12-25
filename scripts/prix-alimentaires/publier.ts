import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";
import type { Observation } from "./collecter.js";
import { dates, derniersReleves, enCsv, fusionner, wilayas } from "./historique.js";

const CODE="prix-alimentaires";
const SLUG="prix-alimentaires-wilayas";
const FICHIER="prix-alimentaires-wilayas";
const HISTORIQUE="historique-prix";
const args=process.argv.slice(2);
const option=(nom:string)=>args.includes(nom);
const essai=option("--essai")||process.env.SYNCHRO_ESSAI==="true";
const value=(nom:string)=>{const i=args.indexOf(nom);return i>=0?args[i+1]:undefined};
const cle=process.env.CLE_SYNCHRO?.trim()||null;
const api=new ClientApi((process.env.API_URL?.trim()||"https://api.data-dz.com").replace(/\/+$/,""),cle);
const debut=process.env.SYNCHRO_DEBUT||new Date().toISOString();
const declencheur=process.env.SYNCHRO_FORCER==="true"?"forcer":process.env.GITHUB_EVENT_NAME==="workflow_dispatch"?"manuel":"planifie";
async function rapporter(statut:"reussie"|"echec"|"essai",resume:string,rapport:Record<string,unknown>={}) {
 console.log(`[${statut}] ${resume}`);
 if(cle) await api.rapporter(CODE,{statut,declencheur,debut,fin:new Date().toISOString(),resume,rapport});
}
if(option("--verifier")){
 let aFaire=true,raison="calcul local";
 if(cle&&process.env.SYNCHRO_FORCER!=="true"&&!essai){
  try {const s=await api.lireSynchro(CODE);aFaire=s.a_faire;raison=aFaire?"échéance atteinte":s.actif?`prochain passage le ${s.prochaine_execution}`:"synchronisation désactivée";}
  catch(e){if(e instanceof ErreurAppel&&(e.statut===404||e.statut===503)){aFaire=false;raison="migration SQL absente : aucun lancement automatique";}else throw e;}
 }
 console.log(`${aFaire?"À faire":"Rien à faire"} : ${raison}`);
 if(process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT,`a_faire=${aFaire}\n`);
 process.exit(0);
}
if(option("--echec")){await rapporter("echec",value("--echec")||"Échec de collecte.");process.exit(0);}
const dossier=value("--sortie")||join(import.meta.dirname,"sortie");
const collectees=JSON.parse(await readFile(join(dossier,FICHIER+".json"),"utf8")) as Observation[];
const rapport=JSON.parse(await readFile(join(dossier,"rapport.json"),"utf8")) as {nb_observations:number;erreurs:unknown[]};
if(!collectees.length||collectees.length!==rapport.nb_observations) throw new Error("Sortie vide ou incohérente.");
for(const l of collectees){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(l.date_observation))||!/^\d{2}$/.test(String(l.code_wilaya))||!String(l.produit||"").trim()) throw new Error("Observation sans date, code wilaya ou produit.");
 for(const k of ["prix_gros_da","prix_detail_da"] as const) if(l[k]!==null&&(typeof l[k]!=="number"||!Number.isFinite(l[k])||Number(l[k])<0)) throw new Error(`Prix invalide : ${k}`);
}
const existante=await api.lireDonnee(SLUG);
// Le premier passage repart du fichier principal, seul relevé publié avant l'historique.
const aFichier=(nom:string)=>Boolean(existante?.fichiers.some(f=>f.nom===nom&&f.format==="json"));
const dejaHistorique=aFichier(HISTORIQUE);
const ancienNom=dejaHistorique?HISTORIQUE:aFichier(FICHIER)?FICHIER:null;
const ancien=ancienNom?await api.lireFichier(SLUG,ancienNom,"json"):null;
if(existante?.fichiers.length&&!ancienNom) throw new Error("Fichiers publiés sous un nom inconnu : rien n'est publié, pour ne pas perdre l'historique.");
// Un historique publié mais illisible ne doit jamais être remplacé par le seul relevé du jour.
if(ancienNom&&!ancien) throw new Error(`Fichier ${ancienNom} illisible : rien n'est publié, pour ne pas perdre l'historique.`);
const aujourdhui=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Algiers"}).format(new Date());
const {historique,nouveaux}=fusionner(ancien?JSON.parse(ancien) as Observation[]:[],collectees,aujourdhui);
const lignes=derniersReleves(historique);
const releves=new Set(historique.map(o=>`${o.date_observation}|${o.code_wilaya}`));
const jours=dates(lignes);
const tousJours=dates(historique);
const codes=wilayas(lignes);
const champs={
 titre:{fr:"Prix des produits alimentaires par wilaya",en:"Food prices by province",ar:"أسعار المواد الغذائية حسب الولاية"},
 description:{fr:"Relevés publics des Directions du commerce de wilaya : prix de gros et de détail en dinars algériens, avec date, produit, unité et source. La couverture est partielle et dépend de la publication de relevés publics ; une wilaya absente ne signifie pas un prix nul.",en:"Public price bulletins from provincial trade directorates: wholesale and retail prices in Algerian dinars, with date, product, unit and source. Coverage is partial and depends on public bulletin availability; a missing province does not mean a zero price.",ar:"كشوف الأسعار المنشورة من مديريات التجارة الولائية، بأسعار الجملة والتجزئة بالدينار الجزائري مع التاريخ والمنتج والوحدة والمصدر. التغطية جزئية حسب توفر النشرات المنشورة."},
 categorie_slug:"economie",
 source_slug:"directions-commerce-wilayas",
 licence_code:null,
 licence_details:"Les pages sources consultées ne précisent pas de licence ouverte de réutilisation. Les données sont reproduites avec attribution et lien vers chaque source ; conditions de réutilisation à confirmer auprès des organismes émetteurs.",
 url_source:"https://www.commerce.gov.dz/fr/observation-des-prix",
 mots_cles:["prix","alimentation","alimentaire","wilaya","inflation","marché","gros","détail","أسعار","غذاء"],
 frequence_maj:"quotidienne",
 infos_source:{wilayas_couvertes:codes,nb_wilayas:codes.length,dates:jours,nb_observations:lignes.length,nb_releves:releves.size,premier_releve:tousJours[0],dernier_releve:jours.at(-1),couverture:"partielle",sources_en_erreur:rapport.erreurs.length},
 readme:[
 "# Prix des produits alimentaires par wilaya",
 "",
 "Une ligne représente un produit observé dans une wilaya à une date donnée. Les prix sont exprimés en DZD, sans conversion ni normalisation d'unités.",
 "",
 "## Fichiers",
 "- `prix-alimentaires-wilayas` : le dernier relevé de chaque wilaya.",
 "- `historique-prix` : tous les relevés depuis le début du suivi, avec les mêmes colonnes. Les jours sans relevé ne sont jamais complétés.",
 "",
 "## Champs",
 "- `date_observation` : date du relevé publiée par la source (pas la date de collecte).",
 "- `code_wilaya`, `wilaya`, `wilaya_ar` : localisation administrative.",
 "- `produit`, `categorie`, `unite` : libellé tel que publié ; les variantes ne sont pas fusionnées.",
 "- `prix_gros_da`, `prix_detail_da` : prix en DZD ; null lorsque la source affiche un tiret ou ne fournit pas le prix.",
 "- `source`, `source_url`, `collecte_le` : traçabilité.",
 "",
 "## Couverture et limites",
 `Couverture : ${codes.length} wilaya(s), codes ${codes.join(", ")}. Dernier relevé : ${jours.at(-1)}. Historique : ${releves.size} relevé(s) depuis le ${tousJours[0]}.`,
 "La plateforme nationale d'observation des prix du ministère du Commerce est annoncée comme accessible via l'intranet MCIRMN ; elle n'est pas utilisée. Les bulletins nationaux du ministère de l'Agriculture ne sont pas ventilés par wilaya et sont exclus.",
 "Une absence de ligne ne vaut jamais zéro et aucune valeur n'est imputée. Les libellés et unités sources sont conservés ; les comparaisons entre unités différentes ne sont pas valides.",
 "",
 "## Sources",
 ...["https://dcwjijel.dz/index.php/moy-prix/prix-journ","https://www.commerce.gov.dz/fr/observation-des-prix"].map(u=>"- "+u),
 "",
 "## Licence",
 "Les sites sources ne précisent pas de licence ouverte dans les pages collectées. Réutilisation à confirmer auprès des organismes émetteurs ; attribution et liens conservés."
 ].join("\n")
};
const donnees:Record<string,unknown>={nb_observations:lignes.length,nb_historique:historique.length,nb_releves:releves.size,wilayas:codes,dates:jours};
if(existante&&!nouveaux.length&&dejaHistorique&&process.env.SYNCHRO_FORCER!=="true"){
 // Rien de nouveau : pas de version, donc pas de notification aux membres qui suivent la donnée.
 await rapporter("reussie",`Aucun nouveau relevé (dernier : ${jours.at(-1)}).`,{[SLUG]:{publiee:false,...donnees}});process.exit(0);
}
if(essai||!cle){console.log("Essai : aucune écriture API.");await rapporter("essai",`${lignes.length} prix, ${releves.size} relevé(s) dans l'historique, nouveaux : ${nouveaux.join(", ")||"aucun"}.`,{[SLUG]:donnees});process.exit(0);}
await api.enregistrerDonnee(SLUG,{...champs,...(existante?{}:{statut:"brouillon"})});
const [json,csv,histJson,histCsv]=await Promise.all([
 api.envoyerFichier(SLUG,FICHIER,JSON.stringify(lignes),"json"),
 api.envoyerFichier(SLUG,FICHIER,enCsv(lignes),"csv"),
 api.envoyerFichier(SLUG,HISTORIQUE,JSON.stringify(historique),"json"),
 api.envoyerFichier(SLUG,HISTORIQUE,enCsv(historique),"csv")
]);
const version=await api.publierVersion(SLUG,{notes:`Relevé du ${jours.at(-1)} : ${lignes.length} prix, ${codes.length} wilaya(s). Historique : ${releves.size} relevé(s) depuis le ${tousJours[0]}. Couverture partielle.`,fichiers:[
 {cle:json,nom:FICHIER,format:"json",principal:true},{cle:csv,nom:FICHIER,format:"csv",principal:false},
 {cle:histJson,nom:HISTORIQUE,format:"json",principal:false},{cle:histCsv,nom:HISTORIQUE,format:"csv",principal:false}]});
await rapporter("reussie",`Version ${version.numero} : ${lignes.length} prix, ${releves.size} relevé(s) dans l'historique.`,{[SLUG]:{publiee:true,version:version.numero,...donnees,nouveaux}});
