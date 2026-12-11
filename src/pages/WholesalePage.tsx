import React, { useMemo, useState } from 'react';
import { Download, Pencil, Search } from 'lucide-react';
import { normalizeWh, useApp } from '../store/AppContext';
import type {
  BillLineItem,
  PaymentMethod,
  SalesDocType,
  SalesDocument,
} from '../types';
import { DualGridBilling, recalcLine } from '../components/DualGridBilling';
import { IosModal } from '../components/IosModal';
import { WholesaleReportsView } from '../components/WholesaleReportsView';
import { getTodayStr } from '../utils/dateHelper';
import { exportRowsToXlsx } from '../utils/reportHelper';
import { parsePackSize } from '../utils/xlsxHelper';

type WholesaleView = 'workbench' | 'docs' | 'customers' | 'history_price';

const DOC_TYPE_META: Record<SalesDocType, { title: string; prefix: string }> = {
  outbound: { title: '销售出仓单', prefix: 'PFXS' },
  order: { title: '批发订货单', prefix: 'PFDD' },
  return: { title: '销售退货单', prefix: 'XSTH' },
};

const ACTIVE_SALES_TYPES: SalesDocType[] = ['outbound', 'return'];

const PAY_LABEL_TO_METHOD: Record<string, PaymentMethod> = {
  挂账月结: 'transfer',
  对公转账: 'transfer',
  微信现结: 'wechat',
  支付宝现结: 'alipay',
  现金现结: 'cash',
};

