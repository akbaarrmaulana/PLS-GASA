import { alignPartitionLabels } from './hungarian';
import { mean, stdSample } from './matrix';
import {
  computeAri,
  computeSimulationMetrics,
  wilcoxonSignedRankTest,
  type WilcoxonResult,
} from './metrics';
import { buildInitialPartition } from './partitionUtils';
import { runPlsGas } from './plsGas';
import { runPlsSa } from './plsSa';
import { evaluatePartition } from './plsSem';
import { SeededRandom } from './prng';
import type {
  GaConfig,
  ObjectiveMode,
  PartitionEvalResult,
  PlsModelSpec,
  PlsResult,
  SaConfig,
  SharedOptConfig,
  SimulationAccuracyMetrics,
} from './types';

export interface BaselineRunResult {
  method: 'kmeans' | 'ward';
  label: string;
  partition: number[];
  evalRes: PartitionEvalResult;
  runtimeMs: number;
  simMetrics: SimulationAccuracyMetrics | null;
}

export interface MethodComparisonRow {
  id: 'aggregate' | 'kmeans' | 'ward' | 'ga' | 'sa';
  label: string;
  valid: boolean;
  counts: number[];
  totalRss: number;
  outerRss: number;
  innerRss: number;
  r2Weighted: number;
  deltaR2: number;
  gofWeighted: number;
  srmrWeighted: number;
  runtimeMs: number;
  ari: number | null;
  hitRate: number | null;
  pathRmse: number | null;
}

export interface ContingencyAgreement {
  ari: number;
  agreementRate: number;
  mappingSaToGa: number[];
  alignedSa: number[];
  matrix: number[][];
}

export interface BoxplotStats {
  mean: number;
  sd: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
}

export interface SensitivityScenarioResult {
  method: 'ga' | 'sa';
  paramName: string;
  valueLabel: string;
  isDefault: boolean;
  rssValues: number[];
  r2Values: number[];
  runtimesMs: number[];
  rssStats: BoxplotStats;
  r2Stats: BoxplotStats;
  meanRuntimeMs: number;
}

export type GaSweepParam = 'mutationRate' | 'popSize' | 'crossoverRate';
export type SaSweepParam = 'alpha' | 't0' | 'moveScheme';

export interface SensitivitySuiteConfig {
  seeds: number[];
  gaParam: GaSweepParam;
  saParam: SaSweepParam;
  maxEvalsPerSeed: number;
  useStage2: boolean;
}

export interface SensitivitySuiteResult {
  config: SensitivitySuiteConfig;
  scenarios: SensitivityScenarioResult[];
  wilcoxonGaVsSa: WilcoxonResult;
  defaultGaMeanRss: number;
  defaultSaMeanRss: number;
  totalRuntimeMs: number;
}

/**
 * Menjalankan metode pembanding klasik (K-Means atau Ward Clustering) pada ruang fitur
 * gradien struktural dengan batas kSegments dan nMin yang identik.
 */
export function runBaselineMethod(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  baseResult: PlsResult,
  method: 'kmeans' | 'ward',
  kSegments: number,
  nMin: number,
  objMode: ObjectiveMode,
  seed = 42,
  trueSegments?: number[],
  truePaths?: Record<number, Record<string, number>>,
): BaselineRunResult {
  const t0 = performance.now();
  const rng = new SeededRandom(seed);
  const partition = buildInitialPartition(rows, spec, baseResult, kSegments, nMin, method, rng);
  const evalRes = evaluatePartition(rows, partition, kSegments, nMin, spec, objMode);
  const runtimeMs = performance.now() - t0;
  const simMetrics = computeSimulationMetrics(partition, evalRes, kSegments, trueSegments, truePaths);

  return {
    method,
    label: method === 'kmeans' ? 'K-Means Clustering' : 'Ward Hierarchical',
    partition,
    evalRes,
    runtimeMs,
    simMetrics,
  };
}

/**
 * Menghitung kesepakatan partisi antara GA (referensi) dan SA (diselaraskan dengan Hungarian).
 */
