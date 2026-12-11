import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Package,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../store/AppContext';
import {
  exportRowsToXlsx,
  extractCategory,
  filterCompletedSalesByDate,
  useSortable,
  type DatePreset,
} from '../utils/reportHelper';
import { exportProductsToXlsx } from '../utils/xlsxHelper';
import { ReportToolbar, SortTh } from '../components/ReportToolbar';

type AnalyticsTab = 'overview' | 'trends' | 'products_cat' | 'profit_rank';
type TrendSub = 'daily' | 'monthly' | 'annual';
type ProdCatSub = 'product_summary' | 'category_summary';
type ProfitSub = 'profit_analysis' | 'profit_rank';

const PIE_COLORS = ['#007AFF', '#34C759', '#FF9500', '#5856D6', '#AF52DE', '#FF3B30', '#00C7BE'];

export const AnalyticsPage: React.FC = () => {
  const {
    products,
    suppliers,
    purchaseDocs,
    salesDocs,
    lowStockCount,
    setActiveTab,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<AnalyticsTab>('overview');
  const [trendSub, setTrendSub] = useState<TrendSub>('daily');
  const [prodCatSub, setProdCatSub] = useState<ProdCatSub>('product_summary');
  const [profitSub, setProfitSub] = useState<ProfitSub>('profit_analysis');

  const [preset, setPreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selectedYear, setSelectedYear] = useState<string>(
    String(new Date().getFullYear())
  );

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const validDateSales = useMemo(
    () => filterCompletedSalesByDate(salesDocs, startDate, endDate),
    [salesDocs, startDate, endDate]
  );

  // Overview KPIs
  const kpi = useMemo(() => {
    const validSales = salesDocs.filter((d) => d.status === 'completed' && d.docType !== 'order');
    const validPurchases = purchaseDocs.filter((d) => d.status === 'completed' && d.docType !== 'order');
    const salesTotal = validSales.reduce(
      (s, d) => s + d.totalAmount * (d.docType === 'return' ? -1 : 1),
      0
    );
    const salesProfit = validSales.reduce(
      (s, d) => s + d.profit * (d.docType === 'return' ? -1 : 1),
      0
    );
    const purchaseTotal = validPurchases.reduce(
      (s, d) => s + d.totalAmount * (d.docType === 'return' ? -1 : 1),
      0
    );
    const inventoryValue = products.reduce((s, p) => s + p.stock * p.costPrice, 0);
    const margin = salesTotal > 0 ? (salesProfit / salesTotal) * 100 : 0;
    return { salesTotal, salesProfit, purchaseTotal, inventoryValue, margin };
  }, [products, purchaseDocs, salesDocs]);

  const supplierChartData = useMemo(() => {
    const map = new Map<string, number>();
    suppliers.forEach((s) => map.set(s.name, s.payableBalance));
    purchaseDocs
      .filter((d) => d.status === 'completed' && d.docType !== 'order')
      .forEach((d) => {
        const sign = d.docType === 'return' ? -1 : 1;
        map.set(d.supplierName, (map.get(d.supplierName) ?? 0) + d.totalAmount * sign);
      });
    return Array.from(map.entries())
      .map(([name, amount]) => ({ name, amount: Number(amount.toFixed(2)) }))
      .sort((a, b) => b.amount - a.amount);
  }, [suppliers, purchaseDocs]);

  const topWholesaleItems = useMemo(() => {
    const map = new Map<string, { name: string; cases: number; amount: number }>();
    salesDocs
      .filter((d) => d.status === 'completed' && d.docType !== 'order')
      .forEach((d) => {
        const sign = d.docType === 'return' ? -1 : 1;
        d.items.forEach((i) => {
          const cur = map.get(i.productId) ?? { name: i.name, cases: 0, amount: 0 };
          cur.cases += i.caseQty * sign;
          cur.amount += i.amount * sign;
          map.set(i.productId, cur);
        });
      });
    return Array.from(map.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);
  }, [salesDocs]);

  // 1. Daily & Monthly Sales Summary
  const dailyRows = useMemo(() => {
    const map = new Map<
      string,
      { period: string; docCount: number; cases: number; revenue: number; cost: number; profit: number }
    >();
    validDateSales.forEach((d) => {
      const sign = d.docType === 'return' ? -1 : 1;
      const cur = map.get(d.date) ?? {
        period: d.date,
        docCount: 0,
        cases: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
      };
      cur.docCount += 1;
      cur.cases += d.totalCases * sign;
      cur.revenue = Number((cur.revenue + d.totalAmount * sign).toFixed(2));
      cur.cost = Number((cur.cost + d.totalCost * sign).toFixed(2));
      cur.profit = Number((cur.profit + d.profit * sign).toFixed(2));
      map.set(d.date, cur);
    });
    return Array.from(map.values()).map((r) => ({
      ...r,
      margin: r.revenue > 0 ? Number(((r.profit / r.revenue) * 100).toFixed(1)) : 0,
    }));
  }, [validDateSales]);

  const dailySort = useSortable(dailyRows, 'period', 'desc');

  const monthlyRows = useMemo(() => {
    const map = new Map<
      string,
      { period: string; docCount: number; cases: number; revenue: number; cost: number; profit: number }
    >();
    validDateSales.forEach((d) => {
      const sign = d.docType === 'return' ? -1 : 1;
      const month = d.date.slice(0, 7);
      const cur = map.get(month) ?? {
        period: month,
        docCount: 0,
        cases: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
      };
      cur.docCount += 1;
      cur.cases += d.totalCases * sign;
      cur.revenue = Number((cur.revenue + d.totalAmount * sign).toFixed(2));
      cur.cost = Number((cur.cost + d.totalCost * sign).toFixed(2));
      cur.profit = Number((cur.profit + d.profit * sign).toFixed(2));
      map.set(month, cur);
    });
    return Array.from(map.values()).map((r) => ({
      ...r,
      margin: r.revenue > 0 ? Number(((r.profit / r.revenue) * 100).toFixed(1)) : 0,
    }));
  }, [validDateSales]);

  const monthlySort = useSortable(monthlyRows, 'period', 'desc');

  // Annual 12-month stats
  const annualRows = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, i) => ({
      monthNum: i + 1,
      monthLabel: `${i + 1}月`,
      docCount: 0,
      cases: 0,
      loose: 0,
      revenue: 0,
      profit: 0,
    }));
    salesDocs
      .filter((d) => d.status === 'completed' && d.docType !== 'order' && d.date.startsWith(selectedYear))
      .forEach((d) => {
        const sign = d.docType === 'return' ? -1 : 1;
        const mIdx = Number(d.date.slice(5, 7)) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          months[mIdx].docCount += 1;
          months[mIdx].cases += d.totalCases * sign;
          months[mIdx].loose += d.totalLooseQty * sign;
          months[mIdx].revenue = Number((months[mIdx].revenue + d.totalAmount * sign).toFixed(2));
          months[mIdx].profit = Number((months[mIdx].profit + d.profit * sign).toFixed(2));
        }
      });
    return months;
  }, [salesDocs, selectedYear]);

  // 2. Product Summary & Category Summary (from product.tags first segment)
  const productSummaryRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const map = new Map<
      string,
      {
        productId: string;
        productCode: string;
        name: string;
        category: string;
        cases: number;
        loose: number;
        revenue: number;
        cost: number;
        profit: number;
      }
    >();

    validDateSales.forEach((d) => {
      const sign = d.docType === 'return' ? -1 : 1;
      d.items.forEach((item) => {
        const prod = productMap.get(item.productId);
        const category = extractCategory(prod?.tags ?? '');
        const lineCost = Number(
          ((item.caseQty * item.packSize + item.looseQty) * item.costPrice).toFixed(2)
        );
        const cur = map.get(item.productId) ?? {
          productId: item.productId,
          productCode: item.productCode,
          name: item.name,
          category,
          cases: 0,
          loose: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
        };
        cur.cases += item.caseQty * sign;
        cur.loose += (item.caseQty * item.packSize + item.looseQty) * sign;
        cur.revenue = Number((cur.revenue + item.amount * sign).toFixed(2));
        cur.cost = Number((cur.cost + lineCost * sign).toFixed(2));
        cur.profit = Number((cur.revenue - cur.cost).toFixed(2));
        map.set(item.productId, cur);
      });
    });

    const totalProfitAll = Array.from(map.values()).reduce(
      (s, r) => s + Math.max(0, r.profit),
      0
    );

    return Array.from(map.values())
      .filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.productCode.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
      )
      .map((r) => ({
        ...r,
        margin: r.revenue > 0 ? Number(((r.profit / r.revenue) * 100).toFixed(1)) : 0,
        profitSharePct:
          totalProfitAll > 0
            ? Number(((Math.max(0, r.profit) / totalProfitAll) * 100).toFixed(1))
            : 0,
      }));
  }, [validDateSales, productMap, keyword]);

  const prodSumSort = useSortable(productSummaryRows, 'revenue', 'desc');
  const profitRankSort = useSortable(productSummaryRows, 'profit', 'desc');

  const categorySummaryRows = useMemo(() => {
    const map = new Map<
      string,
      {
        category: string;
        skuIds: Set<string>;
        cases: number;
        revenue: number;
        cost: number;
        profit: number;
      }
    >();

    productSummaryRows.forEach((r) => {
      const cur = map.get(r.category) ?? {
        category: r.category,
        skuIds: new Set<string>(),
        cases: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
      };
      cur.skuIds.add(r.productId);
      cur.cases += r.cases;
      cur.revenue = Number((cur.revenue + r.revenue).toFixed(2));
      cur.cost = Number((cur.cost + r.cost).toFixed(2));
      cur.profit = Number((cur.profit + r.profit).toFixed(2));
      map.set(r.category, cur);
    });

    const grandRev = Array.from(map.values()).reduce((s, x) => s + x.revenue, 0);
    return Array.from(map.values()).map((r) => ({
      category: r.category,
      skuCount: r.skuIds.size,
      cases: r.cases,
      revenue: r.revenue,
      cost: r.cost,
      profit: r.profit,
      margin: r.revenue > 0 ? Number(((r.profit / r.revenue) * 100).toFixed(1)) : 0,
      sharePct: grandRev > 0 ? Number(((r.revenue / grandRev) * 100).toFixed(1)) : 0,
    }));
  }, [productSummaryRows]);

  const catSumSort = useSortable(categorySummaryRows, 'revenue', 'desc');

  // 3. Order-level Sales Profit Analysis
  const profitAnalysisSummary = useMemo(() => {
    const rev = validDateSales.reduce(
      (s, d) => s + d.totalAmount * (d.docType === 'return' ? -1 : 1),
      0
    );
    const cost = validDateSales.reduce(
      (s, d) => s + d.totalCost * (d.docType === 'return' ? -1 : 1),
      0
    );
    const profit = validDateSales.reduce(
      (s, d) => s + d.profit * (d.docType === 'return' ? -1 : 1),
      0
    );
    const margin = rev > 0 ? (profit / rev) * 100 : 0;
    return { rev, cost, profit, margin };
  }, [validDateSales]);

  const profitOrderRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return validDateSales
      .filter(
        (d) =>
          !q ||
          d.docNo.toLowerCase().includes(q) ||
          d.customerName.toLowerCase().includes(q)
      )
      .map((d) => {
        const sign = d.docType === 'return' ? -1 : 1;
        return {
          id: d.id,
          docNo: d.docNo,
          date: d.date,
          customerName: d.customerName,
          totalAmount: Number((d.totalAmount * sign).toFixed(2)),
          totalCost: Number((d.totalCost * sign).toFixed(2)),
          profit: Number((d.profit * sign).toFixed(2)),
          margin: d.totalAmount > 0 ? Number(((d.profit / d.totalAmount) * 100).toFixed(1)) : 0,
        };
      });
  }, [validDateSales, keyword]);

  const profitOrderSort = useSortable(profitOrderRows, 'profit', 'desc');

  // Unified Export Handler
  const handleExportTab = () => {
    if (tab === 'trends') {
      if (trendSub === 'daily') {
        exportRowsToXlsx(
          '每日销售汇总报表',
          '每日销售汇总报表',
          dailySort.sorted.map((r) => ({
            日期: r.period,
            单数: r.docCount,
            总件数: r.cases,
            销售额: r.revenue,
            商品成本: r.cost,
            毛利额: r.profit,
            '毛利率(%)': r.margin,
          }))
        );
      } else if (trendSub === 'monthly') {
        exportRowsToXlsx(
          '每月销售汇总报表',
          '每月销售汇总报表',
          monthlySort.sorted.map((r) => ({
            月份: r.period,
            单数: r.docCount,
            总件数: r.cases,
            销售额: r.revenue,
            商品成本: r.cost,
            毛利额: r.profit,
            '毛利率(%)': r.margin,
          }))
        );
      } else {
        exportRowsToXlsx(
          `${selectedYear}年销量每月统计`,
          `年销量每月统计_${selectedYear}`,
          annualRows.map((r) => ({
            月份: r.monthLabel,
            单数: r.docCount,
            总件数: r.cases,
            总散数: r.loose,
            销售额: r.revenue,
            毛利额: r.profit,
          }))
        );
      }
    } else if (tab === 'products_cat') {
      if (prodCatSub === 'product_summary') {
        exportRowsToXlsx(
          '商品销售汇总',
          '商品销售汇总',
          prodSumSort.sorted.map((r) => ({
            商品编号: r.productCode,
            商品名称: r.name,
            分类: r.category,
            销售件数: r.cases,
            销售散数: r.loose,
            销售额: r.revenue,
            成本: r.cost,
            毛利额: r.profit,
            '毛利率(%)': r.margin,
          }))
        );
      } else {
        exportRowsToXlsx(
          '销售分类汇总表',
          '销售分类汇总表',
          catSumSort.sorted.map((r) => ({
            商品分类: r.category,
            动销SKU数: r.skuCount,
            销售件数: r.cases,
            销售额: r.revenue,
            毛利额: r.profit,
            '毛利率(%)': r.margin,
            '销售额占比(%)': r.sharePct,
          }))
        );
      }
    } else if (tab === 'profit_rank') {
      if (profitSub === 'profit_analysis') {
        exportRowsToXlsx(
          '销售利润统计分析表',
          '销售利润统计分析表',
          profitOrderSort.sorted.map((r) => ({
            单号: r.docNo,
            日期: r.date,
            客户: r.customerName,
            销售额: r.totalAmount,
            商品成本: r.totalCost,
            毛利额: r.profit,
            '毛利率(%)': r.margin,
          }))
        );
      } else {
        exportRowsToXlsx(
          '单品毛利贡献排行榜',
          '单品毛利贡献排行榜',
          profitRankSort.sorted.map((r, idx) => ({
            排名: idx + 1,
            商品编号: r.productCode,
            商品名称: r.name,
            分类: r.category,
            销售额: r.revenue,
            成本: r.cost,
            毛利额: r.profit,
            '毛利率(%)': r.margin,
            '毛利贡献占比(%)': r.profitSharePct,
          }))
        );
      }
    }
    showToast('报表已导出为 Excel (.xlsx)');
  };

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-hidden p-5">
      {/* Header + Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#1C1C1E]">
            数据中心 · 经营与销售报表
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
            趋势汇总、品类分析（自动提取商品标签首段）及单品毛利贡献排行
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-[12px] bg-[#E5E5EA]/85 p-1">
            {[
              { id: 'overview' as const, label: '经营总览' },
              { id: 'trends' as const, label: '日/月/年趋势' },
              { id: 'products_cat' as const, label: '商品与分类汇总' },
              { id: 'profit_rank' as const, label: '利润与毛利排行' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                  tab === item.id
                    ? 'bg-white text-[#1C1C1E] shadow-2xs'
                    : 'text-[#8E8E93] hover:text-[#1C1C1E]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <button
              type="button"
              onClick={() => {
                exportProductsToXlsx(products);
                showToast('已按原 22 列格式导出商品库存 Excel (.xlsx)');
              }}
              className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-white px-3.5 text-[12.5px] font-semibold text-[#34C759] border border-black/[0.06] shadow-2xs"
            >
              <Download className="h-4 w-4" />
              导出 22 列库存 (.xlsx)
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Overview */}
      {tab === 'overview' && (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <div className="ios-card p-5">
              <div className="flex items-center justify-between text-[12.5px] text-[#8E8E93]">
                <span>批发/零售总销售额</span>
                <Wallet className="h-4 w-4 text-[#007AFF]" />
              </div>
              <div className="mt-2 tabular-nums text-[26px] font-bold">
                ¥{kpi.salesTotal.toFixed(2)}
              </div>
              <div className="mt-1 text-[12px] text-[#34C759] tabular-nums">
                预估毛利 ¥{kpi.salesProfit.toFixed(2)} ({kpi.margin.toFixed(1)}%)
              </div>
            </div>

            <div className="ios-card p-5">
              <div className="flex items-center justify-between text-[12.5px] text-[#8E8E93]">
                <span>采购进货总额</span>
                <Truck className="h-4 w-4 text-[#5856D6]" />
              </div>
              <div className="mt-2 tabular-nums text-[26px] font-bold">
                ¥{kpi.purchaseTotal.toFixed(2)}
              </div>
              <div className="mt-1 text-[12px] text-[#8E8E93]">
                共 {purchaseDocs.length} 笔进货/订货单
              </div>
            </div>

            <div className="ios-card p-5">
              <div className="flex items-center justify-between text-[12.5px] text-[#8E8E93]">
                <span>当前在库总货值</span>
                <Package className="h-4 w-4 text-[#34C759]" />
              </div>
              <div className="mt-2 tabular-nums text-[26px] font-bold">
                ¥{kpi.inventoryValue.toFixed(2)}
              </div>
              <div className="mt-1 text-[12px] text-[#8E8E93]">
                按成本价核算 · {products.length} 个 SKU
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className="ios-card ios-press p-5 text-left"
            >
              <div className="flex items-center justify-between text-[12.5px] text-[#8E8E93]">
                <span>低库存预警商品</span>
                <AlertTriangle className="h-4 w-4 text-[#FF9500]" />
              </div>
              <div className="mt-2 tabular-nums text-[26px] font-bold text-[#FF9500]">
                {lowStockCount}{' '}
                <span className="text-[14px] font-medium text-[#8E8E93]">款</span>
              </div>
              <div className="mt-1 text-[12px] font-medium text-[#007AFF]">
                前往商品库存查看 →
              </div>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="ios-card p-5 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-[15.5px] font-semibold">供应商采购与往来规模排行</h2>
                  <p className="text-[12px] text-[#8E8E93]">按累计往来与采购金额对比</p>
                </div>
                <TrendingUp className="h-4 w-4 text-[#007AFF]" />
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={supplierChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(60,60,67,0.08)" />
                    <XAxis dataKey="name" tick={{ fill: '#636366', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#8E8E93', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v) => [`¥${Number(v ?? 0).toFixed(2)}`, '往来/采购额']} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                    <Bar dataKey="amount" fill="#007AFF" radius={[8, 8, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="ios-card p-5 lg:col-span-5">
              <h2 className="text-[15.5px] font-semibold">畅销百货商品 TOP 6</h2>
              <p className="mb-3 text-[12px] text-[#8E8E93]">按批发/出库销售额排序</p>
              <div className="divide-y divide-black/[0.05]">
                {topWholesaleItems.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between py-2.5 text-[13px]">
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <span
                        className={`tabular-nums flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold ${
                          idx === 0
                            ? 'bg-[#FF9500]/15 text-[#C97000]'
                            : idx === 1
                            ? 'bg-[#007AFF]/12 text-[#007AFF]'
                            : 'bg-[#F2F2F7] text-[#8E8E93]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="truncate font-medium">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-4 shrink-0 tabular-nums">
                      <span className="text-[12px] text-[#8E8E93]">{item.cases} 件</span>
                      <span className="font-bold text-[#1C1C1E]">¥{item.amount.toFixed(2)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Daily / Monthly / Annual Trends */}
      {tab === 'trends' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'daily', label: '每日销售汇总报表' },
                { id: 'monthly', label: '每月销售汇总报表' },
                { id: 'annual', label: '年销量每月统计表' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTrendSub(t.id)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                  trendSub === t.id
                    ? 'bg-[#1C1C1E] text-white shadow-2xs'
                    : 'bg-white text-[#636366] border border-black/[0.06]'
                }`}
              >
                {t.label}
              </button>
            ))}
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
            extraControls={
              trendSub === 'annual' ? (
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="h-8 rounded-[9px] border border-black/10 bg-white px-2.5 text-[12px] font-medium"
                >
                  <option value="2026">2026 年</option>
                  <option value="2025">2025 年</option>
                </select>
              ) : undefined
            }
            onExport={handleExportTab}
          />

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="ios-card p-4 lg:col-span-5 flex flex-col">
              <div className="mb-2 text-[14px] font-semibold">
                {trendSub === 'daily'
                  ? '每日营收与毛利趋势'
                  : trendSub === 'monthly'
                  ? '各月营收对比'
                  : `${selectedYear} 年 12 个月销量营收分布`}
              </div>
              <div className="flex-1 min-h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  {trendSub === 'daily' ? (
                    <AreaChart data={[...dailyRows].sort((a, b) => a.period.localeCompare(b.period))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(60,60,67,0.08)" />
                      <XAxis dataKey="period" tick={{ fill: '#8E8E93', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#8E8E93', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                      <Area type="monotone" dataKey="revenue" name="销售额(¥)" stroke="#007AFF" fill="#007AFF" fillOpacity={0.18} />
                      <Area type="monotone" dataKey="profit" name="毛利(¥)" stroke="#34C759" fill="#34C759" fillOpacity={0.18} />
                    </AreaChart>
                  ) : (
                    <BarChart
                      data={
                        trendSub === 'monthly'
                          ? [...monthlyRows]
                              .sort((a, b) => a.period.localeCompare(b.period))
                              .map((r) => ({ label: r.period, revenue: r.revenue, profit: r.profit }))
                          : annualRows.map((r) => ({
                              label: r.monthLabel,
                              revenue: r.revenue,
                              profit: r.profit,
                            }))
                      }
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(60,60,67,0.08)" />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#8E8E93', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis tick={{ fill: '#8E8E93', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                      <Bar dataKey="revenue" name="销售额(¥)" fill="#007AFF" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="profit" name="毛利(¥)" fill="#34C759" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            <div className="ios-card min-h-0 overflow-auto lg:col-span-7">
              {trendSub !== 'annual' ? (
                <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                    <tr>
                      <SortTh
                        label={trendSub === 'daily' ? '日期' : '月份'}
                        active={(trendSub === 'daily' ? dailySort : monthlySort).sortKey === 'period'}
                        dir={(trendSub === 'daily' ? dailySort : monthlySort).sortDir}
                        onClick={() => (trendSub === 'daily' ? dailySort : monthlySort).toggleSort('period')}
                      />
                      <SortTh
                        label="单数"
                        align="right"
                        active={(trendSub === 'daily' ? dailySort : monthlySort).sortKey === 'docCount'}
                        dir={(trendSub === 'daily' ? dailySort : monthlySort).sortDir}
                        onClick={() => (trendSub === 'daily' ? dailySort : monthlySort).toggleSort('docCount')}
                      />
                      <SortTh
                        label="总件数"
                        align="right"
                        active={(trendSub === 'daily' ? dailySort : monthlySort).sortKey === 'cases'}
                        dir={(trendSub === 'daily' ? dailySort : monthlySort).sortDir}
                        onClick={() => (trendSub === 'daily' ? dailySort : monthlySort).toggleSort('cases')}
                      />
                      <SortTh
                        label="销售额"
                        align="right"
                        active={(trendSub === 'daily' ? dailySort : monthlySort).sortKey === 'revenue'}
                        dir={(trendSub === 'daily' ? dailySort : monthlySort).sortDir}
                        onClick={() => (trendSub === 'daily' ? dailySort : monthlySort).toggleSort('revenue')}
                      />
                      <SortTh
                        label="毛利额"
                        align="right"
                        active={(trendSub === 'daily' ? dailySort : monthlySort).sortKey === 'profit'}
                        dir={(trendSub === 'daily' ? dailySort : monthlySort).sortDir}
                        onClick={() => (trendSub === 'daily' ? dailySort : monthlySort).toggleSort('profit')}
                      />
                      <SortTh
                        label="毛利率"
                        align="right"
                        active={(trendSub === 'daily' ? dailySort : monthlySort).sortKey === 'margin'}
                        dir={(trendSub === 'daily' ? dailySort : monthlySort).sortDir}
                        onClick={() => (trendSub === 'daily' ? dailySort : monthlySort).toggleSort('margin')}
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {(trendSub === 'daily' ? dailySort.sorted : monthlySort.sorted).map((r) => (
                      <tr key={r.period} className="hover:bg-[#F9F9FB]">
                        <td className="px-4 py-2.5 tabular-nums font-semibold">{r.period}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{r.docCount} 笔</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{r.cases}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-bold">¥{r.revenue.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#34C759]">¥{r.profit.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{r.margin.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">月份</th>
                      <th className="px-4 py-2.5 text-right font-medium">单数</th>
                      <th className="px-4 py-2.5 text-right font-medium">总件数</th>
                      <th className="px-4 py-2.5 text-right font-medium">总散数</th>
                      <th className="px-4 py-2.5 text-right font-medium">销售额</th>
                      <th className="px-4 py-2.5 text-right font-medium">毛利额</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {annualRows.map((r) => (
                      <tr key={r.monthNum} className="hover:bg-[#F9F9FB]">
                        <td className="px-4 py-2 font-semibold">{r.monthLabel}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-[#8E8E93]">{r.docCount}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{r.cases}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-[#8E8E93]">{r.loose}</td>
                        <td className="px-4 py-2 text-right tabular-nums font-bold">¥{r.revenue.toFixed(2)}</td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold text-[#34C759]">¥{r.profit.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Product Summary & Category Summary */}
      {tab === 'products_cat' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'product_summary', label: '商品销售汇总' },
                { id: 'category_summary', label: '商品/销售分类汇总表' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setProdCatSub(t.id)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                  prodCatSub === t.id
                    ? 'bg-[#1C1C1E] text-white shadow-2xs'
                    : 'bg-white text-[#636366] border border-black/[0.06]'
                }`}
              >
                {t.label}
              </button>
            ))}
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
            keywordPlaceholder="搜商品名称 / 编号 / 标签分类..."
            onExport={handleExportTab}
          />

          {prodCatSub === 'product_summary' ? (
            <div className="ios-card min-h-0 flex-1 overflow-auto">
              <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                  <tr>
                    <SortTh label="商品编号" active={prodSumSort.sortKey === 'productCode'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('productCode')} />
                    <SortTh label="商品名称" active={prodSumSort.sortKey === 'name'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('name')} />
                    <SortTh label="分类(标签)" active={prodSumSort.sortKey === 'category'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('category')} />
                    <SortTh label="销售件数" align="right" active={prodSumSort.sortKey === 'cases'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('cases')} />
                    <SortTh label="销售散数" align="right" active={prodSumSort.sortKey === 'loose'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('loose')} />
                    <SortTh label="销售额" align="right" active={prodSumSort.sortKey === 'revenue'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('revenue')} />
                    <SortTh label="总成本" align="right" active={prodSumSort.sortKey === 'cost'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('cost')} />
                    <SortTh label="毛利额" align="right" active={prodSumSort.sortKey === 'profit'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('profit')} />
                    <SortTh label="毛利率" align="right" active={prodSumSort.sortKey === 'margin'} dir={prodSumSort.sortDir} onClick={() => prodSumSort.toggleSort('margin')} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {prodSumSort.sorted.map((r) => (
                    <tr key={r.productId} className="hover:bg-[#F9F9FB]">
                      <td className="px-4 py-2.5 tabular-nums text-[#007AFF]">{r.productCode}</td>
                      <td className="px-4 py-2.5 font-semibold">{r.name}</td>
                      <td className="px-4 py-2.5 text-[#636366]">{r.category}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.cases}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">{r.loose}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold">¥{r.revenue.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">¥{r.cost.toFixed(2)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums font-semibold ${r.profit >= 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'}`}>
                        ¥{r.profit.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.margin.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="ios-card p-5 lg:col-span-4 flex flex-col">
                <div className="text-[14.5px] font-semibold">各标签分类销售额占比</div>
                <div className="text-[11.5px] text-[#8E8E93] mb-2">自动提取商品「标签」首段归类</div>
                <div className="flex-1 min-h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categorySummaryRows}
                        dataKey="revenue"
                        nameKey="category"
                        innerRadius={52}
                        outerRadius={80}
                        paddingAngle={3}
                      >
                        {categorySummaryRows.map((entry, idx) => (
                          <Cell key={entry.category} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => [`¥${Number(v ?? 0).toFixed(2)}`, '销售额']} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="ios-card min-h-0 overflow-auto lg:col-span-8">
                <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                  <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                    <tr>
                      <SortTh label="商品分类" active={catSumSort.sortKey === 'category'} dir={catSumSort.sortDir} onClick={() => catSumSort.toggleSort('category')} />
                      <SortTh label="动销SKU" align="right" active={catSumSort.sortKey === 'skuCount'} dir={catSumSort.sortDir} onClick={() => catSumSort.toggleSort('skuCount')} />
                      <SortTh label="销售件数" align="right" active={catSumSort.sortKey === 'cases'} dir={catSumSort.sortDir} onClick={() => catSumSort.toggleSort('cases')} />
                      <SortTh label="销售额" align="right" active={catSumSort.sortKey === 'revenue'} dir={catSumSort.sortDir} onClick={() => catSumSort.toggleSort('revenue')} />
                      <SortTh label="毛利额" align="right" active={catSumSort.sortKey === 'profit'} dir={catSumSort.sortDir} onClick={() => catSumSort.toggleSort('profit')} />
                      <SortTh label="毛利率" align="right" active={catSumSort.sortKey === 'margin'} dir={catSumSort.sortDir} onClick={() => catSumSort.toggleSort('margin')} />
                      <SortTh label="占比" align="right" active={catSumSort.sortKey === 'sharePct'} dir={catSumSort.sortDir} onClick={() => catSumSort.toggleSort('sharePct')} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {catSumSort.sorted.map((r) => (
                      <tr key={r.category} className="hover:bg-[#F9F9FB]">
                        <td className="px-4 py-3 font-semibold">{r.category}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{r.skuCount} 款</td>
                        <td className="px-4 py-3 text-right tabular-nums">{r.cases}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-bold">¥{r.revenue.toFixed(2)}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#34C759]">¥{r.profit.toFixed(2)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{r.margin.toFixed(1)}%</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#007AFF]">{r.sharePct.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Sales Profit Analysis & Single-Product Profit Contribution Rank */}
      {tab === 'profit_rank' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'profit_analysis', label: '销售利润统计分析表' },
                { id: 'profit_rank', label: '单品毛利贡献排行榜' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setProfitSub(t.id)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                  profitSub === t.id
                    ? 'bg-[#1C1C1E] text-white shadow-2xs'
                    : 'bg-white text-[#636366] border border-black/[0.06]'
                }`}
              >
                {t.label}
              </button>
            ))}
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
            keywordPlaceholder="搜单号 / 客户 / 商品名称..."
            onExport={handleExportTab}
          />

          {profitSub === 'profit_analysis' && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="ios-card p-3.5">
                <div className="text-[11.5px] text-[#8E8E93]">期间总销售额</div>
                <div className="mt-1 tabular-nums text-[20px] font-bold">
                  ¥{profitAnalysisSummary.rev.toFixed(2)}
                </div>
              </div>
              <div className="ios-card p-3.5">
                <div className="text-[11.5px] text-[#8E8E93]">期间总成本</div>
                <div className="mt-1 tabular-nums text-[20px] font-bold text-[#636366]">
                  ¥{profitAnalysisSummary.cost.toFixed(2)}
                </div>
              </div>
              <div className="ios-card p-3.5">
                <div className="text-[11.5px] text-[#8E8E93]">期间总毛利额</div>
                <div className="mt-1 tabular-nums text-[20px] font-bold text-[#34C759]">
                  ¥{profitAnalysisSummary.profit.toFixed(2)}
                </div>
              </div>
              <div className="ios-card p-3.5">
                <div className="text-[11.5px] text-[#8E8E93]">综合毛利率</div>
                <div className="mt-1 tabular-nums text-[20px] font-bold text-[#007AFF]">
                  {profitAnalysisSummary.margin.toFixed(1)}%
                </div>
              </div>
            </div>
          )}

          <div className="ios-card min-h-0 flex-1 overflow-auto">
            {profitSub === 'profit_analysis' ? (
              <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                  <tr>
                    <SortTh label="单号" active={profitOrderSort.sortKey === 'docNo'} dir={profitOrderSort.sortDir} onClick={() => profitOrderSort.toggleSort('docNo')} />
                    <SortTh label="日期" active={profitOrderSort.sortKey === 'date'} dir={profitOrderSort.sortDir} onClick={() => profitOrderSort.toggleSort('date')} />
                    <SortTh label="客户" active={profitOrderSort.sortKey === 'customerName'} dir={profitOrderSort.sortDir} onClick={() => profitOrderSort.toggleSort('customerName')} />
                    <SortTh label="销售额" align="right" active={profitOrderSort.sortKey === 'totalAmount'} dir={profitOrderSort.sortDir} onClick={() => profitOrderSort.toggleSort('totalAmount')} />
                    <SortTh label="商品成本" align="right" active={profitOrderSort.sortKey === 'totalCost'} dir={profitOrderSort.sortDir} onClick={() => profitOrderSort.toggleSort('totalCost')} />
                    <SortTh label="毛利额" align="right" active={profitOrderSort.sortKey === 'profit'} dir={profitOrderSort.sortDir} onClick={() => profitOrderSort.toggleSort('profit')} />
                    <SortTh label="毛利率" align="right" active={profitOrderSort.sortKey === 'margin'} dir={profitOrderSort.sortDir} onClick={() => profitOrderSort.toggleSort('margin')} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {profitOrderSort.sorted.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F9F9FB]">
                      <td className="px-4 py-2.5 tabular-nums font-semibold text-[#007AFF]">{r.docNo}</td>
                      <td className="px-4 py-2.5 tabular-nums text-[#8E8E93]">{r.date}</td>
                      <td className="px-4 py-2.5 font-medium">{r.customerName}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold">¥{r.totalAmount.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">¥{r.totalCost.toFixed(2)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums font-bold ${r.profit >= 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'}`}>
                        ¥{r.profit.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.margin.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-[12.5px] whitespace-nowrap">
                <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">排名</th>
                    <SortTh label="商品名称" active={profitRankSort.sortKey === 'name'} dir={profitRankSort.sortDir} onClick={() => profitRankSort.toggleSort('name')} />
                    <SortTh label="分类(标签)" active={profitRankSort.sortKey === 'category'} dir={profitRankSort.sortDir} onClick={() => profitRankSort.toggleSort('category')} />
                    <SortTh label="销售额" align="right" active={profitRankSort.sortKey === 'revenue'} dir={profitRankSort.sortDir} onClick={() => profitRankSort.toggleSort('revenue')} />
                    <SortTh label="总成本" align="right" active={profitRankSort.sortKey === 'cost'} dir={profitRankSort.sortDir} onClick={() => profitRankSort.toggleSort('cost')} />
                    <SortTh label="毛利额" align="right" active={profitRankSort.sortKey === 'profit'} dir={profitRankSort.sortDir} onClick={() => profitRankSort.toggleSort('profit')} />
                    <SortTh label="毛利率" align="right" active={profitRankSort.sortKey === 'margin'} dir={profitRankSort.sortDir} onClick={() => profitRankSort.toggleSort('margin')} />
                    <SortTh label="毛利贡献占比" align="right" active={profitRankSort.sortKey === 'profitSharePct'} dir={profitRankSort.sortDir} onClick={() => profitRankSort.toggleSort('profitSharePct')} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {profitRankSort.sorted.map((r, idx) => (
                    <tr key={r.productId} className="hover:bg-[#F9F9FB]">
                      <td className="px-4 py-2.5">
                        <span
                          className={`tabular-nums inline-flex h-6 w-6 items-center justify-center rounded-full text-[11.5px] font-bold ${
                            idx === 0
                              ? 'bg-[#FF9500]/15 text-[#C97000]'
                              : idx === 1
                              ? 'bg-[#007AFF]/12 text-[#007AFF]'
                              : 'bg-[#F2F2F7] text-[#8E8E93]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-semibold">{r.name}</td>
                      <td className="px-4 py-2.5 text-[#636366]">{r.category}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">¥{r.revenue.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#8E8E93]">¥{r.cost.toFixed(2)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums font-bold ${r.profit >= 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'}`}>
                        ¥{r.profit.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.margin.toFixed(1)}%</td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <div className="h-2 w-20 overflow-hidden rounded-full bg-[#F2F2F7]">
                            <div
                              className="h-full rounded-full bg-[#34C759]"
                              style={{ width: `${Math.min(100, Math.max(0, r.profitSharePct))}%` }}
                            />
                          </div>
                          <span className="tabular-nums font-semibold text-[#1C1C1E] w-11 text-right">
                            {r.profitSharePct.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
