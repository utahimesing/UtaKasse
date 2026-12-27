import { useMemo, useRef, useState } from 'react';
import { ArrowUpDown, GripVertical, Plus } from 'lucide-react';
import db, { createUUID, normalizeStockInput } from '../db.js';
import Button from '../components/Button.jsx';
import Disclosure from '../components/Disclosure.jsx';
import EmptyState from '../components/EmptyState.jsx';
import FilePickerButton from '../components/FilePickerButton.jsx';
import ProductForm from '../components/ProductForm.jsx';
import ProductImage from '../components/ProductImage.jsx';
import Toast from '../components/Toast.jsx';
import { t, tf } from '../i18n/t.js';
import { buildCsvParseError, hasRequiredFields, parseCleanCsv, pickField, readCsvFileWithEncoding, withBom } from '../lib/csvImport.js';
import { safeImageSrc } from '../lib/imageSource.js';
import { LOW_STOCK, availableOf, describeBuyers, reservedQtyOf } from '../lib/inventory.js';
import { useRegion } from '../lib/useRegion.js';
import { useToast } from '../lib/useToast.js';
import { PRODUCT_COLOR_PRESETS as COLOR_PRESETS, border, icon, kit, radius, ui } from '../lib/uiPalette.js';

function parseBool(v) {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').toLowerCase().trim();
  return s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'on';
}

function compareProductSortOrder(a, b) {
  const aOrder = a.sortOrder;
  const bOrder = b.sortOrder;
  const aHasOrder = aOrder != null && Number.isFinite(Number(aOrder));
  const bHasOrder = bOrder != null && Number.isFinite(Number(bOrder));
  if (aHasOrder && bHasOrder && aOrder !== bOrder) return aOrder - bOrder;
  if (aHasOrder !== bHasOrder) return aHasOrder ? -1 : 1;
  return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'zh-Hant');
}

const isLow = (available) => available !== null && available <= LOW_STOCK;

/** 在庫長條：墨綠＝可賣，橘＝預購保留 */
function StockBar({ onHand, reserved }) {
  const full = Math.max(onHand, reserved, 10);
  const held = Math.min(onHand, reserved);
  return (
    <span style={{ display: 'flex', height: 10, marginTop: 6, borderRadius: 5, overflow: 'hidden', background: ui.fill }}>
      <span style={{ width: `${((onHand - held) / full) * 100}%`, background: ui.green }} />
      <span style={{ width: `${(held / full) * 100}%`, background: ui.orange }} />
    </span>
  );
}

function StockRow({ product, reservations }) {
  const { price } = useRegion();
  const available = availableOf(product, reservations);
  const reserved = reservedQtyOf(product.id, reservations);
  const over = available !== null && available < 0;
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
      <ProductImage product={product} ratio="1 / 1" letterSize={20} style={{ width: 52, flexShrink: 0, borderRadius: radius.md }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={kit.split}>
          <b style={{ fontSize: 16, wordBreak: 'break-word' }}>
            {product.type === 'bundle' ? <span style={{ ...kit.tag(), marginRight: 6 }}>{t('sales.bundleBadge')}</span> : null}{product.name}
          </b>
          <span style={{ whiteSpace: 'nowrap', color: isLow(available) ? ui.low : ui.ink }}>
            {available === null ? t('stock.unlimited') : available <= 0 ? <b>{t(reserved > 0 && product.stock > 0 ? 'product.allReserved' : 'product.soldOut')}</b> : <>{t('product.available')} <b style={{ fontSize: 19 }}>{available}</b></>}
          </span>
        </span>
        {available === null ? null : <StockBar onHand={product.stock} reserved={reserved} />}
        <span style={{ ...kit.caption, display: 'block', marginTop: 4, ...(over ? { color: ui.red, fontWeight: 700 } : null) }}>
          {price(product.price)}
          {available === null ? '' : `・${tf('stock.onHand', { n: product.stock })}`}
          {over ? `・${tf('stock.over', { n: -available })}` : reserved > 0 ? `・${tf('stock.reserved', { n: reserved, who: describeBuyers(product.id, reservations) })}` : ''}
        </span>
      </span>
    </span>
  );
}

