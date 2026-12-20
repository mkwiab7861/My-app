import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Loader2,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { compressPaymentScreenshot } from '../utils/qrDecoder';

interface PaymentScreenshotUploaderProps {
  value: string;
  onChange: (dataUrl: string) => void;
  label?: string;
  helperText?: string;
  required?: boolean;
}

function estimateKb(dataUrl: string): number {
  const base64Len = dataUrl.includes(',') ? dataUrl.split(',')[1].length : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
}

export function PaymentScreenshotUploader({
  value,
  onChange,
  label = 'Payment Screenshot (Recommended)',
  helperText = 'Upload your NayaPay, PhonePe, or USDT payment receipt screenshot so admin can verify & approve faster.',
  required = false,
}: PaymentScreenshotUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setProcessing(true);
    try {
      const compressed = await compressPaymentScreenshot(file, 135000);
      onChange(compressed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read screenshot. Please try another image.'
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">
          {label}
          {required && <span className="text-red-600 ml-0.5">*</span>}
        </label>
        {value && (
          <span className="text-[11px] font-mono text-emerald-700 font-semibold">
            Attached · {estimateKb(value)} KB
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {!value ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={processing}
          className="w-full min-h-[88px] px-4 py-3 rounded-xl border-2 border-dashed border-violet-200 hover:border-violet-400 bg-violet-50/40 hover:bg-violet-50/80 transition-colors flex flex-col items-center justify-center gap-1.5 text-center disabled:opacity-60"
        >
          {processing ? (
            <>
              <Loader2 className="w-5 h-5 text-violet-700 animate-spin" />
              <span className="text-xs font-semibold text-violet-800">
                Optimizing screenshot...
              </span>
            </>
          ) : (
            <>
              <div className="w-9 h-9 rounded-xl bg-white border border-violet-200 text-violet-700 flex items-center justify-center shadow-xs">
                <Upload className="w-4 h-4" />
              </div>
              <span className="text-xs sm:text-sm font-semibold text-violet-900">
                Tap to Upload Payment Screenshot
              </span>
              <span className="text-[11px] text-slate-500 max-w-sm">
                {helperText}
              </span>
            </>
          )}
        </button>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex items-center gap-3">
          <div className="w-16 h-16 rounded-lg overflow-hidden border border-emerald-200 bg-white shrink-0">
            <img
              src={value}
              alt="Uploaded payment screenshot preview"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="truncate">Payment screenshot ready</span>
            </p>
            <p className="text-[11px] text-emerald-800/80">
              Admin will inspect this screenshot directly to approve your payment.
            </p>
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={processing}
                className="min-h-[30px] px-2.5 rounded-lg bg-white border border-emerald-200 hover:border-emerald-300 text-[11px] font-semibold text-slate-700"
              >
                {processing ? 'Updating...' : 'Change'}
              </button>
              <button
                type="button"
                onClick={() => onChange('')}
                className="min-h-[30px] px-2.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-[11px] font-semibold text-red-600 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs font-medium text-red-600">{error}</p>
      )}
    </div>
  );
}

export interface ScreenshotLightboxTarget {
  title: string;
  imageUrl: string;
  subtitle?: string;
  amountLabel?: string;
  referenceLabel?: string;
  statusLabel?: string;
  approveLabel?: string;
  onApprove?: () => void | Promise<void>;
}

interface PaymentScreenshotLightboxProps {
  target: ScreenshotLightboxTarget | null;
  onClose: () => void;
}

export function PaymentScreenshotLightbox({
  target,
  onClose,
}: PaymentScreenshotLightboxProps) {
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target) return null;

  const isSafeDataImage = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(
    target.imageUrl
  );

  const handleApproveClick = async () => {
    if (!target.onApprove) return;
    setApproving(true);
    try {
      await target.onApprove();
      onClose();
    } finally {
      setApproving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Payment screenshot viewer"
    >
      <div
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-2xl max-h-[92vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 truncate">
              {target.title}
            </h3>
            {target.subtitle && (
              <p className="text-xs text-slate-600 truncate mt-0.5">
                {target.subtitle}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] font-mono">
              {target.amountLabel && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                  {target.amountLabel}
                </span>
              )}
              {target.referenceLabel && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-800 font-semibold break-all">
                  {target.referenceLabel}
                </span>
              )}
              {target.statusLabel && (
                <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                  {target.statusLabel}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close screenshot viewer"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Image Body */}
        <div className="flex-1 overflow-auto bg-slate-950 flex items-center justify-center p-3 sm:p-4 min-h-[240px]">
          {isSafeDataImage ? (
            <img
              src={target.imageUrl}
              alt={target.title}
              className="max-w-full max-h-[65vh] w-auto h-auto rounded-xl shadow-lg object-contain bg-white"
            />
          ) : (
            <p className="text-xs text-slate-300">Invalid screenshot image.</p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isSafeDataImage && (
              <a
                href={target.imageUrl}
                download={`payment-proof-${target.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.webp`}
                className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold"
            >
              Close
            </button>
          </div>

          {target.onApprove && (
            <button
              type="button"
              disabled={approving}
              onClick={handleApproveClick}
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {approving
                  ? 'Approving...'
                  : target.approveLabel || 'Verify & Approve'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface PaymentScreenshotThumbButtonProps {
  imageUrl: string;
  onClick: () => void;
  label?: string;
}

export function PaymentScreenshotThumbButton({
  imageUrl,
  onClick,
  label = 'View Screenshot',
}: PaymentScreenshotThumbButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-xl border border-violet-200 bg-violet-50/70 hover:bg-violet-100/80 transition-colors text-left"
    >
      <div className="w-9 h-9 rounded-lg overflow-hidden border border-violet-200 bg-white shrink-0">
        <img
          src={imageUrl}
          alt="Payment screenshot thumbnail"
          className="w-full h-full object-cover"
        />
      </div>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-900">
        <ZoomIn className="w-3.5 h-3.5 text-violet-700 shrink-0" />
        <span>{label}</span>
      </div>
    </button>
  );
}
