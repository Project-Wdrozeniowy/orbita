import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/shared/api/client/api';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import { invalidateListNotifications } from '@/shared/api/generated/orbita.api';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import {
  startNotificationStream,
  type NotificationStreamStatus,
} from '@/shared/api/websocket/notificationStream';
import { NotificationStreamContext } from '@/shared/api/websocket/notificationStreamContext';
import { useStore } from '@/store';

interface NotificationProviderProps {
  children: ReactNode;
}

/** One connection per authenticated tab; synchronous generation cancellation precedes React cleanup. */
export default function NotificationProvider({ children }: NotificationProviderProps) {
  const authenticated = useStore((state) => state.isAuthenticated);
  const cache = useQueryClient();
  const generation = useSyncExternalStore(sessionEvents.subscribe, sessionEvents.current);
  const [streamState, setStreamState] = useState<{
    generation: number;
    status: NotificationStreamStatus;
  }>();
  const streamRef = useRef<ReturnType<typeof startNotificationStream> | null>(null);
  useEffect(() => {
    if (!authenticated) return;
    const { controller, release } = sessionEvents.controller();
    const stream = startNotificationStream({
      signal: controller.signal,
      csrf: (renew) => {
        if (renew) apiClient.clearCsrf();
        return apiClient.csrfToken();
      },
      refresh: () => invalidateListNotifications(cache),
      probe: async (signal) => {
        try {
          await apiClient.get('/ws/info', {
            baseURL: '',
            signal,
            timeout: 2000,
            skipErrorToast: true,
          });
        } catch (error) {
          return apiErrorStatus(error);
        }
      },
      onStatus: (status) => {
        if (!controller.signal.aborted) setStreamState({ generation, status });
      },
    });
    streamRef.current = stream;
    return () => {
      controller.abort();
      stream.stop();
      streamRef.current = null;
      release();
    };
  }, [authenticated, cache, generation]);

  const status =
    authenticated && streamState?.generation === generation ? streamState.status : 'connecting';
  return (
    <NotificationStreamContext.Provider value={{ status, retry: () => streamRef.current?.retry() }}>
      {children}
    </NotificationStreamContext.Provider>
  );
}
