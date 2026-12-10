import { describe, expect, it } from 'vitest';
import {
  hexToRgb,
  hslToRgb,
  isBorderPurplePixel,
  isGoldPixel,
  isOriginalCrystalColor,
  rgbToHsl,
} from '../color';
import {
  badgePos,
  createLayer,
  gemOffset,
  layerDepth01,
  layerShift,
  layersSignature,
} from '../layers';
import { layoutRichLines, plaqueRect, textBoxRect } from '../textLayout';
import { buildFinishMaps, buildHoloMaskCanvas } from '../finishMaps';
import {
  BUILT_IN_TEMPLATES,
  BUILT_IN_TEMPLATES_ALL,
  hydratePresetData,
  serializeCardState,
} from '../../storage/presets';
import { imageToPersistableSrc } from '../../utils/imageLoader';
import {
  CARD_CANVAS_H,
  CARD_CANVAS_W,
  createDefaultCardState,
  createDefaultFinish,
  createParticleZone,
} from '../../types/card';

describe('color helpers', () => {
  it('roundtrips hex -> hsl -> rgb cleanly', () => {
    const rgb = hexToRgb('#26b0a5');
    expect(rgb).toEqual({ r: 38, g: 176, b: 165 });
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    const back = hslToRgb(hsl.h, hsl.s, hsl.l);
    expect(Math.abs(back.r - rgb.r)).toBeLessThanOrEqual(2);
    expect(Math.abs(back.g - rgb.g)).toBeLessThanOrEqual(2);
    expect(Math.abs(back.b - rgb.b)).toBeLessThanOrEqual(2);
  });

  it('distinguishes metallic gold from purple frame pixels', () => {
    const gold = { r: 224, g: 178, b: 68 };
    expect(isGoldPixel(gold.r, gold.g, gold.b)).toBe(true);
    expect(isBorderPurplePixel(gold.r, gold.g, gold.b, rgbToHsl(gold.r, gold.g, gold.b))).toBe(false);

    const purple = { r: 108, g: 62, b: 142 };
    expect(isGoldPixel(purple.r, purple.g, purple.b)).toBe(false);
    expect(isBorderPurplePixel(purple.r, purple.g, purple.b, rgbToHsl(purple.r, purple.g, purple.b))).toBe(true);

    // Gray neutral pixels should never recolor
    const gray = { r: 80, g: 82, b: 84 };
    expect(isBorderPurplePixel(gray.r, gray.g, gray.b, rgbToHsl(gray.r, gray.g, gray.b))).toBe(false);
  });

  it('treats near-default crystal hex values as untinted', () => {
    expect(isOriginalCrystalColor('#26b0a5')).toBe(true);
    expect(isOriginalCrystalColor('#26b0a4')).toBe(true);
    expect(isOriginalCrystalColor('#d93829')).toBe(false);
  });
});

describe('layer parallax & gem geometry', () => {
  it('normalizes Z depth across [-15, 35] with strict clamping', () => {
    expect(layerDepth01({ z: -15 })).toBe(0);
    expect(layerDepth01({ z: 10 })).toBe(0.5);
    expect(layerDepth01({ z: 35 })).toBe(1);
    expect(layerDepth01({ z: -100 })).toBe(0);
    expect(layerDepth01({ z: 200 })).toBe(1);
  });

  it('computes parallax displacement scaled by depth, parallax factor and intensity', () => {
    const sh = layerShift({ z: 35, parallax: 1.5 }, { x: 0.5, y: -0.25, intensity: 2 });
    expect(sh.x).toBeCloseTo(-45, 5);
    expect(sh.y).toBeCloseTo(22.5, 5);
  });

  it('clamps gem offset so enlarged badges stay within card bounds', () => {
    const state = createDefaultCardState();
    state.front.crystalAtk.x = -999;
    state.front.crystalAtk.y = 999;
    state.front.crystalAtk.scale = 1.5;

    const off = gemOffset(state.front, 'atk');
    const pos = badgePos(state.front, 'atk');
    expect(off.x).toBeGreaterThan(-300);
    expect(pos.x).toBeGreaterThan(0);
    expect(pos.y).toBeLessThan(CARD_CANVAS_H);
  });

  it('changes layersSignature when visibility or white threshold toggles', () => {
    const l1 = createLayer({ name: 'BG', visible: true, removeWhite: false });
    const sigA = layersSignature([l1]);
    l1.visible = false;
    const sigB = layersSignature([l1]);
    l1.visible = true;
    l1.removeWhite = true;
    const sigC = layersSignature([l1]);
    expect(sigA).not.toBe(sigB);
    expect(sigB).not.toBe(sigC);
  });
});

