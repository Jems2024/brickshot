import { describe, expect, it, vi } from 'vitest';
import type WebSocket from 'ws';
import { MultiplayerRoom } from '../../server/MultiplayerRoom.ts';
import { GameEngine } from '../game/GameEngine.ts';
import { getFfaWinnerId } from '../shared/Protocol.ts';
import { buildSummaryLeaderboard } from '../ui/MenuController.ts';

function setup(mode: 'ffa' | 'tdm', rule: 'kills' | 'time') {
  const room = new MultiplayerRoom('ABC123', mode, 'normal', false, rule);
  const packets: string[] = [];
  const socket = () => ({ readyState: 1, send: (msg: string) => packets.push(msg) }) as unknown as WebSocket;
  const a = room.addHuman(socket(), 'Ana', 'red')!;
  const b = room.addHuman(socket(), 'Bea', 'red')!;
  const c = room.addHuman(socket(), 'Carla', 'blue')!;
  c.spawnInvuln = 0;
  return { room, a, b, c, packets };
}

describe('Individual and team results', () => {
  it('only ends FFA when an individual reaches the target', () => {
    const { room, a, b, c } = setup('ffa', 'kills');
    a.kills = room.scoreLimit - 2;
    b.kills = 1;
    room.redScore = a.kills + b.kills;
    room['applyDamage'](a, c, 200, false, 'boltAwp');
    expect(room.matchEnded).toBe(false);
    b.spawnInvuln = 0;
    room['applyDamage'](a, b, 200, false, 'boltAwp');
    expect(room.matchEnded).toBe(true);
    expect(room.winnerId).toBe(a.id);
    expect(room.winnerTeam).toBeNull();
    room.tick(9);
    expect(room.winnerId).toBeNull();
  });

  it('retains the combined target for TDM', () => {
    const { room, a, c } = setup('tdm', 'kills');
    room.redScore = room.scoreLimit - 1;
    room['applyDamage'](a, c, 200, false, 'boltAwp');
    expect(room.winnerTeam).toBe('red');
  });

  it.each([12, 9])('broadcasts the timed result with %i kills for the blue player', kills => {
    const { room, a, b, c, packets } = setup('ffa', 'time');
    a.kills = 9;
    b.kills = 7;
    c.kills = kills;
    room.redScore = 16;
    room.blueScore = kills;
    room.timeRemainingSec = 0.001;
    room.tick(0.02);
    room.broadcastSnapshot();
    expect(JSON.parse(packets.at(-1)!)).toMatchObject({
      matchEnded: true, winnerId: kills === 12 ? c.id : null, winnerTeam: kills === 12 ? null : 'draw',
    });
  });

  it('ranks solo players by kills even when someone else collected more cubes', () => {
    const row = { team: 'red' as const, deaths: 0, pingMs: 0, isBot: false, isLocal: true };
    const rows = [
      { ...row, name: 'A', id: 'a', kills: 9, cubes: 100 },
      { ...row, name: 'B', id: 'b', kills: 10, cubes: 0, isLocal: false },
    ];
    expect(getFfaWinnerId(rows)).toBe('b');
    expect(buildSummaryLeaderboard(rows, 6, true)[0].id).toBe('b');
    rows[0].kills++;
    expect(getFfaWinnerId(rows)).toBeNull();
  });
});

describe('Online pause', () => {
  function pausedClient() {
    const engine = Object.assign(Object.create(GameEngine.prototype), {
      phase: 'paused', isOnline: true, localNetId: 'player', isTransitioning: false,
      net: {}, remotes: { pushSnapshot: vi.fn() },
      finishMatch: vi.fn(), leaveToMenu: vi.fn(),
      menu: { setBackendStatus: vi.fn(), setLobbyError: vi.fn(), showStartMenu: vi.fn() },
    });
    engine.bindNetworkEvents();
    return engine;
  }

  it.each([false, true])('shows an individual victory despite a lower team total (online %s)', online => {
    const engine = Object.assign(pausedClient(), {
      isOnline: online, config: { mode: 'ffa', playerTeam: 'blue' },
      input: { setAllowPointerLock: vi.fn(), exitPointerLock: vi.fn(), resetState: vi.fn() },
      shake: { reset: vi.fn() }, damageIndicators: [],
      audio: { updateLowHealth: vi.fn(), setMusicPaused: vi.fn(), setMusicState: vi.fn() },
      hud: { setVisible: vi.fn() }, weapons: { viewModelRoot: {} },
      arenaBuilder: { setBackdropOnly: vi.fn() }, debris: { group: {} }, vfx: { root: {} },
      entities: { player: { kills: 12 }, redScore: 16, blueScore: 12 },
      netRedScore: 16, netBlueScore: 12, bus: { emit: vi.fn() }, menu: { showMatchSummary: vi.fn() },
      buildCurrentScoreboard: () => [
        { id: 'player', isLocal: true, kills: 12 }, { id: 'a', kills: 9 }, { id: 'b', kills: 7 },
      ],
    });
    GameEngine.prototype['finishMatch'].call(engine, undefined, online ? 'player' : undefined);
    expect(engine.menu.showMatchSummary).toHaveBeenCalledWith(expect.objectContaining({
      won: true, winnerText: '¡VICTORIA!', winnerTeam: null,
    }));
  });

  it('accepts a final snapshot during pause', () => {
    const engine = pausedClient();
    engine.net.onPacket({ type: 's:snapshot', players: [], matchEnded: true, winnerTeam: 'blue' });
    expect(engine.finishMatch).toHaveBeenCalledWith('blue', undefined);
  });

  it('returns to the menu on disconnect during pause', () => {
    const engine = pausedClient();
    engine.net.onStatusChange(false);
    expect(engine.leaveToMenu).toHaveBeenCalledOnce();
    expect(engine.menu.setLobbyError).toHaveBeenCalledWith(expect.stringContaining('conexión'));
  });
});
