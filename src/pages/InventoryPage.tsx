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
import { useApp } from '../store/AppContext';
import type { WholesaleProduct } from '../types';
import { exportProductsToXlsx, importProductsFromFile } from '../utils/xlsxHelper';
import { IosModal } from '../components/IosModal';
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
    defaultWarehouse: 'B区塑料玻璃仓',
    storeCode: '',
    tags: '',
    mainSupplier: suppliers[0]?.name ?? '',
    binLocation: '',
    bigBarcode: '',
    remark: '',
  });

  // Stocktake state
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});
  const [stocktakeNote, setStocktakeNote] = useState('');

  // Transfer state
  const [fromWh, setFromWh] = useState('B区塑料玻璃仓');
  const [toWh, setToWh] = useState('分仓/配送区');
  const [transferPickId, setTransferPickId] = useState(products[0]?.id ?? '');
  const [transferQty, setTransferQty] = useState('10');
  const [transferNote, setTransferNote] = useState('');

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchWh = whFilter === '全部' || p.defaultWarehouse === whFilter;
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

  const handleUploadProductImage = (productId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateProductImage(productId, reader.result);
      }
    };
    reader.readAsDataURL(file);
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
      defaultWarehouse: 'B区塑料玻璃仓',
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
    const stockNum = Math.max(0, Number(form.stock) || 0);
    const payload: Omit<WholesaleProduct, 'id'> = {
      productCode: form.productCode.trim(),
      barcode: form.barcode.trim(),
      name: form.name.trim(),
      packSpec: form.packSpec.trim() || '1x1',
      model: form.model.trim(),
      latestCaseCost: Number(form.latestCaseCost) || 0,
      latestLooseCost: Number(form.latestLooseCost) || 0,
      wholesaleCasePrice: Number(form.wholesaleCasePrice) || 0,
      wholesaleLoosePrice: Number(form.wholesaleLoosePrice) || 0,
      factoryCasePrice: Number(form.factoryCasePrice) || 0,
      factoryLoosePrice: Number(form.factoryLoosePrice) || 0,
      costPrice: Number(form.costPrice) || Number(form.latestLooseCost) || 0,
      stock: stockNum,
      availableStock: stockNum,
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

  // Stocktake diff
  const stocktakeDiffs = useMemo(() => {
    return products
      .map((p) => {
        const raw = countedMap[p.id];
        if (raw === undefined || raw === '') return null;
        const actual = Math.max(0, Math.round(Number(raw)));
        if (Number.isNaN(actual) || actual === p.stock) return null;
        const diff = actual - p.stock;
        return {
          productId: p.id,
          productCode: p.productCode,
          name: p.name,
          systemQty: p.stock,
          actualQty: actual,
          diff,
          costDiff: Number((diff * p.costPrice).toFixed(2)),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [products, countedMap]);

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
                          onClick={() => deleteProduct(p.id)}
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

      {/* Sub-Tab 4: Stocktake */}
      {inventorySubTab === 'stocktake' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="ios-card flex min-h-0 flex-col lg:col-span-2 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-3">
              <div className="flex items-center gap-2 text-[14.5px] font-semibold">
                <ClipboardCheck className="h-4 w-4 text-[#007AFF]" />
                仓库实盘录入
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={stocktakeNote}
                  onChange={(e) => setStocktakeNote(e.target.value)}
                  placeholder="盘点说明..."
                  className="h-8 rounded-[9px] bg-[#F2F2F7] px-3 text-[12.5px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (stocktakeDiffs.length === 0) {
                      showToast('当前没有盘点差异', 'info');
                      return;
                    }
                    submitStocktake({
                      warehouse: whFilter === '全部' ? '总仓' : whFilter,
                      items: stocktakeDiffs,
                      totalDiffValue: Number(
                        stocktakeDiffs.reduce((s, i) => s + i.costDiff, 0).toFixed(2)
                      ),
                      note: stocktakeNote.trim() || `盘点调整 ${stocktakeDiffs.length} 项`,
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

            <div className="flex-1 overflow-auto">
              <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                  <tr>
                    <th className="px-4 py-2">商品编号 / 名称</th>
                    <th className="px-3 py-2">仓库 / 货位</th>
                    <th className="px-3 py-2 text-right">账面库存</th>
                    <th className="px-3 py-2 text-right">实盘数</th>
                    <th className="px-4 py-2 text-right">盈亏</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {products.map((p) => {
                    const val = countedMap[p.id] ?? String(p.stock);
                    const diff = (Number(val) || 0) - p.stock;
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-2">
                          <div className="font-medium">{p.name}</div>
                          <div className="text-[11px] tabular-nums text-[#8E8E93]">{p.productCode}</div>
                        </td>
                        <td className="px-3 py-2 text-[#8E8E93]">
                          {p.defaultWarehouse} · {p.binLocation || '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{p.stock}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={val}
                            onChange={(e) =>
                              setCountedMap((prev) => ({ ...prev, [p.id]: e.target.value }))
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

          <div className="ios-card flex min-h-0 flex-col overflow-hidden">
            <div className="border-b border-black/[0.06] px-4 py-3 text-[14px] font-semibold">
              历史盘点记录
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
              {stocktakes.map((st) => (
                <div key={st.id} className="rounded-[12px] bg-[#F9F9FB] p-3 border border-black/[0.05] text-[12px]">
                  <div className="flex justify-between text-[#8E8E93] tabular-nums">
                    <span>{st.warehouse}</span>
                    <span className={st.totalDiffValue >= 0 ? 'text-[#34C759] font-semibold' : 'text-[#FF3B30] font-semibold'}>
                      ¥{st.totalDiffValue.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1 font-medium text-[#1C1C1E]">{st.note}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 5: Warehouse Transfer */}
      {inventorySubTab === 'transfer' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="ios-card p-5 lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2 text-[15px] font-semibold">
              <ArrowLeftRight className="h-4 w-4 text-[#007AFF]" />
              仓库货位调拨
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">调出仓库</label>
                <select
                  value={fromWh}
                  onChange={(e) => setFromWh(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-black/10 px-3 text-[13px]"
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
                  className="h-9 w-full rounded-[10px] border border-black/10 px-3 text-[13px]"
                >
                  {WAREHOUSES.map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="mb-1 block text-[12px] text-[#8E8E93]">调拨商品</label>
                <select
                  value={transferPickId}
                  onChange={(e) => setTransferPickId(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-black/10 px-3 text-[13px]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.productCode} - {p.name} (库存 {p.stock})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">调拨数量</label>
                <input
                  type="number"
                  min={1}
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-black/10 px-3 text-[13px] tabular-nums"
                />
              </div>
            </div>

            <div className="flex gap-2.5">
              <input
                type="text"
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="调拨备注..."
                className="h-9 flex-1 rounded-[10px] border border-black/10 px-3 text-[13px]"
              />
              <button
                type="button"
                onClick={() => {
                  const p = products.find((x) => x.id === transferPickId);
                  if (!p || fromWh === toWh) {
                    showToast('请确认商品及调出/调入仓库', 'warning');
                    return;
                  }
                  submitTransfer({
                    fromWarehouse: fromWh,
                    toWarehouse: toWh,
                    items: [{ productId: p.id, name: p.name, qty: Number(transferQty) || 1 }],
                    note: transferNote.trim() || '日常移库调拨',
                  });
                  setTransferNote('');
                }}
                className="ios-press h-9 rounded-[10px] bg-[#007AFF] px-5 text-[13px] font-semibold text-white"
              >
                确认调拨
              </button>
            </div>
          </div>

          <div className="ios-card flex min-h-0 flex-col overflow-hidden">
            <div className="border-b border-black/[0.06] px-4 py-3 text-[14px] font-semibold">
              近期调拨记录
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
              {transfers.map((tr) => (
                <div key={tr.id} className="rounded-[12px] bg-[#F9F9FB] p-3 border border-black/[0.05] text-[12px]">
                  <div className="font-semibold text-[#1C1C1E]">
                    {tr.fromWarehouse} → {tr.toWarehouse}
                  </div>
                  <div className="mt-1 text-[#8E8E93]">{tr.note}</div>
                  {tr.items.map((i) => (
                    <div key={i.productId} className="mt-1 flex justify-between">
                      <span>{i.name}</span>
                      <span className="tabular-nums font-medium">×{i.qty}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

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
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">件最新进价</label>
            <input
              type="number"
              step="0.01"
              value={form.latestCaseCost}
              onChange={(e) => setForm({ ...form, latestCaseCost: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5 tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">散最新进价</label>
            <input
              type="number"
              step="0.01"
              value={form.latestLooseCost}
              onChange={(e) => setForm({ ...form, latestLooseCost: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5 tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">批发件价</label>
            <input
              type="number"
              step="0.01"
              value={form.wholesaleCasePrice}
              onChange={(e) => setForm({ ...form, wholesaleCasePrice: e.target.value })}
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
            <input
              value={form.mainSupplier}
              onChange={(e) => setForm({ ...form, mainSupplier: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5"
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
            <label className="mb-1 block text-[11.5px] text-[#8E8E93]">库存数</label>
            <input
              type="number"
              value={form.stock}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
              className="h-9 w-full rounded-[9px] border border-black/10 px-2.5 tabular-nums"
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
