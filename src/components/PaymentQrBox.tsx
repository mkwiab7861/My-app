import { useEffect, useRef, useState } from 'react';
import { Check, Download, QrCode, RefreshCw } from 'lucide-react';
import QRCode from 'qrcode';
import { normalizeImageUrl } from './ResilientImage';

interface PaymentQrBoxProps {
  customQrUrl?: string;
  qrValue: string;
  label: string;
  subtitle?: string;
  compact?: boolean;
  cropCenterSquare?: boolean;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64 = ''] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch?.[1] || 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

export function PaymentQrBox({
  customQrUrl,
  qrValue,
  label,
  subtitle,
  compact = false,
  cropCenterSquare = false,
}: PaymentQrBoxProps) {
  const [generatedUrl, setGeneratedUrl] = useState<string>('');
  const [customFailed, setCustomFailed] = useState(false);
  const [retrySeed, setRetrySeed] = useState(0);
  const [savedNotice, setSavedNotice] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const trimmedCustom = (customQrUrl || '').trim();
  const isDataImage = trimmedCustom.startsWith('data:image/');
  const isDecodedPayload = trimmedCustom.startsWith('qr:');
  const decodedPayload = isDecodedPayload ? trimmedCustom.slice(3).trim() : '';
  const externalImageUrl =
    !isDataImage && !isDecodedPayload && trimmedCustom
      ? normalizeImageUrl(trimmedCustom)
      : '';

  const hasManualQr = Boolean(trimmedCustom);
  const useExternalImage = Boolean(externalImageUrl) && !customFailed;

  useEffect(() => {
    setCustomFailed(false);
  }, [externalImageUrl, trimmedCustom]);

  useEffect(() => {
    if (isDataImage || externalImageUrl) {
      setGeneratedUrl('');
      return;
    }

    let active = true;
    const text =
      (isDecodedPayload && decodedPayload) ||
      (qrValue || '').trim() ||
      'Expert Store Payment';

    QRCode.toDataURL(text, {
      width: 380,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setGeneratedUrl(url);
      })
      .catch(() => {
        if (active) setGeneratedUrl('');
      });

    return () => {
      active = false;
    };
  }, [qrValue, isDataImage, isDecodedPayload, decodedPayload, externalImageUrl]);

  const activeSrc = isDataImage
    ? trimmedCustom
    : useExternalImage
    ? externalImageUrl
    : hasManualQr && customFailed
    ? ''
    : generatedUrl;

  const shouldCropSquare = Boolean(
    cropCenterSquare || activeSrc.includes('Screenshot_20261217-181211_432c5b83')
  );

  const handleSaveQr = async () => {
    if (!activeSrc) return;
    const safeSlug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    if (shouldCropSquare) {
      try {
        const img = imgRef.current;
        if (img && img.complete && img.naturalWidth > 0) {
          const isTallScreenshot = img.naturalHeight > img.naturalWidth * 1.15;
          const size = isTallScreenshot
            ? img.naturalWidth
            : Math.min(img.naturalWidth, img.naturalHeight);
          const sx = Math.max(0, Math.round((img.naturalWidth - size) / 2));
          const sy = Math.max(0, Math.round((img.naturalHeight - size) / 2));
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, sx, sy, size, size, 0, 0, size, size);
            const blob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, 'image/png')
            );
            if (blob) {
              triggerBlobDownload(blob, `${safeSlug}-payment-qr.png`);
              setSavedNotice(true);
              setTimeout(() => setSavedNotice(false), 2000);
              return;
            }
          }
        }
      } catch {
        // Continue to standard download path
      }
    }

    try {
      if (activeSrc.startsWith('data:')) {
        const blob = dataUrlToBlob(activeSrc);
        const ext = blob.type.includes('webp')
          ? 'webp'
          : blob.type.includes('jpeg')
          ? 'jpg'
          : 'png';
        triggerBlobDownload(blob, `${safeSlug}-payment-qr.${ext}`);
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2000);
        return;
      }

      const res = await fetch(activeSrc, { mode: 'cors' });
      if (res.ok) {
        const blob = await res.blob();
        const ext = blob.type.includes('webp')
          ? 'webp'
          : blob.type.includes('jpeg')
          ? 'jpg'
          : 'png';
        triggerBlobDownload(blob, `${safeSlug}-payment-qr.${ext}`);
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2000);
        return;
      }
    } catch {
      // Try canvas snapshot fallback below
    }

    try {
      const img = imgRef.current;
      if (img && img.complete && img.naturalWidth > 0) {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/png')
          );
          if (blob) {
            triggerBlobDownload(blob, `${safeSlug}-payment-qr.png`);
            setSavedNotice(true);
            setTimeout(() => setSavedNotice(false), 2000);
            return;
          }
        }
      }
    } catch {
      // Cross-origin tainted canvas; fall back to direct download/open link
    }

    const a = document.createElement('a');
    a.href = activeSrc;
    a.download = `${safeSlug}-payment-qr.png`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div
      className={`rounded-xl bg-white border border-slate-200 flex flex-col items-center text-center ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-2">
        <QrCode className="w-3.5 h-3.5 text-violet-700" />
        <span>Scan {label} QR</span>
      </div>

      <div
        className={`rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center ${
          shouldCropSquare ? 'p-0' : 'p-2'
        } ${compact ? 'w-32 h-32' : 'w-44 h-44 sm:w-48 sm:h-48'}`}
      >
        {activeSrc ? (
          <img
            key={`${activeSrc.slice(0, 64)}-${retrySeed}`}
            ref={imgRef}
            src={activeSrc}
            alt={`${label} payment QR code`}
            referrerPolicy="no-referrer"
            onError={() => {
              if (externalImageUrl) {
                setCustomFailed(true);
              }
            }}
            className={
              shouldCropSquare
                ? 'w-full h-full object-cover object-center'
                : 'w-full h-full object-contain'
            }
          />
        ) : hasManualQr && customFailed ? (
          <div className="flex flex-col items-center justify-center gap-2 p-2">
            <span className="text-[11px] font-medium text-red-600 leading-tight">
              Manual QR image failed to load
            </span>
            <button
              type="button"
              onClick={() => {
                setCustomFailed(false);
                setRetrySeed((n) => n + 1);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <div className="text-xs text-slate-400">Loading QR...</div>
        )}
      </div>

      {subtitle && (
        <p className="mt-2 text-[11px] font-medium text-slate-500 max-w-[200px] truncate">
          {subtitle}
        </p>
      )}

      {!compact && activeSrc && (
        <button
          type="button"
          onClick={handleSaveQr}
          className={`mt-2.5 min-h-[40px] w-full px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
            savedNotice
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-violet-50 hover:bg-violet-100 border-violet-200 text-violet-800'
          }`}
        >
          {savedNotice ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>QR Code Saved</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>Save QR Code</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
