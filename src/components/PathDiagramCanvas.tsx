import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  Share2,
} from 'lucide-react';
import type {
  BootstrapFullResult,
  PlsModelSpec,
  PlsResult,
} from '../engine/types';

export type IndicatorSide = 'left' | 'right' | 'top' | 'bottom';
export type DiagramLabelMode = 'coef' | 'pvalue' | 'both';

export interface ConstructPos {
  x: number;
  y: number;
}

interface PathDiagramCanvasProps {
  spec: PlsModelSpec;
  plsResult: PlsResult | null;
  bootResult: BootstrapFullResult | null;
  selectedConstruct?: string | null;
  onSelectConstruct?: (name: string | null) => void;
  positions?: Record<string, ConstructPos>;
  onChangePositions?: React.Dispatch<React.SetStateAction<Record<string, ConstructPos>>>;
  indicatorSides?: Record<string, IndicatorSide>;
  onUpdateIndicatorSide?: (constructName: string, side: IndicatorSide) => void;
  onAddConstruct?: () => void;
  onAddPath?: (from: string, to: string) => void;
  onRemovePath?: (from: string, to: string) => void;
  layoutKey: string;
  readOnly?: boolean;
}

const SVG_W = 960;
const SVG_H = 540;
const CIRCLE_R = 35;
const IND_W = 68;
const IND_H = 24;

/**
 * Menghitung posisi awal (auto-layout kiri-ke-kanan berdasarkan lapisan topologis DAG)
 * serta arah sisi indikator otomatis agar tidak bertabrakan dengan panah struktural.
 */
export function computeAutoLayout(spec: PlsModelSpec): {
  positions: Record<string, ConstructPos>;
  sides: Record<string, IndicatorSide>;
} {
  const names = spec.constructs.map((c) => c.name);
  const ecsiNames = ['IMAG', 'CUEX', 'PERQ', 'PERV', 'CUSA', 'CUSCO', 'CUSL'];
  if (names.length === ecsiNames.length && ecsiNames.every((n) => names.includes(n))) {
    return {
      positions: {
        IMAG: { x: 205, y: 265 },
        PERQ: { x: 395, y: 155 },
        CUEX: { x: 295, y: 365 },
        PERV: { x: 500, y: 375 },
        CUSA: { x: 745, y: 175 },
        CUSCO: { x: 675, y: 385 },
        CUSL: { x: 800, y: 285 },
      },
      sides: {
        IMAG: 'left',
        PERQ: 'top',
        CUEX: 'bottom',
        PERV: 'bottom',
        CUSA: 'top',
        CUSCO: 'bottom',
        CUSL: 'right',
      },
    };
  }

  const inDeg: Record<string, number> = {};
  const adj: Record<string, string[]> = {};
  const layers: Record<string, number> = {};

  for (const name of names) {
    inDeg[name] = 0;
    adj[name] = [];
    layers[name] = 0;
  }
  for (const p of spec.paths) {
    if (adj[p.from] && inDeg[p.to] !== undefined) {
      adj[p.from].push(p.to);
      inDeg[p.to]++;
    }
  }

  const q: string[] = names.filter((n) => inDeg[n] === 0);
  const degCopy = { ...inDeg };
  let guard = 0;
  while (q.length > 0 && guard < 100) {
    guard++;
    const cur = q.shift()!;
    for (const nxt of adj[cur]) {
      layers[nxt] = Math.max(layers[nxt], layers[cur] + 1);
      degCopy[nxt]--;
      if (degCopy[nxt] === 0) q.push(nxt);
    }
  }

  const maxLayer = Math.max(0, ...Object.values(layers));
  const groups: Record<number, string[]> = {};
  for (const name of names) {
    const l = layers[name];
    if (!groups[l]) groups[l] = [];
    groups[l].push(name);
  }

  const positions: Record<string, ConstructPos> = {};
  const sides: Record<string, IndicatorSide> = {};

  const marginX = maxLayer === 0 ? SVG_W / 2 : 210;
  const usableW = SVG_W - marginX * 2;

  for (let l = 0; l <= maxLayer; l++) {
    const group = groups[l] ?? [];
    const x = maxLayer === 0 ? SVG_W / 2 : marginX + (l / maxLayer) * usableW;
    const count = group.length;
    const topY = count === 1 ? SVG_H / 2 : 145;
    const botY = count === 1 ? SVG_H / 2 : SVG_H - 145;

    group.forEach((name, idx) => {
      const y = count === 1 ? SVG_H / 2 : topY + (idx / (count - 1)) * (botY - topY);
      positions[name] = { x, y };

      if (l === 0) {
        sides[name] = 'left';
      } else if (l === maxLayer) {
        sides[name] = 'right';
      } else {
        sides[name] = idx === 0 ? 'top' : 'bottom';
      }
    });
  }

  return { positions, sides };
}

