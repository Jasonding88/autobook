import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initInstallPrompt } from './lib/pwa';
import './styles.css';

initInstallPrompt();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      /* 离线缓存注册失败不影响主功能 */
    });
  });
}
