import type React from 'react';
import { CheckCircle2, Flame, Play, Square } from 'lucide-react';
import type {
  PlsModelSpec,
  PlsResult,
  SaConfig,
  SaMoveScheme,
  SaRunResult,
  SharedOptConfig,
  WorkerProgressPayload,
} from '../engine/types';
import { SaConvergenceChart } from './ConvergenceChartSvg';
import type { ConstructPos, IndicatorSide } from './PathDiagramCanvas';
import { SaIllustrationPanel } from './SaIllustrationPanel';
import { SegmentDetailsPanel } from './SegmentDetailsPanel';
import { SharedOptControls } from './SharedOptControls';

export interface SaSpecificParams {
  t0: number;
  alpha: number;
  tMin: number;
  moveScheme: SaMoveScheme;
  stagnationLimit: number;
  useStage2: boolean;
}

interface TabSaSegmentationProps {
  spec: PlsModelSpec;
  baseResult: PlsResult | null;
  rows: Record<string, number | string>[];
  idColumn?: string;
  sharedConfig: SharedOptConfig;
  onChangeSharedConfig: (next: SharedOptConfig) => void;
  saParams: SaSpecificParams;
  onChangeSaParams: (next: SaSpecificParams) => void;
  result: SaRunResult | null;
  nBoot: number;
  onChangeNBoot: (n: number) => void;
  constructPositions: Record<string, ConstructPos>;
  onChangeConstructPositions: React.Dispatch<React.SetStateAction<Record<string, ConstructPos>>>;
  indicatorSides: Record<string, IndicatorSide>;
  onUpdateIndicatorSide: (constructName: string, side: IndicatorSide) => void;
  isRunning: boolean;
  isOtherRunning: boolean;
  liveProgress: WorkerProgressPayload | null;
  onRun: (cfg: SaConfig) => void;
  onCancel: () => void;
}

