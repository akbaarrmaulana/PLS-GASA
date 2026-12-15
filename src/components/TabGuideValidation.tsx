import { useState } from 'react';
import Papa from 'papaparse';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Compass,
  HelpCircle,
  Play,
  ShieldCheck,
  Sliders,
  Table2,
} from 'lucide-react';
import { estimatePls } from '../engine/plsSem';
import { ECSI_MODEL_SPEC, SIM_MODEL_SPEC } from '../engine/simulator';
import type { PlsModelSpec } from '../engine/types';

type GuideSectionFilter =
  | 'all'
  | 'workflow'
  | 'math'
  | 'rules'
  | 'troubleshooting'
  | 'validation';

interface LiveValidationRow {
  benchmark: string;
  modelType: string;
  maxPathDiff: number;
  maxR2Diff: number;
  maxR2AdjDiff: number;
  maxOuterDiff: number;
  maxRelDiff: number | null;
  iterations: number;
  passed: boolean;
}

interface BenchmarkSpec {
  name: string;
  url: string;
  spec: PlsModelSpec;
  refPaths: Record<string, number>;
  refR2: Record<string, number>;
  refR2Adj: Record<string, number>;
  outerKind: 'loading' | 'weight';
  refOuterKey: string;
  refOuter: number[];
  refAlpha?: Record<string, number>;
  refCr?: Record<string, number>;
  refAve?: Record<string, number>;
}

const SEMINR_BENCHMARKS: BenchmarkSpec[] = [
  {
    name: 'Simulasi K=2 — Full Mode A (N=200)',
    url: './data/sim_data_k2.csv',
    spec: SIM_MODEL_SPEC,
    refPaths: {
      'X1->M': 0.5647798657,
      'X2->M': 0.3812078444,
      'X1->Y': 0.7459291837,
      'M->Y': 0.228648662,
    },
    refR2: { M: 0.4459669043, Y: 0.7958083714 },
    refR2Adj: { M: 0.440342, Y: 0.793735 },
    outerKind: 'loading',
    refOuterKey: 'X1',
    refOuter: [0.9489784855, 0.935157162, 0.93393378],
    refAlpha: { X1: 0.933, X2: 0.945, M: 0.946, Y: 0.943 },
    refCr: { X1: 0.957, X2: 0.965, M: 0.966, Y: 0.964 },
    refAve: { X1: 0.882, X2: 0.902, M: 0.903, Y: 0.898 },
  },
  {
    name: 'Simulasi K=2 — Mixed Mode (X1=Mode B)',
    url: './data/sim_data_k2.csv',
    spec: {
      ...SIM_MODEL_SPEC,
      constructs: SIM_MODEL_SPEC.constructs.map((c) =>
        c.name === 'X1' ? { ...c, mode: 'B' as const } : c,
      ),
    },
    refPaths: {
      'X1->M': 0.5646572864,
      'X2->M': 0.3816428979,
      'X1->Y': 0.7499809385,
      'M->Y': 0.2267333006,
    },
    refR2: { M: 0.4457911648, Y: 0.8002835627 },
    refR2Adj: { M: 0.44016465, Y: 0.798256 },
    outerKind: 'weight',
    refOuterKey: 'X1',
    refOuter: [0.2616452202, 0.483596537, 0.3183478039],
  },
  {
    name: 'Simulasi K=2 — Full Mode B (Semua Formatif)',
    url: './data/sim_data_k2.csv',
    spec: {
      ...SIM_MODEL_SPEC,
      constructs: SIM_MODEL_SPEC.constructs.map((c) => ({ ...c, mode: 'B' as const })),
    },
    refPaths: {
      'X1->M': 0.570568,
      'X2->M': 0.393787,
      'X1->Y': 0.744294,
      'M->Y': 0.23846,
    },
    refR2: { M: 0.456003, Y: 0.805714 },
    refR2Adj: { M: 0.45048, Y: 0.803742 },
    outerKind: 'weight',
    refOuterKey: 'X1',
    refOuter: [0.264037, 0.475614, 0.324185],
  },
  {
    name: 'ECSI Riil (mobi, N=250, 7 Konstruk, 12 Jalur)',
    url: './data/ecsi_mobi.csv',
    spec: ECSI_MODEL_SPEC,
    refPaths: {
      'IMAG->CUEX': 0.5049139336,
      'IMAG->CUSA': 0.1787395001,
      'IMAG->CUSL': 0.1957553331,
      'CUEX->PERQ': 0.5567489624,
      'CUEX->PERV': 0.0499883925,
      'CUEX->CUSA': 0.0625228695,
      'PERQ->PERV': 0.5583043795,
      'PERQ->CUSA': 0.51202394,
      'PERV->CUSA': 0.1947651042,
      'CUSA->CUSCO': 0.5280662463,
      'CUSA->CUSL': 0.4854776236,
      'CUSCO->CUSL': 0.066926069,
    },
    refR2: {
      CUEX: 0.2549380804,
      PERQ: 0.3099694071,
      PERV: 0.3452789419,
      CUSA: 0.6810782914,
      CUSCO: 0.2788539604,
      CUSL: 0.4569444547,
    },
    refR2Adj: {
      CUEX: 0.251934,
      PERQ: 0.307187,
      PERV: 0.339978,
      CUSA: 0.675871,
      CUSCO: 0.275946,
      CUSL: 0.450322,
    },
    outerKind: 'loading',
    refOuterKey: 'IMAG',
    refOuter: [0.746032, 0.569205, 0.655221, 0.742989, 0.727932],
    refAlpha: {
      IMAG: 0.723,
      CUEX: 0.452,
      PERQ: 0.877,
      PERV: 0.824,
      CUSA: 0.779,
      CUSCO: 1.0,
      CUSL: 0.472,
    },
    refCr: {
      IMAG: 0.819,
      CUEX: 0.733,
      PERQ: 0.905,
      PERV: 0.918,
      CUSA: 0.871,
      CUSCO: 1.0,
      CUSL: 0.722,
    },
    refAve: {
      IMAG: 0.478,
      CUEX: 0.48,
      PERQ: 0.577,
      PERV: 0.848,
      CUSA: 0.693,
      CUSCO: 1.0,
      CUSL: 0.517,
    },
  },
];

