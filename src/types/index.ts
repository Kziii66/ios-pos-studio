export type NavTab =
  | 'purchase'
  | 'order_workflow'
  | 'wholesale'
  | 'retail'
  | 'inventory'
  | 'wms'
  | 'finance'
  | 'master'
  | 'analytics';

export type UserRole = 'manager' | 'staff';

export type PaymentMethod = 'wechat' | 'alipay' | 'cash' | 'card' | 'transfer';

export type DocStatus = 'draft' | 'audited' | 'completed' | 'voided';

/**
 * Exact 22-column company XLSX/CSV schema + packSpec for 件/散 conversion
 */
export interface WholesaleProduct {
  id: string;
  productCode: string;      // 商品编号
  barcode: string;          // 条码
  name: string;             // 名称
  packSpec: string;         // 包装规格 (如 1x30, 1x48, 1x120)
  latestLooseCost: number;  // 散最新进价
  model: string;            // 型号
  stock: number;            // 库存数 (三仓合计总库存)
  warehouseStocks?: Record<string, number>; // 分仓库存: 总仓 / 新铺 / 红旗仓
  availableStock: number;   // 可用库存
  latestCaseCost: number;   // 件最新进价
  remark: string;           // 备注
  lastDate: string;         // 上次日期
  lastCasePrice: number;    // 上次件价
  lastLoosePrice: number;   // 上次散价
  defaultWarehouse: string; // 默认仓库
  storeCode: string;        // 店内码(T21)
  factoryCasePrice: number; // 厂价(件)
  factoryLoosePrice: number;// 厂价(散)
  tags: string;             // 标签
  lastQty: number;          // 上次数量
  bigBarcode: string;       // 大条码
  mainSupplier: string;     // 主供应商
  binLocation: string;      // 货位
  costPrice: number;        // 成本价
  // Wholesale / retail selling prices
  wholesaleCasePrice: number;  // 批发件价
  wholesaleLoosePrice: number; // 批发散价
  minStock: number;            // 安全库存下限
  imageUrl?: string;           // 商品主图 (DataURL/URL)
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  contact: string;
  phone: string;
  category: string;
  address: string;
  payableBalance: number; // 当前应付欠款
  prepaidBalance: number; // 预付款余额
  notes: string;
}

export interface WholesaleCustomer {
  id: string;
  code: string;
  name: string;
  contact: string;
  phone: string;
  level: '一级批发' | '二级批发' | '商超客户' | '散客';
  route: string; // 配送路线
  deliveryOrder: number; // 路线内配送顺序
  receivableBalance: number; // 当前应收欠款
  address: string;
  notes: string;
}

export interface BillLineItem {
  id: string;
  productId: string;
  productCode: string;
  name: string;
  packSpec: string;
  packSize: number; // parsed from packSpec e.g. 1x30 => 30
  model: string;
  barcode: string;
  caseQty: number;       // 数量(件)
  looseQty: number;      // 散数
  casePrice: number;     // 件价
  loosePrice: number;    // 散价
  discount: number;      // 折扣 (100 = 无折, 95 = 95折)
  discountAmount: number;// 优惠金额
  discountedUnitPrice: number; // 优惠后单价(件)
  amount: number;        // 金额
  origin: string;        // 产地
  commissionable: boolean; // 是否计提
  stockQty: number;      // 库存量
  availableStock: number;// 可用库存
  costPrice: number;     // 成本价
  batchNo: string;       // 批次
}

export type PurchaseDocType = 'order' | 'inbound' | 'return';

export interface PurchaseDocument {
  id: string;
  docType: PurchaseDocType; // 采购订货单 / 采购进货单 / 采购退货单
  docNo: string;
  date: string;
  deliveryDate: string;
  supplierId: string;
  supplierName: string;
  supplierDebt: number;
  warehouse: string;
  handler: string; // 经手人
  invoiceType: string;
  remark: string;
  maker: string;   // 制单人
  auditor: string; // 审核人
  status: DocStatus;
  items: BillLineItem[];
  totalCases: number;
  totalLooseQty: number;
  totalAmount: number;
  paidAmount: number;
  prepaidUsed?: number;
  creditOffsetAmount?: number;
  settlementMode?: 'credit' | 'paid' | 'partial';
  linkedOrderRequestIds?: string[];
}

