import React, { useRef, useState } from 'react';
import {
  ArrowUpDown,
  ClipboardCheck,
  Image as ImageIcon,
  MinusCircle,
  PackagePlus,
  PlusCircle,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Settings2,
  ShoppingBag,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp, type QuickAppId } from '../store/AppContext';
import { IosModal } from './IosModal';
import {
  getReceiptSettings,
  saveReceiptPaperWidth,
  saveReceiptQr,
  type ReceiptPaperWidth,
} from './RetailReceiptModal';

interface QuickAppMeta {
  id: QuickAppId;
  label: string;
  group: 'shortcut' | 'master';
  icon: React.ComponentType<{ className?: string }>;
}

export const ALL_QUICK_APPS: QuickAppMeta[] = [
  { id: 'delivery_order', label: '配送顺序', group: 'shortcut', icon: ArrowUpDown },
  { id: 'product_search', label: '商品查询', group: 'shortcut', icon: Search },
  { id: 'product_gallery', label: '商品图片', group: 'shortcut', icon: ImageIcon },
  { id: 'add_product', label: '新增商品', group: 'shortcut', icon: PackagePlus },
  { id: 'customer_search', label: '客户查询', group: 'shortcut', icon: Users },
  { id: 'sales_outbound', label: '销售出仓单', group: 'shortcut', icon: Truck },
  { id: 'stocktake', label: '库存盘点单', group: 'shortcut', icon: ClipboardCheck },
  { id: 'add_customer', label: '新增客户', group: 'master', icon: UserPlus },
];

