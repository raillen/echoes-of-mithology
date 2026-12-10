import {
  CARD_CANVAS_H,
  CARD_CANVAS_W,
  CARD_CORNER_R,
  PLAQUE_OUTER,
  type CardLayer,
  type FinishConfig,
  type HoloMaskMode,
} from '../types/card';
import { clamp } from './layers';
import { isGoldPixel } from './color';
import { fracRect } from './textLayout';

export function makeCardCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CARD_CANVAS_W;
  c.height = CARD_CANVAS_H;
  return c;
}

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Separable sliding-window box blur (O(w·h) regardless of radius), edge-clamped. */
function blurField(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const win = radius * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += src[row + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / win;
      sum -= src[row + clamp(x - radius, 0, w - 1)];
      sum += src[row + clamp(x + radius + 1, 0, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) sum += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / win;
      sum -= tmp[clamp(y - radius, 0, h - 1) * w + x];
      sum += tmp[clamp(y + radius + 1, 0, h - 1) * w + x];
    }
  }
  return out;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  scale = 1
): void {
  const iw = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const ih = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
  if (!iw || !ih) return;
  const s = Math.max(CARD_CANVAS_W / iw, CARD_CANVAS_H / ih) * (scale || 1);
  const dw = iw * s;
  const dh = ih * s;
  ctx.drawImage(img, (CARD_CANVAS_W - dw) / 2, (CARD_CANVAS_H - dh) / 2, dw, dh);
}

/**
 * Generates paired grayscale Spot Varnish (`varnishCanvas`) and Micro-Relief
 * height (`reliefCanvas`) maps for either side of the card.
 * White = full varnish/relief elevation, Black = matte/flat baseline.
 */
export function buildFinishMaps(params: {
  varnishCanvas: HTMLCanvasElement;
  reliefCanvas: HTMLCanvasElement;
  finish: FinishConfig;
  side: 'front' | 'back';
  compositeCanvas: HTMLCanvasElement;
  borderOnlyCanvas?: HTMLCanvasElement | null;
  overlayCanvas?: HTMLCanvasElement | null;
  layers?: CardLayer[];
  layerCanvases?: HTMLCanvasElement[];
  /** Faction emblem silhouette (black on white) used as the back-emblem mask source. */
  symbolMaskImage?: HTMLImageElement | null;
  symbolScale?: number;
}): void {
  const {
    varnishCanvas,
    reliefCanvas,
    finish,
    side,
    compositeCanvas,
    borderOnlyCanvas,
    overlayCanvas,
    layers,
    layerCanvases,
    symbolMaskImage,
    symbolScale,
  } = params;

  const vCtx = varnishCanvas.getContext('2d');
  const rCtx = reliefCanvas.getContext('2d');
  if (!vCtx || !rCtx) return;

  vCtx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  rCtx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);

  if (!finish.enabled) {
    vCtx.fillStyle = '#000000';
    vCtx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    rCtx.fillStyle = '#000000';
    rCtx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    return;
  }

  const vAmt = clamp(finish.varnishIntensity, 0, 1);
  const rAmt = clamp(finish.reliefStrength, 0, 1);

  // Prepare raw zone mask in reliefCanvas temporarily before splitting maps
  const rawCtx = rCtx;

  rawCtx.save();
  roundedRectPath(rawCtx, 0, 0, CARD_CANVAS_W, CARD_CANVAS_H, CARD_CORNER_R);
  rawCtx.clip();

  if (finish.zone === 'custom' && finish.customMaskImage) {
    rawCtx.fillStyle = '#000000';
    rawCtx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    drawCoverImage(rawCtx, finish.customMaskImage, 1);
  } else if (finish.zone === 'full') {
    rawCtx.fillStyle = '#ffffff';
    rawCtx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  } else if (finish.zone === 'frame-and-gems' && side === 'front') {
    if (borderOnlyCanvas) rawCtx.drawImage(borderOnlyCanvas, 0, 0);
    if (overlayCanvas) rawCtx.drawImage(overlayCanvas, 0, 0);
  } else if (finish.zone === 'subject-layers' && side === 'front' && layers && layerCanvases) {
    layers.forEach((layer, idx) => {
      if (!layer.visible || layer.z < 0 || !layer.image) return;
      const lc = layerCanvases[idx];
      if (lc) rawCtx.drawImage(lc, 0, 0);
    });
  } else if (finish.zone === 'back-emblem' && symbolMaskImage) {
    // Symbol silhouette (black emblem on white): inverted in the pixel loop below.
    rawCtx.fillStyle = '#ffffff';
    rawCtx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    drawCoverImage(rawCtx, symbolMaskImage, symbolScale ?? 1);
  } else {
    rawCtx.drawImage(compositeCanvas, 0, 0);
  }
  rawCtx.restore();

  try {
    const srcData = rawCtx.getImageData(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    const outV = vCtx.createImageData(CARD_CANVAS_W, CARD_CANVAS_H);
    const outR = rCtx.createImageData(CARD_CANVAS_W, CARD_CANVAS_H);
    const px = srcData.data;
    const vp = outV.data;
    const rp = outR.data;

    const emblemField =
      finish.zone === 'back-emblem' ? new Float32Array(CARD_CANVAS_W * CARD_CANVAS_H) : null;

    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const a = px[i + 3] / 255;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

      let weight = 0;
      if (finish.zone === 'full') {
        weight = a;
      } else if (finish.zone === 'custom') {
        weight = lum * a;
      } else if (finish.zone === 'back-emblem') {
        const idx = i >> 2;
        if (symbolMaskImage) {
          // Silhouette mask: black emblem on white ground → invert.
          weight = (1 - lum) * a;
        } else {
          // Fallback (custom back art): bright warm-gold pixels inside a center gate
          // (excludes sun/sky highlights at the top and river reflections at the bottom).
          const fx = (idx % CARD_CANVAS_W) / CARD_CANVAS_W;
          const fy = Math.floor(idx / CARD_CANVAS_W) / CARD_CANVAS_H;
          const inGate = fx > 0.18 && fx < 0.82 && fy > 0.22 && fy < 0.74;
          const gold = isGoldPixel(r, g, b) ? 1 : 0;
          const brightWarm = clamp((lum - 0.55) * 2.4, 0, 1) * clamp(((r - b) / 255) * 3, 0, 1);
          weight = inGate ? Math.max(gold, brightWarm * 0.9) * a : 0;
        }
        if (emblemField) emblemField[idx] = weight;
      } else if (finish.zone === 'gold-accents') {
        const warmGold = isGoldPixel(r, g, b) ? 1 : 0;
        const brightBoost = clamp((lum - 0.52) * 2.1, 0, 1);
        weight = Math.max(warmGold * (0.45 + 0.55 * lum), brightBoost * 0.88) * a;
      } else if (finish.zone === 'frame-and-gems' && side === 'front') {
        const edgeBoost = isGoldPixel(r, g, b) ? 1.0 : 0.65 + 0.35 * lum;
        weight = clamp(a * edgeBoost, 0, 1);
      } else if (finish.zone === 'subject-layers' && side === 'front') {
        weight = a * (0.65 + 0.35 * lum);
      } else {
        // luminance mode
        weight = clamp((lum - 0.12) / 0.88, 0, 1) * a;
      }

      const vByte = Math.round(clamp(weight * vAmt, 0, 1) * 255);
      const rByte = Math.round(clamp(weight * (0.35 + 0.65 * lum) * rAmt, 0, 1) * 255);

      vp[i] = vByte;
      vp[i + 1] = vByte;
      vp[i + 2] = vByte;
      vp[i + 3] = 255;

      rp[i] = rByte;
      rp[i + 1] = rByte;
      rp[i + 2] = rByte;
      rp[i + 3] = 255;
    }

    if (emblemField) {
      // Plateau relief: blurred emblem mask at full height inside, soft falloff at edges
      // (instead of luminance-scaled height, which would emboss the whole bright scene).
      const blurred = blurField(emblemField, CARD_CANVAS_W, CARD_CANVAS_H, 6);
      for (let idx = 0; idx < blurred.length; idx++) {
        const wgt = clamp(blurred[idx], 0, 1);
        const o = idx * 4;
        const vByte = Math.round(wgt * vAmt * 255);
        const rByte = Math.round(wgt * rAmt * 255);
        vp[o] = vByte; vp[o + 1] = vByte; vp[o + 2] = vByte; vp[o + 3] = 255;
        rp[o] = rByte; rp[o + 1] = rByte; rp[o + 2] = rByte; rp[o + 3] = 255;
      }
    }

    vCtx.putImageData(outV, 0, 0);
    rCtx.putImageData(outR, 0, 0);
  } catch {
    vCtx.fillStyle = '#404040';
    vCtx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    rCtx.fillStyle = '#404040';
    rCtx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  }
}