export type SalesDocType = 'order' | 'outbound' | 'return';

export interface SalesDocument {
  id: string;
  docType: SalesDocType; // 批发订货单 / 批发销售单 / 销售退货单
  docNo: string;
  date: string;
  deliveryDate: string;
  customerId: string;
  customerName: string;
  customerDebt: number;
  warehouse: string;
  handler: string;
  remark: string;
  maker: string;
  auditor: string;
  status: DocStatus;
  items: BillLineItem[];
  totalCases: number;
  totalLooseQty: number;
  totalAmount: number;
  totalCost: number;
  profit: number;
  receivedAmount: number;
  paymentMethod: PaymentMethod;
  settlementMode?: 'credit' | 'paid' | 'partial';
  // WMS state-machine fields
  wmsSent?: boolean;
  wmsStatus?: 'none' | 'dispatched' | 'picking' | 'checking' | 'staged' | 'delivered';
  wmsDispatcher?: string;
  wmsDispatchedAt?: string;
  wmsDiff?: number;
  creditOffsetAmount?: number;
  returnPostedProductIds?: string[];
}

export interface FinanceRecord {
  id: string;
  docNo: string;
  type:
    | 'supplier_pay'
    | 'supplier_prepay'
    | 'supplier_refund'
    | 'customer_receive'
    | 'customer_refund';
  partnerId: string;
  partnerName: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  handler: string;
  remark: string;
  linkedDocId?: string;
  linkedDocNo?: string;
  status?: 'active' | 'voided';
  voidedAt?: string;
  refundSource?: 'payable' | 'prepaid';
  allocations?: Array<{ docId: string; amount: number }>;
}

export interface StocktakeRecord {
  id: string;
  createdAt: string;
  warehouse: string;
  items: Array<{
    productId: string;
    productCode: string;
    name: string;
    systemQty: number;
    actualQty: number;
    diff: number;
    costDiff: number;
  }>;
  totalDiffValue: number;
  note: string;
  mode?: 'manual' | 'micro_fix' | 'auto_transfer_balance';
}

export interface TransferRecord {
  id: string;
  createdAt: string;
  fromWarehouse: string;
  toWarehouse: string;
  items: Array<{
    productId: string;
    name: string;
    qty: number;
    autoBalancedQty?: number;
    fromBefore?: number;
    fromAfter?: number;
    toBefore?: number;
    toAfter?: number;
  }>;
  note: string;
}

export interface CustomerProductPrice {
  customerId: string;
  productId: string;
  casePrice: number;
  loosePrice: number;
  lastDate: string;
  docNo: string;
}

export type PickPriority = '即时' | '明天' | '等通知' | '下一批';
export type WmsRole = '拣货' | '复核' | '装车' | '卸货' | '盘点';

export interface PickScheme {
  id: string;
  name: string;
  zone: string;
  splitCaseLoose: boolean;
  sortByBin: boolean;
  fallbackNoBinZone: boolean;
  excludedProductIds: string[];
  enabled: boolean;
}

export interface PickTaskLine {
  id: string;
  productId: string;
  productCode: string;
  name: string;
  packSpec: string;
  binLocation: string;
  unitType: '整件' | '散件';
  expectedQty: number;
  pickedQty: number;
  checkedQty?: number;
  shortageQty: number;
  shortageReason?: string;
}

export interface WmsWarehouse {
  id: string;
  code: string;
  name: string;
  store: string;
}

export interface WmsZone {
  id: string;
  warehouseId: string;
  code: string;
  name: string;
  splitMax?: number;
  splitMin?: number;
}

export interface WmsPicker {
  id: string;
  zoneId: string;
  code: string;
  name: string;
  priority: number;
}

export interface WmsExcludedItem {
  id: string;
  type: '商品' | '分类';
  code: string;
  name: string;
}

