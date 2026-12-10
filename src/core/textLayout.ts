import {
  CARD_CANVAS_H,
  CARD_CANVAS_W,
  NAME_BAND,
  PLAQUE,
  PLAQUE_OUTER,
  RICH_FONTS,
  type CardFrontState,
  type RichFontKey,
} from '../types/card';
import { clamp } from './layers';

export interface FracBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RichRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string | null;
  font: RichFontKey | null;
  sizePx: number | null;
  sizeScale: number | null;
  _size?: number;
  _stack?: string;
}

export interface RichToken {
  text: string;
  run: RichRun;
  space: boolean;
  w: number;
}

export interface RichLine {
  tokens: RichToken[];
  w: number;
  size: number;
}

export function fracRect(frac: FracBox, scale = 1): RectBox {
  const s = scale || 1;
  return {
    x: CARD_CANVAS_W / 2 + (frac.x0 - 0.5) * CARD_CANVAS_W * s,
    y: CARD_CANVAS_H / 2 + (frac.y0 - 0.5) * CARD_CANVAS_H * s,
    w: (frac.x1 - frac.x0) * CARD_CANVAS_W * s,
    h: (frac.y1 - frac.y0) * CARD_CANVAS_H * s,
  };
}

export function plaqueRect(scale = 1): RectBox {
  return fracRect(PLAQUE, scale);
}

export function plaqueOuterRect(scale = 1): RectBox {
  return fracRect(PLAQUE_OUTER, scale);
}

export function nameBandRect(scale = 1): RectBox {
  return fracRect(NAME_BAND, scale);
}

export function textBoxRect(
  f: Pick<
    CardFrontState,
    'borderImage' | 'borderScale' | 'textBoxW' | 'textBoxH' | 'textBoxX' | 'textBoxY'
  >
): RectBox & { plaque: RectBox } {
  const scale = f.borderImage ? f.borderScale : 1;
  const pq = plaqueRect(scale);
  const outer = plaqueOuterRect(scale);
  const wp = clamp(Number(f.textBoxW) || 100, 30, 100) / 100;
  const hp = clamp(Number(f.textBoxH) || 100, 30, 100) / 100;

  const ax0 = Math.max(outer.x, 0);
  const ay0 = Math.max(outer.y, 0);
  const ax1 = Math.min(outer.x + outer.w, CARD_CANVAS_W);
  const ay1 = Math.min(outer.y + outer.h, CARD_CANVAS_H);
  const aw = Math.max(0, ax1 - ax0);
  const ah = Math.max(0, ay1 - ay0);

  const w = Math.min(pq.w * wp, aw);
  const h = Math.min(pq.h * hp, ah);
  const cx = pq.x + pq.w / 2 + (Number(f.textBoxX) || 0);
  const cy = pq.y + pq.h / 2 + (Number(f.textBoxY) || 0);

  const x = clamp(cx - w / 2, ax0, ax1 - w);
  const y = clamp(cy - h / 2, ay0, ay1 - h);
  return { x, y, w, h, plaque: pq };
}

export function richFontStack(key: RichFontKey | null | undefined, fallbackKey?: RichFontKey): string {
  if (key && RICH_FONTS[key]) return RICH_FONTS[key].stack;
  if (fallbackKey && RICH_FONTS[fallbackKey]) return RICH_FONTS[fallbackKey].stack;
  return RICH_FONTS.spectral.stack;
}

export function runFontCss(run: Pick<RichRun, 'italic' | 'bold'>, size: number, stack: string): string {
  return `${run.italic ? 'italic ' : ''}${run.bold ? '700 ' : '400 '}${size}px ${stack}`;
}

