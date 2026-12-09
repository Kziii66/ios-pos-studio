/**
 * Format YYYY-MM-DD to YYYY/MM/DD
 */
export function formatDateSlash(dateStr?: string): string {
  if (!dateStr) return '';
  const clean = dateStr.trim().slice(0, 10);
  if (!clean) return '';
  return clean.replace(/-/g, '/');
}

/**
 * Format YYYY-MM-DD to YYYY年MM月DD日
 */
export function formatDateCn(dateStr?: string): string {
  if (!dateStr) return '';
  const clean = dateStr.trim().slice(0, 10);
  const parts = clean.split(/[-/]/);
  if (parts.length !== 3) return clean;
  return `${parts[0]}年${parts[1]}月${parts[2]}日`;
}

/**
 * Return local YYYY-MM-DD
 */
export function getTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Offset a YYYY-MM-DD date string by N days
 */
export function addDaysStr(baseDate: string, days: number): string {
  const clean = baseDate.trim().slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Compute day difference (target - base) in whole days
 */
export function diffDaysStr(baseDate: string, targetDate: string): number {
  const [by, bm, bd] = baseDate.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = targetDate.slice(0, 10).split('-').map(Number);
  const b = new Date(by, (bm || 1) - 1, bd || 1).getTime();
  const t = new Date(ty, (tm || 1) - 1, td || 1).getTime();
  return Math.round((t - b) / (1000 * 60 * 60 * 24));
}
