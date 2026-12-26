# BRICKSHOT — Cyber-Voxel FPS 3D (Fase 1 + Fase 2 Multijugador)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Jems2024/brickshot)

FPS 3D estilizado **Cyberpunk × Fortnite** con gunplay táctico estilo Call of Duty / Apex / Source, las **4 armas reales construidas con bloques** (`docs/references/weapons/`), bots en 3 dificultades y **servidor multijugador autoritativo Node.js + WebSockets** desplegable **100% gratis (0€, sin tarjeta)**.

## Novedades técnicas (REA + Mejores prácticas AAA + Fase 2)
- **Motor 3D WebGPU/WebGL2:** Three.js `0.188.0`, materiales PBR (`gunmetal`, `carbon`, `neonCyan`, `neonOrange`, `neonMagenta`), cielo de atardecer cyberpunk, 20 rascacielos con letreros neón, suelo húmedo reflectante, drones patrulla, manos tácticas voxel en 1ª persona y mira holográfica cian en ADS.
- **Game-Feel AAA:**
  - Patrones de retroceso deterministas con recuperación retardada y `cameraRoll` (`src/shared/RecoilPattern.ts`).
  - Dispersión uniforme determinista compartida entre cliente y servidor.
  - **Slide-Jump momentum carry** y **Auto-Mantle contextual** para subir obstáculos de hasta 1.48 m (`src/physics/CharacterPhysics.ts`).
  - Spawn inteligente anti-spawn-trap por línea de visión y distancia (`src/shared/SpawnSystem.ts`).
  - Números de daño flotantes, aviso **CRACK!** con sonido cristalino de blindaje roto, **flinch** físico en soldados, *hitstop* de 36 ms en golpes pesados de espada, *nameplates* 3D y marcador `TAB`.
- **Multijugador Autoritativo (Fase 2):**
  - Simulación autoritativa a **30 Hz** + snapshots a **20 Hz** sobre WebSockets nativos (`ws`) en [server/index.ts](server/index.ts).
  - **Client-Side Prediction + Reconciliation** (`src/net/ClientPrediction.ts`) con presupuesto anti-speedhack (`simBudgetMs`).
  - **Entity Interpolation (100 ms)** (`src/net/RemoteCombatants.ts`).
  - **Lag Compensation (400 ms)** con rebobinado histórico de hitboxes (`server/LagCompensator.ts`).
  - Salas con código de 6 caracteres, links compartibles `/?room=XXXXXX` (y `&server=...` cuando juegas desde Vercel) y relleno dinámico de bots (`Fácil / Normal / Veterano`).

## Despliegue 100% gratis (0€, sin tarjeta)

### Opción 1 — Render (Todo en 1 URL: Frontend 3D + Servidor WebSocket 30 Hz)
1. Pulsa **[Deploy to Render](https://render.com/deploy?repo=https://github.com/Jems2024/brickshot)** e inicia sesión con GitHub.
2. Render leerá automáticamente `render.yaml` (`plan: free`, `healthCheckPath: /healthz`). Pulsa **Apply**.
3. Abre la URL `https://brickshot-xxxx.onrender.com` que te da Render y juega directamente online (el primer arranque tras inactividad tarda ~25–40 s y el cliente incluye reconexión automática + *keep-alive* HTTP cada 4 minutos durante la partida).

### Opción 2 — Vercel (Frontend instantáneo en CDN) + Render (Servidor WS)
1. El frontend estático ya se construye con `vercel.json` (`npm run build:client` → `dist`).
2. En la pestaña **MULTIJUGADOR ONLINE** de Vercel, pega tu URL de Render (ej. `https://brickshot-xxxx.onrender.com`) en el campo **Servidor WS**.
3. Al copiar el link de una sala desde el menú de pausa (`COPIAR LINK SALA`), el enlace incluye `?room=XXXXXX&server=...` para que tus amigos entren conectados automáticamente.

## Comandos locales
```bash
npm install
npm run dev          # Inicia servidor WS (8080) + Vite cliente (5173)
npm run typecheck    # Verifica cliente y servidor TypeScript
npm test             # Ejecuta tests unitarios y test WebSocket E2E
npm run build        # Compila dist/ (cliente) y dist-server/ (servidor)
npm start            # Arranca el servidor único de producción en PORT=8080
```
