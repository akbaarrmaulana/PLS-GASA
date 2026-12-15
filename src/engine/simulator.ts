import { standardizeVector } from './matrix';
import { SeededRandom } from './prng';
import type { DatasetTable, PlsModelSpec } from './types';

/** Spesifikasi model PLS-SEM standar untuk Data Simulasi (4 konstruk, 12 indikator). */
export const SIM_MODEL_SPEC: PlsModelSpec = {
  constructs: [
    { id: 'X1', name: 'X1', mode: 'A', indicators: ['x1_1', 'x1_2', 'x1_3'] },
    { id: 'X2', name: 'X2', mode: 'A', indicators: ['x2_1', 'x2_2', 'x2_3'] },
    { id: 'M', name: 'M', mode: 'A', indicators: ['m_1', 'm_2', 'm_3'] },
    { id: 'Y', name: 'Y', mode: 'A', indicators: ['y_1', 'y_2', 'y_3'] },
  ],
  paths: [
    { from: 'X1', to: 'M' },
    { from: 'X2', to: 'M' },
    { from: 'X1', to: 'Y' },
    { from: 'M', to: 'Y' },
  ],
};

/** Spesifikasi model ECSI (mobi, Tenenhaus dkk., 2005: 7 konstruk, 24 indikator). */
export const ECSI_MODEL_SPEC: PlsModelSpec = {
  constructs: [
    { id: 'IMAG', name: 'IMAG', mode: 'A', indicators: ['IMAG1', 'IMAG2', 'IMAG3', 'IMAG4', 'IMAG5'] },
    { id: 'CUEX', name: 'CUEX', mode: 'A', indicators: ['CUEX1', 'CUEX2', 'CUEX3'] },
    {
      id: 'PERQ',
      name: 'PERQ',
      mode: 'A',
      indicators: ['PERQ1', 'PERQ2', 'PERQ3', 'PERQ4', 'PERQ5', 'PERQ6', 'PERQ7'],
    },
    { id: 'PERV', name: 'PERV', mode: 'A', indicators: ['PERV1', 'PERV2'] },
    { id: 'CUSA', name: 'CUSA', mode: 'A', indicators: ['CUSA1', 'CUSA2', 'CUSA3'] },
    { id: 'CUSCO', name: 'CUSCO', mode: 'A', indicators: ['CUSCO'] },
    { id: 'CUSL', name: 'CUSL', mode: 'A', indicators: ['CUSL1', 'CUSL2', 'CUSL3'] },
  ],
  paths: [
    { from: 'IMAG', to: 'CUEX' },
    { from: 'IMAG', to: 'CUSA' },
    { from: 'IMAG', to: 'CUSL' },
    { from: 'CUEX', to: 'PERQ' },
    { from: 'CUEX', to: 'PERV' },
    { from: 'CUEX', to: 'CUSA' },
    { from: 'PERQ', to: 'PERV' },
    { from: 'PERQ', to: 'CUSA' },
    { from: 'PERV', to: 'CUSA' },
    { from: 'CUSA', to: 'CUSCO' },
    { from: 'CUSA', to: 'CUSL' },
    { from: 'CUSCO', to: 'CUSL' },
  ],
};

/** Spesifikasi model TBC Jawa Timur (Ibrahim, 2025: 5 konstruk, 38 kab/kota). */
export const TBC_JATIM_MODEL_SPEC: PlsModelSpec = {
  constructs: [
    { id: 'DS', name: 'Det. Sosial', mode: 'A', indicators: ['ds_1', 'ds_2', 'ds_3'] },
    { id: 'PM', name: 'Perilaku Masy.', mode: 'A', indicators: ['pm_1', 'pm_2', 'pm_3'] },
    { id: 'KL', name: 'Kes. Lingkungan', mode: 'A', indicators: ['kl_1', 'kl_2', 'kl_3'] },
    { id: 'AL', name: 'Akses Layanan', mode: 'A', indicators: ['al_1', 'al_2', 'al_3'] },
    { id: 'TB', name: 'Insidensi TBC', mode: 'A', indicators: ['tb_1', 'tb_2'] },
  ],
  paths: [
    { from: 'Det. Sosial', to: 'Perilaku Masy.' },
    { from: 'Det. Sosial', to: 'Kes. Lingkungan' },
    { from: 'Det. Sosial', to: 'Insidensi TBC' },
    { from: 'Perilaku Masy.', to: 'Insidensi TBC' },
    { from: 'Kes. Lingkungan', to: 'Insidensi TBC' },
    { from: 'Akses Layanan', to: 'Insidensi TBC' },
  ],
};