export interface PickTask {
  id: string;
  taskNo: string;
  salesDocId: string;
  salesDocNo: string;
  customerName: string;
  route: string;
  zone: string;
  priority: PickPriority;
  status: 'pending' | 'picking' | 'to_check' | 'checked' | 'voided';
  assignee: string;
  reviewStation?: string;
  paused?: boolean;
  pickLevel?: string;
  summaryNo?: string;
  totalBoxes?: number;
  checkedLines?: Array<{ lineId: string; boxNo: number; checkedQty: number; seq: number }>;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  lines: PickTaskLine[];
}

export interface CustomerToteBalance {
  id: string;
  customerCode: string;
  customerName: string;
  qty: number;
}

export interface CustomerToteLog {
  id: string;
  customerCode: string;
  customerName: string;
  type: 'issue' | 'recycle';
  qty: number;
  deliveryNo?: string;
  operator: string;
  createdAt: string;
  note?: string;
}

export interface HeldReviewOrder {
  id: string;
  salesDocNo: string;
  taskId: string;
  currentBoxNo: number;
  checkedEntries: Array<{
    seq: number;
    lineId: string;
    productCode: string;
    name: string;
    barcode: string;
    model: string;
    qty: number;
    boxNo: number;
  }>;
  savedAt: string;
}

export interface ToteBox {
  id: string;
  code: string;
  status: 'idle' | 'staged' | 'in_transit' | 'to_return';
  boundPackNo?: string;
  boundCustomer?: string;
  updatedAt: string;
}

export interface WmsCheckRecord {
  id: string;
  checkNo: string;
  prefix: 'PG' | 'RH' | 'PH';
  sourceDocNo: string;
  productId?: string;
  customerName: string;
  operator: string;
  role: WmsRole;
  createdAt: string;
  totalExpected: number;
  totalActual: number;
  diffQty: number;
  toteCodes: string[];
  status: 'active' | 'voided';
  note: string;
}

export interface StagingItem {
  id: string;
  packNo: string;
  salesDocId: string;
  salesDocNo: string;
  customerName: string;
  route: string;
  toteCodes: string[];
  totalCases: number;
  packedCases: number;
  stagedCases: number;
  handler: string;
  maker: string;
  remark: string;
  salesDate: string;
  stagedAt: string;
  status: 'staged' | 'shipped' | 'returned';
  driver?: string;
}

export interface ReturnDiffRecord {
  id: string;
  checkNo: string;
  returnDocNo: string;
  customerName: string;
  productCode: string;
  barcode: string;
  productName: string;
  warehouseName: string;
  maker: string;
  checker: string;
  expectedQty: number;
  qualifiedQty: number;
  defectiveQty: number;
  diffQty: number;
  resolution:
    | 'pending'
    | 'transport_damage'
    | 'customer_short'
    | 'warehouse_error'
    | 'waived';
  resolvedNote?: string;
  stocktakeGenerated?: boolean;
  stocktakeNo?: string;
  financeAdjusted?: boolean;
  createdAt: string;
}

export interface OrderRequest {
  id: string;
  reqNo: string;
  productId: string;
  productCode: string;
  productName: string;
  packSpec: string;
  packSize: number;
  supplierId: string;
  supplierName: string;
  caseQty: number;
  looseQty: number;
  unitCost: number;
  estimatedAmount: number;
  requestedBy: string;
  requestedAt: string;
  note: string;
  status: 'pending' | 'confirmed' | 'received' | 'rejected';
  confirmedBy?: string;
  confirmedAt?: string;
  deadlineDays?: number;
  deadlineDate?: string;
  linkedPurchaseDocNo?: string;
  paymentRegistered?: boolean;
  receivedUnits?: number;
}

export type PendingFinancePreset = {
  type: FinanceRecord['type'];
  partnerId: string;
  amount: number;
  remark: string;
  orderRequestId?: string;
  returnTab?: NavTab;
  pendingOrderConfirm?: {
    id: string;
    deadlineDays: number;
    deadlineDate: string;
    supplierId: string;
    caseQty: number;
    looseQty: number;
  };
  linkedDocId?: string;
  linkedDocNo?: string;
  linkedDocKind?: 'purchase' | 'sales';
} | null;

export type PendingPurchasePreset = {
  supplierId: string;
  productId: string;
  caseQty: number;
  looseQty: number;
  orderRequestId?: string;
  remark?: string;
} | null;

export interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  text: string;
}
