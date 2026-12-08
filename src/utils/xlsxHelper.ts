import * as XLSX from 'xlsx';
import type { BillLineItem, WholesaleProduct } from '../types';

/**
 * Exact 22-column company XLSX/CSV header order
 */
export const EXACT_PRODUCT_COLUMNS = [
  '商品编号',
  '条码',
  '名称',
  '散最新进价',
  '型号',
  '库存数',
  '可用库存',
  '件最新进价',
  '备注',
  '上次日期',
  '上次件价',
  '上次散价',
  '默认仓库',
  '店内码(T21)',
  '厂价(件)',
  '厂价(散)',
  '标签',
  '上次数量',
  '大条码',
  '主供应商',
  '货位',
  '成本价',
] as const;

export function parsePackSize(packSpec: string): number {
  if (!packSpec) return 1;
  const match = packSpec.match(/[xX*×]\s*(\d+)/);
  if (match && Number(match[1]) > 0) return Number(match[1]);
  const num = Number(packSpec);
  return !Number.isNaN(num) && num > 0 ? num : 1;
}

function toNum(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isNaN(n) ? 0 : n;
}

function toStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

export function exportProductsToXlsx(
  products: WholesaleProduct[],
  filename = `茂名新恒大百货_商品档案_${new Date().toISOString().slice(0, 10)}.xlsx`
) {
  const rows = products.map((p) => ({
    商品编号: p.productCode,
    条码: p.barcode,
    名称: p.name,
    散最新进价: p.latestLooseCost,
    型号: p.model,
    库存数: p.stock,
    可用库存: p.availableStock,
    件最新进价: p.latestCaseCost,
    备注: p.remark,
    上次日期: p.lastDate,
    上次件价: p.lastCasePrice,
    上次散价: p.lastLoosePrice,
    默认仓库: p.defaultWarehouse,
    '店内码(T21)': p.storeCode,
    '厂价(件)': p.factoryCasePrice,
    '厂价(散)': p.factoryLoosePrice,
    标签: p.tags,
    上次数量: p.lastQty,
    大条码: p.bigBarcode,
    主供应商: p.mainSupplier,
    货位: p.binLocation,
    成本价: p.costPrice,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: [...EXACT_PRODUCT_COLUMNS],
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '商品档案');
  XLSX.writeFile(workbook, filename);
}

export function exportBillToXlsx(
  title: string,
  docNo: string,
  partnerName: string,
  date: string,
  items: BillLineItem[]
) {
  const rows = items.map((item) => ({
    商品编号: item.productCode,
    商品名称: item.name,
    包装规格: item.packSpec,
    型号: item.model,
    条码: item.barcode,
    '数量(件)': item.caseQty,
    散数: item.looseQty,
    件价: item.casePrice,
    散价: item.loosePrice,
    '折扣(%)': item.discount,
    优惠金额: item.discountAmount,
    优惠后单价: item.discountedUnitPrice,
    金额: item.amount,
    产地: item.origin,
    是否计提: item.commissionable ? '是' : '否',
    库存量: item.stockQty,
    可用库存: item.availableStock,
    成本价: item.costPrice,
    批次: item.batchNo,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, `${title}_${docNo}`);
  XLSX.writeFile(workbook, `${title}_${docNo}_${partnerName}_${date}.xlsx`);
}

export async function importProductsFromFile(file: File): Promise<WholesaleProduct[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
  });

  const imported: WholesaleProduct[] = [];
  rawRows.forEach((row, idx) => {
    const name = toStr(row['名称'] ?? row['商品名称']);
    const productCode = toStr(row['商品编号']);
    if (!name && !productCode) return;

    const packSpec = toStr(row['包装规格']) || '1x1';
    const packSize = parsePackSize(packSpec);
    const latestCaseCost = toNum(row['件最新进价']);
    const latestLooseCost = toNum(row['散最新进价']);
    const factoryCasePrice = toNum(row['厂价(件)']);
    const factoryLoosePrice = toNum(row['厂价(散)']);
    const costPrice = toNum(row['成本价']) || latestLooseCost || (packSize > 0 ? Number((latestCaseCost / packSize).toFixed(2)) : 0);

    const stock = toNum(row['库存数']);
    const availableStock = row['可用库存'] === '' ? stock : toNum(row['可用库存']);

    imported.push({
      id: `imp-${Date.now()}-${idx}`,
      productCode: productCode || `IMP${String(idx + 1).padStart(6, '0')}`,
      barcode: toStr(row['条码']),
      name: name || productCode,
      packSpec,
      latestLooseCost,
      model: toStr(row['型号']),
      stock,
      availableStock,
      latestCaseCost,
      remark: toStr(row['备注']),
      lastDate: toStr(row['上次日期']) || '-  -',
      lastCasePrice: toNum(row['上次件价']),
      lastLoosePrice: toNum(row['上次散价']),
      defaultWarehouse: toStr(row['默认仓库']) || '主仓',
      storeCode: toStr(row['店内码(T21)']),
      factoryCasePrice,
      factoryLoosePrice,
      tags: toStr(row['标签']),
      lastQty: toNum(row['上次数量']),
      bigBarcode: toStr(row['大条码']),
      mainSupplier: toStr(row['主供应商']),
      binLocation: toStr(row['货位']),
      costPrice,
      wholesaleCasePrice: latestCaseCost > 0 ? Number((latestCaseCost * 1.18).toFixed(2)) : 0,
      wholesaleLoosePrice: latestLooseCost > 0 ? Number((latestLooseCost * 1.22).toFixed(2)) : 0,
      minStock: 10,
    });
  });

  return imported;
}
