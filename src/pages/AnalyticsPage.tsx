import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Download,
  Package,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../store/AppContext';
import { exportProductsToXlsx } from '../utils/xlsxHelper';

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

  const kpi = useMemo(() => {
    const validSales = salesDocs.filter((d) => d.status !== 'voided');
    const validPurchases = purchaseDocs.filter((d) => d.status !== 'voided');
    const salesTotal = validSales.reduce((s, d) => s + d.totalAmount, 0);
    const salesProfit = validSales.reduce((s, d) => s + d.profit, 0);
    const purchaseTotal = validPurchases.reduce((s, d) => s + d.totalAmount, 0);
    const inventoryValue = products.reduce((s, p) => s + p.stock * p.costPrice, 0);
    const margin = salesTotal > 0 ? (salesProfit / salesTotal) * 100 : 0;
    return { salesTotal, salesProfit, purchaseTotal, inventoryValue, margin };
  }, [products, purchaseDocs, salesDocs]);

  // Supplier Purchase Ranking
  const supplierChartData = useMemo(() => {
    const map = new Map<string, number>();
    suppliers.forEach((s) => map.set(s.name, s.payableBalance));
    purchaseDocs
      .filter((d) => d.status !== 'voided')
      .forEach((d) => {
        map.set(d.supplierName, (map.get(d.supplierName) ?? 0) + d.totalAmount);
      });
    return Array.from(map.entries())
      .map(([name, amount]) => ({ name, amount: Number(amount.toFixed(2)) }))
      .sort((a, b) => b.amount - a.amount);
  }, [suppliers, purchaseDocs]);

  // Top Selling Wholesale Items
  const topWholesaleItems = useMemo(() => {
    const map = new Map<string, { name: string; cases: number; amount: number }>();
    salesDocs
      .filter((d) => d.status !== 'voided')
      .forEach((d) => {
        d.items.forEach((i) => {
          const cur = map.get(i.productId) ?? { name: i.name, cases: 0, amount: 0 };
          cur.cases += i.caseQty;
          cur.amount += i.amount;
          map.set(i.productId, cur);
        });
      });
    return Array.from(map.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);
  }, [salesDocs]);

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#1C1C1E]">
            数据中心 · 批发进销存报表
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
            汇总采购进货额、批发销售额、毛利与在库货值
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            exportProductsToXlsx(products);
            showToast('已按原 22 列格式导出商品库存 Excel (.xlsx)');
          }}
          className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-white px-4 text-[12.5px] font-semibold text-[#34C759] border border-black/[0.06] shadow-2xs"
        >
          <Download className="h-4 w-4" />
          导出 22 列库存报表 (.xlsx)
        </button>
      </div>

      {/* 4 KPI Cards */}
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
            {lowStockCount} <span className="text-[14px] font-medium text-[#8E8E93]">款</span>
          </div>
          <div className="mt-1 text-[12px] font-medium text-[#007AFF]">
            前往商品库存查看 →
          </div>
        </button>
      </div>

      {/* Charts & Ranking Row */}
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
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#636366', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#8E8E93', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v) => [`¥${Number(v ?? 0).toFixed(2)}`, '往来/采购额']}
                  contentStyle={{ borderRadius: 12, fontSize: 12 }}
                />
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
              <div
                key={item.name}
                className="flex items-center justify-between py-2.5 text-[13px]"
              >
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
                  <span className="font-bold text-[#1C1C1E]">
                    ¥{item.amount.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
