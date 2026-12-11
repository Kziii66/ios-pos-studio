import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Plus,
  Wallet,
} from 'lucide-react';
import { getPurchaseUnpaid, getSalesUnpaid, useApp } from '../store/AppContext';
import type { FinanceRecord, NavTab, PaymentMethod, PendingFinancePreset } from '../types';
import { formatDateSlash, getTodayStr } from '../utils/dateHelper';
import { IosModal } from '../components/IosModal';
import { SearchableSelect } from '../components/SearchableSelect';

type FinanceTab = 'payable' | 'receivable' | 'ledger';

const METHOD_LABEL: Record<PaymentMethod, string> = {
  transfer: '对公转账',
  wechat: '微信',
  alipay: '支付宝',
  cash: '现金',
  card: '银行卡',
};

export const FinancePage: React.FC = () => {
  const {
    suppliers,
    customers,
    purchaseDocs,
    salesDocs,
    financeRecords,
    voidFinanceRecord,
    addFinanceRecord,
    settleDocumentCredit,
    confirmOrderRequest,
    pendingFinancePreset,
    setPendingFinancePreset,
    setActiveTab,
    showToast,
  } = useApp();
  const [tab, setTab] = useState<FinanceTab>('payable');
  const [modalOpen, setModalOpen] = useState(false);
  const [returnTabAfterSave, setReturnTabAfterSave] = useState<NavTab | null>(null);
  const [pendingOrderConfirm, setPendingOrderConfirm] = useState<
    NonNullable<PendingFinancePreset>['pendingOrderConfirm'] | null
  >(null);
  const [linkedDoc, setLinkedDoc] = useState<{
    kind: 'purchase' | 'sales';
    id: string;
    docNo: string;
  } | null>(null);
  const [expandedPartnerId, setExpandedPartnerId] = useState<string | null>(null);

  const [formType, setFormType] = useState<FinanceRecord['type']>('supplier_pay');
  const [refundSource, setRefundSource] = useState<'payable' | 'prepaid'>('payable');
  const isCustomerType = formType === 'customer_receive' || formType === 'customer_refund';
  const [partnerId, setPartnerId] = useState(suppliers[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('transfer');
  const [remark, setRemark] = useState('');

  useEffect(() => {
    if (!pendingFinancePreset) return;
    setTab(pendingFinancePreset.type === 'customer_receive' ? 'receivable' : 'payable');
    setFormType(pendingFinancePreset.type);
    setPartnerId(pendingFinancePreset.partnerId);
    setAmount(pendingFinancePreset.amount > 0 ? String(pendingFinancePreset.amount) : '');
    setMethod('transfer');
    setRemark(pendingFinancePreset.remark);
    setReturnTabAfterSave(pendingFinancePreset.returnTab ?? null);
    setPendingOrderConfirm(pendingFinancePreset.pendingOrderConfirm ?? null);
    setLinkedDoc(
      pendingFinancePreset.linkedDocId &&
        pendingFinancePreset.linkedDocNo &&
        pendingFinancePreset.linkedDocKind
        ? {
            kind: pendingFinancePreset.linkedDocKind,
            id: pendingFinancePreset.linkedDocId,
            docNo: pendingFinancePreset.linkedDocNo,
          }
        : null
    );
    setModalOpen(true);
    setPendingFinancePreset(null);
  }, [pendingFinancePreset, setPendingFinancePreset]);

  const unpaidPurchasesBySupplier = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        id: string;
        docNo: string;
        date: string;
        totalAmount: number;
        paidAmount: number;
        prepaidUsed: number;
        creditOffsetAmount: number;
        remaining: number;
      }>
    >();
    purchaseDocs
      .filter((d) => d.status === 'completed' && d.docType === 'inbound')
      .forEach((d) => {
        const usedPrepay = d.prepaidUsed ?? 0;
        const remaining = getPurchaseUnpaid(d);
        if (remaining <= 0.009) return;
        const list = map.get(d.supplierId) ?? [];
        list.push({
          id: d.id,
          docNo: d.docNo,
          date: d.date,
          totalAmount: d.totalAmount,
          paidAmount: d.paidAmount,
          prepaidUsed: usedPrepay,
          creditOffsetAmount: d.creditOffsetAmount ?? 0,
          remaining,
        });
        map.set(d.supplierId, list);
      });
    return map;
  }, [purchaseDocs]);

  const unpaidSalesByCustomer = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        id: string;
        docNo: string;
        date: string;
        totalAmount: number;
        receivedAmount: number;
        creditOffsetAmount: number;
        remaining: number;
      }>
    >();
    salesDocs
      .filter((d) => d.status === 'completed' && d.docType !== 'return')
      .forEach((d) => {
        const remaining = getSalesUnpaid(d);
        if (remaining <= 0.009) return;
        const list = map.get(d.customerId) ?? [];
        list.push({
          id: d.id,
          docNo: d.docNo,
          date: d.date,
          totalAmount: d.totalAmount,
          receivedAmount: d.receivedAmount,
          creditOffsetAmount: d.creditOffsetAmount ?? 0,
          remaining,
        });
        map.set(d.customerId, list);
      });
    return map;
  }, [salesDocs]);

  const totalPayable = useMemo(
    () => suppliers.reduce((s, x) => s + Math.max(0, x.payableBalance), 0),
    [suppliers]
  );
  const totalPrepaid = useMemo(
    () => suppliers.reduce((s, x) => s + Math.max(0, x.prepaidBalance), 0),
    [suppliers]
  );
  const totalReceivable = useMemo(
    () => customers.reduce((s, x) => s + Math.max(0, x.receivableBalance), 0),
    [customers]
  );

  const openModal = (
    type: FinanceRecord['type'],
    presetPartnerId?: string,
    presetAmount?: number,
    presetRemark?: string,
    presetDoc?: { kind: 'purchase' | 'sales'; id: string; docNo: string }
  ) => {
    setFormType(type);
    if (type === 'supplier_refund') {
      const sup = suppliers.find((s) => s.id === presetPartnerId);
      setRefundSource((sup?.payableBalance ?? 0) < -0.009 ? 'payable' : 'prepaid');
    }
    if (type === 'customer_receive' || type === 'customer_refund') {
      setPartnerId(presetPartnerId || customers[0]?.id || '');
    } else {
      setPartnerId(presetPartnerId || suppliers[0]?.id || '');
    }
    setAmount(presetAmount && presetAmount > 0 ? String(presetAmount) : '');
    setMethod('transfer');
    setRemark(presetRemark ?? '');
    setLinkedDoc(presetDoc ?? null);
    setPendingOrderConfirm(null);
    setReturnTabAfterSave(null);
    setModalOpen(true);
  };

  const handleCancelModal = () => {
    setModalOpen(false);
    const hadOrder = Boolean(pendingOrderConfirm);
    const dest = returnTabAfterSave;
    setPendingOrderConfirm(null);
    setLinkedDoc(null);
    setReturnTabAfterSave(null);
    if (dest) {
      setActiveTab(dest);
      if (hadOrder) {
        showToast('已取消预付款登记，原订货提醒仍保留在待确认列表', 'info');
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!amt || amt <= 0) return;

    if (linkedDoc) {
      const unpaidMax =
        linkedDoc.kind === 'purchase'
          ? (() => {
              const doc = purchaseDocs.find((d) => d.id === linkedDoc.id);
              return doc ? getPurchaseUnpaid(doc) : amt;
            })()
          : (() => {
              const doc = salesDocs.find((d) => d.id === linkedDoc.id);
              return doc ? getSalesUnpaid(doc) : amt;
            })();
      if (amt > unpaidMax + 0.009) {
        showToast(`本次核销金额不能超过剩余赊账 ¥${unpaidMax.toFixed(2)}`, 'warning');
        return;
      }
      settleDocumentCredit({
        docKind: linkedDoc.kind,
        docId: linkedDoc.id,
        amount: amt,
        method,
        remark: remark.trim() || `核销赊账单 ${linkedDoc.docNo}`,
      });
    } else {
      if (formType === 'supplier_pay') {
        const curDebt = suppliers.find((s) => s.id === partnerId)?.payableBalance ?? 0;
        if (
          amt > curDebt + 0.009 &&
          !window.confirm(
            `本次付款金额 ¥${amt.toFixed(2)} 大于当前应付欠款 ¥${curDebt.toFixed(2)}，超额部分将记为供应商欠我方/多付，确定继续？`
          )
        ) {
          return;
        }
      } else if (formType === 'customer_receive') {
        const curDebt = customers.find((c) => c.id === partnerId)?.receivableBalance ?? 0;
        if (
          amt > curDebt + 0.009 &&
          !window.confirm(
            `本次收款金额 ¥${amt.toFixed(2)} 大于当前应收欠款 ¥${curDebt.toFixed(2)}，超额部分将记为客户预收/多收，确定继续？`
          )
        ) {
          return;
        }
      } else if (formType === 'supplier_refund') {
        const sup = suppliers.find((s) => s.id === partnerId);
        const limit =
          refundSource === 'prepaid'
            ? sup?.prepaidBalance ?? 0
            : Math.abs(Math.min(0, sup?.payableBalance ?? 0));
        if (amt > limit + 0.009) {
          showToast(`退款金额不能超过可退余额 ¥${limit.toFixed(2)}`, 'warning');
          return;
        }
      } else if (formType === 'customer_refund') {
        const cus = customers.find((c) => c.id === partnerId);
        const limit = Math.abs(Math.min(0, cus?.receivableBalance ?? 0));
        if (amt > limit + 0.009) {
          showToast(`退还金额不能超过多收余额 ¥${limit.toFixed(2)}`, 'warning');
          return;
        }
      }

      const partnerName =
        isCustomerType
          ? customers.find((c) => c.id === partnerId)?.name ?? ''
          : suppliers.find((s) => s.id === partnerId)?.name ?? '';

      addFinanceRecord({
        type: formType,
        partnerId,
        partnerName,
        date: getTodayStr(),
        amount: amt,
        method,
        handler: '出纳小陈',
        remark: remark.trim() || '常规往来结算',
        refundSource: formType === 'supplier_refund' ? refundSource : undefined,
      });
    }

    if (pendingOrderConfirm) {
      confirmOrderRequest({
        ...pendingOrderConfirm,
        jumpToFinance: false,
        markPaymentRegistered: true,
      });
      setPendingOrderConfirm(null);
    }

    setLinkedDoc(null);
    setModalOpen(false);
    if (returnTabAfterSave) {
      const dest = returnTabAfterSave;
      setReturnTabAfterSave(null);
      setActiveTab(dest);
      showToast('预付款登记完成，已自动返回「订货确认」');
    }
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
              {suppliers.map((s) => {
                const unpaidBills = unpaidPurchasesBySupplier.get(s.id) ?? [];
                const isExpanded = expandedPartnerId === `sup-${s.id}`;
                return (
                  <React.Fragment key={s.id}>
                    <tr className="hover:bg-[#F9F9FB]">
                      <td className="px-5 py-3 tabular-nums text-[#8E8E93]">{s.code}</td>
                      <td className="px-4 py-3 font-semibold text-[#1C1C1E]">{s.name}</td>
                      <td className="px-4 py-3 text-[#8E8E93]">{s.category}</td>
                      <td className="px-4 py-3 tabular-nums text-[#3A3A3C]">
                        {s.contact} · {s.phone}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#007AFF]">
                        ¥{s.prepaidBalance.toFixed(2)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums font-bold ${
                          s.payableBalance < 0
                            ? 'text-[#007AFF]'
                            : s.payableBalance > 0
                              ? 'text-[#FF3B30]'
                              : 'text-[#8E8E93]'
                        }`}
                      >
                        {s.payableBalance < 0
                          ? `供应商欠我方 ¥${Math.abs(s.payableBalance).toFixed(2)}`
                          : `¥${s.payableBalance.toFixed(2)}`}
                      </td>
                      <td className="px-5 py-3 text-right space-x-2">
                        {unpaidBills.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPartnerId(isExpanded ? null : `sup-${s.id}`)
                            }
                            className="inline-flex items-center gap-1 rounded-[8px] bg-[#FF9500]/15 px-2.5 py-1 text-[12px] font-semibold text-[#C97000] hover:bg-[#FF9500]/25"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            赊账单据 ({unpaidBills.length})
                          </button>
                        )}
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
                        {(s.payableBalance < -0.009 || s.prepaidBalance > 0.009) && (
                          <button
                            type="button"
                            onClick={() => openModal('supplier_refund', s.id)}
                            className="rounded-[8px] bg-[#5856D6]/12 px-3 py-1 text-[12px] font-semibold text-[#5856D6] hover:bg-[#5856D6]/20"
                          >
                            退回余款
                          </button>
                        )}
                      </td>
                    </tr>
                    {isExpanded && unpaidBills.length > 0 && (
                      <tr className="bg-[#F9F9FB]">
                        <td colSpan={7} className="px-6 py-3">
                          <div className="rounded-[12px] border border-black/[0.06] bg-white overflow-hidden">
                            <table className="w-full text-left text-[12px]">
                              <thead className="bg-[#F2F2F7]/80 text-[#8E8E93]">
                                <tr>
                                  <th className="px-3 py-2">进货单号</th>
                                  <th className="px-3 py-2">日期</th>
                                  <th className="px-3 py-2 text-right">单据总额</th>
                                  <th className="px-3 py-2 text-right">已付</th>
                                  <th className="px-3 py-2 text-right">预付抵扣</th>
                                  <th className="px-3 py-2 text-right">余款冲抵</th>
                                  <th className="px-3 py-2 text-right">剩余赊账</th>
                                  <th className="px-3 py-2 text-right">单据核销</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-black/[0.05]">
                                {unpaidBills.map((b) => (
                                  <tr key={b.id}>
                                    <td className="px-3 py-2 font-semibold tabular-nums text-[#007AFF]">
                                      {b.docNo}
                                    </td>
                                    <td className="px-3 py-2 tabular-nums text-[#8E8E93]">
                                      {formatDateSlash(b.date)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums">
                                      ¥{b.totalAmount.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums text-[#34C759]">
                                      ¥{b.paidAmount.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums text-[#5856D6]">
                                      ¥{b.prepaidUsed.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums text-[#007AFF]">
                                      ¥{b.creditOffsetAmount.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums font-bold text-[#FF3B30]">
                                      ¥{b.remaining.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right space-x-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const warnExcess =
                                            s.payableBalance < b.remaining - 0.009
                                              ? `\n\n⚠️ 注意：当前应付该供应商总欠款仅 ¥${s.payableBalance.toFixed(2)}（存在退货或多付余款），按本单全额付款 ¥${b.remaining.toFixed(2)} 将导致多付，请确认！`
                                              : '';
                                          if (
                                            !window.confirm(
                                              `确认全额结清进货单 ${b.docNo}（付款 ¥${b.remaining.toFixed(2)}）？${warnExcess}`
                                            )
                                          ) {
                                            return;
                                          }
                                          settleDocumentCredit({
                                            docKind: 'purchase',
                                            docId: b.id,
                                            amount: b.remaining,
                                            method: 'transfer',
                                            remark: `全额结清进货单 ${b.docNo}`,
                                          });
                                        }}
                                        className="rounded-[7px] bg-[#34C759] px-2.5 py-1 text-[11px] font-semibold text-white"
                                      >
                                        全额结清
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openModal(
                                            'supplier_pay',
                                            s.id,
                                            b.remaining,
                                            `部分还款 ${b.docNo}`,
                                            { kind: 'purchase', id: b.id, docNo: b.docNo }
                                          )
                                        }
                                        className="rounded-[7px] bg-[#007AFF]/10 px-2.5 py-1 text-[11px] font-semibold text-[#007AFF]"
                                      >
                                        部分还款
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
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
              {customers.map((c) => {
                const unpaidBills = unpaidSalesByCustomer.get(c.id) ?? [];
                const isExpanded = expandedPartnerId === `cus-${c.id}`;
                return (
                  <React.Fragment key={c.id}>
                    <tr className="hover:bg-[#F9F9FB]">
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
                          c.receivableBalance < 0
                            ? 'text-[#007AFF]'
                            : c.receivableBalance > 0
                              ? 'text-[#34C759]'
                              : 'text-[#8E8E93]'
                        }`}
                      >
                        {c.receivableBalance < 0
                          ? `多收/抵扣 ¥${Math.abs(c.receivableBalance).toFixed(2)}`
                          : `¥${c.receivableBalance.toFixed(2)}`}
                      </td>
                      <td className="px-5 py-3 text-right space-x-2">
                        {unpaidBills.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPartnerId(isExpanded ? null : `cus-${c.id}`)
                            }
                            className="inline-flex items-center gap-1 rounded-[8px] bg-[#FF9500]/15 px-2.5 py-1 text-[12px] font-semibold text-[#C97000] hover:bg-[#FF9500]/25"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            赊账单据 ({unpaidBills.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openModal('customer_receive', c.id)}
                          className="rounded-[8px] bg-[#34C759]/12 px-3 py-1 text-[12px] font-semibold text-[#248A3D] hover:bg-[#34C759]/20"
                        >
                          收款核销
                        </button>
                        {c.receivableBalance < -0.009 && (
                          <button
                            type="button"
                            onClick={() => openModal('customer_refund', c.id)}
                            className="rounded-[8px] bg-[#FF3B30]/10 px-3 py-1 text-[12px] font-semibold text-[#FF3B30] hover:bg-[#FF3B30]/18"
                          >
                            退还多收
                          </button>
                        )}
                      </td>
                    </tr>
                    {isExpanded && unpaidBills.length > 0 && (
                      <tr className="bg-[#F9F9FB]">
                        <td colSpan={7} className="px-6 py-3">
                          <div className="rounded-[12px] border border-black/[0.06] bg-white overflow-hidden">
                            <table className="w-full text-left text-[12px]">
                              <thead className="bg-[#F2F2F7]/80 text-[#8E8E93]">
                                <tr>
                                  <th className="px-3 py-2">销售单号</th>
                                  <th className="px-3 py-2">日期</th>
                                  <th className="px-3 py-2 text-right">单据总额</th>
                                  <th className="px-3 py-2 text-right">已收</th>
                                  <th className="px-3 py-2 text-right">余款冲抵</th>
                                  <th className="px-3 py-2 text-right">剩余赊账</th>
                                  <th className="px-3 py-2 text-right">单据核销</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-black/[0.05]">
                                {unpaidBills.map((b) => (
                                  <tr key={b.id}>
                                    <td className="px-3 py-2 font-semibold tabular-nums text-[#007AFF]">
                                      {b.docNo}
                                    </td>
                                    <td className="px-3 py-2 tabular-nums text-[#8E8E93]">
                                      {formatDateSlash(b.date)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums">
                                      ¥{b.totalAmount.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums text-[#34C759]">
                                      ¥{b.receivedAmount.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums text-[#007AFF]">
                                      ¥{b.creditOffsetAmount.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums font-bold text-[#FF9500]">
                                      ¥{b.remaining.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right space-x-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const warnExcess =
                                            c.receivableBalance < b.remaining - 0.009
                                              ? `\n\n⚠️ 注意：该客户当前总应收欠款仅 ¥${c.receivableBalance.toFixed(2)}（存在退货或多收余款），按本单全额收款 ¥${b.remaining.toFixed(2)} 将导致多收，请确认！`
                                              : '';
                                          if (
                                            !window.confirm(
                                              `确认全额结清销售单 ${b.docNo}（收款 ¥${b.remaining.toFixed(2)}）？${warnExcess}`
                                            )
                                          ) {
                                            return;
                                          }
                                          settleDocumentCredit({
                                            docKind: 'sales',
                                            docId: b.id,
                                            amount: b.remaining,
                                            method: 'transfer',
                                            remark: `全额收回销售单 ${b.docNo}`,
                                          });
                                        }}
                                        className="rounded-[7px] bg-[#34C759] px-2.5 py-1 text-[11px] font-semibold text-white"
                                      >
                                        全额结清
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openModal(
                                            'customer_receive',
                                            c.id,
                                            b.remaining,
                                            `部分收款 ${b.docNo}`,
                                            { kind: 'sales', id: b.id, docNo: b.docNo }
                                          )
                                        }
                                        className="rounded-[7px] bg-[#007AFF]/10 px-2.5 py-1 text-[11px] font-semibold text-[#007AFF]"
                                      >
                                        部分收款
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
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
                <th className="px-4 py-3 text-right">状态 / 操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {financeRecords.map((rec) => (
                <tr
                  key={rec.id}
                  className={`hover:bg-[#F9F9FB] ${rec.status === 'voided' ? 'opacity-50 line-through' : ''}`}
                >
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
                          : rec.type === 'supplier_refund'
                          ? 'bg-[#5856D6]/12 text-[#5856D6]'
                          : rec.type === 'customer_refund'
                          ? 'bg-[#FF3B30]/12 text-[#FF3B30]'
                          : 'bg-[#FF9500]/15 text-[#C97000]'
                      }`}
                    >
                      {rec.type === 'customer_receive'
                        ? '客户收款单'
                        : rec.type === 'supplier_prepay'
                        ? '采购预付单'
                        : rec.type === 'supplier_refund'
                        ? '供应商退款单'
                        : rec.type === 'customer_refund'
                        ? '客户退款单'
                        : '采购付款单'}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium">{rec.partnerName}</td>
                  <td className="px-4 py-3 tabular-nums text-[#8E8E93]">{rec.date}</td>
                  <td className="px-4 py-3">{METHOD_LABEL[rec.method]}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold">
                    ¥{rec.amount.toFixed(2)}
                  </td>
                  <td className="px-5 py-3 text-[#8E8E93]">
                    {rec.linkedDocNo && (
                      <span className="mr-1.5 rounded bg-[#007AFF]/10 px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-[#007AFF]">
                        关联 {rec.linkedDocNo}
                      </span>
                    )}
                    {rec.remark}
                  </td>
                  <td className="px-4 py-3 text-right no-underline">
                    {rec.status === 'voided' ? (
                      <span className="rounded-full bg-[#8E8E93]/15 px-2 py-0.5 text-[11px] font-semibold text-[#8E8E93]">
                        已作废
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `确认作废冲销流水 ${rec.docNo}（${rec.partnerName} ¥${rec.amount.toFixed(2)}）？将回滚往来余额与关联单据。`
                            )
                          ) {
                            voidFinanceRecord(rec.id);
                          }
                        }}
                        className="rounded-[7px] bg-[#FF3B30]/10 px-2.5 py-1 text-[11px] font-semibold text-[#FF3B30]"
                      >
                        作废冲销
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Payment / Receipt Modal */}
      <IosModal
        open={modalOpen}
        onClose={handleCancelModal}
        title={
          linkedDoc
            ? `核销赊账单据 ${linkedDoc.docNo}`
            : formType === 'customer_receive'
              ? '登记客户收款核销'
              : formType === 'customer_refund'
                ? '退还客户多收款'
                : formType === 'supplier_refund'
                  ? '供应商退回余款'
                  : formType === 'supplier_prepay'
                    ? '登记采购预付单'
                    : '登记供应商采购付款'
        }
        subtitle={
          pendingOrderConfirm
            ? '提交后将确认订货并自动返回「订货确认」；点击取消则返回且保留原订货提醒'
            : undefined
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5 text-[13px]">
          <div>
            <label className="mb-1 block text-[12px] text-[#8E8E93]">
              {isCustomerType ? '批发客户' : '供应商'}
            </label>
            <SearchableSelect
              disabled={Boolean(linkedDoc || pendingOrderConfirm)}
              value={partnerId}
              onChange={setPartnerId}
              options={
                isCustomerType
                  ? customers.map((c) => ({
                      id: c.id,
                      label: c.name,
                      badge: `应收 ¥${c.receivableBalance.toFixed(2)}`,
                    }))
                  : suppliers.map((s) => ({
                      id: s.id,
                      label: s.name,
                      badge: `应付 ¥${s.payableBalance.toFixed(2)}`,
                    }))
              }
              placeholder={isCustomerType ? '搜索客户...' : '搜索供应商...'}
            />
          </div>

          {formType === 'supplier_refund' && (
            <div>
              <label className="mb-1 block text-[12px] text-[#8E8E93]">退款来源</label>
              <select
                value={refundSource}
                onChange={(e) => setRefundSource(e.target.value as 'payable' | 'prepaid')}
                className="h-10 w-full rounded-[10px] border border-black/10 bg-white px-3"
              >
                <option value="payable">
                  退应付红字余款（可退 ¥
                  {Math.abs(Math.min(0, suppliers.find((s) => s.id === partnerId)?.payableBalance ?? 0)).toFixed(2)}）
                </option>
                <option value="prepaid">
                  退预付款余额（可退 ¥{(suppliers.find((s) => s.id === partnerId)?.prepaidBalance ?? 0).toFixed(2)}）
                </option>
              </select>
            </div>
          )}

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
              onClick={handleCancelModal}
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
