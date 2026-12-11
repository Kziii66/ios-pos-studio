import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckSquare,
  ClipboardCheck,
  Columns3,
  Download,
  Edit3,
  ImagePlus,
  Package,
  Plus,
  Search,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { WAREHOUSES } from '../data/seedData';
import { getWarehouseStocks, useApp } from '../store/AppContext';
import type { WholesaleProduct } from '../types';
import { formatDateSlash } from '../utils/dateHelper';
import {
  exportProductsToXlsx,
  importProductsFromFile,
  parsePackSize,
} from '../utils/xlsxHelper';
import { IosModal } from '../components/IosModal';
import { SearchableSelect } from '../components/SearchableSelect';
import { compressImageFile } from '../utils/imageHelper';
import { InventoryMovementView } from '../components/InventoryMovementView';
import {
  CUSTOMER_TIERS,
  QuotePreviewModal,
  type CustomerTierConfig,
} from '../components/QuotePreviewModal';

export const InventoryPage: React.FC = () => {
  const {
    products,
    suppliers,
    stocktakes,
    transfers,
    overdueOrderRequests,
    lowStockCount,
    inventorySubTab,
    setInventorySubTab,
    quickActionSignal,
    addProduct,
    updateProduct,
    deleteProduct,
    updateProductImage,
    importProducts,
    submitStocktake,
    submitTransfer,
    setPendingPurchasePreset,
    setActiveTab,
    showToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const [whFilter, setWhFilter] = useState('全部');
  const [showAll22Cols, setShowAll22Cols] = useState(true);

  // Gallery & Quote Selection state
  const [selectedQuoteIds, setSelectedQuoteIds] = useState<string[]>(() =>
    products.slice(0, 6).map((p) => p.id)
  );
  const [quoteTier, setQuoteTier] = useState<CustomerTierConfig>(CUSTOMER_TIERS[0]);
  const [quoteOpen, setQuoteOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Add/Edit Product Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WholesaleProduct | null>(null);
  const [form, setForm] = useState({
    productCode: '',
    barcode: '',
    name: '',
    packSpec: '1x10',
    model: '',
    latestCaseCost: '',
    latestLooseCost: '',
    wholesaleCasePrice: '',
    wholesaleLoosePrice: '',
    factoryCasePrice: '',
    factoryLoosePrice: '',
    costPrice: '',
    stock: '0',
    minStock: '20',
    defaultWarehouse: '总仓',
    storeCode: '',
    tags: '',
    mainSupplier: suppliers[0]?.name ?? '',
    binLocation: '',
    bigBarcode: '',
    remark: '',
  });

  // Stocktake state
  const [stocktakeWh, setStocktakeWh] = useState<string>('总仓');
  const [stocktakeSearch, setStocktakeSearch] = useState('');
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});
  const [stocktakeNote, setStocktakeNote] = useState('');

  // Transfer state
  const [fromWh, setFromWh] = useState('红旗仓');
  const [toWh, setToWh] = useState('新铺');
  const [transferPickId, setTransferPickId] = useState(products[2]?.id ?? products[0]?.id ?? '');
  const [transferQty, setTransferQty] = useState('10');
  const [transferNote, setTransferNote] = useState('');
  const [autoBalanceExcess, setAutoBalanceExcess] = useState(false);
  const [desiredRemainAfterTransfer, setDesiredRemainAfterTransfer] = useState('0');

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchWh =
        whFilter === '全部' ||
        (getWarehouseStocks(p)[whFilter] ?? 0) > 0 ||
        p.defaultWarehouse === whFilter;
      const matchQ =
        !q ||
        p.productCode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.storeCode.toLowerCase().includes(q) ||
        p.tags.toLowerCase().includes(q) ||
        p.mainSupplier.toLowerCase().includes(q);
      return matchWh && matchQ;
    });
  }, [products, search, whFilter]);

  const lowStockItems = useMemo(
    () => products.filter((p) => p.stock <= p.minStock),
    [products]
  );

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await importProductsFromFile(file);
      if (parsed.length === 0) {
        showToast('未识别到有效商品行，请检查表头是否包含「商品编号」或「名称」', 'warning');
      } else {
        importProducts(parsed, 'merge');
      }
    } catch {
      showToast('文件解析失败，请确认是有效的 .xlsx 或 .csv 文件', 'error');
    } finally {
      e.target.value = '';
    }
  };

  useEffect(() => {
    if (quickActionSignal?.id === 'add_product') {
      openAddModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickActionSignal]);

  const handleUploadProductImage = async (productId: string, file: File) => {
    try {
      const compressed = await compressImageFile(file, 640, 0.72);
      updateProductImage(productId, compressed);
    } catch {
      showToast('图片处理失败，请重试', 'error');
    }
  };

  const toggleQuoteSelect = (id: string) => {
    setSelectedQuoteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openAddModal = () => {
    setEditing(null);
    setForm({
      productCode: `10010${String(products.length + 10001)}`,
      barcode: '',
      name: '',
      packSpec: '1x10',
      model: '',
      latestCaseCost: '0',
      latestLooseCost: '0',
      wholesaleCasePrice: '0',
      wholesaleLoosePrice: '0',
      factoryCasePrice: '0',
      factoryLoosePrice: '0',
      costPrice: '0',
      stock: '0',
      minStock: '20',
      defaultWarehouse: '总仓',
      storeCode: '',
      tags: '',
      mainSupplier: suppliers[0]?.name ?? '',
      binLocation: '',
      bigBarcode: '',
      remark: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (p: WholesaleProduct) => {
    setEditing(p);
    setForm({
      productCode: p.productCode,
      barcode: p.barcode,
      name: p.name,
      packSpec: p.packSpec,
      model: p.model,
      latestCaseCost: String(p.latestCaseCost),
      latestLooseCost: String(p.latestLooseCost),
      wholesaleCasePrice: String(p.wholesaleCasePrice),
      wholesaleLoosePrice: String(p.wholesaleLoosePrice),
      factoryCasePrice: String(p.factoryCasePrice),
      factoryLoosePrice: String(p.factoryLoosePrice),
      costPrice: String(p.costPrice),
      stock: String(p.stock),
      minStock: String(p.minStock),
      defaultWarehouse: p.defaultWarehouse,
      storeCode: p.storeCode,
      tags: p.tags,
      mainSupplier: p.mainSupplier,
      binLocation: p.binLocation,
      bigBarcode: p.bigBarcode,
      remark: p.remark,
    });
    setModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const cleanCode = form.productCode.trim();
    if (products.some((p) => p.productCode === cleanCode && p.id !== editing?.id)) {
      showToast(`商品编号「${cleanCode}」已存在，请更换编号以免导入时覆盖旧商品`, 'warning');
      return;
    }
    const stockNum = Math.max(0, Number(form.stock) || 0);
    const packSpecClean = form.packSpec.trim() || '1x1';
    const packSize = parsePackSize(packSpecClean);
    const purchaseUnitCost = Number(form.latestLooseCost) || 0;
    const retailUnitPrice = Number(form.wholesaleLoosePrice) || 0;
    const nextLatestCaseCost =
      editing && purchaseUnitCost === editing.latestLooseCost && packSpecClean === editing.packSpec
        ? editing.latestCaseCost
        : Number((purchaseUnitCost * packSize).toFixed(2));
    const nextWholesaleCasePrice =
      editing && retailUnitPrice === editing.wholesaleLoosePrice && packSpecClean === editing.packSpec
        ? editing.wholesaleCasePrice
        : Number((retailUnitPrice * packSize).toFixed(2));
    const payload: Omit<WholesaleProduct, 'id'> = {
      ...(editing ?? {}),
      productCode: form.productCode.trim(),
      barcode: form.barcode.trim(),
      name: form.name.trim(),
      packSpec: packSpecClean,
      model: form.model.trim(),
      latestCaseCost: nextLatestCaseCost,
      latestLooseCost: purchaseUnitCost,
      wholesaleCasePrice: nextWholesaleCasePrice,
      wholesaleLoosePrice: retailUnitPrice,
      factoryCasePrice: Number(form.factoryCasePrice) || 0,
      factoryLoosePrice: Number(form.factoryLoosePrice) || 0,
      costPrice: Number(form.costPrice) || purchaseUnitCost || 0,
      stock: editing ? editing.stock : stockNum,
      availableStock: editing ? editing.availableStock : stockNum,
      minStock: Math.max(0, Number(form.minStock) || 0),
      defaultWarehouse: form.defaultWarehouse,
      storeCode: form.storeCode.trim(),
      tags: form.tags.trim(),
      mainSupplier: form.mainSupplier.trim(),
      binLocation: form.binLocation.trim(),
      bigBarcode: form.bigBarcode.trim(),
      remark: form.remark.trim(),
      lastDate: editing?.lastDate ?? '-  -',
      lastCasePrice: editing?.lastCasePrice ?? 0,
      lastLoosePrice: editing?.lastLoosePrice ?? 0,
      lastQty: editing?.lastQty ?? 0,
    };
    if (editing) {
      updateProduct({ ...payload, id: editing.id });
    } else {
      addProduct(payload);
    }
    setModalOpen(false);
  };

  // Stocktake diff (per selected warehouse)
  const stocktakeDiffs = useMemo(() => {
    return products
      .map((p) => {
        const raw = countedMap[p.id];
        if (raw === undefined || raw === '') return null;
        const whBook = getWarehouseStocks(p)[stocktakeWh] ?? 0;
        const actual = Math.max(0, Math.round(Number(raw)));
        if (Number.isNaN(actual) || actual === whBook) return null;
        const diff = actual - whBook;
        return {
          productId: p.id,
          productCode: p.productCode,
          name: p.name,
          systemQty: whBook,
          actualQty: actual,
          diff,
          costDiff: Number((diff * p.costPrice).toFixed(2)),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [products, countedMap, stocktakeWh]);

  const overdueProductIds = useMemo(
    () => new Set(overdueOrderRequests.map((r) => r.productId)),
    [overdueOrderRequests]
  );

  const filteredManualStocktakeProducts = useMemo(() => {
    const q = stocktakeSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        (p.binLocation ?? '').toLowerCase().includes(q)
    );
  }, [products, stocktakeSearch]);

  const jumpToPurchaseForProduct = (p: WholesaleProduct, deficitUnits: number) => {
    const sup =
      suppliers.find((s) => s.name === p.mainSupplier) ?? suppliers[0];
    const packSize = parsePackSize(p.packSpec);
    const absDef = Math.max(packSize, Math.abs(deficitUnits));
    const caseQty = Math.floor(absDef / packSize);
    const looseQty = absDef % packSize;
    setPendingPurchasePreset({
      supplierId: sup?.id ?? '',
      productId: p.id,
      caseQty,
      looseQty,
      remark: `库存异常红灯预警：补录「${p.name}」进货单`,
    });
    setActiveTab('purchase');
  };

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-hidden p-5">
      {/* Header + Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#1C1C1E]">
            商品与库存
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
            完整保留公司 22 列 Excel 表格结构 · 共 {products.length} 款商品 · 低库存预警 {lowStockCount} 项
          </p>
        </div>

        <div className="flex items-center rounded-[12px] bg-[#E5E5EA]/85 p-1">
          {[
            { id: 'catalog' as const, label: '22列商品档案' },
            { id: 'gallery' as const, label: '商品图片报价' },
            { id: 'movement' as const, label: '动销与异常' },
            { id: 'alerts' as const, label: `库存预警 (${lowStockCount})` },
            { id: 'stocktake' as const, label: '库存盘点' },
            { id: 'transfer' as const, label: '仓库调拨' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setInventorySubTab(tab.id)}
              className={`rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                inventorySubTab === tab.id
                  ? 'bg-white text-[#1C1C1E] shadow-2xs'
                  : 'text-[#8E8E93] hover:text-[#1C1C1E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-Tab 1: Exact 22-Column Product Catalog with XLSX Import/Export */}
      {inventorySubTab === 'catalog' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜商品编号 / 名称 / 店内码(T21) / 标签 / 供应商..."
                  className="h-9 w-full rounded-[11px] bg-white pr-3 pl-9 text-[13px] border border-black/[0.06] outline-none focus:border-[#007AFF]"
                />
              </div>

              <select
                value={whFilter}
                onChange={(e) => setWhFilter(e.target.value)}
                className="h-9 rounded-[11px] bg-white px-3 text-[12.5px] border border-black/[0.06]"
              >
                <option value="全部">全部仓库</option>
                {WAREHOUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowAll22Cols((v) => !v)}
                className={`ios-press flex h-9 items-center gap-1.5 rounded-[11px] px-3 text-[12.5px] font-medium border ${
                  showAll22Cols
                    ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                    : 'border-black/[0.06] bg-white text-[#636366]'
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" />
                {showAll22Cols ? '完整22列 (原Excel格式)' : '精简列视图'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileImport}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-white px-3.5 text-[12.5px] font-semibold text-[#5856D6] border border-black/[0.06]"
              >
                <Upload className="h-3.5 w-3.5" />
                导入 .xlsx / .csv
              </button>
              <button
                type="button"
                onClick={() => {
                  exportProductsToXlsx(products);
                  showToast('已按原 22 列格式导出 Excel (.xlsx)');
                }}
                className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-white px-3.5 text-[12.5px] font-semibold text-[#34C759] border border-black/[0.06]"
              >
                <Download className="h-3.5 w-3.5" />
                导出原格式 .xlsx
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-3.5 text-[12.5px] font-semibold text-white shadow-xs"
              >
                <Plus className="h-4 w-4" />
                新增商品
              </button>
            </div>
          </div>

          {/* 22-Column Excel-Faithful Table */}
          <div className="ios-card min-h-0 flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-[12px] whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-[#F9F9FB] text-[#636366] border-b border-black/[0.08]">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">商品编号</th>
                  <th className="px-3 py-2.5 font-medium">条码</th>
                  <th className="px-3 py-2.5 font-medium">名称</th>
                  <th className="px-3 py-2.5 font-medium text-right">散最新进价</th>
                  <th className="px-3 py-2.5 font-medium">型号</th>
                  <th className="px-3 py-2.5 font-medium text-right">库存数</th>
                  <th className="px-3 py-2.5 font-medium text-right">可用库存</th>
                  <th className="px-3 py-2.5 font-medium text-right">件最新进价</th>
                  {showAll22Cols && (
                    <>
                      <th className="px-3 py-2.5 font-medium">备注</th>
                      <th className="px-3 py-2.5 font-medium">上次日期</th>
                      <th className="px-3 py-2.5 font-medium text-right">上次件价</th>
                      <th className="px-3 py-2.5 font-medium text-right">上次散价</th>
                    </>
                  )}
                  <th className="px-3 py-2.5 font-medium">默认仓库</th>
                  <th className="px-3 py-2.5 font-medium">店内码(T21)</th>
                  {showAll22Cols && (
                    <>
                      <th className="px-3 py-2.5 font-medium text-right">厂价(件)</th>
                      <th className="px-3 py-2.5 font-medium text-right">厂价(散)</th>
                    </>
                  )}
                  <th className="px-3 py-2.5 font-medium">标签</th>
                  {showAll22Cols && (
                    <>
                      <th className="px-3 py-2.5 font-medium text-right">上次数量</th>
                      <th className="px-3 py-2.5 font-medium">大条码</th>
                    </>
                  )}
                  <th className="px-3 py-2.5 font-medium">主供应商</th>
                  <th className="px-3 py-2.5 font-medium">货位</th>
                  <th className="px-3 py-2.5 font-medium text-right">成本价</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F9F9FB]">
                    <td className="px-3.5 py-2.5 tabular-nums font-medium text-[#007AFF]">
                      {p.productCode}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">
                      {p.barcode || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-[#1C1C1E]">
                      {p.name}
                      <span className="ml-1.5 rounded bg-[#F2F2F7] px-1.5 py-0.5 text-[10.5px] font-normal text-[#8E8E93]">
                        {p.packSpec}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {p.latestLooseCost}
                    </td>
                    <td className="px-3 py-2.5 text-[#8E8E93]">{p.model || '—'}</td>
                    <td
                      className={`px-3 py-2.5 text-right tabular-nums font-semibold ${
                        p.stock <= p.minStock ? 'text-[#FF9500]' : 'text-[#1C1C1E]'
                      }`}
                    >
                      {p.stock}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#8E8E93]">
                      {p.availableStock}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                      {p.latestCaseCost}
                    </td>
                    {showAll22Cols && (
                      <>
                        <td className="px-3 py-2.5 text-[#8E8E93]">{p.remark || '—'}</td>
                        <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">
                          {p.lastDate}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#8E8E93]">
                          {p.lastCasePrice}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#8E8E93]">
                          {p.lastLoosePrice}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-2.5">{p.defaultWarehouse}</td>
                    <td className="px-3 py-2.5 font-medium text-[#5856D6]">
                      {p.storeCode || '—'}
                    </td>
                    {showAll22Cols && (
                      <>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#8E8E93]">
                          {p.factoryCasePrice}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#8E8E93]">
                          {p.factoryLoosePrice}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-2.5 text-[#8E8E93]">{p.tags || '—'}</td>
                    {showAll22Cols && (
                      <>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[#8E8E93]">
                          {p.lastQty}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">
                          {p.bigBarcode || '—'}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-2.5 font-medium">{p.mainSupplier || '—'}</td>
                    <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">
                      {p.binLocation || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                      {p.costPrice}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="rounded p-1 text-[#007AFF] hover:bg-[#007AFF]/10"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const ws = getWarehouseStocks(p);
                            const hasNonZeroWh = Object.values(ws).some((v) => v !== 0);
                            if (p.stock !== 0 || hasNonZeroWh) {
                              showToast(`「${p.name}」仍有分仓库存记录，请先各仓盘点归零后再删除`, 'warning');
                              return;
                            }
                            if (window.confirm(`确定要删除商品「${p.name}」吗？`)) {
                              deleteProduct(p.id);
                            }
                          }}
                          className="rounded p-1 text-[#FF3B30] hover:bg-[#FF3B30]/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Product Images & Customer Tier Quote Preview */}
      {inventorySubTab === 'gallery' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="ios-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="筛选需要报价的商品..."
                  className="h-9 w-full rounded-[10px] bg-[#F2F2F7] pr-3 pl-8 text-[12.5px] outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 text-[12.5px]">
                <span className="text-[#8E8E93]">报价客户等级：</span>
                <select
                  value={quoteTier.label}
                  onChange={(e) => {
                    const hit = CUSTOMER_TIERS.find((t) => t.label === e.target.value);
                    if (hit) setQuoteTier(hit);
                  }}
                  className="h-9 rounded-[10px] border border-black/10 bg-white px-2.5 font-medium"
                >
                  {CUSTOMER_TIERS.map((t) => (
                    <option key={t.label} value={t.label}>
                      {t.label} {t.multiplier > 1 ? `(+${Math.round((t.multiplier - 1) * 100)}%)` : '(基准价)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[12.5px] text-[#8E8E93] tabular-nums">
                已勾选 <strong className="text-[#007AFF]">{selectedQuoteIds.length}</strong> 款
              </span>
              <button
                type="button"
                disabled={selectedQuoteIds.length === 0}
                onClick={() => setQuoteOpen(true)}
                className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-4 text-[13px] font-semibold text-white shadow-xs disabled:opacity-40"
              >
                打开带图报价预览
              </button>
            </div>
          </div>

          <div className="grid flex-1 grid-cols-1 gap-3.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredProducts.map((p) => {
              const checked = selectedQuoteIds.includes(p.id);
              const tierCase = Number((p.wholesaleCasePrice * quoteTier.multiplier).toFixed(2));
              const tierLoose = Number((p.wholesaleLoosePrice * quoteTier.multiplier).toFixed(2));
              return (
                <div
                  key={p.id}
                  className={`ios-card flex flex-col overflow-hidden transition-all ${
                    checked ? 'ring-2 ring-[#007AFF]' : ''
                  }`}
                >
                  <div className="relative flex h-40 w-full shrink-0 items-center justify-center bg-[#F2F2F7] overflow-hidden">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center text-[#AEAEB2]">
                        <Package className="h-9 w-9 opacity-45" />
                        <span className="mt-1 text-[11.5px]">未上传商品实拍图</span>
                      </div>
                    )}

                    {/* Top-left Select Checkbox */}
                    <button
                      type="button"
                      onClick={() => toggleQuoteSelect(p.id)}
                      className="ios-press absolute top-2.5 left-2.5 flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11.5px] font-medium shadow-xs backdrop-blur"
                    >
                      {checked ? (
                        <CheckSquare className="h-3.5 w-3.5 text-[#007AFF]" />
                      ) : (
                        <Square className="h-3.5 w-3.5 text-[#8E8E93]" />
                      )}
                      {checked ? '已选' : '勾选'}
                    </button>

                    {/* Top-right Upload Photo Button */}
                    <label className="ios-press absolute top-2.5 right-2.5 flex cursor-pointer items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11.5px] font-medium text-white backdrop-blur hover:bg-black/75">
                      <ImagePlus className="h-3.5 w-3.5" />
                      {p.imageUrl ? '换图' : '传图'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadProductImage(p.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="text-[14px] font-semibold text-[#1C1C1E] line-clamp-2">
                        {p.name}
                      </div>
                      <div className="mt-1 text-[11.5px] text-[#8E8E93] tabular-nums">
                        {p.productCode} · 规格 {p.packSpec}
                      </div>
                    </div>

                    <div className="mt-3 flex items-baseline justify-between border-t border-black/[0.05] pt-2.5">
                      <div>
                        <span className="text-[11px] text-[#8E8E93]">件价 </span>
                        <span className="tabular-nums text-[16px] font-bold text-[#FF3B30]">
                          ¥{tierCase.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#3A3A3C] tabular-nums">
                        散价 ¥{tierLoose.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub-Tab 3: Movement & Below-Cost Alerts */}
      {inventorySubTab === 'movement' && <InventoryMovementView />}

      {/* Sub-Tab 4: Stock Alerts */}
      {inventorySubTab === 'alerts' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
          <div className="ios-card flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#FF9500]/15 text-[#FF9500]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[15px] font-semibold">低于安全库存预警 ({lowStockItems.length} 款)</div>
                <div className="text-[12px] text-[#8E8E93]">建议前往「进货管理 → 采购订货单」向对应主供应商补货</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('purchase')}
              className="ios-press rounded-[11px] bg-[#007AFF] px-4 py-2 text-[13px] font-semibold text-white"
            >
              前往采购开单 →
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {lowStockItems.map((p) => (
              <div key={p.id} className="ios-card p-4 space-y-2.5">
                <div className="flex items-center justify-between text-[12px] text-[#8E8E93]">
                  <span className="tabular-nums">{p.productCode} · {p.storeCode}</span>
                  <span className="rounded-full bg-[#FF9500]/15 px-2 py-0.5 text-[11px] font-semibold text-[#C97000]">
                    低于下限
                  </span>
                </div>
                <div className="text-[15px] font-semibold">{p.name}</div>
                <div className="grid grid-cols-3 gap-2 rounded-[10px] bg-[#F2F2F7] p-2.5 text-center text-[12px]">
                  <div>
                    <div className="text-[#8E8E93]">当前库存</div>
                    <div className="tabular-nums text-[15px] font-bold text-[#FF3B30]">{p.stock}</div>
                  </div>
                  <div>
                    <div className="text-[#8E8E93]">下限</div>
                    <div className="tabular-nums text-[15px] font-bold">{p.minStock}</div>
                  </div>
                  <div>
                    <div className="text-[#8E8E93]">规格</div>
                    <div className="tabular-nums text-[15px] font-bold text-[#007AFF]">{p.packSpec}</div>
                  </div>
                </div>
                <div className="text-[12px] text-[#8E8E93]">
                  主供应商：<strong className="text-[#1C1C1E]">{p.mainSupplier || '未设定'}</strong> · 货位：{p.binLocation || '—'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-Tab 4: Stocktake (Per-Warehouse Check) */}
      {inventorySubTab === 'stocktake' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="ios-card flex min-h-0 flex-col lg:col-span-2 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-3">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-[#007AFF]" />
                <span className="text-[14.5px] font-semibold text-[#1C1C1E]">
                  按仓抽盘 / 盘点单
                </span>
                <span className="hidden sm:inline-flex rounded-full bg-[#34C759]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#248A3D]">
                  仅调数量 · 不改统一成本与毛利
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={stocktakeWh}
                  onChange={(e) => {
                    if (
                      stocktakeDiffs.length > 0 &&
                      !window.confirm(`当前有 ${stocktakeDiffs.length} 项未提交的盘点差异，切换仓库将清空已填数据，确定切换？`)
                    ) {
                      return;
                    }
                    setStocktakeWh(e.target.value);
                    setCountedMap({});
                  }}
                  className="h-8 rounded-[9px] border border-black/10 bg-white px-2.5 text-[12.5px] font-medium outline-none"
                >
                  {WAREHOUSES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={stocktakeNote}
                  onChange={(e) => setStocktakeNote(e.target.value)}
                  placeholder="盘点说明..."
                  className="h-8 w-36 rounded-[9px] bg-[#F2F2F7] px-3 text-[12.5px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (stocktakeDiffs.length === 0) {
                      showToast('当前没有盘点差异', 'info');
                      return;
                    }
                    submitStocktake({
                      warehouse: stocktakeWh,
                      items: stocktakeDiffs,
                      totalDiffValue: Number(
                        stocktakeDiffs.reduce((s, i) => s + i.costDiff, 0).toFixed(2)
                      ),
                      note: stocktakeNote.trim() || `${stocktakeWh} 抽盘 ${stocktakeDiffs.length} 项`,
                      mode: 'manual',
                    });
                    setCountedMap({});
                    setStocktakeNote('');
                  }}
                  className="ios-press h-8 rounded-[9px] bg-[#007AFF] px-3.5 text-[12.5px] font-semibold text-white"
                >
                  提交盘点 ({stocktakeDiffs.length})
                </button>
              </div>
            </div>

            {/* Per-Warehouse Spot Check */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-black/[0.05] bg-[#F9F9FB] px-4 py-2 text-[12px]">
                  <input
                    value={stocktakeSearch}
                    onChange={(e) => setStocktakeSearch(e.target.value)}
                    placeholder="搜索商品名 / 编号 / 货位进行抽盘..."
                    className="h-7 w-64 rounded-[8px] border border-black/10 bg-white px-2.5 outline-none focus:border-[#007AFF]"
                  />
                  <span className="text-[#8E8E93]">
                    当前盘点仓库：<strong className="text-[#007AFF]">{stocktakeWh}</strong>
                  </span>
                </div>
                <div className="flex-1 overflow-auto">
                  <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                    <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                      <tr>
                        <th className="px-4 py-2">商品编号 / 名称</th>
                        <th className="px-3 py-2">货位</th>
                        <th className="px-3 py-2 text-right">{stocktakeWh}账面</th>
                        <th className="px-3 py-2 text-right">实盘数</th>
                        <th className="px-4 py-2 text-right">盈亏</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {filteredManualStocktakeProducts.map((p) => {
                        const whBook = getWarehouseStocks(p)[stocktakeWh] ?? 0;
                        const rawVal = countedMap[p.id];
                        const val = rawVal ?? String(whBook);
                        const diff = rawVal === '' ? 0 : (Number(val) || 0) - whBook;
                        return (
                          <tr key={p.id}>
                            <td className="px-4 py-2">
                              <div className="font-medium">{p.name}</div>
                              <div className="text-[11px] tabular-nums text-[#8E8E93]">
                                {p.productCode}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-[#8E8E93]">
                              {p.binLocation || '—'}
                            </td>
                            <td
                              className={`px-3 py-2 text-right tabular-nums font-medium ${
                                whBook < 0 ? 'text-[#FF3B30] font-bold' : ''
                              }`}
                            >
                              {whBook}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                value={val}
                                onChange={(e) =>
                                  setCountedMap((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.value,
                                  }))
                                }
                                className="w-20 rounded-[8px] border border-black/10 bg-[#F9F9FB] px-2 py-1 text-right tabular-nums font-semibold outline-none focus:border-[#007AFF] focus:bg-white"
                              />
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums font-semibold">
                              {diff === 0 ? (
                                <span className="text-[#AEAEB2]">0</span>
                              ) : diff > 0 ? (
                                <span className="text-[#34C759]">+{diff}</span>
                              ) : (
                                <span className="text-[#FF3B30]">{diff}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
          </div>

          <div className="ios-card flex min-h-0 flex-col overflow-hidden">
            <div className="border-b border-black/[0.06] px-4 py-3 text-[14px] font-semibold">
              盘点损益记录（隔离毛利）
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
              {stocktakes.map((st) => (
                <div
                  key={st.id}
                  className="rounded-[12px] bg-[#F9F9FB] p-3 border border-black/[0.05] text-[12px]"
                >
                  <div className="flex items-center justify-between text-[#8E8E93] tabular-nums">
                    <span className="flex items-center gap-1.5">
                      <span className="font-semibold text-[#1C1C1E]">{st.warehouse}</span>
                      <span className="rounded bg-black/[0.06] px-1.5 py-0.5 text-[10px]">
                        {st.mode === 'auto_transfer_balance'
                          ? '转仓平账'
                          : st.mode === 'micro_fix'
                            ? '微盘纠偏'
                            : '抽盘'}
                      </span>
                    </span>
                    <span
                      className={
                        st.totalDiffValue >= 0
                          ? 'text-[#34C759] font-semibold'
                          : 'text-[#FF3B30] font-semibold'
                      }
                    >
                      参考损益 {st.totalDiffValue >= 0 ? '+' : ''}¥{st.totalDiffValue.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-0.5">
                    {st.items.map((it, idx) => (
                      <div
                        key={`${st.id}-${it.productId}-${idx}`}
                        className="flex items-center justify-between gap-2 text-[12px]"
                      >
                        <span className="truncate font-semibold text-[#1C1C1E]">
                          {it.name}
                        </span>
                        <span
                          className={`shrink-0 tabular-nums font-semibold ${
                            it.diff >= 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'
                          }`}
                        >
                          {it.diff >= 0 ? `+${it.diff}` : it.diff}
                        </span>
                      </div>
                    ))}
                  </div>
                  {st.note && (
                    <div className="mt-1 text-[11.5px] text-[#636366]">{st.note}</div>
                  )}
                  <div className="mt-0.5 text-[11px] text-[#AEAEB2] tabular-nums">
                    {formatDateSlash(st.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 5: Smart Warehouse Transfer (总仓 / 新铺 / 红旗仓) */}
      {inventorySubTab === 'transfer' && (() => {
        const pickedProd = products.find((x) => x.id === transferPickId) ?? products[0];
        const pickedWs = pickedProd ? getWarehouseStocks(pickedProd) : { 总仓: 0, 新铺: 0, 红旗仓: 0 };
        const fromBook = pickedWs[fromWh] ?? 0;
        const toBook = pickedWs[toWh] ?? 0;
        const qtyNum = Math.max(1, Math.floor(Number(transferQty) || 0));
        const isExcess = qtyNum > fromBook;
        const shortfall = Math.max(0, qtyNum - fromBook);
        const totalStock = pickedProd ? WAREHOUSES.reduce((s, w) => s + (pickedWs[w] ?? 0), 0) : 0;
        const packSize = pickedProd ? parsePackSize(pickedProd.packSpec) : 1;
        const isSuspectedMissingPurchase =
          !!pickedProd &&
          ((totalStock < 0 && Math.abs(totalStock) >= packSize) ||
            overdueProductIds.has(pickedProd.id));
        const remainAfter = Math.max(0, Math.floor(Number(desiredRemainAfterTransfer) || 0));
        const maxExtraRemain = Math.max(0, Math.min(packSize - 1, 5) - shortfall);
        const totalAutoAdd = qtyNum + remainAfter - fromBook;
        const canAutoBalance =
          shortfall > 0 &&
          totalAutoAdd > 0 &&
          totalAutoAdd < packSize &&
          totalAutoAdd <= 5 &&
          !isSuspectedMissingPurchase;

        return (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="ios-card p-5 lg:col-span-2 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[15px] font-semibold">
                  <ArrowLeftRight className="h-4 w-4 text-[#007AFF]" />
                  商品转仓单（总仓 / 新铺 / 红旗仓）
                </div>
                <span className="rounded-full bg-[#34C759]/12 px-3 py-1 text-[11.5px] font-semibold text-[#248A3D]">
                  全公司统一成本核算 · 转仓只调数量，绝不重算商品成本
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">调出仓库</label>
                  <select
                    value={fromWh}
                    onChange={(e) => setFromWh(e.target.value)}
                    className="h-9 w-full rounded-[10px] border border-black/10 bg-white px-3 text-[13px]"
                  >
                    {WAREHOUSES.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">调入仓库</label>
                  <select
                    value={toWh}
                    onChange={(e) => setToWh(e.target.value)}
                    className="h-9 w-full rounded-[10px] border border-black/10 bg-white px-3 text-[13px]"
                  >
                    {WAREHOUSES.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">转仓商品</label>
                  <select
                    value={pickedProd?.id ?? ''}
                    onChange={(e) => setTransferPickId(e.target.value)}
                    className="h-9 w-full rounded-[10px] border border-black/10 bg-white px-3 text-[13px]"
                  >
                    {products.map((p) => {
                      const ws = getWarehouseStocks(p);
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name}（总:{ws['总仓']} / 新铺:{ws['新铺']} / 红旗:{ws['红旗仓']}）
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">转出数量</label>
                  <input
                    type="number"
                    min={1}
                    value={transferQty}
                    onChange={(e) => setTransferQty(e.target.value)}
                    className="h-9 w-full rounded-[10px] border border-black/10 px-3 text-[13px] tabular-nums"
                  />
                </div>
              </div>

              {/* Live Three-Warehouse Preview */}
              {pickedProd && (
                <div className="rounded-[12px] bg-[#F2F2F7] p-3 text-[12.5px] tabular-nums space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#636366]">
                      三仓当前账面：
                      {WAREHOUSES.map((w) => (
                        <strong key={w} className="ml-2 text-[#1C1C1E]">
                          {w} {pickedWs[w] ?? 0}
                        </strong>
                      ))}
                    </span>
                    <span className="text-[#8E8E93]">
                      统一成本：<strong className="text-[#1C1C1E]">¥{pickedProd.costPrice.toFixed(2)}</strong>（转仓前后不变）
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#3A3A3C]">
                    <span>
                      {fromWh}：{fromBook} →{' '}
                      <strong className={isExcess && (!autoBalanceExcess || !canAutoBalance) ? 'text-[#FF3B30]' : 'text-[#007AFF]'}>
                        {isExcess && autoBalanceExcess && canAutoBalance
                          ? remainAfter
                          : fromBook - qtyNum}
                      </strong>
                    </span>
                    <span>
                      {toWh}：{toBook} → <strong className="text-[#34C759]">{toBook + qtyNum}</strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Over-transfer Smart Guard */}
              {pickedProd && isExcess && canAutoBalance && (
                <div className="rounded-[12px] border border-[#FF9500]/35 bg-[#FF9500]/[0.06] p-3.5 text-[12.5px] space-y-2.5">
                  <div className="font-semibold text-[#C97000]">
                    提示：{fromWh} 账面仅 {fromBook}，本次转出 {qtyNum}（差额 {shortfall}）
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 cursor-pointer text-[#1C1C1E]">
                      <input
                        type="checkbox"
                        checked={autoBalanceExcess}
                        onChange={(e) => setAutoBalanceExcess(e.target.checked)}
                        className="h-4 w-4 accent-[#007AFF]"
                      />
                      <span>
                        超额转出时自动微盘盈补齐 {fromWh}（顺手平账，不产生负库存）
                      </span>
                    </label>
                    {autoBalanceExcess && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#8E8E93]">转后 {fromWh} 实余</span>
                        <input
                          type="number"
                          min={0}
                          max={maxExtraRemain}
                          value={desiredRemainAfterTransfer}
                          onChange={(e) => setDesiredRemainAfterTransfer(e.target.value)}
                          className="h-7 w-16 rounded-[7px] border border-black/15 bg-white px-2 text-right tabular-nums font-semibold outline-none"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {pickedProd && isExcess && !isSuspectedMissingPurchase && !canAutoBalance && (
                <div className="rounded-[12px] border border-[#FF9500]/35 bg-[#FF9500]/[0.06] p-3.5 text-[12.5px] font-medium text-[#C97000]">
                  ⚠️ 缺口超过零头容忍阈值（差额 {shortfall}，需 &lt; 包装规格 {packSize} 且 ≤ 5），禁止自动微盘盈，请排查是否漏录移库或进货。
                </div>
              )}

              {pickedProd && isExcess && isSuspectedMissingPurchase && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#FF3B30]/35 bg-[#FF3B30]/[0.06] p-3.5 text-[12.5px]">
                  <div className="text-[#FF3B30] font-medium">
                    ⚠️ 该商品触发「疑似漏录进货」红灯（三仓总库存 {totalStock}），禁止静默盘盈抹平！可先放行负出库不卡单，并尽快补录进货单。
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToPurchaseForProduct(pickedProd, totalStock)}
                    className="ios-press shrink-0 rounded-[8px] bg-[#FF3B30] px-3 py-1.5 text-[12px] font-semibold text-white"
                  >
                    去补录进货单
                  </button>
                </div>
              )}

              <div className="flex gap-2.5">
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="转仓备注..."
                  className="h-9 flex-1 rounded-[10px] border border-black/10 px-3 text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!pickedProd || fromWh === toWh) {
                      showToast('请确认商品及不同的调出/调入仓库', 'warning');
                      return;
                    }
                    const shouldAutoBalance =
                      isExcess && autoBalanceExcess && canAutoBalance;
                    const addedQty = qtyNum + remainAfter - fromBook;
                    if (
                      shouldAutoBalance &&
                      !window.confirm(
                        `注意：本次超额转仓将自动对「${fromWh}」盘盈 +${addedQty}（约 ¥${(addedQty * pickedProd.costPrice).toFixed(2)}），确定继续？`
                      )
                    ) {
                      return;
                    }
                    submitTransfer({
                      fromWarehouse: fromWh,
                      toWarehouse: toWh,
                      items: [{ productId: pickedProd.id, name: pickedProd.name, qty: qtyNum }],
                      note:
                        transferNote.trim() ||
                        (shouldAutoBalance
                          ? `转仓顺手微盘盈平账 (${fromWh}→${toWh})`
                          : '日常三仓移库转仓'),
                      autoBalanceItems: shouldAutoBalance
                        ? { [pickedProd.id]: remainAfter }
                        : undefined,
                    });
                    setTransferNote('');
                  }}
                  className="ios-press h-9 rounded-[10px] bg-[#007AFF] px-5 text-[13px] font-semibold text-white"
                >
                  确认转仓
                </button>
              </div>
            </div>

            <div className="ios-card flex min-h-0 flex-col overflow-hidden">
              <div className="border-b border-black/[0.06] px-4 py-3 text-[14px] font-semibold">
                近期转仓记录
              </div>
              <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
                {transfers.map((tr) => (
                  <div key={tr.id} className="rounded-[12px] bg-[#F9F9FB] p-3 border border-black/[0.05] text-[12px]">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#1C1C1E]">
                        {tr.fromWarehouse} → {tr.toWarehouse}
                      </span>
                      <span className="text-[11px] text-[#AEAEB2] tabular-nums">
                        {formatDateSlash(tr.createdAt)}
                      </span>
                    </div>
                    {tr.items.map((it, i) => (
                      <div key={i} className="mt-1 text-[#3A3A3C] tabular-nums">
                        {it.name} · {it.qty}
                        {it.autoBalancedQty ? (
                          <span className="ml-1.5 rounded bg-[#FF9500]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#C97000]">
                            已自动微盘盈 +{it.autoBalancedQty}
                          </span>
                        ) : null}
                      </div>
                    ))}
                    <div className="mt-1 text-[#8E8E93]">{tr.note}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Product Add/Edit Modal */}
      <IosModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? '编辑商品档案' : '新增商品档案'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveProduct} className="grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">商品编号 *</label>
            <input
              required
              value={form.productCode}
              onChange={(e) => setForm({ ...form, productCode: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5 tabular-nums"
            />
          </div>
          <div className="col-span-2">
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">名称 *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">条码</label>
            <input
              value={form.barcode}
              onChange={(e) => setForm({ ...form, barcode: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5 tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">包装规格 (如 1x30)</label>
            <input
              value={form.packSpec}
              onChange={(e) => setForm({ ...form, packSpec: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">型号</label>
            <input
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">进货价格 (最新进价)</label>
            <input
              type="number"
              step="0.01"
              value={form.latestLooseCost}
              onChange={(e) => setForm({ ...form, latestLooseCost: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5 tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">零售价 (标准推荐散价)</label>
            <input
              type="number"
              step="0.01"
              value={form.wholesaleLoosePrice}
              onChange={(e) => setForm({ ...form, wholesaleLoosePrice: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5 tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">店内码(T21)</label>
            <input
              value={form.storeCode}
              onChange={(e) => setForm({ ...form, storeCode: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">主供应商</label>
            <SearchableSelect
              value={form.mainSupplier}
              onChange={(val) => setForm({ ...form, mainSupplier: val })}
              options={suppliers.map((s) => ({
                id: s.name,
                label: s.name,
                sublabel: s.category,
              }))}
              placeholder="搜索主供应商..."
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">默认仓库</label>
            <select
              value={form.defaultWarehouse}
              onChange={(e) => setForm({ ...form, defaultWarehouse: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 bg-white px-2.5"
            >
              {WAREHOUSES.map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">
              库存数 {editing ? '（编辑模式锁定，请走盘点/出入库）' : ''}
            </label>
            <input
              type="number"
              disabled={Boolean(editing)}
              value={form.stock}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5 tabular-nums disabled:bg-[#F2F2F7] disabled:text-[#8E8E93]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">货位</label>
            <input
              value={form.binLocation}
              onChange={(e) => setForm({ ...form, binLocation: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">标签</label>
            <input
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5"
            />
          </div>
          <div className="col-span-full flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="ios-press rounded-[10px] bg-[#E5E5EA] px-4 py-2 font-medium"
            >
              取消
            </button>
            <button
              type="submit"
              className="ios-press rounded-[10px] bg-[#007AFF] px-5 py-2 font-semibold text-white"
            >
              保存商品
            </button>
          </div>
        </form>
      </IosModal>

      <QuotePreviewModal
        open={quoteOpen}
        onClose={() => setQuoteOpen(false)}
        products={products.filter((p) => selectedQuoteIds.includes(p.id))}
        tier={quoteTier}
      />
    </div>
  );
};
