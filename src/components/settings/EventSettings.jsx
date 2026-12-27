import { useEffect, useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import db, { createUUID } from '../../db.js';
import Button from '../Button.jsx';
import EmptyState from '../EmptyState.jsx';
import Sheet from '../Sheet.jsx';
import { t, tf } from '../../i18n/t.js';
import { getDateKey } from '../../lib/zonedTime.js';
import { CURRENCIES, DEFAULT_CURRENCY, TIME_ZONES, regionOf, withRegion } from '../../lib/region.js';
import { useRegion } from '../../lib/useRegion.js';
import { boothEvents, isOnlineEvent, sortEventsForSelect } from '../../lib/events.js';
import { kit, icon } from '../../lib/uiPalette.js';

export default function EventSettings({ refreshProducts, toast }) {
  const { currency, timeZone } = useRegion(); // 新場次預設跟營業中的場次一樣
  const [events, setEvents] = useState([]);
  const [showArchivedEvents, setShowArchivedEvents] = useState(false);
  const [eventDraft, setEventDraft] = useState(null);

  async function load() {
    setEvents(await db.events.orderBy('createdAt').toArray());
  }

  async function refresh() {
    await refreshProducts();
    await load();
  }

  useEffect(() => {
    Promise.resolve().then(load).catch((e) => console.error(e));
  }, []);

  function formatEventDisplayName(name, date) {
    const cleanName = String(name ?? '').trim();
    const d = String(date ?? '').trim();
    if (!cleanName || !d) return '';
    const compact = d.replace(/-/g, '');
    const yymmdd = compact.length === 8 ? compact.slice(2) : compact;
    return `${cleanName}_${yymmdd}`;
  }

  function startNewEvent() {
    setEventDraft({
      id: null,
      name: '',
      date: getDateKey(new Date(), timeZone),
      currency,
      timeZone,
    });
  }

  function startEditEvent(evt) {
    const rawName = String(evt.name ?? '').includes('_')
      ? String(evt.name).split('_').slice(0, -1).join('_')
      : String(evt.name ?? '');
    setEventDraft(withRegion({
      id: evt.id,
      name: rawName,
      date: evt.date ?? '',
      currency: evt.currency,
      timeZone: evt.timeZone,
    }));
  }

  async function saveEvent() {
    if (!eventDraft) return;
    const displayName = formatEventDisplayName(eventDraft.name, eventDraft.date);
    if (!displayName || !eventDraft.date) return;

    const place = { currency: eventDraft.currency, timeZone: eventDraft.timeZone };
    if (eventDraft.id) {
      await db.events.update(eventDraft.id, { name: displayName, date: eventDraft.date, ...place });
      toast.show(t('admin.eventUpdated'));
    } else {
      await db.events.add({
        id: createUUID(),
        name: displayName,
        date: eventDraft.date,
        ...place,
        status: 'inactive',
        archived: false,
        createdAt: Date.now(),
      });
      toast.show(t('admin.eventAdded'));
    }

    setEventDraft(null);
    await refresh();
  }

  async function setActiveEvent(eventId) {
    if (isOnlineEvent({ id: eventId })) return; // 電商銷售不能設成營業中
    const allEvents = await db.events.toArray();
    await Promise.all(
      allEvents.map((e) =>
        db.events.update(e.id, {
          status: !e.archived && e.id === eventId ? 'active' : 'inactive',
        }),
      ),
    );
    await refresh();
    toast.show(t('admin.eventSwitched'));
  }

  async function archiveEvent(eventId) {
    const target = events.find((e) => e.id === eventId);
    if (!target) return;
    if (isOnlineEvent(target)) return;
    const pending = (await db.preOrders.where('eventId').equals(eventId).toArray())
      .filter((po) => po.status === 'pending').length;
    const ok = window.confirm(pending > 0
      ? tf('admin.archiveEventPending', { name: target.name, n: pending })
      : tf('admin.archiveEventConfirm', { name: target.name }));
    if (!ok) return;

    await db.events.update(eventId, { archived: true, status: 'inactive' });
    const allEvents = await db.events.toArray();
    const activeNonArchived = allEvents.find((e) => e.status === 'active' && !e.archived);
    if (!activeNonArchived) {
      const fallback = boothEvents(allEvents)
        .filter((e) => !e.archived)
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
      if (fallback) await db.events.update(fallback.id, { status: 'active' });
    }
    // refresh 也會重算保留量：封存後，那個場次的預購不再保留庫存
    await refresh();
    toast.show(t('admin.eventArchived'));
  }

  const failed = (e) => { console.error(e); toast.show(t('admin.err.saveFailed'), 'error'); };
  const visible = sortEventsForSelect(events).filter((e) => !isOnlineEvent(e) && !!e.archived === showArchivedEvents);
  const previewName = eventDraft ? formatEventDisplayName(eventDraft.name, eventDraft.date) : '';

  return (
    <div>
      <Button block leftIcon={<Plus size={icon.button} />} onClick={startNewEvent}>{t('admin.eventNew')}</Button>
      <div className="chips" style={{ margin: '12px -16px 0', padding: '3px 16px' }}>
        {[false, true].map((archived) => (
          <button key={String(archived)} type="button" aria-pressed={showArchivedEvents === archived} style={kit.chip(showArchivedEvents === archived)} onClick={() => setShowArchivedEvents(archived)}>
            {t(archived ? 'admin.eventsArchived' : 'admin.eventsOpen')}
          </button>
        ))}
      </div>

      {visible.length === 0 ? <EmptyState icon={CalendarDays} title={t(showArchivedEvents ? 'admin.noArchivedEvents' : 'admin.noEvents')} /> : null}
      {visible.map((evt) => {
        const active = evt.status === 'active' && !evt.archived;
        return (
          <div key={evt.id} style={kit.row}>
            <div style={kit.split}>
              <div style={{ minWidth: 0 }}>
                <b style={{ fontSize: 16, wordBreak: 'break-all' }}>{evt.name}</b>
                <div style={kit.caption}>{evt.date}{regionOf(evt).currency === DEFAULT_CURRENCY ? '' : `・${t(`currency.${evt.currency}`)}`}</div>
              </div>
              {active ? <span style={kit.tag('green')}>{t('admin.eventActive')}</span> : null}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              {evt.archived || active ? null : <Button size="sm" onClick={() => setActiveEvent(evt.id).catch(failed)}>{t('admin.eventSetActive')}</Button>}
              <Button variant="secondary" size="sm" onClick={() => startEditEvent(evt)}>{t('common.edit')}</Button>
              {evt.archived ? null : <Button variant="destructive" size="sm" onClick={() => archiveEvent(evt.id).catch(failed)}>{t('common.archive')}</Button>}
            </div>
          </div>
        );
      })}
      {showArchivedEvents ? null : <div style={{ ...kit.caption, marginTop: 14 }}>{t('admin.onlineEventHint')}</div>}

      {eventDraft ? (
        <Sheet
          title={t(eventDraft.id ? 'admin.eventEdit' : 'admin.eventNew')} onClose={() => setEventDraft(null)} backdropClose={false}
          footer={<Button variant="cta" size="lg" block disabled={!previewName} onClick={() => saveEvent().catch(failed)}>{t('admin.eventSave')}</Button>}
        >
          <label style={kit.label}>{t('admin.eventName')}
            <input value={eventDraft.name} onChange={(e) => setEventDraft((prev) => ({ ...prev, name: e.target.value }))} placeholder={t('admin.eventNamePlaceholder')} style={kit.input} />
          </label>
          <label style={{ ...kit.label, marginTop: 14 }}>{t('admin.eventDate')}
            <input type="date" value={eventDraft.date} onChange={(e) => setEventDraft((prev) => ({ ...prev, date: e.target.value }))} style={kit.input} />
          </label>
          <div style={{ ...kit.caption, marginTop: 10 }}>{previewName ? tf('admin.eventPreview', { name: previewName }) : t('admin.eventsSubtitle')}</div>
          <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
            <label style={{ ...kit.label, flex: 1, minWidth: 0 }}>{t('admin.eventCurrency')}
              <select value={eventDraft.currency} onChange={(e) => setEventDraft((prev) => ({ ...prev, currency: e.target.value }))} style={kit.input}>
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{t(`currency.${c.code}`)} {c.symbol}</option>)}
              </select>
            </label>
            <label style={{ ...kit.label, flex: 1, minWidth: 0 }}>{t('admin.eventTimeZone')}
              <select value={eventDraft.timeZone} onChange={(e) => setEventDraft((prev) => ({ ...prev, timeZone: e.target.value }))} style={kit.input}>
                {TIME_ZONES.map((z) => <option key={z} value={z}>{t(`timeZone.${z}`)}</option>)}
              </select>
            </label>
          </div>
          <div style={{ ...kit.caption, marginTop: 6 }}>{t('admin.eventRegionHint')}</div>
        </Sheet>
      ) : null}
    </div>
  );
}
