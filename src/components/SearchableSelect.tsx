import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export interface SearchableOption {
  id: string;
  label: string;
  sublabel?: string;
  badge?: string;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  options,
  value,
  onChange,
  placeholder = '输入关键词搜索...',
  disabled = false,
  className = '',
}) => {
  const selected = useMemo(
    () => options.find((o) => o.id === value) ?? null,
    [options, value]
  );

  const [query, setQuery] = useState(selected?.label ?? '');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery(selected?.label ?? '');
    }
  }, [selected?.label, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (open && selected && q === selected.label.toLowerCase())) {
      return options.slice(0, 20);
    }
    const starts: SearchableOption[] = [];
    const contains: SearchableOption[] = [];
    for (const opt of options) {
      const l = opt.label.toLowerCase();
      const s = (opt.sublabel ?? '').toLowerCase();
      if (l.startsWith(q) || s.startsWith(q)) {
        starts.push(opt);
      } else if (l.includes(q) || s.includes(q)) {
        contains.push(opt);
      }
    }
    return [...starts, ...contains].slice(0, 20);
  }, [options, query, open, selected]);

  return (
    <div className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8E8E93]" />
        <input
          type="text"
          disabled={disabled}
          value={query}
          onFocus={() => {
            if (!disabled) setOpen(true);
          }}
          onBlur={() => {
            setTimeout(() => {
              setOpen(false);
              setQuery(selected?.label ?? '');
            }, 150);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="h-8 w-full rounded-[8px] border border-black/10 bg-white pr-11 pl-7 text-[12.5px] font-medium text-[#1C1C1E] outline-none focus:border-[#007AFF] disabled:bg-[#F2F2F7] disabled:text-[#8E8E93]"
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {!disabled && query && open && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery('');
                setOpen(true);
              }}
              className="rounded-full p-0.5 text-[#8E8E93] hover:bg-black/[0.06]"
              title="清除"
            >
              <X className="h-3 w-3" />
            </button>
          )}
          <ChevronDown className="h-3.5 w-3.5 text-[#8E8E93] pointer-events-none" />
        </div>
      </div>

      {open && !disabled && (
        <div className="absolute right-0 left-0 z-40 mt-1 max-h-56 overflow-y-auto rounded-[11px] border border-black/10 bg-white p-1 shadow-[0_12px_32px_rgba(0,0,0,0.14)]">
          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-center text-[12px] text-[#8E8E93]">
              未找到匹配「{query}」的选项
            </div>
          ) : (
            filtered.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(opt.id);
                  setQuery(opt.label);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                  opt.id === value
                    ? 'bg-[#007AFF]/10 text-[#007AFF] font-semibold'
                    : 'hover:bg-[#F2F2F7] text-[#1C1C1E]'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate">{opt.label}</div>
                  {opt.sublabel && (
                    <div className="truncate text-[10.5px] text-[#8E8E93]">{opt.sublabel}</div>
                  )}
                </div>
                {opt.badge && (
                  <span className="shrink-0 rounded-full bg-black/[0.05] px-2 py-0.5 text-[10.5px] tabular-nums text-[#636366]">
                    {opt.badge}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
