import { useSyncExternalStore } from 'react';
import { getIconColorSnapshot, subscribeIconColor } from '../utils/iconThemeColor';

export function useIconColorTick() {
  return useSyncExternalStore(subscribeIconColor, getIconColorSnapshot, getIconColorSnapshot);
}
