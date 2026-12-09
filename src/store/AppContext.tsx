import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  initialCustomerToteLogs,
  initialCustomerTotes,
  initialCustomers,
  initialFinanceRecords,
  initialOrderRequests,
  initialPickSchemes,
  initialPickTasks,
  initialProducts,
  initialPurchaseDocs,
  initialReturnDiffs,
  initialSalesDocs,
  initialStagingItems,
  initialStocktakes,
  initialSuppliers,
  initialToteBoxes,
  initialTransfers,
  initialWmsChecks,
  initialWmsExcluded,
  initialWmsPickers,
  initialWmsWarehouses,
  initialWmsZones,
} from '../data/seedData';
import type {
  CustomerProductPrice,
  CustomerToteBalance,
  CustomerToteLog,
  DocStatus,
  FinanceRecord,
  HeldReviewOrder,
  NavTab,
  OrderRequest,
  PendingFinancePreset,
  PendingPurchasePreset,
  PickPriority,
  PickScheme,
  PickTask,
  PickTaskLine,
  PurchaseDocument,
  ReturnDiffRecord,
  SalesDocument,
  StagingItem,
  StocktakeRecord,
  Supplier,
  ToastMessage,
  ToteBox,
  TransferRecord,
  UserRole,
  WholesaleCustomer,
  WholesaleProduct,
  WmsCheckRecord,
  WmsExcludedItem,
  WmsPicker,
  WmsWarehouse,
  WmsZone,
} from '../types';

const STORAGE_KEY = 'hengda_wholesale_ios_v1';

export type QuickAppId =
  | 'delivery_order'
  | 'product_search'
  | 'product_gallery'
  | 'add_product'
  | 'customer_search'
  | 'sales_outbound'
  | 'stocktake'
  | 'add_customer';

export const DEFAULT_QUICK_APPS: QuickAppId[] = [
  'delivery_order',
  'product_search',
  'product_gallery',
  'add_product',
  'customer_search',
  'sales_outbound',
  'stocktake',
];

interface PersistedState {
  products: WholesaleProduct[];
  suppliers: Supplier[];
  customers: WholesaleCustomer[];
  purchaseDocs: PurchaseDocument[];
  salesDocs: SalesDocument[];
  financeRecords: FinanceRecord[];
  stocktakes: StocktakeRecord[];
  transfers: TransferRecord[];
  customerPrices: CustomerProductPrice[];
  deliveryRoutes: string[];
  pickSchemes: PickScheme[];
  pickTasks: PickTask[];
  toteBoxes: ToteBox[];
  wmsChecks: WmsCheckRecord[];
  stagingItems: StagingItem[];
  returnDiffs: ReturnDiffRecord[];
  wmsWarehouses: WmsWarehouse[];
  wmsZones: WmsZone[];
  wmsPickers: WmsPicker[];
  wmsExcluded: WmsExcludedItem[];
  customerTotes: CustomerToteBalance[];
  customerToteLogs: CustomerToteLog[];
  heldReviews: HeldReviewOrder[];
  pickerOnDuty: boolean;
  currentPickerName: string;
  soundEnabled: boolean;
  pinnedQuickApps: QuickAppId[];
  userRole: UserRole;
  orderRequests: OrderRequest[];
}

const REAL_WAREHOUSES = ['总仓', '新铺', '红旗仓'] as const;

export function normalizeWh(wh?: string): string {
  if (!wh) return '总仓';
  if (wh === '总仓' || wh === '新铺' || wh === '红旗仓') return wh;
  if (wh.includes('新铺') || wh.includes('分仓')) return '新铺';
  if (wh.includes('红旗')) return '红旗仓';
  return '总仓';
}

export function getWarehouseStocks(p: WholesaleProduct): Record<string, number> {
  if (p.warehouseStocks) {
    return {
      总仓: p.warehouseStocks['总仓'] ?? 0,
      新铺: p.warehouseStocks['新铺'] ?? 0,
      红旗仓: p.warehouseStocks['红旗仓'] ?? 0,
    };
  }
  const wh = normalizeWh(p.defaultWarehouse);
  return {
    总仓: wh === '总仓' ? p.stock : 0,
    新铺: wh === '新铺' ? p.stock : 0,
    红旗仓: wh === '红旗仓' ? p.stock : 0,
  };
}

function sumWhStocks(ws: Record<string, number>): number {
  return REAL_WAREHOUSES.reduce((s, w) => s + (ws[w] ?? 0), 0);
}

function deriveInitialCustomerPrices(salesDocs: SalesDocument[]): CustomerProductPrice[] {
  const map = new Map<string, CustomerProductPrice>();
  salesDocs
    .filter((d) => d.status === 'completed' && d.docType !== 'return')
    .forEach((doc) => {
      doc.items.forEach((item) => {
        const key = `${doc.customerId}::${item.productId}`;
        map.set(key, {
          customerId: doc.customerId,
          productId: item.productId,
          casePrice: item.casePrice,
          loosePrice: item.loosePrice,
          lastDate: doc.date,
          docNo: doc.docNo,
        });
      });
    });
  return Array.from(map.values());
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed.products && parsed.suppliers && parsed.customers) {
        return {
          products: parsed.products.map((p) => {
            const ws = getWarehouseStocks(p);
            return {
              ...p,
              defaultWarehouse: normalizeWh(p.defaultWarehouse),
              warehouseStocks: ws,
              stock: sumWhStocks(ws),
            };
          }),
          suppliers: parsed.suppliers,
          customers: parsed.customers.map((c, idx) => ({
            ...c,
            deliveryOrder: c.deliveryOrder ?? idx + 1,
          })),
          purchaseDocs: parsed.purchaseDocs ?? initialPurchaseDocs,
          salesDocs: parsed.salesDocs ?? initialSalesDocs,
          financeRecords: parsed.financeRecords ?? initialFinanceRecords,
          stocktakes: parsed.stocktakes ?? initialStocktakes,
          transfers: parsed.transfers ?? initialTransfers,
          customerPrices:
            parsed.customerPrices ??
            deriveInitialCustomerPrices(parsed.salesDocs ?? initialSalesDocs),
          deliveryRoutes: parsed.deliveryRoutes ?? [],
          pickSchemes: parsed.pickSchemes ?? initialPickSchemes,
          pickTasks: parsed.pickTasks ?? initialPickTasks,
          toteBoxes: parsed.toteBoxes ?? initialToteBoxes,
          wmsChecks: parsed.wmsChecks ?? initialWmsChecks,
          stagingItems: parsed.stagingItems ?? initialStagingItems,
          returnDiffs: parsed.returnDiffs ?? initialReturnDiffs,
          wmsWarehouses: parsed.wmsWarehouses ?? initialWmsWarehouses,
          wmsZones: parsed.wmsZones ?? initialWmsZones,
          wmsPickers: parsed.wmsPickers ?? initialWmsPickers,
          wmsExcluded: parsed.wmsExcluded ?? initialWmsExcluded,
          customerTotes: parsed.customerTotes ?? initialCustomerTotes,
          customerToteLogs: parsed.customerToteLogs ?? initialCustomerToteLogs,
          heldReviews: parsed.heldReviews ?? [],
          pickerOnDuty: parsed.pickerOnDuty ?? false,
          currentPickerName: parsed.currentPickerName ?? '仓管小王',
          soundEnabled: parsed.soundEnabled ?? true,
          pinnedQuickApps: parsed.pinnedQuickApps ?? DEFAULT_QUICK_APPS,
          userRole: parsed.userRole ?? 'manager',
          orderRequests: parsed.orderRequests ?? initialOrderRequests,
        };
      }
    }
  } catch {
    // Fallback to seed data
  }
  return {
    products: initialProducts.map((p) => {
      const ws = getWarehouseStocks(p);
      return { ...p, warehouseStocks: ws, stock: sumWhStocks(ws) };
    }),
    suppliers: initialSuppliers,
    customers: initialCustomers,
    purchaseDocs: initialPurchaseDocs,
    salesDocs: initialSalesDocs,
    financeRecords: initialFinanceRecords,
    stocktakes: initialStocktakes,
    transfers: initialTransfers,
    customerPrices: deriveInitialCustomerPrices(initialSalesDocs),
    deliveryRoutes: [],
    pickSchemes: initialPickSchemes,
    pickTasks: initialPickTasks,
    toteBoxes: initialToteBoxes,
    wmsChecks: initialWmsChecks,
    stagingItems: initialStagingItems,
    returnDiffs: initialReturnDiffs,
    wmsWarehouses: initialWmsWarehouses,
    wmsZones: initialWmsZones,
    wmsPickers: initialWmsPickers,
    wmsExcluded: initialWmsExcluded,
    customerTotes: initialCustomerTotes,
    customerToteLogs: initialCustomerToteLogs,
    heldReviews: [],
    pickerOnDuty: false,
    currentPickerName: '仓管小王',
    soundEnabled: true,
    pinnedQuickApps: DEFAULT_QUICK_APPS,
    userRole: 'manager',
    orderRequests: initialOrderRequests,
  };
}

