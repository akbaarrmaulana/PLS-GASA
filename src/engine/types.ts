/**
 * Definisi tipe data inti untuk mesin PLS-SEM dan segmentasi metaheuristik.
 */

export type MeasurementMode = 'A' | 'B';

export interface ConstructSpec {
  id: string;
  name: string;
  mode: MeasurementMode; // 'A' = Reflektif, 'B' = Formatif
  indicators: string[];
}

export interface StructuralPath {
  from: string;
  to: string;
}

export interface PlsModelSpec {
  constructs: ConstructSpec[];
  paths: StructuralPath[];
}

export interface DatasetTable {
  columns: string[];
  rows: Record<string, number | string>[];
  idColumn?: string;
  trueSegments?: number[];
  truePaths?: Record<number, Record<string, number>>;
}

export interface PlsOptions {
  maxIter?: number;
  tol?: number;
}

export interface PlsResult {
  n: number;
  constructNames: string[];
  modelType: 'Mode A' | 'Mode B' | 'Mixed';
  weights: Record<string, number[]>;
  loadings: Record<string, number[]>;
  /** Skor variabel laten terstandardisasi (N x M) dengan urutan sesuai constructNames */
  scores: number[][];
  /** Koefisien jalur terstandardisasi dengan kunci "Sumber->Tujuan" */
  paths: Record<string, number>;
  /** Effect size f^2 untuk setiap jalur struktural */
  f2: Record<string, number>;
  r2: Record<string, number>;
  r2Adj: Record<string, number>;
  meanR2: number;
  /** Cronbach's alpha (hanya untuk konstruk Mode A; NaN untuk Mode B) */
  cronbachAlpha: Record<string, number>;
  /** Average Variance Extracted (Mode A; NaN untuk Mode B) */
  ave: Record<string, number>;
  /** Composite Reliability rho_c (Mode A; NaN untuk Mode B) */
  cr: Record<string, number>;
  /** Variance Inflation Factor per indikator (penting untuk evaluasi kolinearitas Mode B) */
  vif: Record<string, number[]>;
  /** Matriks Fornell-Larcker: diagonal = sqrt(AVE), off-diagonal = korelasi antar konstruk */
  fornellLarcker: number[][];
  /** Cross-loadings: korelasi antara setiap indikator dan seluruh konstruk */
  crossLoadings: Record<string, Record<string, number>>;
  residuals: Record<string, number[]>;
  yHat: Record<string, number[]>;
  outerRss: number;
  innerRss: number;
  totalRss: number;
  gof: number;
  srmr: number;
  converged: boolean;
  iterations: number;
}

export interface BootstrapPathRow {
  path: string;
  from: string;
  to: string;
  betaOriginal: number;
  bootMean: number;
  bootSe: number;
  tStat: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
  sig: '***' | '**' | '*' | 'ns';
  significant: boolean;
}

export interface BootstrapOuterRow {
  construct: string;
  indicator: string;
  mode: MeasurementMode;
  loading: number;
  weight: number;
  bootSe: number;
  tStat: number;
  pValue: number;
  sig: '***' | '**' | '*' | 'ns' | '—';
  isSingleIndicator: boolean;
}

export interface BootstrapFullResult {
  paths: BootstrapPathRow[];
  outer: Record<string, BootstrapOuterRow[]>;
}

export interface ColumnStats {
  column: string;
  count: number;
  missing: number;
  mean: number;
  sd: number;
  min: number;
  max: number;
  skewness: number;
  isNumeric: boolean;
  zeroVariance: boolean;
}

export interface PreprocessOptions {
  idColumn?: string;
  missingStrategy: 'drop' | 'mean';
}

export interface PreprocessResult {
  rows: Record<string, number | string>[];
  droppedCount: number;
  imputedCount: number;
  zeroVarianceCols: string[];
}

export interface ModelValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  exogenous: string[];
  endogenous: string[];
  modelType: 'Mode A' | 'Mode B' | 'Mixed';
  recommendedNMin: number;
}

