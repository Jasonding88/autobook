import { useEffect, useState } from 'react';
import { Toaster } from './components/Toast';
import { ensureSeed } from './db';
import { requestPersistentStorage } from './lib/storage';
import { Add } from './pages/Add';
import { Home } from './pages/Home';
import { Import } from './pages/Import';
import { Settings } from './pages/Settings';
import { Stats } from './pages/Stats';
import type { Tab } from './types';

const NAV: Array<{ id: Tab; label: string; emoji: string }> = [
  { id: 'home', label: '概览', emoji: '🏠' },
  { id: 'add', label: '记一笔', emoji: '✏️' },
  { id: 'import', label: '导入', emoji: '📥' },
  { id: 'stats', label: '统计', emoji: '📊' },
  { id: 'settings', label: '设置', emoji: '⚙️' },
];

const VALID_TABS: Tab[] = ['home', 'add', 'import', 'stats', 'settings'];

function readInitial(): { tab: Tab; shared: string } {
  const params = new URLSearchParams(window.location.search);
  const shared = params.get('text') ?? params.get('share_text') ?? params.get('shared_text') ?? '';
  const rawTab = params.get('tab');
  const tab: Tab = shared
    ? 'import'
    : VALID_TABS.includes(rawTab as Tab)
      ? (rawTab as Tab)
      : 'home';
  return { tab, shared };
}

export default function App() {
  const [{ tab: initialTab, shared }] = useState(readInitial);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.toString()) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    ensureSeed()
      .then(() => requestPersistentStorage())
      .catch((e) => console.error('初始化失败', e))
      .finally(() => setReady(true));
  }, []);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-logo">轻</span>
          <div className="brand-text">
            <strong>轻记账</strong>
            <span>自动记账本</span>
          </div>
        </div>
        <nav className="side-nav">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`side-link ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <span className="nav-emoji" aria-hidden>
                {item.emoji}
              </span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className="privacy-dot" />
          数据仅保存在本机
        </div>
      </aside>

      <main className="main">
        <div className="content">
          {!ready ? (
            <div className="splash">
              <span className="splash-logo">轻</span>
              <p>正在打开账本…</p>
            </div>
          ) : tab === 'home' ? (
            <Home onNavigate={setTab} />
          ) : tab === 'add' ? (
            <Add onSaved={() => setTab('home')} />
          ) : tab === 'import' ? (
            <Import initialText={shared} />
          ) : tab === 'stats' ? (
            <Stats />
          ) : (
            <Settings />
          )}
        </div>
      </main>

      <nav className="tabbar" aria-label="主导航">
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`tab-link ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            <span aria-hidden>{item.emoji}</span>
            <small>{item.label}</small>
          </button>
        ))}
      </nav>

      <Toaster />
    </div>
  );
}
