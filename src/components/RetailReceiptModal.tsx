import React, { useRef, useState } from 'react';
import { Printer, QrCode, RotateCcw } from 'lucide-react';
import { IosModal } from './IosModal';

export interface RetailReceiptItem {
  name: string;
  barcode: string;
  productCode: string;
  qty: number;
  unit: string;
  standardPrice: number;
  actualPrice: number;
  amount: number;
}

export interface RetailReceiptData {
  docNo: string;
  date: string;
  printedAt: string;
  paymentLabel: string;
  remark: string;
  items: RetailReceiptItem[];
  standardTotal: number;
  actualTotal: number;
}

const QR_STORAGE_KEY = 'hengda_receipt_qr_v1';
const PAPER_STORAGE_KEY = 'hengda_receipt_paper_v1';

export type ReceiptPaperWidth = '80mm' | '58mm';

export function getReceiptSettings(): {
  paperWidth: ReceiptPaperWidth;
  qrDataUrl: string | null;
} {
  let paperWidth: ReceiptPaperWidth = '80mm';
  let qrDataUrl: string | null = null;
  try {
    const savedPaper = localStorage.getItem(PAPER_STORAGE_KEY);
    if (savedPaper === '58mm' || savedPaper === '80mm') {
      paperWidth = savedPaper;
    }
    qrDataUrl = localStorage.getItem(QR_STORAGE_KEY);
  } catch {
    // ignore
  }
  return { paperWidth, qrDataUrl };
}

export function saveReceiptPaperWidth(width: ReceiptPaperWidth) {
  try {
    localStorage.setItem(PAPER_STORAGE_KEY, width);
  } catch {
    // ignore
  }
}

