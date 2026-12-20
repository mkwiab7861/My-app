import jsQR from 'jsqr';

function tryDecodeCanvas(
  canvas: HTMLCanvasElement,
  highContrast = false
): string | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);

  if (highContrast) {
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const v = lum > 135 ? 255 : 0;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
  }

  const result = jsQR(imageData.data, width, height, {
    inversionAttempts: 'attemptBoth',
  });
  return result?.data?.trim() || null;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not load selected image file.'));
    };
    img.src = objectUrl;
  });
}

export async function decodeQrFromImageFile(file: File): Promise<string> {
  const img = await loadImageFromFile(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) {
    throw new Error('Selected image is empty or invalid.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas is not supported in this browser.');
  }

  const attempts: Array<{
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    targetMax: number;
  }> = [
    { sx: 0, sy: 0, sw: w, sh: h, targetMax: 1000 },
    { sx: 0, sy: 0, sw: w, sh: h, targetMax: 600 },
    {
      sx: Math.floor(w * 0.1),
      sy: Math.floor(h * 0.15),
      sw: Math.floor(w * 0.8),
      sh: Math.floor(h * 0.7),
      targetMax: 800,
    },
    {
      sx: Math.floor(w * 0.15),
      sy: Math.floor(h * 0.2),
      sw: Math.floor(w * 0.7),
      sh: Math.floor(h * 0.6),
      targetMax: 600,
    },
  ];

  for (const attempt of attempts) {
    const scale = Math.min(
      1,
      attempt.targetMax / Math.max(attempt.sw, attempt.sh)
    );
    canvas.width = Math.max(1, Math.round(attempt.sw * scale));
    canvas.height = Math.max(1, Math.round(attempt.sh * scale));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      img,
      attempt.sx,
      attempt.sy,
      attempt.sw,
      attempt.sh,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const normal = tryDecodeCanvas(canvas, false);
    if (normal) return normal;

    const contrast = tryDecodeCanvas(canvas, true);
    if (contrast) return contrast;
  }

  throw new Error(
    'QR code not detected clearly. Please crop closer to the QR square or paste an image URL.'
  );
}

export async function encodeQrImageForStorage(
  file: File,
  maxChars = 115000
): Promise<string> {
  const img = await loadImageFromFile(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) {
    throw new Error('Selected image is empty or invalid.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas is not supported in this browser.');
  }

  const maxSides = [560, 440, 340];
  const attempts: Array<{ mime: string; quality: number }> = [
    { mime: 'image/webp', quality: 0.92 },
    { mime: 'image/webp', quality: 0.8 },
    { mime: 'image/webp', quality: 0.68 },
    { mime: 'image/jpeg', quality: 0.88 },
    { mime: 'image/jpeg', quality: 0.75 },
    { mime: 'image/jpeg', quality: 0.62 },
  ];

  for (const maxSide of maxSides) {
    const scale = Math.min(1, maxSide / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const { mime, quality } of attempts) {
      const dataUrl = canvas.toDataURL(mime, quality);
      if (dataUrl.startsWith(`data:${mime}`) && dataUrl.length <= maxChars) {
        return dataUrl;
      }
    }
  }

  // Fallback to decoding raw QR string if image could not be compressed under limit
  const decoded = await decodeQrFromImageFile(file);
  return `qr:${decoded}`;
}

export async function compressProductImageForStorage(
  file: File,
  maxChars = 75000
): Promise<string> {
  const img = await loadImageFromFile(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) {
    throw new Error('Selected image is empty or invalid.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas is not supported in this browser.');
  }

  const maxSides = [720, 560, 440, 340];
  const attempts: Array<{ mime: string; quality: number }> = [
    { mime: 'image/webp', quality: 0.86 },
    { mime: 'image/webp', quality: 0.74 },
    { mime: 'image/webp', quality: 0.6 },
    { mime: 'image/jpeg', quality: 0.84 },
    { mime: 'image/jpeg', quality: 0.7 },
    { mime: 'image/jpeg', quality: 0.56 },
  ];

  for (const maxSide of maxSides) {
    const scale = Math.min(1, maxSide / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const { mime, quality } of attempts) {
      const dataUrl = canvas.toDataURL(mime, quality);
      if (dataUrl.startsWith(`data:${mime}`) && dataUrl.length <= maxChars) {
        return dataUrl;
      }
    }
  }

  throw new Error(
    'Image file is too large to compress. Please choose a smaller image or paste an image URL.'
  );
}

export async function compressPaymentScreenshot(
  file: File,
  maxChars = 135000
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image file (JPG, PNG, or WebP).');
  }
  const img = await loadImageFromFile(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) {
    throw new Error('Selected screenshot is empty or invalid.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas is not supported in this browser.');
  }

  const maxSides = [1080, 900, 760, 640, 520, 420];
  const attempts: Array<{ mime: string; quality: number }> = [
    { mime: 'image/webp', quality: 0.8 },
    { mime: 'image/webp', quality: 0.66 },
    { mime: 'image/webp', quality: 0.52 },
    { mime: 'image/jpeg', quality: 0.78 },
    { mime: 'image/jpeg', quality: 0.62 },
    { mime: 'image/jpeg', quality: 0.48 },
  ];

  for (const maxSide of maxSides) {
    const scale = Math.min(1, maxSide / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const { mime, quality } of attempts) {
      const dataUrl = canvas.toDataURL(mime, quality);
      if (
        /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(dataUrl) &&
        dataUrl.length <= maxChars
      ) {
        return dataUrl;
      }
    }
  }

  throw new Error(
    'Screenshot is too large to compress. Please crop or choose a smaller screenshot.'
  );
}
