import { useEffect, useRef } from 'react';

interface PenScribbleWebGLProps {
  isDark: boolean;
}

interface StrokeSpec {
  points: Array<[number, number]>;
  widths: number[];
  tint: 'ink' | 'muted' | 'accent';
  alpha: number;
  phase: number;
  amp: number;
  curveMeta?: {
    baseY: number;
    freq: number;
    waveIdx: number;
  };
}

interface SpriteRegion {
  rx: number;
  ry: number;
  rw: number;
  rh: number;
  curveIdx: number;
  speed: number;
  offset: number;
  scale: number;
}

const ROAMING_SPRITE_REGIONS: SpriteRegion[] = [
  // Red stippled horned cigarette head
  { rx: 0.04, ry: 0.34, rw: 0.42, rh: 0.31, curveIdx: 0, speed: 0.048, offset: 0.08, scale: 68 },
  // Black spiky yellow/pink mask head
  { rx: 0.48, ry: 0.26, rw: 0.47, rh: 0.30, curveIdx: 1, speed: -0.042, offset: 0.36, scale: 72 },
  // Terracotta weeping horned devil head
  { rx: 0.04, ry: 0.66, rw: 0.42, rh: 0.32, curveIdx: 2, speed: 0.052, offset: 0.64, scale: 70 },
  // Etched B&W Mayan devil mask with tongue
  { rx: 0.48, ry: 0.56, rw: 0.48, rh: 0.32, curveIdx: 3, speed: -0.046, offset: 0.88, scale: 72 },
  // Tracksuit horned devil sitting
  { rx: 0.03, ry: 0.02, rw: 0.41, rh: 0.31, curveIdx: 1, speed: 0.036, offset: 0.72, scale: 74 },
  // Spiral rainbow-outlined palm hand
  { rx: 0.43, ry: 0.03, rw: 0.52, rh: 0.23, curveIdx: 2, speed: -0.038, offset: 0.22, scale: 66 },
];

function createPrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function evalScribbleWavePoint(u: number, waveIdx: number): [number, number] {
  const baseY = 0.22 + waveIdx * 0.19;
  const freq = 9 + waveIdx * 3.5;
  const x =
    0.04 +
    u * 0.92 +
    Math.sin(u * Math.PI * freq) * 0.018 +
    Math.cos(u * Math.PI * (freq * 0.45)) * 0.012;
  const y =
    baseY +
    Math.sin(u * Math.PI * freq + waveIdx) * (0.055 + 0.035 * Math.sin(u * 5.0)) +
    Math.cos(u * Math.PI * 2.5 + waveIdx * 1.4) * 0.04;
  return [x, Math.max(0.06, Math.min(0.94, y))];
}

/**
 * Generates artistic pen-scribble paths inspired by monochrome halftone
 * risograph collage overlaid with energetic ballpoint scribbles and drafting hairlines.
 */
