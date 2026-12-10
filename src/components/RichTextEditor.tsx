import { useEffect, useId, useRef, useState } from 'react';
import Quill from 'quill';
import { RotateCcw, Smile } from 'lucide-react';
import { EMOJI_GROUPS, RICH_FONTS, type CardFrontState, type RichFontKey } from '../types/card';
import { SliderRow } from './Controls';

let quillConfigured = false;
function ensureQuillFormats() {
  if (quillConfigured) return;
  quillConfigured = true;
  try {
    const SizeStyle = Quill.import('attributors/style/size') as { whitelist?: string[] };
    SizeStyle.whitelist = ['14px', '18px', '22px', '26px', '32px', '38px'];
    Quill.register('attributors/style/size', SizeStyle as never, true);

    const FontClass = Quill.import('attributors/class/font') as { whitelist?: string[] };
    FontClass.whitelist = ['spectral', 'cinzel', 'playfair', 'archivo', 'caveat', 'georgia'];
    Quill.register('attributors/class/font', FontClass as never, true);
  } catch {
    /* ignore duplicate registration in HMR */
  }
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function plainToHtml(text: string): string {
  const raw = String(text || '');
  if (!raw) return '<p><br></p>';
  return raw
    .split('\n')
    .map((line) => `<p>${line ? escapeHtml(line) : '<br>'}</p>`)
    .join('');
}

interface RichTextEditorProps {
  front: CardFrontState;
  onChange: (patch: Partial<CardFrontState>) => void;
}

export function RichTextEditor({ front, onChange }: RichTextEditorProps) {
  const editorMountRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const quillRef = useRef<Quill | null>(null);
  const syncingRef = useRef(false);

  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiSearch, setEmojiSearch] = useState('');
  const [emojiHint, setEmojiHint] = useState('Passe o mouse ou selecione um ícone');
  const emojiPopoverRef = useRef<HTMLDivElement | null>(null);
  const emojiBtnRef = useRef<HTMLButtonElement | null>(null);

  const fontSelectId = useId();
  const colorInputId = useId();

  useEffect(() => {
    const mount = editorMountRef.current;
    const toolbar = toolbarRef.current;
    if (!mount || !toolbar) return;

    ensureQuillFormats();
    const initialToolbarHtml = toolbar.innerHTML;
    mount.innerHTML = '';

    const q = new Quill(mount, {
      theme: 'snow',
      modules: { toolbar },
      placeholder: 'Escreva a habilidade ou descrição da carta…',
    });

    quillRef.current = q;

    const initialHtml =
      front.textHtml && front.textHtml.trim()
        ? front.textHtml
        : plainToHtml(front.text);
    q.clipboard.dangerouslyPasteHTML(initialHtml, 'silent');

    q.on('text-change', (_delta, _oldDelta, source) => {
      if (source !== 'user' || syncingRef.current) return;
      const plain = q.getText().replace(/\n+$/, '');
      const html = q.root.innerHTML;
      onChange({ text: plain, textHtml: html });
    });

    return () => {
      quillRef.current = null;
      mount.innerHTML = '';
      // Restore raw toolbar DOM so React StrictMode remounts do not duplicate listeners/pickers.
      toolbar.innerHTML = initialToolbarHtml;
      toolbar.classList.remove('ql-toolbar', 'ql-snow');
    };
    // Intentionally mounted once per session; external preset sync handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external preset load into Quill editor without triggering user change
  useEffect(() => {
    const q = quillRef.current;
    if (!q) return;
    const currentPlain = q.getText().replace(/\n+$/, '');
    const desiredHtml =
      front.textHtml && front.textHtml.trim()
        ? front.textHtml
        : plainToHtml(front.text);

    if (
      (front.textHtml && q.root.innerHTML !== front.textHtml) ||
      (!front.textHtml && (currentPlain !== front.text || q.root.innerHTML !== desiredHtml))
    ) {
      syncingRef.current = true;
      q.clipboard.dangerouslyPasteHTML(desiredHtml, 'silent');
      syncingRef.current = false;
    }
  }, [front.text, front.textHtml]);

  useEffect(() => {
    if (!emojiOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        emojiPopoverRef.current &&
        !emojiPopoverRef.current.contains(e.target as Node) &&
        emojiBtnRef.current &&
        !emojiBtnRef.current.contains(e.target as Node)
      ) {
        setEmojiOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEmojiOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [emojiOpen]);

  const insertEmoji = (emoji: string) => {
    const q = quillRef.current;
    if (!q) {
      onChange({ text: `${front.text}${emoji}`, textHtml: '' });
      setEmojiOpen(false);
      return;
    }
    const sel = q.getSelection(true);
    const idx = sel ? sel.index : Math.max(0, q.getLength() - 1);
    q.insertText(idx, emoji, 'user');
    try {
      q.setSelection(idx + emoji.length, 0);
    } catch {
      /* ignore */
    }
    setEmojiOpen(false);
  };

  const query = emojiSearch.trim().toLowerCase();

  return (
    <div className="flex flex-col gap-3">
      <div className="studio-quill relative">
        <div ref={toolbarRef} className="flex flex-wrap items-center gap-1">
          <span className="ql-formats">
            <button type="button" className="ql-bold" aria-label="Negrito" />
            <button type="button" className="ql-italic" aria-label="Itálico" />
            <button type="button" className="ql-underline" aria-label="Sublinhado" />
          </span>
          <span className="ql-formats">
            <select className="ql-font" aria-label="Fonte do trecho">
              <option value="spectral">Spectral</option>
              <option value="cinzel">Cinzel</option>
              <option value="playfair">Playfair</option>
              <option value="archivo">Archivo</option>
              <option value="caveat">Caveat</option>
              <option value="georgia">Georgia</option>
            </select>
            <select className="ql-size" aria-label="Tamanho do trecho" defaultValue="">
              <option value="">Padrão</option>
              <option value="18px">18px</option>
              <option value="22px">22px</option>
              <option value="26px">26px</option>
              <option value="32px">32px</option>
              <option value="38px">38px</option>
            </select>
            <select className="ql-color" aria-label="Cor do trecho" />
          </span>
          <span className="ql-formats ml-auto">
            <button
              ref={emojiBtnRef}
              type="button"
              aria-expanded={emojiOpen}
              aria-label="Inserir ícone ou emoji"
              onClick={() => setEmojiOpen((o) => !o)}
              className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Smile className="h-3.5 w-3.5" aria-hidden="true" />
              Símbolo
            </button>
          </span>
        </div>

        <div ref={editorMountRef} />

        {emojiOpen && (
          <div
            ref={emojiPopoverRef}
            role="dialog"
            aria-label="Seletor de símbolos da carta"
            className="absolute right-0 top-10 z-30 w-72 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl"
          >
            <input
              type="search"
              value={emojiSearch}
              onChange={(e) => setEmojiSearch(e.target.value)}
              placeholder="Buscar símbolo (ex: fogo, espada)…"
              aria-label="Filtrar símbolos"
              className="mb-2 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              autoFocus
            />
            <div className="max-h-52 overflow-y-auto pr-1">
              {EMOJI_GROUPS.map((group) => {
                const items = group.items.filter(
                  ([glyph, desc]) => !query || desc.includes(query) || glyph === query
                );
                if (!items.length) return null;
                return (
                  <div key={group.title} className="mb-2">
                    <div className="sticky top-0 bg-white py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {group.title}
                    </div>
                    <div className="grid grid-cols-8 gap-1">
                      {items.map(([glyph, desc]) => (
                        <button
                          key={glyph}
                          type="button"
                          title={desc}
                          aria-label={`Inserir ${desc}`}
                          onMouseEnter={() => setEmojiHint(`${glyph} ${desc}`)}
                          onFocus={() => setEmojiHint(`${glyph} ${desc}`)}
                          onClick={() => insertEmoji(glyph)}
                          className="flex h-7 w-7 items-center justify-center rounded hover:bg-blue-50 text-base cursor-pointer"
                        >
                          {glyph}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 border-t border-slate-100 pt-1 text-[11px] font-medium text-slate-500">
              {emojiHint}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-1">
          <label htmlFor={fontSelectId} className="text-xs font-semibold text-slate-700">
            Fonte padrão
          </label>
          <select
            id={fontSelectId}
            value={front.textFont}
            onChange={(e) => onChange({ textFont: e.target.value as RichFontKey })}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800"
          >
            {(Object.keys(RICH_FONTS) as RichFontKey[]).map((key) => (
              <option key={key} value={key}>
                {RICH_FONTS[key].label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={colorInputId} className="text-xs font-semibold text-slate-700">
            Cor base do texto
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2 min-h-[38px]">
            <input
              id={colorInputId}
              type="color"
              value={front.textColor}
              onChange={(e) => onChange({ textColor: e.target.value })}
              className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
            />
            <span className="font-mono text-xs text-slate-600">{front.textColor}</span>
          </div>
        </div>
      </div>

      <SliderRow
        label="Tamanho base do texto"
        min={16}
        max={46}
        step={1}
        value={front.textSize}
        formatValue={(v) => `${Math.round(v)}px`}
        onChange={(textSize) => onChange({ textSize })}
      />

      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700">Caixa de texto na placa</span>
          <button
            type="button"
            onClick={() => onChange({ textBoxX: 0, textBoxY: 0, textBoxW: 100, textBoxH: 100 })}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Centralizar
          </button>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          <SliderRow
            label="Posição X"
            min={-40}
            max={40}
            step={1}
            value={front.textBoxX}
            onChange={(textBoxX) => onChange({ textBoxX })}
          />
          <SliderRow
            label="Posição Y"
            min={-40}
            max={40}
            step={1}
            value={front.textBoxY}
            onChange={(textBoxY) => onChange({ textBoxY })}
          />
          <SliderRow
            label="Largura"
            min={40}
            max={100}
            step={1}
            value={front.textBoxW}
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(textBoxW) => onChange({ textBoxW })}
          />
          <SliderRow
            label="Altura"
            min={40}
            max={100}
            step={1}
            value={front.textBoxH}
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(textBoxH) => onChange({ textBoxH })}
          />
        </div>
      </div>
    </div>
  );
}
