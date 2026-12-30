---
name: brickshot-standards
description: Permanent engineering, art-direction, audio, HUD, map-design, performance, CC0 licensing, and Godot-readiness standards for BRICKSHOT (`d:\0000 Autonomo\Webs\juego cubos`). Read before editing gameplay, maps, audio, HUD/CSS, assets, or server code.
---

# BRICKSHOT Standards

Authoritative rules for developing and improving **BRICKSHOT** (`juego cubos`). Every change must preserve these invariants and pass `npm run typecheck`, `npm test`, and `npm run build`.

## 1. Art Direction & HUD Palette (Golden Hour Cyberpunk)
- Desaturated industrial Golden Hour palette: graphite `#2b3038`, gunmetal `#4e545c`, concrete `#787670`, sand `#a89a85`, warm amber `#c89152`, muted cyan `#5ca2b4`, ink `#ece8e0`, tactical crimson `#b84a45` / `#c4534c`.
- **Banned neon tokens in `src/ui/styles.css` and `src/ui/HudController.ts`** (enforced by `src/__tests__/hud_style.test.ts`): never use `#00f2fe`, `#e838bf`, `#ff7300`, `#84cc16`, `rgba(0, 242, 254`, or `rgba(88, 28, 77`.
- Preserve all required HUD IDs and mobile selectors verified by `hud_style.test.ts`.

## 2. Strict CC0 1.0 Licensing Policy
- Every third-party asset under `public/assets/` **must be CC0 1.0 Public Domain**, have valid magic bytes, and be documented in `public/assets/LICENSES.md` (enforced by `src/__tests__/assets_cc0.test.ts`).
- Do **not** bundle CC-BY, NC, or proprietary assets (user-owned Meshy AI / Suno exports are the only exception when explicitly provided by the user).

## 3. Performance & Mobile Invariants
- Keep 60 FPS on PC and mobile. Mobile defaults to `low` quality, `1.0x` DPR cap, no bloom, no floor reflections (`SettingsStore.ts` + `RendererFactory.ts`).
- Avoid `backdrop-filter` on fullscreen overlays (e.g., `.hud-low-hp-overlay`).
- Always set `frustumCulled = false` on dynamic `InstancedMesh` pools (such as `DebrisPhysics` cubes/halos/beams) so moving instances never vanish unexpectedly.
- Pre-allocate DOM pools (`dmgPool`, `dmgArcPool`, `nameplatePool`) instead of per-frame `innerHTML` churn.

## 4. Combat Feel & Feedback Standards
- Incoming hits must produce **unmistakable visual + audio feedback** in both local and online (`s:hit` when `victimId === localNetId`):
  - Directional hit arcs rotating relative to camera (`computeRelativeDamageAngleRad`).
  - Directional camera aim-punch (`CameraShake.addHitFlinch` retaining 65% strength in ADS).
  - Crimson impact vignette, trailing damage bar (`#hud-hp-trail`), recent damage delta (`#hud-hp-delta`), and hit jolt.
- **Low-health latch:** dropping to `<= 20%` HP latches the full-screen red overlay (`criticalLatched`) + pulsing banner + low heartbeat until HP recovers to `>= 95%` (or player dies/respawns).
- **Evo Cubes:** death drops 3 glowing hovering Evo Cubes with ground halos and vertical beacons, rendered both locally and online (`debris.syncNetCubes`).

## 5. Hybrid Audio Architecture (`src/audio/ProceduralAudio.ts`)
- 26 CC0 1.0 real firearm recordings (`public/assets/audio/weapons/`: 2 takes × 10 weapons for round-robin + 6 real mechanics).
- CC0 1.0 gameplay SFX (`public/assets/audio/sfx/`: footsteps, brick impact, explosion).
- CC0 1.0 looping music (`public/assets/audio/music/{menu,combat}.mp3`) with smooth crossfade, ducking during low HP / evolution, `musicVolume` slider, and `visibilitychange` suspend/resume.
- Processing chain: soft-clipper (`WaveShaperNode`) + compressor (`DynamicsCompressorNode`) + urban convolution reverb (`ConvolverNode`) + 3D `HRTF` enemy spatialization + exponential distance low-pass (`14 kHz → 1.4 kHz`) + procedural fallback when buffers aren't loaded yet.

## 6. Match Rules & Multi-Map Architecture
- Match rules require **explicit selection before play/create** (`MenuController.selectedRule`):
  - `kills`: **50 Kills** (no timer cap; ascending stopwatch).
  - `time`: **3 Minutes** (`03:00` countdown; red warning ≤ 15 s).
- Selectable maps (`MapId` in `ArenaBlueprint.ts` + `Protocol.ts`): `neonBlocks`, `industrialRoof`, `warehouseCqb` — playable in both Local and Online.
- When switching maps in `ArenaBuilder.build()`, dispose previous map resources cleanly and re-apply loaded assets + quality tier. Every spawn point must remain clear of static colliders.

## 7. Hosting, Git Workflow & Godot 4 Readiness
- Repo: `https://github.com/Jems2024/brickshot.git` (`main`).
- **Always commit and push verified changes to `origin/main`** once `npm run typecheck`, `npm test`, and `npm run build` pass, and confirm zero uncommitted/unpushed files (`git status -sb`).
- **Always verify and report the Vercel production deploy after every `git push origin main`**: run `vercel ls` / `vercel inspect <url>` for `jaredmisaelduron-8547s-projects/brickshot` until the Production deployment settles (`Ready` or `Error`), and always report its status, duration, and live URL (`https://brickshot-phi.vercel.app`) to the user.
- Hosting: **Vercel** static frontend (`dist/`), **Render** Node WS + SPA (`render.yaml`, `/ws`, `/api/rooms`, `/healthz`), optional **Cloud Run** (`Dockerfile`).
- Serve audio/3D MIME types explicitly in `server/index.ts` (`.mp3`, `.ogg`, `.wav`, `.glb`, `.gltf`, `.webp`).
- Keep external assets in open standard formats (`.glb`, PBR `.png/.jpg`, `.mp3/.ogg`) so future migration to **Godot 4** reuses every asset directly.