export function parseRichHtml(html: string | undefined, plainText: string): RichRun[][] {
  const plainParas = (): RichRun[][] =>
    String(plainText || '')
      .split(/\n+/)
      .filter((p) => p.trim())
      .map((p) => [
        {
          text: p,
          bold: false,
          italic: false,
          underline: false,
          color: null,
          font: null,
          sizePx: null,
          sizeScale: null,
        },
      ]);

  if (!html || typeof DOMParser === 'undefined') return plainParas();

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(html, 'text/html');
  } catch {
    return plainParas();
  }
  if (!doc?.body) return plainParas();

  const paras: RichRun[][] = [];
  let current: RichRun[] = [];

  const flush = () => {
    if (current.length) {
      paras.push(current);
      current = [];
    }
  };

  type StyleState = Omit<RichRun, 'text' | '_size' | '_stack'>;

  const pushRun = (text: string, st: StyleState) => {
    if (!text) return;
    const last = current[current.length - 1];
    if (
      last &&
      last.bold === st.bold &&
      last.italic === st.italic &&
      last.underline === st.underline &&
      last.color === st.color &&
      last.font === st.font &&
      last.sizePx === st.sizePx &&
      last.sizeScale === st.sizeScale
    ) {
      last.text += text;
      return;
    }
    current.push({ text, ...st });
  };

  const walk = (node: Node, st: StyleState) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushRun(node.nodeValue ?? '', st);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;
    if (tag === 'BR') {
      flush();
      return;
    }

    const ns: StyleState = { ...st };
    if (tag === 'STRONG' || tag === 'B') ns.bold = true;
    if (tag === 'EM' || tag === 'I') ns.italic = true;
    if (tag === 'U') ns.underline = true;

    const cls = el.getAttribute('class') || '';
    if (cls) {
      const fm = cls.match(/ql-font-([a-z]+)/);
      if (fm && fm[1] in RICH_FONTS) ns.font = fm[1] as RichFontKey;
      if (cls.includes('ql-size-small')) {
        ns.sizeScale = 0.8;
        ns.sizePx = null;
      }
      if (cls.includes('ql-size-large')) {
        ns.sizeScale = 1.3;
        ns.sizePx = null;
      }
      if (cls.includes('ql-size-huge')) {
        ns.sizeScale = 1.65;
        ns.sizePx = null;
      }
    }

    if (el.style) {
      if (el.style.color) ns.color = el.style.color;
      if (el.style.fontSize) {
        const px = Number.parseFloat(el.style.fontSize);
        if (px > 0) {
          ns.sizePx = px;
          ns.sizeScale = null;
        }
      }
      if (el.style.fontFamily) {
        const fam = el.style.fontFamily.toLowerCase();
        (Object.keys(RICH_FONTS) as RichFontKey[]).forEach((k) => {
          if (fam.includes(k)) ns.font = k;
        });
      }
    }

    if (tag === 'FONT' && el.getAttribute('color')) {
      ns.color = el.getAttribute('color');
    }

    const isBlock = tag === 'P' || tag === 'DIV' || tag === 'LI';
    if (isBlock) flush();
    for (let i = 0; i < el.childNodes.length; i += 1) {
      walk(el.childNodes[i], ns);
    }
    if (isBlock) flush();
  };

  const baseStyle: StyleState = {
    bold: false,
    italic: false,
    underline: false,
    color: null,
    font: null,
    sizePx: null,
    sizeScale: null,
  };

  for (let i = 0; i < doc.body.childNodes.length; i += 1) {
    walk(doc.body.childNodes[i], baseStyle);
  }
  flush();

  const nonEmpty = paras.filter((p) => p.some((r) => r.text.trim().length > 0));
  return nonEmpty.length ? nonEmpty : plainParas();
}

export function layoutRichLines(
  measureText: (fontCss: string, text: string) => number,
  paras: RichRun[][],
  textFont: RichFontKey,
  textSize: number,
  maxW: number,
  fit = 1
): RichLine[] {
  const baseFontSize = textSize || 30;
  const scaledBase = baseFontSize * fit;
  const lines: RichLine[] = [];

  paras.forEach((para) => {
    const tokens: RichToken[] = [];
    para.forEach((run) => {
      const copy: RichRun = { ...run };
      copy._size = copy.sizePx
        ? copy.sizePx * (baseFontSize / 19) * fit
        : copy.sizeScale
          ? scaledBase * copy.sizeScale
          : scaledBase;
      copy._stack = richFontStack(copy.font, textFont);
      copy.text.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        tokens.push({ text: part, run: copy, space: /^\s+$/.test(part), w: 0 });
      });
    });

    let line: RichToken[] = [];
    let lineW = 0;
    let lineSize = scaledBase;

    const endLine = () => {
      while (line.length && line[line.length - 1].space) {
        lineW -= line[line.length - 1].w;
        line.pop();
      }
      if (line.length) lines.push({ tokens: line, w: lineW, size: lineSize });
      line = [];
      lineW = 0;
      lineSize = scaledBase;
    };

    tokens.forEach((tok) => {
      const fontCss = runFontCss(tok.run, tok.run._size ?? scaledBase, tok.run._stack ?? RICH_FONTS.spectral.stack);
      tok.w = measureText(fontCss, tok.text);

      if (tok.space) {
        if (!line.length) return;
        if (lineW + tok.w > maxW) {
          endLine();
          return;
        }
        line.push(tok);
        lineW += tok.w;
        return;
      }

      if (line.length && lineW + tok.w > maxW) endLine();

      if (tok.w > maxW) {
        let rest = tok.text;
        while (rest) {
          let take = rest;
          while (take.length > 1 && measureText(fontCss, take) > maxW - lineW) {
            take = take.slice(0, -1);
          }
          const tw = measureText(fontCss, take);
          line.push({ text: take, run: tok.run, space: false, w: tw });
          lineW += tw;
          lineSize = Math.max(lineSize, tok.run._size ?? scaledBase);
          rest = rest.slice(take.length);
          if (rest) endLine();
        }
        return;
      }

      line.push(tok);
      lineW += tok.w;
      lineSize = Math.max(lineSize, tok.run._size ?? scaledBase);
    });

    endLine();
  });

  return lines;
}
