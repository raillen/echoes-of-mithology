import {
  DEFAULT_BORDER_URL,
  FACTIONS,
  PARTICLE_DEFAULT_RATES,
  createDefaultCardState,
  createDefaultDepthMap,
  createDefaultFinish,
  createParticleZone,
  type CardLayer,
  type CardState,
  type DepthMapConfig,
  type FinishConfig,
  type SavedPresetRecord,
  type SerializedDepthMap,
  type SerializedLayer,
  type SerializedPresetData,
} from '../types/card';
import { createLayer } from '../core/layers';
import { imageToPersistableSrc, loadImageFromUrl } from '../utils/imageLoader';

export interface BuiltInTemplate {
  id: string;
  name: string;
  badge: string;
  description: string;
  data: SerializedPresetData;
}

export function serializeDepthMap(dm: DepthMapConfig): SerializedDepthMap {
  return {
    artName: dm.artName,
    artSrc: imageToPersistableSrc(dm.artImage, dm.artUrl, 1024),
    depthName: dm.depthName,
    depthSrc: imageToPersistableSrc(dm.depthImage, dm.depthUrl, 1024),
    normalName: dm.normalName,
    normalSrc: imageToPersistableSrc(dm.normalImage, dm.normalUrl, 1024),
    normalStrength: dm.normalStrength,
    invertDepth: dm.invertDepth,
    renderMethod: dm.renderMethod,
    depthStrength: dm.depthStrength,
    focusPlane: dm.focusPlane,
    depthSmoothing: dm.depthSmoothing,
    relightStrength: dm.relightStrength,
    depthAtmosphere: dm.depthAtmosphere,
    idleSway: dm.idleSway,
    scale: dm.scale,
    offsetX: dm.offsetX,
    offsetY: dm.offsetY,
  };
}

const EMPTY_SERIALIZED_DEPTH_MAP: SerializedDepthMap = serializeDepthMap(createDefaultDepthMap());

function serializeFinish(f: FinishConfig): Omit<FinishConfig, 'customMaskImage'> & { customMaskSrc: string | null } {
  const safeUrl = f.customMaskUrl && !f.customMaskUrl.startsWith('blob:') ? f.customMaskUrl : undefined;
  return {
    enabled: f.enabled,
    zone: f.zone,
    reliefStrength: f.reliefStrength,
    varnishIntensity: f.varnishIntensity,
    varnishRoughness: f.varnishRoughness,
    customMaskName: f.customMaskName,
    customMaskUrl: safeUrl,
    customMaskSrc: imageToPersistableSrc(f.customMaskImage, safeUrl, 800),
  };
}

export function serializeCardState(state: CardState): SerializedPresetData {
  const { front, back, holo, stage } = state;

  const layers: SerializedLayer[] = front.layers.map((l) => ({
    id: l.id,
    name: l.name,
    visible: l.visible,
    imageName: l.imageName,
    imageSrc: imageToPersistableSrc(l.image, l.imageUrl, 960),
    removeWhite: l.removeWhite,
    whiteThreshold: l.whiteThreshold,
    z: l.z,
    parallax: l.parallax,
    x: l.x,
    y: l.y,
    scale: l.scale,
    opacity: l.opacity,
    blendMode: l.blendMode,
    animMode: l.animMode,
    animIntensity: l.animIntensity,
  }));

  return {
    version: 3,
    particles: (state.particles ?? []).map((z) => ({
      ...z,
      points: z.points.map((p) => ({ x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 })),
    })),
    front: {
      depthMode: front.depthMode,
      title: front.title,
      faction: front.faction,
      type: front.type,
      text: front.text,
      textHtml: front.textHtml,
      cost: front.cost,
      atk: front.atk,
      hp: front.hp,
      titleColor: front.titleColor,
      textSize: front.textSize,
      textFont: front.textFont,
      textColor: front.textColor,
      textBoxX: front.textBoxX,
      textBoxY: front.textBoxY,
      textBoxW: front.textBoxW,
      textBoxH: front.textBoxH,
      bgColor: front.bgColor,
      borderName: front.borderName,
      borderUrl: front.borderUrl,
      borderSrc: imageToPersistableSrc(front.borderImage, front.borderUrl, 1000),
      borderOpacity: front.borderOpacity,
      borderScale: front.borderScale,
      borderRelief: front.borderRelief,
      borderHue: front.borderHue,
      crystalAtk: {
        enabled: front.crystalAtk.enabled,
        color: front.crystalAtk.color,
        imageName: front.crystalAtk.imageName,
        imageUrl: front.crystalAtk.imageUrl,
        imageSrc: imageToPersistableSrc(front.crystalAtk.image, front.crystalAtk.imageUrl, 512),
        x: front.crystalAtk.x,
        y: front.crystalAtk.y,
        scale: front.crystalAtk.scale,
      },
      crystalHp: {
        enabled: front.crystalHp.enabled,
        color: front.crystalHp.color,
        imageName: front.crystalHp.imageName,
        imageUrl: front.crystalHp.imageUrl,
        imageSrc: imageToPersistableSrc(front.crystalHp.image, front.crystalHp.imageUrl, 512),
        x: front.crystalHp.x,
        y: front.crystalHp.y,
        scale: front.crystalHp.scale,
      },
      layers,
      parallax: front.parallax,
      parallaxIdle: front.parallaxIdle,
      depthMap: serializeDepthMap(front.depthMap),
      finish: serializeFinish(front.finish),
    },
    back: {
      bgColor: back.bgColor,
      bgName: back.bgName,
      bgUrl: back.bgUrl,
      bgSrc: imageToPersistableSrc(back.bgImage, back.bgUrl, 1000),
      bgScale: back.bgScale,
      finish: serializeFinish(back.finish),
    },
    holo: { ...holo },
    stage: { ...stage },
  };
}

