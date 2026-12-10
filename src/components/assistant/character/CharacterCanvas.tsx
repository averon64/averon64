'use client';

import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { dock } from '@/lib/assistant/signals';
import { CharacterRig } from './rig';

/** The character model (see tools/character/build-character.mjs to rebuild or replace it). */
export const MODEL_URL = '/models/averon-ai.glb';

export type Framing = 'bubble' | 'stage';

export interface CharacterCanvasProps {
  /** `bubble`: head and shoulders, for the launcher. `stage`: waist up, in the open panel. */
  framing: Framing;
  /** Reduced motion: the face reacts, the body holds still. */
  still: boolean;
  quality: 'high' | 'low';
  /** The element the pointer is measured from (the character's box on the page). */
  anchorRef: RefObject<HTMLElement | null>;
  /** The first frame is on screen. */
  onReady(): void;
  /** Holds a clip at a time, every procedural layer off (for checking poses). */
  pose?: { clip: string; time: number };
}

/** Camera per framing: where it sits, what it looks at, field of view. */
const SHOTS: Record<Framing, { position: THREE.Vector3; target: THREE.Vector3; fov: number }> = {
  bubble: { position: new THREE.Vector3(0, 0.9, 1.75), target: new THREE.Vector3(0, 0.83, 0), fov: 24 },
  stage: { position: new THREE.Vector3(0, 0.62, 2.9), target: new THREE.Vector3(0, 0.46, 0), fov: 26 },
};

/** Glowing panels around the character, for the shell and visor to reflect. Colour times intensity. */
const STUDIO: readonly { color: string; intensity: number; position: [number, number, number]; scale: [number, number] }[] = [
  { color: '#ffffff', intensity: 2.2, position: [0, 4, 3], scale: [5, 2] },
  { color: '#33d3fb', intensity: 3.4, position: [-5, 1.5, 2], scale: [3, 5] },
  { color: '#e040f8', intensity: 2.8, position: [5, 0.5, 1], scale: [3, 5] },
  { color: '#8f99f9', intensity: 1.6, position: [0, 1, -5], scale: [6, 4] },
  { color: '#0a5be8', intensity: 1.2, position: [0, -4, 2], scale: [8, 2] },
];

function bakeStudio(gl: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const studio = new THREE.Scene();
  const plane = new THREE.PlaneGeometry(1, 1);
  const materials = STUDIO.map(({ color, intensity, position, scale }) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(plane, material);
    mesh.position.set(...position);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(0, 0.5, 0);
    studio.add(mesh);
    return material;
  });
  const pmrem = new THREE.PMREMGenerator(gl);
  const map = pmrem.fromScene(studio, 0.03, 0.1, 100, { size: 128 });
  pmrem.dispose();
  plane.dispose();
  for (const m of materials) m.dispose();
  return map;
}

function Lighting() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { gl, scene, invalidate } = get();
    const map = bakeStudio(gl);
    scene.environment = map.texture;
    scene.environmentIntensity = 0.9;
    invalidate();
    return () => {
      scene.environment = null;
      map.dispose();
    };
  }, [get]);
  return (
    <>
      <hemisphereLight args={['#bcd4ff', '#2a1050', 0.6]} />
      <directionalLight position={[1.2, 2.4, 3]} intensity={1.6} color="#ffffff" />
      <pointLight position={[-1.6, 1.2, -0.6]} intensity={6} distance={6} decay={2} color="#33d3fb" />
      <pointLight position={[1.6, 0.6, -0.4]} intensity={5} distance={6} decay={2} color="#e040f8" />
    </>
  );
}

