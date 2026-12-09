import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Info,
  RotateCcw,
  ScanBarcode,
  Truck,
  UserCog,
  Volume2,
  VolumeX,
  Wallet,
  Warehouse,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { NavTab } from '../types';
import { IosModal } from './IosModal';
import { QuickAppsBar } from './QuickAppsBar';

interface LayoutProps {
  children: React.ReactNode;
}

interface NavItemMeta {
  id: NavTab;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroupMeta {
  key: string;
  title: string;
  accentColor: string;
  items: NavItemMeta[];
}

const NAV_GROUPS: NavGroupMeta[] = [
  {
    key: 'procurement',
    title: '采购补货',
    accentColor: 'text-[#007AFF]',
    items: [
      { id: 'purchase', label: '采购进退货', subtitle: '进货单 · 退货单 · 进价', icon: ClipboardList },
      { id: 'order_workflow', label: '订货确认', subtitle: '审批确认 · 超期预警', icon: BellRing },
    ],
  },
  {
    key: 'sales',
    title: '销售开单',
    accentColor: 'text-[#34C759]',
    items: [
      { id: 'wholesale', label: '批发销售', subtitle: '出仓 · 订货 · 退货 · 售价', icon: Truck },
      { id: 'retail', label: '零售查价收银', subtitle: '扫码查价 · 议价 · 小票', icon: ScanBarcode },
    ],
  },
  {
    key: 'warehouse',
    title: '仓储库存',
    accentColor: 'text-[#FF9500]',
    items: [
      { id: 'inventory', label: '商品与库存', subtitle: '22列档案 · 盘点 · 转仓', icon: Boxes },
      { id: 'wms', label: '智能仓储 WMS', subtitle: '拣货 · 复核 · 暂存仓', icon: Warehouse },
    ],
  },
  {
    key: 'finance_master',
    title: '财务与档案',
    accentColor: 'text-[#5856D6]',
    items: [
      { id: 'finance', label: '往来财务', subtitle: '应付赊账 · 应收核销', icon: Wallet },
      { id: 'analytics', label: '数据中心', subtitle: '经营总览 · 毛利排行', icon: BarChart3 },
      { id: 'master', label: '基本资料', subtitle: '供应商 · 客户 · 配送线', icon: Building2 },
    ],
  },
];

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const {
    activeTab,
    setActiveTab,
    lowStockCount,
    pendingWmsCount,
    userRole,
    setUserRole,
    orderRequests,
    overdueOrderRequests,
    soundEnabled,
    toggleSound,
    resetDemoData,
    toasts,
  } = useApp();
  const [confirmReset, setConfirmReset] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const pendingOrderCount = orderRequests.filter((r) => r.status === 'pending').length;

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F2F2F7] text-[#1C1C1E]">
      {/* iPadOS Frosted Glass Left Sidebar */}
      <aside className="flex h-full w-[224px] shrink-0 flex-col justify-between border-r border-black/[0.07] ios-glass px-3 py-4 select-none">
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Company Brand Header */}
          <div className="mb-3 flex items-center gap-2.5 px-2 shrink-0">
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

          {/* Role Switcher (管理者 / 员工) */}
          <div className="mb-3 flex shrink-0 items-center rounded-[10px] bg-black/[0.06] p-0.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setUserRole('manager')}
              className={`flex flex-1 items-center justify-center gap-1 rounded-[8px] py-1 font-semibold transition-all ${
                userRole === 'manager'
                  ? 'bg-white text-[#007AFF] shadow-2xs'
                  : 'text-[#8E8E93] hover:text-[#1C1C1E]'
              }`}
            >
              <UserCog className="h-3 w-3" />
              管理者
            </button>
            <button
              type="button"
              onClick={() => setUserRole('staff')}
              className={`flex flex-1 items-center justify-center gap-1 rounded-[8px] py-1 font-semibold transition-all ${
                userRole === 'staff'
                  ? 'bg-white text-[#34C759] shadow-2xs'
                  : 'text-[#8E8E93] hover:text-[#1C1C1E]'
              }`}
            >
              员工
            </button>
          </div>

          {/* Grouped Collapsible Navigation */}
          <nav className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
            {NAV_GROUPS.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.key]);
              const groupBadgeCount =
                group.key === 'procurement' && userRole === 'manager'
                  ? overdueOrderRequests.length || pendingOrderCount
                  : group.key === 'warehouse'
                    ? lowStockCount + pendingWmsCount
                    : 0;
              const groupBadgeIsUrgent =
                group.key === 'procurement' &&
                userRole === 'manager' &&
                overdueOrderRequests.length > 0;

              return (
                <div key={group.key} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    className="flex w-full items-center justify-between px-2 py-1 text-[11px] font-semibold tracking-wider text-[#8E8E93] hover:text-[#1C1C1E] transition-colors"
                  >
                    <span className="flex items-center gap-1">
                      {isCollapsed ? (
                        <ChevronRight className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                      {group.title}
                    </span>
                    {isCollapsed && groupBadgeCount > 0 && (
                      <span
                        className={`tabular-nums rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                          groupBadgeIsUrgent
                            ? 'bg-[#FF3B30]/15 text-[#FF3B30]'
                            : 'bg-[#FF9500]/15 text-[#C97000]'
                        }`}
                      >
                        {groupBadgeCount}
                      </span>
                    )}
                  </button>

                  {!isCollapsed && (
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const isActive = activeTab === item.id;
                        const displayLabel =
                          item.id === 'order_workflow'
                            ? userRole === 'manager'
                              ? '订货确认'
                              : '订货提醒'
                            : item.label;
                        const displaySubtitle =
                          item.id === 'order_workflow'
                            ? userRole === 'manager'
                              ? '审批确认 · 超期预警'
                              : '缺货提报 · 补货申请'
                            : item.subtitle;
                        return (
                          <button
                            key={item.id}
                            onClick={() => setActiveTab(item.id)}
                            className={`ios-press flex w-full items-center justify-between rounded-[11px] px-2.5 py-2 text-left transition-all ${
                              isActive
                                ? 'bg-[#007AFF] text-white shadow-[0_4px_12px_rgba(0,122,255,0.28)]'
                                : 'text-[#1C1C1E] hover:bg-black/[0.04]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                className={`h-[16px] w-[16px] shrink-0 ${
                                  isActive ? 'text-white' : group.accentColor
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="text-[13px] font-medium leading-tight">
                                  {displayLabel}
                                </div>
                                <div
                                  className={`truncate text-[10px] leading-tight mt-0.5 ${
                                    isActive ? 'text-white/80' : 'text-[#8E8E93]'
                                  }`}
                                >
                                  {displaySubtitle}
                                </div>
                              </div>
                            </div>
                            {item.id === 'order_workflow' &&
                              userRole === 'manager' &&
                              (overdueOrderRequests.length > 0 || pendingOrderCount > 0) && (
                                <span
                                  className={`tabular-nums ml-1 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                    isActive
                                      ? 'bg-white/25 text-white'
                                      : overdueOrderRequests.length > 0
                                        ? 'bg-[#FF3B30]/15 text-[#FF3B30]'
                                        : 'bg-[#FF9500]/15 text-[#C97000]'
                                  }`}
                                >
                                  {overdueOrderRequests.length > 0
                                    ? overdueOrderRequests.length
                                    : pendingOrderCount}
                                </span>
                              )}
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
                            {item.id === 'wms' && pendingWmsCount > 0 && (
                              <span
                                className={`tabular-nums ml-1 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isActive
                                    ? 'bg-white/25 text-white'
                                    : 'bg-[#007AFF]/12 text-[#007AFF]'
                                }`}
                              >
                                {pendingWmsCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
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
        {userRole === 'manager' &&
          overdueOrderRequests.length > 0 &&
          activeTab !== 'order_workflow' && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#FF3B30]/20 bg-[#FF3B30]/[0.07] px-4 py-1.5 text-[12px]">
            <div className="flex items-center gap-2 font-medium text-[#FF3B30]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                注意：有 {overdueOrderRequests.length} 笔已确认订货超期未录入进货单，疑似漏填进货单！
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('order_workflow')}
              className="ios-press shrink-0 rounded-full bg-[#FF3B30] px-3 py-0.5 text-[11px] font-semibold text-white"
            >
              立即查看处理
            </button>
          </div>
        )}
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
