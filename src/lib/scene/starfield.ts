import { createFullscreenProgramAsync } from '../gl/program';
import type { Scene } from './runner';
import { STARFIELD_FRAGMENT } from './shaders/starfield.frag';

/** The most pixels the starfield draws; past that it renders at a lower ratio (as the sky does). */
const MAX_PIXELS = 2_200_000;
/** How quickly the stars ease toward a new pan, per frame. */
const EASE = 0.06;

/**
 * Twinkling stars for a canvas: the page sky's star layers on its deep-space base (see
 * shaders/starfield.frag.ts). `pan` gives how far the stars should sit from centre, in CSS pixels;
 * they ease there, so a change glides. Rejects if WebGL or the shader is unavailable.
 */
export async function createStarfield(canvas: HTMLCanvasElement, pan: () => number): Promise<Scene> {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false });
  if (!gl) throw new Error('WebGL is not available');
  const program = await createFullscreenProgramAsync(gl, STARFIELD_FRAGMENT, ['res', 'scale', 'time', 'offset'] as const);
  const U = program.uniforms;
  let offset = pan();

  return {
    resize() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const k = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
      const bw = Math.max(1, Math.round(w * k));
      const bh = Math.max(1, Math.round(h * k));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      gl.viewport(0, 0, bw, bh);
      gl.uniform2f(U.res, w, bh / k);
      gl.uniform1f(U.scale, k);
    },

    draw(t) {
      offset += (pan() - offset) * EASE;
      gl.uniform1f(U.time, t);
      gl.uniform2f(U.offset, offset, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },

    dispose() {
      program.dispose();
    },
  };
}
