import { useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import Modal from '../../components/Modal';
import { field, ghostBtn, Notice } from '../../components/DataUI';

const REQUOTE_PRESETS = [
  'Giá báo cao hơn ngân sách dự kiến, mong xưởng xem xét tối ưu chi phí',
  'Muốn giảm độ đặc ruột in (infill) hoặc đổi vật liệu phổ thông hơn để giảm giá',
  'Đặt số lượng nhiều, mong xưởng hỗ trợ mức giá tốt hơn',
  'Muốn trao đổi lại thông số kích thước / phương án gia công trước khi chốt',
];

export interface RequestRequoteModalProps {
  open: boolean;
  orderId?: string | null;
  orderLabel?: string | null;
  submitting?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (note: string) => Promise<void> | void;
}

export default function RequestRequoteModal({
  open,
  orderId,
  orderLabel,
  submitting = false,
  error = '',
  onClose,
  onConfirm,
}: RequestRequoteModalProps) {
  const modalKey = `${open ? 'open' : 'closed'}:${orderId || ''}`;
  const [noteDraft, setNoteDraft] = useState<{ key: string; value: string }>({ key: '', value: '' });
  const [errorDraft, setErrorDraft] = useState<{ key: string; value: string }>({ key: '', value: '' });

  const note = noteDraft.key === modalKey ? noteDraft.value : '';
  const localError = errorDraft.key === modalKey ? errorDraft.value : '';

  const setNote = (value: string) => setNoteDraft({ key: modalKey, value });
  const setLocalError = (value: string) => setErrorDraft({ key: modalKey, value });

  const trimmed = note.trim();
  const isValid = trimmed.length >= 5;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) {
      setLocalError('Vui lòng nhập mong muốn hoặc lý do yêu cầu báo giá lại (tối thiểu 5 ký tự).');
      return;
    }
    setLocalError('');
    await onConfirm(trimmed);
  };

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      label="Yêu cầu xưởng báo giá lại"
      className="max-w-lg w-full"
    >
      <div className="w-full rounded-2xl border border-border bg-[#0d111a] app-light:bg-white p-5 sm:p-6 text-theme-ink shadow-2xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400 app-light:border-amber-300 app-light:bg-amber-50 app-light:text-amber-700">
                <RefreshCw className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-theme-ink">Yêu cầu xưởng báo giá lại</h3>
                <p className="text-xs text-theme-muted">
                  {orderId ? `Đơn #${orderId.slice(0, 8)}` : ''}
                  {orderLabel ? ` · ${orderLabel}` : ''}
                </p>
              </div>
            </div>
            {!submitting && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng hộp thoại"
                className="rounded-lg p-1.5 text-theme-muted transition hover:bg-surface-inset hover:text-theme-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 app-light:bg-amber-50 app-light:border-amber-200 px-3.5 py-2.5 text-xs text-amber-200 app-light:text-amber-800 leading-relaxed">
            Đơn hàng và mẫu thiết kế của bạn <strong>không bị hủy</strong> — yêu cầu sẽ chuyển về trạng thái chờ xưởng xem xét và gửi lại mức giá mới.
          </div>

          <Notice error={localError || error} />

          <div className="space-y-2">
            <p className="text-xs font-semibold text-theme-copy">Chọn nhanh đề xuất gửi xưởng</p>
            <div className="flex flex-wrap gap-1.5">
              {REQUOTE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setNote(preset);
                    setLocalError('');
                  }}
                  className="rounded-lg border border-border bg-surface-inset px-2.5 py-1.5 text-left text-xs text-theme-copy transition-colors hover:border-amber-400 hover:text-theme-ink cursor-pointer disabled:opacity-40"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="requote-note-input" className="block text-xs font-semibold text-theme-copy">
              Nội dung mong muốn điều chỉnh giá / thông số <span className="text-amber-500">*</span>
            </label>
            <textarea
              id="requote-note-input"
              rows={3}
              maxLength={1000}
              disabled={submitting}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                if (localError && e.target.value.trim().length >= 5) {
                  setLocalError('');
                }
              }}
              placeholder="Ví dụ: Ngân sách mình khoảng 150k, xưởng có thể giảm infill xuống 15% hoặc đổi sang nhựa PLA thường giúp mình nhé..."
              className={`${field} resize-y min-h-[84px]`}
            />
            <div className="flex items-center justify-between text-[11px] text-theme-muted font-mono">
              <span>Tối thiểu 5 ký tự · Gửi thông báo trực tiếp tới kỹ thuật viên</span>
              <span>{note.length}/1000</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-border">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className={`${ghostBtn} text-xs cursor-pointer disabled:opacity-40`}
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting || !isValid}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 transition hover:brightness-110 cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${submitting ? 'animate-spin' : ''}`} />
              <span>{submitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu báo giá lại'}</span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