const WORKFLOW_STEPS = [
  {
    no: '1',
    title: 'Pilih atau Unggah Data (.csv)',
    detail:
      'Gunakan Simulasi Multi-Segmen (punya ground truth untuk evaluasi ARI & Hit Rate), data riil ECSI (mobi, N = 250), atau Upload CSV Kustom untuk data Anda sendiri (mis. data wilayah Kab/Kota atau survei). Parser otomatis membaca desimal titik (5.97) maupun desimal koma format Indonesia (5,97 atau 1.234,56), serta memisahkan kolom ID teks dari indikator numerik.',
  },
  {
    no: '2',
    title: 'Susun Path Diagram di Kanvas & Inspektor',
    detail:
      'Untuk data preset, diagram awal sudah tersedia dan bebas dimodifikasi. Untuk Upload CSV Kustom, kanvas sengaja dimulai kosong agar peneliti menyusun modelnya sendiri: klik "+ Tambah Konstruk", pilih Mode A (Reflektif: panah keluar) atau Mode B (Formatif: panah masuk), centang indikator pada Inspektor Model, lalu aktifkan "Tarik Jalur" untuk menghubungkan antarkonstruk (harus membentuk DAG tanpa siklus).',
  },
  {
    no: '3',
    title: 'Jalankan Run PLS & Run Bootstrap Secara Terpisah',
    detail:
      'Setelah status model Valid, klik "Run PLS" pada Bagian 3 untuk menghitung estimasi model agregat (Outer Loadings/Weights, AVE, CR, Alpha, VIF, Fornell-Larcker, Cross-Loadings, R², f², GoF, dan SRMR). Selanjutnya atur jumlah subsampel n_bootstrap (20–5000) dan klik "Run Bootstrap" untuk memperoleh SE, t-stat, p-value, dan 95% CI pada model struktural maupun indikator.',
  },
  {
    no: '4',
    title: 'Periksa Indikasi Unobserved Heterogeneity',
    detail:
      'Pada Bagian 4, sistem menganalisis residual struktural model agregat memakai Bimodality Coefficient (BC), uji Jarque–Bera, uji Breusch–Pagan, deteksi Cancellation Effect, serta Pre-Screening K = 1..4 dengan K-Means/Ward pada fitur gradien jalur. Kurva Elbow Total RSS & AIC3 membantu memilih kandidat jumlah segmen K sebelum optimasi.',
  },
  {
    no: '5',
    title: 'Jalankan Segmentasi GA (Tab 2) & SA (Tab 3)',
    detail:
      'Tab 2 (PLS-GAS) dan Tab 3 (PLS-SA) memakai parameter umum yang sinkron (K, n_min, Fungsi Objektif, Initial Solution, Budget Evaluasi, dan Seed) agar perbandingan adil. Keduanya berjalan di Web Worker (non-blocking). Setelah selesai, Anda dapat menguji signifikansi jalur tiap segmen lewat kontrol n_bootstrap & tombol "Uji Hipotesis" di bagian Path Diagram per Segmen.',
  },
  {
    no: '6',
    title: 'Bandingkan 5 Metode & Uji Statistik di Tab 4',
    detail:
      'Bandingkan SEM Biasa (Agregat), K-Means, Ward, PLS-GAS, dan PLS-SA secara serentak. Penyelarasan label antarsegmen memakai Hungarian Algorithm. Jalankan juga Uji Sensitivitas Multi-Seed untuk memperoleh Boxplot stabilitas RSS serta uji non-parametrik Wilcoxon Signed-Rank, lalu ekspor tabel CSV atau grafik PNG.',
  },
];

