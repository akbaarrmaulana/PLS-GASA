import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  RefreshCw,
  Search,
  Table2,
  Upload,
} from 'lucide-react';
import type { ColumnStats } from '../engine/types';

export type DatasetSourceId = 'sim' | 'ecsi' | 'custom';

export interface SimUiParams {
  kSegments: 2 | 3;
  nTotal: number;
  structNoise: number;
  seed: number;
}

interface DataInputSectionProps {
  datasetSource: DatasetSourceId;
  onSelectSource: (src: DatasetSourceId) => void;
  simParams: SimUiParams;
  onChangeSimParams: (next: SimUiParams) => void;
  onRegenerateSim: () => void;
  onUploadCsvFile: (file: File) => void;
  customFileName: string | null;
  allColumns: string[];
  numericColumns: string[];
  categoricalColumns: string[];
  idColumn: string | undefined;
  onChangeIdColumn: (col: string | undefined) => void;
  missingStrategy: 'drop' | 'mean';
  onChangeMissingStrategy: (s: 'drop' | 'mean') => void;
  rows: Record<string, number | string>[];
  stats: ColumnStats[];
  droppedCount: number;
  imputedCount: number;
  zeroVarianceCols: string[];
  hasGroundTruth: boolean;
}

export function DataInputSection({
  datasetSource,
  onSelectSource,
  simParams,
  onChangeSimParams,
  onRegenerateSim,
  onUploadCsvFile,
  customFileName,
  allColumns,
  numericColumns,
  categoricalColumns,
  idColumn,
  onChangeIdColumn,
  missingStrategy,
  onChangeMissingStrategy,
  rows,
  stats,
  droppedCount,
  imputedCount,
  zeroVarianceCols,
  hasGroundTruth,
}: DataInputSectionProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'stats'>('preview');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 10;

  const totalMissing = useMemo(
    () => stats.reduce((acc, s) => acc + s.missing, 0),
    [stats],
  );

  const filteredRows = useMemo(() => {
    if (!searchQuery.trim()) return rows;
    const q = searchQuery.toLowerCase();
    return rows.filter((row) =>
      Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(q)),
    );
  }, [rows, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visibleRows = filteredRows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const visibleCols = allColumns.slice(0, 12);

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header Bagian 1 */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-orange-700">
            Bagian 1 — Input Data & Prapemrosesan
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">
            Sumber Data Penelitian & Statistik Deskriptif
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="px-2.5 py-1 rounded-lg bg-orange-50 text-orange-900 tabular-nums">
            N = {rows.length} observasi
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 tabular-nums">
            {numericColumns.length} indikator numerik
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800">
            Ground Truth: {hasGroundTruth ? 'Tersedia' : 'Tidak'}
          </span>
        </div>
      </div>

      {/* Pilihan 3 Sumber Data */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/50 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            {
              id: 'sim' as DatasetSourceId,
              title: 'Simulasi Multi-Segmen',
              desc: `Sintetis K=${simParams.kSegments}, N=${simParams.nTotal}`,
              icon: Database,
            },
            {
              id: 'ecsi' as DatasetSourceId,
              title: 'ECSI (mobi) — Riil',
              desc: 'N = 250 • 7 konstruk • 24 ind.',
              icon: Table2,
            },
            {
              id: 'custom' as DatasetSourceId,
              title: 'Upload CSV Kustom',
              desc: customFileName ?? 'Unggah .csv & susun diagram manual',
              icon: Upload,
            },
          ].map((item) => {
            const active = datasetSource === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSource(item.id);
                  setPage(0);
                }}
                className={`text-left px-3.5 py-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 ${
                  active
                    ? 'bg-orange-700 border-orange-800 text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-orange-700'
                }`}
              >
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-amber-300' : 'text-orange-700'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{item.title}</div>
                  <div className={`text-xs truncate mt-0.5 ${active ? 'text-orange-100' : 'text-slate-600'}`}>
                    {item.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Kontrol Dinamis Sesuai Sumber Data */}
        {datasetSource === 'sim' && (
          <div className="flex flex-wrap items-end gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Segmen Asli (K)</label>
              <select
                value={simParams.kSegments}
                onChange={(e) =>
                  onChangeSimParams({ ...simParams, kSegments: Number(e.target.value) as 2 | 3 })
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
              >
                <option value={2}>K = 2 Segmen</option>
                <option value={3}>K = 3 Segmen</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ukuran Sampel (N)</label>
              <select
                value={simParams.nTotal}
                onChange={(e) =>
                  onChangeSimParams({ ...simParams, nTotal: Number(e.target.value) })
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
              >
                {[120, 200, 300, 400].map((n) => (
                  <option key={n} value={n}>
                    N = {n}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Noise Struktural (σ)
              </label>
              <select
                value={simParams.structNoise}
                onChange={(e) =>
                  onChangeSimParams({ ...simParams, structNoise: Number(e.target.value) })
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
              >
                <option value={0.15}>0.15 (Rendah)</option>
                <option value={0.25}>0.25 (Sedang)</option>
                <option value={0.4}>0.40 (Tinggi)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Random Seed</label>
              <input
                type="number"
                value={simParams.seed}
                onChange={(e) =>
                  onChangeSimParams({ ...simParams, seed: Number(e.target.value) || 42 })
                }
                className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={onRegenerateSim}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Generate Ulang
            </button>
          </div>
        )}

        {datasetSource === 'custom' && (
          <div className="flex flex-wrap items-end gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unggah Berkas CSV (Header di Baris Pertama)
              </label>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadCsvFile(file);
                    setPage(0);
                  }
                  e.target.value = '';
                }}
                className="block text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-orange-700 file:text-white hover:file:bg-orange-800 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kolom ID / Wilayah (Opsional)
              </label>
              <select
                value={idColumn ?? ''}
                onChange={(e) => onChangeIdColumn(e.target.value || undefined)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
              >
                <option value="">(Tanpa Kolom ID)</option>
                {[...categoricalColumns, ...allColumns.filter((c) => !categoricalColumns.includes(c))].map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Penanganan Missing Value
              </label>
              <select
                value={missingStrategy}
                onChange={(e) => onChangeMissingStrategy(e.target.value as 'drop' | 'mean')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
              >
                <option value="mean">Imputasi Mean Kolom</option>
                <option value="drop">Hapus Baris Kosong</option>
              </select>
            </div>
          </div>
        )}

        {/* Info Status Prapemrosesan */}
        {(totalMissing > 0 || droppedCount > 0 || imputedCount > 0 || zeroVarianceCols.length > 0) && (
          <div className="text-xs text-slate-700 flex flex-wrap items-center gap-3 pt-1">
            {droppedCount > 0 && <span>Baris dihapus karena missing: {droppedCount}</span>}
            {imputedCount > 0 && <span>Sel diimputasi mean: {imputedCount}</span>}
            {zeroVarianceCols.length > 0 && (
              <span className="text-red-700 font-semibold">
                Peringatan variansi nol pada kolom: {zeroVarianceCols.join(', ')}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Sub-tab Pratinjau Data vs Statistik Deskriptif */}
      <div className="px-5 sm:px-6 pt-3 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                viewMode === 'preview'
                  ? 'bg-white text-orange-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pratinjau Data ({filteredRows.length} baris)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('stats')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                viewMode === 'stats'
                  ? 'bg-white text-orange-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Statistik Deskriptif ({stats.length} kolom)
            </button>
          </div>

          {viewMode === 'preview' && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="Cari baris / wilayah..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 w-52"
              />
            </div>
          )}
        </div>

        {rows.length === 0 && datasetSource === 'custom' ? (
          <div className="rounded-xl border border-dashed border-orange-300 bg-orange-50/60 px-4 py-8 text-center text-xs text-slate-700">
            Belum ada berkas CSV diunggah. Pilih berkas <code>.csv</code> di atas untuk memuat data
            dan menyusun <em>Path Diagram</em> secara manual.
          </div>
        ) : viewMode === 'preview' ? (
          <>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th className="py-2 px-2.5 font-semibold">#</th>
                    {visibleCols.map((col) => (
                      <th key={col} className="py-2 px-2.5 font-semibold whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                    {allColumns.length > 12 && (
                      <th className="py-2 px-2.5 font-semibold text-slate-500">
                        +{allColumns.length - 12} kolom lain
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.map((row, idx) => (
                    <tr key={safePage * pageSize + idx} className="hover:bg-orange-50/40">
                      <td className="py-1.5 px-2.5 text-slate-500 tabular-nums">
                        {safePage * pageSize + idx + 1}
                      </td>
                      {visibleCols.map((col) => {
                        const val = row[col];
                        const isNum = typeof val === 'number';
                        return (
                          <td
                            key={col}
                            className={`py-1.5 px-2.5 whitespace-nowrap text-slate-800 ${
                              isNum ? 'tabular-nums' : 'font-medium'
                            }`}
                          >
                            {isNum ? Number(val).toFixed(2) : String(val ?? '')}
                          </td>
                        );
                      })}
                      {allColumns.length > 12 && <td className="py-1.5 px-2.5 text-slate-400">…</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600">
              <span>
                Halaman {safePage + 1} dari {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="px-2.5 py-1 rounded-md border border-slate-300 disabled:opacity-40 cursor-pointer"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-2.5 py-1 rounded-md border border-slate-300 disabled:opacity-40 cursor-pointer"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-80">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="py-2 px-3 font-semibold">Variabel</th>
                  <th className="py-2 px-3 font-semibold text-right">N</th>
                  <th className="py-2 px-3 font-semibold text-right">Missing</th>
                  <th className="py-2 px-3 font-semibold text-right">Mean</th>
                  <th className="py-2 px-3 font-semibold text-right">SD</th>
                  <th className="py-2 px-3 font-semibold text-right">Min</th>
                  <th className="py-2 px-3 font-semibold text-right">Max</th>
                  <th className="py-2 px-3 font-semibold text-right">Skewness</th>
                  <th className="py-2 px-3 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.map((st) => (
                  <tr key={st.column}>
                    <td className="py-1.5 px-3 font-semibold text-slate-900">{st.column}</td>
                    <td className="py-1.5 px-3 text-right tabular-nums">{st.count}</td>
                    <td className="py-1.5 px-3 text-right tabular-nums">{st.missing}</td>
                    <td className="py-1.5 px-3 text-right tabular-nums">
                      {st.isNumeric ? st.mean.toFixed(3) : '—'}
                    </td>
                    <td className="py-1.5 px-3 text-right tabular-nums">
                      {st.isNumeric ? st.sd.toFixed(3) : '—'}
                    </td>
                    <td className="py-1.5 px-3 text-right tabular-nums">
                      {st.isNumeric ? st.min.toFixed(2) : '—'}
                    </td>
                    <td className="py-1.5 px-3 text-right tabular-nums">
                      {st.isNumeric ? st.max.toFixed(2) : '—'}
                    </td>
                    <td className="py-1.5 px-3 text-right tabular-nums">
                      {st.isNumeric ? st.skewness.toFixed(3) : '—'}
                    </td>
                    <td className="py-1.5 px-3 text-center">
                      {!st.isNumeric ? (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                          ID / Teks
                        </span>
                      ) : st.zeroVariance ? (
                        <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 font-semibold">
                          Var = 0
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Siap
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
