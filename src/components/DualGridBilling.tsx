import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FilePlus2,
  Printer,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { WAREHOUSES } from '../data/seedData';
import { getWarehouseStocks, useApp } from '../store/AppContext';
import type {
  BillLineItem,
  CustomerProductPrice,
  DocStatus,
  WholesaleProduct,
} from '../types';
import { getTodayStr } from '../utils/dateHelper';
import { exportBillToXlsx, parsePackSize } from '../utils/xlsxHelper';
import { playScanBeep, playSuccessChime } from '../utils/sound';
import { IosDateInput } from './IosDateInput';
import { SearchableSelect } from './SearchableSelect';

export interface BillingPartner {
  id: string;
  name: string;
  debt: number;
}

export interface DualGridBillingProps {
  mode: 'purchase' | 'wholesale';
  docTitle: string;
  docNo: string;
  status: DocStatus;
  date: string;
  deliveryDate: string;
  partnerId: string;
  partners: BillingPartner[];
  warehouse: string;
  handler: string;
  invoiceOrPayLabel: string;
  invoiceOrPayValue: string;
  invoiceOrPayOptions: string[];
  remark: string;
  maker: string;
  auditor: string;
  wmsLocked?: boolean;
  items: BillLineItem[];
  settlementMode?: 'credit' | 'paid' | 'partial';
  settledNowAmount?: number;
  availablePrepaid?: number;
  creditOffsetAmount?: number;
  usePrepaid?: boolean;
  onChangeSettlement?: (patch: {
    settlementMode?: 'credit' | 'paid' | 'partial';
    settledNowAmount?: number;
    usePrepaid?: boolean;
  }) => void;
  onChangeHeader: (patch: {
    date?: string;
    deliveryDate?: string;
    partnerId?: string;
    warehouse?: string;
    handler?: string;
    invoiceOrPayValue?: string;
    remark?: string;
  }) => void;
  onChangeItems: (items: BillLineItem[]) => void;
  onNewDoc: () => void;
  onSave: () => void;
  onAudit: () => void;
  onUnaudit?: () => void;
  onComplete: () => void;
  onVoid: () => void;
}

export function recalcLine(item: BillLineItem): BillLineItem {
  const gross = item.caseQty * item.casePrice + item.looseQty * item.loosePrice;
  const rate = Math.min(100, Math.max(0, item.discount)) / 100;
  const amount = Number((gross * rate).toFixed(2));
  const discountAmount = Number((gross - amount).toFixed(2));
  const discountedUnitPrice = Number((item.loosePrice * rate).toFixed(4));
  return {
    ...item,
    amount,
    discountAmount,
    discountedUnitPrice,
  };
}

export function productToBillLine(
  p: WholesaleProduct,
  mode: 'purchase' | 'wholesale',
  customPrice?: CustomerProductPrice
): BillLineItem {
  const packSize = parsePackSize(p.packSpec);
  const casePrice =
    mode === 'purchase'
      ? p.latestCaseCost || Number((p.latestLooseCost * packSize).toFixed(2))
      : customPrice?.casePrice ??
        (p.wholesaleCasePrice || Number((p.wholesaleLoosePrice * packSize).toFixed(2)));
  const loosePrice =
    mode === 'purchase'
      ? p.latestLooseCost || (packSize > 0 ? Number((casePrice / packSize).toFixed(2)) : 0)
      : customPrice?.loosePrice ??
        (p.wholesaleLoosePrice || (packSize > 0 ? Number((casePrice / packSize).toFixed(2)) : 0));

  return recalcLine({
    id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId: p.id,
    productCode: p.productCode,
    name: p.name,
    packSpec: p.packSpec || '1x1',
    packSize,
    model: p.model,
    barcode: p.barcode,
    caseQty: 1,
    looseQty: 0,
    casePrice,
    loosePrice,
    discount: 100,
    discountAmount: 0,
    discountedUnitPrice: loosePrice,
    amount: casePrice,
    origin: '',
    commissionable: mode === 'wholesale',
    stockQty: p.stock,
    availableStock: p.availableStock,
    costPrice: p.costPrice,
    batchNo: `B${getTodayStr().slice(2).replace(/-/g, '')}`,
  });
}

