import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { verifySessionToken } from './auth.ts';
import type { PersistentStore } from './store.ts';

interface ClientMeta {
  ws: WebSocket;
  userId: string;
  competitionIds: Set<string>;
}

export class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<ClientMeta>();
  private store: PersistentStore;

  constructor(store: PersistentStore) {
    this.store = store;
  }

  public attach(server: HttpServer) {
    this.wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      try {
        const pathname = new URL(req.url || '/', 'http://localhost').pathname;
        if (pathname !== '/ws') {
          return;
        }
        this.wss?.handleUpgrade(req, socket, head, (ws) => {
          this.wss?.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });
    this.wss.on('connection', (ws) => {
      let meta: ClientMeta | null = null;

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
          if (msg.type === 'auth' && msg.token) {
            const payload = verifySessionToken(msg.token);
            if (!payload) {
              ws.send(JSON.stringify({ type: 'auth:error' }));
              return;
            }
            const state = this.store.getState();
            const session = state.sessions.find(
              (s) => s.id === payload.sid && !s.revoked && Date.now() <= s.expiresAt
            );
            if (!session) {
              ws.send(JSON.stringify({ type: 'auth:error' }));
              return;
            }
            const compIds = new Set(
              state.participants.filter((p) => p.userId === payload.uid).map((p) => p.competitionId)
            );
            meta = { ws, userId: payload.uid, competitionIds: compIds };
            this.clients.add(meta);
            ws.send(JSON.stringify({ type: 'auth:ok', userId: payload.uid }));
            for (const cid of compIds) {
              this.broadcastPresence(cid);
            }
          }
        } catch {
          // ignore malformed messages
        }
      });

      ws.on('close', () => {
        if (meta) {
          this.clients.delete(meta);
          for (const cid of meta.competitionIds) {
            this.broadcastPresence(cid);
          }
        }
      });
    });
  }

  public registerUserCompetition(userId: string, competitionId: string) {
    for (const c of this.clients) {
      if (c.userId === userId) {
        c.competitionIds.add(competitionId);
      }
    }
  }

  public broadcastToCompetition(competitionId: string, event: string, data: unknown = {}) {
    const payload = JSON.stringify({ type: event, competitionId, data, ts: Date.now() });
    for (const c of this.clients) {
      if (c.competitionIds.has(competitionId) && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  }

  public broadcastPresence(competitionId: string) {
    const onlineUserIds = Array.from(
      new Set(
        Array.from(this.clients)
          .filter((c) => c.competitionIds.has(competitionId) && c.ws.readyState === WebSocket.OPEN)
          .map((c) => c.userId)
      )
    );
    this.broadcastToCompetition(competitionId, 'presence:update', { onlineUserIds });
  }
}
