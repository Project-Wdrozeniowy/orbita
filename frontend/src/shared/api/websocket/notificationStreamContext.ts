import { createContext, useContext } from 'react';
import type { NotificationStreamStatus } from './notificationStream';

export const NotificationStreamContext = createContext<{
  status: NotificationStreamStatus;
  retry: () => void;
}>({ status: 'connecting', retry: () => {} });

export function useNotificationStream() {
  return useContext(NotificationStreamContext);
}
