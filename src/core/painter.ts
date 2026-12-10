import {
  ATK_NUMBER_OUTLINE,
  BADGE_GEOMETRY,
  CARD_CANVAS_H,
  CARD_CANVAS_W,
  CARD_CORNER_R,
  DEPTH_HEADROOM,
  FACTIONS,
  HP_NUMBER_OUTLINE,
  LAYER_HEADROOM,
  type CardBackState,
  type CardFrontState,
  type CardLayer,
  type FactionKey,
  type FactionMeta,
} from '../types/card';
import {
  hexToRgb,
  hslToRgb,
  isGoldPixel,
  isOriginalCrystalColor,
  processLayerCanvas,
  resolveBorderSource,
  rgbToHsl,
} from './color';
import { roundedRectPath } from './finishMaps';
import { badgePos, clamp, gemOffset, gemScale, layerShift, type LayerView } from './layers';
import {
  layoutRichLines,
  nameBandRect,
  parseRichHtml,
  plaqueOuterRect,
  runFontCss,
  textBoxRect,
} from './textLayout';

export interface GemAssetPair {
  atk: HTMLImageElement | null;
  hp: HTMLImageElement | null;
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, scale = 1): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const s = Math.max(CARD_CANVAS_W / iw, CARD_CANVAS_H / ih) * (scale || 1);
  const dw = iw * s;
  const dh = ih * s;
  ctx.drawImage(img, (CARD_CANVAS_W - dw) / 2, (CARD_CANVAS_H - dh) / 2, dw, dh);
}

function drawEdgeShadows(ctx: CanvasRenderingContext2D): void {
  const topH = Math.round(CARD_CANVAS_H * 0.16);
  const top = ctx.createLinearGradient(0, 0, 0, topH);
  top.addColorStop(0, 'rgba(0,0,0,.44)');
  top.addColorStop(0.55, 'rgba(0,0,0,.18)');
  top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, CARD_CANVAS_W, topH);

  const botH = Math.round(CARD_CANVAS_H * 0.19);
  const bottom = ctx.createLinearGradient(0, CARD_CANVAS_H - botH, 0, CARD_CANVAS_H);
  bottom.addColorStop(0, 'rgba(0,0,0,0)');
  bottom.addColorStop(0.45, 'rgba(0,0,0,.18)');
  bottom.addColorStop(1, 'rgba(0,0,0,.46)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, CARD_CANVAS_H - botH, CARD_CANVAS_W, botH);
}

function drawDefaultBorder(ctx: CanvasRenderingContext2D, faction: FactionMeta, relief: number): void {
  const r = clamp(relief || 0, 0, 40);
  ctx.save();
  if (r > 0) {
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = r * 1.1;
    ctx.shadowOffsetY = r * 0.8;
  }
  roundedRectPath(ctx, 15, 15, CARD_CANVAS_W - 30, CARD_CANVAS_H - 30, Math.max(8, CARD_CORNER_R - 10));
  ctx.lineWidth = 12 + r * 0.35;
  ctx.strokeStyle = faction.color;
  ctx.stroke();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  roundedRectPath(ctx, 35, 35, CARD_CANVAS_W - 70, CARD_CANVAS_H - 70, Math.max(8, CARD_CORNER_R - 17));
  ctx.lineWidth = 3;
  ctx.strokeStyle = faction.gold;
  ctx.stroke();
  ctx.restore();
}

function drawBorderImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  opacity: number,
  scale: number,
  relief: number,
  hue: number | null
): void {
  const src = resolveBorderSource(img, hue);
  const s = scale || 1;
  const r = clamp(relief || 0, 0, 40);
  // Bottom-anchored at natural aspect: faction frames are landscape bottom panels
  // (their gem sockets/plaque land on the badge geometry at scale 1), and the legacy
  // portrait frame still covers ~full height this way.
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const bw = CARD_CANVAS_W * s;
  const bh = iw > 0 ? bw * (ih / iw) : CARD_CANVAS_H * s;
  const bx = (CARD_CANVAS_W - bw) / 2;
  const by = CARD_CANVAS_H - bh;

  ctx.save();
  if (r > 0) {
    ctx.save();
    ctx.globalAlpha = opacity * Math.min(1, 0.45 + r / 34);
    ctx.shadowColor = 'rgba(0,0,0,.62)';
    ctx.shadowBlur = r * 1.15;
    ctx.shadowOffsetX = r * 0.22;
    ctx.shadowOffsetY = r * 0.85;
    ctx.drawImage(src, bx, by, bw, bh);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = opacity * 0.38;
    ctx.globalCompositeOperation = 'screen';
    try {
      ctx.filter = 'brightness(2.1) saturate(.35)';
    } catch {
      /* ignore filter unsupported */
    }
    ctx.drawImage(src, bx - r * 0.16, by - r * 0.34, bw, bh);
    ctx.restore();
    try {
      ctx.filter = 'none';
    } catch {
      /* noop */
    }
  }
  ctx.globalAlpha = opacity;
  ctx.drawImage(src, bx, by, bw, bh);
  ctx.restore();
}

