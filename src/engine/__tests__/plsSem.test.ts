import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { bootstrapPls, estimatePls, evaluatePartition } from '../plsSem';
import { ECSI_MODEL_SPEC, SIM_MODEL_SPEC, generateSimulationData } from '../simulator';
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

describe('PLS-SEM TypeScript Engine vs R seminr', () => {
  const simRows = loadCsv('public/data/sim_data_k2.csv');
  const ecsiRows = loadCsv('public/data/ecsi_mobi.csv');

  it('cocok dengan seminr pada Simulasi Full Mode A (diff < 1e-5)', () => {
    const res = estimatePls(simRows, SIM_MODEL_SPEC, { tol: 1e-8 });

    const refPaths: Record<string, number> = {
      'X1->M': 0.5647798657,
      'X2->M': 0.3812078444,
      'X1->Y': 0.7459291837,
      'M->Y': 0.228648662,
    };
    for (const [k, v] of Object.entries(refPaths)) {
      expect(Math.abs(res.paths[k] - v)).toBeLessThan(1e-5);
    }

    expect(Math.abs(res.r2['M'] - 0.4459669043)).toBeLessThan(1e-5);
    expect(Math.abs(res.r2['Y'] - 0.7958083714)).toBeLessThan(1e-5);

    const refLoadX1 = [0.9489784855, 0.935157162, 0.93393378];
    res.loadings['X1'].forEach((val, idx) => {
      expect(Math.abs(val - refLoadX1[idx])).toBeLessThan(1e-5);
    });

    // Validasi Adj. R2, Weights, Cronbach Alpha, CR, AVE, dan VIF item terhadap R seminr
    expect(Math.abs(res.r2Adj['M'] - 0.440342)).toBeLessThan(1e-5);
    expect(Math.abs(res.r2Adj['Y'] - 0.793735)).toBeLessThan(1e-5);

    const refAllLoadings: Record<string, number[]> = {
      X1: [0.948978, 0.935157, 0.933934],
      X2: [0.946471, 0.952648, 0.949446],
      M: [0.948152, 0.952056, 0.950874],
      Y: [0.95156, 0.946999, 0.94493],
    };
    const refAllWeights: Record<string, number[]> = {
      X1: [0.353298, 0.361835, 0.349442],
      X2: [0.337641, 0.350884, 0.364595],
      M: [0.343776, 0.357386, 0.351042],
      Y: [0.361377, 0.352326, 0.34127],
    };
    for (const cname of ['X1', 'X2', 'M', 'Y']) {
      res.loadings[cname].forEach((val, idx) => {
        expect(Math.abs(val - refAllLoadings[cname][idx])).toBeLessThan(1e-5);
      });
      res.weights[cname].forEach((val, idx) => {
        expect(Math.abs(val - refAllWeights[cname][idx])).toBeLessThan(1e-5);
      });
    }

    const refAlpha: Record<string, number> = { X1: 0.933, X2: 0.945, M: 0.946, Y: 0.943 };
    const refCr: Record<string, number> = { X1: 0.957, X2: 0.965, M: 0.966, Y: 0.964 };
    const refAve: Record<string, number> = { X1: 0.882, X2: 0.902, M: 0.903, Y: 0.898 };
    for (const cname of ['X1', 'X2', 'M', 'Y']) {
      expect(Math.abs(res.cronbachAlpha[cname] - refAlpha[cname])).toBeLessThan(1e-3);
      expect(Math.abs(res.cr[cname] - refCr[cname])).toBeLessThan(1e-3);
      expect(Math.abs(res.ave[cname] - refAve[cname])).toBeLessThan(1e-3);
    }

    const refVifX1 = [4.571, 3.683, 3.76];
    res.vif['X1'].forEach((val, idx) => {
      expect(Math.abs(val - refVifX1[idx])).toBeLessThan(1e-2);
    });

    expect(res.modelType).toBe('Mode A');
    expect(res.converged).toBe(true);
  });

  it('cocok dengan seminr pada Simulasi Full Mode B (diff < 1e-5)', () => {
    const modeBSpec: PlsModelSpec = {
      ...SIM_MODEL_SPEC,
      constructs: SIM_MODEL_SPEC.constructs.map((c) => ({ ...c, mode: 'B' })),
    };
    const res = estimatePls(simRows, modeBSpec, { tol: 1e-8 });

    const refPaths: Record<string, number> = {
      'X1->M': 0.570568,
      'X2->M': 0.393787,
      'X1->Y': 0.744294,
      'M->Y': 0.23846,
    };
    for (const [k, v] of Object.entries(refPaths)) {
      expect(Math.abs(res.paths[k] - v)).toBeLessThan(1e-5);
    }
    expect(Math.abs(res.r2['M'] - 0.456003)).toBeLessThan(1e-5);
    expect(Math.abs(res.r2['Y'] - 0.805714)).toBeLessThan(1e-5);
    expect(Math.abs(res.r2Adj['M'] - 0.45048)).toBeLessThan(1e-5);
    expect(Math.abs(res.r2Adj['Y'] - 0.803742)).toBeLessThan(1e-5);

    const refWeightsX1 = [0.264037, 0.475614, 0.324185];
    res.weights['X1'].forEach((val, idx) => {
      expect(Math.abs(val - refWeightsX1[idx])).toBeLessThan(1e-5);
    });
    expect(res.modelType).toBe('Mode B');
  });

  it('cocok dengan seminr pada Simulasi Mixed Mode (X1=Mode B, lainnya Mode A, diff < 1e-5)', () => {
    const mixedSpec: PlsModelSpec = {
      ...SIM_MODEL_SPEC,
      constructs: SIM_MODEL_SPEC.constructs.map((c) =>
        c.name === 'X1' ? { ...c, mode: 'B' } : c,
      ),
    };
    const res = estimatePls(simRows, mixedSpec, { tol: 1e-8 });

    const refPaths: Record<string, number> = {
      'X1->M': 0.5646572864,
      'X2->M': 0.3816428979,
      'X1->Y': 0.7499809385,
      'M->Y': 0.2267333006,
    };
    for (const [k, v] of Object.entries(refPaths)) {
      expect(Math.abs(res.paths[k] - v)).toBeLessThan(1e-5);
    }

    expect(Math.abs(res.r2['M'] - 0.4457911648)).toBeLessThan(1e-5);
    expect(Math.abs(res.r2['Y'] - 0.8002835627)).toBeLessThan(1e-5);

    const refWeightsX1 = [0.2616452202, 0.483596537, 0.3183478039];
    res.weights['X1'].forEach((val, idx) => {
      expect(Math.abs(val - refWeightsX1[idx])).toBeLessThan(1e-5);
    });
    expect(res.modelType).toBe('Mixed');
    expect(Number.isNaN(res.ave['X1'])).toBe(true);
    expect(res.vif['X1'].every((v) => v > 1 && Number.isFinite(v))).toBe(true);
  });

  it('cocok dengan seminr pada Data Riil ECSI mobi (7 Konstruk, 12 Jalur, diff < 1e-5)', () => {
    const res = estimatePls(ecsiRows, ECSI_MODEL_SPEC, { tol: 1e-8 });

    const refPaths: Record<string, number> = {
      'IMAG->CUEX': 0.5049139336,
      'IMAG->CUSA': 0.1787395001,
      'IMAG->CUSL': 0.1957553331,
      'CUEX->PERQ': 0.5567489624,
      'CUEX->PERV': 0.0499883925,
      'CUEX->CUSA': 0.0625228695,
      'PERQ->PERV': 0.5583043795,
      'PERQ->CUSA': 0.51202394,
      'PERV->CUSA': 0.1947651042,
      'CUSA->CUSCO': 0.5280662463,
      'CUSA->CUSL': 0.4854776236,
      'CUSCO->CUSL': 0.066926069,
    };
    for (const [k, v] of Object.entries(refPaths)) {
      expect(Math.abs(res.paths[k] - v)).toBeLessThan(1e-5);
    }

    const refR2: Record<string, number> = {
      CUEX: 0.2549380804,
      PERQ: 0.3099694071,
      PERV: 0.3452789419,
      CUSA: 0.6810782914,
      CUSCO: 0.2788539604,
      CUSL: 0.4569444547,
    };
    for (const [k, v] of Object.entries(refR2)) {
      expect(Math.abs(res.r2[k] - v)).toBeLessThan(1e-5);
    }

    const refR2Adj: Record<string, number> = {
      CUEX: 0.251934,
      PERQ: 0.307187,
      PERV: 0.339978,
      CUSA: 0.675871,
      CUSCO: 0.275946,
      CUSL: 0.450322,
    };
    for (const [k, v] of Object.entries(refR2Adj)) {
      expect(Math.abs(res.r2Adj[k] - v)).toBeLessThan(1e-5);
    }

    const refEcsiAlpha: Record<string, number> = {
      IMAG: 0.723,
      CUEX: 0.452,
      PERQ: 0.877,
      PERV: 0.824,
      CUSA: 0.779,
      CUSCO: 1.0,
      CUSL: 0.472,
    };
    const refEcsiCr: Record<string, number> = {
      IMAG: 0.819,
      CUEX: 0.733,
      PERQ: 0.905,
      PERV: 0.918,
      CUSA: 0.871,
      CUSCO: 1.0,
      CUSL: 0.722,
    };
    const refEcsiAve: Record<string, number> = {
      IMAG: 0.478,
      CUEX: 0.48,
      PERQ: 0.577,
      PERV: 0.848,
      CUSA: 0.693,
      CUSCO: 1.0,
      CUSL: 0.517,
    };
    for (const cname of Object.keys(refEcsiAlpha)) {
      expect(Math.abs(res.cronbachAlpha[cname] - refEcsiAlpha[cname])).toBeLessThan(1e-3);
      expect(Math.abs(res.cr[cname] - refEcsiCr[cname])).toBeLessThan(1e-3);
      expect(Math.abs(res.ave[cname] - refEcsiAve[cname])).toBeLessThan(1e-3);
    }

    const refVifCusl = [1.415, 1.01, 1.427];
    res.vif['CUSL'].forEach((val, idx) => {
      expect(Math.abs(val - refVifCusl[idx])).toBeLessThan(1e-3);
    });
  });

  it('bootstrapPls, generateSimulationData, dan evaluatePartition berjalan akurat', () => {
    const sim = generateSimulationData({ nTotal: 150, kSegments: 2, seed: 7 });
    expect(sim.rows).toHaveLength(150);
    expect(sim.trueSegments).toHaveLength(150);

    const agg = estimatePls(sim.rows, SIM_MODEL_SPEC);
    const boot = bootstrapPls(sim.rows, SIM_MODEL_SPEC, agg, 60, 0.05, 42);
    expect(boot).toHaveLength(4);
    expect(boot.every((b) => b.bootSe > 0 && b.pValue >= 0 && b.pValue <= 1)).toBe(true);

    // Evaluasi partisi ground truth harus menurunkan Total RSS dibanding agregat
    const evTrue = evaluatePartition(sim.rows, sim.trueSegments!, 2, 20, SIM_MODEL_SPEC);
    expect(evTrue.valid).toBe(true);
    expect(evTrue.totalRss).toBeLessThan(agg.totalRss);
    expect(evTrue.r2Weighted).toBeGreaterThan(agg.meanR2);

    // Partisi melanggar n_min harus diberi penalti valid = false
    const badPart = Array.from({ length: 150 }, (_, i) => (i < 5 ? 0 : 1));
    const evBad = evaluatePartition(sim.rows, badPart, 2, 20, SIM_MODEL_SPEC);
    expect(evBad.valid).toBe(false);
    expect(evBad.totalRss).toBeGreaterThan(1e6);
  });
});
