import { useId, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  MAX_LAYERS,
  type CardFrontState,
  type CardLayer,
  type LayerAnimMode,
  type LayerBlendMode,
} from '../types/card';
import { createLayer } from '../core/layers';
import { loadImageFromFile } from '../utils/imageLoader';
import { ImageDropzone, SliderRow, SwitchRow } from './Controls';

interface LayersPanelProps {
  front: CardFrontState;
  depthExplode: number;
  onChangeFront: (patch: Partial<CardFrontState>) => void;
  onChangeExplode: (explode: number) => void;
}

const ANIM_OPTIONS: Array<{ value: LayerAnimMode; label: string }> = [
  { value: 'none', label: 'Sem movimento' },
  { value: 'breath', label: 'Respiração orgânica' },
  { value: 'wave', label: 'Ondulação suave (tecidos/folhas)' },
  { value: 'float', label: 'Flutuação sutil' },
];

const BLEND_OPTIONS: Array<{ value: LayerBlendMode; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'screen', label: 'Clarear / Tela (Screen)' },
  { value: 'lighter', label: 'Aditivo (Brilho / Luz)' },
  { value: 'multiply', label: 'Multiplicar (Sombra)' },
  { value: 'overlay', label: 'Sobrepor (Contraste)' },
];

export function LayersPanel({
  front,
  depthExplode,
  onChangeFront,
  onChangeExplode,
}: LayersPanelProps) {
  const addInputId = useId();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draggingAdd, setDraggingAdd] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const layers = front.layers;
  const setLayers = (next: CardLayer[]) => onChangeFront({ layers: next });

  const updateLayer = (id: string, patch: Partial<CardLayer>) => {
    setLayers(
      layers.map((l) => {
        if (l.id !== id) return l;
        const updated = { ...l, ...patch };
        if ('removeWhite' in patch || 'whiteThreshold' in patch || 'image' in patch) {
          updated._proc = null;
          updated._procKey = '';
        }
        return updated;
      })
    );
  };

  const handleAddFiles = async (file: File | undefined) => {
    if (!file) return;
    if (layers.length >= MAX_LAYERS) {
      setStatusMsg(`Limite máximo de ${MAX_LAYERS} camadas atingido.`);
      return;
    }
    setStatusMsg(null);
    try {
      const res = await loadImageFromFile(file);
      const isJpg = /\.jpe?g$/i.test(file.name) || file.type.includes('jpeg');
      const created = createLayer(
        {
          name: file.name.replace(/\.[^.]+$/, '') || `Camada ${layers.length + 1}`,
          image: res.image,
          imageName: file.name,
          imageUrl: res.objectUrl,
          removeWhite: isJpg,
        },
        layers.length
      );
      setLayers([...layers, created]);
      setExpandedId(created.id);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Falha ao adicionar camada.');
    }
  };

  const addEmptyLayer = () => {
    if (layers.length >= MAX_LAYERS) {
      setStatusMsg(`Limite máximo de ${MAX_LAYERS} camadas atingido.`);
      return;
    }
    const created = createLayer({}, layers.length);
    setLayers([...layers, created]);
    setExpandedId(created.id);
    setStatusMsg(null);
  };

  const moveLayer = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= layers.length) return;
    const copy = [...layers];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setLayers(copy);
  };

  const duplicateLayer = (layer: CardLayer, index: number) => {
    if (layers.length >= MAX_LAYERS) {
      setStatusMsg(`Limite máximo de ${MAX_LAYERS} camadas atingido.`);
      return;
    }
    const clone = createLayer(
      {
        ...layer,
        name: `${layer.name} (cópia)`,
        z: Math.min(35, layer.z + 4),
      },
      layers.length
    );
    const copy = [...layers];
    copy.splice(index + 1, 0, clone);
    setLayers(copy);
    setExpandedId(clone.id);
  };

  const removeLayer = (id: string) => {
    setLayers(layers.filter((l) => l.id !== id));
    if (expandedId === id) setExpandedId(null);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Global Parallax & 3D Depth Inspection */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5">
        <SliderRow
          label="Intensidade da Parallax"
          min={0}
          max={2}
          step={0.05}
          value={front.parallax}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(parallax) => onChangeFront({ parallax })}
        />
        <SwitchRow
          label="Respiração suave em repouso"
          hint="Flutuação leve mesmo sem mover o ponteiro"
          checked={front.parallaxIdle}
          onChange={(parallaxIdle) => onChangeFront({ parallaxIdle })}
        />
        <SliderRow
          label="Explodir Camadas 3D (Inspeção)"
          min={0}
          max={1}
          step={0.02}
          value={depthExplode}
          formatValue={(v) => (v === 0 ? 'Normal' : `+${Math.round(v * 100)}% Z`)}
          onChange={onChangeExplode}
        />
      </div>

      {/* Layer Stack (Back to Front) */}
      <div className="flex flex-col gap-2">
        {layers.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
            Nenhuma camada na carta ainda. Envie ou crie a primeira camada abaixo.
          </div>
        ) : (
          layers.map((layer, idx) => {
            const isOpen = expandedId === layer.id;
            const roleTag = idx === 0 ? 'Fundo' : idx === layers.length - 1 ? 'Frente' : `Z ${layer.z}`;
            return (
              <div
                key={layer.id}
                className={`rounded-xl border transition-colors ${
                  isOpen ? 'border-blue-300 bg-white shadow-sm' : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex items-center gap-1.5 p-2">
                  <button
                    type="button"
                    aria-label={layer.visible ? `Ocultar ${layer.name}` : `Mostrar ${layer.name}`}
                    onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs cursor-pointer ${
                      layer.visible
                        ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        : 'border-slate-200 bg-slate-100 text-slate-400'
                    }`}
                  >
                    {layer.visible ? (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>

                  {layer.image && (
                    <img
                      src={layer.image.src}
                      alt=""
                      className="h-8 w-8 shrink-0 rounded border border-slate-200 bg-slate-100 object-cover"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      value={layer.name}
                      maxLength={40}
                      aria-label={`Nome da camada ${idx + 1}`}
                      onChange={(e) => updateLayer(layer.id, { name: e.target.value })}
                      className="w-full truncate rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-bold text-slate-800 hover:border-slate-300 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                    <span className="block px-1 text-[10px] font-medium text-slate-500">
                      #{idx + 1} · {roleTag} · Parallax {layer.parallax.toFixed(1)}×
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === layers.length - 1}
                      aria-label="Mover camada para cima (frente)"
                      onClick={() => moveLayer(idx, 1)}
                      className="flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label="Mover camada para baixo (trás)"
                      onClick={() => moveLayer(idx, -1)}
                      className="flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={isOpen ? 'Recolher ajustes da camada' : 'Expandir ajustes da camada'}
                      onClick={() => setExpandedId(isOpen ? null : layer.id)}
                      className="flex h-7 w-7 items-center justify-center rounded text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-slate-100 p-3 flex flex-col gap-3">
                    <ImageDropzone
                      label="Imagem da camada"
                      fileName={layer.imageName}
                      previewSrc={layer.image?.src || null}
                      hasAsset={!!layer.image}
                      onUpload={({ image, fileName, objectUrl }) =>
                        updateLayer(layer.id, {
                          image,
                          imageName: fileName,
                          imageUrl: objectUrl,
                          removeWhite: /\.jpe?g$/i.test(fileName) ? true : layer.removeWhite,
                        })
                      }
                      onRemove={() =>
                        updateLayer(layer.id, { image: null, imageName: '', imageUrl: undefined })
                      }
                    />

                    <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
                      <SwitchRow
                        label="Remover fundo branco"
                        hint="Ideal para imagens JPG recortadas"
                        checked={layer.removeWhite}
                        onChange={(removeWhite) => updateLayer(layer.id, { removeWhite })}
                      />
                      {layer.removeWhite && (
                        <SliderRow
                          label="Sensibilidade do recorte branco"
                          min={160}
                          max={238}
                          step={1}
                          value={layer.whiteThreshold}
                          onChange={(whiteThreshold) => updateLayer(layer.id, { whiteThreshold })}
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                      <SliderRow
                        label="Profundidade Z"
                        min={-15}
                        max={35}
                        step={1}
                        value={layer.z}
                        formatValue={(v) => `Z ${Math.round(v)}`}
                        onChange={(z) => updateLayer(layer.id, { z })}
                      />
                      <SliderRow
                        label="Parallax"
                        min={0}
                        max={2}
                        step={0.05}
                        value={layer.parallax}
                        formatValue={(v) => `${v.toFixed(2)}×`}
                        onChange={(parallax) => updateLayer(layer.id, { parallax })}
                      />
                      <SliderRow
                        label="Escala"
                        min={5}
                        max={250}
                        step={1}
                        value={Math.round(layer.scale * 100)}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateLayer(layer.id, { scale: v / 100 })}
                      />
                      <SliderRow
                        label="Opacidade"
                        min={0}
                        max={100}
                        step={1}
                        value={Math.round(layer.opacity * 100)}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateLayer(layer.id, { opacity: v / 100 })}
                      />
                      <SliderRow
                        label="Posição X"
                        min={-50}
                        max={50}
                        step={1}
                        value={layer.x}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(x) => updateLayer(layer.id, { x })}
                      />
                      <SliderRow
                        label="Posição Y"
                        min={-50}
                        max={50}
                        step={1}
                        value={layer.y}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(y) => updateLayer(layer.id, { y })}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="font-semibold text-slate-700">Mesclagem (2D)</span>
                        <select
                          value={layer.blendMode}
                          onChange={(e) =>
                            updateLayer(layer.id, { blendMode: e.target.value as LayerBlendMode })
                          }
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800"
                        >
                          {BLEND_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 text-xs">
                        <span className="font-semibold text-slate-700">Animação 3D</span>
                        <select
                          value={layer.animMode}
                          onChange={(e) =>
                            updateLayer(layer.id, { animMode: e.target.value as LayerAnimMode })
                          }
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800"
                        >
                          {ANIM_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {layer.animMode !== 'none' && (
                      <SliderRow
                        label="Força da animação"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={layer.animIntensity}
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        onChange={(animIntensity) => updateLayer(layer.id, { animIntensity })}
                      />
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => duplicateLayer(layer, idx)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Duplicar
                      </button>
                      <button
                        type="button"
                        onClick={() => removeLayer(layer.id)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Excluir camada
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Add Layer Controls */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDraggingAdd(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDraggingAdd(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDraggingAdd(false);
          void handleAddFiles(e.dataTransfer?.files?.[0]);
        }}
        className={`flex flex-col gap-2 rounded-xl border border-dashed p-3 transition-colors ${
          draggingAdd ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-slate-50/70'
        }`}
      >
        <input
          id={addInputId}
          type="file"
          accept="image/*"
          className="visually-hidden"
          onChange={(e) => {
            void handleAddFiles(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          <label
            htmlFor={addInputId}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Nova camada
          </label>
          <button
            type="button"
            onClick={addEmptyLayer}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Camada vazia
          </button>
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Layers className="h-3 w-3" aria-hidden="true" />
            Ordem: trás → frente
          </span>
          <span>
            {layers.length}/{MAX_LAYERS}
          </span>
        </div>
        {statusMsg && <p className="text-[11px] font-medium text-amber-700">{statusMsg}</p>}
      </div>
    </div>
  );
}
