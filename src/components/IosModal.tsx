import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface IosModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}

export const IosModal: React.FC<IosModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/28 p-4 backdrop-blur-[6px]"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} overflow-hidden rounded-[22px] bg-white shadow-[0_24px_60px_rgba(0,0,0,0.18)] border border-black/[0.06]`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4">
          <div>
            <h3 className="text-[17px] font-semibold tracking-tight text-[#1C1C1E]">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-[12px] text-[#8E8E93]">{subtitle}</p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="关闭弹窗"
            className="ios-press flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F2F7] text-[#8E8E93] hover:text-[#1C1C1E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[78vh] overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
};
