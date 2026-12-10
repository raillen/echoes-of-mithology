import * as THREE from 'three';
import {
  CARD_WORLD_H,
  CARD_WORLD_R,
  CARD_WORLD_W,
  DEPTH_HEADROOM,
  type DepthRenderMethod,
  type GemGeometryMeta,
  type LayerAnimMode,
  type StageEnvironmentKey,
} from '../types/card';

/**
 * Generates an interactive studio softbox environment texture via PMREMGenerator
 * so metallic borders, spot varnish clearcoat, and crystal domes reflect crisp light strips
 * immediately without waiting on external HDR downloads.
 */
export function createStudioEnvTexture(
  renderer: THREE.WebGLRenderer,
  mode: StageEnvironmentKey
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const isLight = mode === 'studio-light';
  const isDusk = mode === 'arcane-dusk';
  envScene.background = new THREE.Color(isLight ? 0xe5eaf4 : isDusk ? 0x16102b : 0x0b0d17);

  const addPanel = (
    color: number,
    intensity: number,
    size: [number, number],
    pos: [number, number, number],
    lookAt: [number, number, number]
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };

  // Key overhead warm softbox strip
  addPanel(0xfff4e0, isLight ? 2.4 : 3.2, [9, 3.2], [4, 7, 5], [0, 0, 0]);
  // Cool side fill panel for crisp bevel & varnish highlights
  addPanel(0xaac8ff, isLight ? 1.8 : 2.5, [4.5, 9], [-7, 2, 4], [0, 0, 0]);
  // Diagonal specular kicker strip (sweeps across spot varnish on tilt)
  addPanel(isDusk ? 0xd99eff : 0xffffff, 2.2, [2.2, 10], [6.5, -1, 4], [0, 0, 0]);
  // Back edge rim panel
  addPanel(isDusk ? 0x76b8ff : 0xffe0b2, 1.9, [8, 2.5], [-2, 4, -7], [0, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.035);
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) obj.material.dispose();
    }
  });
  pmrem.dispose();
  return rt.texture;
}

