import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
  BillLineItem,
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
import { getTodayStr } from '../utils/dateHelper';
import { parsePackSize } from '../utils/xlsxHelper';

function nextUid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function nextDocSeq(docs: Array<{ docNo: string }>, prefixWithDate: string): string {
  const maxSeq = docs.reduce((max, d) => {
    if (!d.docNo.startsWith(prefixWithDate)) return max;
    const tail = Number(d.docNo.slice(prefixWithDate.length));
    return Number.isFinite(tail) && tail > max ? tail : max;
  }, 0);
  return `${prefixWithDate}${String(maxSeq + 1).padStart(2, '0')}`;
}

function nextPgNo(
  wmsChecks: WmsCheckRecord[],
  stagingItems: StagingItem[],
  todayCompact: string
): string {
  return nextDocSeq(
    [
      ...wmsChecks.map((c) => ({ docNo: c.checkNo })),
      ...stagingItems.map((s) => ({ docNo: s.packNo })),
    ],
    `PG${todayCompact}`
  );
}

export function getPurchaseUnpaid(d: PurchaseDocument): number {
  return Number(
    Math.max(
      0,
      d.totalAmount - d.paidAmount - (d.prepaidUsed ?? 0) - (d.creditOffsetAmount ?? 0)
    ).toFixed(2)
  );
}

export function getSalesUnpaid(d: SalesDocument): number {
  return Number(
    Math.max(0, d.totalAmount - d.receivedAmount - (d.creditOffsetAmount ?? 0)).toFixed(2)
  );
}

type Allocation = { docId: string; amount: number };

function allocatePurchaseFifo(
  docs: PurchaseDocument[],
  supplierId: string,
  amount: number,
  targetField: 'cash' | 'creditOffset' = 'cash'
): { docs: PurchaseDocument[]; allocations: Allocation[] } {
  if (amount <= 0.009) return { docs, allocations: [] };
  const candidates = docs
    .filter(
      (d) =>
        d.supplierId === supplierId &&
        d.status === 'completed' &&
        d.docType === 'inbound' &&
        getPurchaseUnpaid(d) > 0.009
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.docNo.localeCompare(b.docNo));

  let remain = amount;
  const allocMap = new Map<string, number>();
  for (const d of candidates) {
    if (remain <= 0.009) break;
    const apply = Number(Math.min(getPurchaseUnpaid(d), remain).toFixed(2));
    if (apply > 0) {
      allocMap.set(d.id, apply);
      remain = Number((remain - apply).toFixed(2));
    }
  }
  if (allocMap.size === 0) return { docs, allocations: [] };
  const nextDocs = docs.map((d) => {
    const apply = allocMap.get(d.id);
    if (!apply) return d;
    const newPaid =
      targetField === 'cash' ? Number((d.paidAmount + apply).toFixed(2)) : d.paidAmount;
    const newOffset =
      targetField === 'creditOffset'
        ? Number(((d.creditOffsetAmount ?? 0) + apply).toFixed(2))
        : (d.creditOffsetAmount ?? 0);
    const settled = newPaid + (d.prepaidUsed ?? 0) + newOffset;
    return {
      ...d,
      paidAmount: newPaid,
      creditOffsetAmount: newOffset > 0 ? newOffset : d.creditOffsetAmount,
      settlementMode: (settled >= d.totalAmount - 0.009 ? 'paid' : 'partial') as 'paid' | 'partial',
    };
  });
  return {
    docs: nextDocs,
    allocations: Array.from(allocMap.entries()).map(([docId, amt]) => ({ docId, amount: amt })),
  };
}

