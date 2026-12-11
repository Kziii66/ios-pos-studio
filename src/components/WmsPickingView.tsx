import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RefreshCw,
  ScanBarcode,
  Send,
  Square,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { PickPriority } from '../types';
import { playErrorTone, playScanBeep } from '../utils/sound';
import { IosModal } from './IosModal';
import { IosDateInput } from './IosDateInput';

type PickingSubTab = 'schemes' | 'dispatch' | 'tasks' | 'console';

const PRIORITIES: PickPriority[] = ['即时', '明天', '等通知', '下一批'];

export const WmsPickingView: React.FC = () => {
  const {
    products,
    customers,
    salesDocs,
    pickSchemes,
    pickTasks,
    wmsWarehouses,
    wmsZones,
    wmsPickers,
    wmsExcluded,
    pickerOnDuty,
    currentPickerName,
    soundEnabled,
    addWmsWarehouse,
    deleteWmsWarehouse,
    addWmsZone,
    updateWmsZone,
    deleteWmsZone,
    addWmsPicker,
    deleteWmsPicker,
    addWmsExcluded,
    deleteWmsExcluded,
    batchDispatchSalesDocs,
    claimPickTask,
    updatePickTaskLine,
    finishPickTask,
    setTaskReviewStation,
    pausePickTasks,
    resumePickTasks,
    cancelPickTasks,
    batchAssignPickTasks,
    togglePickerDuty,
    showToast,
  } = useApp();

  const [sub, setSub] = useState<PickingSubTab>('dispatch');

  // === 1. 拣货方案 (4-pane relational state) ===
  const [selWhId, setSelWhId] = useState<string>(() => wmsWarehouses[0]?.id ?? '');
  const [selZoneId, setSelZoneId] = useState<string>(() => wmsZones[0]?.id ?? '');
  const [addWhOpen, setAddWhOpen] = useState(false);
  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [addZoneOpen, setAddZoneOpen] = useState(false);
  const [zoneCode, setZoneCode] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [addPickerOpen, setAddPickerOpen] = useState(false);
  const [pickerCode, setPickerCode] = useState('');
  const [pickerName, setPickerName] = useState('');
  const [addExcludedOpen, setAddExcludedOpen] = useState(false);
  const [excludedProdId, setExcludedProdId] = useState(products[0]?.id ?? '');

  const zonesForWh = useMemo(
    () => wmsZones.filter((z) => z.warehouseId === selWhId),
    [wmsZones, selWhId]
  );
  const activeZoneId = zonesForWh.some((z) => z.id === selZoneId)
    ? selZoneId
    : zonesForWh[0]?.id ?? '';
  const pickersForZone = useMemo(
    () => wmsPickers.filter((p) => p.zoneId === activeZoneId),
    [wmsPickers, activeZoneId]
  );

  // === 2. 批量送单 state ===
  const [dispStart, setDispStart] = useState('');
  const [dispEnd, setDispEnd] = useState('');
  const [dispRoute, setDispRoute] = useState('');
  const [dispCustomer, setDispCustomer] = useState('');
  const [dispDocNo, setDispDocNo] = useState('');
  const [dispHandler, setDispHandler] = useState('');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [dispatchPriority, setDispatchPriority] = useState<PickPriority>('即时');

  const custMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const dispatchableDocs = useMemo(() => {
    return salesDocs.filter((d) => {
      if (d.docType !== 'outbound' || d.status !== 'audited' || d.wmsSent) {
        return false;
      }
      if (dispStart && d.date < dispStart) return false;
      if (dispEnd && d.date > dispEnd) return false;
      const route = custMap.get(d.customerId)?.route ?? '';
      if (dispRoute && !route.toLowerCase().includes(dispRoute.toLowerCase())) return false;
      if (dispCustomer && !d.customerName.toLowerCase().includes(dispCustomer.toLowerCase())) return false;
      if (dispDocNo && !d.docNo.toLowerCase().includes(dispDocNo.toLowerCase())) return false;
      if (dispHandler && !d.handler.toLowerCase().includes(dispHandler.toLowerCase())) return false;
      return true;
    });
  }, [salesDocs, dispStart, dispEnd, dispRoute, dispCustomer, dispDocNo, dispHandler, custMap]);

  const selectedDispatchTotal = useMemo(
    () =>
      dispatchableDocs
        .filter((d) => selectedDocIds.includes(d.id))
        .reduce((s, d) => s + d.totalAmount, 0),
    [dispatchableDocs, selectedDocIds]
  );

  // === 3. 拣货任务管理 (Order-level aggregation matching Screenshot 3) ===
  const [taskStart, setTaskStart] = useState('');
  const [taskEnd, setTaskEnd] = useState('');
  const [taskWhFilter, setTaskWhFilter] = useState('全部');
  const [taskPickerFilter, setTaskPickerFilter] = useState('');
  const [selectedOrderDocIds, setSelectedOrderDocIds] = useState<string[]>([]);
  const [stationModalOpen, setStationModalOpen] = useState(false);
  const [stationInput, setStationInput] = useState('复核台-A');
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignInput, setAssignInput] = useState(wmsPickers[1]?.name ?? '锦玲');

  const orderTaskRows = useMemo(() => {
    const grouped = new Map<
      string,
      {
        salesDocId: string;
        salesDocNo: string;
        salesDate: string;
        customerName: string;
        handler: string;
        maker: string;
        totalAmount: number;
        tasks: typeof pickTasks;
      }
    >();

    pickTasks.forEach((t) => {
      if (t.status === 'voided') return;
      const doc = salesDocs.find((d) => d.id === t.salesDocId);
      const salesDate = doc?.date ?? t.createdAt.slice(0, 10);
      if (taskStart && salesDate < taskStart) return;
      if (taskEnd && salesDate > taskEnd) return;
      if (taskWhFilter !== '全部' && t.zone !== taskWhFilter) return;
      if (taskPickerFilter && !t.assignee.includes(taskPickerFilter)) return;

      const cur = grouped.get(t.salesDocId) ?? {
        salesDocId: t.salesDocId,
        salesDocNo: t.salesDocNo,
        salesDate,
        customerName: t.customerName,
        handler: doc?.handler ?? '李业务',
        maker: doc?.maker ?? '林晓',
        totalAmount: doc?.totalAmount ?? 0,
        tasks: [],
      };
      cur.tasks.push(t);
      grouped.set(t.salesDocId, cur);
    });

    return Array.from(grouped.values()).map((g) => {
      const totalTasks = g.tasks.length;
      const pickedCount = g.tasks.filter((t) => t.status === 'to_check' || t.status === 'checked').length;
      const pickingCount = g.tasks.filter((t) => t.status === 'picking').length;
      const pendingCount = g.tasks.filter((t) => t.status === 'pending').length;
      const checkedCount = g.tasks.filter((t) => t.status === 'checked').length;
      const uncheckedCount = totalTasks - checkedCount;
      const paused = g.tasks.some((t) => t.paused);
      return {
        ...g,
        totalTasks,
        pickedCount,
        pickingCount,
        pendingCount,
        checkedCount,
        uncheckedCount,
        reviewStation: g.tasks[0]?.reviewStation ?? '—',
        priority: g.tasks[0]?.priority ?? '即时',
        warehouse: g.tasks[0]?.zone ?? '总仓',
        assignee: g.tasks.map((t) => t.assignee).join(','),
        paused,
        taskIds: g.tasks.map((t) => t.id),
      };
    });
  }, [pickTasks, salesDocs, taskStart, taskEnd, taskWhFilter, taskPickerFilter]);

  const selectedTaskIdsFromOrders = useMemo(
    () =>
      orderTaskRows
        .filter((r) => selectedOrderDocIds.includes(r.salesDocId))
        .flatMap((r) => r.taskIds),
    [orderTaskRows, selectedOrderDocIds]
  );

  // === 4. 拣货控制台 (Screenshot 4) ===
  const [staffCodeInput, setStaffCodeInput] = useState('03001');
  const [consoleZone, setConsoleZone] = useState('全部');
  const [claimMode, setClaimMode] = useState('扫码/工号领单');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [voiceHint, setVoiceHint] = useState(true);
  const [activeTaskId, setActiveTaskId] = useState<string>(
    () => pickTasks.find((t) => t.status === 'pending' || t.status === 'picking')?.id ?? ''
  );
  const [scanCode, setScanCode] = useState('');
  const [histFilter, setHistFilter] = useState('');
  const [shortageModal, setShortageModal] = useState<{
    taskId: string;
    lineId: string;
    name: string;
    expectedQty: number;
  } | null>(null);
  const [shortageQtyInput, setShortageQtyInput] = useState('1');
  const [shortageReasonInput, setShortageReasonInput] = useState('货架实物缺货');

  const activeConsoleTasks = useMemo(
    () =>
      pickTasks.filter(
        (t) =>
          (t.status === 'pending' || t.status === 'picking') &&
          !t.paused &&
          (consoleZone === '全部' || t.zone === consoleZone)
      ),
    [pickTasks, consoleZone]
  );

  const historyConsoleTasks = useMemo(() => {
    const q = histFilter.trim().toLowerCase();
    return pickTasks.filter(
      (t) =>
        (t.status === 'to_check' || t.status === 'checked') &&
        (!q ||
          t.taskNo.toLowerCase().includes(q) ||
          t.assignee.toLowerCase().includes(q) ||
          t.salesDocNo.toLowerCase().includes(q))
    );
  }, [pickTasks, histFilter]);

  const consoleTask = useMemo(
    () =>
      activeConsoleTasks.find((t) => t.id === activeTaskId) ??
      activeConsoleTasks[0] ??
      null,
    [activeConsoleTasks, activeTaskId]
  );

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      // Visual heartbeat for 3s auto-refresh mode
    }, 3000);
    return () => clearInterval(timer);
  }, [autoRefresh]);

  const handleStaffCodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !staffCodeInput.trim()) return;
    const found = wmsPickers.find(
      (p) => p.code === staffCodeInput.trim() || p.name === staffCodeInput.trim()
    );
    const pickerLabel = found ? `${found.name}(${found.code})` : staffCodeInput.trim();
    if (!pickerOnDuty) togglePickerDuty(pickerLabel);
    if (consoleTask && consoleTask.status === 'pending') {
      claimPickTask(consoleTask.id, pickerLabel);
    } else {
      showToast(`已切换当前操作拣货员：${pickerLabel}`, 'info');
    }
  };

  const handleScanInConsole = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !scanCode.trim() || !consoleTask) return;
    const q = scanCode.trim();
    const hitLine = consoleTask.lines.find(
      (l) => l.productCode === q || products.find((p) => p.id === l.productId)?.barcode === q
    );
    if (!hitLine) {
      playErrorTone(soundEnabled && voiceHint);
      showToast('当前拣货单中未找到该条码/编号商品', 'warning');
      return;
    }
    if (hitLine.pickedQty >= hitLine.expectedQty) {
      playErrorTone(soundEnabled && voiceHint);
      showToast(`「${hitLine.name}」已拣满应拣数量`, 'info');
      setScanCode('');
      return;
    }
    playScanBeep(soundEnabled && voiceHint);
    updatePickTaskLine(consoleTask.id, hitLine.id, {
      pickedQty: hitLine.pickedQty + 1,
    });
    setScanCode('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Sub-navigation Pills in exact workflow order */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'schemes', label: '拣货方案' },
              { id: 'dispatch', label: `批量送单 (${dispatchableDocs.length})` },
              { id: 'tasks', label: `拣货任务 (${orderTaskRows.length})` },
              { id: 'console', label: `拣货控制台 (${activeConsoleTasks.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSub(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                sub === t.id
                  ? 'bg-[#1C1C1E] text-white shadow-2xs'
                  : 'bg-white text-[#636366] border border-black/[0.06] hover:text-[#1C1C1E]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => togglePickerDuty()}
          className={`ios-press flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold ${
            pickerOnDuty
              ? 'bg-[#34C759]/15 text-[#248A3D]'
              : 'bg-[#E5E5EA] text-[#636366]'
          }`}
        >
          <UserCheck className="h-3.5 w-3.5" />
          {pickerOnDuty ? `${currentPickerName} · 已上岗` : '点击打卡上岗'}
        </button>
      </div>

      {/* === 1. 拣货方案 (Screenshot 1: 4-Pane Relational Configuration) === */}
      {sub === 'schemes' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12 overflow-hidden">
          {/* Left 8 cols: Top Warehouse + Bottom (Zones + Pickers) */}
          <div className="flex min-h-0 flex-col gap-3 lg:col-span-8">
            {/* Top: 仓库 */}
            <div className="ios-card flex min-h-0 flex-[4] flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2">
                <span className="text-[13.5px] font-semibold">仓库</span>
                <div className="flex items-center gap-2 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setAddWhOpen(true)}
                    className="flex items-center gap-1 font-medium text-[#007AFF] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" /> 增加
                  </button>
                  <button
                    type="button"
                    disabled={!selWhId || wmsWarehouses.length <= 1}
                    onClick={() => deleteWmsWarehouse(selWhId)}
                    className="flex items-center gap-1 font-medium text-[#FF3B30] disabled:opacity-35"
                  >
                    <Minus className="h-3.5 w-3.5" /> 删除
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto">
                <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                    <tr>
                      <th className="px-4 py-2 font-medium">编号</th>
                      <th className="px-4 py-2 font-medium">名称</th>
                      <th className="px-4 py-2 font-medium">所属门店</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {wmsWarehouses.map((w) => (
                      <tr
                        key={w.id}
                        onClick={() => setSelWhId(w.id)}
                        className={`cursor-pointer ${
                          selWhId === w.id ? 'bg-[#007AFF]/[0.1]' : 'hover:bg-[#F9F9FB]'
                        }`}
                      >
                        <td className="px-4 py-2 tabular-nums font-medium">{w.code}</td>
                        <td className="px-4 py-2 font-semibold">{w.name}</td>
                        <td className="px-4 py-2 text-[#636366]">{w.store}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom 2 Panes: 仓库分区 + 拣货人员 */}
            <div className="grid min-h-0 flex-[6] grid-cols-1 gap-3 md:grid-cols-2">
              {/* 仓库分区 */}
              <div className="ios-card flex min-h-0 flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2">
                  <span className="text-[13.5px] font-semibold">仓库分区</span>
                  <div className="flex items-center gap-2 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setAddZoneOpen(true)}
                      className="flex items-center gap-1 font-medium text-[#007AFF] hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> 增加
                    </button>
                    <button
                      type="button"
                      disabled={!activeZoneId}
                      onClick={() => deleteWmsZone(activeZoneId)}
                      className="flex items-center gap-1 font-medium text-[#FF3B30] disabled:opacity-35"
                    >
                      <Minus className="h-3.5 w-3.5" /> 删除
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-auto">
                  <table className="w-full text-left text-[12px] whitespace-nowrap">
                    <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                      <tr>
                        <th className="px-3 py-2 font-medium">编号</th>
                        <th className="px-3 py-2 font-medium">分区</th>
                        <th className="px-3 py-2 font-medium text-right">拆单上限</th>
                        <th className="px-3 py-2 font-medium text-right">拆单下限</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {zonesForWh.map((z) => (
                        <tr
                          key={z.id}
                          onClick={() => setSelZoneId(z.id)}
                          className={`cursor-pointer ${
                            activeZoneId === z.id ? 'bg-[#007AFF]/[0.1]' : 'hover:bg-[#F9F9FB]'
                          }`}
                        >
                          <td className="px-3 py-2 tabular-nums">{z.code}</td>
                          <td className="px-3 py-2 font-semibold">{z.name}</td>
                          <td className="px-2 py-1 text-right">
                            <input
                              type="number"
                              value={z.splitMax ?? ''}
                              placeholder="—"
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateWmsZone({
                                  ...z,
                                  splitMax: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className="w-12 rounded border border-black/10 bg-white px-1.5 py-0.5 text-right tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-1 text-right">
                            <input
                              type="number"
                              value={z.splitMin ?? ''}
                              placeholder="—"
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateWmsZone({
                                  ...z,
                                  splitMin: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className="w-12 rounded border border-black/10 bg-white px-1.5 py-0.5 text-right tabular-nums"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 拣货人员 */}
              <div className="ios-card flex min-h-0 flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2">
                  <span className="text-[13.5px] font-semibold">拣货人员</span>
                  <div className="flex items-center gap-2 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setAddPickerOpen(true)}
                      className="flex items-center gap-1 font-medium text-[#007AFF] hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> 增加
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-auto">
                  <table className="w-full text-left text-[12px] whitespace-nowrap">
                    <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                      <tr>
                        <th className="px-3 py-2 font-medium">编号</th>
                        <th className="px-3 py-2 font-medium">姓名</th>
                        <th className="px-3 py-2 font-medium text-right">优先级</th>
                        <th className="px-3 py-2 font-medium text-right">删</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {pickersForZone.map((pk) => (
                        <tr key={pk.id} className="hover:bg-[#F9F9FB]">
                          <td className="px-3 py-2 tabular-nums font-medium">{pk.code}</td>
                          <td className="px-3 py-2 font-semibold">{pk.name}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{pk.priority}</td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => deleteWmsPicker(pk.id)}
                              className="text-[#FF3B30] hover:underline"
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
          </div>

          {/* Right 4 cols: 不参与拣货列表 */}
          <div className="ios-card flex min-h-0 flex-col overflow-hidden lg:col-span-4">
            <div className="flex items-center justify-between border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2">
              <span className="text-[13.5px] font-semibold">不参与拣货列表</span>
              <button
                type="button"
                onClick={() => setAddExcludedOpen(true)}
                className="flex items-center gap-1 text-[12px] font-medium text-[#007AFF] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> 增加
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              {wmsExcluded.length === 0 ? (
                <div className="flex h-48 items-center justify-center text-[12.5px] text-[#AEAEB2]">
                  暂无排除商品，默认全部参与分区拣货
                </div>
              ) : (
                <table className="w-full text-left text-[12px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                    <tr>
                      <th className="px-3 py-2 font-medium">类型</th>
                      <th className="px-3 py-2 font-medium">编号</th>
                      <th className="px-3 py-2 font-medium">名称</th>
                      <th className="px-3 py-2 text-right font-medium">删</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {wmsExcluded.map((ex) => (
                      <tr key={ex.id}>
                        <td className="px-3 py-2">{ex.type}</td>
                        <td className="px-3 py-2 tabular-nums">{ex.code}</td>
                        <td className="px-3 py-2 font-medium">{ex.name}</td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => deleteWmsExcluded(ex.id)}
                            className="text-[#FF3B30]"
                          >
                            删除
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === 2. 批量送单 (Screenshot 2: Multi-filter + 全选/全清 + 合计 + 送单) === */}
      {sub === 'dispatch' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
          <div className="rounded-[10px] bg-[#007AFF]/8 px-3 py-1.5 text-[12px] text-[#007AFF]">
            仅显示已审核、未出库的销售出仓单；客户自提/门市直出请直接点「完成出库」，无需进入送单。
          </div>
          <div className="ios-card grid grid-cols-2 gap-2 px-4 py-2.5 text-[12px] sm:grid-cols-4 lg:grid-cols-6">
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[#8E8E93]">下单起</span>
              <IosDateInput
                value={dispStart}
                onChange={setDispStart}
                allowClear
                className="h-7 w-full"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[#8E8E93]">下单止</span>
              <IosDateInput
                value={dispEnd}
                onChange={setDispEnd}
                allowClear
                className="h-7 w-full"
              />
            </div>
            <input
              value={dispRoute}
              onChange={(e) => setDispRoute(e.target.value)}
              placeholder="配送线路..."
              className="h-7 rounded border border-black/10 px-2"
            />
            <input
              value={dispCustomer}
              onChange={(e) => setDispCustomer(e.target.value)}
              placeholder="客户名称..."
              className="h-7 rounded border border-black/10 px-2"
            />
            <input
              value={dispDocNo}
              onChange={(e) => setDispDocNo(e.target.value)}
              placeholder="销售单号..."
              className="h-7 rounded border border-black/10 px-2 tabular-nums"
            />
            <input
              value={dispHandler}
              onChange={(e) => setDispHandler(e.target.value)}
              placeholder="业务员..."
              className="h-7 rounded border border-black/10 px-2"
            />
          </div>

          <div className="ios-card min-h-0 flex-1 overflow-auto">
            <table className="w-full text-left text-[12.5px] whitespace-nowrap">
              <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                <tr>
                  <th className="px-4 py-2.5">选择</th>
                  <th className="px-3 py-2.5">单号</th>
                  <th className="px-3 py-2.5">日期</th>
                  <th className="px-3 py-2.5">客户</th>
                  <th className="px-3 py-2.5 text-right">总金额</th>
                  <th className="px-3 py-2.5">制单员</th>
                  <th className="px-3 py-2.5">备注</th>
                  <th className="px-3 py-2.5">物流方式</th>
                  <th className="px-3 py-2.5">客户地址</th>
                  <th className="px-4 py-2.5">确认状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {dispatchableDocs.map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  const cust = custMap.get(doc.customerId);
                  return (
                    <tr
                      key={doc.id}
                      onClick={() =>
                        setSelectedDocIds((prev) =>
                          prev.includes(doc.id)
                            ? prev.filter((x) => x !== doc.id)
                            : [...prev, doc.id]
                        )
                      }
                      className={`cursor-pointer ${
                        checked ? 'bg-[#007AFF]/[0.06]' : 'hover:bg-[#F9F9FB]'
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        {checked ? (
                          <CheckSquare className="h-4 w-4 text-[#007AFF]" />
                        ) : (
                          <Square className="h-4 w-4 text-[#8E8E93]" />
                        )}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums font-semibold text-[#007AFF]">
                        {doc.docNo}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">{doc.date}</td>
                      <td className="px-3 py-2.5 font-medium">{doc.customerName}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold">
                        ¥{doc.totalAmount.toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-[#636366]">{doc.maker}</td>
                      <td className="px-3 py-2.5 text-[#8E8E93]">{doc.remark || '—'}</td>
                      <td className="px-3 py-2.5">送货</td>
                      <td className="px-3 py-2.5 text-[#8E8E93]">{cust?.address ?? '—'}</td>
                      <td className="px-4 py-2.5 text-[#FF9500] font-medium">未确认</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Bottom Bar: 全选 / 全清 / 合计 / 送单 */}
          <div className="ios-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-[12.5px]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedDocIds(dispatchableDocs.map((d) => d.id))}
                className="rounded-[8px] bg-[#F2F2F7] px-3 py-1.5 font-medium hover:bg-[#E5E5EA]"
              >
                全选
              </button>
              <button
                type="button"
                onClick={() => setSelectedDocIds([])}
                className="rounded-[8px] bg-[#F2F2F7] px-3 py-1.5 font-medium hover:bg-[#E5E5EA]"
              >
                全清
              </button>
              <span className="ml-2 text-[#8E8E93] tabular-nums">
                已选 <strong className="text-[#1C1C1E]">{selectedDocIds.length}</strong> 单 · 合计金额：
                <strong className="text-[#FF3B30] text-[14px]">
                  ¥{selectedDispatchTotal.toFixed(2)}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={dispatchPriority}
                onChange={(e) => setDispatchPriority(e.target.value as PickPriority)}
                className="h-8 rounded-[9px] border border-black/10 bg-white px-2.5 text-[12px]"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    级别：{p}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={selectedDocIds.length === 0}
                onClick={() => {
                  batchDispatchSalesDocs(
                    selectedDocIds,
                    dispatchPriority,
                    pickSchemes[0]?.id ?? ''
                  );
                  setSelectedDocIds([]);
                  setSub('tasks');
                }}
                className="ios-press flex h-8 items-center gap-1.5 rounded-[10px] bg-[#007AFF] px-4 font-semibold text-white disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                送单
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === 3. 拣货任务管理 (Screenshot 3: Order-Level Matrix + Bottom Actions) === */}
      {sub === 'tasks' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
          <div className="ios-card grid grid-cols-2 gap-2 px-4 py-2.5 text-[12px] sm:grid-cols-5">
            <IosDateInput
              value={taskStart}
              onChange={setTaskStart}
              allowClear
              className="h-7 w-full"
            />
            <IosDateInput
              value={taskEnd}
              onChange={setTaskEnd}
              allowClear
              className="h-7 w-full"
            />
            <select
              value={taskWhFilter}
              onChange={(e) => setTaskWhFilter(e.target.value)}
              className="h-7 rounded border border-black/10 bg-white px-2"
            >
              <option value="全部">全部仓库/分区</option>
              {wmsWarehouses.map((w) => (
                <option key={w.id} value={w.name}>
                  {w.name}
                </option>
              ))}
              <option value="B区塑料玻璃仓">B区塑料玻璃仓</option>
              <option value="A区百货仓">A区百货仓</option>
            </select>
            <input
              value={taskPickerFilter}
              onChange={(e) => setTaskPickerFilter(e.target.value)}
              placeholder="拣货员..."
              className="h-7 rounded border border-black/10 px-2"
            />
            <div className="flex items-center text-[11.5px] text-[#8E8E93]">
              共 {orderTaskRows.length} 笔销售单任务
            </div>
          </div>

          <div className="ios-card min-h-0 flex-1 overflow-auto">
            <table className="w-full text-left text-[12px] whitespace-nowrap">
              <thead className="sticky top-0 bg-[#F9F9FB] text-[#636366] border-b border-black/[0.06]">
                <tr>
                  <th className="px-3 py-2.5">选择</th>
                  <th className="px-3 py-2.5">销售单号</th>
                  <th className="px-3 py-2.5">销售日期</th>
                  <th className="px-3 py-2.5">客户</th>
                  <th className="px-3 py-2.5">业务员</th>
                  <th className="px-3 py-2.5 text-right">总金额</th>
                  <th className="px-3 py-2.5 text-right">拣货单数</th>
                  <th className="px-3 py-2.5 text-right">已拣(单)</th>
                  <th className="px-3 py-2.5 text-right">拣货中</th>
                  <th className="px-3 py-2.5 text-right">未拣(单)</th>
                  <th className="px-3 py-2.5 text-right">已复核</th>
                  <th className="px-3 py-2.5 text-right">未复核</th>
                  <th className="px-3 py-2.5">复核位</th>
                  <th className="px-3 py-2.5">优先级</th>
                  <th className="px-3 py-2.5">拣货员</th>
                  <th className="px-3 py-2.5">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {orderTaskRows.map((row) => {
                  const checked = selectedOrderDocIds.includes(row.salesDocId);
                  return (
                    <tr
                      key={row.salesDocId}
                      onClick={() =>
                        setSelectedOrderDocIds((prev) =>
                          prev.includes(row.salesDocId)
                            ? prev.filter((x) => x !== row.salesDocId)
                            : [...prev, row.salesDocId]
                        )
                      }
                      className={`cursor-pointer ${
                        checked ? 'bg-[#007AFF]/[0.06]' : 'hover:bg-[#F9F9FB]'
                      }`}
                    >
                      <td className="px-3 py-2.5">
                        {checked ? (
                          <CheckSquare className="h-4 w-4 text-[#007AFF]" />
                        ) : (
                          <Square className="h-4 w-4 text-[#8E8E93]" />
                        )}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums font-semibold text-[#007AFF]">
                        {row.salesDocNo}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">{row.salesDate}</td>
                      <td className="px-3 py-2.5 font-medium">{row.customerName}</td>
                      <td className="px-3 py-2.5 text-[#636366]">{row.handler}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-bold">
                        ¥{row.totalAmount.toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{row.totalTasks}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#34C759] font-semibold">
                        {row.pickedCount}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#007AFF]">
                        {row.pickingCount}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#FF9500]">
                        {row.pendingCount}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#34C759]">
                        {row.checkedCount}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{row.uncheckedCount}</td>
                      <td className="px-3 py-2.5 text-[#5856D6] font-medium">
                        {row.reviewStation}
                      </td>
                      <td className="px-3 py-2.5">{row.priority}</td>
                      <td className="px-3 py-2.5">{row.assignee}</td>
                      <td className="px-3 py-2.5">
                        {row.paused ? (
                          <span className="rounded-full bg-[#FF9500]/15 px-2 py-0.5 text-[11px] font-semibold text-[#C97000]">
                            已暂停
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#34C759]/12 px-2 py-0.5 text-[11px] font-semibold text-[#248A3D]">
                            正常
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Bottom Bar: 全选/全清 + 复核位/指派/暂停/恢复/取消 */}
          <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12.5px]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedOrderDocIds(orderTaskRows.map((r) => r.salesDocId))}
                className="rounded-[8px] bg-[#F2F2F7] px-3 py-1.5 font-medium"
              >
                全选
              </button>
              <button
                type="button"
                onClick={() => setSelectedOrderDocIds([])}
                className="rounded-[8px] bg-[#F2F2F7] px-3 py-1.5 font-medium"
              >
                全清
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={selectedTaskIdsFromOrders.length === 0}
                onClick={() => setStationModalOpen(true)}
                className="rounded-[9px] bg-[#5856D6]/12 px-3 py-1.5 font-semibold text-[#5856D6] disabled:opacity-35"
              >
                复核位
              </button>
              <button
                type="button"
                disabled={selectedTaskIdsFromOrders.length === 0}
                onClick={() => setAssignModalOpen(true)}
                className="rounded-[9px] bg-[#007AFF]/12 px-3 py-1.5 font-semibold text-[#007AFF] disabled:opacity-35"
              >
                指派
              </button>
              <button
                type="button"
                disabled={selectedTaskIdsFromOrders.length === 0}
                onClick={() => pausePickTasks(selectedTaskIdsFromOrders)}
                className="inline-flex items-center gap-1 rounded-[9px] bg-[#FF9500]/15 px-3 py-1.5 font-semibold text-[#C97000] disabled:opacity-35"
              >
                <PauseCircle className="h-3.5 w-3.5" /> 暂停
              </button>
              <button
                type="button"
                disabled={selectedTaskIdsFromOrders.length === 0}
                onClick={() => resumePickTasks(selectedTaskIdsFromOrders)}
                className="inline-flex items-center gap-1 rounded-[9px] bg-[#34C759]/12 px-3 py-1.5 font-semibold text-[#248A3D] disabled:opacity-35"
              >
                <PlayCircle className="h-3.5 w-3.5" /> 恢复
              </button>
              <button
                type="button"
                disabled={selectedTaskIdsFromOrders.length === 0}
                onClick={() => {
                  cancelPickTasks(selectedTaskIdsFromOrders);
                  setSelectedOrderDocIds([]);
                }}
                className="inline-flex items-center gap-1 rounded-[9px] bg-[#FF3B30]/10 px-3 py-1.5 font-semibold text-[#FF3B30] disabled:opacity-35"
              >
                <XCircle className="h-3.5 w-3.5" /> 取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === 4. 拣货操作台 (Screenshot 4: Left Claim & Active Tasks + Right History List) === */}
      {sub === 'console' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12 overflow-hidden">
          {/* Left Pane: Claim + Active Task List + Picking Lines */}
          <div className="flex min-h-0 flex-col gap-3 lg:col-span-7 overflow-hidden">
            {/* Top Claim Controls (Yellow Staff ID box) */}
            <div className="ios-card space-y-2.5 p-3.5 text-[12.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#1C1C1E]">任务领取 & 任务完成</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex items-center gap-1 rounded-[8px] bg-[#F2F2F7] px-2.5 py-1 text-[11.5px] font-medium"
                  >
                    <Printer className="h-3 w-3" /> 重打汇总
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex items-center gap-1 rounded-[8px] bg-[#F2F2F7] px-2.5 py-1 text-[11.5px] font-medium"
                  >
                    <Printer className="h-3 w-3" /> 重打明细
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label className="mb-0.5 block text-[11px] text-[#8E8E93]">
                    请录入拣货员工号 (回车)
                  </label>
                  <input
                    value={staffCodeInput}
                    onChange={(e) => setStaffCodeInput(e.target.value)}
                    onKeyDown={handleStaffCodeEnter}
                    placeholder="如 03001"
                    className="h-8 w-full rounded-[8px] border border-[#FFCC00] bg-[#FFFCE0] px-2.5 font-semibold tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[11px] text-[#8E8E93]">拣货仓库/分区</label>
                  <select
                    value={consoleZone}
                    onChange={(e) => setConsoleZone(e.target.value)}
                    className="h-8 w-full rounded-[8px] border border-black/10 bg-white px-2 text-[12px]"
                  >
                    <option value="全部">全部库区</option>
                    <option value="B区塑料玻璃仓">B区塑料玻璃仓</option>
                    <option value="A区百货仓">A区百货仓</option>
                  </select>
                </div>
                <div>
                  <label className="mb-0.5 block text-[11px] text-[#8E8E93]">领单方式</label>
                  <select
                    value={claimMode}
                    onChange={(e) => setClaimMode(e.target.value)}
                    className="h-8 w-full rounded-[8px] border border-black/10 bg-white px-2 text-[12px]"
                  >
                    <option value="扫码/工号领单">扫码/工号领单</option>
                    <option value="系统自动派单">系统自动派单</option>
                  </select>
                </div>
                <div className="flex flex-col justify-end gap-1 text-[11.5px]">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={voiceHint}
                      onChange={(e) => setVoiceHint(e.target.checked)}
                    />
                    声音提示
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={autoRefresh}
                      onChange={(e) => setAutoRefresh(e.target.checked)}
                    />
                    自动刷新(3秒)
                  </label>
                </div>
              </div>
            </div>

            {/* Active Task Selector + Checklist */}
            <div className="ios-card flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold">任务列表</span>
                  <select
                    value={consoleTask?.id ?? ''}
                    onChange={(e) => setActiveTaskId(e.target.value)}
                    className="h-8 rounded-[8px] border border-black/10 bg-white px-2 text-[12px] font-medium"
                  >
                    {activeConsoleTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.taskNo} · {t.customerName} ({t.assignee})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative w-48">
                    <ScanBarcode className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#007AFF]" />
                    <input
                      value={scanCode}
                      onChange={(e) => setScanCode(e.target.value)}
                      onKeyDown={handleScanInConsole}
                      placeholder="扫码拣货 +1"
                      className="h-8 w-full rounded-[8px] bg-[#F2F2F7] pr-2 pl-8 text-[12px] outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => showToast('任务列表已刷新', 'info')}
                    className="rounded-[8px] bg-[#F2F2F7] p-1.5 text-[#636366]"
                    title="刷新"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  {consoleTask && (
                    <button
                      type="button"
                      onClick={() => finishPickTask(consoleTask.id)}
                      className="ios-press flex h-8 items-center gap-1 rounded-[9px] bg-[#34C759] px-3 text-[12px] font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> 完成拣货
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-auto">
                {!consoleTask ? (
                  <div className="flex h-48 items-center justify-center text-[13px] text-[#AEAEB2]">
                    暂无待拣货任务
                  </div>
                ) : (
                  <table className="w-full text-left text-[12px] whitespace-nowrap">
                    <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                      <tr>
                        <th className="px-3 py-2">货位</th>
                        <th className="px-3 py-2">商品名称</th>
                        <th className="px-3 py-2">件/散</th>
                        <th className="px-3 py-2 text-right">应拣</th>
                        <th className="px-3 py-2 text-right">实拣</th>
                        <th className="px-3 py-2 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {consoleTask.lines.map((l) => (
                        <tr key={l.id} className={l.pickedQty >= l.expectedQty ? 'bg-[#34C759]/[0.05]' : ''}>
                          <td className="px-3 py-2 tabular-nums font-bold text-[#5856D6]">
                            {l.binLocation}
                          </td>
                          <td className="px-3 py-2 font-medium">{l.name}</td>
                          <td className="px-3 py-2">{l.unitType}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{l.expectedQty}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold text-[#007AFF]">
                            {l.pickedQty}
                          </td>
                          <td className="px-3 py-2 text-right space-x-1">
                            <button
                              type="button"
                              onClick={() =>
                                updatePickTaskLine(consoleTask.id, l.id, {
                                  pickedQty: l.expectedQty,
                                })
                              }
                              className="rounded bg-[#34C759]/12 px-2 py-0.5 text-[11px] font-semibold text-[#248A3D]"
                            >
                              拣齐
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShortageModal({
                                  taskId: consoleTask.id,
                                  lineId: l.id,
                                  name: l.name,
                                  expectedQty: l.expectedQty,
                                });
                                setShortageQtyInput('1');
                              }}
                              className="rounded bg-[#FF3B30]/10 px-2 py-0.5 text-[11px] font-semibold text-[#FF3B30]"
                            >
                              缺货
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>

          {/* Right Pane: 历史列表 */}
          <div className="ios-card flex min-h-0 flex-col overflow-hidden lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2.5">
              <span className="text-[13.5px] font-semibold">历史列表</span>
              <div className="flex items-center gap-1.5">
                <input
                  value={histFilter}
                  onChange={(e) => setHistFilter(e.target.value)}
                  placeholder="工号或单号..."
                  className="h-7 w-32 rounded-[8px] border border-black/10 bg-white px-2 text-[12px]"
                />
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-[8px] bg-[#F2F2F7] px-2.5 py-1 text-[11.5px] font-medium"
                >
                  打印
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full text-left text-[11.5px] whitespace-nowrap">
                <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                  <tr>
                    <th className="px-3 py-2">拣货单号</th>
                    <th className="px-3 py-2">拣货员</th>
                    <th className="px-3 py-2">仓库分区</th>
                    <th className="px-3 py-2">销售单号</th>
                    <th className="px-3 py-2">结束时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {historyConsoleTasks.map((ht) => (
                    <tr key={ht.id} className="hover:bg-[#F9F9FB]">
                      <td className="px-3 py-2 tabular-nums font-semibold text-[#007AFF]">
                        {ht.taskNo}
                      </td>
                      <td className="px-3 py-2">{ht.assignee}</td>
                      <td className="px-3 py-2 text-[#636366]">{ht.zone}</td>
                      <td className="px-3 py-2 tabular-nums">{ht.salesDocNo}</td>
                      <td className="px-3 py-2 tabular-nums text-[#8E8E93]">
                        {ht.completedAt ?? ht.createdAt}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modals for 拣货方案 & 拣货任务 */}
      <IosModal open={addWhOpen} onClose={() => setAddWhOpen(false)} title="新增仓库" maxWidth="max-w-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!whName.trim()) return;
            addWmsWarehouse({ code: whCode || `010${wmsWarehouses.length + 1}`, name: whName.trim(), store: '总部' });
            setAddWhOpen(false);
          }}
          className="space-y-3 text-[13px]"
        >
          <input value={whCode} onChange={(e) => setWhCode(e.target.value)} placeholder="编号如 0104" className="h-9 w-full rounded-[9px] border border-black/10 px-3" />
          <input required value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="仓库名称 *" className="h-9 w-full rounded-[9px] border border-black/10 px-3" />
          <button type="submit" className="w-full rounded-[10px] bg-[#007AFF] py-2 font-semibold text-white">确定</button>
        </form>
      </IosModal>

      <IosModal open={addZoneOpen} onClose={() => setAddZoneOpen(false)} title="新增仓库分区" maxWidth="max-w-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!zoneName.trim()) return;
            addWmsZone({ warehouseId: selWhId, code: zoneCode || `0${zonesForWh.length}`, name: zoneName.trim() });
            setAddZoneOpen(false);
          }}
          className="space-y-3 text-[13px]"
        >
          <input value={zoneCode} onChange={(e) => setZoneCode(e.target.value)} placeholder="编号如 05" className="h-9 w-full rounded-[9px] border border-black/10 px-3" />
          <input required value={zoneName} onChange={(e) => setZoneName(e.target.value)} placeholder="分区名称如 E区 *" className="h-9 w-full rounded-[9px] border border-black/10 px-3" />
          <button type="submit" className="w-full rounded-[10px] bg-[#007AFF] py-2 font-semibold text-white">确定</button>
        </form>
      </IosModal>

      <IosModal open={addPickerOpen} onClose={() => setAddPickerOpen(false)} title="添加拣货人员" maxWidth="max-w-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!pickerName.trim()) return;
            addWmsPicker({ zoneId: activeZoneId, code: pickerCode || '05001', name: pickerName.trim(), priority: 1 });
            setAddPickerOpen(false);
          }}
          className="space-y-3 text-[13px]"
        >
          <input value={pickerCode} onChange={(e) => setPickerCode(e.target.value)} placeholder="工号如 05001" className="h-9 w-full rounded-[9px] border border-black/10 px-3" />
          <input required value={pickerName} onChange={(e) => setPickerName(e.target.value)} placeholder="姓名 *" className="h-9 w-full rounded-[9px] border border-black/10 px-3" />
          <button type="submit" className="w-full rounded-[10px] bg-[#007AFF] py-2 font-semibold text-white">确定</button>
        </form>
      </IosModal>

      <IosModal open={addExcludedOpen} onClose={() => setAddExcludedOpen(false)} title="加入不参与拣货列表" maxWidth="max-w-sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const p = products.find((x) => x.id === excludedProdId);
            if (!p) return;
            addWmsExcluded({ type: '商品', code: p.productCode, name: p.name });
            setAddExcludedOpen(false);
          }}
          className="space-y-3 text-[13px]"
        >
          <select value={excludedProdId} onChange={(e) => setExcludedProdId(e.target.value)} className="h-9 w-full rounded-[9px] border border-black/10 bg-white px-3">
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.productCode} · {p.name}</option>
            ))}
          </select>
          <button type="submit" className="w-full rounded-[10px] bg-[#007AFF] py-2 font-semibold text-white">确定添加</button>
        </form>
      </IosModal>

      <IosModal open={stationModalOpen} onClose={() => setStationModalOpen(false)} title="设置复核位" maxWidth="max-w-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setTaskReviewStation(selectedTaskIdsFromOrders, stationInput);
            setStationModalOpen(false);
          }}
          className="space-y-3 text-[13px]"
        >
          <input value={stationInput} onChange={(e) => setStationInput(e.target.value)} className="h-9 w-full rounded-[9px] border border-black/10 px-3" />
          <button type="submit" className="w-full rounded-[10px] bg-[#007AFF] py-2 font-semibold text-white">确定分配</button>
        </form>
      </IosModal>

      <IosModal open={assignModalOpen} onClose={() => setAssignModalOpen(false)} title="批量指派拣货员" maxWidth="max-w-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            batchAssignPickTasks(selectedTaskIdsFromOrders, assignInput);
            setAssignModalOpen(false);
          }}
          className="space-y-3 text-[13px]"
        >
          <select value={assignInput} onChange={(e) => setAssignInput(e.target.value)} className="h-9 w-full rounded-[9px] border border-black/10 bg-white px-3">
            {wmsPickers.map((pk) => (
              <option key={pk.id} value={pk.name}>{pk.code} · {pk.name}</option>
            ))}
          </select>
          <button type="submit" className="w-full rounded-[10px] bg-[#007AFF] py-2 font-semibold text-white">确认指派</button>
        </form>
      </IosModal>

      <IosModal open={Boolean(shortageModal)} onClose={() => setShortageModal(null)} title="缺货异常上报" subtitle={shortageModal?.name} maxWidth="max-w-xs">
        {shortageModal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updatePickTaskLine(shortageModal.taskId, shortageModal.lineId, {
                shortageQty: Math.max(0, Number(shortageQtyInput) || 0),
                shortageReason: shortageReasonInput,
              });
              showToast('已记录缺货异常');
              setShortageModal(null);
            }}
            className="space-y-3 text-[13px]"
          >
            <input type="number" min={1} max={shortageModal.expectedQty} value={shortageQtyInput} onChange={(e) => setShortageQtyInput(e.target.value)} className="h-9 w-full rounded-[9px] border border-black/10 px-3 tabular-nums" />
            <input value={shortageReasonInput} onChange={(e) => setShortageReasonInput(e.target.value)} className="h-9 w-full rounded-[9px] border border-black/10 px-3" />
            <button type="submit" className="w-full rounded-[10px] bg-[#FF3B30] py-2 font-semibold text-white">确认上报</button>
          </form>
        )}
      </IosModal>
    </div>
  );
};