export function TabSaSegmentation({
  spec,
  baseResult,
  rows,
  idColumn,
  sharedConfig,
  onChangeSharedConfig,
  saParams,
  onChangeSaParams,
  result,
  nBoot,
  onChangeNBoot,
  constructPositions,
  onChangeConstructPositions,
  indicatorSides,
  onUpdateIndicatorSide,
  isRunning,
  isOtherRunning,
  liveProgress,
  onRun,
  onCancel,
}: TabSaSegmentationProps) {
  const fullConfig: SaConfig = { ...sharedConfig, ...saParams };
  const pctDone = liveProgress
    ? Math.min(100, Math.round((liveProgress.evals / Math.max(1, liveProgress.maxEvals)) * 100))
    : 0;

  if (!baseResult) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-sm">
        <p className="text-sm text-slate-700">
          Pastikan data dan model SEM-PLS pada <strong>Tab Data &amp; SEM</strong> sudah valid
          terlebih dahulu sebelum menjalankan <strong>PLS-SA</strong>.
        </p>
      </div>
    );
  }

  const aggregateTarget =
    sharedConfig.objMode === 'total_rss' ? baseResult.totalRss : baseResult.innerRss;
  const rssReductionPct = result
    ? ((baseResult.totalRss - result.bestEval.totalRss) / Math.max(1e-9, baseResult.totalRss)) * 100
    : 0;
  const r2Gain = result ? result.bestEval.r2Weighted - baseResult.meanR2 : 0;

  return (
    <div className="space-y-6">
      {/* Panel Konfigurasi SA */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-orange-700">
              Tab 3 — Simulated Annealing (PLS-SA)
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5 flex items-center gap-2">
              <Flame className="w-5 h-5 text-orange-700" />
              Konfigurasi &amp; Eksekusi Segmentasi Berbasis Trayektori
            </h2>
          </div>

          {isRunning ? (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Hentikan SA
            </button>
          ) : (
            <button
              type="button"
              disabled={isOtherRunning}
              onClick={() => onRun(fullConfig)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-700 hover:bg-orange-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Jalankan PLS-SA
            </button>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 space-y-4">
          <SharedOptControls
            config={sharedConfig}
            nRows={rows.length}
            disabled={isRunning}
            onChange={onChangeSharedConfig}
          />

          <div className="pt-3 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Suhu Awal (T₀)
              </label>
              <input
                type="number"
                disabled={isRunning}
                step={1}
                min={0.5}
                max={100}
                value={saParams.t0}
                onChange={(e) =>
                  onChangeSaParams({ ...saParams, t0: Math.max(0.5, Number(e.target.value) || 10) })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Laju Pendinginan (α)
              </label>
              <input
                type="number"
                disabled={isRunning}
                step={0.005}
                min={0.8}
                max={0.999}
                value={saParams.alpha}
                onChange={(e) =>
                  onChangeSaParams({
                    ...saParams,
                    alpha: Math.min(0.999, Math.max(0.8, Number(e.target.value) || 0.985)),
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Suhu Minimum (T_min)
              </label>
              <input
                type="number"
                disabled={isRunning}
                step={0.001}
                min={0.0001}
                max={1}
                value={saParams.tMin}
                onChange={(e) =>
                  onChangeSaParams({
                    ...saParams,
                    tMin: Math.max(0.0001, Number(e.target.value) || 0.001),
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Skema Neighborhood Move
              </label>
              <select
                disabled={isRunning}
                value={saParams.moveScheme}
                onChange={(e) =>
                  onChangeSaParams({ ...saParams, moveScheme: e.target.value as SaMoveScheme })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              >
                <option value="adaptive_block">Adaptive Block</option>
                <option value="single">Single-Point Move</option>
                <option value="swap">Swap 2 Observasi</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Stagnasi Maks (Iter)
              </label>
              <input
                type="number"
                disabled={isRunning}
                min={20}
                max={600}
                value={saParams.stagnationLimit}
                onChange={(e) =>
                  onChangeSaParams({
                    ...saParams,
                    stagnationLimit: Math.max(20, Number(e.target.value) || 180),
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>

            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={isRunning}
                checked={saParams.useStage2}
                onChange={(e) => onChangeSaParams({ ...saParams, useStage2: e.target.checked })}
                className="accent-orange-700"
              />
              Tahap 2 Reassignment
            </label>
          </div>

          {isRunning && (
            <div className="pt-2 space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-slate-700 tabular-nums">
                <span>
                  Menjalankan PLS-SA di Web Worker (
                  {liveProgress?.stage === 2 ? 'Tahap 2: Local Reassignment' : 'Tahap 1: Metropolis SA'})...
                </span>
                <span>
                  {liveProgress
                    ? `${liveProgress.evals} eval • T = ${liveProgress.temp?.toFixed(2) ?? '—'} • Best = ${liveProgress.bestObj.toFixed(2)}`
                    : 'Memulai...'}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-orange-700 transition-all duration-150"
                  style={{ width: `${Math.max(8, pctDone)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Ilustrasi Interaktif Mekanisme SA & Metropolis */}
      <SaIllustrationPanel />

      {/* Hasil PLS-SA */}
      {result && (
        <section className="rounded-3xl bg-orange-800 text-white shadow-xl shadow-orange-950/15 overflow-hidden">
          <div className="px-6 sm:px-8 pt-6 pb-5 flex flex-wrap items-center justify-between gap-4 border-b border-white/15">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-orange-100">
                <CheckCircle2 className="w-4 h-4 text-amber-300" />
                Hasil Optimasi PLS-SA (K = {result.config.kSegments})
              </div>
              <h2 className="font-bold text-xl sm:text-2xl text-white mt-1">
                Ukuran Segmen: {result.bestEval.counts.join(' / ')} observasi
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
              <span className="px-3 py-1.5 rounded-xl bg-orange-950/60 border border-white/20 text-white">
                Acceptance: {(result.acceptanceRate * 100).toFixed(1)}% • Uphill: {(result.uphillRate * 100).toFixed(1)}%
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-amber-300 text-slate-900">
                {result.totalEvals} eval ({result.runtimeMs.toFixed(0)} ms)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/15">
            <div className="px-6 sm:px-8 py-5">
              <div className="text-xs font-medium text-orange-100">Total RSS (Outer + Inner)</div>
              <div className="font-bold text-2xl sm:text-3xl text-white mt-1 tabular-nums">
                {result.bestEval.totalRss.toFixed(2)}
              </div>
              <div className="text-xs text-amber-200 mt-1 tabular-nums">
                Turun {rssReductionPct.toFixed(1)}% vs Agregat ({baseResult.totalRss.toFixed(1)})
              </div>
            </div>

            <div className="px-6 sm:px-8 py-5">
              <div className="text-xs font-medium text-orange-100">R² Weighted</div>
              <div className="font-bold text-2xl sm:text-3xl text-white mt-1 tabular-nums">
                {result.bestEval.r2Weighted.toFixed(4)}
              </div>
              <div className="text-xs text-amber-200 mt-1 tabular-nums">
                +{r2Gain.toFixed(4)} vs Agregat ({baseResult.meanR2.toFixed(4)})
              </div>
            </div>

            <div className="px-6 sm:px-8 py-5">
              <div className="text-xs font-medium text-orange-100">GoF Weighted</div>
              <div className="font-bold text-2xl sm:text-3xl text-white mt-1 tabular-nums">
                {result.bestEval.gofWeighted.toFixed(4)}
              </div>
              <div className="text-xs text-orange-200 mt-1 tabular-nums">
                Suhu akhir T: {result.finalTemp.toFixed(4)}
              </div>
            </div>

            <div className="px-6 sm:px-8 py-5">
              <div className="text-xs font-medium text-orange-100">
                {result.simMetrics ? 'Akurasi Simulasi (ARI / Hit)' : 'Dinamika Metropolis'}
              </div>
              <div className="font-bold text-2xl sm:text-3xl text-white mt-1 tabular-nums">
                {result.simMetrics
                  ? `${result.simMetrics.ari.toFixed(3)} / ${(result.simMetrics.hitRate * 100).toFixed(1)}%`
                  : `${result.uphillAcceptedCount} / ${result.uphillTrialsCount}`}
              </div>
              <div className="text-xs text-orange-200 mt-1 tabular-nums">
                {result.simMetrics
                  ? `RMSE Jalur: ${result.simMetrics.pathRmse.toFixed(4)}`
                  : `Uphill diterima • SRMR ${result.bestEval.srmrWeighted.toFixed(4)}`}
              </div>
            </div>
          </div>

          <div className="bg-white text-slate-800 p-5 sm:p-7 space-y-6">
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-slate-900">
                Kurva Konvergensi Dual-Axis PLS-SA (Total RSS &amp; Jadwal Pendinginan Suhu T_t)
              </h3>
              <SaConvergenceChart
                history={result.history}
                stage1EndEval={result.stage1EndEval}
                aggregateObj={aggregateTarget}
              />
            </div>

            <SegmentDetailsPanel
              spec={spec}
              baseResult={baseResult}
              rows={rows}
              idColumn={idColumn}
              partition={result.simMetrics?.alignedPartition ?? result.bestPartition}
              evalRes={result.bestEval}
              methodLabel="PLS-SA"
              nBoot={nBoot}
              onChangeNBoot={onChangeNBoot}
              constructPositions={constructPositions}
              onChangeConstructPositions={onChangeConstructPositions}
              indicatorSides={indicatorSides}
              onUpdateIndicatorSide={onUpdateIndicatorSide}
              seed={result.config.seed}
            />
          </div>
        </section>
      )}
    </div>
  );
}
