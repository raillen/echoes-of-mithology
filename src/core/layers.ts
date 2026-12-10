import {
  BADGE_GEOMETRY,
  CARD_CANVAS_H,
  CARD_CANVAS_W,
  LAYER_MAX_SHIFT,
  type CardFrontState,
  type CardLayer,
} from '../types/card';

export interface LayerView {
  x: number;
  y: number;
  intensity?: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function layerDepth01(layer: Pick<CardLayer, 'z'> | null | undefined): number {
  const z = layer?.z != null ? Number(layer.z) : 0;
  return clamp((z + 15) / 50, 0, 1);
}

export function layerShift(
  layer: Pick<CardLayer, 'z' | 'parallax'> | null | undefined,
  view: LayerView | null | undefined
): { x: number; y: number } {
  if (!view || !layer) return { x: 0, y: 0 };
  const inten = view.intensity == null ? 1 : Number(view.intensity);
  const lp = layer.parallax == null ? 1 : Number(layer.parallax);
  const amt = LAYER_MAX_SHIFT * layerDepth01(layer) * lp * inten;
  return { x: -view.x * amt, y: -view.y * amt };
}

let layerSequence = 0;

export function createLayer(patch?: Partial<CardLayer>, indexHint = 0): CardLayer {
  layerSequence += 1;
  return {
    id: `L-${Date.now().toString(36)}-${layerSequence}`,
    name: patch?.name ?? `Camada ${indexHint + 1}`,
    visible: patch?.visible ?? true,
    image: patch?.image ?? null,
    imageName: patch?.imageName ?? '',
    imageUrl: patch?.imageUrl,
    removeWhite: patch?.removeWhite ?? false,
    whiteThreshold: patch?.whiteThreshold ?? 196,
    z: patch?.z ?? clamp(-15 + indexHint * 10, -15, 35),
    parallax: patch?.parallax ?? 1,
    x: patch?.x ?? 0,
    y: patch?.y ?? 0,
    scale: patch?.scale ?? 1,
    opacity: patch?.opacity ?? 1,
    blendMode: patch?.blendMode ?? 'source-over',
    animMode: patch?.animMode ?? 'none',
    animIntensity: patch?.animIntensity ?? 0.45,
    _proc: null,
    _procKey: '',
  };
}

export function layersSignature(layers: CardLayer[] | undefined): string {
  return (layers ?? [])
    .map((l) => {
      const srcLen = l.image?.src?.length ?? 0;
      return `${l.id}:${srcLen}:${l.visible ? 'v' : 'h'}:${l.removeWhite ? l.whiteThreshold : '-'}`;
    })
    .join('|');
}

export function badgeBasePos(which: 'atk' | 'hp'): { x: number; y: number; r: number; gr: number } {
  const baseX = Math.round(CARD_CANVAS_W * BADGE_GEOMETRY.xFrac);
  const baseY = CARD_CANVAS_H - Math.round(CARD_CANVAS_H * BADGE_GEOMETRY.yFromBottomFrac);
  const r = Math.round(CARD_CANVAS_W * 0.0613);
  const gr = r * 1.22;
  const x = which === 'atk' ? baseX : CARD_CANVAS_W - baseX;
  return { x, y: baseY, r, gr };
}

export function gemScale(front: Pick<CardFrontState, 'crystalAtk' | 'crystalHp'>, which: 'atk' | 'hp'): number {
  const raw = which === 'atk' ? front.crystalAtk.scale : front.crystalHp.scale;
  const num = Number(raw);
  if (!num || Number.isNaN(num)) return 1;
  return clamp(num, 0.5, 1.5);
}

export function gemOffset(
  front: Pick<CardFrontState, 'crystalAtk' | 'crystalHp'>,
  which: 'atk' | 'hp'
): { x: number; y: number } {
  const gem = BADGE_GEOMETRY.gems[which];
  const base = badgeBasePos(which);
  const scale = gemScale(front, which);
  const dw = (base.gr * scale) / gem.rFrac;
  const dh = dw * (gem.texH / gem.texW);
  const left = base.x - gem.cxFrac * dw;
  const top = base.y - gem.cyFrac * dh;
  const right = left + dw;
  const bottom = top + dh;
  const cfg = which === 'atk' ? front.crystalAtk : front.crystalHp;
  const ox = clamp(cfg.x || 0, -left, CARD_CANVAS_W - right);
  const oy = clamp(cfg.y || 0, -top, CARD_CANVAS_H - bottom);
  return { x: ox, y: oy };
}

export function badgePos(
  front: Pick<CardFrontState, 'crystalAtk' | 'crystalHp'>,
  which: 'atk' | 'hp'
): { x: number; y: number; r: number; gr: number; scale: number } {
  const base = badgeBasePos(which);
  const off = gemOffset(front, which);
  const scale = gemScale(front, which);
  return {
    x: base.x + off.x,
    y: base.y + off.y,
    r: base.r * scale,
    gr: base.gr * scale,
    scale,
  };
}
