import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Building2,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
} from 'lucide-react';
import { WAREHOUSES } from '../data/seedData';
import { getWarehouseStocks, useApp } from '../store/AppContext';
import type { PaymentMethod, SalesDocument, WholesaleProduct } from '../types';
import { productToBillLine } from '../components/DualGridBilling';
import { getTodayStr } from '../utils/dateHelper';
import {
  getReceiptSettings,
  printRetailReceipt,
  type RetailReceiptData,
} from '../components/RetailReceiptModal';
import { playErrorTone, playScanBeep, playSuccessChime } from '../utils/sound';

interface RetailCartLine {
  product: WholesaleProduct;
  qty: number;
  /** Actual bargained unit price for THIS order only; never mutates product master */
  actualPrice: number;
}

export const RetailPage: React.FC = () => {
  const {
    products,
    salesDocs,
    soundEnabled,
    saveSalesDoc,
    updateSalesStatus,
    jumpToMasterSupplier,
    showToast,
  } = useApp();

  const [barcodeInput, setBarcodeInput] = useState('');
  const [retailWarehouse, setRetailWarehouse] = useState<string>(WAREHOUSES[0]);
  const [inspectedProductId, setInspectedProductId] = useState<string | null>(
    (products[3] ?? products[0])?.id ?? null
  );
  const inspectedProduct = useMemo(
    () => products.find((p) => p.id === inspectedProductId) ?? null,
    [products, inspectedProductId]
  );
  const [bargainPriceInput, setBargainPriceInput] = useState<string>(
    () => (products[3] ?? products[0])?.wholesaleLoosePrice.toFixed(1) ?? ''
  );
  const [cart, setCart] = useState<RetailCartLine[]>([]);
  const [lastReceipt, setLastReceipt] = useState<RetailReceiptData | null>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        barcodeRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filteredProducts = useMemo(() => {
    const q = barcodeInput.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.barcode.toLowerCase().includes(q) ||
        p.bigBarcode.toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.storeCode.toLowerCase().includes(q)
    );
  }, [products, barcodeInput]);

  const selectForInspect = (p: WholesaleProduct) => {
    playScanBeep(soundEnabled);
    setInspectedProductId(p.id);
    setBargainPriceInput(p.wholesaleLoosePrice.toFixed(1));
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && barcodeInput.trim()) {
      const q = barcodeInput.trim();
      const exact = products.find(
        (p) => p.barcode === q || p.bigBarcode === q || p.productCode === q
      );
      const target = exact ?? (filteredProducts.length === 1 ? filteredProducts[0] : null);
      if (target) {
        selectForInspect(target);
        setBarcodeInput('');
      } else {
        playErrorTone(soundEnabled);
        showToast('未找到匹配条码，请从下方列表点选商品', 'warning');
      }
    }
  };

  const handleAddInspectedToCart = () => {
    if (!inspectedProduct) return;
    const whStock = getWarehouseStocks(inspectedProduct)[retailWarehouse] ?? 0;
    const inCartQty = cart.find((c) => c.product.id === inspectedProduct.id)?.qty ?? 0;
    if (whStock <= inCartQty) {
      showToast(`${retailWarehouse}库存余 ${whStock}，已允许负库存出库`, 'warning');
    }
    const parsedPrice = Math.max(0, Number(bargainPriceInput) || 0);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === inspectedProduct.id);
      if (idx >= 0) {
        return prev.map((c, i) =>
          i === idx ? { ...c, qty: c.qty + 1, actualPrice: parsedPrice } : c
        );
      }
      return [...prev, { product: inspectedProduct, qty: 1, actualPrice: parsedPrice }];
    });
    showToast(
      `已加入零售单：${inspectedProduct.name}（实售 ¥${parsedPrice.toFixed(1)}）`
    );
  };

  const updateCartLine = (
    productId: string,
    patch: { qty?: number; actualPrice?: number }
  ) => {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.product.id !== productId) return line;
          const nextQty = patch.qty !== undefined ? patch.qty : line.qty;
          if (nextQty <= 0) return null;
          if (patch.qty !== undefined && nextQty > line.qty) {
            const whStock = getWarehouseStocks(line.product)[retailWarehouse] ?? 0;
            if (nextQty > whStock) {
              showToast(`${retailWarehouse}库存余 ${whStock}，已允许负库存出库`, 'warning');
            }
          }
          return {
            ...line,
            qty: nextQty,
            actualPrice:
              patch.actualPrice !== undefined ? patch.actualPrice : line.actualPrice,
          };
        })
        .filter((x): x is RetailCartLine => x !== null)
    );
  };

  const cartSummary = useMemo(() => {
    const standardTotal = cart.reduce(
      (s, l) => s + l.product.wholesaleLoosePrice * l.qty,
      0
    );
    const actualTotal = cart.reduce((s, l) => s + l.actualPrice * l.qty, 0);
    const totalCost = cart.reduce((s, l) => s + l.product.costPrice * l.qty, 0);
    return {
      standardTotal: Number(standardTotal.toFixed(1)),
      actualTotal: Number(actualTotal.toFixed(1)),
      bargainDiscount: Number(Math.max(0, standardTotal - actualTotal).toFixed(1)),
      profit: Number((actualTotal - totalCost).toFixed(1)),
      count: cart.reduce((s, l) => s + l.qty, 0),
    };
  }, [cart]);

  const handleCheckout = (method: PaymentMethod) => {
    if (cart.length === 0) return;
    const today = getTodayStr();
    const seq = String(salesDocs.length + 1).padStart(3, '0');

    const lines = cart.map((line) => {
      const base = productToBillLine(line.product, 'wholesale');
      const discountPct =
        line.product.wholesaleLoosePrice > 0
          ? Number(((line.actualPrice / line.product.wholesaleLoosePrice) * 100).toFixed(1))
          : 100;
      return {
        ...base,
        caseQty: 0,
        looseQty: line.qty,
        loosePrice: line.actualPrice,
        discount: discountPct,
        amount: Number((line.actualPrice * line.qty).toFixed(1)),
        discountAmount: Number(
          Math.max(0, (line.product.wholesaleLoosePrice - line.actualPrice) * line.qty).toFixed(
            2
          )
        ),
      };
    });

    const totalCost = Number(
      cart.reduce((s, l) => s + l.product.costPrice * l.qty, 0).toFixed(1)
    );

    const doc: SalesDocument = {
      id: `sd-ls-${Date.now()}`,
      docType: 'outbound',
      docNo: `LS${today.replace(/-/g, '')}${seq}`,
      date: today,
      deliveryDate: today,
      customerId: 'retail-walkin',
      customerName: '门店零售散客',
      customerDebt: 0,
      warehouse: retailWarehouse,
      handler: '零售收银员',
      remark:
        cartSummary.bargainDiscount > 0
          ? `门店议价成交（让利 ¥${cartSummary.bargainDiscount.toFixed(1)}）`
          : '门店标准零售',
      maker: '零售收银员',
      auditor: '系统自动',
      status: 'draft',
      items: lines,
      totalCases: 0,
      totalLooseQty: cartSummary.count,
      totalAmount: cartSummary.actualTotal,
      totalCost,
      profit: Number((cartSummary.actualTotal - totalCost).toFixed(1)),
      receivedAmount: cartSummary.actualTotal,
      paymentMethod: method,
    };

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const printedAt = `${today} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(
      now.getSeconds()
    )}`;
    const paymentLabel =
      method === 'wechat' ? '微信收款' : method === 'alipay' ? '支付宝' : '现金收款';

    const receipt: RetailReceiptData = {
      docNo: doc.docNo,
      date: today,
      printedAt,
      paymentLabel,
      remark: '',
      items: cart.map((line) => ({
        name: line.product.name,
        barcode: line.product.barcode,
        productCode: line.product.productCode,
        qty: line.qty,
        unit: '个',
        standardPrice: line.product.wholesaleLoosePrice,
        actualPrice: line.actualPrice,
        amount: Number((line.actualPrice * line.qty).toFixed(1)),
      })),
      standardTotal: Number(cartSummary.standardTotal.toFixed(1)),
      actualTotal: Number(cartSummary.actualTotal.toFixed(1)),
    };

    saveSalesDoc(doc);
    updateSalesStatus(doc.id, 'completed');
    playSuccessChime(soundEnabled);
    setLastReceipt(receipt);
    const { paperWidth, qrDataUrl } = getReceiptSettings();
    printRetailReceipt(receipt, paperWidth, qrDataUrl);
    setCart([]);
    showToast(`零售成交 ¥${cartSummary.actualTotal.toFixed(1)}，已自动打印小票`);
  };

  const inspectedLatestPurchaseCost = inspectedProduct
    ? inspectedProduct.latestLooseCost || inspectedProduct.costPrice
    : 0;
  const inspectedBargainNum = Number(bargainPriceInput) || 0;
  const isBelowCost =
    inspectedProduct !== null && inspectedBargainNum < inspectedLatestPurchaseCost;

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-hidden p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#1C1C1E]">
            零售查价收银
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
            扫码/输条码查询标准推荐零售价；支持按客人讲价调整本单实售价并成交（不修改商品档案标准价）
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-[11px] border border-black/[0.08] bg-white px-2.5 py-1 text-[12px]">
            <span className="text-[#8E8E93]">出库仓</span>
            <select
              value={retailWarehouse}
              onChange={(e) => setRetailWarehouse(e.target.value)}
              className="bg-transparent font-semibold text-[#1C1C1E] outline-none"
            >
              {WAREHOUSES.map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={!lastReceipt}
            onClick={() => {
              if (!lastReceipt) return;
              const { paperWidth, qrDataUrl } = getReceiptSettings();
              printRetailReceipt(lastReceipt, paperWidth, qrDataUrl);
            }}
            className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-white px-3.5 text-[12.5px] font-semibold text-[#1C1C1E] border border-black/[0.08] shadow-2xs disabled:opacity-40"
          >
            <Printer className="h-4 w-4 text-[#007AFF]" />
            {lastReceipt ? `补打小票 (${lastReceipt.docNo})` : '补打上一单小票'}
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Barcode Search + Inspected Price Card + Product Quick Grid */}
        <div className="flex min-h-0 flex-col gap-3.5 lg:col-span-7">
          {/* Barcode Scanner Bar */}
          <div className="relative">
            <Barcode className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#007AFF]" />
            <input
              ref={barcodeRef}
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              onKeyDown={handleBarcodeEnter}
              placeholder="扫描条码 / 输入商品编号 / 商品名 (快捷键 F2，回车直接查价)..."
              className="h-11 w-full rounded-[14px] bg-white pr-4 pl-10 text-[14px] border border-black/[0.08] shadow-2xs outline-none focus:border-[#007AFF] focus:ring-3 focus:ring-[#007AFF]/12"
            />
          </div>

          {/* Inspected Product Price Card */}
          {inspectedProduct && (
            <div className="ios-card p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] bg-[#F2F2F7] overflow-hidden">
                    {inspectedProduct.imageUrl ? (
                      <img
                        src={inspectedProduct.imageUrl}
                        alt={inspectedProduct.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-6 w-6 text-[#8E8E93]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[16px] font-bold text-[#1C1C1E] truncate">
                      {inspectedProduct.name}
                    </div>
                    <div className="mt-0.5 text-[12px] text-[#8E8E93] tabular-nums">
                      条码：{inspectedProduct.barcode || '无'} · 编号：{inspectedProduct.productCode} · 规格 {inspectedProduct.packSpec}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {inspectedProduct.mainSupplier && (
                    <button
                      type="button"
                      onClick={() => jumpToMasterSupplier(inspectedProduct.mainSupplier)}
                      className="ios-press inline-flex items-center gap-1 rounded-full bg-[#007AFF]/10 px-3 py-1 text-[12px] font-semibold text-[#007AFF] hover:bg-[#007AFF]/18"
                      title="点击前往基本资料查看该供应商详情"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      {inspectedProduct.mainSupplier}
                    </button>
                  )}
                  <span className="rounded-full bg-[#F2F2F7] px-3 py-1 text-[12px] font-semibold tabular-nums text-[#3A3A3C]">
                    库存余 {inspectedProduct.stock}
                  </span>
                </div>
              </div>

              {/* Price Tiers + Bargain Input */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-[12px] bg-[#F2F2F7] p-3">
                  <div className="text-[11px] text-[#8E8E93]">标准推荐散价</div>
                  <div className="mt-1 tabular-nums text-[19px] font-bold text-[#007AFF]">
                    ¥{inspectedProduct.wholesaleLoosePrice.toFixed(1)}
                  </div>
                </div>

                <div className="rounded-[12px] bg-[#F2F2F7] p-3">
                  <div className="text-[11px] text-[#8E8E93]">价格1</div>
                  <div className="mt-1 tabular-nums text-[19px] font-bold text-[#FF9500]">
                    ¥{inspectedLatestPurchaseCost.toFixed(1)}
                  </div>
                </div>

                <div className="rounded-[12px] border border-[#007AFF]/40 bg-[#007AFF]/[0.05] p-2.5">
                  <label className="block text-[11px] font-semibold text-[#007AFF]">
                    本单议价实售 (¥)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={bargainPriceInput}
                    onChange={(e) => setBargainPriceInput(e.target.value)}
                    className="mt-1 w-full rounded-[8px] border border-black/10 bg-white px-2 py-1 text-[16px] font-bold tabular-nums text-[#1C1C1E] outline-none focus:border-[#007AFF]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {isBelowCost ? (
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#FF3B30]">
                    <AlertTriangle className="h-4 w-4" />
                    注意：当前议价（¥{inspectedBargainNum.toFixed(1)}）低于价格1（¥
                    {inspectedLatestPurchaseCost.toFixed(1)}），将产生亏损
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-[12px] text-[#34C759]">
                    <CheckCircle2 className="h-4 w-4" />
                    预估单件毛利 ¥
                    {(inspectedBargainNum - inspectedLatestPurchaseCost).toFixed(1)}
                    （不改档案标准价）
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleAddInspectedToCart}
                  className="ios-press flex items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-4 py-2 text-[13px] font-semibold text-white shadow-xs"
                >
                  <Tag className="h-4 w-4" />
                  按此议价加入收银
                </button>
              </div>
            </div>
          )}

          {/* Quick Click List */}
          <div className="ios-card flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-2.5 text-[12.5px]">
              <span className="font-semibold text-[#1C1C1E]">
                全部商品快查 ({filteredProducts.length})
              </span>
              <span className="text-[11px] text-[#8E8E93]">
                点击任意商品即可在上方查看推荐售价与成本底线
              </span>
            </div>
            <div className="grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto p-3 sm:grid-cols-3">
              {filteredProducts.map((p) => {
                const active = inspectedProduct?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectForInspect(p)}
                    className={`ios-press flex flex-col justify-between rounded-[12px] border p-3 text-left transition-all ${
                      active
                        ? 'border-[#007AFF] bg-[#007AFF]/[0.06]'
                        : 'border-black/[0.06] bg-[#F9F9FB] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#8E8E93]">
                      <span className="truncate">{p.barcode || p.productCode}</span>
                      <span className="tabular-nums">余 {p.stock}</span>
                    </div>
                    <div className="my-1.5 text-[13px] font-semibold text-[#1C1C1E] line-clamp-2">
                      {p.name}
                    </div>
                    <div className="tabular-nums text-[14px] font-bold text-[#007AFF]">
                      ¥{p.wholesaleLoosePrice.toFixed(1)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Bargain Cart & Checkout */}
        <div className="ios-card flex min-h-0 flex-col overflow-hidden lg:col-span-5">
          <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#007AFF]" />
              <span className="text-[15.5px] font-semibold">本单零售议价明细</span>
              {cartSummary.count > 0 && (
                <span className="tabular-nums rounded-full bg-[#007AFF]/12 px-2 py-0.5 text-[11.5px] font-semibold text-[#007AFF]">
                  {cartSummary.count} 件
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => setCart([])}
              className="flex items-center gap-1 text-[12px] text-[#FF3B30] disabled:opacity-35"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空
            </button>
          </div>

          <div className="flex-1 divide-y divide-black/[0.05] overflow-y-auto px-5">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-[#AEAEB2]">
                <Search className="mb-2 h-9 w-9 opacity-35" />
                <div className="text-[13.5px] font-medium text-[#8E8E93]">
                  暂无待结算零售商品
                </div>
                <div className="mt-1 text-[12px]">
                  左侧扫码查出推荐价后，点「按此议价加入收银」
                </div>
              </div>
            ) : (
              cart.map((line) => {
                const lineBelowCost = line.actualPrice < line.product.costPrice;
                return (
                  <div key={line.product.id} className="py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-[#1C1C1E] truncate">
                          {line.product.name}
                        </div>
                        <div className="text-[11.5px] text-[#8E8E93] tabular-nums">
                          标准推荐价 ¥{line.product.wholesaleLoosePrice.toFixed(1)} · 成本底线 ¥
                          {line.product.costPrice.toFixed(1)}
                        </div>
                      </div>
                      <div className="tabular-nums text-[15px] font-bold text-[#1C1C1E]">
                        ¥{(line.actualPrice * line.qty).toFixed(1)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11.5px] text-[#8E8E93]">实售单价 ¥</span>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={line.actualPrice}
                          onChange={(e) =>
                            updateCartLine(line.product.id, {
                              actualPrice: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={`w-20 rounded-[8px] border px-2 py-1 text-[13px] font-bold tabular-nums outline-none ${
                            lineBelowCost
                              ? 'border-[#FF3B30] bg-[#FF3B30]/5 text-[#FF3B30]'
                              : 'border-black/10 bg-[#F9F9FB] text-[#007AFF]'
                          }`}
                        />
                      </div>

                      <div className="flex items-center gap-1.5 rounded-full bg-[#F2F2F7] p-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateCartLine(line.product.id, { qty: line.qty - 1 })
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-2xs"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="tabular-nums min-w-[20px] text-center text-[13px] font-semibold">
                          {line.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateCartLine(line.product.id, { qty: line.qty + 1 })
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-2xs"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-black/[0.06] bg-[#FAFAFC] p-5 space-y-3">
            <div className="space-y-1 text-[12.5px]">
              <div className="flex justify-between text-[#8E8E93]">
                <span>按标准价合计</span>
                <span className="tabular-nums">¥{cartSummary.standardTotal.toFixed(1)}</span>
              </div>
              {cartSummary.bargainDiscount > 0 && (
                <div className="flex justify-between text-[#FF9500]">
                  <span>本单议价让利</span>
                  <span className="tabular-nums">
                    -¥{cartSummary.bargainDiscount.toFixed(1)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#34C759]">
                <span>本单实收毛利</span>
                <span className="tabular-nums font-semibold">
                  ¥{cartSummary.profit.toFixed(1)}
                </span>
              </div>
            </div>

            <div className="flex items-baseline justify-between pt-1">
              <span className="text-[13px] font-medium text-[#8E8E93]">本单应收</span>
              <span className="tabular-nums text-[26px] font-bold text-[#1C1C1E]">
                ¥{cartSummary.actualTotal.toFixed(1)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={() => handleCheckout('wechat')}
                className="ios-press rounded-[12px] bg-[#07C160] py-2.5 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                微信收款
              </button>
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={() => handleCheckout('alipay')}
                className="ios-press rounded-[12px] bg-[#1677FF] py-2.5 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                支付宝
              </button>
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={() => handleCheckout('cash')}
                className="ios-press rounded-[12px] bg-[#1C1C1E] py-2.5 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                现金收款
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