const STATUS_BADGE: Record<DocStatus, { label: string; cls: string }> = {
  draft: { label: '草稿编辑中', cls: 'bg-[#8E8E93]/15 text-[#636366]' },
  audited: { label: '已审核', cls: 'bg-[#007AFF]/15 text-[#007AFF]' },
  completed: { label: '已完成入/出库', cls: 'bg-[#34C759]/15 text-[#248A3D]' },
  voided: { label: '已作废', cls: 'bg-[#FF3B30]/15 text-[#FF3B30]' },
};

export const DualGridBilling: React.FC<DualGridBillingProps> = ({
  mode,
  docTitle,
  docNo,
  status,
  date,
  deliveryDate,
  partnerId,
  partners,
  warehouse,
  handler,
  invoiceOrPayLabel,
  invoiceOrPayValue,
  invoiceOrPayOptions,
  remark,
  maker,
  auditor,
  wmsLocked = false,
  items,
  settlementMode = 'credit',
  settledNowAmount = 0,
  availablePrepaid = 0,
  creditOffsetAmount = 0,
  usePrepaid = false,
  onChangeSettlement,
  onChangeHeader,
  onChangeItems,
  onNewDoc,
  onSave,
  onAudit,
  onUnaudit,
  onComplete,
  onVoid,
}) => {
  const { products, customerPrices, soundEnabled, showToast } = useApp();
  const [filterWarehouse, setFilterWarehouse] = useState('全部');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [keyword, setKeyword] = useState('');

  const isTerminalLocked = status === 'completed' || status === 'voided' || wmsLocked;
  const isFormLocked = status !== 'draft' || wmsLocked;
  const isLocked = isFormLocked;
  const hasZeroQtyLine = items.some((i) => i.caseQty <= 0 && i.looseQty <= 0);
  const hasLowDiscountLine = items.some((i) => i.discount > 0 && i.discount < 50);
  const billTotalAmount = Number(items.reduce((s, i) => s + i.amount, 0).toFixed(2));
  const currentPartner = partners.find((p) => p.id === partnerId);
  const isReturnDoc = docTitle.includes('退货');
  const completeActionLabel =
    mode === 'purchase'
      ? isReturnDoc
        ? '完成退货出库'
        : '完成入库'
      : isReturnDoc
        ? '完成退货入库'
        : '完成出库';

  const customerPriceMap = useMemo(() => {
    if (mode !== 'wholesale') return new Map<string, CustomerProductPrice>();
    return new Map(
      customerPrices
        .filter((cp) => cp.customerId === partnerId)
        .map((cp) => [cp.productId, cp])
    );
  }, [mode, customerPrices, partnerId]);

  const filteredProducts = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const bc = barcodeInput.trim().toLowerCase();
    return products.filter((p) => {
      const matchWh =
        filterWarehouse === '全部' ||
        (getWarehouseStocks(p)[filterWarehouse] ?? 0) > 0 ||
        p.defaultWarehouse === filterWarehouse;
      const matchBc =
        !bc ||
        p.barcode.toLowerCase().includes(bc) ||
        p.bigBarcode.toLowerCase().includes(bc) ||
        p.productCode.toLowerCase().includes(bc);
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.storeCode.toLowerCase().includes(q) ||
        p.tags.toLowerCase().includes(q) ||
        p.mainSupplier.toLowerCase().includes(q);
      return matchWh && matchBc && matchQ;
    });
  }, [products, filterWarehouse, barcodeInput, keyword]);

  const handlePickProduct = (p: WholesaleProduct) => {
    if (isLocked) {
      showToast('当前单据已锁定，请点击“新增”创建新单据', 'warning');
      return;
    }
    playScanBeep(soundEnabled);
    const existingIdx = items.findIndex(
      (i) => i.productId === p.id && i.discount > 0 && (i.casePrice > 0 || i.loosePrice > 0)
    );
    if (existingIdx >= 0) {
      const updated = items.map((item, idx) =>
        idx === existingIdx
          ? recalcLine({ ...item, caseQty: item.caseQty + 1 })
          : item
      );
      onChangeItems(updated);
    } else {
      const hitPrice = customerPriceMap.get(p.id);
      onChangeItems([...items, productToBillLine(p, mode, hitPrice)]);
      if (hitPrice) {
        showToast(
          `已自动带出「${currentPartner?.name.split(' ')[0] ?? '该客户'}」上次件价 ¥${hitPrice.casePrice.toFixed(2)}`,
          'info'
        );
      }
    }
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && barcodeInput.trim()) {
      const exact = products.find(
        (p) =>
          p.barcode === barcodeInput.trim() ||
          p.productCode === barcodeInput.trim() ||
          p.bigBarcode === barcodeInput.trim()
      );
      if (exact) {
        handlePickProduct(exact);
        setBarcodeInput('');
      } else if (filteredProducts.length === 1) {
        handlePickProduct(filteredProducts[0]);
        setBarcodeInput('');
      }
    }
  };

  const updateLine = (lineId: string, patch: Partial<BillLineItem>) => {
    if (isLocked) return;
    onChangeItems(
      items.map((item) => {
        if (item.id !== lineId) return item;
        const next = { ...item, ...patch };
        // Auto-sync casePrice <-> loosePrice when packSize > 1
        if (patch.casePrice !== undefined && next.packSize >= 1) {
          next.loosePrice = Number((patch.casePrice / next.packSize).toFixed(4));
        } else if (patch.loosePrice !== undefined && next.packSize >= 1) {
          next.casePrice = Number((patch.loosePrice * next.packSize).toFixed(2));
        }
        return recalcLine(next);
      })
    );
  };

  const removeLine = (lineId: string) => {
    if (isLocked) return;
    onChangeItems(items.filter((i) => i.id !== lineId));
  };

  const totals = useMemo(() => {
    const totalCases = items.reduce((s, i) => s + i.caseQty, 0);
    const totalLooseQty = items.reduce((s, i) => s + i.caseQty * i.packSize + i.looseQty, 0);
    const totalAmount = Number(items.reduce((s, i) => s + i.amount, 0).toFixed(2));
    return { totalCases, totalLooseQty, totalAmount };
  }, [items]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      {/* Top Action Toolbar (iOS-ified Legacy ERP Toolbar) */}
      <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onNewDoc}
            className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#F2F2F7] px-3 py-1.5 text-[12.5px] font-medium text-[#1C1C1E] hover:bg-[#E5E5EA]"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-[#007AFF]" />
            新增
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={onSave}
            className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#007AFF] px-3.5 py-1.5 text-[12.5px] font-semibold text-white shadow-xs disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            保存单据
          </button>
          {status === 'audited' && onUnaudit ? (
            <button
              type="button"
              disabled={wmsLocked}
              onClick={onUnaudit}
              className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#FF9500]/15 px-3 py-1.5 text-[12.5px] font-semibold text-[#C97000] hover:bg-[#FF9500]/22 disabled:opacity-35"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              反审核
            </button>
          ) : (
            <button
              type="button"
              disabled={status !== 'draft' || items.length === 0 || hasZeroQtyLine || wmsLocked}
              onClick={() => {
                if (
                  hasLowDiscountLine &&
                  !window.confirm('存在折扣低于 5 折（<50%）的商品行，请确认是否误将 8 折输成了 8？确定继续审核？')
                ) {
                  return;
                }
                onAudit();
              }}
              className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#5856D6]/12 px-3 py-1.5 text-[12.5px] font-semibold text-[#5856D6] hover:bg-[#5856D6]/20 disabled:opacity-35"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              审核
            </button>
          )}
          <button
            type="button"
            disabled={isTerminalLocked || items.length === 0 || hasZeroQtyLine}
            onClick={() => {
              if (
                hasLowDiscountLine &&
                !window.confirm('存在折扣低于 5 折（<50%）的商品行，请确认是否误将 8 折输成了 8？确定继续过账？')
              ) {
                return;
              }
              if (
                !window.confirm(
                  `确认${completeActionLabel}？\n单号：${docNo}\n往来单位：${currentPartner?.name ?? '未指定'}\n合计金额：¥${billTotalAmount.toFixed(2)}`
                )
              ) {
                return;
              }
              playSuccessChime(soundEnabled);
              onComplete();
            }}
            className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#34C759] px-3.5 py-1.5 text-[12.5px] font-semibold text-white shadow-xs disabled:opacity-35"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {completeActionLabel}
          </button>
          <button
            type="button"
            disabled={isTerminalLocked}
            onClick={() => {
              if (!window.confirm(`确定要作废单据 ${docNo} 吗？作废后不可恢复。`)) return;
              onVoid();
            }}
            className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#FF3B30]/10 px-3 py-1.5 text-[12.5px] font-medium text-[#FF3B30] hover:bg-[#FF3B30]/18 disabled:opacity-35"
          >
            <XCircle className="h-3.5 w-3.5" />
            作废
          </button>
        </div>

        <div className="flex items-center gap-2">
          {wmsLocked && status !== 'completed' && (
            <span className="rounded-full bg-[#FF9500]/15 px-2.5 py-1 text-[11.5px] font-semibold text-[#C97000]">
              已送单锁定 · 仓储作业中
            </span>
          )}
          <span
            className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${STATUS_BADGE[status].cls}`}
          >
            {STATUS_BADGE[status].label}
          </span>
          <button
            type="button"
            onClick={() =>
              exportBillToXlsx(
                docTitle,
                docNo,
                currentPartner?.name ?? '未指定',
                date,
                items
              )
            }
            disabled={items.length === 0}
            className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#F2F2F7] px-3 py-1.5 text-[12.5px] font-medium text-[#1C1C1E] hover:bg-[#E5E5EA] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5 text-[#34C759]" />
            导出 Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#F2F2F7] px-3 py-1.5 text-[12.5px] font-medium text-[#1C1C1E] hover:bg-[#E5E5EA]"
          >
            <Printer className="h-3.5 w-3.5 text-[#007AFF]" />
            打印
          </button>
        </div>
      </div>

      {/* Document Header Form Card */}
      <div className="ios-card grid grid-cols-2 gap-x-4 gap-y-2.5 px-4 py-3 text-[12.5px] md:grid-cols-3 xl:grid-cols-4">
        <div className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-[#8E8E93]">单号</span>
          <div className="flex-1 truncate rounded-[8px] bg-[#F2F2F7] px-2.5 py-1 font-semibold tabular-nums text-[#1C1C1E]">
            {docNo}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-[#8E8E93]">日期</span>
          <IosDateInput
            value={date}
            onChange={(val) => !isLocked && onChangeHeader({ date: val })}
            className={`flex-1 py-1 text-[12px] ${isLocked ? 'pointer-events-none opacity-60' : ''}`}
          />
        </div>

        <div className="flex items-center gap-2 col-span-2 md:col-span-2">
          <span className="w-14 shrink-0 text-[#8E8E93]">
            {mode === 'purchase' ? '供应商' : '批发客户'}
          </span>
          <SearchableSelect
            disabled={isLocked}
            value={partnerId}
            onChange={(id) => onChangeHeader({ partnerId: id })}
            options={partners.map((p) => ({
              id: p.id,
              label: p.name,
              badge: p.debt > 0 ? `欠 ¥${p.debt.toFixed(0)}` : undefined,
            }))}
            placeholder={mode === 'purchase' ? '搜索供应商名称...' : '搜索客户名称...'}
            className="flex-1"
          />
          <span className="shrink-0 rounded-[8px] bg-[#FF3B30]/10 px-2 py-1 text-[11.5px] font-semibold tabular-nums text-[#FF3B30]">
            欠款 ¥{(currentPartner?.debt ?? 0).toFixed(2)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-[#8E8E93]">仓库</span>
          <select
            disabled={isLocked}
            value={warehouse}
            onChange={(e) => onChangeHeader({ warehouse: e.target.value })}
            className="flex-1 rounded-[8px] border border-black/10 bg-white px-2 py-1 text-[12px] outline-none"
          >
            {WAREHOUSES.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-[#8E8E93]">经手人</span>
          <input
            type="text"
            disabled={isLocked}
            value={handler}
            onChange={(e) => onChangeHeader({ handler: e.target.value })}
            className="flex-1 rounded-[8px] border border-black/10 bg-white px-2.5 py-1 text-[12px] outline-none focus:border-[#007AFF]"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-[#8E8E93]">交期</span>
          <IosDateInput
            value={deliveryDate}
            onChange={(val) => !isLocked && onChangeHeader({ deliveryDate: val })}
            className={`flex-1 py-1 text-[12px] ${isLocked ? 'pointer-events-none opacity-60' : ''}`}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-[#8E8E93]">{invoiceOrPayLabel}</span>
          <select
            disabled={isLocked}
            value={invoiceOrPayValue}
            onChange={(e) => onChangeHeader({ invoiceOrPayValue: e.target.value })}
            className="flex-1 rounded-[8px] border border-black/10 bg-white px-2 py-1 text-[12px] outline-none"
          >
            {invoiceOrPayOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 col-span-2 md:col-span-3 xl:col-span-2">
          <span className="w-12 shrink-0 text-[#8E8E93]">备注</span>
          <input
            type="text"
            disabled={isLocked}
            value={remark}
            onChange={(e) => onChangeHeader({ remark: e.target.value })}
            placeholder="输入单据备注、发车路线或特别说明..."
            className="flex-1 rounded-[8px] border border-black/10 bg-white px-2.5 py-1 text-[12px] outline-none focus:border-[#007AFF]"
          />
        </div>

        {/* Compact Credit / Settlement Bar */}
        {onChangeSettlement && (() => {
          const totalAmt = Number(items.reduce((s, i) => s + i.amount, 0).toFixed(2));
          const prepayUsed =
            mode === 'purchase' && usePrepaid
              ? Math.min(availablePrepaid, totalAmt)
              : 0;
          const effectivePaidNow =
            settlementMode === 'paid'
              ? Math.max(0, Number((totalAmt - prepayUsed).toFixed(2)))
              : settlementMode === 'credit'
                ? 0
                : Math.min(
                    Math.max(0, Number((totalAmt - prepayUsed).toFixed(2))),
                    Math.max(0, settledNowAmount)
                  );
          const creditRemaining = Math.max(
            0,
            Number((totalAmt - prepayUsed - creditOffsetAmount - effectivePaidNow).toFixed(2))
          );
          return (
            <div className="col-span-2 md:col-span-3 xl:col-span-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-black/[0.06] pt-2 text-[12px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-[#8E8E93]">货款结算</span>
                <div className="flex items-center rounded-[8px] bg-[#F2F2F7] p-0.5">
                  {(
                    [
                      { id: 'credit', label: isReturnDoc ? '全额抵扣欠款' : '全额赊账' },
                      {
                        id: 'partial',
                        label: isReturnDoc
                          ? '部分退现'
                          : mode === 'purchase'
                            ? '部分实付'
                            : '部分实收',
                      },
                      { id: 'paid', label: isReturnDoc ? '全额退现' : '全额现结' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isLocked}
                      onClick={() => onChangeSettlement({ settlementMode: opt.id })}
                      className={`rounded-[6px] px-2.5 py-1 font-medium transition-all ${
                        settlementMode === opt.id
                          ? 'bg-white text-[#007AFF] shadow-2xs font-semibold'
                          : 'text-[#636366] hover:text-[#1C1C1E]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {settlementMode === 'partial' && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#8E8E93]">
                      {isReturnDoc ? '本次退现 ¥' : mode === 'purchase' ? '本次实付 ¥' : '本次实收 ¥'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      disabled={isLocked}
                      value={settledNowAmount}
                      onChange={(e) =>
                        onChangeSettlement({
                          settledNowAmount: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="h-7 w-24 rounded-[7px] border border-black/15 bg-white px-2 text-right font-semibold tabular-nums outline-none focus:border-[#007AFF]"
                    />
                  </div>
                )}

                {mode === 'purchase' && availablePrepaid > 0 && (
                  <label className="flex items-center gap-1.5 cursor-pointer rounded-[8px] bg-[#5856D6]/10 px-2.5 py-1 text-[#5856D6] font-medium">
                    <input
                      type="checkbox"
                      disabled={isLocked}
                      checked={usePrepaid}
                      onChange={(e) =>
                        onChangeSettlement({ usePrepaid: e.target.checked })
                      }
                      className="h-3.5 w-3.5 accent-[#5856D6]"
                    />
                    <span>抵扣预付款 (可用 ¥{availablePrepaid.toFixed(2)})</span>
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2 tabular-nums">
                {prepayUsed > 0 && (
                  <span className="rounded-full bg-[#5856D6]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#5856D6]">
                    预付抵扣 ¥{prepayUsed.toFixed(2)}
                  </span>
                )}
                {creditOffsetAmount > 0 && (
                  <span className="rounded-full bg-[#007AFF]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#007AFF]">
                    余款冲抵 ¥{creditOffsetAmount.toFixed(2)}
                  </span>
                )}
                {creditRemaining > 0 ? (
                  <span className="rounded-full bg-[#FF9500]/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#C97000]">
                    本单赊账挂账 ¥{creditRemaining.toFixed(2)}
                  </span>
                ) : (
                  <span className="rounded-full bg-[#34C759]/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#248A3D]">
                    本单已结清
                  </span>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* UPPER PANEL: Product Picker Table (Exact Company Columns) */}
      <div className="ios-card flex min-h-0 flex-[4.5] flex-col overflow-hidden">
        {/* Picker Filter Strip */}
        <div className="flex flex-wrap items-center gap-2.5 border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2 text-[12.5px]">
          <span className="font-semibold text-[#007AFF]">选货区</span>
          <span className="text-[11px] text-[#8E8E93]">(点击任意商品行快速加入下方单据)</span>

          <select
            value={filterWarehouse}
            onChange={(e) => setFilterWarehouse(e.target.value)}
            className="h-8 rounded-[8px] border border-black/10 bg-white px-2 text-[12px]"
          >
            <option value="全部">全部仓库</option>
            {WAREHOUSES.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            onKeyDown={handleBarcodeEnter}
            placeholder="扫条码 / 输编号回车加行"
            className="h-8 w-44 rounded-[8px] border border-black/10 bg-white px-2.5 text-[12px] tabular-nums outline-none focus:border-[#007AFF]"
          />

          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="关键字：名称 / 店内码(T21) / 标签 / 供应商"
              className="h-8 w-full rounded-[8px] border border-black/10 bg-white pr-2.5 pl-8 text-[12px] outline-none focus:border-[#007AFF]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-[12px] whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.08]">
              <tr>
                <th className="px-3 py-2 font-medium">商品编号</th>
                <th className="px-3 py-2 font-medium">条码</th>
                <th className="px-3 py-2 font-medium">名称</th>
                <th className="px-3 py-2 font-medium">包装规格</th>
                <th className="px-3 py-2 font-medium text-right">
                  {mode === 'purchase' ? '最新进价' : '批发单价'}
                </th>
                <th className="px-3 py-2 font-medium">型号</th>
                <th className="px-3 py-2 font-medium text-right">{warehouse}库存 / 总库存</th>
                <th className="px-3 py-2 font-medium text-right">可用库存</th>
                <th className="px-3 py-2 font-medium">店内码(T21)</th>
                <th className="px-3 py-2 font-medium text-right">上次单价</th>
                <th className="px-3 py-2 font-medium">上次日期</th>
                <th className="px-3 py-2 font-medium">默认仓库</th>
                <th className="px-3 py-2 font-medium">主供应商</th>
                <th className="px-3 py-2 font-medium">标签</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {filteredProducts.map((p) => {
                const picked = items.some((i) => i.productId === p.id);
                const histPrice = mode === 'wholesale' ? customerPriceMap.get(p.id) : undefined;
                const displayLoosePrice =
                  mode === 'purchase'
                    ? p.latestLooseCost
                    : histPrice?.loosePrice ?? p.wholesaleLoosePrice;
                return (
                  <tr
                    key={p.id}
                    onClick={() => handlePickProduct(p)}
                    className={`cursor-pointer transition-colors ${
                      picked
                        ? 'bg-[#007AFF]/[0.07] hover:bg-[#007AFF]/[0.12]'
                        : 'hover:bg-[#F9F9FB]'
                    }`}
                  >
                    <td className="px-3 py-2 tabular-nums font-medium text-[#007AFF]">
                      {p.productCode}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-[#8E8E93]">
                      {p.barcode || '—'}
                    </td>
                    <td className="px-3 py-2 font-semibold text-[#1C1C1E]">{p.name}</td>
                    <td className="px-3 py-2 tabular-nums">
                      <span className="rounded bg-[#F2F2F7] px-1.5 py-0.5 text-[11px] font-medium">
                        {p.packSpec}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">
                      {histPrice && (
                        <span className="mr-1 rounded bg-[#34C759]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#248A3D]">
                          上次价
                        </span>
                      )}
                      ¥{displayLoosePrice.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-[#8E8E93]">{p.model || '—'}</td>
                    <td
                      className={`px-3 py-2 text-right tabular-nums font-semibold ${
                        p.stock <= p.minStock ? 'text-[#FF9500]' : 'text-[#1C1C1E]'
                      }`}
                    >
                      <span className="text-[#007AFF]">{getWarehouseStocks(p)[warehouse] ?? 0}</span>
                      <span className="mx-0.5 text-[#AEAEB2]">/</span>
                      <span>{p.stock}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[#8E8E93]">
                      {p.availableStock}
                    </td>
                    <td className="px-3 py-2 text-[#5856D6] font-medium">
                      {p.storeCode || '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[#8E8E93]">
                      ¥{p.lastLoosePrice.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-[#8E8E93]">
                      {p.lastDate}
                    </td>
                    <td className="px-3 py-2 text-[#3A3A3C]">{p.defaultWarehouse}</td>
                    <td className="px-3 py-2 text-[#3A3A3C]">{p.mainSupplier}</td>
                    <td className="px-3 py-2 text-[#8E8E93]">{p.tags}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* LOWER PANEL: Editable Order Line Items Table */}
      <div className="ios-card flex min-h-0 flex-[5.5] flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2 text-[12.5px]">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#1C1C1E]">
              {docTitle}明细 ({items.length} 行)
            </span>
            <span className="text-[11px] text-[#8E8E93]">
              支持直接修改件数、散数、单价与折扣，金额实时核算
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-[#AEAEB2]">
              <div className="text-[14px] font-medium text-[#8E8E93]">
                当前单据暂无商品明细
              </div>
              <div className="mt-1 text-[12px]">
                请在上方「选货区」点击商品行，或输入商品条码/编号回车添加
              </div>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-[12px] whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.08]">
                <tr>
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">商品名称</th>
                  <th className="px-3 py-2 font-medium">包装规格</th>
                  <th className="px-3 py-2 font-medium">型号</th>
                  <th className="px-3 py-2 font-medium text-right">数量(件)</th>
                  <th className="px-3 py-2 font-medium text-right">散数</th>
                  <th className="px-3 py-2 font-medium text-right">件价(¥)</th>
                  <th className="px-3 py-2 font-medium text-right">
                    {mode === 'purchase' ? '散进价(¥)' : '散单价(¥)'}
                  </th>
                  <th className="px-3 py-2 font-medium text-right">折扣(%)</th>
                  <th className="px-3 py-2 font-medium text-right">金额(¥)</th>
                  <th className="px-3 py-2 font-medium text-right">优惠金额</th>
                  <th className="px-3 py-2 font-medium text-right">折后单价</th>
                  <th className="px-3 py-2 font-medium text-right">库存量</th>
                  <th className="px-3 py-2 font-medium text-right">成本价</th>
                  <th className="px-3 py-2 font-medium">批次</th>
                  <th className="px-3 py-2 font-medium text-center">删</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {items.map((line, idx) => (
                  <tr key={line.id} className="hover:bg-[#F9F9FB]">
                    <td className="px-3 py-1.5 tabular-nums text-[#8E8E93]">{idx + 1}</td>
                    <td className="px-3 py-1.5 font-semibold text-[#1C1C1E]">
                      {line.name}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums text-[#8E8E93]">
                      {line.packSpec}
                    </td>
                    <td className="px-3 py-1.5 text-[#8E8E93]">{line.model || '—'}</td>
                    <td className="px-2 py-1.5 text-right">
                      <input
                        type="number"
                        min={0}
                        disabled={isLocked}
                        value={line.caseQty}
                        onChange={(e) =>
                          updateLine(line.id, {
                            caseQty: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-16 rounded-[7px] border border-black/10 bg-[#F9F9FB] px-2 py-1 text-right font-semibold tabular-nums text-[#007AFF] outline-none focus:border-[#007AFF] focus:bg-white"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <input
                        type="number"
                        min={0}
                        disabled={isLocked}
                        value={line.looseQty}
                        onChange={(e) =>
                          updateLine(line.id, {
                            looseQty: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-14 rounded-[7px] border border-black/10 bg-[#F9F9FB] px-2 py-1 text-right tabular-nums outline-none focus:border-[#007AFF] focus:bg-white"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <input
                        type="number"
                        step="0.01"
                        disabled={isLocked}
                        value={line.casePrice}
                        onChange={(e) =>
                          updateLine(line.id, { casePrice: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-20 rounded-[7px] border border-black/10 bg-[#F9F9FB] px-2 py-1 text-right font-semibold tabular-nums outline-none focus:border-[#007AFF] focus:bg-white"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <input
                        type="number"
                        step="0.01"
                        disabled={isLocked}
                        value={line.loosePrice}
                        onChange={(e) =>
                          updateLine(line.id, { loosePrice: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-20 rounded-[7px] border border-black/10 bg-[#F9F9FB] px-2 py-1 text-right font-semibold tabular-nums outline-none focus:border-[#007AFF] focus:bg-white"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={isLocked}
                        value={line.discount}
                        onChange={(e) =>
                          updateLine(line.id, { discount: Number(e.target.value) || 0 })
                        }
                        className="w-14 rounded-[7px] border border-black/10 bg-[#F9F9FB] px-2 py-1 text-right tabular-nums outline-none focus:border-[#007AFF] focus:bg-white"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums font-bold text-[#1C1C1E]">
                      ¥{line.amount.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[#FF9500]">
                      {line.discountAmount > 0 ? `-¥${line.discountAmount.toFixed(2)}` : '0.00'}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right tabular-nums ${
                        mode === 'wholesale' && line.amount > 0 && line.discountedUnitPrice < line.costPrice
                          ? 'font-bold text-[#FF3B30]'
                          : 'text-[#8E8E93]'
                      }`}
                    >
                      ¥{line.discountedUnitPrice.toFixed(2)}
                      {mode === 'wholesale' && line.amount > 0 && line.discountedUnitPrice < line.costPrice && (
                        <span className="ml-1 rounded bg-[#FF3B30]/12 px-1 py-0.5 text-[10px]">亏</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[#8E8E93]">
                      {line.stockQty}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[#8E8E93]">
                      ¥{line.costPrice.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums text-[#8E8E93]">{line.batchNo}</td>
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => removeLine(line.id)}
                        className="rounded p-1 text-[#FF3B30] hover:bg-[#FF3B30]/10 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Bottom Summary Strip (Matching Screenshot 2 Footer) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] bg-[#FAFAFC] px-4 py-2.5 text-[12.5px]">
          <div className="flex items-center gap-4 text-[#8E8E93]">
            <span>
              制单：<strong className="text-[#1C1C1E]">{maker}</strong>
            </span>
            <span>
              审核：<strong className="text-[#1C1C1E]">{auditor || '待审核'}</strong>
            </span>
          </div>

          <div className="flex items-center gap-6 tabular-nums">
            <div className="text-[#8E8E93]">
              总件数{' '}
              <strong className="ml-1 text-[15px] text-[#007AFF]">
                {totals.totalCases.toFixed(2)}
              </strong>
            </div>
            <div className="text-[#8E8E93]">
              总数量(散){' '}
              <strong className="ml-1 text-[15px] text-[#1C1C1E]">
                {totals.totalLooseQty.toFixed(0)}
              </strong>
            </div>
            <div className="text-[#8E8E93]">
              总金额{' '}
              <strong className="ml-1 text-[18px] font-bold text-[#FF3B30]">
                ¥{totals.totalAmount.toFixed(2)}
              </strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
