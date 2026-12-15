import {
  computeCalinskiHarabasz,
  computeSilhouette,
  kMeansClustering,
  wardClustering,
} from './baselines';
import {
  bimodalityCoefficient,
  breuschPaganTest,
  excessKurtosis,
  jarqueBeraTest,
  matVecMul,
  mean,
  olsSolve,
  skewness,
  stdSample,
  whitePredictorTest,
} from './matrix';
import { buildStructuralFeatures, repairPartition } from './partitionUtils';
import { evaluatePartition } from './plsSem';
import { SeededRandom } from './prng';
import type {
  EndogenousResidualDiag,
  HeterogeneityDiagnosticResult,
  PlsModelSpec,
  PlsResult,
  PreScreenRow,
  ResidualBin,
} from './types';

/**
 * Membentuk bin histogram residual beserta nilai kurva Normal referensi terskala ke tinggi frekuensi bin.
 */
export function buildResidualHistogram(residuals: number[], binCount = 12): ResidualBin[] {
  const n = residuals.length;
  if (n === 0) return [];

  let minV = residuals[0];
  let maxV = residuals[0];
  for (let i = 1; i < n; i++) {
    if (residuals[i] < minV) minV = residuals[i];
    if (residuals[i] > maxV) maxV = residuals[i];
  }

  if (maxV - minV < 1e-9) {
    minV -= 1;
    maxV += 1;
  }
  const pad = (maxV - minV) * 0.04;
  minV -= pad;
  maxV += pad;
  const binWidth = (maxV - minV) / binCount;

  const counts = new Array<number>(binCount).fill(0);
  for (let i = 0; i < n; i++) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor((residuals[i] - minV) / binWidth)));
    counts[idx]++;
  }

  const m = mean(residuals);
  const sd = Math.max(stdSample(residuals), 1e-6);

  return Array.from({ length: binCount }, (_, b) => {
    const binStart = minV + b * binWidth;
    const binEnd = binStart + binWidth;
    const binCenter = 0.5 * (binStart + binEnd);
    const z = (binCenter - m) / sd;
    const pdf = (1 / (sd * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
    const normalDensity = pdf * n * binWidth;
    return {
      binStart,
      binEnd,
      binCenter,
      count: counts[b],
      normalDensity,
    };
  });
}

/**
 * Menghitung kriteria informasi (AIC3, CAIC, BIC) berbasis log-likelihood bersyarat
 * pada residual struktural segmen (tanpa penalti entropi berlebih partisi keras).
 */
export function computeInformationCriteria(
  nTotal: number,
  spec: PlsModelSpec,
  segments: Record<number, PlsResult>,
  counts: number[],
  k: number,
): { aic3: number; caic: number; bic: number } {
  const endoNames = Object.keys(segments[0]?.residuals ?? {});
  const qEndo = Math.max(1, endoNames.length);
  let logLik = 0;

  for (let g = 0; g < k; g++) {
    const resG = segments[g];
    const ng = counts[g];
    if (!resG || ng <= 1) continue;

    let segLogLik = 0;
    for (const cName of endoNames) {
      const resid = resG.residuals[cName] ?? [];
      if (resid.length === 0) continue;
      let sse = 0;
      for (let i = 0; i < resid.length; i++) sse += resid[i] * resid[i];
      const sigma2 = Math.max(sse / ng, 1e-6);
      segLogLik += -0.5 * ng * (Math.log(2 * Math.PI * sigma2) + 1);
    }
    logLik += segLogLik;
  }

  const nFreeParams = k * (spec.paths.length + qEndo) + (k - 1);
  const lnN = Math.log(Math.max(2, nTotal));
  return {
    aic3: -2 * logLik + 3 * nFreeParams,
    caic: -2 * logLik + (lnN + 1) * nFreeParams,
    bic: -2 * logLik + lnN * nFreeParams,
  };
}

/**
 * Menghitung kriteria informasi (AIC3, CAIC, BIC) berbasis Observed Gaussian Mixture Log-Likelihood
 * pada skor laten global (gaya FIMIX-PLS) untuk pembandingan adil antara K = 1 dan K >= 2.
 */
export function computeMixtureInformationCriteria(
  spec: PlsModelSpec,
  baseResult: PlsResult,
  partition: number[],
  k: number,
): { aic3: number; caic: number; bic: number } {
  const n = baseResult.n;
  const cIdx: Record<string, number> = {};
  baseResult.constructNames.forEach((cn, idx) => {
    cIdx[cn] = idx;
  });

  const endoList = Object.keys(baseResult.residuals).map((eName) => ({
    eIdx: cIdx[eName],
    preds: spec.paths.filter((p) => p.to === eName).map((p) => cIdx[p.from]).filter((idx) => idx !== undefined),
  }));
  const qEndo = Math.max(1, endoList.length);

  const counts = new Array<number>(k).fill(0);
  const segIndices: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < n; i++) {
    const g = Math.max(0, Math.min(k - 1, partition[i] ?? 0));
    counts[g]++;
    segIndices[g].push(i);
  }

  const segModels = Array.from({ length: k }, (_, g) => {
    const idxs = segIndices[g];
    const ng = idxs.length;
    const eqs = endoList.map(({ eIdx, preds }) => {
      if (preds.length === 0 || ng === 0) {
        return { eIdx, preds, beta: [] as number[], sigma2: 1 };
      }
      const X = idxs.map((i) => preds.map((p) => baseResult.scores[i][p]));
      const y = idxs.map((i) => baseResult.scores[i][eIdx]);
      const beta = olsSolve(X, y, 1e-6);
      const yHat = matVecMul(X, beta);
      let sse = 0;
      for (let m = 0; m < ng; m++) {
        const d = y[m] - yHat[m];
        sse += d * d;
      }
      const sigma2 = Math.max(sse / Math.max(1, ng), 1e-4);
      return { eIdx, preds, beta, sigma2 };
    });
    return { pi: Math.max(ng / Math.max(1, n), 1e-6), eqs };
  });

  let logLik = 0;
  for (let i = 0; i < n; i++) {
    const logTerms: number[] = new Array(k);
    for (let g = 0; g < k; g++) {
      let lp = Math.log(segModels[g].pi);
      for (const eq of segModels[g].eqs) {
        let pred = 0;
        for (let p = 0; p < eq.preds.length; p++) {
          pred += eq.beta[p] * baseResult.scores[i][eq.preds[p]];
        }
        const err = baseResult.scores[i][eq.eIdx] - pred;
        lp += -0.5 * (Math.log(2 * Math.PI * eq.sigma2) + (err * err) / eq.sigma2);
      }
      logTerms[g] = lp;
    }
    const maxLog = Math.max(...logTerms);
    let sumExp = 0;
    for (let g = 0; g < k; g++) sumExp += Math.exp(logTerms[g] - maxLog);
    logLik += maxLog + Math.log(Math.max(sumExp, 1e-300));
  }

  const nFreeParams = k * (spec.paths.length + qEndo) + (k - 1);
  const lnN = Math.log(Math.max(2, n));
  return {
    aic3: -2 * logLik + 3 * nFreeParams,
    caic: -2 * logLik + (lnN + 1) * nFreeParams,
    bic: -2 * logLik + lnN * nFreeParams,
  };
}

