export type FactionKey = 'mata' | 'aguas' | 'cidade' | 'ceus' | 'espaco';

export interface FactionMeta {
  key: FactionKey;
  label: string;
  color: string;
  deep: string;
  gold: string;
  backAsset: string;
  /** Black-on-white emblem silhouette used as relief/varnish mask over the back art. */
  symbolAsset: string;
  /** Faction front frame (bottom-anchored panel with gem sockets). */
  frameAsset: string;
}

export type FrontDepthMode = 'layers' | 'depth-map';
export type DepthRenderMethod = 'pom' | 'mesh' | 'hybrid';

export type RichFontKey = 'spectral' | 'cinzel' | 'playfair' | 'archivo' | 'caveat' | 'georgia';

export type LayerAnimMode = 'none' | 'breath' | 'wave' | 'float';
export type LayerBlendMode = 'source-over' | 'screen' | 'multiply' | 'overlay' | 'lighter';

export type HoloStyle = 'rainbow' | 'cosmos' | 'prism' | 'etched-gold' | 'arcane-wave';
export type HoloMaskMode = 'full' | 'art-only' | 'frame-only' | 'highlights';

export type FinishZoneMode =
  | 'gold-accents'
  | 'frame-and-gems'
  | 'subject-layers'
  | 'back-emblem'
  | 'luminance'
  | 'full'
  | 'custom';

export type StageEnvironmentKey = 'studio-dark' | 'studio-light' | 'arcane-dusk' | 'pure-black';

export interface FinishConfig {
  enabled: boolean;
  zone: FinishZoneMode;
  reliefStrength: number; // 0..1 micro-emboss bump
  varnishIntensity: number; // 0..1 clearcoat mask intensity
  varnishRoughness: number; // 0.04..0.45 (lower = wetter UV spot varnish)
  customMaskImage: HTMLImageElement | null;
  customMaskName: string;
  customMaskUrl?: string;
}

export interface CardLayer {
  id: string;
  name: string;
  visible: boolean;
  image: HTMLImageElement | null;
  imageName: string;
  imageUrl?: string;
  removeWhite: boolean;
  whiteThreshold: number; // 160..238 default 196
  z: number; // -15..35
  parallax: number; // 0..2
  x: number; // -50..50 (% of card)
  y: number; // -50..50 (% of card)
  scale: number; // 0.05..2.5
  opacity: number; // 0..1
  blendMode: LayerBlendMode;
  animMode: LayerAnimMode;
  animIntensity: number; // 0..1
  // Runtime canvas cache (never persisted)
  _proc?: HTMLCanvasElement | null;
  _procKey?: string;
}

export interface DepthMapConfig {
  artImage: HTMLImageElement | null;
  artName: string;
  artUrl?: string;
  depthImage: HTMLImageElement | null;
  depthName: string;
  depthUrl?: string;
  normalImage: HTMLImageElement | null;
  normalName: string;
  normalUrl?: string;
  normalStrength: number; // 0..2.5 tangent-space normal map intensity
  invertDepth: boolean;
  renderMethod: DepthRenderMethod;
  depthStrength: number; // 0..2
  focusPlane: number; // 0..1
  depthSmoothing: number; // 0..4 px blur
  relightStrength: number; // 0..1
  depthAtmosphere: number; // 0..1
  idleSway: boolean;
  scale: number; // 0.5..2
  offsetX: number; // -50..50
  offsetY: number; // -50..50
  previewDepthOnly: boolean;
  previewNormalOnly: boolean;
}

export interface CrystalSideConfig {
  enabled: boolean;
  color: string;
  image: HTMLImageElement | null;
  imageName: string;
  imageUrl?: string;
  x: number;
  y: number;
  scale: number;
}

export interface CardFrontState {
  depthMode: FrontDepthMode;
  title: string;
  faction: FactionKey;
  type: string;
  text: string;
  textHtml: string;
  cost: string;
  atk: string;
  hp: string;
  titleColor: string;
  textSize: number;
  textFont: RichFontKey;
  textColor: string;
  textBoxX: number;
  textBoxY: number;
  textBoxW: number;
  textBoxH: number;
  bgColor: string;
  borderImage: HTMLImageElement | null;
  borderName: string;
  borderUrl?: string;
  borderOpacity: number;
  borderScale: number;
  borderRelief: number; // 0..40 mesh elevation
  borderHue: number | null;
  crystalAtk: CrystalSideConfig;
  crystalHp: CrystalSideConfig;
  layers: CardLayer[];
  parallax: number;
  parallaxIdle: boolean;
  depthMap: DepthMapConfig;
  finish: FinishConfig;
}

