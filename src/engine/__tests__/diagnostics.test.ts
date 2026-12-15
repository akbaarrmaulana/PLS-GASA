import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import {
  computeCalinskiHarabasz,
  computeSilhouette,
  kMeansClustering,
  wardClustering,
} from '../baselines';
import {
  computeDescriptiveStats,
  detectColumnTypes,
  preprocessDataset,
  validateModelSpec,
} from '../dataPrep';
import { runHeterogeneityDiagnostics } from '../diagnostics';
import { bootstrapPlsFull, estimatePls } from '../plsSem';
import { SeededRandom } from '../prng';
import { ECSI_MODEL_SPEC, SIM_MODEL_SPEC, TBC_JATIM_MODEL_SPEC, generateSimulationData } from '../simulator';
import type { PlsModelSpec } from '../types';

function loadCsv(relPath: string): Record<string, number | string>[] {
  const fullPath = resolve(process.cwd(), relPath);
  const text = readFileSync(fullPath, 'utf-8');
  return Papa.parse<Record<string, number | string>>(text, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  }).data;
}

describe('Data Prep, Validasi DAG, Clustering, & Diagnostik Heterogenitas', () => {
  it('detectColumnTypes, computeDescriptiveStats, dan preprocessDataset menangani missing value', () => {
    const tbcRows = loadCsv('public/data/tbc_jatim_template.csv');
    const cols = Object.keys(tbcRows[0]);
    const types = detectColumnTypes(cols, tbcRows);
    expect(types.categoricalColumns).toContain('kab_kota');
    expect(types.numericColumns).toHaveLength(14);

    // Uji model TBC Jatim valid pada data TBC Jatim
    const valTbc = validateModelSpec(TBC_JATIM_MODEL_SPEC, types.numericColumns, tbcRows.length);
    expect(valTbc.valid).toBe(true);
    expect(valTbc.modelType).toBe('Mode A');

    // Simulasi missing value
    const dirtyRows: Record<string, number | string>[] = [
      { id: 'A', x1: 1, x2: 10 },
      { id: 'B', x1: '', x2: 20 },
      { id: 'C', x1: 3, x2: 30 },
    ];
    const stats = computeDescriptiveStats(['id', 'x1', 'x2'], dirtyRows);
    expect(stats.find((s) => s.column === 'x1')?.missing).toBe(1);

    const dropRes = preprocessDataset(dirtyRows, ['x1', 'x2'], {
      idColumn: 'id',
      missingStrategy: 'drop',
    });
    expect(dropRes.droppedCount).toBe(1);
    expect(dropRes.rows).toHaveLength(2);

    const meanRes = preprocessDataset(dirtyRows, ['x1', 'x2'], {
      idColumn: 'id',
      missingStrategy: 'mean',
    });
    expect(meanRes.imputedCount).toBe(1);
    expect(meanRes.rows).toHaveLength(3);
    expect(meanRes.rows[1].x1).toBe(2);

    // Uji angka koma desimal format Indonesia/Eropa ("5,97", "86,35", "1.234,50")
    const commaRows: Record<string, number | string>[] = [
      { NAME_2: 'Pacitan', X11: '5,97', X13: '86,35', Y11: '26,1', BIG: '1.234,50' },
      { NAME_2: 'Ponorogo', X11: '7,7', X13: '90,47', Y11: 31, BIG: '2.000,25' },
    ];
    const commaTypes = detectColumnTypes(['NAME_2', 'X11', 'X13', 'Y11', 'BIG'], commaRows);
    expect(commaTypes.categoricalColumns).toEqual(['NAME_2']);
    expect(commaTypes.numericColumns).toEqual(['X11', 'X13', 'Y11', 'BIG']);

    const commaPrep = preprocessDataset(commaRows, commaTypes.numericColumns, {
      idColumn: 'NAME_2',
      missingStrategy: 'mean',
    });
    expect(commaPrep.rows[0].X11).toBeCloseTo(5.97, 6);
    expect(commaPrep.rows[0].X13).toBeCloseTo(86.35, 6);
    expect(commaPrep.rows[0].Y11).toBeCloseTo(26.1, 6);
    expect(commaPrep.rows[0].BIG).toBeCloseTo(1234.5, 6);
    expect(commaPrep.rows[1].Y11).toBe(31);
  });

  it('validateModelSpec mendeteksi siklus DAG, duplikat indikator, dan rekomendasi nMin Mode B', () => {
    const cyclicSpec: PlsModelSpec = {
      ...SIM_MODEL_SPEC,
      paths: [...SIM_MODEL_SPEC.paths, { from: 'Y', to: 'X1' }],
    };
    const cols = SIM_MODEL_SPEC.constructs.flatMap((c) => c.indicators);
    const resCyclic = validateModelSpec(cyclicSpec, cols, 200);
    expect(resCyclic.valid).toBe(false);
    expect(resCyclic.errors.some((e) => e.toLowerCase().includes('siklus'))).toBe(true);

    const dupSpec: PlsModelSpec = {
      ...SIM_MODEL_SPEC,
      constructs: SIM_MODEL_SPEC.constructs.map((c) =>
        c.name === 'X2' ? { ...c, indicators: ['x1_1', 'x2_2'] } : c,
      ),
    };
    const resDup = validateModelSpec(dupSpec, cols, 200);
    expect(resDup.valid).toBe(false);
    expect(resDup.errors.some((e) => e.includes('ganda'))).toBe(true);

    const modeBSpec: PlsModelSpec = {
      ...SIM_MODEL_SPEC,
      constructs: SIM_MODEL_SPEC.constructs.map((c) =>
        c.name === 'X1' ? { ...c, mode: 'B' } : c,
      ),
    };
    const resB = validateModelSpec(modeBSpec, cols, 200);
    expect(resB.valid).toBe(true);
    expect(resB.modelType).toBe('Mixed');
    expect(resB.recommendedNMin).toBeGreaterThanOrEqual(6);
  });

  it('bootstrapPlsFull menghasilkan p-value inner & outer serta guard indikator tunggal pada ECSI', () => {
    const ecsiRows = loadCsv('public/data/ecsi_mobi.csv');
    const base = estimatePls(ecsiRows, ECSI_MODEL_SPEC);
    const boot = bootstrapPlsFull(ecsiRows, ECSI_MODEL_SPEC, base, 50, 0.05, 42);

    expect(boot.paths).toHaveLength(12);
    expect(boot.outer['CUSCO']).toHaveLength(1);
    expect(boot.outer['CUSCO'][0].isSingleIndicator).toBe(true);
    expect(boot.outer['CUSCO'][0].sig).toBe('—');
    expect(boot.outer['IMAG'].every((r) => !r.isSingleIndicator && Number.isFinite(r.pValue))).toBe(true);
  });

  it('kMeansClustering & wardClustering deterministik serta menghasilkan klaster valid', () => {
    const pts = [
      [0, 0],
      [0.1, 0.2],
      [-0.1, -0.1],
      [5, 5],
      [5.2, 4.9],
      [4.8, 5.1],
    ];
    const km1 = kMeansClustering(pts, 2, 42, 30, 3);
    const km2 = kMeansClustering(pts, 2, 42, 30, 3);
    expect(km1).toEqual(km2);
    expect(new Set(km1).size).toBe(2);

    const ward = wardClustering(pts, 2);
    expect(new Set(ward).size).toBe(2);
    expect(computeSilhouette(pts, ward, 2)).toBeGreaterThan(0.8);
    expect(computeCalinskiHarabasz(pts, ward, 2)).toBeGreaterThan(50);
  });

  it('runHeterogeneityDiagnostics mendeteksi K=2 pada data simulasi heterogen (K-Means & Ward)', () => {
    const sim = generateSimulationData({ nTotal: 200, kSegments: 2, structNoise: 0.25, seed: 42 });
    const base = estimatePls(sim.rows, SIM_MODEL_SPEC);

    for (const method of ['kmeans', 'ward'] as const) {
      const diag = runHeterogeneityDiagnostics(sim.rows, SIM_MODEL_SPEC, base, {
        method,
        nMin: 20,
        seed: 42,
      });

      expect(diag.endogenous).toHaveLength(2);
      expect(diag.preScreening).toHaveLength(4);
      const k1 = diag.preScreening.find((r) => r.k === 1)!;
      const k2 = diag.preScreening.find((r) => r.k === 2)!;
      expect(k2.valid).toBe(true);
      expect(k2.totalRss).toBeLessThan(k1.totalRss);
      expect(k2.r2Weighted).toBeGreaterThan(k1.r2Weighted);
      expect(k2.aic3).toBeLessThan(k1.aic3);
      expect(diag.recommendedK).toBe(2);
      expect(diag.severity).toBe('kuat');
    }
  });

  it('runHeterogeneityDiagnostics tetap memilih K=1 pada data homogen sejati (tanpa false positive)', () => {
    const rng = new SeededRandom(99);
    const n = 200;
    const x1 = Array.from({ length: n }, () => rng.randn());
    const x2 = Array.from({ length: n }, () => rng.randn());
    const m = x1.map((v, i) => 0.5 * v + 0.4 * x2[i] + rng.randn() * 0.4);
    const y = x1.map((v, i) => 0.45 * v + 0.45 * m[i] + rng.randn() * 0.4);
    const homogRows = Array.from({ length: n }, (_, i) => ({
      x1_1: 0.85 * x1[i] + rng.randn() * 0.35,
      x1_2: 0.8 * x1[i] + rng.randn() * 0.35,
      x1_3: 0.78 * x1[i] + rng.randn() * 0.35,
      x2_1: 0.85 * x2[i] + rng.randn() * 0.35,
      x2_2: 0.8 * x2[i] + rng.randn() * 0.35,
      x2_3: 0.78 * x2[i] + rng.randn() * 0.35,
      m_1: 0.85 * m[i] + rng.randn() * 0.35,
      m_2: 0.8 * m[i] + rng.randn() * 0.35,
      m_3: 0.78 * m[i] + rng.randn() * 0.35,
      y_1: 0.85 * y[i] + rng.randn() * 0.35,
      y_2: 0.8 * y[i] + rng.randn() * 0.35,
      y_3: 0.78 * y[i] + rng.randn() * 0.35,
    }));

    const base = estimatePls(homogRows, SIM_MODEL_SPEC);
    const diag = runHeterogeneityDiagnostics(homogRows, SIM_MODEL_SPEC, base, {
      method: 'kmeans',
      nMin: 20,
      seed: 42,
    });

    expect(diag.recommendedK).toBe(1);
    expect(diag.severity).toBe('homogen');
  });
});
