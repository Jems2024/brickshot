---
name: block-fps-builder
description: Convenciones paramétricas de bloques 3D (Mega Bloks), paleta PBR Cyberpunk x Fortnite, miras holográficas, manos tácticas voxel, sistema de armas con Snap Reload/evolución y arenas instanciadas para BRICKSHOT.
---

# BRICKSHOT — Block FPS Builder Skill

Usa esta guía al añadir nuevas armas, accesorios de evolución, mapas o piezas de escenario.

## 1. Regla crítica de importaciones Three.js
- Importa **siempre** desde `'three/webgpu'` en todos los archivos de `src/`.
- Nunca mezcles `'three'` y `'three/webgpu'` en el mismo bundle.
- Llama siempre a `await renderer.init()` tras construir `THREE.WebGPURenderer` (con respaldo `forceWebGL: true`).
- En `PlasticPalette`, `BrickGeometryFactory` y `BrickBuilder` usa únicamente `THREE.DataTexture` (sin DOM `canvas`) para que Vitest en Node siga ejecutándose limpio.

## 2. Rejilla paramétrica de bloques (`src/bricks/BrickMetrics.ts`)
- Unidad de celda: `U = 1.0` (equivalente a 1 stud de ancho/profundidad).
- Escala en primera persona: `WEAPON_BRICK_SCALE = 0.026` m/stud.
- Alturas: `H_PLATE = 0.56` y `H_TALL = 1.18`.
- Costura visible: `BRICK_GAP = 0.026`.
- *Stud* biselado icónico: `STUD_RADIUS = 0.365`, `STUD_TOP_RADIUS = 0.285`, `STUD_HEIGHT = 0.46`, `STUD_CHAMFER_H = 0.11`.
- Cubo biselado de escenario: `BrickGeometryFactory.getBeveledArenaBoxGeometry()`.

## 3. Paleta PBR Cyberpunk × Fortnite (`src/bricks/PlasticPalette.ts`)
Materiales cacheados `MeshPhysicalMaterial` con mapas procedurales `roughnessMap`, `bumpMap` y `scene.environment` (`createCyberSunsetEnvTexture()`):
- Bloques compuestos maduros: `orange`, `red`, `cyan`, `lime`, `yellow`, `darkGreen`, `darkBlue`, `purple`, `white`, `slate`, `sand` (`metalness: 0.14`, `clearcoat: 0.65`).
- Acabados metálicos/tácticos: `gunmetal`, `chrome`, `carbon` (weave táctico para guantes y empuñaduras), `buildingDark`, `visor`.
- Emisivos neón y energía: `neonCyan`, `neonOrange`, `neonMagenta`, `energyGold`, `energyCyan`.
- Textura holográfica: `getHoloReticleTexture()`.

## 4. Cómo añadir un arma nueva (`src/weapons/`)
1. Añade el `WeaponId` en `src/core/Types.ts` y sus stats base/evolución en `src/weapons/WeaponStats.ts`.
2. Define el blueprint en `src/weapons/WeaponBlueprints.ts` con `-Z` como dirección de disparo y `gz = 0` en el stud trasero:
   - Etiqueta `partGroup` en piezas móviles para **Snap Reload** (`'magazine'`, `'slide'`, `'sightHinge'`, `'energyCore'`, `'pump'`, `'bladeUpper'`).
   - Monta `kind: 'holoSight'` sobre la hilera superior para añadir una mira holográfica cian traslúcida en ADS y calibra `adsSightLocal.y = H_PLATE + 0.78`.
   - Añade `handRightLocal` y `handLeftLocal` para posicionar los guantes voxel (`FirstPersonHands.ts`).
   - Etiqueta `'evo2'` y `'evo3'` en piezas desbloqueables al recoger 4 y 10 cubos.
3. Añade su coreografía de recarga en `src/weapons/SpringAnimator.ts` / `FirstPersonHands.ts` y su sonido en `src/audio/ProceduralAudio.ts`.
4. Ejecuta `npm test` (el test `weapons.test.ts` valida automáticamente subgrupos, ópticas `holoSight`, texturas PBR y evolución).

## 5. Cómo crear arenas Cyberpunk (`src/arena/`)
- `ArenaBlueprint` soporta `staticBlocks`, `destructibleBlocks`, `neonStrips`, `ventPanels`, `skyscrapers`, `spawns` y `waypoints`.
- `ArenaBuilder` renderiza bloques con geometría biselada, rascacielos con bandas de ventanas neón instanciadas, suelo húmedo reflectante (`roughnessMap` de charcos + `bumpMap` de *studs*), skybox de atardecer cyberpunk y drones patrulla animados (`update(dt, time)`).