export const QuickAppsBar: React.FC = () => {
  const { pinnedQuickApps, triggerQuickApp, toggleQuickApp, userRole, showToast } = useApp();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paperWidth, setPaperWidth] = useState<ReceiptPaperWidth>(
    () => getReceiptSettings().paperWidth
  );
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(
    () => getReceiptSettings().qrDataUrl
  );
  const qrInputRef = useRef<HTMLInputElement>(null);

  const handlePaperChange = (w: ReceiptPaperWidth) => {
    setPaperWidth(w);
    saveReceiptPaperWidth(w);
    showToast(`零售小票纸宽已设为 ${w}`);
  };

  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : null;
      if (url) {
        setQrDataUrl(url);
        saveReceiptQr(url);
        showToast('小票微信二维码已更新');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleQrReset = () => {
    setQrDataUrl(null);
    saveReceiptQr(null);
    showToast('已恢复默认小票二维码', 'info');
  };

  const pinnedItems = ALL_QUICK_APPS.filter((a) => pinnedQuickApps.includes(a.id));
  const unpinnedItems = ALL_QUICK_APPS.filter((a) => !pinnedQuickApps.includes(a.id));

  return (
    <>
      {/* Top Frosted Shortcut Strip */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-black/[0.06] ios-glass px-4 py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <span className="mr-1 shrink-0 text-[11px] font-medium text-[#8E8E93]">
            快捷入口
          </span>
          {pinnedItems.length === 0 ? (
            <span className="text-[11.5px] text-[#AEAEB2]">
              暂未添加常用应用，点击右侧「常用应用设置」勾选
            </span>
          ) : (
            pinnedItems.map((app) => {
              const Icon = app.icon;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => triggerQuickApp(app.id)}
                  className="ios-press flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[12px] font-medium text-[#1C1C1E] shadow-2xs border border-black/[0.06] hover:border-[#007AFF]/40 hover:text-[#007AFF]"
                >
                  <Icon className="h-3.5 w-3.5 text-[#007AFF]" />
                  {app.label}
                </button>
              );
            })
          )}
        </div>

        {/* Admin Quick Apps Settings Trigger (Manager Only) */}
        {userRole === 'manager' && (
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="ios-press flex shrink-0 items-center gap-1.5 rounded-full bg-[#007AFF]/10 px-3 py-1 text-[12px] font-semibold text-[#007AFF] hover:bg-[#007AFF]/18"
            title="管理员常用应用配置"
          >
            <Settings2 className="h-3.5 w-3.5" />
            常用应用与打印设置
          </button>
        )}
      </div>

      {/* Quick Apps Settings Modal (iOS-ified version of the uploaded screenshot) */}
      <IosModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="常用应用与小票打印设置"
        subtitle="管理员统一配置：快捷入口与零售小票热敏纸/二维码"
        maxWidth="max-w-md"
      >
        <div className="space-y-5">
          {/* Section 1: 快捷功能 (Pinned -> click - to remove) */}
          <div>
            <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-[#8E8E93]">
              <span>快捷功能（已添加到顶部）</span>
              <span className="tabular-nums">{pinnedItems.length} 项</span>
            </div>
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-[14px] border border-black/[0.06] bg-white">
              {pinnedItems.length === 0 ? (
                <div className="py-5 text-center text-[13px] text-[#AEAEB2]">
                  暂无快捷功能，可从下方点击 + 添加
                </div>
              ) : (
                pinnedItems.map((app) => {
                  const Icon = app.icon;
                  return (
                    <div
                      key={app.id}
                      className="flex items-center justify-between px-4 py-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#007AFF] text-white">
                          <Icon className="h-4 w-4" />
                        </div>
                        <span className="text-[14px] font-medium text-[#1C1C1E]">
                          {app.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleQuickApp(app.id)}
                        className="ios-press text-[#8E8E93] hover:text-[#FF3B30]"
                        title="从快捷功能移除"
                      >
                        <MinusCircle className="h-5 w-5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Section 2: 资料 / 未添加功能 (Unpinned -> click + to add) */}
          <div>
            <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-[#8E8E93]">
              <span>全部资料与功能（点击 + 加入快捷）</span>
              <span className="tabular-nums">{unpinnedItems.length} 项待添加</span>
            </div>
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-[14px] border border-black/[0.06] bg-white">
              {unpinnedItems.length === 0 ? (
                <div className="py-4 text-center text-[13px] text-[#34C759]">
                  <ShoppingBag className="mx-auto mb-1 h-4 w-4" />
                  全部常用应用已加入顶部快捷栏
                </div>
              ) : (
                unpinnedItems.map((app) => {
                  const Icon = app.icon;
                  return (
                    <div
                      key={app.id}
                      className="flex items-center justify-between px-4 py-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#389BFF] text-white">
                          <Icon className="h-4 w-4" />
                        </div>
                        <span className="text-[14px] font-medium text-[#1C1C1E]">
                          {app.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleQuickApp(app.id)}
                        className="ios-press text-[#007AFF] hover:scale-105"
                        title="添加到快捷功能"
                      >
                        <PlusCircle className="h-5 w-5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Section 3: Thermal Receipt Printing Settings */}
          <div className="border-t border-black/[0.06] pt-4">
            <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-[#8E8E93]">
              <Printer className="h-3.5 w-3.5 text-[#007AFF]" />
              零售小票打印设置（成交后自动按此打印）
            </div>
            <div className="space-y-3 rounded-[14px] border border-black/[0.06] bg-white p-3.5 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[#1C1C1E]">热敏纸规格</span>
                <div className="flex items-center rounded-[9px] bg-[#F2F2F7] p-0.5 text-[12px]">
                  {(['80mm', '58mm'] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => handlePaperChange(w)}
                      className={`rounded-[7px] px-3 py-1 font-semibold transition-all ${
                        paperWidth === w
                          ? 'bg-white text-[#1C1C1E] shadow-2xs'
                          : 'text-[#8E8E93] hover:text-[#1C1C1E]'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-black/[0.05] pt-2.5">
                <div>
                  <div className="font-medium text-[#1C1C1E]">小票微信二维码</div>
                  <div className="text-[11px] text-[#8E8E93]">
                    {qrDataUrl ? '已使用自定义微信二维码' : '当前使用默认示例二维码'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={qrInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleQrUpload}
                  />
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="微信二维码"
                      className="h-8 w-8 rounded border border-black/10 object-contain"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => qrInputRef.current?.click()}
                    className="ios-press flex items-center gap-1 rounded-[8px] bg-[#007AFF]/10 px-2.5 py-1.5 text-[12px] font-semibold text-[#007AFF]"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    上传二维码
                  </button>
                  {qrDataUrl && (
                    <button
                      type="button"
                      onClick={handleQrReset}
                      className="ios-press rounded-[8px] bg-[#F2F2F7] p-1.5 text-[#8E8E93] hover:text-[#1C1C1E]"
                      title="恢复默认二维码"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="ios-press rounded-[12px] bg-[#007AFF] px-6 py-2 text-[14px] font-semibold text-white"
            >
              完成
            </button>
          </div>
        </div>
      </IosModal>
    </>
  );
};
