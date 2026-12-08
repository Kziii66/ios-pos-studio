export type NavTab =
  | 'purchase'
  | 'wholesale'
  | 'retail'
  | 'inventory'
  | 'finance'
  | 'master'
  | 'analytics';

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
  stock: number;            // 库存数 (以散/基本单位计，或按件换算)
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
}

export interface FinanceRecord {
  id: string;
  docNo: string;
  type: 'supplier_pay' | 'supplier_prepay' | 'customer_receive';
  partnerId: string;
  partnerName: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  handler: string;
  remark: string;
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

export interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  text: string;
}
