import { describe, expect, it } from 'vitest';
import {
  computeBoxplotStats,
  computeContingencyMatrix,
  runBaselineMethod,
  runSensitivitySuite,
} from '../comparison';
import { wilcoxonSignedRankTest } from '../metrics';
import { estimatePls } from '../plsSem';
import { SIM_MODEL_SPEC, generateSimulationData } from '../simulator';

describe('Uji Wilcoxon, Baseline Comparison, Contingency Matrix, & Sensitivitas', () => {
  it('wilcoxonSignedRankTest menangani identik, n=5 eksak, dan n=15 aproksimasi normal', () => {
    const tie = wilcoxonSignedRankTest([100, 200, 300], [100, 200, 300]);
    expect(tie.nNonZero).toBe(0);
    expect(tie.pValue).toBe(1);
    expect(tie.winner).toBe('Tie');

    const exact5 = wilcoxonSignedRankTest([10, 12, 14, 16, 18], [15, 18, 21, 24, 27]);
    expect(exact5.nNonZero).toBe(5);
    expect(exact5.statW).toBe(0);
    expect(exact5.pValue).toBeCloseTo(0.0625, 6);
    expect(exact5.winner).toBe('A');

    const sampleA = Array.from({ length: 15 }, (_, i) => 350 + i * 2);
    const sampleB = Array.from({ length: 15 }, (_, i) => 310 + i * 2);
    const approx15 = wilcoxonSignedRankTest(sampleA, sampleB);
    expect(approx15.nNonZero).toBe(15);
    expect(approx15.pValue).toBeLessThan(0.01);
    expect(approx15.winner).toBe('B');
  });

  it('runBaselineMethod & computeContingencyMatrix akurat', () => {
    const sim = generateSimulationData({ nTotal: 150, kSegments: 2, seed: 42 });
    const base = estimatePls(sim.rows, SIM_MODEL_SPEC);

    const km = runBaselineMethod(
      sim.rows,
      SIM_MODEL_SPEC,
      base,
      'kmeans',
      2,
      20,
      'total_rss',
      42,
      sim.trueSegments,
      sim.truePaths,
    );
    const wd = runBaselineMethod(
      sim.rows,
      SIM_MODEL_SPEC,
      base,
      'ward',
      2,
      20,
      'total_rss',
      42,
      sim.trueSegments,
      sim.truePaths,
    );

    expect(km.evalRes.valid).toBe(true);
    expect(wd.evalRes.valid).toBe(true);

    const flipped = km.partition.map((g) => 1 - g);
    const agr = computeContingencyMatrix(km.partition, flipped, 2);
    expect(agr.ari).toBeCloseTo(1.0, 6);
    expect(agr.agreementRate).toBeCloseTo(1.0, 6);
  });

  it('runSensitivitySuite menghasilkan 6 skenario (3 GA, 3 SA), boxplot stats, dan uji Wilcoxon', () => {
    const sim = generateSimulationData({ nTotal: 120, kSegments: 2, seed: 7 });
    const base = estimatePls(sim.rows, SIM_MODEL_SPEC);

    const suite = runSensitivitySuite(
      sim.rows,
      SIM_MODEL_SPEC,
      base,
      {
        kSegments: 2,
        nMin: 20,
        objMode: 'total_rss',
        initMode: 'kmeans',
        maxEvals: 80,
        seed: 42,
      },
      {
        popSize: 16,
        crossoverRate: 0.85,
        mutationRate: 0.05,
        elitismCount: 2,
        stagnationLimit: 10,
        useStage2: false,
      },
      {
        t0: 10,
        alpha: 0.985,
        tMin: 0.001,
        moveScheme: 'adaptive_block',
        stagnationLimit: 80,
        useStage2: false,
      },
      {
        seeds: [11, 22, 33],
        gaParam: 'mutationRate',
        saParam: 'alpha',
        maxEvalsPerSeed: 80,
        useStage2: false,
      },
    );

    expect(suite.scenarios).toHaveLength(6);
    expect(suite.scenarios.filter((s) => s.method === 'ga')).toHaveLength(3);
    expect(suite.scenarios.filter((s) => s.method === 'sa')).toHaveLength(3);
    for (const sc of suite.scenarios) {
      expect(sc.rssValues).toHaveLength(3);
      expect(Number.isFinite(sc.rssStats.mean)).toBe(true);
      expect(Number.isFinite(sc.rssStats.sd)).toBe(true);
    }
    expect(suite.wilcoxonGaVsSa.pValue).toBeGreaterThanOrEqual(0);
    expect(suite.wilcoxonGaVsSa.pValue).toBeLessThanOrEqual(1);

    const b = computeBoxplotStats([10, 20, 30, 40, 50]);
    expect(b.min).toBe(10);
    expect(b.median).toBe(30);
    expect(b.max).toBe(50);
  });
});