export function computeContingencyMatrix(
  labelsGa: number[],
  labelsSa: number[],
  k: number,
): ContingencyAgreement {
  const { aligned, mapping } = alignPartitionLabels(labelsGa, labelsSa, k);
  const n = Math.min(labelsGa.length, aligned.length);
  const matrix: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  let matches = 0;

  for (let i = 0; i < n; i++) {
    const gGa = labelsGa[i];
    const gSa = aligned[i];
    if (gGa >= 0 && gGa < k && gSa >= 0 && gSa < k) {
      matrix[gGa][gSa]++;
      if (gGa === gSa) matches++;
    }
  }

  return {
    ari: computeAri(labelsGa, labelsSa),
    agreementRate: n > 0 ? matches / n : 0,
    mappingSaToGa: mapping,
    alignedSa: aligned,
    matrix,
  };
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

/**
 * Menghitung statistik ringkasan boxplot (mean, SD, min, Q1, median, Q3, max).
 */
export function computeBoxplotStats(values: number[]): BoxplotStats {
  if (values.length === 0) {
    return { mean: 0, sd: 0, min: 0, q1: 0, median: 0, q3: 0, max: 0 };
  }
  const sorted = values.slice().sort((a, b) => a - b);
  return {
    mean: mean(values),
    sd: values.length > 1 ? stdSample(values) : 0,
    min: sorted[0],
    q1: quantileSorted(sorted, 0.25),
    median: quantileSorted(sorted, 0.5),
    q3: quantileSorted(sorted, 0.75),
    max: sorted[sorted.length - 1],
  };
}

/**
 * Menjalankan uji sensitivitas one-at-a-time untuk GA dan SA lintas beberapa seed,
 * lalu melakukan uji Wilcoxon Signed-Rank pada skenario default GA vs SA.
 */
export function runSensitivitySuite(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  baseResult: PlsResult,
  sharedConfig: SharedOptConfig,
  gaParams: Omit<GaConfig, keyof SharedOptConfig>,
  saParams: Omit<SaConfig, keyof SharedOptConfig>,
  suiteConfig: SensitivitySuiteConfig,
  onProgress?: (done: number, total: number, label: string) => void,
): SensitivitySuiteResult {
  const tStart = performance.now();

  const gaCandidates: { label: string; isDefault: boolean; patch: Partial<GaConfig> }[] =
    suiteConfig.gaParam === 'mutationRate'
      ? [0.02, 0.05, 0.1].map((v) => ({
          label: `P_m = ${v}`,
          isDefault: Math.abs(v - 0.05) < 1e-6,
          patch: { mutationRate: v },
        }))
      : suiteConfig.gaParam === 'popSize'
        ? [10, 20, 30].map((v) => ({
            label: `N_pop = ${v}`,
            isDefault: v === 20,
            patch: { popSize: v },
          }))
        : [0.65, 0.85, 0.95].map((v) => ({
            label: `P_c = ${v}`,
            isDefault: Math.abs(v - 0.85) < 1e-6,
            patch: { crossoverRate: v },
          }));

  const saCandidates: { label: string; isDefault: boolean; patch: Partial<SaConfig> }[] =
    suiteConfig.saParam === 'alpha'
      ? [0.96, 0.985, 0.993].map((v) => ({
          label: `α = ${v}`,
          isDefault: Math.abs(v - 0.985) < 1e-6,
          patch: { alpha: v },
        }))
      : suiteConfig.saParam === 't0'
        ? [4, 10, 20].map((v) => ({
            label: `T₀ = ${v}`,
            isDefault: v === 10,
            patch: { t0: v },
          }))
        : (['single', 'adaptive_block', 'swap'] as const).map((v) => ({
            label: v === 'adaptive_block' ? 'Adaptive Block' : v === 'single' ? 'Single-Point' : 'Swap',
            isDefault: v === 'adaptive_block',
            patch: { moveScheme: v },
          }));

  const totalRuns = (gaCandidates.length + saCandidates.length) * suiteConfig.seeds.length;
  let completedRuns = 0;
  const scenarios: SensitivityScenarioResult[] = [];

  for (const cand of gaCandidates) {
    const rssValues: number[] = [];
    const r2Values: number[] = [];
    const runtimesMs: number[] = [];

    for (const s of suiteConfig.seeds) {
      const cfg: GaConfig = {
        ...sharedConfig,
        ...gaParams,
        ...cand.patch,
        maxEvals: suiteConfig.maxEvalsPerSeed,
        seed: s,
        useStage2: suiteConfig.useStage2,
      };
      const res = runPlsGas(rows, spec, baseResult, cfg);
      rssValues.push(res.bestEval.totalRss);
      r2Values.push(res.bestEval.r2Weighted);
      runtimesMs.push(res.runtimeMs);
      completedRuns++;
      onProgress?.(completedRuns, totalRuns, `GA ${cand.label} (seed ${s})`);
    }

    scenarios.push({
      method: 'ga',
      paramName: suiteConfig.gaParam,
      valueLabel: cand.label,
      isDefault: cand.isDefault,
      rssValues,
      r2Values,
      runtimesMs,
      rssStats: computeBoxplotStats(rssValues),
      r2Stats: computeBoxplotStats(r2Values),
      meanRuntimeMs: mean(runtimesMs),
    });
  }

  for (const cand of saCandidates) {
    const rssValues: number[] = [];
    const r2Values: number[] = [];
    const runtimesMs: number[] = [];

    for (const s of suiteConfig.seeds) {
      const cfg: SaConfig = {
        ...sharedConfig,
        ...saParams,
        ...cand.patch,
        maxEvals: suiteConfig.maxEvalsPerSeed,
        seed: s,
        useStage2: suiteConfig.useStage2,
      };
      const res = runPlsSa(rows, spec, baseResult, cfg);
      rssValues.push(res.bestEval.totalRss);
      r2Values.push(res.bestEval.r2Weighted);
      runtimesMs.push(res.runtimeMs);
      completedRuns++;
      onProgress?.(completedRuns, totalRuns, `SA ${cand.label} (seed ${s})`);
    }

    scenarios.push({
      method: 'sa',
      paramName: suiteConfig.saParam,
      valueLabel: cand.label,
      isDefault: cand.isDefault,
      rssValues,
      r2Values,
      runtimesMs,
      rssStats: computeBoxplotStats(rssValues),
      r2Stats: computeBoxplotStats(r2Values),
      meanRuntimeMs: mean(runtimesMs),
    });
  }

  const defGa =
    scenarios.find((s) => s.method === 'ga' && s.isDefault) ??
    scenarios.find((s) => s.method === 'ga')!;
  const defSa =
    scenarios.find((s) => s.method === 'sa' && s.isDefault) ??
    scenarios.find((s) => s.method === 'sa')!;

  const wilcoxonGaVsSa = wilcoxonSignedRankTest(defGa.rssValues, defSa.rssValues);

  return {
    config: suiteConfig,
    scenarios,
    wilcoxonGaVsSa,
    defaultGaMeanRss: defGa.rssStats.mean,
    defaultSaMeanRss: defSa.rssStats.mean,
    totalRuntimeMs: performance.now() - tStart,
  };
}
