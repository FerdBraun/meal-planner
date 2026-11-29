// iOS убивает соединение с IndexedDB у установленного веб-приложения, которое побыло
// в фоне («Connection to Indexed Database server lost»). Данные целы — нужно только
// переподключиться, а надёжнее всего это делает перезагрузка страницы.
import { db } from './db';

const KEY = 'db-recovery-reload-at';

export function isConnectionLost(e: unknown): boolean {
  const err = e as { name?: string; message?: string; inner?: { name?: string; message?: string } } | null;
  const text = [err?.name, err?.message, err?.inner?.name, err?.inner?.message].filter(Boolean).join(' ');
  return /connection to indexed database server lost|database ?closed|databaseclosederror|invalidstateerror|unknownerror|the database connection is closing/i.test(text);
}

/** Перезагрузить один раз; если только что уже перезагружались — не зациклиться. */
export function reloadOnce(): boolean {
  let last = 0;
  try { last = Number(sessionStorage.getItem(KEY) ?? 0); } catch { /* приватный режим */ }
  if (Date.now() - last < 15_000) return false;
  try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* приватный режим */ }
  location.reload();
  return true;
}

async function probe() {
  try {
    await db.settings.get('main');
  } catch (e) {
    if (isConnectionLost(e)) reloadOnce();
  }
}

export function installRecovery() {
  window.addEventListener('unhandledrejection', (ev) => {
    if (isConnectionLost(ev.reason)) {
      ev.preventDefault();
      reloadOnce();
    }
  });
  // Вернулись из фона — проверяем базу до того, как человек что-то нажмёт.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void probe();
  });
  window.addEventListener('pageshow', () => void probe());
}
