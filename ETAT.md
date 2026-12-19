# ETAT — Floboarr

Version du fork : 1.25.4

## Fait
- Phase 0 préparée :
  - Variante `APP_VARIANT=sideload` dans `app.config.ts` : nom « Floboarr », bundle `com.florent4040.dashboarr`, updates désactivées, icônes `assets/nh/`.
  - Option `STRIP_EXTRAS` : retire widget iOS, App Group et entitlement Wi‑Fi.
  - Workflow `.github/workflows/ios-sideload.yml` : runner macos-26, Xcode 26.4.1, artifact `Floboarr-ipa`.

## Non testé
- Workflow jamais exécuté sur GitHub.

## Reste
- Lancer build n°1 (`strip_extras=false`), installer via Feather.
- Si refus ou plantage au lancement : build n°2 `strip_extras=true`, noter les fonctions perdues.
- Ensuite phase 1 : recherche NZBHydra2 native.

## Décisions
- Fork public, GPL-3.0.
- `APP_SCHEME` reste « dashboarr » (conflit de deep links possible avec Dashboarr du store).
- Xcode 26.4.1 choisi (26.4 absent du runner).
- `scripts/` : icône du widget inchangée.
- App renommée Floboarr (nom d'app uniquement ; bundle com.florent4040.dashboarr inchangé). 
- Aucune mention d'outil d'IA dans les fichiers ajoutés par le fork (workflow, ETAT.md, config, icônes) ; les fichiers du dépôt d'origine sont laissés intacts.