/** 調整順序：按住右邊握把拖曳。收銀台的商品照這個順序排 */
function SortableList({ products, reservations, onReorder }) {
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const dragStateRef = useRef({ active: false, productId: null });
  const dragOverIdRef = useRef(null);

  function beginDrag(e, productId) {
    e.stopPropagation();
    e.preventDefault();
    dragStateRef.current = { active: true, productId };
    dragOverIdRef.current = productId;
    setDraggingId(productId);
    setDragOverId(productId);

    function handlePointerMove(ev) {
      if (!dragStateRef.current.active) return;
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const target = el?.closest('[data-product-id]');
      const overId = target?.getAttribute('data-product-id');
      if (overId) {
        dragOverIdRef.current = overId;
        setDragOverId(overId);
      }
    }

    function endDrag() {
      if (!dragStateRef.current.active) return;
      const fromId = dragStateRef.current.productId;
      const toId = dragOverIdRef.current;
      dragStateRef.current = { active: false, productId: null };
      setDraggingId(null);
      setDragOverId(null);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      if (fromId && toId && fromId !== toId) {
        onReorder(fromId, toId);
      }
    }

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  }

  return products.map((p) => (
    <div
      key={p.id} data-product-id={p.id}
      style={{
        ...kit.row, display: 'flex', alignItems: 'center', gap: 8, opacity: draggingId === p.id ? 0.5 : 1,
        ...(dragOverId === p.id && draggingId !== p.id ? { background: ui.greenSoft, borderRadius: radius.md } : null),
      }}
    >
      <StockRow product={p} reservations={reservations} />
      <button
        type="button" aria-label={tf('stock.dragLabel', { name: p.name })} onPointerDown={(e) => beginDrag(e, p.id)}
        style={{ ...kit.iconBtn, background: ui.fill, cursor: 'grab', touchAction: 'none' }}
      >
        <GripVertical size={icon.button} />
      </button>
    </div>
  ));
}