/**
 * Pemolesan cepat partisi awal (K-Means / Ward) menggunakan 12 iterasi FIMIX-EM ringan
 * pada skor laten global agar tahan terhadap outlier fitur gradien dan patuh batas n_min.
 */
function refinePreScreenPartition(
  spec: PlsModelSpec,
  baseResult: PlsResult,
  initPartition: number[],
  k: number,
  nMin: number,
  rng: SeededRandom,
): number[] {
  const n = baseResult.n;
  const repairedInit = repairPartition(initPartition, k, nMin, rng);
  if (k <= 1 || n < k * nMin) return repairedInit;

  const cIdx: Record<string, number> = {};
  baseResult.constructNames.forEach((cn, idx) => {
    cIdx[cn] = idx;
  });
  const endoList = Object.keys(baseResult.residuals).map((eName) => ({
    eIdx: cIdx[eName],
    preds: spec.paths.filter((p) => p.to === eName).map((p) => cIdx[p.from]).filter((idx) => idx !== undefined),
  }));
  if (endoList.length === 0) return repairedInit;

  const resp: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: k }, (__, g) => (repairedInit[i] === g ? 0.85 : 0.15 / (k - 1))),
  );

  for (let iter = 0; iter < 12; iter++) {
    const pi = Array.from({ length: k }, (_, g) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += resp[i][g];
      return Math.max(s / n, 1e-4);
    });

    const segEqs = Array.from({ length: k }, (_, g) =>
      endoList.map(({ eIdx, preds }) => {
        if (preds.length === 0) {
          return { eIdx, preds, beta: [] as number[], sigma2: 1 };
        }
        const Xw = Array.from({ length: n }, (_, i) => {
          const sw = Math.sqrt(resp[i][g]);
          return preds.map((p) => sw * baseResult.scores[i][p]);
        });
        const yw = Array.from(
          { length: n },
          (_, i) => Math.sqrt(resp[i][g]) * baseResult.scores[i][eIdx],
        );
        const beta = olsSolve(Xw, yw, 1e-4);
        let sse = 0;
        let wSum = 0;
        for (let i = 0; i < n; i++) {
          let pred = 0;
          for (let a = 0; a < preds.length; a++) pred += beta[a] * baseResult.scores[i][preds[a]];
          const err = baseResult.scores[i][eIdx] - pred;
          sse += resp[i][g] * err * err;
          wSum += resp[i][g];
        }
        const sigma2 = Math.max(sse / Math.max(1e-4, wSum), 0.02);
        return { eIdx, preds, beta, sigma2 };
      }),
    );

    for (let i = 0; i < n; i++) {
      const logP: number[] = new Array(k);
      for (let g = 0; g < k; g++) {
        let lp = Math.log(pi[g]);
        for (const eq of segEqs[g]) {
          let pred = 0;
          for (let a = 0; a < eq.preds.length; a++) {
            pred += eq.beta[a] * baseResult.scores[i][eq.preds[a]];
          }
          const err = baseResult.scores[i][eq.eIdx] - pred;
          lp += -0.5 * (Math.log(2 * Math.PI * eq.sigma2) + (err * err) / eq.sigma2);
        }
        logP[g] = lp;
      }
      const m = Math.max(...logP);
      const exps = logP.map((v) => Math.exp(v - m));
      const sum = Math.max(exps.reduce((a, b) => a + b, 0), 1e-12);
      resp[i] = exps.map((v) => v / sum);
    }
  }

  const hard = resp.map((r) => {
    let bestG = 0;
    for (let g = 1; g < k; g++) {
      if (r[g] > r[bestG]) bestG = g;
    }
    return bestG;
  });
  return repairPartition(hard, k, nMin, rng);
}