describe('rich text layout & plaque bounds', () => {
  it('allows shifting 100% text box within outer plaque frame and clamps safely', () => {
    const f = createDefaultCardState().front;
    const pq = plaqueRect(1);
    const centered = textBoxRect(f);
    expect(centered.w).toBeCloseTo(pq.w, 1);

    const moved = textBoxRect({ ...f, textBoxX: 500, textBoxY: 500 });
    expect(moved.x + moved.w).toBeLessThanOrEqual(CARD_CANVAS_W);
    expect(moved.y + moved.h).toBeLessThanOrEqual(CARD_CANVAS_H);
    expect(moved.x).toBeGreaterThan(centered.x);
  });

  it('wraps words and splits oversized tokens to never exceed maxW', () => {
    const measure = (_css: string, text: string) => text.length * 10;
    const paras = [
      [
        {
          text: 'Poderosa habilidade especial Supercalifragilisticoespialidoso em campo',
          bold: false,
          italic: false,
          underline: false,
          color: null,
          font: null,
          sizePx: null,
          sizeScale: null,
        },
      ],
    ];
    const lines = layoutRichLines(measure, paras, 'spectral', 30, 120, 1);
    expect(lines.length).toBeGreaterThan(3);
    lines.forEach((line) => {
      expect(line.w).toBeLessThanOrEqual(120);
    });
  });
});

describe('built-in templates & serialization', () => {
  it('keeps layered templates as backup but only ships POM depth templates as active', () => {
    const caipora = BUILT_IN_TEMPLATES_ALL.find((t) => t.id === 'caipora-layered');
    const mula = BUILT_IN_TEMPLATES_ALL.find((t) => t.id === 'mula-layered');
    expect(caipora?.data.front.layers.length).toBe(5);
    expect(mula?.data.front.layers.length).toBe(5);
    expect(mula?.data.front.layers.some((l) => l.imageSrc === '/assets/presets/mula/lua.png')).toBe(true);

    expect(BUILT_IN_TEMPLATES.length).toBeGreaterThan(0);
    expect(BUILT_IN_TEMPLATES.every((t) => t.data.front.depthMode === 'depth-map')).toBe(true);
    expect(BUILT_IN_TEMPLATES.every((t) => t.data.front.depthMap?.renderMethod === 'pom')).toBe(true);
    expect(BUILT_IN_TEMPLATES.find((t) => t.id === 'caipora-layered')).toBeUndefined();
  });

  it('serializes runtime state cleanly preserving /assets URLs and stripping canvas cache', () => {
    const st = createDefaultCardState();
    const l = createLayer({ name: 'Herói', imageUrl: '/assets/presets/caipora/personagem.jpg' });
    l._proc = {} as HTMLCanvasElement;
    st.front.layers = [l];

    st.particles = [
      createParticleZone('rain', [{ x: 0.2, y: 0.1 }, { x: 0.8, y: 0.12 }], { rate: 200, spread: 0.1 }),
    ];
    const out = serializeCardState(st);
    expect(out.version).toBe(3);
    expect(out.particles?.[0].type).toBe('rain');
    expect(out.particles?.[0].rate).toBe(200);
    expect(out.particles?.[0].spread).toBe(0.1);
    expect(out.particles?.[0].burstInterval).toBe(0);
    expect(createParticleZone('embers').rate).toBe(42);
    expect(out.front.depthMode).toBe('depth-map');
    expect(out.front.depthMap?.artSrc).toBeNull();
    expect(out.front.depthMap?.normalSrc).toBeNull();
    expect(out.front.depthMap?.normalStrength).toBe(1);
    expect(out.front.layers[0].imageSrc).toBe('/assets/presets/caipora/personagem.jpg');
    expect((out.front.layers[0] as unknown as Record<string, unknown>)._proc).toBeUndefined();
    expect(out.back.bgSrc).toBe('/assets/backs/mata.webp');
  });

  it('ships the Cabeça Satânica depth-map template and serializes its config to JSON', () => {
    const depth = BUILT_IN_TEMPLATES.find((t) => t.id === 'cabeca-satanica-depth');
    expect(depth?.data.version).toBe(3);
    expect(depth?.data.front.depthMode).toBe('depth-map');
    expect(depth?.data.front.depthMap?.artSrc).toBe('/assets/presets/depth/cabeca-satanica-arte.jpg');
    expect(depth?.data.front.depthMap?.depthSrc).toBe(
      '/assets/presets/depth/cabeca-satanica-depth.jpg'
    );
    expect(depth?.data.front.depthMap?.normalSrc).toBe(
      '/assets/presets/depth/cabeca-satanica-normal.jpg'
    );
    // Standard measures frozen from the saved "Cabeça Satânica - Final" preset
    if (!depth) throw new Error('missing depth template');
    const f = depth.data.front;
    expect(f.faction).toBe('ceus');
    expect(f.borderSrc).toBe('/assets/frames/moldura-ceus.webp');
    expect(f.borderHue).toBeNull();
    expect(f.borderScale).toBe(1);
    expect(f.borderRelief).toBe(25);
    expect(f.crystalAtk.x).toBe(3);
    expect(f.crystalAtk.y).toBe(3);
    expect(f.crystalAtk.scale).toBe(1.4);
    expect(f.crystalHp.x).toBe(-3);
    expect(f.crystalHp.scale).toBe(1.4);
    expect(f.depthMap?.depthStrength).toBe(1.3);
    expect(f.depthMap?.focusPlane).toBe(1);
    expect(f.depthMap?.depthSmoothing).toBe(0.5);
    expect(f.finish.varnishIntensity).toBe(1);
    expect(f.finish.varnishRoughness).toBe(0.15);
    const defState = createDefaultCardState();
    const def = defState.front;
    expect(def.borderScale).toBe(1.06);
    expect(def.textSize).toBe(19);
    expect(def.crystalAtk.x).toBe(3);
    expect(def.crystalHp.x).toBe(-3);
    expect(def.depthMap.depthStrength).toBe(1.3);
    expect(def.depthMap.focusPlane).toBe(1);
    expect(defState.back.finish.reliefStrength).toBe(1);
    expect(defState.back.finish.varnishRoughness).toBe(0.36);
    const curupira = BUILT_IN_TEMPLATES.find((t) => t.id === 'curupira-depth');
    if (!curupira) throw new Error('missing curupira template');
    expect(curupira.data.front.faction).toBe('mata');
    expect(curupira.data.front.borderSrc).toBe('/assets/frames/moldura-mata.webp');
    expect(curupira.data.front.depthMap?.artSrc).toBe('/assets/presets/curupira/curupira-arte.jpg');
    expect(curupira.data.particles?.map((z) => z.type)).toEqual(['wind', 'dust']);
    const et = BUILT_IN_TEMPLATES.find((t) => t.id === 'et-varginha-depth');
    if (!et) throw new Error('missing et-varginha template');
    expect(et.data.front.faction).toBe('espaco');
    expect(et.data.front.borderSrc).toBe('/assets/frames/moldura-espaco.webp');
    expect(et.data.front.depthMap?.artSrc).toBe('/assets/presets/et-varginha/et-varginha-arte.jpg');
    expect(et.data.front.depthMap?.depthSrc).toBe('/assets/presets/et-varginha/et-varginha-depth.jpg');
    expect(et.data.front.depthMap?.normalSrc).toBe('/assets/presets/et-varginha/et-varginha-normal.jpg');
    expect(et.data.particles?.map((z) => z.type)).toEqual(['dust', 'dust']);
    // Layered templates must not leak runtime DepthMapConfig into serialized data
    for (const tpl of BUILT_IN_TEMPLATES_ALL) {
      expect(JSON.parse(JSON.stringify(tpl.data))).toEqual(tpl.data);
    }
  });
});

