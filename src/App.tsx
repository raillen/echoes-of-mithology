import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BACK_SWATCHES,
  BADGE_GEOMETRY,
  CARD_CANVAS_H,
  CARD_CANVAS_W,
  FACTIONS,
  FRONT_SWATCHES,
  MAX_LAYERS,
  createDefaultCardState,
  type CardBackState,
  type CardFrontState,
  type CardState,
  type FactionKey,
  type HoloConfig,
  type SavedPresetRecord,
  type SerializedPresetData,
  type StageConfig,
} from './types/card';
import { buildFinishMaps, buildHoloMaskCanvas, makeCardCanvas } from './core/finishMaps';
import {
  paintBack,
  paintBorderOnly,
  paintDepthMapPair,
  paintFrontBase,
  paintFrontFlat,
  paintFrontOverlay3D,
  paintGemTextLayer,
  paintLayerCanvas,
  type GemAssetPair,
} from './core/painter';
import { CardScene } from './three/CardScene';
import {
  BUILT_IN_TEMPLATES,
  clearDraftRecord,
  deletePresetRecord,
  hydratePresetData,
  listSavedPresets,
  loadDraftRecord,
  saveDraftRecord,
  savePresetRecord,
  serializeCardState,
  type BuiltInTemplate,
} from './storage/presets';
import { downloadDataUrl, loadImageFromUrl, slugifyCardTitle } from './utils/imageLoader';
import { clamp } from './core/layers';
import { ImageDropzone, SliderRow } from './components/Controls';
// LayersPanel intentionally not imported: layered mode is deactivated (kept in repo as backup).
import { DepthMapPanel } from './components/DepthMapPanel';
import { ParticlesPanel } from './components/ParticlesPanel';
import { FrameAndGemsPanel } from './components/FrameAndGemsPanel';
import { RichTextEditor } from './components/RichTextEditor';
import { EffectsPanel } from './components/EffectsPanel';
import { FinishEditor } from './components/FinishEditor';
import { PresetsDialog } from './components/PresetsDialog';
import { CardStage } from './components/CardStage';
import {
  Bookmark,
  ChevronDown,
  Download,
  Frame,
  Image as ImageIcon,
  Layers,
  Redo2,
  Sparkles,
  Type,
  Undo2,
  Wind,
  X,
} from 'lucide-react';

