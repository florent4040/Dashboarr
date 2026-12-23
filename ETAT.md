# ETAT — Floboarr

Version du fork : 1.25.8

## Fait
- Variante sideload (`APP_VARIANT=sideload`) : nom Floboarr, bundle `com.flo.boarr`, icône F dans `assets/nh/`, mises à jour désactivées, option `STRIP_EXTRAS`.
- Workflow `.github/workflows/ios-sideload.yml` : publie `Floboarr.ipa` en Release (prerelease `build-N`, téléchargement direct du .ipa) et un artifact zip de repli ; fusionne la dernière release de Dashboarr à chaque lancement (`upstream_ref`, défaut `latest`).
- Recherche NZBHydra2 native (phase 1) : texte, catégories, indexeurs, filtres serveur taille/âge + filtres client, tri, doublons, lignes denses, sélection multiple et envoi groupé, « Load more », états.
- Recherche unifiée (1.25.7) : mode Tout / Usenet / Torrent (défaut Tout), une requête interroge `/api` (Usenet) et `/torznab/api` (Torrent) en parallèle, échec partiel toléré, pagination par endpoint.
- Parité interface PC (1.25.7) : groupes d'indexeurs (`groupNames`), Select all usenet/torznab, inverser, retour à la présélection, pastilles couleur et badge NZB/Torrent ; recherche média avec autocomplétion (film/série, ids, saison/épisode, chips de contraintes) ; panneau Refine (filtres rapides, type, langue, catégorie, indexeur) ; options d'affichage ; regroupements (épisodes TV, mêmes titres, torrent+usenet) ; barre de sélection (envoi NZB et torrent séparés, copie des liens) ; recherches récentes ; tri Category/Details ; lien d'info.
- Envoi vers SABnzbd/NZBGet (1.25.8) : passe par le téléchargeur configuré dans NZBHydra2 (`PUT /internalapi/downloader/addNzbs`), comme l'interface PC ; bouton d'envoi sur chaque ligne (un appui = envoi si un seul téléchargeur), catégorie par défaut du téléchargeur ou choix dans une liste, envoi groupé. Repli « Directly from the app » : l'app récupère le NZB et le dépose dans le SABnzbd/NZBGet configuré dans l'app ; si elle ne peut pas le récupérer, elle transmet le lien comme avant.
- Configuration lue en GET : `/internalapi/userinfos` (repli `/internalapi/config/safe`). Auth NONE ou restrictSearch=false : direct ; BASIC : en-tête `Authorization` personnalisé du service ; FORM : repli automatique sur l'ancien comportement (sans groupes ni autocomplétion).

## Non testé
- Rien n'a été testé sur une instance NZBHydra2 réelle (recherche, Torrent, groupes, autocomplétion, config safe, envoi 1.25.8).
- Sans config disponible, le mode Tout interroge aussi `/torznab/api` ; l'échec torrent partiel est masqué dans ce cas.
- Workflow jamais exécuté pour 1.25.8 ; fusion amont testée seulement en simulation.
- tsc 0 erreur, 185 suites Jest vertes (3296 tests).

## Reste / non faisable
- Hors périmètre : indicateur de qualité, NFO, ZIP, alerte « déjà téléchargé » avant envoi, résumé indexeurs avec temps de réponse, « Load 1000 more », filtre langue serveur, recherches sauvegardées (POST côté PC), `useOriginalCategories` non exposé.
- Lancer le build, installer via Feather, retour d'usage.

## Décisions
- `APP_SCHEME` reste « dashboarr » ; textes de l'écran en anglais.
- Recherche reste par clé API (`/api`, `/torznab/api`, hors CSRF) ; `/internalapi/search` (session + CSRF) non utilisé.
- Envoi Hydra : jeton CSRF choisi par l'app (cookie `HYDRA-XSRF-TOKEN` = en-tête `X-XSRF-TOKEN`, `credentials: omit`). Connexion exigée (401/403) : message invitant à utiliser l'envoi direct. `originalCategory` envoyé à « N/A » (inconnue via `/api`), Hydra prend alors la catégorie mappée.
- Envoi groupé via Hydra : un NZB par requête, l'un après l'autre (une requête unique dépasserait le délai) ; quitter l'écran arrête la suite.
- TORBOX route vers l'endpoint Usenet ; seul TORZNAB est torrent. Noms d'indexeur inconnus ignorés par Hydra (résultat vide, HTTP 200).
- Pas d'ajout à `lib/types.ts` ; `HydraClientFilters` inchangé ; filtres Refine multi-sélection dans `HydraRefineState` séparé.
- Média : avec config + autocomplétion, la recherche part au choix d'une suggestion ou à la validation clavier ; sinon après 300 ms et ≥ 2 caractères. Une recherche entre dans les récentes après 1,5 s sans changement.
- « Group same titles » ON : clé = titre normalisé ; OFF : titre + taille ±2 %.
- Filtres taille/âge envoyés au serveur (Mo, jours) et refiltrés côté client ; attributs grabs/poster/group/password affichés seulement si fournis.
- Sous-catégorie : catégorie du parent envoyée, filtre client sur le nom (repli si `useOriginalCategories` activé).
- Après un envoi mixte, les lignes de l'autre protocole restent sélectionnées.
- ESLint inutilisable dans le dépôt (pas de `eslint.config.*`), non corrigé.
