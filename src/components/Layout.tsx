import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Building2,
  CheckCircle2,
  ClipboardList,
  Info,
  RotateCcw,
  ScanBarcode,
  Truck,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { NavTab } from '../types';
import { IosModal } from './IosModal';
import { QuickAppsBar } from './QuickAppsBar';

interface LayoutProps {
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'purchase', label: '进货管理', subtitle: '订货 · 进货 · 退货', icon: ClipboardList },
  { id: 'wholesale', label: '批发销售', subtitle: '客户开单 · 历史售价', icon: Truck },
  { id: 'retail', label: '零售查价收银', subtitle: '扫码查价 · 议价成交', icon: ScanBarcode },
  { id: 'inventory', label: '商品与库存', subtitle: '22列档案 · 盘点调拨', icon: Boxes },
  { id: 'finance', label: '往来财务', subtitle: '应付对账 · 应收回款', icon: Wallet },
  { id: 'master', label: '基本资料', subtitle: '供应商 · 批发客户', icon: Building2 },
  { id: 'analytics', label: '数据中心', subtitle: '进销汇总 · 排行榜', icon: BarChart3 },
];

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const {
    activeTab,
    setActiveTab,
    lowStockCount,
    soundEnabled,
    toggleSound,
    resetDemoData,
    toasts,
  } = useApp();
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F2F2F7] text-[#1C1C1E]">
      {/* iPadOS Frosted Glass Left Sidebar */}
      <aside className="flex h-full w-[216px] shrink-0 flex-col justify-between border-r border-black/[0.07] ios-glass px-3 py-4 select-none">
        <div>
          {/* Company Brand Header */}
          <div className="mb-5 flex items-center gap-2.5 px-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-gradient-to-br from-[#007AFF] to-[#5856D6] text-white shadow-sm font-bold text-[15px]">
              恒
            </div>
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold tracking-tight text-[#1C1C1E]">
                茂名新恒大百货
              </div>
              <div className="text-[11px] font-medium text-[#8E8E93]">
                批发进销存 · iOS版
              </div>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`ios-press flex w-full items-center justify-between rounded-[12px] px-3 py-2.5 text-left transition-all ${
                    isActive
                      ? 'bg-[#007AFF] text-white shadow-[0_4px_12px_rgba(0,122,255,0.28)]'
                      : 'text-[#1C1C1E] hover:bg-black/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-[17px] w-[17px] shrink-0 ${
                        isActive ? 'text-white' : 'text-[#007AFF]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium leading-tight">
                        {item.label}
                      </div>
                      <div
                        className={`truncate text-[10.5px] leading-tight mt-0.5 ${
                          isActive ? 'text-white/80' : 'text-[#8E8E93]'
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  {item.id === 'inventory' && lowStockCount > 0 && (
                    <span
                      className={`tabular-nums ml-1 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        isActive
                          ? 'bg-white/25 text-white'
                          : 'bg-[#FF9500]/15 text-[#C97000]'
                      }`}
                    >
                      {lowStockCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Utility Controls */}
        <div className="space-y-1 border-t border-black/[0.06] pt-3">
          <button
            onClick={toggleSound}
            className="ios-press flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-[12.5px] font-medium text-[#3A3A3C] hover:bg-black/[0.04]"
          >
            <span className="flex items-center gap-2">
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#34C759]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#8E8E93]" />
              )}
              提示音效
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                soundEnabled
                  ? 'bg-[#34C759]/15 text-[#248A3D]'
                  : 'bg-black/[0.06] text-[#8E8E93]'
              }`}
            >
              {soundEnabled ? '开启' : '静音'}
            </span>
          </button>

          <button
            onClick={() => setConfirmReset(true)}
            className="ios-press flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-[12.5px] font-medium text-[#8E8E93] hover:bg-black/[0.04] hover:text-[#1C1C1E]"
          >
            <RotateCcw className="h-4 w-4" />
            重置演示数据
          </button>
        </div>
      </aside>

      {/* Main Content Canvas */}
      <main className="relative flex flex-1 flex-col overflow-hidden">
        <QuickAppsBar />
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      </main>

      {/* Floating iOS Pill Toasts */}
      <div className="pointer-events-none fixed top-4 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="ios-glass flex items-center gap-2 rounded-full border border-black/[0.08] px-4 py-2 text-[13px] font-medium text-[#1C1C1E] shadow-[0_8px_24px_rgba(0,0,0,0.12)]"
          >
            {toast.type === 'success' && (
              <CheckCircle2 className="h-4 w-4 text-[#34C759]" />
            )}
            {toast.type === 'info' && <Info className="h-4 w-4 text-[#007AFF]" />}
            {toast.type === 'warning' && (
              <AlertTriangle className="h-4 w-4 text-[#FF9500]" />
            )}
            {toast.type === 'error' && (
              <AlertTriangle className="h-4 w-4 text-[#FF3B30]" />
            )}
            <span>{toast.text}</span>
          </div>
        ))}
      </div>

      {/* Confirm Reset Modal */}
      <IosModal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="重置演示数据"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-[14px] leading-relaxed text-[#3A3A3C]">
            将清空本地保存的采购单、批发单及导入数据，恢复为茂名新恒大百货默认演示数据。是否继续？
          </p>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              onClick={() => setConfirmReset(false)}
              className="ios-press rounded-[12px] bg-[#E5E5EA] px-4 py-2 text-[14px] font-medium text-[#1C1C1E]"
            >
              取消
            </button>
            <button
              onClick={() => {
                resetDemoData();
                setConfirmReset(false);
              }}
              className="ios-press rounded-[12px] bg-[#FF3B30] px-4 py-2 text-[14px] font-medium text-white"
            >
              确认重置
            </button>
          </div>
        </div>
      </IosModal>
    </div>
  );
};
