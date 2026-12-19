import { API_BASE_URL, getStoredToken } from './api';

export interface SseEventMessage {
  event: string;
  data: Record<string, unknown>;
}

export interface SubscribePageEventsOptions {
  pageId: string;
  onEvent: (msg: SseEventMessage) => void;
  onAccessRevoked?: (reason: string) => void;
  onSessionExpired?: () => void;
  onConnectionChange?: (connected: boolean) => void;
}

/**
 * Fetch-based Server-Sent Events client that authenticates strictly via
 * `Authorization: Bearer <token>` header (never passes JWT in URL query string).
 * Supports automatic reconnect with backoff and deterministic AbortController cleanup.
 */
export function subscribePageEvents(options: SubscribePageEventsOptions): () => void {
  const { pageId, onEvent, onAccessRevoked, onSessionExpired, onConnectionChange } = options;

  let disposed = false;
  let controller: AbortController | null = null;
  let reconnectTimer: number | null = null;
  let retryDelayMs = 3000;

  async function connect() {
    if (disposed) return;

    const token = getStoredToken();
    if (!token) {
      onSessionExpired?.();
      return;
    }

    controller = new AbortController();

    try {
      const response = await fetch(`${API_BASE_URL}/pages/${pageId}/events`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });

      if (response.status === 401) {
        onConnectionChange?.(false);
        onSessionExpired?.();
        return;
      }

      if (response.status === 403 || response.status === 404) {
        onConnectionChange?.(false);
        onAccessRevoked?.(response.status === 403 ? 'FORBIDDEN' : 'PAGE_NOT_FOUND');
        return;
      }

      if (!response.ok || !response.body) {
        throw new Error(`SSE connection failed (${response.status})`);
      }

      onConnectionChange?.(true);
      retryDelayMs = 3000;

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (!disposed) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          if (!frame.trim() || frame.startsWith(':')) continue;

          const lines = frame.split('\n');
          let eventName = 'message';
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith('retry:')) {
              const parsedRetry = Number(line.slice('retry:'.length).trim());
              if (Number.isFinite(parsedRetry) && parsedRetry >= 1000) {
                retryDelayMs = parsedRetry;
              }
            } else if (line.startsWith('event:')) {
              eventName = line.slice('event:'.length).trim();
            } else if (line.startsWith('data:')) {
              dataStr += line.slice('data:'.length).trim();
            }
          }

          if (!dataStr) continue;

          let parsedData: Record<string, unknown>;
          try {
            parsedData = JSON.parse(dataStr) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (eventName === 'access_revoked') {
            disposed = true;
            onConnectionChange?.(false);
            onAccessRevoked?.(String(parsedData.reason ?? 'PERMISSION_REVOKED'));
            return;
          }

          if (eventName === 'session_expired') {
            disposed = true;
            onConnectionChange?.(false);
            onSessionExpired?.();
            return;
          }

          onEvent({ event: eventName, data: parsedData });
        }
      }
    } catch (err) {
      if (disposed || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
    }

    onConnectionChange?.(false);
    if (!disposed) {
      reconnectTimer = window.setTimeout(() => {
        retryDelayMs = Math.min(retryDelayMs * 1.5, 15000);
        void connect();
      }, retryDelayMs);
    }
  }

  void connect();

  return () => {
    disposed = true;
    onConnectionChange?.(false);
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    if (controller) {
      controller.abort();
    }
  };
}
