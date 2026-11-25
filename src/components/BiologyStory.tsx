import React, { useState } from "react";

// Animasi edukasi bergulir: mutasi gen → jaringan payudara → pertumbuhan tumor → analisis CAD.
// Murni dekoratif; setiap adegan di-remount lewat `key` agar animasinya diputar ulang.

const SCENES: { title: string; description: string; duration?: number }[] = [
  {
    title: "BRCA1 & BRCA2 Gene Mutations",
    description: "Mutations on chromosomes 17 and 13 increase breast cancer risk.",
  },
  {
    title: "Breast Tissue",
    description: "Lobules produce milk and ducts carry it toward the nipple.",
  },
  {
    title: "Tumor Growth",
    description: "Abnormal cells proliferate uncontrolled to form a tumor mass.",
  },
  {
    title: "Histopathology CAD Analysis",
    description: "The model classifies eight subtypes and highlights focus areas with Grad-CAM.",
    duration: 8000,
  },
];

const SCENE_DURATION_MS = 5200;

const delay = (seconds: number): React.CSSProperties => ({ animationDelay: `${seconds}s` });

function seededRandom(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

const random = seededRandom(42);
const gaussian = () => Math.sqrt(-2 * Math.log(random() || 1e-6)) * Math.cos(2 * Math.PI * random());

// Citra H&E sintetis: kelenjar (lumen), inti sel pelapis kelenjar, kluster tumor padat, dan fibroblas stroma.
const LUMENS = [
  { x: 148, y: 58, rx: 17, ry: 11, rotate: -20 },
  { x: 262, y: 66, rx: 12, ry: 19, rotate: 15 },
  { x: 205, y: 176, rx: 22, ry: 10, rotate: 5 },
  { x: 132, y: 150, rx: 9, ry: 7, rotate: 40 },
];

type Nucleus = { x: number; y: number; rx: number; ry: number; rotate: number; opacity: number };

const NUCLEI: Nucleus[] = [
  ...LUMENS.flatMap((lumen) =>
    Array.from({ length: 16 }, (_, index) => {
      const angle = (index / 16) * Math.PI * 2 + random() * 0.2;
      const rad = (lumen.rotate * Math.PI) / 180;
      const lx = Math.cos(angle) * (lumen.rx + 5);
      const ly = Math.sin(angle) * (lumen.ry + 5);
      return {
        x: lumen.x + lx * Math.cos(rad) - ly * Math.sin(rad),
        y: lumen.y + lx * Math.sin(rad) + ly * Math.cos(rad),
        rx: 3.2 + random() * 1.2,
        ry: 2.2 + random() * 0.8,
        rotate: (angle * 180) / Math.PI + 90 + lumen.rotate,
        opacity: 0.75 + random() * 0.2,
      };
    }),
  ),
  ...[
    { x: 186, y: 104, sd: 15, count: 48 },
    { x: 246, y: 140, sd: 10, count: 26 },
  ].flatMap((cluster) =>
    Array.from({ length: cluster.count }, () => ({
      x: cluster.x + gaussian() * cluster.sd,
      y: cluster.y + gaussian() * cluster.sd,
      rx: 3.6 + random() * 2.6,
      ry: 3 + random() * 2,
      rotate: random() * 180,
      opacity: 0.8 + random() * 0.2,
    })),
  ),
  ...Array.from({ length: 22 }, () => ({
    x: 114 + random() * 172,
    y: 22 + random() * 174,
    rx: 4 + random() * 3,
    ry: 1 + random() * 0.7,
    rotate: -25 + random() * 50,
    opacity: 0.55 + random() * 0.3,
  })),
];

const sceneRandom = seededRandom(7);

type Point = { x: number; y: number };
const pts = (points: Point[]) => points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L");

/* ---------- Adegan 1: kromosom & DNA ---------- */

interface ChromatidSpec {
  cx: number;
  top: number;
  length: number;
  centromere: number;
  spread: number;
  side: -1 | 1;
}

const HALF_WIDTH = 6.2;

function chromatidAt({ cx, top, length, centromere, spread, side }: ChromatidSpec, t: number) {
  const k = spread / Math.max(centromere, 1 - centromere) ** 2;
  const x = cx + side * (3.4 + k * (t - centromere) ** 2);
  const y = top + t * length;
  const dx = side * 2 * k * (t - centromere);
  const dy = length;
  const norm = Math.hypot(dx, dy);
  const fromTop = t * length;
  const fromBottom = (1 - t) * length;
  const cap = (distance: number) => Math.sqrt(Math.max(0, 1 - (Math.max(0, HALF_WIDTH - distance) / HALF_WIDTH) ** 2));
  const pinch = 1 - 0.42 * Math.exp(-(((t - centromere) / 0.045) ** 2));
  return { x, y, nx: dy / norm, ny: -dx / norm, hw: HALF_WIDTH * pinch * cap(fromTop) * cap(fromBottom) };
}

function chromatidOutline(spec: ChromatidSpec) {
  const left: Point[] = [];
  const right: Point[] = [];
  for (let i = 0; i <= 80; i += 1) {
    const p = chromatidAt(spec, i / 80);
    left.push({ x: p.x + p.nx * p.hw, y: p.y + p.ny * p.hw });
    right.push({ x: p.x - p.nx * p.hw, y: p.y - p.ny * p.hw });
  }
  return `M${pts([...left, ...right.reverse()])}Z`;
}

function chromatidLine(spec: ChromatidSpec, offset: number) {
  const line: Point[] = [];
  for (let i = 4; i <= 76; i += 1) {
    const p = chromatidAt(spec, i / 80);
    line.push({ x: p.x + p.nx * p.hw * offset, y: p.y + p.ny * p.hw * offset });
  }
  return `M${pts(line)}`;
}

function bandsFor(seed: number) {
  const rand = seededRandom(seed);
  const bands: { t: number; size: number; opacity: number }[] = [];
  let t = 0.1;
  while (t < 0.9) {
    const size = 0.015 + rand() * 0.035;
    bands.push({ t: t + size / 2, size, opacity: 0.35 + rand() * 0.45 });
    t += size + 0.02 + rand() * 0.04;
  }
  return bands;
}

const CHROMOSOMES = [
  // Kromosom 17: submetasentrik, BRCA1 di lengan panjang (17q21).
  { id: "c17", cx: 150, top: 46, length: 124, centromere: 0.34, spread: 17, mutation: 0.64, bands: bandsFor(17) },
  // Kromosom 13: akrosentrik, BRCA2 di 13q13.
  { id: "c13", cx: 240, top: 30, length: 156, centromere: 0.13, spread: 19, mutation: 0.36, bands: bandsFor(13) },
];

const HELIX_BASE_COLORS = ["#f5c518", "#4cc38a", "#7aa7ff", "#ff9f43"];

function helixStrand(phase: number) {
  const line: Point[] = [];
  for (let x = 20; x <= 140; x += 2) line.push({ x, y: 170 + 11 * Math.sin(((x - 20) / 30) * Math.PI * 2 + phase) });
  return `M${pts(line)}`;
}

function Chromatid({ spec, chromosome, delayStart }: { spec: ChromatidSpec; chromosome: (typeof CHROMOSOMES)[number]; delayStart: number }) {
  const clipId = `chromatid-${chromosome.id}-${spec.side}`;
  const outline = chromatidOutline(spec);
  const bandLine = (t: number, size: number, color: string, opacity: number, key: string, className?: string, start = 0) => {
    const p = chromatidAt(spec, t);
    const reach = HALF_WIDTH + 2;
    return (
      <line
        key={key}
        x1={p.x + p.nx * reach}
        y1={p.y + p.ny * reach}
        x2={p.x - p.nx * reach}
        y2={p.y - p.ny * reach}
        stroke={color}
        strokeWidth={size * spec.length}
        opacity={opacity}
        className={className}
        style={className ? delay(start) : undefined}
      />
    );
  };

  return (
    <g className="story-rise" style={delay(delayStart)}>
      <defs>
        <clipPath id={clipId}>
          <path d={outline} />
        </clipPath>
      </defs>
      <path d={outline} fill="url(#gene-body)" />
      <g clipPath={`url(#${clipId})`}>
        {chromosome.bands.map((band, index) =>
          bandLine(band.t, band.size, "#132c66", band.opacity, `b${index}`, "story-fade", delayStart + 0.4 + index * 0.03),
        )}
        {bandLine(0.035, 0.08, "url(#gene-telomere)", 1, "tel-top")}
        {bandLine(0.965, 0.08, "url(#gene-telomere)", 1, "tel-bottom")}
        {bandLine(chromosome.mutation, 0.045, "#e5322d", 1, "mut", "story-pulse", delayStart + 1.1)}
        <path d={chromatidLine(spec, -0.35)} stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity=".4" filter="url(#gene-soft)" />
        <path d={outline} stroke="#0b1d48" strokeWidth="2.4" opacity=".55" filter="url(#gene-soft)" />
      </g>
    </g>
  );
}

function GeneScene() {
  const [c17, c13] = CHROMOSOMES;
  const specs = CHROMOSOMES.map((c) => ({
    left: { cx: c.cx, top: c.top, length: c.length, centromere: c.centromere, spread: c.spread, side: -1 as const },
    right: { cx: c.cx, top: c.top, length: c.length, centromere: c.centromere, spread: c.spread, side: 1 as const },
  }));
  const m17 = chromatidAt(specs[0].right, c17.mutation);
  const m13 = chromatidAt(specs[1].right, c13.mutation);

  return (
    <g className="story-scene">
      <defs>
        <linearGradient id="gene-body" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#1f5fc0" />
          <stop offset=".45" stopColor="#4a9af0" />
          <stop offset="1" stopColor="#1a4fa6" />
        </linearGradient>
        <linearGradient id="gene-telomere" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e2a90f" />
          <stop offset=".45" stopColor="#ffe066" />
          <stop offset="1" stopColor="#d99a0a" />
        </linearGradient>
        <radialGradient id="gene-nucleus" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#e9d5f5" stopOpacity=".55" />
          <stop offset="1" stopColor="#e9d5f5" stopOpacity="0" />
        </radialGradient>
        <filter id="gene-soft" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.2" />
        </filter>
        <filter id="gene-shadow" x="-20%" y="-10%" width="140%" height="130%">
          <feDropShadow dx="1.5" dy="3" stdDeviation="2.5" floodColor="#1b2a5a" floodOpacity=".3" />
        </filter>
        <clipPath id="gene-lens">
          <circle cx="62" cy="170" r="29" />
        </clipPath>
      </defs>

      <ellipse cx="196" cy="108" rx="150" ry="100" fill="url(#gene-nucleus)" className="story-fade" />

      <g filter="url(#gene-shadow)">
        {specs.map((spec, index) => (
          <g key={CHROMOSOMES[index].id}>
            <Chromatid spec={spec.left} chromosome={CHROMOSOMES[index]} delayStart={0.1 + index * 0.25} />
            <Chromatid spec={spec.right} chromosome={CHROMOSOMES[index]} delayStart={0.2 + index * 0.25} />
          </g>
        ))}
      </g>

      <g className="story-fade" style={delay(1.4)}>
        <text x="40" y="34" className="story-small">Kromosom 17 · 17q21</text>
        <text x="40" y="54" className="story-serif" fontSize="20">BRCA 1</text>
        <text x="360" y="34" textAnchor="end" className="story-small">Kromosom 13 · 13q13</text>
        <text x="360" y="54" textAnchor="end" className="story-serif" fontSize="20">BRCA 2</text>
      </g>
      <path d={`M40 62H104L${m17.x + 5} ${m17.y}`} pathLength={100} className="story-draw" style={delay(1.6)} stroke="#3a2a32" strokeWidth="1" />
      <path d={`M360 62H300L${m13.x + 5} ${m13.y}`} pathLength={100} className="story-draw" style={delay(1.7)} stroke="#3a2a32" strokeWidth="1" />

      {/* Lensa: heliks DNA dengan satu pasangan basa bermutasi */}
      <path d={`M${m17.x - 6} ${m17.y + 2}L88 152`} pathLength={100} className="story-draw" style={delay(2)} stroke="#be3568" strokeWidth="1" strokeDasharray="3 3" />
      <g className="story-pop" style={delay(2.1)}>
        <circle cx="62" cy="170" r="31" fill="#fff" stroke="#be3568" strokeWidth="2" />
        <g clipPath="url(#gene-lens)">
          <rect x="30" y="138" width="64" height="64" fill="#f6eefe" />
          <g className="story-helix">
            {Array.from({ length: 24 }, (_, index) => {
              const x = 22 + index * 5;
              const angle = ((x - 20) / 30) * Math.PI * 2;
              const mutated = index % 6 === 3;
              return (
                <line
                  key={index}
                  x1={x}
                  y1={170 + 11 * Math.sin(angle)}
                  x2={x}
                  y2={170 + 11 * Math.sin(angle + Math.PI)}
                  stroke={mutated ? "#e5322d" : HELIX_BASE_COLORS[index % 4]}
                  strokeWidth={mutated ? 2.6 : 1.8}
                  strokeLinecap="round"
                  className={mutated ? "story-pulse" : undefined}
                  style={mutated ? delay(2.4) : undefined}
                />
              );
            })}
            <path d={helixStrand(0)} stroke="#2e6fd0" strokeWidth="2.6" strokeLinecap="round" />
            <path d={helixStrand(Math.PI)} stroke="#c2417c" strokeWidth="2.6" strokeLinecap="round" />
          </g>
          <circle cx="54" cy="160" r="22" fill="#fff" opacity=".18" />
        </g>
        <rect x="34" y="203" width="56" height="12" rx="3" fill="#1d0f18" opacity=".7" />
        <text x="62" y="212" textAnchor="middle" className="story-tag">Mutasi DNA</text>
      </g>

      <text x="200" y="218" textAnchor="middle" className="story-serif story-fade" style={delay(0.6)} fontSize="19">
        Mutasi Gen
      </text>
    </g>
  );
}

/* ---------- Adegan 2: anatomi jaringan payudara ---------- */

const BREAST = "M84 22C160 24 240 66 272 100Q280 112 272 124C240 158 160 200 84 202Z";
const NIPPLE = { x: 274, y: 112 };
const DUCT_TRUNKS = [
  { x: 176, y: 46 },
  { x: 154, y: 80 },
  { x: 146, y: 114 },
  { x: 158, y: 150 },
  { x: 182, y: 180 },
  { x: 214, y: 70 },
  { x: 214, y: 154 },
];
const LOBULE_BRANCHES = [
  [-14, -8],
  [-16, 8],
  [-3, 13],
];
const LOBULES = DUCT_TRUNKS.flatMap((trunk, index) =>
  LOBULE_BRANCHES.filter((_, branch) => (index + branch) % 3 !== 2).map(([dx, dy]) => ({
    from: trunk,
    x: trunk.x + dx,
    y: trunk.y + dy,
  })),
);
const ACINI = Array.from({ length: 7 }, (_, index) => {
  const angle = (index / 7) * Math.PI * 2;
  return index === 6 ? { dx: 0, dy: 0 } : { dx: Math.cos(angle) * 4.2, dy: Math.sin(angle) * 4.2 };
});
const trunkPath = (trunk: Point) => `M${NIPPLE.x} ${NIPPLE.y}C${NIPPLE.x - 26} ${NIPPLE.y} ${trunk.x + 50} ${trunk.y} ${trunk.x} ${trunk.y}`;

function TissueScene() {
  return (
    <g className="story-scene">
      <defs>
        <linearGradient id="tissue-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7cbcf0" />
          <stop offset="1" stopColor="#1d4f9e" />
        </linearGradient>
        <linearGradient id="tissue-muscle" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#9c2f3e" />
          <stop offset=".5" stopColor="#d1606a" />
          <stop offset="1" stopColor="#a8394a" />
        </linearGradient>
        <radialGradient id="tissue-skin" cx="35%" cy="50%" r="75%">
          <stop offset="0" stopColor="#fff4e6" />
          <stop offset=".75" stopColor="#fde3cf" />
          <stop offset="1" stopColor="#f3bfa8" />
        </radialGradient>
        <radialGradient id="tissue-acinus" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#fff7f5" />
          <stop offset="1" stopColor="#f1a2b5" />
        </radialGradient>
        <pattern id="tissue-fat" width="14" height="12" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="3.8" fill="#fff3c9" stroke="#efd28e" strokeWidth=".6" />
          <circle cx="11" cy="6" r="3" fill="#fff6d6" stroke="#efd28e" strokeWidth=".6" />
          <circle cx="6" cy="10.5" r="2.6" fill="#fff0c2" stroke="#efd28e" strokeWidth=".6" />
        </pattern>
        <filter id="tissue-organic" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="3" seed="4" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="8" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="tissue-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <clipPath id="tissue-panel">
          <rect x="40" y="14" width="252" height="192" rx="20" />
        </clipPath>
        <clipPath id="tissue-breast">
          <path d={BREAST} />
        </clipPath>
      </defs>

      <rect x="40" y="14" width="252" height="192" rx="20" fill="url(#tissue-bg)" className="story-fade" />
      <g clipPath="url(#tissue-panel)">
        {/* Dinding dada: tulang rusuk & otot pektoral */}
        <g className="story-fade" style={delay(0.15)}>
          {[40, 92, 144, 196].map((y) => (
            <ellipse key={y} cx="52" cy={y} rx="10" ry="17" fill="#f2e6cf" stroke="#cdb48d" strokeWidth="1.2" />
          ))}
          <path d="M64 14C80 60 80 160 64 206H86C98 150 98 70 86 14Z" fill="url(#tissue-muscle)" />
          {Array.from({ length: 14 }, (_, index) => (
            <path key={index} d={`M70 ${20 + index * 14}Q80 ${26 + index * 14} 90 ${22 + index * 14}`} stroke="#f2a0a6" strokeWidth=".8" opacity=".55" />
          ))}
        </g>

        {/* Payudara: kulit, lemak, jaringan kelenjar */}
        <g className="story-fade" style={delay(0.3)}>
          <path d={BREAST} fill="url(#tissue-skin)" />
          <g clipPath="url(#tissue-breast)">
            <rect x="84" y="20" width="200" height="186" fill="url(#tissue-fat)" opacity=".6" filter="url(#tissue-organic)" />
            <ellipse cx="204" cy="112" rx="74" ry="64" fill="#f7bfca" opacity=".75" filter="url(#tissue-blur)" />
          </g>
          <path d={BREAST} stroke="#eaa58f" strokeWidth="4" />
        </g>

        {/* Duktus: tabung bercabang menuju puting */}
        {DUCT_TRUNKS.map((trunk, index) => (
          <g key={`trunk-${index}`}>
            <path d={trunkPath(trunk)} pathLength={100} className="story-draw" style={delay(0.6 + index * 0.08)} stroke="#c4415e" strokeWidth="3.4" strokeLinecap="round" />
            <path d={trunkPath(trunk)} pathLength={100} className="story-draw" style={delay(0.7 + index * 0.08)} stroke="#f6a7b7" strokeWidth="1.3" strokeLinecap="round" />
            <path d={trunkPath(trunk)} className="story-flow" style={delay(2.2)} stroke="#fffaf0" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="2 8" />
          </g>
        ))}
        {LOBULES.map((lobule, index) => (
          <g key={`lobule-${index}`}>
            <path
              d={`M${lobule.from.x} ${lobule.from.y}Q${(lobule.from.x + lobule.x) / 2} ${lobule.from.y} ${lobule.x} ${lobule.y}`}
              stroke="#c4415e"
              strokeWidth="1.6"
              strokeLinecap="round"
              className="story-fade"
              style={delay(1.1 + index * 0.04)}
            />
            {ACINI.map((acinus, a) => (
              <circle
                key={a}
                cx={lobule.x + acinus.dx}
                cy={lobule.y + acinus.dy}
                r="3.3"
                fill="url(#tissue-acinus)"
                stroke="#d9788f"
                strokeWidth=".5"
                className="story-pop"
                style={delay(1.2 + index * 0.05 + a * 0.02)}
              />
            ))}
          </g>
        ))}

        {/* Pembuluh darah */}
        <g className="story-fade" style={delay(1.6)}>
          <path d="M86 64C130 60 150 78 196 70S246 86 264 100" pathLength={100} className="story-draw" style={delay(1.6)} stroke="#e0393f" strokeWidth="1.1" />
          <path d="M86 160C128 166 150 146 196 154S244 136 264 124" pathLength={100} className="story-draw" style={delay(1.7)} stroke="#3b6fd8" strokeWidth="1.1" />
          <path d="M130 62C134 44 150 36 160 30" pathLength={100} className="story-draw" style={delay(1.9)} stroke="#e0393f" strokeWidth=".8" />
          <path d="M140 156C146 172 160 182 170 190" pathLength={100} className="story-draw" style={delay(2)} stroke="#3b6fd8" strokeWidth=".8" />
        </g>

        {/* Areola & puting */}
        <ellipse cx="272" cy="112" rx="5" ry="13" fill="#d98a8a" className="story-fade" style={delay(0.5)} />
        <circle cx={NIPPLE.x + 6} cy={NIPPLE.y} r="4.6" fill="#c96f78" className="story-pop" style={delay(0.55)} />

        <g className="story-fade" style={delay(1)}>
          <rect x="46" y="190" width="58" height="12" rx="3" fill="#1d0f18" opacity=".6" />
          <text x="75" y="199" textAnchor="middle" className="story-tag">Otot pektoral</text>
        </g>
      </g>
      <rect x="40" y="14" width="252" height="192" rx="20" stroke="#fff" strokeOpacity=".5" />

      <g className="story-fade" style={delay(2)}>
        <path d="M304 49H286L172 40" stroke="#6d5a66" strokeWidth=".9" />
        <rect x="304" y="36" width="90" height="26" rx="6" fill="#6d5a66" opacity=".9" />
        <text x="349" y="53" textAnchor="middle" className="story-pill">Lobulus</text>
        <path d="M304 163H290L226 132" stroke="#6d5a66" strokeWidth=".9" />
        <rect x="304" y="150" width="90" height="26" rx="6" fill="#6d5a66" opacity=".9" />
        <text x="349" y="167" textAnchor="middle" className="story-pill">Duktus</text>
      </g>
    </g>
  );
}

/* ---------- Adegan 3: pertumbuhan tumor ---------- */

const TUMOR_CENTER = { x: 176, y: 112 };
const TUMOR_CELLS = Array.from({ length: 46 }, (_, index) => {
  const radius = 6.4 * Math.sqrt(index);
  const angle = index * 2.39996;
  return {
    x: TUMOR_CENTER.x + radius * Math.cos(angle),
    y: TUMOR_CENTER.y + radius * Math.sin(angle),
    rotate: sceneRandom() * 180,
    nucleus: 3.2 + sceneRandom() * 1.1,
    dividing: index % 9 === 4,
  };
});
const NORMAL_DUCT = Array.from({ length: 12 }, (_, index) => {
  const angle = (index / 12) * Math.PI * 2;
  return { x: 100 + Math.cos(angle) * 15, y: 52 + Math.sin(angle) * 15, rotate: (angle * 180) / Math.PI };
});
const LYMPHOCYTES = Array.from({ length: 14 }, () => ({ x: 66 + sceneRandom() * 220, y: 20 + sceneRandom() * 180 })).filter(
  (cell) => Math.hypot(cell.x - TUMOR_CENTER.x, cell.y - TUMOR_CENTER.y) > 58,
);
const VESSEL = "M296 186C260 176 246 150 262 120S286 70 296 52";
const SPROUT = "M258 134C240 132 228 126 214 120";

function TumorScene() {
  return (
    <g className="story-scene">
      <defs>
        <clipPath id="tumor-panel">
          <rect x="60" y="14" width="236" height="192" rx="20" />
        </clipPath>
        <filter id="tumor-stroma" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.08" numOctaves="4" seed="9" />
          <feColorMatrix type="matrix" values="0 0 0 0 .86  0 0 0 0 .45  0 0 0 0 .64  1.7 0 0 0 -.6" />
        </filter>
        <filter id="tumor-wobble" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".18" numOctaves="2" seed="21" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <radialGradient id="tumor-cytoplasm" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#fbb6cd" />
          <stop offset="1" stopColor="#d9628f" />
        </radialGradient>
        <radialGradient id="normal-cytoplasm" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#fde1ea" />
          <stop offset="1" stopColor="#efa9c2" />
        </radialGradient>
        <radialGradient id="tumor-nucleus" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#6a4bb5" />
          <stop offset="1" stopColor="#2c1663" />
        </radialGradient>
        <radialGradient id="tumor-lens" cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor="#fff" stopOpacity=".28" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g clipPath="url(#tumor-panel)">
        <rect x="60" y="14" width="236" height="192" fill="#f9dfe9" className="story-fade" />
        <rect x="60" y="14" width="236" height="192" filter="url(#tumor-stroma)" className="story-fade" style={delay(0.1)} />

        {/* Duktus normal sebagai pembanding */}
        <g className="story-fade" style={delay(0.3)} filter="url(#tumor-wobble)">
          <circle cx="100" cy="52" r="23" fill="none" stroke="#c76d95" strokeWidth="1.4" />
          <circle cx="100" cy="52" r="9" fill="#fff8fb" />
          {NORMAL_DUCT.map((cell, index) => (
            <g key={index}>
              <circle cx={cell.x} cy={cell.y} r="5" fill="url(#normal-cytoplasm)" />
              <ellipse cx={cell.x} cy={cell.y} rx="2.2" ry="1.6" transform={`rotate(${cell.rotate} ${cell.x} ${cell.y})`} fill="#5a3a9a" />
            </g>
          ))}
        </g>

        {/* Limfosit di stroma */}
        {LYMPHOCYTES.map((cell, index) => (
          <circle key={index} cx={cell.x} cy={cell.y} r="2.3" fill="#3a2a7a" opacity=".8" className="story-fade" style={delay(0.4 + index * 0.03)} />
        ))}

        {/* Pembuluh darah & angiogenesis */}
        <g className="story-fade" style={delay(0.4)}>
          <path d={VESSEL} stroke="#a3202f" strokeWidth="11" strokeLinecap="round" />
          <path d={VESSEL} stroke="#e1505c" strokeWidth="7.5" strokeLinecap="round" />
          <path d={VESSEL} className="story-flow" stroke="#ffc2c6" strokeWidth="4" strokeLinecap="round" strokeDasharray="2.5 7.5" />
        </g>
        <path d={SPROUT} pathLength={100} className="story-draw" style={delay(2.3)} stroke="#a3202f" strokeWidth="6" strokeLinecap="round" />
        <path d={SPROUT} pathLength={100} className="story-draw" style={delay(2.35)} stroke="#e1505c" strokeWidth="3.6" strokeLinecap="round" />

        {/* Massa tumor yang berproliferasi dari tengah */}
        <g filter="url(#tumor-wobble)">
          {TUMOR_CELLS.map((cell, index) => (
            <g key={index} className="story-pop" style={delay(0.6 + index * 0.045)}>
              <circle cx={cell.x} cy={cell.y} r="6.3" fill="url(#tumor-cytoplasm)" stroke="#b84c78" strokeWidth=".6" />
              {cell.dividing ? (
                <>
                  <ellipse cx={cell.x - 2} cy={cell.y} rx="1.6" ry="3.4" transform={`rotate(${cell.rotate} ${cell.x} ${cell.y})`} fill="url(#tumor-nucleus)" />
                  <ellipse cx={cell.x + 2} cy={cell.y} rx="1.6" ry="3.4" transform={`rotate(${cell.rotate} ${cell.x} ${cell.y})`} fill="url(#tumor-nucleus)" />
                </>
              ) : (
                <>
                  <ellipse cx={cell.x} cy={cell.y} rx={cell.nucleus} ry={cell.nucleus * 0.82} transform={`rotate(${cell.rotate} ${cell.x} ${cell.y})`} fill="url(#tumor-nucleus)" />
                  <circle cx={cell.x + 0.8} cy={cell.y - 0.6} r=".9" fill="#ff7aa8" />
                </>
              )}
            </g>
          ))}
        </g>

        {/* Lensa pembesar */}
        <circle cx={TUMOR_CENTER.x} cy={TUMOR_CENTER.y} r="54" fill="url(#tumor-lens)" stroke="#fff" strokeWidth="4" className="story-pop" style={delay(0.3)} />
        <circle cx={TUMOR_CENTER.x} cy={TUMOR_CENTER.y} r="54" stroke="#ff8fb8" strokeWidth="2" className="story-ring" style={delay(2.6)} />

        <g className="story-fade" style={delay(0.8)}>
          <rect x="70" y="84" width="62" height="12" rx="3" fill="#1d0f18" opacity=".6" />
          <text x="101" y="93" textAnchor="middle" className="story-tag">Duktus normal</text>
        </g>
      </g>
      <rect x="60" y="14" width="236" height="192" rx="20" stroke="#fff" strokeOpacity=".6" />

      <g className="story-fade" style={delay(1.9)}>
        <path d="M304 62H292L224 92" stroke="#6d5a66" strokeWidth=".9" />
        <rect x="302" y="44" width="94" height="34" rx="6" fill="#6d5a66" opacity=".9" />
        <text x="349" y="58" textAnchor="middle" className="story-pill" fontStyle="italic">Pertumbuhan</text>
        <text x="349" y="72" textAnchor="middle" className="story-pill" fontStyle="italic">Tumor</text>
      </g>
      <g className="story-fade" style={delay(2.6)}>
        <path d="M304 150H292L232 126" stroke="#6d5a66" strokeWidth=".9" />
        <rect x="302" y="137" width="94" height="26" rx="6" fill="#6d5a66" opacity=".9" />
        <text x="349" y="154" textAnchor="middle" className="story-pill" fontStyle="italic">Angiogenesis</text>
      </g>
    </g>
  );
}

const TILE = { x: 110, y: 18, width: 180, height: 182 };

const PREDICTION_EXAMPLE = [
  { code: "DC", value: 91 },
  { code: "LC", value: 6 },
  { code: "F", value: 2 },
];

function CadScene() {
  return (
    <g className="story-scene">
      <defs>
        <clipPath id="story-cad-clip">
          <rect {...TILE} rx="18" />
        </clipPath>

        {/* Stroma eosin berserat */}
        <filter id="he-stroma" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.018 0.075" numOctaves="4" seed="7" />
          <feColorMatrix type="matrix" values="0 0 0 0 .84  0 0 0 0 .36  0 0 0 0 .58  1.9 0 0 0 -.62" />
        </filter>
        {/* Butiran sitoplasma halus */}
        <filter id="he-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="3" />
          <feColorMatrix type="matrix" values="0 0 0 0 .62  0 0 0 0 .27  0 0 0 0 .5  1.2 0 0 0 -.52" />
        </filter>
        {/* Kontur tidak beraturan untuk inti sel dan lumen */}
        <filter id="he-wobble" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".16" numOctaves="2" seed="11" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="3.2" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="he-lumen" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency=".07" numOctaves="2" seed="5" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="9" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="he-heat-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <radialGradient id="he-nucleus" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#6d55b8" />
          <stop offset=".6" stopColor="#40287f" />
          <stop offset="1" stopColor="#2a1660" />
        </radialGradient>
        <radialGradient id="he-vignette" cx="50%" cy="50%" r="70%">
          <stop offset=".6" stopColor="#3b0f2a" stopOpacity="0" />
          <stop offset="1" stopColor="#3b0f2a" stopOpacity=".35" />
        </radialGradient>
        {/* Skema warna jet seperti keluaran Grad-CAM */}
        <radialGradient id="he-jet">
          <stop offset="0" stopColor="#ff1a1a" />
          <stop offset=".22" stopColor="#ff8a00" />
          <stop offset=".42" stopColor="#f5f23a" />
          <stop offset=".62" stopColor="#3be08a" />
          <stop offset=".8" stopColor="#25b4ff" stopOpacity=".55" />
          <stop offset="1" stopColor="#2f5fe0" stopOpacity="0" />
        </radialGradient>
        <mask id="story-heat-mask">
          <rect {...TILE} fill="#fff" className="story-reveal" style={delay(1.3)} />
        </mask>
      </defs>

      <g clipPath="url(#story-cad-clip)">
        {/* Jaringan: fokus mikroskop + zoom halus */}
        <g className="story-focus">
          <rect {...TILE} fill="#f6d3e1" />
          <rect {...TILE} filter="url(#he-stroma)" />
          <rect {...TILE} filter="url(#he-grain)" />
          <g filter="url(#he-lumen)">
            {LUMENS.map((lumen) => (
              <ellipse
                key={`${lumen.x}-${lumen.y}`}
                cx={lumen.x}
                cy={lumen.y}
                rx={lumen.rx}
                ry={lumen.ry}
                transform={`rotate(${lumen.rotate} ${lumen.x} ${lumen.y})`}
                fill="#fdf3f7"
                stroke="#e7a3c1"
                strokeWidth="3.5"
              />
            ))}
          </g>
          <g filter="url(#he-wobble)">
            {NUCLEI.map((nucleus, index) => (
              <ellipse
                key={index}
                cx={nucleus.x}
                cy={nucleus.y}
                rx={nucleus.rx}
                ry={nucleus.ry}
                transform={`rotate(${nucleus.rotate} ${nucleus.x} ${nucleus.y})`}
                fill="url(#he-nucleus)"
                opacity={nucleus.opacity}
              />
            ))}
          </g>
          <rect {...TILE} fill="url(#he-vignette)" />
        </g>

        {/* Peta Grad-CAM terungkap mengikuti garis pemindai */}
        <g mask="url(#story-heat-mask)">
          <g className="story-heat-live" style={delay(1.3)}>
            <g filter="url(#he-heat-blur)">
              <rect {...TILE} fill="#1f4fd8" opacity=".55" />
              <circle cx="186" cy="104" r="58" fill="url(#he-jet)" />
              <circle cx="246" cy="142" r="36" fill="url(#he-jet)" />
              <circle cx="148" cy="58" r="26" fill="url(#he-jet)" opacity=".55" />
            </g>
          </g>
        </g>

        <g className="story-scan-once" style={delay(1.3)}>
          <rect x={TILE.x} y={TILE.y} width={TILE.width} height="14" fill="url(#story-scan-glow)" opacity=".5" transform="translate(0 -14)" />
          <rect x={TILE.x} y={TILE.y} width={TILE.width} height="2" fill="#fff" />
        </g>

        {/* Kotak area fokus pada titik terpanas */}
        <g className="story-fade" style={delay(3.5)}>
          <path d="M160 82v-6h8M204 76h8v6M212 126v6h-8M168 132h-8v-6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          <rect x="164" y="80" width="44" height="48" stroke="#fff" strokeWidth=".8" strokeDasharray="3 3" className="story-pulse" style={delay(3.6)} />
          <rect x="157" y="62" width="58" height="12" rx="3" fill="#1d0f18" opacity=".7" />
          <text x="186" y="71" textAnchor="middle" className="story-tag">Area fokus</text>
        </g>

        {/* Info mikroskop */}
        <g className="story-fade" style={delay(0.6)}>
          <rect x="116" y="24" width="30" height="13" rx="3" fill="#1d0f18" opacity=".55" />
          <text x="131" y="33.5" textAnchor="middle" className="story-tag">400×</text>
          <path d="M118 190h28" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          <text x="132" y="186" textAnchor="middle" className="story-tag">50 µm</text>
        </g>
      </g>
      <rect {...TILE} rx="18" stroke="#fff" strokeOpacity=".6" />

      {/* Panel kanan: contoh keluaran model */}
      <g className="story-fade" style={delay(2.6)}>
        <rect x="300" y="24" width="94" height="24" rx="6" fill="#6d5a66" opacity=".9" />
        <text x="347" y="40" textAnchor="middle" className="story-pill">Grad-CAM</text>
        <text x="300" y="66" className="story-small">Contoh prediksi</text>
        {PREDICTION_EXAMPLE.map((item, index) => {
          const y = 80 + index * 20;
          return (
            <g key={item.code}>
              <text x="300" y={y + 4} className="story-code">{item.code}</text>
              <rect x="318" y={y - 2} width="54" height="6" rx="3" fill="#ecd9e1" />
              <rect
                x="318"
                y={y - 2}
                width={(54 * item.value) / 100}
                height="6"
                rx="3"
                fill={index === 0 ? "#be3568" : "#d9a5ba"}
                className="story-bar"
                style={delay(2.9 + index * 0.15)}
              />
              <text x="394" y={y + 4} textAnchor="end" className="story-code">{item.value}%</text>
            </g>
          );
        })}
        <text x="300" y="150" className="story-small">Skala warna</text>
        <rect x="300" y="156" width="94" height="6" rx="3" fill="url(#story-jet-bar)" />
        <text x="300" y="172" className="story-tiny">rendah</text>
        <text x="394" y="172" textAnchor="end" className="story-tiny">tinggi</text>
      </g>
      <defs>
        <linearGradient id="story-jet-bar">
          <stop offset="0" stopColor="#2f5fe0" />
          <stop offset=".35" stopColor="#3be08a" />
          <stop offset=".6" stopColor="#f5f23a" />
          <stop offset=".8" stopColor="#ff8a00" />
          <stop offset="1" stopColor="#ff1a1a" />
        </linearGradient>
        <linearGradient id="story-scan-glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff4f9a" stopOpacity="0" />
          <stop offset="1" stopColor="#ff4f9a" />
        </linearGradient>
      </defs>

      <g className="story-fade" style={delay(0.4)}>
        <rect x="6" y="150" width="96" height="26" rx="6" fill="#6d5a66" opacity=".88" />
        <text x="54" y="167" textAnchor="middle" className="story-pill">Citra H&amp;E</text>
      </g>
    </g>
  );
}

const SCENE_COMPONENTS = [GeneScene, TissueScene, TumorScene, CadScene];

export function BiologyStory({ className = "" }: { className?: string }) {
  const [scene, setScene] = useState(0);
  const Scene = SCENE_COMPONENTS[scene];

  const advance = () => {
    // Saat pengguna memilih gerak minimal, durasi animasi dipangkas sehingga adegan tidak diputar otomatis.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setScene((current) => (current + 1) % SCENES.length);
  };

  return (
    <div className={`story group relative overflow-hidden rounded-3xl border border-white/15 bg-[#2a1220]/60 p-3 shadow-2xl shadow-[#d84679]/30 backdrop-blur-md ${className}`}>
      <div className="pointer-events-none absolute -top-16 left-1/2 h-40 w-3/4 -translate-x-1/2 rounded-full bg-[#ff4fa3]/35 blur-3xl" />

      {/* Layar */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#fff7fb] to-[#fbe7f1] shadow-[0_0_40px_rgba(255,79,163,0.35)] ring-1 ring-white/40">
        <svg key={scene} viewBox="0 0 400 230" className="block h-auto w-full" fill="none" role="img" aria-label={SCENES[scene].title}>
          <Scene />
        </svg>
      </div>

      {/* Keterangan & progres */}
      <div className="relative mt-3 rounded-2xl bg-[#4b1f35]/80 px-4 py-3 text-white ring-1 ring-white/10">
        <div key={scene} className="pop-in flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-sm font-bold leading-tight">{SCENES[scene].title}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-white/70">{SCENES[scene].description}</p>
          </div>
          <span className="shrink-0 font-mono text-[10px] text-white/60">
            0{scene + 1} / 0{SCENES.length}
          </span>
        </div>
        <div className="mt-3 flex gap-1.5">
          {SCENES.map((item, index) => (
            <button
              key={item.title}
              type="button"
              onClick={() => setScene(index)}
              aria-label={`Tampilkan ${item.title}`}
              className="h-1.5 flex-1 rounded-full bg-white/20 hover:bg-white/30"
            >
              <span
                key={index === scene ? `active-${scene}` : index}
                onAnimationEnd={index === scene ? advance : undefined}
                className={`block h-full origin-left rounded-full bg-white ${
                  index < scene ? "" : index === scene ? "story-progress" : "scale-x-0"
                }`}
                style={index === scene ? { animationDuration: `${SCENES[scene].duration ?? SCENE_DURATION_MS}ms` } : undefined}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
