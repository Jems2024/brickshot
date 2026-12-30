import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkClient, normalizeServerBaseUrl } from '../net/NetworkClient.ts';

class Socket extends EventTarget {
  static OPEN = 1;
  static CONNECTING = 0;
  static all: Socket[] = [];
  readyState = 0;
  sent: string[] = [];
  constructor(readonly url: string) {
    super();
    Socket.all.push(this);
  }
  open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
  close() { this.readyState = 3; this.dispatchEvent(new Event('close')); }
  send(data: string) { this.sent.push(JSON.parse(data).type); }
}

const join = { type: 'c:join_room', name: 'Ana', roomCode: 'ABC123' } as const;

describe('Lobby connection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Socket.all = [];
    vi.stubGlobal('WebSocket', Socket);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({}));
    vi.stubGlobal('window', {
      location: new URL('http://localhost:5173'), setTimeout, clearTimeout, setInterval, clearInterval,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits for the same open socket when refreshing and joining concurrently', async () => {
    const client = new NetworkClient();
    const refresh = client.connect().then(() => client.send({ type: 'c:list_rooms' }));
    const enter = client.connect().then(() => client.send(join));
    await Promise.resolve();
    expect(Socket.all).toHaveLength(1);
    Socket.all[0].open();
    await Promise.all([refresh, enter]);
    expect(Socket.all[0].sent).toEqual(['c:ping', 'c:list_rooms', 'c:join_room']);
    client.disconnect();
  });

  it('cancels the room deadline on a valid welcome', async () => {
    const client = new NetworkClient();
    const ready = client.connect();
    Socket.all[0].open();
    await ready;
    client.send(join);
    Socket.all[0].dispatchEvent(new MessageEvent('message', { data: '{"type":"s:welcome"}' }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(client.connected).toBe(true);
    client.disconnect();
  });

  it('reports a lost connection while waiting for welcome', async () => {
    const client = new NetworkClient();
    client.onPacket = vi.fn();
    const ready = client.connect();
    Socket.all[0].open();
    await ready;
    client.send(join);
    Socket.all[0].close();
    await vi.advanceTimersByTimeAsync(16_000);
    expect(client.onPacket).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 's:error' }));
  });

  it('abandons a stalled room and ignores its late welcome', async () => {
    const client = new NetworkClient();
    client.onPacket = vi.fn();
    const ready = client.connect();
    Socket.all[0].open();
    await ready;
    client.send({ type: 'c:create_room', name: 'Ana', mode: 'ffa', difficulty: 'easy', fillBots: true });
    await vi.advanceTimersByTimeAsync(16_000);
    Socket.all[0].dispatchEvent(new MessageEvent('message', { data: '{"type":"s:welcome"}' }));
    expect(client.connected).toBe(false);
    expect(client.onPacket).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 's:error' }));
  });

  it('does not retry the old URL after switching during backoff', async () => {
    expect(normalizeServerBaseUrl('ws://localhost:8080/ws')).toBe('http://localhost:8080');
    const client = new NetworkClient();
    client.setCustomServerUrl('wss://old.example/ws');
    const cancelled = expect(client.connect()).rejects.toThrow('cancelada');
    Socket.all[0].close();
    await vi.advanceTimersByTimeAsync(100);
    client.setCustomServerUrl('wss://new.example/ws');
    const ready = client.connect();
    Socket.all[1].open();
    await ready;
    await vi.advanceTimersByTimeAsync(4000);
    await cancelled;
    expect(Socket.all.map(s => s.url)).toEqual(['wss://old.example/ws', 'wss://new.example/ws']);
    client.disconnect();
  });
});
