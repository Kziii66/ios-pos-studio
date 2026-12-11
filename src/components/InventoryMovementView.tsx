import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  exportRowsToXlsx,
  extractCategory,
  filterCompletedSalesByDate,
  useSortable,
  type DatePreset,
} from '../utils/reportHelper';
import { ReportToolbar, SortTh } from './ReportToolbar';

type MovementSubTab = 'all_movement' | 'active_items' | 'stagnant_items' | 'below_cost';

export const InventoryMovementView: React.FC = () => {
  const { products, salesDocs, showToast } = useApp();

  const [sub, setSub] = useState<MovementSubTab>('all_movement');
  const [preset, setPreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [keyword, setKeyword] = useState('');

  const validDocs = useMemo(
    () => filterCompletedSalesByDate(salesDocs, startDate, endDate),
    [salesDocs, startDate, endDate]
  );

  // Aggregate sales per product
  const movementRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const salesMap = new Map<
      string,
      { cases: number; loose: number; amount: number; orderCount: number }
    >();

    validDocs.forEach((doc) => {
      const sign = doc.docType === 'return' ? -1 : 1;
      const seenInDoc = new Set<string>();
      doc.items.forEach((item) => {
        const cur = salesMap.get(item.productId) ?? {
          cases: 0,
          loose: 0,
          amount: 0,
          orderCount: 0,
        };
        cur.cases += item.caseQty * sign;
        cur.loose += (item.caseQty * item.packSize + item.looseQty) * sign;
        cur.amount = Number((cur.amount + item.amount * sign).toFixed(2));
        if (sign > 0 && !seenInDoc.has(item.productId)) {
          cur.orderCount += 1;
          seenInDoc.add(item.productId);
        }
        salesMap.set(item.productId, cur);
      });
    });

    return products
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.productCode.toLowerCase().includes(q) ||
          p.tags.toLowerCase().includes(q)
      )
      .map((p) => {
        const s = salesMap.get(p.id);
        const soldCases = s?.cases ?? 0;
        const soldLoose = s?.loose ?? 0;
        const soldAmount = s?.amount ?? 0;
        const isActive = soldLoose > 0 || soldAmount > 0;
        const stagnantValue = Number((p.stock * p.costPrice).toFixed(2));
        return {
          id: p.id,
          productCode: p.productCode,
          name: p.name,
          category: extractCategory(p.tags),
          packSpec: p.packSpec,
          stock: p.stock,
          soldCases,
          soldLoose,
          soldAmount,
          orderCount: s?.orderCount ?? 0,
          stagnantValue,
          statusText: isActive ? '已动销' : '未动销',
          isActive,
        };
      });
  }, [products, validDocs, keyword]);

  const filteredMovement = useMemo(() => {
    if (sub === 'active_items') return movementRows.filter((r) => r.isActive);
    if (sub === 'stagnant_items') return movementRows.filter((r) => !r.isActive);
    return movementRows;
  }, [movementRows, sub]);

  const movementSort = useSortable(filteredMovement, 'soldAmount', 'desc');

  // Below latest purchase price sales
  const belowCostRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const rows: Array<{
      id: string;
      date: string;
      docNo: string;
      customerName: string;
      productCode: string;
      name: string;
      unitType: string;
      soldQty: number;
      soldPrice: number;
      latestPurchasePrice: number;
      unitDiff: number;
      lossAmount: number;
    }> = [];

    validDocs.forEach((doc) => {
      if (doc.docType === 'return') return;
      doc.items.forEach((item) => {
        if (item.amount <= 0) return;
        const p = prodMap.get(item.productId);
        if (!p) return;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !doc.docNo.toLowerCase().includes(q) &&
          !doc.customerName.toLowerCase().includes(q)
        ) {
          return;
        }

        const rate = Math.min(100, Math.max(0, item.discount)) / 100;
        const effCasePrice = Number((item.casePrice * rate).toFixed(2));
        const effLoosePrice = Number((item.loosePrice * rate).toFixed(4));

        // Check case sale vs latestCaseCost
        if (item.caseQty > 0 && p.latestCaseCost > 0 && effCasePrice < p.latestCaseCost) {
          const unitDiff = Number((effCasePrice - p.latestCaseCost).toFixed(2));
          const lossAmount = Number((unitDiff * item.caseQty).toFixed(2));
          rows.push({
            id: `${doc.id}-${item.id}-case`,
            date: doc.date,
            docNo: doc.docNo,
            customerName: doc.customerName,
            productCode: item.productCode,
            name: item.name,
            unitType: `整件 (${item.packSpec})`,
            soldQty: item.caseQty,
            soldPrice: effCasePrice,
            latestPurchasePrice: p.latestCaseCost,
            unitDiff,
            lossAmount,
          });
        }

        // Check loose sale vs latestLooseCost
        if (item.looseQty > 0 && p.latestLooseCost > 0 && effLoosePrice < p.latestLooseCost) {
          const unitDiff = Number((effLoosePrice - p.latestLooseCost).toFixed(2));
          const lossAmount = Number((unitDiff * item.looseQty).toFixed(2));
          rows.push({
            id: `${doc.id}-${item.id}-loose`,
            date: doc.date,
            docNo: doc.docNo,
            customerName: doc.customerName,
            productCode: item.productCode,
            name: item.name,
            unitType: '散件',
            soldQty: item.looseQty,
            soldPrice: effLoosePrice,
            latestPurchasePrice: p.latestLooseCost,
            unitDiff,
            lossAmount,
          });
        }
      });
    });

    return rows;
  }, [validDocs, products, keyword]);

  const belowCostSort = useSortable(belowCostRows, 'lossAmount', 'asc');

  const handleExport = () => {
    if (sub === 'below_cost') {
      exportRowsToXlsx(
        '低于最新进价销售表',
        '低于最新进价销售商品表',
        belowCostSort.sorted.map((r) => ({
          日期: r.date,
          单号: r.docNo,
          客户: r.customerName,
          商品编号: r.productCode,
          商品名称: r.name,
          计价方式: r.unitType,
          销售数量: r.soldQty,
          实售价: r.soldPrice,
          最新进价: r.latestPurchasePrice,
          单价差额: r.unitDiff,
          预计亏损额: r.lossAmount,
        }))
      );
    } else {
      const nameMap = {
        all_movement: '商品动销明细表',
        active_items: '动销商品明细',
        stagnant_items: '未动销商品明细',
      };
      exportRowsToXlsx(
        nameMap[sub],
        nameMap[sub],
        movementSort.sorted.map((r) => ({
          商品编号: r.productCode,
          商品名称: r.name,
          分类: r.category,
          包装规格: r.packSpec,
          当前库存: r.stock,
          期间销售件数: r.soldCases,
          期间销售散数: r.soldLoose,
          期间销售额: r.soldAmount,
          在库货值: r.stagnantValue,
          动销状态: r.statusText,
        }))
      );
    }
    showToast('已导出为 Excel (.xlsx)');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all_movement', label: '商品动销明细表' },
              { id: 'active_items', label: `动销商品 (${movementRows.filter((r) => r.isActive).length})` },
              { id: 'stagnant_items', label: `未动销商品 (${movementRows.filter((r) => !r.isActive).length})` },
              { id: 'below_cost', label: `低于最新进价销售 (${belowCostRows.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSub(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                sub === t.id
                  ? t.id === 'below_cost'
                    ? 'bg-[#FF3B30] text-white shadow-2xs'
                    : 'bg-[#1C1C1E] text-white shadow-2xs'
                  : 'bg-white text-[#636366] border border-black/[0.06] hover:text-[#1C1C1E]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <ReportToolbar
        preset={preset}
        startDate={startDate}
        endDate={endDate}
        onChangeDate={(p, s, e) => {
          setPreset(p);
          setStartDate(s);
          setEndDate(e);
        }}
        keyword={keyword}
        onChangeKeyword={setKeyword}
        keywordPlaceholder="搜商品编号 / 名称 / 标签..."
        onExport={handleExport}
      />

      {/* Movement Tables */}
      {sub !== 'below_cost' ? (
        <div className="ios-card min-h-0 flex-1 overflow-auto">
          <table className="w-full text-left text-[12.5px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <SortTh label="商品编号" active={movementSort.sortKey === 'productCode'} dir={movementSort.sortDir} onClick={() => movementSort.toggleSort('productCode')} />
                <SortTh label="商品名称" active={movementSort.sortKey === 'name'} dir={movementSort.sortDir} onClick={() => movementSort.toggleSort('name')} />
                <SortTh label="分类(标签)" active={movementSort.sortKey === 'category'} dir={movementSort.sortDir} onClick={() => movementSort.toggleSort('category')} />
                <SortTh label="当前库存" align="right" active={movementSort.sortKey === 'stock'} dir={movementSort.sortDir} onClick={() => movementSort.toggleSort('stock')} />
                <SortTh label="销售件数" align="right" active={movementSort.sortKey === 'soldCases'} dir={movementSort.sortDir} onClick={() => movementSort.toggleSort('soldCases')} />
                <SortTh label="销售散数" align="right" active={movementSort.sortKey === 'soldLoose'} dir={movementSort.sortDir} onClick={() => movementSort.toggleSort('soldLoose')} />
                <SortTh label="期间销售额" align="right" active={movementSort.sortKey === 'soldAmount'} dir={movementSort.sortDir} onClick={() => movementSort.toggleSort('soldAmount')} />
                <SortTh label="在库货值" align="right" active={movementSort.sortKey === 'stagnantValue'} dir={movementSort.sortDir} onClick={() => movementSort.toggleSort('stagnantValue')} />
                <th className="px-4 py-2.5 font-medium">动销状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {movementSort.sorted.map((r) => (
                <tr key={r.id} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-2.5 tabular-nums text-[#007AFF]">{r.productCode}</td>
                  <td className="px-4 py-2.5 font-semibold">
                    {r.name}
                    <span className="ml-1.5 rounded bg-[#F2F2F7] px-1.5 py-0.5 text-[10.5px] font-normal text-[#8E8E93]">
                      {r.packSpec}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[#636366]">{r.category}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.stock}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium">{r.soldCases}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">{r.soldLoose}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-bold">¥{r.soldAmount.toFixed(2)}</td>
                  <td className={`px-4 py-2.5 text-right tabular-nums ${!r.isActive ? 'font-semibold text-[#FF9500]' : 'text-[#8E8E93]'}`}>
                    ¥{r.stagnantValue.toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        r.isActive
                          ? 'bg-[#34C759]/12 text-[#248A3D]'
                          : 'bg-[#FF9500]/15 text-[#C97000]'
                      }`}
                    >
                      {r.statusText}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* Below Latest Purchase Price Sales Table */
        <div className="ios-card min-h-0 flex-1 overflow-auto">
          {belowCostSort.sorted.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-[#8E8E93]">
              <AlertTriangle className="mb-2 h-8 w-8 text-[#34C759]" />
              <div className="text-[14px] font-medium text-[#1C1C1E]">
                所选时段内没有低于最新进价销售的商品记录
              </div>
            </div>
          ) : (
            <table className="w-full text-left text-[12.5px] whitespace-nowrap">
              <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                <tr>
                  <SortTh label="日期" active={belowCostSort.sortKey === 'date'} dir={belowCostSort.sortDir} onClick={() => belowCostSort.toggleSort('date')} />
                  <th className="px-4 py-2.5 font-medium">单号</th>
                  <th className="px-4 py-2.5 font-medium">客户</th>
                  <SortTh label="商品名称" active={belowCostSort.sortKey === 'name'} dir={belowCostSort.sortDir} onClick={() => belowCostSort.toggleSort('name')} />
                  <th className="px-4 py-2.5 font-medium">计价单位</th>
                  <SortTh label="数量" align="right" active={belowCostSort.sortKey === 'soldQty'} dir={belowCostSort.sortDir} onClick={() => belowCostSort.toggleSort('soldQty')} />
                  <SortTh label="实售价" align="right" active={belowCostSort.sortKey === 'soldPrice'} dir={belowCostSort.sortDir} onClick={() => belowCostSort.toggleSort('soldPrice')} />
                  <SortTh label="最新进价" align="right" active={belowCostSort.sortKey === 'latestPurchasePrice'} dir={belowCostSort.sortDir} onClick={() => belowCostSort.toggleSort('latestPurchasePrice')} />
                  <SortTh label="单价差额" align="right" active={belowCostSort.sortKey === 'unitDiff'} dir={belowCostSort.sortDir} onClick={() => belowCostSort.toggleSort('unitDiff')} />
                  <SortTh label="预计亏损额" align="right" active={belowCostSort.sortKey === 'lossAmount'} dir={belowCostSort.sortDir} onClick={() => belowCostSort.toggleSort('lossAmount')} />
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {belowCostSort.sorted.map((r) => (
                  <tr key={r.id} className="bg-[#FF3B30]/[0.04] hover:bg-[#FF3B30]/[0.08]">
                    <td className="px-4 py-2.5 tabular-nums text-[#8E8E93]">{r.date}</td>
                    <td className="px-4 py-2.5 tabular-nums font-medium text-[#007AFF]">{r.docNo}</td>
                    <td className="px-4 py-2.5 font-medium">{r.customerName}</td>
                    <td className="px-4 py-2.5 font-semibold">{r.name}</td>
                    <td className="px-4 py-2.5 text-[#636366]">{r.unitType}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.soldQty}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">¥{r.soldPrice.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#636366]">¥{r.latestPurchasePrice.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-bold text-[#FF3B30]">
                      ¥{r.unitDiff.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-bold text-[#FF3B30]">
                      ¥{r.lossAmount.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