function getIndicatorRects(
  cx: number,
  cy: number,
  side: IndicatorSide,
  indicators: string[],
): { name: string; x: number; y: number; ax: number; ay: number }[] {
  const count = indicators.length;
  if (count === 0) return [];

  if (side === 'left' || side === 'right') {
    const stepY = count > 5 ? 28 : 34;
    const totalH = (count - 1) * stepY;
    const boxX = side === 'left' ? cx - CIRCLE_R - 88 - IND_W : cx + CIRCLE_R + 88;
    const clampedX = Math.max(10, Math.min(SVG_W - IND_W - 10, boxX));

    return indicators.map((name, idx) => {
      const centerY = cy - totalH / 2 + idx * stepY;
      const boxY = Math.max(10, Math.min(SVG_H - IND_H - 10, centerY - IND_H / 2));
      return {
        name,
        x: clampedX,
        y: boxY,
        ax: side === 'left' ? clampedX + IND_W : clampedX,
        ay: boxY + IND_H / 2,
      };
    });
  }

  const stepX = count > 5 ? 72 : 80;
  const totalW = (count - 1) * stepX;
  const boxY = side === 'top' ? cy - CIRCLE_R - 74 - IND_H : cy + CIRCLE_R + 74;
  const clampedY = Math.max(10, Math.min(SVG_H - IND_H - 10, boxY));

  return indicators.map((name, idx) => {
    const centerX = cx - totalW / 2 + idx * stepX;
    const boxX = Math.max(10, Math.min(SVG_W - IND_W - 10, centerX - IND_W / 2));
    return {
      name,
      x: boxX,
      y: clampedY,
      ax: boxX + IND_W / 2,
      ay: side === 'top' ? clampedY + IND_H : clampedY,
    };
  });
}

function formatIndLabel(name: string): string {
  return name.length > 9 ? `${name.slice(0, 8)}…` : name;
}

/**
 * Kanvas SVG Interaktif bergaya SmartPLS (lingkaran konstruk berisi R², kotak indikator
 * mengarah keluar, panah Mode A/B, serta koefisien/p-value jalur struktural) dengan
 * dukungan drag-and-drop, tarik jalur baru, serta ekspor SVG/PNG resolusi tinggi.
 */
