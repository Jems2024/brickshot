import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  isValidDifficulty,
  isValidMapId,
  isValidMatchRule,
  isValidMode,
  isValidTeam,
  isValidWeaponId,
  NET_CONFIG,
  normalizeRoomCode,
  sanitizeLoadoutPair,
  type ServerPacket,
} from '../src/shared/Protocol.ts';
import { AbuseGuard, isPlainPayload, resolveClientIp } from './AbuseGuard.ts';
import type { MultiplayerRoom } from './MultiplayerRoom.ts';
import { RoomManager } from './RoomManager.ts';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.hdr': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
};

interface AliveSocket extends WebSocket {
  isAlive?: boolean;
}

export interface GameServerInstance {
  httpServer: ReturnType<typeof createServer>;
  wss: WebSocketServer;
  roomManager: RoomManager;
  start: (port: number, host?: string) => Promise<number>;
  close: () => Promise<void>;
}

function sendPacket(ws: WebSocket, packet: ServerPacket): void {
  if (ws.readyState === 1 /* OPEN */) {
    ws.send(JSON.stringify(packet));
  }
}

export function createGameServer(options: { staticDir?: string } = {}): GameServerInstance {
  const staticDir = options.staticDir ?? resolve(process.cwd(), 'dist');
  const roomManager = new RoomManager();
  const abuse = new AbuseGuard(16);

  const handleHttp = (req: IncomingMessage, res: ServerResponse): void => {
    const reqUrl = (req.url ?? '/').split('?')[0];
    const corsHeaders: Record<string, string> = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    if (reqUrl === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
      res.end(JSON.stringify({ ok: true, rooms: roomManager.listRooms().length }));
      return;
    }

    if (reqUrl === '/api/rooms') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders });
      res.end(JSON.stringify({ rooms: roomManager.listRooms() }));
      return;
    }

    // Serve built Vite SPA static assets in production / Cloud Run.
    const isAsset = reqUrl.startsWith('/assets/') || extname(reqUrl) !== '';
    if (existsSync(staticDir)) {
      const safeRel = reqUrl === '/' ? 'index.html' : reqUrl.replace(/^\/+/, '').replace(/\.\./g, '');
      const candidate = join(staticDir, safeRel);
      const filePath = existsSync(candidate) && statSync(candidate).isFile()
        ? candidate
        : isAsset ? null : join(staticDir, 'index.html');
      if (filePath && existsSync(filePath)) {
        const ext = extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
        createReadStream(filePath).pipe(res);
        return;
      }
    }

    if (isAsset) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('BRICKSHOT WebSocket Multiplayer Server online.\n');
  };

  const httpServer = createServer(handleHttp);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  const socketRooms = new Map<WebSocket, MultiplayerRoom>();

  wss.on('connection', (rawWs: WebSocket, req: IncomingMessage) => {
    const ws = rawWs as AliveSocket;
    const ip = resolveClientIp(req, true);
    const socketId = randomUUID();

    if (!abuse.tryRegisterConnection(ip)) {
      sendPacket(ws, { type: 's:error', message: 'Demasiadas conexiones desde tu IP.' });
      ws.close(1008, 'rate_limited');
      return;
    }

    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    // Send live rooms immediately on connect.
    sendPacket(ws, { type: 's:rooms', rooms: roomManager.listRooms() });

    const leaveRoom = (): void => {
      const current = socketRooms.get(ws);
      if (current) {
        current.removeSocket(ws);
        socketRooms.delete(ws);
      }
    };

    ws.on('message', (data) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.toString('utf8'));
      } catch {
        sendPacket(ws, { type: 's:error', message: 'JSON inválido.' });
        return;
      }

      if (!isPlainPayload(parsed) || typeof parsed.type !== 'string') {
        sendPacket(ws, { type: 's:error', message: 'Paquete inválido.' });
        return;
      }

      switch (parsed.type) {
        case 'c:ping': {
          const clientTime = Number.isFinite(parsed.clientTime) ? Number(parsed.clientTime) : Date.now();
          sendPacket(ws, { type: 's:pong', clientTime, serverTime: Date.now() });
          break;
        }
        case 'c:list_rooms': {
          if (!abuse.roomLists.consume(socketId)) return;
          sendPacket(ws, { type: 's:rooms', rooms: roomManager.listRooms() });
          break;
        }
        case 'c:create_room': {
          if (!abuse.roomCreates.consume(ip)) {
            sendPacket(ws, { type: 's:error', message: 'Espera un momento antes de crear otra sala.' });
            return;
          }
          leaveRoom();
          const mode = isValidMode(parsed.mode) ? parsed.mode : 'tdm';
          const matchRule = isValidMatchRule(parsed.matchRule) ? parsed.matchRule : 'kills';
          const mapId = isValidMapId(parsed.mapId) ? parsed.mapId : 'neonBlocks';
          const difficulty = isValidDifficulty(parsed.difficulty) ? parsed.difficulty : 'normal';
          const fillBots = typeof parsed.fillBots === 'boolean' ? parsed.fillBots : true;
          const roomCode = typeof parsed.roomCode === 'string' ? parsed.roomCode : undefined;
          const room = roomManager.createRoom({ mode, matchRule, mapId, difficulty, fillBots, roomCode });
          if (!room) {
            sendPacket(ws, { type: 's:error', message: 'Límite de salas alcanzado.' });
            return;
          }
          const team = isValidTeam(parsed.team) ? parsed.team : undefined;
          const loadout = sanitizeLoadoutPair(parsed.loadout);
          const player = room.addHuman(ws, String(parsed.name ?? ''), team, loadout);
          if (player) socketRooms.set(ws, room);
          break;
        }
        case 'c:join_room': {
          if (!abuse.roomJoins.consume(socketId)) return;
          const code = normalizeRoomCode(parsed.roomCode);
          const room = roomManager.getRoom(code);
          if (!room) {
            sendPacket(ws, { type: 's:error', message: `Sala "${code}" no encontrada.` });
            return;
          }
          leaveRoom();
          const team = isValidTeam(parsed.team) ? parsed.team : undefined;
          const loadout = sanitizeLoadoutPair(parsed.loadout);
          const player = room.addHuman(ws, String(parsed.name ?? ''), team, loadout);
          if (player) socketRooms.set(ws, room);
          break;
        }
        case 'c:input': {
          if (!abuse.inputPackets.consume(socketId)) return;
          const room = socketRooms.get(ws);
          if (!room) return;
          if (Array.isArray(parsed.cmds)) {
            const limit = Math.min(8, parsed.cmds.length);
            for (let i = 0; i < limit; i++) {
              const item = parsed.cmds[i];
              if (!isPlainPayload(item) || !isValidWeaponId(item.weaponId)) continue;
              room.enqueueInput(ws, {
                seq: Number(item.seq) || 0,
                dt: Number(item.dt) || 1 / 60,
                forward: Number(item.forward) || 0,
                right: Number(item.right) || 0,
                jump: Boolean(item.jump),
                sprint: Boolean(item.sprint),
                crouch: Boolean(item.crouch),
                ads: Boolean(item.ads),
                yaw: Number(item.yaw) || 0,
                pitch: Number(item.pitch) || 0,
                weaponId: item.weaponId,
              });
            }
          } else if (isValidWeaponId(parsed.weaponId)) {
            room.enqueueInput(ws, {
              seq: Number(parsed.seq) || 0,
              dt: Number(parsed.dt) || 1 / 30,
              forward: Number(parsed.forward) || 0,
              right: Number(parsed.right) || 0,
              jump: Boolean(parsed.jump),
              sprint: Boolean(parsed.sprint),
              crouch: Boolean(parsed.crouch),
              ads: Boolean(parsed.ads),
              yaw: Number(parsed.yaw) || 0,
              pitch: Number(parsed.pitch) || 0,
              weaponId: parsed.weaponId,
            });
          }
          break;
        }
        case 'c:reload': {
          const room = socketRooms.get(ws);
          if (!room || !isValidWeaponId(parsed.weaponId)) return;
          room.handleReload(ws, parsed.weaponId);
          break;
        }
        case 'c:fire': {
          if (!abuse.firePackets.consume(socketId)) return;
          const room = socketRooms.get(ws);
          if (!room || !isValidWeaponId(parsed.weaponId)) return;
          room.handleFire(ws, {
            fireSeq: Number(parsed.fireSeq) || 0,
            weaponId: parsed.weaponId,
            yaw: Number(parsed.yaw) || 0,
            pitch: Number(parsed.pitch) || 0,
            ads: Boolean(parsed.ads),
            shotServerTime: Number(parsed.shotServerTime) || Date.now(),
          });
          break;
        }
        case 'c:melee': {
          if (!abuse.firePackets.consume(socketId)) return;
          const room = socketRooms.get(ws);
          if (!room || !isValidWeaponId(parsed.weaponId)) return;
          room.handleMelee(ws, {
            fireSeq: Number(parsed.fireSeq) || 0,
            weaponId: parsed.weaponId,
            yaw: Number(parsed.yaw) || 0,
            pitch: Number(parsed.pitch) || 0,
            shotServerTime: Number(parsed.shotServerTime) || Date.now(),
          });
          break;
        }
        case 'c:select_team': {
          const room = socketRooms.get(ws);
          if (!room || !isValidTeam(parsed.team)) return;
          room.handleTeamSelect(ws, parsed.team);
          break;
        }
        default:
          break;
      }
    });

    ws.on('close', () => {
      leaveRoom();
      abuse.releaseConnection(ip, socketId);
    });
  });

  // Authoritative 30 Hz simulation + 20 Hz snapshot broadcast + 25s Cloud Run keepalive heartbeat.
  let lastTick = Date.now();
  const simTimer = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - lastTick) / 1000));
    lastTick = now;
    roomManager.tickAll(dt);
  }, 1000 / NET_CONFIG.SERVER_TICK_HZ);

  const snapTimer = setInterval(() => {
    roomManager.broadcastSnapshots();
  }, 1000 / NET_CONFIG.SNAPSHOT_HZ);

  const heartbeatTimer = setInterval(() => {
    for (const raw of wss.clients) {
      const ws = raw as AliveSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 25_000);

  return {
    httpServer,
    wss,
    roomManager,
    start: (port: number, host = '0.0.0.0') =>
      new Promise<number>((res, rej) => {
        httpServer.once('error', rej);
        httpServer.listen(port, host, () => {
          const addr = httpServer.address();
          const actualPort = typeof addr === 'object' && addr ? addr.port : port;
          res(actualPort);
        });
      }),
    close: () =>
      new Promise<void>((res) => {
        clearInterval(simTimer);
        clearInterval(snapTimer);
        clearInterval(heartbeatTimer);
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => {
          httpServer.close(() => res());
        });
      }),
  };
}

// Execute server when invoked directly via `node dist-server/server/index.js` or `tsx server/index.ts`.
const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const port = Number(process.env.PORT) || 8080;
  const server = createGameServer();
  server.start(port).then((p) => {
    console.log(`[BRICKSHOT] Servidor HTTP + WebSocket activo en http://0.0.0.0:${p} (ws://${p}/ws)`);
  });
}
