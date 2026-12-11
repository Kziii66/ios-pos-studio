import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import type { SalesDocument } from '../types';

export type DatePreset = 'today' | 'month' | 'year' | 'all' | 'custom';

export function extractCategory(tags: string): string {
  if (!tags || !tags.trim()) return '未分类';
  const first = tags.split(/[,，、/]/)[0]?.trim();
  return first || '未分类';
}

export function getPresetDates(preset: Exclude<DatePreset, 'custom'>): {
  start: string;
  end: string;
} {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const today = `${yyyy}-${mm}-${dd}`;

  if (preset === 'today') return { start: today, end: today };
  if (preset === 'month') return { start: `${yyyy}-${mm}-01`, end: today };
  if (preset === 'year') return { start: `${yyyy}-01-01`, end: today };
  return { start: '', end: '' };
}

export function filterValidSalesByDate(
  salesDocs: SalesDocument[],
  startDate: string,
  endDate: string
): SalesDocument[] {
  return salesDocs.filter((d) => {
    if (d.status === 'voided') return false;
    if (startDate && d.date < startDate) return false;
    if (endDate && d.date > endDate) return false;
    return true;
  });
}

export function filterCompletedSalesByDate(
  salesDocs: SalesDocument[],
  startDate: string,
  endDate: string,
): SalesDocument[] {
  return salesDocs.filter((d) => {
    if (d.status !== 'completed' || d.docType === 'order') return false;
    if (startDate && d.date < startDate) return false;
    if (endDate && d.date > endDate) return false;
    return true;
  });
}

export function exportRowsToXlsx(
  sheetName: string,
  filenamePrefix: string,
  rows: Array<Record<string, string | number>>
) {
  const safeRows = rows.length > 0 ? rows : [{ 提示: '当前筛选条件下暂无数据' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${filenamePrefix}_${dateStr}.xlsx`);
}

export function useSortable<T extends Record<string, unknown>>(
  rows: T[],
  defaultKey: keyof T,
  defaultDir: 'asc' | 'desc' = 'desc'
) {
  const [sortKey, setSortKey] = useState<keyof T>(defaultKey);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultDir);

  const toggleSort = (key: keyof T) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const sorted = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const as = String(av ?? '');
      const bs = String(bv ?? '');
      return sortDir === 'asc' ? as.localeCompare(bs, 'zh-CN') : bs.localeCompare(as, 'zh-CN');
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  return { sorted, sortKey, sortDir, toggleSort };
}
