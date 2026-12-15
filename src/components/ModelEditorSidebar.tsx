import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import type {
  MeasurementMode,
  ModelValidationResult,
  PlsModelSpec,
} from '../engine/types';
import type { IndicatorSide } from './PathDiagramCanvas';

interface ModelEditorSidebarProps {
  spec: PlsModelSpec;
  validation: ModelValidationResult;
  numericColumns: string[];
  selectedConstruct: string | null;
  onSelectConstruct: (name: string) => void;
  indicatorSides: Record<string, IndicatorSide>;
  onUpdateIndicatorSide: (constructName: string, side: IndicatorSide) => void;
  onRenameConstruct: (oldName: string, newName: string) => void;
  onChangeMode: (constructName: string, mode: MeasurementMode) => void;
  onToggleIndicator: (constructName: string, indicator: string) => void;
  onAddConstruct?: () => void;
  onRemoveConstruct: (constructName: string) => void;
  onAddPath: (from: string, to: string) => void;
  onRemovePath: (from: string, to: string) => void;
}

export function ModelEditorSidebar({
  spec,
  validation,
  numericColumns,
  selectedConstruct,
  onSelectConstruct,
  indicatorSides,
  onUpdateIndicatorSide,
  onRenameConstruct,
  onChangeMode,
  onToggleIndicator,
  onAddConstruct,
  onRemoveConstruct,
  onAddPath,
  onRemovePath,
}: ModelEditorSidebarProps) {
  const activeC =
    spec.constructs.find((c) => c.name === selectedConstruct) ?? spec.constructs[0] ?? null;

  const [draftName, setDraftName] = useState(activeC?.name ?? '');
  const [pathFrom, setPathFrom] = useState(spec.constructs[0]?.name ?? '');
  const [pathTo, setPathTo] = useState(spec.constructs[1]?.name ?? spec.constructs[0]?.name ?? '');

  useEffect(() => {
    setDraftName(activeC?.name ?? '');
  }, [activeC?.name]);

  useEffect(() => {
    const names = spec.constructs.map((c) => c.name);
    if (names.length === 0) {
      setPathFrom('');
      setPathTo('');
      return;
    }
    if (!names.includes(pathFrom)) {
      setPathFrom(names[0]);
    }
    if (!names.includes(pathTo)) {
      setPathTo(names[1] ?? names[0]);
    }
  }, [spec.constructs, pathFrom, pathTo]);

  // Hitung indikator yang sudah dipakai oleh konstruk lain (tidak boleh duplikat)
  const usedByOther = new Map<string, string>();
  for (const c of spec.constructs) {
    if (c.name === activeC?.name) continue;
    for (const ind of c.indicators) {
      usedByOther.set(ind, c.name);
    }
  }

  return (
    <aside className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col divide-y divide-slate-200">
      {/* Status Validasi Model & DAG */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-orange-700">
            Inspektor Model
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              validation.valid
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-red-100 text-red-900'
            }`}
          >
            {validation.valid ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Valid • {validation.modelType}
              </>
            ) : (
              <>
                <AlertCircle className="w-3.5 h-3.5" />
                Perlu Perbaikan
              </>
            )}
          </span>
        </div>

        {validation.errors.length > 0 && (
          <ul className="mt-2.5 space-y-1 text-xs text-red-800 bg-red-50 rounded-lg p-2.5">
            {validation.errors.map((err, i) => (
              <li key={i}>• {err}</li>
            ))}
          </ul>
        )}
        {validation.warnings.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-amber-900 bg-amber-50 rounded-lg p-2.5">
            {validation.warnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        )}
      </div>

      {/* Panduan Bila Belum Ada Konstruk */}
      {!activeC && (
        <div className="p-4 space-y-3">
          <p className="text-xs text-slate-600 leading-relaxed">
            Belum ada konstruk variabel laten. Mulai tambahkan konstruk satu per satu lalu centang
            indikator numerik penyusunnya.
          </p>
          {onAddConstruct && (
            <button
              type="button"
              onClick={onAddConstruct}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-orange-700 hover:bg-orange-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Konstruk Pertama
            </button>
          )}
        </div>
      )}

      {/* Editor Konstruk Terpilih */}
      {activeC && (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700">Pilih Konstruk Diedit</label>
            <select
              value={activeC.name}
              onChange={(e) => onSelectConstruct(e.target.value)}
              className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white"
            >
              {spec.constructs.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} ({c.indicators.length})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Konstruk</label>
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={() => {
                  const trimmed = draftName.trim();
                  if (trimmed && trimmed !== activeC.name) {
                    onRenameConstruct(activeC.name, trimmed);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const trimmed = draftName.trim();
                    if (trimmed && trimmed !== activeC.name) {
                      onRenameConstruct(activeC.name, trimmed);
                    }
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900"
              />
            </div>
            {spec.constructs.length > 0 && (
              <button
                type="button"
                onClick={() => onRemoveConstruct(activeC.name)}
                title="Hapus Konstruk"
                className="p-2 rounded-lg border border-slate-300 text-slate-600 hover:text-red-700 hover:border-red-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Toggle Mode A vs Mode B */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Mode Pengukuran (Outer Model)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeMode(activeC.name, 'A')}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  activeC.mode === 'A'
                    ? 'bg-orange-700 border-orange-800 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-orange-700'
                }`}
              >
                Mode A (Reflektif)
              </button>
              <button
                type="button"
                onClick={() => onChangeMode(activeC.name, 'B')}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  activeC.mode === 'B'
                    ? 'bg-orange-700 border-orange-800 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-orange-700'
                }`}
              >
                Mode B (Formatif)
              </button>
            </div>
          </div>

          {/* Sisi Penempatan Indikator di Kanvas */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Posisi Kotak Indikator di Diagram
            </label>
            <div className="grid grid-cols-4 gap-1 text-xs">
              {(
                [
                  ['left', 'Kiri'],
                  ['top', 'Atas'],
                  ['bottom', 'Bawah'],
                  ['right', 'Kanan'],
                ] as [IndicatorSide, string][]
              ).map(([side, label]) => {
                const curSide = indicatorSides[activeC.name] ?? 'left';
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => onUpdateIndicatorSide(activeC.name, side)}
                    className={`py-1 rounded-md border font-semibold cursor-pointer ${
                      curSide === side
                        ? 'bg-amber-300 border-amber-500 text-slate-900'
                        : 'bg-white border-slate-300 text-slate-600 hover:border-orange-700'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pemetaan Indikator (Checkbox List) */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Indikator Terhubung ({activeC.indicators.length})
            </label>
            <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {numericColumns.map((ind) => {
                const checked = activeC.indicators.includes(ind);
                const ownerOther = usedByOther.get(ind);
                return (
                  <label
                    key={ind}
                    className={`flex items-center justify-between px-2.5 py-1.5 text-xs ${
                      ownerOther ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={Boolean(ownerOther)}
                        onChange={() => onToggleIndicator(activeC.name, ind)}
                        className="accent-orange-700"
                      />
                      {ind}
                    </span>
                    {ownerOther && <span className="text-slate-500">{ownerOther}</span>}
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Editor Daftar Jalur Struktural */}
      <div className="p-4 space-y-2.5">
        <div className="text-xs font-bold text-slate-700">
          Jalur Struktural / Inner Model ({spec.paths.length})
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={pathFrom}
            onChange={(e) => setPathFrom(e.target.value)}
            className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white"
          >
            {spec.constructs.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500 font-bold">→</span>
          <select
            value={pathTo}
            onChange={(e) => setPathTo(e.target.value)}
            className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white"
          >
            {spec.constructs.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onAddPath(pathFrom, pathTo)}
            title="Tambah Jalur"
            className="p-1.5 rounded-lg bg-orange-700 hover:bg-orange-800 text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-32 overflow-y-auto space-y-1">
          {spec.paths.map((p) => (
            <div
              key={`${p.from}->${p.to}`}
              className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-slate-50 text-xs text-slate-800"
            >
              <span className="font-medium truncate">
                {p.from} → {p.to}
              </span>
              <button
                type="button"
                onClick={() => onRemovePath(p.from, p.to)}
                className="text-slate-400 hover:text-red-700 cursor-pointer ml-2"
                title="Hapus jalur"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
