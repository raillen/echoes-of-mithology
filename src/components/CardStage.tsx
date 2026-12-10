import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Camera,
  Eye,
  FlipHorizontal2,
  Hand,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { STAGE_ENVIRONMENTS, type StageConfig, type StageEnvironmentKey } from '../types/card';
import { SliderRow, SwitchRow } from './Controls';

interface CardStageProps {
  mountRef: RefObject<HTMLDivElement | null>;
  facing: 'front' | 'back';
  stage: StageConfig;
  autoSpin: boolean;
  panMode: boolean;
  webglFailed: boolean;
  fallbackFrontUrl: string;
  fallbackBackUrl: string;
  onFlip: () => void;
  onShowFront: () => void;
  onShowBack: () => void;
  onGlintAngle: () => void;
  onResetView: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleSpin: () => void;
  onTogglePan: () => void;
  onSnapshot: (transparent: boolean) => void;
  onChangeStage: (patch: Partial<StageConfig>) => void;
}

export function CardStage({
  mountRef,
  facing,
  stage,
  autoSpin,
  panMode,
  webglFailed,
  fallbackFrontUrl,
  fallbackBackUrl,
  onFlip,
  onShowFront,
  onShowBack,
  onGlintAngle,
  onResetView,
  onZoomIn,
  onZoomOut,
  onToggleSpin,
  onTogglePan,
  onSnapshot,
  onChangeStage,
}: CardStageProps) {
  const [studioOpen, setStudioOpen] = useState(false);
  const studioPopRef = useRef<HTMLDivElement | null>(null);
  const studioBtnRef = useRef<HTMLButtonElement | null>(null);

  const envMeta = STAGE_ENVIRONMENTS.find((e) => e.key === stage.environment) ?? STAGE_ENVIRONMENTS[0];
  const isLightStage = stage.environment === 'studio-light';

  useEffect(() => {
    if (!studioOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        studioPopRef.current &&
        !studioPopRef.current.contains(e.target as Node) &&
        studioBtnRef.current &&
        !studioBtnRef.current.contains(e.target as Node)
      ) {
        setStudioOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStudioOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [studioOpen]);

  return (
    <main
      id="stage-main"
      className="studio-stage-wrap relative flex flex-col overflow-hidden transition-colors duration-300"
      style={{
        background:
          stage.environment === 'pure-black'
            ? '#050608'
            : stage.environment === 'studio-light'
              ? 'radial-gradient(circle at 50% 35%, #f5f7fc 0%, #cfd8e8 100%)'
              : stage.environment === 'arcane-dusk'
                ? 'radial-gradient(circle at 50% 30%, #2a1d4f 0%, #100b21 100%)'
                : 'radial-gradient(circle at 50% 32%, #232645 0%, #0d0e1b 100%)',
      }}
    >
      {/* 3D Canvas Container */}
      <div
        ref={mountRef}
        className={`h-full w-full ${panMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-grab'}`}
        aria-label="Palco interativo 3D da carta"
      />

      {/* Non-WebGL Graceful Fallback */}
      {webglFailed && (
        <div
          role="alert"
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-slate-900/95 p-6 text-white"
        >
          <p className="text-sm font-medium text-amber-300">
            Visualização 3D WebGL indisponível neste navegador — exibindo prévia 2D plana.
          </p>
          <div className="flex flex-wrap justify-center gap-6">
            {fallbackFrontUrl && (
              <figure className="flex flex-col items-center gap-1.5">
                <img
                  src={fallbackFrontUrl}
                  alt="Prévia 2D da frente da carta"
                  className="max-h-[420px] rounded-xl shadow-2xl"
                />
                <figcaption className="text-xs text-slate-300">Frente (em camadas)</figcaption>
              </figure>
            )}
            {fallbackBackUrl && (
              <figure className="flex flex-col items-center gap-1.5">
                <img
                  src={fallbackBackUrl}
                  alt="Prévia 2D do verso da carta"
                  className="max-h-[420px] rounded-xl shadow-2xl"
                />
                <figcaption className="text-xs text-slate-300">Verso</figcaption>
              </figure>
            )}
          </div>
        </div>
      )}

      {/* Top Overlay HUD */}
      <div className="pointer-events-none absolute inset-x-4 top-4 z-10 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto relative flex items-center gap-2">
          <span
            aria-live="polite"
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-xs font-bold shadow-sm ${
              isLightStage
                ? 'border-slate-300 bg-white/95 text-slate-800'
                : 'border-white/15 bg-slate-900/90 text-slate-100'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${facing === 'front' ? 'bg-emerald-400' : 'bg-amber-400'}`}
              aria-hidden="true"
            />
            Vendo: {facing === 'front' ? 'Frente' : 'Verso'}
          </span>

          <button
            ref={studioBtnRef}
            type="button"
            aria-expanded={studioOpen}
            onClick={() => setStudioOpen((v) => !v)}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold shadow-sm transition-colors cursor-pointer ${
              studioOpen
                ? 'border-blue-500 bg-blue-600 text-white'
                : isLightStage
                  ? 'border-slate-300 bg-white/95 text-slate-800 hover:bg-white'
                  : 'border-white/15 bg-slate-900/90 text-slate-100 hover:bg-slate-800'
            }`}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            Palco &amp; Luz ({envMeta.label})
          </button>

          {studioOpen && (
            <div
              ref={studioPopRef}
              role="dialog"
              aria-label="Configurações de iluminação e palco 3D"
              className="absolute left-0 top-11 z-20 w-72 rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-800 shadow-2xl flex flex-col gap-3"
            >
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-bold text-slate-700">Ambiente do palco</span>
                <select
                  value={stage.environment}
                  onChange={(e) =>
                    onChangeStage({ environment: e.target.value as StageEnvironmentKey })
                  }
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                >
                  {STAGE_ENVIRONMENTS.map((env) => (
                    <option key={env.key} value={env.key}>
                      {env.label}
                    </option>
                  ))}
                </select>
              </label>

              <SliderRow
                label="Ângulo da luz principal"
                min={-180}
                max={180}
                step={5}
                value={stage.lightAngleDeg}
                formatValue={(v) => `${Math.round(v)}°`}
                onChange={(lightAngleDeg) => onChangeStage({ lightAngleDeg })}
              />

              <SliderRow
                label="Exposição / Brilho"
                min={0.6}
                max={1.7}
                step={0.04}
                value={stage.exposure}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(exposure) => onChangeStage({ exposure })}
              />

              <SliderRow
                label="Explodir Camadas 3D"
                min={0}
                max={1}
                step={0.02}
                value={stage.depthExplode}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(depthExplode) => onChangeStage({ depthExplode })}
              />

              <SwitchRow
                label="Pedestal de apresentação"
                checked={stage.showPedestal}
                onChange={(showPedestal) => onChangeStage({ showPedestal })}
              />

              <SwitchRow
                label="Partículas estelares"
                checked={stage.showStars}
                onChange={(showStars) => onChangeStage({ showStars })}
              />

              <SwitchRow
                label="Inspecionar máscara de Verniz"
                checked={stage.inspectFinishMask}
                onChange={(inspectFinishMask) => onChangeStage({ inspectFinishMask })}
              />
            </div>
          )}
        </div>

        {/* Right HUD Quick Snapshots */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {stage.depthExplode > 0 && (
            <button
              type="button"
              onClick={() => onChangeStage({ depthExplode: 0 })}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/90 px-3 text-xs font-bold text-slate-950 shadow-sm cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Fechar explosão Z
            </button>
          )}
          {stage.inspectFinishMask && (
            <button
              type="button"
              onClick={() => onChangeStage({ inspectFinishMask: false })}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-500/90 px-3 text-xs font-bold text-slate-950 shadow-sm cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Sair da máscara
            </button>
          )}
          <button
            type="button"
            onClick={() => onSnapshot(true)}
            title="Captura 3D da carta em PNG sem pedestal e sem fundo"
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold shadow-sm transition-colors cursor-pointer ${
              isLightStage
                ? 'border-slate-300 bg-white/95 text-slate-800 hover:bg-white'
                : 'border-white/15 bg-slate-900/90 text-slate-100 hover:bg-slate-800'
            }`}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            PNG 3D recorte
          </button>
        </div>
      </div>

      {/* Bottom Floating Stage Bar */}
      <div className="pointer-events-none absolute inset-x-3 bottom-4 z-10 flex justify-center">
        <div
          role="toolbar"
          aria-label="Controles de câmera e visualização 3D"
          className={`pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-2xl border p-1.5 shadow-xl ${
            isLightStage
              ? 'border-slate-300 bg-white/95 text-slate-800'
              : 'border-white/15 bg-slate-950/92 text-slate-100'
          }`}
        >
          <StageBtn icon={<FlipHorizontal2 className="h-3.5 w-3.5" />} label="Virar" onClick={onFlip} light={isLightStage} />
          <StageBtn label="Frente" active={facing === 'front'} onClick={onShowFront} light={isLightStage} />
          <StageBtn label="Verso" active={facing === 'back'} onClick={onShowBack} light={isLightStage} />
          <StageBtn
            icon={<Sparkles className="h-3.5 w-3.5" />}
            label="Ângulo 3/4"
            onClick={onGlintAngle}
            light={isLightStage}
          />
          <span className={`mx-1 h-4 w-px ${isLightStage ? 'bg-slate-300' : 'bg-white/15'}`} aria-hidden="true" />
          <StageBtn
            icon={autoSpin ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            label={autoSpin ? 'Pausar' : 'Girar'}
            active={autoSpin}
            pressed={autoSpin}
            onClick={onToggleSpin}
            light={isLightStage}
          />
          <StageBtn
            icon={<Hand className="h-3.5 w-3.5" />}
            label="Mover"
            active={panMode}
            pressed={panMode}
            onClick={onTogglePan}
            light={isLightStage}
          />
          <StageBtn icon={<ZoomIn className="h-3.5 w-3.5" />} label="Zoom +" hideText onClick={onZoomIn} light={isLightStage} />
          <StageBtn icon={<ZoomOut className="h-3.5 w-3.5" />} label="Zoom -" hideText onClick={onZoomOut} light={isLightStage} />
          <StageBtn
            icon={<RotateCcw className="h-3.5 w-3.5" />}
            label="Recentralizar"
            onClick={onResetView}
            light={isLightStage}
          />
        </div>
      </div>
    </main>
  );
}

function StageBtn({
  icon,
  label,
  active = false,
  pressed,
  hideText = false,
  light,
  onClick,
}: {
  icon?: React.ReactNode;
  label: string;
  active?: boolean;
  pressed?: boolean;
  hideText?: boolean;
  light: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
        active
          ? 'bg-blue-600 text-white'
          : light
            ? 'hover:bg-slate-200/75 text-slate-700'
            : 'hover:bg-white/15 text-slate-100'
      }`}
    >
      {icon}
      {!hideText && <span>{label}</span>}
    </button>
  );
}