export function App() {
  const [state, setState] = useState<CardState>(() => createDefaultCardState());
  const [activeTab, setActiveTab] = useState<'front' | 'back'>('front');
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [autoSpin, setAutoSpin] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [fallbackUrls, setFallbackUrls] = useState<{ front: string; back: string }>({
    front: '',
    back: '',
  });
  const [gems, setGems] = useState<GemAssetPair>({ atk: null, hp: null });
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);
  const [symbolsTick, setSymbolsTick] = useState(0);
  const symbolsRef = useRef(new Map<FactionKey, HTMLImageElement>());
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [savedPresets, setSavedPresets] = useState<SavedPresetRecord[]>([]);
  const [panelWidth, setPanelWidth] = useState(400);
  const [exportFinishMenuOpen, setExportFinishMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const stageMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CardScene | null>(null);
  const lastBorderKeyRef = useRef<string>('<init>');
  const prevBackPaintRef = useRef<{
    bgColor: string;
    bgImage: HTMLImageElement | null;
    bgScale: number;
    faction: FactionKey;
    symbolsTick: number;
    webglFailed: boolean;
    finishKey: string;
  } | null>(null);
  const prevFrontFinishRef = useRef<string>('');
  const prevFrontPaintRef = useRef<{
    front: CardFrontState;
    maskMode: HoloConfig['maskMode'];
    gems: GemAssetPair;
    fontsLoadedTick: number;
    webglFailed: boolean;
  } | null>(null);

  // Undo/redo history (immutable snapshots; rapid slider drags coalesce into one entry)
  const [histTick, setHistTick] = useState(0);
  void histTick;
  const [draftAt, setDraftAt] = useState<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const pastRef = useRef<CardState[]>([]);
  const futureRef = useRef<CardState[]>([]);
  const lastPushRef = useRef(0);
  const bootReadyRef = useRef(false);
  const DRAFT_KEY = 'travessia-card-draft-v1';

  const commitState = useCallback((next: CardState | ((p: CardState) => CardState), force = false) => {
    const prev = stateRef.current;
    const resolved = typeof next === 'function' ? (next as (p: CardState) => CardState)(prev) : next;
    if (resolved === prev) return;
    const now = Date.now();
    // Keep the pre-drag snapshot intact while coalescing rapid slider drags (<500 ms).
    if (force || pastRef.current.length === 0 || now - lastPushRef.current >= 500) {
      pastRef.current.push(prev);
      if (pastRef.current.length > 60) pastRef.current.shift();
    }
    lastPushRef.current = now;
    futureRef.current = [];
    stateRef.current = resolved;
    setHistTick((t) => t + 1);
    setState(resolved);
  }, []);

  const undo = useCallback(() => {
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current.push(stateRef.current);
    lastPushRef.current = 0;
    lastBorderKeyRef.current = '<dirty>';
    stateRef.current = prev;
    setState(prev);
    setHistTick((t) => t + 1);
  }, []);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(stateRef.current);
    lastPushRef.current = 0;
    lastBorderKeyRef.current = '<dirty>';
    stateRef.current = next;
    setState(next);
    setHistTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      if (target && typeof target.closest === 'function' && target.closest('input, textarea, select, [contenteditable]')) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // Autosave draft (debounced + idle-scheduled so serialization never drops a render frame)
  useEffect(() => {
    if (!bootReadyRef.current) return;
    let idleId: number | null = null;
    const runSave = () => {
      void (async () => {
        const serialized = serializeCardState(stateRef.current);
        const savedAt = Date.now();
        if (await saveDraftRecord(savedAt, serialized)) {
          try {
            localStorage.removeItem(DRAFT_KEY);
          } catch {
            /* ignore */
          }
          return;
        }
        const saveLs = (data: unknown) =>
          localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt, data }));
        try {
          saveLs(serialized);
        } catch {
          try {
            saveLs(
              JSON.parse(
                JSON.stringify(serialized, (_k, v) =>
                  typeof v === 'string' && v.startsWith('data:image') ? null : v
                )
              )
            );
          } catch {
            /* storage unavailable/full: draft simply won't persist */
          }
        }
      })();
    };
    const id = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(runSave, { timeout: 1500 });
      } else {
        runSave();
      }
    }, 800);
    return () => {
      window.clearTimeout(id);
      if (idleId != null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [state, DRAFT_KEY]);

  // Reusable offscreen 633x978 Canvas2D targets
  const canvasesRef = useRef<{
    frontBase: HTMLCanvasElement;
    frontFlat: HTMLCanvasElement;
    frontOverlay: HTMLCanvasElement;
    borderOnly: HTMLCanvasElement;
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
  } | null>(null);

  if (!canvasesRef.current) {
    canvasesRef.current = {
      frontBase: makeCardCanvas(),
      frontFlat: makeCardCanvas(),
      frontOverlay: makeCardCanvas(),
      borderOnly: makeCardCanvas(),
      back: makeCardCanvas(),
      gemText: makeCardCanvas(),
      layers: Array.from({ length: MAX_LAYERS }, () => makeCardCanvas()),
      depthArt: makeCardCanvas(),
      depthMap: makeCardCanvas(),
      normalMap: makeCardCanvas(),
      frontVarnish: makeCardCanvas(),
      frontRelief: makeCardCanvas(),
      backVarnish: makeCardCanvas(),
      backRelief: makeCardCanvas(),
      holoMask: makeCardCanvas(),
    };
  }

  // Load gem assets, fonts listener, saved library, and default Caipora 5-layer starter
  useEffect(() => {
    let active = true;

    Promise.all([
      loadImageFromUrl(BADGE_GEOMETRY.gems.atk.texPath).catch(() => null),
      loadImageFromUrl(BADGE_GEOMETRY.gems.hp.texPath).catch(() => null),
    ]).then(([atk, hp]) => {
      if (active) setGems({ atk, hp });
    });

    // Restore autosaved draft when present (IndexedDB first, localStorage fallback); otherwise default template.
    void (async () => {
      let restored = false;
      try {
        const idbDraft = await loadDraftRecord();
        if (idbDraft?.data?.front && idbDraft?.data?.back) {
          const hydrated = await hydratePresetData(idbDraft.data);
          if (active) {
            pastRef.current = [];
            futureRef.current = [];
            stateRef.current = hydrated;
            setState(hydrated);
            setDraftAt(idbDraft.savedAt ?? Date.now());
            restored = true;
          }
        }
        if (!restored) {
          const raw = localStorage.getItem(DRAFT_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as { savedAt?: number; data?: SerializedPresetData };
            if (parsed?.data?.front && parsed?.data?.back) {
              const hydrated = await hydratePresetData(parsed.data);
              if (active) {
                pastRef.current = [];
                futureRef.current = [];
                stateRef.current = hydrated;
                setState(hydrated);
                setDraftAt(parsed.savedAt ?? Date.now());
                restored = true;
              }
            }
          }
        }
      } catch {
        /* fall through to the default template */
      }
      if (!restored) {
        const hydrated = await hydratePresetData(BUILT_IN_TEMPLATES[0].data);
        if (active) {
          stateRef.current = hydrated;
          setState(hydrated);
        }
      }
      if (active) bootReadyRef.current = true;
    })();

    listSavedPresets().then((rows) => {
      if (active) setSavedPresets(rows);
    });

    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) setFontsLoadedTick((t) => t + 1);
      });
    }

    return () => {
      active = false;
    };
  }, []);

  // Preload faction emblem silhouettes (back relief/varnish masks)
  useEffect(() => {
    let active = true;
    (Object.keys(FACTIONS) as FactionKey[]).forEach((key) => {
      loadImageFromUrl(FACTIONS[key].symbolAsset)
        .then((img) => {
          if (!active) return;
          symbolsRef.current.set(key, img);
          setSymbolsTick((t) => t + 1);
        })
        .catch(() => {
          /* symbol optional: gold-detection fallback stays active */
        });
    });
    return () => {
      active = false;
    };
  }, []);

  // Initialize Three.js CardScene once container mounts
  useEffect(() => {
    const container = stageMountRef.current;
    const canvases = canvasesRef.current;
    if (!container || !canvases) return;

    const cs = new CardScene(
      container,
      {
        frontBase: canvases.frontBase,
        frontOverlay: canvases.frontOverlay,
        back: canvases.back,
        gemText: canvases.gemText,
        layers: canvases.layers,
        depthArt: canvases.depthArt,
        depthMap: canvases.depthMap,
        normalMap: canvases.normalMap,
        frontVarnish: canvases.frontVarnish,
        frontRelief: canvases.frontRelief,
        backVarnish: canvases.backVarnish,
        backRelief: canvases.backRelief,
        holoMask: canvases.holoMask,
      },
      (nextFacing) => setFacing(nextFacing)
    );

    sceneRef.current = cs;
    if (!cs.ok) setWebglFailed(true);

    return () => {
      cs.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Lightweight Three.js uniform syncs (zero canvas repaints)
  useEffect(() => {
    sceneRef.current?.syncStage(state.stage);
  }, [state.stage]);

  useEffect(() => {
    sceneRef.current?.syncParticles(state.particles);
  }, [state.particles]);

  useEffect(() => {
    sceneRef.current?.syncHolo(state.holo);
  }, [state.holo]);

  useEffect(() => {
    sceneRef.current?.syncFinish(state.front.finish, state.back.finish);
  }, [state.front.finish, state.back.finish]);

  useEffect(() => {
    sceneRef.current?.syncFrontArt(state.front);
  }, [state.front]);

  // Depth map canvases (only when art/depth/normal images, smoothing/invert, framing, or bg change)
  const dm = state.front.depthMap;
  useEffect(() => {
    const c = canvasesRef.current;
    if (!c) return;
    paintDepthMapPair(c.depthArt, c.depthMap, c.normalMap, state.front);
    sceneRef.current?.refreshDepthTextures();
  }, [
    dm.artImage,
    dm.depthImage,
    dm.normalImage,
    dm.invertDepth,
    dm.depthSmoothing,
    dm.scale,
    dm.offsetX,
    dm.offsetY,
    state.front.bgColor,
    state.front.faction,
  ]);

  // Back side canvases & finish maps (skip redundant repaints on pure finish/roughness drags)
  useEffect(() => {
    const c = canvasesRef.current;
    if (!c) return;
    const { back, front } = state;
    const bf = back.finish;
    const finishKey = `${bf.enabled}|${bf.zone}|${bf.reliefStrength}|${bf.varnishIntensity}|${bf.customMaskUrl || bf.customMaskName || ''}|${!!bf.customMaskImage}`;
    const prev = prevBackPaintRef.current;
    const artChanged =
      !prev ||
      prev.bgColor !== back.bgColor ||
      prev.bgImage !== back.bgImage ||
      prev.bgScale !== back.bgScale ||
      prev.faction !== front.faction ||
      prev.webglFailed !== webglFailed;
    const finishChanged =
      artChanged || !prev || prev.symbolsTick !== symbolsTick || prev.finishKey !== finishKey;
    if (!artChanged && !finishChanged) return;

    prevBackPaintRef.current = {
      bgColor: back.bgColor,
      bgImage: back.bgImage,
      bgScale: back.bgScale,
      faction: front.faction,
      symbolsTick,
      webglFailed,
      finishKey,
    };

    if (artChanged) {
      paintBack(c.back, back, front.faction);
    }
    if (finishChanged) {
      const backFactionKey = (Object.keys(FACTIONS) as FactionKey[]).find(
        (k) => FACTIONS[k].backAsset === back.bgUrl
      );
      buildFinishMaps({
        varnishCanvas: c.backVarnish,
        reliefCanvas: c.backRelief,
        finish: back.finish,
        side: 'back',
        compositeCanvas: c.back,
        symbolMaskImage: backFactionKey ? (symbolsRef.current.get(backFactionKey) ?? null) : null,
        symbolScale: back.bgScale,
      });
    }
    const scene = sceneRef.current;
    if (scene?.ok) {
      if (artChanged) scene.refreshBackTextures();
      else scene.refreshBackFinishTextures();
    } else if (artChanged) {
      setFallbackUrls((prevUrls) => ({ ...prevUrls, back: c.back.toDataURL('image/png') }));
    }
  }, [state.back, state.front.faction, symbolsTick, webglFailed]);

  // Front overlay, crystal text, finish maps & holo mask (skips depth/parallax/roughness-only changes)
  useEffect(() => {
    const c = canvasesRef.current;
    if (!c) return;
    const { front, holo } = state;
    const ff = front.finish;
    const frontFinishKey = `${ff.enabled}|${ff.zone}|${ff.reliefStrength}|${ff.varnishIntensity}|${ff.customMaskUrl || ff.customMaskName || ''}|${!!ff.customMaskImage}`;
    const prev = prevFrontPaintRef.current;
    const frontShapeUnchanged =
      prev !== null &&
      prev.maskMode === holo.maskMode &&
      prev.gems === gems &&
      prev.fontsLoadedTick === fontsLoadedTick &&
      prev.webglFailed === webglFailed &&
      prev.front.depthMap.artImage === front.depthMap.artImage &&
      prev.front.depthMap.scale === front.depthMap.scale &&
      prev.front.depthMap.offsetX === front.depthMap.offsetX &&
      prev.front.depthMap.offsetY === front.depthMap.offsetY &&
      (Object.keys(front) as Array<keyof CardFrontState>).every(
        (k) =>
          k === 'depthMap' ||
          k === 'parallax' ||
          k === 'parallaxIdle' ||
          k === 'finish' ||
          front[k] === prev.front[k]
      );
    const finishPixelsChanged = !frontShapeUnchanged || prevFrontFinishRef.current !== frontFinishKey;
    if (frontShapeUnchanged && !finishPixelsChanged) return;

    const scene = sceneRef.current;
    if (!frontShapeUnchanged) {
      prevFrontPaintRef.current = {
        front,
        maskMode: holo.maskMode,
        gems,
        fontsLoadedTick,
        webglFailed,
      };
      paintFrontBase(c.frontBase, front);
      if (front.depthMode === 'layers') {
        for (let i = 0; i < MAX_LAYERS; i += 1) {
          paintLayerCanvas(c.layers[i], front.layers[i] ?? null);
        }
      }
      paintFrontOverlay3D(c.frontOverlay, front, gems, front.depthMode === 'depth-map');
      paintGemTextLayer(c.gemText, front);

      const bSrc = front.borderImage?.src || '';
      const bKey = front.borderImage
        ? `${bSrc}|${front.borderScale}|${front.borderHue ?? 'orig'}`
        : '';
      if (bKey !== lastBorderKeyRef.current) {
        lastBorderKeyRef.current = bKey;
        paintBorderOnly(c.borderOnly, front);
        if (front.depthMode === 'layers') {
          scene?.setBorderReliefSource(front.borderImage ? c.borderOnly : null, bKey);
        }
      }
    }

    const needsComposite =
      webglFailed ||
      holo.maskMode === 'highlights' ||
      front.finish.zone === 'gold-accents' ||
      front.finish.zone === 'luminance' ||
      front.finish.zone === 'back-emblem';
    if (needsComposite) {
      const view = scene?.ok ? scene.getLayerView() : { x: 0.12, y: -0.05, intensity: front.parallax };
      paintFrontFlat(c.frontFlat, front, view, gems, true);
    }

    if (finishPixelsChanged) {
      prevFrontFinishRef.current = frontFinishKey;
      buildFinishMaps({
        varnishCanvas: c.frontVarnish,
        reliefCanvas: c.frontRelief,
        finish: front.finish,
        side: 'front',
        compositeCanvas: c.frontFlat,
        borderOnlyCanvas: front.borderImage ? c.borderOnly : null,
        overlayCanvas: c.frontOverlay,
        layers: front.layers,
        layerCanvases: c.layers,
      });
    }

    if (!frontShapeUnchanged) {
      buildHoloMaskCanvas({
        maskCanvas: c.holoMask,
        mode: holo.maskMode,
        borderOnlyCanvas: front.borderImage ? c.borderOnly : null,
        compositeCanvas: c.frontFlat,
        borderScale: front.borderScale,
        hasBorderImage: !!front.borderImage,
      });
    }

    if (scene?.ok) {
      if (!frontShapeUnchanged) {
        scene.refreshFrontTextures();
        scene.refreshHoloMaskTexture();
        scene.setBorderRelief(front.borderRelief, front.borderOpacity);
        scene.syncCrystals(front.crystalAtk, front.crystalHp, front.atk, front.hp);
      } else {
        scene.refreshFrontFinishTextures();
      }
    } else if (!frontShapeUnchanged) {
      setFallbackUrls((prevUrls) => ({ ...prevUrls, front: c.frontFlat.toDataURL('image/png') }));
    }
  }, [state.front, state.holo.maskMode, gems, fontsLoadedTick, webglFailed]);

  // Keep stage canvas crisp when desktop panel resizes
  useEffect(() => {
    document.documentElement.style.setProperty('--panel-w', `${panelWidth}px`);
    sceneRef.current?.resize();
  }, [panelWidth]);

  const updateFront = useCallback(
    (patch: Partial<CardFrontState>) =>
      commitState((prev) => ({ ...prev, front: { ...prev.front, ...patch } })),
    [commitState]
  );

  const updateBack = useCallback(
    (patch: Partial<CardBackState>) =>
      commitState((prev) => ({ ...prev, back: { ...prev.back, ...patch } })),
    [commitState]
  );

  const updateHolo = useCallback(
    (patch: Partial<HoloConfig>) =>
      commitState((prev) => ({ ...prev, holo: { ...prev.holo, ...patch } })),
    [commitState]
  );

  const updateStage = useCallback(
    (patch: Partial<StageConfig>) =>
      commitState((prev) => ({ ...prev, stage: { ...prev.stage, ...patch } })),
    [commitState]
  );

  const updateParticles = useCallback(
    (particles: CardState['particles']) => commitState((prev) => ({ ...prev, particles })),
    [commitState]
  );

  const handleSelectTab = (tab: 'front' | 'back') => {
    setActiveTab(tab);
    sceneRef.current?.showFace(tab);
  };

  const applyTemplate = async (tpl: BuiltInTemplate) => {
    const next = await hydratePresetData(tpl.data);
    lastBorderKeyRef.current = '<dirty>';
    commitState(next, true);
    sceneRef.current?.showFace('front');
  };

  const discardDraft = async () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    await clearDraftRecord();
    setDraftAt(null);
    pastRef.current = [];
    futureRef.current = [];
    lastPushRef.current = 0;
    setHistTick((t) => t + 1);
    const next = await hydratePresetData(BUILT_IN_TEMPLATES[0].data);
    lastBorderKeyRef.current = '<dirty>';
    stateRef.current = next;
    setState(next);
  };

  const handleSavePreset = async (name: string, overwriteId?: string): Promise<boolean> => {
    const now = Date.now();
    const record: SavedPresetRecord = {
      id: overwriteId || `p-${now}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      createdAt: now,
      updatedAt: now,
      data: serializeCardState(state),
    };
    const ok = await savePresetRecord(record);
    if (ok) {
      setSavedPresets(await listSavedPresets());
    }
    return ok;
  };

  const handleLoadSaved = async (record: SavedPresetRecord) => {
    const next = await hydratePresetData(record.data);
    lastBorderKeyRef.current = '<dirty>';
    commitState(next, true);
    sceneRef.current?.showFace('front');
  };

  const handleDeleteSaved = async (id: string) => {
    await deletePresetRecord(id);
    setSavedPresets(await listSavedPresets());
  };

  const handleImportJson = async (raw: SerializedPresetData) => {
    const next = await hydratePresetData(raw);
    lastBorderKeyRef.current = '<dirty>';
    commitState(next, true);
    sceneRef.current?.showFace('front');
  };

  const handleSelectBackFaction = async (key: FactionKey) => {
    const meta = FACTIONS[key];
    try {
      const img = await loadImageFromUrl(meta.backAsset);
      updateBack({
        bgColor: meta.deep,
        bgImage: img,
        bgName: `${key}.webp`,
        bgUrl: meta.backAsset,
      });
    } catch {
      updateBack({ bgColor: meta.deep });
    }
  };

  const exportFrontPng = () => {
    const c = canvasesRef.current;
    if (!c) return;
    const view = sceneRef.current?.ok
      ? sceneRef.current.getLayerView()
      : { x: 0, y: 0, intensity: state.front.parallax };
    paintFrontFlat(c.frontFlat, state.front, view, gems, true);
    downloadDataUrl(
      c.frontFlat.toDataURL('image/png'),
      `${slugifyCardTitle(state.front.title)}-frente.png`
    );
  };

  const exportBackPng = () => {
    const c = canvasesRef.current;
    if (!c) return;
    paintBack(c.back, state.back, state.front.faction);
    downloadDataUrl(
      c.back.toDataURL('image/png'),
      `${slugifyCardTitle(state.front.title)}-verso.png`
    );
  };

  const exportSnapshotPng = (transparent = false) => {
    const url = sceneRef.current?.snapshot(transparent);
    if (url) {
      downloadDataUrl(
        url,
        `${slugifyCardTitle(state.front.title)}-${transparent ? '3d-recorte' : 'vista-3d'}.png`
      );
    }
  };

  const exportFinishMap = (which: 'front-varnish' | 'front-relief' | 'back-varnish' | 'back-relief') => {
    const c = canvasesRef.current;
    if (!c) return;
    const slug = slugifyCardTitle(state.front.title);
    const map: Record<typeof which, [HTMLCanvasElement, string]> = {
      'front-varnish': [c.frontVarnish, `${slug}-frente-verniz.png`],
      'front-relief': [c.frontRelief, `${slug}-frente-relevo.png`],
      'back-varnish': [c.backVarnish, `${slug}-verso-verniz.png`],
      'back-relief': [c.backRelief, `${slug}-verso-relevo.png`],
    };
    const [canvas, filename] = map[which];
    downloadDataUrl(canvas.toDataURL('image/png'), filename);
    setExportFinishMenuOpen(false);
  };

  // Resizable Desktop Sidebar Gutter
  const startSplitterDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const startX = e.clientX;
    const startW = panelWidth;
    document.body.classList.add('panel-resizing');
    const onMove = (ev: PointerEvent) => {
      const maxW = Math.max(300, Math.min(580, window.innerWidth - 360));
      setPanelWidth(Math.round(clamp(startW + (ev.clientX - startX), 300, maxW)));
    };
    const onUp = () => {
      document.body.classList.remove('panel-resizing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    e.preventDefault();
  };

  const handleSplitterKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 32 : 12;
    const maxW = Math.max(300, Math.min(580, window.innerWidth - 360));
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPanelWidth((w) => Math.round(clamp(w + step, 300, maxW)));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPanelWidth((w) => Math.round(clamp(w - step, 300, maxW)));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setPanelWidth(400);
    }
  };

  useEffect(() => {
    if (!exportFinishMenuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportFinishMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportFinishMenuOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [exportFinishMenuOpen]);

  const { front, back, holo, stage } = state;

  return (
    <div className="studio-shell">
      {/* Left Editor Sidebar */}
      <aside className="studio-sidebar" aria-label="Editor de propriedades da carta">
        {/* Top Header */}
        <header className="flex flex-col gap-2.5 border-b border-slate-200 px-4 py-3 bg-white">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-slate-900">
                Travessia Studio 3D
              </h1>
              <p className="text-[11px] font-medium text-slate-500">
                Cartas Depth Map POM · Relevo &amp; Verniz · {CARD_CANVAS_W}×{CARD_CANVAS_H}
              </p>
              {draftAt != null && (
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
                  Rascunho recuperado às{' '}
                  {new Date(draftAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  <button
                    type="button"
                    onClick={() => void discardDraft()}
                    aria-label="Descartar rascunho e voltar ao template padrão"
                    title="Descartar rascunho"
                    className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-amber-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={undo}
                disabled={pastRef.current.length === 0}
                title="Desfazer (Ctrl+Z)"
                aria-label="Desfazer"
                className="inline-flex min-h-[36px] w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={futureRef.current.length === 0}
                title="Refazer (Ctrl+Shift+Z)"
                aria-label="Refazer"
                className="inline-flex min-h-[36px] w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Redo2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setPresetsOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <Bookmark className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                Templates
              </button>
            </div>
          </div>

          {/* One-click Built-in Showcase Switcher (hidden with a single active template) */}
          {BUILT_IN_TEMPLATES.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Cartas rápidas">
            {BUILT_IN_TEMPLATES.map((tpl) => {
              const isSelected = front.title === tpl.data.front.title;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => void applyTemplate(tpl)}
                  className={`inline-flex min-h-[28px] items-center rounded-full border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tpl.name.split(' — ')[0]}
                </button>
              );
            })}
          </div>
          )}
        </header>

        {/* Front / Back Tabs */}
        <div role="tablist" aria-label="Face da carta em edição" className="studio-tabs">
          <button
            type="button"
            role="tab"
            id="tab-front"
            aria-selected={activeTab === 'front'}
            onClick={() => handleSelectTab('front')}
            className="studio-tab"
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            Frente (Depth Map)
          </button>
          <button
            type="button"
            role="tab"
            id="tab-back"
            aria-selected={activeTab === 'back'}
            onClick={() => handleSelectTab('back')}
            className="studio-tab"
          >
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
            Verso (Fundo &amp; Acabamento)
          </button>
        </div>

        {/* Scrollable Inspector Body */}
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'front' ? (
            <div role="tabpanel" aria-labelledby="tab-front">
              {/* 1. Imagem da Carta (Mapa de Profundidade POM — único modo ativo) */}
              <details className="studio-section" open>
                <summary>
                  <span className="sec-title">
                    <Layers className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Imagem da Carta (Mapa de Profundidade 3D)
                  </span>
                  <ChevronDown className="sec-chevron h-4 w-4" aria-hidden="true" />
                </summary>
                <div className="sec-body">
                  <DepthMapPanel front={front} onChangeFront={updateFront} />

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="front-bg-color" className="text-xs font-semibold text-slate-700">
                        Cor de base atrás das camadas
                      </label>
                      <input
                        id="front-bg-color"
                        type="color"
                        value={front.bgColor}
                        onChange={(e) => updateFront({ bgColor: e.target.value })}
                        className="h-6 w-8 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {FRONT_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Usar cor base ${hex}`}
                          onClick={() => updateFront({ bgColor: hex })}
                          className={`h-6 w-6 rounded-full border cursor-pointer ${
                            front.bgColor.toLowerCase() === hex.toLowerCase()
                              ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </details>

              {/* 2. Moldura & Gemas */}
              <details className="studio-section">
                <summary>
                  <span className="sec-title">
                    <Frame className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    Moldura &amp; Cristais (Ataque / Vida)
                  </span>
                  <ChevronDown className="sec-chevron h-4 w-4" aria-hidden="true" />
                </summary>
                <div className="sec-body">
                  <FrameAndGemsPanel front={front} onChange={updateFront} />
                </div>
              </details>

              {/* 3. Textos Descritivos, Facção & Atributos */}
              <details className="studio-section">
                <summary>
                  <span className="sec-title">
                    <Type className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    Textos Descritivos, Facção &amp; Atributos
                  </span>
                  <ChevronDown className="sec-chevron h-4 w-4" aria-hidden="true" />
                </summary>
                <div className="sec-body">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-semibold text-slate-700">Nome da carta</span>
                    <input
                      type="text"
                      value={front.title}
                      onChange={(e) => updateFront({ title: e.target.value })}
                      className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-sm font-semibold text-slate-900"
                    />
                  </label>

                  <div className="grid grid-cols-4 gap-2">
                    <label className="col-span-2 flex flex-col gap-1 text-xs">
                      <span className="font-semibold text-slate-700">Subtipo / Classe</span>
                      <input
                        type="text"
                        value={front.type}
                        onChange={(e) => updateFront({ type: e.target.value })}
                        className="min-h-[36px] rounded-lg border border-slate-300 px-2 text-xs text-slate-800"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-semibold text-slate-700">Cor título</span>
                      <input
                        type="color"
                        aria-label="Cor da tinta do título"
                        value={front.titleColor}
                        onChange={(e) => updateFront({ titleColor: e.target.value })}
                        className="h-[36px] w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-semibold text-slate-700">Custo</span>
                      <input
                        type="text"
                        maxLength={4}
                        value={front.cost}
                        onChange={(e) => updateFront({ cost: e.target.value })}
                        className="min-h-[36px] rounded-lg border border-slate-300 px-2 text-center font-bold text-slate-900"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-semibold text-slate-700">Ataque (esquerda)</span>
                      <input
                        type="text"
                        maxLength={4}
                        value={front.atk}
                        onChange={(e) => updateFront({ atk: e.target.value })}
                        className="min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-center font-bold text-slate-900"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-semibold text-slate-700">Vida (direita)</span>
                      <input
                        type="text"
                        maxLength={4}
                        value={front.hp}
                        onChange={(e) => updateFront({ hp: e.target.value })}
                        className="min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-center font-bold text-slate-900"
                      />
                    </label>
                  </div>

                  <RichTextEditor front={front} onChange={updateFront} />
                </div>
              </details>

              {/* 4. Foil, Relevo & Verniz (Frente) */}
              <details className="studio-section" open>
                <summary>
                  <span className="sec-title">
                    <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    Foil, Relevo &amp; Verniz (Frente)
                  </span>
                  <ChevronDown className="sec-chevron h-4 w-4" aria-hidden="true" />
                </summary>
                <div className="sec-body">
                  <EffectsPanel
                    holo={holo}
                    frontFinish={front.finish}
                    inspectFinishMask={stage.inspectFinishMask}
                    onChangeHolo={updateHolo}
                    onChangeFinish={(patch) =>
                      updateFront({ finish: { ...front.finish, ...patch } })
                    }
                    onToggleInspectMask={(inspectFinishMask) =>
                      updateStage({ inspectFinishMask })
                    }
                  />
                </div>
              </details>

              {/* 5. Partículas por splines (atrás da moldura) */}
              <details className="studio-section">
                <summary>
                  <span className="sec-title">
                    <Wind className="h-4 w-4 text-orange-500" aria-hidden="true" />
                    Partículas &amp; Efeitos (atrás da moldura)
                  </span>
                  <ChevronDown className="sec-chevron h-4 w-4" aria-hidden="true" />
                </summary>
                <div className="sec-body">
                  <ParticlesPanel
                    zones={state.particles}
                    artSrc={front.depthMap.artImage?.src ?? null}
                    depthSrc={front.depthMap.depthImage?.src ?? null}
                    invertDepth={front.depthMap.invertDepth}
                    onChange={updateParticles}
                  />
                </div>
              </details>
            </div>
          ) : (
            <div role="tabpanel" aria-labelledby="tab-back">
              {/* Back Side: STRICTLY background image + relief & varnish */}
              <details className="studio-section" open>
                <summary>
                  <span className="sec-title">
                    <ImageIcon className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Imagem do Verso (Fundo Limpo)
                  </span>
                  <ChevronDown className="sec-chevron h-4 w-4" aria-hidden="true" />
                </summary>
                <div className="sec-body">
                  <p className="rounded-lg bg-slate-100 px-3 py-2 text-[11px] font-medium text-slate-600">
                    O verso exibe exclusivamente a imagem de fundo escolhida, mantendo a superfície limpa para relevo e verniz.
                  </p>

                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Artes prontas por facção
                    </span>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(Object.keys(FACTIONS) as FactionKey[]).map((key) => {
                        const meta = FACTIONS[key];
                        const active = back.bgUrl === meta.backAsset;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => void handleSelectBackFaction(key)}
                            className={`flex flex-col items-center gap-1 rounded-lg border p-1 text-[10px] font-bold transition-colors cursor-pointer ${
                              active
                                ? 'border-blue-600 bg-blue-50 text-blue-800'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <img
                              src={meta.backAsset}
                              alt=""
                              className="h-10 w-full rounded object-cover"
                            />
                            <span className="truncate w-full text-center">{meta.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <ImageDropzone
                    label="Imagem de fundo personalizada"
                    fileName={back.bgName}
                    previewSrc={back.bgImage?.src || null}
                    hasAsset={!!back.bgImage}
                    onUpload={({ image, fileName, objectUrl }) =>
                      updateBack({ bgImage: image, bgName: fileName, bgUrl: objectUrl })
                    }
                    onRemove={() =>
                      updateBack({ bgImage: null, bgName: '', bgUrl: undefined })
                    }
                  />

                  <SliderRow
                    label="Zoom da imagem de fundo"
                    min={0.6}
                    max={2}
                    step={0.02}
                    value={back.bgScale}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(bgScale) => updateBack({ bgScale })}
                  />

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="back-bg-color" className="text-xs font-semibold text-slate-700">
                        Cor sólida de reserva
                      </label>
                      <input
                        id="back-bg-color"
                        type="color"
                        value={back.bgColor}
                        onChange={(e) => updateBack({ bgColor: e.target.value })}
                        className="h-6 w-8 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {BACK_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Cor de fundo verso ${hex}`}
                          onClick={() => updateBack({ bgColor: hex })}
                          className={`h-6 w-6 rounded-full border cursor-pointer ${
                            back.bgColor.toLowerCase() === hex.toLowerCase()
                              ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </details>

              <details className="studio-section" open>
                <summary>
                  <span className="sec-title">
                    <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    Relevo &amp; Verniz (Verso)
                  </span>
                  <ChevronDown className="sec-chevron h-4 w-4" aria-hidden="true" />
                </summary>
                <div className="sec-body">
                  <FinishEditor
                    side="back"
                    finish={back.finish}
                    inspectMask={stage.inspectFinishMask}
                    onToggleInspect={(inspectFinishMask) => updateStage({ inspectFinishMask })}
                    onChange={(patch) =>
                      updateBack({ finish: { ...back.finish, ...patch } })
                    }
                  />
                </div>
              </details>
            </div>
          )}
        </div>

        {/* Sticky Export Bar */}
        <footer className="relative border-t border-slate-200 bg-slate-50 px-3 py-2.5 flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={exportFrontPng}
              className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-blue-600 px-2 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Frente PNG
            </button>
            <button
              type="button"
              onClick={exportBackPng}
              className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Verso PNG
            </button>
            <button
              type="button"
              onClick={() => exportSnapshotPng(false)}
              className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Cena 3D
            </button>
          </div>

          <div ref={exportMenuRef} className="relative flex justify-between items-center">
            <button
              type="button"
              aria-expanded={exportFinishMenuOpen}
              onClick={() => setExportFinishMenuOpen((v) => !v)}
              className="text-[11px] font-semibold text-slate-600 hover:text-blue-700 hover:underline cursor-pointer"
            >
              Exportar máscaras de Relevo &amp; Verniz (P&amp;B)…
            </button>
            {exportFinishMenuOpen && (
              <div className="absolute bottom-8 left-0 z-20 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => exportFinishMap('front-varnish')}
                  className="rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Frente — Verniz Localizado (.png)
                </button>
                <button
                  type="button"
                  onClick={() => exportFinishMap('front-relief')}
                  className="rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Frente — Mapa de Relevo (.png)
                </button>
                <button
                  type="button"
                  onClick={() => exportFinishMap('back-varnish')}
                  className="rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Verso — Verniz Localizado (.png)
                </button>
                <button
                  type="button"
                  onClick={() => exportFinishMap('back-relief')}
                  className="rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Verso — Mapa de Relevo (.png)
                </button>
              </div>
            )}
          </div>
        </footer>
      </aside>

      {/* Desktop Split Resizer Handle */}
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="Redimensionar largura do painel de edição"
        aria-valuemin={300}
        aria-valuemax={580}
        aria-valuenow={panelWidth}
        onPointerDown={startSplitterDrag}
        onDoubleClick={() => setPanelWidth(400)}
        onKeyDown={handleSplitterKey}
        className="studio-resizer"
      />

      {/* Right Interactive 3D Stage */}
      <CardStage
        mountRef={stageMountRef}
        facing={facing}
        stage={stage}
        autoSpin={autoSpin}
        panMode={panMode}
        webglFailed={webglFailed}
        fallbackFrontUrl={fallbackUrls.front}
        fallbackBackUrl={fallbackUrls.back}
        onFlip={() => sceneRef.current?.flip()}
        onShowFront={() => sceneRef.current?.showFace('front')}
        onShowBack={() => sceneRef.current?.showFace('back')}
        onGlintAngle={() => sceneRef.current?.showGlintAngle()}
        onResetView={() => sceneRef.current?.resetView()}
        onZoomIn={() => sceneRef.current?.setZoomDelta(-0.65)}
        onZoomOut={() => sceneRef.current?.setZoomDelta(0.65)}
        onToggleSpin={() => {
          const next = !autoSpin;
          setAutoSpin(next);
          sceneRef.current?.setAutoSpin(next);
        }}
        onTogglePan={() => {
          const next = !panMode;
          setPanMode(next);
          sceneRef.current?.setPanMode(next);
        }}
        onSnapshot={exportSnapshotPng}
        onChangeStage={updateStage}
      />

      {/* Templates & Library Modal */}
      <PresetsDialog
        open={presetsOpen}
        currentTitle={front.title}
        savedPresets={savedPresets}
        onClose={() => setPresetsOpen(false)}
        onApplyTemplate={applyTemplate}
        onSavePreset={handleSavePreset}
        onLoadSaved={handleLoadSaved}
        onDeleteSaved={handleDeleteSaved}
        onExportJson={() => JSON.stringify(serializeCardState(state), null, 2)}
        onImportJson={handleImportJson}
      />
    </div>
  );
}

export default App;