function drawNameBand(ctx: CanvasRenderingContext2D, f: CardFrontState, drawPlate: boolean): void {
  const name = String(f.title || '').trim();
  if (!name) return;
  const scale = f.borderImage ? f.borderScale : 1;
  const band = nameBandRect(scale);

  ctx.save();
  if (drawPlate) {
    const g = ctx.createLinearGradient(0, band.y, 0, band.y + band.h);
    g.addColorStop(0, '#e8c268');
    g.addColorStop(0.5, '#c9992e');
    g.addColorStop(1, '#a87c1d');
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    roundedRectPath(ctx, band.x - 10, band.y - 3, band.w + 20, band.h + 6, 8);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();

    roundedRectPath(ctx, band.x - 10, band.y - 3, band.w + 20, band.h + 6, 8);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#7c5a10';
    ctx.stroke();
  }

  const label = name.toUpperCase();
  let size = Math.min(42, band.h * 0.92);
  ctx.font = `900 ${size}px Cinzel, serif`;
  while (ctx.measureText(label).width > band.w * 0.92 && size > 17) {
    size -= 2;
    ctx.font = `900 ${size}px Cinzel, serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255,240,190,.55)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 1;

  const tc = hexToRgb(f.titleColor || '#33200a');
  const lum = (0.2126 * tc.r + 0.7152 * tc.g + 0.0722 * tc.b) / 255;
  if (lum >= 0.45) {
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 3;
  }
  ctx.fillStyle = f.titleColor || '#33200a';
  ctx.fillText(label, band.x + band.w / 2, band.y + band.h / 2 + 1);
  ctx.restore();
}

function drawPlaqueText(ctx: CanvasRenderingContext2D, f: CardFrontState, drawPlate: boolean): void {
  const hasRich = !!(f.textHtml && String(f.textHtml).trim());
  if (!hasRich && !String(f.text || '').trim()) return;
  const rect = textBoxRect(f);

  ctx.save();
  if (drawPlate) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    roundedRectPath(ctx, rect.x - 8, rect.y - 6, rect.w + 16, rect.h + 12, 10);
    ctx.fillStyle = '#eadfc6';
    ctx.fill();
    ctx.restore();

    roundedRectPath(ctx, rect.x - 8, rect.y - 6, rect.w + 16, rect.h + 12, 10);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#b98f2e';
    ctx.stroke();
  }

  const padX = Math.max(12, rect.w * 0.045);
  const padY = Math.max(5, rect.h * 0.07);
  const maxW = rect.w - padX * 2;
  const maxH = rect.h - padY * 2;
  const paras = parseRichHtml(f.textHtml, f.text);
  const baseColor = f.textColor || '#3a2a14';

  const LINE_H = 1.28;
  const scale = f.borderImage ? f.borderScale : 1;
  const outerR = plaqueOuterRect(scale);
  const availH = Math.max(
    maxH,
    Math.min(outerR.y + outerR.h, CARD_CANVAS_H) - Math.max(outerR.y, 0) - padY * 2
  );

  const measureText = (fontCss: string, text: string) => {
    ctx.font = fontCss;
    return ctx.measureText(text).width;
  };

  let fit = 1;
  let lines = layoutRichLines(measureText, paras, f.textFont, f.textSize, maxW, fit);
  let totalH = lines.reduce((acc, ln) => acc + ln.size * LINE_H, 0);
  if (totalH > availH && totalH > 0) {
    fit = (availH / totalH) * 0.99;
    lines = layoutRichLines(measureText, paras, f.textFont, f.textSize, maxW, fit);
    totalH = lines.reduce((acc, ln) => acc + ln.size * LINE_H, 0);
  }

  ctx.save();
  const clipY = Math.min(rect.y, rect.y + rect.h / 2 - totalH / 2 - padY);
  const clipH = Math.max(rect.h, totalH + padY * 2);
  roundedRectPath(ctx, rect.x, clipY, rect.w, clipH, 4);
  ctx.clip();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(255,246,220,.65)';
  ctx.shadowBlur = 2;
  ctx.shadowOffsetY = 1;

  let cy = rect.y + (rect.h - totalH) / 2;
  lines.forEach((ln) => {
    const baseline = cy + ln.size * 0.98;
    let x = rect.x + rect.w / 2 - ln.w / 2;
    ln.tokens.forEach((tok) => {
      if (!tok.space) {
        ctx.font = runFontCss(tok.run, tok.run._size ?? 30, tok.run._stack ?? 'Spectral, serif');
        ctx.fillStyle = tok.run.color || baseColor;
        ctx.fillText(tok.text, x, baseline);
        if (tok.run.underline) {
          const sz = tok.run._size ?? 30;
          ctx.fillRect(x, baseline + sz * 0.14, tok.w, Math.max(1.2, sz * 0.055));
        }
      }
      x += tok.w;
    });
    cy += ln.size * LINE_H;
  });

  ctx.restore();
  ctx.restore();
}

function drawTopMetadata(ctx: CanvasRenderingContext2D, f: CardFrontState, faction: FactionMeta): void {
  // Subtle faction & subtype pill in header when provided
  if (faction.label || f.type) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,.7)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.font = '700 22px Archivo, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,.94)';
    const sub = f.type ? `${faction.label}  •  ${f.type}` : faction.label;
    ctx.fillText(sub, CARD_CANVAS_W / 2, Math.round(CARD_CANVAS_H * 0.095));
    ctx.restore();
  }

  // Mana / Cost medallion at upper left
  if (String(f.cost ?? '').trim() !== '') {
    const costX = Math.round(CARD_CANVAS_W * 0.1013);
    const costY = Math.round(CARD_CANVAS_H * 0.0782);
    const costR = Math.round(CARD_CANVAS_W * 0.048);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.beginPath();
    ctx.arc(costX, costY, costR, 0, Math.PI * 2);
    ctx.fillStyle = faction.gold;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,.4)';
    ctx.stroke();
    ctx.fillStyle = '#241a05';
    ctx.font = '900 34px Cinzel, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(f.cost), costX, costY + 3);
    ctx.restore();
  }
}

interface GemCanvasCacheEntry {
  key: string;
  canvas: HTMLCanvasElement;
}
const gemCanvasCache: GemCanvasCacheEntry[] = [];

function buildGemCanvas(
  gemImg: HTMLImageElement,
  dw: number,
  dh: number,
  which: 'atk' | 'hp',
  f: CardFrontState
): HTMLCanvasElement | HTMLImageElement {
  const cfg = which === 'atk' ? f.crystalAtk : f.crystalHp;
  const gemArt = BADGE_GEOMETRY.gems[which];
  const tintActive = !!(cfg.color && !isOriginalCrystalColor(cfg.color));
  const tw = Math.max(1, Math.round(dw));
  const th = Math.max(1, Math.round(dh));
  if (!cfg.image && !tintActive) return gemImg;

  const cacheKey = `${which}|${gemImg.src}|${tw}x${th}|${cfg.image?.src || ''}|${tintActive ? cfg.color : ''}`;
  const hit = gemCanvasCache.find((e) => e.key === cacheKey);
  if (hit) return hit.canvas;

  const tc = document.createElement('canvas');
  tc.width = tw;
  tc.height = th;
  const tctx = tc.getContext('2d');
  if (!tctx) return gemImg;

  if (cfg.image) {
    const cust = cfg.image;
    const cw = cust.naturalWidth || cust.width;
    const ch = cust.naturalHeight || cust.height;
    const cs = Math.max(tw / cw, th / ch);
    tctx.drawImage(cust, (tw - cw * cs) / 2, (th - ch * cs) / 2, cw * cs, ch * cs);
    tctx.globalCompositeOperation = 'destination-in';
    tctx.drawImage(gemImg, 0, 0, tw, th);
    tctx.globalCompositeOperation = 'source-over';
  } else {
    tctx.drawImage(gemImg, 0, 0, tw, th);
  }

  if (tintActive) {
    try {
      const idata = tctx.getImageData(0, 0, tw, th);
      const px = idata.data;
      const cx = gemArt.cxFrac * tw;
      const cy = gemArt.cyFrac * th;
      const cr = gemArt.rFrac * tw * gemArt.crystalEdge;
      const targetRgb = hexToRgb(cfg.color);
      const targetHue = rgbToHsl(targetRgb.r, targetRgb.g, targetRgb.b).h;

      for (let py = 0; py < th; py += 1) {
        for (let pxx = 0; pxx < tw; pxx += 1) {
          if ((pxx - cx) * (pxx - cx) + (py - cy) * (py - cy) > cr * cr) continue;
          const idx = (py * tw + pxx) * 4;
          if (px[idx + 3] < 20) continue;
          if (isGoldPixel(px[idx], px[idx + 1], px[idx + 2])) continue;
          const hsl = rgbToHsl(px[idx], px[idx + 1], px[idx + 2]);
          if (hsl.h < 130 || hsl.h > 300 || hsl.s < 0.08) continue;
          const rgb = hslToRgb(targetHue, hsl.s, hsl.l);
          px[idx] = rgb.r;
          px[idx + 1] = rgb.g;
          px[idx + 2] = rgb.b;
        }
      }
      tctx.putImageData(idata, 0, 0);
    } catch {
      /* fallback unchanged */
    }
  }

  gemCanvasCache.push({ key: cacheKey, canvas: tc });
  if (gemCanvasCache.length > 6) gemCanvasCache.shift();
  return tc;
}

function drawBadgeNumber(
  ctx: CanvasRenderingContext2D,
  pos: ReturnType<typeof badgePos>,
  value: string,
  outlineColor: string
): void {
  let size = pos.gr * 1.02;
  ctx.save();
  ctx.font = `900 ${size}px Cinzel, serif`;
  while (ctx.measureText(value).width > pos.gr * 1.12 && size > 16) {
    size -= 3;
    ctx.font = `900 ${size}px Cinzel, serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.26);
  ctx.strokeStyle = outlineColor;
  ctx.strokeText(value, pos.x, pos.y + size * 0.05);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(value, pos.x, pos.y + size * 0.05);
  ctx.restore();
}

