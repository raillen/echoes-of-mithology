import React, { useId, useRef, useState } from 'react';
import { clamp } from '../core/layers';
import { Trash2, Upload } from 'lucide-react';
import { loadImageFromFile, type LoadedFileImage } from '../utils/imageLoader';

export interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  disabled = false,
  formatValue,
  onChange,
}: SliderRowProps) {
  const id = useId();
  const safeVal = Number.isFinite(value) ? value : min;
  const pct = max > min ? ((safeVal - min) / (max - min)) * 100 : 0;
  const formatted = formatValue ? formatValue(safeVal) : String(safeVal);
  const [draft, setDraft] = useState<string | null>(null);
  const cancelRef = useRef(false);

  const commitDraft = (raw: string) => {
    setDraft(null);
    if (cancelRef.current) {
      cancelRef.current = false;
      return;
    }
    const match = raw.replace(',', '.').match(/-?\d+(?:\.\d+)?/);
    if (!match) return;
    let parsed = Number.parseFloat(match[0]);
    if (!Number.isFinite(parsed)) return;
    // Typed values echo what's displayed: on 0..2 sliders displaying "110%", typing 180 means 180%;
    // same for negative % ranges (gravity -1..1 showing "-50%").
    if (
      Math.abs(parsed) > Math.max(Math.abs(min), max) &&
      formatted.includes('%') &&
      max <= 10 &&
      min >= -10
    )
      parsed /= 100;
    const snapped = min + Math.round((clamp(parsed, min, max) - min) / step) * step;
    onChange(Number(snapped.toFixed(6)));
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="font-medium text-slate-700 select-none">
          {label}
        </label>
        <input
          id={`${id}-value`}
          type="text"
          inputMode="decimal"
          disabled={disabled}
          aria-label={`Valor de ${label}`}
          value={draft ?? formatted}
          onFocus={(e) => {
            setDraft(formatted);
            e.target.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commitDraft(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitDraft(e.currentTarget.value);
              e.currentTarget.blur();
            }
            if (e.key === 'Escape') {
              cancelRef.current = true;
              e.currentTarget.blur();
            }
          }}
          className="w-[4.25rem] shrink-0 rounded border border-transparent bg-slate-100 px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-slate-700 tabular-nums focus:border-blue-600 focus:bg-white focus:outline-none disabled:opacity-50"
        />
      </div>
      <input
        id={id}
        type="range"
        className="studio-range"
        min={min}
        max={max}
        step={step}
        value={safeVal}
        disabled={disabled}
        aria-valuetext={formatted}
        style={{ '--slider-progress': `${Math.max(0, Math.min(100, pct))}%` } as React.CSSProperties}
        onChange={(e) => {
          const parsed = Number.parseFloat(e.target.value);
          if (!Number.isNaN(parsed)) onChange(parsed);
        }}
      />
    </div>
  );
}

export interface SwitchRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function SwitchRow({ label, hint, checked, onChange }: SwitchRowProps) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-xs font-semibold text-slate-800 cursor-pointer">
          {label}
        </label>
        {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        className="studio-switch"
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

export interface ImageDropzoneProps {
  label: string;
  hint?: string;
  fileName?: string;
  previewSrc?: string | null;
  accept?: string;
  hasAsset: boolean;
  onUpload: (loaded: LoadedFileImage) => void;
  onRemove?: () => void;
  removeLabel?: string;
}

export function ImageDropzone({
  label,
  hint = 'PNG, JPG ou WebP',
  fileName,
  previewSrc,
  accept = 'image/*',
  hasAsset,
  onUpload,
  onRemove,
  removeLabel = 'Remover',
}: ImageDropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null | undefined) => {
    const file = files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const res = await loadImageFromFile(file);
      onUpload(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar imagem.');
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">{label}</span>
        {hasAsset && onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex min-h-[28px] items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {removeLabel}
          </button>
        )}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer?.files);
        }}
        className={`relative flex items-center gap-3 rounded-lg border border-dashed p-2.5 transition-colors ${
          dragging
            ? 'border-blue-600 bg-blue-50'
            : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-100/70'
        }`}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={accept}
          className="visually-hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {previewSrc ? (
          <img
            src={previewSrc}
            alt=""
            className="h-10 w-10 shrink-0 rounded border border-slate-200 bg-white object-cover"
          />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-400">
            <Upload className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
        <label htmlFor={inputId} className="min-w-0 flex-1 cursor-pointer">
          <span className="block truncate text-xs font-semibold text-slate-800">
            {hasAsset ? 'Trocar imagem' : 'Enviar imagem'}
          </span>
          <span className="block truncate text-[11px] text-slate-500">
            {fileName || hint}
          </span>
        </label>
      </div>
      {errorMsg && <p className="text-[11px] font-medium text-red-700">{errorMsg}</p>}
    </div>
  );
}
