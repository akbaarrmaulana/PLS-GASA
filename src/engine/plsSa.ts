import { computeSimulationMetrics } from './metrics';
import {
  buildInitialPartition,
  repairPartition,
  runLocalReassignment,
} from './partitionUtils';
import { evaluatePartition } from './plsSem';
import { SeededRandom } from './prng';
import type {
  PlsModelSpec,
  PlsResult,
  SaConfig,
  SaHistoryPoint,
  SaRunResult,
  WorkerProgressPayload,
} from './types';

export interface RunSaOptions {
  trueSegments?: number[];
  truePaths?: Record<number, Record<string, number>>;
  onProgress?: (payload: WorkerProgressPayload) => void;
}

function generateNeighbor(
  current: number[],
  counts: number[],
  k: number,
  nMin: number,
  temp: number,
  t0: number,
  scheme: SaConfig['moveScheme'],
  rng: SeededRandom,
): number[] {
  const n = current.length;
  const cand = current.slice();

  if (scheme === 'swap') {
    const nonEmpty: number[] = [];
    for (let g = 0; g < k; g++) {
      if (counts[g] > 0) nonEmpty.push(g);
    }
    if (nonEmpty.length >= 2) {
      const g1 = nonEmpty[rng.int(0, nonEmpty.length)];
      let g2 = nonEmpty[rng.int(0, nonEmpty.length)];
      if (g2 === g1) {
        g2 = nonEmpty[(nonEmpty.indexOf(g1) + 1) % nonEmpty.length];
      }
      const idxList1: number[] = [];
      const idxList2: number[] = [];
      for (let i = 0; i < n; i++) {
        if (cand[i] === g1) idxList1.push(i);
        else if (cand[i] === g2) idxList2.push(i);
      }
      if (idxList1.length > 0 && idxList2.length > 0) {
        const i1 = idxList1[rng.int(0, idxList1.length)];
        const i2 = idxList2[rng.int(0, idxList2.length)];
        cand[i1] = g2;
        cand[i2] = g1;
        return cand;
      }
    }
  }

  if (scheme === 'adaptive_block') {
    const ratio = Math.min(1, Math.max(0, temp / Math.max(t0, 1e-6)));
    const maxBlock = Math.min(12, Math.max(2, Math.floor(0.08 * n)));
    const blockSize = Math.max(1, Math.floor(1 + ratio * maxBlock));
    const chosen = rng.sampleWithoutReplacement(n, blockSize);
    for (const idx of chosen) {
      const offset = 1 + rng.int(0, Math.max(1, k - 1));
      cand[idx] = (cand[idx] + offset) % k;
    }
    return repairPartition(cand, k, nMin, rng);
  }

  // Skema Single-Point (pindahkan 1 observasi dari segmen dengan n_g > nMin)
  const movableIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    if (counts[cand[i]] > nMin) movableIdx.push(i);
  }
  if (movableIdx.length > 0) {
    const idx = movableIdx[rng.int(0, movableIdx.length)];
    const offset = 1 + rng.int(0, Math.max(1, k - 1));
    cand[idx] = (cand[idx] + offset) % k;
    return cand;
  }

  // Fallback swap bila semua segmen persis berukuran nMin
  const i1 = rng.int(0, n);
  for (let attempt = 0; attempt < 20; attempt++) {
    const i2 = rng.int(0, n);
    if (cand[i1] !== cand[i2]) {
      const tmp = cand[i1];
      cand[i1] = cand[i2];
      cand[i2] = tmp;
      break;
    }
  }
  return cand;
}

/**
 * Simulated Annealing untuk Segmentasi PLS-SEM (PLS-SA):
 * Eksplorasi berbasis Neighborhood Move (Single / Adaptive Block / Swap),
 * kriteria penerimaan Metropolis P = exp(-delta_f / T), dan pendinginan geometrik T <- alpha * T.
 */
