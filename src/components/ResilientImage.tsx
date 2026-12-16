import { useEffect, useState } from 'react';
import { FileCode2, Film, Package, Smartphone, Wrench } from 'lucide-react';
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
  format?: ProductFormat;
  fallbackTitle?: string;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  format = 'HTML',
  fallbackTitle,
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
        : format === 'TOOL'
        ? Wrench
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

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
      loading="lazy"
    />
  );
}
