export type DemoVideoResolved =
  | {
      kind: 'iframe';
      provider: 'YouTube' | 'Google Drive' | 'Vimeo' | 'Streamable';
      src: string;
      openUrl: string;
    }
  | {
      kind: 'video';
      provider: 'Direct Video';
      src: string;
      openUrl: string;
    }
  | {
      kind: 'external';
      provider: 'Telegram' | 'Video Link';
      src: string;
      openUrl: string;
    };

/**
 * Safely normalizes a demo video URL to strict HTTPS (max 500 chars to match Firestore rules).
 * Returns empty string if blank or invalid/unsafe.
 */
export function normalizeDemoVideoUrl(raw?: string): string {
  let trimmed = (raw || '').trim();
  if (!trimmed) return '';

  // Reject unsafe schemes immediately
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return '';

  // Upgrade plain http:// to https:// so Firestore https rule accepts it
  if (/^http:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed.slice(7)}`;
  } else if (!/^https:\/\//i.test(trimmed)) {
    // Allow pasting bare domain links like youtu.be/abc or t.me/channel/123
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)) {
      trimmed = `https://${trimmed}`;
    } else {
      return '';
    }
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname.includes('.')) {
      return '';
    }
    const result = parsed.toString();
    return result.length <= 500 ? result : '';
  } catch {
    return '';
  }
}

/**
 * Resolves a demo video URL into a safe embeddable player (YouTube, Google Drive, Vimeo, Streamable),
 * a native HTML5 <video> element (MP4/WebM/MOV/M4V/OGG), or a clean external link card (Telegram, etc.).
 */
export function resolveDemoVideo(raw?: string): DemoVideoResolved | null {
  const safeUrl = normalizeDemoVideoUrl(raw);
  if (!safeUrl) return null;

  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    // YouTube (youtu.be, watch, shorts, embed, live)
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return {
          kind: 'iframe',
          provider: 'YouTube',
          src: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
          openUrl: safeUrl,
        };
      }
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) {
        return {
          kind: 'iframe',
          provider: 'YouTube',
          src: `https://www.youtube-nocookie.com/embed/${vParam}?rel=0`,
          openUrl: safeUrl,
        };
      }
      const match = parsed.pathname.match(
        /^\/(shorts|embed|live)\/([a-zA-Z0-9_-]{6,20})/
      );
      if (match?.[2]) {
        return {
          kind: 'iframe',
          provider: 'YouTube',
          src: `https://www.youtube-nocookie.com/embed/${match[2]}?rel=0`,
          openUrl: safeUrl,
        };
      }
    }

    // Google Drive video preview
    if (host === 'drive.google.com') {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
      const idParam = parsed.searchParams.get('id');
      const driveId = fileMatch?.[1] || (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam) ? idParam : '');
      if (driveId) {
        return {
          kind: 'iframe',
          provider: 'Google Drive',
          src: `https://drive.google.com/file/d/${driveId}/preview`,
          openUrl: safeUrl,
        };
      }
    }

    // Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const vimeoMatch = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
      if (vimeoMatch?.[1]) {
        return {
          kind: 'iframe',
          provider: 'Vimeo',
          src: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
          openUrl: safeUrl,
        };
      }
    }

    // Streamable
    if (host === 'streamable.com') {
      const streamMatch = parsed.pathname.match(/^\/(?:e\/)?([a-zA-Z0-9]{4,16})/);
      if (streamMatch?.[1]) {
        return {
          kind: 'iframe',
          provider: 'Streamable',
          src: `https://streamable.com/e/${streamMatch[1]}`,
          openUrl: safeUrl,
        };
      }
    }

    // Direct HTML5 video files
    if (/\.(mp4|webm|m4v|mov|ogg)(\?|$)/i.test(parsed.pathname + parsed.search)) {
      return {
        kind: 'video',
        provider: 'Direct Video',
        src: safeUrl,
        openUrl: safeUrl,
      };
    }

    // Telegram video link
    if (host === 't.me' || host === 'telegram.me') {
      return {
        kind: 'external',
        provider: 'Telegram',
        src: safeUrl,
        openUrl: safeUrl,
      };
    }

    // Fallback for any other valid HTTPS video link so nothing is silently hidden
    return {
      kind: 'external',
      provider: 'Video Link',
      src: safeUrl,
      openUrl: safeUrl,
    };
  } catch {
    return null;
  }
}
