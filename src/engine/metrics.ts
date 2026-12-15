import { alignPartitionLabels } from './hungarian';
import { mean, normalCdf } from './matrix';
import type { PartitionEvalResult, PlsResult, SimulationAccuracyMetrics } from './types';

function comb2(x: number): number {
  return (x * (x - 1)) / 2;
}

/**
 * Menghitung Adjusted Rand Index (ARI) antara dua vektor partisi panjang N.
 * Bernilai 1.0 untuk kesepakatan sempurna dan ~0 untuk acak.
 */
export function computeAri(labelsA: number[], labelsB: number[]): number {
  const n = Math.min(labelsA.length, labelsB.length);
  if (n <= 1) return 1;

  const mapA = new Map<number, number>();
  const mapB = new Map<number, number>();
  const idxA: number[] = new Array(n);
  const idxB: number[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const a = labelsA[i];
    const b = labelsB[i];
    if (!mapA.has(a)) mapA.set(a, mapA.size);
    if (!mapB.has(b)) mapB.set(b, mapB.size);
    idxA[i] = mapA.get(a)!;
    idxB[i] = mapB.get(b)!;
  }

  const r = mapA.size;
  const c = mapB.size;
  const nij: number[][] = Array.from({ length: r }, () => new Array<number>(c).fill(0));
  const rowSum = new Array<number>(r).fill(0);
  const colSum = new Array<number>(c).fill(0);

  for (let i = 0; i < n; i++) {
    nij[idxA[i]][idxB[i]]++;
    rowSum[idxA[i]]++;
    colSum[idxB[i]]++;
  }

  let sumNijComb = 0;
  for (let i = 0; i < r; i++) {
    for (let j = 0; j < c; j++) {
      sumNijComb += comb2(nij[i][j]);
    }
  }
  const sumAComb = rowSum.reduce((acc, v) => acc + comb2(v), 0);
  const sumBComb = colSum.reduce((acc, v) => acc + comb2(v), 0);
  const totalComb = comb2(n);
  if (totalComb === 0) return 1;

  const expectedIndex = (sumAComb * sumBComb) / totalComb;
  const maxIndex = 0.5 * (sumAComb + sumBComb);
  const denom = maxIndex - expectedIndex;
  if (Math.abs(denom) < 1e-12) return sumNijComb === expectedIndex ? 1 : 0;

  return (sumNijComb - expectedIndex) / denom;
}

/**
 * Menghitung Hit Rate (%) setelah penyelarasan label segmen dengan Hungarian Algorithm.
 */
export function computeHitRate(
  trueLabels: number[],
  predLabels: number[],
  k: number,
): { hitRate: number; aligned: number[]; mapping: number[] } {
  const { aligned, mapping } = alignPartitionLabels(trueLabels, predLabels, k);
  const n = Math.min(trueLabels.length, aligned.length);
  if (n === 0) return { hitRate: 0, aligned, mapping };

  let matches = 0;
  for (let i = 0; i < n; i++) {
    if (trueLabels[i] === aligned[i]) matches++;
  }
  return { hitRate: matches / n, aligned, mapping };
}

/**
 * Menghitung Root Mean Squared Error (RMSE) koefisien jalur estimasi vs koefisien jalur asli.
 */
export function computePathRmse(
  truePaths: Record<number, Record<string, number>>,
  estSegments: Record<number, PlsResult>,
  mappingOldToTrue: number[],
): number {
  let sqErr = 0;
  let count = 0;

  for (let oldG = 0; oldG < mappingOldToTrue.length; oldG++) {
    const trueG = mappingOldToTrue[oldG];
    const trueMap = truePaths[trueG];
    const estRes = estSegments[oldG];
    if (!trueMap || !estRes) continue;

    for (const [pathKey, trueBeta] of Object.entries(trueMap)) {
      const estBeta = estRes.paths[pathKey];
      if (estBeta !== undefined && Number.isFinite(estBeta)) {
        const diff = estBeta - trueBeta;
        sqErr += diff * diff;
        count++;
      }
    }
  }

  return count > 0 ? Math.sqrt(sqErr / count) : 0;
}

/**
 * Menghitung seluruh metrik akurasi pemulihan segmen apabila ground truth tersedia (data simulasi).
 */
