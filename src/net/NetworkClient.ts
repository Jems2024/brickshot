import type { ClientPacket, ServerPacket } from '../shared/Protocol.ts';

const SERVER_URL_STORAGE_KEY = 'brickshot_server_url';

export function normalizeServerBaseUrl(raw: string): string {
  let clean = raw.trim();
  if (!clean) return '';
  clean = clean.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
  clean = clean.replace(/\/+$/, '').replace(/\/ws$/i, '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(clean);
    clean = `${isLocal ? 'http://' : 'https://'}${clean}`;
  }
  return clean;
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private connecting: Promise<void> | null = null;
  private generation = 0;
  private roomTimer: number | null = null;
  private pingTimer: number | null = null;
  private keepAliveTimer: number | null = null;
  private customServerUrl = '';
  private serverTimeOffsetMs = 0;
  private hasServerTime = false;
  pingMs: number | null = null;
  connected = false;

  onPacket: ((packet: ServerPacket) => void) | null = null;
  onStatusChange: ((connected: boolean) => void) | null = null;

  constructor() {
    if (typeof window === 'undefined') return;
    const fromQuery = new URLSearchParams(window.location.search).get('server');
    if (fromQuery) {
      const normalized = normalizeServerBaseUrl(fromQuery);
      if (normalized) {
        this.customServerUrl = normalized;
        try {
          window.localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
        } catch {
          // ignore storage quota errors
        }
        return;
      }
    }

    try {
      const saved = window.localStorage.getItem(SERVER_URL_STORAGE_KEY);
      if (saved) {
        this.customServerUrl = normalizeServerBaseUrl(saved);
        return;
      }
    } catch {
      // ignore storage errors
    }

    const fromEnv = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SERVER_URL;
    if (fromEnv) {
      this.customServerUrl = normalizeServerBaseUrl(fromEnv);
    }
  }

  getCustomServerUrl(): string {
    return this.customServerUrl;
  }

  setCustomServerUrl(raw: string): void {
    const normalized = normalizeServerBaseUrl(raw);
    if (normalized === this.customServerUrl) return;
    if (this.connecting || this.connected || this.ws) {
      this.disconnect();
    }
    this.customServerUrl = normalized;
    if (typeof window === 'undefined') return;
    try {
      if (normalized) {
        window.localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }

  getHttpBaseUrl(): string {
    return this.customServerUrl || window.location.origin;
  }

  isStaticHostWithoutServer(): boolean {
    return (
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.vercel.app') &&
      !this.customServerUrl
    );
  }

  private getWsUrl(): string {
    const base = this.getHttpBaseUrl();
    return `${base.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://')}/ws`;
  }

  private openSocketOnce(url: string): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      let settled = false;
      const timeout = window.setTimeout(() => onError(), 12_000);

      const onOpen = (): void => {
        if (settled || this.ws !== ws) return;
        window.clearTimeout(timeout);
        settled = true;
        this.connected = true;
        this.onStatusChange?.(true);
        this.startPingLoop();
        resolve(ws);
      };

      const onError = (): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (this.ws === ws) this.ws = null;
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error('No se pudo conectar al servidor WebSocket.'));
      };

      ws.addEventListener('open', onOpen, { once: true });
      ws.addEventListener('error', onError, { once: true });

      ws.addEventListener('message', (ev) => {
        if (this.ws !== ws) return;
        let packet: ServerPacket;
        try {
          packet = JSON.parse(String(ev.data)) as ServerPacket;
        } catch {
          return;
        }

        if (packet.type === 's:welcome' || packet.type === 's:error') this.clearRoomTimer();
        if (packet.type === 's:welcome' || packet.type === 's:snapshot') {
          this.noteServerTime(packet.serverTime);
        } else if (packet.type === 's:pong') {
          const rtt = Date.now() - packet.clientTime;
          this.pingMs = this.pingMs === null ? rtt : this.pingMs * 0.75 + rtt * 0.25;
          this.noteServerTime(packet.serverTime);
        }
        this.onPacket?.(packet);
      });

      ws.addEventListener('close', () => {
        window.clearTimeout(timeout);
        if (!settled) {
          settled = true;
          if (this.ws === ws) this.ws = null;
          reject(new Error('Conexión WebSocket cerrada antes de completarse.'));
          return;
        }
        if (this.ws !== ws) return;
        this.ws = null;
        this.connected = false;
        this.stopPingLoop();
        if (this.roomTimer !== null) {
          this.clearRoomTimer();
          this.onPacket?.({ type: 's:error', message: 'Se perdió la conexión al entrar en la sala.' });
        }
        this.onStatusChange?.(false);
      });
    });
  }

  async connect(onStatusHint?: (msg: string) => void): Promise<void> {
    // Listing rooms and entering one can overlap, including during a cold-start retry.
    const generation = this.generation;
    if (!this.connecting && this.ws?.readyState === WebSocket.OPEN) return;
    this.connecting ??= this.connectWithRetry(generation, onStatusHint).finally(() => {
      if (generation === this.generation) this.connecting = null;
    });
    await this.connecting;
    if (generation !== this.generation) throw new Error('Conexión cancelada.');
  }

  private async connectWithRetry(generation: number, onStatusHint?: (msg: string) => void): Promise<void> {
    if (this.isStaticHostWithoutServer()) {
      throw new Error(
        'Pega la URL de tu servidor Render en "Servidor WS" (ej. https://brickshot.onrender.com) o abre tu link de Render directamente.',
      );
    }

    const url = this.getWsUrl();
    const isRemoteRender =
      Boolean(this.customServerUrl) ||
      (typeof window !== 'undefined' && window.location.hostname.endsWith('.onrender.com'));

    if (!isRemoteRender) {
      await this.openSocketOnce(url);
      return;
    }

    // Wake up Render free web service immediately via HTTP /healthz.
    fetch(`${this.getHttpBaseUrl()}/healthz`, { cache: 'no-store' }).catch(() => {});

    let hintFired = false;
    const hintTimer = window.setTimeout(() => {
      if (generation !== this.generation) return;
      hintFired = true;
      onStatusHint?.('Despertando servidor gratuito (~25-40s en primer arranque)...');
    }, 2500);

    try {
      const maxAttempts = 6;
      let lastErr: unknown = null;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (generation !== this.generation) throw new Error('Conexión cancelada.');
        try {
          await this.openSocketOnce(url);
          if (hintFired) onStatusHint?.('');
          return;
        } catch (err) {
          if (generation !== this.generation) throw new Error('Conexión cancelada.');
          lastErr = err;
          if (attempt < maxAttempts) {
            await new Promise((r) => window.setTimeout(r, 3500));
          }
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error('No se pudo conectar al servidor WebSocket.');
    } finally {
      window.clearTimeout(hintTimer);
    }
  }

  private clearRoomTimer(): void {
    if (this.roomTimer !== null) window.clearTimeout(this.roomTimer);
    this.roomTimer = null;
  }

  send(packet: ClientPacket): void {
    const entering = packet.type === 'c:create_room' || packet.type === 'c:join_room';
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (entering || packet.type === 'c:list_rooms') throw new Error('El servidor no está conectado.');
      return;
    }
    this.ws.send(JSON.stringify(packet));
    if (entering) {
      this.clearRoomTimer();
      this.roomTimer = window.setTimeout(() => {
        // Ignore a late welcome after returning to the lobby.
        this.disconnect();
        this.onStatusChange?.(false);
        this.onPacket?.({ type: 's:error', message: 'La sala no respondió. Vuelve a intentarlo.' });
      }, 15_000);
    }
  }

  getEstimatedServerTime(): number {
    return Date.now() + this.serverTimeOffsetMs;
  }

  private noteServerTime(serverTime: number): void {
    if (!Number.isFinite(serverTime)) return;
    const offset = serverTime - Date.now();
    if (!this.hasServerTime) {
      this.serverTimeOffsetMs = offset;
      this.hasServerTime = true;
      return;
    }
    this.serverTimeOffsetMs = this.serverTimeOffsetMs * 0.9 + offset * 0.1;
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.send({ type: 'c:ping', clientTime: Date.now() });
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'c:ping', clientTime: Date.now() });
    }, 1500);
    // Keep Render free HTTP idle timer alive during active WebSocket matches (every 4 min).
    this.keepAliveTimer = window.setInterval(() => {
      fetch(`${this.getHttpBaseUrl()}/healthz`, { cache: 'no-store' }).catch(() => {});
    }, 240_000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.keepAliveTimer !== null) {
      window.clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
    this.pingMs = null;
  }

  disconnect(): void {
    this.generation++;
    this.connecting = null;
    this.clearRoomTimer();
    this.stopPingLoop();
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.connected = false;
  }
}
