import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  CARD_CANVAS_H,
  CARD_CANVAS_W,
  PARTICLE_DEFAULT_RATES,
  PARTICLE_EFFECT_TYPES,
  createParticleZone,
  type ParticleEffectType,
  type ParticleZone,
} from '../types/card';
import { SliderRow, SwitchRow } from './Controls';

interface ParticlesPanelProps {
  zones: ParticleZone[];
  artSrc: string | null;
  depthSrc?: string | null;
  invertDepth?: boolean;
  onChange: (zones: ParticleZone[]) => void;
}

const MAX_ZONES = 6;
const DEPTH_MASK_W = 158;
const DEPTH_MASK_H = 244;

function zoneColor(type: ParticleEffectType): string {
  return PARTICLE_EFFECT_TYPES.find((t) => t.key === type)?.color ?? '#ffffff';
}

export function ParticlesPanel({
  zones,
  artSrc,
  depthSrc = null,
  invertDepth = false,
  onChange,
}: ParticlesPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const artImgRef = useRef<HTMLImageElement | null>(null);
  const depthImgRef = useRef<HTMLImageElement | null>(null);
  const depthMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const depthLumaRef = useRef<{ img: HTMLImageElement; luma: Float32Array; out: ImageData } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [artTick, setArtTick] = useState(0);
  const [depthTick, setDepthTick] = useState(0);
  const dragRef = useRef<{ zoneId: string; pointIdx: number } | null>(null);

  const selected = zones.find((z) => z.id === selectedId) ?? zones[0] ?? null;

  useEffect(() => {
    if (!artSrc) {
      artImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      artImgRef.current = img;
      setArtTick((t) => t + 1);
    };
    img.src = artSrc;
  }, [artSrc]);

  useEffect(() => {
    if (!depthSrc) {
      depthImgRef.current = null;
      setDepthTick((t) => t + 1);
      return;
    }
    const img = new Image();
    img.onload = () => {
      depthImgRef.current = img;
      setDepthTick((t) => t + 1);
    };
    img.src = depthSrc;
  }, [depthSrc]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    ctx.fillStyle = '#141824';
    ctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);

    const art = artImgRef.current;
    if (art && art.naturalWidth > 0) {
      const s = Math.max(CARD_CANVAS_W / art.naturalWidth, CARD_CANVAS_H / art.naturalHeight);
      const dw = art.naturalWidth * s;
      const dh = art.naturalHeight * s;
      ctx.drawImage(art, (CARD_CANVAS_W - dw) / 2, (CARD_CANVAS_H - dh) / 2, dw, dh);
      ctx.fillStyle = 'rgba(8,10,18,0.35)';
      ctx.fillRect(0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
    }

    // Highlight foreground pixels that occlude the selected depth-clipped effect
    const dImg = depthImgRef.current;
    if (selected?.useDepthMap && dImg && dImg.naturalWidth > 0) {
      try {
        if (!depthMaskCanvasRef.current) {
          const c = document.createElement('canvas');
          c.width = DEPTH_MASK_W;
          c.height = DEPTH_MASK_H;
          depthMaskCanvasRef.current = c;
        }
        const dc = depthMaskCanvasRef.current;
        const dctx = dc.getContext('2d');
        if (dctx) {
          let cached = depthLumaRef.current;
          if (!cached || cached.img !== dImg) {
            dctx.clearRect(0, 0, DEPTH_MASK_W, DEPTH_MASK_H);
            const ds = Math.max(DEPTH_MASK_W / dImg.naturalWidth, DEPTH_MASK_H / dImg.naturalHeight);
            const ddw = dImg.naturalWidth * ds;
            const ddh = dImg.naturalHeight * ds;
            dctx.drawImage(dImg, (DEPTH_MASK_W - ddw) / 2, (DEPTH_MASK_H - ddh) / 2, ddw, ddh);
            const id = dctx.getImageData(0, 0, DEPTH_MASK_W, DEPTH_MASK_H);
            const px = id.data;
            const luma = new Float32Array(DEPTH_MASK_W * DEPTH_MASK_H);
            for (let i = 0, p = 0; i < px.length; i += 4, p += 1) {
              luma[p] = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
            }
            cached = { img: dImg, luma, out: dctx.createImageData(DEPTH_MASK_W, DEPTH_MASK_H) };
            depthLumaRef.current = cached;
          }
          const { luma, out } = cached;
          const px = out.data;
          const cutoff = selected.depth;
          for (let p = 0, i = 0; p < luma.length; p += 1, i += 4) {
            const dVal = invertDepth ? 1 - luma[p] : luma[p];
            if (dVal > cutoff) {
              px[i] = 225;
              px[i + 1] = 38;
              px[i + 2] = 110;
              px[i + 3] = 105;
            } else {
              px[i + 3] = 0;
            }
          }
          dctx.putImageData(out, 0, 0);
          ctx.drawImage(dc, 0, 0, CARD_CANVAS_W, CARD_CANVAS_H);
        }
      } catch {
        /* ignore unreadable cross-origin depth pixels */
      }
    }

    // Window guide: particles live above the plaque band (y <= 82% of card height)
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.strokeRect(CARD_CANVAS_W * 0.03, CARD_CANVAS_H * 0.02, CARD_CANVAS_W * 0.94, CARD_CANVAS_H * 0.8);
    ctx.setLineDash([]);

    zones.forEach((zone) => {
      const isSel = selected?.id === zone.id;
      const color = zoneColor(zone.type);
      const pts = zone.points;
      if (pts.length >= 2) {
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[0].x * CARD_CANVAS_W, pts[0].y * CARD_CANVAS_H);
        for (let i = 1; i < pts.length - 1; i++) {
          const mx = ((pts[i].x + pts[i + 1].x) / 2) * CARD_CANVAS_W;
          const my = ((pts[i].y + pts[i + 1].y) / 2) * CARD_CANVAS_H;
          ctx.quadraticCurveTo(pts[i].x * CARD_CANVAS_W, pts[i].y * CARD_CANVAS_H, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x * CARD_CANVAS_W, last.y * CARD_CANVAS_H);
        if (isSel && zone.spread > 0.025) {
          ctx.globalAlpha = 0.14;
          ctx.lineWidth = zone.spread * CARD_CANVAS_W * 2;
          ctx.stroke();
        }
        ctx.globalAlpha = isSel ? 0.95 : 0.45;
        ctx.lineWidth = isSel ? 3.5 : 2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      pts.forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x * CARD_CANVAS_W, p.y * CARD_CANVAS_H, isSel ? 9 : 6, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      });
    });
    void artTick;
    void depthTick;
  }, [zones, selected, artTick, depthTick, invertDepth]);

  const canvasPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  };

  const updateZone = (id: string, patch: Partial<ParticleZone>) =>
    onChange(zones.map((z) => (z.id === id ? { ...z, ...patch } : z)));

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!selected) return;
    const pos = canvasPos(e);
    const rect = e.currentTarget.getBoundingClientRect();
    const hitR = 16 / rect.width;
    let hitIdx = -1;
    let hitDist = Infinity;
    selected.points.forEach((p, i) => {
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d < hitDist) {
        hitDist = d;
        hitIdx = i;
      }
    });
    if (hitIdx >= 0 && hitDist <= hitR) {
      if (e.altKey) {
        updateZone(selected.id, {
          points: selected.points.filter((_, i) => i !== hitIdx),
        });
        return;
      }
      dragRef.current = { zoneId: selected.id, pointIdx: hitIdx };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    updateZone(selected.id, {
      points: [
        ...selected.points,
        { x: Math.min(1, Math.max(0, pos.x)), y: Math.min(1, Math.max(0, pos.y)) },
      ],
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pos = canvasPos(e);
    const zone = zones.find((z) => z.id === drag.zoneId);
    if (!zone) return;
    const points = zone.points.map((p, i) =>
      i === drag.pointIdx
        ? { x: Math.min(1, Math.max(0, pos.x)), y: Math.min(1, Math.max(0, pos.y)) }
        : p
    );
    updateZone(drag.zoneId, { points });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const addZone = () => {
    if (zones.length >= MAX_ZONES) return;
    const zone = createParticleZone('embers', [
      { x: 0.2, y: 0.38 },
      { x: 0.5, y: 0.32 },
      { x: 0.8, y: 0.36 },
    ]);
    onChange([...zones, zone]);
    setSelectedId(zone.id);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-[11px] font-medium text-slate-600">
        Desenhe splines sobre a arte escolhendo a zona. As partículas agem <strong>atrás da moldura</strong> —
        a placa funciona como vidro. Clique adiciona ponto, arrastar move, Alt+clique remove.
      </p>

      <canvas
        ref={canvasRef}
        width={CARD_CANVAS_W}
        height={CARD_CANVAS_H}
        aria-label="Editor de splines de partículas sobre a arte da carta"
        className="w-full rounded-lg border border-slate-300 bg-slate-900 touch-none cursor-crosshair"
        style={{ aspectRatio: `${CARD_CANVAS_W}/${CARD_CANVAS_H}` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
      />

      <button
        type="button"
        onClick={addZone}
        disabled={zones.length >= MAX_ZONES}
        className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Nova zona de efeito ({zones.length}/{MAX_ZONES})
      </button>

      {zones.map((zone) => {
        const isSel = selected?.id === zone.id;
        return (
          <div
            key={zone.id}
            className={`rounded-xl border p-3 flex flex-col gap-2.5 ${
              isSel ? 'border-blue-300 bg-white shadow-sm' : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 shrink-0 rounded-full border border-white shadow"
                style={{ backgroundColor: zoneColor(zone.type) }}
                aria-hidden="true"
              />
              <select
                aria-label="Tipo do efeito"
                value={zone.type}
                onChange={(e) => {
                  const nextType = e.target.value as ParticleEffectType;
                  const prevDefault = PARTICLE_DEFAULT_RATES[zone.type];
                  const patch: Partial<ParticleZone> = { type: nextType };
                  if (zone.rate === 0 || zone.rate === prevDefault) {
                    patch.rate = PARTICLE_DEFAULT_RATES[nextType];
                  }
                  if (nextType === 'droplets' && zone.spread === 0.02) {
                    patch.spread = 0.14;
                  } else if (zone.type === 'droplets' && nextType !== 'droplets' && zone.spread === 0.14) {
                    patch.spread = 0.02;
                  }
                  updateZone(zone.id, patch);
                }}
                onFocus={() => setSelectedId(zone.id)}
                className="min-h-[34px] flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800"
              >
                {PARTICLE_EFFECT_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Selecionar zona ${zone.type}`}
                onClick={() => setSelectedId(zone.id)}
                className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-bold cursor-pointer ${
                  isSel
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isSel ? 'Editando' : 'Editar spline'}
              </button>
              <button
                type="button"
                aria-label="Excluir zona"
                onClick={() => {
                  onChange(zones.filter((z) => z.id !== zone.id));
                  if (selectedId === zone.id) setSelectedId(null);
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              {PARTICLE_EFFECT_TYPES.find((t) => t.key === zone.type)?.description} ·{' '}
              {zone.points.length} ponto(s) na spline
            </p>
            <SwitchRow
              label="Zona ativa"
              checked={zone.enabled}
              onChange={(enabled) => updateZone(zone.id, { enabled })}
            />
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 flex flex-col gap-2">
              <SwitchRow
                label="Profundidade pelo Depth Map"
                hint="Oculta atrás de elementos mais próximos (ex.: chuva atrás do personagem)"
                checked={zone.useDepthMap}
                onChange={(useDepthMap) => updateZone(zone.id, { useDepthMap })}
              />
              {zone.useDepthMap && (
                <>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    <SliderRow
                      label="Plano de profundidade"
                      min={0}
                      max={1}
                      step={0.01}
                      value={zone.depth}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      onChange={(depth) => updateZone(zone.id, { depth })}
                    />
                    <SliderRow
                      label="Suavidade do recorte"
                      min={0}
                      max={0.25}
                      step={0.01}
                      value={zone.depthFeather}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      onChange={(depthFeather) => updateZone(zone.id, { depthFeather })}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    0% = fundo distante · 100% = primeiro plano.{' '}
                    {depthSrc
                      ? 'Área avermelhada na prévia acima fica à frente do efeito.'
                      : 'Sem mapa P&B próprio, usa a profundidade automática da arte.'}
                  </p>
                </>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`pz-tint-${zone.id}`}
                className="text-xs font-semibold text-slate-700"
              >
                Cor das partículas
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={`pz-tint-${zone.id}`}
                  type="color"
                  value={zone.tint}
                  onChange={(e) => updateZone(zone.id, { tint: e.target.value })}
                  className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                />
                {zone.tint.toLowerCase() !== '#ffffff' && (
                  <button
                    type="button"
                    onClick={() => updateZone(zone.id, { tint: '#ffffff' })}
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Neutro
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              {zone.type !== 'lightning' && (
                <SliderRow
                  label="Taxa de emissão"
                  min={0}
                  max={400}
                  step={1}
                  value={zone.rate}
                  formatValue={(v) => `${Math.round(v)}/s`}
                  onChange={(rate) => updateZone(zone.id, { rate })}
                />
              )}
              <SliderRow
                label="Intensidade"
                min={0}
                max={2}
                step={0.05}
                value={zone.intensity}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(intensity) => updateZone(zone.id, { intensity })}
              />
              <SliderRow
                label="Tamanho"
                min={0.5}
                max={2.5}
                step={0.05}
                value={zone.size}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(size) => updateZone(zone.id, { size })}
              />
              <SliderRow
                label="Velocidade"
                min={0.2}
                max={3}
                step={0.05}
                value={zone.speed}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(speed) => updateZone(zone.id, { speed })}
              />
            </div>
            <details className="rounded-lg border border-slate-200 bg-white/60 p-2.5">
              <summary className="cursor-pointer text-[11px] font-bold text-slate-600">
                Opções avançadas (dispersão, rajadas, física…)
              </summary>
              <div className="mt-2 flex flex-col gap-2.5">
                {zone.type !== 'lightning' && (
                  <p className="text-[11px] text-slate-500">
                    Rajada maior que 0 troca a emissão contínua por pulsos periódicos.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow
                    label="Dispersão"
                    min={0}
                    max={0.4}
                    step={0.005}
                    value={zone.spread}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(spread) => updateZone(zone.id, { spread })}
                  />
                  {zone.type !== 'lightning' && (
                    <SliderRow
                      label="Direção aleatória"
                      min={0}
                      max={1}
                      step={0.05}
                      value={zone.dirSpread}
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      onChange={(dirSpread) => updateZone(zone.id, { dirSpread })}
                    />
                  )}
                  <SliderRow
                    label="Vida útil"
                    min={0.3}
                    max={3}
                    step={0.05}
                    value={zone.lifetime}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(lifetime) => updateZone(zone.id, { lifetime })}
                  />
                  {zone.type !== 'lightning' && (
                    <>
                      <SliderRow
                        label="Gravidade"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={zone.gravity}
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        onChange={(gravity) => updateZone(zone.id, { gravity })}
                      />
                      <SliderRow
                        label="Arrastar (drag)"
                        min={0}
                        max={2}
                        step={0.05}
                        value={zone.drag}
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        onChange={(drag) => updateZone(zone.id, { drag })}
                      />
                    </>
                  )}
                  <SliderRow
                    label="Alfa (opacidade)"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={zone.alpha}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(alpha) => updateZone(zone.id, { alpha })}
                  />
                  {zone.type !== 'lightning' && (
                    <>
                      <SliderRow
                        label="Rajada a cada (s)"
                        min={0}
                        max={6}
                        step={0.1}
                        value={zone.burstInterval}
                        formatValue={(v) => `${v.toFixed(1)}s`}
                        onChange={(burstInterval) => updateZone(zone.id, { burstInterval })}
                      />
                      <SliderRow
                        label="Partículas/rajada"
                        min={1}
                        max={120}
                        step={1}
                        value={zone.burstCount}
                        formatValue={(v) => `${Math.round(v)}`}
                        onChange={(burstCount) => updateZone(zone.id, { burstCount })}
                      />
                    </>
                  )}
                </div>
              </div>
            </details>
            <button
              type="button"
              onClick={() => updateZone(zone.id, { points: [] })}
              className="self-start text-[11px] font-semibold text-slate-600 hover:text-red-700 hover:underline cursor-pointer"
            >
              Limpar pontos da spline
            </button>
          </div>
        );
      })}
    </div>
  );
}
