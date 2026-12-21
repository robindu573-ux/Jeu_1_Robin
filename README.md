# Deep Drift

Jeu 3D à la première personne : exploration océanique, plongée, treuil, base automatisée et donjons sous-marins.
Three.js (WebGL 2) + TypeScript + Vite ; modèles et textures générés par script (Blender `bpy` headless + numpy).

## Lancer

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
| 1 2 3, molette | harpon, fusil à impulsion, couteau |
| B, Tab, V, H | construire, inventaire et fabrication, sonar, se soigner |

Progression : débris → fonderie → bateau et treuil → Épave (27 m) → Bunker (44 m) → combinaison abyssale → Temple (68 m).

## Architecture

```
tools/blender/textures.py      textures PBR tileables (albedo, normal, ORM) → public/assets/tex/*.webp
tools/blender/build_assets.py  modèles bpy, UV cubiques, AO Cycles en vertex color → public/assets/*.glb
src/Game.ts                    orchestration : modes océan / donjon, ambiance, sauvegarde, objectifs
src/core                       assets, collisions, entrées, audio synthétisé
src/render/Pipeline.ts         scène HDR → milieu (brume, caustiques, rayons) → eau → arme → bloom → ACES
src/world                      houle de Gerstner partagée GPU / CPU, ciel, relief, faune, particules, butin
src/player, src/enemies        contrôleur, armes, projectiles, IA et boss
src/dungeon                    generate.ts (plan pur, testé) + Dungeon.ts (construction modulaire)
src/boat, src/base             flottabilité, treuil (fishing.ts), usine (factory.ts) et construction
```

Le code nomme les matériaux (`rust`, `paint_teal`, `em_cyan`…) ; `src/core/Assets.ts` leur associe les textures.

## Régénérer les assets

Python 3.13 requis (version imposée par `bpy` 5.3).

```bash
pip install -r tools/blender/requirements.txt
npm run assets
```

## Tests

```bash
npm test
```

`npm run test:e2e` joue la partie dans Chromium (nage, bateau, pêche, base, armes, les trois donjons, sauvegarde) ; il demande Playwright (`npm i --no-save playwright && npx playwright install chromium`).
