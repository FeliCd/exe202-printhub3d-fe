import { checkoutCustomLines, checkoutDisplay, checkoutStatus } from '../../utils/orderDisplay';
import { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  Layers,
  MapPin,
  Package,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  Ruler,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import api from '../../services/api';
import checkoutOrderService, { type CheckoutOrderDTO } from '../../services/checkoutOrderService';
import quotationService, { type CustomDTO } from '../../services/quotationService';
import subscriptionService, { type BenefitPreviewResponse } from '../../services/subscriptionService';
import { payOrder } from '../../services/paymentService';
import { downloadFile } from '../../services/fileVaultService';
import { getApiErrorMessage } from '../../utils/apiError';
import RulerSpecsViewer from '../../components/RulerSpecsViewer';
import Modal from '../../components/Modal';
import CancelCustomOrderModal from './CancelCustomOrderModal';
import RequestRequoteModal from './RequestRequoteModal';
import ReviewModal, { type ReviewCustomTarget, type ReviewTargetItem } from '../reviews/ReviewModal';
import { Modal3DViewer } from '../ruler-studio/Modal3DViewer';
import type { Design } from '../ruler-studio/model';
import { money, formatDateTime } from '../../utils/format';
import { RemoteState, Status } from '../../components/DataUI';

interface CheckoutOrderDetailCardProps {
  checkoutOrder: CheckoutOrderDTO;
  admin?: boolean;
  busy?: boolean;
  onRunAction: (fn: () => Promise<unknown>) => Promise<unknown>;
}

interface ChildDesignMeta {
  glbUrl: string | null;
  previewImageUrl: string | null;
  design: Design | null;
}

function extractDesignMeta(c: CustomDTO): ChildDesignMeta {
  if (!c.requirements || !c.requirements.trim().startsWith('{')) {
    return { glbUrl: null, previewImageUrl: null, design: null };
  }
  try {
    const p = JSON.parse(c.requirements) as Partial<Design> & {
      glbUrl?: string;
      previewImageUrl?: string;
      screenshotUrl?: string;
      imageUrl?: string;
    };
    return {
      glbUrl: p.glbUrl || null,
      previewImageUrl: p.previewImageUrl || p.screenshotUrl || p.imageUrl || null,
      design: p.rulerId ? (p as Design) : null,
    };
  } catch {
    return { glbUrl: null, previewImageUrl: null, design: null };
  }
}

function is3DModelUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('.stl') ||
    lower.includes('.step') ||
    lower.includes('.stp') ||
    lower.includes('.obj') ||
    lower.includes('/raw/upload/')
  );
}

function isImageUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('.png') ||
    lower.includes('.jpg') ||
    lower.includes('.jpeg') ||
    lower.includes('.webp') ||
    lower.includes('/image/upload/') ||
    lower.startsWith('data:image/')
  );
}

function resolveUnitQuotedPrice(item: CustomDTO): number {
  if (item.unitQuotedPrice != null && item.unitQuotedPrice > 0) {
    return item.unitQuotedPrice;
  }
  const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
  if (item.quotedPrice != null && item.quotedPrice > 0) {
    return Math.round(item.quotedPrice / qty);
  }
  return 0;
}

function resolveLineTotal(item: CustomDTO): number {
  if (item.quotedPrice != null && item.quotedPrice > 0) {
    return item.quotedPrice;
  }
  const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
  if (item.unitQuotedPrice != null && item.unitQuotedPrice > 0) {
    return item.unitQuotedPrice * qty;
  }
  return 0;
}