export interface CardBackState {
  bgColor: string;
  bgImage: HTMLImageElement | null;
  bgName: string;
  bgUrl?: string;
  bgScale: number;
  finish: FinishConfig;
}

export interface HoloConfig {
  enabled: boolean;
  style: HoloStyle;
  maskMode: HoloMaskMode;
  intensity: number; // 0..1.5
  patternScale: number; // 0.5..2.5
  speed: number; // 0..2
  tintColor: string;
  backEnabled: boolean;
  sparkle: number; // 0..2 micro-glitter grain strength
}

export interface StageConfig {
  environment: StageEnvironmentKey;
  showPedestal: boolean;
  showStars: boolean;
  lightAngleDeg: number; // -180..180
  exposure: number; // 0.6..1.8
  depthExplode: number; // 0..1 spreads layers in Z
  inspectFinishMask: boolean;
}

export type ParticleEffectType = 'embers' | 'rain' | 'droplets' | 'wind' | 'lightning' | 'dust';

export interface ParticleZone {
  id: string;
  type: ParticleEffectType;
  /** Spline control points as fractions of the card canvas (0..1, y from top). */
  points: Array<{ x: number; y: number }>;
  intensity: number; // 0..2 master gain (rate multiplier)
  size: number; // 0.5..2.5 sprite size multiplier
  speed: number; // 0.2..3 velocity multiplier
  enabled: boolean;
  rate: number; // particles/sec at intensity 1 (continuous mode)
  spread: number; // 0..0.4 spawn dispersion radius (card fraction)
  dirSpread: number; // 0..1 velocity direction randomization (±90° at 1)
  lifetime: number; // 0.3..3 life multiplier
  gravity: number; // -1..1 extra vertical acceleration
  drag: number; // 0..2 velocity damping per second
  alpha: number; // 0..1.5 opacity multiplier
  burstInterval: number; // seconds between bursts (0 = continuous rate mode)
  burstCount: number; // particles emitted per burst
  tint: string; // hex color multiplier ('#ffffff' = neutral)
  useDepthMap: boolean; // occlude & parallax particles using the artwork's depth map
  depth: number; // 0 (far background) .. 1 (foreground) depth plane
  depthFeather: number; // 0..0.25 edge transition softness around depth cutoff
}

export const PARTICLE_DEFAULT_RATES: Record<ParticleEffectType, number> = {
  embers: 42,
  rain: 130,
  droplets: 26,
  wind: 30,
  lightning: 0,
  dust: 22,
};

