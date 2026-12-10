import type { CardFrontState, DepthMapConfig } from '../types/card';
import { ImageDropzone, SliderRow, SwitchRow } from './Controls';

interface DepthMapPanelProps {
  front: CardFrontState;
  onChangeFront: (patch: Partial<CardFrontState>) => void;
}

export function DepthMapPanel({ front, onChangeFront }: DepthMapPanelProps) {
  const dm = front.depthMap;
  const update = (patch: Partial<DepthMapConfig>) =>
    onChangeFront({ depthMap: { ...dm, ...patch } });

  return (
    <div className="flex flex-col gap-3">
      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Mapas</span>

      <ImageDropzone
        label="Imagem da carta (arte)"
        fileName={dm.artName}
        previewSrc={dm.artImage?.src || null}
        hasAsset={!!dm.artImage}
        onUpload={({ image, fileName, objectUrl }) =>
          update({ artImage: image, artName: fileName, artUrl: objectUrl })
        }
        onRemove={() => update({ artImage: null, artName: '', artUrl: undefined })}
      />
      <ImageDropzone
        label="Mapa de profundidade (P&B)"
        hint="Branco = perto, preto = longe"
        fileName={dm.depthName}
        previewSrc={dm.depthImage?.src || null}
        hasAsset={!!dm.depthImage}
        onUpload={({ image, fileName, objectUrl }) =>
          update({ depthImage: image, depthName: fileName, depthUrl: objectUrl })
        }
        onRemove={() => update({ depthImage: null, depthName: '', depthUrl: undefined })}
      />
      <ImageDropzone
        label="Mapa de normais (RGB, tangent-space)"
        hint="Opcional: sem ele, as normais vêm do gradiente do mapa de profundidade"
        fileName={dm.normalName}
        previewSrc={dm.normalImage?.src || null}
        hasAsset={!!dm.normalImage}
        onUpload={({ image, fileName, objectUrl }) =>
          update({ normalImage: image, normalName: fileName, normalUrl: objectUrl })
        }
        onRemove={() => update({ normalImage: null, normalName: '', normalUrl: undefined })}
      />

      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
        Profundidade e luz (POM)
      </span>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
        <SliderRow
          label="Profundidade"
          min={0}
          max={2}
          step={0.05}
          value={dm.depthStrength}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(depthStrength) => update({ depthStrength })}
        />
        <SliderRow
          label="Plano de foco"
          min={0}
          max={1}
          step={0.01}
          value={dm.focusPlane}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(focusPlane) => update({ focusPlane })}
        />
        <SliderRow
          label="Suavização do mapa"
          min={0}
          max={4}
          step={0.25}
          value={dm.depthSmoothing}
          formatValue={(v) => `${v.toFixed(1)}px`}
          onChange={(depthSmoothing) => update({ depthSmoothing })}
        />
        <SliderRow
          label="Força das normais"
          min={0}
          max={250}
          step={5}
          value={Math.round(dm.normalStrength * 100)}
          formatValue={(v) => `${Math.round(v)}%`}
          onChange={(v) => update({ normalStrength: v / 100 })}
          disabled={!dm.normalImage}
        />
        <SliderRow
          label="Reluzir com a luz"
          min={0}
          max={1}
          step={0.01}
          value={dm.relightStrength}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(relightStrength) => update({ relightStrength })}
        />
        <SliderRow
          label="Atmosfera / névoa"
          min={0}
          max={1}
          step={0.01}
          value={dm.depthAtmosphere}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(depthAtmosphere) => update({ depthAtmosphere })}
        />
      </div>

      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
        Enquadramento
      </span>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
        <SliderRow
          label="Escala da arte"
          min={50}
          max={200}
          step={1}
          value={Math.round(dm.scale * 100)}
          formatValue={(v) => `${Math.round(v)}%`}
          onChange={(v) => update({ scale: v / 100 })}
        />
        <SliderRow
          label="Posição X"
          min={-50}
          max={50}
          step={1}
          value={dm.offsetX}
          formatValue={(v) => `${Math.round(v)}%`}
          onChange={(offsetX) => update({ offsetX })}
        />
        <SliderRow
          label="Posição Y"
          min={-50}
          max={50}
          step={1}
          value={dm.offsetY}
          formatValue={(v) => `${Math.round(v)}%`}
          onChange={(offsetY) => update({ offsetY })}
        />
      </div>

      <div className="flex flex-col rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1">
        <span className="pt-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Opções e pré-visualização
        </span>
        <SwitchRow
          label="Inverter profundidade"
          hint="Use se o mapa vier com branco = longe"
          checked={dm.invertDepth}
          onChange={(invertDepth) => update({ invertDepth })}
        />
        <SwitchRow
          label="Balanço suave em repouso"
          checked={dm.idleSway}
          onChange={(idleSway) => update({ idleSway })}
        />
        <SwitchRow
          label="Pré-visualizar só o mapa"
          hint="Mostra a profundidade colorida, sem a arte"
          checked={dm.previewDepthOnly}
          onChange={(previewDepthOnly) => update({ previewDepthOnly })}
        />
        <SwitchRow
          label="Pré-visualizar só as normais"
          hint="Mostra o mapa de normais RGB do jeito que foi enviado"
          checked={dm.previewNormalOnly}
          onChange={(previewNormalOnly) => update({ previewNormalOnly })}
        />
      </div>
    </div>
  );
}
