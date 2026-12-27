import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Boxes, ChartColumn, ClipboardList, Settings as SettingsIcon, ShoppingCart } from 'lucide-react';
import Sales from './pages/Sales.jsx';
import Orders from './pages/Orders.jsx';
import Stock from './pages/Stock.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';
import db from './db.js';
import { buildReservations } from './lib/inventory.js';
import { ensureSeedData } from './lib/seed.js';
import { t } from './i18n/t.js';
import { getDateKey, getNextMidnightMs } from './lib/zonedTime.js';
import { regionOf } from './lib/region.js';
import { RegionContext } from './lib/useRegion.js';
import { icon, kit, ui } from './lib/uiPalette.js';

const TABS = [
  { key: 'sales', label: t('nav.sales'), Icon: ShoppingCart },
  { key: 'orders', label: t('nav.orders'), Icon: ClipboardList },
  { key: 'stock', label: t('nav.stock'), Icon: Boxes },
  { key: 'reports', label: t('nav.reports'), Icon: ChartColumn },
];

const S = {
  header: { ...kit.split, flexShrink: 0, padding: 'calc(6px + env(safe-area-inset-top, 0px)) 8px 2px 16px', gap: 8 },
  eventBtn: {
    display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, minHeight: 44, padding: 0, border: 'none', background: 'none',
    fontWeight: 700, fontSize: 17, color: ui.ink, cursor: 'pointer', textAlign: 'left',
  },
  badge: {
    position: 'absolute', top: -4, right: 2, minWidth: 20, height: 20, padding: '0 5px', boxSizing: 'border-box', borderRadius: 10,
    background: ui.orange, color: ui.ink, fontSize: 12, fontWeight: 800, lineHeight: '20px',
  },
};

export default function App() {
  const [tab, setTab] = useState('sales');
  // null＝沒開；section: null＝設定選單；direct＝從別頁直接跳進某一項，返回時回到原本那頁
  const [settings, setSettings] = useState(null);
  const [seedReady, setSeedReady] = useState(false);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [reservations, setReservations] = useState(() => new Map()); // 未取件預購保留的數量
  const [activeEvent, setActiveEvent] = useState(null);
  const [cart, setCart] = useState([]); // 放在這裡：切到別的分頁再回來，購物車還在
  const [now, setNow] = useState(() => new Date()); // 只在換日時更新

  const region = regionOf(activeEvent); // 營業中場次的幣別與時區
  const { timeZone } = region;
  const dayKey = getDateKey(now, timeZone);

  const refreshProducts = useCallback(async () => {
    const [p, preOrders, events, categoryRows] = await Promise.all([
      db.products.toArray(), db.preOrders.toArray(), db.events.toArray(), db.categories.orderBy('sortOrder').toArray(),
    ]);
    setProducts(p);
    setReservations(buildReservations(preOrders, events));
    setActiveEvent(events.find((e) => e.status === 'active' && !e.archived) ?? null);
    setCategories([{ id: t('common.all'), name: t('common.all') }, ...categoryRows.map((c) => ({ id: c.id, name: c.name }))]);
  }, []);

  useEffect(() => {
    ensureSeedData()
      .then(() => refreshProducts())
      .catch((e) => console.error(e))
      .finally(() => setSeedReady(true));
  }, [refreshProducts]);

  useEffect(() => {
    let timer = null;
    function scheduleNextCheck() {
      const waitMs = getNextMidnightMs(new Date(), timeZone);
      timer = setTimeout(async () => {
        setNow(new Date());
        await refreshProducts();
        scheduleNextCheck();
      }, waitMs);
    }
    scheduleNextCheck();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [refreshProducts, timeZone]);

  const openSettings = useCallback((section = null, target = null) => {
    setSettings({ section, target, direct: section !== null });
  }, []);

  function backFromSettings() {
    setSettings((prev) => (prev?.section && !prev.direct ? { section: null, target: null, direct: false } : null));
  }

  function goTab(key) {
    // 取件、電商登記、作廢都會動到庫存：切分頁時重讀，庫存頁才不會拿舊數字去存檔
    refreshProducts().catch((e) => console.error(e));
    setSettings(null);
    setTab(key);
  }

  const cartQty = cart.reduce((s, line) => s + line.qty, 0);

  function renderPage() {
    if (settings) {
      return (
        <Settings
          section={settings.section}
          target={settings.target}
          onOpenSection={(section) => setSettings({ section, target: null, direct: false })}
          products={products}
          activeEvent={activeEvent}
          refreshProducts={refreshProducts}
        />
      );
    }
    if (tab === 'orders') return <Orders onOpenSettings={openSettings} />;
    if (tab === 'stock') return <Stock products={products} reservations={reservations} refreshProducts={refreshProducts} onOpenSettings={openSettings} />;
    if (tab === 'reports') return <Reports key={`reports-${dayKey}`} />;
    return (
      <Sales
        key={`sales-${dayKey}`}
        products={products} categories={categories} reservations={reservations} refreshProducts={refreshProducts}
        cart={cart} setCart={setCart} hasEvent={!!activeEvent} onOpenSettings={openSettings}
      />
    );
  }

  return (
    <RegionContext.Provider value={region}>
    <div className="app">
      <header style={S.header}>
        {settings ? (
          <button type="button" style={S.eventBtn} onClick={backFromSettings} aria-label={t('settings.back')}>
            <ArrowLeft size={icon.nav} />
            <span>{t(settings.section ? `settings.${settings.section}` : 'settings.title')}</span>
          </button>
        ) : (
          <>
            <button type="button" style={S.eventBtn} onClick={() => openSettings('events')} aria-label={`${t('settings.events')}：${activeEvent?.name ?? t('sales.noEventTag')}`}>
              <img src="/utakasse-logo.png" alt="" width={32} height={32} style={{ borderRadius: 8, flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{activeEvent?.name ?? t('sales.noEventTag')}</span>
            </button>
            <button type="button" style={kit.iconBtn} onClick={() => openSettings()} aria-label={t('settings.title')}>
              <SettingsIcon size={icon.nav} />
            </button>
          </>
        )}
      </header>

      <main className="app-main" key={settings ? `settings-${settings.section}` : tab}>
        {seedReady ? renderPage() : <div style={{ ...kit.caption, padding: 24 }}>{t('app.loading')}</div>}
      </main>

      <nav className="app-nav">
        {TABS.map(({ key, label, Icon }) => (
          <button key={key} type="button" aria-current={!settings && tab === key ? 'page' : undefined} onClick={() => goTab(key)}>
            <span>
              <Icon size={icon.nav} />
              {key === 'sales' && cartQty > 0 && (settings || tab !== 'sales') ? <b style={S.badge}>{cartQty}</b> : null}
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
    </RegionContext.Provider>
  );
}
