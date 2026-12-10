import * as THREE from 'three';
import {
  BADGE_GEOMETRY,
  CARD_CANVAS_H,
  CARD_CANVAS_W,
  CARD_WORLD_D,
  CARD_WORLD_H,
  CARD_WORLD_R,
  CARD_WORLD_W,
  DEFAULT_CRYSTAL_COLOR,
  LAYER_HEADROOM,
  MAX_LAYERS,
  STAGE_ENVIRONMENTS,
  type CardFrontState,
  type CardLayer,
  type CrystalSideConfig,
  type FinishConfig,
  type HoloConfig,
  type HoloStyle,
  type ParticleEffectType,
  createParticleZone,
  type ParticleZone,
  type StageConfig,
  type StageEnvironmentKey,
} from '../types/card';
import { isOriginalCrystalColor } from '../core/color';
import { clamp, gemOffset, gemScale, layerDepth01, layerShift, type LayerView } from '../core/layers';
import {
  createCrystalDomeMaterial,
  createDepthMapMaterial,
  createHoloMaterial,
  createLightningMaterial,
  createStudioEnvTexture,
  depthMethodWeights,
  createParticleMaterial,
  motionModeToNumber,
  type CrystalUniforms,
  type DepthMapUniforms,
  type HoloUniforms,
  type LayerMotionUniforms,
  type ParticleUniforms,
} from './shaders';

function holoStyleToNumber(style: HoloStyle): number {
  switch (style) {
    case 'cosmos':
      return 1;
    case 'prism':
      return 2;
    case 'etched-gold':
      return 3;
    case 'arcane-wave':
      return 4;
    default:
      return 0;
  }
}

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function normalizeFaceUVs<T extends THREE.BufferGeometry>(geo: T): T {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, (pos.getX(i) + CARD_WORLD_W / 2) / CARD_WORLD_W, (pos.getY(i) + CARD_WORLD_H / 2) / CARD_WORLD_H);
  }
  uv.needsUpdate = true;
  return geo;
}

function buildReliefGeometry(canvas: HTMLCanvasElement): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(CARD_WORLD_W, CARD_WORLD_H, 100, 154);
  const pos = geo.attributes.position;
  const uvA = geo.attributes.uv;
  try {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const iw = canvas.width;
      const ih = canvas.height;
      const data = ctx.getImageData(0, 0, iw, ih).data;
      const sample = (px: number, py: number) => {
        const cx = clamp(px, 0, iw - 1.001);
        const cy = clamp(py, 0, ih - 1.001);
        const x0 = Math.floor(cx);
        const y0 = Math.floor(cy);
        const fx = cx - x0;
        const fy = cy - y0;
        let a = 0;
        let l = 0;
        for (let oy = 0; oy <= 1; oy += 1) {
          for (let ox = 0; ox <= 1; ox += 1) {
            const idx = ((y0 + oy) * iw + (x0 + ox)) * 4;
            const wgt = (ox ? fx : 1 - fx) * (oy ? fy : 1 - fy);
            a += (data[idx + 3] / 255) * wgt;
            l += ((0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2]) / 255) * wgt;
          }
        }
        return a * (0.25 + 0.75 * l);
      };
      for (let vi = 0; vi < pos.count; vi += 1) {
        const u = uvA.getX(vi);
        const v = uvA.getY(vi);
        pos.setZ(vi, sample(u * (iw - 1), (1 - v) * (ih - 1)));
      }
    }
  } catch {
    /* keep flat plane if pixel read fails */
  }
  geo.computeVertexNormals();
  return geo;
}

export interface CardSceneCanvases {
  frontBase: HTMLCanvasElement;
  frontOverlay: HTMLCanvasElement;
  back: HTMLCanvasElement;
  gemText: HTMLCanvasElement;
  layers: HTMLCanvasElement[];
  depthArt: HTMLCanvasElement;
  depthMap: HTMLCanvasElement;
  normalMap: HTMLCanvasElement;
  frontVarnish: HTMLCanvasElement;
  frontRelief: HTMLCanvasElement;
  backVarnish: HTMLCanvasElement;
  backRelief: HTMLCanvasElement;
  holoMask: HTMLCanvasElement;
}

interface LayerSlot {
  mesh: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshPhysicalMaterial>;
  texture: THREE.CanvasTexture;
  material: THREE.MeshPhysicalMaterial;
  motion: LayerMotionUniforms;
  config: CardLayer | null;
}

interface CrystalSlot {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  material: THREE.ShaderMaterial;
  uniforms: CrystalUniforms;
  placeholderTex: THREE.DataTexture;
  gemTex: THREE.Texture | null;
  baseX: number;
  baseY: number;
  customImage: HTMLImageElement | null;
  customTex: THREE.Texture | null;
  numCanvas: HTMLCanvasElement;
  numTex: THREE.CanvasTexture;
  numKey: string;
  bezel: THREE.Mesh;
}

const P_MAX = 2400;

interface SimParticle {
  kind: ParticleEffectType | 'flash';
  x: number; y: number; z: number;
  vx: number; vy: number;
  life: number; maxLife: number;
  size: number; baseAlpha: number;
  r: number; g: number; b: number;
  tr: number; tg: number; tb: number;
  seed: number; stretch: number;
  shape: number; rotSpeed: number; speedMul: number;
  grav: number; drag: number;
  zoneId: string; useDepth: number; zoneDepth: number; depthFeather: number;
}

export class CardScene {
  public readonly container: HTMLElement;
  public readonly ok: boolean = false;
  public onFaceChange?: (face: 'front' | 'back') => void;

  private readonly FACE_Z = CARD_WORLD_D / 2 + 0.0065;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private group!: THREE.Group;
  private keyLight!: THREE.DirectionalLight;
  private ambientLight!: THREE.AmbientLight;
  private pedestalGroup!: THREE.Group;
  private starsPoints!: THREE.Points;
  private envMap: THREE.Texture | null = null;
  private currentEnvKey: StageEnvironmentKey = 'studio-dark';

  private baseTex!: THREE.CanvasTexture;
  private frontBaseMat!: THREE.MeshPhysicalMaterial;
  private backTex!: THREE.CanvasTexture;
  private backMat!: THREE.MeshPhysicalMaterial;
  private frontOverlayTex!: THREE.CanvasTexture;
  private frontOverlayMat!: THREE.MeshPhysicalMaterial;
  private frontOverlayMesh!: THREE.Mesh;

  private frontVarnishTex!: THREE.CanvasTexture;
  private frontReliefTex!: THREE.CanvasTexture;
  private backVarnishTex!: THREE.CanvasTexture;
  private backReliefTex!: THREE.CanvasTexture;
  private holoMaskTex!: THREE.CanvasTexture;

  private finishDebugFront!: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  private finishDebugBack!: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;

  private borderReliefSlot: {
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;
    material: THREE.MeshPhysicalMaterial;
    texture: THREE.CanvasTexture;
    key: string;
  } | null = null;

  private layerSlots: LayerSlot[] = [];
  private layerCanvases: HTMLCanvasElement[] = [];
  private makeFaceGeoFn: (() => THREE.ShapeGeometry) | null = null;
  private lastFrontFinish: FinishConfig | null = null;
  private depthSlot!: {
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    artTex: THREE.CanvasTexture;
    depthTex: THREE.CanvasTexture;
    normalTex: THREE.CanvasTexture;
    material: THREE.ShaderMaterial;
    uniforms: DepthMapUniforms;
  };
  // Depth-mode physical structure: perimeter wall + raised frame plate (crystals ride it).
  private framePlateMesh!: THREE.Mesh;
  private frameWallMesh!: THREE.Mesh;
  private tmpQuat = new THREE.Quaternion();
  private tmpVec = new THREE.Vector3();
  private gemTextTex!: THREE.CanvasTexture;
  private gemTextMesh!: THREE.Mesh;
  private crystalSlots: CrystalSlot[] = [];

  private holoFront!: {
    mesh: THREE.Mesh;
    material: THREE.ShaderMaterial;
    uniforms: HoloUniforms;
    fallbackMask: THREE.DataTexture;
  };
  private holoBack!: {
    mesh: THREE.Mesh;
    material: THREE.ShaderMaterial;
    uniforms: HoloUniforms;
    fallbackMask: THREE.DataTexture;
  };

  private targetRX = -0.06;
  private targetRY = 0.28;
  private velX = 0;
  private velY = 0;
  private panX = 0;
  private panY = 0;
  private panMode = false;
  private autoSpin = false;
  private flipTarget: number | null = null;
  private facing: 'front' | 'back' = 'front';
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  private pointerTarget = { x: 0, y: 0 };
  private pointerPar = { x: 0, y: 0 };
  private layerView: LayerView = { x: 0, y: 0, intensity: 1 };
  private parallaxIntensity = 1;
  private parallaxIdle = true;
  private depthExplode = 0;
  private layerTopZ = 0;
  private depthModeActive = false;
  // Spline particle effects (behind the frame plate glass)
  private pPoints: THREE.Points | null = null;
  private pUniforms: ParticleUniforms | null = null;
  private pGeo: THREE.BufferGeometry | null = null;
  private pPool: SimParticle[] = [];
  private pLiveCount = 0;
  private pCursor = 0;
  private pZones: ParticleZone[] = [];
  private pZoneById = new Map<string, ParticleZone>();
  private pCurves: Array<THREE.CatmullRomCurve3 | null> = [];
  private pAcc: number[] = [];
  private pBurstT: number[] = [];
  private pTint: THREE.Color[] = [];
  private pSig = '';
  private pLightningKey = '';
  private pTmpVec = new THREE.Vector3();
  private texAnisotropy = 4;
  private pLightning: Array<{
    zoneId: string;
    zoneIdx: number;
    line: THREE.Line;
    branch: THREE.Line;
    lineMat: THREE.ShaderMaterial;
    branchMat: THREE.ShaderMaterial;
    timer: number;
    flash: number;
  }> = [];
  private maxCrystalHeight = 0;
  private borderReliefHeight = 14;
  private borderOpacity = 1;
  private holoConfig: HoloConfig = {
    enabled: true,
    style: 'rainbow',
    maskMode: 'art-only',
    intensity: 0.65,
    patternScale: 1,
    speed: 1,
    tintColor: '#ffffff',
    backEnabled: false,
    sparkle: 0.9,
  };

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private cleanupHandlers: Array<() => void> = [];
  private disposed = false;

