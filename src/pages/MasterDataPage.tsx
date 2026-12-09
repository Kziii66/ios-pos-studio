import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  CheckSquare,
  MapPin,
  Phone,
  Plus,
  Route,
  Search,
  Square,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { WholesaleCustomer } from '../types';
import { IosModal } from '../components/IosModal';

export const MasterDataPage: React.FC = () => {
  const {
    suppliers,
    customers,
    deliveryRoutes,
    masterSubTab,
    setMasterSubTab,
    masterSupplierSearch,
    setMasterSupplierSearch,
    quickActionSignal,
    addSupplier,
    addCustomer,
    reorderRouteCustomers,
    createDeliveryRoute,
    deleteDeliveryRoute,
    assignCustomersToRoute,
    removeCustomerFromRoute,
  } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedRoute, setSelectedRoute] = useState<string>('');

  // Create Route Modal & Customer Picker Modal
  const [routeCreateOpen, setRouteCreateOpen] = useState(false);
  const [newRouteName, setNewRouteName] = useState('');
  const [pickCustomersOpen, setPickCustomersOpen] = useState(false);
  const [pickCustomerIds, setPickCustomerIds] = useState<string[]>([]);
  const [pickSearch, setPickSearch] = useState('');

  const [supForm, setSupForm] = useState({
    code: '',
    name: '',
    contact: '',
    phone: '',
    category: '',
    address: '',
    notes: '',
  });

  const [cusForm, setCusForm] = useState({
    code: '',
    name: '',
    contact: '',
    phone: '',
    level: '一级批发' as WholesaleCustomer['level'],
    route: '',
    address: '',
    notes: '',
  });

  const routes = useMemo(() => {
    const set = new Set<string>(deliveryRoutes);
    customers.forEach((c) => {
      if (c.route && c.route.trim()) set.add(c.route.trim());
    });
    return Array.from(set);
  }, [deliveryRoutes, customers]);

  const activeRoute =
    selectedRoute && routes.includes(selectedRoute) ? selectedRoute : routes[0] ?? '';

  const routeCustomers = useMemo(() => {
    if (!activeRoute) return [];
    return customers
      .filter((c) => c.route === activeRoute)
      .sort((a, b) => (a.deliveryOrder || 999) - (b.deliveryOrder || 999));
  }, [customers, activeRoute]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.contact.toLowerCase().includes(q) ||
        s.phone.includes(q)
    );
  }, [suppliers, search]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.route.toLowerCase().includes(q) ||
        c.contact.toLowerCase().includes(q) ||
        c.phone.includes(q)
    );
  }, [customers, search]);

  useEffect(() => {
    if (masterSupplierSearch) {
      setSearch(masterSupplierSearch);
      setMasterSupplierSearch('');
    }
  }, [masterSupplierSearch, setMasterSupplierSearch]);

  useEffect(() => {
    if (quickActionSignal?.id === 'add_customer') {
      setCusForm({
        code: `KH${String(customers.length + 1).padStart(3, '0')}`,
        name: '',
        contact: '',
        phone: '',
        level: '一级批发',
        route: '',
        address: '',
        notes: '',
      });
      setModalOpen(true);
    }
  }, [quickActionSignal, customers.length]);

  const handleOpenAdd = () => {
    if (masterSubTab === 'suppliers') {
      setSupForm({
        code: `GYS${String(suppliers.length + 1).padStart(3, '0')}`,
        name: '',
        contact: '',
        phone: '',
        category: '',
        address: '',
        notes: '',
      });
    } else {
      setCusForm({
        code: `KH${String(customers.length + 1).padStart(3, '0')}`,
        name: '',
        contact: '',
        phone: '',
        level: '一级批发',
        route: activeRoute,
        address: '',
        notes: '',
      });
    }
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (masterSubTab === 'suppliers') {
      if (!supForm.name.trim()) return;
      addSupplier({ ...supForm, payableBalance: 0, prepaidBalance: 0 });
    } else {
      if (!cusForm.name.trim()) return;
      const routeTrimmed = cusForm.route.trim();
      const sameRouteCount = routeTrimmed
        ? customers.filter((c) => c.route === routeTrimmed).length
        : 0;
      addCustomer({
        ...cusForm,
        route: routeTrimmed,
        deliveryOrder: routeTrimmed ? sameRouteCount + 1 : 0,
        receivableBalance: 0,
      });
    }
    setModalOpen(false);
  };

  const moveCustomer = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= routeCustomers.length) return;
    const ids = routeCustomers.map((c) => c.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    reorderRouteCustomers(activeRoute, ids);
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#1C1C1E]">
            基本资料与配送顺序
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
            维护供应商、批发客户档案及各配送路线的固定送货顺序
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {masterSubTab !== 'delivery_order' && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  masterSubTab === 'suppliers' ? '搜索供应商...' : '搜客户名/电话/路线...'
                }
                className="h-9 w-48 rounded-[11px] bg-white pr-3 pl-8 text-[12.5px] border border-black/[0.06] outline-none focus:border-[#007AFF]"
              />
            </div>
          )}

          <div className="flex items-center rounded-[12px] bg-[#E5E5EA]/85 p-1">
            <button
              type="button"
              onClick={() => setMasterSubTab('suppliers')}
              className={`rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                masterSubTab === 'suppliers'
                  ? 'bg-white text-[#1C1C1E] shadow-2xs'
                  : 'text-[#8E8E93]'
              }`}
            >
              供应商档案 ({suppliers.length})
            </button>
            <button
              type="button"
              onClick={() => setMasterSubTab('customers')}
              className={`rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                masterSubTab === 'customers'
                  ? 'bg-white text-[#1C1C1E] shadow-2xs'
                  : 'text-[#8E8E93]'
              }`}
            >
              客户查询 ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => setMasterSubTab('delivery_order')}
              className={`rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition-all ${
                masterSubTab === 'delivery_order'
                  ? 'bg-white text-[#1C1C1E] shadow-2xs'
                  : 'text-[#8E8E93]'
              }`}
            >
              配送顺序
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-3.5 text-[12.5px] font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            {masterSubTab === 'suppliers' ? '新增供应商' : '新增客户'}
          </button>
        </div>
      </div>

      {/* Suppliers */}
      {masterSubTab === 'suppliers' && (
        <div className="grid flex-1 grid-cols-1 gap-3.5 overflow-y-auto md:grid-cols-2">
          {filteredSuppliers.map((s) => (
            <div key={s.id} className="ios-card p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#007AFF]/12 text-[#007AFF]">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[15.5px] font-semibold">{s.name}</div>
                    <div className="text-[12px] text-[#007AFF]">
                      {s.code} · {s.category}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#8E8E93]">应付欠款</div>
                  <div className="tabular-nums text-[15px] font-bold text-[#FF3B30]">
                    ¥{s.payableBalance.toFixed(2)}
                  </div>
                </div>
              </div>
              <div className="rounded-[12px] bg-[#F9F9FB] p-3 text-[12.5px] space-y-1.5 text-[#3A3A3C]">
                <div className="flex items-center gap-2">
                  <User className="h-3.5 w-3.5 text-[#8E8E93]" /> {s.contact}
                  <Phone className="ml-3 h-3.5 w-3.5 text-[#8E8E93]" />
                  <span className="tabular-nums">{s.phone}</span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-[#8E8E93]" /> {s.address}
                </div>
              </div>
              {s.notes && <div className="text-[12px] text-[#8E8E93]">备注：{s.notes}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Customers */}
      {masterSubTab === 'customers' && (
        <div className="grid flex-1 grid-cols-1 gap-3.5 overflow-y-auto md:grid-cols-2">
          {filteredCustomers.map((c) => (
            <div key={c.id} className="ios-card p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#34C759]/12 text-[#34C759]">
                    <Users className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[15.5px] font-semibold">{c.name}</div>
                    <div className="text-[12px] text-[#34C759] font-medium">
                      {c.code} · {c.level}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#8E8E93]">应收欠款</div>
                  <div className="tabular-nums text-[15px] font-bold text-[#007AFF]">
                    ¥{c.receivableBalance.toFixed(2)}
                  </div>
                </div>
              </div>
              <div className="rounded-[12px] bg-[#F9F9FB] p-3 text-[12.5px] space-y-1.5 text-[#3A3A3C]">
                <div className="flex items-center gap-2">
                  <User className="h-3.5 w-3.5 text-[#8E8E93]" /> {c.contact}
                  <Phone className="ml-3 h-3.5 w-3.5 text-[#8E8E93]" />
                  <span className="tabular-nums">{c.phone}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Route className="h-3.5 w-3.5 text-[#8E8E93]" /> 配送路线：
                  {c.route ? (
                    <>
                      <span>{c.route}</span>
                      <span className="rounded bg-[#007AFF]/10 px-1.5 py-0.5 text-[11px] font-semibold text-[#007AFF] tabular-nums">
                        第 {c.deliveryOrder} 站
                      </span>
                    </>
                  ) : (
                    <span className="text-[#AEAEB2]">未分配路线</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-[#8E8E93]" /> {c.address}
                </div>
              </div>
              {c.notes && <div className="text-[12px] text-[#8E8E93]">备注：{c.notes}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Delivery Sequence by Route */}
      {masterSubTab === 'delivery_order' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: User-Created Routes List */}
          <div className="ios-card flex flex-col overflow-hidden lg:col-span-4">
            <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3">
              <span className="text-[14px] font-semibold">自定义配送路线</span>
              <button
                type="button"
                onClick={() => {
                  setNewRouteName('');
                  setRouteCreateOpen(true);
                }}
                className="ios-press flex items-center gap-1 rounded-[9px] bg-[#007AFF] px-3 py-1.5 text-[12px] font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                新建路线
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
              {routes.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center px-4 text-center text-[#8E8E93]">
                  <Route className="mb-2 h-8 w-8 opacity-30" />
                  <div className="text-[13px] font-medium">暂无自定义路线</div>
                  <div className="mt-1 text-[11.5px] text-[#AEAEB2]">
                    点击右上角「+ 新建路线」，再从客户列表选取客户加入
                  </div>
                </div>
              ) : (
                routes.map((route) => {
                  const count = customers.filter((c) => c.route === route).length;
                  const active = route === activeRoute;
                  return (
                    <div
                      key={route}
                      onClick={() => setSelectedRoute(route)}
                      className={`group flex cursor-pointer items-center justify-between rounded-[12px] px-3.5 py-3 transition-all ${
                        active ? 'bg-[#007AFF] text-white' : 'hover:bg-[#F9F9FB]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Route
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-white' : 'text-[#007AFF]'
                          }`}
                        />
                        <span className="truncate text-[14px] font-medium">{route}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            active
                              ? 'bg-white/25 text-white'
                              : 'bg-[#F2F2F7] text-[#8E8E93]'
                          }`}
                        >
                          {count} 家
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteDeliveryRoute(route);
                          }}
                          className={`rounded p-1 opacity-70 hover:opacity-100 ${
                            active ? 'hover:bg-white/20 text-white' : 'hover:bg-[#FF3B30]/10 text-[#FF3B30]'
                          }`}
                          title="删除路线"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Customer Sequence inside Selected Route */}
          <div className="ios-card flex min-h-0 flex-col overflow-hidden lg:col-span-8">
            {!activeRoute ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-[#8E8E93]">
                <Route className="mb-3 h-10 w-10 opacity-30" />
                <div className="text-[15px] font-semibold text-[#1C1C1E]">
                  请先在左侧新建一条配送路线
                </div>
                <div className="mt-1 text-[12.5px] text-[#8E8E93]">
                  创建路线后，即可从已录入的客户列表中勾选客户并排定先后顺序
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewRouteName('');
                    setRouteCreateOpen(true);
                  }}
                  className="ios-press mt-4 flex items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-4 py-2 text-[13px] font-semibold text-white"
                >
                  <Plus className="h-4 w-4" />
                  立即创建第一条路线
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-5 py-3.5">
                  <div>
                    <div className="text-[15px] font-semibold text-[#1C1C1E]">
                      「{activeRoute}」配送顺序 ({routeCustomers.length} 家)
                    </div>
                    <div className="text-[12px] text-[#8E8E93]">
                      从已有客户列表选取加入本线，使用 ↑ ↓ 调整送货先后顺序
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setPickCustomerIds([]);
                      setPickSearch('');
                      setPickCustomersOpen(true);
                    }}
                    className="ios-press flex items-center gap-1.5 rounded-[10px] bg-[#007AFF] px-3.5 py-2 text-[12.5px] font-semibold text-white shadow-xs"
                  >
                    <UserPlus className="h-4 w-4" />
                    从客户列表选取
                  </button>
                </div>

                <div className="flex-1 divide-y divide-black/[0.05] overflow-y-auto px-5">
                  {routeCustomers.length === 0 ? (
                    <div className="flex h-48 flex-col items-center justify-center text-[#8E8E93]">
                      <div className="text-[13.5px] font-medium">
                        该路线暂未添加客户
                      </div>
                      <div className="mt-1 text-[12px]">
                        点击右上角「从客户列表选取」即可批量勾选客户加入
                      </div>
                    </div>
                  ) : (
                    routeCustomers.map((c, idx) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-4 py-3.5"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="tabular-nums flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#007AFF]/12 text-[14px] font-bold text-[#007AFF]">
                            {idx + 1}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[14.5px] font-semibold text-[#1C1C1E]">
                                {c.name}
                              </span>
                              <span className="rounded-full bg-[#F2F2F7] px-2 py-0.5 text-[11px] font-medium text-[#636366]">
                                {c.level}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-[12px] text-[#8E8E93]">
                              {c.contact || '未填联系人'} · {c.phone || '未填电话'} ·{' '}
                              {c.address || '未填地址'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveCustomer(idx, -1)}
                            className="ios-press flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#F2F2F7] text-[#1C1C1E] hover:bg-[#E5E5EA] disabled:opacity-30"
                            title="上移一位"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === routeCustomers.length - 1}
                            onClick={() => moveCustomer(idx, 1)}
                            className="ios-press flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#F2F2F7] text-[#1C1C1E] hover:bg-[#E5E5EA] disabled:opacity-30"
                            title="下移一位"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeCustomerFromRoute(c.id)}
                            className="ios-press ml-1 rounded-[9px] bg-[#FF3B30]/10 px-2.5 py-1.5 text-[12px] font-medium text-[#FF3B30] hover:bg-[#FF3B30]/18"
                            title="移出本路线"
                          >
                            移出
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Create Route Modal */}
      <IosModal
        open={routeCreateOpen}
        onClose={() => setRouteCreateOpen(false)}
        title="新建配送路线"
        maxWidth="max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = newRouteName.trim();
            if (!trimmed) return;
            createDeliveryRoute(trimmed);
            setSelectedRoute(trimmed);
            setRouteCreateOpen(false);
          }}
          className="space-y-4 text-[13px]"
        >
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">
              路线名称 *
            </label>
            <input
              required
              autoFocus
              type="text"
              value={newRouteName}
              onChange={(e) => setNewRouteName(e.target.value)}
              placeholder="例如：电白水东线、化州河西线"
              className="h-10 w-full rounded-[10px] border border-black/10 px-3"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRouteCreateOpen(false)}
              className="ios-press rounded-[10px] bg-[#E5E5EA] px-4 py-2 font-medium"
            >
              取消
            </button>
            <button
              type="submit"
              className="ios-press rounded-[10px] bg-[#007AFF] px-5 py-2 font-semibold text-white"
            >
              创建路线
            </button>
          </div>
        </form>
      </IosModal>

      {/* Pick Existing Customers Modal */}
      <IosModal
        open={pickCustomersOpen}
        onClose={() => setPickCustomersOpen(false)}
        title={`选取客户加入「${activeRoute}」`}
        subtitle="勾选已录入的批发客户，确认后将按顺序加入本路线"
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
            <input
              type="text"
              value={pickSearch}
              onChange={(e) => setPickSearch(e.target.value)}
              placeholder="搜索客户名称 / 联系人 / 电话..."
              className="h-9 w-full rounded-[10px] bg-[#F2F2F7] pr-3 pl-8 text-[13px] outline-none"
            />
          </div>

          <div className="max-h-72 divide-y divide-black/[0.05] overflow-y-auto rounded-[12px] border border-black/[0.06]">
            {customers
              .filter(
                (c) =>
                  c.route !== activeRoute &&
                  (!pickSearch.trim() ||
                    c.name.toLowerCase().includes(pickSearch.toLowerCase()) ||
                    c.contact.toLowerCase().includes(pickSearch.toLowerCase()))
              )
              .map((c) => {
                const checked = pickCustomerIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setPickCustomerIds((prev) =>
                        prev.includes(c.id)
                          ? prev.filter((x) => x !== c.id)
                          : [...prev, c.id]
                      )
                    }
                    className={`flex w-full items-center justify-between px-4 py-3 text-left text-[13px] ${
                      checked ? 'bg-[#007AFF]/[0.06]' : 'hover:bg-[#F9F9FB]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {checked ? (
                        <CheckSquare className="h-4 w-4 text-[#007AFF]" />
                      ) : (
                        <Square className="h-4 w-4 text-[#8E8E93]" />
                      )}
                      <div>
                        <div className="font-semibold text-[#1C1C1E]">{c.name}</div>
                        <div className="text-[11.5px] text-[#8E8E93]">
                          {c.contact} · {c.phone}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11.5px] text-[#8E8E93]">
                      {c.route ? `现属：${c.route}` : '未分配路线'}
                    </span>
                  </button>
                );
              })}
            {customers.filter((c) => c.route !== activeRoute).length === 0 && (
              <div className="py-8 text-center text-[13px] text-[#8E8E93]">
                所有已录入客户均已在本路线中
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[12.5px] text-[#8E8E93] tabular-nums">
              已选 {pickCustomerIds.length} 家客户
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPickCustomersOpen(false)}
                className="ios-press rounded-[10px] bg-[#E5E5EA] px-4 py-2 text-[13px] font-medium"
              >
                取消
              </button>
              <button
                type="button"
                disabled={pickCustomerIds.length === 0}
                onClick={() => {
                  assignCustomersToRoute(activeRoute, pickCustomerIds);
                  setPickCustomersOpen(false);
                }}
                className="ios-press rounded-[10px] bg-[#007AFF] px-5 py-2 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                确认加入本线
              </button>
            </div>
          </div>
        </div>
      </IosModal>

      {/* Add Modal */}
      <IosModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={masterSubTab === 'suppliers' ? '新增供应商档案' : '新增批发客户档案'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3 text-[13px]">
          {masterSubTab === 'suppliers' ? (
            <>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">供应商名称 *</label>
                <input
                  required
                  value={supForm.name}
                  onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                  className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">联系人</label>
                  <input
                    value={supForm.contact}
                    onChange={(e) => setSupForm({ ...supForm, contact: e.target.value })}
                    className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">电话</label>
                  <input
                    value={supForm.phone}
                    onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                    className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">主营品类</label>
                <input
                  value={supForm.category}
                  onChange={(e) => setSupForm({ ...supForm, category: e.target.value })}
                  className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">地址</label>
                <input
                  value={supForm.address}
                  onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                  className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">客户名称 *</label>
                <input
                  required
                  value={cusForm.name}
                  onChange={(e) => setCusForm({ ...cusForm, name: e.target.value })}
                  className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">联系人</label>
                  <input
                    value={cusForm.contact}
                    onChange={(e) => setCusForm({ ...cusForm, contact: e.target.value })}
                    className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">电话</label>
                  <input
                    value={cusForm.phone}
                    onChange={(e) => setCusForm({ ...cusForm, phone: e.target.value })}
                    className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">价格等级</label>
                  <select
                    value={cusForm.level}
                    onChange={(e) =>
                      setCusForm({
                        ...cusForm,
                        level: e.target.value as WholesaleCustomer['level'],
                      })
                    }
                    className="h-9 w-full rounded-[9px] border border-black/10 bg-white px-3"
                  >
                    <option value="一级批发">一级批发</option>
                    <option value="二级批发">二级批发</option>
                    <option value="商超客户">商超客户</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[#8E8E93]">配送路线</label>
                  <input
                    value={cusForm.route}
                    onChange={(e) => setCusForm({ ...cusForm, route: e.target.value })}
                    placeholder="如：电白水东线"
                    className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#8E8E93]">收货地址</label>
                <input
                  value={cusForm.address}
                  onChange={(e) => setCusForm({ ...cusForm, address: e.target.value })}
                  className="h-9 w-full rounded-[9px] border border-black/10 px-3"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="ios-press rounded-[10px] bg-[#E5E5EA] px-4 py-2 font-medium"
            >
              取消
            </button>
            <button
              type="submit"
              className="ios-press rounded-[10px] bg-[#007AFF] px-5 py-2 font-semibold text-white"
            >
              保存档案
            </button>
          </div>
        </form>
      </IosModal>
    </div>
  );
};