function buildArtisticStrokes(seed = 1973): {
  ribbons: StrokeSpec[];
  hairlines: Array<[number, number, number, number]>;
} {
  const rand = createPrng(seed);
  const ribbons: StrokeSpec[] = [];

  // 1. Dense frantic pen-scribble clusters
  for (let cluster = 0; cluster < 3; cluster += 1) {
    const cx = cluster === 0 ? 0.68 : cluster === 1 ? 0.31 : 0.54;
    const cy = cluster === 0 ? 0.62 : cluster === 1 ? 0.45 : 0.28;
    const spreadX = cluster === 0 ? 0.20 : 0.14;
    const spreadY = cluster === 0 ? 0.28 : 0.18;
    const steps = cluster === 0 ? 160 : 95;

    const pts: Array<[number, number]> = [];
    const widths: number[] = [];
    let angle = rand() * Math.PI * 2;
    let x = cx;
    let y = cy;

    for (let i = 0; i < steps; i += 1) {
      const t = i / steps;
      angle += (rand() - 0.48) * 2.55;
      x += Math.cos(angle) * (0.025 + rand() * 0.055);
      y += Math.sin(angle) * (0.065 + rand() * 0.11);

      x = x * 0.72 + (cx + (rand() - 0.5) * spreadX * 1.4) * 0.28;
      y = y * 0.72 + (cy + (rand() - 0.5) * spreadY * 1.4) * 0.28;

      pts.push([Math.max(0.03, Math.min(0.97, x)), Math.max(0.06, Math.min(0.94, y))]);
      const pressure = 0.0022 + 0.0044 * Math.sin(t * Math.PI * 6 + rand() * 0.8) ** 2;
      widths.push(pressure);
    }

    ribbons.push({
      points: pts,
      widths,
      tint: cluster === 2 ? 'muted' : 'ink',
      alpha: cluster === 0 ? 0.88 : 0.64,
      phase: cluster * 1.7,
      amp: 0.0042,
    });
  }

  // 2. Expressive sweeping calligraphic script loops across full width (tracks for roaming heads)
  for (let w = 0; w < 4; w += 1) {
    const pts: Array<[number, number]> = [];
    const widths: number[] = [];
    const segs = 120;
    const freq = 9 + w * 3.5;

    for (let i = 0; i <= segs; i += 1) {
      const u = i / segs;
      const [x, y] = evalScribbleWavePoint(u, w);
      pts.push([x, y]);
      const speedMod = 0.5 + 0.5 * Math.abs(Math.cos(u * Math.PI * freq));
      widths.push(0.0018 + speedMod * 0.0038);
    }

    ribbons.push({
      points: pts,
      widths,
      tint: w === 1 ? 'accent' : 'ink',
      alpha: w === 1 ? 0.68 : 0.78,
      phase: w * 2.1,
      amp: 0.0055,
      curveMeta: { baseY: 0.22 + w * 0.19, freq, waveIdx: w },
    });
  }

  // 3. Tight horizontal ink scratch band
  {
    const pts: Array<[number, number]> = [];
    const widths: number[] = [];
    for (let i = 0; i < 110; i += 1) {
      const u = i / 110;
      const x = 0.46 + u * 0.34 + (rand() - 0.5) * 0.04;
      const y = 0.25 + (rand() - 0.5) * 0.11 + Math.sin(u * 18) * 0.02;
      pts.push([x, y]);
      widths.push(0.002 + rand() * 0.0034);
    }
    ribbons.push({
      points: pts,
      widths,
      tint: 'ink',
      alpha: 0.82,
      phase: 3.4,
      amp: 0.0032,
    });
  }

  // 4. Fine angular architectural hairlines
  const hairlines: Array<[number, number, number, number]> = [
    [0.06, 0.88, 0.48, 0.14],
    [0.14, 0.92, 0.74, 0.18],
    [0.24, 0.12, 0.88, 0.86],
    [0.04, 0.62, 0.94, 0.78],
    [0.52, 0.94, 0.92, 0.32],
    [0.10, 0.24, 0.62, 0.92],
  ];

  return { ribbons, hairlines };
}

function buildRibbonTriangleStrip(
  points: Array<[number, number]>,
  widths: number[],
  aspect: number
): Float32Array {
  const out = new Float32Array(points.length * 2 * 3);
  let ptr = 0;

  for (let i = 0; i < points.length; i += 1) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = (next[0] - prev[0]) * aspect;
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1e-5;
    const nx = (-dy / len) / aspect;
    const ny = dx / len;
    const halfW = widths[i] ?? 0.0025;
    const u = i / Math.max(1, points.length - 1);

    const [px, py] = points[i];
    out[ptr++] = (px + nx * halfW) * 2 - 1;
    out[ptr++] = 1 - (py + ny * halfW) * 2;
    out[ptr++] = u;

    out[ptr++] = (px - nx * halfW) * 2 - 1;
    out[ptr++] = 1 - (py - ny * halfW) * 2;
    out[ptr++] = u;
  }
  return out;
}

/**
 * Extracts each character sprite from the uploaded reference sheet and knocks out
 * ONLY exterior paper white using border-connected flood fill so internal whites
 * (teeth, cigarette, eyes, etched lines) stay crisp and opaque.
 */
