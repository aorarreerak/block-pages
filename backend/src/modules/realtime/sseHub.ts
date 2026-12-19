import crypto from 'crypto';
import { Response } from 'express';

export type PageSseEventName =
  | 'connected'
  | 'page:updated'
  | 'block:created'
  | 'block:updated'
  | 'block:moved'
  | 'block:moved_in'
  | 'block:moved_out'
  | 'block:deleted'
  | 'block:restored'
  | 'access_revoked'
  | 'session_expired';

interface SseClient {
  id: string;
  pageId: string;
  userId: string;
  res: Response;
  heartbeatTimer: NodeJS.Timeout;
  expiryTimer?: NodeJS.Timeout;
  closed: boolean;
}

const HEARTBEAT_INTERVAL_MS = 25_000;
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * In-memory SSE Event Bus suited for single-instance Modular Monolith deployments.
 * Limitation: Events are broadcast within a single Node.js process; horizontal multi-instance
 * deployments would replace this hub with PostgreSQL LISTEN/NOTIFY or Redis Pub/Sub behind
 * the same interface.
 */
class SseHub {
  private readonly clientsByPage = new Map<string, Set<SseClient>>();

  public subscribe(params: {
    pageId: string;
    userId: string;
    res: Response;
    tokenExpMs?: number;
  }): () => void {
    const { pageId, userId, res, tokenExpMs } = params;

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const heartbeatTimer = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': heartbeat\n\n');
      }
    }, HEARTBEAT_INTERVAL_MS);
    heartbeatTimer.unref();

    const client: SseClient = {
      id: crypto.randomUUID(),
      pageId,
      userId,
      res,
      heartbeatTimer,
      closed: false,
    };

    if (tokenExpMs !== undefined) {
      const remainingMs = tokenExpMs - Date.now();
      if (remainingMs <= 0) {
        this.terminateClient(client, 'session_expired', 'TOKEN_EXPIRED');
        return () => {};
      }
      const delay = Math.min(remainingMs, MAX_TIMEOUT_MS);
      client.expiryTimer = setTimeout(() => {
        this.terminateClient(client, 'session_expired', 'TOKEN_EXPIRED');
      }, delay);
      client.expiryTimer.unref();
    }

    let pageSet = this.clientsByPage.get(pageId);
    if (!pageSet) {
      pageSet = new Set();
      this.clientsByPage.set(pageId, pageSet);
    }
    pageSet.add(client);

    // Send reconnect hint and initial connected event
    res.write('retry: 3000\n');
    this.writeEvent(client, 'connected', {
      pageId,
      timestamp: new Date().toISOString(),
    });

    const cleanup = () => this.removeClient(client);
    res.on('close', cleanup);
    res.on('error', cleanup);

    return cleanup;
  }

  public broadcastToPage(
    pageId: string,
    eventName: PageSseEventName,
    payload: Record<string, unknown>
  ): void {
    const pageSet = this.clientsByPage.get(pageId);
    if (!pageSet || pageSet.size === 0) {
      return;
    }

    for (const client of Array.from(pageSet)) {
      this.writeEvent(client, eventName, payload);
    }
  }

  public disconnectUserFromPage(pageId: string, userId: string, reason: string): void {
    const pageSet = this.clientsByPage.get(pageId);
    if (!pageSet) return;

    for (const client of Array.from(pageSet)) {
      if (client.userId === userId) {
        this.terminateClient(client, 'access_revoked', reason);
      }
    }
  }

  public disconnectUserAllPages(userId: string, reason: string): void {
    for (const pageSet of this.clientsByPage.values()) {
      for (const client of Array.from(pageSet)) {
        if (client.userId === userId) {
          this.terminateClient(client, 'access_revoked', reason);
        }
      }
    }
  }

  public disconnectPageAllClients(pageId: string, reason: string): void {
    const pageSet = this.clientsByPage.get(pageId);
    if (!pageSet) return;

    for (const client of Array.from(pageSet)) {
      this.terminateClient(client, 'access_revoked', reason);
    }
  }

  public getClientCount(pageId?: string): number {
    if (pageId) {
      return this.clientsByPage.get(pageId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.clientsByPage.values()) {
      total += set.size;
    }
    return total;
  }

  private writeEvent(
    client: SseClient,
    eventName: PageSseEventName,
    payload: Record<string, unknown>
  ): void {
    if (client.closed || client.res.writableEnded) {
      this.removeClient(client);
      return;
    }
    try {
      client.res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      this.removeClient(client);
    }
  }

  private terminateClient(
    client: SseClient,
    eventName: 'access_revoked' | 'session_expired',
    reason: string
  ): void {
    if (client.closed) return;
    this.writeEvent(client, eventName, {
      pageId: client.pageId,
      reason,
      timestamp: new Date().toISOString(),
    });
    this.removeClient(client);
    if (!client.res.writableEnded) {
      client.res.end();
    }
  }

  private removeClient(client: SseClient): void {
    if (client.closed) return;
    client.closed = true;
    clearInterval(client.heartbeatTimer);
    if (client.expiryTimer) {
      clearTimeout(client.expiryTimer);
    }

    const pageSet = this.clientsByPage.get(client.pageId);
    if (pageSet) {
      pageSet.delete(client);
      if (pageSet.size === 0) {
        this.clientsByPage.delete(client.pageId);
      }
    }
  }
}

export const sseHub = new SseHub();
