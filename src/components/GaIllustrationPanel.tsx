import { useState } from 'react';
import { ChevronDown, ChevronUp, Dna, RefreshCw } from 'lucide-react';
import { alignPartitionLabels } from '../engine/hungarian';

type GaStep = 0 | 1 | 2 | 3 | 4;

const STEP_LABELS: { step: GaStep; title: string; desc: string }[] = [
  {
    step: 0,
    title: '1. Induk 1 & Induk 2',
    desc: 'Dua kromosom terbaik dipilih via Tournament Selection. Perhatikan meski memisahkan kelompok yang hampir sama, label 1 dan 2 pada Induk 2 bisa terbalik (label switching).',
  },
  {
    step: 1,
    title: '2. Label Alignment (Hungarian)',
    desc: 'Hungarian Algorithm menyelaraskan label Induk 2 agar sejajar dengan Induk 1 sebelum crossover dilakukan, sehingga struktur segmen tidak rusak.',
  },
  {
    step: 2,
    title: '3. Uniform Crossover',
    desc: 'Setiap gen observasi (i = 1..10) diwarisi secara acak 50:50 dari Induk 1 atau Induk 2 yang sudah selaras.',
  },
  {
    step: 3,
    title: '4. Mutasi & Repair n_min',
    desc: 'Sebagian kecil gen diubah acak (peluang P_m) untuk menjaga keragaman populasi sambil mempertahankan batas ukuran minimal tiap segmen.',
  },
  {
    step: 4,
    title: '5. Tahap 2 Local Reassignment',
    desc: 'Pada akhir generasi, observasi dengan residual tertinggi dicoba dipindahkan ke segmen lain apabila menurunkan Total RSS.',
  },
];

export function GaIllustrationPanel() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<GaStep>(0);
  const [p1, setP1] = useState<number[]>([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
  const [p2, setP2] = useState<number[]>([1, 1, 1, 0, 1, 0, 0, 0, 1, 0]);
  const [crossMask, setCrossMask] = useState<boolean[]>([
    true,
    false,
    true,
    false,
    true,
    false,
    true,
    false,
    true,
    false,
  ]);
  const [mutatedIdx, setMutatedIdx] = useState<number>(3);

  const randomizeDemo = () => {
    const newP1 = Array.from({ length: 10 }, (_, i) => (i < 5 ? 0 : 1));
    const flip = Math.random() < 0.7;
    const newP2 = newP1.map((v) => {
      const flipped = flip ? 1 - v : v;
      return Math.random() < 0.2 ? 1 - flipped : flipped;
    });
    setP1(newP1);
    setP2(newP2);
    setCrossMask(Array.from({ length: 10 }, () => Math.random() < 0.5));
    setMutatedIdx(Math.floor(Math.random() * 10));
    setStep(0);
  };

  const { aligned: p2Aligned } = alignPartitionLabels(p1, p2, 2);
  const childCross = p1.map((v, idx) => (crossMask[idx] ? v : p2Aligned[idx]));
  const childMut = childCross.map((v, idx) => (idx === mutatedIdx ? 1 - v : v));
  const childStage2 = p1.slice();

  const renderBadges = (arr: number[], highlightIdx?: number) => (
    <div className="flex flex-wrap gap-1.5">
      {arr.map((seg, i) => {
        const isHi = highlightIdx === i;
        return (
          <span
            key={i}
            className={`w-7 h-7 rounded-lg text-xs font-bold inline-flex items-center justify-center tabular-nums border ${
              seg === 0
                ? 'bg-orange-700 text-white border-orange-800'
                : 'bg-teal-700 text-white border-teal-800'
            } ${isHi ? 'ring-2 ring-amber-400' : ''}`}
            title={`Observasi #${i + 1} -> Segmen ${seg + 1}`}
          >
            S{seg + 1}
          </span>
        );
      })}
    </div>
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <Dna className="w-4 h-4 text-orange-700" />
          <span className="text-sm font-bold text-slate-900">
            Ilustrasi Interaktif Mekanisme PLS-GAS (Simulasi Mini 10 Observasi)
          </span>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-600" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-600" />
        )}
      </button>

      {open && (
        <div className="px-5 pb-5 pt-2 border-t border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {STEP_LABELS.map((item) => (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setStep(item.step)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    step === item.step
                      ? 'bg-orange-700 border-orange-800 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-orange-700'
                  }`}
                >
                  {item.title}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={randomizeDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:border-orange-700 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Acak Contoh
            </button>
          </div>

          <p className="text-xs text-slate-700 bg-orange-50/70 border border-orange-200 rounded-xl px-3.5 py-2.5">
            {STEP_LABELS[step].desc}
          </p>

          <div className="space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="w-44 font-bold text-slate-800">Induk 1 (Referensi):</span>
              {renderBadges(p1)}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="w-44 font-bold text-slate-800">
                {step >= 1 ? 'Induk 2 (Sudah Selaras):' : 'Induk 2 (Mentah):'}
              </span>
              {renderBadges(step >= 1 ? p2Aligned : p2)}
            </div>

            {step >= 2 && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <span className="w-44 font-bold text-slate-800">Anak Hasil Crossover:</span>
                {renderBadges(childCross)}
              </div>
            )}

            {step >= 3 && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <span className="w-44 font-bold text-slate-800">
                  Setelah Mutasi (Gen #{mutatedIdx + 1}):
                </span>
                {renderBadges(childMut, mutatedIdx)}
              </div>
            )}

            {step >= 4 && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <span className="w-44 font-bold text-emerald-900">Final Tahap 2 Reassign:</span>
                {renderBadges(childStage2)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