function drawStatBadges(
  ctx: CanvasRenderingContext2D,
  f: CardFrontState,
  gems: GemAssetPair,
  includeNumbers: boolean | { atk: boolean; hp: boolean }
): void {
  const specs: Array<{ which: 'atk' | 'hp'; val: string; img: HTMLImageElement | null; outline: string }> = [
    { which: 'atk', val: f.atk, img: gems.atk, outline: ATK_NUMBER_OUTLINE },
    { which: 'hp', val: f.hp, img: gems.hp, outline: HP_NUMBER_OUTLINE },
  ];

  specs.forEach(({ which, val, img, outline }) => {
    const pos = badgePos(f, which);
    if (img) {
      const gemArt = BADGE_GEOMETRY.gems[which];
      const off = gemOffset(f, which);
      const scale = gemScale(f, which);
      const baseX = which === 'atk' ? Math.round(CARD_CANVAS_W * BADGE_GEOMETRY.xFrac) : CARD_CANVAS_W - Math.round(CARD_CANVAS_W * BADGE_GEOMETRY.xFrac);
      const baseY = CARD_CANVAS_H - Math.round(CARD_CANVAS_H * BADGE_GEOMETRY.yFromBottomFrac);
      const gr = Math.round(CARD_CANVAS_W * 0.0613) * 1.22 * scale;
      const dw = gr / gemArt.rFrac;
      const dh = dw * (gemArt.texH / gemArt.texW);
      const dx = baseX + off.x - gemArt.cxFrac * dw;
      const dy = baseY + off.y - gemArt.cyFrac * dh;

      const src = buildGemCanvas(img, dw, dh, which, f);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.45)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      ctx.drawImage(src, dx, dy, dw, dh);
      ctx.restore();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, pos.r, 0, Math.PI * 2);
      ctx.fillStyle = which === 'atk' ? '#a63e2e' : '#277a58';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.stroke();
      ctx.restore();
    }

    const showNum = typeof includeNumbers === 'boolean' ? includeNumbers : includeNumbers[which];
    if (showNum && String(val ?? '').trim() !== '') {
      drawBadgeNumber(ctx, pos, String(val), outline);
    }
  });
}