const RULE_OF_THUMB_ROWS = [
  { metric: 'Outer Loading (Mode A)', threshold: '≥ 0,708 (≥ 0,60 eksploratori)', meaning: 'Validitas konvergen indikator reflektif.' },
  { metric: 'AVE (Average Variance Extracted)', threshold: '≥ 0,50', meaning: 'Konstruk menjelaskan ≥ 50% varians indikatornya.' },
  { metric: 'Composite Reliability (CR) & α', threshold: '≥ 0,70 (0,60–0,70 cukup)', meaning: 'Konsistensi internal konstruk reflektif.' },
  { metric: 'Outer VIF (Multikolinearitas)', threshold: '< 5,0 (ideal < 3,3)', meaning: 'Wajib diperiksa pada Mode B agar bobot stabil.' },
  { metric: 'Fornell–Larcker Criterion', threshold: '√AVE > korelasi antar konstruk', meaning: 'Validitas diskriminan antarkonstruk.' },
  { metric: 'R² Struktural (Inner)', threshold: '0,75 Kuat • 0,50 Sedang • 0,25 Lemah', meaning: 'Proporsi varians konstruk endogen yang dijelaskan.' },
  { metric: 'Effect Size (f²)', threshold: '0,35 Besar • 0,15 Sedang • 0,02 Kecil', meaning: 'Kontribusi prediktor spesifik terhadap R² tujuan.' },
  { metric: 'SRMR & GoF Tenenhaus', threshold: 'SRMR < 0,08 • GoF ≥ 0,36 (besar)', meaning: 'Kesesuaian model menyeluruh (outer + inner).' },
  { metric: 'Bimodality Coefficient (BC)', threshold: 'BC > 0,555', meaning: 'Indikasi distribusi residual bercabang/campuran ≥ 2 segmen.' },
  { metric: 'Jarque–Bera & Breusch–Pagan', threshold: 'p-value < 0,05', meaning: 'Residual non-normal atau varians tak konstan (indikasi heterogenitas).' },
  { metric: 'Adjusted Rand Index (ARI)', threshold: 'Mendekati 1,0 (simulasi)', meaning: 'Kesesuaian partisi terpulihkan vs ground truth / GA vs SA.' },
];

