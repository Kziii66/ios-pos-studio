import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus, Wallet } from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { FinanceRecord, PaymentMethod } from '../types';
import { IosModal } from '../components/IosModal';

type FinanceTab = 'payable' | 'receivable' | 'ledger';

const METHOD_LABEL: Record<PaymentMethod, string> = {
  transfer: '对公转账',
  wechat: '微信',
  alipay: '支付宝',
  cash: '现金',
  card: '银行卡',
};

export const FinancePage: React.FC = () => {
  const { suppliers, customers, financeRecords, addFinanceRecord } = useApp();
  const [tab, setTab] = useState<FinanceTab>('payable');
  const [modalOpen, setModalOpen] = useState(false);

  const [formType, setFormType] = useState<FinanceRecord['type']>('supplier_pay');
  const [partnerId, setPartnerId] = useState(suppliers[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('transfer');
  const [remark, setRemark] = useState('');

  const totalPayable = useMemo(
    () => suppliers.reduce((s, x) => s + x.payableBalance, 0),
    [suppliers]
  );
  const totalPrepaid = useMemo(
    () => suppliers.reduce((s, x) => s + x.prepaidBalance, 0),
    [suppliers]
  );
  const totalReceivable = useMemo(
    () => customers.reduce((s, x) => s + x.receivableBalance, 0),
    [customers]
  );

  const openModal = (type: FinanceRecord['type'], presetPartnerId?: string) => {
    setFormType(type);
    if (type === 'customer_receive') {
      setPartnerId(presetPartnerId || customers[0]?.id || '');
    } else {
      setPartnerId(presetPartnerId || suppliers[0]?.id || '');
    }
    setAmount('');
    setMethod('transfer');
    setRemark('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!amt || amt <= 0) return;
    const partnerName =
      formType === 'customer_receive'
        ? customers.find((c) => c.id === partnerId)?.name ?? ''
        : suppliers.find((s) => s.id === partnerId)?.name ?? '';

    addFinanceRecord({
      type: formType,
      partnerId,
      partnerName,
      date: new Date().toISOString().slice(0, 10),
      amount: amt,
      method,
      handler: '出纳小陈',
      remark: remark.trim() || '常规往来结算',
    });
    setModalOpen(false);
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#1C1C1E]">
            往来财务与对账
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#8E8E93]">
            供应商采购应付 / 预付账款与批发客户应收回款统一核销
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center rounded-[12px] bg-[#E5E5EA]/85 p-1">
            {[
              { id: 'payable' as const, label: '供应商应付对账' },
              { id: 'receivable' as const, label: '客户应收对账' },
              { id: 'ledger' as const, label: `收付款流水 (${financeRecords.length})` },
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

          <button
            type="button"
            onClick={() =>
              openModal(tab === 'receivable' ? 'customer_receive' : 'supplier_pay')
            }
            className="ios-press flex h-9 items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-3.5 text-[12.5px] font-semibold text-white shadow-xs"
          >
            <Plus className="h-4 w-4" />
            {tab === 'receivable' ? '登记客户收款' : '登记采购付款'}
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="ios-card p-4">
          <div className="flex items-center justify-between text-[12.5px] text-[#8E8E93]">
            <span>应付供应商总欠款</span>
            <ArrowUpRight className="h-4 w-4 text-[#FF3B30]" />
          </div>
          <div className="mt-1.5 tabular-nums text-[24px] font-bold text-[#FF3B30]">
            ¥{totalPayable.toFixed(2)}
          </div>
        </div>

        <div className="ios-card p-4">
          <div className="flex items-center justify-between text-[12.5px] text-[#8E8E93]">
            <span>应收批发客户总欠款</span>
            <ArrowDownLeft className="h-4 w-4 text-[#34C759]" />
          </div>
          <div className="mt-1.5 tabular-nums text-[24px] font-bold text-[#34C759]">
            ¥{totalReceivable.toFixed(2)}
          </div>
        </div>

        <div className="ios-card p-4">
          <div className="flex items-center justify-between text-[12.5px] text-[#8E8E93]">
            <span>采购预付款余额</span>
            <Wallet className="h-4 w-4 text-[#007AFF]" />
          </div>
          <div className="mt-1.5 tabular-nums text-[24px] font-bold text-[#007AFF]">
            ¥{totalPrepaid.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Supplier Payables Table */}
      {tab === 'payable' && (
        <div className="ios-card min-h-0 flex-1 overflow-auto">
          <table className="w-full text-left text-[13px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <th className="px-5 py-3">编码</th>
                <th className="px-4 py-3">供应商名称</th>
                <th className="px-4 py-3">主营品类</th>
                <th className="px-4 py-3">联系人 / 电话</th>
                <th className="px-4 py-3 text-right">预付款余额</th>
                <th className="px-4 py-3 text-right">当前应付欠款</th>
                <th className="px-5 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-[#F9F9FB]">
                  <td className="px-5 py-3 tabular-nums text-[#8E8E93]">{s.code}</td>
                  <td className="px-4 py-3 font-semibold text-[#1C1C1E]">{s.name}</td>
                  <td className="px-4 py-3 text-[#8E8E93]">{s.category}</td>
                  <td className="px-4 py-3 tabular-nums text-[#3A3A3C]">
                    {s.contact} · {s.phone}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#007AFF]">
                    ¥{s.prepaidBalance.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold text-[#FF3B30]">
                    ¥{s.payableBalance.toFixed(2)}
                  </td>
                  <td className="px-5 py-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => openModal('supplier_pay', s.id)}
                      className="rounded-[8px] bg-[#007AFF]/10 px-3 py-1 text-[12px] font-semibold text-[#007AFF] hover:bg-[#007AFF]/18"
                    >
                      付款核销
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal('supplier_prepay', s.id)}
                      className="rounded-[8px] bg-[#F2F2F7] px-3 py-1 text-[12px] font-medium text-[#3A3A3C] hover:bg-[#E5E5EA]"
                    >
                      预付
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Customer Receivables Table */}
      {tab === 'receivable' && (
        <div className="ios-card min-h-0 flex-1 overflow-auto">
          <table className="w-full text-left text-[13px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <th className="px-5 py-3">客户编码</th>
                <th className="px-4 py-3">批发客户名称</th>
                <th className="px-4 py-3">价格等级</th>
                <th className="px-4 py-3">配送路线</th>
                <th className="px-4 py-3">联系人 / 电话</th>
                <th className="px-4 py-3 text-right">当前应收欠款</th>
                <th className="px-5 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-[#F9F9FB]">
                  <td className="px-5 py-3 tabular-nums text-[#8E8E93]">{c.code}</td>
                  <td className="px-4 py-3 font-semibold text-[#1C1C1E]">{c.name}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[#007AFF]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#007AFF]">
                      {c.level}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#8E8E93]">{c.route}</td>
                  <td className="px-4 py-3 tabular-nums text-[#3A3A3C]">
                    {c.contact} · {c.phone}
                  </td>
                  <td
                    className={`px-4 py-3 text-right tabular-nums font-bold ${
                      c.receivableBalance > 0 ? 'text-[#34C759]' : 'text-[#8E8E93]'
                    }`}
                  >
                    ¥{c.receivableBalance.toFixed(2)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openModal('customer_receive', c.id)}
                      className="rounded-[8px] bg-[#34C759]/12 px-3 py-1 text-[12px] font-semibold text-[#248A3D] hover:bg-[#34C759]/20"
                    >
                      收款核销
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Finance Ledger */}
      {tab === 'ledger' && (
        <div className="ios-card min-h-0 flex-1 overflow-auto">
          <table className="w-full text-left text-[13px] whitespace-nowrap">
            <thead className="sticky top-0 bg-[#F9F9FB] text-[12px] text-[#8E8E93] border-b border-black/[0.06]">
              <tr>
                <th className="px-5 py-3">单号</th>
                <th className="px-4 py-3">类型</th>
                <th className="px-4 py-3">往来单位</th>
                <th className="px-4 py-3">日期</th>
                <th className="px-4 py-3">结算方式</th>
                <th className="px-4 py-3 text-right">金额</th>
                <th className="px-5 py-3">备注</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {financeRecords.map((rec) => (
                <tr key={rec.id} className="hover:bg-[#F9F9FB]">
                  <td className="px-5 py-3 tabular-nums font-semibold text-[#007AFF]">
                    {rec.docNo}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        rec.type === 'customer_receive'
                          ? 'bg-[#34C759]/12 text-[#248A3D]'
                          : rec.type === 'supplier_prepay'
                          ? 'bg-[#007AFF]/12 text-[#007AFF]'
                          : 'bg-[#FF9500]/15 text-[#C97000]'
                      }`}
                    >
                      {rec.type === 'customer_receive'
                        ? '客户收款单'
                        : rec.type === 'supplier_prepay'
                        ? '采购预付单'
                        : '采购付款单'}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium">{rec.partnerName}</td>
                  <td className="px-4 py-3 tabular-nums text-[#8E8E93]">{rec.date}</td>
                  <td className="px-4 py-3">{METHOD_LABEL[rec.method]}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold">
                    ¥{rec.amount.toFixed(2)}
                  </td>
                  <td className="px-5 py-3 text-[#8E8E93]">{rec.remark}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Payment / Receipt Modal */}
      <IosModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          formType === 'customer_receive'
            ? '登记客户收款核销'
            : formType === 'supplier_prepay'
            ? '登记采购预付单'
            : '登记供应商采购付款'
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5 text-[13px]">
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">
              {formType === 'customer_receive' ? '批发客户' : '供应商'}
            </label>
            <select
              value={partnerId}
              onChange={(e) => setPartnerId(e.target.value)}
              className="h-10 w-full rounded-[10px] border border-black/10 bg-white px-3"
            >
              {formType === 'customer_receive'
                ? customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (应收 ¥{c.receivableBalance.toFixed(2)})
                    </option>
                  ))
                : suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (应付 ¥{s.payableBalance.toFixed(2)})
                    </option>
                  ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[12px] text-[#8E8E93]">金额 (元) *</label>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-10 w-full rounded-[10px] border border-black/10 px-3 font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] text-[#8E8E93]">结算方式</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="h-10 w-full rounded-[10px] border border-black/10 bg-white px-3"
              >
                <option value="transfer">对公转账</option>
                <option value="wechat">微信</option>
                <option value="alipay">支付宝</option>
                <option value="cash">现金</option>
                <option value="card">银行卡</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">摘要备注</label>
            <input
              type="text"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="例如：结算11月货款"
              className="h-10 w-full rounded-[10px] border border-black/10 px-3"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="ios-press rounded-[11px] bg-[#E5E5EA] px-4 py-2 font-medium"
            >
              取消
            </button>
            <button
              type="submit"
              className="ios-press rounded-[11px] bg-[#007AFF] px-5 py-2 font-semibold text-white"
            >
              确认入账
            </button>
          </div>
        </form>
      </IosModal>
    </div>
  );
};