function makePixelMockCanvas(w = CARD_CANVAS_W, h = CARD_CANVAS_H) {
  const data = new Uint8ClampedArray(w * h * 4);
  const ctx = {
    fillStyle: '#000000',
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    clearRect: () => data.fill(0),
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    closePath: () => {},
    clip: () => {},
    fillRect: () => {
      const hex = String(ctx.fillStyle || '#000000').replace('#', '');
      const n = Number.parseInt(hex.length === 3 ? hex.replace(/(.)/g, '$1$1') : hex, 16) || 0;
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      for (let i = 0; i < data.length; i += 4) {
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    },
    drawImage: (src: { _data?: Uint8ClampedArray }) => {
      if (!src?._data) return;
      const s = src._data;
      for (let i = 0; i < data.length; i += 4) {
        if (s[i + 3] > 0) {
          data[i] = s[i];
          data[i + 1] = s[i + 1];
          data[i + 2] = s[i + 2];
          data[i + 3] = s[i + 3];
        }
      }
    },
    getImageData: () => ({ data, width: w, height: h }),
    createImageData: () => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: (id: { data: Uint8ClampedArray }) => data.set(id.data),
  };
  return {
    width: w,
    height: h,
    _data: data,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement & { _data: Uint8ClampedArray };
}

describe('finish masks, inline text sizes & hydration', () => {
  it('keeps transparent pixels at zero in frame-and-gems, subject-layers, and frame-only holo masks', () => {
    const border = makePixelMockCanvas();
    // Single bright gold pixel at (10, 10); pixel (0, 0) stays transparent (alpha = 0).
    const px = 10 * CARD_CANVAS_W * 4 + 10 * 4;
    border._data[px] = 230;
    border._data[px + 1] = 190;
    border._data[px + 2] = 70;
    border._data[px + 3] = 255;

    const composite = makePixelMockCanvas();
    const varnish = makePixelMockCanvas();
    const relief = makePixelMockCanvas();

    buildFinishMaps({
      varnishCanvas: varnish,
      reliefCanvas: relief,
      finish: createDefaultFinish({ zone: 'frame-and-gems', varnishIntensity: 1, reliefStrength: 1 }),
      side: 'front',
      compositeCanvas: composite,
      borderOnlyCanvas: border,
    });
    expect(varnish._data[0]).toBe(0);
    expect(relief._data[0]).toBe(0);
    expect(varnish._data[px]).toBe(255);

    buildFinishMaps({
      varnishCanvas: varnish,
      reliefCanvas: relief,
      finish: createDefaultFinish({ zone: 'subject-layers', varnishIntensity: 1, reliefStrength: 1 }),
      side: 'front',
      compositeCanvas: composite,
      layers: [],
      layerCanvases: [],
    });
    expect(varnish._data[0]).toBe(0);

    const holoMask = makePixelMockCanvas();
    buildHoloMaskCanvas({
      maskCanvas: holoMask,
      mode: 'frame-only',
      borderOnlyCanvas: border,
      compositeCanvas: composite,
      borderScale: 1,
      hasBorderImage: true,
    });
    expect(holoMask._data[0]).toBe(0);
    expect(holoMask._data[px]).toBeGreaterThan(200);
  });

  it('scales inline sizePx relative to the 19px default textSize', () => {
    const measure = (_css: string, text: string) => text.length * 8;
    const lines = layoutRichLines(
      measure,
      [
        [
          {
            text: 'Grande',
            bold: false,
            italic: false,
            underline: false,
            color: null,
            font: null,
            sizePx: 22,
            sizeScale: null,
          },
        ],
      ],
      'spectral',
      19,
      300,
      1
    );
    expect(lines[0].tokens[0].run._size).toBeCloseTo(22, 5);
  });

  it('hydrates v3 presets safely, migrating legacy titleColor and stripping dead blob URLs', async () => {
    const base = serializeCardState(createDefaultCardState());
    base.front.titleColor = '#f5d67b';
    base.front.finish.customMaskUrl = 'blob:http://localhost/dead';
    base.front.depthMap!.artSrc = 'blob:http://localhost/dead-art';
    base.particles = [
      {
        ...createParticleZone('embers', [{ x: -0.5, y: 2.0 }], {
          rate: 999,
          intensity: 9,
          tint: 'bad-color',
          burstCount: 999,
        }),
      },
    ];
    const hydrated = await hydratePresetData(base);
    expect(hydrated.front.titleColor).toBe('#33200a');
    expect(hydrated.front.finish.customMaskUrl).toBeUndefined();
    expect(hydrated.front.depthMap.artUrl).toBeUndefined();
    expect(hydrated.particles[0].points[0]).toEqual({ x: 0, y: 1 });
    expect(hydrated.particles[0].rate).toBe(400);
    expect(hydrated.particles[0].intensity).toBe(2);
    expect(hydrated.particles[0].tint).toBe('#ffffff');
    expect(hydrated.particles[0].burstCount).toBe(120);
    expect(imageToPersistableSrc(null, 'blob:http://localhost/dead')).toBeNull();

    const dropletsZone = createParticleZone('droplets', [{ x: 0.3, y: 0.2 }, { x: 0.7, y: 0.25 }], {
      useDepthMap: true,
      depth: 0.42,
      depthFeather: 0.08,
    });
    expect(dropletsZone.rate).toBe(26);
    expect(dropletsZone.spread).toBe(0.14);
    expect(dropletsZone.useDepthMap).toBe(true);
    base.particles = [dropletsZone, { ...dropletsZone, id: 'clamped', depth: 5, depthFeather: -1 }];
    const hydratedDrops = await hydratePresetData(base);
    expect(hydratedDrops.particles[0].type).toBe('droplets');
    expect(hydratedDrops.particles[0].spread).toBe(0.14);
    expect(hydratedDrops.particles[0].depth).toBeCloseTo(0.42, 5);
    expect(hydratedDrops.particles[1].depth).toBe(1);
    expect(hydratedDrops.particles[1].depthFeather).toBe(0);
  });
});
