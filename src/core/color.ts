import { DEFAULT_CRYSTAL_COLOR, type CardLayer } from '../types/card';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export function hexToRgb(hex: string): RgbColor {
  let clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  const n = Number.parseInt(clean, 16);
  if (Number.isNaN(n)) return { r: 38, g: 176, b: 165 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }

  return { h, s, l };
}

function hueToRgbChannel(p: number, q: number, t: number): number {
  let wrapped = t;
  if (wrapped < 0) wrapped += 1;
  if (wrapped > 1) wrapped -= 1;
  if (wrapped < 1 / 6) return p + (q - p) * 6 * wrapped;
  if (wrapped < 1 / 2) return q;
  if (wrapped < 2 / 3) return p + (q - p) * (2 / 3 - wrapped) * 6;
  return p;
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const gray = Math.round(l * 255);
    return { r: gray, g: gray, b: gray };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hueToRgbChannel(p, q, hn + 1 / 3) * 255),
    g: Math.round(hueToRgbChannel(p, q, hn) * 255),
    b: Math.round(hueToRgbChannel(p, q, hn - 1 / 3) * 255),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  const toHex = (v: number) => v.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToHsl(hex: string): HslColor {
  const c = hexToRgb(hex);
  return rgbToHsl(c.r, c.g, c.b);
}

const DEFAULT_CRYSTAL_HSL = hexToHsl(DEFAULT_CRYSTAL_COLOR);

export function isOriginalCrystalColor(hex: string | undefined | null): boolean {
  if (!hex) return true;
  const a = hexToHsl(hex);
  const b = DEFAULT_CRYSTAL_HSL;
  let dh = Math.abs(a.h - b.h);
  if (dh > 180) dh = 360 - dh;
  return dh <= 3 && Math.abs(a.s - b.s) <= 0.06 && Math.abs(a.l - b.l) <= 0.06;
}

export function isGoldPixel(r: number, g: number, b: number): boolean {
  return r > 100 && r > b + 45 && g > b + 15;
}

export function isBorderPurplePixel(r: number, g: number, b: number, hsl: HslColor): boolean {
  if (hsl.s < 0.12) return false;
  if (hsl.h < 235 || hsl.h > 355) return false;
  if (r > b + 25 && hsl.h >= 15 && hsl.h <= 75) return false;
  return g <= b - 4 && g <= r + 4;
}

interface BorderTintCacheEntry {
  img: HTMLImageElement;
  hue: number;
  canvas: HTMLCanvasElement;
}

const borderTintCache: BorderTintCacheEntry[] = [];

export function recolorBorderCanvas(
  img: HTMLImageElement,
  hueDeg: number
): HTMLCanvasElement | HTMLImageElement {
  const cached = borderTintCache.find((entry) => entry.img === img && entry.hue === hueDeg);
  if (cached) return cached.canvas;

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) return img;

  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return img;

  ctx.drawImage(img, 0, 0, width, height);
  try {
    const idata = ctx.getImageData(0, 0, width, height);
    const px = idata.data;
    for (let p = 0; p < px.length; p += 4) {
      if (px[p + 3] < 12) continue;
      const hsl = rgbToHsl(px[p], px[p + 1], px[p + 2]);
      if (!isBorderPurplePixel(px[p], px[p + 1], px[p + 2], hsl)) continue;
      const rgb = hslToRgb(hueDeg, hsl.s, hsl.l);
      px[p] = rgb.r;
      px[p + 1] = rgb.g;
      px[p + 2] = rgb.b;
    }
    ctx.putImageData(idata, 0, 0);
  } catch {
    return img;
  }

  borderTintCache.push({ img, hue: hueDeg, canvas: c });
  if (borderTintCache.length > 6) borderTintCache.shift();
  return c;
}

export function resolveBorderSource(
  img: HTMLImageElement,
  hue: number | null | undefined
): HTMLImageElement | HTMLCanvasElement {
  if (hue == null || Number.isNaN(Number(hue))) return img;
  return recolorBorderCanvas(img, Number(hue));
}

export function processLayerCanvas(layer: CardLayer | null | undefined): HTMLCanvasElement | null {
  const img = layer?.image;
  if (!layer || !img) {
    if (layer) {
      layer._proc = null;
      layer._procKey = '';
    }
    return null;
  }

  const threshold = Math.max(150, Math.min(242, Number(layer.whiteThreshold) || 196));
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return null;

  const key = `${img.src || ''}|${layer.removeWhite ? threshold : '-'}|${iw}x${ih}`;
  if (layer._proc && layer._procKey === key) return layer._proc;

  const sc = Math.min(1, 1100 / Math.max(iw, ih));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(iw * sc));
  c.height = Math.max(1, Math.round(ih * sc));
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, c.width, c.height);

  if (layer.removeWhite) {
    const featherSpan = 246 - threshold;
    if (featherSpan > 0) {
      try {
        const id = ctx.getImageData(0, 0, c.width, c.height);
        const d = id.data;
        for (let i = 0; i < d.length; i += 4) {
          const mn = Math.min(d[i], d[i + 1], d[i + 2]);
          let a = (246 - mn) / featherSpan;
          if (a > 1) a = 1;
          else if (a < 0) a = 0;
          a *= d[i + 3] / 255;
          if (a <= 0) {
            d[i + 3] = 0;
            continue;
          }
          if (a < 1) {
            const inv = 1 - a;
            d[i] = Math.max(0, Math.min(255, (d[i] - 255 * inv) / a));
            d[i + 1] = Math.max(0, Math.min(255, (d[i + 1] - 255 * inv) / a));
            d[i + 2] = Math.max(0, Math.min(255, (d[i + 2] - 255 * inv) / a));
            d[i + 3] = Math.round(a * 255);
          }
        }
        ctx.putImageData(id, 0, 0);
      } catch {
        // Fallback: keep unmodified raster when pixels cannot be read
      }
    }
  }

  layer._proc = c;
  layer._procKey = key;
  return c;
}
