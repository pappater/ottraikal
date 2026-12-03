import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  Highlighter,
  PenTool,
  Redo2,
  RotateCcw,
  Sparkles,
  SprayCan,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';

interface ScribbleStudioProps {
  isOpen: boolean;
  isDark: boolean;
  onClose: () => void;
}

type ToolType = 'pen' | 'crayon' | 'marker' | 'spray' | 'eraser';
type StarterPresetId = 'crown' | 'zine' | 'monochrome' | 'blank';

const PALETTE = [
  { name: 'Carbon Ink', hex: '#141416' },
  { name: 'Crimson', hex: '#E11D48' },
  { name: 'Tangerine', hex: '#EA580C' },
  { name: 'Ochre', hex: '#EAB308' },
  { name: 'Cobalt', hex: '#2563EB' },
  { name: 'Rose', hex: '#F472B6' },
  { name: 'Chalk White', hex: '#FAF8F5' },
];

const BRUSH_SIZES = [
  { label: 'XS', size: 2.5 },
  { label: 'S', size: 6 },
  { label: 'M', size: 13 },
  { label: 'L', size: 24 },
];

const STARTER_PRESETS: Array<{ id: StarterPresetId; label: string }> = [
  { id: 'crown', label: 'Crown & Faces' },
  { id: 'zine', label: 'Zine Collage' },
  { id: 'monochrome', label: 'Halftone Skull' },
  { id: 'blank', label: 'Blank Paper' },
];

