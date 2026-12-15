import { alignPartitionLabels } from './hungarian';
import { mean } from './matrix';
import { computeSimulationMetrics } from './metrics';
import {
  buildInitialPartition,
  repairPartition,
  runLocalReassignment,
} from './partitionUtils';
import { evaluatePartition } from './plsSem';
import { SeededRandom } from './prng';
import type {
  GaConfig,
  GaHistoryPoint,
  GaRunResult,
  PartitionEvalResult,
  PlsModelSpec,
  PlsResult,
  WorkerProgressPayload,
} from './types';

export interface RunGaOptions {
  trueSegments?: number[];
  truePaths?: Record<number, Record<string, number>>;
  onProgress?: (payload: WorkerProgressPayload) => void;
}

/**
 * Algoritma Genetika untuk Segmentasi PLS-SEM (PLS-GAS):
 * Tahap 1: Inisialisasi -> Evaluasi -> Elitism & Tournament Selection ->
 *          Hungarian Label Alignment -> Uniform Crossover -> Mutasi + Repair.
 * Tahap 2 (opsional): Local Reassignment (Hill-Climbing) dari kromosom terbaik.
 */
export function runPlsGas(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  baseResult: PlsResult,
  config: GaConfig,
  options: RunGaOptions = {},
): GaRunResult {
  const tStart = performance.now();
  const n = rows.length;
  const k = config.kSegments;
  const rng = new SeededRandom(config.seed);

  const popSize = Math.max(4, config.popSize);
  const eliteCount = Math.max(1, Math.min(config.elitismCount, popSize - 1));
  let evals = 0;

  // 1. Inisialisasi Populasi
  const population: number[][] = [];
  if (config.initMode === 'kmeans' || config.initMode === 'ward') {
    const warm = buildInitialPartition(rows, spec, baseResult, k, config.nMin, config.initMode, rng);
    population.push(warm);
    for (let p = 1; p < popSize; p++) {
      if (p <= Math.floor(popSize / 2)) {
        // Variasi terarah dari solusi warm-start (mutasi 15% - 35%)
        const rate = 0.15 + 0.2 * (p / Math.max(1, Math.floor(popSize / 2)));
        const mutated = warm.map((lbl) => (rng.next() < rate ? rng.int(0, k) : lbl));
        population.push(repairPartition(mutated, k, config.nMin, rng));
      } else {
        population.push(buildInitialPartition(rows, spec, baseResult, k, config.nMin, 'random', rng));
      }
    }
  } else {
    for (let p = 0; p < popSize; p++) {
      population.push(buildInitialPartition(rows, spec, baseResult, k, config.nMin, 'random', rng));
    }
  }

  let popEvals: PartitionEvalResult[] = [];
  for (let p = 0; p < popSize; p++) {
    popEvals.push(evaluatePartition(rows, population[p], k, config.nMin, spec, config.objMode));
    evals++;
  }

  const findBestIndex = (evalArr: PartitionEvalResult[]): number => {
    let idx = 0;
    for (let i = 1; i < evalArr.length; i++) {
      if (evalArr[i].obj < evalArr[idx].obj) idx = i;
    }
    return idx;
  };

  let bestIdx = findBestIndex(popEvals);
  let bestPartition = population[bestIdx].slice();
  let bestEval = popEvals[bestIdx];

  const validObjs0 = popEvals.filter((e) => e.valid).map((e) => e.obj);
  const meanObj0 = validObjs0.length > 0 ? mean(validObjs0) : bestEval.obj;

  const history: GaHistoryPoint[] = [
    {
      evals,
      generation: 0,
      bestObj: bestEval.obj,
      meanObj: meanObj0,
      stage: 1,
    },
  ];
  options.onProgress?.({
    evals,
    maxEvals: config.maxEvals,
    bestObj: bestEval.obj,
    currentOrMeanObj: meanObj0,
    stage: 1,
  });

  const tournamentPick = (evalArr: PartitionEvalResult[], tourSize = 3): number => {
    let winner = rng.int(0, evalArr.length);
    for (let t = 1; t < tourSize; t++) {
      const cand = rng.int(0, evalArr.length);
      if (evalArr[cand].obj < evalArr[winner].obj) winner = cand;
    }
    return winner;
  };

  let generation = 0;
  let stagnantGens = 0;

  // 2. Loop Generasi Tahap 1
  while (evals < config.maxEvals && stagnantGens < config.stagnationLimit) {
    generation++;
    const sortedOrder = Array.from({ length: popSize }, (_, i) => i).sort(
      (a, b) => popEvals[a].obj - popEvals[b].obj,
    );

    const nextPop: number[][] = [];
    const nextEvals: PartitionEvalResult[] = [];

    for (let e = 0; e < eliteCount; e++) {
      const idx = sortedOrder[e];
      nextPop.push(population[idx].slice());
      nextEvals.push(popEvals[idx]);
    }

    while (nextPop.length < popSize && evals < config.maxEvals) {
      const p1 = population[tournamentPick(popEvals)];
      const p2 = population[tournamentPick(popEvals)];

      let child: number[];
      if (rng.next() < config.crossoverRate) {
        // Selaraskan label segmen induk 2 ke induk 1 agar bebas label switching
        const { aligned: p2Aligned } = alignPartitionLabels(p1, p2, k);
        child = new Array<number>(n);
        for (let i = 0; i < n; i++) {
          child[i] = rng.next() < 0.5 ? p1[i] : p2Aligned[i];
        }
      } else {
        child = p1.slice();
      }

      // Mutasi gen acak
      for (let i = 0; i < n; i++) {
        if (rng.next() < config.mutationRate) {
          const offset = 1 + rng.int(0, Math.max(1, k - 1));
          child[i] = (child[i] + offset) % k;
        }
      }

      child = repairPartition(child, k, config.nMin, rng);
      const childEval = evaluatePartition(rows, child, k, config.nMin, spec, config.objMode);
      evals++;

      nextPop.push(child);
      nextEvals.push(childEval);
    }

    // Lengkapi populasi bila berhenti di tengah generasi karena batas evaluasi
    while (nextPop.length < popSize) {
      const fallbackIdx = sortedOrder[nextPop.length % sortedOrder.length];
      nextPop.push(population[fallbackIdx].slice());
      nextEvals.push(popEvals[fallbackIdx]);
    }

    for (let i = 0; i < popSize; i++) {
      population[i] = nextPop[i];
      popEvals[i] = nextEvals[i];
    }

    const genBestIdx = findBestIndex(popEvals);
    if (popEvals[genBestIdx].obj < bestEval.obj - 1e-7) {
      bestEval = popEvals[genBestIdx];
      bestPartition = population[genBestIdx].slice();
      stagnantGens = 0;
    } else {
      stagnantGens++;
    }

    const validObjs = popEvals.filter((e) => e.valid).map((e) => e.obj);
    const meanObj = validObjs.length > 0 ? mean(validObjs) : bestEval.obj;

    history.push({
      evals,
      generation,
      bestObj: bestEval.obj,
      meanObj,
      stage: 1,
    });

    options.onProgress?.({
      evals,
      maxEvals: config.maxEvals,
      bestObj: bestEval.obj,
      currentOrMeanObj: meanObj,
      stage: 1,
    });
  }

  const stage1EndEval = evals;

  // 3. Tahap 2: Local Reassignment (Hill-Climbing)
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
        generation,
        bestObj: pt.bestObj,
        meanObj: pt.bestObj,
        stage: 2,
      });
    }
    if (s2.points.length === 0 || s2.points[s2.points.length - 1].evalsOffset !== s2.evalsUsed) {
      history.push({
        evals,
        generation,
        bestObj: bestEval.obj,
        meanObj: bestEval.obj,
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
    method: 'ga',
    config,
    bestPartition,
    bestEval,
    history,
    stage1EndEval,
    totalEvals: evals,
    generations: generation,
    runtimeMs,
    simMetrics,
  };
}