export function runPlsSa(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  baseResult: PlsResult,
  config: SaConfig,
  options: RunSaOptions = {},
): SaRunResult {
  const tStart = performance.now();
  const k = config.kSegments;
  const rng = new SeededRandom(config.seed);

  let current = buildInitialPartition(rows, spec, baseResult, k, config.nMin, config.initMode, rng);
  let currentEval = evaluatePartition(rows, current, k, config.nMin, spec, config.objMode);
  let evals = 1;

  let bestPartition = current.slice();
  let bestEval = currentEval;
  let temp = config.t0;

  let acceptedCount = 0;
  let uphillTrialsCount = 0;
  let uphillAcceptedCount = 0;
  let stagnantIters = 0;

  const history: SaHistoryPoint[] = [
    {
      evals,
      currentObj: currentEval.obj,
      bestObj: bestEval.obj,
      temp,
      accepted: true,
      uphill: false,
      stage: 1,
    },
  ];
  options.onProgress?.({
    evals,
    maxEvals: config.maxEvals,
    bestObj: bestEval.obj,
    currentOrMeanObj: currentEval.obj,
    temp,
    stage: 1,
  });

  while (
    evals < config.maxEvals &&
    temp >= config.tMin &&
    stagnantIters < config.stagnationLimit
  ) {
    const cand = generateNeighbor(
      current,
      currentEval.counts,
      k,
      config.nMin,
      temp,
      config.t0,
      config.moveScheme,
      rng,
    );
    const candEval = evaluatePartition(rows, cand, k, config.nMin, spec, config.objMode);
    evals++;

    const delta = candEval.obj - currentEval.obj;
    const isUphill = delta >= 0;
    let accepted = false;

    if (candEval.valid) {
      if (delta < 0) {
        accepted = true;
      } else {
        uphillTrialsCount++;
        const prob = Math.exp(-delta / Math.max(temp, 1e-12));
        if (rng.next() < prob) {
          accepted = true;
          uphillAcceptedCount++;
        }
      }
    }

    if (accepted) {
      current = cand;
      currentEval = candEval;
      acceptedCount++;
    }

    if (candEval.valid && candEval.obj < bestEval.obj - 1e-7) {
      bestPartition = cand.slice();
      bestEval = candEval;
      stagnantIters = 0;
    } else {
      stagnantIters++;
    }

    temp *= config.alpha;

    history.push({
      evals,
      currentObj: currentEval.obj,
      bestObj: bestEval.obj,
      temp,
      accepted,
      uphill: isUphill,
      stage: 1,
    });

    if (evals % 8 === 0 || evals >= config.maxEvals) {
      options.onProgress?.({
        evals,
        maxEvals: config.maxEvals,
        bestObj: bestEval.obj,
        currentOrMeanObj: currentEval.obj,
        temp,
        stage: 1,
      });
    }
  }

  const stage1EndEval = evals;
  const stage1Trials = Math.max(1, stage1EndEval - 1);

  if (config.useStage2 && bestEval.valid) {
    const s2 = runLocalReassignment(
      rows,
      bestPartition,
      bestEval,
      k,
      config.nMin,
      spec,
      config.objMode,
      undefined,
      (offset, curBestObj) => {
        options.onProgress?.({
          evals: stage1EndEval + offset,
          maxEvals: config.maxEvals,
          bestObj: curBestObj,
          currentOrMeanObj: curBestObj,
          temp,
          stage: 2,
        });
      },
    );
    bestPartition = s2.partition;
    bestEval = s2.evalRes;
    evals += s2.evalsUsed;

    for (const pt of s2.points) {
      history.push({
        evals: stage1EndEval + pt.evalsOffset,
        currentObj: pt.bestObj,
        bestObj: pt.bestObj,
        temp,
        accepted: true,
        uphill: false,
        stage: 2,
      });
    }
    if (s2.points.length === 0 || s2.points[s2.points.length - 1].evalsOffset !== s2.evalsUsed) {
      history.push({
        evals,
        currentObj: bestEval.obj,
        bestObj: bestEval.obj,
        temp,
        accepted: true,
        uphill: false,
        stage: 2,
      });
    }
  }

  const runtimeMs = performance.now() - tStart;
  const simMetrics = computeSimulationMetrics(
    bestPartition,
    bestEval,
    k,
    options.trueSegments,
    options.truePaths,
  );

  return {
    method: 'sa',
    config,
    bestPartition,
    bestEval,
    history,
    stage1EndEval,
    totalEvals: evals,
    acceptedCount,
    uphillAcceptedCount,
    uphillTrialsCount,
    acceptanceRate: acceptedCount / stage1Trials,
    uphillRate: uphillTrialsCount > 0 ? uphillAcceptedCount / uphillTrialsCount : 0,
    finalTemp: temp,
    runtimeMs,
    simMetrics,
  };
}
