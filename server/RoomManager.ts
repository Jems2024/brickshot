import type { Difficulty, GameMode, MapId, MatchRule } from '../src/core/Types.ts';
import {
  generateRoomCode,
  NET_CONFIG,
  normalizeRoomCode,
  type RoomSummary,
} from '../src/shared/Protocol.ts';
import { MultiplayerRoom } from './MultiplayerRoom.ts';

export class RoomManager {
  private rooms = new Map<string, MultiplayerRoom>();

  createRoom(opts: {
    mode: GameMode;
    matchRule?: MatchRule;
    mapId?: MapId;
    difficulty: Difficulty;
    fillBots: boolean;
    roomCode?: string;
  }): MultiplayerRoom | null {
    if (this.rooms.size >= NET_CONFIG.MAX_ROOMS) return null;

    let code = normalizeRoomCode(opts.roomCode ?? '');
    if (code.length < 4 || this.rooms.has(code)) {
      code = generateRoomCode();
      let tries = 0;
      while (this.rooms.has(code) && tries < 10) {
        code = generateRoomCode();
        tries++;
      }
    }
    const room = new MultiplayerRoom(
      code,
      opts.mode,
      opts.difficulty,
      opts.fillBots,
      opts.matchRule ?? 'kills',
      opts.mapId ?? 'neonBlocks',
    );
    this.rooms.set(code, room);
    return room;
  }

  getRoom(code: string): MultiplayerRoom | null {
    return this.rooms.get(normalizeRoomCode(code)) ?? null;
  }

  listRooms(): RoomSummary[] {
    const out: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      out.push(room.toSummary());
    }
    return out;
  }

  tickAll(dt: number): void {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (room.getHumanCount() === 0 && room.lastHumanLeftAt !== null) {
        if (now - room.lastHumanLeftAt > NET_CONFIG.EMPTY_ROOM_GRACE_MS) {
          this.rooms.delete(code);
          continue;
        }
      }
      room.tick(dt);
    }
  }

  broadcastSnapshots(): void {
    for (const room of this.rooms.values()) {
      if (room.getHumanCount() > 0) {
        room.broadcastSnapshot();
      }
    }
  }
}
