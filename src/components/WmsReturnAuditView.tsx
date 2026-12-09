import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  CheckSquare,
  ClipboardPlus,
  Download,
  RotateCcw,
  Square,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { ReturnDiffRecord, WmsRole } from '../types';
import { exportRowsToXlsx } from '../utils/reportHelper';
import { IosDateInput } from './IosDateInput';

interface WmsReturnAuditViewProps {
  section: 'returns' | 'records';
}

const FIVE_ROLES: WmsRole[] = ['拣货', '复核', '装车', '卸货', '盘点'];

const RESOLUTION_LABELS: Record<ReturnDiffRecord['resolution'], string> = {
  pending: '待定性处理',
  transport_damage: '运输破损',
  customer_short: '客户少退',
  warehouse_error: '仓库点收误判',
  waived: '免责核销',
};

export const WmsReturnAuditView: React.FC<WmsReturnAuditViewProps> = ({
  section,
}) => {
  const {
    products,
    customers,
    salesDocs,
    wmsChecks,
    returnDiffs,
    pickTasks,
    submitReturnCheck,
    resolveReturnDiff,
    voidOutboundCheck,
    generateStocktakeFromReturnDiff,
    batchCompleteReviewDocs,
    showToast,
  } = useApp();

  const [retSub, setRetSub] = useState<'return_diff' | 'return_check'>('return_diff');
  const [recSub, setRecSub] = useState<'master_detail' | 'performance'>('master_detail');

  // === 退货复核差异 (Screenshot 8) ===
  const [diffWhFilter, setDiffWhFilter] = useState('全部');
  const [diffKeyword, setDiffKeyword] = useState('');
  const [diffCustomerFilter, setDiffCustomerFilter] = useState('');
  const [diffGeneratedFilter, setDiffGeneratedFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [selectedDiffIds, setSelectedDiffIds] = useState<string[]>([]);

  // 退货复核录入 form
  const [returnDocNo, setReturnDocNo] = useState(
    () => `XSTH${new Date().toISOString().slice(0, 10).replace(/-/g, '')}02`
  );
  const [retCustomerName, setRetCustomerName] = useState(
    customers[0]?.name ?? '电白兴旺百货批发部'
  );
  const [retProductId, setRetProductId] = useState(products[0]?.id ?? '');
  const [expectedQty, setExpectedQty] = useState('10');
  const [qualifiedQty, setQualifiedQty] = useState('9');
  const [defectiveQty, setDefectiveQty] = useState('1');
  const [retNote, setRetNote] = useState('');

  // === 复核记录 Master-Detail (Screenshot 9) ===
  const [recDateStart, setRecDateStart] = useState('');
  const [recDateEnd, setRecDateEnd] = useState('');
  const [recDocFilter, setRecDocFilter] = useState('');
  const [recCustFilter, setRecCustFilter] = useState('');
  const [recStatusFilter, setRecStatusFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [selectedMasterDocNos, setSelectedMasterDocNos] = useState<string[]>([]);
  const [activeMasterDocNo, setActiveMasterDocNo] = useState<string>('');
  const [bottomTab, setBottomTab] = useState<'doc_lines' | 'check_logs' | 'pick_tasks'>(
    'doc_lines'
  );
  const [bottomProdFilter, setBottomProdFilter] = useState('');

  const prodMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const filteredDiffs = useMemo(() => {
    const q = diffKeyword.trim().toLowerCase();
    const cq = diffCustomerFilter.trim().toLowerCase();
    return returnDiffs.filter((d) => {
      if (diffWhFilter !== '全部' && d.warehouseName !== diffWhFilter) return false;
      if (
        q &&
        !d.productName.toLowerCase().includes(q) &&
        !d.productCode.toLowerCase().includes(q) &&
        !d.barcode.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (cq && !d.customerName.toLowerCase().includes(cq)) return false;
      if (diffGeneratedFilter === 'yes' && !d.stocktakeGenerated) return false;
      if (diffGeneratedFilter === 'no' && d.stocktakeGenerated) return false;
      return true;
    });
  }, [returnDiffs, diffWhFilter, diffKeyword, diffCustomerFilter, diffGeneratedFilter]);

  // Master-detail aggregation for Screenshot 9
  const masterRows = useMemo(() => {
    const ordersWithWms = salesDocs.filter(
      (d) =>
        d.wmsSent ||
        pickTasks.some((t) => t.salesDocNo === d.docNo) ||
        wmsChecks.some((c) => c.sourceDocNo === d.docNo)
    );

    return ordersWithWms
      .filter((d) => {
        if (recDateStart && d.date < recDateStart) return false;
        if (recDateEnd && d.date > recDateEnd) return false;
        if (recDocFilter && !d.docNo.toLowerCase().includes(recDocFilter.toLowerCase())) {
          return false;
        }
        if (recCustFilter && !d.customerName.toLowerCase().includes(recCustFilter.toLowerCase())) {
          return false;
        }
        return true;
      })
      .map((d) => {
        const tasks = pickTasks.filter((t) => t.salesDocNo === d.docNo && t.status !== 'voided');
        const checks = wmsChecks.filter((c) => c.sourceDocNo === d.docNo && c.status === 'active');
        const pendingPick = tasks.filter((t) => t.status === 'pending').length;
        const picking = tasks.filter((t) => t.status === 'picking').length;
        const picked = tasks.filter((t) => t.status === 'to_check' || t.status === 'checked').length;
        const pendingCheck = tasks.filter((t) => t.status === 'to_check').length;
        const checking = 0;
        const checked = tasks.filter((t) => t.status === 'checked').length;
        const totalBoxes = tasks.reduce((s, t) => s + (t.totalBoxes ?? 0), 0) || checks.reduce((s, c) => s + c.toteCodes.length, 0);
        const isDone =
          (tasks.length > 0 && tasks.every((t) => t.status === 'checked')) ||
          d.wmsStatus === 'staged' ||
          d.wmsStatus === 'delivered';
        return {
          doc: d,
          tasks,
          checks,
          pendingPick,
          picking,
          picked,
          pendingCheck,
          checking,
          checked,
          totalBoxes,
          statusText: isDone ? '已完成' : '待复核',
          isDone,
        };
      })
      .filter((r) => {
        if (recStatusFilter === 'done') return r.isDone;
        if (recStatusFilter === 'pending') return !r.isDone;
        return true;
      });
  }, [salesDocs, pickTasks, wmsChecks, recDateStart, recDateEnd, recDocFilter, recCustFilter, recStatusFilter]);

  const currentMasterRow =
    masterRows.find((r) => r.doc.docNo === activeMasterDocNo) ?? masterRows[0] ?? null;

  const detailLines = useMemo(() => {
    if (!currentMasterRow) return [];
    const q = bottomProdFilter.trim().toLowerCase();
    const pickedMap = new Map<string, number>();
    currentMasterRow.tasks.forEach((t) => {
      t.lines.forEach((l) => {
        pickedMap.set(l.productId, (pickedMap.get(l.productId) ?? 0) + l.pickedQty);
      });
    });

    return currentMasterRow.doc.items
      .filter((i) => !q || i.name.toLowerCase().includes(q))
      .map((i, idx) => {
        const prod = prodMap.get(i.productId);
        const salesQty = i.caseQty * i.packSize + i.looseQty;
        const reviewedQty = currentMasterRow.isDone
          ? salesQty
          : pickedMap.get(i.productId) ?? 0;
        return {
          seq: idx + 1,
          item: i,
          barcode: prod?.barcode || i.barcode || '—',
          warehouse: prod?.defaultWarehouse || currentMasterRow.doc.warehouse || '总仓',
          salesQty,
          reviewedQty,
        };
      });
  }, [currentMasterRow, bottomProdFilter, prodMap]);

  const detailTotals = useMemo(() => {
    return detailLines.reduce(
      (acc, l) => ({
        amount: Number((acc.amount + l.item.amount).toFixed(2)),
        salesQty: acc.salesQty + l.salesQty,
        reviewedQty: acc.reviewedQty + l.reviewedQty,
      }),
      { amount: 0, salesQty: 0, reviewedQty: 0 }
    );
  }, [detailLines]);

  const rolePerformance = useMemo(() => {
    const map = new Map<WmsRole, { tasks: number; pieces: number; estBonus: number }>();
    FIVE_ROLES.forEach((r) => map.set(r, { tasks: 0, pieces: 0, estBonus: 0 }));

    pickTasks
      .filter((t) => t.status === 'to_check' || t.status === 'checked')
      .forEach((t) => {
        const cur = map.get('拣货')!;
        const qty = t.lines.reduce((s, l) => s + l.pickedQty, 0);
        cur.tasks += 1;
        cur.pieces += qty;
        cur.estBonus = Number((cur.pieces * 0.5).toFixed(2));
      });

    wmsChecks
      .filter((c) => c.status === 'active')
      .forEach((c) => {
        const cur = map.get(c.role);
        if (!cur) return;
        cur.tasks += 1;
        cur.pieces += c.totalActual;
        cur.estBonus = Number((cur.pieces * 0.4).toFixed(2));
      });

    return FIVE_ROLES.map((role) => ({
      role,
      ...map.get(role)!,
    }));
  }, [pickTasks, wmsChecks]);

  const handleReturnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitReturnCheck({
      returnDocNo: returnDocNo.trim() || `XSTH${Date.now()}`,
      customerName: retCustomerName,
      productId: retProductId,
      expectedQty: Math.max(0, Number(expectedQty) || 0),
      qualifiedQty: Math.max(0, Number(qualifiedQty) || 0),
      defectiveQty: Math.max(0, Number(defectiveQty) || 0),
      operator: '复核张姐',
      note: retNote,
    });
    setRetNote('');
    setRetSub('return_diff');
  };

  if (section === 'returns') {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRetSub('return_diff')}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium ${
              retSub === 'return_diff'
                ? 'bg-[#1C1C1E] text-white'
                : 'bg-white text-[#636366] border border-black/[0.06]'
            }`}
          >
            退货复核差异 ({returnDiffs.length})
          </button>
          <button
            type="button"
            onClick={() => setRetSub('return_check')}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium ${
              retSub === 'return_check'
                ? 'bg-[#1C1C1E] text-white'
                : 'bg-white text-[#636366] border border-black/[0.06]'
            }`}
          >
            退货复核登记 (RH)
          </button>
        </div>

        {retSub === 'return_diff' ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
            {/* Screenshot 8 Top Bar */}
            <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12px]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    generateStocktakeFromReturnDiff(selectedDiffIds);
                    setSelectedDiffIds([]);
                  }}
                  className="ios-press flex items-center gap-1.5 rounded-[9px] bg-[#34C759]/15 px-3 py-1.5 font-semibold text-[#248A3D]"
                >
                  <ClipboardPlus className="h-3.5 w-3.5" />
                  生成盘点单 ({selectedDiffIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportRowsToXlsx(
                      '退货复核差异',
                      '退货复核差异明细',
                      filteredDiffs.map((d) => ({
                        商品编号: d.productCode,
                        商品名称: d.productName,
                        商品条码: d.barcode,
                        仓库名称: d.warehouseName,
                        退货单号: d.returnDocNo,
                        客户名称: d.customerName,
                        制单员: d.maker,
                        复核员: d.checker,
                        生成时间: d.createdAt,
                        退货数量: d.expectedQty,
                        复核数量: d.qualifiedQty + d.defectiveQty,
                        差异数: d.diffQty,
                        定性处理: RESOLUTION_LABELS[d.resolution],
                        盘点单号: d.stocktakeNo ?? '',
                      }))
                    );
                    showToast('已导出退货复核差异 Excel');
                  }}
                  className="ios-press flex items-center gap-1 rounded-[9px] bg-[#FF9500]/15 px-3 py-1.5 font-semibold text-[#C97000]"
                >
                  <Download className="h-3.5 w-3.5" /> 导出Excel
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={diffWhFilter}
                  onChange={(e) => setDiffWhFilter(e.target.value)}
                  className="h-7 rounded border border-black/10 bg-white px-2"
                >
                  <option value="全部">全部仓库</option>
                  <option value="B区塑料玻璃仓">B区塑料玻璃仓</option>
                  <option value="A区百货仓">A区百货仓</option>
                  <option value="总仓">总仓</option>
                </select>
                <input
                  value={diffKeyword}
                  onChange={(e) => setDiffKeyword(e.target.value)}
                  placeholder="商品名称/编号/条码..."
                  className="h-7 w-36 rounded border border-black/10 px-2"
                />
                <input
                  value={diffCustomerFilter}
                  onChange={(e) => setDiffCustomerFilter(e.target.value)}
                  placeholder="客户名称..."
                  className="h-7 w-32 rounded border border-black/10 px-2"
                />
                <select
                  value={diffGeneratedFilter}
                  onChange={(e) =>
                    setDiffGeneratedFilter(e.target.value as 'all' | 'yes' | 'no')
                  }
                  className="h-7 rounded border border-black/10 bg-white px-2"
                >
                  <option value="all">盘点状态：全部</option>
                  <option value="no">未生成盘点单</option>
                  <option value="yes">已生成盘点单</option>
                </select>
              </div>
            </div>

            <div className="ios-card min-h-0 flex-1 overflow-auto">
              <table className="w-full text-left text-[12px] whitespace-nowrap">
                <thead className="sticky top-0 bg-[#F9F9FB] text-[#8E8E93] border-b border-black/[0.06]">
                  <tr>
                    <th className="px-3 py-2.5">选</th>
                    <th className="px-3 py-2.5">商品编号</th>
                    <th className="px-3 py-2.5">商品名称</th>
                    <th className="px-3 py-2.5">商品条码</th>
                    <th className="px-3 py-2.5">仓库名称</th>
                    <th className="px-3 py-2.5">退货单号</th>
                    <th className="px-3 py-2.5">客户名称</th>
                    <th className="px-3 py-2.5">制单员</th>
                    <th className="px-3 py-2.5">复核员</th>
                    <th className="px-3 py-2.5">生成时间</th>
                    <th className="px-3 py-2.5 text-right">退货数量</th>
                    <th className="px-3 py-2.5 text-right">复核数量</th>
                    <th className="px-3 py-2.5 text-right">差异数</th>
                    <th className="px-3 py-2.5">定性处理</th>
                    <th className="px-3 py-2.5">盘点单号</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {filteredDiffs.map((d) => {
                    const checked = selectedDiffIds.includes(d.id);
                    return (
                      <tr
                        key={d.id}
                        onClick={() =>
                          setSelectedDiffIds((prev) =>
                            prev.includes(d.id)
                              ? prev.filter((x) => x !== d.id)
                              : [...prev, d.id]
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
                        <td className="px-3 py-2.5 tabular-nums text-[#007AFF]">
                          {d.productCode}
                        </td>
                        <td className="px-3 py-2.5 font-semibold">{d.productName}</td>
                        <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">
                          {d.barcode || '—'}
                        </td>
                        <td className="px-3 py-2.5">{d.warehouseName}</td>
                        <td className="px-3 py-2.5 tabular-nums">{d.returnDocNo}</td>
                        <td className="px-3 py-2.5 font-medium">{d.customerName}</td>
                        <td className="px-3 py-2.5 text-[#8E8E93]">{d.maker}</td>
                        <td className="px-3 py-2.5 text-[#8E8E93]">{d.checker}</td>
                        <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">{d.createdAt}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{d.expectedQty}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {d.qualifiedQty + d.defectiveQty}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#FF3B30]">
                          {d.diffQty}
                        </td>
                        <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={d.resolution}
                            onChange={(e) =>
                              resolveReturnDiff(
                                d.id,
                                e.target.value as ReturnDiffRecord['resolution'],
                                '人工复核定性'
                              )
                            }
                            className="h-7 rounded border border-black/10 bg-white px-1.5 text-[11.5px]"
                          >
                            {(Object.keys(RESOLUTION_LABELS) as ReturnDiffRecord['resolution'][]).map(
                              (k) => (
                                <option key={k} value={k}>
                                  {RESOLUTION_LABELS[k]}
                                </option>
                              )
                            )}
                          </select>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums font-semibold text-[#34C759]">
                          {d.stocktakeNo || '未生成'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="ios-card max-w-2xl p-6 space-y-4 overflow-y-auto">
            <div>
              <h2 className="text-[16px] font-semibold">退货复核点收 (RH单)</h2>
              <p className="text-[12px] text-[#8E8E93]">
                核对退回实物：合格品自动加回主库存，次品封箱标记，有差异自动进入「退货复核差异」
              </p>
            </div>
            <form onSubmit={handleReturnSubmit} className="grid grid-cols-2 gap-3.5 text-[13px]">
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">退货单号</label>
                <input
                  value={returnDocNo}
                  onChange={(e) => setReturnDocNo(e.target.value)}
                  className="h-9 w-full rounded-[9px] border border-black/10 px-3 tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">退货客户</label>
                <select
                  value={retCustomerName}
                  onChange={(e) => setRetCustomerName(e.target.value)}
                  className="h-9 w-full rounded-[9px] border border-black/10 bg-white px-3"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-[12px] text-[#8E8E93]">退回商品</label>
                <select
                  value={retProductId}
                  onChange={(e) => setRetProductId(e.target.value)}
                  className="h-9 w-full rounded-[9px] border border-black/10 bg-white px-3"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.productCode} · {p.name} ({p.packSpec})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">应退数量</label>
                <input
                  type="number"
                  min={0}
                  value={expectedQty}
                  onChange={(e) => setExpectedQty(e.target.value)}
                  className="h-9 w-full rounded-[9px] border border-black/10 px-3 tabular-nums font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#34C759] font-medium">
                  合格上架数量
                </label>
                <input
                  type="number"
                  min={0}
                  value={qualifiedQty}
                  onChange={(e) => setQualifiedQty(e.target.value)}
                  className="h-9 w-full rounded-[9px] border border-[#34C759]/50 px-3 tabular-nums font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#FF9500] font-medium">
                  次品封箱数量
                </label>
                <input
                  type="number"
                  min={0}
                  value={defectiveQty}
                  onChange={(e) => setDefectiveQty(e.target.value)}
                  className="h-9 w-full rounded-[9px] border border-[#FF9500]/50 px-3 tabular-nums font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">复核备注</label>
                <input
                  value={retNote}
                  onChange={(e) => setRetNote(e.target.value)}
                  placeholder="破损或少退原因..."
                  className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                />
              </div>
              <div className="col-span-2 flex justify-end pt-2">
                <button
                  type="submit"
                  className="ios-press flex items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-5 py-2.5 text-[13px] font-semibold text-white"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  提交退货复核
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // === Section: 复核记录 (Screenshot 9 Master-Detail + 五类岗位绩效) ===
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRecSub('master_detail')}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium ${
              recSub === 'master_detail'
                ? 'bg-[#1C1C1E] text-white'
                : 'bg-white text-[#636366] border border-black/[0.06]'
            }`}
          >
            复核记录 ({masterRows.length})
          </button>
          <button
            type="button"
            onClick={() => setRecSub('performance')}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium ${
              recSub === 'performance'
                ? 'bg-[#1C1C1E] text-white'
                : 'bg-white text-[#636366] border border-black/[0.06]'
            }`}
          >
            五类岗位绩效统计
          </button>
        </div>
      </div>

      {recSub === 'master_detail' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
          {/* Top Bar: 批量完成 + Filters */}
          <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12px]">
            <button
              type="button"
              disabled={selectedMasterDocNos.length === 0}
              onClick={() => {
                batchCompleteReviewDocs(selectedMasterDocNos);
                setSelectedMasterDocNos([]);
              }}
              className="ios-press flex items-center gap-1.5 rounded-[9px] bg-[#34C759]/15 px-3 py-1.5 font-semibold text-[#248A3D] disabled:opacity-35"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              批量完成 ({selectedMasterDocNos.length})
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <IosDateInput
                value={recDateStart}
                onChange={setRecDateStart}
                allowClear
                className="h-7 w-[118px]"
              />
              <span className="text-[#8E8E93]">至</span>
              <IosDateInput
                value={recDateEnd}
                onChange={setRecDateEnd}
                allowClear
                className="h-7 w-[118px]"
              />
              <input
                value={recDocFilter}
                onChange={(e) => setRecDocFilter(e.target.value)}
                placeholder="请输入单号..."
                className="h-7 w-32 rounded border border-black/10 px-2"
              />
              <input
                value={recCustFilter}
                onChange={(e) => setRecCustFilter(e.target.value)}
                placeholder="客户名称..."
                className="h-7 w-32 rounded border border-black/10 px-2"
              />
              <select
                value={recStatusFilter}
                onChange={(e) =>
                  setRecStatusFilter(e.target.value as 'all' | 'pending' | 'done')
                }
                className="h-7 rounded border border-black/10 bg-white px-2"
              >
                <option value="all">状态：全部</option>
                <option value="pending">待复核</option>
                <option value="done">已完成</option>
              </select>
            </div>
          </div>

          {/* Upper Master Grid */}
          <div className="ios-card min-h-0 flex-[5] overflow-auto">
            <table className="w-full text-left text-[12px] whitespace-nowrap">
              <thead className="sticky top-0 bg-[#F9F9FB] text-[#8E8E93] border-b border-black/[0.06]">
                <tr>
                  <th className="px-3 py-2">选</th>
                  <th className="px-3 py-2">序号</th>
                  <th className="px-3 py-2">单号</th>
                  <th className="px-3 py-2">单据日期</th>
                  <th className="px-3 py-2">客户</th>
                  <th className="px-3 py-2">状态</th>
                  <th className="px-3 py-2 text-right">待拣</th>
                  <th className="px-3 py-2 text-right">拣货中</th>
                  <th className="px-3 py-2 text-right">已拣</th>
                  <th className="px-3 py-2 text-right">待复</th>
                  <th className="px-3 py-2 text-right">复核中</th>
                  <th className="px-3 py-2 text-right">已复</th>
                  <th className="px-3 py-2 text-right">总箱数</th>
                  <th className="px-3 py-2 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {masterRows.map((r, idx) => {
                  const isActive = currentMasterRow?.doc.docNo === r.doc.docNo;
                  const checked = selectedMasterDocNos.includes(r.doc.docNo);
                  return (
                    <tr
                      key={r.doc.id}
                      onClick={() => setActiveMasterDocNo(r.doc.docNo)}
                      className={`cursor-pointer ${
                        isActive ? 'bg-[#007AFF]/[0.08]' : 'hover:bg-[#F9F9FB]'
                      }`}
                    >
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedMasterDocNos((prev) =>
                            prev.includes(r.doc.docNo)
                              ? prev.filter((x) => x !== r.doc.docNo)
                              : [...prev, r.doc.docNo]
                          );
                        }}
                      >
                        {checked ? (
                          <CheckSquare className="h-4 w-4 text-[#007AFF]" />
                        ) : (
                          <Square className="h-4 w-4 text-[#8E8E93]" />
                        )}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">{idx + 1}</td>
                      <td className="px-3 py-2.5 tabular-nums font-semibold text-[#007AFF]">
                        {r.doc.docNo}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-[#8E8E93]">{r.doc.date}</td>
                      <td className="px-3 py-2.5 font-medium">{r.doc.customerName}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            r.isDone
                              ? 'bg-[#34C759]/12 text-[#248A3D]'
                              : 'bg-[#FF9500]/15 text-[#C97000]'
                          }`}
                        >
                          {r.statusText}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.pendingPick}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.picking}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.picked}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.pendingCheck}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.checking}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.checked}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                        {r.totalBoxes}
                      </td>
                      <td
                        className="px-3 py-2.5 text-right"
                        onClick={(e) => {
                          e.stopPropagation();
                          exportRowsToXlsx(
                            `复核明细_${r.doc.docNo}`,
                            `复核明细_${r.doc.docNo}`,
                            r.doc.items.map((i) => ({
                              单号: r.doc.docNo,
                              客户: r.doc.customerName,
                              商品名称: i.name,
                              包装规格: i.packSpec,
                              件价: i.casePrice,
                              散价: i.loosePrice,
                              金额: i.amount,
                              销售数量: i.caseQty * i.packSize + i.looseQty,
                            }))
                          );
                          showToast(`已导出 ${r.doc.docNo} 复核明细`);
                        }}
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 text-[#007AFF] font-medium hover:underline"
                        >
                          <Download className="h-3 w-3" /> 导出明细
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Lower Detail Panel with 3 Sub-Tabs */}
          <div className="ios-card flex min-h-0 flex-[5] flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] bg-[#FAFAFC] px-4 py-2 text-[12.5px]">
              <div className="flex items-center gap-4">
                {(
                  [
                    { id: 'doc_lines', label: '单据明细' },
                    { id: 'check_logs', label: `复核记录 (${currentMasterRow?.checks.length ?? 0})` },
                    { id: 'pick_tasks', label: `拣货任务 (${currentMasterRow?.tasks.length ?? 0})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setBottomTab(t.id)}
                    className={`pb-1 font-semibold border-b-2 transition-colors ${
                      bottomTab === t.id
                        ? 'border-[#007AFF] text-[#007AFF]'
                        : 'border-transparent text-[#8E8E93] hover:text-[#1C1C1E]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {bottomTab === 'doc_lines' && (
                <input
                  value={bottomProdFilter}
                  onChange={(e) => setBottomProdFilter(e.target.value)}
                  placeholder="请输入商品名称..."
                  className="h-7 w-44 rounded-[8px] border border-black/10 bg-white px-2.5 text-[12px]"
                />
              )}
            </div>

            <div className="flex-1 overflow-auto">
              {bottomTab === 'doc_lines' && (
                <table className="w-full text-left text-[12px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366] border-b border-black/[0.06]">
                    <tr>
                      <th className="px-3 py-2">序号</th>
                      <th className="px-3 py-2">商品</th>
                      <th className="px-3 py-2">条码</th>
                      <th className="px-3 py-2">包装规格</th>
                      <th className="px-3 py-2 text-right">件价</th>
                      <th className="px-3 py-2 text-right">散价</th>
                      <th className="px-3 py-2 text-right">金额</th>
                      <th className="px-3 py-2 text-right">销售数量</th>
                      <th className="px-3 py-2 text-right">复核数量</th>
                      <th className="px-3 py-2">仓库</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {detailLines.map((l) => (
                      <tr key={l.item.id}>
                        <td className="px-3 py-2 tabular-nums text-[#8E8E93]">{l.seq}</td>
                        <td className="px-3 py-2 font-semibold">{l.item.name}</td>
                        <td className="px-3 py-2 tabular-nums text-[#8E8E93]">{l.barcode}</td>
                        <td className="px-3 py-2">{l.item.packSpec}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {l.item.casePrice.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {l.item.loosePrice.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">
                          {l.item.amount.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.salesQty}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-[#007AFF]">
                          {l.reviewedQty}
                        </td>
                        <td className="px-3 py-2 text-[#636366]">{l.warehouse}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="sticky bottom-0 bg-[#FFF5F5] border-t border-[#FF3B30]/20 font-bold">
                    <tr>
                      <td className="px-3 py-2 text-[#FF3B30]">合计</td>
                      <td colSpan={5} />
                      <td className="px-3 py-2 text-right tabular-nums text-[#FF3B30]">
                        {detailTotals.amount.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#FF3B30]">
                        {detailTotals.salesQty.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#FF3B30]">
                        {detailTotals.reviewedQty.toFixed(2)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              )}

              {bottomTab === 'check_logs' && (
                <table className="w-full text-left text-[12px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366]">
                    <tr>
                      <th className="px-4 py-2">复核单号</th>
                      <th className="px-3 py-2">操作人</th>
                      <th className="px-3 py-2 text-right">应复/实复</th>
                      <th className="px-3 py-2">绑定箱号</th>
                      <th className="px-3 py-2">时间</th>
                      <th className="px-4 py-2 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {(currentMasterRow?.checks ?? []).map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-2 tabular-nums font-semibold text-[#007AFF]">
                          {c.checkNo}
                        </td>
                        <td className="px-3 py-2">{c.operator}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {c.totalExpected} / {c.totalActual}
                        </td>
                        <td className="px-3 py-2 tabular-nums">{c.toteCodes.join(', ') || '—'}</td>
                        <td className="px-3 py-2 tabular-nums text-[#8E8E93]">{c.createdAt}</td>
                        <td className="px-4 py-2 text-right">
                          {c.prefix === 'PG' && c.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => voidOutboundCheck(c.id)}
                              className="inline-flex items-center gap-1 rounded bg-[#FF3B30]/10 px-2 py-0.5 text-[11px] font-semibold text-[#FF3B30]"
                            >
                              <RotateCcw className="h-3 w-3" /> 作废冲销
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {bottomTab === 'pick_tasks' && (
                <table className="w-full text-left text-[12px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-[#F2F2F7] text-[#636366]">
                    <tr>
                      <th className="px-4 py-2">拣货单号</th>
                      <th className="px-3 py-2">拣货员</th>
                      <th className="px-3 py-2">仓库分区</th>
                      <th className="px-3 py-2">优先级</th>
                      <th className="px-3 py-2">状态</th>
                      <th className="px-4 py-2">完成时间</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {(currentMasterRow?.tasks ?? []).map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2 tabular-nums font-semibold text-[#007AFF]">
                          {t.taskNo}
                        </td>
                        <td className="px-3 py-2">{t.assignee}</td>
                        <td className="px-3 py-2">{t.zone}</td>
                        <td className="px-3 py-2">{t.priority}</td>
                        <td className="px-3 py-2">{t.status}</td>
                        <td className="px-4 py-2 tabular-nums text-[#8E8E93]">
                          {t.completedAt ?? t.createdAt}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {rolePerformance.map((r) => (
            <div key={r.role} className="ios-card p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-bold text-[#1C1C1E]">{r.role}岗</span>
                <Award className="h-4 w-4 text-[#FF9500]" />
              </div>
              <div className="tabular-nums text-[26px] font-bold text-[#007AFF]">
                {r.pieces}{' '}
                <span className="text-[13px] font-normal text-[#8E8E93]">件</span>
              </div>
              <div className="text-[12px] text-[#8E8E93] tabular-nums">
                完成单数：{r.tasks} 单 · 预估计提 ¥{r.estBonus.toFixed(2)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