export interface ResidualBin {
  binStart: number;
  binEnd: number;
  binCenter: number;
  count: number;
  normalDensity: number;
}

export interface EndogenousResidualDiag {
  construct: string;
  residuals: number[];
  yHat: number[];
  r2: number;
  skewness: number;
  excessKurtosis: number;
  bimodalityCoef: number;
  jbStat: number;
  jbP: number;
  bpStat: number;
  bpP: number;
  flagged: boolean;
  reasons: string[];
  histogram: ResidualBin[];
}

export interface PreScreenRow {
  k: number;
  method: 'Aggregate' | 'K-Means' | 'Ward';
  valid: boolean;
  totalRss: number;
  innerRss: number;
  r2Weighted: number;
  deltaR2: number;
  gofWeighted: number;
  aic3: number;
  caic: number;
  bic: number;
  vrc: number;
  silhouette: number;
  minSegSize: number;
  counts: number[];
}

export interface HeterogeneityDiagnosticResult {
  endogenous: EndogenousResidualDiag[];
  meanAve: number;
  meanR2: number;
  cancellationSuspected: boolean;
  preScreening: PreScreenRow[];
  recommendedK: number;
  severity: 'homogen' | 'sedang' | 'kuat';
  summaryText: string;
  flags: string[];
}

export type ObjectiveMode = 'total_rss' | 'inner_rss';

export interface PartitionEvalResult {
  obj: number;
  totalRss: number;
  outerRss: number;
  innerRss: number;
  r2Weighted: number;
  gofWeighted: number;
  srmrWeighted: number;
  counts: number[];
  segments: Record<number, PlsResult>;
  valid: boolean;
}

export type InitPartitionMode = 'random' | 'kmeans' | 'ward';
export type SaMoveScheme = 'single' | 'adaptive_block' | 'swap';

export interface SharedOptConfig {
  kSegments: number;
  nMin: number;
  objMode: ObjectiveMode;
  initMode: InitPartitionMode;
  maxEvals: number;
  seed: number;
}

export interface GaConfig extends SharedOptConfig {
  popSize: number;
  crossoverRate: number;
  mutationRate: number;
  elitismCount: number;
  stagnationLimit: number;
  useStage2: boolean;
}

export interface SaConfig extends SharedOptConfig {
  t0: number;
  alpha: number;
  tMin: number;
  moveScheme: SaMoveScheme;
  stagnationLimit: number;
  useStage2: boolean;
}

export interface SimulationAccuracyMetrics {
  ari: number;
  hitRate: number;
  pathRmse: number;
  alignedPartition: number[];
  mapping: number[];
}

export interface GaHistoryPoint {
  evals: number;
  generation: number;
  bestObj: number;
  meanObj: number;
  stage: 1 | 2;
}

export interface SaHistoryPoint {
  evals: number;
  currentObj: number;
  bestObj: number;
  temp: number;
  accepted: boolean;
  uphill: boolean;
  stage: 1 | 2;
}

export interface GaRunResult {
  method: 'ga';
  config: GaConfig;
  bestPartition: number[];
  bestEval: PartitionEvalResult;
  history: GaHistoryPoint[];
  stage1EndEval: number;
  totalEvals: number;
  generations: number;
  runtimeMs: number;
  simMetrics: SimulationAccuracyMetrics | null;
}

export interface SaRunResult {
  method: 'sa';
  config: SaConfig;
  bestPartition: number[];
  bestEval: PartitionEvalResult;
  history: SaHistoryPoint[];
  stage1EndEval: number;
  totalEvals: number;
  acceptedCount: number;
  uphillAcceptedCount: number;
  uphillTrialsCount: number;
  acceptanceRate: number;
  uphillRate: number;
  finalTemp: number;
  runtimeMs: number;
  simMetrics: SimulationAccuracyMetrics | null;
}

export interface WorkerProgressPayload {
  evals: number;
  maxEvals: number;
  bestObj: number;
  currentOrMeanObj: number;
  temp?: number;
  stage: 1 | 2;
}