/**
 * Generates an alpha/grayscale foil mask canvas so holo foil respects text legibility,
 * frame ornaments, or highlight thresholds cleanly on the GPU.
 */
export function buildHoloMaskCanvas(params: {
  maskCanvas: HTMLCanvasElement;
  mode: HoloMaskMode;
  borderOnlyCanvas: HTMLCanvasElement | null;
  compositeCanvas: HTMLCanvasElement;
  borderScale: number;
  hasBorderImage: boolean;
}): void {
  const { maskCanvas, mode, borderOnlyCanvas, compositeCanvas, borderScale, hasBorderImage } = params;
  const ctx = maskCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  if (mode === 'full') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    return;
  }

  if (mode === 'art-only') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    // Keep plaque text band slightly muted under foil so typography stays legible
    const outer = fracRect(PLAQUE_OUTER, hasBorderImage ? borderScale : 1);
    ctx.fillStyle = 'rgba(0,0,0,0.86)';
    roundedRectPath(ctx, outer.x, outer.y, outer.w, outer.h, 12);
    ctx.fill();
    if (borderOnlyCanvas) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 0.85;
      ctx.drawImage(borderOnlyCanvas, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    return;
  }

  if (mode === 'frame-only') {
    if (borderOnlyCanvas) {
      ctx.drawImage(borderOnlyCanvas, 0, 0);
    }
    try {
      const id = ctx.getImageData(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
      const px = id.data;
      for (let i = 0; i < px.length; i += 4) {
        const a = px[i + 3] / 255;
        const lum = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
        const m = Math.round(clamp(a * (0.4 + 0.6 * lum), 0, 1) * 255);
        px[i] = m;
        px[i + 1] = m;
        px[i + 2] = m;
        px[i + 3] = 255;
      }
      ctx.putImageData(id, 0, 0);
    } catch {
      /* fallback white */
    }
    return;
  }

  // 'highlights'
  ctx.drawImage(compositeCanvas, 0, 0);
  try {
    const id = ctx.getImageData(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    const px = id.data;
    for (let i = 0; i < px.length; i += 4) {
      const lum = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      const hi = clamp((lum - 0.32) / 0.68, 0, 1);
      const m = Math.round(hi * 255);
      px[i] = m;
      px[i + 1] = m;
      px[i + 2] = m;
      px[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  } catch {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  }
}