interface AppContextValue extends PersistedState {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  inventorySubTab: 'catalog' | 'gallery' | 'movement' | 'alerts' | 'stocktake' | 'transfer';
  setInventorySubTab: (tab: 'catalog' | 'gallery' | 'movement' | 'alerts' | 'stocktake' | 'transfer') => void;
  masterSubTab: 'suppliers' | 'customers' | 'delivery_order';
  setMasterSubTab: (tab: 'suppliers' | 'customers' | 'delivery_order') => void;
  quickActionSignal: { id: QuickAppId; ts: number } | null;
  triggerQuickApp: (id: QuickAppId) => void;
  toggleQuickApp: (id: QuickAppId) => void;
  updateProductImage: (productId: string, imageUrl: string) => void;
  reorderRouteCustomers: (route: string, orderedIds: string[]) => void;
  createDeliveryRoute: (name: string) => void;
  deleteDeliveryRoute: (name: string) => void;
  assignCustomersToRoute: (route: string, customerIds: string[]) => void;
  removeCustomerFromRoute: (customerId: string) => void;
  lowStockCount: number;
  pendingWmsCount: number;
  overdueOrderRequests: OrderRequest[];
  setUserRole: (role: UserRole) => void;
  pendingFinancePreset: PendingFinancePreset;
  setPendingFinancePreset: (preset: PendingFinancePreset) => void;
  pendingPurchasePreset: PendingPurchasePreset;
  setPendingPurchasePreset: (preset: PendingPurchasePreset) => void;
  masterSupplierSearch: string;
  setMasterSupplierSearch: (q: string) => void;
  jumpToMasterSupplier: (supplierName: string) => void;
  addOrderRequest: (req: {
    productId: string;
    supplierId: string;
    caseQty: number;
    looseQty: number;
    requestedBy: string;
    note: string;
  }) => void;
  confirmOrderRequest: (params: {
    id: string;
    deadlineDays: number;
    deadlineDate: string;
    supplierId: string;
    caseQty: number;
    looseQty: number;
    jumpToFinance?: boolean;
    markPaymentRegistered?: boolean;
  }) => void;
  startOrderPrepaymentConfirm: (params: {
    id: string;
    deadlineDays: number;
    deadlineDate: string;
    supplierId: string;
    caseQty: number;
    looseQty: number;
  }) => void;
  settleDocumentCredit: (params: {
    docKind: 'purchase' | 'sales';
    docId: string;
    amount: number;
    method: FinanceRecord['method'];
    remark: string;
  }) => void;
  rejectOrderRequest: (id: string) => void;
  jumpToPurchaseFromOrder: (req: OrderRequest) => void;
  toasts: ToastMessage[];
  showToast: (text: string, type?: ToastMessage['type']) => void;
  toggleSound: () => void;
  addProduct: (product: Omit<WholesaleProduct, 'id'>) => void;
  updateProduct: (product: WholesaleProduct) => void;
  deleteProduct: (id: string) => void;
  importProducts: (items: WholesaleProduct[], mode: 'merge' | 'replace') => void;
  savePurchaseDoc: (doc: PurchaseDocument) => void;
  updatePurchaseStatus: (docId: string, status: DocStatus) => void;
  saveSalesDoc: (doc: SalesDocument) => void;
  updateSalesStatus: (docId: string, status: DocStatus) => void;
  addFinanceRecord: (rec: Omit<FinanceRecord, 'id' | 'docNo'>) => void;
  addSupplier: (s: Omit<Supplier, 'id'>) => void;
  updateSupplier: (s: Supplier) => void;
  addCustomer: (c: Omit<WholesaleCustomer, 'id'>) => void;
  updateCustomer: (c: WholesaleCustomer) => void;
  submitStocktake: (record: Omit<StocktakeRecord, 'id' | 'createdAt'>) => void;
  submitTransfer: (
    record: Omit<TransferRecord, 'id' | 'createdAt'> & {
      autoBalanceItems?: Record<string, number>;
    }
  ) => void;
  // WMS Actions
  addPickScheme: (scheme: Omit<PickScheme, 'id'>) => void;
  updatePickScheme: (scheme: PickScheme) => void;
  batchDispatchSalesDocs: (
    docIds: string[],
    priority: PickPriority,
    schemeId: string
  ) => void;
  assignPickTask: (taskId: string, assignee: string) => void;
  claimPickTask: (taskId: string, pickerName: string) => void;
  updatePickTaskLine: (
    taskId: string,
    lineId: string,
    patch: Partial<PickTaskLine>
  ) => void;
  finishPickTask: (taskId: string) => void;
  completeOutboundCheck: (
    taskId: string,
    checkedLines: Array<{ lineId: string; actualQty: number }>,
    toteCodes: string[],
    operator: string,
    note: string
  ) => void;
  voidOutboundCheck: (checkId: string) => void;
  addToteBox: (code: string) => void;
  recycleToteBox: (toteId: string) => void;
  confirmStagingShip: (stagingId: string, driver: string) => void;
  returnStagingItem: (stagingId: string) => void;
  submitReturnCheck: (data: {
    returnDocNo: string;
    customerName: string;
    productId: string;
    expectedQty: number;
    qualifiedQty: number;
    defectiveQty: number;
    operator: string;
    note: string;
  }) => void;
  resolveReturnDiff: (
    diffId: string,
    resolution: ReturnDiffRecord['resolution'],
    note: string
  ) => void;
  togglePickerDuty: (pickerName?: string) => void;
  addWmsWarehouse: (w: Omit<WmsWarehouse, 'id'>) => void;
  deleteWmsWarehouse: (id: string) => void;
  addWmsZone: (z: Omit<WmsZone, 'id'>) => void;
  updateWmsZone: (z: WmsZone) => void;
  deleteWmsZone: (id: string) => void;
  addWmsPicker: (p: Omit<WmsPicker, 'id'>) => void;
  deleteWmsPicker: (id: string) => void;
  addWmsExcluded: (e: Omit<WmsExcludedItem, 'id'>) => void;
  deleteWmsExcluded: (id: string) => void;
  setTaskReviewStation: (taskIds: string[], station: string) => void;
  pausePickTasks: (taskIds: string[]) => void;
  resumePickTasks: (taskIds: string[]) => void;
  cancelPickTasks: (taskIds: string[]) => void;
  batchAssignPickTasks: (taskIds: string[], assignee: string) => void;
  saveHeldReview: (held: Omit<HeldReviewOrder, 'id' | 'savedAt'>) => void;
  deleteHeldReview: (id: string) => void;
  issueCustomerTotes: (customerCode: string, customerName: string, qty: number, deliveryNo: string, note: string) => void;
  recycleCustomerTotes: (customerCode: string, customerName: string, qty: number, deliveryNo: string, note: string) => void;
  generateStocktakeFromReturnDiff: (diffIds: string[]) => void;
  batchCompleteReviewDocs: (salesDocNos: string[]) => void;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [activeTab, setActiveTab] = useState<NavTab>('purchase');
  const [inventorySubTab, setInventorySubTab] = useState<
    'catalog' | 'gallery' | 'movement' | 'alerts' | 'stocktake' | 'transfer'
  >('catalog');
  const [masterSubTab, setMasterSubTab] = useState<
    'suppliers' | 'customers' | 'delivery_order'
  >('suppliers');
  const [quickActionSignal, setQuickActionSignal] = useState<{
    id: QuickAppId;
    ts: number;
  } | null>(null);
  const [pendingFinancePreset, setPendingFinancePreset] =
    useState<PendingFinancePreset>(null);
  const [pendingPurchasePreset, setPendingPurchasePreset] =
    useState<PendingPurchasePreset>(null);
  const [masterSupplierSearch, setMasterSupplierSearch] = useState<string>('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  const showToast = (text: string, type: ToastMessage['type'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  };

  const lowStockCount = useMemo(
    () => state.products.filter((p) => p.stock <= p.minStock).length,
    [state.products]
  );

  const pendingWmsCount = useMemo(
    () =>
      state.pickTasks.filter(
        (t) => t.status === 'pending' || t.status === 'picking' || t.status === 'to_check'
      ).length,
    [state.pickTasks]
  );

  const overdueOrderRequests = useMemo(() => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    return state.orderRequests.filter(
      (r) => r.status === 'confirmed' && !!r.deadlineDate && r.deadlineDate < today
    );
  }, [state.orderRequests]);

  const setUserRole = (role: UserRole) => {
    setState((prev) => ({ ...prev, userRole: role }));
    showToast(role === 'manager' ? '已切换为「管理者」视角' : '已切换为「员工」视角', 'info');
  };

  const toggleSound = () => {
    setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  };

  const addProduct = (product: Omit<WholesaleProduct, 'id'>) => {
    const wh = normalizeWh(product.defaultWarehouse);
    const ws = product.warehouseStocks ?? {
      总仓: wh === '总仓' ? product.stock : 0,
      新铺: wh === '新铺' ? product.stock : 0,
      红旗仓: wh === '红旗仓' ? product.stock : 0,
    };
    const total = sumWhStocks(ws);
    const record: WholesaleProduct = {
      ...product,
      defaultWarehouse: wh,
      warehouseStocks: ws,
      stock: total,
      id: `wp-${Date.now()}`,
    };
    setState((prev) => ({ ...prev, products: [record, ...prev.products] }));
    showToast(`已新增商品「${record.name}」`);
  };