export interface HoloUniforms {
  [uniform: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uIntensity: THREE.IUniform<number>;
  uSparkle: THREE.IUniform<number>;
  uTilt: THREE.IUniform<THREE.Vector2>;
  uStyle: THREE.IUniform<number>;
  uPatternScale: THREE.IUniform<number>;
  uTint: THREE.IUniform<THREE.Color>;
  uMaskTex: THREE.IUniform<THREE.Texture>;
  uUseMask: THREE.IUniform<number>;
}

export function createHoloMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: HoloUniforms;
  fallbackMask: THREE.DataTexture;
} {
  const fallbackMask = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  fallbackMask.needsUpdate = true;

  const uniforms: HoloUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0.65 },
    uSparkle: { value: 0.9 },
    uTilt: { value: new THREE.Vector2(0.35, -0.08) },
    uStyle: { value: 0 },
    uPatternScale: { value: 1 },
    uTint: { value: new THREE.Color('#ffffff') },
    uMaskTex: { value: fallbackMask },
    uUseMask: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormV;
      varying vec3 vViewV;
      void main() {
        vUv = uv;
        vNormV = normalMatrix * normal;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormV;
      varying vec3 vViewV;
      uniform float uTime;
      uniform float uIntensity;
      uniform float uSparkle;
      uniform vec2 uTilt;
      uniform float uStyle;
      uniform float uPatternScale;
      uniform vec3 uTint;
      uniform sampler2D uMaskTex;
      uniform float uUseMask;

      float hash21(vec2 p) {
        vec2 q = fract(p * vec2(0.1031, 0.1030));
        q += dot(q, q.yx + 33.33);
        return fract((q.x + q.y) * q.x);
      }

      vec2 hash22(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
      }

      vec3 spectrum(float t) {
        return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67)));
      }

      void main() {
        if (uIntensity <= 0.001) discard;

        float mask = 1.0;
        if (uUseMask > 0.5) {
          mask = texture2D(uMaskTex, vUv).r;
          if (mask <= 0.01) discard;
        }

        vec3 N = normalize(vNormV);
        vec3 V = normalize(vViewV);
        float cosT = clamp(dot(N, V), 0.0, 1.0);
        float fres = 0.04 + 0.96 * pow(1.0 - cosT, 4.2);

        vec2 uvScaled = (vUv - 0.5) * uPatternScale + 0.5;
        vec2 aspectUv = uvScaled * vec2(1.0, 1.545);

        vec3 R = reflect(-V, N);
        vec3 env = mix(vec3(0.04, 0.05, 0.10), vec3(0.85, 0.92, 1.0), smoothstep(-0.5, 0.95, R.y));
        env += vec3(1.0) * pow(clamp(R.x * 0.5 + 0.5, 0.0, 1.0), 6.0) * 0.45;

        float sweepPos = fract(dot(vUv, vec2(0.80, 0.60)) * 1.15 + uTilt.x * 0.38 - uTilt.y * 0.16 + 0.5);
        float sweep = pow(max(0.0, 1.0 - abs(sweepPos - 0.5) * 2.1), 5.0);

        vec3 foil = vec3(0.0);

        if (uStyle < 0.5) {
          // 0: Classic Rainbow & Round Micro-Glitter Sparkles
          float hueCoord = cosT * 1.35 + vUv.x * 0.55 - vUv.y * 0.35 + uTilt.x * 0.45 - uTilt.y * 0.30 + uTime * 0.01;
          vec3 irid = spectrum(hueCoord);

          vec2 cellUV1 = aspectUv * 42.0;
          vec2 id1 = floor(cellUV1);
          vec2 f1 = fract(cellUV1) - 0.5;
          vec2 rnd1 = hash22(id1);
          float d1 = length(f1 - (rnd1 - 0.5) * 0.35);
          float tw1 = pow(0.5 + 0.5 * sin(rnd1.x * 43.0 + cosT * 16.0 + uTilt.x * 9.0 + uTime * 0.9), 8.0);
          float flakeA = smoothstep(0.24, 0.03, d1) * step(0.76, rnd1.y) * tw1;

          vec2 cellUV2 = aspectUv * 18.0 + 3.7;
          vec2 id2 = floor(cellUV2);
          vec2 f2 = fract(cellUV2) - 0.5;
          vec2 rnd2 = hash22(id2);
          float d2 = length(f2 - (rnd2 - 0.5) * 0.35);
          float tw2 = pow(0.5 + 0.5 * sin(rnd2.x * 57.0 + cosT * 12.0 - uTilt.y * 7.0 + uTime * 0.6), 9.0);
          float flakeB = smoothstep(0.20, 0.02, d2) * step(0.84, rnd2.y) * tw2 * 0.85;

          foil = irid * (fres * 1.05 + sweep * 0.42)
               + env * fres * 0.46 * mix(vec3(1.0), irid, 0.65)
               + mix(irid, vec3(1.0), 0.6) * (flakeA + flakeB) * (0.45 + fres * 0.85);
        } else if (uStyle < 1.5) {
          // 1: Cosmos Galaxy Bokeh & Stars
          float hueCoord = sin(aspectUv.x * 2.4 + uTilt.x) * 0.25 + cosT * 1.2 + aspectUv.y * 0.45 + uTime * 0.02;
          vec3 irid = spectrum(hueCoord);
          float stars = 0.0;
          for (int layer = 0; layer < 2; layer++) {
            float sc = layer == 0 ? 11.0 : 21.0;
            vec2 gv = fract(aspectUv * sc) - 0.5;
            vec2 id = floor(aspectUv * sc) + float(layer) * 19.3;
            vec2 rnd = hash22(id);
            vec2 offset = (rnd - 0.5) * 0.55 + uTilt * (layer == 0 ? 0.08 : 0.14);
            float d = length(gv - offset);
            float orb = smoothstep(0.32, 0.04, d) * step(0.58, rnd.x);
            float pulse = pow(0.5 + 0.5 * sin(uTime * 1.4 + rnd.y * 28.0 + uTilt.x * 10.0 - uTilt.y * 8.0), 3.0);
            float ring = smoothstep(0.28, 0.22, d) * smoothstep(0.14, 0.22, d);
            stars += (orb * 0.65 + ring * 0.55) * (0.25 + 0.95 * pulse);
          }
          foil = irid * (fres * 0.95 + sweep * 0.35)
               + mix(irid, vec3(1.0, 0.95, 0.9), 0.5) * stars * (0.65 + fres);
        } else if (uStyle < 2.5) {
          // 2: Cracked Crystal Prism Shards (Voronoi)
          vec2 st = aspectUv * 7.5;
          vec2 i_st = floor(st);
          vec2 f_st = fract(st);
          float minDist = 8.0;
          vec2 bestId = vec2(0.0);
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec2 neighbor = vec2(float(x), float(y));
              vec2 pt = hash22(i_st + neighbor);
              vec2 diff = neighbor + 0.5 + 0.38 * sin(pt * 6.2831 + 0.5) - f_st;
              float dist = length(diff);
              if (dist < minDist) {
                minDist = dist;
                bestId = hash22(i_st + neighbor + 7.1);
              }
            }
          }
          float cellAngle = dot(bestId - 0.5, vec2(uTilt.x * 2.2, uTilt.y * 2.2)) + bestId.x * 3.0;
          float shardFlash = pow(max(0.0, cos(cellAngle * 3.14159 + cosT * 4.0)), 6.0);
          vec3 shardColor = spectrum(bestId.y + uTilt.x * 0.4 + cosT * 0.7);
          float edgeGlow = smoothstep(0.35, 0.62, minDist) * 0.35;
          foil = shardColor * (shardFlash * 1.15 + fres * 0.65 + sweep * 0.35)
               + vec3(1.0) * (edgeGlow * fres + shardFlash * 0.35);
        } else if (uStyle < 3.5) {
          // 3: Luxury Fine Etched Gold Foil (Silk micro-guilloche hairlines)
          vec2 p = aspectUv * 230.0;
          float diagA = pow(0.5 + 0.5 * sin((p.x + p.y) * 0.9 + sin(aspectUv.x * 16.0) * 1.2), 2.0);
          float diagB = pow(0.5 + 0.5 * sin((p.x - p.y) * 0.9 + cos(aspectUv.y * 16.0) * 1.2), 2.0);
          float etch = mix(0.45, 1.0, max(diagA, diagB));
          float glintAngle = sin(dot(aspectUv, vec2(2.8, -1.9)) + uTilt.x * 4.5 + uTilt.y * 3.0);
          vec3 goldPalette = mix(vec3(0.95, 0.74, 0.26), vec3(1.0, 0.95, 0.72), 0.5 + 0.5 * glintAngle);
          vec3 irid = mix(goldPalette, spectrum(cosT * 0.9 + uTilt.x * 0.35), 0.28);
          foil = irid * etch * (fres * 0.78 + sweep * 0.68)
               + goldPalette * sweep * 0.35;
        } else {
          // 4: Arcane Interference Ripples
          vec2 c = (vUv - vec2(0.5, 0.42)) * vec2(1.0, 1.54);
          float r = length(c) * 16.0 * uPatternScale;
          float wave = 0.5 + 0.5 * sin(r - uTime * 1.2 + uTilt.x * 6.0 + uTilt.y * 4.0);
          float ring = pow(wave, 3.0);
          vec3 irid = spectrum(r * 0.08 + cosT * 1.1 + uTilt.x * 0.35);
          foil = irid * (ring * 0.75 + fres * 0.85 + sweep * 0.4)
               + env * fres * 0.35;
        }

        // Micro-glitter grain (all styles): hash cells twinkling with view tilt,
        // like the physical sparkle flecks in real holographic foil.
        if (uSparkle > 0.001) {
          vec2 g1 = aspectUv * 90.0;
          vec2 idG = floor(g1);
          vec2 fG = fract(g1) - 0.5;
          vec2 rndG = hash22(idG);
          float dG = length(fG - (rndG - 0.5) * 0.4);
          float twG = pow(0.5 + 0.5 * sin(rndG.x * 61.0 + uTilt.x * 14.0 - uTilt.y * 10.0 + cosT * 9.0), 6.0);
          float glit = smoothstep(0.34, 0.04, dG) * step(0.82, rndG.y) * twG;

          vec2 g2 = aspectUv * 34.0 + 7.3;
          vec2 id2g = floor(g2);
          vec2 rnd2g = hash22(id2g);
          float d2g = length(fract(g2) - 0.5 - (rnd2g - 0.5) * 0.4);
          float tw2g = pow(0.5 + 0.5 * sin(rnd2g.x * 47.0 - uTilt.x * 11.0 + uTime * 0.7), 8.0);
          float glit2 = smoothstep(0.30, 0.03, d2g) * step(0.88, rnd2g.y) * tw2g * 0.8;

          foil += (vec3(1.0) * 0.75 + spectrum(rndG.x + cosT * 0.8) * 0.6)
                * (glit + glit2) * uSparkle * (0.35 + fres * 0.9);
        }

        foil *= uTint;
        float maskSoft = smoothstep(0.04, 0.92, mask);
        float strength = clamp(uIntensity * 0.4, 0.0, 1.0) * maskSoft;
        gl_FragColor = vec4(foil, strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  return { material, uniforms, fallbackMask };
}

