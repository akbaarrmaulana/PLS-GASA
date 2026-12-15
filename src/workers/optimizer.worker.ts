import {
  runSensitivitySuite,
  type SensitivitySuiteConfig,
  type SensitivitySuiteResult,
} from '../engine/comparison';
import { runPlsGas } from '../engine/plsGas';
import { runPlsSa } from '../engine/plsSa';
import type {
  GaConfig,
  GaRunResult,
  PlsModelSpec,
  PlsResult,
  SaConfig,
  SaRunResult,
  SharedOptConfig,
  WorkerProgressPayload,
} from '../engine/types';

export type OptimizerWorkerRequest =
  | {
      type: 'run_ga';
      rows: Record<string, number | string>[];
      spec: PlsModelSpec;
      baseResult: PlsResult;
      config: GaConfig;
      trueSegments?: number[];
      truePaths?: Record<number, Record<string, number>>;
    }
  | {
      type: 'run_sa';
      rows: Record<string, number | string>[];
      spec: PlsModelSpec;
      baseResult: PlsResult;
      config: SaConfig;
      trueSegments?: number[];
      truePaths?: Record<number, Record<string, number>>;
    }
  | {
      type: 'run_both';
      rows: Record<string, number | string>[];
      spec: PlsModelSpec;
      baseResult: PlsResult;
      gaConfig: GaConfig;
      saConfig: SaConfig;
      trueSegments?: number[];
      truePaths?: Record<number, Record<string, number>>;
    }
  | {
      type: 'run_sensitivity';
      rows: Record<string, number | string>[];
      spec: PlsModelSpec;
      baseResult: PlsResult;
      sharedConfig: SharedOptConfig;
      gaParams: Omit<GaConfig, keyof SharedOptConfig>;
      saParams: Omit<SaConfig, keyof SharedOptConfig>;
      suiteConfig: SensitivitySuiteConfig;
    };

export type OptimizerWorkerResponse =
  | { type: 'progress'; method: 'ga' | 'sa'; payload: WorkerProgressPayload }
  | { type: 'done_ga'; result: GaRunResult }
  | { type: 'done_sa'; result: SaRunResult }
  | { type: 'done_both'; gaResult: GaRunResult; saResult: SaRunResult }
  | { type: 'sensitivity_progress'; done: number; total: number; label: string }
  | { type: 'done_sensitivity'; result: SensitivitySuiteResult }
  | { type: 'error'; message: string };

interface WorkerScopeMinimal {
  onmessage: ((ev: MessageEvent<OptimizerWorkerRequest>) => void) | null;
  postMessage: (msg: OptimizerWorkerResponse) => void;
}

const workerScope = globalThis as unknown as WorkerScopeMinimal;

workerScope.onmessage = (ev: MessageEvent<OptimizerWorkerRequest>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'run_ga') {
      const result = runPlsGas(msg.rows, msg.spec, msg.baseResult, msg.config, {
        trueSegments: msg.trueSegments,
        truePaths: msg.truePaths,
        onProgress: (payload) => {
          workerScope.postMessage({ type: 'progress', method: 'ga', payload });
        },
      });
      workerScope.postMessage({ type: 'done_ga', result });
    } else if (msg.type === 'run_sa') {
      const result = runPlsSa(msg.rows, msg.spec, msg.baseResult, msg.config, {
        trueSegments: msg.trueSegments,
        truePaths: msg.truePaths,
        onProgress: (payload) => {
          workerScope.postMessage({ type: 'progress', method: 'sa', payload });
        },
      });
      workerScope.postMessage({ type: 'done_sa', result });
    } else if (msg.type === 'run_both') {
      const gaResult = runPlsGas(msg.rows, msg.spec, msg.baseResult, msg.gaConfig, {
        trueSegments: msg.trueSegments,
        truePaths: msg.truePaths,
        onProgress: (payload) => {
          workerScope.postMessage({ type: 'progress', method: 'ga', payload });
        },
      });
      const saResult = runPlsSa(msg.rows, msg.spec, msg.baseResult, msg.saConfig, {
        trueSegments: msg.trueSegments,
        truePaths: msg.truePaths,
        onProgress: (payload) => {
          workerScope.postMessage({ type: 'progress', method: 'sa', payload });
        },
      });
      workerScope.postMessage({ type: 'done_both', gaResult, saResult });
    } else if (msg.type === 'run_sensitivity') {
      const result = runSensitivitySuite(
        msg.rows,
        msg.spec,
        msg.baseResult,
        msg.sharedConfig,
        msg.gaParams,
        msg.saParams,
        msg.suiteConfig,
        (done, total, label) => {
          workerScope.postMessage({ type: 'sensitivity_progress', done, total, label });
        },
      );
      workerScope.postMessage({ type: 'done_sensitivity', result });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan di Web Worker.';
    workerScope.postMessage({ type: 'error', message });
  }
};
