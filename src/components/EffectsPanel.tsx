import { useId } from 'react';
import { Sparkles } from 'lucide-react';
import {
  HOLO_MASK_MODES,
  HOLO_STYLES,
  type FinishConfig,
  type HoloConfig,
  type HoloMaskMode,
  type HoloStyle,
} from '../types/card';
import { SliderRow, SwitchRow } from './Controls';
import { FinishEditor } from './FinishEditor';

interface EffectsPanelProps {
  holo: HoloConfig;
  frontFinish: FinishConfig;
  inspectFinishMask: boolean;
  onChangeHolo: (patch: Partial<HoloConfig>) => void;
  onChangeFinish: (patch: Partial<FinishConfig>) => void;
  onToggleInspectMask: (on: boolean) => void;
}

export function EffectsPanel({
  holo,
  frontFinish,
  inspectFinishMask,
  onChangeHolo,
  onChangeFinish,
  onToggleInspectMask,
}: EffectsPanelProps) {
  const styleId = useId();
  const maskId = useId();
  const tintId = useId();

  return (
    <div className="flex flex-col gap-3.5">
      {/* Holofoil Controls */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
            Foil Holográfico
          </span>
        </div>

        <SwitchRow
          label="Ativar foil holográfico"
          hint="Refração espectral e reflexos reativos ao giro"
          checked={holo.enabled}
          onChange={(enabled) => onChangeHolo({ enabled })}
        />

        {holo.enabled && (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor={styleId} className="text-xs font-semibold text-slate-700">
                Padrão de foil
              </label>
              <select
                id={styleId}
                value={holo.style}
                onChange={(e) => onChangeHolo({ style: e.target.value as HoloStyle })}
                className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                {HOLO_STYLES.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label} — {st.description}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={maskId} className="text-xs font-semibold text-slate-700">
                Onde o foil atua
              </label>
              <select
                id={maskId}
                value={holo.maskMode}
                onChange={(e) => onChangeHolo({ maskMode: e.target.value as HoloMaskMode })}
                className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                {HOLO_MASK_MODES.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <SliderRow
              label="Intensidade do foil"
              min={0}
              max={1.5}
              step={0.05}
              value={holo.intensity}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(intensity) => onChangeHolo({ intensity })}
            />

            <SliderRow
              label="Glitter (sparkle)"
              min={0}
              max={2}
              step={0.05}
              value={holo.sparkle}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(sparkle) => onChangeHolo({ sparkle })}
            />

            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow
                label="Escala do padrão"
                min={0.5}
                max={2.4}
                step={0.05}
                value={holo.patternScale}
                formatValue={(v) => `${v.toFixed(2)}×`}
                onChange={(patternScale) => onChangeHolo({ patternScale })}
              />
              <SliderRow
                label="Velocidade"
                min={0}
                max={2}
                step={0.1}
                value={holo.speed}
                formatValue={(v) => `${v.toFixed(1)}×`}
                onChange={(speed) => onChangeHolo({ speed })}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <label htmlFor={tintId} className="text-xs font-semibold text-slate-700">
                Tonalidade do brilho
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={tintId}
                  type="color"
                  value={holo.tintColor}
                  onChange={(e) => onChangeHolo({ tintColor: e.target.value })}
                  className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                />
                {holo.tintColor.toLowerCase() !== '#ffffff' && (
                  <button
                    type="button"
                    onClick={() => onChangeHolo({ tintColor: '#ffffff' })}
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Neutro
                  </button>
                )}
              </div>
            </div>

            <SwitchRow
              label="Aplicar foil também no verso"
              checked={holo.backEnabled}
              onChange={(backEnabled) => onChangeHolo({ backEnabled })}
            />
          </>
        )}
      </div>

      {/* Front Relief + Spot Varnish */}
      <FinishEditor
        side="front"
        finish={frontFinish}
        inspectMask={inspectFinishMask}
        onToggleInspect={onToggleInspectMask}
        onChange={onChangeFinish}
      />
    </div>
  );
}
