export interface LoadedFileImage {
  image: HTMLImageElement;
  objectUrl: string;
  fileName: string;
}

export function loadImageFromUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Falha ao carregar imagem: ${src}`));
    img.src = src;
  });
}

export function loadImageFromFile(file: File): Promise<LoadedFileImage> {
  return new Promise((resolve, reject) => {
    if (!file || (file.type && !file.type.startsWith('image/'))) {
      reject(new Error('O arquivo selecionado não é uma imagem válida.'));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ image: img, objectUrl, fileName: file.name });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível decodificar a imagem.'));
    };
    img.src = objectUrl;
  });
}

const persistSrcCache = new WeakMap<HTMLImageElement, Map<number, string>>();

/**
 * Converts a runtime HTMLImageElement into a compact persistable reference:
 * keeps local `/assets/...` URLs intact and exports custom uploads as max-960px DataURLs.
 */
export function imageToPersistableSrc(
  img: HTMLImageElement | null | undefined,
  explicitUrl?: string,
  maxSide = 960
): string | null {
  if (explicitUrl && explicitUrl.startsWith('/assets/')) return explicitUrl;
  if (!img) return explicitUrl && !explicitUrl.startsWith('blob:') ? explicitUrl : null;

  const src = img.getAttribute('src') || img.src || '';
  if (src.startsWith('/assets/') || src.startsWith('assets/')) return src.startsWith('/') ? src : `/${src}`;
  try {
    const parsed = new URL(src, window.location.origin);
    if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/assets/')) {
      return parsed.pathname;
    }
  } catch {
    /* ignore */
  }

  const cached = persistSrcCache.get(img)?.get(maxSide);
  if (cached) return cached;

  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return src.startsWith('data:image/') ? src : null;

  const scale = Math.min(1, maxSide / Math.max(iw, ih));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(iw * scale));
  c.height = Math.max(1, Math.round(ih * scale));
  const ctx = c.getContext('2d');
  if (!ctx) return src.startsWith('data:image/') ? src : null;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  try {
    const dataUrl = c.toDataURL('image/png');
    let bySize = persistSrcCache.get(img);
    if (!bySize) {
      bySize = new Map();
      persistSrcCache.set(img, bySize);
    }
    bySize.set(maxSide, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

export function slugifyCardTitle(text: string): string {
  const slug = String(text || 'carta')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'carta';
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