export function TabGuideValidation() {
  const [sectionFilter, setSectionFilter] = useState<GuideSectionFilter>('all');
  const [liveRows, setLiveRows] = useState<LiveValidationRow[] | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const showSection = (sec: Exclude<GuideSectionFilter, 'all'>) =>
    sectionFilter === 'all' || sectionFilter === sec;

  const handleRunLiveCheck = async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const results: LiveValidationRow[] = [];
      for (const bm of SEMINR_BENCHMARKS) {
        const res = await fetch(bm.url);
        if (!res.ok) {
          throw new Error(`Gagal memuat berkas uji ${bm.url} (HTTP ${res.status})`);
        }
        const text = await res.text();
        const parsed = Papa.parse<Record<string, number | string>>(text, {
          header: true,
          dynamicTyping: true,
          skipEmptyLines: true,
        });
        const est = estimatePls(parsed.data, bm.spec, { tol: 1e-8 });

        let maxPathDiff = 0;
        for (const [k, v] of Object.entries(bm.refPaths)) {
          maxPathDiff = Math.max(maxPathDiff, Math.abs((est.paths[k] ?? 0) - v));
        }
        let maxR2Diff = 0;
        for (const [k, v] of Object.entries(bm.refR2)) {
          maxR2Diff = Math.max(maxR2Diff, Math.abs((est.r2[k] ?? 0) - v));
        }
        let maxR2AdjDiff = 0;
        for (const [k, v] of Object.entries(bm.refR2Adj)) {
          maxR2AdjDiff = Math.max(maxR2AdjDiff, Math.abs((est.r2Adj[k] ?? 0) - v));
        }

        const actualOuter =
          bm.outerKind === 'loading'
            ? est.loadings[bm.refOuterKey] ?? []
            : est.weights[bm.refOuterKey] ?? [];
        let maxOuterDiff = 0;
        bm.refOuter.forEach((refVal, idx) => {
          maxOuterDiff = Math.max(maxOuterDiff, Math.abs((actualOuter[idx] ?? 0) - refVal));
        });

        let maxRelDiff: number | null = null;
        if (bm.refAlpha && bm.refCr && bm.refAve) {
          let rMax = 0;
          for (const [c, v] of Object.entries(bm.refAlpha)) {
            rMax = Math.max(rMax, Math.abs((est.cronbachAlpha[c] ?? 0) - v));
          }
          for (const [c, v] of Object.entries(bm.refCr)) {
            rMax = Math.max(rMax, Math.abs((est.cr[c] ?? 0) - v));
          }
          for (const [c, v] of Object.entries(bm.refAve)) {
            rMax = Math.max(rMax, Math.abs((est.ave[c] ?? 0) - v));
          }
          maxRelDiff = rMax;
        }

        const passed =
          maxPathDiff < 1e-5 &&
          maxR2Diff < 1e-5 &&
          maxR2AdjDiff < 1e-5 &&
          maxOuterDiff < 1e-4 &&
          (maxRelDiff === null || maxRelDiff < 1e-3);

        results.push({
          benchmark: bm.name,
          modelType: est.modelType,
          maxPathDiff,
          maxR2Diff,
          maxR2AdjDiff,
          maxOuterDiff,
          maxRelDiff,
          iterations: est.iterations,
          passed,
        });
      }
      setLiveRows(results);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Terjadi kesalahan saat verifikasi.');
    } finally {
      setVerifying(false);
    }
  };

  const filterTabs: { id: GuideSectionFilter; label: string }[] = [
    { id: 'all', label: 'Tampilkan Semua' },
    { id: 'workflow', label: '1. Alur Kerja' },
    { id: 'math', label: '2. Rumus & Algoritma' },
    { id: 'rules', label: '3. Interpretasi & Tuning' },
    { id: 'troubleshooting', label: '4. Troubleshooting & SmartPLS' },
    { id: 'validation', label: '5. Validasi R seminr' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Navigasi Topik Panduan */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-orange-700">
              Tab 5 — Panduan Pengguna, Metodologi, &amp; Validasi Numerik
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-orange-700" />
              Pusat Bantuan Aplikasi PLS-GASA
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-3xl">
              Pelajari langkah pengoperasian dari unggah CSV hingga perbandingan metode, formulasi
              matematis PLS-GAS &amp; PLS-SA, acuan interpretasi statistik, hingga uji presisi
              mesin komputasi terhadap package resmi <code>seminr</code> di R.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
          {filterTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSectionFilter(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                sectionFilter === t.id
                  ? 'bg-orange-700 border-orange-800 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-orange-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {/* BAGIAN 1: PANDUAN ALUR KERJA 6 LANGKAH */}
      {showSection('workflow') && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-orange-700" />
            <h3 className="text-base font-bold text-slate-900">
              Bagian 1 — Alur Kerja Penggunaan Aplikasi (6 Langkah)
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            {WORKFLOW_STEPS.map((st) => (
              <div
                key={st.no}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5"
              >
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-orange-700 text-white font-bold inline-flex items-center justify-center shrink-0">
                    {st.no}
                  </span>
                  <div className="font-bold text-slate-900 text-sm leading-snug">{st.title}</div>
                </div>
                <p className="text-slate-600 leading-relaxed pt-1">{st.detail}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs text-slate-800 leading-relaxed">
            <strong>Tips Format CSV Kustom:</strong> Baris pertama wajib berisi nama kolom variabel
            (header). Anda tidak perlu mengubah desimal koma Indonesia (mis. <code>5,97</code> atau{' '}
            <code>1.234,56</code>) menjadi titik secara manual—sistem sudah menormalisasi koma
            desimal dan ribuan secara otomatis saat prapemrosesan. Gunakan kolom teks (mis.{' '}
            <code>NAME_2</code> atau <code>kab_kota</code>) sebagai <strong>Kolom ID / Wilayah</strong>{' '}
            agar daftar anggota segmen terbaca berdasarkan nama wilayahnya.
          </div>
        </section>
      )}

      {/* BAGIAN 2: FORMULASI MATEMATIS & ARSITEKTUR ALGORITMA */}
      {showSection('math') && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900">
            Bagian 2 — Formulasi Matematis &amp; Mekanisme Optimasi
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed text-slate-700">
            <div className="p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="font-bold text-slate-900 text-sm">
                1. Estimasi Wold PLS-SEM (Mode A, B, &amp; Mixed)
              </div>
              <p>
                Setiap blok indikator terstandardisasi <strong>X</strong><sub>j</sub> menghitung skor
                laten <strong>Y</strong><sub>j</sub> ∝ <strong>X</strong><sub>j</sub>
                <strong>w</strong><sub>j</sub> menggunakan <em>Path Weighting Scheme</em> pada
                model dalam (<em>inner model</em>):
              </p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600">
                <li>
                  <strong>Mode A (Reflektif, panah ke indikator):</strong> bobot luar{' '}
                  <strong>w</strong><sub>j</sub> = (<strong>X</strong><sub>j</sub>
                  <sup>T</sup>
                  <strong>z</strong><sub>j</sub>)/(N − 1) melalui regresi sederhana, tepat untuk
                  indikator yang saling berkorelasi tinggi.
                </li>
                <li>
                  <strong>Mode B (Formatif, panah ke konstruk):</strong> bobot luar{' '}
                  <strong>w</strong><sub>j</sub> = (<strong>X</strong><sub>j</sub>
                  <sup>T</sup>
                  <strong>X</strong><sub>j</sub>)<sup>−1</sup>
                  <strong>X</strong><sub>j</sub>
                  <sup>T</sup>
                  <strong>z</strong><sub>j</sub> via regresi OLS berganda, cocok untuk indeks
                  komposit kausal.
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="font-bold text-slate-900 text-sm">
                2. Fungsi Objektif Segmentasi &amp; Kendala Ukuran Segmen
              </div>
              <p>
                Mencari vektor partisi diskrit <strong>c</strong> = (c<sub>1</sub>, …, c
                <sub>N</sub>) ∈ &#123;1, …, K&#125;<sup>N</sup> yang meminimalkan total galat
                kuadrat (Residual Sum of Squares) di seluruh segmen:
              </p>
              <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-mono text-slate-900">
                min f(<strong>c</strong>) = Σ<sub>g=1..K</sub> (RSS<sub>outer,g</sub> + RSS
                <sub>inner,g</sub>)
                <br />
                kendala: n<sub>g</sub> ≥ n<sub>min</sub> untuk setiap segmen g = 1, …, K
              </div>
              <p className="text-slate-600">
                Solusi yang melanggar batas ukuran minimal n<sub>min</sub> diperbaiki otomatis atau
                diberi penalti agar estimasi OLS tiap segmen tidak mengalami singularitas matriks.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="font-bold text-slate-900 text-sm">
                3. PLS-GAS (Genetic Algorithm — Tahap 1 &amp; Tahap 2)
              </div>
              <p>
                Setiap kromosom merepresentasikan partisi lengkap sepanjang N observasi. Sebelum{' '}
                <em>Uniform Crossover</em> (peluang P<sub>c</sub>), label induk ke-2 diselaraskan ke
                induk ke-1 memakai <strong>Hungarian Algorithm</strong> untuk mengatasi masalah{' '}
                <em>label switching</em>, diikuti mutasi acak (P<sub>m</sub>),{' '}
                <em>elitism</em>, dan pemolesan <em>Local Reassignment</em> (Tahap 2).
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="font-bold text-slate-900 text-sm">
                4. PLS-SA (Simulated Annealing — Kriteria Metropolis)
              </div>
              <p>
                Melakukan pencarian berbasis trayektori melalui skema{' '}
                <em>Adaptive Block Move</em>, <em>Single-Point Move</em>, atau <em>Swap</em>.
                Perpindahan ke tetangga <strong>c</strong>′ yang menaikkan biaya (Δf &gt; 0) tetap
                dapat diterima dengan probabilitas P = exp(−Δf / T<sub>t</sub>) agar lolos dari
                jebakan optimum lokal, seiring jadwal pendinginan T<sub>t+1</sub> = α · T
                <sub>t</sub>.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* BAGIAN 3: TABEL INTERPRETASI & PANDUAN TUNING PARAMETER */}
      {showSection('rules') && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Table2 className="w-5 h-5 text-orange-700" />
              <h3 className="text-base font-bold text-slate-900">
                Bagian 3A — Acuan Interpretasi Metrik (<em>Rule of Thumb</em>)
              </h3>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th className="py-2.5 px-3 font-semibold">Metrik Statistik</th>
                    <th className="py-2.5 px-3 font-semibold">Ambang Ideal</th>
                    <th className="py-2.5 px-3 font-semibold">Arti &amp; Interpretasi Singkat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {RULE_OF_THUMB_ROWS.map((r) => (
                    <tr key={r.metric} className="hover:bg-orange-50/40">
                      <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {r.metric}
                      </td>
                      <td className="py-2 px-3 font-semibold text-orange-800 whitespace-nowrap">
                        {r.threshold}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{r.meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex items-center gap-2">
              <Sliders className="w-5 h-5 text-orange-700" />
              <h3 className="text-base font-bold text-slate-900">
                Bagian 3B — Rekomendasi Penyetelan Parameter GA &amp; SA
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="font-bold text-slate-900 text-sm">
                  Kasus A — Sampel Kecil / Data Wilayah (N = 30–60, mis. 38 Kab/Kota)
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  <li>
                    <strong>K &amp; n<sub>min</sub>:</strong> Mulai dengan K = 2 dan n<sub>min</sub>{' '}
                    = 8–10 (pastikan n<sub>min</sub> &gt; jumlah indikator terbanyak pada blok Mode
                    B).
                  </li>
                  <li>
                    <strong>Budget Evaluasi:</strong> 350–500 evaluasi (ruang solusi lebih kecil,
                    konvergensi cepat).
                  </li>
                  <li>
                    <strong>GA:</strong> N<sub>pop</sub> = 20–24, P<sub>c</sub> = 0,85, P<sub>m</sub>{' '}
                    = 0,05, Elitism = 2, Tahap 2 aktif.
                  </li>
                  <li>
                    <strong>SA:</strong> T<sub>0</sub> = 5–10, α = 0,985, skema{' '}
                    <em>Single-Point Move</em> atau <em>Adaptive Block</em>.
                  </li>
                </ul>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="font-bold text-slate-900 text-sm">
                  Kasus B — Sampel Survei Sedang/Besar (N ≥ 150, mis. ECSI / Simulasi)
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  <li>
                    <strong>K &amp; n<sub>min</sub>:</strong> Uji K = 2 atau K = 3 sesuai kurva
                    Elbow; set n<sub>min</sub> = 20–30 observasi per segmen.
                  </li>
                  <li>
                    <strong>Budget Evaluasi:</strong> 500–1000 evaluasi agar eksplorasi konvergen
                    optimal.
                  </li>
                  <li>
                    <strong>Initial Solution:</strong> Gunakan <em>Warm-Start K-Means</em> atau{' '}
                    <em>Ward</em> untuk mempercepat penurunan RSS awal.
                  </li>
                  <li>
                    <strong>SA:</strong> Gunakan <em>Adaptive Block</em> (memindahkan beberapa
                    observasi sekaligus di suhu awal lalu mengecil ke 1 observasi) dan T<sub>0</sub>{' '}
                    = 10–15.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* BAGIAN 4: TROUBLESHOOTING & PERBANDINGAN DENGAN SMARTPLS / SEMINR */}
      {showSection('troubleshooting') && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-orange-700" />
            <h3 className="text-base font-bold text-slate-900">
              Bagian 4 — Troubleshooting &amp; Catatan Perbandingan SmartPLS / R <code>seminr</code>
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 leading-relaxed">
            <div className="p-4 rounded-xl border border-slate-200 space-y-1.5">
              <div className="font-bold text-slate-900">
                Mengapa hasil di SmartPLS bisa berbeda dengan PLS-GASA?
              </div>
              <p>
                Pada file CSV berbahasa Indonesia yang memakai koma sebagai pemisah desimal (mis.{' '}
                <code>5,97</code> atau <code>86,35</code>), SmartPLS dengan pengaturan locale AS
                sering gagal membaca angka dan memperlakukannya sebagai teks atau ribuan. Sementara
                itu, PLS-GASA otomatis menormalisasi format <code>5,97</code> maupun{' '}
                <code>1.234,56</code> menjadi numerik standar sehingga hasilnya konsisten dengan R{' '}
                <code>seminr</code>.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-1.5">
              <div className="font-bold text-slate-900">
                Mengapa nilai f² sedikit berbeda (~0,001–0,007) dengan R <code>seminr</code>?
              </div>
              <p>
                Untuk konstruk endogen dengan ≥ 2 prediktor, paket <code>seminr</code> mengestimasi
                ulang seluruh iterasi Wold PLS dari awal ketika satu prediktor dilepas, sedangkan
                PLS-GASA menghitung R²<sub>excluded</sub> secara langsung pada skor laten tetap via
                OLS agar ratusan evaluasi di loop GA/SA tetap sangat cepat. Koefisien jalur (β), R²,
                Adj. R², Loadings, Weights, Alpha, CR, AVE, dan VIF tetap identik (&lt; 10
                <sup>−5</sup> s.d. 10<sup>−3</sup>).
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-1.5">
              <div className="font-bold text-slate-900">
                Peringatan &quot;Graf mengandung siklus (non-DAG)&quot; atau &quot;Konstruk belum memiliki indikator&quot;
              </div>
              <p>
                PLS-SEM hanya menerima graf berarah asiklik (tidak boleh ada panah timbal balik A →
                B sekaligus B → A). Klik jalur pada kanvas atau klik tombol hapus di panel{' '}
                <em>Inspektor Model</em> untuk memutus panah balik, serta pastikan setiap konstruk
                memiliki minimal 1 indikator numerik yang tercentang.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-1.5">
              <div className="font-bold text-slate-900">
                Kenapa Bootstrap butuh waktu lebih lama di n_bootstrap besar?
              </div>
              <p>
                Setiap 1 subsampel bootstrap menjalankan ulang estimasi matriks PLS penuh. Untuk
                eksplorasi cepat gunakan <code>n_bootstrap = 100–200</code>, lalu gunakan{' '}
                <code>500–1000</code> (atau hingga 5000 sesuai kebutuhan laporan) saat model sudah
                final.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* BAGIAN 5: VALIDASI NUMERIK LANGSUNG VS R SEMINR */}
      {showSection('validation') && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-orange-700" />
                Bagian 5 — Verifikasi Silang Langsung vs Package Resmi R <code>seminr</code>
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Menguji langsung mesin TypeScript <code>plsSem.ts</code> di browser Anda terhadap
                angka referensi dari <code>seminr::estimate_pls(..., inner_weights = path_weighting)</code>{' '}
                pada 4 skenario (Mode A, Mixed Mode, Full Mode B, dan ECSI Riil).
              </p>
            </div>

            <button
              type="button"
              disabled={verifying}
              onClick={handleRunLiveCheck}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-700 hover:bg-orange-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {verifying ? 'Menguji 4 Model...' : 'Jalankan Verifikasi Langsung'}
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-3 overflow-x-auto">
            {verifyError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {verifyError}
              </div>
            )}

            {!liveRows && !verifying && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-xs text-slate-700">
                Belum dijalankan pada sesi ini. Klik tombol{' '}
                <strong>Jalankan Verifikasi Langsung</strong> di kanan atas untuk menghitung dan
                mengukur selisih absolut real-time terhadap output R <code>seminr</code>.
              </div>
            )}

            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/70">
                  <th className="py-2.5 px-3 font-semibold">Skenario Benchmark</th>
                  <th className="py-2.5 px-2.5 font-semibold">Tipe</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Max |Δ β|</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Max |Δ R²|</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Max |Δ Adj.R²|</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Max |Δ Outer|</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Max |Δ α/CR/AVE|</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Iterasi</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(liveRows ??
                  SEMINR_BENCHMARKS.map((b) => ({
                    benchmark: b.name,
                    modelType: b.spec.constructs.every((c) => c.mode === 'B')
                      ? 'Mode B'
                      : b.spec.constructs.some((c) => c.mode === 'B')
                        ? 'Mixed'
                        : 'Mode A',
                    maxPathDiff: Number.NaN,
                    maxR2Diff: Number.NaN,
                    maxR2AdjDiff: Number.NaN,
                    maxOuterDiff: Number.NaN,
                    maxRelDiff: null,
                    iterations: 0,
                    passed: false,
                  }))).map((row) => {
                  const tested = liveRows !== null;
                  return (
                    <tr key={row.benchmark}>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{row.benchmark}</td>
                      <td className="py-2.5 px-2.5 text-slate-700">{row.modelType}</td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-800">
                        {tested ? row.maxPathDiff.toExponential(2) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-800">
                        {tested ? row.maxR2Diff.toExponential(2) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-800">
                        {tested ? row.maxR2AdjDiff.toExponential(2) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-800">
                        {tested ? row.maxOuterDiff.toExponential(2) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-800">
                        {tested && row.maxRelDiff !== null ? row.maxRelDiff.toExponential(2) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                        {tested ? row.iterations : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {!tested ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                            Menunggu Uji
                          </span>
                        ) : row.passed ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Identik
                          </span>
                        ) : (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full bg-red-100 text-red-900 font-semibold">
                            Perlu Cek
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