function allocateSalesFifo(
  docs: SalesDocument[],
  customerId: string,
  amount: number,
  targetField: 'cash' | 'creditOffset' = 'cash'
): { docs: SalesDocument[]; allocations: Allocation[] } {
  if (amount <= 0.009) return { docs, allocations: [] };
  const candidates = docs
    .filter(
      (d) =>
        d.customerId === customerId &&
        d.status === 'completed' &&
        d.docType !== 'return' &&
        getSalesUnpaid(d) > 0.009
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.docNo.localeCompare(b.docNo));

  let remain = amount;
  const allocMap = new Map<string, number>();
  for (const d of candidates) {
    if (remain <= 0.009) break;
    const apply = Number(Math.min(getSalesUnpaid(d), remain).toFixed(2));
    if (apply > 0) {
      allocMap.set(d.id, apply);
      remain = Number((remain - apply).toFixed(2));
    }
  }
  if (allocMap.size === 0) return { docs, allocations: [] };
  const nextDocs = docs.map((d) => {
    const apply = allocMap.get(d.id);
    if (!apply) return d;
    const newReceived =
      targetField === 'cash' ? Number((d.receivedAmount + apply).toFixed(2)) : d.receivedAmount;
    const newOffset =
      targetField === 'creditOffset'
        ? Number(((d.creditOffsetAmount ?? 0) + apply).toFixed(2))
        : (d.creditOffsetAmount ?? 0);
    const settled = newReceived + newOffset;
    return {
      ...d,
      receivedAmount: newReceived,
      creditOffsetAmount: newOffset > 0 ? newOffset : d.creditOffsetAmount,
      settlementMode: (settled >= d.totalAmount - 0.009 ? 'paid' : 'partial') as 'paid' | 'partial',
    };
  });
  return {
    docs: nextDocs,
    allocations: Array.from(allocMap.entries()).map(([docId, amt]) => ({ docId, amount: amt })),
  };
}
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
  voidFinanceRecord: (recordId: string) => void;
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

  const storageAlertedRef = useRef(false);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      storageAlertedRef.current = false;
    } catch {
      showToast('本地存储空间已满，当前更改未能保存，请清理图片或导出备份', 'error');
      if (!storageAlertedRef.current) {
        storageAlertedRef.current = true;
        window.alert(
          '本地存储空间已满，当前更改未能保存！请立即导出备份或清理商品图片，切勿继续开单以免刷新后丢单。'
        );
      }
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
        return {
          ...prev,
          products: items.map((item) => {
            const wh = normalizeWh(item.defaultWarehouse);
            const ws = getWarehouseStocks({ ...item, defaultWarehouse: wh });
            const total = sumWhStocks(ws);
            return { ...item, defaultWarehouse: wh, warehouseStocks: ws, stock: total, availableStock: total };
          }),
        };
      }
      const existingByCode = new Map(prev.products.map((p) => [p.productCode, p]));
      items.forEach((item) => {
        const hit = existingByCode.get(item.productCode);
        const wh = normalizeWh(item.defaultWarehouse || hit?.defaultWarehouse);
        if (hit) {
          existingByCode.set(item.productCode, {
            ...item,
            id: hit.id,
            defaultWarehouse: wh,
            packSpec: item.packSpec && item.packSpec !== '1x1' ? item.packSpec : hit.packSpec,
            warehouseStocks: hit.warehouseStocks,
            stock: hit.stock,
            availableStock: hit.availableStock,
            costPrice: hit.costPrice,
            wholesaleCasePrice: hit.wholesaleCasePrice,
            wholesaleLoosePrice: hit.wholesaleLoosePrice,
            minStock: hit.minStock,
            imageUrl: item.imageUrl || hit.imageUrl,
          });
        } else {
          const ws = getWarehouseStocks({ ...item, defaultWarehouse: wh });
          const total = sumWhStocks(ws);
          existingByCode.set(item.productCode, {
            ...item,
            defaultWarehouse: wh,
            warehouseStocks: ws,
            stock: total,
            availableStock: total,
          });
        }
      });
      return { ...prev, products: Array.from(existingByCode.values()) };
    });
    showToast(
      mode === 'merge'
        ? `成功更新 ${items.length} 条商品资料（已有商品已锁定保留当前分仓库存与成本价）`
        : `成功导入 ${items.length} 条商品数据（已保留原 22 列字段与分仓库存/图片）`
    );
  };

  const mergeDuplicateLines = (items: BillLineItem[]): BillLineItem[] => {
    const map = new Map<string, BillLineItem>();
    for (const item of items) {
      const key = `${item.productId}::${item.loosePrice}::${item.discount}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { ...item });
      } else {
        const totalUnits =
          (existing.caseQty + item.caseQty) * (existing.packSize || 1) +
          existing.looseQty +
          item.looseQty;
        const ps = existing.packSize || 1;
        const mergedCase = ps > 1 ? Math.floor(totalUnits / ps) : totalUnits;
        const mergedLoose = ps > 1 ? totalUnits % ps : 0;
        const mergedAmount = Number((existing.amount + item.amount).toFixed(2));
        const mergedDiscount = Number((existing.discountAmount + item.discountAmount).toFixed(2));
        map.set(key, {
          ...existing,
          caseQty: mergedCase,
          looseQty: mergedLoose,
          amount: mergedAmount,
          discountAmount: mergedDiscount,
        });
      }
    }
    return Array.from(map.values());
  };

  const savePurchaseDoc = (doc: PurchaseDocument) => {
    const cleanItems = mergeDuplicateLines(doc.items);
    const cleanDoc: PurchaseDocument = {
      ...doc,
      items: cleanItems,
      totalCases: cleanItems.reduce((s, i) => s + i.caseQty, 0),
      totalLooseQty: cleanItems.reduce((s, i) => s + i.caseQty * i.packSize + i.looseQty, 0),
      totalAmount: Number(cleanItems.reduce((s, i) => s + i.amount, 0).toFixed(2)),
    };
    setState((prev) => {
      const existing = prev.purchaseDocs.find((d) => d.id === cleanDoc.id);
      if (existing && (existing.status === 'completed' || existing.status === 'voided')) {
        return prev;
      }
      const nextDocs = existing
        ? prev.purchaseDocs.map((d) => (d.id === cleanDoc.id ? cleanDoc : d))
        : [cleanDoc, ...prev.purchaseDocs];
      return { ...prev, purchaseDocs: nextDocs };
    });
    showToast(`已保存单据 ${cleanDoc.docNo}`);
  };

  const updatePurchaseStatus = (docId: string, nextStatus: DocStatus) => {
    const preTarget = state.purchaseDocs.find((d) => d.id === docId);
    if (preTarget) {
      if (preTarget.status === nextStatus) return;
      if (preTarget.status === 'completed' || preTarget.status === 'voided') {
        showToast('已过账或已作废的单据不可再变更状态', 'warning');
        return;
      }
      if (preTarget.docType === 'order' && nextStatus === 'completed') {
        showToast('订货单不能直接入库，请生成采购进货单', 'warning');
        return;
      }
    }

    setState((prev) => {
      const target = prev.purchaseDocs.find((d) => d.id === docId);
      if (!target || target.status === nextStatus) return prev;
      if (target.status === 'completed' || target.status === 'voided') return prev;
      if (target.docType === 'order' && nextStatus === 'completed') {
        return prev;
      }

      let nextProducts = prev.products;
      let nextSuppliers = prev.suppliers;
      let nextOrderRequests = prev.orderRequests;
      let nextFinanceRecords = prev.financeRecords;
      let actualPrepayUsed = Math.max(0, target.prepaidUsed ?? 0);
      let creditOffset = 0;

      // Completing an inbound/return updates warehouse stock, unified cost (with discount & negative-stock circuit breaker), supplier payable, and cash flow
      if (nextStatus === 'completed') {
        const sign = target.docType === 'return' ? -1 : 1;
        const targetWh = normalizeWh(target.warehouse);

        // Aggregate duplicate product lines in the same document
        const aggMap = new Map<
          string,
          { deltaUnits: number; totalAmount: number; lastLine: (typeof target.items)[number] }
        >();
        for (const item of target.items) {
          const units = (item.caseQty * item.packSize + item.looseQty) * sign;
          const prevAgg = aggMap.get(item.productId);
          if (prevAgg) {
            aggMap.set(item.productId, {
              deltaUnits: prevAgg.deltaUnits + units,
              totalAmount: prevAgg.totalAmount + item.amount,
              lastLine: item,
            });
          } else {
            aggMap.set(item.productId, {
              deltaUnits: units,
              totalAmount: item.amount,
              lastLine: item,
            });
          }
        }

        nextProducts = prev.products.map((p) => {
          const agg = aggMap.get(p.id);
          if (!agg) return p;
          const line = agg.lastLine;
          const deltaUnits = agg.deltaUnits;
          const ws = { ...getWarehouseStocks(p) };
          const prevTotalStock = sumWhStocks(ws);
          ws[targetWh] = (ws[targetWh] ?? 0) + deltaUnits;
          const nextTotalStock = sumWhStocks(ws);

          // Unified company cost with discount & negative-stock circuit breaker
          let nextCostPrice = p.costPrice;
          let returnCostPrice = p.costPrice;
          if (target.docType === 'return' && prevTotalStock > 0 && nextTotalStock > 0) {
            const remainingValue = prevTotalStock * p.costPrice - agg.totalAmount;
            if (remainingValue > 0) {
              returnCostPrice = Number((remainingValue / nextTotalStock).toFixed(4));
            }
          }
          let rawIncomingUnitCost = p.latestLooseCost;
          let effectiveUnitCost = p.latestLooseCost;
          let isExplicitFreebie = false;
          if (target.docType === 'inbound' && deltaUnits > 0) {
            isExplicitFreebie =
              agg.totalAmount === 0 && (line.discount === 0 || line.loosePrice === 0);
            rawIncomingUnitCost = isExplicitFreebie
              ? 0
              : agg.totalAmount > 0
                ? agg.totalAmount / deltaUnits
                : line.loosePrice > 0
                  ? line.loosePrice
                  : p.costPrice;
            effectiveUnitCost = Number(rawIncomingUnitCost.toFixed(4));
            if (prevTotalStock <= 0 || nextTotalStock <= 0) {
              nextCostPrice = effectiveUnitCost;
            } else {
              nextCostPrice = Number(
                (
                  (prevTotalStock * p.costPrice + deltaUnits * rawIncomingUnitCost) /
                  nextTotalStock
                ).toFixed(4)
              );
            }
          }

          if (target.docType === 'inbound') {
            const caseUnitCost = Number((rawIncomingUnitCost * (line.packSize || 1)).toFixed(2));
            return {
              ...p,
              warehouseStocks: ws,
              stock: nextTotalStock,
              availableStock: nextTotalStock,
              costPrice: nextCostPrice,
              lastDate: target.date,
              lastCasePrice: isExplicitFreebie ? p.lastCasePrice : caseUnitCost,
              lastLoosePrice: isExplicitFreebie ? p.lastLoosePrice : effectiveUnitCost,
              latestCaseCost: isExplicitFreebie ? p.latestCaseCost : caseUnitCost,
              latestLooseCost: isExplicitFreebie ? p.latestLooseCost : effectiveUnitCost,
              lastQty: line.caseQty || line.looseQty,
            };
          }

          return {
            ...p,
            warehouseStocks: ws,
            stock: nextTotalStock,
            availableStock: nextTotalStock,
            costPrice: returnCostPrice,
          };
        });
        if (target.docType === 'inbound') {
          const linkedIds = new Set(target.linkedOrderRequestIds ?? []);
          const inboundUnits = new Map<string, number>();
          for (const it of target.items) {
            inboundUnits.set(
              it.productId,
              (inboundUnits.get(it.productId) ?? 0) + it.caseQty * (it.packSize || 1) + it.looseQty
            );
          }
          const remainUnits = new Map(inboundUnits);
          const sortedReqs = [...prev.orderRequests].sort((a, b) =>
            a.requestedAt.localeCompare(b.requestedAt)
          );
          const updatedReqMap = new Map<string, OrderRequest>();
          for (const req of sortedReqs) {
            if (req.status !== 'confirmed') continue;
            const matched =
              linkedIds.size > 0
                ? linkedIds.has(req.id)
                : req.supplierId === target.supplierId && (remainUnits.get(req.productId) ?? 0) > 0;
            if (!matched) continue;
            const need = Math.max(
              0,
              req.caseQty * (req.packSize || 1) + req.looseQty - (req.receivedUnits ?? 0)
            );
            const avail = remainUnits.get(req.productId) ?? 0;
            const take = Math.min(need, avail);
            remainUnits.set(req.productId, avail - take);
            const received = (req.receivedUnits ?? 0) + take;
            const done = received >= req.caseQty * (req.packSize || 1) + req.looseQty;
            updatedReqMap.set(req.id, {
              ...req,
              receivedUnits: received,
              status: done ? 'received' : 'confirmed',
              linkedPurchaseDocNo: target.docNo,
            });
          }
          nextOrderRequests = prev.orderRequests.map((req) => updatedReqMap.get(req.id) ?? req);
        }

        const sup = prev.suppliers.find((s) => s.id === target.supplierId);
        const availPrepay = sup?.prepaidBalance ?? 0;
        actualPrepayUsed =
          target.docType === 'inbound'
            ? Number(Math.min(availPrepay, actualPrepayUsed, target.totalAmount).toFixed(2))
            : 0;

        const rawUnpaid = Number((target.totalAmount - target.paidAmount - actualPrepayUsed).toFixed(2));
        if (target.docType === 'inbound' && (sup?.payableBalance ?? 0) < -0.009 && rawUnpaid > 0.009) {
          creditOffset = Number(Math.min(Math.abs(sup!.payableBalance), rawUnpaid).toFixed(2));
        }
        const debtDelta =
          target.docType === 'return'
            ? Number((-(target.totalAmount - target.paidAmount)).toFixed(2))
            : rawUnpaid;
        nextSuppliers = prev.suppliers.map((s) =>
          s.id === target.supplierId
            ? {
                ...s,
                payableBalance: Number((s.payableBalance + debtDelta).toFixed(2)),
                prepaidBalance: Number(Math.max(0, s.prepaidBalance - actualPrepayUsed).toFixed(2)),
              }
            : s
        );

        // Record cash/partial payment or refund into FinanceRecord ledger
        if (target.paidAmount > 0 && (target.docType === 'inbound' || target.docType === 'return')) {
          const today = getTodayStr();
          const isReturn = target.docType === 'return';
          const prefix = isReturn ? 'TK' : 'FK';
          const finNo = nextDocSeq(prev.financeRecords, `${prefix}${today.replace(/-/g, '')}`);
          nextFinanceRecords = [
            {
              id: nextUid('fin'),
              docNo: finNo,
              type: isReturn ? 'supplier_refund' : 'supplier_pay',
              partnerId: target.supplierId,
              partnerName: target.supplierName,
              date: target.date || today,
              amount: target.paidAmount,
              method: 'transfer',
              handler: target.handler || '采购员',
              remark: isReturn
                ? `采购退货单 ${target.docNo} 供应商退现`
                : `进货单 ${target.docNo} 实付货款`,
              linkedDocId: target.id,
              linkedDocNo: target.docNo,
            },
            ...nextFinanceRecords,
          ];
        }
      }

      let nextPurchaseDocs = prev.purchaseDocs.map((d) => {
        if (d.id !== docId) return d;
        const nextCreditOffset =
          nextStatus === 'completed' && d.docType === 'inbound' ? creditOffset : d.creditOffsetAmount;
        const settledTotal = Number(
          (d.paidAmount + actualPrepayUsed + (nextCreditOffset ?? 0)).toFixed(2)
        );
        const nextSettlementMode: PurchaseDocument['settlementMode'] =
          nextStatus === 'completed' && d.docType === 'inbound'
            ? settledTotal >= d.totalAmount - 0.009
              ? 'paid'
              : settledTotal > 0.009
                ? 'partial'
                : 'credit'
            : d.settlementMode;
        return {
          ...d,
          status: nextStatus,
          creditOffsetAmount: nextCreditOffset,
          prepaidUsed: nextStatus === 'completed' ? actualPrepayUsed : d.prepaidUsed,
          settlementMode: nextSettlementMode,
          auditor:
            nextStatus === 'audited' || nextStatus === 'completed'
              ? d.auditor || '张经理'
              : nextStatus === 'draft'
                ? ''
                : d.auditor,
        };
      });
      if (nextStatus === 'completed' && target.docType === 'return') {
        const returnCredit = Number(Math.max(0, target.totalAmount - target.paidAmount).toFixed(2));
        nextPurchaseDocs = allocatePurchaseFifo(nextPurchaseDocs, target.supplierId, returnCredit, 'creditOffset').docs;
      }

      return {
        ...prev,
        products: nextProducts,
        suppliers: nextSuppliers,
        orderRequests: nextOrderRequests,
        financeRecords: nextFinanceRecords,
        purchaseDocs: nextPurchaseDocs,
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
    const cleanItems = mergeDuplicateLines(doc.items);
    const totalAmount = Number(cleanItems.reduce((s, i) => s + i.amount, 0).toFixed(2));
    const totalCost = Number(
      cleanItems
        .reduce((s, i) => s + (i.caseQty * i.packSize + i.looseQty) * i.costPrice, 0)
        .toFixed(2)
    );
    const cleanDoc: SalesDocument = {
      ...doc,
      items: cleanItems,
      totalCases: cleanItems.reduce((s, i) => s + i.caseQty, 0),
      totalLooseQty: cleanItems.reduce((s, i) => s + i.caseQty * i.packSize + i.looseQty, 0),
      totalAmount,
      totalCost,
      profit: Number((totalAmount - totalCost).toFixed(2)),
    };
    setState((prev) => {
      const existing = prev.salesDocs.find((d) => d.id === cleanDoc.id);
      if (existing && (existing.status === 'completed' || existing.status === 'voided')) {
        return prev;
      }
      const mergedDoc: SalesDocument = existing
        ? {
            ...cleanDoc,
            returnPostedProductIds: existing.returnPostedProductIds,
            wmsSent: existing.wmsSent,
            wmsStatus: existing.wmsStatus,
            wmsDispatcher: existing.wmsDispatcher,
            wmsDispatchedAt: existing.wmsDispatchedAt,
            wmsDiff: existing.wmsDiff,
          }
        : cleanDoc;
      const nextDocs = existing
        ? prev.salesDocs.map((d) => (d.id === cleanDoc.id ? mergedDoc : d))
        : [mergedDoc, ...prev.salesDocs];
      return { ...prev, salesDocs: nextDocs };
    });
    showToast(`已保存销售单据 ${cleanDoc.docNo}`);
  };

  const applySalesCompletion = (
    prev: PersistedState,
    docId: string,
    nextStatus: DocStatus
  ): PersistedState => {
    const target = prev.salesDocs.find((d) => d.id === docId);
    if (!target || target.status === nextStatus) return prev;
    if (target.status === 'completed' || target.status === 'voided') return prev;
    if (target.docType === 'order' && nextStatus === 'completed') {
      return prev;
    }

    let nextProducts = prev.products;
    let nextCustomers = prev.customers;
    let nextCustomerPrices = prev.customerPrices;
    let nextFinanceRecords = prev.financeRecords;
    let refreshedItems = target.items;
    let refreshedTotalCost = target.totalCost;
    let refreshedProfit = target.profit;
    let creditOffset = 0;

    if (nextStatus === 'completed') {
      const sign = target.docType === 'return' ? 1 : -1;
      const targetWh = normalizeWh(target.warehouse);
      const postedIds = new Set(target.returnPostedProductIds ?? []);

      // Aggregate duplicate product lines (skipping lines already posted by WMS return check)
      const aggDeltaMap = new Map<string, number>();
      for (const item of target.items) {
        if (target.docType === 'return' && postedIds.has(item.productId)) continue;
        const units = (item.caseQty * item.packSize + item.looseQty) * sign;
        aggDeltaMap.set(item.productId, (aggDeltaMap.get(item.productId) ?? 0) + units);
      }

      const prodLookup = new Map(prev.products.map((p) => [p.id, p]));
      refreshedItems = target.items.map((item) => {
        const latestProd = prodLookup.get(item.productId);
        return latestProd ? { ...item, costPrice: latestProd.costPrice } : item;
      });
      refreshedTotalCost = Number(
        refreshedItems
          .reduce((s, i) => s + (i.caseQty * i.packSize + i.looseQty) * i.costPrice, 0)
          .toFixed(2)
      );
      refreshedProfit = Number((target.totalAmount - refreshedTotalCost).toFixed(2));

      if (aggDeltaMap.size > 0) {
        nextProducts = prev.products.map((p) => {
          const deltaUnits = aggDeltaMap.get(p.id);
          if (!deltaUnits) return p;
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
      }

      const cus = prev.customers.find((c) => c.id === target.customerId);
      const rawUnpaid = Number((target.totalAmount - target.receivedAmount).toFixed(2));
      if (target.docType !== 'return' && (cus?.receivableBalance ?? 0) < -0.009 && rawUnpaid > 0.009) {
        creditOffset = Number(Math.min(Math.abs(cus!.receivableBalance), rawUnpaid).toFixed(2));
      }
      const debtDelta =
        (target.totalAmount - target.receivedAmount) * (target.docType === 'return' ? -1 : 1);
      nextCustomers = prev.customers.map((c) =>
        c.id === target.customerId
          ? {
              ...c,
              receivableBalance: Number((c.receivableBalance + debtDelta).toFixed(2)),
            }
          : c
      );

      // Write cash/partial receipt or customer refund into FinanceRecord ledger
      if (target.receivedAmount > 0) {
        const today = getTodayStr();
        const isReturn = target.docType === 'return';
        const prefix = isReturn ? 'XT' : 'SK';
        const finNo = nextDocSeq(prev.financeRecords, `${prefix}${today.replace(/-/g, '')}`);
        nextFinanceRecords = [
          {
            id: nextUid('fin'),
            docNo: finNo,
            type: isReturn ? 'customer_refund' : 'customer_receive',
            partnerId: target.customerId,
            partnerName: target.customerName,
            date: target.date || today,
            amount: target.receivedAmount,
            method: target.paymentMethod || 'transfer',
            handler: target.handler || '收银/业务员',
            remark: isReturn
              ? `销售退货单 ${target.docNo} 退现给客户`
              : target.customerId === 'retail-walkin'
                ? `零售单 ${target.docNo} 现结收款`
                : `销售单 ${target.docNo} 实收货款`,
            linkedDocId: target.id,
            linkedDocNo: target.docNo,
          },
          ...nextFinanceRecords,
        ];
      }

      // Record customer-specific last wholesale price when outbound completes (skip 0-amount freebies)
      if (target.docType !== 'return' && target.customerId && target.customerId !== 'retail-walkin') {
        const priceMap = new Map(
          prev.customerPrices.map((cp) => [`${cp.customerId}::${cp.productId}`, cp])
        );
        target.items.forEach((line) => {
          if (line.amount <= 0) return;
          const unitP = line.loosePrice;
          const key = `${target.customerId}::${line.productId}`;
          priceMap.set(key, {
            customerId: target.customerId,
            productId: line.productId,
            casePrice:
              line.casePrice > 0
                ? line.casePrice
                : Number((unitP * (line.packSize || 1)).toFixed(2)),
            loosePrice: unitP,
            lastDate: target.date,
            docNo: target.docNo,
          });
        });
        nextCustomerPrices = Array.from(priceMap.values());
      }
    }

    const allReturnProdIds =
      nextStatus === 'completed' && target.docType === 'return'
        ? Array.from(new Set([...(target.returnPostedProductIds ?? []), ...target.items.map((i) => i.productId)]))
        : target.returnPostedProductIds;

    let nextSalesDocs = prev.salesDocs.map((d) => {
      if (d.id !== docId) return d;
      const nextCreditOffset =
        nextStatus === 'completed' && d.docType !== 'return' ? creditOffset : d.creditOffsetAmount;
      const settledTotal = Number((d.receivedAmount + (nextCreditOffset ?? 0)).toFixed(2));
      const nextSettlementMode: SalesDocument['settlementMode'] =
        nextStatus === 'completed' && d.docType !== 'return'
          ? settledTotal >= d.totalAmount - 0.009
            ? 'paid'
            : settledTotal > 0.009
              ? 'partial'
              : 'credit'
          : d.settlementMode;
      return {
        ...d,
        items: refreshedItems,
        totalCost: refreshedTotalCost,
        profit: refreshedProfit,
        creditOffsetAmount: nextCreditOffset,
        settlementMode: nextSettlementMode,
        status: nextStatus,
        returnPostedProductIds: allReturnProdIds,
        auditor:
          nextStatus === 'audited' || nextStatus === 'completed'
            ? d.auditor || '张经理'
            : nextStatus === 'draft'
              ? ''
              : d.auditor,
      };
    });
    if (nextStatus === 'completed' && target.docType === 'return') {
      const returnCredit = Number(
        Math.max(0, target.totalAmount - target.receivedAmount).toFixed(2)
      );
      nextSalesDocs = allocateSalesFifo(nextSalesDocs, target.customerId, returnCredit, 'creditOffset').docs;
    }

    return {
      ...prev,
      products: nextProducts,
      customers: nextCustomers,
      customerPrices: nextCustomerPrices,
      financeRecords: nextFinanceRecords,
      salesDocs: nextSalesDocs,
    };
  };

  const updateSalesStatus = (docId: string, nextStatus: DocStatus) => {
    const preTarget = state.salesDocs.find((d) => d.id === docId);
    if (preTarget) {
      if (preTarget.status === nextStatus) return;
      if (preTarget.status === 'completed' || preTarget.status === 'voided') {
        showToast('已过账或已作废的单据不可再变更状态', 'warning');
        return;
      }
      if (preTarget.docType === 'order' && nextStatus === 'completed') {
        showToast('订货单不能直接出库，请生成销售出仓单', 'warning');
        return;
      }
    }

    setState((prev) => applySalesCompletion(prev, docId, nextStatus));

    const labelMap: Record<DocStatus, string> = {
      draft: '草稿',
      audited: '已审核',
      completed: '已完成出库并更新库存与客户应收',
      voided: '已作废',
    };
    showToast(`销售单状态已更新：${labelMap[nextStatus]}`);
  };

  const addFinanceRecord = (rec: Omit<FinanceRecord, 'id' | 'docNo'>) => {
    // Pre-validate refunds to avoid overpayment
    if (rec.type === 'supplier_refund') {
      const sup = state.suppliers.find((s) => s.id === rec.partnerId);
      const limit =
        rec.refundSource === 'prepaid' ? sup?.prepaidBalance ?? 0 : Math.abs(Math.min(0, sup?.payableBalance ?? 0));
      if (rec.amount > limit + 0.009) {
        showToast(`退款金额不能超过可退余额 ¥${limit.toFixed(2)}`, 'warning');
        return;
      }
    }
    if (rec.type === 'customer_refund') {
      const cus = state.customers.find((c) => c.id === rec.partnerId);
      const limit = Math.abs(Math.min(0, cus?.receivableBalance ?? 0));
      if (rec.amount > limit + 0.009) {
        showToast(`退还金额不能超过多收余额 ¥${limit.toFixed(2)}`, 'warning');
        return;
      }
    }
    let createdDocNo = '';
    setState((prev) => {
      const today = rec.date || getTodayStr();
      const prefix =
        rec.type === 'supplier_pay'
          ? 'FK'
          : rec.type === 'supplier_prepay'
            ? 'YF'
            : rec.type === 'supplier_refund'
              ? 'TK'
              : rec.type === 'customer_refund'
                ? 'XT'
                : 'SK';
      const docNo = nextDocSeq(prev.financeRecords, `${prefix}${today.replace(/-/g, '')}`);
      createdDocNo = docNo;
      const record: FinanceRecord = { ...rec, id: nextUid('fin'), docNo, status: 'active' };

      let nextSuppliers = prev.suppliers;
      let nextCustomers = prev.customers;
      let nextPurchaseDocs = prev.purchaseDocs;
      let nextSalesDocs = prev.salesDocs;

      if (rec.type === 'supplier_pay') {
        nextSuppliers = prev.suppliers.map((s) =>
          s.id === rec.partnerId
            ? { ...s, payableBalance: Number((s.payableBalance - rec.amount).toFixed(2)) }
            : s
        );
        const res = allocatePurchaseFifo(prev.purchaseDocs, rec.partnerId, rec.amount);
        nextPurchaseDocs = res.docs;
        record.allocations = res.allocations;
      } else if (rec.type === 'supplier_prepay') {
        nextSuppliers = prev.suppliers.map((s) =>
          s.id === rec.partnerId
            ? { ...s, prepaidBalance: Number((s.prepaidBalance + rec.amount).toFixed(2)) }
            : s
        );
      } else if (rec.type === 'supplier_refund') {
        nextSuppliers = prev.suppliers.map((s) => {
          if (s.id !== rec.partnerId) return s;
          return rec.refundSource === 'prepaid'
            ? { ...s, prepaidBalance: Number(Math.max(0, s.prepaidBalance - rec.amount).toFixed(2)) }
            : { ...s, payableBalance: Number((s.payableBalance + rec.amount).toFixed(2)) };
        });
      } else if (rec.type === 'customer_receive') {
        nextCustomers = prev.customers.map((c) =>
          c.id === rec.partnerId
            ? { ...c, receivableBalance: Number((c.receivableBalance - rec.amount).toFixed(2)) }
            : c
        );
        const res = allocateSalesFifo(prev.salesDocs, rec.partnerId, rec.amount);
        nextSalesDocs = res.docs;
        record.allocations = res.allocations;
      } else if (rec.type === 'customer_refund') {
        nextCustomers = prev.customers.map((c) =>
          c.id === rec.partnerId
            ? { ...c, receivableBalance: Number((c.receivableBalance + rec.amount).toFixed(2)) }
            : c
        );
      }

      return {
        ...prev,
        suppliers: nextSuppliers,
        customers: nextCustomers,
        purchaseDocs: nextPurchaseDocs,
        salesDocs: nextSalesDocs,
        financeRecords: [record, ...prev.financeRecords],
      };
    });
    showToast(`已登记往来单据 ${createdDocNo}（¥${rec.amount.toFixed(2)}）`);
  };

  const voidFinanceRecord = (recordId: string) => {
    const rec = state.financeRecords.find((r) => r.id === recordId);
    if (!rec || rec.status === 'voided') return;
    if (rec.type === 'supplier_prepay') {
      const sup = state.suppliers.find((s) => s.id === rec.partnerId);
      if ((sup?.prepaidBalance ?? 0) < rec.amount - 0.009) {
        showToast('该预付款已被进货单抵扣使用，无法直接作废', 'warning');
        return;
      }
    }
    const targets =
      rec.allocations && rec.allocations.length > 0
        ? rec.allocations
        : rec.linkedDocId
          ? [{ docId: rec.linkedDocId, amount: rec.amount }]
          : [];
    const targetMap = new Map(targets.map((t) => [t.docId, t.amount]));
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });

    setState((prev) => {
      let nextSuppliers = prev.suppliers;
      let nextCustomers = prev.customers;
      let nextPurchaseDocs = prev.purchaseDocs;
      let nextSalesDocs = prev.salesDocs;
      const adjSup = (fn: (s: Supplier) => Supplier) => {
        nextSuppliers = prev.suppliers.map((s) => (s.id === rec.partnerId ? fn(s) : s));
      };
      const adjCus = (fn: (c: WholesaleCustomer) => WholesaleCustomer) => {
        nextCustomers = prev.customers.map((c) => (c.id === rec.partnerId ? fn(c) : c));
      };
      const rollbackPurchase = () => {
        nextPurchaseDocs = prev.purchaseDocs.map((d) => {
          const amt = targetMap.get(d.id);
          if (!amt) return d;
          const newPaid = Number(Math.max(0, d.paidAmount - amt).toFixed(2));
          const settled = newPaid + (d.prepaidUsed ?? 0) + (d.creditOffsetAmount ?? 0);
          return {
            ...d,
            paidAmount: newPaid,
            settlementMode:
              settled >= d.totalAmount - 0.009 ? 'paid' : settled > 0.009 ? 'partial' : 'credit',
          };
        });
      };
      const rollbackSales = () => {
        nextSalesDocs = prev.salesDocs.map((d) => {
          const amt = targetMap.get(d.id);
          if (!amt) return d;
          const newRec = Number(Math.max(0, d.receivedAmount - amt).toFixed(2));
          const settled = newRec + (d.creditOffsetAmount ?? 0);
          return {
            ...d,
            receivedAmount: newRec,
            settlementMode:
              settled >= d.totalAmount - 0.009 ? 'paid' : settled > 0.009 ? 'partial' : 'credit',
          };
        });
      };

      if (rec.type === 'supplier_pay') {
        adjSup((s) => ({ ...s, payableBalance: Number((s.payableBalance + rec.amount).toFixed(2)) }));
        rollbackPurchase();
      } else if (rec.type === 'supplier_prepay') {
        adjSup((s) => ({ ...s, prepaidBalance: Number((s.prepaidBalance - rec.amount).toFixed(2)) }));
      } else if (rec.type === 'supplier_refund') {
        if (rec.refundSource === 'prepaid') {
          adjSup((s) => ({ ...s, prepaidBalance: Number((s.prepaidBalance + rec.amount).toFixed(2)) }));
        } else {
          adjSup((s) => ({ ...s, payableBalance: Number((s.payableBalance - rec.amount).toFixed(2)) }));
        }
        if (rec.linkedDocId) rollbackPurchase();
      } else if (rec.type === 'customer_receive') {
        adjCus((c) => ({ ...c, receivableBalance: Number((c.receivableBalance + rec.amount).toFixed(2)) }));
        rollbackSales();
      } else if (rec.type === 'customer_refund') {
        adjCus((c) => ({ ...c, receivableBalance: Number((c.receivableBalance - rec.amount).toFixed(2)) }));
        if (rec.linkedDocId) rollbackSales();
      }

      return {
        ...prev,
        suppliers: nextSuppliers,
        customers: nextCustomers,
        purchaseDocs: nextPurchaseDocs,
        salesDocs: nextSalesDocs,
        financeRecords: prev.financeRecords.map((r) =>
          r.id === recordId ? { ...r, status: 'voided', voidedAt: nowStr } : r
        ),
      };
    });
    showToast(`流水 ${rec.docNo} 已作废冲销`, 'info');
  };

  const settleDocumentCredit: AppContextValue['settleDocumentCredit'] = ({
    docKind,
    docId,
    amount,
    method,
    remark,
  }) => {
    const today = getTodayStr();
    let toastMsg = '';
    setState((prev) => {
      if (docKind === 'purchase') {
        const target = prev.purchaseDocs.find((d) => d.id === docId);
        if (!target) return prev;
        const remaining = getPurchaseUnpaid(target);
        const payAmt = Math.min(remaining, Math.max(0, Number(amount.toFixed(2))));
        if (payAmt <= 0) return prev;
        const docNo = nextDocSeq(prev.financeRecords, `FK${today.replace(/-/g, '')}`);
        const record: FinanceRecord = {
          id: nextUid('fin'),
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
          status: 'active',
          allocations: [{ docId: target.id, amount: payAmt }],
        };
        toastMsg = `已核销进货单 ${target.docNo}（付款 ¥${payAmt.toFixed(2)}）`;
        return {
          ...prev,
          purchaseDocs: prev.purchaseDocs.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  paidAmount: Number((d.paidAmount + payAmt).toFixed(2)),
                  settlementMode:
                    d.paidAmount + payAmt + (d.prepaidUsed ?? 0) + (d.creditOffsetAmount ?? 0) >=
                    d.totalAmount - 0.009
                      ? 'paid'
                      : 'partial',
                }
              : d
          ),
          suppliers: prev.suppliers.map((s) =>
            s.id === target.supplierId
              ? {
                  ...s,
                  payableBalance: Number((s.payableBalance - payAmt).toFixed(2)),
                }
              : s
          ),
          financeRecords: [record, ...prev.financeRecords],
        };
      } else {
        const target = prev.salesDocs.find((d) => d.id === docId);
        if (!target) return prev;
        const remaining = getSalesUnpaid(target);
        const recAmt = Math.min(remaining, Math.max(0, Number(amount.toFixed(2))));
        if (recAmt <= 0) return prev;
        const docNo = nextDocSeq(prev.financeRecords, `SK${today.replace(/-/g, '')}`);
        const record: FinanceRecord = {
          id: nextUid('fin'),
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
          status: 'active',
          allocations: [{ docId: target.id, amount: recAmt }],
        };
        toastMsg = `已核销销售单 ${target.docNo}（收款 ¥${recAmt.toFixed(2)}）`;
        return {
          ...prev,
          salesDocs: prev.salesDocs.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  receivedAmount: Number((d.receivedAmount + recAmt).toFixed(2)),
                  settlementMode:
                    d.receivedAmount + recAmt + (d.creditOffsetAmount ?? 0) >= d.totalAmount - 0.009
                      ? 'paid'
                      : 'partial',
                }
              : d
          ),
          customers: prev.customers.map((c) =>
            c.id === target.customerId
              ? {
                  ...c,
                  receivableBalance: Number((c.receivableBalance - recAmt).toFixed(2)),
                }
              : c
          ),
          financeRecords: [record, ...prev.financeRecords],
        };
      }
    });
    if (toastMsg) showToast(toastMsg);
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
      id: nextUid('st'),
      createdAt: new Date().toISOString(),
    };
    const actualByProd = new Map<string, number>();
    record.items.forEach((it) => {
      actualByProd.set(it.productId, it.actualQty);
    });
    setState((prev) => ({
      ...prev,
      // Only adjust the target warehouse's quantity; NEVER alter unified costPrice or sales profit
      products: prev.products.map((p) => {
        const actualQty = actualByProd.get(p.id);
        if (actualQty === undefined) return p;
        const ws = { ...getWarehouseStocks(p) };
        ws[wh] = actualQty;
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
    if (fromWh === toWh) {
      showToast('调出仓与调入仓不能相同', 'warning');
      return;
    }
    const { autoBalanceItems, ...cleanRecord } = record;

    // Aggregate duplicate product lines if present
    const qtyByProd = new Map<string, { name: string; qty: number }>();
    for (const it of cleanRecord.items) {
      const prevIt = qtyByProd.get(it.productId);
      if (prevIt) {
        qtyByProd.set(it.productId, { name: it.name, qty: prevIt.qty + it.qty });
      } else {
        qtyByProd.set(it.productId, { name: it.name, qty: it.qty });
      }
    }

    setState((prev) => {
      const autoStItems: StocktakeRecord['items'] = [];
      const enrichedItems: TransferRecord['items'] = [];

      const nextProducts = prev.products.map((p) => {
        const hit = qtyByProd.get(p.id);
        if (!hit) return p;
        const ws = { ...getWarehouseStocks(p) };
        const fromBefore = ws[fromWh] ?? 0;
        const toBefore = ws[toWh] ?? 0;

        let autoBalancedQty = 0;
        let effectiveFromBefore = fromBefore;
        const desiredAfter = autoBalanceItems?.[p.id];
        const shortfall = hit.qty - fromBefore;
        const packSize = parsePackSize(p.packSpec);
        const safeDesiredAfter = Math.max(0, desiredAfter ?? 0);
        const totalAutoAdd = hit.qty + safeDesiredAfter - fromBefore;
        if (
          desiredAfter !== undefined &&
          desiredAfter !== null &&
          shortfall > 0 &&
          totalAutoAdd > 0 &&
          totalAutoAdd < packSize &&
          totalAutoAdd <= 5
        ) {
          const targetBefore = hit.qty + safeDesiredAfter;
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
          productId: p.id,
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
    const packSize = parsePackSize(prod.packSpec);
    const totalUnits = caseQty * packSize + looseQty;
    const unitCost = prod.latestLooseCost || prod.costPrice || 0;
    const today = getTodayStr();
    const req: OrderRequest = {
      id: nextUid('or'),
      reqNo: nextDocSeq(state.orderRequests.map((r) => ({ docNo: r.reqNo })), `DH${today.replace(/-/g, '')}`),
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
      if (
        !doc ||
        doc.wmsSent ||
        doc.docType !== 'outbound' ||
        doc.status !== 'audited'
      ) {
        return;
      }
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
          const totalUnits = item.caseQty * item.packSize + item.looseQty;
          if (item.caseQty > 0 && item.looseQty > 0) {
            lines.push({
              id: nextUid('ptl'),
              productId: item.productId,
              productCode: item.productCode,
              name: item.name,
              packSpec: item.packSpec,
              binLocation: bin,
              unitType: '散件',
              expectedQty: totalUnits,
              pickedQty: 0,
              shortageQty: 0,
            });
          } else {
            lines.push({
              id: nextUid('ptl'),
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
        }
      });

      if (scheme?.sortByBin) {
        lines.sort((a, b) => a.binLocation.localeCompare(b.binLocation, 'zh-CN'));
      }

      const seq = String(state.pickTasks.length + newTasks.length + 1).padStart(2, '0');
      newTasks.push({
        id: `pt-${Date.now()}-${idx}`,
        taskNo: `JH${getTodayStr().replace(/-/g, '')}${seq}`,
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

    if (newTasks.length === 0) {
      showToast('所选单据均为草稿、作废、退货或已下发状态，无可用拣货单', 'warning');
      return;
    }
    const dispatchedIds = new Set(newTasks.map((t) => t.salesDocId));
    setState((prev) => ({
      ...prev,
      salesDocs: prev.salesDocs.map((d) =>
        dispatchedIds.has(d.id)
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
    const toBaseUnits = (l: PickTaskLine, qty: number) =>
      l.unitType === '整件' ? qty * parsePackSize(l.packSpec) : qty;

    const totalExpected = task.lines.reduce((s, l) => s + toBaseUnits(l, l.expectedQty), 0);
    const totalActual = task.lines.reduce(
      (s, l) => s + toBaseUnits(l, actualMap.get(l.id) ?? l.pickedQty),
      0
    );
    const diffQty = totalActual - totalExpected;
    const todayCompact = getTodayStr().replace(/-/g, '');
    const packNo = nextPgNo(state.wmsChecks, state.stagingItems, todayCompact);
    const totalCasesOnly = task.lines
      .filter((l) => l.unitType === '整件')
      .reduce((s, l) => s + (actualMap.get(l.id) ?? l.pickedQty), 0);
    const stagingCaseCount = totalCasesOnly > 0 ? totalCasesOnly : Math.max(1, toteCodes.length);

    const checkRec: WmsCheckRecord = {
      id: nextUid('chk'),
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
      id: nextUid('stg'),
      packNo,
      salesDocId: task.salesDocId,
      salesDocNo: task.salesDocNo,
      customerName: task.customerName,
      route: task.route,
      toteCodes,
      totalCases: stagingCaseCount,
      packedCases: stagingCaseCount,
      stagedCases: stagingCaseCount,
      handler: sourceSales?.handler ?? '李业务',
      maker: sourceSales?.maker ?? '林晓',
      remark: note.trim() || sourceSales?.remark || '',
      salesDate: sourceSales?.date ?? getTodayStr(),
      stagedAt: nowStr,
      status: 'staged',
    };

    setState((prev) => ({
      ...prev,
      pickTasks: prev.pickTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'checked',
              totalBoxes: Math.max(1, toteCodes.length),
              lines: t.lines.map((l) => ({
                ...l,
                checkedQty: actualMap.get(l.id) ?? l.pickedQty,
              })),
            }
          : t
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
    if (rec.prefix !== 'PG') {
      showToast('仅出货复核单(PG)支持作废冲销', 'warning');
      return;
    }
    const stg = state.stagingItems.find((s) => s.packNo === rec.checkNo);
    if (stg?.status === 'shipped') {
      showToast('该打包单已装车发货，禁止作废复核，请走销售退货流程', 'warning');
      return;
    }
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    setState((prev) => ({
      ...prev,
      wmsChecks: prev.wmsChecks.map((c) =>
        c.id === checkId ? { ...c, status: 'voided' } : c
      ),
      stagingItems: prev.stagingItems.filter((s) => s.packNo !== rec.checkNo),
      pickTasks: prev.pickTasks.map((t) =>
        t.salesDocNo === rec.sourceDocNo && t.status === 'checked'
          ? { ...t, status: 'to_check' }
          : t
      ),
      salesDocs: prev.salesDocs.map((d) =>
        d.docNo === rec.sourceDocNo ? { ...d, wmsStatus: 'checking' } : d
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
    if (!item || item.status !== 'staged') return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    setState((prev) => {
      let preparedPrev = prev;
      const doc = prev.salesDocs.find((d) => d.id === item.salesDocId);
      const checkedTasks = prev.pickTasks.filter(
        (t) => t.salesDocId === item.salesDocId && t.status === 'checked'
      );

      const hasLineDiff = checkedTasks.some((t) =>
        t.lines.some((l) => (l.checkedQty ?? l.pickedQty) !== l.expectedQty)
      );

      if (doc && doc.status !== 'completed' && ((doc.wmsDiff ?? 0) !== 0 || hasLineDiff) && checkedTasks.length > 0) {
        const actualUnitsMap = new Map<string, number>();
        checkedTasks.forEach((t) => {
          t.lines.forEach((l) => {
            const actual = l.checkedQty ?? l.pickedQty;
            const ps = parsePackSize(l.packSpec);
            const units = l.unitType === '整件' ? actual * ps : actual;
            actualUnitsMap.set(l.productId, (actualUnitsMap.get(l.productId) ?? 0) + units);
          });
        });

        const lastIndexByProd = new Map<string, number>();
        doc.items.forEach((line, idx) => lastIndexByProd.set(line.productId, idx));

        const remainMap = new Map(actualUnitsMap);
        const updatedItems = doc.items.map((line, idx) => {
          if (!remainMap.has(line.productId)) return line;
          const ps = line.packSize || 1;
          const origUnits = line.caseQty * ps + line.looseQty;
          const remain = remainMap.get(line.productId) ?? 0;
          const isLast = lastIndexByProd.get(line.productId) === idx;
          const allocUnits = isLast ? remain : Math.min(origUnits, remain);
          remainMap.set(line.productId, Math.max(0, remain - allocUnits));

          const nextCaseQty = ps > 1 ? Math.floor(allocUnits / ps) : allocUnits;
          const nextLooseQty = ps > 1 ? allocUnits % ps : 0;
          const gross = nextCaseQty * line.casePrice + nextLooseQty * line.loosePrice;
          const rate = Math.min(100, Math.max(0, line.discount)) / 100;
          const amount = Number((gross * rate).toFixed(2));
          const discountAmount = Number((gross - amount).toFixed(2));
          return {
            ...line,
            caseQty: nextCaseQty,
            looseQty: nextLooseQty,
            amount,
            discountAmount,
          };
        });

        const totalCases = updatedItems.reduce((s, i) => s + i.caseQty, 0);
        const totalLooseQty = updatedItems.reduce(
          (s, i) => s + i.caseQty * (i.packSize || 1) + i.looseQty,
          0
        );
        const totalAmount = Number(updatedItems.reduce((s, i) => s + i.amount, 0).toFixed(2));
        const totalCost = Number(
          updatedItems
            .reduce((s, i) => s + (i.caseQty * (i.packSize || 1) + i.looseQty) * i.costPrice, 0)
            .toFixed(2)
        );
        const profit = Number((totalAmount - totalCost).toFixed(2));
        const receivedAmount = doc.receivedAmount;

        preparedPrev = {
          ...prev,
          salesDocs: prev.salesDocs.map((d) =>
            d.id === doc.id
              ? {
                  ...d,
                  items: updatedItems,
                  totalCases,
                  totalLooseQty,
                  totalAmount,
                  totalCost,
                  profit,
                  receivedAmount,
                }
              : d
          ),
        };
      }

      // If the linked salesDoc was only audited/draft when dispatched to WMS, post it on shipment!
      const nextState = applySalesCompletion(preparedPrev, item.salesDocId, 'completed');
      return {
        ...nextState,
        stagingItems: nextState.stagingItems.map((s) =>
          s.id === stagingId ? { ...s, status: 'shipped', driver: driver || '配送司机' } : s
        ),
        salesDocs: nextState.salesDocs.map((d) =>
          d.id === item.salesDocId ? { ...d, wmsStatus: 'delivered' } : d
        ),
        toteBoxes: nextState.toteBoxes.map((tb) =>
          item.toteCodes.includes(tb.code)
            ? { ...tb, status: 'in_transit', updatedAt: nowStr }
            : tb
        ),
      };
    });
    showToast(`打包单 ${item.packNo} 已装车出库并同步销售过账`);
  };

  const returnStagingItem = (stagingId: string) => {
    const item = state.stagingItems.find((s) => s.id === stagingId);
    if (!item || item.status !== 'shipped') return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    const srcDoc = state.salesDocs.find((d) => d.id === item.salesDocId);
    const shouldGenerateReturnDraft = srcDoc?.status === 'completed';

    setState((prev) => {
      const src = prev.salesDocs.find((d) => d.id === item.salesDocId);
      let nextSalesDocs = prev.salesDocs;
      if (src && src.status === 'completed') {
        const today = getTodayStr();
        const retNo = nextDocSeq(prev.salesDocs, `XT${today.replace(/-/g, '')}`);
        const draftReturnDoc: SalesDocument = {
          ...src,
          id: nextUid('xs'),
          docNo: retNo,
          docType: 'return',
          date: today,
          status: 'draft',
          settlementMode: 'credit',
          receivedAmount: 0,
          auditor: '',
          wmsSent: false,
          wmsStatus: 'none',
          wmsDispatcher: undefined,
          wmsDispatchedAt: undefined,
          wmsDiff: undefined,
          returnPostedProductIds: undefined,
          remark: `配送拒收退回（原单 ${src.docNo}）`,
          items: src.items.map((l) => ({ ...l, id: nextUid('line') })),
        };
        nextSalesDocs = [draftReturnDoc, ...prev.salesDocs];
      }

      return {
        ...prev,
        salesDocs: nextSalesDocs,
        stagingItems: prev.stagingItems.map((s) =>
          s.id === stagingId ? { ...s, status: 'returned' } : s
        ),
        toteBoxes: prev.toteBoxes.map((tb) =>
          item.toteCodes.includes(tb.code)
            ? { ...tb, status: 'to_return', updatedAt: nowStr }
            : tb
        ),
      };
    });
    if (shouldGenerateReturnDraft) {
      showToast('已标记配送退回，并自动生成退货单草稿，请前往批发销售/退货复核核销', 'warning');
    } else {
      showToast(`打包单 ${item.packNo} 已标记配送退回`, 'warning');
    }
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
    const matchedReturnDocPre = state.salesDocs.find(
      (d) => d.docNo === data.returnDocNo && d.docType === 'return' && d.status !== 'voided'
    );
    if (!matchedReturnDocPre) {
      showToast(`未找到有效的销售退货单「${data.returnDocNo}」，禁止无单入库`, 'warning');
      return;
    }
    const existingRh = state.wmsChecks.some(
      (c) =>
        c.prefix === 'RH' &&
        c.status === 'active' &&
        c.sourceDocNo === data.returnDocNo &&
        c.productId === prod.id
    );
    if (existingRh) {
      showToast(`退货单 ${data.returnDocNo} 的「${prod.name}」已复核过，禁止重复登记！`, 'warning');
      return;
    }
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    const seq = String(state.wmsChecks.filter((c) => c.prefix === 'RH').length + 1).padStart(
      2,
      '0'
    );
    const checkNo = `RH${getTodayStr().replace(/-/g, '')}${seq}`;
    const actualTotal = data.qualifiedQty + data.defectiveQty;
    const diffQty = actualTotal - data.expectedQty;

    const checkRec: WmsCheckRecord = {
      id: nextUid('chk'),
      checkNo,
      prefix: 'RH',
      sourceDocNo: data.returnDocNo,
      productId: prod.id,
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

    setState((prev) => {
      const matchedReturnDoc = prev.salesDocs.find(
        (d) => d.docNo === data.returnDocNo && d.docType === 'return'
      );
      const targetWh = normalizeWh(matchedReturnDoc?.warehouse || prod.defaultWarehouse);
      const alreadyPosted = matchedReturnDoc?.returnPostedProductIds?.includes(prod.id) ?? false;
      const stockDelta = alreadyPosted
        ? data.qualifiedQty - data.expectedQty
        : data.qualifiedQty;

      const newDiffs: ReturnDiffRecord[] = [];
      if (diffQty !== 0 || data.defectiveQty > 0) {
        newDiffs.push({
          id: nextUid('rd'),
          checkNo,
          returnDocNo: data.returnDocNo,
          customerName: data.customerName,
          productCode: prod.productCode,
          barcode: prod.barcode,
          productName: prod.name,
          warehouseName: targetWh,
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

      return {
        ...prev,
        products: prev.products.map((p) => {
          if (p.id !== prod.id || stockDelta === 0) return p;
          const ws = { ...getWarehouseStocks(p) };
          ws[targetWh] = (ws[targetWh] ?? 0) + stockDelta;
          const total = sumWhStocks(ws);
          return {
            ...p,
            warehouseStocks: ws,
            stock: total,
            availableStock: total,
          };
        }),
        salesDocs: matchedReturnDoc
          ? prev.salesDocs.map((d) =>
              d.id === matchedReturnDoc.id
                ? {
                    ...d,
                    returnPostedProductIds: Array.from(
                      new Set([...(d.returnPostedProductIds ?? []), prod.id])
                    ),
                  }
                : d
            )
          : prev.salesDocs,
        wmsChecks: [checkRec, ...prev.wmsChecks],
        returnDiffs: [...newDiffs, ...prev.returnDiffs],
      };
    });
    showToast(`退货复核单 ${checkNo} 已提交，库存已按合格品实收数同步`);
  };

  const resolveReturnDiff = (
    diffId: string,
    resolution: ReturnDiffRecord['resolution'],
    note: string
  ) => {
    setState((prev) => {
      const diff = prev.returnDiffs.find((d) => d.id === diffId);
      let nextCustomers = prev.customers;
      let financeAdjusted = diff?.financeAdjusted;
      if (diff && resolution === 'customer_short' && !diff.financeAdjusted) {
        const shortQty = Math.max(0, diff.expectedQty - (diff.qualifiedQty + diff.defectiveQty));
        const retDoc = prev.salesDocs.find(
          (d) => d.docNo === diff.returnDocNo && d.docType === 'return'
        );
        const prodRef = prev.products.find((p) => p.productCode === diff.productCode);
        const line = retDoc?.items.find((i) => i.productId === prodRef?.id);
        const lineUnits = line ? line.caseQty * (line.packSize || 1) + line.looseQty : 0;
        const unitPrice = line && lineUnits > 0 ? line.amount / lineUnits : 0;
        if (retDoc && retDoc.status === 'completed' && shortQty > 0 && unitPrice > 0) {
          const chargeBack = Number((shortQty * unitPrice).toFixed(2));
          nextCustomers = prev.customers.map((c) =>
            c.id === retDoc.customerId
              ? { ...c, receivableBalance: Number((c.receivableBalance + chargeBack).toFixed(2)) }
              : c
          );
          financeAdjusted = true;
        }
      }
      return {
        ...prev,
        customers: nextCustomers,
        returnDiffs: prev.returnDiffs.map((d) =>
          d.id === diffId ? { ...d, resolution, resolvedNote: note, financeAdjusted } : d
        ),
      };
    });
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
    const checkedIds = state.pickTasks
      .filter((t) => taskIds.includes(t.id) && t.status === 'checked')
      .map((t) => t.id);
    if (checkedIds.length > 0) {
      showToast('已复核打包的任务不可直接取消，请先作废对应复核单(PG)', 'warning');
      taskIds = taskIds.filter((id) => !checkedIds.includes(id));
      if (taskIds.length === 0) return;
    }
    setState((prev) => {
      const nextPickTasks = prev.pickTasks.map((t) =>
        taskIds.includes(t.id) ? { ...t, status: 'voided' as const } : t
      );
      const affectedSalesIds = new Set(
        prev.pickTasks.filter((t) => taskIds.includes(t.id)).map((t) => t.salesDocId)
      );
      const stillActiveSalesIds = new Set(
        nextPickTasks.filter((t) => t.status !== 'voided').map((t) => t.salesDocId)
      );
      return {
        ...prev,
        pickTasks: nextPickTasks,
        salesDocs: prev.salesDocs.map((d) =>
          affectedSalesIds.has(d.id) && !stillActiveSalesIds.has(d.id)
            ? { ...d, wmsSent: false, wmsStatus: 'none' }
            : d
        ),
      };
    });
    showToast('已取消选中拣货任务，对应销售单已解锁', 'warning');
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

    const groupedByWh = new Map<string, ReturnDiffRecord[]>();
    targets.forEach((d) => {
      const wh = normalizeWh(d.warehouseName);
      const list = groupedByWh.get(wh) ?? [];
      list.push(d);
      groupedByWh.set(wh, list);
    });

    const todayCompact = getTodayStr().replace(/-/g, '');
    const prodMap = new Map(state.products.map((p) => [p.productCode, p]));
    const createdRecords: StocktakeRecord[] = [];
    const diffNoMap = new Map<string, string>();
    let seqOffset = state.stocktakes.length;

    groupedByWh.forEach((whDiffs, wh) => {
      seqOffset += 1;
      const stocktakeNo = `PD${todayCompact}${String(seqOffset).padStart(2, '0')}`;
      const stItems = whDiffs.map((d) => {
        diffNoMap.set(d.id, stocktakeNo);
        const prod = prodMap.get(d.productCode);
        const currentBook = prod ? (getWarehouseStocks(prod)[wh] ?? 0) : 0;
        const lossQty = d.qualifiedQty - d.expectedQty;
        return {
          productId: prod?.id ?? d.id,
          productCode: d.productCode,
          name: d.productName,
          systemQty: currentBook - lossQty,
          actualQty: currentBook,
          diff: lossQty,
          costDiff: Number((lossQty * (prod?.costPrice ?? 0)).toFixed(2)),
        };
      });

      createdRecords.push({
        id: nextUid('st'),
        createdAt: new Date().toISOString(),
        warehouse: wh,
        items: stItems,
        totalDiffValue: Number(stItems.reduce((s, i) => s + i.costDiff, 0).toFixed(2)),
        note: `退货复核差异损益归档 (${stocktakeNo}，库存已于复核时同步)`,
        mode: 'manual',
      });
    });

    setState((prev) => ({
      ...prev,
      stocktakes: [...createdRecords, ...prev.stocktakes],
      returnDiffs: prev.returnDiffs.map((d) =>
        diffNoMap.has(d.id)
          ? { ...d, stocktakeGenerated: true, stocktakeNo: diffNoMap.get(d.id) }
          : d
      ),
    }));
    showToast(`已按仓生成 ${createdRecords.length} 张退货差异损益盘点单`);
  };

  const batchCompleteReviewDocs = (salesDocNos: string[]) => {
    if (salesDocNos.length === 0) return;
    const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
    const todayCompact = getTodayStr().replace(/-/g, '');
    setState((prev) => {
      const existingStagedDocNos = new Set(prev.stagingItems.map((s) => s.salesDocNo));
      const newStaging: StagingItem[] = [];
      const newChecks: WmsCheckRecord[] = [];
      const validDocNos = new Set<string>();
      salesDocNos.forEach((docNo) => {
        if (existingStagedDocNos.has(docNo)) return;
        const doc = prev.salesDocs.find((d) => d.docNo === docNo);
        if (!doc || doc.docType !== 'outbound' || doc.status === 'draft' || doc.status === 'voided') return;
        validDocNos.add(doc.docNo);
        const cust = prev.customers.find((c) => c.id === doc.customerId);
        const packNo = nextPgNo(
          [...newChecks, ...prev.wmsChecks],
          [...newStaging, ...prev.stagingItems],
          todayCompact
        );
        const casesCount = doc.totalCases || 1;
        newStaging.push({
          id: nextUid('stg'),
          packNo,
          salesDocId: doc.id,
          salesDocNo: doc.docNo,
          customerName: doc.customerName,
          route: cust?.route || '未分配路线',
          toteCodes: [],
          totalCases: casesCount,
          packedCases: casesCount,
          stagedCases: casesCount,
          handler: '复核员',
          maker: doc.maker || '林晓',
          remark: '批量复核入暂存仓',
          salesDate: doc.date,
          stagedAt: nowStr,
          status: 'staged',
        });
        newChecks.push({
          id: nextUid('chk'),
          checkNo: packNo,
          prefix: 'PG',
          sourceDocNo: doc.docNo,
          customerName: doc.customerName,
          operator: '复核员',
          role: '复核',
          createdAt: nowStr,
          totalExpected: doc.totalLooseQty || casesCount,
          totalActual: doc.totalLooseQty || casesCount,
          diffQty: 0,
          toteCodes: [],
          status: 'active',
          note: '批量复核入暂存仓',
        });
      });

      return {
        ...prev,
        pickTasks: prev.pickTasks.map((t) =>
          validDocNos.has(t.salesDocNo) && t.status !== 'voided'
            ? {
                ...t,
                status: 'checked',
                lines: t.lines.map((l) => ({
                  ...l,
                  pickedQty: l.pickedQty || l.expectedQty,
                  checkedQty: l.checkedQty ?? (l.pickedQty || l.expectedQty),
                })),
              }
            : t
        ),
        salesDocs: prev.salesDocs.map((d) =>
          validDocNos.has(d.docNo) ? { ...d, wmsStatus: 'staged' } : d
        ),
        wmsChecks: [...newChecks, ...prev.wmsChecks],
        stagingItems: [...newStaging, ...prev.stagingItems],
      };
    });
    showToast(`已批量完成 ${salesDocNos.length} 笔单据复核并进入暂存仓`);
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
        voidFinanceRecord,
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