function drawLayerImage(
  ctx: CanvasRenderingContext2D,
  layer: CardLayer,
  view: LayerView | null
): void {
  if (!layer.visible) return;
  const proc = processLayerCanvas(layer);
  if (!proc) return;
  const sh = layerShift(layer, view);
  const ls = Math.max(0.05, layer.scale || 1);
  const s = Math.max(CARD_CANVAS_W / proc.width, CARD_CANVAS_H / proc.height) * ls * (1 + LAYER_HEADROOM);
  const dw = proc.width * s;
  const dh = proc.height * s;
  const ox = ((layer.x || 0) / 100) * CARD_CANVAS_W + sh.x;
  const oy = ((layer.y || 0) / 100) * CARD_CANVAS_H + sh.y;

  ctx.save();
  ctx.globalAlpha = layer.opacity == null ? 1 : clamp(layer.opacity, 0, 1);
  ctx.globalCompositeOperation = layer.blendMode || 'source-over';
  ctx.drawImage(proc, (CARD_CANVAS_W - dw) / 2 + ox, (CARD_CANVAS_H - dh) / 2 + oy, dw, dh);
  ctx.restore();
}

export function paintFrontBase(canvas: HTMLCanvasElement, front: CardFrontState): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  ctx.save();
  roundedRectPath(ctx, 0, 0, CARD_CANVAS_W, CARD_CANVAS_H, CARD_CORNER_R);
  ctx.clip();
  ctx.fillStyle = front.bgColor || FACTIONS[front.faction]?.deep || '#173d24';
  ctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  ctx.restore();
  return canvas;
}

export function paintLayerCanvas(
  canvas: HTMLCanvasElement,
  layer: CardLayer | null | undefined
): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  if (!layer || !layer.image || !layer.visible) return canvas;
  ctx.save();
  roundedRectPath(ctx, 0, 0, CARD_CANVAS_W, CARD_CANVAS_H, CARD_CORNER_R);
  ctx.clip();
  drawLayerImage(ctx, layer, null);
  ctx.restore();
  return canvas;
}