export interface HeterogeneityDiagOptions {
  method?: 'kmeans' | 'ward';
  nMin?: number;
  seed?: number;
}

/**
 * Menjalankan diagnostik lengkap unobserved heterogeneity pada model SEM-PLS agregat:
 * 1. Analisis residual struktural (Bimodality Coefficient, Jarque-Bera, Breusch-Pagan)
 * 2. Deteksi Cancellation Effect (AVE tinggi tetapi R² rendah)
 * 3. Pre-screening eksploratori K = 1..4 via K-Means atau Ward beserta AIC3/CAIC/BIC/VRC/Silhouette
 */
export function runHeterogeneityDiagnostics(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  baseResult: PlsResult,
  options: HeterogeneityDiagOptions = {},
): HeterogeneityDiagnosticResult {
  const n = rows.length;
  const method = options.method ?? 'kmeans';
  const nMin = options.nMin ?? Math.min(20, Math.max(6, Math.floor(n / 5)));
  const seed = options.seed ?? 42;

  const cIdx: Record<string, number> = {};
  baseResult.constructNames.forEach((cn, idx) => {
    cIdx[cn] = idx;
  });

  const endoNames = Object.keys(baseResult.residuals);
  const endogenous: EndogenousResidualDiag[] = endoNames.map((cName) => {
    const resid = baseResult.residuals[cName] ?? [];
    const yHat = baseResult.yHat[cName] ?? [];
    const skew = skewness(resid);
    const kurt = excessKurtosis(resid);
    const bc = bimodalityCoefficient(resid);
    const jb = jarqueBeraTest(resid);

    const predIdxs = spec.paths
      .filter((p) => p.to === cName)
      .map((p) => cIdx[p.from])
      .filter((idx) => idx !== undefined);
    const predictorRows = baseResult.scores.map((row) => predIdxs.map((idx) => row[idx]));
    const useWhite = predIdxs.length > 0 && n > 2 * predIdxs.length + 4;
    const het = useWhite ? whitePredictorTest(resid, predictorRows) : breuschPaganTest(resid, yHat);

    const reasons: string[] = [];
    if (bc > 0.555) reasons.push(`Bimodality Coefficient = ${bc.toFixed(3)} (> 0.555)`);
    if (jb.pValue < 0.05) reasons.push(`Non-normalitas Jarque-Bera (p = ${jb.pValue.toFixed(4)})`);
    if (het.pValue < 0.05) {
      reasons.push(`Heteroskedastisitas White/BP (p = ${het.pValue.toFixed(4)})`);
    }

    return {
      construct: cName,
      residuals: resid,
      yHat,
      r2: baseResult.r2[cName] ?? 0,
      skewness: skew,
      excessKurtosis: kurt,
      bimodalityCoef: bc,
      jbStat: jb.stat,
      jbP: jb.pValue,
      bpStat: het.stat,
      bpP: het.pValue,
      flagged: reasons.length > 0,
      reasons,
      histogram: buildResidualHistogram(resid, 12),
    };
  });

  const aveVals = Object.values(baseResult.ave).filter((v) => !Number.isNaN(v));
  const meanAve = aveVals.length > 0 ? mean(aveVals) : 0;
  const meanR2 = baseResult.meanR2;
  const cancellationSuspected = aveVals.length > 0 && meanAve >= 0.55 && meanR2 < 0.45;

  // Bangun matriks fitur sensitif terhadap slope heterogeneity:
  // gradien kontribusi jalur struktural (zeta_tujuan * skor_sumber) untuk tiap jalur
  // agar K-Means/Ward memisahkan berdasarkan arah kelengkungan/slope segmen, bukan level Y.
  const features = buildStructuralFeatures(rows, spec, baseResult);

  const preScreening: PreScreenRow[] = [];
  const baseIc = computeMixtureInformationCriteria(
    spec,
    baseResult,
    new Array<number>(n).fill(0),
    1,
  );
  preScreening.push({
    k: 1,
    method: 'Aggregate',
    valid: true,
    totalRss: baseResult.totalRss,
    innerRss: baseResult.innerRss,
    r2Weighted: baseResult.meanR2,
    deltaR2: 0,
    gofWeighted: baseResult.gof,
    aic3: baseIc.aic3,
    caic: baseIc.caic,
    bic: baseIc.bic,
    vrc: 0,
    silhouette: 0,
    minSegSize: n,
    counts: [n],
  });

  const methodLabel: PreScreenRow['method'] = method === 'kmeans' ? 'K-Means' : 'Ward';
  for (const k of [2, 3, 4]) {
    if (n < k * nMin) {
      preScreening.push({
        k,
        method: methodLabel,
        valid: false,
        totalRss: Number.NaN,
        innerRss: Number.NaN,
        r2Weighted: Number.NaN,
        deltaR2: Number.NaN,
        gofWeighted: Number.NaN,
        aic3: Number.NaN,
        caic: Number.NaN,
        bic: Number.NaN,
        vrc: Number.NaN,
        silhouette: Number.NaN,
        minSegSize: 0,
        counts: [],
      });
      continue;
    }

    const rawLabels =
      method === 'kmeans'
        ? kMeansClustering(features, k, seed, 50, 5)
        : wardClustering(features, k);
    const labels = refinePreScreenPartition(
      spec,
      baseResult,
      rawLabels,
      k,
      nMin,
      new SeededRandom(seed + k),
    );

    const ev = evaluatePartition(rows, labels, k, nMin, spec, 'total_rss');
    const sil = computeSilhouette(features, labels, k);
    const vrc = computeCalinskiHarabasz(features, labels, k);
    const minSegSize = Math.min(...ev.counts);

    if (!ev.valid) {
      preScreening.push({
        k,
        method: methodLabel,
        valid: false,
        totalRss: Number.NaN,
        innerRss: Number.NaN,
        r2Weighted: Number.NaN,
        deltaR2: Number.NaN,
        gofWeighted: Number.NaN,
        aic3: Number.NaN,
        caic: Number.NaN,
        bic: Number.NaN,
        vrc,
        silhouette: sil,
        minSegSize,
        counts: ev.counts,
      });
      continue;
    }

    const ic = computeMixtureInformationCriteria(spec, baseResult, labels, k);
    preScreening.push({
      k,
      method: methodLabel,
      valid: true,
      totalRss: ev.totalRss,
      innerRss: ev.innerRss,
      r2Weighted: ev.r2Weighted,
      deltaR2: ev.r2Weighted - baseResult.meanR2,
      gofWeighted: ev.gofWeighted,
      aic3: ic.aic3,
      caic: ic.caic,
      bic: ic.bic,
      vrc,
      silhouette: sil,
      minSegSize,
      counts: ev.counts,
    });
  }

  // Tentukan K kandidat & tingkat keparahan heterogenitas
  const flags: string[] = [];
  for (const diag of endogenous) {
    if (diag.flagged) {
      flags.push(`${diag.construct}: ${diag.reasons.join(', ')}`);
    }
  }
  if (cancellationSuspected) {
    flags.push(
      `Cancellation Effect terdeteksi (Mean AVE = ${meanAve.toFixed(3)} tinggi, namun Mean R² = ${meanR2.toFixed(3)} rendah).`,
    );
  }

  const validMulti = preScreening.filter((row) => row.k >= 2 && row.valid);
  let bestCandidateK = 1;
  let bestScore = baseIc.aic3;
  let bestDeltaR2 = 0;

  for (const row of validMulti) {
    if (row.deltaR2 > bestDeltaR2) bestDeltaR2 = row.deltaR2;
    if (row.aic3 < bestScore - 4 && row.deltaR2 >= 0.05) {
      bestScore = row.aic3;
      bestCandidateK = row.k;
    }
  }

  // Fallback jika noise struktural tinggi membuat AIC3 belum turun signifikan tetapi kenaikan R² >= 0.12
  if (bestCandidateK === 1 && validMulti.length > 0) {
    const sortedByR2 = validMulti.slice().sort((a, b) => b.deltaR2 - a.deltaR2);
    if (sortedByR2[0].deltaR2 >= 0.12) {
      const topR2 = sortedByR2[0].deltaR2;
      const parsimonious = validMulti.find((row) => row.deltaR2 >= topR2 - 0.02);
      bestCandidateK = parsimonious ? parsimonious.k : sortedByR2[0].k;
    }
  }

  if (bestDeltaR2 >= 0.08) {
    flags.push(
      `Pre-screening ${methodLabel} menunjukkan kenaikan R²_weighted sebesar +${(bestDeltaR2 * 100).toFixed(1)}% pada pemisahan K=${bestCandidateK === 1 ? 2 : bestCandidateK}.`,
    );
  }

  const signalCount =
    (endogenous.some((d) => d.flagged) ? 1 : 0) +
    (cancellationSuspected ? 1 : 0) +
    (bestDeltaR2 >= 0.08 ? 1 : 0);

  let severity: HeterogeneityDiagnosticResult['severity'] = 'homogen';
  if (signalCount >= 2 || (bestCandidateK >= 2 && bestDeltaR2 >= 0.12)) {
    severity = 'kuat';
  } else if (signalCount === 1 || bestCandidateK >= 2) {
    severity = 'sedang';
  }

  const recommendedK = bestCandidateK >= 2 ? bestCandidateK : severity !== 'homogen' ? 2 : 1;
  const summaryText =
    severity === 'kuat'
      ? `Terindikasi kuat adanya unobserved heterogeneity pada data (rekomendasi uji K = ${recommendedK} di Tab GA & SA).`
      : severity === 'sedang'
        ? `Terdapat indikasi sedang heterogenitas tersembunyi; disarankan menguji segmentasi K = ${recommendedK} dengan PLS-GAS & PLS-SA.`
        : 'Tidak ditemukan indikasi heterogenitas yang kuat pada residual struktural (model agregat relatif homogen, namun K = 2 tetap dapat diuji).';

  return {
    endogenous,
    meanAve,
    meanR2,
    cancellationSuspected,
    preScreening,
    recommendedK,
    severity,
    summaryText,
    flags,
  };
}
