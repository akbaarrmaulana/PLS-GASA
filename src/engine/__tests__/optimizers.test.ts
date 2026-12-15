import { describe, expect, it } from 'vitest';
import { alignPartitionLabels, solveLinearSumAssignment } from '../hungarian';
import { computeAri, computeHitRate, computePathRmse } from '../metrics';
import { runPlsGas } from '../plsGas';
import { runPlsSa } from '../plsSa';
import { estimatePls } from '../plsSem';
import { SIM_MODEL_SPEC, generateSimulationData } from '../simulator';

describe('Hungarian Alignment, Simulation Metrics, PLS-GAS, & PLS-SA', () => {
  it('solveLinearSumAssignment dan alignPartitionLabels memulihkan permutasi terbalik K=2 & K=3', () => {
    const cost = [
      [1, 10],
      [10, 2],
    ];
    expect(solveLinearSumAssignment(cost)).toEqual([0, 1]);

    const ref2 = [0, 0, 0, 1, 1, 1];
    const flipped2 = [1, 1, 1, 0, 0, 0];
    const res2 = alignPartitionLabels(ref2, flipped2, 2);
    expect(res2.aligned).toEqual(ref2);
    expect(res2.mapping).toEqual([1, 0]);

    const ref3 = [0, 0, 1, 1, 2, 2];
    const perm3 = [2, 2, 0, 0, 1, 1];
    const res3 = alignPartitionLabels(ref3, perm3, 3);
    expect(res3.aligned).toEqual(ref3);
  });

  it('computeAri, computeHitRate, dan computePathRmse akurat', () => {
    const t = [0, 0, 0, 1, 1, 1];
    const p = [1, 1, 1, 0, 0, 0];
    expect(computeAri(t, p)).toBeCloseTo(1.0, 10);
    const hr = computeHitRate(t, p, 2);
    expect(hr.hitRate).toBeCloseTo(1.0, 10);

    const rmseZero = computePathRmse(
      { 0: { 'X1->M': 0.75 }, 1: { 'X1->M': 0.1 } },
      {
        0: { paths: { 'X1->M': 0.1 } } as never,
        1: { paths: { 'X1->M': 0.75 } } as never,
      },
      [1, 0],
    );
    expect(rmseZero).toBeCloseTo(0, 10);
  });

  it('runPlsGas menurunkan Total RSS, menaikkan R², dan memulihkan segmen simulasi K=2', () => {
    const sim = generateSimulationData({ nTotal: 150, kSegments: 2, structNoise: 0.2, seed: 42 });
    const base = estimatePls(sim.rows, SIM_MODEL_SPEC);

    const gaRes = runPlsGas(sim.rows, SIM_MODEL_SPEC, base, {
      kSegments: 2,
      nMin: 20,
      objMode: 'total_rss',
      initMode: 'kmeans',
      maxEvals: 200,
      seed: 42,
      popSize: 20,
      crossoverRate: 0.85,
      mutationRate: 0.05,
      elitismCount: 2,
      stagnationLimit: 15,
      useStage2: true,
    }, {
      trueSegments: sim.trueSegments,
      truePaths: sim.truePaths,
    });

    expect(gaRes.bestEval.valid).toBe(true);
    expect(gaRes.bestEval.totalRss).toBeLessThan(base.totalRss * 0.9);
    expect(gaRes.bestEval.r2Weighted).toBeGreaterThan(base.meanR2 + 0.1);
    expect(gaRes.simMetrics).not.toBeNull();
    expect(gaRes.simMetrics!.hitRate).toBeGreaterThanOrEqual(0.68);
    expect(gaRes.simMetrics!.ari).toBeGreaterThan(0.12);
    expect(gaRes.simMetrics!.pathRmse).toBeLessThan(0.25);
    expect(gaRes.history.length).toBeGreaterThan(2);
  });

  it('runPlsSa menurunkan Total RSS pada skema adaptive_block, single, dan swap', () => {
    const sim = generateSimulationData({ nTotal: 150, kSegments: 2, structNoise: 0.2, seed: 42 });
    const base = estimatePls(sim.rows, SIM_MODEL_SPEC);

    for (const moveScheme of ['adaptive_block', 'single', 'swap'] as const) {
      const saRes = runPlsSa(sim.rows, SIM_MODEL_SPEC, base, {
        kSegments: 2,
        nMin: 20,
        objMode: 'total_rss',
        initMode: 'kmeans',
        maxEvals: 200,
        seed: 42,
        t0: 10,
        alpha: 0.985,
        tMin: 0.001,
        moveScheme,
        stagnationLimit: 180,
        useStage2: true,
      }, {
        trueSegments: sim.trueSegments,
        truePaths: sim.truePaths,
      });

      expect(saRes.bestEval.valid).toBe(true);
      expect(saRes.bestEval.totalRss).toBeLessThan(base.totalRss * 0.9);
      expect(saRes.bestEval.r2Weighted).toBeGreaterThan(base.meanR2 + 0.1);
      expect(saRes.acceptanceRate).toBeGreaterThanOrEqual(0);
      expect(saRes.acceptanceRate).toBeLessThanOrEqual(1);
      expect(saRes.uphillRate).toBeGreaterThanOrEqual(0);
      expect(saRes.uphillRate).toBeLessThanOrEqual(1);
      expect(saRes.simMetrics!.hitRate).toBeGreaterThanOrEqual(0.68);
      expect(saRes.simMetrics!.ari).toBeGreaterThan(0.12);
      expect(saRes.simMetrics!.pathRmse).toBeLessThan(0.25);
    }
  });
});
