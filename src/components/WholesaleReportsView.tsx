import React, { useMemo, useState } from 'react';
import { getSalesUnpaid, useApp } from '../store/AppContext';
import type { SalesDocument } from '../types';
import {
  exportRowsToXlsx,
  filterCompletedSalesByDate,
  filterValidSalesByDate,
  useSortable,
  type DatePreset,
} from '../utils/reportHelper';
import { ReportToolbar, SortTh } from './ReportToolbar';

interface WholesaleReportsViewProps {
  mode: 'docs' | 'customers';
  onOpenDoc: (doc: SalesDocument) => void;
}

type DocSubTab = 'doc_profit' | 'line_detail' | 'cust_docs';
type CustSubTab = 'cust_summary' | 'cust_tier' | 'cust_product_history' | 'salesperson';

export const WholesaleReportsView: React.FC<WholesaleReportsViewProps> = ({
  mode,
  onOpenDoc,
}) => {
  const { salesDocs, customers, showToast } = useApp();

  const [docSub, setDocSub] = useState<DocSubTab>('doc_profit');
  const [custSub, setCustSub] = useState<CustSubTab>('cust_summary');

  const [preset, setPreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selectedCustId, setSelectedCustId] = useState<string>('all');

  const validDocs = useMemo(
    () => filterValidSalesByDate(salesDocs, startDate, endDate),
    [salesDocs, startDate, endDate]
  );

  const completedDocs = useMemo(
    () => filterCompletedSalesByDate(salesDocs, startDate, endDate),
    [salesDocs, startDate, endDate]
  );

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  // 1. 单据销售统计分析(毛利)
  const docProfitRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return validDocs
      .filter(
        (d) =>
          !q ||
          d.docNo.toLowerCase().includes(q) ||
          d.customerName.toLowerCase().includes(q) ||
          d.handler.toLowerCase().includes(q)
      )
      .map((d) => {
        const sign = d.docType === 'return' ? -1 : 1;
        return {
          id: d.id,
          rawDoc: d,
          docNo: d.docNo,
          date: d.date,
          customerName: d.customerName,
          handler: d.handler,
          totalCases: d.totalCases * sign,
          totalAmount: Number((d.totalAmount * sign).toFixed(2)),
          totalCost: Number((d.totalCost * sign).toFixed(2)),
          profit: Number((d.profit * sign).toFixed(2)),
          margin: d.totalAmount > 0 ? Number(((d.profit / d.totalAmount) * 100).toFixed(1)) : 0,
          status: d.status === 'completed' ? '已出库' : d.status === 'audited' ? '已审核' : '草稿',
        };
      });
  }, [validDocs, keyword]);

  const docProfitSort = useSortable(docProfitRows, 'date', 'desc');

  // 2. 销售明细查询
  const lineDetailRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const rows: Array<{
      id: string;
      rawDoc: SalesDocument;
      date: string;
      docNo: string;
      customerName: string;
      handler: string;
      productCode: string;
      name: string;
      packSpec: string;
      caseQty: number;
      looseQty: number;
      casePrice: number;
      loosePrice: number;
      amount: number;
      cost: number;
      profit: number;
    }> = [];

    validDocs.forEach((d) => {
      const sign = d.docType === 'return' ? -1 : 1;
      d.items.forEach((item) => {
        const lineCost = Number(
          ((item.caseQty * item.packSize + item.looseQty) * item.costPrice).toFixed(2)
        );
        const lineProfit = Number((item.amount - lineCost).toFixed(2));
        if (
          q &&
          !d.docNo.toLowerCase().includes(q) &&
          !d.customerName.toLowerCase().includes(q) &&
          !item.name.toLowerCase().includes(q) &&
          !item.productCode.toLowerCase().includes(q)
        ) {
          return;
        }
        rows.push({
          id: `${d.id}-${item.id}`,
          rawDoc: d,
          date: d.date,
          docNo: d.docNo,
          customerName: d.customerName,
          handler: d.handler,
          productCode: item.productCode,
          name: item.name,
          packSpec: item.packSpec,
          caseQty: item.caseQty * sign,
          looseQty: item.looseQty * sign,
          casePrice: item.casePrice,
          loosePrice: item.loosePrice,
          amount: Number((item.amount * sign).toFixed(2)),
          cost: Number((lineCost * sign).toFixed(2)),
          profit: Number((lineProfit * sign).toFixed(2)),
        });
      });
    });
    return rows;
  }, [validDocs, keyword]);

  const lineDetailSort = useSortable(lineDetailRows, 'date', 'desc');

  // 3. 按客户单据销售统计 & 按客户销售汇总
  const custSummaryRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const map = new Map<
      string,
      {
        customerId: string;
        customerName: string;
        level: string;
        route: string;
        docCount: number;
        totalCases: number;
        totalAmount: number;
        receivedAmount: number;
        unpaidAmount: number;
        totalProfit: number;
      }
    >();

    completedDocs.forEach((d) => {
      const cust = customerMap.get(d.customerId);
      const cur = map.get(d.customerId) ?? {
        customerId: d.customerId,
        customerName: d.customerName,
        level: cust?.level ?? '散客',
        route: cust?.route || '未分配',
        docCount: 0,
        totalCases: 0,
        totalAmount: 0,
        receivedAmount: 0,
        unpaidAmount: 0,
        totalProfit: 0,
      };
      const sign = d.docType === 'return' ? -1 : 1;
      cur.docCount += 1;
      cur.totalCases += d.totalCases * sign;
      cur.totalAmount = Number((cur.totalAmount + d.totalAmount * sign).toFixed(2));
      cur.receivedAmount = Number((cur.receivedAmount + d.receivedAmount * sign).toFixed(2));
      if (d.docType !== 'return' && d.status === 'completed') {
        cur.unpaidAmount = Number((cur.unpaidAmount + getSalesUnpaid(d)).toFixed(2));
      }
      cur.totalProfit = Number((cur.totalProfit + d.profit * sign).toFixed(2));
      map.set(d.customerId, cur);
    });

    return Array.from(map.values())
      .filter((r) => !q || r.customerName.toLowerCase().includes(q) || r.route.toLowerCase().includes(q))
      .map((r) => ({
        ...r,
        margin: r.totalAmount > 0 ? Number(((r.totalProfit / r.totalAmount) * 100).toFixed(1)) : 0,
      }));
  }, [completedDocs, customerMap, keyword]);

  const custDocsSort = useSortable(custSummaryRows, 'totalAmount', 'desc');
  const custSummarySort = useSortable(custSummaryRows, 'totalAmount', 'desc');

  // 4. 客户分类销售汇总
  const custTierRows = useMemo(() => {
    const map = new Map<
      string,
      {
        level: string;
        customerIds: Set<string>;
        docCount: number;
        totalCases: number;
        totalAmount: number;
        totalProfit: number;
      }
    >();

    completedDocs.forEach((d) => {
      const level = customerMap.get(d.customerId)?.level ?? '散客';
      const cur = map.get(level) ?? {
        level,
        customerIds: new Set<string>(),
        docCount: 0,
        totalCases: 0,
        totalAmount: 0,
        totalProfit: 0,
      };
      const sign = d.docType === 'return' ? -1 : 1;
      cur.customerIds.add(d.customerId);
      cur.docCount += 1;
      cur.totalCases += d.totalCases * sign;
      cur.totalAmount = Number((cur.totalAmount + d.totalAmount * sign).toFixed(2));
      cur.totalProfit = Number((cur.totalProfit + d.profit * sign).toFixed(2));
      map.set(level, cur);
    });

    const grandTotal = Array.from(map.values()).reduce((s, r) => s + r.totalAmount, 0);
    return Array.from(map.values()).map((r) => ({
      level: r.level,
      customerCount: r.customerIds.size,
      docCount: r.docCount,
      totalCases: r.totalCases,
      totalAmount: r.totalAmount,
      totalProfit: r.totalProfit,
      sharePct: grandTotal > 0 ? Number(((r.totalAmount / grandTotal) * 100).toFixed(1)) : 0,
    }));
  }, [completedDocs, customerMap]);

  const custTierSort = useSortable(custTierRows, 'totalAmount', 'desc');

  // 5. 客户商品销售历史
  const custProductHistRows = useMemo(() => {
    return lineDetailRows.filter(
      (r) => selectedCustId === 'all' || r.rawDoc.customerId === selectedCustId
    );
  }, [lineDetailRows, selectedCustId]);

  const custHistSort = useSortable(custProductHistRows, 'date', 'desc');

  // 6. 业务开单/扫码客户
  const salespersonRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const map = new Map<
      string,
      {
        handler: string;
        customerNames: Set<string>;
        docCount: number;
        totalAmount: number;
        totalProfit: number;
      }
    >();

    completedDocs.forEach((d) => {
      const h = d.handler || '未指定';
      const cur = map.get(h) ?? {
        handler: h,
        customerNames: new Set<string>(),
        docCount: 0,
        totalAmount: 0,
        totalProfit: 0,
      };
      const sign = d.docType === 'return' ? -1 : 1;
      cur.customerNames.add(d.customerName);
      cur.docCount += 1;
      cur.totalAmount = Number((cur.totalAmount + d.totalAmount * sign).toFixed(2));
      cur.totalProfit = Number((cur.totalProfit + d.profit * sign).toFixed(2));
      map.set(h, cur);
    });

    return Array.from(map.values())
      .filter((r) => !q || r.handler.toLowerCase().includes(q))
      .map((r) => ({
        handler: r.handler,
        customerCount: r.customerNames.size,
        docCount: r.docCount,
        totalAmount: r.totalAmount,
        totalProfit: r.totalProfit,
        customersList: Array.from(r.customerNames).join('、'),
      }));
  }, [completedDocs, keyword]);

  const salespersonSort = useSortable(salespersonRows, 'totalAmount', 'desc');

  const handleExport = () => {
    if (mode === 'docs') {
      if (docSub === 'doc_profit') {
        exportRowsToXlsx(
          '单据销售统计分析',
          '单据销售统计分析',
          docProfitSort.sorted.map((r) => ({
            单号: r.docNo,
            日期: r.date,
            客户: r.customerName,
            业务员: r.handler,
            总件数: r.totalCases,
            销售总额: r.totalAmount,
            商品成本: r.totalCost,
            毛利额: r.profit,
            '毛利率(%)': r.margin,
            状态: r.status,
          }))
        );
      } else if (docSub === 'line_detail') {
        exportRowsToXlsx(
          '销售明细查询',
          '销售明细查询',
          lineDetailSort.sorted.map((r) => ({
            日期: r.date,
            单号: r.docNo,
            客户: r.customerName,
            商品编号: r.productCode,
            商品名称: r.name,
            规格: r.packSpec,
            件数: r.caseQty,
            散数: r.looseQty,
            件价: r.casePrice,
            散价: r.loosePrice,
            金额: r.amount,
            成本: r.cost,
            毛利: r.profit,
          }))
        );
      } else {
        exportRowsToXlsx(
          '按客户单据销售统计',
          '按客户单据销售统计',
          custDocsSort.sorted.map((r) => ({
            客户名称: r.customerName,
            单据数: r.docCount,
            总件数: r.totalCases,
            销售总额: r.totalAmount,
            已收款: r.receivedAmount,
            未收挂账: r.unpaidAmount,
            总毛利: r.totalProfit,
          }))
        );
      }
    } else {
      if (custSub === 'cust_summary') {
        exportRowsToXlsx(
          '按客户销售汇总',
          '按客户销售汇总',
          custSummarySort.sorted.map((r) => ({
            客户名称: r.customerName,
            客户等级: r.level,
            配送路线: r.route,
            订单数: r.docCount,
            总件数: r.totalCases,
            销售额: r.totalAmount,
            毛利额: r.totalProfit,
            '毛利率(%)': r.margin,
          }))
        );
      } else if (custSub === 'cust_tier') {
        exportRowsToXlsx(
          '客户分类销售汇总',
          '客户分类销售汇总',
          custTierSort.sorted.map((r) => ({
            客户分类: r.level,
            客户数: r.customerCount,
            订单数: r.docCount,
            总件数: r.totalCases,
            销售额: r.totalAmount,
            毛利额: r.totalProfit,
            '占比(%)': r.sharePct,
          }))
        );
      } else if (custSub === 'cust_product_history') {
        exportRowsToXlsx(
          '客户商品销售历史',
          '客户商品销售历史',
          custHistSort.sorted.map((r) => ({
            日期: r.date,
            单号: r.docNo,
            客户: r.customerName,
            商品编号: r.productCode,
            商品名称: r.name,
            规格: r.packSpec,
            件数: r.caseQty,
            散数: r.looseQty,
            件价: r.casePrice,
            散价: r.loosePrice,
            金额: r.amount,
          }))
        );
      } else {
        exportRowsToXlsx(
          '业务开单客户统计',
          '业务开单客户统计',
          salespersonSort.sorted.map((r) => ({
            业务员: r.handler,
            服务客户数: r.customerCount,
            开单数: r.docCount,
            销售总额: r.totalAmount,
            毛利额: r.totalProfit,
            服务客户名单: r.customersList,
          }))
        );
      }
    }
    showToast('报表已导出为 Excel (.xlsx)');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {/* Sub-report switcher pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {mode === 'docs'
          ? (
              [
                { id: 'doc_profit', label: '单据销售统计分析(毛利)' },
                { id: 'line_detail', label: '销售明细查询' },
                { id: 'cust_docs', label: '按客户单据销售统计' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDocSub(t.id)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                  docSub === t.id
                    ? 'bg-[#1C1C1E] text-white shadow-2xs'
                    : 'bg-white text-[#636366] border border-black/[0.06] hover:text-[#1C1C1E]'
                }`}
              >
                {t.label}
              </button>
            ))
          : (
              [
                { id: 'cust_summary', label: '按客户销售汇总' },
                { id: 'cust_tier', label: '客户分类销售汇总' },
                { id: 'cust_product_history', label: '客户商品销售历史' },
                { id: 'salesperson', label: '业务开单/扫码客户' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCustSub(t.id)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                  custSub === t.id
                    ? 'bg-[#1C1C1E] text-white shadow-2xs'
                    : 'bg-white text-[#636366] border border-black/[0.06] hover:text-[#1C1C1E]'
                }`}
              >
                {t.label}
              </button>
            ))}
      </div>

      {/* Unified Toolbar */}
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
        keywordPlaceholder="搜客户 / 单号 / 商品 / 业务员..."
        extraControls={
          mode === 'customers' && custSub === 'cust_product_history' ? (
            <select
              value={selectedCustId}
              onChange={(e) => setSelectedCustId(e.target.value)}
              className="h-8 rounded-[9px] border border-black/10 bg-white px-2.5 text-[12px]"
            >
              <option value="all">全部客户</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : undefined
        }
        onExport={handleExport}
      />

      {/* Table Body */}
      <div className="ios-card min-h-0 flex-1 overflow-auto">
        {mode === 'docs' && docSub === 'doc_profit' && (
          <table className="w-full text-left text-[12.5px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <SortTh label="单号" active={docProfitSort.sortKey === 'docNo'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('docNo')} />
                <SortTh label="日期" active={docProfitSort.sortKey === 'date'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('date')} />
                <SortTh label="批发客户" active={docProfitSort.sortKey === 'customerName'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('customerName')} />
                <SortTh label="业务员" active={docProfitSort.sortKey === 'handler'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('handler')} />
                <SortTh label="总件数" align="right" active={docProfitSort.sortKey === 'totalCases'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('totalCases')} />
                <SortTh label="销售总额" align="right" active={docProfitSort.sortKey === 'totalAmount'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('totalAmount')} />
                <SortTh label="商品成本" align="right" active={docProfitSort.sortKey === 'totalCost'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('totalCost')} />
                <SortTh label="毛利额" align="right" active={docProfitSort.sortKey === 'profit'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('profit')} />
                <SortTh label="毛利率" align="right" active={docProfitSort.sortKey === 'margin'} dir={docProfitSort.sortDir} onClick={() => docProfitSort.toggleSort('margin')} />
                <th className="px-4 py-2.5 font-medium">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {docProfitSort.sorted.map((r) => (
                <tr key={r.id} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-2.5 tabular-nums font-semibold text-[#007AFF]">
                    <button type="button" onClick={() => onOpenDoc(r.rawDoc)} className="hover:underline">
                      {r.docNo}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-[#8E8E93]">{r.date}</td>
                  <td className="px-4 py-2.5 font-medium">{r.customerName}</td>
                  <td className="px-4 py-2.5 text-[#636366]">{r.handler}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.totalCases}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-bold">¥{r.totalAmount.toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">¥{r.totalCost.toFixed(2)}</td>
                  <td className={`px-4 py-2.5 text-right tabular-nums font-semibold ${r.profit >= 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'}`}>
                    ¥{r.profit.toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.margin.toFixed(1)}%</td>
                  <td className="px-4 py-2.5 text-[11.5px]">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {mode === 'docs' && docSub === 'line_detail' && (
          <table className="w-full text-left text-[12px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <SortTh label="日期" active={lineDetailSort.sortKey === 'date'} dir={lineDetailSort.sortDir} onClick={() => lineDetailSort.toggleSort('date')} />
                <th className="px-3 py-2.5 font-medium">单号</th>
                <th className="px-3 py-2.5 font-medium">客户</th>
                <th className="px-3 py-2.5 font-medium">商品编号</th>
                <SortTh label="商品名称" active={lineDetailSort.sortKey === 'name'} dir={lineDetailSort.sortDir} onClick={() => lineDetailSort.toggleSort('name')} />
                <th className="px-3 py-2.5 font-medium">规格</th>
                <SortTh label="件数" align="right" active={lineDetailSort.sortKey === 'caseQty'} dir={lineDetailSort.sortDir} onClick={() => lineDetailSort.toggleSort('caseQty')} />
                <th className="px-3 py-2.5 text-right font-medium">散数</th>
                <th className="px-3 py-2.5 text-right font-medium">件价</th>
                <th className="px-3 py-2.5 text-right font-medium">散价</th>
                <SortTh label="金额" align="right" active={lineDetailSort.sortKey === 'amount'} dir={lineDetailSort.sortDir} onClick={() => lineDetailSort.toggleSort('amount')} />
                <SortTh label="毛利" align="right" active={lineDetailSort.sortKey === 'profit'} dir={lineDetailSort.sortDir} onClick={() => lineDetailSort.toggleSort('profit')} />
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {lineDetailSort.sorted.map((r) => (
                <tr key={r.id} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-2 tabular-nums text-[#8E8E93]">{r.date}</td>
                  <td className="px-3 py-2 tabular-nums font-medium text-[#007AFF]">
                    <button type="button" onClick={() => onOpenDoc(r.rawDoc)} className="hover:underline">
                      {r.docNo}
                    </button>
                  </td>
                  <td className="px-3 py-2">{r.customerName}</td>
                  <td className="px-3 py-2 tabular-nums text-[#8E8E93]">{r.productCode}</td>
                  <td className="px-4 py-2 font-semibold">{r.name}</td>
                  <td className="px-3 py-2 text-[#8E8E93]">{r.packSpec}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{r.caseQty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.looseQty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">¥{r.casePrice.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">¥{r.loosePrice.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-bold">¥{r.amount.toFixed(2)}</td>
                  <td className={`px-4 py-2 text-right tabular-nums font-semibold ${r.profit >= 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'}`}>
                    ¥{r.profit.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {mode === 'docs' && docSub === 'cust_docs' && (
          <table className="w-full text-left text-[12.5px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <SortTh label="客户名称" active={custDocsSort.sortKey === 'customerName'} dir={custDocsSort.sortDir} onClick={() => custDocsSort.toggleSort('customerName')} />
                <SortTh label="单据数" align="right" active={custDocsSort.sortKey === 'docCount'} dir={custDocsSort.sortDir} onClick={() => custDocsSort.toggleSort('docCount')} />
                <SortTh label="总件数" align="right" active={custDocsSort.sortKey === 'totalCases'} dir={custDocsSort.sortDir} onClick={() => custDocsSort.toggleSort('totalCases')} />
                <SortTh label="销售总额" align="right" active={custDocsSort.sortKey === 'totalAmount'} dir={custDocsSort.sortDir} onClick={() => custDocsSort.toggleSort('totalAmount')} />
                <SortTh label="已收款" align="right" active={custDocsSort.sortKey === 'receivedAmount'} dir={custDocsSort.sortDir} onClick={() => custDocsSort.toggleSort('receivedAmount')} />
                <SortTh label="未收挂账" align="right" active={custDocsSort.sortKey === 'unpaidAmount'} dir={custDocsSort.sortDir} onClick={() => custDocsSort.toggleSort('unpaidAmount')} />
                <SortTh label="总毛利" align="right" active={custDocsSort.sortKey === 'totalProfit'} dir={custDocsSort.sortDir} onClick={() => custDocsSort.toggleSort('totalProfit')} />
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {custDocsSort.sorted.map((r) => (
                <tr key={r.customerId} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-2.5 font-semibold">{r.customerName}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.docCount} 笔</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.totalCases}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-bold">¥{r.totalAmount.toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[#34C759]">¥{r.receivedAmount.toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[#FF9500]">¥{r.unpaidAmount.toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#007AFF]">¥{r.totalProfit.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {mode === 'customers' && custSub === 'cust_summary' && (
          <table className="w-full text-left text-[12.5px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <SortTh label="客户名称" active={custSummarySort.sortKey === 'customerName'} dir={custSummarySort.sortDir} onClick={() => custSummarySort.toggleSort('customerName')} />
                <th className="px-4 py-2.5 font-medium">客户等级</th>
                <th className="px-4 py-2.5 font-medium">配送路线</th>
                <SortTh label="订单数" align="right" active={custSummarySort.sortKey === 'docCount'} dir={custSummarySort.sortDir} onClick={() => custSummarySort.toggleSort('docCount')} />
                <SortTh label="总件数" align="right" active={custSummarySort.sortKey === 'totalCases'} dir={custSummarySort.sortDir} onClick={() => custSummarySort.toggleSort('totalCases')} />
                <SortTh label="销售额" align="right" active={custSummarySort.sortKey === 'totalAmount'} dir={custSummarySort.sortDir} onClick={() => custSummarySort.toggleSort('totalAmount')} />
                <SortTh label="毛利额" align="right" active={custSummarySort.sortKey === 'totalProfit'} dir={custSummarySort.sortDir} onClick={() => custSummarySort.toggleSort('totalProfit')} />
                <SortTh label="毛利率" align="right" active={custSummarySort.sortKey === 'margin'} dir={custSummarySort.sortDir} onClick={() => custSummarySort.toggleSort('margin')} />
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {custSummarySort.sorted.map((r) => (
                <tr key={r.customerId} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-2.5 font-semibold">{r.customerName}</td>
                  <td className="px-4 py-2.5">
                    <span className="rounded-full bg-[#007AFF]/10 px-2 py-0.5 text-[11px] font-medium text-[#007AFF]">
                      {r.level}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[#8E8E93]">{r.route}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.docCount}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.totalCases}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-bold">¥{r.totalAmount.toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#34C759]">¥{r.totalProfit.toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.margin.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {mode === 'customers' && custSub === 'cust_tier' && (
          <table className="w-full text-left text-[12.5px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <SortTh label="客户分类" active={custTierSort.sortKey === 'level'} dir={custTierSort.sortDir} onClick={() => custTierSort.toggleSort('level')} />
                <SortTh label="成交客户数" align="right" active={custTierSort.sortKey === 'customerCount'} dir={custTierSort.sortDir} onClick={() => custTierSort.toggleSort('customerCount')} />
                <SortTh label="订单数" align="right" active={custTierSort.sortKey === 'docCount'} dir={custTierSort.sortDir} onClick={() => custTierSort.toggleSort('docCount')} />
                <SortTh label="总件数" align="right" active={custTierSort.sortKey === 'totalCases'} dir={custTierSort.sortDir} onClick={() => custTierSort.toggleSort('totalCases')} />
                <SortTh label="销售额" align="right" active={custTierSort.sortKey === 'totalAmount'} dir={custTierSort.sortDir} onClick={() => custTierSort.toggleSort('totalAmount')} />
                <SortTh label="毛利额" align="right" active={custTierSort.sortKey === 'totalProfit'} dir={custTierSort.sortDir} onClick={() => custTierSort.toggleSort('totalProfit')} />
                <SortTh label="销售额占比" align="right" active={custTierSort.sortKey === 'sharePct'} dir={custTierSort.sortDir} onClick={() => custTierSort.toggleSort('sharePct')} />
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {custTierSort.sorted.map((r) => (
                <tr key={r.level} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-3 font-semibold">{r.level}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.customerCount} 家</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.docCount}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.totalCases}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold">¥{r.totalAmount.toFixed(2)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#34C759]">¥{r.totalProfit.toFixed(2)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#007AFF]">{r.sharePct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {mode === 'customers' && custSub === 'cust_product_history' && (
          <table className="w-full text-left text-[12px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <SortTh label="日期" active={custHistSort.sortKey === 'date'} dir={custHistSort.sortDir} onClick={() => custHistSort.toggleSort('date')} />
                <th className="px-3 py-2.5 font-medium">单号</th>
                <th className="px-3 py-2.5 font-medium">客户</th>
                <th className="px-3 py-2.5 font-medium">商品编号</th>
                <SortTh label="商品名称" active={custHistSort.sortKey === 'name'} dir={custHistSort.sortDir} onClick={() => custHistSort.toggleSort('name')} />
                <th className="px-3 py-2.5 font-medium">规格</th>
                <SortTh label="件数" align="right" active={custHistSort.sortKey === 'caseQty'} dir={custHistSort.sortDir} onClick={() => custHistSort.toggleSort('caseQty')} />
                <th className="px-3 py-2.5 text-right font-medium">散数</th>
                <th className="px-3 py-2.5 text-right font-medium">成交件价</th>
                <th className="px-3 py-2.5 text-right font-medium">成交散价</th>
                <SortTh label="金额" align="right" active={custHistSort.sortKey === 'amount'} dir={custHistSort.sortDir} onClick={() => custHistSort.toggleSort('amount')} />
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {custHistSort.sorted.map((r) => (
                <tr key={r.id} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-2 tabular-nums text-[#8E8E93]">{r.date}</td>
                  <td className="px-3 py-2 tabular-nums font-medium text-[#007AFF]">{r.docNo}</td>
                  <td className="px-3 py-2 font-medium">{r.customerName}</td>
                  <td className="px-3 py-2 tabular-nums text-[#8E8E93]">{r.productCode}</td>
                  <td className="px-4 py-2 font-semibold">{r.name}</td>
                  <td className="px-3 py-2 text-[#8E8E93]">{r.packSpec}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{r.caseQty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.looseQty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">¥{r.casePrice.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">¥{r.loosePrice.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-bold">¥{r.amount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {mode === 'customers' && custSub === 'salesperson' && (
          <table className="w-full text-left text-[12.5px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <SortTh label="业务员" active={salespersonSort.sortKey === 'handler'} dir={salespersonSort.sortDir} onClick={() => salespersonSort.toggleSort('handler')} />
                <SortTh label="开发/服务客户数" align="right" active={salespersonSort.sortKey === 'customerCount'} dir={salespersonSort.sortDir} onClick={() => salespersonSort.toggleSort('customerCount')} />
                <SortTh label="开单数" align="right" active={salespersonSort.sortKey === 'docCount'} dir={salespersonSort.sortDir} onClick={() => salespersonSort.toggleSort('docCount')} />
                <SortTh label="销售总额" align="right" active={salespersonSort.sortKey === 'totalAmount'} dir={salespersonSort.sortDir} onClick={() => salespersonSort.toggleSort('totalAmount')} />
                <SortTh label="毛利额" align="right" active={salespersonSort.sortKey === 'totalProfit'} dir={salespersonSort.sortDir} onClick={() => salespersonSort.toggleSort('totalProfit')} />
                <th className="px-4 py-2.5 font-medium">服务客户名单</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {salespersonSort.sorted.map((r) => (
                <tr key={r.handler} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-3 font-semibold">{r.handler}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.customerCount} 家</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.docCount} 笔</td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold">¥{r.totalAmount.toFixed(2)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#34C759]">¥{r.totalProfit.toFixed(2)}</td>
                  <td className="px-4 py-3 text-[#636366]">{r.customersList}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