export function createParticleZone(
  type: ParticleEffectType,
  points: Array<{ x: number; y: number }> = [],
  overrides?: Partial<ParticleZone>
): ParticleZone {
  return {
    id: `pz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    points,
    intensity: 1,
    size: 1,
    speed: 1,
    enabled: true,
    rate: PARTICLE_DEFAULT_RATES[type],
    spread: type === 'droplets' ? 0.14 : 0.02,
    dirSpread: 0.15,
    lifetime: 1,
    gravity: 0,
    drag: 0,
    alpha: 1,
    burstInterval: 0,
    burstCount: 24,
    tint: '#ffffff',
    useDepthMap: false,
    depth: 0.55,
    depthFeather: 0.06,
    ...overrides,
  };
}

export const PARTICLE_EFFECT_TYPES: Array<{
  key: ParticleEffectType;
  label: string;
  description: string;
  color: string;
}> = [
  { key: 'embers', label: 'Faíscas de fogo', description: 'Brasas sobem tremulando e se apagam', color: '#ff9a3c' },
  { key: 'rain', label: 'Chuva', description: 'Gotas caem em diagonal pelo caminho', color: '#7db8ff' },
  { key: 'droplets', label: 'Gotículas de chuva', description: 'Gotas grudam e escorrem pelo vidro da carta', color: '#9ad9ff' },
  { key: 'wind', label: 'Vento / folhas', description: 'Folhas e partículas voam pela spline', color: '#d8e6c8' },
  { key: 'lightning', label: 'Raios', description: 'Descargas elétricas oscilando pela spline', color: '#bfe3ff' },
  { key: 'dust', label: 'Poeira / neblina', description: 'Grãos e névoa flutuando devagar', color: '#d9c9a8' },
];

export interface CardState {
  front: CardFrontState;
  back: CardBackState;
  holo: HoloConfig;
  stage: StageConfig;
  particles: ParticleZone[];
}

export interface SerializedLayer {
  id: string;
  name: string;
  visible: boolean;
  imageName: string;
  imageSrc: string | null;
  removeWhite: boolean;
  whiteThreshold: number;
  z: number;
  parallax: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  blendMode: LayerBlendMode;
  animMode: LayerAnimMode;
  animIntensity: number;
}

export interface SerializedDepthMap {
  artName: string;
  artSrc: string | null;
  depthName: string;
  depthSrc: string | null;
  normalName: string;
  normalSrc: string | null;
  normalStrength: number;
  invertDepth: boolean;
  renderMethod: DepthRenderMethod;
  depthStrength: number;
  focusPlane: number;
  depthSmoothing: number;
  relightStrength: number;
  depthAtmosphere: number;
  idleSway: boolean;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface SerializedPresetData {
  version: 2 | 3;
  particles?: ParticleZone[];
  front: Omit<
    CardFrontState,
    'borderImage' | 'crystalAtk' | 'crystalHp' | 'layers' | 'finish' | 'depthMap'
  > & {
    borderSrc: string | null;
    crystalAtk: Omit<CrystalSideConfig, 'image'> & { imageSrc: string | null };
    crystalHp: Omit<CrystalSideConfig, 'image'> & { imageSrc: string | null };
    layers: SerializedLayer[];
    depthMap?: SerializedDepthMap;
    finish: Omit<FinishConfig, 'customMaskImage'> & { customMaskSrc: string | null };
  };
  back: Omit<CardBackState, 'bgImage' | 'finish'> & {
    bgSrc: string | null;
    finish: Omit<FinishConfig, 'customMaskImage'> & { customMaskSrc: string | null };
  };
  holo: HoloConfig;
  stage?: Partial<StageConfig>;
}

export interface SavedPresetRecord {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  data: SerializedPresetData;
}

// =========================================================================
// Card Dimensions & Exact Frame Proportions
// =========================================================================

export const CARD_CANVAS_W = 633;
export const CARD_CANVAS_H = 978;
export const CARD_CORNER_R = 25;

export const CARD_WORLD_W = 2.5;
export const CARD_WORLD_H = (2.5 * 1956) / 1266; // ~3.86256
export const CARD_WORLD_D = 0.026;
export const CARD_WORLD_R = 0.0987;

export const LAYER_HEADROOM = 0.16;
export const DEPTH_HEADROOM = 0.12;
export const LAYER_MAX_SHIFT = 30;
export const MAX_LAYERS = 8;

// Measured on the faction frame assets (bottom-anchored): paper card-y .765-.886, banner .911-.969.
export const PLAQUE = { x0: 0.259, x1: 0.742, y0: 0.79, y1: 0.868 } as const;
export const PLAQUE_OUTER = { x0: 0.225, x1: 0.775, y0: 0.762, y1: 0.888 } as const;
export const NAME_BAND = { x0: 0.285, x1: 0.715, y0: 0.922, y1: 0.958 } as const;

export const DEFAULT_CRYSTAL_COLOR = '#26b0a5';
export const ATK_NUMBER_OUTLINE = '#d4a017';
export const HP_NUMBER_OUTLINE = '#c0392b';

export interface GemGeometryMeta {
  cxFrac: number;
  cyFrac: number;
  rFrac: number;
  crystalEdge: number;
  crystalRatio: number;
  texW: number;
  texH: number;
  texPath: string;
}

export const BADGE_GEOMETRY: {
  xFrac: number;
  yFromBottomFrac: number;
  gemRadiusFrac: number;
  gems: Record<'atk' | 'hp', GemGeometryMeta>;
} = {
  xFrac: 0.112,
  yFromBottomFrac: 0.088,
  gemRadiusFrac: 0.0613 * 1.22,
  gems: {
    atk: {
      cxFrac: 0.4991,
      cyFrac: 0.6197,
      rFrac: 0.4976,
      crystalEdge: 0.765,
      crystalRatio: 0.71,
      texW: 1060,
      texH: 1395,
      texPath: '/assets/gems/gem-atk.png',
    },
    hp: {
      cxFrac: 0.4992,
      cyFrac: 0.5778,
      rFrac: 0.4979,
      crystalEdge: 0.74,
      crystalRatio: 0.69,
      texW: 1186,
      texH: 1408,
      texPath: '/assets/gems/gem-hp.png',
    },
  },
};

export const DEFAULT_BORDER_URL = '/assets/frames/moldura-fantasy-roxa.png';

export const FACTIONS: Record<FactionKey, FactionMeta> = {
  mata: {
    key: 'mata',
    label: 'Mata',
    color: '#2e7d46',
    deep: '#173d24',
    gold: '#d9b45b',
    backAsset: '/assets/backs/mata.webp',
    symbolAsset: '/assets/backs/symbols/mata.png',
    frameAsset: '/assets/frames/moldura-mata.webp',
  },
  aguas: {
    key: 'aguas',
    label: 'Águas',
    color: '#1f7f8c',
    deep: '#0f3542',
    gold: '#cfe6d8',
    backAsset: '/assets/backs/aguas.webp',
    symbolAsset: '/assets/backs/symbols/aguas.png',
    frameAsset: '/assets/frames/moldura-aguas.webp',
  },
  cidade: {
    key: 'cidade',
    label: 'Cidade',
    color: '#b06a2c',
    deep: '#4a2c12',
    gold: '#e8c98a',
    backAsset: '/assets/backs/cidade.webp',
    symbolAsset: '/assets/backs/symbols/cidade.png',
    frameAsset: '/assets/frames/moldura-cidade.webp',
  },
  ceus: {
    key: 'ceus',
    label: 'Céus',
    color: '#7a6fd0',
    deep: '#2c2757',
    gold: '#f0d98c',
    backAsset: '/assets/backs/ceus.webp',
    symbolAsset: '/assets/backs/symbols/ceus.png',
    frameAsset: '/assets/frames/moldura-ceus.webp',
  },
  espaco: {
    key: 'espaco',
    label: 'Espaço',
    color: '#5b3a8e',
    deep: '#170f2e',
    gold: '#c9a7eb',
    backAsset: '/assets/backs/espaco.webp',
    symbolAsset: '/assets/backs/symbols/espaco.png',
    frameAsset: '/assets/frames/moldura-espaco.webp',
  },
};

export const RICH_FONTS: Record<RichFontKey, { label: string; stack: string }> = {
  spectral: { label: 'Spectral (Clássica)', stack: 'Spectral, Georgia, serif' },
  cinzel: { label: 'Cinzel (Épica)', stack: 'Cinzel, Georgia, serif' },
  playfair: { label: 'Playfair Display', stack: "'Playfair Display', Georgia, serif" },
  archivo: { label: 'Archivo (Moderna)', stack: 'Archivo, Arial, sans-serif' },
  caveat: { label: 'Caveat (Manuscrita)', stack: 'Caveat, cursive' },
  georgia: { label: 'Georgia (Serifa)', stack: 'Georgia, serif' },
};

export const EMOJI_GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: 'Movimento',
    items: [
      ['🏃', 'corrida'],
      ['💨', 'vento e velocidade'],
      ['👣', 'passos'],
      ['🌪️', 'redemoinho'],
      ['🌀', 'espiral'],
      ['🚀', 'foguete'],
      ['🐎', 'cavalo'],
      ['🕊️', 'voo'],
    ],
  },
  {
    title: 'Invisibilidade e sentidos',
    items: [
      ['👻', 'fantasma'],
      ['👁️', 'olho'],
      ['🌫️', 'névoa'],
      ['🎭', 'máscaras'],
      ['🥷', 'furtivo'],
      ['🌑', 'sombra'],
      ['🔍', 'lupa'],
      ['👂', 'audição'],
    ],
  },
  {
    title: 'Ataque e defesa',
    items: [
      ['⚔️', 'espadas cruzadas'],
      ['🗡️', 'adaga'],
      ['🏹', 'arco e flecha'],
      ['🛡️', 'escudo'],
      ['💥', 'impacto'],
      ['🎯', 'alvo'],
      ['🪓', 'machado'],
      ['🔱', 'tridente'],
    ],
  },
  {
    title: 'Magia e elementos',
    items: [
      ['🔮', 'bola de cristal'],
      ['✨', 'brilhos'],
      ['⚡', 'trovão'],
      ['🔥', 'fogo'],
      ['❄️', 'gelo'],
      ['🌊', 'onda'],
      ['☀️', 'sol'],
      ['🌙', 'lua'],
      ['⭐', 'estrela'],
      ['🌈', 'arco-íris'],
    ],
  },
  {
    title: 'Vida, cura e veneno',
    items: [
      ['❤️', 'coração'],
      ['💚', 'coração verde'],
      ['🌿', 'folha'],
      ['☠️', 'veneno'],
      ['🧪', 'poção'],
      ['🩹', 'curativo'],
      ['💊', 'remédio'],
      ['🌱', 'broto'],
    ],
  },
  {
    title: 'Tesouro e símbolos',
    items: [
      ['👑', 'coroa'],
      ['💎', 'gema'],
      ['🗝️', 'chave'],
      ['📜', 'pergaminho'],
      ['🏆', 'troféu'],
      ['🎲', 'dado'],
      ['🐉', 'dragão'],
      ['🦉', 'coruja'],
      ['💀', 'caveira'],
    ],
  },
];

export const FRONT_SWATCHES = ['#274d33', '#1d2b4d', '#542337', '#4a3518', '#231738', '#14171f'];
export const BACK_SWATCHES = ['#1d2b4d', '#173d24', '#4a2c12', '#2c2757', '#170f2e', '#111319'];

export const HOLO_STYLES: Array<{ key: HoloStyle; label: string; description: string }> = [
  { key: 'rainbow', label: 'Prismático Clássico', description: 'Arco-íris suave com micro-sparkles' },
  { key: 'cosmos', label: 'Cosmos Galáctico', description: 'Estrelas e bokeh holográficos' },
  { key: 'prism', label: 'Estilhaços Prisma', description: 'Facetas angulares tipo diamante' },
  { key: 'etched-gold', label: 'Dourado Gravado', description: 'Micro-gravação metálica secreta' },
  { key: 'arcane-wave', label: 'Ondas Arcanas', description: 'Interferência iridescente em anéis' },
];

export const HOLO_MASK_MODES: Array<{ key: HoloMaskMode; label: string }> = [
  { key: 'full', label: 'Carta inteira' },
  { key: 'art-only', label: 'Apenas Arte (preserva texto)' },
  { key: 'frame-only', label: 'Moldura & Ornamentos' },
  { key: 'highlights', label: 'Áreas iluminadas' },
];

export const FINISH_ZONE_OPTIONS: Array<{
  key: FinishZoneMode;
  label: string;
  frontOnly?: boolean;
  backOnly?: boolean;
}> = [
  { key: 'gold-accents', label: 'Detalhes dourados & brilhos' },
  { key: 'frame-and-gems', label: 'Moldura, cristais & placa', frontOnly: true },
  { key: 'subject-layers', label: 'Camadas em primeiro plano (Z ≥ 0)', frontOnly: true },
  { key: 'back-emblem', label: 'Símbolo da facção (verso)', backOnly: true },
  { key: 'luminance', label: 'Proporcional à luminosidade' },
  { key: 'full', label: 'Carta inteira (Laminação gloss)' },
  { key: 'custom', label: 'Máscara PNG personalizada (P&B)' },
];

export const STAGE_ENVIRONMENTS: Array<{
  key: StageEnvironmentKey;
  label: string;
  bgHex: string;
  fogHex: number;
}> = [
  { key: 'studio-dark', label: 'Estúdio Noturno', bgHex: '#121324', fogHex: 0x121324 },
  { key: 'arcane-dusk', label: 'Crepúsculo Arcano', bgHex: '#1b1433', fogHex: 0x1b1433 },
  { key: 'studio-light', label: 'Galeria Clara', bgHex: '#dfe5f2', fogHex: 0xdfe5f2 },
  { key: 'pure-black', label: 'Fundo Preto Puro', bgHex: '#050608', fogHex: 0x050608 },
];

export function createDefaultDepthMap(overrides?: Partial<DepthMapConfig>): DepthMapConfig {
  return {
    artImage: null,
    artName: '',
    depthImage: null,
    depthName: '',
    normalImage: null,
    normalName: '',
    normalStrength: 1,
    invertDepth: false,
    renderMethod: 'pom',
    depthStrength: 1.3,
    focusPlane: 1,
    depthSmoothing: 0.5,
    relightStrength: 0.45,
    depthAtmosphere: 0.35,
    idleSway: true,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    previewDepthOnly: false,
    previewNormalOnly: false,
    ...overrides,
  };
}

export function createDefaultFinish(overrides?: Partial<FinishConfig>): FinishConfig {
  return {
    enabled: true,
    zone: 'gold-accents',
    reliefStrength: 0.55,
    varnishIntensity: 0.78,
    varnishRoughness: 0.1,
    customMaskImage: null,
    customMaskName: '',
    ...overrides,
  };
}

export function createDefaultCardState(): CardState {
  return {
    front: {
      // POM depth-map is the only active pipeline; 'layers' remains as dormant backup.
      depthMode: 'depth-map',
      title: 'Caipora',
      faction: 'mata',
      type: 'Guardiã da mata',
      text: 'Ao entrar em campo, a Caipora salta dos galhos com o arco pronto: causa 2 de dano a um inimigo ou obriga um inimigo a recuar 2 casas.',
      textHtml: '',
      cost: '4',
      atk: '5',
      hp: '5',
      titleColor: '#33200a',
      textSize: 19,
      textFont: 'spectral',
      textColor: '#3a2a14',
      textBoxX: 0,
      textBoxY: 0,
      textBoxW: 100,
      textBoxH: 100,
      bgColor: '#173d24',
      borderImage: null,
      borderName: 'moldura-fantasy-roxa.png',
      borderUrl: DEFAULT_BORDER_URL,
      borderOpacity: 1,
      // Standard measures frozen from saved template "Cabeça Satânica - Final" (2026-12-10):
      borderScale: 1.06,
      borderRelief: 25,
      borderHue: null,
      crystalAtk: {
        enabled: true,
        color: DEFAULT_CRYSTAL_COLOR,
        image: null,
        imageName: '',
        x: 3,
        y: 3,
        scale: 1.4,
      },
      crystalHp: {
        enabled: true,
        color: DEFAULT_CRYSTAL_COLOR,
        image: null,
        imageName: '',
        x: -3,
        y: 3,
        scale: 1.4,
      },
      layers: [],
      parallax: 1,
      parallaxIdle: true,
      depthMap: createDefaultDepthMap(),
      finish: createDefaultFinish({
        zone: 'gold-accents',
        reliefStrength: 0.6,
        varnishIntensity: 1,
        varnishRoughness: 0.15,
      }),
    },
    back: {
      bgColor: '#173d24',
      bgImage: null,
      bgName: 'mata.webp',
      bgUrl: FACTIONS.mata.backAsset,
      bgScale: 1,
      finish: createDefaultFinish({
        enabled: true,
        zone: 'back-emblem',
        reliefStrength: 1,
        varnishIntensity: 1,
        varnishRoughness: 0.36,
      }),
    },
    holo: {
      enabled: true,
      style: 'rainbow',
      maskMode: 'art-only',
      intensity: 0.65,
      patternScale: 1,
      speed: 1,
      tintColor: '#ffffff',
      backEnabled: false,
      sparkle: 0.9,
    },
    stage: {
      environment: 'studio-dark',
      showPedestal: true,
      showStars: true,
      lightAngleDeg: 35,
      exposure: 1.08,
      depthExplode: 0,
      inspectFinishMask: false,
    },
    particles: [],
  };
}