export function saveReceiptQr(url: string | null) {
  try {
    if (url) {
      localStorage.setItem(QR_STORAGE_KEY, url);
    } else {
      localStorage.removeItem(QR_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

const DEFAULT_QR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21" shape-rendering="crispEdges">
  <rect width="21" height="21" fill="#fff"/>
  <path fill="#111" d="M0,0h7v7h-7zM1,1v5h5v-5zM2,2h3v3h-3z M14,0h7v7h-7zM15,1v5h5v-5zM16,2h3v3h-3z M0,14h7v7h-7zM1,15v5h5v-5zM2,16h3v3h-3z"/>
  <path fill="#111" d="M8,0h2v1h-2zM11,0h2v2h-2zM9,2h2v1h-2zM8,4h1v2h-1zM10,4h3v1h-3zM12,6h1v2h-1zM0,8h2v1h-2zM3,8h2v2h-2zM6,8h2v1h-2zM9,8h2v2h-2zM12,9h2v1h-2zM15,8h2v2h-2zM18,8h3v1h-3zM1,10h2v2h-2zM4,11h3v1h-3zM8,11h2v2h-2zM11,11h2v1h-2zM14,11h2v2h-2zM17,10h2v2h-2zM20,11h1v2h-1zM8,14h2v2h-2zM11,14h2v1h-2zM14,14h1v2h-1zM16,14h3v1h-3zM20,14h1v3h-1zM9,16h2v2h-2zM12,16h2v2h-2zM15,17h2v2h-2zM18,16h2v2h-2zM8,19h3v2h-3zM13,19h2v2h-2zM17,19h4v2h-4z"/>
</svg>`;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildReceiptHtml(
  receipt: RetailReceiptData,
  paperWidth: '80mm' | '58mm',
  qrDataUrl: string | null
): string {
  const qrHtml = qrDataUrl
    ? `<img src="${qrDataUrl}" alt="QR" style="width:66px;height:66px;object-fit:contain;display:block;margin:0 auto;" />`
    : `<div style="width:66px;height:66px;margin:0 auto;">${DEFAULT_QR_SVG}</div>`;

  const rowsHtml = receipt.items
    .map(
      (item, idx) => `
      <div class="item-block">
        <div class="item-name">${idx + 1}&nbsp;&nbsp;${escapeHtml(item.name)}</div>
        <div class="item-metrics">
          <span class="c-code">${escapeHtml(item.barcode || item.productCode)}</span>
          <span class="c-qty">${item.qty}${escapeHtml(item.unit)}</span>
          <span class="c-num">${item.standardPrice.toFixed(1)}</span>
          <span class="c-num">${item.actualPrice.toFixed(1)}</span>
          <span class="c-num">${item.amount.toFixed(1)}</span>
        </div>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(receipt.docNo)}</title>
<style>
  @page { size: ${paperWidth} auto; margin: 2mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${paperWidth === '80mm' ? '74mm' : '52mm'};
    margin: 0 auto;
    padding: 4px 2px 10px;
    font-family: "SimSun", "Songti SC", "Microsoft YaHei", sans-serif;
    color: #111;
    font-size: ${paperWidth === '80mm' ? '12px' : '10.5px'};
    line-height: 1.4;
  }
  .title {
    text-align: center;
    font-size: ${paperWidth === '80mm' ? '21px' : '17px'};
    letter-spacing: 2px;
    font-weight: 600;
    margin-bottom: 6px;
  }
  .meta-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 6px;
    margin-bottom: 4px;
  }
  .meta-left { flex: 1; min-width: 0; }
  .meta-left div { margin-bottom: 2px; word-break: break-all; }
  .meta-right { width: 74px; text-align: center; flex-shrink: 0; }
  .qr-cap { font-size: 10px; margin-top: 2px; }
  .table-hdr {
    display: flex;
    border-top: 1px solid #111;
    border-bottom: 1px solid #111;
    padding: 3px 0;
    font-weight: 500;
  }
  .item-block {
    border-bottom: 1px solid #333;
    padding: 4px 0;
  }
  .item-name { margin-bottom: 2px; font-weight: 500; }
  .item-metrics {
    display: flex;
    align-items: baseline;
    font-variant-numeric: tabular-nums;
  }
  .c-code { flex: 1.5; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .c-qty { flex: 0.7; text-align: right; }
  .c-num { flex: 0.85; text-align: right; }
  .total-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    border-bottom: 1px solid #111;
    padding: 6px 0;
    margin-bottom: 6px;
    font-variant-numeric: tabular-nums;
  }
  .total-final { font-size: ${paperWidth === '80mm' ? '16px' : '14px'}; font-weight: 700; }
  .footer { text-align: center; font-size: ${paperWidth === '80mm' ? '11px' : '9.5px'}; line-height: 1.5; }
</style>
</head>
<body>
  <div class="title">新恒大百货</div>
  <div class="meta-row">
    <div class="meta-left">
      <div>销售单号${escapeHtml(receipt.docNo)}</div>
      <div>日期：${escapeHtml(receipt.date)}</div>
      <div>备注${receipt.remark ? `：${escapeHtml(receipt.remark)}` : ''}</div>
    </div>
    <div class="meta-right">
      ${qrHtml}
      <div class="qr-cap">扫码添加好友</div>
    </div>
  </div>

  <div class="table-hdr">
    <span class="c-code" style="text-align:left;">全称</span>
    <span class="c-qty">数量</span>
    <span class="c-num">单价</span>
    <span class="c-num">折后价</span>
    <span class="c-num">金额</span>
  </div>

  ${rowsHtml}

  <div class="total-row">
    <span>折前金额：&nbsp;${receipt.standardTotal.toFixed(1)}</span>
    <span>折后金额：&nbsp;<strong class="total-final">${receipt.actualTotal.toFixed(1)}</strong></span>
  </div>

  <div class="footer">
    <div>地址：茂名市红旗南路19栋商铺第一间</div>
    <div>服务热线：0668-2759788</div>
    <div>打印时间：${escapeHtml(receipt.printedAt)}</div>
  </div>
</body>
</html>`;
}

export function printRetailReceipt(
  receipt: RetailReceiptData,
  paperWidth: '80mm' | '58mm',
  qrDataUrl: string | null
) {
  const html = buildReceiptHtml(receipt, paperWidth, qrDataUrl);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  }, 120);
}

interface RetailReceiptModalProps {
  open: boolean;
  receipt: RetailReceiptData | null;
  onClose: () => void;
}

export const RetailReceiptModal: React.FC<RetailReceiptModalProps> = ({
  open,
  receipt,
  onClose,
}) => {
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(() => {
    try {
      return localStorage.getItem(QR_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const qrInputRef = useRef<HTMLInputElement>(null);

  if (!open || !receipt) return null;

  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : null;
      if (url) {
        setQrDataUrl(url);
        try {
          localStorage.setItem(QR_STORAGE_KEY, url);
        } catch {
          // ignore
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const resetQr = () => {
    setQrDataUrl(null);
    try {
      localStorage.removeItem(QR_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <IosModal
      open={open}
      onClose={onClose}
      title="零售小票打印预览"
      subtitle={`单号 ${receipt.docNo} · ${receipt.paymentLabel}`}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        {/* Toolbar: Paper Width + Custom WeChat QR */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center rounded-[10px] bg-[#F2F2F7] p-0.5 text-[12px]">
            {(['80mm', '58mm'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperWidth(w)}
                className={`rounded-[8px] px-3 py-1 font-semibold transition-all ${
                  paperWidth === w
                    ? 'bg-white text-[#1C1C1E] shadow-2xs'
                    : 'text-[#8E8E93] hover:text-[#1C1C1E]'
                }`}
              >
                {w} 热敏纸
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={qrInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleQrUpload}
            />
            <button
              type="button"
              onClick={() => qrInputRef.current?.click()}
              className="ios-press flex items-center gap-1 rounded-[9px] bg-[#F2F2F7] px-2.5 py-1.5 text-[11.5px] font-medium text-[#3A3A3C] hover:bg-[#E5E5EA]"
            >
              <QrCode className="h-3.5 w-3.5 text-[#007AFF]" />
              更换微信二维码
            </button>
            {qrDataUrl && (
              <button
                type="button"
                onClick={resetQr}
                className="ios-press rounded-[9px] bg-[#F2F2F7] p-1.5 text-[#8E8E93] hover:text-[#1C1C1E]"
                title="恢复默认二维码"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Realistic Thermal Receipt Paper Preview */}
        <div className="flex justify-center rounded-[16px] bg-[#E5E5EA]/70 p-4 max-h-[58vh] overflow-y-auto">
          <div
            className="bg-white text-[#111] shadow-[0_6px_20px_rgba(0,0,0,0.12)] px-4 py-5 select-text"
            style={{
              width: paperWidth === '80mm' ? '310px' : '232px',
              fontFamily: '"SimSun", "Songti SC", "Microsoft YaHei", serif',
              fontSize: paperWidth === '80mm' ? '12px' : '10.5px',
            }}
          >
            <div
              className="text-center font-semibold tracking-[2px] mb-2"
              style={{ fontSize: paperWidth === '80mm' ? '21px' : '17px' }}
            >
              新恒大百货
            </div>

            {/* Header Info + QR */}
            <div className="flex items-start justify-between gap-2 mb-1.5">
              <div className="min-w-0 flex-1 space-y-0.5 leading-snug">
                <div className="break-all">销售单号{receipt.docNo}</div>
                <div>日期：{receipt.date}</div>
                <div>备注{receipt.remark ? `：${receipt.remark}` : ''}</div>
              </div>
              <div className="w-[70px] shrink-0 text-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="扫码添加好友"
                    className="mx-auto h-[64px] w-[64px] object-contain"
                  />
                ) : (
                  <div
                    className="mx-auto h-[64px] w-[64px]"
                    dangerouslySetInnerHTML={{ __html: DEFAULT_QR_SVG }}
                  />
                )}
                <div className="mt-0.5 text-[10px]">扫码添加好友</div>
              </div>
            </div>

            {/* 5-Column Table Header */}
            <div className="flex border-y border-[#111] py-1 text-[11.5px]">
              <span className="flex-[1.5] text-left">全称</span>
              <span className="flex-[0.7] text-right">数量</span>
              <span className="flex-[0.85] text-right">单价</span>
              <span className="flex-[0.85] text-right">折后价</span>
              <span className="flex-[0.85] text-right">金额</span>
            </div>

            {/* 2-Line Per-Item Rows */}
            <div>
              {receipt.items.map((item, idx) => (
                <div key={idx} className="border-b border-[#333] py-1.5">
                  <div className="mb-0.5 font-medium">
                    {idx + 1}&nbsp;&nbsp;{item.name}
                  </div>
                  <div className="flex items-baseline tabular-nums">
                    <span className="flex-[1.5] truncate pr-1">
                      {item.barcode || item.productCode}
                    </span>
                    <span className="flex-[0.7] text-right">
                      {item.qty}
                      {item.unit}
                    </span>
                    <span className="flex-[0.85] text-right">
                      {item.standardPrice.toFixed(1)}
                    </span>
                    <span className="flex-[0.85] text-right">
                      {item.actualPrice.toFixed(1)}
                    </span>
                    <span className="flex-[0.85] text-right">
                      {item.amount.toFixed(1)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Summary Row */}
            <div className="flex items-baseline justify-between border-b border-[#111] py-2 mb-2 tabular-nums">
              <span>折前金额：&nbsp;{receipt.standardTotal.toFixed(1)}</span>
              <span>
                折后金额：&nbsp;
                <strong style={{ fontSize: paperWidth === '80mm' ? '16px' : '14px' }}>
                  {receipt.actualTotal.toFixed(1)}
                </strong>
              </span>
            </div>

            {/* Store Address & Print Timestamp */}
            <div className="text-center text-[11px] leading-relaxed">
              <div>地址：茂名市红旗南路19栋商铺第一间</div>
              <div>服务热线：0668-2759788</div>
              <div>打印时间：{receipt.printedAt}</div>
            </div>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="ios-press rounded-[11px] bg-[#E5E5EA] px-4 py-2 text-[13px] font-medium text-[#1C1C1E]"
          >
            关闭
          </button>
          <button
            type="button"
            onClick={() => printRetailReceipt(receipt, paperWidth, qrDataUrl)}
            className="ios-press flex items-center gap-1.5 rounded-[11px] bg-[#007AFF] px-5 py-2 text-[13px] font-semibold text-white shadow-xs"
          >
            <Printer className="h-4 w-4" />
            立即打印小票
          </button>
        </div>
      </div>
    </IosModal>
  );
};
