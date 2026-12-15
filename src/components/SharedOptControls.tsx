import type { InitPartitionMode, ObjectiveMode, SharedOptConfig } from '../engine/types';

interface SharedOptControlsProps {
  config: SharedOptConfig;
  nRows: number;
  disabled: boolean;
  onChange: (next: SharedOptConfig) => void;
}

/**
 * Pengaturan umum yang sinkron antara Tab 2 (PLS-GAS) dan Tab 3 (PLS-SA)
 * agar kedua metode dapat dibandingkan secara adil pada kondisi awal dan budget setara.
 */
export function SharedOptControls({
  config,
  nRows,
  disabled,
  onChange,
}: SharedOptControlsProps) {
  const maxNMin = Math.max(4, Math.floor(nRows / Math.max(2, config.kSegments)) - 1);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah Segmen (K)</label>
        <select
          disabled={disabled}
          value={config.kSegments}
          onChange={(e) => onChange({ ...config, kSegments: Number(e.target.value) })}
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 disabled:opacity-50"
        >
          {[2, 3, 4].map((k) => (
            <option key={k} value={k}>
              K = {k} Segmen
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Min. Ukuran (n_min)
        </label>
        <input
          type="number"
          disabled={disabled}
          min={4}
          max={maxNMin}
          value={config.nMin}
          onChange={(e) =>
            onChange({
              ...config,
              nMin: Math.max(4, Math.min(maxNMin, Number(e.target.value) || 6)),
            })
          }
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 tabular-nums disabled:opacity-50"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Fungsi Objektif</label>
        <select
          disabled={disabled}
          value={config.objMode}
          onChange={(e) => onChange({ ...config, objMode: e.target.value as ObjectiveMode })}
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 disabled:opacity-50"
        >
          <option value="total_rss">Total RSS (Outer+Inner)</option>
          <option value="inner_rss">Inner RSS saja</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Solution</label>
        <select
          disabled={disabled}
          value={config.initMode}
          onChange={(e) => onChange({ ...config, initMode: e.target.value as InitPartitionMode })}
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 disabled:opacity-50"
        >
          <option value="kmeans">Warm-Start K-Means</option>
          <option value="ward">Warm-Start Ward</option>
          <option value="random">Acak Seimbang</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Budget Evaluasi (Tahap 1)
        </label>
        <select
          disabled={disabled}
          value={config.maxEvals}
          onChange={(e) => onChange({ ...config, maxEvals: Number(e.target.value) })}
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 tabular-nums disabled:opacity-50"
        >
          {[200, 350, 500, 800, 1000].map((v) => (
            <option key={v} value={v}>
              {v} evaluasi
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Random Seed</label>
        <input
          type="number"
          disabled={disabled}
          value={config.seed}
          onChange={(e) => onChange({ ...config, seed: Number(e.target.value) || 42 })}
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 tabular-nums disabled:opacity-50"
        />
      </div>
    </div>
  );
}
