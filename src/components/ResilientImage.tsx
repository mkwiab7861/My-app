import { useEffect, useState } from 'react';
import { FileCode2, FileText, Film, Package, Smartphone } from 'lucide-react';
import { ProductFormat } from '../types/store';

export function normalizeImageUrl(raw?: string): string {
  const url = (raw || '').trim();
  if (!url) return '';

  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  }

  const queryIdMatch = url.match(
    /drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i
  );
  if (queryIdMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${queryIdMatch[1]}`;
  }

  return url;
}

interface ResilientImageProps {
  src?: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  format?: ProductFormat;
  fallbackTitle?: string;
  fillBackdrop?: boolean;
  eager?: boolean;
  onImageLoad?: (width: number, height: number) => void;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  imgClassName = '',
  format = 'HTML',
  fallbackTitle,
  fillBackdrop = false,
  eager = false,
  onImageLoad,
}: ResilientImageProps) {
  const resolvedSrc = normalizeImageUrl(src);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || hasError) {
    const FormatIcon =
      format === 'APK'
        ? Smartphone
        : format === 'VIDEO'
        ? Film
        : format === 'TOOL' || format === 'PDF'
        ? FileText
        : format === 'HTML'
        ? FileCode2
        : Package;

    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-violet-50/60 to-slate-200/70 text-slate-500 p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="w-11 h-11 rounded-xl bg-white/90 border border-slate-200 flex items-center justify-center mb-2 text-violet-700 shadow-xs">
          <FormatIcon className="w-5 h-5" />
        </div>
        {fallbackTitle && (
          <span className="text-xs font-medium text-slate-600 line-clamp-1 max-w-[180px]">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  if (fillBackdrop) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-slate-950/90 ${className}`}>
        <img
          src={resolvedSrc}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-md brightness-[0.65] saturate-110 pointer-events-none select-none transform-gpu"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
        />
        <img
          src={resolvedSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            const el = e.currentTarget;
            if (el.naturalWidth && el.naturalHeight) {
              onImageLoad?.(el.naturalWidth, el.naturalHeight);
            }
          }}
          onError={() => setHasError(true)}
          className={`relative z-10 w-full h-full object-contain ${imgClassName}`}
          loading={eager ? 'eager' : 'lazy'}
          fetchPriority={eager ? 'high' : undefined}
          decoding="async"
        />
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        const el = e.currentTarget;
        if (el.naturalWidth && el.naturalHeight) {
          onImageLoad?.(el.naturalWidth, el.naturalHeight);
        }
      }}
      onError={() => setHasError(true)}
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
    />
  );
}