export default function CheckoutOrderDetailCard({
  checkoutOrder: co,
  admin = false,
  busy = false,
  onRunAction,
}: CheckoutOrderDetailCardProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [priceEdits, setPriceEdits] = useState<{ key: string; map: Record<string, string> }>({ key: '', map: {} });
  const [noteEdits, setNoteEdits] = useState<{ key: string; map: Record<string, string> }>({ key: '', map: {} });
  const [quoteErrors, setQuoteErrors] = useState<Record<string, string>>({});
  const [batchQuoteError, setBatchQuoteError] = useState<string>('');
  const [previewDesign, setPreviewDesign] = useState<{ design: Design; name: string } | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [buyerCancelOpen, setBuyerCancelOpen] = useState(false);
  const [buyerCancelError, setBuyerCancelError] = useState('');
  const [requoteModalOpen, setRequoteModalOpen] = useState(false);
  const [requoteError, setRequoteError] = useState('');
  const [reviewTarget, setReviewTarget] = useState<{
    orderItem?: ReviewTargetItem;
    customOrder?: ReviewCustomTarget;
  } | null>(null);

  const items: CustomDTO[] = checkoutCustomLines(co);

  const syncKey = `${co.id}:${co.summaryVersion ?? ''}:${items
    .map(i => `${i.id}:${i.unitQuotedPrice ?? ''}:${i.quotedPrice ?? ''}:${i.quoteNote ?? ''}`)
    .join('|')}`;

  const getPriceInput = (item: CustomDTO): string => {
    if (priceEdits.key === syncKey && priceEdits.map[item.id] !== undefined) {
      return priceEdits.map[item.id];
    }
    const unitVal = resolveUnitQuotedPrice(item);
    return unitVal > 0 ? String(unitVal) : '';
  };

  const getNoteInput = (item: CustomDTO): string => {
    if (noteEdits.key === syncKey && noteEdits.map[item.id] !== undefined) {
      return noteEdits.map[item.id];
    }
    return item.quoteNote || '';
  };

  const updatePriceInput = (itemId: string, val: string) => {
    setBatchQuoteError('');
    setPriceEdits(prev => ({
      key: syncKey,
      map: { ...(prev.key === syncKey ? prev.map : {}), [itemId]: val },
    }));
  };

  const updateNoteInput = (itemId: string, val: string) => {
    setNoteEdits(prev => ({
      key: syncKey,
      map: { ...(prev.key === syncKey ? prev.map : {}), [itemId]: val },
    }));
  };

  const activeItems = items.filter(i => (i.status || '').toUpperCase() !== 'CANCELLED');
  const quotableActiveItems = activeItems.filter(i =>
    ['REQUESTED', 'QUOTED'].includes((i.status || '').toUpperCase())
  );

  // Backend đã tính quotedPrice = lineTotal (= unitQuotedPrice * quantity), không nhân đôi quantity ở FE
  const computedItemsSubtotal =
    co.itemsSubtotal != null && co.itemsSubtotal > 0
      ? co.itemsSubtotal
      : activeItems.reduce((sum, item) => sum + resolveLineTotal(item), 0);

  const pb = co.pricingBreakdown ?? null;
  const shippingFeeDisplay = pb?.baseShippingFee ?? co.shippingFee ?? 30000;
  const isParentQuotable = ['PENDING_QUOTE', 'QUOTED'].includes(checkoutStatus(co).toUpperCase());
  const isBatchQuotable = admin && isParentQuotable && quotableActiveItems.length > 0;

  const [coPreviewState, setCoPreviewState] = useState<{
    key: string;
    data?: BenefitPreviewResponse;
    error?: string;
  } | null>(null);
  const [previewRevision, setPreviewRevision] = useState(0);
  const previewScope: 'CUSTOM' | 'MIXED' | 'MARKETPLACE' =
    co.orderType === 'MIXED' ? 'MIXED' : co.orderType === 'MARKETPLACE' ? 'MARKETPLACE' : 'CUSTOM';
  const shouldPreviewBenefits = !admin && co.readyForConfirm && !pb && computedItemsSubtotal > 0;
  const coPreviewKey = shouldPreviewBenefits
    ? `${co.id}:${co.summaryVersion}:${previewScope}:${computedItemsSubtotal}:${shippingFeeDisplay}`
    : '';

  useEffect(() => {
    if (!coPreviewKey) return;
    let cancelled = false;
    subscriptionService
      .previewBenefits({
        scope: previewScope,
        itemsSubtotal: computedItemsSubtotal,
        baseShippingFee: shippingFeeDisplay,
      })
      .then(data => {
        if (!cancelled) {
          setCoPreviewState({ key: coPreviewKey, data });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCoPreviewState({ key: coPreviewKey, error: 'Không thể tải bảng giá sau ưu đãi. Hãy thử lại trước khi xác nhận.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [coPreviewKey, previewScope, computedItemsSubtotal, shippingFeeDisplay, previewRevision]);

  const coPreview = coPreviewKey && coPreviewState?.key === coPreviewKey ? coPreviewState.data : null;
  const previewError = coPreviewState?.key === coPreviewKey ? coPreviewState.error || '' : '';
  const hasServerBenefitSnapshot =
    pb?.pricingStage === 'LOCKED' ||
    (co.discountAmount ?? 0) > 0 ||
    (co.shippingDiscountAmount ?? 0) > 0 ||
    !!co.appliedSubscriptionName ||
    !!co.priorityProduction;

  const itemsSubtotalDisplay = pb?.itemsSubtotal ?? coPreview?.itemsSubtotal ?? computedItemsSubtotal;
  const itemDiscountDisplay = pb?.itemDiscountAmount ?? coPreview?.discountAmount ?? co.discountAmount ?? 0;
  const baseShippingDisplay = pb?.baseShippingFee ?? coPreview?.baseShippingFee ?? shippingFeeDisplay;
  const shippingDiscountDisplay = pb?.shippingDiscountAmount ?? coPreview?.shippingDiscountAmount ?? co.shippingDiscountAmount ?? 0;
  const finalShippingDisplay = pb?.finalShippingFee ?? coPreview?.finalShippingFee ?? Math.max(0, baseShippingDisplay - shippingDiscountDisplay);
  const totalPayableDisplay =
    pb?.totalPayable ??
    coPreview?.finalTotal ??
    (co.totalAmount != null && co.totalAmount > 0 ? co.totalAmount : undefined);
  const benefitPlanName = pb?.appliedSubscriptionName || coPreview?.planName || co.appliedSubscriptionName;
  const benefitIneligibleReason = pb?.ineligibleReason || coPreview?.ineligibleReason;
  const benefitPriority = Boolean(pb?.priorityProduction || coPreview?.priorityProduction || co.priorityProduction);
  const showBenefitBanner = Boolean(
    hasServerBenefitSnapshot ||
    pb?.appliedSubscriptionName ||
    pb?.ineligibleReason ||
    itemDiscountDisplay > 0 ||
    shippingDiscountDisplay > 0 ||
    coPreview?.hasActiveSubscription
  );

  const draftItemsSubtotal = activeItems.reduce((sum, item) => {
    const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
    const rawUnit = getPriceInput(item);
    const parsedUnit = rawUnit !== '' ? Number(rawUnit) : resolveUnitQuotedPrice(item);
    if (parsedUnit > 0) {
      return sum + parsedUnit * qty;
    }
    return sum + resolveLineTotal(item);
  }, 0);

  const handleBatchQuoteSubmit = () => {
    const missing = quotableActiveItems.filter(i => {
      const val = Number(getPriceInput(i));
      return !val || val <= 0;
    });
    if (missing.length > 0) {
      setBatchQuoteError(
        `Vui lòng nhập đầy đủ đơn giá (> 0 VNĐ) cho tất cả ${quotableActiveItems.length} sản phẩm trước khi gửi báo giá toàn đơn.`
      );
      return;
    }
    setBatchQuoteError('');
    const payload = quotableActiveItems.map(i => {
      const n = getNoteInput(i).trim();
      return {
        customOrderId: i.id,
        unitPrice: Number(getPriceInput(i)),
        note: n || undefined,
      };
    });
    void onRunAction(() => checkoutOrderService.batchQuoteCheckoutOrder(co.id, payload));
  };

  const nextAdminAction = (): { action: string; nextStatus: string; label: string } | null => {
    const acts = co.allowedActions || [];
    if (acts.includes('START_PREPARATION')) {
      return { action: 'START_PREPARATION', nextStatus: 'PREPARING', label: 'Chuẩn bị phôi in (PREPARING)' };
    }
    if (acts.includes('START_PRINTING')) {
      return { action: 'START_PRINTING', nextStatus: 'PRINTING', label: 'Bắt đầu in 3D (PRINTING)' };
    }
    if (acts.includes('START_SHIPPING')) {
      return { action: 'START_SHIPPING', nextStatus: 'SHIPPING', label: 'Chuyển giao hàng (SHIPPING)' };
    }
    if (acts.includes('COMPLETE_DELIVERY')) {
      return { action: 'COMPLETE_DELIVERY', nextStatus: 'COMPLETED', label: 'Hoàn tất đơn hàng (COMPLETED)' };
    }
    return null;
  };

  const forwardAct = admin && checkoutStatus(co) !== 'CANCELLED' ? nextAdminAction() : null;
  const blockedPayment = (co.blockedActions || []).find(b => b.reasonCode === 'PAYMENT_REQUIRED');

  const handleCopyId = () => {
    navigator.clipboard.writeText(co.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleConfirmAndPay = () =>
    onRunAction(async () => {
      const expectedTotal =
        totalPayableDisplay ??
        (co.totalAmount != null ? co.totalAmount : Math.max(0, itemsSubtotalDisplay - itemDiscountDisplay) + finalShippingDisplay);
      const confirmed = await checkoutOrderService.confirmCheckoutOrder(co.id, {
        summaryVersion: pb?.quoteVersion ?? co.summaryVersion ?? 1,
        paymentMethod: 'PAYOS',
        expectedTotalPayable: expectedTotal,
      });
      if (
        confirmed.pricingBreakdown?.zeroAmountSettlement ||
        confirmed.status === 'PAID' ||
        confirmed.totalAmount === 0
      ) {
        return confirmed;
      }
      if (confirmed.paymentLinkUrl) {
        window.location.assign(confirmed.paymentLinkUrl);
        return confirmed;
      }
      await payOrder(co.id, 'CHECKOUT_ORDER');
    });

  const handlePayNow = () =>
    onRunAction(async () => {
      if (co.paymentLinkUrl) {
        try {
          const url = new URL(co.paymentLinkUrl);
          if (url.protocol === 'https:') {
            window.location.assign(url.href);
            return;
          }
        } catch {
          // fallback to create fresh link
        }
      }
      await payOrder(co.id, 'CHECKOUT_ORDER');
    });

  const handleDownloadStl = async (c: CustomDTO) => {
    try {
      const res = await api.get(`/custom-orders/${c.id}/file`, { responseType: 'blob' });
      const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = blobUrl;
      let filename = `PrintHub3D-${c.id.slice(0, 8)}.stl`;
      const disp = res.headers['content-disposition'];
      if (disp && disp.includes('filename=')) {
        const parts = disp.split('filename=');
        if (parts[1]) filename = parts[1].split(';')[0].replace(/['"]/g, '').trim();
      }
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch {
      if (c.attachmentUrl?.startsWith('http')) {
        window.open(c.attachmentUrl, '_blank');
      } else if (c.attachmentUrl) {
        await onRunAction(() => downloadFile(c.attachmentUrl, `design-${c.id.slice(0, 8)}.stl`));
      }
    }
  };

  return (
    <div className="min-w-0 rounded-2xl border border-white/10 bg-[#0a0c12] overflow-hidden shadow-xl space-y-5 p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-white/10">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#39FF14]/15 border border-[#39FF14]/40 text-[#39FF14] text-[11px] font-mono font-extrabold">
              <Layers className="w-3.5 h-3.5" />
              {checkoutDisplay(co).label}
            </span>
            <button
              type="button"
              onClick={handleCopyId}
              className="inline-flex items-center gap-1.5 font-mono text-xs sm:text-sm font-bold text-white bg-[#040508] px-2.5 py-1 rounded-lg border border-white/10 hover:border-[#39FF14]/40 transition cursor-pointer"
              title="Sao chép mã đơn cha"
            >
              <span>#CHK-{co.id.slice(0, 8)}</span>
              {copiedId ? <Check className="w-3.5 h-3.5 text-[#39FF14]" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1 font-mono">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              {formatDateTime(co.createdAt)}
            </span>
            {(co.buyerName || co.recipientName) && (
              <span className="inline-flex items-center gap-1 text-slate-300 font-semibold">
                <User className="w-3.5 h-3.5 text-[#39FF14]" />
                {co.recipientName || co.buyerName}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!admin && co.priorityProduction && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-950/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
              <Sparkles className="w-3 h-3" /> Ưu tiên VIP
            </span>
          )}
          <Status value={checkoutStatus(co)} />
        </div>
      </div>

      {/* Red Cancellation Banner */}
      {(co.status || '').toUpperCase() === 'CANCELLED' && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 space-y-1.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-rose-300">
            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              {(co.cancelledByRole || '').toUpperCase() === 'ADMIN'
                ? 'Đơn hàng đã bị Xưởng / Admin hủy'
                : (co.cancelledByRole || '').toUpperCase() === 'BUYER'
                  ? 'Khách hàng đã hủy đơn hàng này'
                  : 'Đơn hàng này đã bị hủy'}
            </span>
          </div>
          <p className="text-rose-200 app-light:text-rose-800 pl-6">
            Lý do: <span className="font-semibold text-theme-ink">{co.cancelReason || 'Không có lý do chi tiết'}</span>
          </p>
          {co.cancelledAt && (
            <p className="text-[11px] font-mono text-rose-300 app-light:text-rose-700 pl-6">
              Thời điểm hủy: {formatDateTime(co.cancelledAt)}
            </p>
          )}
        </div>
      )}

      {/* Re-quote Negotiation Banner */}
      {co.requoteNote && (co.status || '').toUpperCase() !== 'CANCELLED' && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 app-light:border-amber-300 app-light:bg-amber-50 p-4 space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-amber-300 app-light:text-amber-800">
            <span className="inline-flex items-center gap-2">
              <RefreshCw className={`w-4 h-4 text-amber-400 app-light:text-amber-600 shrink-0 ${(co.status || '').toUpperCase() === 'PENDING_QUOTE' ? 'animate-spin' : ''}`} />
              <span>
                {(co.status || '').toUpperCase() === 'PENDING_QUOTE'
                  ? admin
                    ? `Khách hàng yêu cầu báo giá lại${co.requoteCount && co.requoteCount > 1 ? ` (Lần ${co.requoteCount})` : ''}`
                    : 'Đã gửi yêu cầu báo giá lại — Đang chờ xưởng cập nhật giá mới'
                  : 'Lịch sử thương lượng báo giá từ khách hàng (Xưởng đã cập nhật giá mới)'}
              </span>
            </span>
            {co.requoteRequestedAt && (
              <span className="text-[11px] font-mono text-amber-300/80 app-light:text-amber-700">
                {formatDateTime(co.requoteRequestedAt)}
              </span>
            )}
          </div>
          <p className="text-amber-100 app-light:text-amber-900 pl-6 leading-relaxed">
            Ghi chú từ khách: <span className="font-semibold">“{co.requoteNote}”</span>
          </p>
          {admin && (co.status || '').toUpperCase() === 'PENDING_QUOTE' && (
            <p className="text-[11px] font-mono text-amber-300/90 app-light:text-amber-700 pl-6">
              Đơn giá cũ vẫn được giữ sẵn trong ô nhập bên dưới — vui lòng điều chỉnh và bấm &ldquo;Gửi báo giá toàn đơn&rdquo;.
            </p>
          )}
        </div>
      )}

      {/* Shipping & Payment summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-border bg-surface-inset p-3.5 space-y-1.5">
          <div className="flex items-center gap-2 font-mono font-bold text-theme-accent">
            <MapPin className="w-4 h-4 shrink-0" />
            <span>Thông tin nhận hàng</span>
          </div>
          <div className="pl-6 space-y-1 text-theme-copy">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-theme-ink">{co.recipientName || co.buyerName || 'Khách hàng'}</span>
              {co.recipientPhone && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface border border-border font-mono text-[11px] text-theme-ink">
                  <Phone className="w-3 h-3 text-theme-accent" />
                  {co.recipientPhone}
                </span>
              )}
            </div>
            <p className="leading-relaxed text-theme-copy">{co.shippingAddress}</p>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface-inset p-3.5 space-y-1.5">
          <div className="flex items-center gap-2 font-mono font-bold text-[#ff9100]">
            <CreditCard className="w-4 h-4 shrink-0" />
            <span>Thanh toán đơn gộp</span>
          </div>
          <div className="pl-6 space-y-1.5 text-theme-copy">
            <p className="flex items-center gap-1.5">
              <span>Hình thức:</span>
              <strong className="text-theme-ink inline-flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5 text-theme-accent" />
                PayOS (VietQR — Chỉ thanh toán 1 lần cho cả đơn)
              </strong>
            </p>
            <div className="flex items-center gap-2">
              <span>Trạng thái:</span>
              <Status value={co.paymentStatus || (co.status === 'PAID' ? 'PAID' : 'PENDING')} />
            </div>
          </div>
        </div>
      </div>

      {!!co.marketplaceOrders?.length && (
        <section className="space-y-3 rounded-xl border border-border bg-surface-inset p-4">
          <h3 className="font-semibold text-theme-ink">Sản phẩm có sẵn</h3>
          {co.marketplaceOrders.map(order => {
            const isOrderCompleted =
              (order.status || '').toUpperCase() === 'COMPLETED' ||
              (co.status || '').toUpperCase() === 'COMPLETED';
            return (
              <div key={order.id} className="space-y-2">
                <p className="text-xs text-theme-muted">
                  Đơn #{order.id.slice(0, 8)} · <Status value={order.status} />
                </p>
                <ul className="space-y-2 text-sm text-theme-copy">
                  {order.items?.map((item, index) => (
                    <li
                      key={item.id ?? index}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-surface px-3 py-2"
                    >
                      <span>
                        {item.productTitle} · {item.quantity} bản
                      </span>
                      {admin && item.reviewId && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-theme-accent font-mono">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          {item.reviewRating || 5}/5 · Đã đánh giá
                        </span>
                      )}
                      {!admin && isOrderCompleted && (
                        <div className="flex items-center gap-2">
                          {item.reviewId ? (
                            item.canEditReview === false ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-theme-accent font-mono">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                {item.reviewRating || 5}/5 · Đã đánh giá
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setReviewTarget({ orderItem: item })}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-theme-accent hover:bg-emerald-500/20 transition cursor-pointer font-mono"
                                title="Xem hoặc chỉnh sửa đánh giá"
                              >
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                {item.reviewRating || 5}/5 · Sửa đánh giá
                              </button>
                            )
                          ) : (
                            (item.canReview ?? true) && (
                              <button
                                type="button"
                                onClick={() => setReviewTarget({ orderItem: item })}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-500 app-light:text-amber-700 hover:bg-amber-500/25 transition cursor-pointer"
                              >
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                Đánh giá sản phẩm
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      )}
      {/* Child Custom Items Breakdown */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
            <Package className="w-4 h-4 text-[#39FF14]" />
            <span>{checkoutDisplay(co).label}{checkoutDisplay(co).cancelledCount > 0 ? ` · ${checkoutDisplay(co).cancelledCount} dòng đã hủy` : ''}</span>
          </h3>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => {
            const meta = extractDesignMeta(item);
            const hasStl = is3DModelUrl(item.attachmentUrl);
            const hasImg = isImageUrl(item.attachmentUrl);
            const previewUrl = meta.previewImageUrl || (hasImg ? item.attachmentUrl : null);

            return (
              <div
                key={item.id}
                className="rounded-xl border border-white/10 bg-[#040508]/80 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-2.5 border-b border-white/10">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[11px] font-bold text-slate-300">
                        #{idx + 1}/{items.length}
                      </span>
                      <Ruler className="w-4 h-4 text-[#39FF14] shrink-0" />
                      <h4 className="font-bold text-sm text-white break-words">
                        {item.rulerModel || `Thiết kế 3D #${idx + 1}`}
                      </h4>
                      <span className="px-2 py-0.5 rounded bg-[#0a0c12] border border-white/10 font-mono text-xs font-bold text-[#39FF14]">
                        x{item.quantity || 1}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono">Mã dòng: #{item.id.slice(0, 8)}</span>
                      {item.customName && (
                        <span>
                          · Khắc tên: <strong className="text-amber-300">{item.customName}</strong>
                        </span>
                      )}
                      {item.customStudentId && (
                        <span>
                          · MSSV: <strong className="text-amber-200">{item.customStudentId}</strong>
                        </span>
                      )}
                      {item.color && (
                        <span>
                          · Màu: <strong className="text-slate-200">{item.color}</strong>
                        </span>
                      )}
                      {item.fontStyle && (
                        <span>
                          · Font: <strong className="text-slate-200">{item.fontStyle}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <Status value={item.status} />
                    <div className="text-right space-y-0.5">
                      {(() => {
                        const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
                        const unitVal = resolveUnitQuotedPrice(item);
                        const lineVal = resolveLineTotal(item);
                        if (lineVal > 0) {
                          return (
                            <>
                              {unitVal > 0 && (
                                <span className="text-[11px] font-mono text-slate-400 block">
                                  Đơn giá: <strong className="text-slate-200">{money(unitVal)}</strong> × {qty}
                                </span>
                              )}
                              <span className="font-mono font-bold text-sm text-[#39FF14] block">
                                Thành tiền: {money(lineVal)}
                              </span>
                            </>
                          );
                        }
                        return (
                          <>
                            <span className="text-[10px] font-mono text-slate-400 block">Báo giá</span>
                            <span className="font-mono font-bold text-sm text-[#39FF14]">Chờ báo giá</span>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {item.quoteNote && (
                  <div className="px-3 py-2 rounded-lg bg-surface border border-cyan-500/30 text-xs text-cyan-200 app-light:text-cyan-900">
                    <span className="font-mono font-bold text-cyan-400 mr-1.5">Ghi chú xưởng:</span>
                    <span>{item.quoteNote}</span>
                  </div>
                )}

                {/* Files & 3D View */}
                <div className="flex flex-wrap items-center gap-2">
                  {meta.design && (
                    <button
                      type="button"
                      onClick={() => setPreviewDesign({ design: meta.design!, name: item.rulerModel || 'Thước 3D' })}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#39FF14]/15 hover:bg-[#39FF14]/25 border border-[#39FF14]/30 text-[#39FF14] text-xs font-mono font-bold transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Xem 3D trực quan
                    </button>
                  )}
                  {meta.glbUrl && (
                    <a
                      href={meta.glbUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#00e5ff]/15 hover:bg-[#00e5ff]/20 border border-[#00e5ff]/30 text-[#00e5ff] text-xs font-mono font-bold transition"
                    >
                      <Download className="w-3.5 h-3.5" /> File 3D (.GLB)
                    </a>
                  )}
                  {hasStl && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDownloadStl(item)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-950/30 hover:bg-amber-950/40 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" /> Tải file in (.STL)
                    </button>
                  )}
                  {previewUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewImageUrl(previewUrl)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-mono font-semibold transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-amber-400" /> Xem ảnh preview
                    </button>
                  )}
                </div>

                {item.requirements && <RulerSpecsViewer requirements={item.requirements} />}

                {/* Admin inline quote control per item */}
                {admin && ['REQUESTED', 'QUOTED'].includes((item.status || '').toUpperCase()) && (
                  <form
                    className="space-y-2.5 pt-2.5 border-t border-white/10"
                    onSubmit={e => {
                      e.preventDefault();
                      const val = Number(getPriceInput(item));
                      if (!val || val <= 0) {
                        setQuoteErrors(prev => ({ ...prev, [item.id]: 'Vui lòng nhập đơn giá hợp lệ (> 0 VNĐ).' }));
                        return;
                      }
                      setQuoteErrors(prev => ({ ...prev, [item.id]: '' }));
                      const noteVal = getNoteInput(item);
                      void onRunAction(() => quotationService.quoteCustomOrder(item.id, val, noteVal));
                    }}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-4 space-y-1">
                        <label className="text-[11px] font-mono text-slate-400 block">
                          Đơn giá / 1 chiếc (VNĐ)
                        </label>
                        <input
                          type="number"
                          min={1}
                          step={1000}
                          placeholder="VD: 50000"
                          value={getPriceInput(item)}
                          onChange={e => updatePriceInput(item.id, e.target.value)}
                          className="w-full rounded-xl border border-white/10 bg-[#0a0c12] px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#39FF14] font-mono"
                        />
                      </div>
                      <div className="sm:col-span-5 space-y-1">
                        <label className="text-[11px] font-mono text-slate-400 block">
                          Ghi chú kỹ thuật (tùy chọn)
                        </label>
                        <input
                          type="text"
                          maxLength={500}
                          placeholder="VD: PLA+ 0.2mm, đã tính hỗ trợ"
                          value={getNoteInput(item)}
                          onChange={e => updateNoteInput(item.id, e.target.value)}
                          className="w-full rounded-xl border border-white/10 bg-[#0a0c12] px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                      <div className="sm:col-span-3 flex items-center justify-between sm:justify-end gap-2">
                        <div className="text-right font-mono text-xs">
                          <span className="text-slate-400 block text-[10px]">
                            × {item.quantity || 1} chiếc
                          </span>
                          <strong className="text-[#39FF14]">
                            {Number(getPriceInput(item)) > 0
                              ? money(Number(getPriceInput(item)) * (item.quantity || 1))
                              : '--'}
                          </strong>
                        </div>
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 text-xs font-bold transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          title="Lưu riêng sản phẩm này"
                        >
                          {item.status === 'QUOTED' ? 'Lưu món này' : 'Báo giá món'}
                        </button>
                      </div>
                    </div>
                    {quoteErrors[item.id] && (
                      <span className="text-[11px] text-rose-400 font-semibold block">{quoteErrors[item.id]}</span>
                    )}
                  </form>
                )}

                {admin && item.review && (
                  <div className="pt-2.5 border-t border-border space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-theme-accent font-mono">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        Khách hàng đánh giá: {item.review.rating}/5 sao
                      </span>
                      {item.review.createdAt && (
                        <span className="text-[11px] font-mono text-theme-muted">
                          {formatDateTime(item.review.createdAt)}
                        </span>
                      )}
                    </div>
                    {item.review.comment && (
                      <p className="text-theme-copy leading-relaxed">“{item.review.comment}”</p>
                    )}
                    {item.review.imageUrls?.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {item.review.imageUrls.map((url, idx) => (
                          <button
                            key={url + idx}
                            type="button"
                            onClick={() => setPreviewImageUrl(url)}
                            className="h-12 w-12 overflow-hidden rounded-lg border border-border bg-surface-inset hover:opacity-85 transition cursor-zoom-in"
                            title="Xem ảnh khách đánh giá"
                          >
                            <img src={url} alt={`Ảnh đánh giá ${idx + 1}`} className="h-full w-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {!admin &&
                  ((item.status || '').toUpperCase() === 'COMPLETED' ||
                    (co.status || '').toUpperCase() === 'COMPLETED') &&
                  (item.status || '').toUpperCase() !== 'CANCELLED' && (
                    <div className="pt-2.5 border-t border-border flex flex-wrap items-center justify-between gap-3">
                      {item.review ? (
                        <>
                          <div className="space-y-0.5 text-xs">
                            <div className="inline-flex items-center gap-1.5 font-bold text-theme-accent font-mono">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              <span>{item.review.rating}/5 · Đã đánh giá</span>
                            </div>
                            {item.review.comment && (
                              <p className="text-theme-copy line-clamp-2">“{item.review.comment}”</p>
                            )}
                          </div>
                          {(item.canEditReview ?? item.review.canEdit ?? true) && (
                            <button
                              type="button"
                              onClick={() =>
                                setReviewTarget({
                                  customOrder: {
                                    id: item.id,
                                    title: item.rulerModel || 'Đơn in 3D',
                                    color: item.color,
                                    engravingText: item.customName,
                                    review: item.review,
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-theme-accent hover:bg-emerald-500/20 transition cursor-pointer"
                            >
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              Chỉnh sửa đánh giá
                            </button>
                          )}
                        </>
                      ) : (
                        (item.canReview ?? true) && (
                          <div className="flex w-full items-center justify-between gap-3">
                            <span className="text-xs text-theme-muted">
                              Đơn hàng đã hoàn thành — chia sẻ trải nghiệm in 3D của bạn
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setReviewTarget({
                                  customOrder: {
                                    id: item.id,
                                    title: item.rulerModel || 'Đơn in 3D',
                                    color: item.color,
                                    engravingText: item.customName,
                                    review: null,
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-bold text-amber-400 app-light:text-amber-700 hover:bg-amber-500/25 transition cursor-pointer shrink-0"
                            >
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              Gửi đánh giá 3D
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Progress Banner for PAID+ states */}
      {['PAID', 'PREPARING', 'PRINTING', 'SHIPPING', 'COMPLETED'].includes((co.status || '').toUpperCase()) && (
        <div className="p-4 rounded-xl border border-white/10 bg-[#040508]/80 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-300 flex items-center gap-2">
              {co.status === 'PRINTING' && <Printer className="w-4 h-4 text-[#00e5ff]" />}
              {co.status === 'SHIPPING' && <Truck className="w-4 h-4 text-[#00e5ff]" />}
              {co.status === 'COMPLETED' && <Sparkles className="w-4 h-4 text-[#39FF14]" />}
              <span>Tiến độ sản xuất &amp; giao hàng chung:</span>
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-mono">
            <div className="p-2 rounded-xl bg-[#39FF14]/15 border border-[#39FF14]/40 text-[#39FF14] font-bold">
              1. Đã thanh toán
            </div>
            <div
              className={`p-2 rounded-xl border font-bold ${['PRINTING', 'SHIPPING', 'COMPLETED'].includes(co.status)
                  ? 'bg-[#00e5ff]/15 border-[#00e5ff]/50 text-[#00e5ff]'
                  : 'bg-[#0a0c12] border-white/5 text-slate-500'
                }`}
            >
              2. Đang in 3D
            </div>
            <div
              className={`p-2 rounded-xl border font-bold ${['SHIPPING', 'COMPLETED'].includes(co.status)
                  ? 'bg-[#00e5ff]/15 border-[#00e5ff]/50 text-[#00e5ff]'
                  : 'bg-[#0a0c12] border-white/5 text-slate-500'
                }`}
            >
              3. Đang giao hàng
            </div>
            <div
              className={`p-2 rounded-xl border font-bold ${co.status === 'COMPLETED'
                  ? 'bg-[#39FF14]/15 border-[#39FF14]/50 text-[#39FF14]'
                  : 'bg-[#0a0c12] border-white/5 text-slate-500'
                }`}
            >
              4. Hoàn tất
            </div>
          </div>
        </div>
      )}

      {/* Admin Batch Quote Summary Bar */}
      {isBatchQuotable && (
        <div className="p-4 rounded-xl border border-[#39FF14]/40 bg-[#39FF14]/5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 text-xs font-mono">
              <div className="flex flex-wrap items-center gap-3 text-slate-300">
                <span>
                  Tổng tiền hàng ({activeItems.length} món):{' '}
                  <strong className="text-white">{money(draftItemsSubtotal)}</strong>
                </span>
                <span>•</span>
                <span>
                  Phí vận chuyển:{' '}
                  <strong className="text-white">{money(shippingFeeDisplay)}</strong>
                </span>
              </div>
              <div className="text-sm text-[#39FF14] font-black">
                Tổng báo giá toàn đơn dự kiến:{' '}
                {draftItemsSubtotal > 0 ? money(draftItemsSubtotal + shippingFeeDisplay) : '--'}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleBatchQuoteSubmit}
              className="px-5 py-2.5 rounded-xl bg-[#39FF14] text-slate-950 font-black hover:brightness-110 transition flex items-center gap-2 text-xs uppercase tracking-tight shadow-lg shadow-[#39FF14]/20 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {co.status === 'QUOTED' ? 'Cập nhật lại báo giá toàn đơn' : 'Gửi báo giá toàn đơn'}
              </span>
            </button>
          </div>

          {batchQuoteError && (
            <div className="text-xs text-rose-400 font-semibold">{batchQuoteError}</div>
          )}
        </div>
      )}

      {/* Footer Total & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/10">
        <div className="space-y-2 min-w-[260px]">
          {!admin && showBenefitBanner && (
            <div className="rounded-xl border border-[#39FF14]/35 bg-[#39FF14]/5 px-3 py-2 text-xs space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[#39FF14] font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {hasServerBenefitSnapshot
                    ? `Đã áp dụng ưu đãi hội viên${benefitPlanName ? `: ${benefitPlanName}` : ''}`
                    : `Ưu đãi hội viên dự kiến: ${benefitPlanName || 'Gói VIP'}`}
                </span>
                {benefitPriority && (
                  <span className="px-2 py-0.5 rounded bg-[#00e5ff]/15 text-[#00e5ff] border border-[#00e5ff]/30 font-mono text-[10px]">
                    Ưu tiên sản xuất
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] font-mono text-slate-300">
                {itemDiscountDisplay > 0 && (
                  <span>
                    {coPreview && coPreview.discountPercent > 0 ? `Giảm ${coPreview.discountPercent}%:` : 'Giảm giá:'}{' '}
                    <strong className="text-[#39FF14]">-{money(itemDiscountDisplay)}</strong>
                  </span>
                )}
                {shippingDiscountDisplay > 0 && (
                  <span>
                    {hasServerBenefitSnapshot ? 'Giảm ship:' : 'Miễn ship:'}{' '}
                    <strong className="text-[#39FF14]">-{money(shippingDiscountDisplay)}</strong>
                  </span>
                )}
                {!hasServerBenefitSnapshot && coPreview?.freeShippingUsesLimit != null && (
                  <span>
                    (Còn {coPreview.remainingFreeShippingUses ?? 0}/{coPreview.freeShippingUsesLimit} lượt freeship)
                  </span>
                )}
              </div>
              {!hasServerBenefitSnapshot && benefitIneligibleReason && (
                <p className="text-[11px] text-amber-300">{benefitIneligibleReason}</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 font-mono">
            <span>
              Giá báo xưởng:{' '}
              <strong className="text-slate-200">
                {itemsSubtotalDisplay > 0 ? money(itemsSubtotalDisplay) : '--'}
              </strong>
            </span>
            {itemDiscountDisplay > 0 && (
              <span>
                {admin ? 'Giảm giá:' : 'Giảm hội viên:'}{' '}
                <strong className="text-[#39FF14]">-{money(itemDiscountDisplay)}</strong>
              </span>
            )}
            <span>
              Phí ship:{' '}
              {shippingDiscountDisplay > 0 ? (
                <strong className="text-[#39FF14]">
                  {finalShippingDisplay === 0 ? 'Miễn phí (0đ)' : money(finalShippingDisplay)}
                </strong>
              ) : hasServerBenefitSnapshot || pb || coPreview ? (
                <strong className="text-slate-200">{money(finalShippingDisplay)}</strong>
              ) : (
                <strong className="text-slate-200">
                  {co.shippingFee && co.shippingFee > 0
                    ? money(co.shippingFee)
                    : co.status === 'PENDING_QUOTE'
                      ? '30.000đ (khi đủ báo giá)'
                      : '0đ'}
                </strong>
              )}
            </span>
          </div>
          <span className="text-xs text-slate-400 font-mono block">
            {pb?.pricingStage === 'ESTIMATED' || (!hasServerBenefitSnapshot && coPreview)
              ? 'Tổng thanh toán dự kiến sau ưu đãi:'
              : totalPayableDisplay != null
                ? 'Tổng cộng đơn gộp:'
                : 'Tổng tạm tính (các món đã báo giá):'}
          </span>
          <span className="text-xl sm:text-2xl font-black text-[#39FF14] font-mono">
            {!pb && coPreviewKey && !coPreview
              ? previewError ? 'Chưa xác định số tiền thanh toán' : 'Đang tải bảng giá…'
              : totalPayableDisplay != null
                ? money(totalPayableDisplay)
                : computedItemsSubtotal > 0
                  ? `${money(computedItemsSubtotal)} (+ ship)`
                  : 'Chờ xưởng báo giá'}
          </span>
          {previewError && <RemoteState loading={false} error={previewError}
            retry={() => setPreviewRevision(value => value + 1)} />}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!admin && co.readyForConfirm && checkoutDisplay(co).label !== 'Đã hủy' && (
            <button
              type="button"
              disabled={busy || (!pb && !!coPreviewKey && !hasServerBenefitSnapshot && !coPreview)}
              onClick={() => void handleConfirmAndPay()}
              className="px-5 py-2.5 rounded-xl bg-[#39FF14] text-slate-950 font-black hover:brightness-110 transition flex items-center gap-2 text-xs uppercase tracking-tight shadow-lg shadow-[#39FF14]/25 cursor-pointer disabled:opacity-50"
            >
              <CreditCard className="w-4 h-4" />
              <span>Chấp Nhận &amp; Thanh Toán PayOS (Cả Đơn)</span>
            </button>
          )}

          {!admin && co.status === 'CONFIRMED' && co.paymentStatus !== 'SUCCESS' && checkoutDisplay(co).label !== 'Đã hủy' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePayNow()}
              className="px-5 py-2.5 rounded-xl bg-[#39FF14] text-slate-950 font-black hover:brightness-110 transition flex items-center gap-2 text-xs uppercase tracking-tight shadow-lg shadow-[#39FF14]/25 cursor-pointer disabled:opacity-50"
            >
              <QrCode className="w-4 h-4" />
              <span>Thanh toán ngay PayOS</span>
            </button>
          )}

          {!admin &&
            activeItems.length > 0 &&
            (co.readyForConfirm || ['QUOTED', 'CONFIRMED'].includes((co.status || '').toUpperCase())) &&
            (co.paymentStatus || '').toUpperCase() !== 'SUCCESS' &&
            checkoutDisplay(co).label !== 'Đã hủy' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRequoteError('');
                  setRequoteModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl border border-amber-500/45 bg-amber-500/15 text-amber-300 app-light:border-amber-400 app-light:bg-amber-50 app-light:text-amber-800 text-xs font-bold hover:bg-amber-500/25 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Yêu cầu báo giá lại</span>
              </button>
            )}

          {!admin &&
            ['PENDING_QUOTE', 'QUOTED', 'CONFIRMED', 'PENDING', 'PROCESSING'].includes((co.status || '').toUpperCase()) &&
            (co.paymentStatus || '').toUpperCase() !== 'SUCCESS' &&
            checkoutDisplay(co).label !== 'Đã hủy' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBuyerCancelError('');
                  setBuyerCancelOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 app-light:border-rose-300 app-light:bg-rose-50 app-light:text-rose-700 text-xs font-bold hover:bg-rose-500/20 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>
                  {co.readyForConfirm || (co.status || '').toUpperCase() === 'QUOTED'
                    ? 'Không đồng ý báo giá'
                    : (co.status || '').toUpperCase() === 'PENDING_QUOTE'
                      ? 'Hủy yêu cầu báo giá'
                      : 'Hủy đơn hàng'}
                </span>
              </button>
            )}

          {admin && forwardAct && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void onRunAction(() =>
                  checkoutOrderService.updateAdminCheckoutOrderStatus(co.id, { action: forwardAct.action })
                )
              }
              className="px-4 py-2 rounded-xl border border-[#39FF14]/50 bg-[#39FF14]/15 text-[#39FF14] text-xs font-bold hover:bg-[#39FF14]/25 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Chuyển sang: {forwardAct.nextStatus}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}

          {admin &&
            ['PENDING_QUOTE', 'QUOTED', 'CONFIRMED'].includes((co.status || '').toUpperCase()) &&
            (co.paymentStatus || '').toUpperCase() !== 'SUCCESS' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setCancelError('');
                  setCancelModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-950/20 text-rose-300 text-xs font-bold hover:bg-rose-900/30 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Hủy yêu cầu báo giá</span>
              </button>
            )}

          {admin && !forwardAct && blockedPayment && (
            <span className="px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-950/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              {blockedPayment.message}
            </span>
          )}
        </div>
      </div>

      <CancelCustomOrderModal
        open={cancelModalOpen}
        mode="admin"
        orderId={co.id}
        orderLabel={co.recipientName || co.buyerName || 'Đơn hàng gộp'}
        submitting={busy}
        error={cancelError}
        onClose={() => {
          setCancelError('');
          setCancelModalOpen(false);
        }}
        onConfirm={async (reason) => {
          setCancelError('');
          try {
            await onRunAction(() =>
              checkoutOrderService.updateAdminCheckoutOrderStatus(co.id, {
                status: 'CANCELLED',
                action: 'CANCEL',
                cancelReason: reason,
              })
            );
            setCancelModalOpen(false);
          } catch (err) {
            setCancelError(getApiErrorMessage(err, 'Không thể hủy đơn hàng lúc này.'));
          }
        }}
      />

      <CancelCustomOrderModal
        open={buyerCancelOpen}
        mode={
          co.readyForConfirm || (co.status || '').toUpperCase() === 'QUOTED'
            ? 'buyer-decline-quote'
            : 'buyer-cancel'
        }
        orderId={co.id}
        orderLabel={checkoutDisplay(co).label}
        submitting={busy}
        error={buyerCancelError}
        onClose={() => {
          setBuyerCancelError('');
          setBuyerCancelOpen(false);
        }}
        onConfirm={async (reason) => {
          setBuyerCancelError('');
          try {
            await onRunAction(() => checkoutOrderService.cancelCheckoutOrder(co.id, reason));
            setBuyerCancelOpen(false);
          } catch (err) {
            setBuyerCancelError(getApiErrorMessage(err, 'Không thể hủy đơn hàng lúc này.'));
          }
        }}
      />

      <RequestRequoteModal
        open={requoteModalOpen}
        orderId={co.id}
        orderLabel={checkoutDisplay(co).label}
        submitting={busy}
        error={requoteError}
        onClose={() => {
          setRequoteError('');
          setRequoteModalOpen(false);
        }}
        onConfirm={async (note) => {
          setRequoteError('');
          try {
            await onRunAction(() => checkoutOrderService.requestRequote(co.id, note));
            setRequoteModalOpen(false);
          } catch (err) {
            setRequoteError(getApiErrorMessage(err, 'Không thể gửi yêu cầu báo giá lại lúc này.'));
          }
        }}
      />

      {/* 3D Model Viewer Modal */}
      {previewDesign && (
        <Modal
          open={!!previewDesign}
          onClose={() => setPreviewDesign(null)}
          label={`Mô hình 3D: ${previewDesign.name}`}
          className="!w-full !max-w-2xl"
        >
          <div className="p-4 bg-[#0a0c12] text-slate-200 rounded-2xl border border-white/10 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <h3 className="font-bold text-white text-base">
                Mô hình 3D: <span className="text-[#39FF14]">{previewDesign.name}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPreviewDesign(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <Modal3DViewer design={previewDesign.design} />
          </div>
        </Modal>
      )}

      {/* Preview Image Modal */}
      {previewImageUrl && (
        <Modal
          open={!!previewImageUrl}
          onClose={() => setPreviewImageUrl(null)}
          label="Ảnh mô phỏng thiết kế 3D"
          className="!w-full !max-w-3xl"
        >
          <div className="p-4 bg-[#0a0c12] text-slate-200 rounded-2xl border border-white/10 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <h3 className="font-bold text-white text-base">Ảnh mô phỏng thiết kế 3D</h3>
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black/70 p-2 rounded-xl flex justify-center">
              <img src={previewImageUrl} alt="Ảnh preview thước 3D" className="max-h-[65vh] object-contain rounded-lg" />
            </div>
          </div>
        </Modal>
      )}

      {reviewTarget && (
        <ReviewModal
          key={
            reviewTarget.orderItem
              ? `item-${reviewTarget.orderItem.id ?? reviewTarget.orderItem.productId}`
              : `custom-${reviewTarget.customOrder?.id ?? 'unknown'}`
          }
          open={!!reviewTarget}
          onClose={() => setReviewTarget(null)}
          orderItem={reviewTarget.orderItem}
          customOrder={reviewTarget.customOrder}
          onSuccess={() => {
            void onRunAction(async () => {});
          }}
        />
      )}
    </div>
  );
}
