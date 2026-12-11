import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  FilePlus2,
  Search,
  Send,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { OrderRequest } from '../types';
import {
  addDaysStr,
  diffDaysStr,
  formatDateSlash,
  getTodayStr,
} from '../utils/dateHelper';
import { parsePackSize } from '../utils/xlsxHelper';
import { IosDateInput } from '../components/IosDateInput';
import { SearchableSelect } from '../components/SearchableSelect';

export const OrderWorkflowPage: React.FC = () => {
  const {
    userRole,
    products,
    suppliers,
    orderRequests,
    overdueOrderRequests,
    addOrderRequest,
    confirmOrderRequest,
    startOrderPrepaymentConfirm,
    rejectOrderRequest,
    jumpToPurchaseFromOrder,
  } = useApp();

  const today = getTodayStr();

  // Staff new reminder form state
  const [productId, setProductId] = useState(products[0]?.id ?? '');
  const [productQuery, setProductQuery] = useState(products[0]?.name ?? '');
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const selectedProd = useMemo(
    () => products.find((p) => p.id === productId) ?? products[0],
    [products, productId]
  );
  const [supplierId, setSupplierId] = useState(() => {
    const sup = suppliers.find((s) => s.name === selectedProd?.mainSupplier);
    return sup?.id ?? suppliers[0]?.id ?? '';
  });
  const [caseQty, setCaseQty] = useState('10');
  const [looseQty, setLooseQty] = useState('0');
  const [requestedBy, setRequestedBy] = useState('仓管小李');
  const [note, setNote] = useState('');

  // Fixed global deadline setting for Manager (applies to all confirmations)
  const [globalDeadlineDays, setGlobalDeadlineDays] = useState<number>(3);
  const [globalDeadlineDate, setGlobalDeadlineDate] = useState<string>(() =>
    addDaysStr(today, 3)
  );

  // Manager per-request editable drafts (supplier & qty overrides)
  const [draftMap, setDraftMap] = useState<
    Record<
      string,
      {
        supplierId: string;
        caseQty: number;
        looseQty: number;
      }
    >
  >({});

  const getDraft = (req: OrderRequest) => {
    if (draftMap[req.id]) return draftMap[req.id];
    return {
      supplierId: req.supplierId,
      caseQty: req.caseQty,
      looseQty: req.looseQty,
    };
  };

  const patchDraft = (
    req: OrderRequest,
    patch: Partial<{
      supplierId: string;
      caseQty: number;
      looseQty: number;
    }>
  ) => {
    const cur = getDraft(req);
    setDraftMap((prev) => ({
      ...prev,
      [req.id]: { ...cur, ...patch },
    }));
  };

  const urgentProducts = useMemo(
    () => products.filter((p) => p.stock <= p.minStock).slice(0, 6),
    [products]
  );

  const searchedProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 12);
    const starts: typeof products = [];
    const contains: typeof products = [];
    for (const p of products) {
      const nameL = p.name.toLowerCase();
      const codeL = p.productCode.toLowerCase();
      const barL = p.barcode.toLowerCase();
      const modelL = p.model.toLowerCase();
      if (nameL.startsWith(q) || codeL.startsWith(q) || barL.startsWith(q)) {
        starts.push(p);
      } else if (
        nameL.includes(q) ||
        codeL.includes(q) ||
        barL.includes(q) ||
        modelL.includes(q)
      ) {
        contains.push(p);
      }
    }
    return [...starts, ...contains].slice(0, 15);
  }, [products, productQuery]);

  const pendingList = useMemo(
    () => orderRequests.filter((r) => r.status === 'pending'),
    [orderRequests]
  );

  const trackingList = useMemo(
    () => orderRequests.filter((r) => r.status !== 'pending'),
    [orderRequests]
  );

  const handleProductPick = (pid: string) => {
    setProductId(pid);
    const prod = products.find((p) => p.id === pid);
    if (prod) {
      setProductQuery(prod.name);
      const sup = suppliers.find((s) => s.name === prod.mainSupplier);
      setSupplierId(sup ? sup.id : '');
    }
    setProductDropdownOpen(false);
  };

  const handleStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProd) return;
    if (!supplierId) {
      alert('该商品未绑定主供应商，请先在商品档案中维护或联系管理者指定');
      return;
    }
    const cQty = Math.max(0, Number(caseQty) || 0);
    const lQty = Math.max(0, Number(looseQty) || 0);
    if (cQty === 0 && lQty === 0) return;

    addOrderRequest({
      productId: selectedProd.id,
      supplierId,
      caseQty: cQty,
      looseQty: lQty,
      requestedBy,
      note,
    });
    setNote('');
  };

  const renderStatusBadge = (req: OrderRequest) => {
    if (req.status === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FF9500]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#C97000]">
          <Clock className="h-3 w-3" />
          待管理者确认
        </span>
      );
    }
    if (req.status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-[#8E8E93]">
          已驳回
        </span>
      );
    }
    if (req.status === 'received') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#34C759]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#248A3D]">
          <CheckCircle2 className="h-3 w-3" />
          已入库核销 {req.linkedPurchaseDocNo ? `(${req.linkedPurchaseDocNo})` : ''}
        </span>
      );
    }
    const isOverdue = !!req.deadlineDate && req.deadlineDate < today;
    if (isOverdue) {
      const overdueDays = diffDaysStr(req.deadlineDate!, today);
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FF3B30]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF3B30]">
          <AlertTriangle className="h-3 w-3" />
          超期 {overdueDays} 天 · 疑似漏填进货单
        </span>
      );
    }
    const leftDays = req.deadlineDate ? diffDaysStr(today, req.deadlineDate) : 0;
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#007AFF]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#007AFF]">
        <Clock className="h-3 w-3" />
        已确认待入库 · 剩 {Math.max(0, leftDays)} 天
      </span>
    );
  };

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-hidden p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-bold tracking-tight text-[#1C1C1E]">
              {userRole === 'manager' ? '订货确认与超期预警' : '订货提醒与补货提报'}
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                userRole === 'manager'
                  ? 'bg-[#007AFF]/12 text-[#007AFF]'
                  : 'bg-[#34C759]/12 text-[#248A3D]'
              }`}
            >
              {userRole === 'manager' ? '管理者账号' : '员工账号'}
            </span>
          </div>
          <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
            {userRole === 'manager'
              ? '确认员工提报的订货需求并设定入库期限；确认后直跳「登记采购付款」，超期未录进货单自动红灯提醒'
              : '发现缺货或负库存时提交订货提醒；管理者确认后将跟踪到货期限'}
          </p>
        </div>

        {userRole === 'manager' && (
          <div className="flex items-center gap-2 text-[12px]">
            <span className="rounded-full bg-[#FF9500]/12 px-3 py-1 font-semibold tabular-nums text-[#C97000]">
              待确认 {pendingList.length}
            </span>
            <span className="rounded-full bg-[#FF3B30]/12 px-3 py-1 font-semibold tabular-nums text-[#FF3B30]">
              超期预警 {overdueOrderRequests.length}
            </span>
          </div>
        )}
      </div>

      {/* Overdue Alert Panel (Manager Only) */}
      {userRole === 'manager' && overdueOrderRequests.length > 0 && (
        <div className="ios-card border border-[#FF3B30]/30 bg-[#FF3B30]/[0.04] px-4 py-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-[13.5px] font-bold text-[#FF3B30]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              期限内未录入进货单预警（{overdueOrderRequests.length} 笔疑似漏填进货单）
            </div>
            <span className="text-[11.5px] text-[#8E8E93]">
              核对纸质进货单后，点击右侧按钮直接带入商品补录采购进货单
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {overdueOrderRequests.map((req) => {
              const overdueDays = req.deadlineDate ? diffDaysStr(req.deadlineDate, today) : 1;
              return (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 rounded-[12px] bg-white px-3.5 py-2.5 border border-[#FF3B30]/20"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-semibold text-[#1C1C1E]">
                        {req.productName}
                      </span>
                      <span className="shrink-0 rounded bg-[#FF3B30]/12 px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[#FF3B30]">
                        超期 {overdueDays} 天
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[#8E8E93] tabular-nums">
                      {req.supplierName} · 订货 {req.caseQty}件{req.looseQty ? `${req.looseQty}散` : ''} · 截止 {formatDateSlash(req.deadlineDate)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToPurchaseFromOrder(req)}
                    className="ios-press flex shrink-0 items-center gap-1 rounded-[9px] bg-[#FF3B30] px-3 py-1.5 text-[12px] font-semibold text-white"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    去补录进货单
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="min-h-0 flex-1 overflow-y-auto space-y-4 pr-1">
        {userRole === 'staff' ? (
          <div className="mx-auto w-full max-w-2xl">
            {/* Staff Form: Submit Order Reminder */}
            <form
              onSubmit={handleStaffSubmit}
              className="ios-card space-y-4 p-5"
            >
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[#1C1C1E]">
                <BellRing className="h-4 w-4 text-[#007AFF]" />
                提报新的订货提醒
              </div>

              {urgentProducts.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11.5px] font-medium text-[#8E8E93]">
                    快速点选低库存 / 负库存商品
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {urgentProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleProductPick(p.id)}
                        className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-all ${
                          productId === p.id
                            ? 'bg-[#007AFF] text-white'
                            : p.stock < 0
                              ? 'bg-[#FF3B30]/12 text-[#FF3B30] hover:bg-[#FF3B30]/20'
                              : 'bg-[#F2F2F7] text-[#3A3A3C] hover:bg-[#E5E5EA]'
                        }`}
                      >
                        {p.name.slice(0, 10)} ({p.stock})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3 text-[13px]">
                <div className="relative">
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">
                    商品名称（支持输入前几个字、条码或编号即时搜索）
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
                    <input
                      type="text"
                      value={productQuery}
                      onFocus={() => setProductDropdownOpen(true)}
                      onBlur={() => setTimeout(() => setProductDropdownOpen(false), 160)}
                      onChange={(e) => {
                        setProductQuery(e.target.value);
                        setProductDropdownOpen(true);
                      }}
                      placeholder="输入商品前几个字搜索，如：乔丰、美加、直身杯..."
                      className="h-9 w-full rounded-[10px] border border-black/10 bg-white pr-8 pl-8 outline-none focus:border-[#007AFF]"
                    />
                    {productQuery && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setProductQuery('');
                          setProductDropdownOpen(true);
                        }}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-[#8E8E93] hover:bg-black/[0.06]"
                        title="清除搜索"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {productDropdownOpen && (
                    <div className="absolute right-0 left-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-[12px] border border-black/10 bg-white p-1 shadow-[0_12px_32px_rgba(0,0,0,0.14)]">
                      {searchedProducts.length === 0 ? (
                        <div className="px-3 py-3 text-center text-[12px] text-[#8E8E93]">
                          未找到匹配「{productQuery}」的商品
                        </div>
                      ) : (
                        searchedProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleProductPick(p.id)}
                            className={`flex w-full items-center justify-between rounded-[9px] px-3 py-2 text-left text-[12.5px] transition-colors ${
                              p.id === productId
                                ? 'bg-[#007AFF]/10 text-[#007AFF] font-semibold'
                                : 'hover:bg-[#F2F2F7] text-[#1C1C1E]'
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="truncate font-medium">{p.name}</div>
                              <div className="text-[11px] text-[#8E8E93] tabular-nums">
                                {p.productCode} · {p.packSpec} · {p.mainSupplier}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] tabular-nums font-semibold ${
                                p.stock < 0
                                  ? 'bg-[#FF3B30]/12 text-[#FF3B30]'
                                  : 'bg-[#F2F2F7] text-[#636366]'
                              }`}
                            >
                              库存 {p.stock}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[12px] text-[#8E8E93]">建议件数</label>
                    <input
                      type="number"
                      min={0}
                      value={caseQty}
                      onChange={(e) => setCaseQty(e.target.value)}
                      className="h-9 w-full rounded-[10px] border border-black/10 px-2.5 tabular-nums outline-none focus:border-[#007AFF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[#8E8E93]">散数</label>
                    <input
                      type="number"
                      min={0}
                      value={looseQty}
                      onChange={(e) => setLooseQty(e.target.value)}
                      className="h-9 w-full rounded-[10px] border border-black/10 px-2.5 tabular-nums outline-none focus:border-[#007AFF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[#8E8E93]">提报人</label>
                    <input
                      value={requestedBy}
                      onChange={(e) => setRequestedBy(e.target.value)}
                      className="h-9 w-full rounded-[10px] border border-black/10 px-2.5 outline-none focus:border-[#007AFF]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">补货说明</label>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="例如：新铺货架已空，急需补货..."
                    className="h-9 w-full rounded-[10px] border border-black/10 px-2.5 outline-none focus:border-[#007AFF]"
                  />
                </div>

                {selectedProd && (
                  <div className="flex items-center justify-between rounded-[10px] bg-[#F2F2F7] px-3 py-2 text-[12px] text-[#636366] tabular-nums">
                    <span>
                      规格 {selectedProd.packSpec} · 参考进价 ¥
                      {(selectedProd.latestLooseCost || selectedProd.costPrice).toFixed(2)}
                    </span>
                    <span className="font-semibold text-[#1C1C1E]">
                      预估 ¥
                      {(
                        ((Number(caseQty) || 0) * parsePackSize(selectedProd.packSpec) +
                          (Number(looseQty) || 0)) *
                        (selectedProd.latestLooseCost || selectedProd.costPrice)
                      ).toFixed(2)}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="ios-press flex h-10 w-full items-center justify-center gap-1.5 rounded-[12px] bg-[#007AFF] text-[13.5px] font-semibold text-white shadow-xs"
              >
                <Send className="h-4 w-4" />
                提交订货提醒给管理者
              </button>
            </form>
          </div>
        ) : (
          /* Manager View */
          <div className="space-y-4">
            {/* Pending Queue */}
            <div className="ios-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-3">
                <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[#1C1C1E]">
                  <ShieldCheck className="h-4 w-4 text-[#007AFF]" />
                  待确认订货提醒 ({pendingList.length})
                </div>

                {/* Fixed Global Deadline Control */}
                <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-[#F2F2F7] px-3 py-1.5 text-[12px]">
                  <span className="font-medium text-[#636366]">统一入库期限：</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={globalDeadlineDays}
                    onChange={(e) => {
                      const d = Math.max(1, Number(e.target.value) || 1);
                      setGlobalDeadlineDays(d);
                      setGlobalDeadlineDate(addDaysStr(today, d));
                    }}
                    className="h-7 w-14 rounded-[7px] border border-black/10 bg-white px-2 text-center font-semibold tabular-nums outline-none focus:border-[#007AFF]"
                  />
                  <span className="text-[#8E8E93]">天（截止</span>
                  <IosDateInput
                    value={globalDeadlineDate}
                    onChange={(val) => {
                      setGlobalDeadlineDate(val);
                      setGlobalDeadlineDays(Math.max(1, diffDaysStr(today, val)));
                    }}
                    className="h-7 w-[122px]"
                  />
                  <span className="text-[#8E8E93]">）</span>
                </div>
              </div>

              {pendingList.length === 0 ? (
                <div className="py-8 text-center text-[13px] text-[#8E8E93]">
                  暂无待确认的员工订货提醒
                </div>
              ) : (
                <div className="divide-y divide-black/[0.06]">
                  {pendingList.map((req) => {
                    const draft = getDraft(req);
                    const totalUnits = draft.caseQty * req.packSize + draft.looseQty;
                    const estAmount = Number((totalUnits * req.unitCost).toFixed(2));
                    return (
                      <div key={req.id} className="space-y-3 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-[15px] font-bold text-[#1C1C1E]">
                                {req.productName}
                              </span>
                              <span className="rounded bg-[#F2F2F7] px-2 py-0.5 text-[11px] text-[#636366] tabular-nums">
                                {req.packSpec}
                              </span>
                              {renderStatusBadge(req)}
                            </div>
                            <div className="mt-1 text-[12px] text-[#8E8E93] tabular-nums">
                              单号 {req.reqNo} · 提报人：{req.requestedBy} · 提报日期：
                              {formatDateSlash(req.requestedAt)} · 说明：{req.note}
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="text-[11.5px] text-[#8E8E93]">预估货款</div>
                            <div className="text-[18px] font-bold text-[#007AFF]">
                              ¥{estAmount.toFixed(2)}
                            </div>
                          </div>
                        </div>

                        {/* Manager Controls Row */}
                        <div className="flex flex-wrap items-center gap-3 rounded-[12px] bg-[#F2F2F7]/80 p-3 text-[12.5px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#8E8E93] shrink-0">供应商</span>
                            <SearchableSelect
                              value={draft.supplierId}
                              onChange={(id) => patchDraft(req, { supplierId: id })}
                              options={suppliers.map((s) => ({
                                id: s.id,
                                label: s.name,
                                sublabel: s.category,
                              }))}
                              placeholder="搜索供应商..."
                              className="w-44"
                            />
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[#8E8E93]">件数</span>
                            <input
                              type="number"
                              min={0}
                              value={draft.caseQty}
                              onChange={(e) =>
                                patchDraft(req, { caseQty: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="h-8 w-16 rounded-[8px] border border-black/10 bg-white px-2 tabular-nums outline-none"
                            />
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[#8E8E93]">散数</span>
                            <input
                              type="number"
                              min={0}
                              value={draft.looseQty}
                              onChange={(e) =>
                                patchDraft(req, {
                                  looseQty: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="h-8 w-16 rounded-[8px] border border-black/10 bg-white px-2 tabular-nums outline-none"
                            />
                          </div>

                          <div className="ml-auto flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => rejectOrderRequest(req.id)}
                              className="ios-press flex h-8 items-center gap-1 rounded-[9px] bg-white px-3 text-[12px] font-medium text-[#8E8E93] border border-black/10 hover:text-[#FF3B30]"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              驳回
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                confirmOrderRequest({
                                  id: req.id,
                                  deadlineDays: globalDeadlineDays,
                                  deadlineDate: globalDeadlineDate,
                                  supplierId: draft.supplierId,
                                  caseQty: draft.caseQty,
                                  looseQty: draft.looseQty,
                                  jumpToFinance: false,
                                })
                              }
                              className="ios-press flex h-8 items-center gap-1.5 rounded-[9px] bg-[#34C759] px-3 text-[12px] font-semibold text-white shadow-xs"
                              title="确认订货并记为赊账/月结，货到录进货单时再计入供应商应付"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              确认订货（赊账/月结）
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                startOrderPrepaymentConfirm({
                                  id: req.id,
                                  deadlineDays: globalDeadlineDays,
                                  deadlineDate: globalDeadlineDate,
                                  supplierId: draft.supplierId,
                                  caseQty: draft.caseQty,
                                  looseQty: draft.looseQty,
                                })
                              }
                              className="ios-press flex h-8 items-center gap-1.5 rounded-[9px] bg-[#007AFF] px-3.5 text-[12px] font-semibold text-white shadow-xs"
                            >
                              <Wallet className="h-3.5 w-3.5" />
                              确认并登记预付款
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Confirmed & Tracking Table */}
            <div className="ios-card overflow-hidden">
              <div className="border-b border-black/[0.06] px-4 py-3 text-[14px] font-semibold text-[#1C1C1E]">
                已确认订货与进货核销追踪 ({trackingList.length})
              </div>
              <table className="w-full text-left text-[12.5px]">
                <thead className="bg-[#F2F2F7]/70 text-[#8E8E93]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">订货单号</th>
                    <th className="px-4 py-2.5 font-medium">商品名称</th>
                    <th className="px-4 py-2.5 font-medium">供应商</th>
                    <th className="px-4 py-2.5 font-medium">订货数量</th>
                    <th className="px-4 py-2.5 font-medium">入库期限</th>
                    <th className="px-4 py-2.5 font-medium">结算方式</th>
                    <th className="px-4 py-2.5 font-medium">状态</th>
                    <th className="px-4 py-2.5 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {trackingList.map((req) => (
                    <tr key={req.id} className="hover:bg-[#007AFF]/[0.03]">
                      <td className="px-4 py-2.5 tabular-nums font-medium">{req.reqNo}</td>
                      <td className="px-4 py-2.5 font-semibold text-[#1C1C1E]">
                        {req.productName}
                      </td>
                      <td className="px-4 py-2.5 text-[#636366]">{req.supplierName}</td>
                      <td className="px-4 py-2.5 tabular-nums">
                        <div>
                          {req.caseQty}件{req.looseQty ? `${req.looseQty}散` : ''}
                        </div>
                        {(req.receivedUnits ?? 0) > 0 && req.status === 'confirmed' && (
                          <div className="text-[11px] text-[#007AFF]">
                            已到 {req.receivedUnits} 散
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-[#636366]">
                        {req.deadlineDate ? formatDateSlash(req.deadlineDate) : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {req.paymentRegistered ? (
                          <span className="rounded-full bg-[#007AFF]/10 px-2 py-0.5 text-[11px] font-medium text-[#007AFF]">
                            预付已登记
                          </span>
                        ) : req.status === 'rejected' ? (
                          <span className="text-[11px] text-[#AEAEB2]">—</span>
                        ) : (
                          <span className="rounded-full bg-[#34C759]/12 px-2 py-0.5 text-[11px] font-medium text-[#248A3D]">
                            赊账/月结
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">{renderStatusBadge(req)}</td>
                      <td className="px-4 py-2.5 text-right">
                        {req.status === 'confirmed' ? (
                          <button
                            type="button"
                            onClick={() => jumpToPurchaseFromOrder(req)}
                            className="ios-press inline-flex items-center gap-1 rounded-[8px] bg-[#007AFF]/10 px-2.5 py-1 text-[11.5px] font-semibold text-[#007AFF] hover:bg-[#007AFF]/18"
                          >
                            <FilePlus2 className="h-3 w-3" />
                            补录进货单
                          </button>
                        ) : (
                          <span className="text-[11.5px] text-[#AEAEB2]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