export interface SimulationConfig {
  nTotal?: number;
  kSegments?: 2 | 3;
  structNoise?: number;
  measNoise?: number;
  seed?: number;
}

/**
 * Generator data simulasi PLS-SEM multi-segmen (K = 2 atau K = 3)
 * dengan ground truth keanggotaan segmen dan koefisien jalur yang berbeda jelas.
 */
export function generateSimulationData(config: SimulationConfig = {}): DatasetTable {
  const nTotal = config.nTotal ?? 200;
  const kSegments = config.kSegments ?? 2;
  const structNoise = config.structNoise ?? 0.25;
  const measNoise = config.measNoise ?? 0.35;
  const rng = new SeededRandom(config.seed ?? 42);

  const truePaths: Record<number, Record<string, number>> =
    kSegments === 2
      ? {
          0: { 'X1->M': 0.75, 'X2->M': 0.1, 'X1->Y': 0.1, 'M->Y': 0.75 },
          1: { 'X1->M': 0.1, 'X2->M': 0.75, 'X1->Y': 0.7, 'M->Y': 0.15 },
        }
      : {
          0: { 'X1->M': 0.75, 'X2->M': 0.1, 'X1->Y': 0.1, 'M->Y': 0.75 },
          1: { 'X1->M': 0.1, 'X2->M': 0.75, 'X1->Y': 0.7, 'M->Y': 0.15 },
          2: { 'X1->M': 0.45, 'X2->M': 0.45, 'X1->Y': 0.45, 'M->Y': 0.45 },
        };

  const proportions = kSegments === 2 ? [0.6, 0.4] : [0.4, 0.35, 0.25];
  const segLabels: number[] = [];
  for (let g = 0; g < kSegments; g++) {
    const count =
      g < kSegments - 1 ? Math.round(nTotal * proportions[g]) : nTotal - segLabels.length;
    for (let i = 0; i < count; i++) segLabels.push(g);
  }
  rng.shuffle(segLabels);

  const X1 = Array.from({ length: nTotal }, () => rng.randn());
  const X2 = Array.from({ length: nTotal }, () => rng.randn());
  const M = new Array<number>(nTotal);
  const Y = new Array<number>(nTotal);

  for (let i = 0; i < nTotal; i++) {
    const b = truePaths[segLabels[i]];
    M[i] = b['X1->M'] * X1[i] + b['X2->M'] * X2[i] + rng.randn() * structNoise;
    Y[i] = b['X1->Y'] * X1[i] + b['M->Y'] * M[i] + rng.randn() * structNoise;
  }

  const latents: Record<string, number[]> = {
    X1: standardizeVector(X1),
    X2: standardizeVector(X2),
    M: standardizeVector(M),
    Y: standardizeVector(Y),
  };

  const trueLoadings = [0.85, 0.8, 0.78];
  const columns = SIM_MODEL_SPEC.constructs.flatMap((c) => c.indicators);
  const rows: Record<string, number | string>[] = Array.from({ length: nTotal }, () => ({}));

  for (const c of SIM_MODEL_SPEC.constructs) {
    const lv = latents[c.name];
    c.indicators.forEach((ind, idx) => {
      const lam = trueLoadings[idx] ?? 0.8;
      for (let i = 0; i < nTotal; i++) {
        rows[i][ind] = Number((lam * lv[i] + rng.randn() * measNoise).toFixed(5));
      }
    });
  }

  return {
    columns,
    rows,
    trueSegments: segLabels,
    truePaths,
  };
}
