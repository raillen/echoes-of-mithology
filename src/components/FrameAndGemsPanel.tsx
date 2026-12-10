import { useState } from 'react';
import { FlipHorizontal2, RotateCcw } from 'lucide-react';
import {
  DEFAULT_BORDER_URL,
  DEFAULT_CRYSTAL_COLOR,
  FACTIONS,
  type CardFrontState,
  type CrystalSideConfig,
  type FactionKey,
} from '../types/card';
import { hexToHsl, hslToHex } from '../core/color';
import { loadImageFromUrl } from '../utils/imageLoader';
import { ImageDropzone, SliderRow, SwitchRow } from './Controls';

interface FrameAndGemsPanelProps {
  front: CardFrontState;
  onChange: (patch: Partial<CardFrontState>) => void;
}

function CrystalControlBox({
  label,
  cfg,
  onPatch,
}: {
  label: string;
  cfg: CrystalSideConfig;
  onPatch: (patch: Partial<CrystalSideConfig>) => void;
}) {
  const hueDeg = Math.round(hexToHsl(cfg.color || DEFAULT_CRYSTAL_COLOR).h);

  const handleHueSlider = (deg: number) => {
    const cur = hexToHsl(cfg.color || DEFAULT_CRYSTAL_COLOR);
    const nextHex = hslToHex(deg, Math.max(cur.s, 0.48), cur.l || 0.42);
    onPatch({ color: nextHex });
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-800">{label}</span>
        <button
          type="button"
          onClick={() =>
            onPatch({
              color: DEFAULT_CRYSTAL_COLOR,
              x: 0,
              y: 0,
              scale: 1,
            })
          }
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Resetar
        </button>
      </div>

      <SwitchRow
        label="Cúpula 3D de cristal"
        hint="Refração em shader e brilho ao inclinar"
        checked={cfg.enabled}
        onChange={(enabled) => onPatch({ enabled })}
      />

      <div className="flex items-center gap-2">
        <label className="text-xs font-semibold text-slate-700 flex-1">Cor do cristal</label>
        <input
          type="color"
          aria-label={`Cor de ${label}`}
          value={cfg.color || DEFAULT_CRYSTAL_COLOR}
          onChange={(e) => onPatch({ color: e.target.value })}
          className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
        />
      </div>

      <SliderRow
        label="Matiz (HSL)"
        min={0}
        max={360}
        step={1}
        value={hueDeg}
        formatValue={(v) => `${Math.round(v)}°`}
        onChange={handleHueSlider}
      />

      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        <SliderRow
          label="Escala"
          min={50}
          max={150}
          step={1}
          value={Math.round(cfg.scale * 100)}
          formatValue={(v) => `${Math.round(v)}%`}
          onChange={(v) => onPatch({ scale: v / 100 })}
        />
        <SliderRow
          label="Posição X"
          min={-80}
          max={80}
          step={1}
          value={cfg.x}
          onChange={(x) => onPatch({ x })}
        />
        <SliderRow
          label="Posição Y"
          min={-80}
          max={80}
          step={1}
          value={cfg.y}
          onChange={(y) => onPatch({ y })}
        />
      </div>

      <ImageDropzone
        label="Arte personalizada da gema"
        hint="PNG recortado (opcional)"
        fileName={cfg.imageName}
        previewSrc={cfg.image?.src || null}
        hasAsset={!!cfg.image}
        onUpload={({ image, fileName, objectUrl }) =>
          onPatch({ image, imageName: fileName, imageUrl: objectUrl })
        }
        onRemove={() => onPatch({ image: null, imageName: '', imageUrl: undefined })}
      />
    </div>
  );
}

