const vertex = `
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`;

const fragment = `
precision mediump float;
uniform vec2 u_size;
uniform float u_time;

void main() {
  vec2 uv = gl_FragCoord.xy / u_size;
  float bend = 0.13 + 0.62 * smoothstep(0.30, 1.07, uv.x);
  bend += 0.038 * sin(uv.x * 6.0 - u_time * 0.48);
  float offset = uv.y - bend;

  // Etched traces follow a shared curve. Three broad pulses travel along it.
  float lane = abs(fract(offset * 36.0) - 0.5);
  float line = 1.0 - smoothstep(0.018, 0.088, lane);
  float ribbon = smoothstep(-0.22, -0.04, offset) * (1.0 - smoothstep(0.06, 0.23, offset));
  float pulses = max(0.0, cos(uv.x * 18.85 - u_time * 2.1));
  pulses *= pulses * pulses;
  float ink = ribbon * line * (0.18 + 0.37 * uv.x + 0.21 * pulses);

  vec2 cell = abs(fract(gl_FragCoord.xy / 7.0) - 0.5);
  float dots = 1.0 - smoothstep(0.06, 0.20, length(cell));
  float under = (1.0 - smoothstep(-0.18, 0.0, offset)) * smoothstep(0.42, 0.95, uv.x);
  vec3 base = vec3(0.055, 0.078, 0.082);
  base += under * vec3(0.012, 0.033, 0.026);
  base += ink * vec3(0.16, 0.27, 0.21);
  base += dots * under * vec3(0.03, 0.07, 0.055);
  gl_FragColor = vec4(base, 1.0);
}
`;

function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return;

  const program = gl.createProgram();
  if (!program) return;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }

  gl.useProgram(program);
  const triangle = gl.createBuffer();
  if (!triangle) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'a_position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const size = gl.getUniformLocation(program, 'u_size');
  const time = gl.getUniformLocation(program, 'u_time');

  return (width, height, seconds) => {
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(size, width, height);
    gl.uniform1f(time, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

const canvas = document.querySelector('.hero-shader');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const duration = 4600;
const frameInterval = 1000 / 30;
let render;
let failed = false;
let visible = false;
let width = 0;
let height = 0;
let elapsed = 0;
let previous;
let frame = 0;
let dirty = true;

function schedule() {
  if (failed || !visible || document.hidden || !motion.matches || !width || !height) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    previous = undefined;
    return;
  }
  if (!frame && (dirty || elapsed < duration)) frame = requestAnimationFrame(draw);
}

function draw(now) {
  frame = 0;
  const step = previous === undefined ? 0 : now - previous;
  if (dirty || previous === undefined || step >= frameInterval) {
    render ??= createRenderer(canvas);
    if (!render) {
      failed = true;
      return;
    }
    elapsed = Math.min(duration, elapsed + step);
    previous = now;
    render(width, height, elapsed / 1000);
    if (!canvas.hasAttribute('data-rendered')) canvas.setAttribute('data-rendered', '');
    dirty = false;
  }
  schedule();
}

new ResizeObserver(([entry]) => {
  const { width: w, height: h } = entry.contentRect;
  const scale = Math.min(1, 1024 / w, 800 / h);
  width = Math.floor(w * scale);
  height = Math.floor(h * scale);
  dirty = true;
  schedule();
}).observe(canvas);

new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  schedule();
}).observe(canvas);

motion.addEventListener('change', schedule);
document.addEventListener('visibilitychange', schedule);
canvas.addEventListener('webglcontextlost', () => {
  failed = true;
  canvas.removeAttribute('data-rendered');
  schedule();
});
