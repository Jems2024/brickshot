---
name: gamedev-oss-radar
description: Curated 2025/2026 open-source game-development repositories, real-time rendering technologies, HUD/UI systems, game-feel architectures, physics/navigation libraries, and Godot 4 migration tools for BRICKSHOT. Read when designing new features, optimizing graphics/assets, improving game feel, or planning Godot 4 migration.
---

# Open-Source Game-Dev Tech Radar (2025–2026)

Reference map of battle-tested, MIT/Apache-2.0/CC0 open-source repositories and modern techniques learned for **BRICKSHOT** (Three.js WebGPU + TypeScript + Node/WS → future Godot 4).

## 1. UI / HUD & Game Feel ("Juice")
- **`threejsassets/game-hud` (MIT):** Zero-dependency HTML5/CSS3/JS HUD kit with unified markup and token-swappable skins (Sci-Fi, Tactical, Cyberpunk, Military). Best patterns: health bars with trailing damage-ghost bars, crisp angled frames, corner brackets, zero framework overhead.
- **`Rovniy/xploit_game_ui`:** GPU-driven HTML/CSS/JS UI pattern (decoupling layout/CSS iteration from engine rebuilds).
- **`m4bwav/game-juice` (MIT):** Framework-agnostic juice patterns: centralized tiered feedback dispatcher (`feedback(tier, pos)`), camera trauma curves (quadratic decay), short hit-stops, layered audio cues, and accessibility toggles (`reduce-shake`, `reduce-flash`).
- **`Kelpekk/Juicee` (MIT, Godot 4):** Safe overlapping screen shake, recoil, hit-stop, and squash-and-stretch manager for when migrating to Godot 4.

## 2. Graphics, WebGPU, TSL & Asset Optimization
- **Three.js `three/webgpu` + `three/tsl`:** Single node-based shader graph compiling natively to **WGSL (WebGPU)** with automatic **GLSL (WebGL2)** fallback.
- **`Makio64/advanced-threejs-tsl-webgpu-rendering`:** Production patterns for WebGPU compute shaders, GPU particles, procedural TSL materials, and instanced rendering optimization.
- **`zeux/meshoptimizer` (`gltfpack`):** CLI pipeline for web-ready `.glb` assets: vertex quantization, Meshopt/Draco compression, KTX2/Basis Universal GPU textures, and node hierarchy flattening for fast loads on PC and mobile.
- **`gkjohnson/three-mesh-bvh`:** BVH spatial indexing on `BufferGeometry` for ultra-fast raycasting, swept collisions, and closest-point queries.
- **Material Maker (MIT):** Open-source procedural PBR texture authoring (exports clean metallic/roughness/normal/albedo maps for both Three.js and Godot 4).

## 3. Physics, Navigation & Authoritative FPS Architecture
- **`dimforge/rapier` (`@dimforge/rapier3d`, Apache-2.0):** Rust/WASM deterministic physics engine for rigidbodies, character controllers, and triggers.
- **`JarSeal/aekasha-js`:** Modern Three.js WebGPU + Rapier template running physics in Web Workers with typed scene schemas and zero main-thread stutter.
- **`isaac-mason/recast-navigation-js` & `navcat`:** WASM Recast/Detour NavMesh generation, tiled dynamic navmeshes, and multi-agent crowd steering for smarter tactical bots (`navcat` offers a zero-WASM pure-JS alternative).
- **`churst90/open-fps` (MIT):** Clean layered multiplayer FPS architecture separating math/physics, authoritative server simulation, client prediction, audio world, and UI with zero engine coupling on the server.

## 4. Godot 4 Future Migration & AI Workflows
- **`aigengame/godot-agent`:** Headless CLI, skill, and MCP workflow for automated Godot 4 scene assembly, testing, and runtime verification.
- **`gamedev-skills/awesome-gamedev-agent-skills`:** Modular cross-engine agent skills (`fps-shooter`, `game-ui-ux`, `game-feel`, `shader-programming`, `level-design`, `godot-3d-essentials`, `godot-shaders`, `godot-ui-control`, `godot-multiplayer`, `godot-physics`).
- **Asset Portability:** Keep all assets in open standard formats (`.glb` glTF 2.0, PBR `.jpg`/`.png`, `.mp3`/`.ogg`) so BRICKSHOT migrates directly into Godot 4 without re-authoring.

## 5. Installed Companion Skills in Workspace
- `dgreenheck/webgpu-claude-skill@webgpu-threejs-tsl` (WebGPU + TSL shaders)
- `emalorenzo/three-agent-skills@three-best-practices` (120+ Three.js performance rules)
- `cloudai-x/threejs-skills` (`threejs-shaders`, `threejs-postprocessing`, `threejs-animation`, `threejs-performance`, `threejs-asset-pipeline`)
- `pluginagentmarketplace/custom-plugin-game-developer@game-design-theory`
