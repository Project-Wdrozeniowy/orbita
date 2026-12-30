import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startNotificationStream } from '../notificationStream';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface FakeClient {
  beforeConnect: () => Promise<void>;
  connectHeaders: Record<string, string>;
  onConnect: () => void;
  onWebSocketClose: () => void;
  onStompError: () => void;
  receive: (message: { body: string }) => void;
  subscribe: ReturnType<typeof vi.fn>;
  deactivate: ReturnType<typeof vi.fn>;
}
const fake = vi.hoisted(() => ({ clients: [] as FakeClient[] }));
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    onConnect?: () => void;
    beforeConnect?: () => Promise<void>;
    connectHeaders = {};
    subscribe = vi.fn((_destination, callback) => {
      this.receive = callback;
      return { unsubscribe: vi.fn() };
    });
    receive?: (message: { body: string }) => void;
    activate = vi.fn();
    deactivate = vi.fn().mockResolvedValue(undefined);
    constructor(options: object) {
      Object.assign(this, options);
      fake.clients.push(this as unknown as FakeClient);
    }
  },
}));
vi.mock('sockjs-client', () => ({ default: class {} }));

describe('notification stream', () => {
  it('accepts the backend-owned version-one contract fixture', async () => {
    const { actions, client } = setup();
    client.onConnect();
    client.receive({
      body: readFileSync(
        resolve(
          process.cwd(),
          '../backend/src/test/resources/contracts/notification-created.v1.json'
        ),
        'utf8'
      ),
    });
    await vi.waitFor(() => expect(actions.refresh).toHaveBeenCalledOnce());
  });
  beforeEach(() => {
    fake.clients.length = 0;
  });
  function setup() {
    const controller = new AbortController();
    const actions = {
      refresh: vi.fn().mockResolvedValue(undefined),
      csrf: vi.fn().mockResolvedValue({ headerName: 'X-CSRF-TOKEN', token: 'csrf' }),
      probe: vi.fn().mockResolvedValue(undefined),
      onStatus: vi.fn(),
      signal: controller.signal,
    };
    const stream = startNotificationStream(actions);
    return { actions, controller, ...stream, client: fake.clients[0] };
  }
  it('subscribes only to the personal queue and reconciles after actual subscription readiness', async () => {
    const { actions, client } = setup();
    expect(client).toBeDefined();
    await client.beforeConnect();
    expect(client.connectHeaders).toEqual({ 'X-CSRF-TOKEN': 'csrf' });
    client.onConnect();
    expect(client.subscribe).toHaveBeenCalledWith(
      '/user/queue/notifications',
      expect.any(Function)
    );
    expect(actions.refresh).not.toHaveBeenCalled();
    client.receive({ body: '{"version":1,"type":"stream.ready"}' });
    await vi.waitFor(() => expect(actions.refresh).toHaveBeenCalledTimes(1));
  });
  it('reconciles again for an event during an in-flight read and ignores stale callbacks', async () => {
    const { actions, client, controller, stop } = setup();
    expect(client).toBeDefined();
    let finish!: () => void;
    actions.refresh.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    client.onConnect();
    client.receive({ body: '{"version":1,"type":"stream.ready"}' });
    client.receive({
      body: '{"version":1,"type":"notification.created","eventId":"notification.created:9","notificationId":9}',
    });
    expect(actions.refresh).toHaveBeenCalledTimes(1);
    finish();
    await vi.waitFor(() => expect(actions.refresh).toHaveBeenCalledTimes(2));
    controller.abort();
    client.receive({ body: '{"version":1,"type":"stream.ready"}' });
    stop();
    expect(actions.refresh).toHaveBeenCalledTimes(2);
    expect(client.deactivate).toHaveBeenCalled();
  });
  it('rejects malformed, unknown-version and mismatched event identities', () => {
    const { actions, client } = setup();
    expect(client).toBeDefined();
    client.onConnect();
    for (const body of [
      'oops',
      '{"version":2,"type":"stream.ready"}',
      '{"version":1,"type":"notification.created","eventId":"wrong","notificationId":9}',
    ])
      client.receive({ body });
    expect(actions.refresh).not.toHaveBeenCalled();
  });
  it('stops a confirmed protocol refusal and allows one deliberate restart', async () => {
    const { actions, client, retry, stop } = setup();
    client.onStompError();
    client.onWebSocketClose();
    expect(actions.onStatus).toHaveBeenLastCalledWith('unavailable');
    expect(actions.probe).toHaveBeenCalledOnce();
    expect(client.deactivate).toHaveBeenCalledOnce();
    retry();
    retry();
    expect(fake.clients).toHaveLength(2);
    expect(actions.onStatus).toHaveBeenLastCalledWith('retrying');
    await fake.clients[1].beforeConnect();
    expect(actions.csrf).toHaveBeenLastCalledWith(true);
    stop();
  });

  it('caps opaque closures at four attempts even when STOMP connects without readiness', async () => {
    vi.useFakeTimers();
    const { actions, stop } = setup();
    try {
      for (let index = 0; index < 4; index++) {
        fake.clients[index].onConnect();
        fake.clients[index].onWebSocketClose();
        await vi.advanceTimersByTimeAsync(5000);
      }
      await vi.advanceTimersByTimeAsync(60000);
      expect(fake.clients).toHaveLength(4);
      expect(actions.probe).toHaveBeenCalledTimes(4);
      expect(actions.onStatus).toHaveBeenLastCalledWith('unavailable');
    } finally {
      stop();
      vi.useRealTimers();
    }
  });

  it.each([401, 403])('stops after the HTTP probe confirms a %s refusal', async (status) => {
    vi.useFakeTimers();
    const { actions, client, stop } = setup();
    try {
      actions.probe.mockResolvedValue(status);
      client.onWebSocketClose();
      await vi.advanceTimersByTimeAsync(60000);
      expect(fake.clients).toHaveLength(1);
      expect(actions.onStatus).toHaveBeenLastCalledWith('unavailable');
    } finally {
      stop();
      vi.useRealTimers();
    }
  });

  it('cancels a scheduled reconnect when the session ends', async () => {
    vi.useFakeTimers();
    const { client, controller } = setup();
    try {
      client.onWebSocketClose();
      await vi.advanceTimersByTimeAsync(0);
      controller.abort();
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(60000);
      expect(fake.clients).toHaveLength(1);
    } finally {
      controller.abort();
      vi.useRealTimers();
    }
  });

  it('ignores a late CSRF result and starts no more work after session abort', async () => {
    const { actions, client, controller } = setup();
    let finish!: (value: { headerName: string; token: string }) => void;
    actions.csrf.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const pending = client.beforeConnect();
    controller.abort();
    finish({ headerName: 'X-CSRF-TOKEN', token: 'stale' });
    await pending;
    client.onConnect();
    client.onWebSocketClose();
    expect(client.connectHeaders).toEqual({});
    expect(client.subscribe).not.toHaveBeenCalled();
    expect(actions.probe).not.toHaveBeenCalled();
  });

  it('gives a fresh budget only after readiness, and an online event uses the pending retry', async () => {
    vi.useFakeTimers();
    const { actions, client, stop } = setup();
    try {
      client.onWebSocketClose();
      await vi.advanceTimersByTimeAsync(0);
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));
      expect(fake.clients).toHaveLength(2);
      const restored = fake.clients[1];
      restored.onConnect();
      restored.receive({ body: '{"version":1,"type":"stream.ready"}' });
      expect(actions.onStatus).toHaveBeenLastCalledWith('ready');

      for (let index = 1; index <= 4; index++) {
        fake.clients[index].onWebSocketClose();
        await vi.advanceTimersByTimeAsync(5000);
      }
      expect(fake.clients).toHaveLength(5);
      expect(actions.onStatus).toHaveBeenLastCalledWith('unavailable');
    } finally {
      stop();
      vi.useRealTimers();
    }
  });

  it('retries when a connection never reaches broker readiness', async () => {
    vi.useFakeTimers();
    const { client, actions, stop } = setup();
    try {
      client.onConnect();
      await vi.advanceTimersByTimeAsync(12000);
      expect(fake.clients).toHaveLength(2);
      expect(actions.refresh).not.toHaveBeenCalled();
      expect(actions.probe).toHaveBeenCalledOnce();
    } finally {
      stop();
      vi.useRealTimers();
    }
  });
});
