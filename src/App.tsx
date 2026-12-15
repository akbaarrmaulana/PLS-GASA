import { useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';
import {
  ArrowRight,
  Database,
  Layers,
  Play,
  Upload,
} from 'lucide-react';
import {
  DataInputSection,
  type DatasetSourceId,
  type SimUiParams,
} from './components/DataInputSection';
import { HeterogeneityDiagnosticsSection } from './components/HeterogeneityDiagnosticsSection';
import { ModelEditorSidebar } from './components/ModelEditorSidebar';
import {
  computeAutoLayout,
  type ConstructPos,
  type IndicatorSide,
  PathDiagramCanvas,
} from './components/PathDiagramCanvas';
import { SemResultsSection } from './components/SemResultsSection';
import { TabComparison } from './components/TabComparison';
import {
  type GaSpecificParams,
  TabGaSegmentation,
} from './components/TabGaSegmentation';
import { TabGuideValidation } from './components/TabGuideValidation';
import {
  type SaSpecificParams,
  TabSaSegmentation,
} from './components/TabSaSegmentation';
import type { SensitivitySuiteResult } from './engine/comparison';
import {
  computeDescriptiveStats,
  detectColumnTypes,
  preprocessDataset,
  validateModelSpec,
} from './engine/dataPrep';
import { runHeterogeneityDiagnostics } from './engine/diagnostics';
import { bootstrapPlsFull, estimatePls } from './engine/plsSem';
import {
  ECSI_MODEL_SPEC,
  SIM_MODEL_SPEC,
  generateSimulationData,
} from './engine/simulator';
import type {
  BootstrapFullResult,
  GaRunResult,
  MeasurementMode,
  PlsModelSpec,
  PlsResult,
  SaRunResult,
  SharedOptConfig,
} from './engine/types';
import { useOptimizerWorker } from './hooks/useOptimizerWorker';

type TabId = 'data' | 'ga' | 'sa' | 'compare' | 'guide';

function cloneSpec(spec: PlsModelSpec): PlsModelSpec {
  return {
    constructs: spec.constructs.map((c) => ({
      ...c,
      indicators: c.indicators.slice(),
    })),
    paths: spec.paths.map((p) => ({ ...p })),
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('data');
  const [datasetSource, setDatasetSource] = useState<DatasetSourceId>('sim');

  const [simParams, setSimParams] = useState<SimUiParams>({
    kSegments: 2,
    nTotal: 200,
    structNoise: 0.25,
    seed: 42,
  });

  const [ecsiData, setEcsiData] = useState<{
    columns: string[];
    rows: Record<string, number | string>[];
  } | null>(null);

  const [customData, setCustomData] = useState<{
    fileName: string;
    columns: string[];
    rows: Record<string, number | string>[];
  } | null>(null);

  const [idColumn, setIdColumn] = useState<string | undefined>(undefined);
  const [missingStrategy, setMissingStrategy] = useState<'drop' | 'mean'>('mean');

  const [activeSpec, setActiveSpec] = useState<PlsModelSpec>(() => cloneSpec(SIM_MODEL_SPEC));
  const [selectedConstruct, setSelectedConstruct] = useState<string | null>('X1');
  const [constructPositions, setConstructPositions] = useState<Record<string, ConstructPos>>(
    () => computeAutoLayout(SIM_MODEL_SPEC).positions,
  );
  const [indicatorSides, setIndicatorSides] = useState<Record<string, IndicatorSide>>(
    () => computeAutoLayout(SIM_MODEL_SPEC).sides,
  );
  const [layoutKey, setLayoutKey] = useState<string>('sim-init');

  const [nBoot, setNBoot] = useState<number>(200);
  const [bootSeed, setBootSeed] = useState<number>(42);
  const [clusterMethod, setClusterMethod] = useState<'kmeans' | 'ward'>('kmeans');
  const [nMin, setNMin] = useState<number>(20);

  const [plsResult, setPlsResult] = useState<PlsResult | null>(null);
  const [plsElapsedMs, setPlsElapsedMs] = useState<number>(0);
  const [bootResult, setBootResult] = useState<BootstrapFullResult | null>(null);
  const [bootElapsedMs, setBootElapsedMs] = useState<number>(0);
  const [bootRunN, setBootRunN] = useState<number | null>(null);

  // State Optimasi Bersama untuk Tab 2 (GA) & Tab 3 (SA)
  const [sharedOptConfig, setSharedOptConfig] = useState<SharedOptConfig>({
    kSegments: 2,
    nMin: 20,
    objMode: 'total_rss',
    initMode: 'kmeans',
    maxEvals: 500,
    seed: 42,
  });
  const [gaParams, setGaParams] = useState<GaSpecificParams>({
    popSize: 20,
    crossoverRate: 0.85,
    mutationRate: 0.05,
    elitismCount: 2,
    stagnationLimit: 15,
    useStage2: true,
  });
  const [saParams, setSaParams] = useState<SaSpecificParams>({
    t0: 10,
    alpha: 0.985,
    tMin: 0.001,
    moveScheme: 'adaptive_block',
    stagnationLimit: 180,
    useStage2: true,
  });
  const [gaResult, setGaResult] = useState<GaRunResult | null>(null);
  const [saResult, setSaResult] = useState<SaRunResult | null>(null);
  const [sensitivityResult, setSensitivityResult] = useState<SensitivitySuiteResult | null>(null);

  const optimizerWorker = useOptimizerWorker();

  // Muat preset CSV ECSI saat inisialisasi
  useEffect(() => {
    const parseUrlCsv = (
      url: string,
      onDone: (cols: string[], rows: Record<string, number | string>[]) => void,
    ) => {
      fetch(url)
        .then((res) => res.text())
        .then((text) => {
          const parsed = Papa.parse<Record<string, number | string>>(text, {
            header: true,
            dynamicTyping: true,
            skipEmptyLines: true,
          });
          if (parsed.data.length > 0) {
            const cols = parsed.meta.fields ?? Object.keys(parsed.data[0]);
            onDone(cols, parsed.data);
          }
        })
        .catch(() => {
          // Diabaikan bila belum tersedia saat preview statis tertentu
        });
    };

    parseUrlCsv('./data/ecsi_mobi.csv', (columns, rows) => setEcsiData({ columns, rows }));
  }, []);

  const simDataset = useMemo(
    () =>
      generateSimulationData({
        nTotal: simParams.nTotal,
        kSegments: simParams.kSegments,
        structNoise: simParams.structNoise,
        seed: simParams.seed,
      }),
    [simParams],
  );

  // Data mentah aktif sesuai pilihan pengguna
  const rawSource = useMemo(() => {
    if (datasetSource === 'ecsi' && ecsiData) {
      return {
        columns: ecsiData.columns,
        rows: ecsiData.rows,
        hasGroundTruth: false,
        title: 'Dataset Riil ECSI (mobi) — Kepuasan Pelanggan Seluler',
      };
    }
    if (datasetSource === 'custom') {
      if (customData) {
        return {
          columns: customData.columns,
          rows: customData.rows,
          hasGroundTruth: false,
          title: `Data Kustom — ${customData.fileName}`,
        };
      }
      return {
        columns: [],
        rows: [],
        hasGroundTruth: false,
        title: 'Data Kustom — Belum Ada Berkas Diunggah',
      };
    }
    return {
      columns: simDataset.columns,
      rows: simDataset.rows,
      hasGroundTruth: true,
      trueSegments: simDataset.trueSegments,
      truePaths: simDataset.truePaths,
      title: `Data Simulasi K=${simParams.kSegments} (N=${simParams.nTotal}, σ=${simParams.structNoise})`,
    };
  }, [datasetSource, ecsiData, customData, simDataset, simParams]);

  const { numericColumns, categoricalColumns } = useMemo(
    () => detectColumnTypes(rawSource.columns, rawSource.rows),
    [rawSource],
  );

  const descriptiveStats = useMemo(
    () => computeDescriptiveStats(rawSource.columns, rawSource.rows),
    [rawSource],
  );

  const preprocessed = useMemo(
    () =>
      preprocessDataset(rawSource.rows, numericColumns, {
        idColumn,
        missingStrategy,
      }),
    [rawSource.rows, numericColumns, idColumn, missingStrategy],
  );

  // Sinkronkan skema model & layout saat user mengganti sumber data
  const applyPresetModel = (source: DatasetSourceId, customCols?: string[], keySuffix = '') => {
    let nextSpec: PlsModelSpec;
    let nextNMin = 20;
    let nextK = 2;
    if (source === 'ecsi') {
      nextSpec = cloneSpec(ECSI_MODEL_SPEC);
      setIdColumn(undefined);
    } else if (source === 'custom') {
      nextSpec = { constructs: [], paths: [] };
      const customCount = customData?.rows.length ?? 60;
      nextNMin = Math.min(20, Math.max(6, Math.floor(customCount / 5)));
    } else {
      nextSpec = cloneSpec(SIM_MODEL_SPEC);
      setIdColumn(undefined);
      nextK = simParams.kSegments;
    }

    setNMin(nextNMin);
    setSharedOptConfig((prev) => ({ ...prev, kSegments: nextK, nMin: nextNMin }));
    setPlsResult(null);
    setBootResult(null);
    setBootRunN(null);
    setGaResult(null);
    setSaResult(null);
    setSensitivityResult(null);
    setActiveSpec(nextSpec);
    setSelectedConstruct(nextSpec.constructs[0]?.name ?? null);
    const auto = computeAutoLayout(nextSpec);
    setConstructPositions(auto.positions);
    setIndicatorSides(auto.sides);
    setLayoutKey(`${source}-${Date.now()}-${keySuffix}`);
    void customCols;
  };

  const handleSelectSource = (src: DatasetSourceId) => {
    const prevSource = datasetSource;
    setDatasetSource(src);
    if (src === 'custom') {
      if (prevSource === 'custom') return;
      if (customData) {
        const types = detectColumnTypes(customData.columns, customData.rows);
        setIdColumn(types.categoricalColumns[0]);
        applyPresetModel('custom', types.numericColumns, customData.fileName);
      } else {
        setIdColumn(undefined);
        applyPresetModel('custom', [], 'empty');
      }
    } else {
      applyPresetModel(src);
    }
  };

  const handleUploadCsvFile = (file: File) => {
    Papa.parse<Record<string, number | string>>(file, {
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
      complete: (res) => {
        if (res.data.length === 0) return;
        const cols = res.meta.fields ?? Object.keys(res.data[0]);
        const types = detectColumnTypes(cols, res.data);
        setCustomData({ fileName: file.name, columns: cols, rows: res.data });
        setDatasetSource('custom');
        setIdColumn(types.categoricalColumns[0]);
        const emptySpec: PlsModelSpec = { constructs: [], paths: [] };
        setActiveSpec(emptySpec);
        setSelectedConstruct(null);
        setConstructPositions({});
        setIndicatorSides({});
        setPlsResult(null);
        setBootResult(null);
        setBootRunN(null);
        const nextNMin = Math.min(20, Math.max(6, Math.floor(res.data.length / 5)));
        setNMin(nextNMin);
        setSharedOptConfig((prev) => ({ ...prev, kSegments: 2, nMin: nextNMin }));
        setLayoutKey(`custom-${file.name}-${Date.now()}`);
      },
    });
  };

  // Aksi Editor Path Diagram & Konstruk
  const handleAddConstruct = () => {
    const existingNames = new Set(activeSpec.constructs.map((c) => c.name));
    let idx = activeSpec.constructs.length + 1;
    while (existingNames.has(`L${idx}`)) idx++;
    const newName = `L${idx}`;

    setActiveSpec((prev) => ({
      ...prev,
      constructs: [
        ...prev.constructs,
        {
          id: newName,
          name: newName,
          mode: 'A',
          indicators: [],
        },
      ],
    }));
    setSelectedConstruct(newName);
    const count = activeSpec.constructs.length;
    setConstructPositions((prev) => ({
      ...prev,
      [newName]: {
        x: 200 + (count % 4) * 180,
        y: 160 + Math.floor(count / 4) * 180,
      },
    }));
    setIndicatorSides((prev) => ({ ...prev, [newName]: 'top' }));
  };

  const handleRemoveConstruct = (name: string) => {
    setActiveSpec((prev) => {
      const constructs = prev.constructs.filter((c) => c.name !== name);
      const paths = prev.paths.filter((p) => p.from !== name && p.to !== name);
      return { constructs, paths };
    });
    setConstructPositions((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setIndicatorSides((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
    if (selectedConstruct === name) {
      setSelectedConstruct(activeSpec.constructs.find((c) => c.name !== name)?.name ?? null);
    }
  };

  const handleRenameConstruct = (oldName: string, newName: string) => {
    if (!newName || oldName === newName) return;
    if (activeSpec.constructs.some((c) => c.name === newName)) return;

    setActiveSpec((prev) => ({
      constructs: prev.constructs.map((c) =>
        c.name === oldName ? { ...c, name: newName } : c,
      ),
      paths: prev.paths.map((p) => ({
        from: p.from === oldName ? newName : p.from,
        to: p.to === oldName ? newName : p.to,
      })),
    }));
    setConstructPositions((prev) => {
      const next = { ...prev };
      if (prev[oldName]) next[newName] = prev[oldName];
      delete next[oldName];
      return next;
    });
    setIndicatorSides((prev) => {
      const next = { ...prev };
      next[newName] = prev[oldName] ?? 'left';
      delete next[oldName];
      return next;
    });
    if (selectedConstruct === oldName) setSelectedConstruct(newName);
  };

  const handleChangeMode = (constructName: string, mode: MeasurementMode) => {
    setActiveSpec((prev) => ({
      ...prev,
      constructs: prev.constructs.map((c) =>
        c.name === constructName ? { ...c, mode } : c,
      ),
    }));
  };

  const handleToggleIndicator = (constructName: string, indicator: string) => {
    setActiveSpec((prev) => ({
      ...prev,
      constructs: prev.constructs.map((c) => {
        if (c.name !== constructName) return c;
        const exists = c.indicators.includes(indicator);
        const indicators = exists
          ? c.indicators.filter((x) => x !== indicator)
          : [...c.indicators, indicator];
        return { ...c, indicators };
      }),
    }));
  };

  const handleAddPath = (from: string, to: string) => {
    if (!from || !to || from === to) return;
    setActiveSpec((prev) => {
      if (prev.paths.some((p) => p.from === from && p.to === to)) return prev;
      return {
        ...prev,
        paths: [...prev.paths, { from, to }],
      };
    });
  };

  const handleRemovePath = (from: string, to: string) => {
    setActiveSpec((prev) => ({
      ...prev,
      paths: prev.paths.filter((p) => !(p.from === from && p.to === to)),
    }));
  };

  // Validasi model & estimasi SEM-PLS + Bootstrap + Diagnostik Heterogenitas
  const validation = useMemo(
    () => validateModelSpec(activeSpec, numericColumns, preprocessed.rows.length),
    [activeSpec, numericColumns, preprocessed.rows.length],
  );

  // Reset hasil estimasi PLS, Bootstrap, & GA/SA bila data atau model berubah
  useEffect(() => {
    setPlsResult(null);
    setBootResult(null);
    setBootRunN(null);
    setGaResult(null);
    setSaResult(null);
    setSensitivityResult(null);
  }, [preprocessed.rows, activeSpec]);

  const handleRunPls = () => {
    if (!validation.valid || preprocessed.rows.length < 4) return;
    const t0 = performance.now();
    const res = estimatePls(preprocessed.rows, activeSpec);
    const ms = performance.now() - t0;
    setPlsResult(res);
    setPlsElapsedMs(ms);
    setBootResult(null);
    setBootRunN(null);
  };

  const handleRunBootstrap = (customN?: number) => {
    if (!validation.valid || preprocessed.rows.length < 4) return;
    const targetN = customN ?? nBoot;
    let base = plsResult;
    if (!base) {
      const tPls0 = performance.now();
      base = estimatePls(preprocessed.rows, activeSpec);
      setPlsResult(base);
      setPlsElapsedMs(performance.now() - tPls0);
    }
    const nextSeed = bootSeed + 1;
    setBootSeed(nextSeed);
    const t0 = performance.now();
    const boot = bootstrapPlsFull(preprocessed.rows, activeSpec, base, targetN, 0.05, nextSeed);
    const ms = performance.now() - t0;
    setBootResult(boot);
    setBootElapsedMs(ms);
    setBootRunN(targetN);
  };

  const diagnostics = useMemo(() => {
    if (!validation.valid || !plsResult) return null;
    return runHeterogeneityDiagnostics(preprocessed.rows, activeSpec, plsResult, {
      method: clusterMethod,
      nMin,
      seed: 42,
    });
  }, [validation.valid, preprocessed.rows, activeSpec, plsResult, clusterMethod, nMin]);

  const navItems: { id: TabId; label: string }[] = [
    { id: 'data', label: 'Data & SEM' },
    { id: 'ga', label: 'GA (PLS-GAS)' },
    { id: 'sa', label: 'SA (PLS-SA)' },
    { id: 'compare', label: 'Perbandingan' },
    { id: 'guide', label: 'Panduan' },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Floating Pill Navbar */}
      <header className="sticky top-4 z-30 px-4 pt-4">
        <div className="max-w-6xl mx-auto bg-white/95 backdrop-blur rounded-full border border-slate-200 shadow-md shadow-slate-200/50 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-orange-700 text-white flex items-center justify-center font-extrabold text-sm">
              PG
            </div>
            <span className="font-bold text-slate-900 tracking-tight text-base">
              PLS-<span className="text-orange-700">GASA</span>
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-orange-50 text-orange-800 font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setActiveTab('data')}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Analisis SEM
          </button>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 pt-9 pb-16 flex-1 space-y-8">
        {/* Hero Ringkas */}
        <section className="text-center max-w-3xl mx-auto">
          <h1 className="font-extrabold text-3xl sm:text-5xl text-slate-900 tracking-tight leading-tight">
            Segmentasi{' '}
            <span className="text-orange-700">PLS-SEM</span>{' '}
            dengan GA &amp; SA
          </h1>

          <p className="mt-4 text-slate-600 text-sm sm:text-base leading-relaxed">
            Bangun Path Diagram interaktif, deteksi indikasi <em>unobserved heterogeneity</em>,
            lalu bandingkan kinerja <strong>PLS-GAS (Genetic Algorithm)</strong> dan{' '}
            <strong>PLS-SA (Simulated Annealing)</strong> langsung di browser.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                handleSelectSource('sim');
                setActiveTab('data');
              }}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors cursor-pointer ${
                datasetSource === 'sim'
                  ? 'bg-orange-700 hover:bg-orange-800 text-white shadow-sm'
                  : 'bg-white border border-slate-300 text-slate-800 hover:border-orange-700'
              }`}
            >
              <Database className="w-4 h-4" />
              Data Simulasi
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSource('ecsi');
                setActiveTab('data');
              }}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors cursor-pointer ${
                datasetSource === 'ecsi'
                  ? 'bg-orange-700 hover:bg-orange-800 text-white shadow-sm'
                  : 'bg-white border border-slate-300 text-slate-800 hover:border-orange-700'
              }`}
            >
              <Layers className="w-4 h-4" />
              ECSI (mobi, N=250)
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSource('custom');
                setActiveTab('data');
              }}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors cursor-pointer ${
                datasetSource === 'custom'
                  ? 'bg-orange-700 hover:bg-orange-800 text-white shadow-sm'
                  : 'bg-white border border-slate-300 text-slate-800 hover:border-orange-700'
              }`}
            >
              <Upload className="w-4 h-4" />
              Upload CSV Kustom
            </button>
          </div>
        </section>

        {/* TAB 1: DATA, PATH DIAGRAM BUILDER, HASIL SEM, & DIAGNOSTIK HETEROGENITAS */}
        {activeTab === 'data' && (
          <div className="space-y-8">
            <DataInputSection
              datasetSource={datasetSource}
              onSelectSource={handleSelectSource}
              simParams={simParams}
              onChangeSimParams={(next) => setSimParams(next)}
              onRegenerateSim={() =>
                setSimParams((prev) => ({ ...prev, seed: prev.seed + 1 }))
              }
              onUploadCsvFile={handleUploadCsvFile}
              customFileName={customData?.fileName ?? null}
              allColumns={rawSource.columns}
              numericColumns={numericColumns}
              categoricalColumns={categoricalColumns}
              idColumn={idColumn}
              onChangeIdColumn={setIdColumn}
              missingStrategy={missingStrategy}
              onChangeMissingStrategy={setMissingStrategy}
              rows={preprocessed.rows}
              stats={descriptiveStats}
              droppedCount={preprocessed.droppedCount}
              imputedCount={preprocessed.imputedCount}
              zeroVarianceCols={preprocessed.zeroVarianceCols}
              hasGroundTruth={rawSource.hasGroundTruth}
            />

            {/* Bagian 2: Interactive Path Diagram Builder + Inspector */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-orange-700">
                    Bagian 2 — Interactive Path Diagram Builder (Mode A / Mode B / Mixed)
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                    Diagram Jalur &amp; Spesifikasi Model Struktural
                  </h2>
                </div>
                <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-slate-100 text-slate-800">
                  {activeSpec.constructs.length} Konstruk • {activeSpec.paths.length} Jalur •{' '}
                  {validation.modelType}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-8">
                  <PathDiagramCanvas
                    spec={activeSpec}
                    plsResult={plsResult}
                    bootResult={bootResult}
                    selectedConstruct={selectedConstruct}
                    onSelectConstruct={setSelectedConstruct}
                    positions={constructPositions}
                    onChangePositions={setConstructPositions}
                    indicatorSides={indicatorSides}
                    onUpdateIndicatorSide={(cName, side) =>
                      setIndicatorSides((prev) => ({ ...prev, [cName]: side }))
                    }
                    onAddConstruct={handleAddConstruct}
                    onAddPath={handleAddPath}
                    onRemovePath={handleRemovePath}
                    layoutKey={layoutKey}
                  />
                </div>

                <div className="lg:col-span-4">
                  <ModelEditorSidebar
                    spec={activeSpec}
                    validation={validation}
                    numericColumns={numericColumns}
                    selectedConstruct={selectedConstruct}
                    onSelectConstruct={(name) => setSelectedConstruct(name)}
                    indicatorSides={indicatorSides}
                    onUpdateIndicatorSide={(cName, side) =>
                      setIndicatorSides((prev) => ({ ...prev, [cName]: side }))
                    }
                    onRenameConstruct={handleRenameConstruct}
                    onChangeMode={handleChangeMode}
                    onToggleIndicator={handleToggleIndicator}
                    onAddConstruct={handleAddConstruct}
                    onRemoveConstruct={handleRemoveConstruct}
                    onAddPath={handleAddPath}
                    onRemovePath={handleRemovePath}
                  />
                </div>
              </div>
            </section>

            {/* Bagian 3: Hasil Lengkap SEM-PLS */}
            <SemResultsSection
              title={rawSource.title}
              spec={activeSpec}
              validationValid={validation.valid}
              plsResult={plsResult}
              bootResult={bootResult}
              plsElapsedMs={plsElapsedMs}
              bootElapsedMs={bootElapsedMs}
              nBoot={nBoot}
              bootRunN={bootRunN}
              onChangeNBoot={setNBoot}
              onRunPls={handleRunPls}
              onRunBootstrap={handleRunBootstrap}
            />

            {/* Bagian 4: Diagnostik Unobserved Heterogeneity */}
            <HeterogeneityDiagnosticsSection
              diagnostics={diagnostics}
              clusterMethod={clusterMethod}
              onChangeClusterMethod={setClusterMethod}
              nMin={nMin}
              onChangeNMin={setNMin}
              onProceedToSegment={(tab, recK) => {
                setSharedOptConfig((prev) => ({
                  ...prev,
                  kSegments: Math.max(2, recK),
                  nMin: Math.min(nMin, Math.max(4, Math.floor(preprocessed.rows.length / Math.max(2, recK)) - 1)),
                }));
                setActiveTab(tab);
              }}
            />
          </div>
        )}

        {/* TAB 2: GENETIC ALGORITHM (PLS-GAS) */}
        {activeTab === 'ga' && (
          <TabGaSegmentation
            spec={activeSpec}
            baseResult={plsResult}
            rows={preprocessed.rows}
            idColumn={idColumn}
            sharedConfig={sharedOptConfig}
            onChangeSharedConfig={setSharedOptConfig}
            gaParams={gaParams}
            onChangeGaParams={setGaParams}
            result={gaResult}
            nBoot={nBoot}
            onChangeNBoot={setNBoot}
            constructPositions={constructPositions}
            onChangeConstructPositions={setConstructPositions}
            indicatorSides={indicatorSides}
            onUpdateIndicatorSide={(cName, side) =>
              setIndicatorSides((prev) => ({ ...prev, [cName]: side }))
            }
            isRunning={optimizerWorker.runningMethod === 'ga'}
            isOtherRunning={
              optimizerWorker.runningMethod !== null && optimizerWorker.runningMethod !== 'ga'
            }
            liveProgress={optimizerWorker.runningMethod === 'ga' ? optimizerWorker.liveProgress : null}
            onRun={(cfg) => {
              if (!plsResult) return;
              optimizerWorker.startRun({
                method: 'ga',
                rows: preprocessed.rows,
                spec: activeSpec,
                baseResult: plsResult,
                config: cfg,
                trueSegments: rawSource.trueSegments,
                truePaths: rawSource.truePaths,
                onComplete: (res) => setGaResult(res),
              });
            }}
            onCancel={optimizerWorker.cancelRun}
          />
        )}

        {/* TAB 3: SIMULATED ANNEALING (PLS-SA) */}
        {activeTab === 'sa' && (
          <TabSaSegmentation
            spec={activeSpec}
            baseResult={plsResult}
            rows={preprocessed.rows}
            idColumn={idColumn}
            sharedConfig={sharedOptConfig}
            onChangeSharedConfig={setSharedOptConfig}
            saParams={saParams}
            onChangeSaParams={setSaParams}
            result={saResult}
            nBoot={nBoot}
            onChangeNBoot={setNBoot}
            constructPositions={constructPositions}
            onChangeConstructPositions={setConstructPositions}
            indicatorSides={indicatorSides}
            onUpdateIndicatorSide={(cName, side) =>
              setIndicatorSides((prev) => ({ ...prev, [cName]: side }))
            }
            isRunning={optimizerWorker.runningMethod === 'sa'}
            isOtherRunning={
              optimizerWorker.runningMethod !== null && optimizerWorker.runningMethod !== 'sa'
            }
            liveProgress={optimizerWorker.runningMethod === 'sa' ? optimizerWorker.liveProgress : null}
            onRun={(cfg) => {
              if (!plsResult) return;
              optimizerWorker.startRun({
                method: 'sa',
                rows: preprocessed.rows,
                spec: activeSpec,
                baseResult: plsResult,
                config: cfg,
                trueSegments: rawSource.trueSegments,
                truePaths: rawSource.truePaths,
                onComplete: (res) => setSaResult(res),
              });
            }}
            onCancel={optimizerWorker.cancelRun}
          />
        )}

        {/* TAB 4: PERBANDINGAN 5 METODE & UJI SENSITIVITAS */}
        {activeTab === 'compare' && (
          <TabComparison
            spec={activeSpec}
            baseResult={plsResult}
            rows={preprocessed.rows}
            idColumn={idColumn}
            hasGroundTruth={rawSource.hasGroundTruth}
            trueSegments={rawSource.trueSegments}
            truePaths={rawSource.truePaths}
            sharedConfig={sharedOptConfig}
            gaResult={gaResult}
            saResult={saResult}
            sensitivityResult={sensitivityResult}
            isRunningBoth={optimizerWorker.runningMethod === 'both'}
            isRunningSensitivity={optimizerWorker.runningMethod === 'sensitivity'}
            isBusyOther={
              optimizerWorker.runningMethod === 'ga' || optimizerWorker.runningMethod === 'sa'
            }
            sensitivityProgress={optimizerWorker.sensitivityProgress}
            onRunBoth={() => {
              if (!plsResult) return;
              optimizerWorker.startRunBoth({
                rows: preprocessed.rows,
                spec: activeSpec,
                baseResult: plsResult,
                gaConfig: { ...sharedOptConfig, ...gaParams },
                saConfig: { ...sharedOptConfig, ...saParams },
                trueSegments: rawSource.trueSegments,
                truePaths: rawSource.truePaths,
                onComplete: (gRes, sRes) => {
                  setGaResult(gRes);
                  setSaResult(sRes);
                },
              });
            }}
            onRunSensitivity={(suiteConfig) => {
              if (!plsResult) return;
              optimizerWorker.startRunSensitivity({
                rows: preprocessed.rows,
                spec: activeSpec,
                baseResult: plsResult,
                sharedConfig: sharedOptConfig,
                gaParams,
                saParams,
                suiteConfig,
                onComplete: (sensRes) => setSensitivityResult(sensRes),
              });
            }}
            onCancel={optimizerWorker.cancelRun}
          />
        )}

        {/* TAB 5: PANDUAN & VALIDASI SEMINR */}
        {activeTab === 'guide' && <TabGuideValidation />}
      </main>
    </div>
  );
}
