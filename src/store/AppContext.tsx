import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  initialCustomers,
  initialFinanceRecords,
  initialProducts,
  initialPurchaseDocs,
  initialSalesDocs,
  initialStocktakes,
  initialSuppliers,
  initialTransfers,
} from '../data/seedData';
import type {
  CustomerProductPrice,
  DocStatus,
  FinanceRecord,
  NavTab,
  PurchaseDocument,
  SalesDocument,
  StocktakeRecord,
  Supplier,
  ToastMessage,
  TransferRecord,
  WholesaleCustomer,
  WholesaleProduct,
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
  soundEnabled: boolean;
  pinnedQuickApps: QuickAppId[];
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
          products: parsed.products,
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
          soundEnabled: parsed.soundEnabled ?? true,
          pinnedQuickApps: parsed.pinnedQuickApps ?? DEFAULT_QUICK_APPS,
        };
      }
    }
  } catch {
    // Fallback to seed data
  }
  return {
    products: initialProducts,
    suppliers: initialSuppliers,
    customers: initialCustomers,
    purchaseDocs: initialPurchaseDocs,
    salesDocs: initialSalesDocs,
    financeRecords: initialFinanceRecords,
    stocktakes: initialStocktakes,
    transfers: initialTransfers,
    customerPrices: deriveInitialCustomerPrices(initialSalesDocs),
    deliveryRoutes: [],
    soundEnabled: true,
    pinnedQuickApps: DEFAULT_QUICK_APPS,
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
  submitTransfer: (record: Omit<TransferRecord, 'id' | 'createdAt'>) => void;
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

  const toggleSound = () => {
    setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  };

  const addProduct = (product: Omit<WholesaleProduct, 'id'>) => {
    const record: WholesaleProduct = { ...product, id: `wp-${Date.now()}` };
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

      // Completing an inbound/order/return updates stock, last prices, and supplier payable
      if (nextStatus === 'completed' && target.status !== 'completed') {
        const sign = target.docType === 'return' ? -1 : 1;
        nextProducts = prev.products.map((p) => {
          const line = target.items.find((i) => i.productId === p.id);
          if (!line) return p;
          const deltaUnits = (line.caseQty * line.packSize + line.looseQty) * sign;
          return {
            ...p,
            stock: Math.max(0, p.stock + deltaUnits),
            availableStock: Math.max(0, p.availableStock + deltaUnits),
            lastDate: target.date,
            lastCasePrice: line.casePrice,
            lastLoosePrice: line.loosePrice,
            latestCaseCost: line.casePrice,
            latestLooseCost: line.loosePrice,
            lastQty: line.caseQty || line.looseQty,
          };
        });

        const debtDelta = (target.totalAmount - target.paidAmount) * sign;
        nextSuppliers = prev.suppliers.map((s) =>
          s.id === target.supplierId
            ? {
                ...s,
                payableBalance: Number(
                  Math.max(0, s.payableBalance + debtDelta).toFixed(2)
                ),
              }
            : s
        );
      }

      return {
        ...prev,
        products: nextProducts,
        suppliers: nextSuppliers,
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
        nextProducts = prev.products.map((p) => {
          const line = target.items.find((i) => i.productId === p.id);
          if (!line) return p;
          const deltaUnits = (line.caseQty * line.packSize + line.looseQty) * sign;
          return {
            ...p,
            stock: Math.max(0, p.stock + deltaUnits),
            availableStock: Math.max(0, p.availableStock + deltaUnits),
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
    const full: StocktakeRecord = {
      ...record,
      id: `st-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) => {
        const hit = record.items.find((i) => i.productId === p.id);
        if (!hit) return p;
        return { ...p, stock: hit.actualQty, availableStock: hit.actualQty };
      }),
      stocktakes: [full, ...prev.stocktakes],
    }));
    showToast('盘点结果已提交，系统库存已同步更新');
  };

  const submitTransfer = (record: Omit<TransferRecord, 'id' | 'createdAt'>) => {
    const full: TransferRecord = {
      ...record,
      id: `tr-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) => {
        const hit = record.items.find((i) => i.productId === p.id);
        if (!hit) return p;
        return { ...p, defaultWarehouse: record.toWarehouse };
      }),
      transfers: [full, ...prev.transfers],
    }));
    showToast(`已完成仓库调拨（${record.fromWarehouse} → ${record.toWarehouse}）`);
  };

  const resetDemoData = () => {
    setState({
      products: initialProducts,
      suppliers: initialSuppliers,
      customers: initialCustomers,
      purchaseDocs: initialPurchaseDocs,
      salesDocs: initialSalesDocs,
      financeRecords: initialFinanceRecords,
      stocktakes: initialStocktakes,
      transfers: initialTransfers,
      customerPrices: deriveInitialCustomerPrices(initialSalesDocs),
      deliveryRoutes: [],
      soundEnabled: state.soundEnabled,
      pinnedQuickApps: DEFAULT_QUICK_APPS,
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
