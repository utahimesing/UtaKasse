import { useEffect, useRef, useState } from 'react';
import { Camera, Plus, X } from 'lucide-react';
import db, { createUUID, normalizeStockInput } from '../db.js';
import Button from './Button.jsx';
import ColorPicker from './ColorPicker.jsx';
import ProductImage from './ProductImage.jsx';
import Sheet from './Sheet.jsx';
import { t, tf } from '../i18n/t.js';
import { fileToDataUrl, validateImageFile } from '../lib/image.js';
import { reservedQtyOf } from '../lib/inventory.js';
import { useRegion } from '../lib/useRegion.js';
import { PRODUCT_COLOR_PRESETS as COLOR_PRESETS, icon, kit, radius } from '../lib/uiPalette.js';

function initialDraft(product) {
  return {
    id: product?.id ?? createUUID(),
    name: product?.name ?? '',
    price: product?.price ?? '',
    stock: typeof product?.stock === 'number' ? product.stock : null,
    categoryIds: product?.categoryIds ?? [],
    color: product?.color ?? COLOR_PRESETS[0],
    imageUrl: product?.imageUrl ?? null,
    isNew: !!product?.isNew,
    archived: !!product?.archived,
  };
}

/** 新增／編輯商品。product 是 null＝新增 */
export default function ProductForm({ product, reservations, refreshProducts, toast, onClose }) {
  const { symbol } = useRegion();
  const [draft, setDraft] = useState(() => initialDraft(product));
  const [categories, setCategories] = useState([]);
  const [newCategory, setNewCategory] = useState('');
  const [managing, setManaging] = useState(false); // 正在管理類別（顯示刪除）
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const photoRef = useRef(null);

  const set = (patch) => { setError(''); setDraft((prev) => ({ ...prev, ...patch })); };
  const reserved = product ? reservedQtyOf(product.id, reservations) : 0;

  useEffect(() => {
    db.categories.orderBy('sortOrder').toArray().then(setCategories).catch((e) => console.error(e));
  }, []);

  function toggleCategory(catId) {
    set({ categoryIds: draft.categoryIds.includes(catId) ? draft.categoryIds.filter((id) => id !== catId) : [...draft.categoryIds, catId] });
  }

  async function createCategoryFromName(name) {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const existing = categories.find((c) => c.name === trimmed);
    if (existing) return existing.id;

    const usedColors = new Set(categories.map((c) => c.color));
    const nextColor = COLOR_PRESETS.find((c) => !usedColors.has(c)) ?? COLOR_PRESETS[categories.length % COLOR_PRESETS.length];
    const cat = {
      id: createUUID(),
      name: trimmed,
      color: nextColor,
      sortOrder: categories.length + 1,
      createdAt: Date.now(),
    };
    await db.categories.add(cat);
    setCategories((prev) => [...prev, cat]);
    await refreshProducts();
    return cat.id;
  }

  async function deleteCategory(catId) {
    const cat = categories.find((c) => c.id === catId);
    if (!cat) return;
    const ok = window.confirm(tf('admin.categoryDeleteConfirm', { name: cat.name }));
    if (!ok) return;

    await db.transaction('rw', db.categories, db.products, db.bonusRules, async () => {
      await db.categories.delete(catId);

      const allProducts = await db.products.toArray();
      const touchedProducts = allProducts.filter((p) => Array.isArray(p.categoryIds) && p.categoryIds.includes(catId));
      if (touchedProducts.length > 0) {
        await db.products.bulkPut(
          touchedProducts.map((p) => ({
            ...p,
            categoryIds: (p.categoryIds ?? []).filter((id) => id !== catId),
          })),
        );
      }

      const rules = await db.bonusRules.toArray();
      const touchedRules = rules.filter((r) => r.categoryId === catId);
      if (touchedRules.length > 0) {
        await db.bonusRules.bulkPut(
          touchedRules.map((r) => ({
            ...r,
            categoryId: null,
          })),
        );
      }
    });

    setDraft((prev) => {
      return {
        ...prev,
        categoryIds: (prev.categoryIds ?? []).filter((id) => id !== catId),
      };
    });
    setCategories((prev) => prev.filter((c) => c.id !== catId));
    await refreshProducts();
    toast.show(t('admin.categoryDeleted'));
  }

  async function addCategory() {
    const id = await createCategoryFromName(newCategory);
    if (!id) return;
    setDraft((prev) => ({ ...prev, categoryIds: [...new Set([...prev.categoryIds, id])] }));
    setNewCategory('');
  }

  async function pickPhoto(file) {
    const check = validateImageFile(file);
    if (!check.ok) {
      setError(check.reason);
      return;
    }
    set({ imageUrl: await fileToDataUrl(file, { maxDimension: 1024, quality: 0.85, outputMime: 'image/jpeg' }) });
  }

  async function save() {
    if (saving) return;
    const name = draft.name.trim();
    if (!name) {
      setError(t('admin.err.productName'));
      return;
    }
    const payload = {
      ...draft,
      name,
      price: Math.max(0, parseInt(draft.price, 10) || 0),
      stock: draft.stock === null ? null : normalizeStockInput(draft.stock),
    };
    setSaving(true);
    try {
      if (product) {
        // 庫存沒改就不寫，避免用開表單時的數字蓋掉之後的變動
        if (payload.stock === (product.stock ?? null)) delete payload.stock;
        await db.products.update(product.id, payload);
      }
      else await db.products.add({ ...payload, type: 'single' });
    } catch (e) {
      console.error(e);
      setError(t('admin.err.saveFailed'));
      setSaving(false);
      return;
    }
    toast.show(t(!product ? 'admin.productAdded' : payload.archived && !product.archived ? 'admin.productArchived' : 'admin.productSaved'), 'success');
    onClose();
    await refreshProducts().catch((e) => console.error(e));
  }

  return (
    <Sheet
      title={product ? t('admin.editTitle') : t('admin.addTitle')} onClose={onClose} closeDisabled={saving} backdropClose={false}
      footer={(
        <>
          {error ? <div style={{ ...kit.notice('error'), marginBottom: 10 }} role="alert">{error}</div> : null}
          <Button variant="cta" size="lg" block loading={saving} onClick={save}>{t('admin.save')}</Button>
        </>
      )}
    >
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <ProductImage product={draft} ratio="1 / 1" style={{ width: 96, flexShrink: 0, borderRadius: radius.lg }} />
        <div style={{ display: 'grid', gap: 8 }}>
          <input
            ref={photoRef} type="file" accept="image/*" style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) pickPhoto(file).catch((err) => { console.error(err); setError(t('admin.err.photo')); });
            }}
          />
          <Button variant="secondary" size="sm" leftIcon={<Camera size={icon.button} />} onClick={() => photoRef.current?.click()}>
            {draft.imageUrl ? t('admin.changePhoto') : t('admin.tapUpload')}
          </Button>
          {draft.imageUrl ? <Button variant="destructive" size="sm" onClick={() => set({ imageUrl: null })}>{t('admin.deleteImage')}</Button> : null}
        </div>
      </div>

      <label style={{ ...kit.label, marginTop: 16 }}>{t('admin.nameLabel')}
        <input value={draft.name} onChange={(e) => set({ name: e.target.value })} style={kit.input} />
      </label>
      <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
        <label style={{ ...kit.label, flex: 1, minWidth: 0 }}>{tf('admin.priceLabel', { symbol })}
          <input type="number" inputMode="numeric" min={0} value={draft.price} placeholder="0" onChange={(e) => set({ price: e.target.value })} style={kit.input} />
        </label>
        <label style={{ ...kit.label, flex: 1, minWidth: 0 }}>{t('admin.stockLabel')}
          <input
            type="number" inputMode="numeric" min={0} value={draft.stock ?? ''} placeholder={t('admin.stockPlaceholder')}
            onChange={(e) => set({ stock: e.target.value === '' ? null : parseInt(e.target.value, 10) })} style={kit.input}
          />
        </label>
      </div>
      <div style={{ ...kit.caption, marginTop: 6 }}>{reserved > 0 ? tf('admin.stockHintReserved', { n: reserved }) : t('admin.stockHint')}</div>

      <div style={{ ...kit.split, marginTop: 14 }}>
        <span style={kit.label}>{t('admin.categoryLabel')}</span>
        {categories.length > 0 ? (
          <button type="button" aria-pressed={managing} onClick={() => setManaging((v) => !v)} style={{ ...kit.iconBtn, width: 'auto', padding: '0 4px', fontWeight: 700, fontSize: 14, textDecoration: 'underline' }}>
            {managing ? t('admin.manageDone') : t('admin.manageCategory')}
          </button>
        ) : null}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {categories.map((c) => (managing ? (
          <button key={c.id} type="button" style={kit.chip(false)} aria-label={tf('admin.categoryDelete', { name: c.name })} onClick={() => deleteCategory(c.id).catch((e) => console.error(e))}>{c.name}<X size={icon.inline} /></button>
        ) : (
          <button key={c.id} type="button" aria-pressed={draft.categoryIds.includes(c.id)} style={kit.chip(draft.categoryIds.includes(c.id))} onClick={() => toggleCategory(c.id)}>{c.name}</button>
        )))}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder={t('admin.categoryPlaceholder')} aria-label={t('admin.addCategory')} style={{ ...kit.input, marginTop: 0 }} />
        <Button variant="secondary" style={{ flexShrink: 0 }} leftIcon={<Plus size={icon.button} />} disabled={!newCategory.trim()} onClick={() => addCategory().catch((e) => console.error(e))}>{t('admin.add')}</Button>
      </div>

      <div style={{ ...kit.label, marginTop: 16 }}>{t('admin.colorLabel')}</div>
      <ColorPicker value={draft.color} onChange={(color) => set({ color })} />

      <label style={{ ...kit.check, marginTop: 8 }}>
        <input type="checkbox" checked={draft.isNew} onChange={(e) => set({ isNew: e.target.checked })} style={kit.checkbox} />{t('admin.newBadgeLabel')}
      </label>
      <label style={kit.check}>
        <input type="checkbox" checked={draft.archived} onChange={(e) => set({ archived: e.target.checked })} style={kit.checkbox} />
        <span>{t('admin.archivedLabel')}<span style={{ ...kit.caption, display: 'block' }}>{t('admin.archivedHint')}</span></span>
      </label>
    </Sheet>
  );
}
