import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  SensitivitySuiteConfig,
  SensitivitySuiteResult,
} from '../engine/comparison';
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
import type {
  OptimizerWorkerRequest,
  OptimizerWorkerResponse,
} from '../workers/optimizer.worker';

export type RunningMode = 'ga' | 'sa' | 'both' | 'sensitivity' | null;

export function useOptimizerWorker() {
  const workerRef = useRef<Worker | null>(null);
  const [runningMethod, setRunningMethod] = useState<RunningMode>(null);
  const [liveProgress, setLiveProgress] = useState<WorkerProgressPayload | null>(null);
  const [livePoints, setLivePoints] = useState<WorkerProgressPayload[]>([]);
  const [sensitivityProgress, setSensitivityProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      terminateWorker();
    };
  }, [terminateWorker]);

  const cancelRun = useCallback(() => {
    terminateWorker();
    setRunningMethod(null);
    setLiveProgress(null);
    setSensitivityProgress(null);
  }, [terminateWorker]);

  const spawnWorker = useCallback(
    (
      mode: Exclude<RunningMode, null>,
      req: OptimizerWorkerRequest,
      onMessage: (msg: OptimizerWorkerResponse) => void,
    ) => {
      terminateWorker();
      setErrorMsg(null);
      setRunningMethod(mode);
      setLiveProgress(null);
      setLivePoints([]);
      setSensitivityProgress(null);

      const worker = new Worker(
        new URL('../workers/optimizer.worker.ts', import.meta.url),
        { type: 'module' },
      );
      workerRef.current = worker;

      worker.onmessage = (ev: MessageEvent<OptimizerWorkerResponse>) => {
        const msg = ev.data;
        if (msg.type === 'progress') {
          setLiveProgress(msg.payload);
          setLivePoints((prev) => [...prev, msg.payload]);
        } else if (msg.type === 'sensitivity_progress') {
          setSensitivityProgress({ done: msg.done, total: msg.total, label: msg.label });
        } else if (msg.type === 'error') {
          setErrorMsg(msg.message);
          setRunningMethod(null);
          terminateWorker();
        } else {
          onMessage(msg);
        }
      };

      worker.onerror = (err) => {
        setErrorMsg(err.message || 'Gagal menjalankan Web Worker optimasi.');
        setRunningMethod(null);
        terminateWorker();
      };

      worker.postMessage(req);
    },
    [terminateWorker],
  );

  const startRun = useCallback(
    (
      payload:
        | {
            method: 'ga';
            rows: Record<string, number | string>[];
            spec: PlsModelSpec;
            baseResult: PlsResult;
            config: GaConfig;
            trueSegments?: number[];
            truePaths?: Record<number, Record<string, number>>;
            onComplete: (res: GaRunResult) => void;
          }
        | {
            method: 'sa';
            rows: Record<string, number | string>[];
            spec: PlsModelSpec;
            baseResult: PlsResult;
            config: SaConfig;
            trueSegments?: number[];
            truePaths?: Record<number, Record<string, number>>;
            onComplete: (res: SaRunResult) => void;
          },
    ) => {
      const req: OptimizerWorkerRequest =
        payload.method === 'ga'
          ? {
              type: 'run_ga',
              rows: payload.rows,
              spec: payload.spec,
              baseResult: payload.baseResult,
              config: payload.config,
              trueSegments: payload.trueSegments,
              truePaths: payload.truePaths,
            }
          : {
              type: 'run_sa',
              rows: payload.rows,
              spec: payload.spec,
              baseResult: payload.baseResult,
              config: payload.config,
              trueSegments: payload.trueSegments,
              truePaths: payload.truePaths,
            };

      spawnWorker(payload.method, req, (msg) => {
        if (msg.type === 'done_ga' && payload.method === 'ga') {
          setRunningMethod(null);
          terminateWorker();
          payload.onComplete(msg.result);
        } else if (msg.type === 'done_sa' && payload.method === 'sa') {
          setRunningMethod(null);
          terminateWorker();
          payload.onComplete(msg.result);
        }
      });
    },
    [spawnWorker, terminateWorker],
  );

  const startRunBoth = useCallback(
    (payload: {
      rows: Record<string, number | string>[];
      spec: PlsModelSpec;
      baseResult: PlsResult;
      gaConfig: GaConfig;
      saConfig: SaConfig;
      trueSegments?: number[];
      truePaths?: Record<number, Record<string, number>>;
      onComplete: (gaRes: GaRunResult, saRes: SaRunResult) => void;
    }) => {
      spawnWorker(
        'both',
        {
          type: 'run_both',
          rows: payload.rows,
          spec: payload.spec,
          baseResult: payload.baseResult,
          gaConfig: payload.gaConfig,
          saConfig: payload.saConfig,
          trueSegments: payload.trueSegments,
          truePaths: payload.truePaths,
        },
        (msg) => {
          if (msg.type === 'done_both') {
            setRunningMethod(null);
            terminateWorker();
            payload.onComplete(msg.gaResult, msg.saResult);
          }
        },
      );
    },
    [spawnWorker, terminateWorker],
  );

  const startRunSensitivity = useCallback(
    (payload: {
      rows: Record<string, number | string>[];
      spec: PlsModelSpec;
      baseResult: PlsResult;
      sharedConfig: SharedOptConfig;
      gaParams: Omit<GaConfig, keyof SharedOptConfig>;
      saParams: Omit<SaConfig, keyof SharedOptConfig>;
      suiteConfig: SensitivitySuiteConfig;
      onComplete: (res: SensitivitySuiteResult) => void;
    }) => {
      spawnWorker(
        'sensitivity',
        {
          type: 'run_sensitivity',
          rows: payload.rows,
          spec: payload.spec,
          baseResult: payload.baseResult,
          sharedConfig: payload.sharedConfig,
          gaParams: payload.gaParams,
          saParams: payload.saParams,
          suiteConfig: payload.suiteConfig,
        },
        (msg) => {
          if (msg.type === 'done_sensitivity') {
            setRunningMethod(null);
            terminateWorker();
            payload.onComplete(msg.result);
          }
        },
      );
    },
    [spawnWorker, terminateWorker],
  );

  return {
    runningMethod,
    liveProgress,
    livePoints,
    sensitivityProgress,
    errorMsg,
    startRun,
    startRunBoth,
    startRunSensitivity,
    cancelRun,
  };
}