async function safeLoad(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return null;
  try {
    return await loadImageFromUrl(src);
  } catch {
    return null;
  }
}

export async function hydratePresetData(raw: SerializedPresetData): Promise<CardState> {
  const base = createDefaultCardState();
  const f = raw.front;
  const b = raw.back;

  const [
    borderImg,
    atkImg,
    hpImg,
    frontMaskImg,
    backImg,
    backMaskImg,
    layerImgs,
    depthArtImg,
    depthMapImg,
    normalMapImg,
  ] = await Promise.all([
    safeLoad(f.borderSrc),
    safeLoad(f.crystalAtk?.imageSrc),
    safeLoad(f.crystalHp?.imageSrc),
    safeLoad(f.finish?.customMaskSrc),
    safeLoad(b.bgSrc),
    safeLoad(b.finish?.customMaskSrc),
    Promise.all((f.layers ?? []).map((l) => safeLoad(l.imageSrc))),
    safeLoad(f.depthMap?.artSrc),
    safeLoad(f.depthMap?.depthSrc),
    safeLoad(f.depthMap?.normalSrc),
  ]);

  const layers: CardLayer[] = (f.layers ?? []).map((sl, idx) =>
    createLayer(
      {
        id: sl.id || `L-${idx + 1}`,
        name: sl.name,
        visible: sl.visible ?? true,
        image: layerImgs[idx],
        imageName: sl.imageName,
        imageUrl: sl.imageSrc ?? undefined,
        removeWhite: !!sl.removeWhite,
        whiteThreshold: sl.whiteThreshold ?? 196,
        z: sl.z ?? 0,
        parallax: sl.parallax ?? 1,
        x: sl.x ?? 0,
        y: sl.y ?? 0,
        scale: sl.scale ?? 1,
        opacity: sl.opacity ?? 1,
        blendMode: sl.blendMode ?? 'source-over',
        animMode: sl.animMode ?? 'none',
        animIntensity: sl.animIntensity ?? 0.45,
      },
      idx
    )
  );

  const cleanUrl = (src: string | null | undefined) =>
    src && !src.startsWith('blob:') ? src : undefined;
  const hydrateFinish = (
    rawFinish: Partial<FinishConfig> & { customMaskSrc?: string | null } | undefined,
    maskImg: HTMLImageElement | null
  ): FinishConfig => {
    const { customMaskSrc: _ignored, ...rest } = rawFinish ?? {};
    return createDefaultFinish({
      ...rest,
      customMaskImage: maskImg,
      customMaskUrl: maskImg ? cleanUrl(rawFinish?.customMaskSrc ?? rawFinish?.customMaskUrl) : undefined,
    });
  };

  return {
    front: {
      ...base.front,
      // Layers mode deactivated: always hydrate as POM depth-map (layer data kept in state as backup).
      depthMode: 'depth-map',
      title: f.title ?? base.front.title,
      faction: f.faction ?? base.front.faction,
      type: f.type ?? base.front.type,
      text: f.text ?? '',
      textHtml: f.textHtml ?? '',
      cost: f.cost ?? '',
      atk: f.atk ?? '',
      hp: f.hp ?? '',
      // Legacy default #f5d67b was previously clamped to #33200a for the gold banner.
      titleColor:
        f.titleColor && f.titleColor.toLowerCase() !== '#f5d67b' ? f.titleColor : '#33200a',
      textSize: f.textSize ?? 30,
      textFont: f.textFont ?? 'spectral',
      textColor: f.textColor ?? '#3a2a14',
      textBoxX: f.textBoxX ?? 0,
      textBoxY: f.textBoxY ?? 0,
      textBoxW: f.textBoxW ?? 100,
      textBoxH: f.textBoxH ?? 100,
      bgColor: f.bgColor ?? '#173d24',
      borderImage: borderImg,
      borderName: f.borderName ?? '',
      borderUrl: borderImg ? cleanUrl(f.borderSrc) : undefined,
      borderOpacity: f.borderOpacity ?? 1,
      borderScale: f.borderScale ?? 1,
      borderRelief: f.borderRelief ?? 14,
      borderHue: f.borderHue ?? null,
      crystalAtk: {
        enabled: f.crystalAtk?.enabled ?? true,
        color: f.crystalAtk?.color ?? '#26b0a5',
        image: atkImg,
        imageName: f.crystalAtk?.imageName ?? '',
        imageUrl: atkImg ? cleanUrl(f.crystalAtk?.imageSrc) : undefined,
        x: f.crystalAtk?.x ?? 0,
        y: f.crystalAtk?.y ?? 0,
        scale: f.crystalAtk?.scale ?? 1,
      },
      crystalHp: {
        enabled: f.crystalHp?.enabled ?? true,
        color: f.crystalHp?.color ?? '#26b0a5',
        image: hpImg,
        imageName: f.crystalHp?.imageName ?? '',
        imageUrl: hpImg ? cleanUrl(f.crystalHp?.imageSrc) : undefined,
        x: f.crystalHp?.x ?? 0,
        y: f.crystalHp?.y ?? 0,
        scale: f.crystalHp?.scale ?? 1,
      },
      layers,
      parallax: f.parallax ?? 1,
      parallaxIdle: f.parallaxIdle ?? true,
      depthMap: {
        ...createDefaultDepthMap(),
        ...(f.depthMap ?? {}),
        artImage: depthArtImg,
        artUrl: depthArtImg ? cleanUrl(f.depthMap?.artSrc) : undefined,
        depthImage: depthMapImg,
        depthUrl: depthMapImg ? cleanUrl(f.depthMap?.depthSrc) : undefined,
        normalImage: normalMapImg,
        normalUrl: normalMapImg ? cleanUrl(f.depthMap?.normalSrc) : undefined,
      },
      finish: hydrateFinish(f.finish, frontMaskImg),
    },
    back: {
      bgColor: b.bgColor ?? '#173d24',
      bgImage: backImg,
      bgName: b.bgName ?? '',
      bgUrl: backImg ? cleanUrl(b.bgSrc) : undefined,
      bgScale: b.bgScale ?? 1,
      finish: hydrateFinish(b.finish, backMaskImg),
    },
    holo: {
      ...base.holo,
      ...raw.holo,
    },
    stage: {
      ...base.stage,
      ...raw.stage,
    },
    particles: (raw.particles ?? [])
      .filter(
        (z) =>
          z &&
          z.type in PARTICLE_DEFAULT_RATES &&
          Array.isArray(z.points) &&
          z.points.length >= 1
      )
      .slice(0, 6)
      .map((z, i) => {
        const base = createParticleZone(z.type, [], { id: z.id || `pz-${i}` });
        const num = (v: number | undefined, lo: number, hi: number, fallback: number) =>
          Math.min(hi, Math.max(lo, Number.isFinite(v) ? (v as number) : fallback));
        return {
          ...base,
          type: z.type,
          points: z.points
            .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
            .map((p) => ({ x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) })),
          intensity: num(z.intensity, 0, 2, 1),
          size: num(z.size, 0.5, 2.5, 1),
          speed: num(z.speed, 0.2, 3, 1),
          enabled: z.enabled !== false,
          rate: num(z.rate, 0, 400, base.rate),
          spread: num(z.spread, 0, 0.4, base.spread),
          dirSpread: num(z.dirSpread, 0, 1, base.dirSpread),
          lifetime: num(z.lifetime, 0.3, 3, 1),
          gravity: num(z.gravity, -1, 1, 0),
          drag: num(z.drag, 0, 2, 0),
          alpha: num(z.alpha, 0, 1.5, 1),
          burstInterval: num(z.burstInterval, 0, 6, 0),
          burstCount: Math.round(num(z.burstCount, 1, 120, 24)),
          tint: typeof z.tint === 'string' && /^#[0-9a-f]{6}$/i.test(z.tint) ? z.tint : '#ffffff',
          useDepthMap: !!z.useDepthMap,
          depth: num(z.depth, 0, 1, 0.55),
          depthFeather: num(z.depthFeather, 0, 0.25, 0.06),
        };
      }),
  };
}