export function FrameAndGemsPanel({ front, onChange }: FrameAndGemsPanelProps) {
  const [mirrorCrystals, setMirrorCrystals] = useState(false);
  const hueVal = front.borderHue == null ? 275 : Math.round(front.borderHue);
  const hueHexPreview = front.borderHue == null ? '#613c7c' : hslToHex(front.borderHue, 0.36, 0.38);

  // Mirror only movement fields (X flipped, Y/scale copied); color/image stay per-side.
  const patchCrystal = (side: 'atk' | 'hp', patch: Partial<CrystalSideConfig>) => {
    const key = side === 'atk' ? 'crystalAtk' : 'crystalHp';
    const otherKey = side === 'atk' ? 'crystalHp' : 'crystalAtk';
    const mirrored: Partial<CrystalSideConfig> = { ...front[otherKey] };
    if (patch.x !== undefined) mirrored.x = -patch.x;
    if (patch.y !== undefined) mirrored.y = patch.y;
    if (patch.scale !== undefined) mirrored.scale = patch.scale;
    onChange({
      [key]: { ...front[key], ...patch },
      ...(mirrorCrystals && (patch.x !== undefined || patch.y !== undefined || patch.scale !== undefined)
        ? { [otherKey]: mirrored }
        : {}),
    });
  };

  const toggleMirror = (on: boolean) => {
    setMirrorCrystals(on);
    if (on) {
      // Snap HP onto the mirror of ATK (left side is the reference)
      onChange({
        crystalHp: {
          ...front.crystalHp,
          x: -front.crystalAtk.x,
          y: front.crystalAtk.y,
          scale: front.crystalAtk.scale,
        },
      });
    }
  };

  // Front faction picker (mirrors the back-art picker): sets faction + its frame atomically.
  const selectFaction = async (key: FactionKey) => {
    const url = FACTIONS[key].frameAsset;
    try {
      const img = await loadImageFromUrl(url);
      onChange({
        faction: key,
        borderImage: img,
        borderName: `moldura-${key}.webp`,
        borderUrl: url,
        borderHue: null,
        borderScale: 1,
      });
    } catch {
      onChange({ faction: key });
    }
  };

  const applyFrameAsset = async (
    url: string,
    name: string,
    extra?: Partial<CardFrontState>
  ) => {
    try {
      const img = await loadImageFromUrl(url);
      onChange({
        borderImage: img,
        borderName: name,
        borderUrl: url,
        borderHue: null,
        borderScale: 1,
        ...extra,
      });
    } catch {
      /* keep current frame */
    }
  };

  const frameChoices: Array<{ url: string; name: string; label: string }> = [
    ...(Object.keys(FACTIONS) as FactionKey[]).map((k) => ({
      url: FACTIONS[k].frameAsset,
      name: `moldura-${k}.webp`,
      label: FACTIONS[k].label,
    })),
    { url: DEFAULT_BORDER_URL, name: 'moldura-fantasy-roxa.png', label: 'Fantasy (legada)' },
  ];

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2.5">
        <span className="text-xs font-semibold text-slate-700">Facção da carta</span>
        <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Facção da carta">
          {(Object.keys(FACTIONS) as FactionKey[]).map((key) => {
            const active = front.faction === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                aria-label={`Selecionar facção ${FACTIONS[key].label} e sua moldura`}
                onClick={() => void selectFaction(key)}
                className={`flex flex-col items-center gap-1 rounded-lg border p-1 text-[10px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <img
                  src={FACTIONS[key].backAsset}
                  alt=""
                  className="h-10 w-full rounded object-cover"
                />
                <span className="w-full truncate text-center">{FACTIONS[key].label}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs font-semibold text-slate-700">Molduras prontas</span>
        <div className="grid grid-cols-3 gap-1.5">
          {frameChoices.map((choice) => {
            const active = front.borderUrl === choice.url;
            return (
              <button
                key={choice.url}
                type="button"
                aria-pressed={active}
                aria-label={`Usar moldura ${choice.label}`}
                onClick={() => void applyFrameAsset(choice.url, choice.name)}
                className={`flex flex-col items-center gap-1 rounded-lg border p-1 text-[10px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <img
                  src={choice.url}
                  alt=""
                  className="h-12 w-full rounded bg-slate-200 object-contain"
                />
                <span className="w-full truncate text-center">{choice.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <ImageDropzone
          label="Moldura frontal (PNG transparente)"
          hint="Recorte dourado padrão"
          fileName={front.borderName}
          previewSrc={front.borderImage?.src || null}
          hasAsset={!!front.borderImage}
          onUpload={({ image, fileName, objectUrl }) =>
            onChange({ borderImage: image, borderName: fileName, borderUrl: objectUrl })
          }
          onRemove={() => onChange({ borderImage: null, borderName: '', borderUrl: undefined })}
        />
        {!front.borderImage && (
          <button
            type="button"
            onClick={() =>
              void applyFrameAsset(DEFAULT_BORDER_URL, 'moldura-fantasy-roxa.png', {
                borderOpacity: 1,
              })
            }
            className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restaurar moldura Fantasy padrão
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800">Cor de fundo da moldura (preserva o ouro)</span>
          <button
            type="button"
            onClick={() => onChange({ borderHue: null })}
            className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            Original
          </button>
        </div>
        <div className="flex items-center gap-2.5">
          <input
            type="color"
            aria-label="Cor base da moldura"
            value={hueHexPreview}
            onChange={(e) => onChange({ borderHue: Math.round(hexToHsl(e.target.value).h) })}
            className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
          />
          <div className="flex-1">
            <SliderRow
              label="Matiz (HSL)"
              min={0}
              max={360}
              step={1}
              value={hueVal}
              formatValue={(v) => (front.borderHue == null ? 'Original' : `${Math.round(v)}°`)}
              onChange={(deg) => onChange({ borderHue: Math.round(deg) })}
            />
          </div>
        </div>

        <SliderRow
          label="Altura do Relevo 3D da Moldura"
          min={0}
          max={40}
          step={1}
          value={front.borderRelief}
          formatValue={(v) => `${Math.round(v)}`}
          onChange={(borderRelief) => onChange({ borderRelief })}
        />

        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          <SliderRow
            label="Escala da moldura"
            min={0.85}
            max={1.25}
            step={0.01}
            value={front.borderScale}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(borderScale) => onChange({ borderScale })}
          />
          <SliderRow
            label="Opacidade"
            min={0.2}
            max={1}
            step={0.05}
            value={front.borderOpacity}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(borderOpacity) => onChange({ borderOpacity })}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Cristais
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={mirrorCrystals}
            aria-label="Espelhar movimentação dos cristais"
            onClick={() => toggleMirror(!mirrorCrystals)}
            className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold cursor-pointer ${
              mirrorCrystals
                ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
            Espelhar
          </button>
        </div>
        {mirrorCrystals && (
          <p className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-blue-900">
            Espelho ligado: mover/escalar uma gema espelha na outra (X invertido). Cor e imagem
            continuam independentes.
          </p>
        )}
      </div>

      <CrystalControlBox
        label="Gema de Ataque (esquerda)"
        cfg={front.crystalAtk}
        onPatch={(patch) => patchCrystal('atk', patch)}
      />

      <CrystalControlBox
        label="Gema de Vida (direita)"
        cfg={front.crystalHp}
        onPatch={(patch) => patchCrystal('hp', patch)}
      />
    </div>
  );
}