function extractCutoutSprite(
  img: HTMLImageElement,
  region: SpriteRegion
): HTMLCanvasElement | null {
  const sx = Math.floor(region.rx * img.naturalWidth);
  const sy = Math.floor(region.ry * img.naturalHeight);
  const sw = Math.max(16, Math.floor(region.rw * img.naturalWidth));
  const sh = Math.max(16, Math.floor(region.rh * img.naturalHeight));

  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  const frame = ctx.getImageData(0, 0, sw, sh);
  const data = frame.data;
  const visited = new Uint8Array(sw * sh);
  const queue = new Int32Array(sw * sh);
  let qHead = 0;
  let qTail = 0;

  const isOuterPaper = (idx: number) => {
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return r > 224 && g > 224 && b > 224 && maxC - minC < 32;
  };

  const enqueue = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= sw || y >= sh) return;
    const idx = y * sw + x;
    if (visited[idx] || !isOuterPaper(idx)) return;
    visited[idx] = 1;
    queue[qTail++] = idx;
  };

  for (let x = 0; x < sw; x += 1) {
    enqueue(x, 0);
    enqueue(x, sh - 1);
  }
  for (let y = 0; y < sh; y += 1) {
    enqueue(0, y);
    enqueue(sw - 1, y);
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    data[idx * 4 + 3] = 0;
    const x = idx % sw;
    const y = (idx - x) / sw;
    enqueue(x + 1, y);
    enqueue(x - 1, y);
    enqueue(x, y + 1);
    enqueue(x, y - 1);
  }

  ctx.putImageData(frame, 0, 0);

  // Tight-trim transparent margins around extracted artwork
  let minX = sw;
  let minY = sh;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      if (data[(y * sw + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return c;

  const pad = 2;
  const tw = Math.min(sw, maxX - minX + 1 + pad * 2);
  const th = Math.min(sh, maxY - minY + 1 + pad * 2);
  const trimmed = document.createElement('canvas');
  trimmed.width = tw;
  trimmed.height = th;
  const tCtx = trimmed.getContext('2d');
  tCtx?.drawImage(
    c,
    Math.max(0, minX - pad),
    Math.max(0, minY - pad),
    tw,
    th,
    0,
    0,
    tw,
    th
  );
  return trimmed;
}

const BG_VERTEX_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const BG_FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform vec2 u_pointer;
uniform float u_dark;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 px = v_uv * u_res;
  float angle = 0.52;
  mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
  vec2 grid = (rot * px) / 5.5;
  vec2 cell = fract(grid) - 0.5;

  float f1 = noise(v_uv * vec2(4.2, 2.4) + vec2(u_time * 0.02, 0.0));
  float f2 = noise(v_uv * vec2(11.0, 7.0) - vec2(0.0, u_time * 0.015));
  float ptrDist = distance(v_uv, u_pointer);
  float ptrField = smoothstep(0.28, 0.0, ptrDist) * 0.25;

  float tone = clamp(f1 * 0.65 + f2 * 0.35 + ptrField, 0.0, 1.0);
  float dotRadius = 0.08 + tone * 0.32;
  float dotMask = 1.0 - smoothstep(dotRadius - 0.06, dotRadius + 0.06, length(cell));
  float grain = (hash(px + fract(u_time * 0.01)) - 0.5) * 0.035;

  vec3 lightBg = vec3(0.98, 0.98, 0.978);
  vec3 lightInk = vec3(0.10, 0.10, 0.12);
  vec3 darkBg = vec3(0.031, 0.031, 0.039);
  vec3 darkInk = vec3(0.84, 0.84, 0.87);

  vec3 bg = mix(lightBg, darkBg, u_dark);
  vec3 ink = mix(lightInk, darkInk, u_dark);

  float edgeX = smoothstep(0.0, 0.08, v_uv.x) * smoothstep(1.0, 0.92, v_uv.x);
  float edgeY = smoothstep(0.0, 0.14, v_uv.y) * smoothstep(1.0, 0.86, v_uv.y);
  float dotStrength = mix(0.20, 0.17, u_dark) * edgeX * edgeY;

  vec3 col = mix(bg, ink, dotMask * dotStrength) + grain;
  gl_FragColor = vec4(col, 1.0);
}
`;

const INK_VERTEX_SRC = `
attribute vec3 a_pt;
uniform float u_time;
uniform float u_phase;
uniform float u_amp;
uniform vec2 u_pointer;
varying float v_u;
void main() {
  v_u = a_pt.z;
  vec2 pos = a_pt.xy;
  float wave = sin(u_time * 0.65 + a_pt.z * 14.0 + u_phase);
  float wave2 = cos(u_time * 0.45 - a_pt.z * 9.0 + u_phase);
  pos.x += wave * u_amp;
  pos.y += wave2 * u_amp * 1.4;

  vec2 uv = vec2(pos.x * 0.5 + 0.5, 0.5 - pos.y * 0.5);
  vec2 delta = uv - u_pointer;
  float dist = length(delta);
  if (dist < 0.24 && dist > 0.001) {
    float push = (1.0 - dist / 0.24) * 0.035;
    pos += normalize(vec2(delta.x, -delta.y)) * push;
  }

  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const INK_FRAG_SRC = `
precision mediump float;
uniform vec4 u_color;
varying float v_u;
void main() {
  float endFade = smoothstep(0.0, 0.04, v_u) * smoothstep(1.0, 0.96, v_u);
  gl_FragColor = vec4(u_color.rgb, u_color.a * endFade);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(
  gl: WebGLRenderingContext,
  vsSrc: string,
  fsSrc: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export function PenScribbleWebGL({ isDark }: PenScribbleWebGLProps) {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spriteCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDarkRef = useRef(isDark);
  const renderOnceRef = useRef<(() => void) | null>(null);
  isDarkRef.current = isDark;

  useEffect(() => {
    renderOnceRef.current?.();
  }, [isDark]);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const spriteCanvas = spriteCanvasRef.current;
    if (!glCanvas || !spriteCanvas) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const gl =
      glCanvas.getContext('webgl', { alpha: false, antialias: true }) ||
      (glCanvas.getContext('experimental-webgl', {
        alpha: false,
        antialias: true,
      }) as WebGLRenderingContext | null);

    if (!gl) return;

    const bgProg = createProgram(gl, BG_VERTEX_SRC, BG_FRAG_SRC);
    const inkProg = createProgram(gl, INK_VERTEX_SRC, INK_FRAG_SRC);
    if (!bgProg || !inkProg) return;

    const { ribbons, hairlines } = buildArtisticStrokes(2026);

    // Load multiple roaming folk-art heads/characters from attached reference image
    const extractedSprites: Array<{
      canvas: HTMLCanvasElement;
      spec: SpriteRegion;
    }> = [];
    const sheetImg = new Image();
    sheetImg.decoding = 'async';
    sheetImg.src = './assets/aistudio/button_roam_f01b1530.jpg';
    sheetImg.onload = () => {
      for (const reg of ROAMING_SPRITE_REGIONS) {
        const cut = extractCutoutSprite(sheetImg, reg);
        if (cut) extractedSprites.push({ canvas: cut, spec: reg });
      }
      renderOnceRef.current?.();
    };

    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const hairlineArr: number[] = [];
    for (const [x1, y1, x2, y2] of hairlines) {
      hairlineArr.push(x1 * 2 - 1, 1 - y1 * 2, 0.5, x2 * 2 - 1, 1 - y2 * 2, 0.5);
    }
    const hairlineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, hairlineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(hairlineArr), gl.STATIC_DRAW);

    let ribbonBuffers: Array<{
      buf: WebGLBuffer;
      count: number;
      spec: StrokeSpec;
    }> = [];

    const rebuildRibbons = (aspect: number) => {
      for (const item of ribbonBuffers) gl.deleteBuffer(item.buf);
      ribbonBuffers = ribbons
        .map((spec) => {
          const buf = gl.createBuffer();
          if (!buf) return null;
          const verts = buildRibbonTriangleStrip(spec.points, spec.widths, aspect);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
          return { buf, count: verts.length / 3, spec };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    };

    const pointer = { x: 0.65, y: 0.55, tx: 0.65, ty: 0.55 };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = glCanvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.tx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      pointer.ty = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    };
    glCanvas.addEventListener('pointermove', handlePointerMove, { passive: true });

    let lastW = 0;
    let lastH = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(300, Math.floor(glCanvas.clientWidth * dpr));
      const h = Math.max(180, Math.floor(glCanvas.clientHeight * dpr));
      if (w !== lastW || h !== lastH) {
        glCanvas.width = w;
        glCanvas.height = h;
        spriteCanvas.width = w;
        spriteCanvas.height = h;
        lastW = w;
        lastH = h;
        gl.viewport(0, 0, w, h);
        rebuildRibbons(w / Math.max(1, h));
      }
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(glCanvas);

    let rafId = 0;
    let isVisible = true;
    const startMs = performance.now();

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = Boolean(entries[0]?.isIntersecting);
      },
      { threshold: 0.02 }
    );
    io.observe(glCanvas);

    const spriteCtx = spriteCanvas.getContext('2d');

    const renderScene = (nowMs: number) => {
      const elapsed = prefersReducedMotion ? 0 : (nowMs - startMs) * 0.001;
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;

      const dark = isDarkRef.current;

      gl.disable(gl.BLEND);
      gl.useProgram(bgProg);
      const aPosLoc = gl.getAttribLocation(bgProg, 'a_pos');
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(aPosLoc);
      gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

      gl.uniform1f(gl.getUniformLocation(bgProg, 'u_time'), elapsed);
      gl.uniform2f(gl.getUniformLocation(bgProg, 'u_res'), glCanvas.width, glCanvas.height);
      gl.uniform2f(gl.getUniformLocation(bgProg, 'u_pointer'), pointer.x, pointer.y);
      gl.uniform1f(gl.getUniformLocation(bgProg, 'u_dark'), dark ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(inkProg);
      const aPtLoc = gl.getAttribLocation(inkProg, 'a_pt');
      const uTimeLoc = gl.getUniformLocation(inkProg, 'u_time');
      const uPhaseLoc = gl.getUniformLocation(inkProg, 'u_phase');
      const uAmpLoc = gl.getUniformLocation(inkProg, 'u_amp');
      const uPtrLoc = gl.getUniformLocation(inkProg, 'u_pointer');
      const uColorLoc = gl.getUniformLocation(inkProg, 'u_color');

      gl.uniform1f(uTimeLoc, elapsed);
      gl.uniform2f(uPtrLoc, pointer.x, 1 - pointer.y);

      if (hairlineBuf) {
        gl.bindBuffer(gl.ARRAY_BUFFER, hairlineBuf);
        gl.enableVertexAttribArray(aPtLoc);
        gl.vertexAttribPointer(aPtLoc, 3, gl.FLOAT, false, 0, 0);
        gl.uniform1f(uPhaseLoc, 0.0);
        gl.uniform1f(uAmpLoc, 0.0);
        if (dark) gl.uniform4f(uColorLoc, 0.85, 0.85, 0.88, 0.20);
        else gl.uniform4f(uColorLoc, 0.12, 0.12, 0.14, 0.22);
        gl.drawArrays(gl.LINES, 0, hairlines.length * 2);
      }

      for (const item of ribbonBuffers) {
        gl.bindBuffer(gl.ARRAY_BUFFER, item.buf);
        gl.enableVertexAttribArray(aPtLoc);
        gl.vertexAttribPointer(aPtLoc, 3, gl.FLOAT, false, 0, 0);
        gl.uniform1f(uPhaseLoc, item.spec.phase);
        gl.uniform1f(uAmpLoc, prefersReducedMotion ? 0 : item.spec.amp);

        if (item.spec.tint === 'accent') {
          gl.uniform4f(uColorLoc, 0.88, 0.11, 0.28, item.spec.alpha * (dark ? 0.85 : 0.78));
        } else if (item.spec.tint === 'muted') {
          if (dark) gl.uniform4f(uColorLoc, 0.65, 0.65, 0.70, item.spec.alpha * 0.72);
          else gl.uniform4f(uColorLoc, 0.22, 0.22, 0.24, item.spec.alpha * 0.72);
        } else {
          if (dark) gl.uniform4f(uColorLoc, 0.94, 0.94, 0.96, item.spec.alpha * 0.86);
          else gl.uniform4f(uColorLoc, 0.06, 0.06, 0.07, item.spec.alpha * 0.92);
        }

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, item.count);
      }

      // Draw multiple roaming heads gliding along the curved scribble tracks
      if (spriteCtx && extractedSprites.length > 0) {
        const w = spriteCanvas.width;
        const h = spriteCanvas.height;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        spriteCtx.clearRect(0, 0, w, h);

        for (const item of extractedSprites) {
          const { canvas: spr, spec } = item;
          const rawU = (spec.offset + elapsed * spec.speed) % 1;
          const u = rawU < 0 ? rawU + 1 : rawU;
          // Ping-pong smoothly across [0.06 .. 0.94] so heads turn gracefully at edges
          const pingPong = u <= 0.5 ? u * 2 : (1 - u) * 2;
          const uPos = 0.06 + pingPong * 0.88;
          const dir = u <= 0.5 ? 1 : -1;

          const [nx, ny] = evalScribbleWavePoint(uPos, spec.curveIdx);
          const [nx2, ny2] = evalScribbleWavePoint(
            Math.min(0.99, uPos + 0.012),
            spec.curveIdx
          );

          // Apply matching wave wobble as WebGL ink vertex shader
          const phase = spec.curveIdx * 2.1;
          const wobbleX = prefersReducedMotion
            ? 0
            : Math.sin(elapsed * 0.65 + uPos * 14.0 + phase) * 0.0028;
          const wobbleY = prefersReducedMotion
            ? 0
            : Math.cos(elapsed * 0.45 - uPos * 9.0 + phase) * 0.004;

          const px = (nx + wobbleX) * w;
          const py = (ny + wobbleY) * h;

          const slope = Math.atan2((ny2 - ny) * h, (nx2 - nx) * w);
          const tilt = slope * 0.42 + Math.sin(elapsed * 2.2 + spec.offset * 10) * 0.07;

          const targetH = spec.scale * dpr;
          const aspect = spr.width / Math.max(1, spr.height);
          const drawH = targetH;
          const drawW = targetH * aspect;

          spriteCtx.save();
          spriteCtx.translate(px, py);
          spriteCtx.rotate(tilt);
          if (spec.speed * dir < 0) spriteCtx.scale(-1, 1);
          spriteCtx.shadowColor = dark ? 'rgba(0,0,0,0.65)' : 'rgba(0,0,0,0.22)';
          spriteCtx.shadowBlur = 10 * dpr;
          spriteCtx.drawImage(spr, -drawW / 2, -drawH / 2, drawW, drawH);
          spriteCtx.restore();
        }
      }
    };

    renderOnceRef.current = () => renderScene(performance.now());

    const drawLoop = (nowMs: number) => {
      if (isVisible) {
        renderScene(nowMs);
      }
      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawLoop);
      }
    };

    rafId = window.requestAnimationFrame(drawLoop);

    return () => {
      renderOnceRef.current = null;
      window.cancelAnimationFrame(rafId);
      glCanvas.removeEventListener('pointermove', handlePointerMove);
      ro.disconnect();
      io.disconnect();
      for (const item of ribbonBuffers) gl.deleteBuffer(item.buf);
      if (quadBuf) gl.deleteBuffer(quadBuf);
      if (hairlineBuf) gl.deleteBuffer(hairlineBuf);
      gl.deleteProgram(bgProg);
      gl.deleteProgram(inkProg);
    };
  }, []);

  return (
    <div className="relative w-full h-64 sm:h-80 overflow-hidden border-t border-neutral-200 dark:border-neutral-800/80">
      <canvas
        ref={glCanvasRef}
        aria-label="Monochrome halftone and artistic pen-scribble WebGL composition"
        className="block w-full h-full cursor-crosshair"
      />
      <canvas
        ref={spriteCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      />
    </div>
  );
}
