# ETAT — Floboarr

Version du fork : 1.25.6

## Fait
- Variante sideload (`APP_VARIANT=sideload`) : nom Floboarr, bundle `com.flo.boarr`, icône F dans `assets/nh/`, mises à jour désactivées, option `STRIP_EXTRAS`.
- Workflow `.github/workflows/ios-sideload.yml` : publie `Floboarr.ipa` en Release (prerelease `build-N`, téléchargement direct du .ipa) et un artifact zip de repli.
- Phase 1 : recherche NZBHydra2 native : texte, arbre de catégories, indexeurs en multi-sélection, filtres serveur taille/âge plus filtres client en direct, tri, doublons groupés, lignes denses, sélection multiple et envoi groupé, pagination « Load more », états (chargement, vide, erreur).
- Recherche Torznab : bascule Usenet/Torrent dans la recherche NZBHydra2 (mode Torrent = /torznab/api ; NZBHydra2 exclut ses indexeurs Torznab de /api). Résultats avec S:/L:, envoi unitaire et groupé vers qBittorrent/Transmission/Deluge/rTorrent (magnet si fourni par l'indexeur, sinon lien .torrent via NZBHydra2).
- Workflow : fusionne à chaque lancement la dernière release de Dashboarr (entrée upstream_ref : latest par défaut, ou un tag, ou main) dans l'arbre de build sans rien pousser ; conflit sur package.json résolu côté Dashboarr ; tout autre conflit fait échouer le build avec la liste des fichiers. Publie Floboarr.ipa en Release prerelease build-N-tentative.

## Non testé
- Workflow jamais exécuté.
- Recherche jamais testée sur une instance NZBHydra2 réelle.
- Recherche Torrent jamais testée sur une instance réelle. Fusion amont testée seulement en simulation locale.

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
- Mode Torrent : catégories NZBHydra2 en général mal mappées pour les torrents (doc NZBHydra2) → laisser la catégorie vide si les résultats manquent ; les indexeurs Newznab restent sélectionnables en mode Torrent (résultat vide) ; pas de recherche Usenet+Torrent combinée.
