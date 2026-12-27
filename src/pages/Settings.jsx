import { BookOpen, CalendarDays, ChevronRight, CloudUpload, Coffee, CreditCard, ExternalLink, Gift, MessageCircle, Trash2 } from 'lucide-react';
import db from '../db.js';
import BackupRestore from '../components/BackupRestore.jsx';
import Button from '../components/Button.jsx';
import Toast from '../components/Toast.jsx';
import ActivitySettings from '../components/settings/ActivitySettings.jsx';
import EventSettings from '../components/settings/EventSettings.jsx';
import PaymentSettings from '../components/settings/PaymentSettings.jsx';
import { t, tf } from '../i18n/t.js';
import { clearSafetySnapshots } from '../lib/safetyBackup.js';
import { ensureSeedData } from '../lib/seed.js';
import { useToast } from '../lib/useToast.js';
import { border, icon, kit, ui } from '../lib/uiPalette.js';

const GROUPS = [
  { title: 'settings.group.booth', items: [
    { key: 'events', Icon: CalendarDays },
    { key: 'activities', Icon: Gift },
    { key: 'payments', Icon: CreditCard },
  ] },
  { title: 'settings.group.data', items: [
    { key: 'backup', Icon: CloudUpload },
    { key: 'clear', Icon: Trash2 },
  ] },
  { title: 'settings.group.help', items: [
    { key: 'guide', Icon: BookOpen, href: 'https://utakasse-playbook.netlify.app/' },
    { key: 'contact', Icon: MessageCircle, href: 'https://line.me/R/ti/p/@848nhrpd' },
    { key: 'donate', Icon: Coffee, href: 'https://ko-fi.com/utahime_dev' },
  ] },
];

const rowStyle = {
  display: 'flex', alignItems: 'center', gap: 14, width: '100%', minHeight: 60, padding: '8px 0', boxSizing: 'border-box', border: 'none', borderBottom: border.line,
  background: 'transparent', color: ui.ink, fontSize: 16, textAlign: 'left', textDecoration: 'none', cursor: 'pointer',
};

function MenuRow({ item, note, onOpen }) {
  const content = (
    <>
      <item.Icon size={icon.nav} color={ui.green} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <b>{t(`settings.${item.key}`)}</b>
        <span style={{ ...kit.caption, display: 'block' }}>{note}</span>
      </span>
      {item.href ? <ExternalLink size={icon.button} color={ui.muted} /> : <ChevronRight size={icon.button} color={ui.muted} />}
    </>
  );
  return item.href
    ? <a href={item.href} target="_blank" rel="noopener noreferrer" style={rowStyle}>{content}</a>
    : <button type="button" style={rowStyle} onClick={() => onOpen(item.key)}>{content}</button>;
}

/** 右上角齒輪：場次、活動、付款方式、備份、說明。section 由 App 控制，頁首的返回鍵才知道要回哪裡 */
export default function Settings({ section, target, onOpenSection, products, activeEvent, refreshProducts }) {
  const toast = useToast();

  async function clearAllDataAndToast() {
    const confirmMessages = [
      t('clear.confirm1'),
      t('clear.confirm2'),
      t('clear.confirm3'),
      t('clear.confirm4'),
      t('clear.confirm5'),
    ];
    const allConfirmed = confirmMessages.every((message) => window.confirm(message));
    if (!allConfirmed) return;

    await db.transaction('rw', [
      db.events, db.categories, db.products,
      db.bonusRules, db.paymentMethods, db.preOrders, db.transactions,
    ], async () => {
      await Promise.all([
        db.events.clear(),
        db.categories.clear(),
        db.products.clear(),
        db.bonusRules.clear(),
        db.paymentMethods.clear(),
        db.preOrders.clear(),
        db.transactions.clear(),
      ]);
    });

    await clearSafetySnapshots(); // 清空就是要全部消失，還原點也一起刪
    await ensureSeedData();
    toast.show(t('admin.clearedAll'), 'success');
    await refreshProducts();
  }

  return (
    <div className="page">
      {section === null ? (
        <>
          {GROUPS.map((group) => (
            <section key={group.title} style={{ marginBottom: 24 }}>
              <h2 style={{ ...kit.caption, margin: 0, fontWeight: 700 }}>{t(group.title)}</h2>
              {group.items.map((item) => (
                <MenuRow
                  key={item.key} item={item} onOpen={onOpenSection}
                  note={item.key === 'events' && activeEvent ? tf('settings.eventsNow', { name: activeEvent.name }) : t(`settings.${item.key}Hint`)}
                />
              ))}
            </section>
          ))}
          <div style={{ ...kit.caption, textAlign: 'center' }}>{t('app.title')} {import.meta.env.APP_VERSION}</div>
        </>
      ) : null}
      {section === 'events' ? <EventSettings refreshProducts={refreshProducts} toast={toast} /> : null}
      {section === 'activities' ? <ActivitySettings products={products} refreshProducts={refreshProducts} toast={toast} target={target} /> : null}
      {section === 'payments' ? <PaymentSettings toast={toast} /> : null}
      {section === 'backup' ? <BackupRestore /> : null}
      {section === 'clear' ? (
        <div>
          <div style={{ ...kit.notice('error'), marginBottom: 16 }}>{t('settings.clearWarning')}</div>
          <Button variant="destructiveFilled" leftIcon={<Trash2 size={icon.button} />} onClick={() => clearAllDataAndToast().catch((e) => { console.error(e); toast.show(t('admin.err.saveFailed'), 'error'); })}>
            {t('settings.clearButton')}
          </Button>
        </div>
      ) : null}
      <Toast message={toast.message} visible={toast.visible} variant={toast.variant} />
    </div>
  );
}
