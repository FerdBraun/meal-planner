// Обновление приложения только по кнопке: тихая автоперезагрузка посреди работы
// выглядит для человека как падение.
import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

let needRefresh = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    needRefresh = true;
    emit();
  },
  onRegisteredSW(_url, reg) {
    // Проверять обновления раз в час, пока приложение открыто.
    if (reg) setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000);
  },
});

export function useUpdateAvailable(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => needRefresh,
  );
}

export function applyUpdate() {
  void updateSW(true);
}
