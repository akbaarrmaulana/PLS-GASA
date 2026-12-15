import { useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Download,
  Image as ImageIcon,
  Play,
  Sliders,
  Square,
  Trophy,
} from 'lucide-react';
import {
  computeContingencyMatrix,
  type GaSweepParam,
  type MethodComparisonRow,
  runBaselineMethod,
  type SaSweepParam,
  type SensitivitySuiteConfig,
  type SensitivitySuiteResult,
} from '../engine/comparison';
import { alignPartitionLabels } from '../engine/hungarian';
import type {
  GaRunResult,
  PlsModelSpec,
  PlsResult,
  SaRunResult,
  SharedOptConfig,
} from '../engine/types';
import { downloadCsv, downloadSvgAsPng } from '../utils/exportUtils';

interface TabComparisonProps {
  spec: PlsModelSpec;
  baseResult: PlsResult | null;
  rows: Record<string, number | string>[];
  idColumn?: string;
  hasGroundTruth: boolean;
  trueSegments?: number[];
  truePaths?: Record<number, Record<string, number>>;
  sharedConfig: SharedOptConfig;
  gaResult: GaRunResult | null;
  saResult: SaRunResult | null;
  sensitivityResult: SensitivitySuiteResult | null;
  isRunningBoth: boolean;
  isRunningSensitivity: boolean;
  isBusyOther: boolean;
  sensitivityProgress: { done: number; total: number; label: string } | null;
  onRunBoth: () => void;
  onRunSensitivity: (suiteConfig: SensitivitySuiteConfig) => void;
  onCancel: () => void;
}

const SEG_BAR_COLORS = ['#C2410C', '#0F766E', '#D97706', '#334155', '#BE123C'];

