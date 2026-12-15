import { kMeansClustering, wardClustering } from './baselines';
import { standardizeColumns } from './matrix';
import { evaluatePartition } from './plsSem';
import type { SeededRandom } from './prng';
import type {
  InitPartitionMode,
  ObjectiveMode,
  PartitionEvalResult,
  PlsModelSpec,
  PlsResult,
} from './types';

/**
 * Memperbaiki partisi agar setiap segmen g in {0..k-1} memiliki jumlah anggota >= nMin
 * dengan memindahkan observasi acak dari segmen berlebih (n_g > nMin).
 */
export function repairPartition(
  partition: number[],
  k: number,
  nMin: number,
  rng: SeededRandom,
): number[] {
  const n = partition.length;
  const out = partition.slice();
  const targetMin = n >= k * nMin ? nMin : Math.max(1, Math.floor(n / k));

  const groups: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < n; i++) {
    const g = Math.max(0, Math.min(k - 1, out[i]));
    out[i] = g;
    groups[g].push(i);
  }

  for (let g = 0; g < k; g++) {
    while (groups[g].length < targetMin) {
      // Cari segmen donor dengan ukuran terbesar (> targetMin)
      let donor = -1;
      let maxLen = targetMin;
      for (let d = 0; d < k; d++) {
        if (groups[d].length > maxLen) {
          maxLen = groups[d].length;
          donor = d;
        }
      }
      if (donor === -1) break;
      const pickPos = rng.int(0, groups[donor].length);
      const obsIdx = groups[donor][pickPos];
      groups[donor].splice(pickPos, 1);
      groups[g].push(obsIdx);
      out[obsIdx] = g;
    }
  }

  return out;
}

/**
 * Membangun fitur gradien kontribusi jalur struktural (zeta_tujuan * skor_sumber)
 * untuk keperluan warm-start K-Means / Ward sebelum dijalankan GA atau SA.
 */
export function buildStructuralFeatures(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  baseResult: PlsResult,
): number[][] {
  const cIdx: Record<string, number> = {};
  baseResult.constructNames.forEach((cn, idx) => {
    cIdx[cn] = idx;
  });

  const rawFeatures = rows.map((_, i) => {
    const vec: number[] = [];
    for (const p of spec.paths) {
      const fromIdx = cIdx[p.from];
      const residArr = baseResult.residuals[p.to];
      if (fromIdx !== undefined && residArr) {
        vec.push(residArr[i] * baseResult.scores[i][fromIdx]);
      }
    }
    if (vec.length === 0) {
      return baseResult.scores[i].slice();
    }
    return vec;
  });

  return standardizeColumns(rawFeatures);
}

/**
 * Membangkitkan satu partisi awal valid menggunakan metode acak seimbang,
 * K-Means warm-start, atau Ward Hierarchical warm-start.
 */
export function buildInitialPartition(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  baseResult: PlsResult,
  k: number,
  nMin: number,
  initMode: InitPartitionMode,
  rng: SeededRandom,
): number[] {
  const n = rows.length;
  if (initMode === 'kmeans' || initMode === 'ward') {
    const features = buildStructuralFeatures(rows, spec, baseResult);
    const labels =
      initMode === 'kmeans'
        ? kMeansClustering(features, k, rng.int(1, 100000), 50, 5)
        : wardClustering(features, k);
    return repairPartition(labels, k, nMin, rng);
  }

  const labels = Array.from({ length: n }, (_, i) => i % k);
  rng.shuffle(labels);
  return repairPartition(labels, k, nMin, rng);
}

export interface Stage2Result {
  partition: number[];
  evalRes: PartitionEvalResult;
  evalsUsed: number;
  points: Array<{ evalsOffset: number; bestObj: number }>;
}

/**
 * Tahap 2: Local Reassignment (Hill-Climbing) setelah GA atau SA.
 * Memprioritaskan observasi dengan kuadrat residual struktural terbesar di segmennya,
 * lalu mencoba memindahkannya ke segmen lain apabila menurunkan fungsi objektif.
 */
export function runLocalReassignment(
  rows: Record<string, number | string>[],
  startPartition: number[],
  startEval: PartitionEvalResult,
  k: number,
  nMin: number,
  spec: PlsModelSpec,
  objMode: ObjectiveMode,
  maxBudget?: number,
  onStep?: (evalsOffset: number, bestObj: number) => void,
): Stage2Result {
  const n = rows.length;
  const budget = maxBudget ?? Math.min(600, Math.max(200, n * 2 * Math.max(1, k - 1)));
  let curPart = startPartition.slice();
  let curEval = startEval;
  let evalsUsed = 0;
  const points: Array<{ evalsOffset: number; bestObj: number }> = [];

  if (!curEval.valid || k <= 1) {
    return { partition: curPart, evalRes: curEval, evalsUsed: 0, points };
  }

  const endoNames = Object.keys(curEval.segments[0]?.residuals ?? {});
  const maxPasses = 3;

  for (let pass = 0; pass < maxPasses && evalsUsed < budget; pass++) {
    // Hitung kuadrat residual struktural tiap observasi di segmennya saat ini
    const segPosCounters = new Array<number>(k).fill(0);
    const obsErrors: { idx: number; err: number }[] = new Array(n);

    for (let i = 0; i < n; i++) {
      const g = curPart[i];
      const localPos = segPosCounters[g]++;
      const segRes = curEval.segments[g];
      let sqErr = 0;
      if (segRes) {
        for (const qName of endoNames) {
          const r = segRes.residuals[qName]?.[localPos] ?? 0;
          sqErr += r * r;
        }
      }
      obsErrors[i] = { idx: i, err: sqErr };
    }

    // Urutkan dari error terbesar (observasi paling mencurigakan berada di segmen salah)
    obsErrors.sort((a, b) => b.err - a.err);

    let improvedInPass = false;
    for (const item of obsErrors) {
      if (evalsUsed >= budget) break;
      const i = item.idx;
      const gOld = curPart[i];
      if (curEval.counts[gOld] <= nMin) continue;

      let bestMoveG = -1;
      let bestMoveEval = curEval;

      for (let gNew = 0; gNew < k; gNew++) {
        if (gNew === gOld || evalsUsed >= budget) continue;
        const cand = curPart.slice();
        cand[i] = gNew;
        const candEval = evaluatePartition(rows, cand, k, nMin, spec, objMode);
        evalsUsed++;

        if (candEval.valid && candEval.obj < bestMoveEval.obj - 1e-7) {
          bestMoveEval = candEval;
          bestMoveG = gNew;
        }
      }

      if (bestMoveG !== -1) {
        curPart[i] = bestMoveG;
        curEval = bestMoveEval;
        improvedInPass = true;
        points.push({ evalsOffset: evalsUsed, bestObj: curEval.obj });
        onStep?.(evalsUsed, curEval.obj);
      } else if (evalsUsed % 15 === 0) {
        points.push({ evalsOffset: evalsUsed, bestObj: curEval.obj });
        onStep?.(evalsUsed, curEval.obj);
      }
    }

    if (!improvedInPass) break;
  }

  return { partition: curPart, evalRes: curEval, evalsUsed, points };
}
