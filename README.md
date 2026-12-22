# Deep Drift

Jeu 3D à la première personne : exploration océanique, plongée, treuil, base automatisée et donjons sous-marins.
Three.js (WebGL 2) + TypeScript + Vite ; modèles et textures générés par script (Blender `bpy` headless + numpy).

## Lancer

[Node.js](https://nodejs.org) 22 ou plus récent est requis. Sous Windows, double-cliquer sur `Jouer.bat` installe et lance tout.

```bash
npm install
npm run dev
```

## Commandes

| Touche | Action |
| --- | --- |
| ZQSD / WASD, souris | se déplacer, piloter, viser |
| Clic / clic droit | tirer / épauler (treuil : remonter / relâcher) |
| Espace, C | sauter ou monter, descendre |
| Maj | courir, nager vite, moteur à fond |
| E, R, F | interagir, recharger, lampe torche |
| 1 à 6, molette | harpon, fusil à impulsion, couteau, canon à dispersion, lance-torpilles, projecteur d'arcs |
| B, puis T | construire, changer de catégorie |
| Tab, V, H | panneau (soute, fabrication, recherche, énergie, contrats), sonar, se soigner |
| Échap | pause : sauvegarder, retourner au menu principal |
| G | récupérer la production d'une fonderie ou d'un assembleur et le recharger |

## Progression

Neuf paliers de recherche, chacun payé en matériaux et par un réacteur à sécuriser :
Épave (27 m) → Bunker (44 m) → Pétrolier (52 m) → Temple (68 m) → Station (82 m) → Nexus (105 m) → Centrale Volta (92 m).
L'Arche Tempête (122 m) s'ouvre au palier 9 ; le Phare Hadal, à charger de 150 MJ, est le but final.
Un site déjà sécurisé peut être rejoué « corrompu » : nouveau plan, ennemis plus durs, meilleur butin.
Tout l'équilibrage (paliers, recettes, contrats) est dans `src/progress.ts` ; machines dans `src/base/Base.ts`.

## Sauvegardes

La partie est enregistrée dans le navigateur. Avec `npm run dev` (ou `Jouer.bat`), elle est aussi écrite dans `sauvegarde/deepdrift.json`,
et « Sauvegarder » l'envoie sur la branche `sauvegarde` du dépôt GitHub (sans toucher au code). Un ordinateur sans partie la récupère de là.
Pour passer d'une version du jeu à l'autre : menu principal, « Transférer ma partie ».

## Énergie

Le surplus de courant charge les accumulateurs, puis le phare ; en cas de manque, la réserve se vide avant que les machines ralentissent.
Sources : houle, soleil, vent, biomasse, chaleur, fusion, singularité, foudre (paratonnerre) et dix bouées-relais à réparer en mer.
La réserve (kJ) sert aussi aux tours Tesla, au dôme, à la borne de recharge et à certains contrats. Règles dans `src/base/factory.ts`.

## Architecture

```
tools/blender/textures.py      textures PBR tileables (albedo, normal, ORM) → public/assets/tex/*.webp
tools/blender/build_assets.py  modèles bpy, UV cubiques, AO Cycles en vertex color → public/assets/*.glb
tools/pack.mjs                 allège les .glb (à relancer après chaque génération)
src/render/Batcher.ts          regroupe les objets identiques en un seul dessin, trie ce qui est hors champ
src/Game.ts                    orchestration : modes océan / donjon, ambiance, sauvegarde, objectifs
src/core                       assets, collisions, entrées, audio synthétisé
src/render/Pipeline.ts         scène HDR → milieu (brume, caustiques, rayons) → eau → arme → bloom → ACES
src/world                      houle de Gerstner partagée GPU / CPU, ciel, relief, faune, particules, butin
src/player, src/enemies        contrôleur, armes, projectiles, IA et boss
src/progress.ts                paliers, recettes, contrats (pur, testé)
src/dungeon                    generate.ts (plan pur, testé) + Dungeon.ts (construction modulaire)
src/boat, src/base             flottabilité, profil de coque qui retire l'eau (hull.ts), treuil (fishing.ts), usine (factory.ts) et construction
```

Le code nomme les matériaux (`rust`, `paint_teal`, `em_cyan`…) ; `src/core/Assets.ts` leur associe les textures.

## Régénérer les assets

Python 3.13 requis (version imposée par `bpy` 5.3).

```bash
pip install -r tools/blender/requirements.txt
npm run assets
npm run icons   # images des menus, rendues depuis les modèles
node tools/cinematic.mjs /tmp/film && node tools/cinematic.mjs /tmp/film --join   # cinématique du menu (Playwright + ffmpeg)
```

## Tests

```bash
npm test
```

`npm run test:e2e` joue la partie dans Chromium (nage, bateau, pêche, base, armes, énergie, les huit donjons, menu principal, sauvegarde) ; il demande Playwright (`npm i --no-save playwright && npx playwright install chromium`).
