import { makeCabinet } from "./geometry";
import { camera, fragment, vertex } from "./studio";

export function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, powerPreference: "low-power" });
  if (!gl) return null;

  const program = gl.createProgram();
  const vertices = gl.createBuffer();
  const triangles = gl.createBuffer();
  const dispose = () => {
    gl.useProgram(null);
    gl.deleteBuffer(vertices);
    gl.deleteBuffer(triangles);
    gl.deleteProgram(program);
  };
  if (!program || !vertices || !triangles) {
    dispose();
    return null;
  }

  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      dispose();
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("TV renderer unavailable", gl.getProgramInfoLog(program));
    dispose();
    return null;
  }

  const { vertices: data, indices } = makeCabinet();
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 2 ? 1 : 3, gl.FLOAT, false, 28, i * 12);
  }
  const angles = gl.getUniformLocation(program, "angles");
  const indicators = gl.getUniformLocation(program, "lamps");
  const press = gl.getUniformLocation(program, "press");
  const keys = gl.getUniformLocation(program, "travel");

  return {
    render(width: number, yaw: number, pitch: number, lamps: number, depth: number, travel: Float32Array) {
      const pixels = Math.min(1920, Math.round(width * camera.width / 900 * Math.max(1.5, devicePixelRatio)));
      if (pixels !== canvas.width) {
        canvas.width = pixels;
        canvas.height = Math.round(pixels * camera.height / camera.width);
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      gl.uniform2f(angles, yaw, pitch);
      gl.uniform1i(indicators, lamps);
      gl.uniform1f(press, depth);
      gl.uniform3fv(keys, travel);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose,
  };
}