const CANVAS_W = 1400;
const CANVAS_H = 920;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawPaperTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  darkPaper: boolean
) {
  ctx.fillStyle = darkPaper ? '#16161A' : '#F6F3EC';
  ctx.fillRect(0, 0, w, h);

  const rand = mulberry32(8191);
  // Subtle halftone / risograph grain specks
  for (let i = 0; i < 3200; i += 1) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.6 + rand() * 1.4;
    ctx.fillStyle = darkPaper
      ? `rgba(255,255,255,${0.015 + rand() * 0.035})`
      : `rgba(20,20,24,${0.018 + rand() * 0.04})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawJitteryStroke(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  color: string,
  lineWidth: number,
  rand: () => number,
  close = false,
  alpha = 1
) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0] + (rand() - 0.5) * 2, pts[0][1] + (rand() - 0.5) * 2);
  for (let i = 1; i < pts.length; i += 1) {
    const [x, y] = pts[i];
    ctx.lineTo(x + (rand() - 0.5) * 2.5, y + (rand() - 0.5) * 2.5);
  }
  if (close) ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawCrayonFill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  strokes: number,
  lineWidth: number,
  rand: () => number,
  alpha = 0.85
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  for (let i = 0; i < strokes; i += 1) {
    const yOff = (i / strokes - 0.5) * ry * 1.85;
    const xSpan = Math.sqrt(Math.max(0.05, 1 - (yOff / ry) ** 2)) * rx;
    ctx.beginPath();
    ctx.moveTo(cx - xSpan + (rand() - 0.5) * 14, cy + yOff + (rand() - 0.5) * 6);
    ctx.lineTo(cx + xSpan + (rand() - 0.5) * 14, cy + yOff + (rand() - 0.5) * 6);
    ctx.stroke();
  }
  ctx.restore();
}

function renderCrownFacesPreset(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
) {
  const rand = mulberry32(1983);
  drawPaperTexture(ctx, w, h, false);

  const ink = '#151518';
  const red = '#DC2626';
  const orange = '#EA580C';
  const sky = '#38BDF8';
  const yellow = '#EAB308';
  const brown = '#7C2D12';

  // --- Bottom-left Neo-expressionist Crowned Face ---
  // Sky cyan halo behind crown
  drawCrayonFill(ctx, 275, 650, 145, 190, sky, 45, 7, rand, 0.35);
  // Orange face fill
  drawCrayonFill(ctx, 275, 710, 118, 125, orange, 52, 8, rand, 0.78);
  // Red crown fill
  ctx.save();
  ctx.fillStyle = 'rgba(220,38,38,0.82)';
  ctx.beginPath();
  ctx.moveTo(152, 575);
  ctx.lineTo(132, 430);
  ctx.lineTo(222, 498);
  ctx.lineTo(275, 398);
  ctx.lineTo(328, 495);
  ctx.lineTo(418, 428);
  ctx.lineTo(395, 575);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crown outline
  drawJitteryStroke(
    ctx,
    [
      [152, 575],
      [132, 430],
      [222, 498],
      [275, 398],
      [328, 495],
      [418, 428],
      [395, 575],
      [152, 575],
    ],
    ink,
    4.5,
    rand,
    true
  );

  // Crowned head contour
  drawJitteryStroke(
    ctx,
    [
      [156, 575],
      [148, 705],
      [172, 825],
      [282, 855],
      [388, 818],
      [398, 690],
      [395, 575],
    ],
    ink,
    4.5,
    rand
  );

  // Expressive wide eyes with lashes
  for (const [ex, ey] of [
    [225, 655],
    [325, 652],
  ]) {
    ctx.save();
    ctx.fillStyle = '#FAF8F5';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 34, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(ex + 3, ey + 6, 13, 21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyelashes
    for (let l = -3; l <= 3; l += 1) {
      drawJitteryStroke(
        ctx,
        [
          [ex + l * 8, ey - 46],
          [ex + l * 10, ey - 64],
        ],
        ink,
        2,
        rand
      );
    }
    ctx.restore();
  }

  // Nose + stitched teeth grin
  drawJitteryStroke(
    ctx,
    [
      [276, 682],
      [256, 738],
      [296, 738],
    ],
    ink,
    3,
    rand
  );
  drawJitteryStroke(
    ctx,
    [
      [196, 782],
      [352, 778],
    ],
    sky,
    18,
    rand,
    false,
    0.85
  );
  drawJitteryStroke(
    ctx,
    [
      [192, 780],
      [355, 776],
    ],
    ink,
    3.5,
    rand
  );
  for (let t = 205; t <= 345; t += 23) {
    drawJitteryStroke(
      ctx,
      [
        [t, 760],
        [t + 2, 804],
      ],
      ink,
      3,
      rand
    );
  }

  // --- Upper-right Bold Red Monster Head ---
  ctx.save();
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.roundRect(910, 128, 345, 295, [48, 56, 42, 46]);
  ctx.fill();
  ctx.restore();

  // Spiked hair strokes on red head
  for (let i = 0; i < 11; i += 1) {
    const sx = 935 + i * 29;
    drawJitteryStroke(
      ctx,
      [
        [sx, 132],
        [sx + (rand() - 0.5) * 18, 62 + rand() * 35],
      ],
      red,
      6.5,
      rand
    );
  }

  // Black snout patch
  ctx.save();
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(935, 275, 42, 46, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Concentric hypnotic eyes
  for (const [ex, ey] of [
    [1020, 215],
    [1145, 215],
  ]) {
    ctx.save();
    ctx.fillStyle = '#FAF8F5';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 40, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = red;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 22, 26, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.arc(ex, ey, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Piano-key mouth box
  ctx.save();
  ctx.fillStyle = '#FAF8F5';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.fillRect(980, 315, 200, 74);
  ctx.strokeRect(980, 315, 200, 74);
  for (let kx = 1004; kx < 1165; kx += 32) {
    ctx.fillStyle = ink;
    ctx.fillRect(kx, 322, 11, 58);
  }
  ctx.restore();

  // --- Center-Left Patchwork Mask Face ---
  drawCrayonFill(ctx, 645, 345, 110, 95, orange, 35, 6, rand, 0.5);
  drawCrayonFill(ctx, 685, 335, 52, 65, sky, 24, 6, rand, 0.7);
  drawJitteryStroke(
    ctx,
    [
      [540, 340],
      [560, 262],
      [645, 242],
      [735, 268],
      [755, 355],
      [722, 435],
      [640, 448],
      [558, 425],
      [540, 340],
    ],
    ink,
    4,
    rand,
    true
  );
  // Eyes & wide patchwork grin
  ctx.save();
  ctx.fillStyle = '#FAF8F5';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(602, 316, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(700, 318, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(604, 318, 7, 0, Math.PI * 2);
  ctx.arc(698, 318, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FAF8F5';
  ctx.beginPath();
  ctx.roundRect(576, 376, 145, 42, 16);
  ctx.fill();
  ctx.stroke();
  for (let tx = 594; tx < 710; tx += 18) {
    ctx.beginPath();
    ctx.moveTo(tx, 376);
    ctx.lineTo(tx, 418);
    ctx.stroke();
  }
  ctx.fillStyle = yellow;
  ctx.fillRect(612, 378, 16, 38);
  ctx.restore();

  // --- Right-Side Cross-Eyed Character with Tie ---
  drawCrayonFill(ctx, 1150, 560, 125, 140, sky, 40, 7, rand, 0.36);
  drawCrayonFill(ctx, 1140, 560, 82, 108, orange, 35, 6, rand, 0.65);
  drawJitteryStroke(
    ctx,
    [
      [1052, 540],
      [1065, 450],
      [1148, 442],
      [1218, 488],
      [1215, 610],
      [1160, 672],
      [1078, 650],
      [1052, 540],
    ],
    ink,
    3.5,
    rand,
    true
  );
  // X eyes
  for (const [ex, ey] of [
    [1105, 512],
    [1172, 515],
  ]) {
    ctx.save();
    ctx.fillStyle = '#FAF8F5';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(ex, ey, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex - 12, ey - 12);
    ctx.lineTo(ex + 12, ey + 12);
    ctx.moveTo(ex + 12, ey - 12);
    ctx.lineTo(ex - 12, ey + 12);
    ctx.stroke();
    ctx.restore();
  }
  // Striped tie below
  ctx.save();
  ctx.fillStyle = '#2563EB';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(1126, 680);
  ctx.lineTo(1162, 680);
  ctx.lineTo(1182, 815);
  ctx.lineTo(1144, 855);
  ctx.lineTo(1108, 815);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = yellow;
  ctx.lineWidth = 8;
  for (let sy = 708; sy < 825; sy += 26) {
    ctx.beginPath();
    ctx.moveTo(1120, sy);
    ctx.lineTo(1168, sy - 10);
    ctx.stroke();
  }
  ctx.restore();

  // --- Top-left naive figure + "INK" bottle + expressive text stamps ---
  drawJitteryStroke(
    ctx,
    [
      [178, 128],
      [256, 128],
      [256, 206],
      [178, 206],
    ],
    brown,
    3.5,
    rand,
    true
  );
  ctx.save();
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillStyle = ink;
  ctx.fillText('INK', 132, 372);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(122, 344, 62, 44);
  ctx.strokeRect(140, 322, 26, 22);

  // Expressive handwritten collage words
  ctx.font = '500 18px "JetBrains Mono", monospace';
  const words = [
    'NIGHT KISS',
    'MEMORIES',
    'SOUVENIRS',
    'OTTRAIKAL ©',
    'OBSERVATION',
  ];
  words.forEach((wrd, idx) => {
    ctx.fillText(wrd, 550, 565 + idx * 32);
  });
  // Strike-through line like Basquiat notebook
  drawJitteryStroke(
    ctx,
    [
      [540, 591],
      [675, 588],
    ],
    ink,
    2.5,
    rand
  );
  // Dollar sign
  ctx.font = '700 62px "Bricolage Grotesque", sans-serif';
  ctx.fillStyle = '#84CC16';
  ctx.fillText('$', 785, 225);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.strokeText('$', 785, 225);

  // Continuous loopy pen signature at bottom right
  const sigPts: Array<[number, number]> = [];
  for (let i = 0; i < 42; i += 1) {
    const u = i / 41;
    sigPts.push([
      760 + u * 260 + Math.sin(u * 28) * 14,
      835 + Math.cos(u * 26) * 28,
    ]);
  }
  drawJitteryStroke(ctx, sigPts, ink, 2.2, rand);
  ctx.restore();
}

function renderZineCollagePreset(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
) {
  const rand = mulberry32(4042);
  drawPaperTexture(ctx, w, h, false);

  const ink = '#141417';
  const red = '#EF233C';
  const cyan = '#38BDF8';
  const yellow = '#FACC15';

  // Bold red speech/frame loop around upper half (echoing bottom_2.jpg)
  drawJitteryStroke(
    ctx,
    [
      [110, 95],
      [1270, 95],
      [1290, 210],
      [1285, 425],
      [1120, 445],
      [250, 445],
      [125, 470],
      [125, 560],
      [270, 585],
    ],
    red,
    8.5,
    rand
  );
  // Bold arrowhead
  drawJitteryStroke(
    ctx,
    [
      [235, 558],
      [280, 586],
      [232, 616],
    ],
    red,
    8.5,
    rand
  );

  // Yellow crescent / banana graphic
  ctx.save();
  ctx.fillStyle = yellow;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(210, 315);
  ctx.quadraticCurveTo(395, 360, 495, 205);
  ctx.quadraticCurveTo(445, 395, 210, 335);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Pink organic silhouette + horse/rider silhouette at bottom left
  ctx.save();
  ctx.fillStyle = 'rgba(244, 114, 182, 0.58)';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(390, 725, 195, 108, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Stylized figure silhouette
  ctx.fillStyle = '#FAF8F5';
  ctx.beginPath();
  ctx.roundRect(355, 535, 76, 130, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(392, 508, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.ellipse(392, 488, 42, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Expressive editorial zine lettering
  ctx.save();
  ctx.fillStyle = red;
  ctx.fillRect(72, 54, 178, 62);
  ctx.fillStyle = ink;
  ctx.font = '700 48px "Bricolage Grotesque", sans-serif';
  ctx.fillText('FREIGEIST', 760, 620);
  ctx.fillStyle = cyan;
  ctx.fillText('FREIGEIST', 756, 616);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.strokeText('FREIGEIST', 756, 616);

  ctx.fillStyle = ink;
  ctx.font = '700 54px "Bricolage Grotesque", sans-serif';
  ctx.fillText('VERWEIGERN', 165, 178);
  ctx.font = 'italic 500 56px Georgia, serif';
  ctx.fillText('Freiheit!', 820, 725);

  ctx.fillStyle = cyan;
  ctx.fillRect(745, 770, 145, 42);
  ctx.strokeRect(745, 770, 145, 42);
  ctx.fillStyle = ink;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText('OTTRAIKAL', 758, 799);
  ctx.restore();
}

function renderMonochromeSkullPreset(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
) {
  const rand = mulberry32(9911);
  drawPaperTexture(ctx, w, h, false);
  const ink = '#121214';

  // Halftone tonal clouds across background (like bottom.jpg)
  for (let gx = 60; gx < w - 60; gx += 12) {
    for (let gy = 55; gy < h - 55; gy += 12) {
      const n =
        Math.sin(gx * 0.008) * Math.cos(gy * 0.011) +
        Math.sin((gx + gy) * 0.005);
      const rad = Math.max(0.4, (n + 1.5) * 1.1);
      ctx.fillStyle = 'rgba(22,22,25,0.22)';
      ctx.beginPath();
      ctx.arc(gx, gy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Giant monochrome grin skull on upper left
  drawJitteryStroke(
    ctx,
    [
      [150, 260],
      [180, 110],
      [360, 75],
      [530, 130],
      [560, 290],
      [480, 395],
      [250, 395],
      [150, 260],
    ],
    ink,
    4.5,
    rand,
    true
  );
  // Teeth row
  ctx.save();
  ctx.fillStyle = '#FAF8F5';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.fillRect(240, 285, 250, 76);
  ctx.strokeRect(240, 285, 250, 76);
  for (let x = 270; x < 480; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 285);
    ctx.lineTo(x, 361);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(240, 323);
  ctx.lineTo(490, 323);
  ctx.stroke();
  ctx.restore();

  // Dense frantic ink scribble cluster (lower right)
  const clusterPts: Array<[number, number]> = [];
  let x = 960;
  let y = 630;
  let ang = 0.5;
  for (let i = 0; i < 240; i += 1) {
    ang += (rand() - 0.48) * 2.55;
    x += Math.cos(ang) * (24 + rand() * 54);
    y += Math.sin(ang) * (40 + rand() * 88);
    x = x * 0.72 + (960 + (rand() - 0.5) * 290) * 0.28;
    y = y * 0.72 + (620 + (rand() - 0.5) * 320) * 0.28;
    clusterPts.push([x, y]);
  }
  drawJitteryStroke(ctx, clusterPts, ink, 5.2, rand, false, 0.9);

  // Expressive wavy script bands across center
  for (let b = 0; b < 3; b += 1) {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 95; i += 1) {
      const u = i / 95;
      pts.push([
        110 + u * 1160 + Math.sin(u * 38) * 14,
        450 + b * 75 + Math.sin(u * 40 + b) * 36,
      ]);
    }
    drawJitteryStroke(
      ctx,
      pts,
      b === 1 ? '#E11D48' : ink,
      b === 1 ? 3 : 4.2,
      rand,
      false,
      0.85
    );
  }

  // Drafting geometric hairlines
  drawJitteryStroke(
    ctx,
    [
      [90, 840],
      [620, 160],
      [1290, 740],
    ],
    ink,
    1.5,
    rand,
    false,
    0.45
  );
}

export function ScribbleStudio({
  isOpen,
  isDark,
  onClose,
}: ScribbleStudioProps) {
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [preset, setPreset] = useState<StarterPresetId>('crown');
  const [tool, setTool] = useState<ToolType>('crayon');
  const [color, setColor] = useState<string>(PALETTE[0].hex);
  const [brushSize, setBrushSize] = useState<number>(BRUSH_SIZES[1].size);
  const [savedNotice, setSavedNotice] = useState(false);
  const [historyLen, setHistoryLen] = useState(0);

  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const historyIdxRef = useRef(-1);

  const pushHistorySnapshot = useCallback(() => {
    const drawCanvas = drawCanvasRef.current;
    if (!drawCanvas) return;
    const ctx = drawCanvas.getContext('2d');
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
    const trimmed = historyRef.current.slice(0, historyIdxRef.current + 1);
    trimmed.push(snap);
    if (trimmed.length > 30) trimmed.shift();
    historyRef.current = trimmed;
    historyIdxRef.current = trimmed.length - 1;
    setHistoryLen(trimmed.length);
  }, []);

  // Draw starter artwork on base canvas whenever preset or dark mode changes
  useEffect(() => {
    if (!isOpen) return;
    const base = baseCanvasRef.current;
    if (!base) return;
    const ctx = base.getContext('2d');
    if (!ctx) return;

    if (preset === 'crown') renderCrownFacesPreset(ctx, CANVAS_W, CANVAS_H);
    else if (preset === 'zine') renderZineCollagePreset(ctx, CANVAS_W, CANVAS_H);
    else if (preset === 'monochrome')
      renderMonochromeSkullPreset(ctx, CANVAS_W, CANVAS_H);
    else drawPaperTexture(ctx, CANVAS_W, CANVAS_H, isDark);
  }, [isOpen, preset, isDark]);

  // Initialize blank snapshot when studio opens
  useEffect(() => {
    if (!isOpen) return;
    const drawCanvas = drawCanvasRef.current;
    if (!drawCanvas) return;
    const ctx = drawCanvas.getContext('2d');
    if (!ctx) return;
    if (historyRef.current.length === 0) {
      pushHistorySnapshot();
    }
  }, [isOpen, pushHistorySnapshot]);

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleUndo = () => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const ctx = drawCanvasRef.current?.getContext('2d');
    const snap = historyRef.current[historyIdxRef.current];
    if (ctx && snap) ctx.putImageData(snap, 0, 0);
  };

  const handleRedo = () => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const ctx = drawCanvasRef.current?.getContext('2d');
    const snap = historyRef.current[historyIdxRef.current];
    if (ctx && snap) ctx.putImageData(snap, 0, 0);
  };

  const handleClearUserStrokes = () => {
    const ctx = drawCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    pushHistorySnapshot();
  };

  const handleSavePng = () => {
    const base = baseCanvasRef.current;
    const draw = drawCanvasRef.current;
    if (!base || !draw) return;
    const merged = document.createElement('canvas');
    merged.width = CANVAS_W;
    merged.height = CANVAS_H;
    const mCtx = merged.getContext('2d');
    if (!mCtx) return;
    mCtx.drawImage(base, 0, 0);
    mCtx.drawImage(draw, 0, 0);

    const url = merged.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `ottraikal-scribble-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const paintSegment = (
    from: { x: number; y: number },
    to: { x: number; y: number }
  ) => {
    const ctx = drawCanvasRef.current?.getContext('2d');
    if (!ctx) return;

    ctx.save();
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = brushSize * 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    } else if (tool === 'pen') {
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    } else if (tool === 'marker') {
      ctx.globalAlpha = 0.38;
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize * 2.1;
      ctx.lineCap = 'square';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    } else if (tool === 'crayon') {
      // Multi-bristle waxy crayon texture
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      const bristles = 6;
      for (let b = 0; b < bristles; b += 1) {
        ctx.globalAlpha = 0.28 + Math.random() * 0.45;
        ctx.lineWidth = Math.max(1.2, brushSize * 0.32);
        const ox = (Math.random() - 0.5) * brushSize * 1.15;
        const oy = (Math.random() - 0.5) * brushSize * 1.15;
        ctx.beginPath();
        ctx.moveTo(from.x + ox, from.y + oy);
        ctx.lineTo(to.x + ox, to.y + oy);
        ctx.stroke();
      }
    } else if (tool === 'spray') {
      ctx.fillStyle = color;
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const steps = Math.max(1, Math.ceil(dist / 6));
      for (let s = 0; s < steps; s += 1) {
        const t = s / steps;
        const cx = from.x + (to.x - from.x) * t;
        const cy = from.y + (to.y - from.y) * t;
        for (let p = 0; p < 14; p += 1) {
          const r = Math.random() * brushSize * 2.2;
          const a = Math.random() * Math.PI * 2;
          ctx.globalAlpha = 0.35 + Math.random() * 0.55;
          ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.2, 2.2);
        }
      }
    }
    ctx.restore();
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ottraikal Scribble Studio"
      className="fixed inset-0 z-50 bg-neutral-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[92vh] sm:h-[88vh] bg-neutral-50 dark:bg-[#0D0D10] border-t sm:border border-neutral-300 dark:border-neutral-800 flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Top Studio Toolbar */}
        <div className="px-4 sm:px-6 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-sm sm:text-base font-bold text-neutral-950 dark:text-neutral-50 whitespace-nowrap">
              ஒற்றைக்கல் · Scribble Studio
            </span>
            <span className="hidden md:inline text-xs font-mono text-neutral-500 dark:text-neutral-400">
              Draw directly over the archival plate
            </span>
          </div>

          {/* Starter Canvas Switcher */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {STARTER_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={`px-2.5 py-1 text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  preset === item.id
                    ? 'border-neutral-950 bg-neutral-950 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                    : 'border-neutral-300 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-950 dark:hover:border-neutral-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSavePng}
              className="px-3 py-1.5 text-xs font-medium bg-rose-600 text-white hover:bg-rose-700 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{savedNotice ? 'Saved PNG' : 'Save Artwork'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Scribble Studio"
              className="p-1.5 border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-neutral-950 dark:hover:border-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawing Stage (Two-Layer Canvas: Starter Face + User Scribbles) */}
        <div className="flex-1 min-h-0 bg-neutral-200/70 dark:bg-[#070709] p-2 sm:p-5 flex items-center justify-center overflow-hidden">
          <div
            className="relative w-full h-full max-w-full max-h-full aspect-[1400/920] shadow-lg border border-neutral-300 dark:border-neutral-800 overflow-hidden select-none"
            style={{ maxHeight: '100%', maxWidth: '100%' }}
          >
            <canvas
              ref={baseCanvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />
            <canvas
              ref={drawCanvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                isDrawingRef.current = true;
                const pt = getCanvasPoint(e);
                lastPointRef.current = pt;
                paintSegment(pt, { x: pt.x + 0.5, y: pt.y + 0.5 });
              }}
              onPointerMove={(e) => {
                if (!isDrawingRef.current || !lastPointRef.current) return;
                const pt = getCanvasPoint(e);
                paintSegment(lastPointRef.current, pt);
                lastPointRef.current = pt;
              }}
              onPointerUp={() => {
                if (!isDrawingRef.current) return;
                isDrawingRef.current = false;
                lastPointRef.current = null;
                pushHistorySnapshot();
              }}
              onPointerCancel={() => {
                isDrawingRef.current = false;
                lastPointRef.current = null;
              }}
              className="absolute inset-0 w-full h-full touch-none cursor-crosshair"
            />
          </div>
        </div>

        {/* Bottom Drawing Controls */}
        <div className="px-4 sm:px-6 py-3 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Tools */}
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'crayon', label: 'Crayon', Icon: Sparkles },
                { id: 'pen', label: 'Ink Pen', Icon: PenTool },
                { id: 'marker', label: 'Marker', Icon: Highlighter },
                { id: 'spray', label: 'Spray', Icon: SprayCan },
                { id: 'eraser', label: 'Eraser', Icon: Eraser },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                className={`px-2.5 py-1.5 border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  tool === id
                    ? 'border-neutral-950 bg-neutral-950 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                    : 'border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-950 dark:hover:border-neutral-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          {/* Color Swatches */}
          <div className="flex items-center gap-1.5">
            {PALETTE.map((swatch) => {
              const active = color === swatch.hex && tool !== 'eraser';
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => {
                    setColor(swatch.hex);
                    if (tool === 'eraser') setTool('crayon');
                  }}
                  title={swatch.name}
                  aria-label={`Color ${swatch.name}`}
                  className={`w-6 h-6 border transition-transform cursor-pointer ${
                    active
                      ? 'scale-110 ring-2 ring-rose-600 ring-offset-1 dark:ring-offset-[#0D0D10] border-white'
                      : 'border-neutral-400 dark:border-neutral-700 hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}
          </div>

          {/* Brush Sizes & History */}
          <div className="flex items-center gap-2 ml-auto">
            <div className="flex items-center gap-1">
              {BRUSH_SIZES.map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => setBrushSize(b.size)}
                  className={`px-2 py-1 font-mono text-[11px] border transition-colors cursor-pointer ${
                    brushSize === b.size
                      ? 'border-neutral-950 dark:border-white text-neutral-950 dark:text-white font-semibold'
                      : 'border-neutral-300 dark:border-neutral-800 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <span className="h-4 w-px bg-neutral-300 dark:bg-neutral-800" />

            <button
              type="button"
              onClick={handleUndo}
              disabled={historyLen <= 1}
              aria-label="Undo stroke"
              title="Undo"
              className="p-1.5 border border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 disabled:opacity-40 hover:border-neutral-950 dark:hover:border-white cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              aria-label="Redo stroke"
              title="Redo"
              className="p-1.5 border border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-950 dark:hover:border-white cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClearUserStrokes}
              aria-label="Reset my scribbles"
              title="Clear my scribbles (keeps starter face)"
              className="px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-rose-600 hover:text-rose-600 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Reset Ink</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPreset('blank');
                handleClearUserStrokes();
              }}
              aria-label="Blank canvas"
              title="Start blank paper"
              className="p-1.5 border border-neutral-300 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-rose-600 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
