import { useEffect, useRef, useState } from 'react';
import { Download, FolderOpen, Save, Sparkles, Trash2, Upload, X } from 'lucide-react';
import type { SavedPresetRecord, SerializedPresetData } from '../types/card';
import { BUILT_IN_TEMPLATES, type BuiltInTemplate } from '../storage/presets';
import { slugifyCardTitle } from '../utils/imageLoader';

interface PresetsDialogProps {
  open: boolean;
  currentTitle: string;
  savedPresets: SavedPresetRecord[];
  onClose: () => void;
  onApplyTemplate: (tpl: BuiltInTemplate) => Promise<void>;
  onSavePreset: (name: string, overwriteId?: string) => Promise<boolean>;
  onLoadSaved: (record: SavedPresetRecord) => Promise<void>;
  onDeleteSaved: (id: string) => Promise<void>;
  onExportJson: () => string;
  onImportJson: (raw: SerializedPresetData) => Promise<void>;
}

export function PresetsDialog({
  open,
  currentTitle,
  savedPresets,
  onClose,
  onApplyTemplate,
  onSavePreset,
  onLoadSaved,
  onDeleteSaved,
  onExportJson,
  onImportJson,
}: PresetsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [presetName, setPresetName] = useState(currentTitle || 'Minha Carta');
  const [status, setStatus] = useState<string>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      setPresetName(currentTitle || 'Minha Carta');
      setStatus('');
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open, currentTitle]);

  const handleSaveNew = async () => {
    setBusy(true);
    const ok = await onSavePreset(presetName.trim() || currentTitle || 'Carta sem título');
    setBusy(false);
    setStatus(ok ? 'Carta salva na biblioteca local do navegador.' : 'Erro ao salvar no armazenamento.');
  };

  const handleExportFile = () => {
    try {
      const json = onExportJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slugifyCardTitle(currentTitle)}.card.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus('Arquivo .card.json exportado.');
    } catch {
      setStatus('Não foi possível exportar o arquivo JSON.');
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SerializedPresetData;
      if (!parsed || !parsed.front || !parsed.back) throw new Error('Formato inválido.');
      await onImportJson(parsed);
      setStatus(`Projeto "${file.name}" importado.`);
    } catch {
      setStatus('Arquivo JSON inválido ou incompatível.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="presets-dialog-title"
      onCancel={onClose}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="studio-dialog"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <h1 id="presets-dialog-title" className="text-base font-bold text-slate-900">
          Templates &amp; Biblioteca de Cartas
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar janela"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[76dvh] overflow-y-auto p-5 flex flex-col gap-5">
        {/* Built-in Templates */}
        <section aria-label="Modelos iniciais">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Modelos de Carta Prontos
          </h2>
          <div className="flex flex-col gap-2">
            {BUILT_IN_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-slate-900">{tpl.name}</span>
                    <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                      {tpl.badge}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{tpl.description}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await onApplyTemplate(tpl);
                    setBusy(false);
                    onClose();
                  }}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Carregar
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Save current */}
        <section aria-label="Salvar carta atual">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Salvar Carta Atual
          </h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Nome do preset…"
              aria-label="Nome do preset para salvar"
              autoFocus
              className="min-h-[38px] flex-1 rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveNew()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Salvar
            </button>
          </div>
        </section>

        {/* Saved User Presets */}
        <section aria-label="Biblioteca salva">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Cartas Salvas ({savedPresets.length})
          </h2>
          {savedPresets.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-500">
              Nenhuma carta salva ainda. Salve a atual para reutilizá-la depois.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {savedPresets.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-800">{item.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Atualizado em{' '}
                      {new Date(item.updatedAt || item.createdAt).toLocaleString('pt-BR')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await onLoadSaved(item);
                        setBusy(false);
                        onClose();
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      Abrir
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await onSavePreset(item.name, item.id);
                        setBusy(false);
                        setStatus(`Preset "${item.name}" atualizado.`);
                      }}
                      className="inline-flex min-h-[32px] items-center rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Atualizar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Excluir preset ${item.name}`}
                      onClick={() => void onDeleteSaved(item.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* JSON Export / Import */}
        <section className="border-t border-slate-200 pt-4">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Arquivo de Projeto (.card.json)
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportFile}
              className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exportar Projeto (.json)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="visually-hidden"
              onChange={(e) => {
                void handleImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Importar Projeto (.json)
            </button>
          </div>
        </section>

        {status && (
          <p role="status" className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-900">
            {status}
          </p>
        )}
      </div>
    </dialog>
  );
}