// =========================================================================
// Built-in Layered Presets
// =========================================================================

const caiporaBase = createDefaultCardState();

// Backup archive: every built-in template, including the deactivated layered ones.
export const BUILT_IN_TEMPLATES_ALL: BuiltInTemplate[] = [
  {
    id: 'caipora-layered',
    name: 'Caipora — 5 Camadas',
    badge: 'Mata',
    description: 'Rio ao pôr do sol, selva em paralaxe, Caipora animada e folhagens em primeiro plano.',
    data: {
      version: 2,
      front: {
        ...caiporaBase.front,
        depthMode: 'layers',
        borderSrc: DEFAULT_BORDER_URL,
        crystalAtk: { ...caiporaBase.front.crystalAtk, imageSrc: null },
        crystalHp: { ...caiporaBase.front.crystalHp, imageSrc: null },
        layers: [
          {
            id: 'caipora-1',
            name: 'Fundo distante (Rio)',
            visible: true,
            imageName: 'fundo.jpg',
            imageSrc: '/assets/presets/caipora/fundo.jpg',
            removeWhite: false,
            whiteThreshold: 196,
            z: -15,
            parallax: 0.35,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'none',
            animIntensity: 0.35,
          },
          {
            id: 'caipora-2',
            name: 'Meio — Selva',
            visible: true,
            imageName: 'meio.jpg',
            imageSrc: '/assets/presets/caipora/meio.jpg',
            removeWhite: true,
            whiteThreshold: 196,
            z: -5,
            parallax: 0.65,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'none',
            animIntensity: 0.35,
          },
          {
            id: 'caipora-3',
            name: 'Personagem — Caipora',
            visible: true,
            imageName: 'personagem.jpg',
            imageSrc: '/assets/presets/caipora/personagem.jpg',
            removeWhite: true,
            whiteThreshold: 196,
            z: 6,
            parallax: 1.05,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'breath',
            animIntensity: 0.45,
          },
          {
            id: 'caipora-4',
            name: 'Primeiro plano — Galho topo',
            visible: true,
            imageName: 'topo.png',
            imageSrc: '/assets/presets/caipora/topo.png',
            removeWhite: false,
            whiteThreshold: 196,
            z: 16,
            parallax: 1.4,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'wave',
            animIntensity: 0.3,
          },
          {
            id: 'caipora-5',
            name: 'Primeiro plano — Folhas base',
            visible: true,
            imageName: 'base.jpg',
            imageSrc: '/assets/presets/caipora/base.jpg',
            removeWhite: true,
            whiteThreshold: 196,
            z: 26,
            parallax: 1.8,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'none',
            animIntensity: 0.35,
          },
        ],
        depthMap: EMPTY_SERIALIZED_DEPTH_MAP,
        finish: { ...caiporaBase.front.finish, customMaskSrc: null },
      },
      back: {
        bgColor: FACTIONS.mata.deep,
        bgName: 'mata.webp',
        bgUrl: FACTIONS.mata.backAsset,
        bgSrc: FACTIONS.mata.backAsset,
        bgScale: 1,
        finish: { ...caiporaBase.back.finish, customMaskSrc: null },
      },
      holo: { ...caiporaBase.holo, style: 'rainbow', maskMode: 'art-only', intensity: 0.65 },
    },
  },
  {
    id: 'mula-layered',
    name: 'Mula-sem-Cabeça — 5 Camadas',
    badge: 'Cidade / Noite',
    description: 'Estrada noturna, lua cheia posicionada no céu, rastros em brasa e galho em primeiro plano.',
    data: {
      version: 2,
      front: {
        ...caiporaBase.front,
        depthMode: 'layers',
        title: 'Mula-sem-Cabeça',
        faction: 'cidade',
        type: 'Assombração ígnea',
        text: 'Atropelar: quando ataca, deixa um rastro de brasas pela fileira causando 2 de dano ao final do turno.',
        textHtml: '',
        cost: '5',
        atk: '6',
        hp: '4',
        bgColor: '#29120e',
        borderSrc: DEFAULT_BORDER_URL,
        borderHue: 18,
        borderRelief: 16,
        crystalAtk: { ...caiporaBase.front.crystalAtk, color: '#e67e22', imageSrc: null },
        crystalHp: { ...caiporaBase.front.crystalHp, color: '#c0392b', imageSrc: null },
        layers: [
          {
            id: 'mula-1',
            name: 'Céu e Estrada Noturna',
            visible: true,
            imageName: 'fundo.webp',
            imageSrc: '/assets/presets/mula/fundo.webp',
            removeWhite: false,
            whiteThreshold: 196,
            z: -15,
            parallax: 0.25,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'none',
            animIntensity: 0.3,
          },
          {
            id: 'mula-2',
            name: 'Lua Cheia',
            visible: true,
            imageName: 'lua.png',
            imageSrc: '/assets/presets/mula/lua.png',
            removeWhite: false,
            whiteThreshold: 196,
            z: -8,
            parallax: 0.4,
            x: 31,
            y: -38,
            scale: 0.088,
            opacity: 1,
            blendMode: 'screen',
            animMode: 'none',
            animIntensity: 0.2,
          },
          {
            id: 'mula-3',
            name: 'Brasas na Estrada',
            visible: true,
            imageName: 'estrada.png',
            imageSrc: '/assets/presets/mula/estrada.png',
            removeWhite: false,
            whiteThreshold: 196,
            z: 2,
            parallax: 0.85,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'wave',
            animIntensity: 0.28,
          },
          {
            id: 'mula-4',
            name: 'Personagem — Mula em Chamas',
            visible: true,
            imageName: 'personagem.png',
            imageSrc: '/assets/presets/mula/personagem.png',
            removeWhite: false,
            whiteThreshold: 196,
            z: 11,
            parallax: 1.2,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'breath',
            animIntensity: 0.5,
          },
          {
            id: 'mula-5',
            name: 'Primeiro plano — Galho',
            visible: true,
            imageName: 'galho.png',
            imageSrc: '/assets/presets/mula/galho.png',
            removeWhite: false,
            whiteThreshold: 196,
            z: 26,
            parallax: 1.7,
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            blendMode: 'source-over',
            animMode: 'wave',
            animIntensity: 0.35,
          },
        ],
        finish: {
          ...caiporaBase.front.finish,
          zone: 'gold-accents',
          reliefStrength: 0.65,
          varnishIntensity: 0.86,
          varnishRoughness: 0.08,
          customMaskSrc: null,
        },
        depthMap: EMPTY_SERIALIZED_DEPTH_MAP,
      },
      back: {
        bgColor: FACTIONS.cidade.deep,
        bgName: 'cidade.webp',
        bgUrl: FACTIONS.cidade.backAsset,
        bgSrc: FACTIONS.cidade.backAsset,
        bgScale: 1,
        finish: { ...caiporaBase.back.finish, zone: 'gold-accents', customMaskSrc: null },
      },
      holo: {
        ...caiporaBase.holo,
        style: 'etched-gold',
        maskMode: 'art-only',
        intensity: 0.72,
        patternScale: 1.05,
        speed: 1.1,
        tintColor: '#ffdfb0',
      },
    },
  },
  {
    id: 'blank-layered',
    name: 'Carta Limpa (Em Camadas)',
    badge: 'Base',
    description: 'Estrutura pronta com moldura e verso limpo para montar uma carta do zero.',
    data: {
      version: 2,
      front: {
        ...caiporaBase.front,
        depthMode: 'layers',
        title: 'Nova Lenda',
        faction: 'aguas',
        type: 'Criatura',
        text: 'Descreva aqui os efeitos e habilidades desta carta.',
        textHtml: '',
        cost: '2',
        atk: '3',
        hp: '4',
        bgColor: FACTIONS.aguas.deep,
        borderSrc: DEFAULT_BORDER_URL,
        borderHue: 195,
        crystalAtk: { ...caiporaBase.front.crystalAtk, imageSrc: null },
        crystalHp: { ...caiporaBase.front.crystalHp, imageSrc: null },
        layers: [],
        depthMap: EMPTY_SERIALIZED_DEPTH_MAP,
        finish: { ...caiporaBase.front.finish, customMaskSrc: null },
      },
      back: {
        bgColor: FACTIONS.aguas.deep,
        bgName: 'aguas.webp',
        bgUrl: FACTIONS.aguas.backAsset,
        bgSrc: FACTIONS.aguas.backAsset,
        bgScale: 1,
        finish: { ...caiporaBase.back.finish, customMaskSrc: null },
      },
      holo: { ...caiporaBase.holo, enabled: false },
    },
  },
  {
    id: 'cabeca-satanica-depth',
    name: 'Cabeça Satânica — Depth Map 3D',
    badge: 'Depth Map',
    description: 'Imagem única + profundidade POM, normais e reluzir por luz.',
    data: {
      version: 3,
      front: {
        ...caiporaBase.front,
        depthMode: 'depth-map',
        title: 'Cabeça Satânica',
        faction: 'ceus',
        type: 'Assombração ígnea',
        text: 'Maldição da lua cheia: ao inclinar a carta, o demônio avança sobre a vila enquanto o fugitivo corre pela rua de pedra.',
        textHtml: '',
        cost: '6',
        atk: '7',
        hp: '6',
        bgColor: '#1b1433',
        borderSrc: '/assets/frames/moldura-ceus.webp',
        borderHue: null,
        borderScale: 1,
        borderRelief: 25,
        crystalAtk: { ...caiporaBase.front.crystalAtk, color: '#e74c3c', imageSrc: null },
        crystalHp: { ...caiporaBase.front.crystalHp, color: '#f39c12', imageSrc: null },
        layers: [],
        depthMap: {
          artName: 'cabeca-satanica-arte.jpg',
          artSrc: '/assets/presets/depth/cabeca-satanica-arte.jpg',
          depthName: 'cabeca-satanica-depth.jpg',
          depthSrc: '/assets/presets/depth/cabeca-satanica-depth.jpg',
          normalName: 'cabeca-satanica-normal.jpg',
          normalSrc: '/assets/presets/depth/cabeca-satanica-normal.jpg',
          normalStrength: 1,
          invertDepth: false,
          renderMethod: 'pom',
          depthStrength: 1.3,
          focusPlane: 1,
          depthSmoothing: 0.5,
          relightStrength: 0.5,
          depthAtmosphere: 0.4,
          idleSway: true,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        },
        finish: {
          ...caiporaBase.front.finish,
          zone: 'gold-accents',
          reliefStrength: 0.6,
          varnishIntensity: 1,
          varnishRoughness: 0.15,
          customMaskSrc: null,
        },
      },
      back: {
        bgColor: FACTIONS.ceus.deep,
        bgName: 'ceus.webp',
        bgUrl: FACTIONS.ceus.backAsset,
        bgSrc: FACTIONS.ceus.backAsset,
        bgScale: 1,
        finish: { ...caiporaBase.back.finish, zone: 'back-emblem', customMaskSrc: null },
      },
      holo: {
        ...caiporaBase.holo,
        style: 'arcane-wave',
        maskMode: 'art-only',
        intensity: 0.7,
        patternScale: 1.1,
        speed: 1,
        tintColor: '#ffb3a0',
      },
      particles: [
        createParticleZone(
          'embers',
          [
            { x: 0.12, y: 0.78 },
            { x: 0.32, y: 0.7 },
            { x: 0.52, y: 0.74 },
            { x: 0.72, y: 0.68 },
            { x: 0.9, y: 0.72 },
          ],
          { id: 'cabeca-embers', intensity: 1.1, spread: 0.03, dirSpread: 0.2 }
        ),
        createParticleZone(
          'lightning',
          [
            { x: 0.58, y: 0.05 },
            { x: 0.52, y: 0.18 },
            { x: 0.62, y: 0.3 },
            { x: 0.54, y: 0.44 },
          ],
          { id: 'cabeca-lightning', intensity: 0.9 }
        ),
      ],
    },
  },
  {
    id: 'curupira-depth',
    name: 'Curupira — Depth Map 3D',
    badge: 'Mata',
    description: 'Guardião da floresta em salto com arco: POM, normais, vento na mata e poeira de luz.',
    data: {
      version: 3,
      front: {
        ...caiporaBase.front,
        depthMode: 'depth-map',
        title: 'Curupira',
        faction: 'mata',
        type: 'Guardião da mata',
        text: 'Pés virados, flecha certeira: ao atacar, o Curupira confunde o alvo — ele recua 2 casas e você compra 1 carta.',
        textHtml: '',
        cost: '4',
        atk: '5',
        hp: '4',
        bgColor: '#173d24',
        borderSrc: '/assets/frames/moldura-mata.webp',
        borderHue: null,
        borderScale: 1,
        borderRelief: 25,
        crystalAtk: { ...caiporaBase.front.crystalAtk, color: '#3fae5a', imageSrc: null },
        crystalHp: { ...caiporaBase.front.crystalHp, color: '#1f7a45', imageSrc: null },
        layers: [],
        depthMap: {
          artName: 'curupira-arte.jpg',
          artSrc: '/assets/presets/curupira/curupira-arte.jpg',
          depthName: 'curupira-depth.jpg',
          depthSrc: '/assets/presets/curupira/curupira-depth.jpg',
          normalName: 'curupira-normal.jpg',
          normalSrc: '/assets/presets/curupira/curupira-normal.jpg',
          normalStrength: 1,
          invertDepth: false,
          renderMethod: 'pom',
          depthStrength: 1.3,
          focusPlane: 1,
          depthSmoothing: 0.5,
          relightStrength: 0.5,
          depthAtmosphere: 0.35,
          idleSway: true,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        },
        finish: {
          ...caiporaBase.front.finish,
          zone: 'gold-accents',
          reliefStrength: 0.6,
          varnishIntensity: 1,
          varnishRoughness: 0.15,
          customMaskSrc: null,
        },
      },
      back: {
        bgColor: FACTIONS.mata.deep,
        bgName: 'mata.webp',
        bgUrl: FACTIONS.mata.backAsset,
        bgSrc: FACTIONS.mata.backAsset,
        bgScale: 1,
        finish: { ...caiporaBase.back.finish, zone: 'back-emblem', customMaskSrc: null },
      },
      holo: {
        ...caiporaBase.holo,
        style: 'rainbow',
        maskMode: 'art-only',
        intensity: 0.65,
        patternScale: 1,
        speed: 1,
        tintColor: '#ffffff',
        sparkle: 0.9,
      },
      particles: [
        createParticleZone(
          'wind',
          [
            { x: 0.08, y: 0.62 },
            { x: 0.35, y: 0.55 },
            { x: 0.6, y: 0.6 },
            { x: 0.85, y: 0.52 },
          ],
          { id: 'curupira-wind', intensity: 1, size: 1.1 }
        ),
        createParticleZone(
          'dust',
          [
            { x: 0.2, y: 0.35 },
            { x: 0.5, y: 0.3 },
            { x: 0.8, y: 0.38 },
          ],
          { id: 'curupira-dust', intensity: 0.8 }
        ),
      ],
    },
  },
  {
    id: 'et-varginha-depth',
    name: 'ET de Varginha — Depth Map 3D',
    badge: 'Espaço',
    description: 'Avistamento no beco sob o feixe da nave: POM, normais, brilho cósmico e partículas no feixe.',
    data: {
      version: 3,
      front: {
        ...caiporaBase.front,
        depthMode: 'depth-map',
        title: 'ET de Varginha',
        faction: 'espaco',
        type: 'Visitante estelar',
        text: 'Sinal do beco: ao entrar em campo, abduz um aliado próximo sob o feixe da nave e revela a mão do oponente.',
        textHtml: '',
        cost: '5',
        atk: '4',
        hp: '6',
        bgColor: '#170f2e',
        borderSrc: '/assets/frames/moldura-espaco.webp',
        borderHue: null,
        borderScale: 1,
        borderRelief: 25,
        crystalAtk: { ...caiporaBase.front.crystalAtk, color: '#e855c9', imageSrc: null },
        crystalHp: { ...caiporaBase.front.crystalHp, color: '#8b5cf6', imageSrc: null },
        layers: [],
        depthMap: {
          artName: 'et-varginha-arte.jpg',
          artSrc: '/assets/presets/et-varginha/et-varginha-arte.jpg',
          depthName: 'et-varginha-depth.jpg',
          depthSrc: '/assets/presets/et-varginha/et-varginha-depth.jpg',
          normalName: 'et-varginha-normal.jpg',
          normalSrc: '/assets/presets/et-varginha/et-varginha-normal.jpg',
          normalStrength: 1,
          invertDepth: false,
          renderMethod: 'pom',
          depthStrength: 1.3,
          focusPlane: 1,
          depthSmoothing: 0.5,
          relightStrength: 0.55,
          depthAtmosphere: 0.38,
          idleSway: true,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        },
        finish: {
          ...caiporaBase.front.finish,
          zone: 'gold-accents',
          reliefStrength: 0.6,
          varnishIntensity: 1,
          varnishRoughness: 0.15,
          customMaskSrc: null,
        },
      },
      back: {
        bgColor: FACTIONS.espaco.deep,
        bgName: 'espaco.webp',
        bgUrl: FACTIONS.espaco.backAsset,
        bgSrc: FACTIONS.espaco.backAsset,
        bgScale: 1,
        finish: { ...caiporaBase.back.finish, zone: 'back-emblem', customMaskSrc: null },
      },
      holo: {
        ...caiporaBase.holo,
        style: 'cosmos',
        maskMode: 'art-only',
        intensity: 0.45,
        patternScale: 1.05,
        speed: 1,
        tintColor: '#ff8fe6',
        sparkle: 0.7,
      },
      particles: [
        createParticleZone(
          'dust',
          [
            { x: 0.65, y: 0.15 },
            { x: 0.58, y: 0.23 },
            { x: 0.5, y: 0.31 },
            { x: 0.44, y: 0.36 },
          ],
          {
            id: 'et-beam-dust',
            intensity: 1.15,
            size: 1.05,
            spread: 0.035,
            tint: '#ff8be6',
            alpha: 1.15,
            useDepthMap: true,
            depth: 0.55,
            depthFeather: 0.08,
          }
        ),
        createParticleZone(
          'dust',
          [
            { x: 0.15, y: 0.64 },
            { x: 0.42, y: 0.67 },
            { x: 0.78, y: 0.63 },
          ],
          {
            id: 'et-alley-mist',
            intensity: 0.65,
            size: 1.25,
            spread: 0.04,
            tint: '#c4b5fd',
            useDepthMap: true,
            depth: 0.65,
            depthFeather: 0.1,
          }
        ),
      ],
    },
  },
];