export interface CrystalUniforms {
  [uniform: string]: THREE.IUniform;
  uGemTex: THREE.IUniform<THREE.Texture>;
  uTexReady: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uTilt: THREE.IUniform<THREE.Vector2>;
  uRadius: THREE.IUniform<number>;
  uCenter: THREE.IUniform<THREE.Vector2>;
  uScale: THREE.IUniform<THREE.Vector2>;
  uImgRatio: THREE.IUniform<THREE.Vector2>;
  uMaxR: THREE.IUniform<number>;
  uTint: THREE.IUniform<THREE.Color>;
  uTintActive: THREE.IUniform<number>;
  uCustomTex: THREE.IUniform<THREE.Texture>;
  uHasCustom: THREE.IUniform<number>;
  uCustomCenter: THREE.IUniform<THREE.Vector2>;
  uCustomScale: THREE.IUniform<THREE.Vector2>;
  uNumTex: THREE.IUniform<THREE.Texture>;
  uHasNum: THREE.IUniform<number>;
  uNumTint: THREE.IUniform<THREE.Color>;
}

export function createCrystalDomeMaterial(
  gem: GemGeometryMeta,
  crystalR: number
): { material: THREE.ShaderMaterial; placeholderTex: THREE.DataTexture; uniforms: CrystalUniforms } {
  const placeholderTex = new THREE.DataTexture(new Uint8Array([10, 120, 130, 255]), 1, 1);
  placeholderTex.needsUpdate = true;

  const uniforms: CrystalUniforms = {
    uGemTex: { value: placeholderTex },
    uTexReady: { value: 0 },
    uTime: { value: 0 },
    uTilt: { value: new THREE.Vector2(0, 0) },
    uRadius: { value: crystalR },
    uCenter: { value: new THREE.Vector2(gem.cxFrac, 1 - gem.cyFrac) },
    uScale: {
      value: new THREE.Vector2(
        gem.crystalRatio * gem.rFrac,
        (gem.crystalRatio * gem.rFrac * gem.texW) / gem.texH
      ),
    },
    uImgRatio: {
      value: new THREE.Vector2(1 / gem.rFrac, gem.texH / (gem.rFrac * gem.texW)),
    },
    uMaxR: { value: gem.crystalEdge * 0.98 },
    uTint: { value: new THREE.Color('#26b0a5') },
    uTintActive: { value: 0 },
    uCustomTex: { value: placeholderTex },
    uHasCustom: { value: 0 },
    uCustomCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uCustomScale: { value: new THREE.Vector2(0.35, 0.35) },
    uNumTex: { value: placeholderTex },
    uHasNum: { value: 0 },
    uNumTint: { value: new THREE.Color('#ffffff') },
  };

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vViewV;
      varying vec3 vTanV;
      varying vec3 vBitanV;
      varying vec3 vNormV;
      void main() {
        vLocalPos = position;
        vNormV = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
        vTanV = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
        vBitanV = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vViewV;
      varying vec3 vTanV;
      varying vec3 vBitanV;
      varying vec3 vNormV;

      uniform sampler2D uGemTex;
      uniform float uTexReady;
      uniform float uTime;
      uniform vec2 uTilt;
      uniform float uRadius;
      uniform vec2 uCenter;
      uniform vec2 uScale;
      uniform vec2 uImgRatio;
      uniform float uMaxR;
      uniform vec3 uTint;
      uniform float uTintActive;
      uniform sampler2D uCustomTex;
      uniform float uHasCustom;
      uniform sampler2D uNumTex;
      uniform float uHasNum;
      uniform vec3 uNumTint;
      uniform vec2 uCustomCenter;
      uniform vec2 uCustomScale;

      float hash1(float n) { return fract(sin(n) * 43758.5453123); }
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      vec3 rgb2hsl(vec3 c) {
        float mx = max(max(c.r, c.g), c.b);
        float mn = min(min(c.r, c.g), c.b);
        float l = (mx + mn) * 0.5;
        float s = 0.0;
        float h = 0.0;
        if (mx != mn) {
          float d = mx - mn;
          s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
          if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
          else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
          else h = (c.r - c.g) / d + 4.0;
          h /= 6.0;
        }
        return vec3(h, s, l);
      }

      float hue2rgbF(float p, float q, float t) {
        if (t < 0.0) t += 1.0;
        if (t > 1.0) t -= 1.0;
        if (t < 0.1666667) return p + (q - p) * 6.0 * t;
        if (t < 0.5) return q;
        if (t < 0.6666667) return p + (q - p) * (0.6666667 - t) * 6.0;
        return p;
      }

      vec3 hsl2rgb(vec3 c) {
        if (c.y == 0.0) return vec3(c.z);
        float q = c.z < 0.5 ? c.z * (1.0 + c.y) : c.z + c.y - c.z * c.y;
        float p = 2.0 * c.z - q;
        return vec3(
          hue2rgbF(p, q, c.x + 0.3333333),
          hue2rgbF(p, q, c.x),
          hue2rgbF(p, q, c.x - 0.3333333)
        );
      }

      void main() {
        vec2 p = vLocalPos.xy / uRadius;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);
        float sector = floor((ang / 6.2831853 + 0.5) * 14.0);
        float ring = floor(r * 3.0);
        float facet = r < 0.30 ? 999.0 : sector + ring * 37.0;
        float fh = hash1(facet * 1.37 + 11.0);
        float fh2 = hash1(facet * 2.11 + 47.0);

        vec2 refr = (vec2(fh, fh2) - 0.5) * 0.032 + uTilt * 0.012 * (0.4 + r);
        vec2 sampleUv = uCenter + p * uScale + refr;
        vec2 q = (sampleUv - uCenter) * uImgRatio;
        float qlen = length(q);
        if (qlen > uMaxR) sampleUv = uCenter + (sampleUv - uCenter) * (uMaxR / qlen);

        vec3 base = texture2D(uGemTex, sampleUv).rgb;
        vec3 deepTeal = mix(vec3(0.02, 0.33, 0.38), vec3(0.06, 0.62, 0.66), fh);
        base = mix(deepTeal, base, uTexReady);

        if (uHasCustom > 0.5) {
          vec2 cuv = uCustomCenter + p * uCustomScale + refr * 1.5 * uCustomScale;
          base = texture2D(uCustomTex, clamp(cuv, 0.002, 0.998)).rgb;
        }

        if (uTintActive > 0.5 && uHasCustom < 0.5) {
          // Dome color follows the crystal's own color: take hue/saturation from the
          // chosen tint, keep the gem texture's facet shading (lightness variation).
          // Work in approx sRGB space so hues (esp. teal) don't skew in linear values.
          vec3 baseS = pow(max(base, vec3(0.0001)), vec3(0.4545));
          vec3 tintS = pow(max(uTint, vec3(0.0001)), vec3(0.4545));
          vec3 hslB = rgb2hsl(baseS);
          vec3 hslT = rgb2hsl(tintS);
          float newL = clamp(hslT.z * 0.55 + (hslB.z - 0.32) * 0.95, 0.05, 0.92);
          float newS = clamp(mix(hslB.y, hslT.y, 0.8), 0.0, 1.0);
          base = pow(max(hsl2rgb(vec3(hslT.x, newS, newL)), vec3(0.0001)), vec3(2.2));
        } else if (uTintActive > 0.5) {
          // Custom gem art: gentle hue shift only, preserving the uploaded artwork.
          bool isGoldC = base.r > 0.39 && base.r > base.b + 0.17 && base.g > base.b + 0.06;
          if (!isGoldC) {
            vec3 hslC = rgb2hsl(base);
            float hueDeg = hslC.x * 360.0;
            if (hueDeg >= 130.0 && hueDeg <= 300.0 && hslC.y >= 0.08) {
              hslC.x = rgb2hsl(uTint).x;
              base = hsl2rgb(hslC);
            }
          }
        }

        // Number inlay: sampled in dome space with the same refraction wobble as the gem
        // texture, tinted by the crystal color and shaded by the facet hash — it reads as
        // embedded inside the gem, not pasted on top.
        float numA = 0.0;
        if (uHasNum > 0.5) {
          vec2 numUv = p * 0.5 + 0.5 + refr * 0.6;
          vec4 numTex = texture2D(uNumTex, clamp(numUv, 0.002, 0.998));
          numA = numTex.a;
          vec3 glyph = numTex.rgb * (0.92 + 0.18 * fh) * uNumTint;
          base = mix(base, glyph, numA * 0.97);
        }

        vec3 nLocal = normalize(vec3(p * 0.85, sqrt(max(0.05, 1.0 - r * r))));
        vec3 N = normalize(vTanV * nLocal.x + vBitanV * nLocal.y + vNormV * nLocal.z);
        vec3 V = normalize(vViewV);
        vec3 L = normalize(vec3(0.45, 0.62, 0.78));
        float dif = 0.55 + 0.45 * max(dot(N, L), 0.0);

        float shadeMul = uHasCustom > 0.5 ? 0.95 + fh * 0.05 : 0.80 + fh * 0.40;
        float difUse = uHasCustom > 0.5 ? 0.85 + 0.15 * dif : dif;
        vec3 col = base * difUse * shadeMul;

        vec3 Hv = normalize(L + V);
        float ndoth = clamp(dot(N, Hv), 0.0, 1.0);
        float spec = pow(max(ndoth, 0.0001), 60.0) * 1.25;
        col += vec3(1.0) * spec;
        col += uNumTint * numA * pow(max(ndoth, 0.0001), 3.0) * 0.22;

        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(max(1.0 - ndotv, 0.0001), 2.5);
        float tintMix = uTintActive * (1.0 - uHasCustom);
        col += mix(vec3(0.55, 0.95, 1.0), uTint, tintMix * 0.65) * fres * 0.55;

        float band = pow(max(0.0001, 1.0 - abs(p.x * 0.7 + p.y * 0.7 - uTilt.x * 0.9)), 6.0);
        col += mix(vec3(0.75, 0.97, 1.0), uTint, tintMix * 0.5) * band * 0.35;

        float tw = sin(uTime * 2.4 + facet * 12.9898) * sin(uTime * 1.7 + fh * 40.0);
        float sparkle = smoothstep(0.965, 1.0, tw) * 2.0;
        vec2 grid = floor((p * 0.5 + 0.5) * 14.0);
        float gh = hash2(grid);
        float glint = pow(max(0.0001, 0.5 + 0.5 * sin(uTime * 3.0 + gh * 40.0 + uTilt.x * 6.0 + uTilt.y * 4.0)), 24.0) * step(0.93, gh);
        sparkle += glint * 1.6 * (1.0 - r * 0.3);
        col += vec3(1.0) * sparkle * (1.0 - smoothstep(0.7, 1.0, r)) * (1.0 - uHasCustom * 0.65);

        col *= 1.0 - smoothstep(0.92, 1.0, r) * 0.15;
        float alpha = 1.0 - smoothstep(0.85, 1.0, r);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  return { material, placeholderTex, uniforms };
}

export interface LayerMotionUniforms {
  uMotionTime: { value: number };
  uMotionMode: { value: number }; // 0 none, 1 breath, 2 wave, 3 float
  uMotionIntensity: { value: number };
}

export function motionModeToNumber(mode: LayerAnimMode): number {
  if (mode === 'breath') return 1;
  if (mode === 'wave') return 2;
  if (mode === 'float') return 3;
  return 0;
}

export interface DepthMapUniforms {
  [uniform: string]: THREE.IUniform;
  uArtTex: THREE.IUniform<THREE.Texture>;
  uDepthTex: THREE.IUniform<THREE.Texture>;
  uNormalTex: THREE.IUniform<THREE.Texture>;
  uTime: THREE.IUniform<number>;
  uLocalCamPos: THREE.IUniform<THREE.Vector3>;
  uLightDir: THREE.IUniform<THREE.Vector3>;
  uDepthStrength: THREE.IUniform<number>;
  uFocusPlane: THREE.IUniform<number>;
  uPomWeight: THREE.IUniform<number>;
  uMeshWeight: THREE.IUniform<number>;
  uRelightStrength: THREE.IUniform<number>;
  uAtmosphere: THREE.IUniform<number>;
  uVarnishStrength: THREE.IUniform<number>;
  uIdleSway: THREE.IUniform<number>;
  uPreviewDepth: THREE.IUniform<number>;
  uPreviewNormal: THREE.IUniform<number>;
  uUseNormalMap: THREE.IUniform<number>;
  uNormalStrength: THREE.IUniform<number>;
  uAngleFade: THREE.IUniform<number>;
}

export function depthMethodWeights(_method: DepthRenderMethod): { pom: number; mesh: number } {
  // POM-only pipeline (active). Mesh/hybrid weights kept in git history as backup:
  // mesh {pom:0,mesh:1}, hybrid {pom:0.6,mesh:0.5} — shader displacement path stays dormant at mesh:0.
  return { pom: 1, mesh: 0 };
}

export function createDepthMapMaterial(
  artTexture: THREE.Texture,
  depthTexture: THREE.Texture,
  normalTexture: THREE.Texture
): { material: THREE.ShaderMaterial; uniforms: DepthMapUniforms } {
  const rep = 1 / (1 + DEPTH_HEADROOM);
  const baseOff = (1 - rep) / 2;

  const uniforms: DepthMapUniforms = {
    uArtTex: { value: artTexture },
    uDepthTex: { value: depthTexture },
    uNormalTex: { value: normalTexture },
    uTime: { value: 0 },
    uLocalCamPos: { value: new THREE.Vector3(0, 0, 7.5) },
    uLightDir: { value: new THREE.Vector3(0.4, 0.55, 0.72) },
    uDepthStrength: { value: 1.0 },
    uFocusPlane: { value: 0.45 },
    uPomWeight: { value: 1.0 },
    uMeshWeight: { value: 0.0 },
    uRelightStrength: { value: 0.45 },
    uAtmosphere: { value: 0.35 },
    uVarnishStrength: { value: 0.5 },
    uIdleSway: { value: 1.0 },
    uPreviewDepth: { value: 0.0 },
    uPreviewNormal: { value: 0.0 },
    uUseNormalMap: { value: 0.0 },
    uNormalStrength: { value: 1.0 },
    uAngleFade: { value: 1.0 },
  };

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      uniform sampler2D uDepthTex;
      uniform float uDepthStrength;
      uniform float uFocusPlane;
      uniform float uMeshWeight;
      uniform float uAngleFade;

      vec2 cardToCanvasUv(vec2 uv) {
        return vec2(${baseOff.toFixed(6)}) + uv * ${rep.toFixed(6)};
      }

      void main() {
        vUv = uv;
        vec3 pos = position;
        if (uMeshWeight > 0.001) {
          float edgePin = smoothstep(0.0, 0.055, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
          float d = texture2D(uDepthTex, cardToCanvasUv(uv)).r;
          // Heightmap displacement is forward-only (d >= 0): subtracting the focus
          // plane would sink dark/far areas behind the opaque base card mesh.
          // Amplitude capped at emboss-like relief (0.05 world ≈ 2x card thickness);
          // uAngleFade collapses it near edge-on so no floating slab shows from the side.
          pos.z += d * uDepthStrength * uMeshWeight * 0.05 * edgePin * uAngleFade;
        }
        vLocalPos = pos;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalPos;

      uniform sampler2D uArtTex;
      uniform sampler2D uDepthTex;
      uniform sampler2D uNormalTex;
      uniform float uTime;
      uniform vec3 uLocalCamPos;
      uniform vec3 uLightDir;
      uniform float uDepthStrength;
      uniform float uFocusPlane;
      uniform float uPomWeight;
      uniform float uRelightStrength;
      uniform float uAtmosphere;
      uniform float uVarnishStrength;
      uniform float uIdleSway;
      uniform float uPreviewDepth;
      uniform float uPreviewNormal;
      uniform float uUseNormalMap;
      uniform float uNormalStrength;

      vec2 cardToCanvasUv(vec2 uv) {
        return vec2(${baseOff.toFixed(6)}) + uv * ${rep.toFixed(6)};
      }

      void main() {
        vec2 halfSize = vec2(${(CARD_WORLD_W * 0.5).toFixed(5)}, ${(CARD_WORLD_H * 0.5).toFixed(5)});
        float rad = ${CARD_WORLD_R.toFixed(5)};
        vec2 q = abs(vLocalPos.xy) - (halfSize - rad);
        float sdf = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
        if (sdf > 0.002) discard;

        vec2 baseUv = cardToCanvasUv(vUv);

        if (uPreviewNormal > 0.5) {
          gl_FragColor = vec4(texture2D(uNormalTex, baseUv).rgb, 1.0);
          return;
        }

        vec3 V = normalize(uLocalCamPos - vLocalPos);
        vec2 tiltXY = V.xy / max(0.32, abs(V.z));
        if (uIdleSway > 0.5) {
          tiltXY += vec2(sin(uTime * 0.85) * 0.065, cos(uTime * 0.67) * 0.042);
        }
        vec2 parallaxVec = clamp(tiltXY, vec2(-0.9), vec2(0.9)) * uDepthStrength * 0.055 * uPomWeight;

        vec2 hitUv = baseUv;
        float hitDepth = texture2D(uDepthTex, baseUv).r;

        if (uPomWeight > 0.001 && uDepthStrength > 0.001 && dot(parallaxVec, parallaxVec) > 0.000001) {
          int pomSteps = int(clamp(length(parallaxVec) * 260.0, 6.0, 20.0));
          float stepSize = 1.0 / float(pomSteps);
          vec2 deltaUv = parallaxVec * stepSize;

          float layerDepth = 1.0;
          vec2 curUv = baseUv + parallaxVec * (1.0 - uFocusPlane);
          float curSample = texture2D(uDepthTex, clamp(curUv, 0.004, 0.996)).r;
          vec2 prevUv = curUv;

          for (int i = 0; i < 20; i++) {
            if (i >= pomSteps || curSample >= layerDepth) break;
            prevUv = curUv;
            curUv -= deltaUv;
            layerDepth -= stepSize;
            curSample = texture2D(uDepthTex, clamp(curUv, 0.004, 0.996)).r;
          }

          vec2 loUv = prevUv;
          vec2 hiUv = curUv;
          float loL = layerDepth + stepSize;
          float hiL = layerDepth;
          for (int j = 0; j < 4; j++) {
            vec2 midUv = 0.5 * (loUv + hiUv);
            float midL = 0.5 * (loL + hiL);
            float midS = texture2D(uDepthTex, clamp(midUv, 0.004, 0.996)).r;
            if (midS >= midL) {
              hiUv = midUv;
              hiL = midL;
            } else {
              loUv = midUv;
              loL = midL;
            }
          }
          hitUv = clamp(0.5 * (loUv + hiUv), 0.004, 0.996);
          hitDepth = texture2D(uDepthTex, hitUv).r;
        }

        if (uPreviewDepth > 0.5) {
          vec3 colD = mix(vec3(hitDepth), vec3(0.15, 0.78, 0.96) * hitDepth + vec3(0.95, 0.45, 0.1) * pow(hitDepth, 2.2), 0.28);
          gl_FragColor = vec4(colD, 1.0);
          return;
        }

        vec3 albedo = texture2D(uArtTex, hitUv).rgb;

        vec3 N = vec3(0.0, 0.0, 1.0);
        float avgN = hitDepth;
        if (uUseNormalMap < 0.5 || uAtmosphere > 0.001) {
          vec2 texel = vec2(0.0032, 0.0021);
          float dL = texture2D(uDepthTex, clamp(hitUv - vec2(texel.x, 0.0), 0.002, 0.998)).r;
          float dR = texture2D(uDepthTex, clamp(hitUv + vec2(texel.x, 0.0), 0.002, 0.998)).r;
          float dD = texture2D(uDepthTex, clamp(hitUv - vec2(0.0, texel.y), 0.002, 0.998)).r;
          float dU = texture2D(uDepthTex, clamp(hitUv + vec2(0.0, texel.y), 0.002, 0.998)).r;
          avgN = 0.25 * (dL + dR + dD + dU);
          float slopeScale = (1.6 + uDepthStrength * 2.2);
          N = normalize(vec3((dL - dR) * slopeScale, (dD - dU) * slopeScale, 1.0));
        }
        if (uUseNormalMap > 0.5) {
          // Tangent-space normal map (OpenGL: G up == +V), same XY frame as the
          // depth-derived normal above; strength scales XY before renormalizing.
          vec3 tn = texture2D(uNormalTex, hitUv).rgb * 2.0 - 1.0;
          N = normalize(vec3(tn.xy * uNormalStrength, max(tn.z, 0.05)));
        }
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);

        float ndotl = dot(N, L);
        float wrap = clamp((ndotl + 0.55) / 1.55, 0.25, 1.15);
        float spec = pow(max(dot(N, H), 0.0), 34.0) * (0.25 + 0.55 * hitDepth) * uVarnishStrength;
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * 0.22;

        float occ = clamp(1.0 - max(0.0, avgN - hitDepth) * 3.8 * uAtmosphere, 0.62, 1.0);
        float farFog = clamp((0.32 - hitDepth) * 1.4, 0.0, 0.35) * uAtmosphere;

        vec3 lit = albedo * mix(1.0, wrap * 1.08, uRelightStrength) * occ;
        lit = mix(lit, vec3(0.14, 0.12, 0.26), farFog);
        lit += vec3(1.0, 0.96, 0.88) * spec * uRelightStrength;
        lit += vec3(0.65, 0.78, 1.0) * fres * uRelightStrength;

        float edgeAlpha = 1.0 - smoothstep(-0.002, 0.002, sdf);
        gl_FragColor = vec4(lit, edgeAlpha);
        // Match built-in materials: ACES tone mapping + sRGB encode. Without this the
        // linear HDR result is shown raw and midtones render far too dark.
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  return { material, uniforms };
}

export interface ParticleUniforms {
  [uniform: string]: THREE.IUniform;
  uScaleH: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uDepthTex: THREE.IUniform<THREE.Texture>;
  uHasDepth: THREE.IUniform<number>;
  uLocalCamPos: THREE.IUniform<THREE.Vector3>;
  uTime: THREE.IUniform<number>;
  uDepthStrength: THREE.IUniform<number>;
  uFocusPlane: THREE.IUniform<number>;
  uIdleSway: THREE.IUniform<number>;
}

const POM_PARTICLE_COMMON_GLSL = /* glsl */ `
  const float DEPTH_REP = ${(1 / (1 + DEPTH_HEADROOM)).toFixed(6)};
  const float DEPTH_OFF = ${((1 - 1 / (1 + DEPTH_HEADROOM)) / 2).toFixed(6)};

  vec2 cardToCanvasUv(vec2 uv) {
    return vec2(DEPTH_OFF) + uv * DEPTH_REP;
  }

  vec2 computePomParallax(vec3 localCamPos, vec3 pos, float time, float depthStrength, float idleSway) {
    vec3 V = normalize(localCamPos - pos);
    vec2 tiltXY = V.xy / max(0.32, abs(V.z));
    if (idleSway > 0.5) {
      tiltXY += vec2(sin(time * 0.85) * 0.065, cos(time * 0.67) * 0.042);
    }
    return clamp(tiltXY, vec2(-0.9), vec2(0.9)) * depthStrength * 0.055;
  }

  float pomDepthOcclusion(
    sampler2D depthTex,
    vec2 baseUv,
    vec2 parallaxVec,
    float zoneDepth,
    float feather,
    float focusPlane
  ) {
    if (zoneDepth > 0.992) return 1.0;
    float stopDepth = max(0.0, zoneDepth - feather);
    float hitDepth = texture2D(depthTex, clamp(baseUv, 0.004, 0.996)).r;
    if (abs(parallaxVec.x) + abs(parallaxVec.y) > 0.0005) {
      const int STEPS = 10;
      float stepSize = 1.0 / float(STEPS);
      vec2 deltaUv = parallaxVec * stepSize;
      float layerDepth = 1.0;
      vec2 curUv = baseUv + parallaxVec * (1.0 - focusPlane);
      float curSample = texture2D(depthTex, clamp(curUv, 0.004, 0.996)).r;
      vec2 prevUv = curUv;
      bool hit = false;
      for (int i = 0; i < STEPS; i++) {
        if (curSample >= layerDepth) {
          hit = true;
          break;
        }
        if (layerDepth < stopDepth) break;
        prevUv = curUv;
        curUv -= deltaUv;
        layerDepth -= stepSize;
        curSample = texture2D(depthTex, clamp(curUv, 0.004, 0.996)).r;
      }
      if (hit) {
        vec2 loUv = prevUv;
        vec2 hiUv = curUv;
        float loL = layerDepth + stepSize;
        float hiL = layerDepth;
        for (int j = 0; j < 2; j++) {
          vec2 midUv = 0.5 * (loUv + hiUv);
          float midL = 0.5 * (loL + hiL);
          float midS = texture2D(depthTex, clamp(midUv, 0.004, 0.996)).r;
          if (midS >= midL) {
            hiUv = midUv;
            hiL = midL;
          } else {
            loUv = midUv;
            loL = midL;
          }
        }
        hitDepth = texture2D(depthTex, clamp(0.5 * (loUv + hiUv), 0.004, 0.996)).r;
      } else {
        hitDepth = 0.0;
      }
    }
    float f = max(feather, 0.005);
    return smoothstep(zoneDepth + f, zoneDepth - f, hitDepth);
  }
`;

/** Multi-shape sprite shader for spline particle effects (embers, rain, droplets, wind, dust). */
export function createParticleMaterial(depthTexture: THREE.Texture): {
  material: THREE.ShaderMaterial;
  uniforms: ParticleUniforms;
} {
  const uniforms: ParticleUniforms = {
    uScaleH: { value: 800 },
    uPixelRatio: { value: 1 },
    uDepthTex: { value: depthTexture },
    uHasDepth: { value: 0 },
    uLocalCamPos: { value: new THREE.Vector3(0, 0, 7.5) },
    uTime: { value: 0 },
    uDepthStrength: { value: 1.0 },
    uFocusPlane: { value: 1.0 },
    uIdleSway: { value: 1.0 },
  };
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      attribute float aRot;
      attribute float aStretch;
      attribute float aShape;
      attribute vec3 aDepthCfg;
      varying float vAlpha;
      varying vec3 vColor;
      varying float vRot;
      varying float vStretch;
      varying float vShape;
      varying vec3 vDepthCfg;
      varying vec2 vCardUv;
      varying vec2 vParallax;
      varying float vWorldSize;
      uniform float uScaleH;
      uniform float uPixelRatio;
      uniform float uHasDepth;
      uniform vec3 uLocalCamPos;
      uniform float uTime;
      uniform float uDepthStrength;
      uniform float uFocusPlane;
      uniform float uIdleSway;
      ${POM_PARTICLE_COMMON_GLSL}
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vRot = aRot;
        vStretch = aStretch;
        vShape = aShape;
        vDepthCfg = aDepthCfg;
        vWorldSize = aSize;
        vec3 pos = position;
        vec2 pParallax = vec2(0.0);
        if (uHasDepth > 0.5 && aDepthCfg.x > 0.5) {
          pParallax = computePomParallax(uLocalCamPos, pos, uTime, uDepthStrength, uIdleSway);
          pos.xy += (pParallax / DEPTH_REP) * (uFocusPlane - aDepthCfg.y) * vec2(${CARD_WORLD_W.toFixed(5)}, ${CARD_WORLD_H.toFixed(5)});
        }
        vCardUv = pos.xy / vec2(${CARD_WORLD_W.toFixed(5)}, ${CARD_WORLD_H.toFixed(5)}) + 0.5;
        vParallax = pParallax;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp(aSize * uScaleH * uPixelRatio / max(0.1, -mv.z), 1.0, 160.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;
      varying float vRot;
      varying float vStretch;
      varying float vShape;
      varying vec3 vDepthCfg;
      varying vec2 vCardUv;
      varying vec2 vParallax;
      varying float vWorldSize;
      uniform sampler2D uDepthTex;
      uniform float uHasDepth;
      uniform float uFocusPlane;
      ${POM_PARTICLE_COMMON_GLSL}
      void main() {
        if (vAlpha <= 0.001) discard;
        vec2 pc = gl_PointCoord - 0.5;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 q = mat2(c, -s, s, c) * pc;
        float vStr = max(vStretch, 1.0);

        vec3 rgb = vColor;
        float fade = 0.0;
        float coverage = 0.0;

        if (vShape > 2.5 && vShape < 3.5) {
          // 3: Glassy rain droplet with refractive meniscus rim, upper-left glint & bottom caustic
          float taper = 1.0 - pc.y * clamp((vStr - 1.0) * 0.85, 0.0, 0.42);
          vec2 dp = vec2(pc.x * vStr * taper, pc.y) * 2.0;
          float r = length(dp);
          if (r > 1.0) discard;
          float edgeMask = smoothstep(1.0, 0.80, r);
          float nz = sqrt(max(0.02, 1.0 - r * r));
          vec3 N = normalize(vec3(dp.x, -dp.y, nz));
          float rim = smoothstep(0.44, 0.90, r) * edgeMask;
          float spec = pow(max(0.0, dot(N, normalize(vec3(-0.46, 0.58, 0.67)))), 38.0);
          float glint = smoothstep(0.25, 0.03, length(dp - vec2(-0.30, -0.32)));
          float caustic = smoothstep(0.74, 0.14, length(dp - vec2(0.18, 0.34))) * (1.0 - rim * 0.55);

          vec3 rimTint = vColor * vec3(0.12, 0.20, 0.30);
          vec3 hiCol = mix(vec3(0.96, 0.99, 1.0), vColor, 0.32);
          float glow = (caustic * 0.34 + spec * 0.95 + glint * 0.88) * edgeMask;
          float rimCov = rim * 0.50;
          rgb = mix(rimTint, hiCol, clamp(glow / max(glow + rimCov, 0.001), 0.0, 1.0));
          fade = clamp((rimCov + glow) * vAlpha, 0.0, 1.4);
          coverage = clamp((rimCov + glow * 0.24) * vAlpha, 0.0, 1.0);
        } else if (vShape > 0.5 && vShape < 1.5) {
          // 1: Crisp rain streak (tapered, bright leading core + clear coverage on bright skies)
          float d = length(vec2(q.x, q.y * vStr)) * 2.0;
          if (d > 1.0) discard;
          float headGrad = smoothstep(-0.48, 0.36, q.x);
          float core = smoothstep(0.62, 0.05, d);
          float shapeA = smoothstep(1.0, 0.14, d) * (0.38 + 0.62 * headGrad);
          rgb = mix(vColor * 0.85, vec3(0.94, 0.98, 1.0), clamp(headGrad * 0.45 + core * 0.4, 0.0, 1.0));
          fade = shapeA * vAlpha;
          coverage = clamp(fade * 0.52, 0.0, 1.0);
        } else if (vShape > 1.5 && vShape < 2.5) {
          // 2: Pointed leaf / petal silhouette for wind
          float xNorm = q.x * 2.0;
          float leafW = max(0.08, 1.0 - xNorm * xNorm);
          float d = length(vec2(xNorm, (q.y * vStr * 2.0) / leafW));
          if (d > 1.0) discard;
          float edge = smoothstep(1.0, 0.60, d);
          float vein = smoothstep(0.26, 0.0, abs(q.y * vStr * 2.0)) * 0.25;
          rgb = vColor * (0.85 + vein);
          fade = edge * vAlpha;
          coverage = clamp(fade * 0.85, 0.0, 1.0);
        } else if (vShape > 3.5) {
          // 4: Soft dust / mist puff
          float d = length(vec2(q.x, q.y * vStr)) * 2.0;
          if (d > 1.0) discard;
          float puff = pow(smoothstep(1.0, 0.0, d), 1.8);
          fade = puff * vAlpha;
          coverage = clamp(fade * 0.34, 0.0, 1.0);
        } else {
          // 0: Hot ember / electric spark (bright core + warm bloom)
          float d = length(vec2(q.x, q.y * vStr)) * 2.0;
          if (d > 1.0) discard;
          float halo = pow(max(0.0, 1.0 - d), 2.1);
          float core = smoothstep(0.42, 0.0, d);
          rgb = mix(vColor, vec3(1.0, 0.98, 0.86), core * 0.55);
          fade = (halo * 0.72 + core * 0.68) * vAlpha;
          coverage = clamp(fade * 0.16, 0.0, 1.0);
        }

        if (fade <= 0.002 && coverage <= 0.002) discard;

        if (uHasDepth > 0.5 && vDepthCfg.x > 0.5) {
          vec2 fragCardUv = vCardUv + vec2(pc.x * vWorldSize / ${CARD_WORLD_W.toFixed(5)}, -pc.y * vWorldSize / ${CARD_WORLD_H.toFixed(5)});
          vec2 baseUv = cardToCanvasUv(fragCardUv);
          float depthMask = pomDepthOcclusion(uDepthTex, baseUv, vParallax, vDepthCfg.y, vDepthCfg.z, uFocusPlane);
          fade *= depthMask;
          coverage *= depthMask;
          if (fade <= 0.001 && coverage <= 0.001) discard;
        }
        gl_FragColor = vec4(rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= fade;
        gl_FragColor.a = coverage;
      }
    `,
  });
  return { material, uniforms };
}

export interface LightningUniforms {
  [uniform: string]: THREE.IUniform;
  uColor: THREE.IUniform<THREE.Color>;
  uOpacity: THREE.IUniform<number>;
  uDepthTex: THREE.IUniform<THREE.Texture>;
  uHasDepth: THREE.IUniform<number>;
  uUseDepth: THREE.IUniform<number>;
  uZoneDepth: THREE.IUniform<number>;
  uDepthFeather: THREE.IUniform<number>;
  uLocalCamPos: THREE.IUniform<THREE.Vector3>;
  uTime: THREE.IUniform<number>;
  uDepthStrength: THREE.IUniform<number>;
  uFocusPlane: THREE.IUniform<number>;
  uIdleSway: THREE.IUniform<number>;
}

/** Depth-aware lightning bolt material matching POM parallax & occlusion. */
export function createLightningMaterial(
  depthTexture: THREE.Texture,
  color: THREE.Color
): { material: THREE.ShaderMaterial; uniforms: LightningUniforms } {
  const uniforms: LightningUniforms = {
    uColor: { value: color },
    uOpacity: { value: 0 },
    uDepthTex: { value: depthTexture },
    uHasDepth: { value: 0 },
    uUseDepth: { value: 0 },
    uZoneDepth: { value: 0.55 },
    uDepthFeather: { value: 0.06 },
    uLocalCamPos: { value: new THREE.Vector3(0, 0, 7.5) },
    uTime: { value: 0 },
    uDepthStrength: { value: 1.0 },
    uFocusPlane: { value: 1.0 },
    uIdleSway: { value: 1.0 },
  };
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vCardUv;
      varying vec2 vParallax;
      uniform float uHasDepth;
      uniform float uUseDepth;
      uniform float uZoneDepth;
      uniform vec3 uLocalCamPos;
      uniform float uTime;
      uniform float uDepthStrength;
      uniform float uFocusPlane;
      uniform float uIdleSway;
      ${POM_PARTICLE_COMMON_GLSL}
      void main() {
        vec3 pos = position;
        vec2 pParallax = vec2(0.0);
        if (uHasDepth > 0.5 && uUseDepth > 0.5) {
          pParallax = computePomParallax(uLocalCamPos, pos, uTime, uDepthStrength, uIdleSway);
          pos.xy += (pParallax / DEPTH_REP) * (uFocusPlane - uZoneDepth) * vec2(${CARD_WORLD_W.toFixed(5)}, ${CARD_WORLD_H.toFixed(5)});
        }
        vCardUv = pos.xy / vec2(${CARD_WORLD_W.toFixed(5)}, ${CARD_WORLD_H.toFixed(5)}) + 0.5;
        vParallax = pParallax;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vCardUv;
      varying vec2 vParallax;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform sampler2D uDepthTex;
      uniform float uHasDepth;
      uniform float uUseDepth;
      uniform float uZoneDepth;
      uniform float uDepthFeather;
      uniform float uFocusPlane;
      ${POM_PARTICLE_COMMON_GLSL}
      void main() {
        float alpha = uOpacity;
        if (uHasDepth > 0.5 && uUseDepth > 0.5) {
          alpha *= pomDepthOcclusion(uDepthTex, cardToCanvasUv(vCardUv), vParallax, uZoneDepth, uDepthFeather, uFocusPlane);
        }
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return { material, uniforms };
}
