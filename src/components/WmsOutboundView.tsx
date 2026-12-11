import React, { useMemo, useState } from 'react';
import {
  ArchiveRestore,
  ArrowDownLeft,
  ArrowUpRight,
  BookmarkPlus,
  Clock,
  FilePlus2,
  List,
  PackageCheck,
  Printer,
  RotateCcw,
  Save,
  ScanBarcode,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { HeldReviewOrder } from '../types';
import { playErrorTone, playScanBeep } from '../utils/sound';
import { IosModal } from './IosModal';

type OutboundSubTab = 'check' | 'totes' | 'staging';

interface CheckedBoxEntry {
  seq: number;
  lineId: string;
  productCode: string;
  name: string;
  barcode: string;
  model: string;
  qty: number;
  boxNo: number;
}

export const WmsOutboundView: React.FC = () => {
  const {
    products,
    customers,
    pickTasks,
    stagingItems,
    customerTotes,
    customerToteLogs,
    heldReviews,
    soundEnabled,
    completeOutboundCheck,
    saveHeldReview,
    deleteHeldReview,
    issueCustomerTotes,
    recycleCustomerTotes,
    confirmStagingShip,
    returnStagingItem,
    showToast,
  } = useApp();

  const [sub, setSub] = useState<OutboundSubTab>('check');

  // === 1. 出货复核台 (Screenshot 5: Left 待复核 / Right 复核区) ===
  const toCheckTasks = useMemo(
    () => pickTasks.filter((t) => t.status === 'to_check' || t.status === 'picking'),
    [pickTasks]
  );
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    () => toCheckTasks[0]?.id ?? ''
  );
  const activeTask =
    toCheckTasks.find((t) => t.id === selectedTaskId) ?? toCheckTasks[0] ?? null;

  const [leftKeyword, setLeftKeyword] = useState('');
  const [rightBarcode, setRightBarcode] = useState('');
  const [directEditQty, setDirectEditQty] = useState(true);
  const [currentBoxNo, setCurrentBoxNo] = useState(1);
  const [filterBoxNo, setFilterBoxNo] = useState<'all' | number>('all');
  const [checkedEntries, setCheckedEntries] = useState<CheckedBoxEntry[]>([]);
  const [heldModalOpen, setHeldModalOpen] = useState(false);

  const prodMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const leftPendingLines = useMemo(() => {
    if (!activeTask) return [];
    const q = leftKeyword.trim().toLowerCase();
    return activeTask.lines
      .filter((l) => {
        const p = prodMap.get(l.productId);
        return (
          !q ||
          l.name.toLowerCase().includes(q) ||
          l.productCode.toLowerCase().includes(q) ||
          (p?.barcode ?? '').toLowerCase().includes(q)
        );
      })
      .map((l) => {
        const p = prodMap.get(l.productId);
        const reviewedQty = checkedEntries
          .filter((e) => e.lineId === l.id)
          .reduce((s, e) => s + e.qty, 0);
        return {
          ...l,
          model: p?.model ?? '',
          barcode: p?.barcode ?? '',
          reviewedQty,
        };
      });
  }, [activeTask, leftKeyword, prodMap, checkedEntries]);

  const rightVisibleEntries = useMemo(
    () =>
      checkedEntries.filter(
        (e) => filterBoxNo === 'all' || e.boxNo === filterBoxNo
      ),
    [checkedEntries, filterBoxNo]
  );

  const boxNumbers = useMemo(() => {
    const set = new Set<number>([currentBoxNo]);
    checkedEntries.forEach((e) => set.add(e.boxNo));
    return Array.from(set).sort((a, b) => a - b);
  }, [checkedEntries, currentBoxNo]);

  const addLineToCurrentBox = (lineId: string) => {
    const line = leftPendingLines.find((l) => l.id === lineId);
    if (!line) return;
    playScanBeep(soundEnabled);
    setCheckedEntries((prev) => {
      const hitIdx = prev.findIndex(
        (e) => e.lineId === lineId && e.boxNo === currentBoxNo
      );
      if (hitIdx >= 0) {
        return prev.map((e, i) =>
          i === hitIdx ? { ...e, qty: e.qty + 1 } : e
        );
      }
      return [
        ...prev,
        {
          seq: prev.length + 1,
          lineId: line.id,
          productCode: line.productCode,
          name: line.name,
          barcode: line.barcode,
          model: line.model,
          qty: 1,
          boxNo: currentBoxNo,
        },
      ];
    });
  };

  const handleRightScanEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !rightBarcode.trim()) return;
    const q = rightBarcode.trim();
    const hit = leftPendingLines.find(
      (l) => l.barcode === q || l.productCode === q || l.name.includes(q)
    );
    if (!hit) {
      playErrorTone(soundEnabled);
      showToast('待复核单中未找到该条码/编号', 'warning');
      return;
    }
    addLineToCurrentBox(hit.id);
    setRightBarcode('');
  };

  const handleSaveReview = () => {
    if (!activeTask) return;
    if (checkedEntries.length === 0) {
      showToast('请先扫码或录入至少一件复核商品', 'warning');
      return;
    }
    const lineTotals = activeTask.lines.map((l) => ({
      lineId: l.id,
      actualQty: checkedEntries
        .filter((e) => e.lineId === l.id)
        .reduce((s, e) => s + e.qty, 0),
    }));
    const boxCodes = Array.from(
      new Set(checkedEntries.map((e) => `BOX-${String(e.boxNo).padStart(2, '0')}`))
    );
    completeOutboundCheck(
      activeTask.id,
      lineTotals,
      boxCodes,
      '管理员',
      `复核装箱共 ${boxCodes.length || 1} 箱`
    );
    setCheckedEntries([]);
    setCurrentBoxNo(1);
  };

  const handleHoldReview = () => {
    if (!activeTask || checkedEntries.length === 0) return;
    saveHeldReview({
      salesDocNo: activeTask.salesDocNo,
      taskId: activeTask.id,
      currentBoxNo,
      checkedEntries,
    });
    setCheckedEntries([]);
    setCurrentBoxNo(1);
  };

  const handleRestoreHeld = (held: HeldReviewOrder) => {
    setSelectedTaskId(held.taskId);
    setCurrentBoxNo(held.currentBoxNo);
    setCheckedEntries(held.checkedEntries);
    deleteHeldReview(held.id);
    setHeldModalOpen(false);
    showToast(`已恢复复核挂单 ${held.salesDocNo}`, 'info');
  };

  // === 2. 周转箱库存管理 (Screenshot 6: Customer Crate Balance Ledger) ===
  const [toteCustomerFilter, setToteCustomerFilter] = useState('');
  const [toteLogOpen, setToteLogOpen] = useState(false);
  const [toteActionModal, setToteActionModal] = useState<'issue' | 'recycle' | null>(
    null
  );
  const [actionCustName, setActionCustName] = useState(
    customers[0]?.name ?? ''
  );
  const [actionQty, setActionQty] = useState('2');
  const [actionDeliveryNo, setActionDeliveryNo] = useState('');
  const [actionNote, setActionNote] = useState('');

  const filteredCustomerTotes = useMemo(() => {
    const q = toteCustomerFilter.trim().toLowerCase();
    return customerTotes.filter(
      (c) =>
        !q ||
        c.customerName.toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q)
    );
  }, [customerTotes, toteCustomerFilter]);

  // === 3. 暂存仓存货明细 (Screenshot 7) ===
  const [stgCust, setStgCust] = useState('');
  const [stgPackNo, setStgPackNo] = useState('');
  const [stgSalesNo, setStgSalesNo] = useState('');
  const [stgHandler, setStgHandler] = useState('');
  const [driverName, setDriverName] = useState('张师傅');

  const filteredStaging = useMemo(() => {
    return stagingItems.filter(
      (s) =>
        (!stgCust || s.customerName.includes(stgCust)) &&
        (!stgPackNo || s.packNo.includes(stgPackNo)) &&
        (!stgSalesNo || s.salesDocNo.includes(stgSalesNo)) &&
        (!stgHandler || s.handler.includes(stgHandler))
    );
  }, [stagingItems, stgCust, stgPackNo, stgSalesNo, stgHandler]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'check', label: `出货复核台 (${toCheckTasks.length})` },
            { id: 'totes', label: `周转箱库存管理 (${customerTotes.length})` },
            {
              id: 'staging',
              label: `暂存仓存货明细 (${stagingItems.filter((s) => s.status === 'staged').length})`,
            },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSub(t.id)}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
              sub === t.id
                ? 'bg-[#1C1C1E] text-white shadow-2xs'
                : 'bg-white text-[#636366] border border-black/[0.06]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* === 1. 出货复核台 (Screenshot 5) === */}
      {sub === 'check' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
          {/* Top Action Toolbar */}
          <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[12.5px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCheckedEntries([]);
                  setCurrentBoxNo(1);
                }}
                className="flex items-center gap-1 rounded-[8px] bg-[#F2F2F7] px-2.5 py-1.5 font-medium"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-[#007AFF]" /> 新单
              </button>
              <button
                type="button"
                disabled={!activeTask}
                onClick={handleSaveReview}
                className="ios-press flex items-center gap-1 rounded-[8px] bg-[#007AFF] px-3 py-1.5 font-semibold text-white disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" /> 保存(完成复核)
              </button>
              <button
                type="button"
                disabled={!activeTask || checkedEntries.length === 0}
                onClick={handleHoldReview}
                className="flex items-center gap-1 rounded-[8px] bg-[#F2F2F7] px-2.5 py-1.5 font-medium disabled:opacity-40"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-[#5856D6]" /> 挂单
              </button>
              <button
                type="button"
                onClick={() => setHeldModalOpen(true)}
                className="flex items-center gap-1 rounded-[8px] bg-[#F2F2F7] px-2.5 py-1.5 font-medium"
              >
                <Clock className="h-3.5 w-3.5 text-[#FF9500]" /> 取单 ({heldReviews.length})
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1 rounded-[8px] bg-[#F2F2F7] px-2.5 py-1.5 font-medium"
              >
                <Printer className="h-3.5 w-3.5 text-[#007AFF]" /> 标签
              </button>
              <button
                type="button"
                onClick={() => {
                  setCheckedEntries([]);
                  setCurrentBoxNo(1);
                  showToast('已清空当前复核箱明细', 'info');
                }}
                className="flex items-center gap-1 rounded-[8px] bg-[#FF3B30]/10 px-2.5 py-1.5 font-medium text-[#FF3B30]"
              >
                <XCircle className="h-3.5 w-3.5" /> 作废
              </button>
            </div>

            <div className="flex items-center gap-2 text-[12px]">
              <span className="text-[#8E8E93]">复核员</span>
              <span className="rounded-[8px] bg-[#E8F8EE] px-2.5 py-1 font-semibold text-[#248A3D]">
                管理员
              </span>
            </div>
          </div>

          {!activeTask ? (
            <div className="ios-card flex flex-1 flex-col items-center justify-center text-[#8E8E93]">
              <PackageCheck className="mb-2 h-9 w-9 text-[#34C759]" />
              <div>暂无待复核单据，请先在「送单与拣货」完成拣货</div>
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12 overflow-hidden">
              {/* Left Pane: 待复核 */}
              <div className="ios-card flex min-h-0 flex-col overflow-hidden lg:col-span-6">
                <div className="border-b border-black/[0.06] bg-[#FAFAFC] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-bold text-[#1C1C1E]">待复核</span>
                    <span className="text-[11.5px] text-[#8E8E93]">
                      点击商品行快速加入右侧当前箱
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[12px]">
                    <select
                      value={activeTask.id}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        if (nextId === activeTask.id) return;
                        if (
                          checkedEntries.length > 0 &&
                          !window.confirm('当前复核尚未保存，切换单据将清空已扫记录，确定切换？')
                        ) {
                          return;
                        }
                        setSelectedTaskId(nextId);
                        setCheckedEntries([]);
                        setCurrentBoxNo(1);
                        setFilterBoxNo('all');
                      }}
                      className="h-8 rounded-[8px] border border-black/10 bg-white px-2 font-medium"
                    >
                      {toCheckTasks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.salesDocNo} · {t.customerName}
                        </option>
                      ))}
                    </select>
                    <input
                      value={leftKeyword}
                      onChange={(e) => setLeftKeyword(e.target.value)}
                      placeholder="关键字(名称/条码/编号)..."
                      className="h-8 rounded-[8px] border border-black/10 bg-white px-2.5"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-auto">
                  <table className="w-full text-left text-[12px] whitespace-nowrap">
                    <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                      <tr>
                        <th className="px-3 py-2">商品名称</th>
                        <th className="px-2 py-2">型号</th>
                        <th className="px-2 py-2">规格</th>
                        <th className="px-2 py-2 text-right">拣货数量</th>
                        <th className="px-2 py-2 text-right">已复核</th>
                        <th className="px-3 py-2">商品编号</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {leftPendingLines.map((l) => (
                        <tr
                          key={l.id}
                          onClick={() => addLineToCurrentBox(l.id)}
                          className={`cursor-pointer ${
                            l.reviewedQty >= l.expectedQty
                              ? 'bg-[#34C759]/[0.06]'
                              : 'hover:bg-[#007AFF]/[0.05]'
                          }`}
                        >
                          <td className="px-3 py-2 font-semibold">{l.name}</td>
                          <td className="px-2 py-2 text-[#8E8E93]">{l.model || '—'}</td>
                          <td className="px-2 py-2">{l.packSpec}</td>
                          <td className="px-2 py-2 text-right tabular-nums font-medium">
                            {l.pickedQty || l.expectedQty}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums font-bold text-[#007AFF]">
                            {l.reviewedQty}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-[#8E8E93]">
                            {l.productCode}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right Pane: 复核区 (当前箱号 / 封箱 / 条码扫描) */}
              <div className="ios-card flex min-h-0 flex-col overflow-hidden lg:col-span-6">
                <div className="border-b border-black/[0.06] bg-[#FAFAFC] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-[#1C1C1E]">复核区</span>
                    <div className="flex items-center gap-2 text-[12px]">
                      <label className="flex items-center gap-1 text-[#FF3B30] font-medium">
                        <input
                          type="checkbox"
                          checked={directEditQty}
                          onChange={(e) => setDirectEditQty(e.target.checked)}
                        />
                        直接改数量
                      </label>
                      <span className="text-[#8E8E93]">当前箱号</span>
                      <span className="tabular-nums rounded-[7px] bg-[#007AFF]/12 px-2.5 py-0.5 font-bold text-[#007AFF]">
                        {currentBoxNo}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentBoxNo((b) => b + 1);
                          showToast(`第 ${currentBoxNo} 箱已封箱，切换到第 ${currentBoxNo + 1} 箱`, 'info');
                        }}
                        className="ios-press rounded-[8px] bg-[#34C759] px-2.5 py-1 text-[11.5px] font-semibold text-white"
                      >
                        封箱(E)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[12px]">
                    <div className="relative col-span-2">
                      <ScanBarcode className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#007AFF]" />
                      <input
                        value={rightBarcode}
                        onChange={(e) => setRightBarcode(e.target.value)}
                        onKeyDown={handleRightScanEnter}
                        placeholder="条码编号回车装箱..."
                        className="h-8 w-full rounded-[8px] border border-black/10 bg-white pr-2 pl-8"
                      />
                    </div>
                    <select
                      value={filterBoxNo}
                      onChange={(e) =>
                        setFilterBoxNo(e.target.value === 'all' ? 'all' : Number(e.target.value))
                      }
                      className="h-8 rounded-[8px] border border-black/10 bg-white px-2"
                    >
                      <option value="all">全部箱号</option>
                      {boxNumbers.map((b) => (
                        <option key={b} value={b}>
                          第 {b} 箱
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex-1 overflow-auto">
                  <table className="w-full text-left text-[12px] whitespace-nowrap">
                    <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                      <tr>
                        <th className="px-3 py-2">次序</th>
                        <th className="px-2 py-2">名称</th>
                        <th className="px-2 py-2 text-right">复核数量</th>
                        <th className="px-2 py-2">箱号</th>
                        <th className="px-2 py-2">条码</th>
                        <th className="px-2 py-2 text-center">删</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {rightVisibleEntries.map((entry, idx) => (
                        <tr key={`${entry.lineId}-${entry.boxNo}`} className="hover:bg-[#F9F9FB]">
                          <td className="px-3 py-2 tabular-nums text-[#8E8E93]">{idx + 1}</td>
                          <td className="px-2 py-2 font-semibold">{entry.name}</td>
                          <td className="px-2 py-2 text-right">
                            {directEditQty ? (
                              <input
                                type="number"
                                min={1}
                                value={entry.qty}
                                onChange={(e) => {
                                  const q = Math.max(1, Number(e.target.value) || 1);
                                  setCheckedEntries((prev) =>
                                    prev.map((x) =>
                                      x.lineId === entry.lineId && x.boxNo === entry.boxNo
                                        ? { ...x, qty: q }
                                        : x
                                    )
                                  );
                                }}
                                className="w-14 rounded border border-black/10 bg-white px-1.5 py-0.5 text-right font-bold tabular-nums text-[#007AFF]"
                              />
                            ) : (
                              <span className="tabular-nums font-bold">{entry.qty}</span>
                            )}
                          </td>
                          <td className="px-2 py-2 tabular-nums">
                            <span className="rounded bg-[#5856D6]/12 px-1.5 py-0.5 text-[11px] font-semibold text-[#5856D6]">
                              第{entry.boxNo}箱
                            </span>
                          </td>
                          <td className="px-2 py-2 tabular-nums text-[#8E8E93]">
                            {entry.barcode || entry.productCode}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setCheckedEntries((prev) =>
                                  prev.filter(
                                    (x) =>
                                      !(x.lineId === entry.lineId && x.boxNo === entry.boxNo)
                                  )
                                )
                              }
                              className="text-[#FF3B30]"
                            >
                              <Trash2 className="inline h-3.5 w-3.5" />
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
        </div>
      )}

      {/* === 2. 周转箱库存管理 (Screenshot 6: Customer Crate Balance Ledger) === */}
      {sub === 'totes' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="ios-card flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 text-[12.5px]">
            <div className="flex items-center gap-2">
              <span className="text-[#8E8E93]">客户</span>
              <input
                value={toteCustomerFilter}
                onChange={(e) => setToteCustomerFilter(e.target.value)}
                placeholder="搜客户编号或名称..."
                className="h-8 w-52 rounded-[9px] border border-black/10 bg-[#F9F9FB] px-2.5"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setToteLogOpen(true)}
                className="flex items-center gap-1 rounded-[9px] bg-[#F2F2F7] px-3 py-1.5 font-medium"
              >
                <List className="h-3.5 w-3.5 text-[#007AFF]" /> 明细 ({customerToteLogs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionQty('2');
                  setActionDeliveryNo('');
                  setActionNote('');
                  setToteActionModal('issue');
                }}
                className="ios-press flex items-center gap-1 rounded-[9px] bg-[#007AFF] px-3 py-1.5 font-semibold text-white"
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> 发出
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionQty('2');
                  setActionDeliveryNo('');
                  setActionNote('');
                  setToteActionModal('recycle');
                }}
                className="ios-press flex items-center gap-1 rounded-[9px] bg-[#34C759] px-3 py-1.5 font-semibold text-white"
              >
                <ArrowDownLeft className="h-3.5 w-3.5" /> 回收
              </button>
            </div>
          </div>

          <div className="ios-card min-h-0 flex-1 overflow-auto">
            <table className="w-full text-left text-[13px] whitespace-nowrap">
              <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                <tr>
                  <th className="px-5 py-3">客户编号</th>
                  <th className="px-4 py-3">客户名称</th>
                  <th className="px-4 py-3 text-right">欠箱数量</th>
                  <th className="px-5 py-3 text-right">快捷操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {filteredCustomerTotes.map((ct) => (
                  <tr key={ct.id} className="hover:bg-[#F9F9FB]">
                    <td className="px-5 py-3 tabular-nums font-medium text-[#007AFF]">
                      {ct.customerCode}
                    </td>
                    <td className="px-4 py-3 font-semibold">{ct.customerName}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-[15px]">
                      {ct.qty}
                    </td>
                    <td className="px-5 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActionCustName(ct.customerName);
                          setActionQty('1');
                          setToteActionModal('issue');
                        }}
                        className="rounded-[8px] bg-[#007AFF]/10 px-2.5 py-1 text-[12px] font-semibold text-[#007AFF]"
                      >
                        +发出
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionCustName(ct.customerName);
                          setActionQty('1');
                          setToteActionModal('recycle');
                        }}
                        className="rounded-[8px] bg-[#34C759]/12 px-2.5 py-1 text-[12px] font-semibold text-[#248A3D]"
                      >
                        -回收
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* === 3. 暂存仓存货明细 (Screenshot 7) === */}
      {sub === 'staging' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
          <div className="ios-card grid grid-cols-2 gap-2 px-4 py-2.5 text-[12px] sm:grid-cols-5">
            <input
              value={stgCust}
              onChange={(e) => setStgCust(e.target.value)}
              placeholder="请输入客户名称..."
              className="h-8 rounded-[8px] border border-black/10 px-2.5"
            />
            <input
              value={stgPackNo}
              onChange={(e) => setStgPackNo(e.target.value)}
              placeholder="请输入打包单号..."
              className="h-8 rounded-[8px] border border-black/10 px-2.5 tabular-nums"
            />
            <input
              value={stgSalesNo}
              onChange={(e) => setStgSalesNo(e.target.value)}
              placeholder="请输入销售单号..."
              className="h-8 rounded-[8px] border border-black/10 px-2.5 tabular-nums"
            />
            <input
              value={stgHandler}
              onChange={(e) => setStgHandler(e.target.value)}
              placeholder="请输入业务员..."
              className="h-8 rounded-[8px] border border-black/10 px-2.5"
            />
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[#8E8E93]">司机:</span>
              <input
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="h-8 w-full rounded-[8px] border border-black/10 px-2"
              />
            </div>
          </div>

          <div className="ios-card min-h-0 flex-1 overflow-auto">
            <table className="w-full text-left text-[12px] whitespace-nowrap">
              <thead className="sticky top-0 bg-[#F9F9FB] text-[#8E8E93] border-b border-black/[0.06]">
                <tr>
                  <th className="px-4 py-2.5">客户名称</th>
                  <th className="px-3 py-2.5">销售单号</th>
                  <th className="px-3 py-2.5">打包单号</th>
                  <th className="px-3 py-2.5 text-right">打包件数</th>
                  <th className="px-3 py-2.5 text-right">暂存件数</th>
                  <th className="px-3 py-2.5">业务员</th>
                  <th className="px-3 py-2.5">制单员</th>
                  <th className="px-3 py-2.5">备注</th>
                  <th className="px-3 py-2.5">销售日期</th>
                  <th className="px-3 py-2.5">打包时间</th>
                  <th className="px-4 py-2.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {filteredStaging.map((st) => (
                  <tr key={st.id} className="hover:bg-[#F9F9FB]">
                    <td className="px-4 py-2.5 font-semibold">{st.customerName}</td>
                    <td className="px-3 py-2.5 tabular-nums text-[#636366]">{st.salesDocNo}</td>
                    <td className="px-3 py-2.5 tabular-nums font-semibold text-[#007AFF]">
                      {st.packNo}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{st.packedCases}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#007AFF]">
                      {st.status === 'staged' ? st.stagedCases : 0}
                    </td>
                    <td className="px-3 py-2.5">{st.handler}</td>
                    <td className="px-3 py-2.5 text-[#8E8E93]">{st.maker}</td>
                    <td className="px-3 py-2.5 text-[#8E8E93]">{st.remark || '—'}</td>
                    <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">{st.salesDate}</td>
                    <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">{st.stagedAt}</td>
                    <td className="px-4 py-2.5 text-right space-x-1.5">
                      {st.status === 'staged' ? (
                        <button
                          type="button"
                          onClick={() => confirmStagingShip(st.id, driverName)}
                          className="inline-flex items-center gap-1 rounded-[7px] bg-[#34C759] px-2.5 py-1 text-[11.5px] font-semibold text-white"
                        >
                          <Truck className="h-3 w-3" /> 装车
                        </button>
                      ) : st.status === 'shipped' ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-[#8E8E93]">
                            <ArchiveRestore className="h-3.5 w-3.5" />
                            已发车({st.driver})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `确认将打包单 ${st.packNo}（${st.customerName}）标记为配送拒收退回？将自动生成销售退货单草稿。`
                                )
                              ) {
                                returnStagingItem(st.id);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-[7px] bg-[#FF9500]/15 px-2 py-1 text-[11.5px] font-semibold text-[#C97000]"
                          >
                            <RotateCcw className="h-3 w-3" /> 配送退回
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#8E8E93]">
                          <ArchiveRestore className="h-3.5 w-3.5" />
                          已退回
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Held Review Orders Modal */}
      <IosModal open={heldModalOpen} onClose={() => setHeldModalOpen(false)} title="复核挂单列表">
        {heldReviews.length === 0 ? (
          <div className="py-8 text-center text-[13px] text-[#8E8E93]">暂无复核挂单</div>
        ) : (
          <div className="space-y-2.5">
            {heldReviews.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-[12px] bg-[#F9F9FB] p-3 border border-black/[0.06]">
                <div>
                  <div className="font-semibold tabular-nums">{h.salesDocNo}</div>
                  <div className="text-[11.5px] text-[#8E8E93]">
                    暂存时间 {h.savedAt} · 已扫描 {h.checkedEntries.length} 行
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRestoreHeld(h)}
                  className="rounded-[9px] bg-[#007AFF] px-3 py-1.5 text-[12px] font-semibold text-white"
                >
                  恢复复核
                </button>
              </div>
            ))}
          </div>
        )}
      </IosModal>

      {/* Customer Tote Movement Logs Modal */}
      <IosModal open={toteLogOpen} onClose={() => setToteLogOpen(false)} title="周转箱发出/回收明细" maxWidth="max-w-2xl">
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-[12px] whitespace-nowrap">
            <thead className="bg-[#F2F2F7] text-[#636366]">
              <tr>
                <th className="px-3 py-2">时间</th>
                <th className="px-3 py-2">客户</th>
                <th className="px-3 py-2">类型</th>
                <th className="px-3 py-2 text-right">数量</th>
                <th className="px-3 py-2">配送单号</th>
                <th className="px-3 py-2">备注</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {customerToteLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-3 py-2 tabular-nums text-[#8E8E93]">{log.createdAt}</td>
                  <td className="px-3 py-2 font-medium">{log.customerName}</td>
                  <td className="px-3 py-2">
                    <span className={log.type === 'issue' ? 'text-[#007AFF] font-semibold' : 'text-[#34C759] font-semibold'}>
                      {log.type === 'issue' ? '发出' : '回收'}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-bold">{log.qty}</td>
                  <td className="px-3 py-2 tabular-nums">{log.deliveryNo || '—'}</td>
                  <td className="px-3 py-2 text-[#8E8E93]">{log.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </IosModal>

      {/* Issue / Recycle Tote Modal */}
      <IosModal
        open={Boolean(toteActionModal)}
        onClose={() => setToteActionModal(null)}
        title={toteActionModal === 'issue' ? '周转箱发出登记' : '周转箱回收登记'}
        maxWidth="max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const c = customers.find((x) => x.name === actionCustName);
            const code = c?.code ?? 'KH000';
            const qty = Math.max(1, Number(actionQty) || 1);
            if (toteActionModal === 'issue') {
              issueCustomerTotes(code, actionCustName, qty, actionDeliveryNo, actionNote);
            } else {
              recycleCustomerTotes(code, actionCustName, qty, actionDeliveryNo, actionNote);
            }
            setToteActionModal(null);
          }}
          className="space-y-3 text-[13px]"
        >
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">客户</label>
            <select
              value={actionCustName}
              onChange={(e) => setActionCustName(e.target.value)}
              className="h-9 w-full rounded-[9px] border border-black/10 bg-white px-3"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">数量</label>
            <input
              type="number"
              min={1}
              value={actionQty}
              onChange={(e) => setActionQty(e.target.value)}
              className="h-9 w-full rounded-[9px] border border-black/10 px-3 tabular-nums font-semibold"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">配送单号</label>
            <input
              value={actionDeliveryNo}
              onChange={(e) => setActionDeliveryNo(e.target.value)}
              placeholder="可选，如 PS2026120901"
              className="h-9 w-full rounded-[9px] border border-black/10 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">备注</label>
            <input
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
              className="h-9 w-full rounded-[9px] border border-black/10 px-3"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-[10px] bg-[#007AFF] py-2 font-semibold text-white"
          >
            确认登记
          </button>
        </form>
      </IosModal>
    </div>
  );
};
