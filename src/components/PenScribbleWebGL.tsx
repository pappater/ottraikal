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
}

function createPrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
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

  // 1. Dense frantic pen-scribble clusters (echoing chaotic lower-right ink cross-hatch)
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
      const stepX = Math.cos(angle) * (0.025 + rand() * 0.055);
      const stepY = Math.sin(angle) * (0.065 + rand() * 0.11);
      x += stepX;
      y += stepY;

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

  // 2. Expressive sweeping calligraphic script loops across full width
  for (let w = 0; w < 4; w += 1) {
    const pts: Array<[number, number]> = [];
    const widths: number[] = [];
    const baseY = 0.22 + w * 0.19;
    const segs = 120;
    const freq = 9 + w * 3.5;

    for (let i = 0; i <= segs; i += 1) {
      const u = i / segs;
      const x =
        0.04 +
        u * 0.92 +
        Math.sin(u * Math.PI * freq) * 0.018 +
        Math.cos(u * Math.PI * (freq * 0.45)) * 0.012;
      const y =
        baseY +
        Math.sin(u * Math.PI * freq + w) * (0.055 + 0.035 * Math.sin(u * 5.0)) +
        Math.cos(u * Math.PI * 2.5 + w * 1.4) * 0.04;

      pts.push([x, Math.max(0.05, Math.min(0.95, y))]);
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDarkRef = useRef(isDark);
  const renderOnceRef = useRef<(() => void) | null>(null);
  isDarkRef.current = isDark;

  useEffect(() => {
    renderOnceRef.current?.();
  }, [isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const gl =
      canvas.getContext('webgl', { alpha: false, antialias: true }) ||
      (canvas.getContext('experimental-webgl', {
        alpha: false,
        antialias: true,
      }) as WebGLRenderingContext | null);

    if (!gl) return;

    const bgProg = createProgram(gl, BG_VERTEX_SRC, BG_FRAG_SRC);
    const inkProg = createProgram(gl, INK_VERTEX_SRC, INK_FRAG_SRC);
    if (!bgProg || !inkProg) return;

    const { ribbons, hairlines } = buildArtisticStrokes(2026);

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
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.tx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      pointer.ty = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    };
    canvas.addEventListener('pointermove', handlePointerMove, { passive: true });

    let lastW = 0;
    let lastH = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(300, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(180, Math.floor(canvas.clientHeight * dpr));
      if (w !== lastW || h !== lastH) {
        canvas.width = w;
        canvas.height = h;
        lastW = w;
        lastH = h;
        gl.viewport(0, 0, w, h);
        rebuildRibbons(w / Math.max(1, h));
      }
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let rafId = 0;
    let isVisible = true;
    const startMs = performance.now();

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = Boolean(entries[0]?.isIntersecting);
      },
      { threshold: 0.02 }
    );
    io.observe(canvas);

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
      gl.uniform2f(gl.getUniformLocation(bgProg, 'u_res'), canvas.width, canvas.height);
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
      canvas.removeEventListener('pointermove', handlePointerMove);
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
    <div className="relative w-full h-56 sm:h-72 overflow-hidden border-t border-neutral-200 dark:border-neutral-800/80">
      <canvas
        ref={canvasRef}
        aria-label="Monochrome halftone and artistic pen-scribble WebGL composition"
        className="block w-full h-full cursor-crosshair"
      />
    </div>
  );
}