export function paintDepthMapPair(
  artCanvas: HTMLCanvasElement,
  depthCanvas: HTMLCanvasElement,
  normalCanvas: HTMLCanvasElement,
  front: CardFrontState
): HTMLCanvasElement {
  const actx = artCanvas.getContext('2d');
  const dctx = depthCanvas.getContext('2d');
  const nctx = normalCanvas.getContext('2d');
  if (!actx || !dctx || !nctx) return artCanvas;

  const dm = front.depthMap;
  const faction = FACTIONS[front.faction] ?? FACTIONS.mata;

  actx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  dctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  nctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);

  actx.fillStyle = front.bgColor || faction.deep;
  actx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);

  dctx.fillStyle = '#000000';
  dctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);

  // Flat tangent-space normal (0,0,1) until a real normal map is uploaded
  nctx.fillStyle = '#8080ff';
  nctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);

  if (!dm.artImage) return artCanvas;

  const iw = dm.artImage.naturalWidth || dm.artImage.width;
  const ih = dm.artImage.naturalHeight || dm.artImage.height;
  if (!iw || !ih) return artCanvas;

  const userScale = Math.max(0.25, dm.scale || 1);
  const s = Math.max(CARD_CANVAS_W / iw, CARD_CANVAS_H / ih) * userScale * (1 + DEPTH_HEADROOM);
  const dw = iw * s;
  const dh = ih * s;
  const ox = ((dm.offsetX || 0) / 100) * CARD_CANVAS_W;
  const oy = ((dm.offsetY || 0) / 100) * CARD_CANVAS_H;
  const dx = (CARD_CANVAS_W - dw) / 2 + ox;
  const dy = (CARD_CANVAS_H - dh) / 2 + oy;

  actx.drawImage(dm.artImage, dx, dy, dw, dh);
  // Normal map stretched onto the identical rect, pixel-aligned with art + depth
  if (dm.normalImage) {
    nctx.drawImage(dm.normalImage, dx, dy, dw, dh);
  }

  dctx.save();
  const blurPx = Math.max(0, Math.min(4, dm.depthSmoothing || 0));
  const filterParts: string[] = [];
  if (blurPx > 0.05) filterParts.push(`blur(${blurPx.toFixed(1)}px)`);
  if (dm.invertDepth) filterParts.push('invert(1)');
  if (filterParts.length > 0) {
    try {
      dctx.filter = filterParts.join(' ');
    } catch {
      /* ignore filter unsupported */
    }
  }

  if (dm.depthImage) {
    // Draw explicitly mapped onto identical (dx, dy, dw, dh) rect so disparate widths align pixel-for-pixel
    dctx.drawImage(dm.depthImage, dx, dy, dw, dh);
  } else {
    // Auto-luminance fallback depth when no depth map uploaded yet
    dctx.drawImage(dm.artImage, dx, dy, dw, dh);
    try {
      dctx.filter = 'none';
    } catch {
      /* ignore */
    }
    try {
      const id = dctx.getImageData(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
      const px = id.data;
      for (let y = 0; y < CARD_CANVAS_H; y += 1) {
        const vBias = (y / CARD_CANVAS_H) * 0.45; // bottom closer than top sky
        for (let x = 0; x < CARD_CANVAS_W; x += 1) {
          const i = (y * CARD_CANVAS_W + x) * 4;
          const rawLum = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
          const lum = dm.invertDepth ? 1 - rawLum : rawLum;
          const dVal = Math.round(clamp(lum * 0.6 + vBias, 0, 1) * 255);
          px[i] = dVal;
          px[i + 1] = dVal;
          px[i + 2] = dVal;
        }
      }
      dctx.putImageData(id, 0, 0);
    } catch {
      /* ignore */
    }
  }
  dctx.restore();
  return artCanvas;
}

export function paintFrontFlat(
  canvas: HTMLCanvasElement,
  front: CardFrontState,
  view: LayerView | null,
  gems: GemAssetPair,
  includeGemNumbers = true
): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const faction = FACTIONS[front.faction] ?? FACTIONS.mata;

  ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  ctx.save();
  roundedRectPath(ctx, 0, 0, CARD_CANVAS_W, CARD_CANVAS_H, CARD_CORNER_R);
  ctx.clip();

  ctx.fillStyle = front.bgColor || faction.deep;
  ctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);

  if (front.depthMode === 'depth-map') {
    const dm = front.depthMap;
    if (dm.artImage) {
      const iw = dm.artImage.naturalWidth || dm.artImage.width;
      const ih = dm.artImage.naturalHeight || dm.artImage.height;
      if (iw && ih) {
        const s =
          Math.max(CARD_CANVAS_W / iw, CARD_CANVAS_H / ih) *
          Math.max(0.25, dm.scale || 1) *
          (1 + DEPTH_HEADROOM);
        const dw = iw * s;
        const dh = ih * s;
        const ox = ((dm.offsetX || 0) / 100) * CARD_CANVAS_W;
        const oy = ((dm.offsetY || 0) / 100) * CARD_CANVAS_H;
        ctx.drawImage(dm.artImage, (CARD_CANVAS_W - dw) / 2 + ox, (CARD_CANVAS_H - dh) / 2 + oy, dw, dh);
      }
    }
  } else {
    front.layers.forEach((layer) => drawLayerImage(ctx, layer, view));
  }

  drawEdgeShadows(ctx);

  if (front.borderImage) {
    drawBorderImage(ctx, front.borderImage, front.borderOpacity, front.borderScale, front.borderRelief, front.borderHue);
  } else {
    drawDefaultBorder(ctx, faction, front.borderRelief);
  }

  drawTopMetadata(ctx, front, faction);
  drawPlaqueText(ctx, front, !front.borderImage);
  drawNameBand(ctx, front, !front.borderImage);
  drawStatBadges(ctx, front, gems, includeGemNumbers);

  ctx.restore();
  return canvas;
}

