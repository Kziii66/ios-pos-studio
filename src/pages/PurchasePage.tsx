import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  FileCheck2,
  FileMinus2,
  History,
  ListChecks,
  Search,
  Wallet,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { BillLineItem, PurchaseDocType, PurchaseDocument } from '../types';
import { DualGridBilling } from '../components/DualGridBilling';
import { SearchableSelect } from '../components/SearchableSelect';
import { getTodayStr } from '../utils/dateHelper';
import { parsePackSize } from '../utils/xlsxHelper';

type PurchaseView = 'workbench' | 'hub' | 'history_price';

const DOC_TYPE_META: Record<PurchaseDocType, { title: string; prefix: string }> = {
  order: { title: '采购订货单', prefix: 'CGDD' },
  inbound: { title: '采购进货单', prefix: 'CGJH' },
  return: { title: '采购退货单', prefix: 'CGTH' },
};

const ACTIVE_PURCHASE_TYPES: PurchaseDocType[] = ['inbound', 'return'];

export const PurchasePage: React.FC = () => {
  const {
    products,
    suppliers,
    purchaseDocs,
    pendingPurchasePreset,
    setPendingPurchasePreset,
    savePurchaseDoc,
    updatePurchaseStatus,
    setActiveTab,
    userRole,
  } = useApp();

  const [view, setView] = useState<PurchaseView>('workbench');
  const firstInbound = purchaseDocs.find((d) => d.docType !== 'order') ?? purchaseDocs[0];
  const [docType, setDocType] = useState<PurchaseDocType>(
    firstInbound?.docType === 'return' ? 'return' : 'inbound'
  );
  const [editingDocId, setEditingDocId] = useState<string>(firstInbound?.id ?? '');

  // Draft form state for the active document
  const initialDoc = firstInbound;
  const [docNo, setDocNo] = useState(
    initialDoc?.docNo ?? `CGJH${getTodayStr().replace(/-/g, '')}001`
  );
  const [date, setDate] = useState(initialDoc?.date ?? getTodayStr());
  const [deliveryDate, setDeliveryDate] = useState(
    initialDoc?.deliveryDate ?? getTodayStr()
  );
  const [supplierId, setSupplierId] = useState(
    initialDoc?.supplierId ?? suppliers[0]?.id ?? ''
  );
  const [warehouse, setWarehouse] = useState(initialDoc?.warehouse ?? '总仓');
  const [handler, setHandler] = useState(initialDoc?.handler ?? '陈采购');
  const [invoiceType, setInvoiceType] = useState(initialDoc?.invoiceType ?? '普通发票');
  const [remark, setRemark] = useState(initialDoc?.remark ?? '');
  const [items, setItems] = useState<BillLineItem[]>(initialDoc?.items ?? []);
  const [settlementMode, setSettlementMode] = useState<'credit' | 'paid' | 'partial'>(
    initialDoc?.settlementMode ?? 'credit'
  );
  const [paidAmountInput, setPaidAmountInput] = useState<number>(initialDoc?.paidAmount ?? 0);
  const [usePrepaid, setUsePrepaid] = useState<boolean>(
    (initialDoc?.prepaidUsed ?? 0) > 0
  );
  const [linkedOrderRequestIds, setLinkedOrderRequestIds] = useState<string[]>(
    initialDoc?.linkedOrderRequestIds ?? []
  );
  const [hubDocNoQuery, setHubDocNoQuery] = useState('');
  const [hubSupplierFilter, setHubSupplierFilter] = useState('all');

  const filteredPurchaseDocs = useMemo(() => {
    const q = hubDocNoQuery.trim().toLowerCase();
    return purchaseDocs.filter((doc) => {
      const matchDocNo =
        !q ||
        doc.docNo.toLowerCase().includes(q) ||
        doc.supplierName.toLowerCase().includes(q);
      const matchSup =
        hubSupplierFilter === 'all' || doc.supplierId === hubSupplierFilter;
      return matchDocNo && matchSup;
    });
  }, [purchaseDocs, hubDocNoQuery, hubSupplierFilter]);

  const currentDocRecord = purchaseDocs.find((d) => d.id === editingDocId);
  const currentStatus = currentDocRecord?.status ?? 'draft';
  const activeSupplier = suppliers.find((s) => s.id === supplierId);
  const reservedPrepayByOthers = useMemo(
    () =>
      purchaseDocs
        .filter(
          (d) =>
            d.id !== editingDocId &&
            d.supplierId === supplierId &&
            d.docType === 'inbound' &&
            (d.status === 'draft' || d.status === 'audited')
        )
        .reduce((s, d) => s + (d.prepaidUsed ?? 0), 0),
    [purchaseDocs, editingDocId, supplierId]
  );
  const effectiveAvailablePrepay = Math.max(
    0,
    Number(((activeSupplier?.prepaidBalance ?? 0) - reservedPrepayByOthers).toFixed(2))
  );

  const loadDocument = (doc: PurchaseDocument) => {
    setEditingDocId(doc.id);
    setDocType(doc.docType);
    setDocNo(doc.docNo);
    setDate(doc.date);
    setDeliveryDate(doc.deliveryDate);
    setSupplierId(doc.supplierId);
    setWarehouse(doc.warehouse);
    setHandler(doc.handler);
    setInvoiceType(doc.invoiceType);
    setRemark(doc.remark);
    setItems(doc.items);
    setSettlementMode(doc.settlementMode ?? (doc.paidAmount >= doc.totalAmount ? 'paid' : doc.paidAmount > 0 ? 'partial' : 'credit'));
    setPaidAmountInput(doc.paidAmount);
    setUsePrepaid((doc.prepaidUsed ?? 0) > 0);
    setLinkedOrderRequestIds(doc.linkedOrderRequestIds ?? []);
    setView('workbench');
  };

  const createNewDocument = (type: PurchaseDocType = docType) => {
    if (
      view === 'workbench' &&
      currentStatus === 'draft' &&
      items.length > 0 &&
      !window.confirm('当前单据尚未保存/过账，新建或切换将清空已选商品，确定继续？')
    ) {
      return;
    }
    const meta = DOC_TYPE_META[type];
    const seq = String(purchaseDocs.length + 1).padStart(3, '0');
    const today = getTodayStr();
    setEditingDocId(`pd-${Date.now()}`);
    setDocType(type);
    setDocNo(`${meta.prefix}${today.replace(/-/g, '')}${seq}`);
    setDate(today);
    setDeliveryDate(today);
    setSupplierId(suppliers[0]?.id ?? '');
    setWarehouse('总仓');
    setHandler('陈采购');
    setInvoiceType('普通发票');
    setRemark('');
    setItems([]);
    setSettlementMode('credit');
    setPaidAmountInput(0);
    setUsePrepaid(false);
    setLinkedOrderRequestIds([]);
    setView('workbench');
  };

  useEffect(() => {
    if (!pendingPurchasePreset) return;
    const today = getTodayStr();
    const seq = String(purchaseDocs.length + 1).padStart(3, '0');
    const prod = products.find((p) => p.id === pendingPurchasePreset.productId);
    setEditingDocId(`pd-${Date.now()}`);
    setDocType('inbound');
    setDocNo(`CGJH${today.replace(/-/g, '')}${seq}`);
    setDate(today);
    setDeliveryDate(today);
    setSupplierId(pendingPurchasePreset.supplierId || suppliers[0]?.id || '');
    setWarehouse('总仓');
    setHandler('陈采购');
    setInvoiceType('普通发票');
    setRemark(pendingPurchasePreset.remark || '补录采购进货单');
    setLinkedOrderRequestIds(
      pendingPurchasePreset.orderRequestId ? [pendingPurchasePreset.orderRequestId] : []
    );
    setSettlementMode('credit');
    setPaidAmountInput(0);
    setUsePrepaid(false);

    if (prod) {
      const packSize = parsePackSize(prod.packSpec);
      const loosePrice = prod.latestLooseCost || prod.costPrice || 0;
      const casePrice = prod.latestCaseCost || Number((loosePrice * packSize).toFixed(2));
      const amount = Number(
        (
          pendingPurchasePreset.caseQty * casePrice +
          pendingPurchasePreset.looseQty * loosePrice
        ).toFixed(2)
      );
      setItems([
        {
          id: `line-${Date.now()}`,
          productId: prod.id,
          productCode: prod.productCode,
          name: prod.name,
          packSpec: prod.packSpec,
          packSize,
          model: prod.model,
          barcode: prod.barcode,
          caseQty: pendingPurchasePreset.caseQty,
          looseQty: pendingPurchasePreset.looseQty,
          casePrice,
          loosePrice,
          discount: 100,
          discountAmount: 0,
          discountedUnitPrice: loosePrice,
          amount,
          origin: prod.storeCode || '茂名总仓',
          commissionable: false,
          stockQty: prod.stock,
          availableStock: prod.availableStock,
          costPrice: prod.costPrice,
          batchNo: '',
        },
      ]);
    } else {
      setItems([]);
    }

    setView('workbench');
    setPendingPurchasePreset(null);
  }, [pendingPurchasePreset, products, purchaseDocs.length, setPendingPurchasePreset, suppliers]);

  const buildDocPayload = (): PurchaseDocument => {
    const sup = suppliers.find((s) => s.id === supplierId);
    const totalCases = items.reduce((s, i) => s + i.caseQty, 0);
    const totalLooseQty = items.reduce((s, i) => s + i.caseQty * i.packSize + i.looseQty, 0);
    const totalAmount = Number(items.reduce((s, i) => s + i.amount, 0).toFixed(2));
    const availPrepay = effectiveAvailablePrepay;
    const prepaidUsed =
      docType === 'inbound' && usePrepaid ? Math.min(availPrepay, totalAmount) : 0;
    const paidAmount =
      settlementMode === 'paid'
        ? Math.max(0, Number((totalAmount - prepaidUsed).toFixed(2)))
        : settlementMode === 'credit'
          ? 0
          : Math.min(
              Math.max(0, Number((totalAmount - prepaidUsed).toFixed(2))),
              Math.max(0, paidAmountInput)
            );
    return {
      id: editingDocId || `pd-${Date.now()}`,
      docType,
      docNo,
      date,
      deliveryDate,
      supplierId,
      supplierName: sup?.name ?? '未指定供应商',
      supplierDebt: sup?.payableBalance ?? 0,
      warehouse,
      handler,
      invoiceType,
      remark,
      maker: '林晓',
      auditor: currentDocRecord?.auditor ?? '',
      status: currentStatus,
      items,
      totalCases,
      totalLooseQty,
      totalAmount,
      paidAmount,
      prepaidUsed: Number(prepaidUsed.toFixed(2)),
      settlementMode,
      linkedOrderRequestIds:
        linkedOrderRequestIds.length > 0 ? linkedOrderRequestIds : undefined,
    };
  };

  const handleSave = () => {
    const doc = buildDocPayload();
    setEditingDocId(doc.id);
    savePurchaseDoc(doc);
  };

  const handleAudit = () => {
    const doc = buildDocPayload();
    setEditingDocId(doc.id);
    savePurchaseDoc(doc);
    updatePurchaseStatus(doc.id, 'audited');
  };

  const handleComplete = () => {
    const doc = buildDocPayload();
    setEditingDocId(doc.id);
    savePurchaseDoc(doc);
    updatePurchaseStatus(doc.id, 'completed');
  };

  const handleVoid = () => {
    const doc = buildDocPayload();
    setEditingDocId(doc.id);
    savePurchaseDoc(doc);
    updatePurchaseStatus(doc.id, 'voided');
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden p-4">
      {/* Top Module Header & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-[20px] font-bold tracking-tight text-[#1C1C1E]">
            进货管理
          </h1>
          {view === 'workbench' && (
            <div className="flex items-center rounded-[10px] bg-white p-0.5 border border-black/[0.07]">
              {ACTIVE_PURCHASE_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => createNewDocument(t)}
                  className={`rounded-[8px] px-3 py-1 text-[12px] font-medium transition-all ${
                    docType === t
                      ? 'bg-[#007AFF] text-white'
                      : 'text-[#636366] hover:text-[#1C1C1E]'
                  }`}
                >
                  {DOC_TYPE_META[t].title}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center rounded-[12px] bg-[#E5E5EA]/85 p-1">
          {[
            { id: 'workbench' as const, label: '采购开单工作台' },
            { id: 'hub' as const, label: `单据列表 (${purchaseDocs.length})` },
            { id: 'history_price' as const, label: '历史进价对比' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                view === tab.id
                  ? 'bg-white text-[#1C1C1E] shadow-2xs'
                  : 'text-[#8E8E93] hover:text-[#1C1C1E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* View 1: Dual-Grid Workbench */}
      {view === 'workbench' && (
        <div className="min-h-0 flex-1">
          <DualGridBilling
            mode="purchase"
            docTitle={DOC_TYPE_META[docType].title}
            docNo={docNo}
            status={currentStatus}
            date={date}
            deliveryDate={deliveryDate}
            partnerId={supplierId}
            partners={suppliers.map((s) => ({
              id: s.id,
              name: s.name,
              debt: s.payableBalance,
            }))}
            warehouse={warehouse}
            handler={handler}
            invoiceOrPayLabel="发票"
            invoiceOrPayValue={invoiceType}
            invoiceOrPayOptions={['普通发票', '增值税专票', '无票/收据']}
            remark={remark}
            maker="林晓"
            auditor={currentDocRecord?.auditor ?? ''}
            items={items}
            settlementMode={settlementMode}
            settledNowAmount={paidAmountInput}
            availablePrepaid={docType === 'inbound' ? effectiveAvailablePrepay : 0}
            creditOffsetAmount={currentDocRecord?.creditOffsetAmount ?? 0}
            usePrepaid={usePrepaid}
            onChangeSettlement={(patch) => {
              if (patch.settlementMode !== undefined) setSettlementMode(patch.settlementMode);
              if (patch.settledNowAmount !== undefined) setPaidAmountInput(patch.settledNowAmount);
              if (patch.usePrepaid !== undefined) setUsePrepaid(patch.usePrepaid);
            }}
            onChangeHeader={(patch) => {
              if (patch.date !== undefined) setDate(patch.date);
              if (patch.deliveryDate !== undefined) setDeliveryDate(patch.deliveryDate);
              if (patch.partnerId !== undefined) {
                setSupplierId(patch.partnerId);
                setUsePrepaid(false);
              }
              if (patch.warehouse !== undefined) setWarehouse(patch.warehouse);
              if (patch.handler !== undefined) setHandler(patch.handler);
              if (patch.invoiceOrPayValue !== undefined)
                setInvoiceType(patch.invoiceOrPayValue);
              if (patch.remark !== undefined) setRemark(patch.remark);
            }}
            onChangeItems={setItems}
            onNewDoc={() => createNewDocument(docType)}
            onSave={handleSave}
            onAudit={handleAudit}
            onUnaudit={() => editingDocId && updatePurchaseStatus(editingDocId, 'draft')}
            onComplete={handleComplete}
            onVoid={handleVoid}
          />
        </div>
      )}

      {/* View 2: Purchase Hub & Documents List (iOS-ified Screenshot 1) */}
      {view === 'hub' && (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
          {/* Quick Action Tiles (Clean iOS version of Screenshot 1 icons) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: userRole === 'manager' ? '订货确认' : '订货提醒',
                desc: userRole === 'manager' ? '审批确认 · 超期预警' : '缺货提报 · 催单',
                icon: BellRing,
                color: 'bg-[#007AFF]/12 text-[#007AFF]',
                action: () => setActiveTab('order_workflow'),
              },
              {
                label: '采购进货单',
                desc: '到货直接入库',
                icon: FileCheck2,
                color: 'bg-[#34C759]/12 text-[#34C759]',
                action: () => createNewDocument('inbound'),
              },
              {
                label: '采购退货单',
                desc: '破损退回厂家',
                icon: FileMinus2,
                color: 'bg-[#FF3B30]/12 text-[#FF3B30]',
                action: () => createNewDocument('return'),
              },
              {
                label: '采购付款单',
                desc: '结清供应商货款',
                icon: Wallet,
                color: 'bg-[#FF9500]/15 text-[#FF9500]',
                action: () => setActiveTab('finance'),
              },
              {
                label: '供应商对账单',
                desc: '核对往来欠款',
                icon: ListChecks,
                color: 'bg-[#5856D6]/12 text-[#5856D6]',
                action: () => setActiveTab('finance'),
              },
              {
                label: '历史进价',
                desc: '核查厂价波动',
                icon: History,
                color: 'bg-[#AF52DE]/12 text-[#AF52DE]',
                action: () => setView('history_price'),
              },
            ].map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.label}
                  type="button"
                  onClick={tile.action}
                  className="ios-card ios-press flex flex-col items-start gap-2.5 p-4 text-left hover:shadow-md"
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-[12px] ${tile.color}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[14px] font-semibold text-[#1C1C1E]">
                      {tile.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8E8E93]">{tile.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Purchase Documents Table */}
          <div className="ios-card flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-black/[0.06] px-5 py-3">
              <div className="text-[14px] font-semibold">
                近期进货单据 ({filteredPurchaseDocs.length})
                <span className="ml-2 text-[11.5px] font-normal text-[#8E8E93]">
                  点击单号可在开单工作台打开
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
                  <input
                    type="text"
                    value={hubDocNoQuery}
                    onChange={(e) => setHubDocNoQuery(e.target.value)}
                    placeholder="搜索单号..."
                    className="h-8 w-full rounded-[8px] border border-black/10 bg-white pr-2.5 pl-8 text-[12.5px] tabular-nums outline-none focus:border-[#007AFF]"
                  />
                </div>
                <SearchableSelect
                  value={hubSupplierFilter}
                  onChange={setHubSupplierFilter}
                  options={[
                    { id: 'all', label: '全部供应商' },
                    ...suppliers.map((s) => ({
                      id: s.id,
                      label: s.name,
                      sublabel: s.category,
                    })),
                  ]}
                  placeholder="搜索供应商..."
                  className="w-48"
                />
              </div>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left text-[13px] whitespace-nowrap">
                <thead className="bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                  <tr>
                    <th className="px-5 py-2.5">单据类型</th>
                    <th className="px-4 py-2.5">单号</th>
                    <th className="px-4 py-2.5">日期</th>
                    <th className="px-4 py-2.5">供应商</th>
                    <th className="px-4 py-2.5">仓库</th>
                    <th className="px-4 py-2.5 text-right">总件数</th>
                    <th className="px-4 py-2.5 text-right">总金额</th>
                    <th className="px-4 py-2.5">状态</th>
                    <th className="px-5 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {filteredPurchaseDocs.map((doc) => (
                    <tr key={doc.id} className="hover:bg-[#F9F9FB]">
                      <td className="px-5 py-3 font-medium">
                        {DOC_TYPE_META[doc.docType].title}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold text-[#007AFF]">
                        <button type="button" onClick={() => loadDocument(doc)}>
                          {doc.docNo}
                        </button>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[#8E8E93]">{doc.date}</td>
                      <td className="px-4 py-3 font-medium">{doc.supplierName}</td>
                      <td className="px-4 py-3 text-[#8E8E93]">{doc.warehouse}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{doc.totalCases}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold">
                        ¥{doc.totalAmount.toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            doc.status === 'completed'
                              ? 'bg-[#34C759]/12 text-[#248A3D]'
                              : doc.status === 'audited'
                              ? 'bg-[#007AFF]/12 text-[#007AFF]'
                              : doc.status === 'voided'
                              ? 'bg-[#FF3B30]/12 text-[#FF3B30]'
                              : 'bg-[#8E8E93]/15 text-[#636366]'
                          }`}
                        >
                          {doc.status === 'completed'
                            ? '已入库'
                            : doc.status === 'audited'
                            ? '已审核'
                            : doc.status === 'voided'
                            ? '已作废'
                            : '草稿'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => loadDocument(doc)}
                          className="text-[12.5px] font-semibold text-[#007AFF] hover:underline"
                        >
                          打开单据
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* View 3: Historical Purchase Price Comparison */}
      {view === 'history_price' && (
        <div className="ios-card flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="border-b border-black/[0.06] px-5 py-3.5 text-[14px] font-semibold">
            历史进价与厂价差价表
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left text-[12.5px] whitespace-nowrap">
              <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                <tr>
                  <th className="px-4 py-2.5">商品编号</th>
                  <th className="px-4 py-2.5">名称</th>
                  <th className="px-4 py-2.5">主供应商</th>
                  <th className="px-4 py-2.5">店内码(T21)</th>
                  <th className="px-4 py-2.5">上次日期</th>
                  <th className="px-4 py-2.5 text-right">厂价(件)</th>
                  <th className="px-4 py-2.5 text-right">上次件价</th>
                  <th className="px-4 py-2.5 text-right">件最新进价</th>
                  <th className="px-4 py-2.5 text-right">件价差</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {products.map((p) => {
                  const diff = Number((p.latestCaseCost - p.factoryCasePrice).toFixed(2));
                  return (
                    <tr key={p.id} className="hover:bg-[#F9F9FB]">
                      <td className="px-4 py-2.5 tabular-nums text-[#007AFF]">
                        {p.productCode}
                      </td>
                      <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                      <td className="px-4 py-2.5">{p.mainSupplier}</td>
                      <td className="px-4 py-2.5 text-[#5856D6]">{p.storeCode}</td>
                      <td className="px-4 py-2.5 tabular-nums text-[#8E8E93]">
                        {p.lastDate}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">
                        ¥{p.factoryCasePrice.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">
                        ¥{p.lastCasePrice.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                        ¥{p.latestCaseCost.toFixed(2)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right tabular-nums font-semibold ${
                          diff > 0
                            ? 'text-[#FF3B30]'
                            : diff < 0
                            ? 'text-[#34C759]'
                            : 'text-[#8E8E93]'
                        }`}
                      >
                        {diff > 0 ? `+¥${diff.toFixed(2)}` : `¥${diff.toFixed(2)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