/** Eases the camera between the launcher's close-up and the panel's waist-up shot. */
function CameraRig({ framing, still }: { framing: Framing; still: boolean }) {
  const look = useRef(SHOTS[framing].target.clone());
  useFrame(({ camera }, dt) => {
    const shot = SHOTS[framing];
    const k = still ? 1 : 1 - Math.exp(-5 * Math.min(dt, 0.1));
    camera.position.lerp(shot.position, k);
    look.current.lerp(shot.target, k);
    camera.lookAt(look.current);
    const cam = camera as THREE.PerspectiveCamera;
    if (Math.abs(cam.fov - shot.fov) > 0.01) {
      cam.fov += (shot.fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/** Renders at most `fps` frames a second (the canvas's frameloop is "demand"). */
function FrameCap({ fps }: { fps: number }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last >= 1000 / fps - 2) {
        last = now;
        invalidate();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fps, invalidate]);
  return null;
}

const AURA_COLOR: Record<string, THREE.Color> = {
  idle: new THREE.Color('#2a6dff'),
  listening: new THREE.Color('#19b8ff'),
  thinking: new THREE.Color('#7a3cff'),
  speaking: new THREE.Color('#2f8dff'),
  error: new THREE.Color('#d63a9a'),
};

/** A soft light behind the character and a pool of light under it, tinted by its mood. */
function Aura() {
  const ref = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>(null);
  const [material] = useState(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: AURA_COLOR.idle.clone() }, uTime: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv - vec2(0.5, 0.56);
            float body = exp(-dot(p * vec2(2.3, 1.7), p * vec2(2.3, 1.7)) * 15.0);
            vec2 q = (vUv - vec2(0.5, 0.17)) * vec2(1.0, 4.5);
            float pool = exp(-dot(q, q) * 34.0);
            float breathe = 0.85 + 0.15 * sin(uTime * 1.3);
            vec3 col = uColor * (body * 0.34 * breathe + pool * 0.38);
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
            // light added to a transparent canvas: alpha is the brightest channel, so the canvas stays
            // valid premultiplied alpha and the page shows through wherever the glow fades out
            gl_FragColor.a = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneFactor,
        toneMapped: false,
      }),
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const u = mesh.material.uniforms;
    u.uTime.value += dt;
    (u.uColor.value as THREE.Color).lerp(AURA_COLOR[dock.get().mood], 1 - Math.exp(-3 * Math.min(dt, 0.1)));
  });
  return (
    <mesh ref={ref} material={material} position={[0, 0.42, -0.45]} renderOrder={-1}>
      <planeGeometry args={[2.2, 2.2]} />
    </mesh>
  );
}

function Character({ framing, still, anchorRef, onReady, pose }: Pick<CharacterCanvasProps, 'framing' | 'still' | 'anchorRef' | 'onReady' | 'pose'>) {
  const gltf = useLoader(GLTFLoader, MODEL_URL);
  const [rig] = useState(() => new CharacterRig(gltf));
  /** The pointer relative to the character, and when it last moved (performance.now()). */
  const pointer = useRef<{ x: number; y: number; at: number } | null>(null);
  const ready = useRef(false);

  useEffect(() => () => rig.dispose(), [rig]);

  // the pointer anywhere on the page, relative to the character's box (y up)
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const onMove = (e: PointerEvent) => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const r = anchor.getBoundingClientRect();
      const reach = Math.max(260, Math.min(window.innerWidth, window.innerHeight) * 0.45);
      pointer.current = { x: (e.clientX - (r.left + r.width / 2)) / reach, y: -(e.clientY - (r.top + r.height * 0.35)) / reach, at: performance.now() };
    };
    const onLeave = () => {
      pointer.current = null;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, [anchorRef]);

  useFrame((_, dt) => {
    const p = pointer.current;
    if (pose) rig.pose(pose.clip, pose.time);
    else rig.update(dt, { mood: dock.get().mood, pointer: p && { x: p.x, y: p.y, idle: (performance.now() - p.at) / 1000 }, still, framing });
    if (!ready.current) {
      ready.current = true;
      requestAnimationFrame(() => onReady());
    }
  });

  return <primitive object={rig.root} />;
}

/**
 * Averon AI's character on a transparent canvas: it hovers, blinks, follows the pointer with its
 * eyes and head, and acts out the conversation (listening, thinking, speaking with lip-sync).
 */
export default function CharacterCanvas({ framing, still, quality, anchorRef, onReady, pose }: CharacterCanvasProps) {
  const [dpr] = useState(() => Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5));
  const fps = still ? 20 : framing === 'bubble' ? 30 : 60;
  return (
    <Canvas
      dpr={dpr}
      frameloop="demand"
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!pose }}
      camera={{ fov: SHOTS[framing].fov, position: SHOTS[framing].position.toArray(), near: 0.05, far: 20 }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
      }}
      style={{ pointerEvents: 'none' }}
    >
      <FrameCap fps={fps} />
      <Lighting />
      <CameraRig framing={framing} still={still} />
      <Aura />
      <Character framing={framing} still={still} anchorRef={anchorRef} onReady={onReady} pose={pose} />
    </Canvas>
  );
}