export const WholesalePage: React.FC = () => {
  const {
    products,
    customers,
    salesDocs,
    customerPrices,
    saveSalesDoc,
    updateSalesStatus,
    updateCustomer,
    showToast,
  } = useApp();

  const [view, setView] = useState<WholesaleView>('workbench');
  const [docType, setDocType] = useState<SalesDocType>('outbound');
  const [editingDocId, setEditingDocId] = useState<string>(salesDocs[0]?.id ?? '');

  // History Price Comparison filters
  const [histCustomerId, setHistCustomerId] = useState<string>(customers[0]?.id ?? '');
  const [histKeyword, setHistKeyword] = useState('');

  // Inline Route & Stop Editor Modal
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [editRoute, setEditRoute] = useState('');
  const [editStop, setEditStop] = useState('1');

  const initialDoc = salesDocs[0];
  const [docNo, setDocNo] = useState(
    initialDoc?.docNo ?? `PFXS${getTodayStr().replace(/-/g, '')}001`
  );
  const [date, setDate] = useState(initialDoc?.date ?? getTodayStr());
  const [deliveryDate, setDeliveryDate] = useState(
    initialDoc?.deliveryDate ?? getTodayStr()
  );
  const [customerId, setCustomerId] = useState(
    initialDoc?.customerId ?? customers[0]?.id ?? ''
  );
  const [warehouse, setWarehouse] = useState(() => normalizeWh(initialDoc?.warehouse));
  const [handler, setHandler] = useState(initialDoc?.handler ?? '李业务');
  const [payOption, setPayOption] = useState('挂账月结');
  const [remark, setRemark] = useState(initialDoc?.remark ?? '');
  const [items, setItems] = useState<BillLineItem[]>(initialDoc?.items ?? []);
  const [settlementMode, setSettlementMode] = useState<'credit' | 'paid' | 'partial'>(
    initialDoc?.settlementMode ??
      (initialDoc &&
      initialDoc.receivedAmount + (initialDoc.creditOffsetAmount ?? 0) >=
        initialDoc.totalAmount - 0.009
        ? 'paid'
        : initialDoc && initialDoc.receivedAmount + (initialDoc.creditOffsetAmount ?? 0) > 0.009
          ? 'partial'
          : 'credit')
  );
  const [receivedAmountInput, setReceivedAmountInput] = useState<number>(
    initialDoc?.receivedAmount ?? 0
  );

  const currentDocRecord = salesDocs.find((d) => d.id === editingDocId);
  const currentStatus = currentDocRecord?.status ?? 'draft';
  const activeCustomer = customers.find((c) => c.id === customerId);

  const loadDocument = (doc: SalesDocument) => {
    const settled = doc.receivedAmount + (doc.creditOffsetAmount ?? 0);
    const mode =
      doc.settlementMode ??
      (settled >= doc.totalAmount - 0.009
        ? 'paid'
        : settled > 0.009
          ? 'partial'
          : 'credit');
    const restoredPayOption =
      mode === 'credit'
        ? '挂账月结'
        : doc.paymentMethod === 'wechat'
          ? '微信现结'
          : doc.paymentMethod === 'alipay'
            ? '支付宝现结'
            : doc.paymentMethod === 'cash'
              ? '现金现结'
              : '对公转账';

    setEditingDocId(doc.id);
    setDocType(doc.docType);
    setDocNo(doc.docNo);
    setDate(doc.date);
    setDeliveryDate(doc.deliveryDate);
    setCustomerId(doc.customerId);
    setWarehouse(normalizeWh(doc.warehouse));
    setHandler(doc.handler);
    setPayOption(restoredPayOption);
    setRemark(doc.remark);
    setItems(doc.items);
    setSettlementMode(mode);
    setReceivedAmountInput(doc.receivedAmount);
    setView('workbench');
  };

  const createNewDocument = (type: SalesDocType = docType) => {
    if (
      view === 'workbench' &&
      currentStatus === 'draft' &&
      items.length > 0 &&
      !window.confirm('当前单据尚未保存/过账，新建或切换将清空已选商品，确定继续？')
    ) {
      return;
    }
    const meta = DOC_TYPE_META[type];
    const seq = String(salesDocs.length + 1).padStart(3, '0');
    const today = getTodayStr();
    setEditingDocId(`sd-${Date.now()}`);
    setDocType(type);
    setDocNo(`${meta.prefix}${today.replace(/-/g, '')}${seq}`);
    setDate(today);
    setDeliveryDate(today);
    setCustomerId(customers[0]?.id ?? '');
    setWarehouse('总仓');
    setHandler('李业务');
    setPayOption('挂账月结');
    setRemark('');
    setItems([]);
    setSettlementMode('credit');
    setReceivedAmountInput(0);
    setView('workbench');
  };

  const buildDocPayload = (): SalesDocument => {
    const cus = customers.find((c) => c.id === customerId);
    const totalCases = items.reduce((s, i) => s + i.caseQty, 0);
    const totalLooseQty = items.reduce((s, i) => s + i.caseQty * i.packSize + i.looseQty, 0);
    const totalAmount = Number(items.reduce((s, i) => s + i.amount, 0).toFixed(2));
    const totalCost = Number(
      items
        .reduce((s, i) => s + (i.caseQty * i.packSize + i.looseQty) * i.costPrice, 0)
        .toFixed(2)
    );
    const receivedAmount =
      settlementMode === 'paid'
        ? totalAmount
        : settlementMode === 'credit'
          ? 0
          : Math.min(totalAmount, Math.max(0, receivedAmountInput));
    return {
      id: editingDocId || `sd-${Date.now()}`,
      docType,
      docNo,
      date,
      deliveryDate,
      customerId,
      customerName: cus?.name ?? '散客',
      customerDebt: cus?.receivableBalance ?? 0,
      warehouse,
      handler,
      remark,
      maker: '林晓',
      auditor: currentDocRecord?.auditor ?? '',
      status: currentStatus,
      items,
      totalCases,
      totalLooseQty,
      totalAmount,
      totalCost,
      profit: Number((totalAmount - totalCost).toFixed(2)),
      receivedAmount,
      paymentMethod: PAY_LABEL_TO_METHOD[payOption] ?? 'transfer',
      settlementMode,
    };
  };

  const handleSave = () => {
    const doc = buildDocPayload();
    setEditingDocId(doc.id);
    saveSalesDoc(doc);
  };

  const handleAudit = () => {
    const doc = buildDocPayload();
    setEditingDocId(doc.id);
    saveSalesDoc(doc);
    updateSalesStatus(doc.id, 'audited');
  };

  const handleComplete = () => {
    const doc = buildDocPayload();
    setEditingDocId(doc.id);
    saveSalesDoc(doc);
    updateSalesStatus(doc.id, 'completed');
  };

  const handleVoid = () => {
    const doc = buildDocPayload();
    setEditingDocId(doc.id);
    saveSalesDoc(doc);
    updateSalesStatus(doc.id, 'voided');
  };

  const histPriceRows = useMemo(() => {
    const q = histKeyword.trim().toLowerCase();
    const custPriceMap = new Map(
      customerPrices
        .filter((cp) => cp.customerId === histCustomerId)
        .map((cp) => [cp.productId, cp])
    );
    return products
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.productCode.toLowerCase().includes(q) ||
          p.storeCode.toLowerCase().includes(q)
      )
      .map((p) => {
        const hit = custPriceMap.get(p.id);
        const packSize = parsePackSize(p.packSpec);
        const caseCost = Number((p.costPrice * packSize).toFixed(2));
        const activeCase = hit?.casePrice ?? p.wholesaleCasePrice;
        const unitProfit = Number((activeCase - caseCost).toFixed(2));
        return { p, hit, caseCost, unitProfit };
      });
  }, [products, customerPrices, histCustomerId, histKeyword]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden p-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[20px] font-bold tracking-tight text-[#1C1C1E]">
            批发销售
          </h1>
          {view === 'workbench' && (
            <div className="flex items-center rounded-[10px] bg-white p-0.5 border border-black/[0.07]">
              {ACTIVE_SALES_TYPES.map((t) => (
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
          {view === 'workbench' && activeCustomer && (
            <button
              type="button"
              onClick={() => {
                setEditRoute(activeCustomer.route || '');
                setEditStop(String(activeCustomer.deliveryOrder || 1));
                setRouteModalOpen(true);
              }}
              className="ios-press flex items-center gap-1.5 rounded-full bg-[#34C759]/12 px-3 py-1 text-[12px] font-semibold text-[#248A3D] tabular-nums hover:bg-[#34C759]/20"
              title="点击直接修改该客户的配送路线与第几站"
            >
              <span>
                {activeCustomer.route
                  ? `路线：${activeCustomer.route} · 第 ${activeCustomer.deliveryOrder || 1} 站`
                  : '未分配路线 · 点击设置'}
              </span>
              <Pencil className="h-3 w-3 opacity-75" />
            </button>
          )}
        </div>

        <div className="flex items-center rounded-[12px] bg-[#E5E5EA]/85 p-1">
          {[
            { id: 'workbench' as const, label: '批发开单工作台' },
            { id: 'docs' as const, label: `单据与明细查询 (${salesDocs.length})` },
            { id: 'customers' as const, label: '客户销售分析' },
            { id: 'history_price' as const, label: '历史售价对比' },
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

      {/* View 1: Wholesale Dual-Grid Workbench */}
      {view === 'workbench' && (
        <div className="min-h-0 flex-1">
          <DualGridBilling
            mode="wholesale"
            docTitle={DOC_TYPE_META[docType].title}
            docNo={docNo}
            status={currentStatus}
            date={date}
            deliveryDate={deliveryDate}
            partnerId={customerId}
            partners={customers.map((c) => ({
              id: c.id,
              name: `${c.name} (${c.level})`,
              debt: c.receivableBalance,
            }))}
            warehouse={warehouse}
            handler={handler}
            invoiceOrPayLabel="结算"
            invoiceOrPayValue={payOption}
            invoiceOrPayOptions={[
              '挂账月结',
              '对公转账',
              '微信现结',
              '支付宝现结',
              '现金现结',
            ]}
            remark={remark}
            maker="林晓"
            auditor={currentDocRecord?.auditor ?? ''}
            wmsLocked={Boolean(currentDocRecord?.wmsSent)}
            creditOffsetAmount={currentDocRecord?.creditOffsetAmount ?? 0}
            items={items}
            settlementMode={settlementMode}
            settledNowAmount={receivedAmountInput}
            onChangeSettlement={(patch) => {
              if (patch.settlementMode !== undefined) {
                setSettlementMode(patch.settlementMode);
                if (patch.settlementMode === 'credit') setPayOption('挂账月结');
                else if (payOption === '挂账月结') setPayOption('对公转账');
              }
              if (patch.settledNowAmount !== undefined)
                setReceivedAmountInput(patch.settledNowAmount);
            }}
            onChangeHeader={(patch) => {
              if (patch.date !== undefined) setDate(patch.date);
              if (patch.deliveryDate !== undefined) setDeliveryDate(patch.deliveryDate);
              if (patch.partnerId !== undefined && patch.partnerId !== customerId) {
                const newCid = patch.partnerId;
                setCustomerId(newCid);
                if (
                  items.length > 0 &&
                  window.confirm('已切换客户，是否按新客户的历史价/标准批发价刷新下方已选商品单价？')
                ) {
                  const newPriceMap = new Map(
                    customerPrices
                      .filter((cp) => cp.customerId === newCid)
                      .map((cp) => [cp.productId, cp])
                  );
                  const prodMap = new Map(products.map((p) => [p.id, p]));
                  setItems((prevItems) =>
                    prevItems.map((line) => {
                      const hit = newPriceMap.get(line.productId);
                      const prod = prodMap.get(line.productId);
                      if (!prod) return line;
                      const nextCasePrice = hit?.casePrice ?? prod.wholesaleCasePrice;
                      const nextLoosePrice = hit?.loosePrice ?? prod.wholesaleLoosePrice;
                      return recalcLine({
                        ...line,
                        casePrice: nextCasePrice,
                        loosePrice: nextLoosePrice,
                      });
                    })
                  );
                }
              }
              if (patch.warehouse !== undefined) setWarehouse(patch.warehouse);
              if (patch.handler !== undefined) setHandler(patch.handler);
              if (patch.invoiceOrPayValue !== undefined) {
                setPayOption(patch.invoiceOrPayValue);
                if (patch.invoiceOrPayValue === '挂账月结') {
                  setSettlementMode('credit');
                } else if (settlementMode === 'credit') {
                  setSettlementMode('paid');
                }
              }
              if (patch.remark !== undefined) setRemark(patch.remark);
            }}
            onChangeItems={setItems}
            onNewDoc={() => createNewDocument(docType)}
            onSave={handleSave}
            onAudit={handleAudit}
            onUnaudit={() => editingDocId && updateSalesStatus(editingDocId, 'draft')}
            onComplete={handleComplete}
            onVoid={handleVoid}
          />
        </div>
      )}

      {/* View 2 & 3: Wholesale Docs & Customer Sales Reports */}
      {(view === 'docs' || view === 'customers') && (
        <WholesaleReportsView mode={view} onOpenDoc={loadDocument} />
      )}

      {/* View 3: Customer-Specific Historical Selling Price Comparison */}
      {view === 'history_price' && (
        <div className="ios-card flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-3.5">
            <div>
              <div className="text-[14.5px] font-semibold">
                客户专属历史售价对比
              </div>
              <div className="text-[11.5px] text-[#8E8E93]">
                对比各批发客户上次成交件价/散价与标准批发价；开单时自动带出客户上次价
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={histCustomerId}
                onChange={(e) => setHistCustomerId(e.target.value)}
                className="h-9 rounded-[10px] border border-black/10 bg-white px-3 text-[13px] font-medium"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.level})
                  </option>
                ))}
              </select>

              <div className="relative w-56">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
                <input
                  type="text"
                  value={histKeyword}
                  onChange={(e) => setHistKeyword(e.target.value)}
                  placeholder="筛选商品名称 / 编号..."
                  className="h-9 w-full rounded-[10px] bg-[#F2F2F7] pr-3 pl-8 text-[12.5px] outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  const custName = customers.find((c) => c.id === histCustomerId)?.name ?? '客户';
                  exportRowsToXlsx(
                    '历史售价对比',
                    `${custName}_历史售价对比`,
                    histPriceRows.map(({ p, hit, caseCost, unitProfit }) => ({
                      商品编号: p.productCode,
                      名称: p.name,
                      规格: p.packSpec,
                      件成本参考: caseCost,
                      标准批发件价: p.wholesaleCasePrice,
                      该客户上次件价: hit ? hit.casePrice : '未成交过',
                      该客户上次散价: hit ? hit.loosePrice : '—',
                      单件毛利: unitProfit,
                      上次成交日期: hit?.lastDate ?? '—',
                      来源单号: hit?.docNo ?? '—',
                    }))
                  );
                  showToast('已导出客户历史售价对比 Excel');
                }}
                className="ios-press flex h-9 items-center gap-1.5 rounded-[10px] bg-[#34C759]/12 px-3 text-[12px] font-semibold text-[#248A3D]"
              >
                <Download className="h-3.5 w-3.5" />
                导出 Excel
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto">
            <table className="w-full text-left text-[12.5px] whitespace-nowrap">
              <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                <tr>
                  <th className="px-4 py-2.5">商品编号</th>
                  <th className="px-4 py-2.5">名称 / 规格</th>
                  <th className="px-4 py-2.5 text-right">件成本参考</th>
                  <th className="px-4 py-2.5 text-right">标准批发件价</th>
                  <th className="px-4 py-2.5 text-right">该客户上次件价</th>
                  <th className="px-4 py-2.5 text-right">该客户上次散价</th>
                  <th className="px-4 py-2.5 text-right">单件毛利</th>
                  <th className="px-4 py-2.5">上次成交日期</th>
                  <th className="px-4 py-2.5">来源单号</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {histPriceRows.map(({ p, hit, caseCost, unitProfit }) => (
                  <tr key={p.id} className="hover:bg-[#F9F9FB]">
                    <td className="px-4 py-2.5 tabular-nums text-[#007AFF]">
                      {p.productCode}
                    </td>
                    <td className="px-4 py-2.5 font-semibold">
                      {p.name}
                      <span className="ml-1.5 rounded bg-[#F2F2F7] px-1.5 py-0.5 text-[10.5px] font-normal text-[#8E8E93]">
                        {p.packSpec}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">
                      ¥{caseCost.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#636366]">
                      ¥{p.wholesaleCasePrice.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-bold">
                      {hit ? (
                        <span className="text-[#007AFF]">¥{hit.casePrice.toFixed(2)}</span>
                      ) : (
                        <span className="font-normal text-[#AEAEB2]">未成交过</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {hit ? `¥${hit.loosePrice.toFixed(2)}` : '—'}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right tabular-nums font-semibold ${
                        unitProfit >= 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'
                      }`}
                    >
                      ¥{unitProfit.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-[#8E8E93]">
                      {hit?.lastDate ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-[#8E8E93]">
                      {hit?.docNo ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick Route & Delivery Stop Modal */}
      <IosModal
        open={routeModalOpen}
        onClose={() => setRouteModalOpen(false)}
        title="修改配送路线与站序"
        subtitle={activeCustomer ? `客户：${activeCustomer.name}` : undefined}
        maxWidth="max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!activeCustomer) return;
            updateCustomer({
              ...activeCustomer,
              route: editRoute.trim() || activeCustomer.route,
              deliveryOrder: Math.max(1, Math.round(Number(editStop) || 1)),
            });
            setRouteModalOpen(false);
          }}
          className="space-y-4 text-[13px]"
        >
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">配送路线</label>
            <input
              type="text"
              value={editRoute}
              onChange={(e) => setEditRoute(e.target.value)}
              placeholder="例如：电白水东线"
              className="h-10 w-full rounded-[10px] border border-black/10 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">
              配送顺序（第几站）
            </label>
            <input
              type="number"
              min={1}
              value={editStop}
              onChange={(e) => setEditStop(e.target.value)}
              className="h-10 w-full rounded-[10px] border border-black/10 px-3 font-semibold tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setRouteModalOpen(false)}
              className="ios-press rounded-[10px] bg-[#E5E5EA] px-4 py-2 font-medium"
            >
              取消
            </button>
            <button
              type="submit"
              className="ios-press rounded-[10px] bg-[#007AFF] px-5 py-2 font-semibold text-white"
            >
              保存修改
            </button>
          </div>
        </form>
      </IosModal>
    </div>
  );
};