// Active templates only: POM depth-map. Layered templates above stay as backup.
export const BUILT_IN_TEMPLATES: BuiltInTemplate[] = BUILT_IN_TEMPLATES_ALL.filter(
  (tpl) => tpl.data.front.depthMode === 'depth-map'
);

// =========================================================================
// IndexedDB Storage with localStorage fallback
// =========================================================================

const DB_NAME = 'travessia-card-studio-db';
const DB_VERSION = 2;
const STORE_NAME = 'presets';
const DRAFT_STORE = 'drafts';
const DRAFT_ID = 'current';
const LS_FALLBACK_KEY = 'travessia-card-presets-v2';

function openPresetDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(DRAFT_STORE)) {
          db.createObjectStore(DRAFT_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLsFallback(): SavedPresetRecord[] {
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLsFallback(list: SavedPresetRecord[]): boolean {
  try {
    const json = JSON.stringify(list);
    window.localStorage.setItem(LS_FALLBACK_KEY, json);
    return window.localStorage.getItem(LS_FALLBACK_KEY) === json;
  } catch {
    return false;
  }
}

export async function listSavedPresets(): Promise<SavedPresetRecord[]> {
  const db = await openPresetDb();
  if (!db) return readLsFallback();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as SavedPresetRecord[]) || [];
        rows.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
        resolve(rows);
      };
      req.onerror = () => resolve(readLsFallback());
    } catch {
      resolve(readLsFallback());
    }
  });
}

