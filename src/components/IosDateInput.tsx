import React, { useRef } from 'react';
import { Calendar, X } from 'lucide-react';
import { formatDateSlash } from '../utils/dateHelper';

interface IosDateInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  allowClear?: boolean;
}

export const IosDateInput: React.FC<IosDateInputProps> = ({
  value,
  onChange,
  placeholder = '年/月/日',
  className = '',
  allowClear = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const openPicker = () => {
    const el = inputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // Fallback below
      }
    }
    el.focus();
    el.click();
  };

  return (
    <div
      className={`relative inline-flex items-center justify-between gap-1.5 rounded-[10px] border border-black/[0.08] bg-white px-2.5 py-1.5 text-[12.5px] cursor-pointer select-none hover:border-[#007AFF]/50 transition-colors ${className}`}
      onClick={openPicker}
    >
      <span className={`tabular-nums truncate ${value ? 'text-[#1C1C1E]' : 'text-[#8E8E93]'}`}>
        {value ? formatDateSlash(value) : placeholder}
      </span>

      <div className="flex items-center gap-1 shrink-0">
        {allowClear && value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            className="rounded-full p-0.5 text-[#8E8E93] hover:bg-black/[0.06] hover:text-[#1C1C1E]"
            title="清除日期"
          >
            <X className="h-3 w-3" />
          </button>
        )}
        <Calendar className="h-3.5 w-3.5 text-[#8E8E93]" />
      </div>

      {/* Hidden native date input for reliable calendar popup without exposing browser yyyy/mm/日 mask */}
      <input
        ref={inputRef}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  );
};
