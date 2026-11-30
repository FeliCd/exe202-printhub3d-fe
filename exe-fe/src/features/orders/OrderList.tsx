import { checkoutCustomLines, checkoutDisplay, orderDisplay, uniqueOrderLines, standaloneCustomLines, checkoutStatus, customOrderPayable } from '../../utils/orderDisplay';
import RecordList, { RecordDetailHeader } from '../../components/RecordList';
import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Package,
  RotateCcw,
  Sparkles,
  ShoppingBag,
  CreditCard,
  MapPin,
  Check,
  Copy,
  Download,
  Layers,
  FileCheck,
  Star,
  Clock,
  Eye,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { useRemote, useAction } from '../../hooks/useRemote';
import { send } from '../../services/api';
import { payOrder } from '../../services/paymentService';
import type { OrderDTO, OrderItemDTO } from '../../services/orderService';
import type { CustomOrderReviewDTO } from '../../services/reviewService';
import type { CheckoutOrderDTO, PricingBreakdownDTO } from '../../services/checkoutOrderService';
import CheckoutOrderDetailCard from '../custom/CheckoutOrderDetailCard';
import AdminOrdersUnifiedList from './components/AdminOrdersUnifiedList';
import ReviewModal, { type ReviewCustomTarget } from '../reviews/ReviewModal';
import { RemoteState, Notice, Status } from '../../components/DataUI';
import { money, formatDateTime } from '../../utils/format';
import RulerSpecsViewer from '../../components/RulerSpecsViewer';
import ConfirmDialog from '../../components/ConfirmDialog';
import Modal from '../../components/Modal';
import { Modal3DViewer } from '../ruler-studio/Modal3DViewer';
import type { Design } from '../ruler-studio/model';
import '../ruler-studio/studio.css';

// Stepper 5 bước chuẩn hóa
const STEPS = [
  { key: 'PENDING', label: 'Đặt đơn hàng', icon: ShoppingBag, desc: 'Tiếp nhận / Chờ thanh toán' },
  { key: 'PREPARING', label: 'Chuẩn bị phôi & file', icon: Package, desc: 'Kiểm tra file 3D & vật liệu' },
  { key: 'PRINTING', label: 'Đang in 3D', icon: Layers, desc: 'Gia công in tại xưởng' },
  { key: 'SHIPPING', label: 'Đang giao hàng', icon: MapPin, desc: 'Đóng gói & vận chuyển' },
  { key: 'COMPLETED', label: 'Hoàn thành', icon: Check, desc: 'Đã giao thành công' },
];