export function computeSimulationMetrics(
  partition: number[],
  evalRes: PartitionEvalResult,
  k: number,
  trueSegments?: number[],
  truePaths?: Record<number, Record<string, number>>,
): SimulationAccuracyMetrics | null {
  if (!trueSegments || trueSegments.length !== partition.length || !evalRes.valid) {
    return null;
  }

  const ari = computeAri(trueSegments, partition);
  const { hitRate, aligned, mapping } = computeHitRate(trueSegments, partition, k);
  const pathRmse = truePaths
    ? computePathRmse(truePaths, evalRes.segments, mapping)
    : Number.NaN;

  return {
    ari,
    hitRate,
    pathRmse,
    alignedPartition: aligned,
    mapping,
  };
}

export interface WilcoxonResult {
  statW: number;
  zStat: number;
  pValue: number;
  nNonZero: number;
  winner: 'A' | 'B' | 'Tie';
}

/**
 * Uji non-parametrik Wilcoxon Signed-Rank berpasangan (dua sisi).
 * Untuk nNonZero <= 12 menggunakan enumerasi p-value eksak; > 12 memakai aproksimasi Normal.
 * Pemenang ditentukan oleh nilai rata-rata terkecil (minimasi fungsi objektif / Total RSS).
 */
export function wilcoxonSignedRankTest(sampleA: number[], sampleB: number[]): WilcoxonResult {
  const m = Math.min(sampleA.length, sampleB.length);
  const nonZero: { absD: number; sign: number }[] = [];

  for (let i = 0; i < m; i++) {
    const d = sampleA[i] - sampleB[i];
    if (Math.abs(d) > 1e-12) {
      nonZero.push({ absD: Math.abs(d), sign: d > 0 ? 1 : -1 });
    }
  }

  const meanA = m > 0 ? mean(sampleA.slice(0, m)) : 0;
  const meanB = m > 0 ? mean(sampleB.slice(0, m)) : 0;
  const winner: WilcoxonResult['winner'] =
    meanA < meanB - 1e-9 ? 'A' : meanB < meanA - 1e-9 ? 'B' : 'Tie';

  const n = nonZero.length;
  if (n === 0) {
    return { statW: 0, zStat: 0, pValue: 1, nNonZero: 0, winner };
  }

  nonZero.sort((a, b) => a.absD - b.absD);
  const ranks = new Array<number>(n);
  let tieCorrection = 0;
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && Math.abs(nonZero[j].absD - nonZero[i].absD) <= 1e-12) j++;
    const tieCount = j - i;
    const avgRank = 0.5 * (i + 1 + j);
    for (let t = i; t < j; t++) ranks[t] = avgRank;
    if (tieCount > 1) {
      tieCorrection += tieCount * tieCount * tieCount - tieCount;
    }
    i = j;
  }

  let wPlus = 0;
  let wMinus = 0;
  let totalRank = 0;
  for (let k = 0; k < n; k++) {
    totalRank += ranks[k];
    if (nonZero[k].sign > 0) wPlus += ranks[k];
    else wMinus += ranks[k];
  }

  const statW = Math.min(wPlus, wMinus);
  const muW = (n * (n + 1)) / 4;
  const varW = Math.max(1e-12, (n * (n + 1) * (2 * n + 1)) / 24 - tieCorrection / 48);
  const sigmaW = Math.sqrt(varW);
  const zAbs = Math.max(0, (Math.abs(statW - muW) - 0.5) / sigmaW);
  const zStat = wPlus < wMinus ? -zAbs : zAbs;

  let pValue: number;
  if (n <= 12) {
    const totalSubsets = 1 << n;
    let extremeCount = 0;
    for (let mask = 0; mask < totalSubsets; mask++) {
      let wp = 0;
      for (let bit = 0; bit < n; bit++) {
        if ((mask & (1 << bit)) !== 0) wp += ranks[bit];
      }
      const wCand = Math.min(wp, totalRank - wp);
      if (wCand <= statW + 1e-9) extremeCount++;
    }
    pValue = Math.min(1, extremeCount / totalSubsets);
  } else {
    pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(zAbs))));
  }

  return {
    statW,
    zStat,
    pValue,
    nNonZero: n,
    winner,
  };
}
