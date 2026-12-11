'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { CAMERA, CUBE, type Vec3 } from '@/lib/about-scene/config';
import { useSceneRef } from '../state';

const target = new THREE.Vector3();

/**
 * The camera, easing after the pointer for parallax (near things shift more than far ones), with
 * a slow drift of its own.
 */
export function CameraRig() {
  const sceneRef = useSceneRef();
  useFrame(({ camera }) => {
    const { pointer: p, time: t } = sceneRef.current;
    const [x, y, z] = CAMERA.position;
    const [ax, ay] = CAMERA.parallax;
    camera.position.set(x + p.x * ax + Math.sin(t * 0.11) * 0.18, y - p.y * ay + Math.sin(t * 0.17) * 0.08, z);
    target.set(CAMERA.target[0] + p.x * 0.15, CAMERA.target[1] - p.y * 0.1, CAMERA.target[2]);
    camera.lookAt(target);
  }, -1);
  return null;
}

/** Glowing panels around the scene, as the metal should reflect them. Colours are times intensity. */
const STUDIO: readonly { shape: 'rect' | 'disc' | 'ring'; color: string; intensity: number; position: Vec3; scale: [number, number] }[] = [
  { shape: 'rect', color: '#33d3fb', intensity: 4, position: [-5, 2.5, 3], scale: [6, 1.4] },
  { shape: 'rect', color: '#e040f8', intensity: 3.2, position: [5, -1.5, 3], scale: [6, 1.2] },
  { shape: 'disc', color: '#8f99f9', intensity: 2.4, position: [0, 5, -1], scale: [3.5, 3.5] },
  { shape: 'rect', color: '#0a5be8', intensity: 1.4, position: [0, -4, 4], scale: [10, 2] },
  // the hologram itself, behind: what a lid turned towards it reflects
  { shape: 'ring', color: '#64b3fa', intensity: 2.6, position: [0, 0.3, -6], scale: [4, 4] },
  { shape: 'rect', color: '#7a5cff', intensity: 2.2, position: [-6, 0, -4], scale: [5, 3] },
  { shape: 'rect', color: '#33d3fb', intensity: 1.6, position: [6, 1, -4], scale: [5, 2] },
];

/** Renders the studio panels once into a prefiltered environment map, then frees the studio. */
function bakeEnvironment(gl: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const studio = new THREE.Scene();
  const shapes = {
    rect: new THREE.PlaneGeometry(1, 1),
    disc: new THREE.CircleGeometry(0.5, 48),
    ring: new THREE.RingGeometry(0.4, 0.5, 64),
  };
  const materials = STUDIO.map(({ shape, color, intensity, position, scale }) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(shapes[shape], material);
    mesh.position.set(...position);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
    return material;
  });
  const pmrem = new THREE.PMREMGenerator(gl);
  const map = pmrem.fromScene(studio, 0.02, 0.1, 100, { size: 128 });
  pmrem.dispose();
  for (const g of Object.values(shapes)) g.dispose();
  for (const m of materials) m.dispose();
  return map;
}

/**
 * Lights for the metal (the laptop; the holograms make their own light):
 * cyan from the upper left, magenta from the lower right, the cube's own blue glow, and an
 * environment map of soft neon panels, baked once, for reflections. (Built here rather than with
 * drei's Environment, which would also bundle HDR and EXR loaders this scene never uses.)
 */
export function Lighting() {
  const get = useThree((s) => s.get);

  useEffect(() => {
    const { gl, scene, invalidate } = get();
    const map = bakeEnvironment(gl);
    scene.environment = map.texture;
    invalidate();
    return () => {
      scene.environment = null;
      map.dispose();
    };
  }, [get]);

  return (
    <>
      <ambientLight intensity={0.35} color="#3c46c8" />
      <pointLight position={[-3.6, 1.4, 3.2]} intensity={46} color="#33d3fb" distance={16} decay={2} />
      <pointLight position={[3.8, -0.6, 3.2]} intensity={40} color="#e040f8" distance={16} decay={2} />
      <pointLight position={[CUBE.center[0], CUBE.center[1] - 0.8, 0.6]} intensity={22} color="#6f7dff" distance={7} decay={2} />
    </>
  );
}

/**
 * Sizes three's transmission buffer (the picture the glass cube refracts): at most about 1.5 device
 * pixels per CSS pixel, which is plenty for what's seen through the glass.
 */
export function TransmissionScale() {
  const get = useThree((s) => s.get);
  const dpr = useThree((s) => s.viewport.dpr);
  useEffect(() => {
    get().gl.transmissionResolutionScale = Math.min(1, 1.5 / dpr);
  }, [get, dpr]);
  return null;
}

/** Calls `onReady` once the first frame is on screen. */
export function ReadySignal({ onReady }: { onReady: () => void }) {
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    done.current = true;
    requestAnimationFrame(() => onReady());
  });
  return null;
}
