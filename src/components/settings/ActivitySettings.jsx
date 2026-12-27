import { useEffect, useMemo, useState } from 'react';
import { Gift, Plus } from 'lucide-react';
import db, { createUUID, normalizeStockInput } from '../../db.js';
import Button from '../Button.jsx';
import ColorPicker from '../ColorPicker.jsx';
import EmptyState from '../EmptyState.jsx';
import Segmented from '../Segmented.jsx';
import Sheet from '../Sheet.jsx';
import SlotEditor from '../SlotEditor.jsx';
import { t, tf } from '../../i18n/t.js';
import { useRegion } from '../../lib/useRegion.js';
import { minFillPrice } from '../../lib/promo.js';
import { makeEmptySlot } from '../../lib/slots.js';
import { PRODUCT_COLOR_PRESETS as COLOR_PRESETS, icon, kit } from '../../lib/uiPalette.js';

const isArchivedProduct = (p) => !!p?.archived;

/** 活動設定：滿額禮／合購折扣／套組活動。target.productId：從庫存頁點套組進來，直接打開那個套組 */
export default function ActivitySettings({ products, refreshProducts, toast, target }) {
  const { price, symbol } = useRegion();
  const [bonusRules, setBonusRules] = useState([]);
  const [categories, setCategories] = useState([]);
  const [bonusDraft, setDraftState] = useState(null);
  const [error, setError] = useState('');

  function setBonusDraft(next) {
    setError('');
    setDraftState(next);
  }

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const singles = useMemo(() => products
    .filter((p) => !isArchivedProduct(p) && (p.type ?? 'single') === 'single')
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''))), [products]);
  const activeSingleProductIds = useMemo(() => new Set(singles.map((p) => p.id)), [singles]);

  async function load() {
    const [rules, cats] = await Promise.all([db.bonusRules.orderBy('sortOrder').toArray(), db.categories.orderBy('sortOrder').toArray()]);
    setBonusRules(rules);
    setCategories(cats);
    return rules;
  }

  async function refresh() {
    await refreshProducts();
    await load();
  }

  useEffect(() => {
    Promise.resolve().then(load).then((rules) => {
      if (!target?.productId) return;
      const rule = rules.find((r) => r.triggerType === 'bundle' && r.productId === target.productId);
      if (rule) startEditBonusRule(rule);
    }).catch((e) => console.error(e));
    // 只在打開這一頁時跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function emptyActivityDraft(kind) {
    const nextSortOrder = (bonusRules.at(-1)?.sortOrder ?? 0) + 1;
    const base = { id: createUUID(), kind, isExisting: false, name: '', enabled: true, exclusiveGroup: '', sortOrder: nextSortOrder };
    if (kind === 'combo') {
      return { ...base, slots: [makeEmptySlot('qty')], rewardType: 'price', comboPrice: 0, bonusText: '' };
    }
    if (kind === 'bundle') {
      return {
        ...base,
        bundle: {
          productId: createUUID(), price: 0, stock: null, categoryIds: [],
          color: COLOR_PRESETS[0], imageUrl: null, bundleSlots: [makeEmptySlot('pickQty')],
        },
      };
    }
    return { ...base, categoryId: null, triggerAmount: 0, bonusText: '' };
  }

  function startNewBonusRule(kind = 'amount') {
    setBonusDraft(emptyActivityDraft(kind));
  }

  function changeActivityKind(kind) {
    setBonusDraft((prev) => {
      if (!prev || prev.isExisting || prev.kind === kind) return prev;
      return { ...emptyActivityDraft(kind), id: prev.id, name: prev.name, sortOrder: prev.sortOrder };
    });
  }

  function startEditBonusRule(rule) {
    const kind = rule.triggerType === 'bundle' ? 'bundle' : rule.triggerType === 'combo' ? 'combo' : 'amount';
    const base = {
      id: rule.id, kind, isExisting: true,
      name: rule.name ?? '', enabled: rule.enabled !== false,
      exclusiveGroup: rule.exclusiveGroup ?? '', sortOrder: rule.sortOrder ?? 9999,
    };
    if (kind === 'combo') {
      setBonusDraft({
        ...base,
        slots: (rule.slots ?? []).map((s) => ({ ...s })),
        rewardType: rule.rewardType === 'price' ? 'price' : 'gift',
        comboPrice: rule.comboPrice ?? 0,
        bonusText: rule.bonusText ?? '',
      });
      return;
    }
    if (kind === 'bundle') {
      const product = productsById.get(rule.productId) ?? null;
      setBonusDraft({
        ...base,
        name: product?.name ?? rule.name ?? '',
        bundle: {
          productId: rule.productId,
          price: product?.price ?? 0,
          stock: typeof product?.stock === 'number' ? product.stock : null,
          categoryIds: product?.categoryIds ?? [],
          color: product?.color ?? COLOR_PRESETS[0],
          imageUrl: product?.imageUrl ?? null,
          bundleSlots: (product?.bundleSlots ?? []).map((s) => ({ ...s })),
        },
      });
      return;
    }
    setBonusDraft({
      ...base,
      categoryId: rule.categoryId ?? null,
      triggerAmount: rule.triggerAmount ?? 0,
      bonusText: rule.bonusText ?? '',
    });
  }

  function slotsValid(slots, qtyKey) {
    return Array.isArray(slots) && slots.length > 0
      && slots.every((s) => (parseInt(s[qtyKey], 10) || 0) >= 1 && Array.isArray(s.poolProductIds) && s.poolProductIds.length > 0);
  }

  /** 內容物被封存或刪除 → 活動列表標「內容物失效」 */
  function ruleHasInvalidComponents(rule) {
    const poolBad = (slots) => (slots ?? []).some((s) => (s.poolProductIds ?? []).some((id) => !activeSingleProductIds.has(id)));
    if (rule.triggerType === 'combo') return poolBad(rule.slots);
    if (rule.triggerType === 'bundle') {
      const p = productsById.get(rule.productId);
      if (!p || isArchivedProduct(p)) return true;
      return poolBad(p.bundleSlots);
    }
    return false;
  }

  function describeRule(rule) {
    if (rule.triggerType === 'bundle') {
      const p = productsById.get(rule.productId);
      const slots = (p?.bundleSlots ?? []).map((s) => `${s.label || t('bundle.contents')}×${s.pickQty ?? 1}`).join('、');
      return { typeLabel: t('admin.type.bundle'), detail: `${price(p?.price)}・${slots || '—'}`, text: '' };
    }
    if (rule.triggerType === 'combo') {
      const slots = (rule.slots ?? []).map((s) => `${s.label || t('bundle.contents')}×${s.qty ?? 1}`).join('＋');
      const mode = rule.rewardType === 'price' ? `${t('admin.rewardPrice')} ${price(rule.comboPrice)}` : t('admin.rewardGift');
      return { typeLabel: t('admin.type.combo'), detail: `${slots || '—'}・${mode}`, text: rule.rewardType === 'price' ? '' : (rule.bonusText ?? '') };
    }
    const cat = rule.categoryId ? (categories.find((c) => c.id === rule.categoryId)?.name ?? '') : t('admin.amountAll');
    return { typeLabel: t('admin.type.amount'), detail: tf('admin.amountDetail', { cat, price: price(rule.triggerAmount) }), text: rule.bonusText ?? '' };
  }

  const comboNotCheaper = useMemo(() => {
    if (!bonusDraft || bonusDraft.kind !== 'combo' || bonusDraft.rewardType !== 'price') return false;
    const min = minFillPrice(bonusDraft.slots, productsById);
    return min !== null && Number(bonusDraft.comboPrice) >= min;
  }, [bonusDraft, productsById]);

  async function saveBonusRule() {
    if (!bonusDraft) return;
    const name = String(bonusDraft.name ?? '').trim();
    if (!name) {
      setError(t('admin.err.name'));
      return;
    }
    const common = {
      id: bonusDraft.id,
      name,
      enabled: !!bonusDraft.enabled,
      exclusiveGroup: String(bonusDraft.exclusiveGroup ?? '').trim() || null,
      sortOrder: Number.isFinite(Number(bonusDraft.sortOrder)) ? Number(bonusDraft.sortOrder) : 9999,
    };

    if (bonusDraft.kind === 'amount') {
      if (!Number.isFinite(Number(bonusDraft.triggerAmount)) || Number(bonusDraft.triggerAmount) <= 0) {
        setError(t('admin.err.threshold'));
        return;
      }
      if (!String(bonusDraft.bonusText ?? '').trim()) {
        setError(t('admin.err.bonusText'));
        return;
      }
      await db.bonusRules.put({
        ...common,
        triggerType: 'amount',
        categoryId: bonusDraft.categoryId || null,
        triggerAmount: Math.max(0, parseInt(bonusDraft.triggerAmount, 10) || 0),
        bonusText: String(bonusDraft.bonusText).trim(),
      });
    } else if (bonusDraft.kind === 'combo') {
      const slots = (bonusDraft.slots ?? []).map((s) => ({
        id: s.id ?? createUUID(), label: String(s.label ?? '').trim(),
        qty: Math.max(1, parseInt(s.qty, 10) || 1), poolProductIds: [...new Set(s.poolProductIds ?? [])],
      }));
      if (!slotsValid(slots, 'qty')) {
        setError(t('admin.err.slots'));
        return;
      }
      const isPrice = bonusDraft.rewardType === 'price';
      const totalQty = slots.reduce((s, x) => s + x.qty, 0);
      if (isPrice && totalQty < 2) {
        setError(t('admin.err.comboQty'));
        return;
      }
      const comboPrice = Math.max(0, parseInt(bonusDraft.comboPrice, 10) || 0);
      if (isPrice && (!Number.isFinite(Number(bonusDraft.comboPrice)) || Number(bonusDraft.comboPrice) < 0)) {
        setError(t('admin.err.comboPrice'));
        return;
      }
      if (!isPrice && !String(bonusDraft.bonusText ?? '').trim()) {
        setError(t('admin.err.bonusText'));
        return;
      }
      await db.bonusRules.put({
        ...common,
        triggerType: 'combo',
        slots,
        rewardType: isPrice ? 'price' : 'gift',
        comboPrice: isPrice ? comboPrice : null,
        bonusText: String(bonusDraft.bonusText ?? '').trim(),
      });
    } else if (bonusDraft.kind === 'bundle') {
      const b = bonusDraft.bundle;
      const price = parseInt(b.price, 10);
      if (!Number.isFinite(price) || price < 0) {
        setError(t('admin.err.bundlePrice'));
        return;
      }
      const bundleSlots = (b.bundleSlots ?? []).map((s) => ({
        id: s.id ?? createUUID(), label: String(s.label ?? '').trim(),
        pickQty: Math.max(1, parseInt(s.pickQty, 10) || 1),
        poolProductIds: [...new Set(s.poolProductIds ?? [])].filter((id) => activeSingleProductIds.has(id) || productsById.has(id)),
        allowDuplicate: s.allowDuplicate !== false,
      }));
      if (!slotsValid(bundleSlots, 'pickQty')) {
        setError(t('admin.err.slots'));
        return;
      }
      // 套組商品與活動規則包在同一個 transaction
      await db.transaction('rw', db.products, db.bonusRules, async () => {
        const existing = await db.products.get(b.productId);
        await db.products.put({
          ...(existing ?? { isNew: false, archived: false }),
          id: b.productId,
          name,
          price,
          stock: b.stock === '' || b.stock === null ? null : normalizeStockInput(b.stock),
          categoryIds: b.categoryIds ?? [],
          color: b.color || COLOR_PRESETS[0],
          imageUrl: b.imageUrl ?? null,
          type: 'bundle',
          bundleSlots,
        });
        await db.bonusRules.put({
          ...common,
          exclusiveGroup: null,
          triggerType: 'bundle',
          productId: b.productId,
        });
      });
    }

    setBonusDraft(null);
    await refresh();
    toast.show(t('admin.activitySaved'), 'success');
  }

  async function deleteBonusRule(rule) {
    if (rule.triggerType === 'bundle') {
      if (!window.confirm(t('admin.bundleDeleteConfirm1'))) return;
      if (!window.confirm(t('admin.bundleDeleteConfirm2'))) return;
      const txs = await db.transactions.toArray();
      const hasHistory = txs.some((tx) => (tx.items ?? []).some((it) => it.productId === rule.productId));
      await db.transaction('rw', db.products, db.bonusRules, async () => {
        if (hasHistory) {
          // 有歷史交易：改成封存，不刪除（報表還對得到名稱）
          await db.products.update(rule.productId, { archived: true });
          await db.bonusRules.update(rule.id, { enabled: false });
        } else {
          await db.products.delete(rule.productId);
          await db.bonusRules.delete(rule.id);
        }
      });
      await refresh();
      toast.show(hasHistory ? t('admin.bundleArchivedInstead') : t('admin.activityDeleted'));
      return;
    }
    if (!window.confirm(t('admin.activityDeleteConfirm'))) return;
    await db.bonusRules.delete(rule.id);
    await refresh();
    toast.show(t('admin.activityDeleted'));
  }

  const patch = (p) => setBonusDraft((prev) => ({ ...prev, ...p }));
  const patchBundle = (p) => setBonusDraft((prev) => ({ ...prev, bundle: { ...prev.bundle, ...p } }));
  const failed = (e) => { console.error(e); setError(t('admin.err.saveFailed')); toast.show(t('admin.err.saveFailed'), 'error'); };
  const d = bonusDraft;

  return (
    <div>
      <Button block leftIcon={<Plus size={icon.button} />} onClick={() => startNewBonusRule('amount')}>{t('admin.newActivity')}</Button>
      <div style={{ ...kit.caption, margin: '8px 0 4px' }}>{t('admin.activitySubtitle')}</div>

      {bonusRules.length === 0 ? <EmptyState icon={Gift} title={t('admin.noActivities')} subtitle={t('admin.noActivitiesHint')} /> : null}
      {bonusRules.map((r) => {
        const info = describeRule(r);
        return (
          <div key={r.id} style={kit.row}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <b style={{ fontSize: 16 }}>{r.name}</b>
              <span style={kit.tag('soft')}>{info.typeLabel}</span>
              {r.enabled === false ? <span style={kit.tag('grey')}>{t('admin.disabled')}</span> : null}
              {ruleHasInvalidComponents(r) ? <span style={kit.tag('warn')}>{t('admin.invalidComponents')}</span> : null}
            </div>
            <div style={{ ...kit.caption, marginTop: 4 }}>{info.detail}</div>
            {info.text ? <div style={{ marginTop: 2 }}>{info.text}</div> : null}
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <Button variant="secondary" size="sm" onClick={() => startEditBonusRule(r)}>{t('common.edit')}</Button>
              <Button variant="destructive" size="sm" onClick={() => deleteBonusRule(r).catch(failed)}>{t('common.delete')}</Button>
            </div>
          </div>
        );
      })}

      {d ? (
        <Sheet
          title={d.isExisting ? t('admin.editActivity') : t('admin.newActivity')} onClose={() => setBonusDraft(null)} backdropClose={false}
          footer={(
            <>
              {error ? <div style={{ ...kit.notice('error'), marginBottom: 10 }} role="alert">{error}</div> : null}
              <Button variant="cta" size="lg" block onClick={() => saveBonusRule().catch(failed)}>{t('admin.saveActivity')}</Button>
            </>
          )}
        >
          {d.isExisting ? null : (
            <Segmented value={d.kind} onChange={changeActivityKind} items={['amount', 'combo', 'bundle'].map((k) => ({ key: k, label: t(`admin.type.${k}`) }))} />
          )}
          <label style={{ ...kit.label, marginTop: 12 }}>{t(d.kind === 'bundle' ? 'admin.bundleName' : 'admin.activityName')}
            <input value={d.name} onChange={(e) => patch({ name: e.target.value })} style={kit.input} />
          </label>
          <label style={{ ...kit.check, marginTop: 6 }}>
            <input type="checkbox" checked={!!d.enabled} onChange={(e) => patch({ enabled: e.target.checked })} style={kit.checkbox} />{t('admin.enabled')}
          </label>

          {d.kind === 'amount' ? (
            <div style={{ display: 'flex', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
              <label style={{ ...kit.label, flex: '1 1 130px', minWidth: 0 }}>{t('admin.amountCategory')}
                <select value={d.categoryId ?? ''} onChange={(e) => patch({ categoryId: e.target.value || null })} style={kit.input}>
                  <option value="">{t('admin.amountAll')}</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label style={{ ...kit.label, flex: '1 1 130px', minWidth: 0 }}>{tf('admin.amountThreshold', { symbol })}
                <input type="number" inputMode="numeric" min={1} value={d.triggerAmount} onChange={(e) => patch({ triggerAmount: e.target.value })} style={kit.input} />
              </label>
            </div>
          ) : null}

          {d.kind === 'combo' ? (
            <>
              <div style={{ ...kit.label, margin: '14px 0 6px' }}>{t('admin.comboContents')}</div>
              <SlotEditor slots={d.slots} onChange={(slots) => patch({ slots })} products={singles} categories={categories} qtyKey="qty" />
              <div style={{ ...kit.label, margin: '14px 0 6px' }}>{t('admin.rewardType')}</div>
              <Segmented value={d.rewardType} onChange={(rewardType) => patch({ rewardType })} items={[{ key: 'price', label: t('admin.rewardPrice') }, { key: 'gift', label: t('admin.rewardGift') }]} />
              {d.rewardType === 'price' ? (
                <div style={{ display: 'flex', marginTop: 14 }}>
              <label style={{ ...kit.label, flex: '1 1 130px', minWidth: 0 }}>{tf('admin.comboPrice', { symbol })}
                <input type="number" inputMode="numeric" min={0} value={d.comboPrice} onChange={(e) => patch({ comboPrice: e.target.value })} style={kit.input} />
              </label>
                </div>
              ) : null}
              {comboNotCheaper ? <div style={{ ...kit.notice('warn'), marginTop: 8 }}>{t('admin.comboNotCheaper')}</div> : null}
            </>
          ) : null}

          {d.kind === 'amount' || (d.kind === 'combo' && d.rewardType === 'gift') ? (
            <label style={{ ...kit.label, marginTop: 14 }}>{t('admin.bonusText')}
              <input value={d.bonusText} onChange={(e) => patch({ bonusText: e.target.value })} style={kit.input} />
            </label>
          ) : null}
          {d.kind === 'bundle' ? null : (
            <label style={{ ...kit.label, marginTop: 14 }}>{t('admin.exclusiveGroup')}
              <input value={d.exclusiveGroup} onChange={(e) => patch({ exclusiveGroup: e.target.value })} style={kit.input} />
              <span style={{ ...kit.caption, display: 'block', marginTop: 4 }}>{t('admin.exclusiveGroupHint')}</span>
            </label>
          )}

          {d.kind === 'bundle' ? (
            <>
              <div style={{ display: 'flex', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
              <label style={{ ...kit.label, flex: '1 1 130px', minWidth: 0 }}>{tf('admin.bundlePrice', { symbol })}
                <input type="number" inputMode="numeric" min={0} value={d.bundle.price} onChange={(e) => patchBundle({ price: e.target.value })} style={kit.input} />
              </label>
              <label style={{ ...kit.label, flex: '1 1 130px', minWidth: 0 }}>{t('admin.bundleStock')}
                <input
                  type="number" inputMode="numeric" min={0} value={d.bundle.stock ?? ''} placeholder={t('admin.stockPlaceholder')}
                  onChange={(e) => patchBundle({ stock: e.target.value === '' ? null : parseInt(e.target.value, 10) })} style={kit.input}
                />
              </label>
              </div>
              <div style={{ ...kit.label, margin: '14px 0 6px' }}>{t('admin.bundleContents')}</div>
              <SlotEditor slots={d.bundle.bundleSlots} onChange={(bundleSlots) => patchBundle({ bundleSlots })} products={singles} categories={categories} qtyKey="pickQty" />
              <div style={{ ...kit.label, margin: '14px 0 6px' }}>{t('admin.categoryLabel')}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {categories.map((c) => {
                  const cur = d.bundle.categoryIds ?? [];
                  const on = cur.includes(c.id);
                  return <button key={c.id} type="button" aria-pressed={on} style={kit.chip(on)} onClick={() => patchBundle({ categoryIds: on ? cur.filter((id) => id !== c.id) : [...cur, c.id] })}>{c.name}</button>;
                })}
              </div>
              <div style={{ ...kit.label, marginTop: 14 }}>{t('admin.colorLabel')}</div>
              <ColorPicker value={d.bundle.color} onChange={(color) => patchBundle({ color })} />
            </>
          ) : null}
        </Sheet>
      ) : null}
    </div>
  );
}