export function paintFrontOverlay3D(
  canvas: HTMLCanvasElement,
  front: CardFrontState,
  gems: GemAssetPair,
  includeBorderImage = false
): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const faction = FACTIONS[front.faction] ?? FACTIONS.mata;

  ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  ctx.save();
  roundedRectPath(ctx, 0, 0, CARD_CANVAS_W, CARD_CANVAS_H, CARD_CORNER_R);
  ctx.clip();

  drawEdgeShadows(ctx);
  if (includeBorderImage && front.borderImage) {
    // Depth-mode frame plate carries the border texture itself (no relief mesh).
    drawBorderImage(ctx, front.borderImage, front.borderOpacity, front.borderScale, front.borderRelief, front.borderHue);
  } else if (!front.borderImage) {
    drawDefaultBorder(ctx, faction, front.borderRelief);
  }
  drawTopMetadata(ctx, front, faction);
  drawPlaqueText(ctx, front, !front.borderImage);
  drawNameBand(ctx, front, !front.borderImage);
  // In 3D scene, numbers render inside enabled 3D crystal domes; draw on 2D socket when dome is disabled.
  drawStatBadges(ctx, front, gems, {
    atk: includeBorderImage && !front.crystalAtk.enabled,
    hp: includeBorderImage && !front.crystalHp.enabled,
  });

  ctx.restore();
  return canvas;
}

export function paintBorderOnly(canvas: HTMLCanvasElement, front: CardFrontState): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  if (!front.borderImage) return canvas;
  ctx.save();
  roundedRectPath(ctx, 0, 0, CARD_CANVAS_W, CARD_CANVAS_H, CARD_CORNER_R);
  ctx.clip();
  drawBorderImage(ctx, front.borderImage, 1, front.borderScale, 0, front.borderHue);
  ctx.restore();
  return canvas;
}

export function paintGemTextLayer(canvas: HTMLCanvasElement, front: CardFrontState): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  if (String(front.atk ?? '').trim() !== '') {
    drawBadgeNumber(ctx, badgePos(front, 'atk'), String(front.atk), ATK_NUMBER_OUTLINE);
  }
  if (String(front.hp ?? '').trim() !== '') {
    drawBadgeNumber(ctx, badgePos(front, 'hp'), String(front.hp), HP_NUMBER_OUTLINE);
  }
  return canvas;
}

/**
 * Clean Back of Card painter: renders ONLY the back background color and
 * background image (`cover`), keeping back free of borders, frames, or text.
 */
export function paintBack(
  canvas: HTMLCanvasElement,
  back: CardBackState,
  factionHint: FactionKey = 'mata'
): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const faction = FACTIONS[factionHint] ?? FACTIONS.mata;

  ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  ctx.save();
  roundedRectPath(ctx, 0, 0, CARD_CANVAS_W, CARD_CANVAS_H, CARD_CORNER_R);
  ctx.clip();

  ctx.fillStyle = back.bgColor || faction.deep;
  ctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
  if (back.bgImage) {
    drawCover(ctx, back.bgImage, back.bgScale || 1);
  }

  ctx.restore();
  return canvas;
}