function OrderStepper({ status, admin = false }: { status: string; admin?: boolean }) {
  const getActiveStep = (s: string) => {
    switch (s) {
      case 'PENDING':
      case 'UNPAID':
        return 0;
      case 'PAID':
      case 'ACCEPTED':
      case 'PREPARING':
        return 1;
      case 'PRINTING':
        return 2;
      case 'SHIPPING':
        return 3;
      case 'COMPLETED':
        return 4;
      case 'CANCELLED':
      case 'EXPIRED':
        return -1;
      default:
        return 0;
    }
  };

  const currentIdx = getActiveStep(status);

  if (status === 'CANCELLED') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-red-800/60 bg-red-950/40 p-3 text-red-300 text-xs font-semibold">
        <span>Đơn hàng này đã bị hủy bỏ.</span>
      </div>
    );
  }

  if (status === 'EXPIRED') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-800/60 bg-amber-950/40 p-3 text-amber-300 text-xs font-semibold">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Đơn hàng đã hết hạn thanh toán PayOS. Phiên giữ hàng đã kết thúc.</span>
        </div>
        {!admin && (
          <Link to="/catalog" className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-bold whitespace-nowrap transition cursor-pointer">
            Đặt lại đơn &rarr;
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="py-2">
      <div className="flex items-center justify-between relative">
        <div className="absolute left-6 right-6 top-1/2 -translate-y-1/2 h-0.5 bg-white/10 -z-0" />
        <div
          className="absolute left-6 top-1/2 -translate-y-1/2 h-0.5 bg-[#39FF14] shadow-md shadow-emerald-950/50 transition-all duration-500 -z-0"
          style={{ width: `${Math.max(0, Math.min(100, (currentIdx / (STEPS.length - 1)) * 100))}%` }}
        />

        {STEPS.map((step, idx) => {
          const isDone = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          const Icon = step.icon;

          return (
            <div key={step.key} className="flex flex-col items-center relative z-10 group select-none">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-all duration-300 ${
                  isDone
                    ? 'bg-[#39FF14] text-[#040508] shadow-md shadow-emerald-950/50 font-black'
                    : isCurrent
                    ? 'bg-[#040508] border-2 border-[#39FF14] text-[#39FF14] shadow-md shadow-emerald-950/50 ring-4 ring-[#39FF14]/20 scale-110'
                    : 'bg-[#040508] border border-white/15 text-slate-500'
                }`}
              >
                {isDone ? <Check className="w-4 h-4 stroke-[3]" /> : <Icon className="w-4 h-4" />}
              </div>
              <span
                className={`text-[11px] font-mono font-bold mt-2 text-center whitespace-nowrap hidden sm:block ${
                  isCurrent ? 'text-[#39FF14]' : isDone ? 'text-slate-200' : 'text-slate-500'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface CustomOrderAdminItem {
  checkoutOrderId?: string;
  id: string;
  buyerName: string;
  rulerModel?: string;
  customName?: string;
  customStudentId?: string;
  color?: string;
  fontStyle?: string;
  requirements?: string;
  quantity: number;
  attachmentUrl?: string;
  quotedPrice?: number;
  status: string;
  paymentMethod?: string;
  paymentStatus?: string;
  shippingAddress?: string;
  createdAt: string;
  subtotalAmount?: number;
  shippingFee?: number;
  discountAmount?: number;
  shippingDiscountAmount?: number;
  quoteVersion?: number;
  pricingBreakdown?: PricingBreakdownDTO | null;
  canReview?: boolean;
  canEditReview?: boolean;
  review?: CustomOrderReviewDTO | null;
  allowedActions?: string[];
  blockedActions?: { action: string; reasonCode: string; message: string }[];
}

const historyTabs = [
  ['ALL', 'Tất cả'],
  ['COMPLETED', 'Hoàn thành'],
  ['CANCELLED', 'Đã hủy'],
  ['EXPIRED', 'Hết hạn thanh toán'],
] as const;
type HistoryTab = typeof historyTabs[number][0];
type OrderType = 'ALL' | 'MARKETPLACE' | 'CUSTOM';
type HistoryFilters = { q: string; from: string; kind: OrderType; status: HistoryTab };
const emptyHistoryFilters: HistoryFilters = { q: '', from: '', kind: 'ALL', status: 'ALL' };
function historyParams({ q, from, kind, status }: HistoryFilters) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (from) params.set('from', from);
  if (kind !== 'ALL') params.set('kind', kind);
  if (status !== 'ALL') params.set('status', status);
  return params;
}
const normalizeOrderSearch = (value: string) =>
  value.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/\p{Diacritic}|#/gu, '').replace(/đ/g, 'd');

export default function OrderList({ admin = false, history = false }: { admin?: boolean; history?: boolean }) {
  if (admin) {
    return <AdminOrdersUnifiedList history={history} />;
  }
  return <BuyerOrderList history={history} />;
}

function BuyerOrderList({ history = false }: { history?: boolean }) {
  const admin: boolean = false;
  const remote = useRemote<OrderDTO[]>('/orders/me');
  const customRemote = useRemote<CustomOrderAdminItem[]>('/custom-orders');
  const checkoutRemote = useRemote<CheckoutOrderDTO[]>('/checkout-orders/my');

  const handleReload = () => {
    remote.reload();
    customRemote.reload();
    checkoutRemote.reload();
  };

  const action = useAction(handleReload);
  const { orderKey } = useParams<{ orderKey: string }>();
  const [params, setParams] = useSearchParams();
  const userHistory = !admin && history;
  const detailKey = admin ? undefined : orderKey?.replace(/^(checkout|product|custom)::/, '$1:');
  const listPath = userHistory ? '/order-history' : '/orders';
  const [historyFilters, setHistoryFilters] = useState<HistoryFilters>(() => {
    const kind = params.get('kind');
    return {
      q: params.get('q') || '',
      from: params.get('from') || '',
      kind: kind === 'MARKETPLACE' || kind === 'CUSTOM' ? kind : 'ALL',
      status: historyTabs.find(([value]) => value === params.get('status'))?.[0] || 'ALL',
    };
  });
  const latestFilters = useRef(historyFilters);
  const setHistoryFilter = (changes: Partial<HistoryFilters>) => {
    const next = { ...latestFilters.current, ...changes };
    latestFilters.current = next;
    setHistoryFilters(next);
    setParams(historyParams(next), { replace: true });
  };
  const query = userHistory ? historyParams(historyFilters).toString() : '';
  const suffix = query ? '?' + query : '';
  const [activeSearch, setActiveSearch] = useState('');
  const [activeDate, setActiveDate] = useState('');
  const orderSearch = userHistory ? historyFilters.q : activeSearch;
  const orderDate = userHistory ? historyFilters.from : activeDate;

  // Filter Tabs: ALL, MARKETPLACE, CUSTOM
  const [orderType, setOrderType] = useState<OrderType>('ALL');
  const activeTab = userHistory ? historyFilters.kind : orderType;
  const setActiveTab = (value: OrderType) => {
    if (userHistory) setHistoryFilter({ kind: value });
    else setOrderType(value);
  };
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [codConfirmTarget, setCodConfirmTarget] = useState<{
    orderId: string;
    nextStatus: string;
    isCustom: boolean;
    totalAmount?: number;
  } | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    orderId?: string;
    item?: OrderItemDTO;
    customOrder?: ReviewCustomTarget;
  } | null>(null);
  const [preview3DDesign, setPreview3DDesign] = useState<{ design: Design; name?: string } | null>(null);
  const [previewImageModalUrl, setPreviewImageModalUrl] = useState<string | null>(null);

  // Filter tabs for Buyer History (bổ sung EXPIRED)
  const [adminHistoryTab, setAdminHistoryTab] = useState<HistoryTab>('ALL');
  const historyTab = userHistory ? historyFilters.status : adminHistoryTab;
  const setHistoryTab = (value: HistoryTab) => {
    if (userHistory) setHistoryFilter({ status: value });
    else setAdminHistoryTab(value);
  };
  // Filter tabs for Buyer Active Orders
  const [activeOrderTab, setActiveOrderTab] = useState<'ALL' | 'PENDING' | 'PRINTING' | 'SHIPPING'>('ALL');

  // Đơn Marketplace: Phân tách rõ ràng giữa Đang xử lý vs Lịch sử kết thúc (EXPIRED không bao giờ ở Đang xử lý)
  const rawMarketplaceOrders = uniqueOrderLines(remote.data || []).filter(o =>
    !o.checkoutOrderId && !checkoutRemote.loading && !checkoutRemote.error && !(checkoutRemote.data || []).some(co => co.marketplaceOrders?.some(child => child.id === o.id)) && (history
      ? ['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(o.status)
      : !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(o.status))
  );

  const marketplaceOrders = rawMarketplaceOrders.filter(o => {
    if (activeTab === 'CUSTOM') return false;
    if (history) {
      if (historyTab === 'COMPLETED') return o.status === 'COMPLETED';
      if (historyTab === 'CANCELLED') return o.status === 'CANCELLED';
      if (historyTab === 'EXPIRED') return o.status === 'EXPIRED';
      return true;
    }
    if (activeOrderTab === 'PENDING') return ['PENDING', 'UNPAID', 'PAID', 'PREPARING'].includes(o.status);
    if (activeOrderTab === 'PRINTING') return o.status === 'PRINTING';
    if (activeOrderTab === 'SHIPPING') return o.status === 'SHIPPING';
    return true;
  });

  // Đơn Custom gộp (CheckoutOrder)
  const checkoutCustomOrders = uniqueOrderLines(checkoutRemote.data || []);
  const currentCheckoutCustomOrders = checkoutCustomOrders.filter(co =>
    history
      ? ['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(checkoutStatus(co))
      : ['CONFIRMED', 'PAID', 'PREPARING', 'PRINTING', 'SHIPPING'].includes(checkoutStatus(co))
  );

  const displayedCheckoutCustomOrders = currentCheckoutCustomOrders.filter(co => {
    if (activeTab === 'MARKETPLACE') return false;
    if (history) {
      if (historyTab === 'COMPLETED') return checkoutStatus(co) === 'COMPLETED';
      if (historyTab === 'CANCELLED') return checkoutStatus(co) === 'CANCELLED';
      if (historyTab === 'EXPIRED') return checkoutStatus(co) === 'EXPIRED';
      return true;
    }
    if (activeOrderTab === 'PENDING') return ['CONFIRMED', 'PAID', 'PREPARING'].includes(checkoutStatus(co));
    if (activeOrderTab === 'PRINTING') return checkoutStatus(co) === 'PRINTING';
    if (activeOrderTab === 'SHIPPING') return checkoutStatus(co) === 'SHIPPING';
    return true;
  });

  // Đơn Custom đơn lẻ cũ (loại trừ các child đã thuộc CheckoutOrder để không lặp)
  const allCustomOrders = standaloneCustomLines(customRemote.data || [], checkoutCustomOrders, !checkoutRemote.loading && !checkoutRemote.error);
  const currentCustomOrders = allCustomOrders.filter(c =>
    history
      ? ['COMPLETED', 'CANCELLED'].includes(c.status)
      : ['ACCEPTED', 'PAID', 'PREPARING', 'PRINTING', 'SHIPPING'].includes(c.status)
  );

  const displayedCustomOrders = currentCustomOrders.filter(c => {
    if (activeTab === 'MARKETPLACE') return false;
    if (history) {
      if (historyTab === 'COMPLETED') return c.status === 'COMPLETED';
      if (historyTab === 'CANCELLED') return c.status === 'CANCELLED';
      if (historyTab === 'EXPIRED') return false;
      return true;
    }
    if (activeOrderTab === 'PENDING') return ['ACCEPTED', 'PAID', 'PREPARING'].includes(c.status);
    if (activeOrderTab === 'PRINTING') return c.status === 'PRINTING';
    if (activeOrderTab === 'SHIPPING') return c.status === 'SHIPPING';
    return true;
  });

  const search = normalizeOrderSearch(orderSearch);
  const since = orderDate ? Date.parse(orderDate + 'T00:00:00+07:00') : NaN;
  const historyOrders = [...rawMarketplaceOrders, ...currentCheckoutCustomOrders, ...currentCustomOrders];
  const detailUrl = (id: string) => `${listPath}/${encodeURIComponent(id)}${suffix}`;
  const entries = [
    ...marketplaceOrders.map(o => {
      const products = o.items?.map(item => item.productTitle) || [];
      return {
        id: `product:${o.id}`,
        to: detailUrl(`product:${o.id}`),
        title: products.join(', ') || `Đơn #${o.id.slice(0, 8)}`,
        meta: `#${o.orderCode || o.id.slice(0, 8)} · ${formatDateTime(o.createdAt)}${history ? ' · Sản phẩm có sẵn' : ''}`,
        amount: money(o.totalAmount),
        thumbnail: null,
        createdAt: o.createdAt,
        status: <Status value={o.status} />,
        searchText: `${o.id} ${o.orderCode || ''} ${products.join(' ')}`,
      };
    }),
    ...displayedCheckoutCustomOrders.map(co => {
      const items = checkoutCustomLines(co);
      const firstName = items[0]?.rulerModel || 'Đơn in 3D';
      const extraCount = items.length > 1 ? ` (+${items.length - 1} thiết kế khác)` : '';
      return {
        id: `checkout:${co.id}`,
        to: detailUrl(`checkout:${co.id}`),
        title: `${firstName}${extraCount}`,
        meta: `#CHK-${co.id.slice(0, 8)} · ${checkoutDisplay(co).label} · ${formatDateTime(co.createdAt)}${history ? ' · In theo yêu cầu' : ''}`,
        amount: (co.pricingBreakdown?.totalPayable ?? co.totalAmount) == null
          ? undefined
          : money(co.pricingBreakdown?.totalPayable ?? co.totalAmount ?? 0),
        thumbnail: null,
        createdAt: co.createdAt,
        status: <Status value={checkoutStatus(co)} />,
        searchText: `CHK-${co.id} ${co.id} ${items.map(i => i.rulerModel || '').join(' ')}`,
      };
    }),
    ...displayedCustomOrders.map(o => ({
      id: `custom:${o.id}`,
      to: detailUrl(`custom:${o.id}`),
      title: o.rulerModel || `Đơn in 3D #${o.id.slice(0, 8)}`,
      meta: `#CUS-${o.id.slice(0, 8)} · ${orderDisplay([o]).label} · ${formatDateTime(o.createdAt)}${history ? ' · In theo yêu cầu' : ''}`,
      amount: o.quotedPrice == null ? undefined : money(customOrderPayable(o)),
      thumbnail: null,
      createdAt: o.createdAt,
      status: <Status value={o.status} />,
      searchText: `CUS-${o.id} ${o.id} ${o.rulerModel || ''}`,
    })),
  ].filter(o => normalizeOrderSearch(o.searchText).includes(search)
    && (Number.isNaN(since) || Date.parse(o.createdAt) >= since))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const detailProducts = detailKey
    ? (history ? rawMarketplaceOrders : remote.data ?? []).filter(o => detailKey === `product:${o.id}`)
    : marketplaceOrders;
  const detailCheckoutOrders = detailKey
    ? (history ? currentCheckoutCustomOrders : checkoutCustomOrders).filter(co => detailKey === `checkout:${co.id}`)
    : displayedCheckoutCustomOrders;
  const detailCustomOrders = detailKey
    ? (customRemote.data || []).filter(c => detailKey === `custom:${c.id}`)
    : displayedCustomOrders;
  const detailRemote = detailKey?.startsWith('checkout:')
    ? checkoutRemote
    : detailKey?.startsWith('custom:')
      ? customRemote
      : remote;
  const listLoading = remote.loading || (!admin && (customRemote.loading || checkoutRemote.loading));
  const listError = remote.error || (!admin ? (customRemote.error || checkoutRemote.error) : '');
  const filtersApplied = !!search || !Number.isNaN(since) || activeTab !== 'ALL'
    || (history ? historyTab !== 'ALL' : activeOrderTab !== 'ALL');


  const actionToStatus = (act: string): string => {
    switch (act) {
      case 'START_PREPARATION': return 'PREPARING';
      case 'START_PRINTING': return 'PRINTING';
      case 'START_SHIPPING': return 'SHIPPING';
      case 'COMPLETE_DELIVERY': return 'COMPLETED';
      case 'CANCEL': return 'CANCELLED';
      default: return act;
    }
  };

  const nextStateMarketplace = (o: OrderDTO): string => {
    if (o.allowedActions && o.allowedActions.length > 0) {
      const act = o.allowedActions.find(a => a !== 'CANCEL');
      return act ? actionToStatus(act) : '';
    }
    // Fallback nếu chưa có allowedActions từ server
    if (o.status === 'PENDING') {
      if (o.paymentMethod === 'COD') return 'PREPARING';
      if (o.paymentMethod === 'PAYOS' && (o.paymentStatus === 'SUCCESS' || o.paymentStatus === 'PAID')) return 'PREPARING';
      return '';
    }
    if (o.status === 'PAID') return 'PREPARING';
    if (o.status === 'PREPARING') return 'SHIPPING';
    if (o.status === 'PRINTING') return 'SHIPPING';
    if (o.status === 'SHIPPING') return 'COMPLETED';
    return '';
  };

  const nextStateCustom = (c: CustomOrderAdminItem): string => {
    if (c.allowedActions && c.allowedActions.length > 0) {
      const act = c.allowedActions.find(a => a !== 'CANCEL' && a !== 'QUOTE');
      return act ? actionToStatus(act) : '';
    }
    // Fallback nếu chưa có allowedActions từ server
    if (c.status === 'ACCEPTED') {
      if (c.paymentMethod === 'COD') return 'PREPARING';
      if (c.paymentMethod === 'PAYOS' && (c.paymentStatus === 'SUCCESS' || c.paymentStatus === 'PAID')) return 'PREPARING';
      return '';
    }
    if (c.status === 'PAID') return 'PREPARING';
    if (c.status === 'PREPARING') return 'PRINTING';
    if (c.status === 'PRINTING') return 'SHIPPING';
    if (c.status === 'SHIPPING') return 'COMPLETED';
    return '';
  };

  const copyOrderId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const executeNextStatus = async (orderId: string, nextStatus: string, isCustom: boolean) => {
    if (isCustom) {
      await action.run(() => send(`/custom-orders/${orderId}/status`, { status: nextStatus }, 'put'));
    } else {
      await action.run(() => send(`/orders/${orderId}/status`, { status: nextStatus }, 'put'));
    }
  };

  const handleNextStatus = async (
    orderId: string,
    nextStatus: string,
    isCustom: boolean,
    totalAmount?: number,
    paymentMethod?: string
  ) => {
    if (nextStatus === 'COMPLETED' && paymentMethod === 'COD') {
      setCodConfirmTarget({ orderId, nextStatus, isCustom, totalAmount });
      return;
    }
    await executeNextStatus(orderId, nextStatus, isCustom);
  };

  const pageTitle = history ? 'Lịch sử đơn hàng toàn hệ thống (Admin)' : 'Quản lý đơn hàng hệ thống (Admin)';
  const pageDesc = history
    ? 'Xem lại lịch sử tất cả các đơn hàng đã hoàn tất, đã hủy hoặc hết hạn thanh toán trên toàn hệ thống.'
    : 'Theo dõi tiến độ gia công in 3D và trạng thái giao hàng cho cả đơn Marketplace và đơn Custom đã chốt giá.';

  return (
    <div className="space-y-6 w-full">
      {detailKey ? (
        <RecordDetailHeader to={listPath + suffix} label={userHistory ? 'Lịch sử đơn hàng' : 'Đơn hàng'} title="Chi tiết đơn hàng" />
      ) : !admin ? (
        <>
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-theme-ink sm:text-3xl">{history ? 'Lịch sử đơn hàng' : 'Đơn hàng của bạn'}</h1>
              <p className="text-sm text-theme-muted">{history
                ? 'Xem lại đơn đã hoàn thành, đã hủy hoặc hết hạn thanh toán.'
                : 'Theo dõi và quản lý các đơn in của bạn.'}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleReload} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm text-theme-copy hover:border-theme-accent">
                <RotateCcw className="size-3.5" aria-hidden="true" /> Tải lại
              </button>
              <Link to={history ? '/orders' : '/custom'} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-theme-ink hover:border-theme-accent">
                {history ? 'Đơn đang xử lý' : 'Tạo đơn mới'}
              </Link>
            </div>
          </header>
          <div className="flex gap-4 overflow-x-auto border-b border-border" aria-label="Trạng thái đơn hàng">
            {history ? historyTabs.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={historyTab === value} onClick={() => setHistoryTab(value)}
                className="shrink-0 cursor-pointer border-b-2 border-transparent px-1 py-3 text-sm font-medium text-theme-muted hover:text-theme-ink aria-pressed:border-primary aria-pressed:text-theme-accent">
                {label}{!listLoading && !listError && ` (${value === 'ALL' ? historyOrders.length : historyOrders.filter(order => order.status === value).length})`}
              </button>
            )) : ([
              ['ALL', 'Tất cả', rawMarketplaceOrders.length + currentCheckoutCustomOrders.length + currentCustomOrders.length],
              ['PENDING', 'Chờ xử lý', rawMarketplaceOrders.filter(o => ['PENDING', 'UNPAID', 'PAID', 'PREPARING'].includes(o.status)).length + currentCheckoutCustomOrders.filter(co => ['CONFIRMED', 'PAID', 'PREPARING'].includes(checkoutStatus(co))).length + currentCustomOrders.filter(o => ['ACCEPTED', 'PAID', 'PREPARING'].includes(o.status)).length],
              ['PRINTING', 'Đang sản xuất', rawMarketplaceOrders.filter(o => o.status === 'PRINTING').length + currentCheckoutCustomOrders.filter(co => checkoutStatus(co) === 'PRINTING').length + currentCustomOrders.filter(o => o.status === 'PRINTING').length],
              ['SHIPPING', 'Đang giao', rawMarketplaceOrders.filter(o => o.status === 'SHIPPING').length + currentCheckoutCustomOrders.filter(co => checkoutStatus(co) === 'SHIPPING').length + currentCustomOrders.filter(o => o.status === 'SHIPPING').length],
            ] as const).map(([value, label, count]) => (
              <button key={value} type="button" aria-pressed={activeOrderTab === value} onClick={() => setActiveOrderTab(value)}
                className="shrink-0 cursor-pointer border-b-2 border-transparent px-1 py-3 text-sm font-medium text-theme-muted hover:text-theme-ink aria-pressed:border-primary aria-pressed:text-theme-accent">
                {label} ({count})
              </button>
            ))}
            {!history && <Link to="/order-history" className="shrink-0 px-1 py-3 text-sm text-theme-muted hover:text-theme-accent">Lịch sử</Link>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" aria-label="Tìm đơn hàng" placeholder="Tìm mã đơn hoặc sản phẩm" value={orderSearch}
              onChange={e => userHistory ? setHistoryFilter({ q: e.target.value }) : setActiveSearch(e.target.value)}
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm text-theme-ink sm:max-w-md" />
            <select aria-label="Loại đơn hàng" value={activeTab} onChange={e => setActiveTab(e.target.value as typeof activeTab)}
              className="min-h-10 rounded-lg border border-border bg-surface px-3 text-sm text-theme-ink">
              <option value="ALL">Mọi loại đơn</option><option value="MARKETPLACE">Sản phẩm có sẵn</option><option value="CUSTOM">In theo yêu cầu</option>
            </select>
            <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-theme-muted">
              Từ ngày
              <input type="date" value={orderDate}
                onInput={e => userHistory ? setHistoryFilter({ from: e.currentTarget.value }) : setActiveDate(e.currentTarget.value)}
                className="min-w-0 text-theme-ink" />
            </label>
            {userHistory && filtersApplied && <button type="button" onClick={() => setHistoryFilter(emptyHistoryFilters)}
              className="min-h-10 rounded-lg px-3 text-sm font-medium text-theme-accent hover:bg-surface-raised">
              Xóa bộ lọc
            </button>}
          </div>
        </>
      ) : <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#39FF14]/15 border border-[#39FF14]/40 text-[#39FF14] shadow-md shadow-emerald-950/50">
              {history ? <Package className="w-5 h-5" /> : <ShoppingBag className="w-5 h-5" />}
            </span>
            <h1 className="text-2xl font-black text-white tracking-tight">{pageTitle}</h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">{pageDesc}</p>
        </div>

        <button className="whitespace-nowrap shrink-0 px-4 py-2 rounded-xl border border-white/10 bg-[#11141e] hover:bg-[#1a2030] text-slate-200 hover:text-white transition flex items-center gap-1.5 self-start sm:self-auto text-xs font-semibold" onClick={handleReload}>
          <RotateCcw className="h-3.5 w-3.5 text-[#39FF14]" /> Tải lại
        </button>
      </div>

      {/* Tab Filters: Phân biệt rõ Đơn Marketplace vs Đơn Custom */}
      <div className="flex items-center gap-2 p-1.5 bg-[#0a0c12] rounded-2xl border border-white/10 overflow-x-auto text-xs font-bold scrollbar-none font-mono">
        <button
          onClick={() => setActiveTab('ALL')}
          className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition cursor-pointer ${
            activeTab === 'ALL'
              ? 'bg-[#39FF14] text-[#040508] shadow-md shadow-emerald-950/50 font-black'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          Tất Cả Đơn Hàng ({rawMarketplaceOrders.length + currentCheckoutCustomOrders.length + currentCustomOrders.length})
        </button>

        <button
          onClick={() => setActiveTab('MARKETPLACE')}
          className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'MARKETPLACE'
              ? 'bg-[#39FF14] text-[#040508] shadow-md shadow-emerald-950/50 font-black'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          Đơn Mua Marketplace ({rawMarketplaceOrders.length})
        </button>

        <button
          onClick={() => setActiveTab('CUSTOM')}
          className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'CUSTOM'
              ? 'bg-[#ff9100] text-[#040508] shadow-md shadow-amber-950/50 font-black'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Đơn In Custom Theo Yêu Cầu ({currentCheckoutCustomOrders.length + currentCustomOrders.length})
        </button>
      </div>

      {/* History Filter Tabs */}
      {history && (
        <div className="flex items-center gap-1.5 overflow-x-auto p-1.5 rounded-2xl border border-white/10 bg-[#0a0c12] scrollbar-none text-xs font-bold font-mono">
          <button
            onClick={() => setHistoryTab('ALL')}
            className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition cursor-pointer ${
              historyTab === 'ALL'
                ? 'bg-[#39FF14] text-[#040508] shadow-md shadow-emerald-950/50 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Tất Cả Lịch Sử ({rawMarketplaceOrders.length + currentCheckoutCustomOrders.length + currentCustomOrders.length})
          </button>
          <button
            onClick={() => setHistoryTab('COMPLETED')}
            className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
              historyTab === 'COMPLETED'
                ? 'bg-[#39FF14] text-[#040508] shadow-md shadow-emerald-950/50 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            Đã Hoàn Thành ({rawMarketplaceOrders.filter(o => o.status === 'COMPLETED').length + currentCheckoutCustomOrders.filter(co => checkoutStatus(co) === 'COMPLETED').length + currentCustomOrders.filter(c => c.status === 'COMPLETED').length})
          </button>
          <button
            onClick={() => setHistoryTab('CANCELLED')}
            className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
              historyTab === 'CANCELLED'
                ? 'bg-[#ff9100] text-[#040508] shadow-md shadow-amber-950/50 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Đã Hủy ({rawMarketplaceOrders.filter(o => o.status === 'CANCELLED').length + currentCheckoutCustomOrders.filter(co => checkoutStatus(co) === 'CANCELLED').length + currentCustomOrders.filter(c => c.status === 'CANCELLED').length})
          </button>
          <button
            onClick={() => setHistoryTab('EXPIRED')}
            className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
              historyTab === 'EXPIRED'
                ? 'bg-rose-500 text-white shadow-md shadow-rose-950/50 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Hết Hạn Thanh Toán ({rawMarketplaceOrders.filter(o => o.status === 'EXPIRED').length + currentCheckoutCustomOrders.filter(co => checkoutStatus(co) === 'EXPIRED').length})
          </button>
        </div>
      )}

      {/* Active Order Filter Tabs */}
      {!history && (
        <div className="flex items-center gap-1.5 overflow-x-auto p-1.5 rounded-2xl border border-white/10 bg-[#0a0c12] scrollbar-none text-xs font-bold font-mono">
          <button
            onClick={() => setActiveOrderTab('ALL')}
            className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition cursor-pointer ${
              activeOrderTab === 'ALL'
                ? 'bg-[#39FF14] text-[#040508] shadow-md shadow-emerald-950/50 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Tất Cả Đang Xử Lý ({rawMarketplaceOrders.length + currentCheckoutCustomOrders.length + currentCustomOrders.length})
          </button>
          <button
            onClick={() => setActiveOrderTab('PENDING')}
            className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
              activeOrderTab === 'PENDING'
                ? 'bg-[#ff9100] text-[#040508] shadow-md shadow-amber-950/50 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Chờ Xử Lý ({rawMarketplaceOrders.filter(o => ['PENDING', 'UNPAID', 'PAID', 'PREPARING'].includes(o.status)).length + currentCheckoutCustomOrders.filter(co => ['CONFIRMED', 'PAID', 'PREPARING'].includes(checkoutStatus(co))).length + currentCustomOrders.filter(c => ['ACCEPTED', 'PAID', 'PREPARING'].includes(c.status)).length})
          </button>
          <button
            onClick={() => setActiveOrderTab('PRINTING')}
            className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
              activeOrderTab === 'PRINTING'
                ? 'bg-[#39FF14] text-[#040508] shadow-md shadow-emerald-950/50 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Đang In 3D ({rawMarketplaceOrders.filter(o => o.status === 'PRINTING').length + currentCheckoutCustomOrders.filter(co => checkoutStatus(co) === 'PRINTING').length + currentCustomOrders.filter(c => c.status === 'PRINTING').length})
          </button>
          <button
            onClick={() => setActiveOrderTab('SHIPPING')}
            className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
              activeOrderTab === 'SHIPPING'
                ? 'bg-[#00e5ff] text-[#040508] shadow-md shadow-cyan-950/50 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Đang Giao Hàng ({rawMarketplaceOrders.filter(o => o.status === 'SHIPPING').length + currentCheckoutCustomOrders.filter(co => checkoutStatus(co) === 'SHIPPING').length + currentCustomOrders.filter(c => c.status === 'SHIPPING').length})
          </button>
        </div>
      )}

      </>}

      <Notice error={action.error} />
      {!detailKey && <RemoteState
        loading={listLoading}
        error={listError}
        empty={admin ? !marketplaceOrders.length && !displayedCheckoutCustomOrders.length && !displayedCustomOrders.length && !customRemote.loading && !checkoutRemote.loading : !entries.length}
        emptyMessage={!admin && filtersApplied
          ? 'Không tìm thấy đơn hàng phù hợp với bộ lọc.'
          : userHistory ? 'Bạn chưa có đơn hàng nào trong lịch sử.' : undefined}
        retry={handleReload} />}
      {!admin && !detailKey && entries.length > 0 && <RecordList label={userHistory ? 'Lịch sử đơn hàng' : 'Đơn hàng'} entries={entries} />}
      {detailKey && (
        <RemoteState
          loading={detailRemote.loading}
          error={detailRemote.error}
          empty={!detailProducts.length && !detailCheckoutOrders.length && !detailCustomOrders.length}
          emptyMessage="Không tìm thấy đơn hàng này trong tài khoản của bạn."
          retry={detailRemote.reload}
        />
      )}

      {(admin || detailKey) && (
      <div className="min-w-0 space-y-5">
        {/* ========================================================================= */}
        {/* 1. HIỂN THỊ ĐƠN HÀNG MARKETPLACE */}
        {/* ========================================================================= */}
        {(detailKey || activeTab !== 'CUSTOM') &&
          detailProducts.map(o => {
            const next = nextStateMarketplace(o);
            const orderCode = userHistory ? o.orderCode || o.id : o.id;
            return (
              <div
                key={o.id}
                className="space-y-4 rounded-2xl border border-white/10 bg-[#0a0c12] p-5 sm:p-6 shadow-xl transition-all hover:border-[#39FF14]/40 relative overflow-hidden backdrop-blur-md"
              >
                {/* Dải màu nhận diện Đơn Marketplace */}
                {admin && (
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#39FF14] to-[#00e5ff]" />
                )}

                {/* Header row */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {admin && (
                        <span className="px-2.5 py-0.5 rounded-md bg-[#39FF14]/15 text-[#39FF14] font-extrabold text-[11px] border border-[#39FF14]/40 flex items-center gap-1 font-mono">
                          <ShoppingBag className="w-3 h-3" /> MARKETPLACE
                        </span>
                      )}
                      <span className="font-mono text-sm sm:text-base font-bold text-white break-all">#{orderCode}</span>
                      <button
                        onClick={() => copyOrderId(orderCode)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#040508] border border-white/10 px-2 py-0.5 text-[11px] text-slate-400 hover:text-white transition-colors"
                        title="Sao chép mã đơn"
                      >
                        {copiedId === orderCode ? (
                          <>
                            <Check className="h-3 w-3 text-[#39FF14]" />
                            <span className="text-[#39FF14] font-medium font-mono">Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-slate-400 font-mono">
                      Thời gian đặt: <span className="text-slate-300 font-sans">{formatDateTime(o.createdAt)}</span> ·{' '}
                      Khách hàng: <span className="text-white font-bold font-sans">{admin ? o.buyerName : 'Bạn'}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Trạng thái:</span>
                    <Status value={o.status} />
                  </div>
                </div>

                {/* Stepper */}
                <div className="rounded-xl border border-white/10 bg-[#040508]/60 p-3 sm:p-4">
                  <OrderStepper status={o.status} admin={admin} />
                </div>

                {/* Danh sách sản phẩm in 3D */}
                <div className="rounded-xl border border-white/10 bg-[#040508] p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400 pb-1 border-b border-white/10 font-mono">
                    <ShoppingBag className="h-3.5 w-3.5 text-[#39FF14]" />
                    <span>Sản phẩm đặt in ({o.items?.length || 0})</span>
                  </div>
                  <ul className="divide-y divide-white/10">
                    {o.items?.map((i: OrderItemDTO, n: number) => (
                      <li key={n} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                        <div className="space-y-0.5 max-w-md">
                          {detailKey && i.productId ? (
                            <Link to={`/catalog/${encodeURIComponent(i.productId)}`} className="font-semibold text-theme-ink hover:text-theme-accent hover:underline">
                              {i.productTitle}
                            </Link>
                          ) : <p className="font-semibold text-white">{i.productTitle}</p>}
                          <div className="flex flex-wrap gap-2 text-xs text-slate-400 font-mono">
                            <span>Số lượng: <strong className="text-white">{i.quantity}</strong></span>
                            {i.color && <span>· Màu: <strong className="text-slate-300">{i.color}</strong></span>}
                            {i.engravingText && <span>· Khắc tên: <strong className="text-[#39FF14]">"{i.engravingText}"</strong></span>}
                          </div>
                        </div>
                        <div className="text-right flex flex-col items-end gap-1.5 shrink-0">
                          <div>
                            <p className="font-mono font-bold text-white">{money(i.unitPrice * i.quantity)}</p>
                            <p className="text-xs text-slate-400 font-mono">{money(i.unitPrice)} / cái</p>
                          </div>
                          {o.status === 'COMPLETED' && !admin && (
                            <div className="pt-0.5">
                              {i.reviewId ? (
                                <button
                                  type="button"
                                  onClick={() => setReviewTarget({ orderId: o.id, item: i })}
                                  className="whitespace-nowrap shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#39FF14]/10 border border-[#39FF14]/30 text-[#39FF14] text-xs font-bold hover:bg-[#39FF14]/20 transition active:scale-95 font-mono"
                                  title="Xem hoặc chỉnh sửa đánh giá"
                                >
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                  <span>{i.reviewRating || 5}/5 · Đã đánh giá</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setReviewTarget({ orderId: o.id, item: i })}
                                  className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 text-xs font-bold transition shadow-sm active:scale-95"
                                  title="Đánh giá chất lượng in cho sản phẩm này"
                                >
                                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                  <span>Đánh giá sản phẩm</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Địa chỉ & Thanh toán */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl border border-white/10 bg-[#040508]/60 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 font-mono">
                      <MapPin className="h-4 w-4 text-[#39FF14] shrink-0" />
                      <span>Địa chỉ giao hàng</span>
                    </div>
                    {o.shippingInfo ? (
                      <div className="text-xs space-y-1 text-slate-300 pl-6">
                        <p className="text-white font-medium">Người nhận: <span className="font-bold">{o.shippingInfo.recipientName}</span></p>
                        <p>Số điện thoại: <span className="font-mono text-slate-200">{o.shippingInfo.phone}</span></p>
                        <p className="text-slate-300">Địa chỉ: {o.shippingInfo.address}, {o.shippingInfo.province}</p>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 pl-6">Chưa có thông tin địa chỉ giao hàng.</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#040508]/60 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 font-mono">
                      <CreditCard className="h-4 w-4 text-[#39FF14] shrink-0" />
                      <span>Phương thức &amp; Tình trạng thanh toán</span>
                    </div>
                    <div className="text-xs space-y-2 text-slate-300 pl-6">
                      <p>
                        Hình thức:{' '}
                        <span className="font-semibold text-white">
                          {o.paymentMethod === 'PAYOS' ? 'PayOS (Quét mã VietQR)' : 'Thanh toán khi nhận hàng (COD)'}
                        </span>
                      </p>
                      <div className="flex items-center gap-2">
                        <span>Thanh toán:</span>
                        <Status value={o.paymentStatus || (o.status === 'PAID' ? 'PAID' : 'UNPAID')} />
                      </div>
                      {o.status === 'PENDING' && o.paymentMethod === 'PAYOS' && (
                        <div className="flex items-center gap-1.5 text-[11px] text-[#ff9100] font-mono font-semibold pt-1">
                          <Clock className="w-3.5 h-3.5 animate-pulse text-[#ff9100] shrink-0" />
                          <span>Hạn thanh toán 15 phút (Đang giữ chỗ tồn kho)</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/10">
                  <div>
                    <span className="text-xs text-slate-400 block font-mono">Tổng tiền thanh toán:</span>
                    <span className="text-xl sm:text-2xl font-black text-[#39FF14] font-mono">{money(o.totalAmount)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {admin && (
                      <Link
                        to={`/admin/orders/${o.id}`}
                        className="whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl bg-[#11141e] hover:bg-[#1a2030] border border-white/10 hover:border-[#39FF14]/50 text-slate-200 hover:text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#00e5ff]" />
                        <span>Xem chi tiết đơn</span>
                      </Link>
                    )}
                    {!admin && o.status === 'PENDING' && o.paymentStatus !== 'SUCCESS' && (
                      <>
                        {o.paymentMethod === 'PAYOS' && (
                          <button
                            type="button"
                            disabled={action.busy}
                            onClick={() => void action.run(() => payOrder(o.id, 'ORDER'))}
                            className="whitespace-nowrap shrink-0 px-4 py-2 rounded-xl bg-[#39FF14] text-slate-950 font-black hover:brightness-110 transition flex items-center gap-1.5 text-xs uppercase cursor-pointer disabled:opacity-50"
                          >
                            <CreditCard className="w-4 h-4" />
                            <span>Thanh toán ngay PayOS</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={action.busy}
                          onClick={() => void action.run(() => send(`/orders/${o.id}/status`, { status: 'CANCELLED' }, 'put'))}
                          className="whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 app-light:border-rose-300 app-light:bg-rose-50 app-light:text-rose-700 font-bold text-xs hover:bg-rose-500/20 transition cursor-pointer disabled:opacity-50"
                        >
                          Hủy đơn hàng
                        </button>
                      </>
                    )}
                    {!admin && (o.status === 'EXPIRED' || o.status === 'CANCELLED') && (
                      <Link
                        to="/catalog"
                        className="whitespace-nowrap shrink-0 px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-xs transition cursor-pointer flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Xem danh mục sản phẩm</span>
                      </Link>
                    )}
                    {admin && next && (
                      <button
                        className="whitespace-nowrap shrink-0 px-4 py-2 rounded-xl bg-[#39FF14] hover:bg-[#32e012] text-[#040508] font-black text-xs shadow-md shadow-emerald-950/50 transition cursor-pointer"
                        disabled={action.busy}
                        onClick={() => handleNextStatus(o.id, next, false, o.totalAmount, o.paymentMethod)}
                      >
                        Chuyển sang <Status value={next} className="ml-1" />
                      </button>
                    )}
                    {admin && !next && o.status === 'PENDING' && o.paymentMethod === 'PAYOS' && o.paymentStatus !== 'SUCCESS' && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-950/30 text-amber-300 text-xs font-semibold">
                        <Clock className="w-3.5 h-3.5 animate-pulse text-amber-400 shrink-0" />
                        <span>Chờ khách quét mã PayOS</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

        {/* ========================================================================= */}
        {/* 2. HIỂN THỊ ĐƠN HÀNG IN CUSTOM (ĐÃ CHỐT BÁO GIÁ / GỘP CHECKOUT ORDER)   */}
        {/* ========================================================================= */}
        {(detailKey || activeTab !== 'MARKETPLACE') &&
          detailCheckoutOrders.map(co => (
            <CheckoutOrderDetailCard
              key={co.id}
              checkoutOrder={co}
              admin={admin}
              busy={action.busy}
              onRunAction={action.run}
            />
          ))}
        {(detailKey || activeTab !== 'MARKETPLACE') &&
          detailCustomOrders.map(c => {
            const next = nextStateCustom(c);
            return (
              <div
                key={c.id}
                className="space-y-4 rounded-2xl border border-[#ff9100]/40 bg-[#0a0c12] p-5 sm:p-6 shadow-xl transition-all hover:border-[#ff9100] relative overflow-hidden backdrop-blur-md"
              >
                {/* Dải màu nhận diện Đơn Custom */}
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#ff9100] via-[#ffaa33] to-[#39FF14]" />

                {/* Header row */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-md bg-[#ff9100]/15 text-[#ff9100] font-extrabold text-[11px] border border-[#ff9100]/40 flex items-center gap-1 font-mono">
                        <Sparkles className="w-3 h-3" /> ĐƠN IN CUSTOM 3D
                      </span>
                      <span className="font-mono text-sm sm:text-base font-bold text-white break-all">#CUS-{c.id.substring(0, 8)}</span>
                      <button
                        onClick={() => copyOrderId(c.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#040508] border border-white/10 px-2 py-0.5 text-[11px] text-slate-400 hover:text-white transition-colors"
                        title="Sao chép mã đơn"
                      >
                        {copiedId === c.id ? (
                          <>
                            <Check className="h-3 w-3 text-[#39FF14]" />
                            <span className="text-[#39FF14] font-medium font-mono">Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-slate-400 font-mono">
                      Thời gian yêu cầu: <span className="text-slate-300 font-sans">{formatDateTime(c.createdAt)}</span> ·{' '}
                      Sinh viên / Khách: <span className="text-white font-bold font-sans">{admin ? c.buyerName : 'Bạn'}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Trạng thái:</span>
                    <Status value={c.status} />
                  </div>
                </div>

                {/* Stepper */}
                <div className="rounded-xl border border-white/10 bg-[#040508]/60 p-3 sm:p-4">
                  <OrderStepper status={c.status} admin={admin} />
                </div>

                {/* Thông số kỹ thuật in thước custom */}
                {(() => {
                  const reqMeta = (() => {
                    try {
                      if (c.requirements?.startsWith('{')) {
                        const p = JSON.parse(c.requirements) as (Partial<Design> & {
                          glbUrl?: string;
                          previewImageUrl?: string;
                          screenshotUrl?: string;
                          imageUrl?: string;
                        }) | null;
                        return {
                          glbUrl: p?.glbUrl || null,
                          previewImageUrl: p?.previewImageUrl || p?.screenshotUrl || p?.imageUrl || null,
                          design: p?.rulerId ? p as Design : null,
                        };
                      }
                    } catch {
                      // Older orders may store the requirements as plain text.
                    }
                    return { glbUrl: null, previewImageUrl: null, design: null };
                  })();

                  const isAttachmentImage = Boolean(
                    c.attachmentUrl && (
                      c.attachmentUrl.toLowerCase().includes('.png') ||
                      c.attachmentUrl.toLowerCase().includes('.jpg') ||
                      c.attachmentUrl.toLowerCase().includes('.jpeg') ||
                      c.attachmentUrl.toLowerCase().includes('.webp') ||
                      c.attachmentUrl.toLowerCase().includes('/image/upload/')
                    )
                  );
                  const resolvedImageUrl = reqMeta.previewImageUrl || (isAttachmentImage ? c.attachmentUrl : null);
                  const savedDesign = reqMeta.design;

                  return (
                    <div className="rounded-xl border border-[#ff9100]/30 bg-[#040508] p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10 text-xs font-semibold uppercase tracking-wider text-[#ff9100] font-mono">
                        <div className="flex items-center gap-2">
                          <FileCheck className="h-3.5 w-3.5" />
                          <span>Thông số chế tác thước cá nhân hóa</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {savedDesign && (
                            <button
                              type="button"
                              aria-expanded={detailKey ? !!preview3DDesign : undefined}
                              onClick={() => setPreview3DDesign(detailKey && preview3DDesign ? null : { design: savedDesign, name: c.rulerModel || 'Thước 3D' })}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[#39FF14] text-xs font-mono font-bold transition cursor-pointer"
                              title="Mở trình xem mô hình 3D trực quan, xoay 360 độ"
                            >
                              <Eye className="w-3.5 h-3.5" /> Xem 3D Chi Tiết
                            </button>
                          )}
                          {reqMeta.glbUrl && (
                            <a
                              href={reqMeta.glbUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-[#00e5ff] text-xs font-mono font-bold transition cursor-pointer"
                              title="Tải tệp 3D đa chiều đầy đủ màu sắc (.GLB)"
                            >
                              <Download className="w-3.5 h-3.5" /> File 3D Màu (.GLB)
                            </a>
                          )}
                          {c.attachmentUrl && !isAttachmentImage && (
                            <a
                              href={c.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold transition cursor-pointer"
                              title="Tải tệp dùng để in 3D"
                            >
                              <Download className="w-3.5 h-3.5" /> Tải tệp in
                            </a>
                          )}
                          {!detailKey && resolvedImageUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewImageModalUrl(resolvedImageUrl)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-mono font-semibold transition cursor-pointer"
                              title="Xem ảnh dựng render sắc nét của thước"
                            >
                              <ImageIcon className="w-3.5 h-3.5 text-amber-400" /> Ảnh Render (.PNG)
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Hiển thị ảnh chụp 3D render trực quan nếu có */}
                      {detailKey && preview3DDesign && (
                        <section aria-label="Mô hình 3D" className="overflow-hidden rounded-xl border border-border bg-surface">
                          <Modal3DViewer design={preview3DDesign.design} />
                        </section>
                      )}
                      {detailKey && resolvedImageUrl && (
                        <details className="rounded-xl border border-border bg-surface">
                          <summary className="cursor-pointer p-3 font-semibold text-theme-ink">Ảnh mô phỏng thiết kế</summary>
                          <img src={resolvedImageUrl} alt="Ảnh dựng 3D thước" className="mx-auto max-h-96 max-w-full object-contain p-3" />
                        </details>
                      )}
                      {!detailKey && resolvedImageUrl && (
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-2.5 rounded-xl bg-[#0a0c12] border border-white/10">
                          <img
                            src={resolvedImageUrl}
                            alt="Ảnh dựng 3D thước"
                            className="w-24 h-16 sm:w-28 sm:h-20 object-contain rounded-lg bg-black/50 border border-white/10 cursor-pointer hover:border-[#39FF14] transition"
                            onClick={() => setPreviewImageModalUrl(resolvedImageUrl)}
                            title="Nhấn để phóng to ảnh thiết kế"
                          />
                          <div className="text-xs space-y-1">
                            <div className="flex items-center gap-1.5 text-white font-bold">
                              <Sparkles className="w-3.5 h-3.5 text-[#39FF14]" />
                              <span>Ảnh mô phỏng thiết kế 3D</span>
                            </div>
                            <p className="text-slate-400 text-[11px] leading-relaxed">
                              Ảnh render trực tiếp từ Studio mô phỏng màu phôi, vạch chia, khắc tên và các sticker.
                            </p>
                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => setPreviewImageModalUrl(resolvedImageUrl)}
                                className="text-[#39FF14] hover:underline font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3 h-3" /> Xem ảnh phóng to
                              </button>
                              <span className="text-slate-600">·</span>
                              <a
                                href={resolvedImageUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-slate-400 hover:text-white hover:underline text-[11px] inline-flex items-center gap-1"
                              >
                                <Download className="w-3 h-3" /> Tải ảnh gốc (HD)
                              </a>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-1">
                        <div>
                          <span className="text-slate-400 block font-mono">Mẫu Thước:</span>
                          <strong className="text-white text-sm font-sans">{c.rulerModel || 'Thước Kỹ Thuật'}</strong>
                        </div>

                        <div>
                          <span className="text-slate-400 block font-mono">Khắc Tên &amp; MSSV:</span>
                          <strong className="text-[#39FF14] text-sm font-mono">
                            {c.customName || 'Không khắc'} {c.customStudentId ? `(${c.customStudentId})` : ''}
                          </strong>
                        </div>

                        <div>
                          <span className="text-slate-400 block font-mono">Màu sắc &amp; Kiểu chữ:</span>
                          <span className="text-slate-200 font-semibold font-mono">
                            Màu: {c.color || 'Mặc định'} · Font: {c.fontStyle || 'Chuẩn'}
                          </span>
                        </div>

                        <div>
                          <span className="text-slate-400 block font-mono">Số lượng in:</span>
                          <strong className="text-white text-sm font-mono">{c.quantity || 1} cái</strong>
                        </div>
                      </div>

                      {c.requirements && (
                        <div className="pt-2 border-t border-white/10">
                          <RulerSpecsViewer requirements={c.requirements} />
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Địa chỉ & Thanh toán đơn custom */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl border border-white/10 bg-[#040508]/60 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 font-mono">
                      <MapPin className="h-4 w-4 text-[#ff9100] shrink-0" />
                      <span>Địa chỉ giao hàng</span>
                    </div>
                    <div className="text-xs space-y-1 text-slate-300 pl-6">
                      <p className="text-white font-medium">Người nhận: <span className="font-bold">{c.buyerName}</span></p>
                      <p className="text-slate-300">Địa chỉ: {c.shippingAddress || (userHistory ? 'Chưa có thông tin' : 'Nhận tại KTX / PrintHub Lab')}</p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#040508]/60 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 font-mono">
                      <CreditCard className="h-4 w-4 text-[#ff9100] shrink-0" />
                      <span>Phương thức thanh toán đã chọn</span>
                    </div>
                    <div className="text-xs space-y-2 text-slate-300 pl-6">
                      <p>
                        Hình thức:{' '}
                        <span className="font-semibold text-white">
                          {c.paymentMethod === 'PAYOS' ? 'PayOS (Quét mã VietQR)' : 'Thanh toán khi nhận hàng (COD)'}
                        </span>
                      </p>
                      <div className="flex items-center gap-2">
                        <span>Trạng thái:</span>
                        <Status value={c.paymentStatus || (['PAID', 'COMPLETED'].includes(c.status) ? 'PAID' : 'PENDING')} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/10">
                  {(() => {
                    const netPayable = customOrderPayable(c);
                    const rawSub = c.subtotalAmount ?? c.quotedPrice ?? 0;
                    const disc = c.discountAmount ?? 0;
                    const ship = c.shippingFee ?? 0;
                    const shipDisc = c.shippingDiscountAmount ?? 0;
                    return (
                      <div>
                        <span className="text-xs text-slate-400 block font-mono">
                          {c.status === 'REQUESTED' ? 'Giá chốt báo giá:' : 'Tổng tiền thanh toán:'}
                        </span>
                        <span className="text-xl sm:text-2xl font-black text-[#ff9100] font-mono">
                          {c.quotedPrice == null ? 'Chưa có báo giá' : money(netPayable)}
                        </span>
                        {c.quotedPrice != null && (disc > 0 || ship > 0) && (
                          <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                            Giá gốc: {money(rawSub)}
                            {disc > 0 ? ` · ${admin ? 'Giảm giá' : 'Giảm hội viên'}: -${money(disc)}` : ''}
                            {ship > 0 ? ` · Ship: ${shipDisc >= ship ? '0đ' : money(Math.max(0, ship - shipDisc))}` : ''}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center gap-2.5">
                    {admin && (
                      <Link
                        to={`/admin/orders/${c.id}`}
                        className="whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl bg-[#11141e] hover:bg-[#1a2030] border border-white/10 hover:border-[#ff9100]/50 text-slate-200 hover:text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#ff9100]" />
                        <span>Xem chi tiết đơn</span>
                      </Link>
                    )}
                    {admin && next && (
                      <button
                        className="whitespace-nowrap shrink-0 px-4 py-2 rounded-xl bg-[#ff9100] hover:bg-[#ff9e1a] text-[#040508] font-black text-xs shadow-md shadow-amber-950/50 transition cursor-pointer"
                        disabled={action.busy}
                        onClick={() => handleNextStatus(c.id, next, true, c.quotedPrice, c.paymentMethod)}
                      >
                        Chuyển sang <Status value={next} className="ml-1" />
                      </button>
                    )}
                    {admin && !next && c.status === 'ACCEPTED' && c.paymentMethod === 'PAYOS' && c.paymentStatus !== 'SUCCESS' && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-950/30 text-amber-300 text-xs font-semibold">
                        <Clock className="w-3.5 h-3.5 animate-pulse text-amber-400 shrink-0" />
                        <span>Chờ khách quét mã PayOS</span>
                      </div>
                    )}
                    {!admin && c.status === 'ACCEPTED' && c.paymentMethod === 'PAYOS' && c.paymentStatus !== 'SUCCESS' && (
                      <button
                        type="button"
                        disabled={action.busy}
                        onClick={() => void action.run(() => payOrder(c.id, 'CUSTOM_ORDER'))}
                        className="px-5 py-2 rounded-xl bg-[#39FF14] text-slate-950 font-black hover:brightness-110 active:scale-[0.98] transition flex items-center justify-center gap-2 text-xs uppercase tracking-tight shadow-lg shadow-[#39FF14]/25 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <CreditCard className="w-4 h-4" />
                        <span>Thanh toán ngay PayOS</span>
                      </button>
                    )}
                    {!admin && c.status === 'COMPLETED' && (
                      c.review ? (
                        (c.canEditReview ?? c.review.canEdit ?? true) ? (
                          <button
                            type="button"
                            onClick={() =>
                              setReviewTarget({
                                customOrder: {
                                  id: c.id,
                                  title: c.rulerModel || 'Đơn in 3D',
                                  color: c.color,
                                  engravingText: c.customName,
                                  review: c.review,
                                },
                              })
                            }
                            className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-theme-accent text-xs font-bold hover:bg-emerald-500/20 transition cursor-pointer font-mono"
                            title="Xem hoặc chỉnh sửa đánh giá"
                          >
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span>{c.review.rating}/5 · Sửa đánh giá</span>
                          </button>
                        ) : (
                          <span className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-theme-accent text-xs font-bold font-mono">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span>{c.review.rating}/5 · Đã đánh giá</span>
                          </span>
                        )
                      ) : (
                        (c.canReview ?? true) && (
                          <button
                            type="button"
                            onClick={() =>
                              setReviewTarget({
                                customOrder: {
                                  id: c.id,
                                  title: c.rulerModel || 'Đơn in 3D',
                                  color: c.color,
                                  engravingText: c.customName,
                                  review: null,
                                },
                              })
                            }
                            className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400 app-light:text-amber-700 hover:bg-amber-500/25 text-xs font-bold transition cursor-pointer"
                          >
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span>Gửi đánh giá 3D</span>
                          </button>
                        )
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
      </div>
      )}

      {/* Modal Đánh giá chất lượng in 3D */}
      {reviewTarget && (
        <ReviewModal
          key={
            reviewTarget.item
              ? `item-${reviewTarget.item.id ?? reviewTarget.item.productId}`
              : `custom-${reviewTarget.customOrder?.id ?? 'unknown'}`
          }
          open={!!reviewTarget}
          onClose={() => setReviewTarget(null)}
          orderId={reviewTarget.orderId}
          orderItem={reviewTarget.item}
          customOrder={reviewTarget.customOrder}
          onSuccess={handleReload}
        />
      )}

      {/* Impeccable P4: COD Completion ConfirmDialog */}
      <ConfirmDialog
        open={!!codConfirmTarget}
        onClose={() => setCodConfirmTarget(null)}
        onConfirm={async () => {
          if (!codConfirmTarget) return;
          const { orderId, nextStatus, isCustom } = codConfirmTarget;
          setCodConfirmTarget(null);
          await executeNextStatus(orderId, nextStatus, isCustom);
        }}
        title="Xác nhận thu tiền COD & Hoàn thành đơn"
        description={
          codConfirmTarget ? (
            <span>
              Xác nhận đã giao đơn hàng thành công và thu đủ{' '}
              <strong className="text-[#39FF14]">{money(codConfirmTarget.totalAmount || 0)}</strong> tiền mặt COD từ khách hàng?
            </span>
          ) : ''
        }
        confirmText="Xác nhận đã thu tiền"
        variant="primary"
        busy={action.busy}
      />
      {/* Modal Trình Xem 3D Trực Quan Cho Đơn In Custom */}
      {!detailKey && preview3DDesign && (
        <Modal
          open={!!preview3DDesign}
          onClose={() => setPreview3DDesign(null)}
          label={`Mô hình 3D: ${preview3DDesign.name || 'Thước Tùy Chỉnh'}`}
          className="!w-full !max-w-2xl"
        >
          <div className="p-4 sm:p-5 bg-[#0a0c12] text-slate-200 rounded-2xl border border-white/10 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#39FF14]" />
                <h3 className="font-bold text-white text-base font-sans">
                  Mô hình 3D đa chiều: <span className="text-[#39FF14]">{preview3DDesign.name || 'Thước Kỹ Thuật'}</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreview3DDesign(null)}
                aria-label="Đóng trình xem 3D"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <Modal3DViewer design={preview3DDesign.design} />

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setPreview3DDesign(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Xem Ảnh Render 3D Phóng To */}
      {previewImageModalUrl && (
        <Modal
          open={!!previewImageModalUrl}
          onClose={() => setPreviewImageModalUrl(null)}
          label="Ảnh kết xuất 3D chi tiết"
          className="!w-full !max-w-3xl"
        >
          <div className="p-4 sm:p-5 bg-[#0a0c12] text-slate-200 rounded-2xl border border-white/10 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-5 h-5 text-[#39FF14]" />
                <h3 className="font-bold text-white text-base">Ảnh render 3D chi tiết</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImageModalUrl(null)}
                aria-label="Đóng xem ảnh"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black/70 p-2 rounded-xl border border-white/10 flex items-center justify-center">
              <img
                src={previewImageModalUrl}
                alt="3D render HD"
                className="max-h-[65vh] w-auto object-contain rounded-lg shadow-2xl"
              />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <a
                href={previewImageModalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#39FF14] text-slate-950 font-bold text-xs hover:brightness-110"
              >
                <Download className="w-3.5 h-3.5" /> Tải ảnh gốc
              </a>
              <button
                type="button"
                onClick={() => setPreviewImageModalUrl(null)}
                className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