  const updateProduct = (product: WholesaleProduct) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === product.id ? product : p)),
    }));
    showToast(`已更新「${product.name}」`);
  };

  const deleteProduct = (id: string) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id),
    }));
    showToast('已删除商品档案', 'info');
  };

  const importProducts = (items: WholesaleProduct[], mode: 'merge' | 'replace') => {
    setState((prev) => {
      if (mode === 'replace') {
        return { ...prev, products: items };
      }
      const existingByCode = new Map(prev.products.map((p) => [p.productCode, p]));
      items.forEach((item) => {
        const hit = existingByCode.get(item.productCode);
        existingByCode.set(item.productCode, hit ? { ...item, id: hit.id } : item);
      });
      return { ...prev, products: Array.from(existingByCode.values()) };
    });
    showToast(`成功导入 ${items.length} 条商品数据（已保留原 22 列字段）`);
  };

  const savePurchaseDoc = (doc: PurchaseDocument) => {
    setState((prev) => {
      const exists = prev.purchaseDocs.some((d) => d.id === doc.id);
      const nextDocs = exists
        ? prev.purchaseDocs.map((d) => (d.id === doc.id ? doc : d))
        : [doc, ...prev.purchaseDocs];
      return { ...prev, purchaseDocs: nextDocs };
    });
    showToast(`已保存单据 ${doc.docNo}`);
  };

  const updatePurchaseStatus = (docId: string, nextStatus: DocStatus) => {
    setState((prev) => {
      const target = prev.purchaseDocs.find((d) => d.id === docId);
      if (!target || target.status === nextStatus) return prev;

      let nextProducts = prev.products;
      let nextSuppliers = prev.suppliers;
      let nextOrderRequests = prev.orderRequests;

      // Completing an inbound/return updates warehouse stock, unified cost (with negative-stock circuit breaker), and supplier payable
      if (nextStatus === 'completed' && target.status !== 'completed') {
        const sign = target.docType === 'return' ? -1 : 1;
        const targetWh = normalizeWh(target.warehouse);
        nextProducts = prev.products.map((p) => {
          const line = target.items.find((i) => i.productId === p.id);
          if (!line) return p;
          const deltaUnits = (line.caseQty * line.packSize + line.looseQty) * sign;
          const ws = { ...getWarehouseStocks(p) };
          const prevTotalStock = sumWhStocks(ws);
          ws[targetWh] = (ws[targetWh] ?? 0) + deltaUnits;
          const nextTotalStock = sumWhStocks(ws);

          // Unified company cost with negative-stock circuit breaker
          let nextCostPrice = p.costPrice;
          if (target.docType === 'inbound' && deltaUnits > 0) {
            const incomingUnitCost =
              line.loosePrice > 0
                ? line.loosePrice
                : line.packSize > 0
                  ? line.casePrice / line.packSize
                  : p.costPrice;
            if (prevTotalStock <= 0 || nextTotalStock <= 0) {
              // Circuit breaker: never divide by <=0 stock; adopt incoming unit cost directly
              nextCostPrice = Number(incomingUnitCost.toFixed(2));
            } else {
              nextCostPrice = Number(
                (
                  (prevTotalStock * p.costPrice + deltaUnits * incomingUnitCost) /
                  nextTotalStock
                ).toFixed(2)
              );
            }
          }

          return {
            ...p,
            warehouseStocks: ws,
            stock: nextTotalStock,
            availableStock: nextTotalStock,
            costPrice: nextCostPrice,
            lastDate: target.date,
            lastCasePrice: line.casePrice,
            lastLoosePrice: line.loosePrice,
            latestCaseCost: line.casePrice,
            latestLooseCost: line.loosePrice,
            lastQty: line.caseQty || line.looseQty,
          };
        });

        // Auto-reconcile confirmed order requests matching inbound items
        if (target.docType === 'inbound') {
          const inboundIds = new Set(target.items.map((i) => i.productId));
          nextOrderRequests = prev.orderRequests.map((req) =>
            req.status === 'confirmed' && inboundIds.has(req.productId)
              ? { ...req, status: 'received', linkedPurchaseDocNo: target.docNo }
              : req
          );
        }

        const usedPrepay = target.docType === 'inbound' ? Math.max(0, target.prepaidUsed ?? 0) : 0;
        const rawUnpaid = Math.max(0, target.totalAmount - target.paidAmount - usedPrepay);
        const debtDelta =
          target.docType === 'return'
            ? -Math.max(0, target.totalAmount - target.paidAmount)
            : rawUnpaid;
        nextSuppliers = prev.suppliers.map((s) =>
          s.id === target.supplierId
            ? {
                ...s,
                payableBalance: Number(
                  Math.max(0, s.payableBalance + debtDelta).toFixed(2)
                ),
                prepaidBalance: Number(
                  Math.max(0, s.prepaidBalance - usedPrepay).toFixed(2)
                ),
              }
            : s
        );
      }

      return {
        ...prev,
        products: nextProducts,
        suppliers: nextSuppliers,
        orderRequests: nextOrderRequests,
        purchaseDocs: prev.purchaseDocs.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: nextStatus,
                auditor:
                  nextStatus === 'audited' || nextStatus === 'completed'
                    ? d.auditor || '张经理'
                    : d.auditor,
              }
            : d
        ),
      };
    });

    const labelMap: Record<DocStatus, string> = {
      draft: '草稿',
      audited: '已审核',
      completed: '已完成入库并同步库存与应付账款',
      voided: '已作废',
    };
    showToast(`采购单状态已更新：${labelMap[nextStatus]}`);
  };

  const saveSalesDoc = (doc: SalesDocument) => {
    setState((prev) => {
      const exists = prev.salesDocs.some((d) => d.id === doc.id);
      const nextDocs = exists
        ? prev.salesDocs.map((d) => (d.id === doc.id ? doc : d))
        : [doc, ...prev.salesDocs];
      return { ...prev, salesDocs: nextDocs };
    });
    showToast(`已保存销售单据 ${doc.docNo}`);
  };

  const updateSalesStatus = (docId: string, nextStatus: DocStatus) => {
    setState((prev) => {
      const target = prev.salesDocs.find((d) => d.id === docId);
      if (!target || target.status === nextStatus) return prev;

      let nextProducts = prev.products;
      let nextCustomers = prev.customers;
      let nextCustomerPrices = prev.customerPrices;

      if (nextStatus === 'completed' && target.status !== 'completed') {
        const sign = target.docType === 'return' ? 1 : -1;
        const targetWh = normalizeWh(target.warehouse);
        nextProducts = prev.products.map((p) => {
          const line = target.items.find((i) => i.productId === p.id);
          if (!line) return p;
          const deltaUnits = (line.caseQty * line.packSize + line.looseQty) * sign;
          const ws = { ...getWarehouseStocks(p) };
          ws[targetWh] = (ws[targetWh] ?? 0) + deltaUnits;
          const nextTotalStock = sumWhStocks(ws);
          return {
            ...p,
            warehouseStocks: ws,
            stock: nextTotalStock,
            availableStock: nextTotalStock,
          };
        });

        const debtDelta = (target.totalAmount - target.receivedAmount) * (target.docType === 'return' ? -1 : 1);
        nextCustomers = prev.customers.map((c) =>
          c.id === target.customerId
            ? {
                ...c,
                receivableBalance: Number(
                  Math.max(0, c.receivableBalance + debtDelta).toFixed(2)
                ),
              }
            : c
        );

        // Record customer-specific last wholesale price when outbound/order completes
        if (target.docType !== 'return' && target.customerId && target.customerId !== 'retail-walkin') {
          const priceMap = new Map(
            prev.customerPrices.map((cp) => [`${cp.customerId}::${cp.productId}`, cp])
          );
          target.items.forEach((line) => {
            const key = `${target.customerId}::${line.productId}`;
            priceMap.set(key, {
              customerId: target.customerId,
              productId: line.productId,
              casePrice: line.casePrice,
              loosePrice: line.loosePrice,
              lastDate: target.date,
              docNo: target.docNo,
            });
          });
          nextCustomerPrices = Array.from(priceMap.values());
        }
      }

      return {
        ...prev,
        products: nextProducts,
        customers: nextCustomers,
        customerPrices: nextCustomerPrices,
        salesDocs: prev.salesDocs.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: nextStatus,
                auditor:
                  nextStatus === 'audited' || nextStatus === 'completed'
                    ? d.auditor || '张经理'
                    : d.auditor,
              }
            : d
        ),
      };
    });

    const labelMap: Record<DocStatus, string> = {
      draft: '草稿',
      audited: '已审核',
      completed: '已完成出库并更新库存与客户应收',
      voided: '已作废',
    };
    showToast(`销售单状态已更新：${labelMap[nextStatus]}`);
  };

  const addFinanceRecord = (rec: Omit<FinanceRecord, 'id' | 'docNo'>) => {
    const prefix =
      rec.type === 'supplier_pay'
        ? 'FK'
        : rec.type === 'supplier_prepay'
        ? 'YF'
        : 'SK';
    const docNo = `${prefix}${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${String(
      state.financeRecords.length + 1
    ).padStart(2, '0')}`;
    const record: FinanceRecord = { ...rec, id: `fin-${Date.now()}`, docNo };

    setState((prev) => {
      let nextSuppliers = prev.suppliers;
      let nextCustomers = prev.customers;

      if (rec.type === 'supplier_pay') {
        nextSuppliers = prev.suppliers.map((s) =>
          s.id === rec.partnerId
            ? { ...s, payableBalance: Number(Math.max(0, s.payableBalance - rec.amount).toFixed(2)) }
            : s
        );
      } else if (rec.type === 'supplier_prepay') {
        nextSuppliers = prev.suppliers.map((s) =>
          s.id === rec.partnerId
            ? { ...s, prepaidBalance: Number((s.prepaidBalance + rec.amount).toFixed(2)) }
            : s
        );
      } else if (rec.type === 'customer_receive') {
        nextCustomers = prev.customers.map((c) =>
          c.id === rec.partnerId
            ? { ...c, receivableBalance: Number(Math.max(0, c.receivableBalance - rec.amount).toFixed(2)) }
            : c
        );
      }

      return {
        ...prev,
        suppliers: nextSuppliers,
        customers: nextCustomers,
        financeRecords: [record, ...prev.financeRecords],
      };
    });
    showToast(`已登记往来单据 ${docNo}（¥${rec.amount.toFixed(2)}）`);
  };

  const settleDocumentCredit: AppContextValue['settleDocumentCredit'] = ({
    docKind,
    docId,
    amount,
    method,
    remark,
  }) => {
    const today = new Date().toISOString().slice(0, 10);
    if (docKind === 'purchase') {
      const target = state.purchaseDocs.find((d) => d.id === docId);
      if (!target) return;
      const usedPrepay = target.prepaidUsed ?? 0;
      const remaining = Math.max(0, Number((target.totalAmount - target.paidAmount - usedPrepay).toFixed(2)));
      const payAmt = Math.min(remaining, Math.max(0, Number(amount.toFixed(2))));
      if (payAmt <= 0) return;
      const docNo = `FK${today.replace(/-/g, '')}${String(state.financeRecords.length + 1).padStart(2, '0')}`;
      const record: FinanceRecord = {
        id: `fin-${Date.now()}`,
        docNo,
        type: 'supplier_pay',
        partnerId: target.supplierId,
        partnerName: target.supplierName,
        date: today,
        amount: payAmt,
        method,
        handler: '出纳小陈',
        remark: remark.trim() || `结清进货赊账单 ${target.docNo}`,
        linkedDocId: target.id,
        linkedDocNo: target.docNo,
      };
      setState((prev) => ({
        ...prev,
        purchaseDocs: prev.purchaseDocs.map((d) =>
          d.id === docId
            ? {
                ...d,
                paidAmount: Number((d.paidAmount + payAmt).toFixed(2)),
                settlementMode:
                  d.paidAmount + payAmt + (d.prepaidUsed ?? 0) >= d.totalAmount - 0.009
                    ? 'paid'
                    : 'partial',
              }
            : d
        ),
        suppliers: prev.suppliers.map((s) =>
          s.id === target.supplierId
            ? {
                ...s,
                payableBalance: Number(Math.max(0, s.payableBalance - payAmt).toFixed(2)),
              }
            : s
        ),
        financeRecords: [record, ...prev.financeRecords],
      }));
      showToast(`已核销进货单 ${target.docNo}（付款 ¥${payAmt.toFixed(2)}）`);
    } else {
      const target = state.salesDocs.find((d) => d.id === docId);
      if (!target) return;
      const remaining = Math.max(0, Number((target.totalAmount - target.receivedAmount).toFixed(2)));
      const recAmt = Math.min(remaining, Math.max(0, Number(amount.toFixed(2))));
      if (recAmt <= 0) return;
      const docNo = `SK${today.replace(/-/g, '')}${String(state.financeRecords.length + 1).padStart(2, '0')}`;
      const record: FinanceRecord = {
        id: `fin-${Date.now()}`,
        docNo,
        type: 'customer_receive',
        partnerId: target.customerId,
        partnerName: target.customerName,
        date: today,
        amount: recAmt,
        method,
        handler: '出纳小陈',
        remark: remark.trim() || `收回批发赊账单 ${target.docNo}`,
        linkedDocId: target.id,
        linkedDocNo: target.docNo,
      };
      setState((prev) => ({
        ...prev,
        salesDocs: prev.salesDocs.map((d) =>
          d.id === docId
            ? {
                ...d,
                receivedAmount: Number((d.receivedAmount + recAmt).toFixed(2)),
                settlementMode:
                  d.receivedAmount + recAmt >= d.totalAmount - 0.009 ? 'paid' : 'partial',
              }
            : d
        ),
        customers: prev.customers.map((c) =>
          c.id === target.customerId
            ? {
                ...c,
                receivableBalance: Number(Math.max(0, c.receivableBalance - recAmt).toFixed(2)),
              }
            : c
        ),
        financeRecords: [record, ...prev.financeRecords],
      }));
      showToast(`已核销销售单 ${target.docNo}（收款 ¥${recAmt.toFixed(2)}）`);
    }
  };

  const addSupplier = (s: Omit<Supplier, 'id'>) => {
    const rec: Supplier = { ...s, id: `sup-${Date.now()}` };
    setState((prev) => ({ ...prev, suppliers: [rec, ...prev.suppliers] }));
    showToast(`已新增供应商「${rec.name}」`);
  };

  const updateSupplier = (s: Supplier) => {
    setState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((item) => (item.id === s.id ? s : item)),
    }));
    showToast(`已更新供应商「${s.name}」`);
  };

  const addCustomer = (c: Omit<WholesaleCustomer, 'id'>) => {
    const rec: WholesaleCustomer = { ...c, id: `cus-${Date.now()}` };
    setState((prev) => ({ ...prev, customers: [rec, ...prev.customers] }));
    showToast(`已新增批发客户「${rec.name}」`);
  };

  const updateCustomer = (c: WholesaleCustomer) => {
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((item) => (item.id === c.id ? c : item)),
    }));
    showToast(`已更新客户「${c.name}」`);
  };

  const submitStocktake = (record: Omit<StocktakeRecord, 'id' | 'createdAt'>) => {
    const wh = normalizeWh(record.warehouse);
    const full: StocktakeRecord = {
      ...record,
      warehouse: wh,
      id: `st-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      // Only adjust the target warehouse's quantity; NEVER alter unified costPrice or sales profit
      products: prev.products.map((p) => {
        const hit = record.items.find((i) => i.productId === p.id);
        if (!hit) return p;
        const ws = { ...getWarehouseStocks(p) };
        ws[wh] = hit.actualQty;
        const total = sumWhStocks(ws);
        return { ...p, warehouseStocks: ws, stock: total, availableStock: total };
      }),
      stocktakes: [full, ...prev.stocktakes],
    }));
    showToast(`「${wh}」盘点结果已提交（仅调数量，不影响统一成本与销售毛利）`);
  };

  const submitTransfer = (
    record: Omit<TransferRecord, 'id' | 'createdAt'> & {
      autoBalanceItems?: Record<string, number>;
    }
  ) => {
    const fromWh = normalizeWh(record.fromWarehouse);
    const toWh = normalizeWh(record.toWarehouse);
    const { autoBalanceItems, ...cleanRecord } = record;

    setState((prev) => {
      const autoStItems: StocktakeRecord['items'] = [];
      const enrichedItems: TransferRecord['items'] = [];

      const nextProducts = prev.products.map((p) => {
        const hit = cleanRecord.items.find((i) => i.productId === p.id);
        if (!hit) return p;
        const ws = { ...getWarehouseStocks(p) };
        const fromBefore = ws[fromWh] ?? 0;
        const toBefore = ws[toWh] ?? 0;

        let autoBalancedQty = 0;
        let effectiveFromBefore = fromBefore;
        const desiredAfter = autoBalanceItems?.[p.id];
        if (desiredAfter !== undefined && desiredAfter !== null && hit.qty > fromBefore) {
          const targetBefore = hit.qty + desiredAfter;
          autoBalancedQty = targetBefore - fromBefore;
          effectiveFromBefore = targetBefore;
          autoStItems.push({
            productId: p.id,
            productCode: p.productCode,
            name: p.name,
            systemQty: fromBefore,
            actualQty: targetBefore,
            diff: autoBalancedQty,
            costDiff: Number((autoBalancedQty * p.costPrice).toFixed(2)),
          });
        }

        const fromAfter = effectiveFromBefore - hit.qty;
        const toAfter = toBefore + hit.qty;
        ws[fromWh] = fromAfter;
        ws[toWh] = toAfter;
        const total = sumWhStocks(ws);

        enrichedItems.push({
          ...hit,
          autoBalancedQty: autoBalancedQty > 0 ? autoBalancedQty : undefined,
          fromBefore,
          fromAfter,
          toBefore,
          toAfter,
        });

        // Unified costing: transfer NEVER mutates costPrice
        return {
          ...p,
          warehouseStocks: ws,
          stock: total,
          availableStock: total,
        };
      });

      const fullTransfer: TransferRecord = {
        ...cleanRecord,
        fromWarehouse: fromWh,
        toWarehouse: toWh,
        items: enrichedItems,
        id: `tr-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };

      const nextStocktakes = [...prev.stocktakes];
      if (autoStItems.length > 0) {
        nextStocktakes.unshift({
          id: `st-auto-${Date.now()}`,
          createdAt: new Date().toISOString(),
          warehouse: fromWh,
          items: autoStItems,
          totalDiffValue: Number(
            autoStItems.reduce((s, x) => s + x.costDiff, 0).toFixed(2)
          ),
          note: `转仓(${fromWh}→${toWh})超额转出顺手微盘盈平账`,
          mode: 'auto_transfer_balance',
        });
      }

      return {
        ...prev,
        products: nextProducts,
        transfers: [fullTransfer, ...prev.transfers],
        stocktakes: nextStocktakes,
      };
    });
    showToast(`已完成转仓（${fromWh} → ${toWh}），仅调数量不改成本`);
  };

  const addOrderRequest: AppContextValue['addOrderRequest'] = ({
    productId,
    supplierId,
    caseQty,
    looseQty,
    requestedBy,
    note,
  }) => {
    const prod = state.products.find((p) => p.id === productId);
    const sup = state.suppliers.find((s) => s.id === supplierId);
    if (!prod || !sup) return;
    const m = prod.packSpec.match(/(\d+)$/);
    const packSize = m ? Math.max(1, Number(m[1])) : 1;
    const totalUnits = caseQty * packSize + looseQty;
    const unitCost = prod.latestLooseCost || prod.costPrice || 0;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const req: OrderRequest = {
      id: `or-${Date.now()}`,
      reqNo: `DH${today.replace(/-/g, '')}${String(state.orderRequests.length + 1).padStart(2, '0')}`,
      productId: prod.id,
      productCode: prod.productCode,
      productName: prod.name,
      packSpec: prod.packSpec,
      packSize,
      supplierId: sup.id,
      supplierName: sup.name,
      caseQty,
      looseQty,
      unitCost,
      estimatedAmount: Number((totalUnits * unitCost).toFixed(2)),
      requestedBy: requestedBy.trim() || '仓管员工',
      requestedAt: today,
      note: note.trim() || '库存偏低，申请采购补货',
      status: 'pending',
    };
    setState((prev) => ({ ...prev, orderRequests: [req, ...prev.orderRequests] }));
    showToast(`已提交订货提醒「${prod.name}」，等待管理者确认`);
  };

  const confirmOrderRequest: AppContextValue['confirmOrderRequest'] = ({
    id,
    deadlineDays,
    deadlineDate,
    supplierId,
    caseQty,
    looseQty,
    jumpToFinance = true,
    markPaymentRegistered = false,
  }) => {
    const req = state.orderRequests.find((r) => r.id === id);
    const sup = state.suppliers.find((s) => s.id === supplierId);
    if (!req || !sup) return;
    const totalUnits = caseQty * req.packSize + looseQty;
    const estimatedAmount = Number((totalUnits * req.unitCost).toFixed(2));
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;

    setState((prev) => ({
      ...prev,
      orderRequests: prev.orderRequests.map((r) =>
        r.id === id
          ? {
              ...r,
              supplierId: sup.id,
              supplierName: sup.name,
              caseQty,
              looseQty,
              estimatedAmount,
              status: 'confirmed',
              confirmedBy: '陈经理（管理者）',
              confirmedAt: today,
              deadlineDays,
              deadlineDate,
              paymentRegistered: jumpToFinance || markPaymentRegistered ? true : r.paymentRegistered,
            }
          : r
      ),
    }));

    if (jumpToFinance) {
      setPendingFinancePreset({
        type: 'supplier_prepay',
        partnerId: sup.id,
        amount: estimatedAmount,
        remark: `确认订货 ${req.reqNo}（${req.productName} ${caseQty}件${looseQty ? looseQty + '散' : ''}，入库期限 ${deadlineDate}）`,
        orderRequestId: req.id,
        returnTab: 'order_workflow',
      });
      setActiveTab('finance');
      showToast(`已确认订货，正在跳转至「登记采购预付单」`);
    } else if (!markPaymentRegistered) {
      showToast(`已确认订货（赊账/月结），入库期限 ${deadlineDate}`);
    }
  };

  const startOrderPrepaymentConfirm: AppContextValue['startOrderPrepaymentConfirm'] = ({
    id,
    deadlineDays,
    deadlineDate,
    supplierId,
    caseQty,
    looseQty,
  }) => {
    const req = state.orderRequests.find((r) => r.id === id);
    const sup = state.suppliers.find((s) => s.id === supplierId);
    if (!req || !sup) return;
    const totalUnits = caseQty * req.packSize + looseQty;
    const estimatedAmount = Number((totalUnits * req.unitCost).toFixed(2));

    // Do NOT mutate orderRequests status yet; only confirm once prepayment is actually saved!
    setPendingFinancePreset({
      type: 'supplier_prepay',
      partnerId: sup.id,
      amount: estimatedAmount,
      remark: `确认订货 ${req.reqNo}（${req.productName} ${caseQty}件${looseQty ? looseQty + '散' : ''}，入库期限 ${deadlineDate}）`,
      orderRequestId: req.id,
      returnTab: 'order_workflow',
      pendingOrderConfirm: {
        id,
        deadlineDays,
        deadlineDate,
        supplierId,
        caseQty,
        looseQty,
      },
    });
    setActiveTab('finance');
    showToast('请完成预付款登记；若取消则返回并保留原订货提醒', 'info');
  };

  const jumpToMasterSupplier = (supplierName: string) => {
    setMasterSubTab('suppliers');
    setMasterSupplierSearch(supplierName);
    setActiveTab('master');
  };

  const rejectOrderRequest = (id: string) => {
    setState((prev) => ({
      ...prev,
      orderRequests: prev.orderRequests.map((r) =>
        r.id === id ? { ...r, status: 'rejected' } : r
      ),
    }));
    showToast('已驳回该订货提醒', 'info');
  };

  const jumpToPurchaseFromOrder = (req: OrderRequest) => {
    setPendingPurchasePreset({
      supplierId: req.supplierId,
      productId: req.productId,
      caseQty: req.caseQty,
      looseQty: req.looseQty,
      orderRequestId: req.id,
      remark: `关联订货提醒 ${req.reqNo} 补录采购进货单`,
    });
    setActiveTab('purchase');
    showToast(`已带入「${req.productName}」跳转至采购进货单`);
  };

  const resetDemoData = () => {
    setState({
      products: initialProducts.map((p) => {
        const ws = getWarehouseStocks(p);
        return { ...p, warehouseStocks: ws, stock: sumWhStocks(ws) };
      }),
      suppliers: initialSuppliers,
      customers: initialCustomers,
      purchaseDocs: initialPurchaseDocs,
      salesDocs: initialSalesDocs,
      financeRecords: initialFinanceRecords,
      stocktakes: initialStocktakes,
      transfers: initialTransfers,
      customerPrices: deriveInitialCustomerPrices(initialSalesDocs),
      deliveryRoutes: [],
      pickSchemes: initialPickSchemes,
      pickTasks: initialPickTasks,
      toteBoxes: initialToteBoxes,
      wmsChecks: initialWmsChecks,
      stagingItems: initialStagingItems,
      returnDiffs: initialReturnDiffs,
      wmsWarehouses: initialWmsWarehouses,
      wmsZones: initialWmsZones,
      wmsPickers: initialWmsPickers,
      wmsExcluded: initialWmsExcluded,
      customerTotes: initialCustomerTotes,
      customerToteLogs: initialCustomerToteLogs,
      heldReviews: [],
      pickerOnDuty: false,
      currentPickerName: '仓管小王',
      soundEnabled: state.soundEnabled,
      pinnedQuickApps: DEFAULT_QUICK_APPS,
      userRole: state.userRole,
      orderRequests: initialOrderRequests,
    });
    showToast('已恢复默认演示数据', 'info');
  };

  const toggleQuickApp = (id: QuickAppId) => {
    setState((prev) => {
      const exists = prev.pinnedQuickApps.includes(id);
      const next = exists
        ? prev.pinnedQuickApps.filter((x) => x !== id)
        : [...prev.pinnedQuickApps, id];
      return { ...prev, pinnedQuickApps: next };
    });
  };

  const triggerQuickApp = (id: QuickAppId) => {
    const sig = { id, ts: Date.now() };
    setQuickActionSignal(sig);
    if (id === 'delivery_order') {
      setActiveTab('master');
      setMasterSubTab('delivery_order');
    } else if (id === 'product_search') {
      setActiveTab('inventory');
      setInventorySubTab('catalog');
    } else if (id === 'product_gallery') {
      setActiveTab('inventory');
      setInventorySubTab('gallery');
    } else if (id === 'add_product') {
      setActiveTab('inventory');
      setInventorySubTab('catalog');
    } else if (id === 'stocktake') {
      setActiveTab('inventory');
      setInventorySubTab('stocktake');
    } else if (id === 'customer_search' || id === 'add_customer') {
      setActiveTab('master');
      setMasterSubTab('customers');
    } else if (id === 'sales_outbound') {
      setActiveTab('wholesale');
    }
  };

  const updateProductImage = (productId: string, imageUrl: string) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, imageUrl } : p
      ),
    }));
    showToast('商品图片已更新');
  };

  const reorderRouteCustomers = (route: string, orderedIds: string[]) => {
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => {
        if (c.route !== route) return c;
        const idx = orderedIds.indexOf(c.id);
        return idx >= 0 ? { ...c, deliveryOrder: idx + 1 } : c;
      }),
    }));
    showToast(`已保存「${route}」配送顺序`);
  };

  const createDeliveryRoute = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (state.deliveryRoutes.includes(trimmed)) {
      showToast(`路线「${trimmed}」已存在`, 'warning');
      return;
    }
    setState((prev) => ({
      ...prev,
      deliveryRoutes: [...prev.deliveryRoutes, trimmed],
    }));
    showToast(`已创建配送路线「${trimmed}」`);
  };

  const deleteDeliveryRoute = (name: string) => {
    setState((prev) => ({
      ...prev,
      deliveryRoutes: prev.deliveryRoutes.filter((r) => r !== name),
      customers: prev.customers.map((c) =>
        c.route === name ? { ...c, route: '', deliveryOrder: 0 } : c
      ),
    }));
    showToast(`已删除路线「${name}」`, 'info');
  };

  const assignCustomersToRoute = (route: string, customerIds: string[]) => {
    if (customerIds.length === 0) return;
    setState((prev) => {
      const existingCount = prev.customers.filter((c) => c.route === route).length;
      let nextOrder = existingCount;
      const nextCustomers = prev.customers.map((c) => {
        if (!customerIds.includes(c.id)) return c;
        if (c.route === route) return c;
        nextOrder += 1;
        return { ...c, route, deliveryOrder: nextOrder };
      });
      return {
        ...prev,
        deliveryRoutes: prev.deliveryRoutes.includes(route)
          ? prev.deliveryRoutes
          : [...prev.deliveryRoutes, route],
        customers: nextCustomers,
      };
    });
    showToast(`已将 ${customerIds.length} 家客户加入「${route}」`);
  };

  const removeCustomerFromRoute = (customerId: string) => {
    setState((prev) => {
      const target = prev.customers.find((c) => c.id === customerId);
      const oldRoute = target?.route;
      const updated = prev.customers.map((c) =>
        c.id === customerId ? { ...c, route: '', deliveryOrder: 0 } : c
      );
      if (!oldRoute) return { ...prev, customers: updated };
      // Re-index remaining customers on oldRoute
      const remaining = updated
        .filter((c) => c.route === oldRoute)
        .sort((a, b) => a.deliveryOrder - b.deliveryOrder);
      const orderMap = new Map(remaining.map((c, idx) => [c.id, idx + 1]));
      return {
        ...prev,
        customers: updated.map((c) =>
          orderMap.has(c.id) ? { ...c, deliveryOrder: orderMap.get(c.id)! } : c
        ),
      };
    });
    showToast('已将该客户移出本路线', 'info');
  };

  // --- WMS Actions ---
  const addPickScheme = (scheme: Omit<PickScheme, 'id'>) => {
    const rec: PickScheme = { ...scheme, id: `sch-${Date.now()}` };
    setState((prev) => ({ ...prev, pickSchemes: [...prev.pickSchemes, rec] }));
    showToast(`已新增拣货方案「${rec.name}」`);
  };

  const updatePickScheme = (scheme: PickScheme) => {
    setState((prev) => ({
      ...prev,
      pickSchemes: prev.pickSchemes.map((s) => (s.id === scheme.id ? scheme : s)),
    }));
    showToast(`已更新拣货方案「${scheme.name}」`);
  };

  const batchDispatchSalesDocs = (
    docIds: string[],
    priority: PickPriority,
    schemeId: string
  ) => {
    if (docIds.length === 0) return;
    const scheme = state.pickSchemes.find((s) => s.id === schemeId);
    const prodMap = new Map(state.products.map((p) => [p.id, p]));
    const custMap = new Map(state.customers.map((c) => [c.id, c]));
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });

    const newTasks: PickTask[] = [];
    docIds.forEach((docId, idx) => {
      const doc = state.salesDocs.find((d) => d.id === docId);
      if (!doc || doc.wmsSent) return;
      const lines: PickTaskLine[] = [];

      doc.items.forEach((item) => {
        if (scheme?.excludedProductIds.includes(item.productId)) return;
        const prod = prodMap.get(item.productId);
        const bin =
          prod?.binLocation?.trim() ||
          (scheme?.fallbackNoBinZone !== false ? '无货位区' : '未指定');

        if (scheme?.splitCaseLoose) {
          if (item.caseQty > 0) {
            lines.push({
              id: `ptl-${Date.now()}-${idx}-${item.id}-c`,
              productId: item.productId,
              productCode: item.productCode,
              name: item.name,
              packSpec: item.packSpec,
              binLocation: bin,
              unitType: '整件',
              expectedQty: item.caseQty,
              pickedQty: 0,
              shortageQty: 0,
            });
          }
          if (item.looseQty > 0) {
            lines.push({
              id: `ptl-${Date.now()}-${idx}-${item.id}-l`,
              productId: item.productId,
              productCode: item.productCode,
              name: item.name,
              packSpec: item.packSpec,
              binLocation: bin,
              unitType: '散件',
              expectedQty: item.looseQty,
              pickedQty: 0,
              shortageQty: 0,
            });
          }
        } else {
          lines.push({
            id: `ptl-${Date.now()}-${idx}-${item.id}`,
            productId: item.productId,
            productCode: item.productCode,
            name: item.name,
            packSpec: item.packSpec,
            binLocation: bin,
            unitType: item.caseQty > 0 ? '整件' : '散件',
            expectedQty: item.caseQty > 0 ? item.caseQty : item.looseQty,
            pickedQty: 0,
            shortageQty: 0,
          });
        }
      });

      if (scheme?.sortByBin) {
        lines.sort((a, b) => a.binLocation.localeCompare(b.binLocation, 'zh-CN'));
      }

      const seq = String(state.pickTasks.length + newTasks.length + 1).padStart(2, '0');
      newTasks.push({
        id: `pt-${Date.now()}-${idx}`,
        taskNo: `JH${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${seq}`,
        salesDocId: doc.id,
        salesDocNo: doc.docNo,
        customerName: doc.customerName,
        route: custMap.get(doc.customerId)?.route || '未分配路线',
        zone: scheme?.zone || doc.warehouse || '总仓',
        priority,
        status: 'pending',
        assignee: '待领单',
        createdAt: nowStr,
        lines,
      });
    });

    setState((prev) => ({
      ...prev,
      salesDocs: prev.salesDocs.map((d) =>
        docIds.includes(d.id)
          ? {
              ...d,
              wmsSent: true,
              wmsStatus: 'dispatched',
              wmsDispatcher: '调度员',
              wmsDispatchedAt: nowStr,
            }
          : d
      ),
      pickTasks: [...newTasks, ...prev.pickTasks],
    }));
    showToast(`已批量下发 ${newTasks.length} 笔拣货任务，对应销售单已锁定`);
  };

  const assignPickTask = (taskId: string, assignee: string) => {
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        t.id === taskId ? { ...t, assignee } : t
      ),
    }));
    showToast(`已指派给「${assignee}」`);
  };

  const claimPickTask = (taskId: string, pickerName: string) => {
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    const task = state.pickTasks.find((t) => t.id === taskId);
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              assignee: pickerName,
              status: t.status === 'pending' ? 'picking' : t.status,
              startedAt: t.startedAt ?? nowStr,
            }
          : t
      ),
      salesDocs: prev.salesDocs.map((d) =>
        d.id === task?.salesDocId ? { ...d, wmsStatus: 'picking' } : d
      ),
    }));
    showToast(`已领单 ${task?.taskNo ?? ''}，开始拣货`);
  };

  const updatePickTaskLine = (
    taskId: string,
    lineId: string,
    patch: Partial<PickTaskLine>
  ) => {
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              lines: t.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)),
            }
          : t
      ),
    }));
  };

  const finishPickTask = (taskId: string) => {
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    const task = state.pickTasks.find((t) => t.id === taskId);
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        t.id === taskId ? { ...t, status: 'to_check', completedAt: nowStr } : t
      ),
      salesDocs: prev.salesDocs.map((d) =>
        d.id === task?.salesDocId ? { ...d, wmsStatus: 'checking' } : d
      ),
    }));
    showToast(`拣货单 ${task?.taskNo ?? ''} 已完成，送交出货复核`);
  };

  const completeOutboundCheck = (
    taskId: string,
    checkedLines: Array<{ lineId: string; actualQty: number }>,
    toteCodes: string[],
    operator: string,
    note: string
  ) => {
    const task = state.pickTasks.find((t) => t.id === taskId);
    if (!task) return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    const actualMap = new Map(checkedLines.map((c) => [c.lineId, c.actualQty]));

    const totalExpected = task.lines.reduce((s, l) => s + l.expectedQty, 0);
    const totalActual = task.lines.reduce(
      (s, l) => s + (actualMap.get(l.id) ?? l.pickedQty),
      0
    );
    const diffQty = totalActual - totalExpected;
    const seq = String(state.wmsChecks.filter((c) => c.prefix === 'PG').length + 1).padStart(
      2,
      '0'
    );
    const packNo = `PG${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${seq}`;

    const checkRec: WmsCheckRecord = {
      id: `chk-${Date.now()}`,
      checkNo: packNo,
      prefix: 'PG',
      sourceDocNo: task.salesDocNo,
      customerName: task.customerName,
      operator,
      role: '复核',
      createdAt: nowStr,
      totalExpected,
      totalActual,
      diffQty,
      toteCodes,
      status: 'active',
      note: note.trim() || '复核打包入暂存仓',
    };

    const sourceSales = state.salesDocs.find((d) => d.id === task.salesDocId);
    const stagingRec: StagingItem = {
      id: `stg-${Date.now()}`,
      packNo,
      salesDocId: task.salesDocId,
      salesDocNo: task.salesDocNo,
      customerName: task.customerName,
      route: task.route,
      toteCodes,
      totalCases: totalActual,
      packedCases: totalActual,
      stagedCases: totalActual,
      handler: sourceSales?.handler ?? '李业务',
      maker: sourceSales?.maker ?? '林晓',
      remark: note.trim() || sourceSales?.remark || '',
      salesDate: sourceSales?.date ?? new Date().toISOString().slice(0, 10),
      stagedAt: nowStr,
      status: 'staged',
    };

    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        t.id === taskId ? { ...t, status: 'checked', totalBoxes: Math.max(1, toteCodes.length) } : t
      ),
      salesDocs: prev.salesDocs.map((d) =>
        d.id === task.salesDocId
          ? { ...d, wmsStatus: 'staged', wmsDiff: diffQty }
          : d
      ),
      wmsChecks: [checkRec, ...prev.wmsChecks],
      stagingItems: [stagingRec, ...prev.stagingItems],
      toteBoxes: prev.toteBoxes.map((tb) =>
        toteCodes.includes(tb.code)
          ? {
              ...tb,
              status: 'staged',
              boundPackNo: packNo,
              boundCustomer: task.customerName,
              updatedAt: nowStr,
            }
          : tb
      ),
    }));
    showToast(`复核完成，已生成打包单 ${packNo} 并入暂存仓`);
  };

  const voidOutboundCheck = (checkId: string) => {
    const rec = state.wmsChecks.find((c) => c.id === checkId);
    if (!rec || rec.status === 'voided') return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    setState((prev) => ({
      ...prev,
      wmsChecks: prev.wmsChecks.map((c) =>
        c.id === checkId ? { ...c, status: 'voided' } : c
      ),
      stagingItems: prev.stagingItems.filter((s) => s.packNo !== rec.checkNo),
      pickTasks: prev.pickTasks.map((t) =>
        t.salesDocNo === rec.sourceDocNo ? { ...t, status: 'to_check' } : t
      ),
      toteBoxes: prev.toteBoxes.map((tb) =>
        rec.toteCodes.includes(tb.code)
          ? {
              ...tb,
              status: 'idle',
              boundPackNo: undefined,
              boundCustomer: undefined,
              updatedAt: nowStr,
            }
          : tb
      ),
    }));
    showToast(`已作废冲销复核单 ${rec.checkNo}`, 'info');
  };

  const addToteBox = (code: string) => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    if (state.toteBoxes.some((t) => t.code === trimmed)) {
      showToast(`周转箱 ${trimmed} 已存在`, 'warning');
      return;
    }
    const rec: ToteBox = {
      id: `tb-${Date.now()}`,
      code: trimmed,
      status: 'idle',
      updatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
    };
    setState((prev) => ({ ...prev, toteBoxes: [rec, ...prev.toteBoxes] }));
    showToast(`已新增周转箱 ${trimmed}`);
  };

  const recycleToteBox = (toteId: string) => {
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    setState((prev) => ({
      ...prev,
      toteBoxes: prev.toteBoxes.map((tb) =>
        tb.id === toteId
          ? {
              ...tb,
              status: 'idle',
              boundPackNo: undefined,
              boundCustomer: undefined,
              updatedAt: nowStr,
            }
          : tb
      ),
    }));
    showToast('周转箱已回收核销，恢复空闲可用');
  };

  const confirmStagingShip = (stagingId: string, driver: string) => {
    const item = state.stagingItems.find((s) => s.id === stagingId);
    if (!item) return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    setState((prev) => ({
      ...prev,
      stagingItems: prev.stagingItems.map((s) =>
        s.id === stagingId ? { ...s, status: 'shipped', driver: driver || '配送司机' } : s
      ),
      salesDocs: prev.salesDocs.map((d) =>
        d.id === item.salesDocId ? { ...d, wmsStatus: 'delivered' } : d
      ),
      toteBoxes: prev.toteBoxes.map((tb) =>
        item.toteCodes.includes(tb.code)
          ? { ...tb, status: 'in_transit', updatedAt: nowStr }
          : tb
      ),
    }));
    showToast(`打包单 ${item.packNo} 已装车出库`);
  };

  const returnStagingItem = (stagingId: string) => {
    const item = state.stagingItems.find((s) => s.id === stagingId);
    if (!item) return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    setState((prev) => ({
      ...prev,
      stagingItems: prev.stagingItems.map((s) =>
        s.id === stagingId ? { ...s, status: 'returned' } : s
      ),
      toteBoxes: prev.toteBoxes.map((tb) =>
        item.toteCodes.includes(tb.code)
          ? { ...tb, status: 'to_return', updatedAt: nowStr }
          : tb
      ),
    }));
    showToast(`打包单 ${item.packNo} 已标记配送退回`, 'warning');
  };

  const submitReturnCheck = (data: {
    returnDocNo: string;
    customerName: string;
    productId: string;
    expectedQty: number;
    qualifiedQty: number;
    defectiveQty: number;
    operator: string;
    note: string;
  }) => {
    const prod = state.products.find((p) => p.id === data.productId);
    if (!prod) return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    const seq = String(state.wmsChecks.filter((c) => c.prefix === 'RH').length + 1).padStart(
      2,
      '0'
    );
    const checkNo = `RH${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${seq}`;
    const actualTotal = data.qualifiedQty + data.defectiveQty;
    const diffQty = actualTotal - data.expectedQty;

    const checkRec: WmsCheckRecord = {
      id: `chk-${Date.now()}`,
      checkNo,
      prefix: 'RH',
      sourceDocNo: data.returnDocNo,
      customerName: data.customerName,
      operator: data.operator,
      role: '卸货',
      createdAt: nowStr,
      totalExpected: data.expectedQty,
      totalActual: actualTotal,
      diffQty,
      toteCodes: [],
      status: 'active',
      note:
        data.note.trim() ||
        `合格上架 ${data.qualifiedQty}，次品封箱 ${data.defectiveQty}`,
    };

    const newDiffs: ReturnDiffRecord[] = [];
    if (diffQty !== 0 || data.defectiveQty > 0) {
      newDiffs.push({
        id: `rd-${Date.now()}`,
        checkNo,
        returnDocNo: data.returnDocNo,
        customerName: data.customerName,
        productCode: prod.productCode,
        barcode: prod.barcode,
        productName: prod.name,
        warehouseName: prod.defaultWarehouse || '总仓',
        maker: '林晓',
        checker: data.operator,
        expectedQty: data.expectedQty,
        qualifiedQty: data.qualifiedQty,
        defectiveQty: data.defectiveQty,
        diffQty,
        resolution: 'pending',
        stocktakeGenerated: false,
        createdAt: nowStr,
      });
    }

    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === prod.id
          ? {
              ...p,
              stock: p.stock + data.qualifiedQty,
              availableStock: p.availableStock + data.qualifiedQty,
            }
          : p
      ),
      wmsChecks: [checkRec, ...prev.wmsChecks],
      returnDiffs: [...newDiffs, ...prev.returnDiffs],
    }));
    showToast(`退货复核单 ${checkNo} 已提交，合格品已回库`);
  };

  const resolveReturnDiff = (
    diffId: string,
    resolution: ReturnDiffRecord['resolution'],
    note: string
  ) => {
    setState((prev) => ({
      ...prev,
      returnDiffs: prev.returnDiffs.map((d) =>
        d.id === diffId ? { ...d, resolution, resolvedNote: note } : d
      ),
    }));
    showToast('退货差异已定性并回写记录');
  };

  const togglePickerDuty = (pickerName?: string) => {
    setState((prev) => ({
      ...prev,
      pickerOnDuty: !prev.pickerOnDuty,
      currentPickerName: pickerName || prev.currentPickerName,
    }));
  };

  const addWmsWarehouse = (w: Omit<WmsWarehouse, 'id'>) => {
    setState((prev) => ({
      ...prev,
      wmsWarehouses: [...prev.wmsWarehouses, { ...w, id: `wh-${Date.now()}` }],
    }));
    showToast(`已新增仓库「${w.name}」`);
  };

  const deleteWmsWarehouse = (id: string) => {
    setState((prev) => ({
      ...prev,
      wmsWarehouses: prev.wmsWarehouses.filter((w) => w.id !== id),
    }));
  };

  const addWmsZone = (z: Omit<WmsZone, 'id'>) => {
    setState((prev) => ({
      ...prev,
      wmsZones: [...prev.wmsZones, { ...z, id: `zn-${Date.now()}` }],
    }));
    showToast(`已新增分区「${z.name}」`);
  };

  const updateWmsZone = (z: WmsZone) => {
    setState((prev) => ({
      ...prev,
      wmsZones: prev.wmsZones.map((item) => (item.id === z.id ? z : item)),
    }));
  };

  const deleteWmsZone = (id: string) => {
    setState((prev) => ({
      ...prev,
      wmsZones: prev.wmsZones.filter((z) => z.id !== id),
    }));
  };

  const addWmsPicker = (p: Omit<WmsPicker, 'id'>) => {
    setState((prev) => ({
      ...prev,
      wmsPickers: [...prev.wmsPickers, { ...p, id: `pk-${Date.now()}` }],
    }));
    showToast(`已添加拣货员「${p.name}」`);
  };

  const deleteWmsPicker = (id: string) => {
    setState((prev) => ({
      ...prev,
      wmsPickers: prev.wmsPickers.filter((p) => p.id !== id),
    }));
  };

  const addWmsExcluded = (e: Omit<WmsExcludedItem, 'id'>) => {
    setState((prev) => ({
      ...prev,
      wmsExcluded: [...prev.wmsExcluded, { ...e, id: `ex-${Date.now()}` }],
    }));
    showToast(`已加入不参与拣货列表：${e.name}`);
  };

  const deleteWmsExcluded = (id: string) => {
    setState((prev) => ({
      ...prev,
      wmsExcluded: prev.wmsExcluded.filter((x) => x.id !== id),
    }));
  };

  const setTaskReviewStation = (taskIds: string[], station: string) => {
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        taskIds.includes(t.id) ? { ...t, reviewStation: station } : t
      ),
    }));
    showToast(`已分配复核位「${station}」`);
  };

  const pausePickTasks = (taskIds: string[]) => {
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        taskIds.includes(t.id) ? { ...t, paused: true } : t
      ),
    }));
    showToast('已暂停选中拣货任务', 'info');
  };

  const resumePickTasks = (taskIds: string[]) => {
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        taskIds.includes(t.id) ? { ...t, paused: false } : t
      ),
    }));
    showToast('已恢复选中拣货任务');
  };

  const cancelPickTasks = (taskIds: string[]) => {
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        taskIds.includes(t.id) ? { ...t, status: 'voided' } : t
      ),
    }));
    showToast('已取消选中拣货任务', 'warning');
  };

  const batchAssignPickTasks = (taskIds: string[], assignee: string) => {
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        taskIds.includes(t.id) ? { ...t, assignee } : t
      ),
    }));
    showToast(`已批量指派给「${assignee}」`);
  };

  const saveHeldReview = (held: Omit<HeldReviewOrder, 'id' | 'savedAt'>) => {
    const rec: HeldReviewOrder = {
      ...held,
      id: `hrev-${Date.now()}`,
      savedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    };
    setState((prev) => ({ ...prev, heldReviews: [rec, ...prev.heldReviews] }));
    showToast(`复核单 ${held.salesDocNo} 已挂单暂存`, 'info');
  };

  const deleteHeldReview = (id: string) => {
    setState((prev) => ({
      ...prev,
      heldReviews: prev.heldReviews.filter((h) => h.id !== id),
    }));
  };

  const issueCustomerTotes = (
    customerCode: string,
    customerName: string,
    qty: number,
    deliveryNo: string,
    note: string
  ) => {
    if (qty <= 0) return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    setState((prev) => {
      const exists = prev.customerTotes.some((c) => c.customerName === customerName);
      const nextBalances = exists
        ? prev.customerTotes.map((c) =>
            c.customerName === customerName ? { ...c, qty: c.qty + qty } : c
          )
        : [
            { id: `ct-${Date.now()}`, customerCode, customerName, qty },
            ...prev.customerTotes,
          ];
      return {
        ...prev,
        customerTotes: nextBalances,
        customerToteLogs: [
          {
            id: `ctl-${Date.now()}`,
            customerCode,
            customerName,
            type: 'issue',
            qty,
            deliveryNo,
            operator: '仓管小王',
            createdAt: nowStr,
            note,
          },
          ...prev.customerToteLogs,
        ],
      };
    });
    showToast(`已登记向「${customerName}」发出周转箱 ${qty} 个`);
  };

  const recycleCustomerTotes = (
    customerCode: string,
    customerName: string,
    qty: number,
    deliveryNo: string,
    note: string
  ) => {
    if (qty <= 0) return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    setState((prev) => ({
      ...prev,
      customerTotes: prev.customerTotes.map((c) =>
        c.customerName === customerName ? { ...c, qty: Math.max(0, c.qty - qty) } : c
      ),
      customerToteLogs: [
        {
          id: `ctl-${Date.now()}`,
          customerCode,
          customerName,
          type: 'recycle',
          qty,
          deliveryNo,
          operator: '仓管小王',
          createdAt: nowStr,
          note,
        },
        ...prev.customerToteLogs,
      ],
    }));
    showToast(`已登记「${customerName}」回收周转箱 ${qty} 个`);
  };

  const generateStocktakeFromReturnDiff = (diffIds: string[]) => {
    const targets = state.returnDiffs.filter(
      (d) => diffIds.includes(d.id) && !d.stocktakeGenerated
    );
    if (targets.length === 0) {
      showToast('请选择尚未生成盘点单的差异记录', 'warning');
      return;
    }
    const stocktakeNo = `PD${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${String(
      state.stocktakes.length + 1
    ).padStart(2, '0')}`;
    const prodMap = new Map(state.products.map((p) => [p.productCode, p]));
    const stItems = targets.map((d) => {
      const prod = prodMap.get(d.productCode);
      const sysQty = prod?.stock ?? d.expectedQty;
      const actualQty = Math.max(0, sysQty + d.diffQty);
      return {
        productId: prod?.id ?? d.id,
        productCode: d.productCode,
        name: d.productName,
        systemQty: sysQty,
        actualQty,
        diff: d.diffQty,
        costDiff: Number((d.diffQty * (prod?.costPrice ?? 0)).toFixed(2)),
      };
    });
    const newRecord: StocktakeRecord = {
      id: `st-${Date.now()}`,
      createdAt: new Date().toISOString(),
      warehouse: targets[0].warehouseName || '总仓',
      items: stItems,
      totalDiffValue: Number(stItems.reduce((s, i) => s + i.costDiff, 0).toFixed(2)),
      note: `退货复核差异自动生成 (${stocktakeNo})`,
    };
    setState((prev) => ({
      ...prev,
      stocktakes: [newRecord, ...prev.stocktakes],
      returnDiffs: prev.returnDiffs.map((d) =>
        diffIds.includes(d.id)
          ? { ...d, stocktakeGenerated: true, stocktakeNo }
          : d
      ),
    }));
    showToast(`已生成盘点单 ${stocktakeNo} 并同步至库存盘点记录`);
  };

  const batchCompleteReviewDocs = (salesDocNos: string[]) => {
    if (salesDocNos.length === 0) return;
    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        salesDocNos.includes(t.salesDocNo)
          ? {
              ...t,
              status: 'checked',
              lines: t.lines.map((l) => ({
                ...l,
                pickedQty: l.pickedQty || l.expectedQty,
              })),
            }
          : t
      ),
      salesDocs: prev.salesDocs.map((d) =>
        salesDocNos.includes(d.docNo) ? { ...d, wmsStatus: 'staged' } : d
      ),
    }));
    showToast(`已批量完成 ${salesDocNos.length} 笔单据复核`);
  };

  return (
    <AppContext.Provider
      value={{
        ...state,
        activeTab,
        setActiveTab,
        inventorySubTab,
        setInventorySubTab,
        masterSubTab,
        setMasterSubTab,
        quickActionSignal,
        triggerQuickApp,
        toggleQuickApp,
        updateProductImage,
        reorderRouteCustomers,
        createDeliveryRoute,
        deleteDeliveryRoute,
        assignCustomersToRoute,
        removeCustomerFromRoute,
        lowStockCount,
        pendingWmsCount,
        overdueOrderRequests,
        setUserRole,
        pendingFinancePreset,
        setPendingFinancePreset,
        pendingPurchasePreset,
        setPendingPurchasePreset,
        masterSupplierSearch,
        setMasterSupplierSearch,
        jumpToMasterSupplier,
        addOrderRequest,
        confirmOrderRequest,
        startOrderPrepaymentConfirm,
        settleDocumentCredit,
        rejectOrderRequest,
        jumpToPurchaseFromOrder,
        toasts,
        showToast,
        toggleSound,
        addProduct,
        updateProduct,
        deleteProduct,
        importProducts,
        savePurchaseDoc,
        updatePurchaseStatus,
        saveSalesDoc,
        updateSalesStatus,
        addFinanceRecord,
        addSupplier,
        updateSupplier,
        addCustomer,
        updateCustomer,
        submitStocktake,
        submitTransfer,
        addPickScheme,
        updatePickScheme,
        batchDispatchSalesDocs,
        assignPickTask,
        claimPickTask,
        updatePickTaskLine,
        finishPickTask,
        completeOutboundCheck,
        voidOutboundCheck,
        addToteBox,
        recycleToteBox,
        confirmStagingShip,
        returnStagingItem,
        submitReturnCheck,
        resolveReturnDiff,
        togglePickerDuty,
        addWmsWarehouse,
        deleteWmsWarehouse,
        addWmsZone,
        updateWmsZone,
        deleteWmsZone,
        addWmsPicker,
        deleteWmsPicker,
        addWmsExcluded,
        deleteWmsExcluded,
        setTaskReviewStation,
        pausePickTasks,
        resumePickTasks,
        cancelPickTasks,
        batchAssignPickTasks,
        saveHeldReview,
        deleteHeldReview,
        issueCustomerTotes,
        recycleCustomerTotes,
        generateStocktakeFromReturnDiff,
        batchCompleteReviewDocs,
        resetDemoData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
