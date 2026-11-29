import React from 'react';
import ReactDOM from 'react-dom/client';
import './pwa';
import App from './App';
import { ToastProvider } from './components/ui';
import { installRecovery } from './db/recovery';
import { ensureSeed, requestPersistence } from './db/repo';
import './styles.css';

installRecovery();

const root = ReactDOM.createRoot(document.getElementById('root')!);

ensureSeed()
  .then(() => {
    void requestPersistence();
    root.render(
      <React.StrictMode>
        <ToastProvider>
          <App />
        </ToastProvider>
      </React.StrictMode>,
    );
  })
  .catch((e: unknown) => {
    root.render(
      <div style={{ padding: 24 }}>
        <h2>Не удалось открыть базу данных</h2>
        <p>{String(e)}</p>
        <p>Если открыто в приватном режиме Safari — откройте в обычном.</p>
      </div>,
    );
  });
