import React from 'react';
import { Package, Printer } from 'lucide-react';
import type { WholesaleProduct } from '../types';
import { IosModal } from './IosModal';
import { formatDateCn, getTodayStr } from '../utils/dateHelper';

export interface CustomerTierConfig {
  label: '一级批发' | '二级批发' | '商超客户';
  multiplier: number; // e.g., 1.0, 1.05, 1.08
}

export const CUSTOMER_TIERS: CustomerTierConfig[] = [
  { label: '一级批发', multiplier: 1.0 },
  { label: '二级批发', multiplier: 1.05 },
  { label: '商超客户', multiplier: 1.08 },
];

interface QuotePreviewModalProps {
  open: boolean;
  onClose: () => void;
  products: WholesaleProduct[];
  tier: CustomerTierConfig;
}

export const QuotePreviewModal: React.FC<QuotePreviewModalProps> = ({
  open,
  onClose,
  products,
  tier,
}) => {
  const today = formatDateCn(getTodayStr());

  return (
    <IosModal
      open={open}
      onClose={onClose}
      title="带图报价预览（可直接截图发微信）"
      subtitle={`适用客户：${tier.label} · 报价日期：${today}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Clean Screenshot-Ready Quotation Card */}
        <div className="rounded-[20px] border border-black/[0.08] bg-[#F9F9FB] p-5">
          {/* Quote Header */}
          <div className="mb-4 flex items-center justify-between border-b border-black/[0.08] pb-3.5">
            <div>
              <div className="text-[18px] font-bold tracking-tight text-[#1C1C1E]">
                茂名新恒大百货 · 产品报价单
              </div>
              <div className="mt-0.5 text-[12px] text-[#8E8E93]">
                客户等级：<span className="font-semibold text-[#007AFF]">{tier.label}</span> ·
                报价日期：{today} · 共 {products.length} 款商品
              </div>
            </div>
            <span className="rounded-full bg-[#007AFF]/10 px-3 py-1 text-[12px] font-semibold text-[#007AFF]">
              欢迎下单配货
            </span>
          </div>

          {/* Product Grid with Photos */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {products.map((p) => {
              const caseQuote = Number((p.wholesaleCasePrice * tier.multiplier).toFixed(2));
              const looseQuote = Number((p.wholesaleLoosePrice * tier.multiplier).toFixed(2));
              return (
                <div
                  key={p.id}
                  className="overflow-hidden rounded-[16px] border border-black/[0.06] bg-white shadow-2xs"
                >
                  {/* Product Image Area */}
                  <div className="flex h-36 w-full items-center justify-center bg-[#F2F2F7] overflow-hidden">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center text-[#AEAEB2]">
                        <Package className="h-8 w-8 opacity-45" />
                        <span className="mt-1 text-[11px]">暂未上传图片</span>
                      </div>
                    )}
                  </div>

                  {/* Product Quote Details */}
                  <div className="p-3.5 space-y-1.5">
                    <div className="line-clamp-2 min-h-[38px] text-[13.5px] font-semibold leading-snug text-[#1C1C1E]">
                      {p.name}
                    </div>
                    <div className="flex items-center justify-between text-[11.5px] text-[#8E8E93]">
                      <span>规格 {p.packSpec}</span>
                      <span className="tabular-nums">{p.productCode}</span>
                    </div>
                    <div className="flex items-baseline justify-between border-t border-black/[0.05] pt-2">
                      <div>
                        <span className="text-[11px] text-[#8E8E93]">件价 </span>
                        <span className="tabular-nums text-[16px] font-bold text-[#FF3B30]">
                          ¥{caseQuote.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#3A3A3C] tabular-nums">
                        散价 ¥{looseQuote.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[12px] text-[#8E8E93]">
            提示：使用微信截图快捷键（Alt+A）即可直接框选上方卡片发送给客户
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="ios-press rounded-[11px] bg-[#E5E5EA] px-4 py-2 text-[13px] font-medium"
            >
              关闭
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="ios-press flex items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-4 py-2 text-[13px] font-semibold text-white"
            >
              <Printer className="h-4 w-4" />
              打印 / 另存 PDF
            </button>
          </div>
        </div>
      </div>
    </IosModal>
  );
};
