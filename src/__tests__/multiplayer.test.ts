import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createGameServer, type GameServerInstance } from '../../server/index.ts';
import { getMatchRuleLimits, type ServerPacket } from '../shared/Protocol.ts';

function connectClient(port: number): Promise<{
  ws: WebSocket;
  packets: ServerPacket[];
  waitFor: (pred: (p: ServerPacket) => boolean, timeoutMs?: number) => Promise<ServerPacket>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const packets: ServerPacket[] = [];
    const waiters: { pred: (p: ServerPacket) => boolean; fn: (p: ServerPacket) => void; timer: NodeJS.Timeout }[] = [];

    ws.on('message', (data) => {
      const p = JSON.parse(data.toString('utf8')) as ServerPacket;
      packets.push(p);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].pred(p)) {
          const w = waiters.splice(i, 1)[0];
          clearTimeout(w.timer);
          w.fn(p);
        }
      }
    });

    ws.once('open', () => {
      resolve({
        ws,
        packets,
        waitFor: (pred, timeoutMs = 4000) => {
          const existing = packets.find(pred);
          if (existing) return Promise.resolve(existing);
          return new Promise<ServerPacket>((res, rej) => {
            const timer = setTimeout(() => rej(new Error('Timed out waiting for packet')), timeoutMs);
            waiters.push({ pred, fn: res, timer });
          });
        },
      });
    });

    ws.once('error', reject);
  });
}