export default function Stock({ products, reservations, refreshProducts, onOpenSettings }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('selling'); // selling | low | archived
  const [sorting, setSorting] = useState(false);
  const [editing, setEditing] = useState(null); // null | { product: 要改的商品，或 null＝新增 }
  const toast = useToast();

  const lists = useMemo(() => {
    const sorted = [...products].sort(compareProductSortOrder);
    const selling = sorted.filter((p) => !p.archived);
    return {
      selling,
      low: selling.filter((p) => isLow(availableOf(p, reservations))),
      archived: sorted.filter((p) => p.archived),
    };
  }, [products, reservations]);

  const q = search.trim().toLowerCase();
  const visible = lists[filter].filter((p) => !q || String(p.name ?? '').toLowerCase().includes(q));

  /** 只在「販售中、沒有搜尋」時才能排序，這裡的順序就是完整清單 */
  async function reorderProducts(fromId, toId) {
    const list = [...lists.selling];
    const fromIdx = list.findIndex((p) => p.id === fromId);
    const toIdx = list.findIndex((p) => p.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    await db.transaction('rw', db.products, () => Promise.all(
      list.map((product, order) => db.products.update(product.id, { sortOrder: order })),
    ));
    await refreshProducts();
  }

  function edit(product) {
    // 套組的內容和價格都在活動裡設定
    if (product.type === 'bundle') onOpenSettings('activities', { productId: product.id });
    else setEditing({ product });
  }

  function toggleSorting() {
    setSearch('');
    setFilter('selling');
    setSorting((v) => !v);
  }

  function downloadTemplate() {
    const header = ['name', 'price', 'stock', 'categories', 'color', 'isNew', 'archived'];
    const example = [
      t('import.sampleProduct1'),
      t('import.sampleProduct2'),
      t('import.sampleProduct3'),
    ];
    const csv = [header.join(','), ...example].join('\n');
    const blob = new Blob([withBom(csv)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'product_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importProducts(file) {
    const { text } = await readCsvFileWithEncoding(file);
    const parsed = parseCleanCsv(text);
    const rows = parsed.rows;
    const missingHeaders = hasRequiredFields(parsed.fields, [['name'], ['price']]);
    if (parsed.errors.length > 0 || missingHeaders.length > 0) {
      const headerMessage = missingHeaders.length > 0 ? tf('import.missingAll', { join: missingHeaders.join(', ') }) : '';
      const parseMessage = parsed.errors[0]?.message ? tf('import.badStructure', { reason: parsed.errors[0].message }) : '';
      const msg = buildCsvParseError(t('import.productFailed'), [headerMessage, parseMessage]);
      toast.show(msg, 'error');
      return;
    }

    const importErrors = [];
    const normalizeName = (v) => String(v ?? '').replace(/\u3000/g, ' ').replace(/\s+/g, ' ').trim();

    const existingCats = await db.categories.toArray();
    const existingProducts = await db.products.toArray();
    const catByName = new Map(existingCats.map((c) => [c.name, c]));
    const productByName = new Map(existingProducts.map((p) => [normalizeName(p.name), p]));
    const createdCatIds = [];
    const upsertProducts = [];
    let updatedCount = 0;
    let createdCount = 0;
    let skippedImages = 0;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] ?? {};
      const line = i + 2;
      const name = pickField(r, ['name']);
      const normalizedName = normalizeName(name);
      const price = parseInt(pickField(r, ['price']), 10);
      if (!normalizedName) {
        importErrors.push(tf('import.noName', { line }));
        continue;
      }
      if (!Number.isFinite(price) || price < 0) {
        importErrors.push(tf('import.badPrice', { line }));
        continue;
      }

      const stockRaw = pickField(r, ['stock']);
      const stock = stockRaw === '' ? null : normalizeStockInput(stockRaw);

      const categoryNames = pickField(r, ['categories', 'category'])
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
      const categoryIds = [];
      for (const cn of categoryNames) {
        const ex = catByName.get(cn);
        if (ex) {
          categoryIds.push(ex.id);
        } else {
          const usedColors = new Set(existingCats.map((c) => c.color));
          const nextColor = COLOR_PRESETS.find((c) => !usedColors.has(c)) ?? COLOR_PRESETS[createdCatIds.length % COLOR_PRESETS.length];
          const cat = {
            id: createUUID(),
            name: cn,
            color: nextColor,
            sortOrder: (existingCats.length + createdCatIds.length) + 1,
            createdAt: Date.now(),
          };
          await db.categories.add(cat);
          catByName.set(cn, cat);
          createdCatIds.push(cat.id);
          categoryIds.push(cat.id);
        }
      }

      const existing = productByName.get(normalizedName) ?? null;
      const color = pickField(r, ['color']) || existing?.color || COLOR_PRESETS[0];
      const csvImage = pickField(r, ['imageUrl']);
      if (csvImage && !safeImageSrc(csvImage)) skippedImages += 1; // 外部網址不收，圖片只能在 App 內上傳
      const imageUrl = safeImageSrc(csvImage) || existing?.imageUrl || null;
      const isNew = pickField(r, ['isNew']) === '' ? !!existing?.isNew : parseBool(pickField(r, ['isNew']));
      const archived = pickField(r, ['archived']) === '' ? !!existing?.archived : parseBool(pickField(r, ['archived']));

      const payload = {
        // 保留既有商品的其他欄位（sortOrder、type、bundleSlots…），CSV 只覆蓋它有的欄位
        ...(existing ?? { type: 'single' }),
        id: existing?.id || (createUUID()),
        name: normalizedName,
        price: parseInt(String(price), 10),
        stock,
        categoryIds,
        color,
        imageUrl,
        isNew,
        archived,
      };
      upsertProducts.push(payload);
      if (existing) updatedCount += 1;
      else createdCount += 1;
    }

    if (upsertProducts.length > 0) {
      await db.products.bulkPut(upsertProducts);
    }
    await refreshProducts();

    const imageNote = skippedImages > 0 ? tf('import.skippedImages', { skippedImages }) : '';
    if (importErrors.length > 0) {
      toast.show(tf('import.doneWithError', { createdCount, updatedCount, imageNote, v: importErrors[0] }), 'error');
      return;
    }
    toast.show(tf('import.done', { createdCount, updatedCount, imageNote }), 'success');
  }

  return (
    <div className="page">
      <div style={{ display: 'flex', gap: 8 }}>
        <Button style={{ flex: 1 }} disabled={sorting} leftIcon={<Plus size={icon.button} />} onClick={() => setEditing({ product: null })}>{t('admin.addTitle')}</Button>
        <Button variant={sorting ? 'primary' : 'secondary'} aria-pressed={sorting} leftIcon={<ArrowUpDown size={icon.button} />} onClick={toggleSorting}>
          {sorting ? t('stock.sortDone') : t('stock.sort')}
        </Button>
      </div>

      {sorting ? <div style={{ ...kit.notice('info'), marginTop: 12 }}>{t('admin.dragHint')}</div> : (
        <>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('admin.searchPlaceholder')} aria-label={t('admin.searchPlaceholder')} style={{ ...kit.input, marginTop: 12 }} />
          <div className="chips" style={{ margin: '10px -16px 0', padding: '3px 16px' }}>
            {['selling', 'low', 'archived'].map((key) => (
              <button key={key} type="button" aria-pressed={filter === key} style={kit.chip(filter === key)} onClick={() => setFilter(key)}>
                {t(`stock.filter.${key}`)} {lists[key].length}
              </button>
            ))}
          </div>
        </>
      )}

      <div style={{ ...kit.caption, display: 'flex', alignItems: 'center', gap: 6, marginTop: 10 }}>
        <span style={{ width: 12, height: 12, borderRadius: 3, background: ui.green }} />{t('product.available')}
        <span style={{ width: 12, height: 12, borderRadius: 3, background: ui.orange, marginLeft: 10 }} />{t('stock.legendReserved')}
      </div>

      {sorting ? (
        <SortableList products={lists.selling} reservations={reservations} onReorder={(a, b) => reorderProducts(a, b).catch((e) => { console.error(e); toast.show(t('admin.err.saveFailed'), 'error'); })} />
      ) : visible.map((p) => (
        <button
          key={p.id} type="button" onClick={() => edit(p)}
          style={{ display: 'flex', width: '100%', padding: '12px 0', border: 'none', borderBottom: border.line, background: 'transparent', color: ui.ink, textAlign: 'left', cursor: 'pointer' }}
        >
          <StockRow product={p} reservations={reservations} />
        </button>
      ))}
      {!sorting && visible.length === 0 ? <EmptyState title={t(q ? 'order.noProduct' : `stock.empty.${filter}`)} /> : null}

      <div style={{ marginTop: 24 }}>
        <Disclosure title={t('admin.csv.title')}>
          <div style={{ ...kit.caption, marginBottom: 12 }}>{t('admin.csv.subtitle')}</div>
          <FilePickerButton
            accept=".csv,text/csv" label={t('common.chooseCsv')}
            onSelect={(f) => {
              importProducts(f).catch((err) => {
                console.error(err);
                toast.show(tf('import.failed', { reason: err instanceof Error ? err.message : t('common.unknownError') }), 'error');
              });
            }}
          />
          <Button variant="secondary" size="sm" style={{ marginTop: 10 }} onClick={downloadTemplate}>{t('admin.csv.template')}</Button>
        </Disclosure>
      </div>

      {editing ? (
        <ProductForm
          product={editing.product} products={products} reservations={reservations} refreshProducts={refreshProducts} toast={toast}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <Toast message={toast.message} visible={toast.visible} variant={toast.variant} />
    </div>
  );
}
