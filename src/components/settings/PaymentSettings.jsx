import { useEffect, useState } from 'react';
import { Banknote, Plus, Smartphone } from 'lucide-react';
import db, { createUUID } from '../../db.js';
import Button from '../Button.jsx';
import Sheet from '../Sheet.jsx';
import { t } from '../../i18n/t.js';
import { icon, kit, ui } from '../../lib/uiPalette.js';

export default function PaymentSettings({ toast }) {
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [paymentDraft, setPaymentDraft] = useState(null);

  async function load() {
    setPaymentMethods(await db.paymentMethods.orderBy('sortOrder').toArray());
  }

  useEffect(() => {
    Promise.resolve().then(load).catch((e) => console.error(e));
  }, []);

  function startNewPaymentMethod() {
    setPaymentDraft({
      id: createUUID(),
      name: '',
      isCash: false,
      enabled: true,
      isDefault: false,
      sortOrder: (paymentMethods.at(-1)?.sortOrder ?? 0) + 1,
    });
  }

  function startEditPaymentMethod(pm) {
    setPaymentDraft({ ...pm });
  }

  async function savePaymentMethod() {
    if (!paymentDraft) return;
    const name = String(paymentDraft.name ?? '').trim();
    if (!name) return;
    const payload = {
      ...paymentDraft,
      name,
      isCash: !!paymentDraft.isCash,
      enabled: !!paymentDraft.enabled,
      isDefault: !!paymentDraft.isDefault,
      sortOrder: Number.isFinite(Number(paymentDraft.sortOrder)) ? Number(paymentDraft.sortOrder) : 9999,
    };
    await db.paymentMethods.put(payload);
    setPaymentDraft(null);
    await load();
    toast.show(t('admin.paySaved'), 'success');
  }

  async function deletePaymentMethod(id) {
    const ok = window.confirm(t('admin.payDeleteConfirm'));
    if (!ok) return;
    await db.paymentMethods.delete(id);
    await load();
  }

  const failed = (e) => { console.error(e); toast.show(t('admin.err.saveFailed'), 'error'); };
  const isExisting = paymentMethods.some((m) => m.id === paymentDraft?.id);

  return (
    <div>
      <Button block leftIcon={<Plus size={icon.button} />} onClick={startNewPaymentMethod}>{t('admin.payNew')}</Button>
      <div style={{ ...kit.caption, margin: '8px 0 4px' }}>{t('admin.payHint')}</div>
      {paymentMethods.map((pm) => {
        const Icon = pm.isCash ? Banknote : Smartphone;
        return (
          <div key={pm.id} style={{ ...kit.split, ...kit.row }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <Icon size={icon.nav} color={ui.green} style={{ flexShrink: 0 }} />
              <span>
                <b style={{ fontSize: 16 }}>{pm.name}</b>
                <span style={{ ...kit.caption, display: 'block' }}>{t(pm.enabled ? 'admin.payOn' : 'admin.payOff')}{pm.isCash ? `・${t('admin.payCash')}` : ''}</span>
              </span>
            </span>
            <span style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              <Button variant="secondary" size="sm" onClick={() => startEditPaymentMethod(pm)}>{t('common.edit')}</Button>
              <Button variant="destructive" size="sm" onClick={() => deletePaymentMethod(pm.id).catch(failed)}>{t('common.delete')}</Button>
            </span>
          </div>
        );
      })}

      {paymentDraft ? (
        <Sheet
          title={t(isExisting ? 'admin.payEdit' : 'admin.payNew')} onClose={() => setPaymentDraft(null)} backdropClose={false}
          footer={<Button variant="cta" size="lg" block disabled={!paymentDraft.name.trim()} onClick={() => savePaymentMethod().catch(failed)}>{t('admin.save')}</Button>}
        >
          <label style={kit.label}>{t('admin.payName')}
            <input value={paymentDraft.name} onChange={(e) => setPaymentDraft((prev) => ({ ...prev, name: e.target.value }))} placeholder={t('admin.payNamePlaceholder')} style={kit.input} />
          </label>
          <label style={{ ...kit.check, marginTop: 10 }}>
            <input type="checkbox" checked={!!paymentDraft.enabled} onChange={(e) => setPaymentDraft((prev) => ({ ...prev, enabled: e.target.checked }))} style={kit.checkbox} />{t('admin.payEnabled')}
          </label>
          <label style={kit.check}>
            <input type="checkbox" checked={!!paymentDraft.isCash} onChange={(e) => setPaymentDraft((prev) => ({ ...prev, isCash: e.target.checked }))} style={kit.checkbox} />
            <span>{t('admin.payIsCash')}<span style={{ ...kit.caption, display: 'block' }}>{t('admin.payIsCashHint')}</span></span>
          </label>
        </Sheet>
      ) : null}
    </div>
  );
}
