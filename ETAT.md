# ETAT — Floboarr

Version du fork : 1.25.5

## Fait
- Variante sideload (`APP_VARIANT=sideload`) : nom Floboarr, bundle `com.flo.boarr`, icône F dans `assets/nh/`, mises à jour désactivées, option `STRIP_EXTRAS`.
- Workflow `.github/workflows/ios-sideload.yml` : publie `Floboarr.ipa` en Release (prerelease `build-N`, téléchargement direct du .ipa) et un artifact zip de repli.
- Phase 1 : recherche NZBHydra2 native : texte, arbre de catégories, indexeurs en multi-sélection, filtres serveur taille/âge plus filtres client en direct, tri, doublons groupés, lignes denses, sélection multiple et envoi groupé, pagination « Load more », états (chargement, vide, erreur).

## Non testé
- Workflow jamais exécuté.
- Recherche jamais testée sur une instance NZBHydra2 réelle.

## Reste
- Lancer le build, installer via Feather, retour d'usage.
- Phase 2 (`/internalapi`) seulement si besoin.

## Décisions
- `APP_SCHEME` reste « dashboarr ».
- Filtres taille/âge envoyés au serveur (minsize/maxsize en Mo, minage/maxage en jours, confirmés dans le code NZBHydra2) et refiltrés côté client.
- Attributs grabs, poster, group et password affichés seulement si l'indexeur les fournit ; un filtre n'exclut jamais une ligne sans cette donnée.
- Sous-catégorie : envoi de la catégorie du parent au serveur (NZBHydra2 renvoie l'id du parent pour les sous-catégories) et filtre client sur le nom. Repli : si `useOriginalCategories` est activé sur NZBHydra2, choisir une sous-catégorie peut masquer des résultats ; le parent fonctionne toujours.
- `hasMore` = page pleine (100 résultats).
- Textes de l'écran en anglais, comme le reste de l'app.
