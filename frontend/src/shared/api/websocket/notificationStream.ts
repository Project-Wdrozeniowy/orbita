import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { z } from 'zod';
import { apiErrorStatus } from '@/shared/api/client/apiError';

export type NotificationStreamStatus = 'connecting' | 'ready' | 'unavailable' | 'retrying';

const RETRY_DELAYS = [1000, 2000, 4000];
const READINESS_TIMEOUT = 10000;

export interface StreamActions {
  refresh: () => Promise<unknown>;
  csrf: (renew: boolean) => Promise<{ headerName: string; token: string }>;
  probe: (signal: AbortSignal) => Promise<number | undefined>;
  onStatus: (status: NotificationStreamStatus) => void;
  signal: AbortSignal;
}

export function startNotificationStream(actions: StreamActions) {
  let stopped = false;
  let dirty = false;
  let reading = false;
  let failures = 0;
  let status: NotificationStreamStatus = 'connecting';
  let current: Client | undefined;
  let probe: AbortController | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let pendingRetry: ReturnType<typeof setTimeout> | undefined;
  const active = () => !stopped && !actions.signal.aborted;

  function setStatus(next: NotificationStreamStatus) {
    status = next;
    actions.onStatus(next);
  }

  async function refresh() {
    dirty = true;
    if (reading) return;
    reading = true;
    try {
      while (dirty && active()) {
        dirty = false;
        // The existing notification query owns its accessible retry/error state.
        await actions.refresh().catch(() => {});
      }
    } finally {
      reading = false;
    }
  }

  function closeClient() {
    clearTimeout(deadline);
    const client = current;
    current = undefined;
    void client?.deactivate({ force: true });
  }

  async function failed(client: Client, terminal = false) {
    if (!active() || client !== current) return;
    closeClient();
    if (terminal) setStatus('unavailable');
    else if (status === 'ready') setStatus('connecting');

    // This probe checks the session without extending idle time. A successful GET cannot prove
    // that the Upgrade or any other SockJS transport was accepted.
    const check = new AbortController();
    probe = check;
    const responseStatus = await actions.probe(check.signal).catch(() => undefined);
    if (!active() || check.signal.aborted) return;
    probe = undefined;
    if (terminal) return;
    const delay = RETRY_DELAYS[failures++];
    if (responseStatus === 401 || responseStatus === 403 || delay === undefined) {
      setStatus('unavailable');
      return;
    }
    pendingRetry = setTimeout(runRetry, delay * (0.8 + Math.random() * 0.4));
  }

  function runRetry() {
    clearTimeout(pendingRetry);
    pendingRetry = undefined;
    connect(false);
  }

  function online() {
    if (active() && pendingRetry !== undefined) runRetry();
  }

  function connect(renew: boolean) {
    if (!active()) return;
    const client = new Client({
      webSocketFactory: () =>
        new SockJS('/ws', undefined, {
          transports: ['websocket', 'xhr-streaming', 'xhr-polling'],
        }),
      reconnectDelay: 0,
      connectionTimeout: READINESS_TIMEOUT,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      // Never print STOMP headers or private frame bodies.
      debug: () => {},
      logRawCommunication: false,
    });
    current = client;
    deadline = setTimeout(() => void failed(client), 2 * READINESS_TIMEOUT);
    const currentAttempt = () => active() && current === client;
    client.beforeConnect = async () => {
      try {
        const csrf = await actions.csrf(renew);
        if (currentAttempt()) client.connectHeaders = { [csrf.headerName]: csrf.token };
      } catch (error) {
        void failed(client, apiErrorStatus(error) === 403);
      }
    };
    client.onConnect = () => {
      if (!currentAttempt()) return;
      clearTimeout(deadline);
      deadline = setTimeout(() => void failed(client), READINESS_TIMEOUT);
      client.subscribe('/user/queue/notifications', (message) => {
        if (!currentAttempt()) return;
        try {
          const parsed = streamMessage.safeParse(JSON.parse(message.body));
          if (!parsed.success) return;
          if (parsed.data.type === 'stream.ready' && status !== 'ready') {
            clearTimeout(deadline);
            failures = 0;
            setStatus('ready');
          }
          void refresh();
        } catch {
          /* Invalid/unknown frames cannot enter the cache. */
        }
      });
    };
    client.onWebSocketClose = () => void failed(client);
    client.onStompError = () => void failed(client, true);
    client.activate();
  }

  function retry() {
    if (!active() || status !== 'unavailable') return;
    probe?.abort();
    probe = undefined;
    failures = 0;
    setStatus('retrying');
    connect(true);
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    dirty = false;
    clearTimeout(pendingRetry);
    probe?.abort();
    window.removeEventListener('online', online);
    actions.signal.removeEventListener('abort', stop);
    closeClient();
  }
  if (active()) {
    actions.signal.addEventListener('abort', stop, { once: true });
    window.addEventListener('online', online);
    connect(false);
  }
  return { stop, retry };
}
// Separate non-REST wire contract owned by backend NotificationCreatedEvent, with shared contract fixtures.
const streamMessage = z.discriminatedUnion('type', [
  z.object({ version: z.literal(1), type: z.literal('stream.ready') }),
  z
    .object({
      version: z.literal(1),
      type: z.literal('notification.created'),
      eventId: z.string(),
      notificationId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    })
    .refine((event) => event.eventId === `notification.created:${event.notificationId}`),
]);
