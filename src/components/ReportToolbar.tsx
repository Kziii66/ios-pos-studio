import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from 'lucide-react';
import { getPresetDates, type DatePreset } from '../utils/reportHelper';

interface ReportToolbarProps {
  preset: DatePreset;
  startDate: string;
  endDate: string;
  onChangeDate: (preset: DatePreset, start: string, end: string) => void;
  keyword?: string;
  onChangeKeyword?: (val: string) => void;
  keywordPlaceholder?: string;
  extraControls?: React.ReactNode;
  onExport: () => void;
  exportLabel?: string;
}

export const ReportToolbar: React.FC<ReportToolbarProps> = ({
  preset,
  startDate,
  endDate,
  onChangeDate,
  keyword,
  onChangeKeyword,
  keywordPlaceholder = '搜索关键词...',
  extraControls,
  onExport,
  exportLabel = '导出 Excel (.xlsx)',
}) => {
  return (
    <div className="ios-card flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {/* Preset Pills */}
        <div className="flex items-center rounded-[10px] bg-[#F2F2F7] p-0.5 text-[12px]">
          {(
            [
              { id: 'today', label: '今日' },
              { id: 'month', label: '本月' },
              { id: 'year', label: '本年' },
              { id: 'all', label: '全部' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                const { start, end } = getPresetDates(item.id);
                onChangeDate(item.id, start, end);
              }}
              className={`rounded-[8px] px-2.5 py-1 font-medium transition-all ${
                preset === item.id
                  ? 'bg-white text-[#1C1C1E] shadow-2xs'
                  : 'text-[#8E8E93] hover:text-[#1C1C1E]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Custom Date Range */}
        <div className="flex items-center gap-1.5 text-[12px]">
          <input
            type="date"
            value={startDate}
            onChange={(e) => onChangeDate('custom', e.target.value, endDate)}
            className="h-8 rounded-[9px] border border-black/10 bg-white px-2 tabular-nums outline-none focus:border-[#007AFF]"
          />
          <span className="text-[#8E8E93]">至</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => onChangeDate('custom', startDate, e.target.value)}
            className="h-8 rounded-[9px] border border-black/10 bg-white px-2 tabular-nums outline-none focus:border-[#007AFF]"
          />
        </div>

        {onChangeKeyword && (
          <div className="relative w-48">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
            <input
              type="text"
              value={keyword ?? ''}
              onChange={(e) => onChangeKeyword(e.target.value)}
              placeholder={keywordPlaceholder}
              className="h-8 w-full rounded-[9px] bg-[#F2F2F7] pr-2.5 pl-8 text-[12px] outline-none focus:bg-white focus:ring-2 focus:ring-[#007AFF]/20"
            />
          </div>
        )}

        {extraControls}
      </div>

      <button
        type="button"
        onClick={onExport}
        className="ios-press flex h-8 items-center gap-1.5 rounded-[10px] bg-[#34C759]/12 px-3 text-[12px] font-semibold text-[#248A3D] hover:bg-[#34C759]/20"
      >
        <Download className="h-3.5 w-3.5" />
        {exportLabel}
      </button>
    </div>
  );
};

export const SortTh: React.FC<{
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
  align?: 'left' | 'right';
}> = ({ label, active, dir, onClick, align = 'left' }) => (
  <th
    onClick={onClick}
    className={`cursor-pointer select-none px-4 py-2.5 font-medium transition-colors hover:text-[#007AFF] ${
      align === 'right' ? 'text-right' : 'text-left'
    } ${active ? 'text-[#007AFF]' : ''}`}
  >
    <span className="inline-flex items-center gap-1">
      {label}
      {active ? (
        dir === 'asc' ? (
          <ArrowUp className="h-3 w-3" />
        ) : (
          <ArrowDown className="h-3 w-3" />
        )
      ) : (
        <ArrowUpDown className="h-3 w-3 opacity-35" />
      )}
    </span>
  </th>
);