export function PathDiagramCanvas({
  spec,
  plsResult,
  bootResult,
  selectedConstruct = null,
  onSelectConstruct,
  positions: controlledPositions,
  onChangePositions,
  indicatorSides = {},
  onUpdateIndicatorSide,
  onAddConstruct,
  onAddPath,
  onRemovePath,
  layoutKey,
  readOnly = false,
}: PathDiagramCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const autoLayout = useMemo(() => computeAutoLayout(spec), [spec]);

  const [internalPositions, setInternalPositions] = useState<Record<string, ConstructPos>>(
    autoLayout.positions,
  );
  const positions = controlledPositions ?? internalPositions;
  const updatePositions: React.Dispatch<React.SetStateAction<Record<string, ConstructPos>>> =
    onChangePositions ?? setInternalPositions;

  const [labelMode, setLabelMode] = useState<DiagramLabelMode>('coef');
  const [drawMode, setDrawMode] = useState(false);
  const [drawSource, setDrawSource] = useState<string | null>(null);

  const dragState = useRef<{
    name: string;
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  // Reset layout saat dataset/spesifikasi utama berganti (hanya jika tidak dikelola induk)
  useEffect(() => {
    if (controlledPositions === undefined) {
      setInternalPositions(autoLayout.positions);
    }
    setDrawMode(false);
    setDrawSource(null);
  }, [layoutKey]);

  // Pastikan konstruk baru yang ditambahkan mendapat koordinat yang valid
  useEffect(() => {
    updatePositions((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const c of spec.constructs) {
        if (!next[c.name]) {
          next[c.name] = autoLayout.positions[c.name] ?? { x: SVG_W / 2, y: SVG_H / 2 };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [spec.constructs, autoLayout.positions]);

  const getSvgCoords = (clientX: number, clientY: number): ConstructPos => {
    const svg = svgRef.current;
    if (!svg) return { x: SVG_W / 2, y: SVG_H / 2 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: SVG_W / 2, y: SVG_H / 2 };
    const transformed = pt.matrixTransform(ctm.inverse());
    return { x: transformed.x, y: transformed.y };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGGElement>, name: string) => {
    e.stopPropagation();
    const pt = getSvgCoords(e.clientX, e.clientY);
    const pos = positions[name] ?? { x: SVG_W / 2, y: SVG_H / 2 };
    dragState.current = {
      name,
      offsetX: pos.x - pt.x,
      offsetY: pos.y - pt.y,
      startX: pt.x,
      startY: pt.y,
      moved: false,
    };
    (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const st = dragState.current;
    if (!st) return;
    const pt = getSvgCoords(e.clientX, e.clientY);
    const dx = pt.x - st.startX;
    const dy = pt.y - st.startY;
    if (dx * dx + dy * dy > 16) st.moved = true;

    const nx = Math.max(70, Math.min(SVG_W - 70, pt.x + st.offsetX));
    const ny = Math.max(60, Math.min(SVG_H - 60, pt.y + st.offsetY));
    updatePositions((prev) => ({
      ...prev,
      [st.name]: { x: nx, y: ny },
    }));
  };

  const handlePointerUp = (name?: string) => {
    const st = dragState.current;
    dragState.current = null;
    if (!st) return;

    if (!st.moved && name) {
      if (!readOnly && drawMode) {
        if (!drawSource) {
          setDrawSource(name);
        } else if (drawSource === name) {
          setDrawSource(null);
        } else {
          onAddPath?.(drawSource, name);
          setDrawSource(null);
          setDrawMode(false);
        }
      } else if (!readOnly) {
        onSelectConstruct?.(name);
      }
    }
  };

  const handleResetLayout = () => {
    const fresh = computeAutoLayout(spec);
    updatePositions(fresh.positions);
    for (const [cName, side] of Object.entries(fresh.sides)) {
      onUpdateIndicatorSide?.(cName, side);
    }
  };

  const serializeSvg = (): string | null => {
    if (!svgRef.current) return null;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return new XMLSerializer().serializeToString(clone);
  };

  const handleExportSvg = () => {
    const svgText = serializeSvg();
    if (!svgText) return;
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pls-gasa-path-diagram.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = () => {
    const svgText = serializeSvg();
    if (!svgText) return;
    const img = new Image();
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = SVG_W * 2;
      canvas.height = SVG_H * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((pngBlob) => {
          if (!pngBlob) return;
          const pngUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = 'pls-gasa-path-diagram.png';
          a.click();
          URL.revokeObjectURL(pngUrl);
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const bootPathMap = useMemo(() => {
    const map: Record<string, { pValue: number; sig: string }> = {};
    if (bootResult) {
      for (const r of bootResult.paths) {
        map[r.path] = { pValue: r.pValue, sig: r.sig };
      }
    }
    return map;
  }, [bootResult]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Toolbar Kanvas */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => onAddConstruct?.()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-700 hover:bg-orange-800 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Konstruk
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawMode((v) => !v);
                  setDrawSource(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                  drawMode
                    ? 'bg-amber-300 border-amber-500 text-slate-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-orange-700'
                }`}
              >
                <Share2 className="w-3.5 h-3.5" />
                {drawMode
                  ? drawSource
                    ? `Pilih Tujuan dari ${drawSource}...`
                    : 'Klik Konstruk Sumber...'
                  : 'Tarik Jalur'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleResetLayout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-orange-700 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Auto-Layout
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Label Diagram */}
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
            {(
              [
                ['coef', 'Koefisien (β / λ)'],
                ['pvalue', 'p-value'],
                ['both', 'Lengkap'],
              ] as [DiagramLabelMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setLabelMode(m)}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  labelMode === m
                    ? 'bg-orange-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-orange-700 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            SVG
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-orange-700 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            PNG
          </button>
        </div>
      </div>

      {/* Kanvas SVG Bergaya SmartPLS */}
      <div className="relative bg-white p-2 sm:p-3">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto select-none touch-none rounded-xl border border-slate-100 bg-white"
          onPointerMove={handlePointerMove}
          onPointerUp={() => handlePointerUp()}
          onClick={() => {
            if (!readOnly && !drawMode) onSelectConstruct?.(null);
          }}
        >
          <defs>
            <marker
              id="arrow-inner"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#0F172A" />
            </marker>
            <marker
              id="arrow-outer"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#475569" />
            </marker>
          </defs>

          <rect x="0" y="0" width={SVG_W} height={SVG_H} fill="#FFFFFF" />

          {spec.constructs.length === 0 && (
            <g>
              <rect
                x={SVG_W / 2 - 220}
                y={SVG_H / 2 - 58}
                width={440}
                height={116}
                rx="14"
                fill="#FFF7ED"
                stroke="#FDBA74"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />
              <text
                x={SVG_W / 2}
                y={SVG_H / 2 - 12}
                textAnchor="middle"
                fill="#9A3412"
                fontSize="15"
                fontWeight="700"
                fontFamily="system-ui, sans-serif"
              >
                Kanvas Path Diagram Masih Kosong
              </text>
              <text
                x={SVG_W / 2}
                y={SVG_H / 2 + 14}
                textAnchor="middle"
                fill="#475569"
                fontSize="12.5"
                fontFamily="system-ui, sans-serif"
              >
                Klik &quot;+ Tambah Konstruk&quot; di toolbar atas, pilih indikator di panel
              </text>
              <text
                x={SVG_W / 2}
                y={SVG_H / 2 + 34}
                textAnchor="middle"
                fill="#475569"
                fontSize="12.5"
                fontFamily="system-ui, sans-serif"
              >
                Inspektor Model, lalu tarik jalur antar konstruk secara mandiri.
              </text>
            </g>
          )}

          {/* 1. Gambar Garis Outer (Konstruk <-> Indikator) */}
          {spec.constructs.map((c) => {
            const pos = positions[c.name] ?? autoLayout.positions[c.name] ?? { x: 480, y: 270 };
            const side = indicatorSides[c.name] ?? autoLayout.sides[c.name] ?? 'left';
            const indRects = getIndicatorRects(pos.x, pos.y, side, c.indicators);
            const outerBootRows = bootResult?.outer[c.name] ?? [];

            return indRects.map((ir, idx) => {
              const dx = ir.ax - pos.x;
              const dy = ir.ay - pos.y;
              const dist = Math.max(1, Math.hypot(dx, dy));
              const ux = dx / dist;
              const uy = dy / dist;

              // Titik tepi lingkaran konstruk
              const cxEdge = pos.x + ux * (CIRCLE_R + 2);
              const cyEdge = pos.y + uy * (CIRCLE_R + 2);

              // Mode A: Konstruk -> Indikator; Mode B: Indikator -> Konstruk
              const x1 = c.mode === 'A' ? cxEdge : ir.ax;
              const y1 = c.mode === 'A' ? cyEdge : ir.ay;
              const x2 = c.mode === 'A' ? ir.ax : cxEdge;
              const y2 = c.mode === 'A' ? ir.ay : cyEdge;

              const valNum =
                c.mode === 'A'
                  ? plsResult?.loadings[c.name]?.[idx]
                  : plsResult?.weights[c.name]?.[idx];
              const bootRow = outerBootRows[idx];

              let outerLabel = '—';
              if (valNum !== undefined && Number.isFinite(valNum)) {
                if (labelMode === 'coef') {
                  outerLabel = valNum.toFixed(3);
                } else if (labelMode === 'pvalue') {
                  outerLabel =
                    bootRow && !bootRow.isSingleIndicator ? bootRow.pValue.toFixed(3) : '—';
                } else {
                  outerLabel =
                    bootRow && !bootRow.isSingleIndicator
                      ? `${valNum.toFixed(2)} (p=${bootRow.pValue.toFixed(3)})`
                      : valNum.toFixed(3);
                }
              }

              const mx = 0.5 * (cxEdge + ir.ax);
              const my = 0.5 * (cyEdge + ir.ay);
              const pillW = Math.max(38, outerLabel.length * 6.5 + 8);

              return (
                <g key={`${c.name}-ind-line-${ir.name}`}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#475569"
                    strokeWidth="1.25"
                    markerEnd="url(#arrow-outer)"
                  />
                  <rect
                    x={mx - pillW / 2}
                    y={my - 9}
                    width={pillW}
                    height={17}
                    rx="3"
                    fill="#FFFFFF"
                    fillOpacity="0.92"
                  />
                  <text
                    x={mx}
                    y={my + 3}
                    textAnchor="middle"
                    fill="#334155"
                    fontSize="11"
                    fontWeight="500"
                    fontFamily="system-ui, sans-serif"
                  >
                    {outerLabel}
                  </text>
                </g>
              );
            });
          })}

          {/* 2. Gambar Jalur Struktural Antar Konstruk */}
          {spec.paths.map((p) => {
            const pFrom = positions[p.from] ?? autoLayout.positions[p.from];
            const pTo = positions[p.to] ?? autoLayout.positions[p.to];
            if (!pFrom || !pTo) return null;

            const dx = pTo.x - pFrom.x;
            const dy = pTo.y - pFrom.y;
            const dist = Math.max(1, Math.hypot(dx, dy));
            const ux = dx / dist;
            const uy = dy / dist;

            const x1 = pFrom.x + ux * (CIRCLE_R + 2);
            const y1 = pFrom.y + uy * (CIRCLE_R + 2);
            const x2 = pTo.x - ux * (CIRCLE_R + 4);
            const y2 = pTo.y - uy * (CIRCLE_R + 4);

            const pathKey = `${p.from}->${p.to}`;
            const beta = plsResult?.paths[pathKey];
            const bInfo = bootPathMap[pathKey];

            let pathLabel = '→';
            if (beta !== undefined && Number.isFinite(beta)) {
              if (labelMode === 'coef') {
                const stars = bInfo && bInfo.sig !== 'ns' ? ` ${bInfo.sig}` : '';
                pathLabel = `${beta.toFixed(3)}${stars}`;
              } else if (labelMode === 'pvalue') {
                pathLabel = bInfo ? `p=${bInfo.pValue.toFixed(3)}` : '—';
              } else {
                pathLabel = bInfo
                  ? `${beta.toFixed(3)} (p=${bInfo.pValue.toFixed(3)})`
                  : beta.toFixed(3);
              }
            }

            const mx = 0.5 * (x1 + x2);
            const my = 0.5 * (y1 + y2);
            const pillW = Math.max(46, pathLabel.length * 6.8 + 12);

            return (
              <g
                key={pathKey}
                className={readOnly ? 'group' : 'cursor-pointer group'}
                onClick={(e) => {
                  if (readOnly) return;
                  e.stopPropagation();
                  if (window.confirm(`Hapus jalur struktural ${p.from} -> ${p.to}?`)) {
                    onRemovePath?.(p.from, p.to);
                  }
                }}
              >
                <title>
                  {readOnly ? `${p.from} → ${p.to}` : `${p.from} → ${p.to} (Klik untuk hapus jalur)`}
                </title>
                {/* Hit area transparan yang lebih lebar */}
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth="14" />
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#0F172A"
                  strokeWidth="2.1"
                  markerEnd="url(#arrow-inner)"
                />
                <rect
                  x={mx - pillW / 2}
                  y={my - 10}
                  width={pillW}
                  height={20}
                  rx="4"
                  fill="#FFFFFF"
                  stroke="#E2E8F0"
                  strokeWidth="1"
                />
                <text
                  x={mx}
                  y={my + 4}
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="system-ui, sans-serif"
                >
                  {pathLabel}
                </text>
              </g>
            );
          })}

          {/* 3. Gambar Kotak Indikator (Warm Amber) */}
          {spec.constructs.map((c) => {
            const pos = positions[c.name] ?? autoLayout.positions[c.name] ?? { x: 480, y: 270 };
            const side = indicatorSides[c.name] ?? autoLayout.sides[c.name] ?? 'left';
            const indRects = getIndicatorRects(pos.x, pos.y, side, c.indicators);

            return indRects.map((ir) => (
              <g key={`${c.name}-ind-box-${ir.name}`}>
                <title>{`${ir.name} (${c.name}, Mode ${c.mode})`}</title>
                <rect
                  x={ir.x}
                  y={ir.y}
                  width={IND_W}
                  height={IND_H}
                  rx="3"
                  fill="#FEF08A"
                  stroke="#CA8A04"
                  strokeWidth="1.4"
                />
                <text
                  x={ir.x + IND_W / 2}
                  y={ir.y + IND_H / 2 + 4}
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="system-ui, sans-serif"
                >
                  {formatIndLabel(ir.name)}
                </text>
              </g>
            ));
          })}

          {/* 4. Gambar Lingkaran Konstruk Laten (Burnt Orange, isi R²) */}
          {spec.constructs.map((c) => {
            const pos = positions[c.name] ?? autoLayout.positions[c.name] ?? { x: 480, y: 270 };
            const r2Val = plsResult?.r2[c.name];
            const isEndogenous = r2Val !== undefined;
            const isSelected = selectedConstruct === c.name || drawSource === c.name;

            return (
              <g
                key={c.name}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => handlePointerDown(e, c.name)}
                onPointerUp={() => handlePointerUp(c.name)}
                onClick={(e) => e.stopPropagation()}
              >
                <title>{`${c.name} — Mode ${c.mode} (${c.indicators.length} indikator). Drag untuk memindahkan, klik untuk mengedit.`}</title>
                {isSelected && (
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={CIRCLE_R + 5}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="3"
                  />
                )}
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={CIRCLE_R}
                  fill="#C2410C"
                  stroke="#9A3412"
                  strokeWidth="2"
                />
                {isEndogenous && (
                  <text
                    x={pos.x}
                    y={pos.y + 5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="13"
                    fontWeight="700"
                    fontFamily="system-ui, sans-serif"
                  >
                    {r2Val.toFixed(3)}
                  </text>
                )}
                <text
                  x={pos.x}
                  y={pos.y + CIRCLE_R + 17}
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="12.5"
                  fontWeight="700"
                  fontFamily="system-ui, sans-serif"
                >
                  {c.name}
                </text>
                {c.mode === 'B' && (
                  <text
                    x={pos.x}
                    y={pos.y + CIRCLE_R + 31}
                    textAnchor="middle"
                    fill="#9A3412"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="system-ui, sans-serif"
                  >
                    (Mode B / Formatif)
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Legenda Ringkas di Bawah Kanvas */}
        <div className="mt-2.5 px-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-full bg-orange-700 inline-block" />
              Konstruk Laten (angka di dalam = R²)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-3 rounded-sm bg-yellow-200 border border-yellow-600 inline-block" />
              Indikator (Mode A: Konstruk → Indikator; Mode B: Indikator → Konstruk)
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-slate-500">
            <Layers className="w-3.5 h-3.5" />
            {readOnly
              ? 'Drag lingkaran untuk atur tata letak'
              : 'Drag lingkaran untuk geser posisi • Klik jalur untuk hapus'}
          </span>
        </div>
      </div>
    </div>
  );
}