export async function savePresetRecord(record: SavedPresetRecord): Promise<boolean> {
  const db = await openPresetDb();
  if (!db) {
    const list = readLsFallback().filter((p) => p.id !== record.id);
    list.unshift(record);
    return writeLsFallback(list);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deletePresetRecord(id: string): Promise<boolean> {
  const db = await openPresetDb();
  if (!db) {
    return writeLsFallback(readLsFallback().filter((p) => p.id !== id));
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export interface DraftRecord {
  id: string;
  savedAt: number;
  data: SerializedPresetData;
}

export async function loadDraftRecord(): Promise<DraftRecord | null> {
  const db = await openPresetDb();
  if (!db || !db.objectStoreNames.contains(DRAFT_STORE)) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DRAFT_STORE, 'readonly');
      const req = tx.objectStore(DRAFT_STORE).get(DRAFT_ID);
      req.onsuccess = () => resolve((req.result as DraftRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveDraftRecord(savedAt: number, data: SerializedPresetData): Promise<boolean> {
  const db = await openPresetDb();
  if (!db || !db.objectStoreNames.contains(DRAFT_STORE)) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DRAFT_STORE, 'readwrite');
      tx.objectStore(DRAFT_STORE).put({ id: DRAFT_ID, savedAt, data });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function clearDraftRecord(): Promise<void> {
  const db = await openPresetDb();
  if (!db || !db.objectStoreNames.contains(DRAFT_STORE)) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DRAFT_STORE, 'readwrite');
      tx.objectStore(DRAFT_STORE).delete(DRAFT_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
