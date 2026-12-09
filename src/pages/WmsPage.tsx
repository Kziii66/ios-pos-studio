import React, { useState } from 'react';
import { WmsOutboundView } from '../components/WmsOutboundView';
import { WmsPickingView } from '../components/WmsPickingView';
import { WmsReturnAuditView } from '../components/WmsReturnAuditView';

type WmsMainTab = 'picking' | 'outbound' | 'returns' | 'records';

export const WmsPage: React.FC = () => {
  const [tab, setTab] = useState<WmsMainTab>('picking');

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-hidden p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#1C1C1E]">
            智能仓储 · WMS 作业中心
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
            已审核销售单 → 批量送单锁定 → 分区拣货 → PG复核打包与周转箱 → 暂存仓出库 → 退货差异与五岗绩效
          </p>
        </div>

        <div className="flex items-center rounded-[12px] bg-[#E5E5EA]/85 p-1">
          {[
            { id: 'picking' as const, label: '送单与拣货' },
            { id: 'outbound' as const, label: '出货复核与暂存' },
            { id: 'returns' as const, label: '退货复核与差异' },
            { id: 'records' as const, label: '复核记录与绩效' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                tab === item.id
                  ? 'bg-white text-[#1C1C1E] shadow-2xs'
                  : 'text-[#8E8E93] hover:text-[#1C1C1E]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'picking' && <WmsPickingView />}
      {tab === 'outbound' && <WmsOutboundView />}
      {tab === 'returns' && <WmsReturnAuditView section="returns" />}
      {tab === 'records' && <WmsReturnAuditView section="records" />}
    </div>
  );
};