  constructor(
    container: HTMLElement,
    canvases: CardSceneCanvases,
    onFaceChange?: (face: 'front' | 'back') => void
  ) {
    this.container = container;
    this.onFaceChange = onFaceChange;

    try {
      this.init(canvases);
      this.ok = true;
      this.startLoop();
    } catch {
      this.ok = false;
    }
  }

  private init(canvases: CardSceneCanvases): void {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    // Cap DPR at 1.5 so heavy POM/holo fragment shaders don't choke HiDPI GPUs or screen recorders.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    this.texAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1);
    this.renderer = renderer;
    this.container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    this.scene = scene;
    scene.fog = new THREE.Fog(0x121324, 9.5, 22);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, -0.04, 7.6);
    this.camera = camera;

    this.envMap = createStudioEnvTexture(renderer, 'studio-dark');
    scene.environment = this.envMap;

    this.ambientLight = new THREE.AmbientLight(0xd4dcff, 0.45);
    scene.add(this.ambientLight);

    const key = new THREE.DirectionalLight(0xfff5e4, 1.35);
    key.position.set(3.5, 5.2, 6.0);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.bias = -0.0005;
    this.keyLight = key;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x9fc4ff, 0.65);
    rim.position.set(-4.2, 2.5, -5.0);
    scene.add(rim);

    const fill = new THREE.PointLight(0x9a86e8, 0.6, 18);
    fill.position.set(-3.2, -1.6, 3.6);
    scene.add(fill);

    // Pedestal & soft floor shadow
    const pedGroup = new THREE.Group();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.ShadowMaterial({ opacity: 0.28 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2.30;
    ground.receiveShadow = true;
    pedGroup.add(ground);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.65, 1.85, 0.09, 48),
      new THREE.MeshStandardMaterial({ color: 0x1a172b, roughness: 0.35, metalness: 0.55 })
    );
    pedestal.position.y = -2.33;
    pedestal.receiveShadow = true;
    pedGroup.add(pedestal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.65, 0.022, 12, 72),
      new THREE.MeshStandardMaterial({
        color: 0xd9b45b,
        roughness: 0.28,
        metalness: 0.88,
        emissive: 0x2b2006,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -2.28;
    pedGroup.add(ring);

    this.pedestalGroup = pedGroup;
    scene.add(pedGroup);

    // Floating atmospheric motes
    const starGeo = new THREE.BufferGeometry();
    const starCount = 200;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      const r = 3.2 + Math.random() * 3.8;
      const th = Math.random() * Math.PI * 2;
      starPos[i * 3] = Math.cos(th) * r;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 4.6;
      starPos[i * 3 + 2] = Math.sin(th) * r - 0.8;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        color: 0xffe9a8,
        size: 0.032,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.starsPoints = stars;
    scene.add(stars);

    const group = new THREE.Group();
    this.group = group;
    scene.add(group);

    const shape = roundedRectShape(CARD_WORLD_W, CARD_WORLD_H, CARD_WORLD_R);
    const makeFaceGeo = () => normalizeFaceUVs(new THREE.ShapeGeometry(shape, 24));

    // Shared Finish Textures (Spot Varnish + Emboss Relief)
    const mkLinearTex = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = this.texAnisotropy;
      return t;
    };
    const mkColorTex = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = this.texAnisotropy;
      return t;
    };

    this.frontVarnishTex = mkLinearTex(canvases.frontVarnish);
    this.frontReliefTex = mkLinearTex(canvases.frontRelief);
    this.backVarnishTex = mkLinearTex(canvases.backVarnish);
    this.backReliefTex = mkLinearTex(canvases.backRelief);
    this.holoMaskTex = mkLinearTex(canvases.holoMask);

    // Card extruded edge body
    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: CARD_WORLD_D,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 24,
    });
    bodyGeo.translate(0, 0, -CARD_WORLD_D / 2);
    const body = new THREE.Mesh(
      bodyGeo,
      new THREE.MeshStandardMaterial({ color: 0x262119, roughness: 0.5, metalness: 0.18 })
    );
    body.castShadow = true;
    group.add(body);

    // Front Base (solid dark card backdrop behind parallax layers)
    this.baseTex = mkColorTex(canvases.frontBase);
    this.frontBaseMat = new THREE.MeshPhysicalMaterial({
      map: this.baseTex,
      roughness: 0.55,
      metalness: 0.04,
      envMapIntensity: 0.5,
      clearcoat: 0,
      clearcoatMap: this.frontVarnishTex,
      clearcoatRoughness: 0.1,
      bumpMap: this.frontReliefTex,
      bumpScale: 0,
    });
    const frontBaseMesh = new THREE.Mesh(makeFaceGeo(), this.frontBaseMat);
    frontBaseMesh.position.z = this.FACE_Z;
    frontBaseMesh.renderOrder = 0;
    group.add(frontBaseMesh);

    // Clean Back Face (Background image + Back Spot Varnish & Relief ONLY)
    this.backTex = mkColorTex(canvases.back);
    this.backMat = new THREE.MeshPhysicalMaterial({
      map: this.backTex,
      roughness: 0.55,
      metalness: 0.08,
      envMapIntensity: 0.72,
      clearcoat: 0.85,
      clearcoatMap: this.backVarnishTex,
      clearcoatRoughness: 0.1,
      bumpMap: this.backReliefTex,
      bumpScale: 0.02,
    });
    const backMesh = new THREE.Mesh(makeFaceGeo(), this.backMat);
    backMesh.rotation.y = Math.PI;
    backMesh.position.z = -this.FACE_Z;
    backMesh.renderOrder = 0;
    group.add(backMesh);

    // Parallax Layer Stack (allocated lazily only if legacy layered mode is ever enabled)
    this.layerCanvases = canvases.layers;
    this.makeFaceGeoFn = makeFaceGeo;

    // 3D Depth-Map Card Artwork Mesh (POM raymarching in fragment shader; 1x1 plane)
    const depthArtTex = mkColorTex(canvases.depthArt);
    const depthMapTex = mkLinearTex(canvases.depthMap);
    const normalMapTex = mkLinearTex(canvases.normalMap);
    const { material: depthMat, uniforms: depthUniforms } = createDepthMapMaterial(
      depthArtTex,
      depthMapTex,
      normalMapTex
    );
    const depthMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(CARD_WORLD_W, CARD_WORLD_H, 1, 1),
      depthMat
    );
    depthMesh.position.z = this.FACE_Z + 0.002;
    depthMesh.renderOrder = 1;
    depthMesh.visible = false;
    group.add(depthMesh);
    this.depthSlot = {
      mesh: depthMesh,
      artTex: depthArtTex,
      depthTex: depthMapTex,
      normalTex: normalMapTex,
      material: depthMat,
      uniforms: depthUniforms,
    };

    // Front Overlay (edge shadows, plaque text, gold name band, crystal base images)
    this.frontOverlayTex = mkColorTex(canvases.frontOverlay);
    this.frontOverlayMat = new THREE.MeshPhysicalMaterial({
      map: this.frontOverlayTex,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      roughness: 0.44,
      metalness: 0.08,
      envMapIntensity: 0.65,
      clearcoat: 0.85,
      clearcoatMap: this.frontVarnishTex,
      clearcoatRoughness: 0.1,
      bumpMap: this.frontReliefTex,
      bumpScale: 0.018,
    });
    this.frontOverlayMesh = new THREE.Mesh(makeFaceGeo(), this.frontOverlayMat);
    this.frontOverlayMesh.renderOrder = 2.5;
    group.add(this.frontOverlayMesh);

    // Raised frame plate + perimeter wall (depth mode only, toggled in syncFrontArt).
    // The wall is an extruded rounded-rect ring from the art plane up to the plate, so
    // the card reads as a solid slab with a recessed art window — never floating planes.
    const WALL_H = 0.046; // top cap stays 0.006 below the plate — no coplanar z-fighting
    const WALL_INSET = 0.045;
    const wallShape = roundedRectShape(CARD_WORLD_W, CARD_WORLD_H, CARD_WORLD_R);
    wallShape.holes.push(
      roundedRectShape(
        CARD_WORLD_W - WALL_INSET * 2,
        CARD_WORLD_H - WALL_INSET * 2,
        Math.max(CARD_WORLD_R - WALL_INSET, 0.01)
      )
    );
    const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
      depth: WALL_H,
      bevelEnabled: false,
      curveSegments: 24,
    });
    this.frameWallMesh = new THREE.Mesh(
      wallGeo,
      new THREE.MeshStandardMaterial({ color: 0x3d2c17, roughness: 0.5, metalness: 0.3 })
    );
    this.frameWallMesh.position.z = this.FACE_Z + 0.002;
    this.frameWallMesh.renderOrder = 2.4;
    this.frameWallMesh.visible = false;
    group.add(this.frameWallMesh);

    this.framePlateMesh = new THREE.Mesh(makeFaceGeo(), this.frontOverlayMat);
    this.framePlateMesh.position.z = this.FACE_Z + 0.054;
    this.framePlateMesh.renderOrder = 2.5;
    this.framePlateMesh.visible = false;
    group.add(this.framePlateMesh);

    // 3D Crystal Domes (Attack left, HP right)
    const badgeGeo = BADGE_GEOMETRY;
    const gemWorldR = badgeGeo.gemRadiusFrac * CARD_WORLD_W;
    const badgeWorldX = (badgeGeo.xFrac - 0.5) * CARD_WORLD_W;
    const badgeWorldY = (badgeGeo.yFromBottomFrac - 0.5) * CARD_WORLD_H;

    const crystalDefs: Array<{ sign: number; gem: typeof badgeGeo.gems.atk }> = [
      { sign: 1, gem: badgeGeo.gems.atk },
      { sign: -1, gem: badgeGeo.gems.hp },
    ];
    const texLoader = new THREE.TextureLoader();
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0xcfa14a,
      metalness: 1.0,
      roughness: 0.34,
      envMapIntensity: 1.25,
    });

    crystalDefs.forEach(({ sign, gem }) => {
      const crystalR = gemWorldR * gem.crystalRatio;
      const { material, placeholderTex, uniforms } = createCrystalDomeMaterial(gem, crystalR);
      const numCanvas = document.createElement('canvas');
      numCanvas.width = 256;
      numCanvas.height = 256;
      const numTex = new THREE.CanvasTexture(numCanvas);
      numTex.colorSpace = THREE.SRGBColorSpace;
      uniforms.uNumTex.value = numTex;
      const domeGeo = new THREE.SphereGeometry(crystalR, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
      domeGeo.rotateX(Math.PI / 2);
      domeGeo.scale(1, 1, 0.24);
      const mesh = new THREE.Mesh(domeGeo, material);
      const bx = badgeWorldX * sign;
      mesh.position.set(bx, badgeWorldY, this.FACE_Z + 0.01);
      mesh.renderOrder = 3;
      group.add(mesh);

      // Golden bezel relief cradling the dome base (real torus geometry, catches light).
      const bezelGeo = new THREE.TorusGeometry(crystalR * 0.92, crystalR * 0.15, 14, 48);
      bezelGeo.scale(1, 1, 0.55);
      const bezel = new THREE.Mesh(bezelGeo, bezelMat);
      bezel.position.set(bx, badgeWorldY, this.FACE_Z + 0.008);
      bezel.castShadow = true;
      group.add(bezel);

      const slot: CrystalSlot = {
        mesh,
        material,
        uniforms,
        placeholderTex,
        gemTex: null,
        baseX: bx,
        baseY: badgeWorldY,
        customImage: null,
        customTex: null,
        numCanvas,
        numTex,
        numKey: '',
        bezel,
      };
      this.crystalSlots.push(slot);

      texLoader.load(gem.texPath, (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.texAnisotropy;
        slot.gemTex = tex;
        uniforms.uGemTex.value = tex;
        uniforms.uTexReady.value = 1;
      });
    });

    // Multi-style HoloFoil overlays (Front & optional Back)
    const frontHoloRes = createHoloMaterial();
    const holoFrontMesh = new THREE.Mesh(makeFaceGeo(), frontHoloRes.material);
    holoFrontMesh.position.z = this.FACE_Z + 0.025;
    holoFrontMesh.renderOrder = 4;
    group.add(holoFrontMesh);
    this.holoFront = { mesh: holoFrontMesh, ...frontHoloRes };

    const backHoloRes = createHoloMaterial();
    const holoBackMesh = new THREE.Mesh(makeFaceGeo(), backHoloRes.material);
    holoBackMesh.rotation.y = Math.PI;
    holoBackMesh.position.z = -this.FACE_Z - 0.004;
    holoBackMesh.renderOrder = 4;
    holoBackMesh.visible = false;
    group.add(holoBackMesh);
    this.holoBack = { mesh: holoBackMesh, ...backHoloRes };

    // Gem Numeric Layer (above crystal domes and above holo foil)
    this.gemTextTex = mkColorTex(canvases.gemText);
    this.gemTextMesh = new THREE.Mesh(
      makeFaceGeo(),
      new THREE.MeshBasicMaterial({
        map: this.gemTextTex,
        transparent: true,
        alphaTest: 0.02,
        depthWrite: false,
      })
    );
    this.gemTextMesh.position.z = this.FACE_Z + 0.045;
    this.gemTextMesh.renderOrder = 5;
    group.add(this.gemTextMesh);

    // Mask Inspector Debug Overlays (hidden by default)
    this.finishDebugFront = new THREE.Mesh(
      makeFaceGeo(),
      new THREE.MeshBasicMaterial({
        map: this.frontVarnishTex,
        color: 0x00f5d4,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.finishDebugFront.renderOrder = 6;
    this.finishDebugFront.visible = false;
    group.add(this.finishDebugFront);

    this.finishDebugBack = new THREE.Mesh(
      makeFaceGeo(),
      new THREE.MeshBasicMaterial({
        map: this.backVarnishTex,
        color: 0xffb703,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.finishDebugBack.rotation.y = Math.PI;
    this.finishDebugBack.position.z = -this.FACE_Z - 0.007;
    this.finishDebugBack.renderOrder = 6;
    this.finishDebugBack.visible = false;
    group.add(this.finishDebugBack);

    group.rotation.set(this.targetRX, this.targetRY, 0);

    this.bindInputHandlers();
    this.resize();
    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);
    this.cleanupHandlers.push(() => window.removeEventListener('resize', onResize));

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(onResize);
      this.resizeObserver.observe(this.container);
    }
  }

  private bindInputHandlers(): void {
    const el = this.renderer.domElement;
    const pointers = new Map<number, { x: number; y: number; button: number }>();
    let dragging = false;
    let panDrag = false;
    let lx = 0;
    let ly = 0;
    let lastPinch = 0;
    let lastCentroid: { x: number; y: number } | null = null;

    const applyPan = (dx: number, dy: number) => {
      const f = (this.camera.position.z / 6.5) * 0.0052;
      this.panX = clamp(this.panX + dx * f, -2.6, 2.6);
      this.panY = clamp(this.panY - dy * f, -3.4, 3.4);
    };

    const onContext = (e: Event) => e.preventDefault();
    const onPointerDown = (e: PointerEvent) => {
      const isPanButton = e.button === 2 || e.button === 1;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      panDrag = isPanButton || (this.panMode && e.button === 0) || pointers.size === 2;
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        lastCentroid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        lastPinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
      this.velX = 0;
      this.velY = 0;
      this.flipTarget = null;
      if (isPanButton) e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width && rect.height) {
        this.pointerTarget.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerTarget.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      }
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: pointers.get(e.pointerId)!.button });
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const centroid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        if (lastPinch) {
          this.camera.position.z = clamp(this.camera.position.z - (d - lastPinch) * 0.012, 3.8, 11.0);
        }
        if (lastCentroid) applyPan(centroid.x - lastCentroid.x, centroid.y - lastCentroid.y);
        lastPinch = d;
        lastCentroid = centroid;
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - lx;
      const dy = e.clientY - ly;
      lx = e.clientX;
      ly = e.clientY;
      if (panDrag) {
        applyPan(dx, dy);
        return;
      }
      this.targetRY += dx * 0.011;
      this.targetRX = clamp(this.targetRX + dy * 0.008, -1.25, 1.25);
      this.velY = dx * 0.011;
      this.velX = dy * 0.008;
    };

    const onPointerEnd = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) {
        lastPinch = 0;
        lastCentroid = null;
      }
      if (pointers.size === 0) {
        dragging = false;
        panDrag = false;
      } else if (pointers.size === 1) {
        const rest = Array.from(pointers.values())[0];
        lx = rest.x;
        ly = rest.y;
        panDrag = this.panMode;
      }
    };

    const onPointerLeave = () => {
      this.pointerTarget.x = 0;
      this.pointerTarget.y = 0;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.setZoomDelta(e.deltaY * 0.004);
    };

    el.addEventListener('contextmenu', onContext);
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerEnd);
    el.addEventListener('pointercancel', onPointerEnd);
    el.addEventListener('pointerleave', onPointerLeave);
    el.addEventListener('wheel', onWheel, { passive: false });

    this.cleanupHandlers.push(() => {
      el.removeEventListener('contextmenu', onContext);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerEnd);
      el.removeEventListener('pointercancel', onPointerEnd);
      el.removeEventListener('pointerleave', onPointerLeave);
      el.removeEventListener('wheel', onWheel);
    });
  }

  public resize(): void {
    if (!this.ok || this.disposed) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateParticleScale();
  }

  public refreshDepthTextures(): void {
    if (!this.ok) return;
    this.depthSlot.artTex.needsUpdate = true;
    this.depthSlot.depthTex.needsUpdate = true;
    this.depthSlot.normalTex.needsUpdate = true;
  }

  public refreshFrontTextures(): void {
    if (!this.ok) return;
    this.baseTex.needsUpdate = true;
    this.frontOverlayTex.needsUpdate = true;
    this.gemTextTex.needsUpdate = true;
    this.frontVarnishTex.needsUpdate = true;
    this.frontReliefTex.needsUpdate = true;
    this.layerSlots.forEach((slot) => {
      slot.texture.needsUpdate = true;
    });
  }

  public refreshFrontFinishTextures(): void {
    if (!this.ok) return;
    this.frontVarnishTex.needsUpdate = true;
    this.frontReliefTex.needsUpdate = true;
  }

  public refreshBackTextures(): void {
    if (!this.ok) return;
    this.backTex.needsUpdate = true;
    this.backVarnishTex.needsUpdate = true;
    this.backReliefTex.needsUpdate = true;
  }

  public refreshBackFinishTextures(): void {
    if (!this.ok) return;
    this.backVarnishTex.needsUpdate = true;
    this.backReliefTex.needsUpdate = true;
  }

  public refreshHoloMaskTexture(): void {
    if (!this.ok) return;
    this.holoMaskTex.needsUpdate = true;
  }

  public refreshTextures(): void {
    if (!this.ok) return;
    this.refreshDepthTextures();
    this.refreshFrontTextures();
    this.refreshBackTextures();
    this.refreshHoloMaskTexture();
  }

  public syncFrontArt(front: CardFrontState): void {
    if (!this.ok) return;
    if (front.depthMode === 'depth-map') {
      // Hide multi-layer stack; show Depth-Map mesh
      this.layerSlots.forEach((slot) => {
        slot.mesh.visible = false;
        slot.config = null;
      });
      const dm = front.depthMap;
      const weights = depthMethodWeights(dm.renderMethod);
      const hasArt = !!dm.artImage;
      this.depthSlot.mesh.visible = hasArt;
      this.depthSlot.uniforms.uDepthStrength.value = clamp(dm.depthStrength, 0, 2);
      this.depthSlot.uniforms.uFocusPlane.value = clamp(dm.focusPlane, 0, 1);
      this.depthSlot.uniforms.uPomWeight.value = weights.pom;
      this.depthSlot.uniforms.uMeshWeight.value = weights.mesh;
      this.depthSlot.uniforms.uRelightStrength.value = clamp(dm.relightStrength, 0, 1);
      this.depthSlot.uniforms.uAtmosphere.value = clamp(dm.depthAtmosphere, 0, 1);
      this.depthSlot.uniforms.uVarnishStrength.value = front.finish.enabled
        ? clamp(front.finish.varnishIntensity, 0, 1)
        : 0;
      this.depthSlot.uniforms.uIdleSway.value = dm.idleSway ? 1 : 0;
      this.depthSlot.uniforms.uPreviewDepth.value = dm.previewDepthOnly ? 1 : 0;
      this.depthSlot.uniforms.uPreviewNormal.value = dm.previewNormalOnly ? 1 : 0;
      this.depthSlot.uniforms.uUseNormalMap.value = dm.normalImage ? 1 : 0;
      this.depthSlot.uniforms.uNormalStrength.value = clamp(dm.normalStrength ?? 1, 0, 2.5);

      const meshPeak =
        weights.mesh > 0 ? Math.max(0.014, dm.depthStrength * weights.mesh * 0.05) : 0.012;
      this.depthModeActive = true;
      // Frame plate + perimeter wall replace the floating overlay/border planes.
      this.frontOverlayMesh.visible = false;
      // Frame + wall form the raised plate that crystals/gem numbers ride on.
      this.framePlateMesh.visible = true;
      this.frameWallMesh.visible = true;
      // Numbers are inlaid inside the domes by the crystal shader — the flat
      // gemText plane would look pasted on top, so it stays hidden in depth mode.
      this.gemTextMesh.visible = false;
      if (this.borderReliefSlot) this.borderReliefSlot.mesh.visible = false;
      this.layerTopZ = hasArt ? meshPeak : 0;
      this.layoutFrontStackPositions();
      return;
    }

    // Layered mode (backup)
    this.depthModeActive = false;
    this.frontOverlayMesh.visible = true;
    this.framePlateMesh.visible = false;
    this.frameWallMesh.visible = false;
    this.gemTextMesh.visible = true;
    this.depthSlot.mesh.visible = false;
    this.syncLayers(front.layers, front.parallax, front.parallaxIdle);
  }

  private ensureLayerSlots(): void {
    if (this.layerSlots.length > 0 || !this.makeFaceGeoFn) return;
    for (let i = 0; i < MAX_LAYERS; i += 1) {
      const lc = this.layerCanvases[i];
      if (!lc) break;
      const ltex = new THREE.CanvasTexture(lc);
      ltex.colorSpace = THREE.SRGBColorSpace;
      ltex.anisotropy = this.texAnisotropy;
      const motion: LayerMotionUniforms = {
        uMotionTime: { value: 0 },
        uMotionMode: { value: 0 },
        uMotionIntensity: { value: 0.45 },
      };
      const lmat = new THREE.MeshPhysicalMaterial({
        map: ltex,
        transparent: true,
        depthWrite: false,
        roughness: 0.52,
        metalness: 0.05,
        envMapIntensity: 0.55,
        clearcoat: this.lastFrontFinish?.enabled ? clamp(this.lastFrontFinish.varnishIntensity, 0, 1) : 0,
        clearcoatMap: this.frontVarnishTex,
        clearcoatRoughness: this.lastFrontFinish ? clamp(this.lastFrontFinish.varnishRoughness, 0.03, 0.5) : 0.12,
        bumpMap: this.frontReliefTex,
        bumpScale: this.lastFrontFinish?.enabled ? clamp(this.lastFrontFinish.reliefStrength, 0, 1) * 0.036 : 0,
      });
      lmat.customProgramCacheKey = () => `layered-motion-${i}`;
      lmat.onBeforeCompile = (shader) => {
        shader.uniforms.uMotionTime = motion.uMotionTime;
        shader.uniforms.uMotionMode = motion.uMotionMode;
        shader.uniforms.uMotionIntensity = motion.uMotionIntensity;
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform float uMotionTime;
             uniform float uMotionMode;
             uniform float uMotionIntensity;`
          )
          .replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
               vec2 animatedUv = vMapUv;
               if (uMotionMode > 0.5) {
                 float pin = sin(clamp(animatedUv.x, 0.0, 1.0) * 3.14159265) * sin(clamp(animatedUv.y, 0.0, 1.0) * 3.14159265);
                 if (uMotionMode < 1.5) {
                   float b = sin(uMotionTime * 1.9);
                   animatedUv -= (animatedUv - 0.5) * b * 0.025 * uMotionIntensity * pin;
                 } else if (uMotionMode < 2.5) {
                   float w = sin(animatedUv.y * 11.0 + uMotionTime * 2.5) * cos(animatedUv.x * 6.0 - uMotionTime * 1.5);
                   animatedUv.x += w * 0.011 * uMotionIntensity * pin;
                   animatedUv.y += cos(animatedUv.x * 8.0 + uMotionTime * 1.9) * 0.005 * uMotionIntensity * pin;
                 } else {
                   animatedUv.y += sin(uMotionTime * 1.5) * 0.012 * uMotionIntensity * pin;
                   animatedUv.x += cos(uMotionTime * 1.1) * 0.007 * uMotionIntensity * pin;
                 }
               }
               vec4 sampledDiffuseColor = texture2D( map, animatedUv );
               diffuseColor *= sampledDiffuseColor;
             #endif`
          );
      };
      const lmesh = new THREE.Mesh(this.makeFaceGeoFn(), lmat);
      lmesh.renderOrder = 1;
      lmesh.visible = false;
      this.group.add(lmesh);
      this.layerSlots.push({ mesh: lmesh, texture: ltex, material: lmat, motion, config: null });
    }
  }

  public syncLayers(layers: CardLayer[], parallaxIntensity: number, parallaxIdle: boolean): void {
    if (!this.ok) return;
    if (layers.some((l) => l.visible && l.image)) {
      this.ensureLayerSlots();
    }
    this.parallaxIntensity = clamp(Number(parallaxIntensity) || 0, 0, 2);
    this.parallaxIdle = parallaxIdle;

    let maxTop = 0;
    const spread = 0.024 + this.depthExplode * 0.28;
    for (let i = 0; i < this.layerSlots.length; i += 1) {
      const slot = this.layerSlots[i];
      const layer = layers[i];
      if (!layer || !layer.visible || !layer.image) {
        slot.mesh.visible = false;
        slot.config = null;
        continue;
      }
      const d01 = layerDepth01(layer);
      const lz = 0.002 + d01 * spread + i * 0.0008;
      slot.mesh.position.z = this.FACE_Z + lz;
      slot.material.opacity = clamp(layer.opacity ?? 1, 0, 1);
      slot.motion.uMotionMode.value = motionModeToNumber(layer.animMode);
      slot.motion.uMotionIntensity.value = clamp(layer.animIntensity ?? 0.45, 0, 1);
      slot.mesh.visible = true;
      slot.config = layer;
      if (lz > maxTop) maxTop = lz;
    }

    this.layerTopZ = maxTop;
    this.layoutFrontStackPositions();
  }

  public setBorderReliefSource(canvas: HTMLCanvasElement | null, key: string): void {
    if (!this.ok) return;
    if (this.borderReliefSlot && this.borderReliefSlot.key === key) {
      if (canvas) this.borderReliefSlot.mesh.visible = !this.depthModeActive;
      return;
    }
    if (!canvas) {
      if (this.borderReliefSlot) {
        this.borderReliefSlot.mesh.visible = false;
        this.borderReliefSlot.key = key;
      }
      return;
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.texAnisotropy;
    const geo = buildReliefGeometry(canvas);

    if (!this.borderReliefSlot) {
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.03,
        depthWrite: false,
        roughness: 0.34,
        metalness: 0.22,
        envMapIntensity: 0.78,
        clearcoat: 0.85,
        clearcoatMap: this.frontVarnishTex,
        clearcoatRoughness: 0.1,
        bumpMap: this.frontReliefTex,
        bumpScale: 0.02,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.borderReliefSlot = { mesh, material: mat, texture: tex, key };
    } else {
      this.borderReliefSlot.mesh.geometry.dispose();
      this.borderReliefSlot.mesh.geometry = geo;
      this.borderReliefSlot.texture.dispose();
      this.borderReliefSlot.texture = tex;
      this.borderReliefSlot.material.map = tex;
      this.borderReliefSlot.material.needsUpdate = true;
      this.borderReliefSlot.key = key;
    }

    this.borderReliefSlot.mesh.visible = !this.depthModeActive;
    this.layoutFrontStackPositions();
  }

  public setBorderRelief(relief: number, opacity: number): void {
    this.borderReliefHeight = clamp(Number(relief) || 0, 0, 40);
    this.borderOpacity = clamp(Number(opacity) || 0, 0, 1);
    this.layoutFrontStackPositions();
  }

  public syncFinish(frontFinish: FinishConfig, backFinish: FinishConfig): void {
    if (!this.ok) return;
    this.lastFrontFinish = frontFinish;

    const applyMatFinish = (mat: THREE.MeshPhysicalMaterial, f: FinishConfig) => {
      if (!f.enabled) {
        mat.clearcoat = 0;
        mat.bumpScale = 0;
        return;
      }
      mat.clearcoat = clamp(f.varnishIntensity, 0, 1);
      mat.clearcoatRoughness = clamp(f.varnishRoughness, 0.03, 0.5);
      mat.bumpScale = clamp(f.reliefStrength, 0, 1) * 0.036;
    };

    applyMatFinish(this.frontBaseMat, frontFinish);
    this.layerSlots.forEach((slot) => applyMatFinish(slot.material, frontFinish));
    applyMatFinish(this.frontOverlayMat, frontFinish);
    if (this.borderReliefSlot) applyMatFinish(this.borderReliefSlot.material, frontFinish);

    applyMatFinish(this.backMat, backFinish);
  }

  public syncCrystals(
    atk: CrystalSideConfig,
    hp: CrystalSideConfig,
    atkText = '',
    hpText = ''
  ): void {
    if (!this.ok) return;
    let maxDomeH = 0;
    const list: Array<{ which: 'atk' | 'hp'; cfg: CrystalSideConfig; numText: string }> = [
      { which: 'atk', cfg: atk, numText: atkText },
      { which: 'hp', cfg: hp, numText: hpText },
    ];

    list.forEach(({ which, cfg, numText }, idx) => {
      const slot = this.crystalSlots[idx];
      if (!slot) return;
      slot.mesh.visible = cfg.enabled !== false;
      const sc = clamp(Number(cfg.scale) || 1, 0.5, 1.5);
      slot.mesh.scale.set(sc, sc, sc);

      const gem = BADGE_GEOMETRY.gems[which];
      const crystalR = BADGE_GEOMETRY.gemRadiusFrac * CARD_WORLD_W * gem.crystalRatio;
      maxDomeH = Math.max(maxDomeH, 0.004 + crystalR * 0.24 * sc);

      // Dome recolors default crystal in shader; custom gem art only shifts hue when non-default color is picked.
      slot.uniforms.uTintActive.value = cfg.image
        ? cfg.color && !isOriginalCrystalColor(cfg.color)
          ? 1
          : 0
        : cfg.color
          ? 1
          : 0;
      slot.uniforms.uTint.value.set(cfg.color || DEFAULT_CRYSTAL_COLOR);

      // Number inlay texture: redraw only when the glyph (or font load state) changes.
      const numKey = `${numText.trim()}|${document.fonts?.status ?? ''}`;
      if (slot.numKey !== numKey) {
        slot.numKey = numKey;
        const nctx = slot.numCanvas.getContext('2d');
        if (nctx) {
          nctx.clearRect(0, 0, 256, 256);
          const label = numText.trim();
          slot.uniforms.uHasNum.value = label ? 1 : 0;
          if (label) {
            // Smaller glyph with margin inside the dome + engraved offset shadow:
            // separation from the busy gem facets is what makes it readable.
            let size = 132;
            nctx.font = `900 ${size}px Cinzel, serif`;
            while (nctx.measureText(label).width > 158 && size > 20) {
              size -= 8;
              nctx.font = `900 ${size}px Cinzel, serif`;
            }
            nctx.textAlign = 'center';
            nctx.textBaseline = 'middle';
            nctx.lineJoin = 'round';
            nctx.fillStyle = 'rgba(0,0,0,0.5)';
            nctx.fillText(label, 128, 140);
            nctx.lineWidth = 30;
            nctx.strokeStyle = '#2b2b2b';
            nctx.strokeText(label, 128, 134);
            nctx.fillStyle = '#ffffff';
            nctx.fillText(label, 128, 134);
          }
          slot.numTex.needsUpdate = true;
        }
      }
      // Inlay tint: brightened, desaturated version of the crystal color.
      {
        const c = new THREE.Color(cfg.color || DEFAULT_CRYSTAL_COLOR);
        const hsl = { h: 0, s: 0, l: 0 };
        c.getHSL(hsl);
        c.setHSL(hsl.h, hsl.s * 0.35, Math.min(0.9, hsl.l * 0.4 + 0.55));
        slot.uniforms.uNumTint.value.copy(c);
      }

      if (cfg.image !== slot.customImage) {
        slot.customImage = cfg.image;
        if (slot.customTex) {
          slot.customTex.dispose();
          slot.customTex = null;
        }
        if (cfg.image) {
          const ctex = new THREE.Texture(cfg.image);
          ctex.colorSpace = THREE.SRGBColorSpace;
          ctex.needsUpdate = true;
          slot.customTex = ctex;
          slot.uniforms.uCustomTex.value = ctex;
          slot.uniforms.uHasCustom.value = 1;
          const iw = cfg.image.naturalWidth || cfg.image.width;
          const ih = cfg.image.naturalHeight || cfg.image.height;
          if (iw && ih) {
            const cc = Math.max(gem.texW / iw, gem.texH / ih);
            const dw = iw * cc;
            const dh = ih * cc;
            const ox = (gem.texW - dw) / 2;
            const oy = (gem.texH - dh) / 2;
            const cx = gem.cxFrac * gem.texW;
            const cy = gem.cyFrac * gem.texH;
            const rr = gem.crystalRatio * gem.rFrac * gem.texW;
            slot.uniforms.uCustomCenter.value.set((cx - ox) / dw, 1 - (cy - oy) / dh);
            slot.uniforms.uCustomScale.value.set(rr / dw, rr / dh);
          }
        } else {
          slot.uniforms.uCustomTex.value = slot.placeholderTex;
          slot.uniforms.uHasCustom.value = 0;
        }
      }

      const off = gemOffset({ crystalAtk: atk, crystalHp: hp }, which);
      const dxW = (off.x / CARD_CANVAS_W) * CARD_WORLD_W;
      const dyW = -(off.y / CARD_CANVAS_H) * CARD_WORLD_H;
      slot.mesh.position.x = slot.baseX + dxW;
      slot.mesh.position.y = slot.baseY + dyW;
      slot.bezel.position.x = slot.mesh.position.x;
      slot.bezel.position.y = slot.mesh.position.y;
      slot.bezel.scale.set(sc, sc, sc);
      slot.bezel.visible = slot.mesh.visible;
      void gemScale;
    });

    this.maxCrystalHeight = maxDomeH;
    this.layoutFrontStackPositions();
  }

  // =========================================================================
  // Spline particle effects — simulated in card space, rendered behind the
  // frame plate (renderOrder 2 < wall 2.4 < plate 2.5), so the frame acts as glass.
  // =========================================================================

  public syncParticles(zones: ParticleZone[]): void {
    if (!this.ok) return;
    const sig = JSON.stringify(zones);
    if (sig === this.pSig) return;
    this.pSig = sig;
    const prevZones = this.pZones;
    const prevAccById = new Map(prevZones.map((z, i) => [z.id, this.pAcc[i] ?? 0]));
    const prevBurstById = new Map(prevZones.map((z, i) => [z.id, this.pBurstT[i] ?? 0]));
    // Fill defaults for zones saved before the extended options existed.
    this.pZones = zones.map((z) => ({ ...createParticleZone(z.type, z.points, { id: z.id }), ...z }));
    this.pZoneById = new Map(this.pZones.map((z) => [z.id, z]));
    this.pTint = this.pZones.map((z) => new THREE.Color(z.tint || '#ffffff'));

    // Evict live particles belonging to removed, disabled, cleared, or type-changed zones
    // so preset/zone switches never leave stale droplets or rain lingering across cards.
    for (let i = 0; i < this.pLiveCount; ) {
      const p = this.pPool[i];
      const z = this.pZoneById.get(p.zoneId);
      if (!z || !z.enabled || z.points.length === 0 || z.type !== p.kind) {
        p.life = 0;
        this.pLiveCount -= 1;
        if (i < this.pLiveCount) {
          this.pPool[i] = this.pPool[this.pLiveCount];
          this.pPool[this.pLiveCount] = p;
        }
        continue;
      }
      i += 1;
    }
    if (this.pLiveCount === 0 && this.pGeo) this.pGeo.setDrawRange(0, 0);

    if (!this.pPoints) {
      const { material, uniforms } = createParticleMaterial(this.depthSlot.depthTex);
      this.pUniforms = uniforms;
      this.pGeo = new THREE.BufferGeometry();
      const mkAttr = (itemSize: number) =>
        new THREE.BufferAttribute(
          new Float32Array(P_MAX * itemSize),
          itemSize
        ).setUsage(THREE.DynamicDrawUsage);
      this.pGeo.setAttribute('position', mkAttr(3));
      this.pGeo.setAttribute('aColor', mkAttr(3));
      this.pGeo.setAttribute('aAlpha', mkAttr(1));
      this.pGeo.setAttribute('aSize', mkAttr(1));
      this.pGeo.setAttribute('aRot', mkAttr(1));
      this.pGeo.setAttribute('aStretch', mkAttr(1));
      this.pGeo.setAttribute('aShape', mkAttr(1));
      this.pGeo.setAttribute('aDepthCfg', mkAttr(3));
      this.pGeo.setDrawRange(0, 0);
      this.pPoints = new THREE.Points(this.pGeo, material);
      this.pPoints.frustumCulled = false;
      this.pPoints.renderOrder = 2;
      this.pGroup().add(this.pPoints);
      this.pPool = Array.from({ length: P_MAX }, () => ({
        kind: 'embers' as const, x: 0, y: 0, z: 0, vx: 0, vy: 0,
        life: 0, maxLife: 1, size: 0.02, baseAlpha: 0,
        r: 1, g: 1, b: 1, tr: 1, tg: 1, tb: 1,
        seed: 0, stretch: 1, shape: 0, rotSpeed: 0, speedMul: 1,
        grav: 0, drag: 0,
        zoneId: '', useDepth: 0, zoneDepth: 0.55, depthFeather: 0.06,
      }));
      this.pLiveCount = 0;
      this.updateParticleScale();
    }

    this.pCurves = zones.map((z) => {
      if (z.points.length === 0) return null;
      const pts = z.points.map(
        (p) => new THREE.Vector3((p.x - 0.5) * CARD_WORLD_W, (0.5 - p.y) * CARD_WORLD_H, 0)
      );
      if (pts.length === 1) pts.push(pts[0].clone());
      return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
    });
    this.pAcc = zones.map((z) => prevAccById.get(z.id) ?? 0);
    this.pBurstT = zones.map((z) => prevBurstById.get(z.id) ?? 0);

    // Rebuild lightning meshes only when lightning zone membership or tint changes
    const lightningKey = zones
      .filter((z) => z.type === 'lightning')
      .map((z) => `${z.id}:${z.tint || '#ffffff'}`)
      .join('|');
    if (lightningKey !== this.pLightningKey) {
      this.pLightningKey = lightningKey;
      const prevLightning = new Map(this.pLightning.map((l) => [l.zoneId, l]));
      this.pLightning.forEach((l) => {
        this.pGroup().remove(l.line, l.branch);
        l.line.geometry.dispose();
        l.branch.geometry.dispose();
        (l.line.material as THREE.Material).dispose();
        (l.branch.material as THREE.Material).dispose();
      });
      this.pLightning = [];
      zones.forEach((z, zoneIdx) => {
        if (z.type !== 'lightning') return;
        const tint = this.pTint[zoneIdx];
        const mkLine = (baseHex: number) => {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 3), 3));
          const col = new THREE.Color(baseHex);
          if (tint) col.multiply(tint);
          const { material, uniforms } = createLightningMaterial(this.depthSlot.depthTex, col);
          uniforms.uUseDepth.value = z.useDepthMap ? 1 : 0;
          uniforms.uZoneDepth.value = z.depth;
          uniforms.uDepthFeather.value = z.depthFeather;
          const line = new THREE.Line(geo, material);
          line.frustumCulled = false;
          line.renderOrder = 2.1;
          line.visible = false;
          this.pGroup().add(line);
          return { line, material };
        };
        const main = mkLine(0xd8f2ff);
        const sub = mkLine(0x8fc8ff);
        sub.line.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 3), 3));
        const old = prevLightning.get(z.id);
        this.pLightning.push({
          zoneId: z.id,
          zoneIdx,
          line: main.line,
          branch: sub.line,
          lineMat: main.material,
          branchMat: sub.material,
          timer: old ? old.timer : 0.5 + Math.random() * 2,
          flash: 0,
        });
      });
    } else {
      // Fast uniform + index update across slider drags without shader recompilation
      this.pLightning.forEach((l) => {
        const idx = zones.findIndex((z) => z.id === l.zoneId);
        l.zoneIdx = idx;
        const z = idx >= 0 ? zones[idx] : undefined;
        if (!z) return;
        [l.lineMat, l.branchMat].forEach((m) => {
          m.uniforms.uUseDepth.value = z.useDepthMap ? 1 : 0;
          m.uniforms.uZoneDepth.value = z.depth;
          m.uniforms.uDepthFeather.value = z.depthFeather;
        });
      });
    }

    if (this.pPoints) {
      this.pPoints.visible = zones.some((z) => z.enabled && z.points.length > 0);
    }
  }

  private pGroup(): THREE.Group {
    return this.group;
  }

  private updateParticleScale(): void {
    if (!this.pUniforms || !this.renderer) return;
    const h = this.renderer.domElement.height;
    this.pUniforms.uScaleH.value = h * 0.5 * this.camera.projectionMatrix.elements[5];
    this.pUniforms.uPixelRatio.value = 1; // domElement.height already includes pixelRatio
  }

  private spawnParticle(
    kind: SimParticle['kind'],
    curve: THREE.CatmullRomCurve3,
    zone: ParticleZone,
    zoneIdx = 0
  ): void {
    const pool = this.pPool;
    let slot: SimParticle;
    if (this.pLiveCount < P_MAX) {
      slot = pool[this.pLiveCount];
      this.pLiveCount += 1;
    } else {
      this.pCursor = (this.pCursor + 1) % P_MAX;
      slot = pool[this.pCursor];
    }
    const u = Math.random();
    const pt = curve.getPointAt(u, this.pTmpVec);
    const sp = Math.max(0.2, zone.speed);
    slot.kind = kind;
    // Emission dispersion: uniform disc around the spline point (card-fraction space).
    const sr = zone.spread * Math.sqrt(Math.random());
    const sa = Math.random() * Math.PI * 2;
    slot.x = pt.x + Math.cos(sa) * sr * CARD_WORLD_W;
    slot.y = pt.y + Math.sin(sa) * sr * CARD_WORLD_H;
    slot.z = this.FACE_Z + 0.008 + Math.random() * 0.03;
    slot.seed = Math.random() * 100;
    slot.rotSpeed = 0;
    slot.speedMul = sp;
    switch (kind) {
      case 'embers': {
        slot.shape = 0;
        slot.vx = (Math.random() - 0.5) * 0.06 * sp;
        slot.vy = (0.12 + Math.random() * 0.22) * sp;
        slot.maxLife = (1.8 + Math.random() * 2.6) / sp;
        slot.size = (0.018 + Math.random() * 0.026) * zone.size;
        slot.baseAlpha = 0.95;
        slot.stretch = 1.15;
        slot.r = 1; slot.g = 0.72; slot.b = 0.28;
        break;
      }
      case 'rain': {
        slot.shape = 1;
        const depthLayer = 0.65 + Math.random() * 0.55;
        slot.vx = (-0.24 - Math.random() * 0.08) * sp * depthLayer;
        slot.vy = -(1.6 + Math.random() * 0.8) * sp * depthLayer;
        slot.maxLife = 2.2;
        slot.size = (0.075 + Math.random() * 0.055) * zone.size * (0.8 + 0.35 * depthLayer);
        slot.baseAlpha = 0.52 + 0.36 * ((depthLayer - 0.65) / 0.55);
        slot.stretch = 5.8 + Math.random() * 2.2;
        slot.r = 0.62; slot.g = 0.78; slot.b = 1.0;
        break;
      }
      case 'droplets': {
        slot.shape = 3;
        const slider = Math.random() > 0.62;
        slot.vx = (Math.random() - 0.5) * 0.008 * sp;
        slot.vy = slider
          ? -(0.045 + Math.random() * 0.085) * sp
          : -(0.004 + Math.random() * 0.016) * sp;
        slot.maxLife = slider
          ? (2.4 + Math.random() * 2.4) / Math.sqrt(sp)
          : 3.2 + Math.random() * 3.2;
        slot.size = (slider ? 0.052 + Math.random() * 0.034 : 0.032 + Math.random() * 0.026) * zone.size;
        slot.baseAlpha = slider ? 0.95 : 0.82;
        slot.stretch = 1.06;
        slot.speedMul = slider ? sp : sp * 0.25;
        slot.r = 0.78; slot.g = 0.91; slot.b = 1.0;
        break;
      }
      case 'wind': {
        slot.shape = 2;
        const tan = curve.getTangentAt(u, this.pTmpVec);
        const v = (0.26 + Math.random() * 0.18) * sp;
        slot.vx = tan.x * v;
        slot.vy = tan.y * v;
        slot.maxLife = (2.8 + Math.random() * 2.8) / sp;
        slot.size = (0.036 + Math.random() * 0.028) * zone.size;
        slot.baseAlpha = 0.72;
        slot.stretch = 1.85 + Math.random() * 0.55;
        slot.rotSpeed = (Math.random() - 0.5) * 2.8 * sp;
        const lm = Math.random();
        slot.r = 0.78 + lm * 0.18;
        slot.g = 0.88 - lm * 0.08;
        slot.b = 0.60 + (1 - lm) * 0.20;
        break;
      }
      case 'dust': {
        slot.shape = 4;
        const isMist = Math.random() > 0.72;
        slot.vx = (Math.random() - 0.5) * 0.055 * sp;
        slot.vy = (Math.random() - 0.5) * 0.035 * sp;
        slot.maxLife = (4 + Math.random() * 4) / sp;
        slot.size = (isMist ? 0.075 + Math.random() * 0.06 : 0.020 + Math.random() * 0.022) * zone.size;
        slot.baseAlpha = isMist ? 0.14 : 0.36;
        slot.stretch = isMist ? 1.25 : 1;
        slot.r = 0.88; slot.g = 0.82; slot.b = 0.70;
        break;
      }
      default: {
        // flash glow along a lightning strike
        slot.shape = 0;
        slot.vx = 0; slot.vy = 0;
        slot.maxLife = 0.32;
        slot.size = 0.11 * zone.size;
        slot.baseAlpha = 0.75;
        slot.stretch = 1;
        slot.r = 0.82; slot.g = 0.93; slot.b = 1.0;
      }
    }
    slot.maxLife *= zone.lifetime;
    slot.baseAlpha *= zone.alpha;
    const tint = this.pTint[zoneIdx];
    slot.tr = tint ? tint.r : 1;
    slot.tg = tint ? tint.g : 1;
    slot.tb = tint ? tint.b : 1;
    slot.r *= slot.tr;
    slot.g *= slot.tg;
    slot.b *= slot.tb;
    slot.grav = zone.gravity;
    slot.drag = zone.drag;
    slot.zoneId = zone.id;
    slot.useDepth = zone.useDepthMap ? 1 : 0;
    slot.zoneDepth = zone.depth;
    slot.depthFeather = zone.depthFeather;
    if (zone.dirSpread > 0.001 && (slot.vx !== 0 || slot.vy !== 0)) {
      const ang = (Math.random() * 2 - 1) * zone.dirSpread * (Math.PI / 2);
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const { vx, vy } = slot;
      slot.vx = vx * cosA - vy * sinA;
      slot.vy = vx * sinA + vy * cosA;
    }
    slot.life = slot.maxLife;
  }

  private strikeLightning(entry: (typeof this.pLightning)[number]): void {
    const zone = this.pZones[entry.zoneIdx];
    const curve = this.pCurves[entry.zoneIdx];
    if (!zone || !curve) return;
    const pts = curve.getSpacedPoints(42);
    const posAttr = entry.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    const tmp = this.pTmpVec;
    for (let i = 0; i <= 42 && i < 48; i++) {
      const p = pts[Math.min(i, pts.length - 1)];
      const pn = pts[Math.min(i + 1, pts.length - 1)];
      const pp = pts[Math.max(i - 1, 0)];
      tmp.subVectors(pn, pp);
      const len = Math.hypot(tmp.x, tmp.y) || 1;
      const env = Math.sin((i / 42) * Math.PI);
      const off = (Math.random() - 0.5) * 0.07 * env;
      posAttr.setXYZ(
        i,
        p.x + (-tmp.y / len) * off,
        p.y + (tmp.x / len) * off,
        this.FACE_Z + 0.028 + Math.random() * 0.012
      );
    }
    posAttr.needsUpdate = true;
    entry.line.geometry.setDrawRange(0, 43);

    const bAttr = entry.branch.geometry.getAttribute('position') as THREE.BufferAttribute;
    const startIdx = 14 + Math.floor(Math.random() * 18);
    const sp0 = pts[Math.min(startIdx, pts.length - 1)];
    const ang = Math.random() > 0.5 ? -0.9 : -2.2;
    let bx = sp0.x;
    let by = sp0.y;
    for (let i = 0; i < 10; i++) {
      bAttr.setXYZ(i, bx, by, this.FACE_Z + 0.03);
      bx += Math.cos(ang) * 0.05 + (Math.random() - 0.5) * 0.03;
      by += Math.sin(ang) * 0.05;
    }
    bAttr.needsUpdate = true;
    entry.line.visible = true;
    entry.branch.visible = true;

    for (let i = 0; i < 18; i++) this.spawnParticle('flash', curve, zone, entry.zoneIdx);
    entry.flash = 0.36;
  }

  private updateParticles(dt: number, t: number): void {
    if (!this.pPoints || !this.pGeo) return;
    const hasEmitter = this.pZones.some((z) => z.enabled && z.points.length > 0);
    if (this.pLiveCount === 0 && (!hasEmitter || dt === 0)) return;

    this.pZones.forEach((zone, zi) => {
      const curve = this.pCurves[zi];
      if (!curve || !zone.enabled || zone.points.length === 0) return;
      if (zone.type === 'lightning') {
        const entry = this.pLightning.find((l) => l.zoneIdx === zi);
        if (!entry) return;
        entry.timer -= dt;
        if (entry.timer <= 0 && zone.intensity > 0.02) {
          this.strikeLightning(entry);
          entry.timer = (1.2 + Math.random() * 2.8) / zone.intensity;
        }
        if (entry.flash > 0) {
          entry.flash -= dt;
          const o =
            (entry.flash > 0.27
              ? 1
              : entry.flash > 0.21
                ? 0.2
                : entry.flash > 0.14
                  ? 0.92
                  : Math.max(0, entry.flash / 0.14) * 0.8) *
            clamp(zone.alpha, 0, 1);
          entry.lineMat.uniforms.uOpacity.value = o;
          entry.branchMat.uniforms.uOpacity.value = o * 0.8;
          if (entry.flash <= 0) {
            entry.line.visible = false;
            entry.branch.visible = false;
          }
        }
        return;
      }
      if (zone.burstInterval > 0) {
        // Burst emission mode: instant volleys at a steady interval.
        this.pBurstT[zi] -= dt;
        if (this.pBurstT[zi] <= 0) {
          this.pBurstT[zi] = zone.burstInterval * (0.85 + Math.random() * 0.3);
          const count = Math.round(zone.burstCount * zone.intensity);
          for (let i = 0; i < count; i++) this.spawnParticle(zone.type, curve, zone, zi);
        }
        return;
      }
      this.pAcc[zi] += zone.rate * zone.intensity * dt;
      while (this.pAcc[zi] >= 1) {
        this.pAcc[zi] -= 1;
        this.spawnParticle(zone.type, curve, zone, zi);
      }
    });

    const pos = this.pGeo.getAttribute('position') as THREE.BufferAttribute;
    const col = this.pGeo.getAttribute('aColor') as THREE.BufferAttribute;
    const alp = this.pGeo.getAttribute('aAlpha') as THREE.BufferAttribute;
    const siz = this.pGeo.getAttribute('aSize') as THREE.BufferAttribute;
    const rot = this.pGeo.getAttribute('aRot') as THREE.BufferAttribute;
    const str = this.pGeo.getAttribute('aStretch') as THREE.BufferAttribute;
    const shp = this.pGeo.getAttribute('aShape') as THREE.BufferAttribute;
    const dcfg = this.pGeo.getAttribute('aDepthCfg') as THREE.BufferAttribute;

    const pool = this.pPool;
    let i = 0;
    while (i < this.pLiveCount) {
      const p = pool[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.pLiveCount -= 1;
        if (i < this.pLiveCount) {
          pool[i] = pool[this.pLiveCount];
          pool[this.pLiveCount] = p;
        }
        continue;
      }
      switch (p.kind) {
        case 'embers':
          p.vy += 0.055 * dt;
          p.vx += Math.sin(t * 2.8 + p.seed * 17) * 0.08 * dt;
          break;
        case 'rain':
          p.vy -= 0.75 * dt;
          break;
        case 'droplets': {
          // Stick-slip water trickling down the card glass with terminal velocity
          const slip = Math.pow(0.5 + 0.5 * Math.sin(t * 4.2 + p.seed * 19), 2);
          p.vy -= (0.015 + 0.075 * slip) * p.speedMul * dt;
          p.vx += Math.sin(t * 2.6 + p.seed * 23) * 0.018 * p.speedMul * dt;
          p.vy = Math.max(p.vy, -0.55 * Math.max(0.4, p.speedMul));
          break;
        }
        case 'wind':
          p.vx += Math.sin(t * 1.4 + p.seed * 9) * 0.03 * dt;
          p.vy += Math.cos(t * 1.2 + p.seed * 7) * 0.025 * dt;
          break;
        case 'dust':
          p.vx += Math.sin(t * 0.8 + p.seed * 11) * 0.014 * dt;
          p.vy += Math.cos(t * 0.7 + p.seed * 13) * 0.012 * dt;
          break;
        default:
          break;
      }
      p.vy -= p.grav * 1.4 * dt;
      if (p.drag > 0.001) {
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const fx = p.x / CARD_WORLD_W + 0.5;
      const fy = 0.5 - p.y / CARD_WORLD_H;
      if (fx < 0.03 || fx > 0.97 || fy < 0.02 || fy > 0.82) {
        p.life = 0;
        this.pLiveCount -= 1;
        if (i < this.pLiveCount) {
          pool[i] = pool[this.pLiveCount];
          pool[this.pLiveCount] = p;
        }
        continue;
      }

      const ageFrac = 1 - p.life / p.maxLife;
      const fadeIn = Math.min(1, ageFrac / 0.12);
      const fadeOut = 1 - Math.max(0, (ageFrac - 0.7) / 0.3);
      let a = p.baseAlpha * fadeIn * fadeOut;
      let size = p.size;
      let stretchVal = p.stretch;
      let rotVal = 0;

      if (p.kind === 'embers') {
        const cool = Math.min(1, ageFrac * 1.15);
        col.setXYZ(
          i,
          (1.0 - 0.12 * cool) * p.tr,
          (0.88 - 0.70 * cool) * p.tg,
          (0.42 - 0.38 * cool) * p.tb
        );
        a *= 0.68 + 0.32 * Math.sin(t * 12 + p.seed * 40);
        size *= 0.85 + 0.3 * Math.sin(t * 9 + p.seed * 31);
        const spd = Math.hypot(p.vx, p.vy);
        stretchVal = Math.min(2.4, 1.05 + spd * 2.2);
        rotVal = spd > 0.05 ? -Math.atan2(p.vy, p.vx) : 0;
      } else {
        col.setXYZ(i, p.r, p.g, p.b);
        if (p.kind === 'rain') {
          rotVal = -Math.atan2(p.vy, p.vx);
        } else if (p.kind === 'wind') {
          rotVal =
            -Math.atan2(p.vy, p.vx) +
            Math.sin(t * 3.1 + p.seed) * 0.45 +
            t * p.rotSpeed * 0.35;
        } else if (p.kind === 'droplets') {
          size *= (0.68 + 0.32 * fadeIn) * (0.76 + 0.24 * fadeOut);
          stretchVal = clamp(1.04 + Math.abs(p.vy) * 1.15, 1.04, 1.48);
        }
      }

      const z = this.pZoneById.get(p.zoneId);
      dcfg.setXYZ(
        i,
        z ? (z.useDepthMap ? 1 : 0) : p.useDepth,
        z ? z.depth : p.zoneDepth,
        z ? z.depthFeather : p.depthFeather
      );
      pos.setXYZ(i, p.x, p.y, p.z);
      alp.setX(i, Math.max(0, a));
      siz.setX(i, Math.max(0.001, size));
      rot.setX(i, rotVal);
      str.setX(i, stretchVal);
      shp.setX(i, p.shape);
      i += 1;
    }

    const liveCount = this.pLiveCount;
    this.pGeo.setDrawRange(0, liveCount);
    if (liveCount > 0) {
      const attrs = [pos, col, alp, siz, rot, str, shp, dcfg];
      for (let k = 0; k < attrs.length; k++) {
        const attr = attrs[k];
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, liveCount * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }

  public syncHolo(holo: HoloConfig): void {
    this.holoConfig = { ...holo };
    if (!this.ok) return;
    const styleNum = holoStyleToNumber(holo.style);
    const useMask = holo.maskMode !== 'full' ? 1 : 0;

    [this.holoFront, this.holoBack].forEach((entry, idx) => {
      entry.uniforms.uStyle.value = styleNum;
      entry.uniforms.uSparkle.value = clamp(holo.sparkle ?? 0.9, 0, 2);
      entry.uniforms.uPatternScale.value = clamp(holo.patternScale || 1, 0.4, 3);
      entry.uniforms.uTint.value.set(holo.tintColor || '#ffffff');
      if (idx === 0) {
        entry.uniforms.uMaskTex.value = useMask ? this.holoMaskTex : entry.fallbackMask;
        entry.uniforms.uUseMask.value = useMask;
        entry.mesh.visible = holo.enabled;
      } else {
        entry.uniforms.uMaskTex.value = entry.fallbackMask;
        entry.uniforms.uUseMask.value = 0;
        entry.mesh.visible = holo.enabled && holo.backEnabled;
      }
    });
  }

  public syncStage(stage: StageConfig): void {
    if (!this.ok) return;
    this.pedestalGroup.visible = stage.showPedestal;
    this.keyLight.castShadow = stage.showPedestal;
    this.renderer.shadowMap.autoUpdate = stage.showPedestal;
    this.starsPoints.visible = stage.showStars;
    this.renderer.toneMappingExposure = clamp(stage.exposure, 0.5, 2.0);
    this.depthExplode = clamp(stage.depthExplode, 0, 1);

    const rad = (stage.lightAngleDeg * Math.PI) / 180;
    this.keyLight.position.set(Math.sin(rad) * 5.8, 4.8, Math.cos(rad) * 6.2);

    this.finishDebugFront.visible = stage.inspectFinishMask;
    this.finishDebugBack.visible = stage.inspectFinishMask;

    if (stage.environment !== this.currentEnvKey) {
      this.currentEnvKey = stage.environment;
      const meta = STAGE_ENVIRONMENTS.find((e) => e.key === stage.environment) ?? STAGE_ENVIRONMENTS[0];
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.setHex(meta.fogHex);
      }
      if (this.envMap) this.envMap.dispose();
      this.envMap = createStudioEnvTexture(this.renderer, stage.environment);
      this.scene.environment = this.envMap;
      const isLight = stage.environment === 'studio-light';
      this.ambientLight.intensity = isLight ? 0.85 : 0.45;
    }
  }

  private layoutFrontStackPositions(): void {
    const baseZ = this.FACE_Z;
    const explodeExtra = this.depthExplode * 0.04;
    // Depth mode Z stack (each layer separated to avoid z-fighting):
    // art +0.002 | wall top +0.048 | plate/overlayZ +0.054 | holo +0.056 | crystals +0.0585
    const reliefStart =
      baseZ + (this.depthModeActive ? 0.052 : 0.004 + this.layerTopZ) + explodeExtra;
    const fh = this.borderReliefHeight * 0.0016 * (this.depthModeActive ? 0.35 : 1);

    if (this.borderReliefSlot) {
      this.borderReliefSlot.mesh.position.z = reliefStart;
      this.borderReliefSlot.mesh.scale.z = Math.max(fh, 0.0004);
      this.borderReliefSlot.material.opacity = this.borderOpacity;
    }

    const overlayZ =
      reliefStart + (this.depthModeActive ? 0.002 : fh + 0.002) + explodeExtra * 0.3;
    this.frontOverlayMesh.position.z = overlayZ;
    this.framePlateMesh.position.z = overlayZ;

    this.crystalSlots.forEach((slot) => {
      slot.mesh.position.z = overlayZ + (this.depthModeActive ? 0.0045 : 0.0025);
      slot.bezel.position.z = slot.mesh.position.z - 0.003;
    });

    this.holoFront.mesh.position.z = overlayZ + (this.depthModeActive ? 0.002 : 0.006);
    this.gemTextMesh.position.z =
      overlayZ + this.maxCrystalHeight + (this.depthModeActive ? 0.004 : 0.008);
    this.finishDebugFront.position.z = this.gemTextMesh.position.z + 0.004;
  }

  private startLoop(): void {
    const clock = new THREE.Clock();
    const tick = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = clamp(clock.getDelta(), 0.001, 0.06);
      if (document.hidden) return;
      const t = clock.elapsedTime;

      const flipEase = 1 - Math.exp(-9.0 * dt);
      const rotEase = 1 - Math.exp(-10.5 * dt);
      const damp = Math.pow(0.025, dt);

      if (this.flipTarget != null) {
        const diff = this.flipTarget - this.targetRY;
        this.targetRY += diff * flipEase;
        if (Math.abs(diff) < 0.002) {
          this.targetRY = this.flipTarget;
          this.flipTarget = null;
        }
      } else if (!this.autoSpin) {
        this.targetRY += this.velY * (dt * 60);
        this.targetRX = clamp(this.targetRX + this.velX * (dt * 60), -1.25, 1.25);
        this.velY *= damp;
        this.velX *= damp;
      }

      if (this.autoSpin && !this.reducedMotion) {
        this.targetRY += 0.65 * dt;
      }

      this.group.rotation.y += (this.targetRY - this.group.rotation.y) * rotEase;
      this.group.rotation.x += (this.targetRX - this.group.rotation.x) * rotEase;
      this.group.position.x = this.panX;
      this.group.position.y = this.panY + 0.06 + (this.reducedMotion ? 0 : Math.sin(t * 1.1) * 0.042);

      if (this.starsPoints.visible && !this.reducedMotion) {
        this.starsPoints.rotation.y = t * 0.018;
      }

      const holoInt = this.holoConfig.enabled ? this.holoConfig.intensity : 0;
      const holoSpd = this.holoConfig.speed;
      this.holoFront.uniforms.uTime.value = t * holoSpd;
      this.holoFront.uniforms.uIntensity.value = holoInt;
      this.holoFront.uniforms.uTilt.value.set(this.group.rotation.y, this.group.rotation.x);

      this.holoBack.uniforms.uTime.value = t * holoSpd;
      this.holoBack.uniforms.uIntensity.value = this.holoConfig.backEnabled ? holoInt : 0;
      this.holoBack.uniforms.uTilt.value.set(this.group.rotation.y + Math.PI, this.group.rotation.x);

      const tiltX = Math.sin(this.group.rotation.y);
      const tiltY = Math.sin(this.group.rotation.x);
      this.crystalSlots.forEach((slot) => {
        slot.uniforms.uTime.value = t;
        slot.uniforms.uTilt.value.set(tiltX, tiltY);
      });

      // Layer parallax + motion shader clock
      this.pointerPar.x += (this.pointerTarget.x - this.pointerPar.x) * 0.1;
      this.pointerPar.y += (this.pointerTarget.y - this.pointerPar.y) * 0.1;

      let lvx = Math.sin(this.group.rotation.y) * 1.25 - this.pointerPar.x * 0.65;
      let lvy = Math.sin(this.group.rotation.x) * 1.25 + this.pointerPar.y * 0.65;
      if (this.parallaxIdle && !this.reducedMotion) {
        lvx += Math.sin(t * 0.55) * 0.11;
        lvy += Math.sin(t * 0.42 + 1.3) * 0.07;
      }
      this.layerView.x = clamp(lvx, -1, 1);
      this.layerView.y = clamp(lvy, -1, 1);
      this.layerView.intensity = this.parallaxIntensity;

      const rep = 1 / (1 + LAYER_HEADROOM);
      const baseOff = (1 - rep) / 2;
      this.layerSlots.forEach((slot) => {
        if (!slot.config || !slot.mesh.visible) return;
        const sh = layerShift(slot.config, this.layerView);
        slot.texture.repeat.set(rep, rep);
        slot.texture.offset.set(baseOff - (sh.x / CARD_CANVAS_W) * rep, baseOff + (sh.y / CARD_CANVAS_H) * rep);
        slot.motion.uMotionTime.value = this.reducedMotion ? 0 : t;
      });

      if (this.depthSlot.mesh.visible) {
        this.depthSlot.uniforms.uTime.value = this.reducedMotion ? 0 : t;
        // Collapse mesh displacement near edge-on views (|cos| -> 0 at 90°)
        this.tmpVec.set(0, 0, 1).applyQuaternion(this.group.quaternion);
        this.depthSlot.uniforms.uAngleFade.value = clamp(Math.abs(this.tmpVec.z) * 1.5, 0.12, 1);
        this.group.worldToLocal(this.depthSlot.uniforms.uLocalCamPos.value.copy(this.camera.position));
        this.depthSlot.uniforms.uLocalCamPos.value.z -= this.depthSlot.mesh.position.z;

        this.tmpQuat.copy(this.group.quaternion).invert();
        this.tmpVec.copy(this.keyLight.position).normalize().applyQuaternion(this.tmpQuat);
        this.depthSlot.uniforms.uLightDir.value.copy(this.tmpVec);
      }

      if (this.pUniforms || this.pLightning.length > 0) {
        const hasDepth = this.depthSlot.mesh.visible ? 1 : 0;
        const pCam = this.group.worldToLocal(this.pTmpVec.copy(this.camera.position));
        const pTime = this.reducedMotion ? 0 : t;
        const dStr = this.depthSlot.uniforms.uDepthStrength.value;
        const dFocus = this.depthSlot.uniforms.uFocusPlane.value;
        const dSway = this.depthSlot.uniforms.uIdleSway.value;
        if (this.pUniforms) {
          this.pUniforms.uHasDepth.value = hasDepth;
          this.pUniforms.uLocalCamPos.value.copy(pCam);
          this.pUniforms.uTime.value = pTime;
          this.pUniforms.uDepthStrength.value = dStr;
          this.pUniforms.uFocusPlane.value = dFocus;
          this.pUniforms.uIdleSway.value = dSway;
        }
        this.pLightning.forEach((l) => {
          [l.lineMat, l.branchMat].forEach((m) => {
            m.uniforms.uHasDepth.value = hasDepth;
            m.uniforms.uLocalCamPos.value.copy(pCam);
            m.uniforms.uTime.value = pTime;
            m.uniforms.uDepthStrength.value = dStr;
            m.uniforms.uFocusPlane.value = dFocus;
            m.uniforms.uIdleSway.value = dSway;
          });
        });
      }

      this.updateParticles(this.reducedMotion ? 0 : dt, t);

      this.renderer.render(this.scene, this.camera);

      const facingNow: 'front' | 'back' = Math.cos(this.group.rotation.y) >= 0 ? 'front' : 'back';
      if (facingNow !== this.facing) {
        this.facing = facingNow;
        this.onFaceChange?.(facingNow);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public showFace(face: 'front' | 'back'): void {
    const base = face === 'back' ? Math.PI : 0;
    const twoPi = Math.PI * 2;
    let current = this.targetRY % twoPi;
    if (current < 0) current += twoPi;
    let delta = (base - current + twoPi) % twoPi;
    if (delta > Math.PI) delta -= twoPi;
    this.flipTarget = this.targetRY + delta;
    this.targetRX = -0.05;
    this.velX = 0;
    this.velY = 0;
  }

  public showGlintAngle(): void {
    // 3/4 oblique showcase tilt ideal for inspecting Relief, Varnish & Holographic Foil
    const baseTarget = this.facing === 'back' ? Math.PI : 0;
    const twoPi = Math.PI * 2;
    let current = this.targetRY % twoPi;
    if (current < 0) current += twoPi;
    let delta = (baseTarget - current + twoPi) % twoPi;
    if (delta > Math.PI) delta -= twoPi;
    this.flipTarget = this.targetRY + delta + 0.44;
    this.targetRX = -0.18;
    this.velX = 0;
    this.velY = 0;
  }

  public flip(): void {
    this.flipTarget = this.targetRY + Math.PI;
    this.velY = 0;
  }

  public resetView(): void {
    this.targetRX = -0.06;
    this.targetRY = 0.28;
    this.flipTarget = null;
    this.velX = 0;
    this.velY = 0;
    this.panX = 0;
    this.panY = 0;
    this.camera.position.set(0, -0.04, 7.6);
  }

  public setAutoSpin(on: boolean): void {
    this.autoSpin = on;
  }

  public setPanMode(on: boolean): void {
    this.panMode = on;
  }

  public setZoomDelta(delta: number): void {
    this.camera.position.z = clamp(this.camera.position.z + delta, 3.8, 11.0);
  }

  public getLayerView(): LayerView {
    return { ...this.layerView };
  }

  public snapshot(transparentBackground = false): string | null {
    if (!this.ok) return null;
    const pedVis = this.pedestalGroup.visible;
    const starVis = this.starsPoints.visible;
    if (transparentBackground) {
      this.pedestalGroup.visible = false;
      this.starsPoints.visible = false;
    }
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/png');
    if (transparentBackground) {
      this.pedestalGroup.visible = pedVis;
      this.starsPoints.visible = starVis;
      this.renderer.render(this.scene, this.camera);
    }
    return url;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.cleanupHandlers.forEach((fn) => fn());
    this.envMap?.dispose();
    this.scene?.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m?.dispose());
      }
    });
    this.baseTex?.dispose();
    this.backTex?.dispose();
    this.frontOverlayTex?.dispose();
    this.gemTextTex?.dispose();
    this.frontVarnishTex?.dispose();
    this.frontReliefTex?.dispose();
    this.backVarnishTex?.dispose();
    this.backReliefTex?.dispose();
    this.holoMaskTex?.dispose();
    this.depthSlot?.artTex.dispose();
    this.depthSlot?.depthTex.dispose();
    this.depthSlot?.normalTex.dispose();
    this.layerSlots.forEach((s) => s.texture.dispose());
    this.crystalSlots.forEach((c) => {
      c.placeholderTex.dispose();
      c.gemTex?.dispose();
      c.customTex?.dispose();
      c.numTex.dispose();
    });
    this.holoFront?.fallbackMask.dispose();
    this.holoBack?.fallbackMask.dispose();
    this.pLightning.forEach((l) => {
      l.line.geometry.dispose();
      l.branch.geometry.dispose();
      (l.line.material as THREE.Material).dispose();
      (l.branch.material as THREE.Material).dispose();
    });
    this.renderer?.dispose();
    this.renderer?.domElement?.remove();
  }
}
