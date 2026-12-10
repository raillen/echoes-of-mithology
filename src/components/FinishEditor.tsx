import { useId } from 'react';
import { Eye, Sparkles } from 'lucide-react';
import { FINISH_ZONE_OPTIONS, type FinishConfig, type FinishZoneMode } from '../types/card';
import { ImageDropzone, SliderRow, SwitchRow } from './Controls';

interface FinishEditorProps {
  side: 'front' | 'back';
  finish: FinishConfig;
  inspectMask?: boolean;
  onToggleInspect?: (on: boolean) => void;
  onChange: (patch: Partial<FinishConfig>) => void;
}

export function FinishEditor({
  side,
  finish,
  inspectMask,
  onToggleInspect,
  onChange,
}: FinishEditorProps) {
  const zoneId = useId();
  const options = FINISH_ZONE_OPTIONS.filter((opt) =>
    side === 'front' ? !opt.backOnly : !opt.frontOnly
  );

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          Relevo &amp; Verniz Localizado
        </span>
      </div>

      <SwitchRow
        label="Ativar relevo e verniz"
        hint={
          side === 'front'
            ? 'Camada UV brilhante e micro-relevo tátil na frente'
            : 'Relevo em verniz nos detalhes do verso'
        }
        checked={finish.enabled}
        onChange={(enabled) => onChange({ enabled })}
      />

      {finish.enabled && (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={zoneId} className="text-xs font-semibold text-slate-700">
              Área de aplicação
            </label>
            <select
              id={zoneId}
              value={finish.zone}
              onChange={(e) => onChange({ zone: e.target.value as FinishZoneMode })}
              className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
            >
              {options.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {finish.zone === 'custom' && (
            <ImageDropzone
              label="Máscara de Verniz/Relevo (Branco = brilho/alto)"
              hint="PNG em tons de cinza (633×978)"
              fileName={finish.customMaskName}
              previewSrc={finish.customMaskImage?.src || finish.customMaskUrl || null}
              hasAsset={!!finish.customMaskImage}
              onUpload={({ image, fileName, objectUrl }) =>
                onChange({
                  customMaskImage: image,
                  customMaskName: fileName,
                  customMaskUrl: objectUrl,
                })
              }
              onRemove={() =>
                onChange({ customMaskImage: null, customMaskName: '', customMaskUrl: undefined })
              }
            />
          )}

          <SliderRow
            label="Intensidade do Relevo (Micro-emboss)"
            min={0}
            max={1}
            step={0.05}
            value={finish.reliefStrength}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(reliefStrength) => onChange({ reliefStrength })}
          />

          <SliderRow
            label="Intensidade do Verniz UV (Clearcoat)"
            min={0}
            max={1}
            step={0.05}
            value={finish.varnishIntensity}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(varnishIntensity) => onChange({ varnishIntensity })}
          />

          <SliderRow
            label="Aspereza do Verniz (menor = mais molhado)"
            min={0.04}
            max={0.45}
            step={0.01}
            value={finish.varnishRoughness}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(varnishRoughness) => onChange({ varnishRoughness })}
          />

          {onToggleInspect && (
            <button
              type="button"
              aria-pressed={!!inspectMask}
              onClick={() => onToggleInspect(!inspectMask)}
              className={`mt-1 inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                inspectMask
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              {inspectMask ? 'Ocultar mapa de verniz no 3D' : 'Inspecionar máscara no 3D'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