it('returns 404 for missing game assets and preserves SPA navigation', async () => {
  const app = createGameServer({ staticDir: process.cwd() });
  const port = await app.start(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  try {
    for (const path of ['/assets/missing.glb?rev=1', '/assets/missing', '/missing.mp3']) {
      const response = await fetch(base + path);
      expect(response.status).toBe(404);
      expect(await response.text()).not.toContain('<html');
    }
    const nav = await fetch(base + '/lobby?room=ABC123');
    expect(nav.status).toBe(200);
    expect(nav.headers.get('content-type')).toContain('text/html');
    expect(await nav.text()).toContain('<html');
  } finally {
    await app.close();
  }
});

describe('Phase 2 Authoritative WebSocket Server (E2E)', () => {
  let server: GameServerInstance;
  let port = 0;

  beforeAll(async () => {
    server = createGameServer();
    port = await server.start(0, '127.0.0.1');
  });

  afterAll(async () => {
    await server.close();
  });

  it('serves /healthz, enforces 2-weapon loadout, accepts a second player, reconciles input and fires lag-compensated shots', async () => {
    const healthRes = await fetch(`http://127.0.0.1:${port}/healthz`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('access-control-allow-origin')).toBe('*');
    const healthJson = await healthRes.json() as { ok: boolean };
    expect(healthJson.ok).toBe(true);

    const preflightRes = await fetch(`http://127.0.0.1:${port}/api/rooms`, { method: 'OPTIONS' });
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers.get('access-control-allow-origin')).toBe('*');

    const a = await connectClient(port);
    a.ws.send(JSON.stringify({
      type: 'c:create_room',
      name: 'Alpha',
      team: 'red',
      mode: 'tdm',
      difficulty: 'normal',
      fillBots: true,
      loadout: ['brick8Rail', 'snap9'],
    }));

    const welcomeA = await a.waitFor((p) => p.type === 's:welcome');
    expect(welcomeA.type).toBe('s:welcome');
    if (welcomeA.type !== 's:welcome') return;
    expect(welcomeA.roomCode).toHaveLength(6);
    expect(welcomeA.loadout).toEqual(['brick8Rail', 'snap9']);

    const snapA = await a.waitFor((p) => p.type === 's:snapshot');
    expect(snapA.type).toBe('s:snapshot');
    if (snapA.type !== 's:snapshot') return;
    expect(snapA.players.length).toBe(8);

    const b = await connectClient(port);
    b.ws.send(JSON.stringify({
      type: 'c:join_room',
      roomCode: welcomeA.roomCode,
      name: 'Bravo',
      team: 'blue',
      loadout: ['boltAwp', 'eagle50'],
    }));
    const welcomeB = await b.waitFor((p) => p.type === 's:welcome');
    expect(welcomeB.type).toBe('s:welcome');
    if (welcomeB.type !== 's:welcome') return;
    expect(welcomeB.roomCode).toBe(welcomeA.roomCode);
    expect(welcomeB.loadout).toEqual(['boltAwp', 'eagle50']);

    const roomsRes = await fetch(`http://127.0.0.1:${port}/api/rooms`);
    const roomsJson = await roomsRes.json() as { rooms: { roomCode: string; humans: number; bots: number }[] };
    const found = roomsJson.rooms.find((r) => r.roomCode === welcomeA.roomCode);
    expect(found).toBeDefined();
    expect(found?.humans).toBe(2);
    expect(found?.bots).toBe(6);

    const alphaBefore = snapA.players.find((pl) => pl.id === welcomeA.playerId)!;
    a.ws.send(JSON.stringify({
      type: 'c:input',
      cmds: [1, 2, 3, 4].map((seq) => ({
        seq,
        dt: 1 / 60,
        forward: 1,
        right: 0,
        jump: false,
        sprint: true,
        crouch: false,
        ads: false,
        yaw: 0,
        pitch: 0,
        weaponId: 'snap9',
      })),
    }));

    const afterMove = await a.waitFor(
      (p) => p.type === 's:snapshot' && p.players.some((pl) => pl.id === welcomeA.playerId && pl.lastInputSeq >= 4),
    );
    expect(afterMove.type).toBe('s:snapshot');
    if (afterMove.type === 's:snapshot') {
      const alphaAfter = afterMove.players.find((pl) => pl.id === welcomeA.playerId)!;
      const moved = Math.hypot(alphaAfter.pos.x - alphaBefore.pos.x, alphaAfter.pos.z - alphaBefore.pos.z);
      expect(moved).toBeGreaterThan(0.05);
    }

    // Attempt to fire an UNEQUIPPED 3rd weapon ('ak47') -> server MUST reject silently.
    a.ws.send(JSON.stringify({
      type: 'c:fire',
      fireSeq: 1,
      weaponId: 'ak47',
      yaw: 0,
      pitch: 0,
      ads: true,
      shotServerTime: Date.now(),
    }));
    await new Promise((r) => setTimeout(r, 90));
    expect(a.packets.filter((p) => p.type === 's:hit' && p.shooterId === welcomeA.playerId).length).toBe(0);

    // Fire equipped secondary ('snap9') -> server broadcasts s:hit.
    a.ws.send(JSON.stringify({
      type: 'c:fire',
      fireSeq: 2,
      weaponId: 'snap9',
      yaw: 0,
      pitch: 0,
      ads: true,
      shotServerTime: Date.now() - 40,
    }));
    const hitEvent = await a.waitFor((p) => p.type === 's:hit' && p.shooterId === welcomeA.playerId);
    expect(hitEvent.type).toBe('s:hit');

    // Authoritative reload blocks firing until reload completes.
    a.ws.send(JSON.stringify({ type: 'c:reload', weaponId: 'snap9' }));
    await new Promise((r) => setTimeout(r, 80));
    a.ws.send(JSON.stringify({
      type: 'c:fire',
      fireSeq: 3,
      weaponId: 'snap9',
      yaw: 0,
      pitch: 0,
      ads: true,
      shotServerTime: Date.now(),
    }));
    await new Promise((r) => setTimeout(r, 120));
    const hitsFromAlpha = a.packets.filter((p) => p.type === 's:hit' && p.shooterId === welcomeA.playerId);
    expect(hitsFromAlpha.length).toBe(1);

    // c:melee is accepted cleanly by the authoritative server (cancels reload without errors).
    a.ws.send(JSON.stringify({
      type: 'c:melee',
      fireSeq: 4,
      weaponId: 'snap9',
      yaw: 0,
      pitch: 0,
      shotServerTime: Date.now(),
    }));
    await new Promise((r) => setTimeout(r, 80));
    expect(a.packets.filter((p) => p.type === 's:error').length).toBe(0);

    a.ws.close();
    b.ws.close();
  });

  it('keeps the toy room map and spawn layout when a second player joins', async () => {
    const host = await connectClient(port);
    const guest = await connectClient(port);
    try {
      host.ws.send(JSON.stringify({
        type: 'c:create_room', name: 'Red', mode: 'tdm', team: 'red',
        difficulty: 'normal', fillBots: false, matchRule: 'kills', mapId: 'brickHouse',
      }));
      const welcome = await host.waitFor(p => p.type === 's:welcome');
      if (welcome.type !== 's:welcome') throw new Error('Missing room welcome');
      expect(welcome.mapId).toBe('brickHouse');
      expect(welcome.spawn.z).toBe(20);
      guest.ws.send(JSON.stringify({
        type: 'c:join_room', roomCode: welcome.roomCode, name: 'Blue', team: 'blue',
      }));
      const joined = await guest.waitFor(p => p.type === 's:welcome');
      expect(joined).toMatchObject({
        mapId: 'brickHouse', roomCode: welcome.roomCode, spawn: { z: -20 },
      });
      const summary = server.roomManager.listRooms().find(r => r.roomCode === welcome.roomCode);
      expect(summary).toMatchObject({ mapId: 'brickHouse', humans: 2 });
    } finally {
      host.ws.close();
      guest.ws.close();
    }
  });

  it('supports both match rules: 100 kills and 5-minute timed countdown', async () => {
    expect(getMatchRuleLimits('kills')).toEqual({ scoreLimit: 100, timeLimitSec: 0 });
    expect(getMatchRuleLimits('time')).toEqual({ scoreLimit: 0, timeLimitSec: 300 });

    const c = await connectClient(port);
    c.ws.send(JSON.stringify({
      type: 'c:create_room',
      name: 'TimerTest',
      team: 'blue',
      mode: 'tdm',
      matchRule: 'time',
      mapId: 'cargoShip',
      difficulty: 'normal',
      fillBots: false,
      loadout: ['brick8Rail', 'snap9'],
    }));
    const welcome = await c.waitFor((p) => p.type === 's:welcome');
    expect(welcome.type).toBe('s:welcome');
    if (welcome.type === 's:welcome') {
      expect(welcome.matchRule).toBe('time');
      expect(welcome.mapId).toBe('cargoShip');
    }
    const snap = await c.waitFor((p) => p.type === 's:snapshot');
    expect(snap.type).toBe('s:snapshot');
    if (snap.type === 's:snapshot') {
      expect(snap.timeRemainingSec).toBeGreaterThan(290);
      expect(snap.timeRemainingSec).toBeLessThanOrEqual(300);
    }
    c.ws.close();
  });
});