export function TabComparison({
  spec,
  baseResult,
  rows,
  idColumn,
  hasGroundTruth,
  trueSegments,
  truePaths,
  sharedConfig,
  gaResult,
  saResult,
  sensitivityResult,
  isRunningBoth,
  isRunningSensitivity,
  isBusyOther,
  sensitivityProgress,
  onRunBoth,
  onRunSensitivity,
  onCancel,
}: TabComparisonProps) {
  const convSvgRef = useRef<SVGSVGElement | null>(null);
  const betaSvgRef = useRef<SVGSVGElement | null>(null);
  const boxSvgRef = useRef<SVGSVGElement | null>(null);

  const [seedCount, setSeedCount] = useState<3 | 5>(5);
  const [gaSweepParam, setGaSweepParam] = useState<GaSweepParam>('mutationRate');
  const [saSweepParam, setSaSweepParam] = useState<SaSweepParam>('alpha');
  const [evalBudgetSens, setEvalBudgetSens] = useState<number>(200);
  const [sensUseStage2, setSensUseStage2] = useState<boolean>(false);

  const kTarget = gaResult?.config.kSegments ?? saResult?.config.kSegments ?? sharedConfig.kSegments;
  const nMinTarget = gaResult?.config.nMin ?? saResult?.config.nMin ?? sharedConfig.nMin;
  const objTarget = gaResult?.config.objMode ?? saResult?.config.objMode ?? sharedConfig.objMode;

  const { kmeansRes, wardRes } = useMemo(() => {
    if (!baseResult || rows.length < kTarget * nMinTarget) {
      return { kmeansRes: null, wardRes: null };
    }
    const km = runBaselineMethod(
      rows,
      spec,
      baseResult,
      'kmeans',
      kTarget,
      nMinTarget,
      objTarget,
      sharedConfig.seed,
      trueSegments,
      truePaths,
    );
    const wd = runBaselineMethod(
      rows,
      spec,
      baseResult,
      'ward',
      kTarget,
      nMinTarget,
      objTarget,
      sharedConfig.seed,
      trueSegments,
      truePaths,
    );
    return { kmeansRes: km, wardRes: wd };
  }, [baseResult, rows, spec, kTarget, nMinTarget, objTarget, sharedConfig.seed, trueSegments, truePaths]);

  const comparisonRows: MethodComparisonRow[] = useMemo(() => {
    if (!baseResult) return [];
    const list: MethodComparisonRow[] = [
      {
        id: 'aggregate',
        label: '1. SEM Biasa (Agregat)',
        valid: true,
        counts: [baseResult.n],
        totalRss: baseResult.totalRss,
        outerRss: baseResult.outerRss,
        innerRss: baseResult.innerRss,
        r2Weighted: baseResult.meanR2,
        deltaR2: 0,
        gofWeighted: baseResult.gof,
        srmrWeighted: baseResult.srmr,
        runtimeMs: 2,
        ari: null,
        hitRate: null,
        pathRmse: null,
      },
    ];

    if (kmeansRes) {
      list.push({
        id: 'kmeans',
        label: '2. K-Means Clustering',
        valid: kmeansRes.evalRes.valid,
        counts: kmeansRes.evalRes.counts,
        totalRss: kmeansRes.evalRes.totalRss,
        outerRss: kmeansRes.evalRes.outerRss,
        innerRss: kmeansRes.evalRes.innerRss,
        r2Weighted: kmeansRes.evalRes.r2Weighted,
        deltaR2: kmeansRes.evalRes.r2Weighted - baseResult.meanR2,
        gofWeighted: kmeansRes.evalRes.gofWeighted,
        srmrWeighted: kmeansRes.evalRes.srmrWeighted,
        runtimeMs: kmeansRes.runtimeMs,
        ari: kmeansRes.simMetrics ? kmeansRes.simMetrics.ari : null,
        hitRate: kmeansRes.simMetrics ? kmeansRes.simMetrics.hitRate : null,
        pathRmse: kmeansRes.simMetrics ? kmeansRes.simMetrics.pathRmse : null,
      });
    }

    if (wardRes) {
      list.push({
        id: 'ward',
        label: '3. Ward Hierarchical',
        valid: wardRes.evalRes.valid,
        counts: wardRes.evalRes.counts,
        totalRss: wardRes.evalRes.totalRss,
        outerRss: wardRes.evalRes.outerRss,
        innerRss: wardRes.evalRes.innerRss,
        r2Weighted: wardRes.evalRes.r2Weighted,
        deltaR2: wardRes.evalRes.r2Weighted - baseResult.meanR2,
        gofWeighted: wardRes.evalRes.gofWeighted,
        srmrWeighted: wardRes.evalRes.srmrWeighted,
        runtimeMs: wardRes.runtimeMs,
        ari: wardRes.simMetrics ? wardRes.simMetrics.ari : null,
        hitRate: wardRes.simMetrics ? wardRes.simMetrics.hitRate : null,
        pathRmse: wardRes.simMetrics ? wardRes.simMetrics.pathRmse : null,
      });
    }

    if (gaResult) {
      list.push({
        id: 'ga',
        label: '4. PLS-GAS (GA)',
        valid: gaResult.bestEval.valid,
        counts: gaResult.bestEval.counts,
        totalRss: gaResult.bestEval.totalRss,
        outerRss: gaResult.bestEval.outerRss,
        innerRss: gaResult.bestEval.innerRss,
        r2Weighted: gaResult.bestEval.r2Weighted,
        deltaR2: gaResult.bestEval.r2Weighted - baseResult.meanR2,
        gofWeighted: gaResult.bestEval.gofWeighted,
        srmrWeighted: gaResult.bestEval.srmrWeighted,
        runtimeMs: gaResult.runtimeMs,
        ari: gaResult.simMetrics ? gaResult.simMetrics.ari : null,
        hitRate: gaResult.simMetrics ? gaResult.simMetrics.hitRate : null,
        pathRmse: gaResult.simMetrics ? gaResult.simMetrics.pathRmse : null,
      });
    }

    if (saResult) {
      list.push({
        id: 'sa',
        label: '5. PLS-SA (SA)',
        valid: saResult.bestEval.valid,
        counts: saResult.bestEval.counts,
        totalRss: saResult.bestEval.totalRss,
        outerRss: saResult.bestEval.outerRss,
        innerRss: saResult.bestEval.innerRss,
        r2Weighted: saResult.bestEval.r2Weighted,
        deltaR2: saResult.bestEval.r2Weighted - baseResult.meanR2,
        gofWeighted: saResult.bestEval.gofWeighted,
        srmrWeighted: saResult.bestEval.srmrWeighted,
        runtimeMs: saResult.runtimeMs,
        ari: saResult.simMetrics ? saResult.simMetrics.ari : null,
        hitRate: saResult.simMetrics ? saResult.simMetrics.hitRate : null,
        pathRmse: saResult.simMetrics ? saResult.simMetrics.pathRmse : null,
      });
    }

    return list;
  }, [baseResult, kmeansRes, wardRes, gaResult, saResult]);

  // Penyelarasan segmen GA vs SA (dan ground truth bila tersedia)
  const agreement = useMemo(() => {
    if (!gaResult || !saResult || gaResult.config.kSegments !== saResult.config.kSegments) {
      return null;
    }
    return computeContingencyMatrix(
      gaResult.bestPartition,
      saResult.bestPartition,
      gaResult.config.kSegments,
    );
  }, [gaResult, saResult]);

  // Peta segmen selaras untuk bar chart & ekspor CSV
  const saAlignedMapping = useMemo(() => {
    if (!gaResult || !saResult || gaResult.config.kSegments !== saResult.config.kSegments) {
      return null;
    }
    const { mapping } = alignPartitionLabels(
      gaResult.bestPartition,
      saResult.bestPartition,
      gaResult.config.kSegments,
    );
    // inverse: given GA segment index `g`, find corresponding SA original segment index
    const saIndexForGaSeg = new Array<number>(gaResult.config.kSegments).fill(0);
    mapping.forEach((gaSeg, saOrigSeg) => {
      saIndexForGaSeg[gaSeg] = saOrigSeg;
    });
    return saIndexForGaSeg;
  }, [gaResult, saResult]);

  if (!baseResult) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-sm">
        <p className="text-sm text-slate-700">
          Pastikan data dan model SEM-PLS pada <strong>Tab Data &amp; SEM</strong> sudah valid
          sebelum membuka halaman perbandingan.
        </p>
      </div>
    );
  }

  const validRows = comparisonRows.filter((r) => r.valid);
  const rssWinner = validRows.slice().sort((a, b) => a.totalRss - b.totalRss)[0];
  const r2Winner = validRows.slice().sort((a, b) => b.r2Weighted - a.r2Weighted)[0];
  const gofWinner = validRows.slice().sort((a, b) => b.gofWeighted - a.gofWeighted)[0];

  // Ekspor CSV Ringkasan 5 Metode
  const handleExportSummaryCsv = () => {
    downloadCsv(
      'pls-gasa-ringkasan-5-metode.csv',
      [
        'Metode',
        'Ukuran_Segmen',
        'Total_RSS',
        'Outer_RSS',
        'Inner_RSS',
        'R2_Weighted',
        'Delta_R2',
        'GoF_Weighted',
        'SRMR',
        'Runtime_ms',
        'ARI',
        'Hit_Rate',
        'RMSE_Jalur',
      ],
      comparisonRows.map((r) => [
        r.label,
        r.counts.join(' / '),
        r.totalRss.toFixed(4),
        r.outerRss.toFixed(4),
        r.innerRss.toFixed(4),
        r.r2Weighted.toFixed(4),
        r.deltaR2.toFixed(4),
        r.gofWeighted.toFixed(4),
        r.srmrWeighted.toFixed(4),
        r.runtimeMs.toFixed(2),
        r.ari !== null ? r.ari.toFixed(4) : '',
        r.hitRate !== null ? (r.hitRate * 100).toFixed(2) : '',
        r.pathRmse !== null ? r.pathRmse.toFixed(4) : '',
      ]),
    );
  };

  // Ekspor CSV Partisi per Observasi
  const handleExportPartitionsCsv = () => {
    const headers = [
      'No',
      idColumn ?? 'ID',
      'KMeans_Segmen',
      'Ward_Segmen',
      'GA_Segmen',
      'SA_Segmen_Selaras',
    ];
    if (trueSegments) headers.push('Ground_Truth');

    const outRows = rows.map((row, i) => {
      const idVal = idColumn ? String(row[idColumn] ?? i + 1) : `Obs_${i + 1}`;
      const cells: (string | number)[] = [
        i + 1,
        idVal,
        kmeansRes ? kmeansRes.partition[i] + 1 : '',
        wardRes ? wardRes.partition[i] + 1 : '',
        gaResult ? gaResult.bestPartition[i] + 1 : '',
        agreement ? agreement.alignedSa[i] + 1 : saResult ? saResult.bestPartition[i] + 1 : '',
      ];
      if (trueSegments) cells.push(trueSegments[i] + 1);
      return cells;
    });
    downloadCsv('pls-gasa-partisi-observasi.csv', headers, outRows);
  };

  // Ekspor CSV Koefisien Jalur Agregat vs Segmen
  const handleExportPathsCsv = () => {
    const headers = ['Jalur', 'Agregat'];
    for (let g = 0; g < kTarget; g++) headers.push(`GA_Segmen_${g + 1}`);
    for (let g = 0; g < kTarget; g++) headers.push(`SA_Segmen_${g + 1}`);

    const outRows = spec.paths.map((p) => {
      const key = `${p.from}->${p.to}`;
      const row: (string | number)[] = [key, (baseResult.paths[key] ?? 0).toFixed(4)];
      for (let g = 0; g < kTarget; g++) {
        row.push(gaResult ? (gaResult.bestEval.segments[g]?.paths[key] ?? 0).toFixed(4) : '');
      }
      for (let g = 0; g < kTarget; g++) {
        const saIdx = saAlignedMapping ? saAlignedMapping[g] : g;
        row.push(saResult ? (saResult.bestEval.segments[saIdx]?.paths[key] ?? 0).toFixed(4) : '');
      }
      return row;
    });
    downloadCsv('pls-gasa-koefisien-jalur.csv', headers, outRows);
  };

  const handleExportSensitivityCsv = () => {
    if (!sensitivityResult) return;
    downloadCsv(
      'pls-gasa-uji-sensitivitas.csv',
      [
        'Metode',
        'Parameter',
        'Nilai',
        'Default',
        'Mean_RSS',
        'SD_RSS',
        'Min_RSS',
        'Median_RSS',
        'Max_RSS',
        'Mean_R2_Weighted',
        'Mean_Runtime_ms',
      ],
      sensitivityResult.scenarios.map((sc) => [
        sc.method.toUpperCase(),
        sc.paramName,
        sc.valueLabel,
        sc.isDefault ? 'Ya' : 'Tidak',
        sc.rssStats.mean.toFixed(4),
        sc.rssStats.sd.toFixed(4),
        sc.rssStats.min.toFixed(4),
        sc.rssStats.median.toFixed(4),
        sc.rssStats.max.toFixed(4),
        sc.r2Stats.mean.toFixed(4),
        sc.meanRuntimeMs.toFixed(2),
      ]),
    );
  };

  return (
    <div className="space-y-7">
      {/* Header Aksi & Ekspor */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-orange-700">
            Tab 4 — Evaluasi Komparatif &amp; Uji Statistik
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5 flex items-center gap-2">
            <Trophy className="w-5 h-5 text-orange-700" />
            Perbandingan 5 Metode (K = {kTarget}, n_min = {nMinTarget})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isRunningBoth ? (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Hentikan
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusyOther || isRunningSensitivity}
              onClick={onRunBoth}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-700 hover:bg-orange-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {gaResult && saResult ? 'Jalankan Ulang GA & SA' : 'Jalankan GA & SA Sekaligus'}
            </button>
          )}

          <button
            type="button"
            onClick={handleExportSummaryCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:border-orange-700 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ringkasan CSV
          </button>

          <button
            type="button"
            onClick={handleExportPartitionsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:border-orange-700 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Partisi CSV
          </button>

          <button
            type="button"
            onClick={handleExportPathsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:border-orange-700 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Jalur β CSV
          </button>
        </div>
      </section>

      {/* Panel Two-Tone Oranye Pekat: KPI Winner Cards & Tabel 5 Metode */}
      <section className="rounded-3xl bg-orange-800 text-white shadow-xl shadow-orange-950/15 overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/15 border-b border-white/15">
          <div className="px-6 py-5">
            <div className="text-xs font-medium text-orange-100 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-amber-300" />
              Total RSS Terendah
            </div>
            <div className="font-bold text-xl text-white mt-1 truncate">
              {rssWinner?.label ?? '—'}
            </div>
            <div className="text-xs text-amber-200 mt-1 tabular-nums">
              Total RSS = {rssWinner ? rssWinner.totalRss.toFixed(2) : '—'}
            </div>
          </div>

          <div className="px-6 py-5">
            <div className="text-xs font-medium text-orange-100">R² Weighted Tertinggi</div>
            <div className="font-bold text-xl text-white mt-1 truncate">
              {r2Winner?.label ?? '—'}
            </div>
            <div className="text-xs text-amber-200 mt-1 tabular-nums">
              R² = {r2Winner ? r2Winner.r2Weighted.toFixed(4) : '—'} (+
              {r2Winner ? r2Winner.deltaR2.toFixed(4) : '0.0000'})
            </div>
          </div>

          <div className="px-6 py-5">
            <div className="text-xs font-medium text-orange-100">GoF Weighted Tertinggi</div>
            <div className="font-bold text-xl text-white mt-1 truncate">
              {gofWinner?.label ?? '—'}
            </div>
            <div className="text-xs text-orange-200 mt-1 tabular-nums">
              GoF = {gofWinner ? gofWinner.gofWeighted.toFixed(4) : '—'}
            </div>
          </div>

          <div className="px-6 py-5">
            <div className="text-xs font-medium text-orange-100">Kesepakatan GA vs SA</div>
            <div className="font-bold text-xl text-white mt-1 tabular-nums">
              {agreement ? `ARI = ${agreement.ari.toFixed(3)}` : 'Belum Keduanya'}
            </div>
            <div className="text-xs text-orange-200 mt-1 tabular-nums">
              {agreement
                ? `${(agreement.agreementRate * 100).toFixed(1)}% observasi identik`
                : 'Jalankan GA & SA terlebih dahulu'}
            </div>
          </div>
        </div>

        {/* Tabel 5 Metode pada Permukaan Putih */}
        <div className="bg-white text-slate-800 p-5 sm:p-7 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600">
                <th className="py-2.5 pr-3 font-semibold">Metode</th>
                <th className="py-2.5 px-2 font-semibold">Ukuran Segmen</th>
                <th className="py-2.5 px-2 font-semibold text-right">Total RSS</th>
                <th className="py-2.5 px-2 font-semibold text-right">Outer RSS</th>
                <th className="py-2.5 px-2 font-semibold text-right">Inner RSS</th>
                <th className="py-2.5 px-2 font-semibold text-right">R² Weighted</th>
                <th className="py-2.5 px-2 font-semibold text-right">ΔR²</th>
                <th className="py-2.5 px-2 font-semibold text-right">GoF_w</th>
                <th className="py-2.5 px-2 font-semibold text-right">SRMR</th>
                <th className="py-2.5 px-2 font-semibold text-right">Waktu (ms)</th>
                {hasGroundTruth && (
                  <>
                    <th className="py-2.5 px-2 font-semibold text-right">ARI</th>
                    <th className="py-2.5 px-2 font-semibold text-right">Hit (%)</th>
                    <th className="py-2.5 pl-2 font-semibold text-right">RMSE β</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {comparisonRows.map((row) => {
                const isBestRss = rssWinner && row.id === rssWinner.id;
                return (
                  <tr
                    key={row.id}
                    className={isBestRss ? 'bg-orange-50/70 font-semibold' : 'hover:bg-slate-50'}
                  >
                    <td className="py-2.5 pr-3 font-bold text-slate-900 whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-2.5 px-2 tabular-nums text-slate-700">
                      {row.counts.join(' / ')}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums font-bold text-slate-900">
                      {row.valid ? row.totalRss.toFixed(2) : 'Penalti'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                      {row.valid ? row.outerRss.toFixed(1) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                      {row.valid ? row.innerRss.toFixed(1) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-orange-800 font-semibold">
                      {row.valid ? row.r2Weighted.toFixed(4) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                      {row.id === 'aggregate'
                        ? '0.0000'
                        : row.valid
                          ? `${row.deltaR2 >= 0 ? '+' : ''}${row.deltaR2.toFixed(4)}`
                          : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                      {row.valid ? row.gofWeighted.toFixed(4) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                      {row.valid ? row.srmrWeighted.toFixed(4) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                      {row.runtimeMs.toFixed(1)}
                    </td>
                    {hasGroundTruth && (
                      <>
                        <td className="py-2.5 px-2 text-right tabular-nums text-slate-900">
                          {row.ari !== null ? row.ari.toFixed(3) : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-slate-900">
                          {row.hitRate !== null ? `${(row.hitRate * 100).toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-2.5 pl-2 text-right tabular-nums text-slate-900">
                          {row.pathRmse !== null ? row.pathRmse.toFixed(4) : '—'}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Grafik Gabungan GA vs SA + Grouped Bar Chart Koefisien Jalur */}
      {(gaResult || saResult) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Grafik Konvergensi Gabungan */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Kurva Konvergensi Gabungan (GA vs SA)
              </h3>
              <button
                type="button"
                onClick={() => downloadSvgAsPng(convSvgRef.current, 'konvergensi-ga-vs-sa.png')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:border-orange-700 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                PNG
              </button>
            </div>

            {(() => {
              const w = 540;
              const h = 250;
              const padL = 52;
              const padR = 18;
              const padT = 26;
              const padB = 34;
              const pW = w - padL - padR;
              const pH = h - padT - padB;

              const gaHist = gaResult?.history ?? [];
              const saHist = saResult?.history ?? [];
              const allX = [...gaHist.map((p) => p.evals), ...saHist.map((p) => p.evals), 10];
              const aggObj = objTarget === 'total_rss' ? baseResult.totalRss : baseResult.innerRss;
              const allY = [
                ...gaHist.map((p) => p.bestObj),
                ...saHist.map((p) => p.bestObj),
                aggObj,
              ];
              const maxX = Math.max(...allX);
              const minY = Math.min(...allY) * 0.96;
              const maxY = Math.max(...allY) * 1.03;

              const mx = (v: number) => padL + (v / maxX) * pW;
              const my = (v: number) =>
                padT + pH - ((v - minY) / Math.max(1e-6, maxY - minY)) * pH;

              const gaPath = gaHist
                .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(p.evals).toFixed(1)} ${my(p.bestObj).toFixed(1)}`)
                .join(' ');
              const saStep = Math.max(1, Math.floor(saHist.length / 200));
              const saPath = saHist
                .filter((_, idx) => idx % saStep === 0 || idx === saHist.length - 1)
                .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(p.evals).toFixed(1)} ${my(p.bestObj).toFixed(1)}`)
                .join(' ');

              return (
                <svg
                  ref={convSvgRef}
                  viewBox={`0 0 ${w} ${h}`}
                  className="w-full h-auto bg-white rounded-xl border border-slate-200"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                    const y = padT + pH - frac * pH;
                    const tick = minY + frac * (maxY - minY);
                    return (
                      <g key={frac}>
                        <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                        <text
                          x={padL - 6}
                          y={y + 4}
                          textAnchor="end"
                          fill="#475569"
                          fontSize="10.5"
                          fontFamily="system-ui, sans-serif"
                        >
                          {tick.toFixed(0)}
                        </text>
                      </g>
                    );
                  })}

                  <line
                    x1={padL}
                    y1={my(aggObj)}
                    x2={w - padR}
                    y2={my(aggObj)}
                    stroke="#94A3B8"
                    strokeWidth="1.3"
                    strokeDasharray="6 4"
                  />
                  {gaPath && <path d={gaPath} fill="none" stroke="#C2410C" strokeWidth="2.8" />}
                  {saPath && <path d={saPath} fill="none" stroke="#0F766E" strokeWidth="2.6" />}

                  <line x1={padL} y1={padT + pH} x2={w - padR} y2={padT + pH} stroke="#94A3B8" />
                  {[0, 0.5, 1].map((frac) => (
                    <text
                      key={frac}
                      x={mx(Math.round(frac * maxX))}
                      y={h - 10}
                      textAnchor="middle"
                      fill="#475569"
                      fontSize="10.5"
                      fontFamily="system-ui, sans-serif"
                    >
                      {Math.round(frac * maxX)} eval
                    </text>
                  ))}

                  <text
                    x={padL}
                    y={15}
                    fill="#0F172A"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="system-ui, sans-serif"
                  >
                    <tspan fill="#C2410C">── PLS-GAS (GA)   </tspan>
                    <tspan fill="#0F766E">── PLS-SA (SA)   </tspan>
                    <tspan fill="#64748B">- - Agregat</tspan>
                  </text>
                </svg>
              );
            })()}
          </section>

          {/* Grouped Bar Chart Beta Antar Segmen */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-orange-700" />
                Koefisien Jalur (β): Agregat vs Segmen GA &amp; SA
              </h3>
              <button
                type="button"
                onClick={() => downloadSvgAsPng(betaSvgRef.current, 'perbandingan-koefisien-beta.png')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:border-orange-700 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                PNG
              </button>
            </div>

            {(() => {
              const pathsShown = spec.paths.slice(0, 6);
              const w = 540;
              const h = 250;
              const padL = 44;
              const padR = 14;
              const padT = 28;
              const padB = 40;
              const pW = w - padL - padR;
              const pH = h - padT - padB;

              const vals: number[] = [0, 1];
              for (const p of pathsShown) {
                const key = `${p.from}->${p.to}`;
                vals.push(baseResult.paths[key] ?? 0);
                for (let g = 0; g < kTarget; g++) {
                  if (gaResult) vals.push(gaResult.bestEval.segments[g]?.paths[key] ?? 0);
                  if (saResult) {
                    const saIdx = saAlignedMapping ? saAlignedMapping[g] : g;
                    vals.push(saResult.bestEval.segments[saIdx]?.paths[key] ?? 0);
                  }
                }
              }
              const minV = Math.min(-0.1, ...vals);
              const maxV = Math.max(0.8, ...vals) * 1.08;
              const my = (v: number) => padT + pH - ((v - minV) / Math.max(1e-6, maxV - minV)) * pH;
              const yZero = my(0);

              const groupW = pW / Math.max(1, pathsShown.length);
              const seriesCount =
                1 + (gaResult ? kTarget : 0) + (saResult ? kTarget : 0);
              const barW = Math.min(18, (groupW - 12) / Math.max(1, seriesCount));

              return (
                <svg
                  ref={betaSvgRef}
                  viewBox={`0 0 ${w} ${h}`}
                  className="w-full h-auto bg-white rounded-xl border border-slate-200"
                >
                  <line x1={padL} y1={yZero} x2={w - padR} y2={yZero} stroke="#94A3B8" strokeWidth="1.2" />
                  {[0, 0.5, 1].map((tick) => {
                    const y = my(tick);
                    return (
                      <g key={tick}>
                        <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                        <text
                          x={padL - 6}
                          y={y + 4}
                          textAnchor="end"
                          fill="#475569"
                          fontSize="10.5"
                          fontFamily="system-ui, sans-serif"
                        >
                          {tick.toFixed(1)}
                        </text>
                      </g>
                    );
                  })}

                  {pathsShown.map((p, gIdx) => {
                    const key = `${p.from}->${p.to}`;
                    const items: { val: number; color: string; title: string }[] = [
                      { val: baseResult.paths[key] ?? 0, color: '#64748B', title: 'Agregat' },
                    ];
                    for (let g = 0; g < kTarget; g++) {
                      if (gaResult) {
                        items.push({
                          val: gaResult.bestEval.segments[g]?.paths[key] ?? 0,
                          color: SEG_BAR_COLORS[g % SEG_BAR_COLORS.length],
                          title: `GA S${g + 1}`,
                        });
                      }
                    }
                    for (let g = 0; g < kTarget; g++) {
                      if (saResult) {
                        const saIdx = saAlignedMapping ? saAlignedMapping[g] : g;
                        items.push({
                          val: saResult.bestEval.segments[saIdx]?.paths[key] ?? 0,
                          color: g === 0 ? '#EA580C' : '#14B8A6',
                          title: `SA S${g + 1}`,
                        });
                      }
                    }

                    const startX = padL + gIdx * groupW + (groupW - items.length * barW) / 2;

                    return (
                      <g key={key}>
                        {items.map((it, sIdx) => {
                          const yVal = my(it.val);
                          const barTop = Math.min(yZero, yVal);
                          const barH = Math.max(2, Math.abs(yZero - yVal));
                          return (
                            <rect
                              key={sIdx}
                              x={startX + sIdx * barW}
                              y={barTop}
                              width={Math.max(3, barW - 1.5)}
                              height={barH}
                              rx="1.5"
                              fill={it.color}
                            >
                              <title>{`${key} (${it.title}): ${it.val.toFixed(3)}`}</title>
                            </rect>
                          );
                        })}
                        <text
                          x={padL + (gIdx + 0.5) * groupW}
                          y={h - 12}
                          textAnchor="middle"
                          fill="#0F172A"
                          fontSize="10.5"
                          fontWeight="600"
                          fontFamily="system-ui, sans-serif"
                        >
                          {key.length > 12 ? `${p.from.slice(0, 4)}→${p.to.slice(0, 4)}` : key}
                        </text>
                      </g>
                    );
                  })}

                  <text
                    x={padL}
                    y={15}
                    fill="#0F172A"
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="system-ui, sans-serif"
                  >
                    Batang: Abu = Agregat • Oranye/Teal = Segmen GA &amp; SA (Selaras)
                  </text>
                </svg>
              );
            })()}
          </section>
        </div>
      )}

      {/* Matriks Kesepakatan Partisi GA vs SA + Tabel Wilayah */}
      {agreement && gaResult && saResult && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Tabel Silang Kesepakatan Partisi GA vs SA
            </h3>
            <p className="text-xs text-slate-600">
              Label segmen SA diselaraskan ke GA dengan <em>Hungarian Algorithm</em> (ARI ={' '}
              <strong>{agreement.ari.toFixed(4)}</strong>, kecocokan ={' '}
              <strong>{(agreement.agreementRate * 100).toFixed(1)}%</strong>).
            </p>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th className="py-2 px-3 text-left font-semibold">GA \ SA</th>
                    {agreement.matrix.map((_, cIdx) => (
                      <th key={cIdx} className="py-2 px-3 text-right font-semibold">
                        SA Seg {cIdx + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agreement.matrix.map((rowArr, rIdx) => (
                    <tr key={rIdx}>
                      <td className="py-2 px-3 font-bold text-slate-900">GA Seg {rIdx + 1}</td>
                      {rowArr.map((cnt, cIdx) => (
                        <td
                          key={cIdx}
                          className={`py-2 px-3 text-right tabular-nums ${
                            rIdx === cIdx ? 'bg-orange-50 font-bold text-orange-900' : 'text-slate-600'
                          }`}
                        >
                          {cnt}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Perbandingan Keanggotaan Observasi / Wilayah (GA vs SA)
            </h3>
            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="py-2 px-3 font-semibold">#</th>
                    <th className="py-2 px-3 font-semibold">{idColumn ?? 'Observasi'}</th>
                    <th className="py-2 px-3 font-semibold text-center">GA Segmen</th>
                    <th className="py-2 px-3 font-semibold text-center">SA (Selaras)</th>
                    <th className="py-2 px-3 font-semibold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.slice(0, 100).map((row, idx) => {
                    const gGa = gaResult.bestPartition[idx];
                    const gSa = agreement.alignedSa[idx];
                    const match = gGa === gSa;
                    return (
                      <tr key={idx}>
                        <td className="py-1.5 px-3 tabular-nums text-slate-500">{idx + 1}</td>
                        <td className="py-1.5 px-3 font-medium text-slate-800">
                          {idColumn ? String(row[idColumn] ?? idx + 1) : `Obs #${idx + 1}`}
                        </td>
                        <td className="py-1.5 px-3 text-center font-semibold text-orange-800">
                          S{gGa + 1}
                        </td>
                        <td className="py-1.5 px-3 text-center font-semibold text-teal-800">
                          S{gSa + 1}
                        </td>
                        <td className="py-1.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              match ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {match ? 'Sama' : 'Beda'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Panel Uji Sensitivitas Parameter + Boxplot + Wilcoxon Signed-Rank */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-orange-700">
              Eksperimen Stabilitas &amp; Uji Statistik Non-Parametrik
            </div>
            <h3 className="text-lg font-bold text-slate-900 mt-0.5 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-orange-700" />
              Uji Sensitivitas Parameter (Multi-Seed) &amp; Wilcoxon Signed-Rank
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sensitivityResult && (
              <button
                type="button"
                onClick={handleExportSensitivityCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:border-orange-700 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Sensitivitas CSV
              </button>
            )}
            {isRunningSensitivity ? (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                Hentikan Uji
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusyOther || isRunningBoth}
                onClick={() => {
                  const seeds = seedCount === 5 ? [11, 22, 33, 44, 55] : [11, 22, 33];
                  onRunSensitivity({
                    seeds,
                    gaParam: gaSweepParam,
                    saParam: saSweepParam,
                    maxEvalsPerSeed: evalBudgetSens,
                    useStage2: sensUseStage2,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-700 hover:bg-orange-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Jalankan Uji Sensitivitas
              </button>
            )}
          </div>
        </div>

        <div className="px-5 sm:px-6 py-4 space-y-5">
          {/* Kontrol Parameter Sweep */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jumlah Replikasi Seed
              </label>
              <select
                disabled={isRunningSensitivity}
                value={seedCount}
                onChange={(e) => setSeedCount(Number(e.target.value) as 3 | 5)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
              >
                <option value={5}>5 Seed (11..55)</option>
                <option value={3}>3 Seed (11..33 — Cepat)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Parameter Uji GA
              </label>
              <select
                disabled={isRunningSensitivity}
                value={gaSweepParam}
                onChange={(e) => setGaSweepParam(e.target.value as GaSweepParam)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
              >
                <option value="mutationRate">Mutation Rate (P_m)</option>
                <option value="popSize">Ukuran Populasi (N_pop)</option>
                <option value="crossoverRate">Crossover Rate (P_c)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Parameter Uji SA
              </label>
              <select
                disabled={isRunningSensitivity}
                value={saSweepParam}
                onChange={(e) => setSaSweepParam(e.target.value as SaSweepParam)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
              >
                <option value="alpha">Laju Pendinginan (α)</option>
                <option value="t0">Suhu Awal (T₀)</option>
                <option value="moveScheme">Skema Move</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Budget Evaluasi / Seed
              </label>
              <select
                disabled={isRunningSensitivity}
                value={evalBudgetSens}
                onChange={(e) => setEvalBudgetSens(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
              >
                <option value={150}>150 eval (Cepat)</option>
                <option value={200}>200 eval (Standar)</option>
                <option value={350}>350 eval (Mendalam)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={isRunningSensitivity}
                checked={sensUseStage2}
                onChange={(e) => setSensUseStage2(e.target.checked)}
                className="accent-orange-700"
              />
              Sertakan Tahap 2
            </label>
          </div>

          {isRunningSensitivity && sensitivityProgress && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-slate-700 tabular-nums">
                <span>Menjalankan: {sensitivityProgress.label}</span>
                <span>
                  {sensitivityProgress.done} / {sensitivityProgress.total} run
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-orange-700 transition-all duration-150"
                  style={{
                    width: `${Math.round(
                      (sensitivityProgress.done / Math.max(1, sensitivityProgress.total)) * 100,
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {sensitivityResult && (
            <div className="space-y-6 pt-2">
              {/* Hasil Uji Wilcoxon Signed-Rank + Boxplot */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 space-y-3">
                  <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-orange-800">
                      Uji Wilcoxon Signed-Rank (Default GA vs SA)
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-white rounded-lg p-2.5 border border-orange-200">
                        <div className="text-slate-600">Mean RSS GA</div>
                        <div className="text-base font-bold text-orange-700 tabular-nums">
                          {sensitivityResult.defaultGaMeanRss.toFixed(2)}
                        </div>
                      </div>
                      <div className="bg-white rounded-lg p-2.5 border border-orange-200">
                        <div className="text-slate-600">Mean RSS SA</div>
                        <div className="text-base font-bold text-teal-800 tabular-nums">
                          {sensitivityResult.defaultSaMeanRss.toFixed(2)}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs text-slate-800 space-y-1 pt-1 tabular-nums">
                      <div>
                        Statistik W = <strong>{sensitivityResult.wilcoxonGaVsSa.statW.toFixed(1)}</strong>{' '}
                        • p-value (dua sisi) ={' '}
                        <strong>{sensitivityResult.wilcoxonGaVsSa.pValue.toFixed(4)}</strong>
                      </div>
                      <div>
                        Kesimpulan:{' '}
                        <strong>
                          {sensitivityResult.wilcoxonGaVsSa.pValue < 0.05
                            ? `Berbeda signifikan pada α=0.05 (Unggul: ${
                                sensitivityResult.wilcoxonGaVsSa.winner === 'A' ? 'PLS-GAS' : 'PLS-SA'
                              })`
                            : 'Tidak berbeda signifikan antar metode (kinerja stabil & sebanding)'}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Boxplot Stabilitas SVG */}
                <div className="lg:col-span-7 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Boxplot Stabilitas Total RSS ({sensitivityResult.config.seeds.length} Seed)
                    </span>
                    <button
                      type="button"
                      onClick={() => downloadSvgAsPng(boxSvgRef.current, 'boxplot-sensitivitas.png')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:border-orange-700 cursor-pointer"
                    >
                      <ImageIcon className="w-3 h-3" />
                      PNG
                    </button>
                  </div>

                  {(() => {
                    const scs = sensitivityResult.scenarios;
                    const w = 540;
                    const h = 210;
                    const padL = 50;
                    const padR = 14;
                    const padT = 18;
                    const padB = 34;
                    const pW = w - padL - padR;
                    const pH = h - padT - padB;

                    const allV = scs.flatMap((s) => [s.rssStats.min, s.rssStats.max]);
                    const minY = Math.min(...allV) * 0.97;
                    const maxY = Math.max(...allV) * 1.03;
                    const my = (v: number) =>
                      padT + pH - ((v - minY) / Math.max(1e-6, maxY - minY)) * pH;
                    const slotW = pW / scs.length;

                    return (
                      <svg
                        ref={boxSvgRef}
                        viewBox={`0 0 ${w} ${h}`}
                        className="w-full h-auto bg-white rounded-xl border border-slate-200"
                      >
                        {[0, 0.5, 1].map((frac) => {
                          const y = padT + pH - frac * pH;
                          const tick = minY + frac * (maxY - minY);
                          return (
                            <g key={frac}>
                              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                              <text
                                x={padL - 6}
                                y={y + 4}
                                textAnchor="end"
                                fill="#475569"
                                fontSize="10.5"
                                fontFamily="system-ui, sans-serif"
                              >
                                {tick.toFixed(0)}
                              </text>
                            </g>
                          );
                        })}

                        {scs.map((sc, idx) => {
                          const cx = padL + (idx + 0.5) * slotW;
                          const st = sc.rssStats;
                          const color = sc.method === 'ga' ? '#C2410C' : '#0F766E';
                          const fill = sc.method === 'ga' ? '#FFEDD5' : '#CCFBF1';
                          const yMin = my(st.min);
                          const yMax = my(st.max);
                          const yQ1 = my(st.q1);
                          const yQ3 = my(st.q3);
                          const yMed = my(st.median);

                          return (
                            <g key={`${sc.method}-${sc.valueLabel}`}>
                              <line x1={cx} y1={yMax} x2={cx} y2={yMin} stroke={color} strokeWidth="1.6" />
                              <line x1={cx - 8} y1={yMax} x2={cx + 8} y2={yMax} stroke={color} strokeWidth="1.6" />
                              <line x1={cx - 8} y1={yMin} x2={cx + 8} y2={yMin} stroke={color} strokeWidth="1.6" />
                              <rect
                                x={cx - 14}
                                y={Math.min(yQ3, yQ1)}
                                width="28"
                                height={Math.max(4, Math.abs(yQ1 - yQ3))}
                                fill={fill}
                                stroke={color}
                                strokeWidth="1.8"
                                rx="2"
                              />
                              <line
                                x1={cx - 14}
                                y1={yMed}
                                x2={cx + 14}
                                y2={yMed}
                                stroke={color}
                                strokeWidth="2.5"
                              />
                              <text
                                x={cx}
                                y={h - 10}
                                textAnchor="middle"
                                fill="#0F172A"
                                fontSize="10"
                                fontWeight={sc.isDefault ? '700' : '500'}
                                fontFamily="system-ui, sans-serif"
                              >
                                {sc.valueLabel.replace('Adaptive Block', 'AdaptBlk')}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                </div>
              </div>

              {/* Tabel Ringkasan Sensitivitas */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="py-2 px-3 font-semibold">Metode</th>
                      <th className="py-2 px-3 font-semibold">Skenario Parameter</th>
                      <th className="py-2 px-3 font-semibold text-right">Mean Total RSS</th>
                      <th className="py-2 px-3 font-semibold text-right">SD RSS</th>
                      <th className="py-2 px-3 font-semibold text-right">Min – Max RSS</th>
                      <th className="py-2 px-3 font-semibold text-right">Mean R²_w</th>
                      <th className="py-2 px-3 font-semibold text-right">Mean Runtime</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sensitivityResult.scenarios.map((sc) => (
                      <tr
                        key={`${sc.method}-${sc.valueLabel}`}
                        className={sc.isDefault ? 'bg-orange-50/50 font-semibold' : ''}
                      >
                        <td className="py-2 px-3 font-bold text-slate-900">
                          {sc.method === 'ga' ? 'PLS-GAS (GA)' : 'PLS-SA (SA)'}
                        </td>
                        <td className="py-2 px-3 text-slate-800">
                          {sc.valueLabel}{' '}
                          {sc.isDefault && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-orange-100 text-orange-900">
                              Default
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                          {sc.rssStats.mean.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                          {sc.rssStats.sd.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-600">
                          {sc.rssStats.min.toFixed(1)} – {sc.rssStats.max.toFixed(1)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-orange-800">
                          {sc.r2Stats.mean.toFixed(4)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                          {sc.meanRuntimeMs.toFixed(1)} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
