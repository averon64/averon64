'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { SceneQuality } from '@/lib/about-scene/capability';
import { CUBE, hover, LAPTOP, PLATFORM } from '@/lib/about-scene/config';
import { lightMaterial } from '@/lib/about-scene/materials';
import { BILLBOARD_VERTEX } from '@/lib/about-scene/shaders/common';
import { HALO_FRAGMENT, RAYS_FRAGMENT, SPRITE_FRAGMENT, SPRITE_VERTEX } from '@/lib/about-scene/shaders/sprites';
import { useSceneRef, type ShaderMesh, type ShaderPoints } from '../state';

/** Deterministic pseudo-random numbers, so the layout is the same on every load. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function halo(size: number, inner: THREE.Vector3, outer: THREE.Vector3, falloff: number, behindGlass: boolean) {
  return lightMaterial({
    vertexShader: BILLBOARD_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    behindGlass,
    uniforms: { uSize: { value: size }, uIntensity: { value: 0 }, uInner: { value: inner }, uOuter: { value: outer }, uFalloff: { value: falloff } },
  });
}

function sprites(defines: Record<string, string>, extra: Record<string, THREE.IUniform>, behindGlass: boolean) {
  return lightMaterial({
    vertexShader: SPRITE_VERTEX,
    fragmentShader: SPRITE_FRAGMENT,
    defines,
    behindGlass,
    uniforms: { uTime: { value: 0 }, uViewport: { value: 1 }, uIntensity: { value: 0 }, ...extra },
  });
}

/** Points scattered in a box [x0, x1, y0, y1, z0, z1], with per-point size, seed and colour. */
function scatter(count: number, seed: number, box: readonly number[], size: readonly [number, number]) {
  const rnd = random(seed);
  const [x0, x1, y0, y1, z0, z1] = box;
  const pos: number[] = [];
  const sizes: number[] = [];
  const seeds: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < count; i++) {
    pos.push(x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0), z0 + rnd() * (z1 - z0));
    sizes.push(size[0] + Math.pow(rnd(), 3) * (size[1] - size[0]));
    seeds.push(rnd());
    const k = rnd();
    colors.push(...(k < 0.45 ? [0.6, 0.88, 1.0] : k < 0.8 ? [0.78, 0.6, 1.0] : [0.95, 0.95, 1.0]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

function build(quality: SceneQuality) {
  const high = quality === 'high';
  return {
    quad: new THREE.PlaneGeometry(1, 1),
    // behind and inside the cube: refracted by the glass
    backdrop: halo(11, new THREE.Vector3(0.42, 0.3, 1.0), new THREE.Vector3(0.08, 0.12, 0.55), 2.6, true),
    core: halo(3.6, new THREE.Vector3(0.6, 0.75, 1.0), new THREE.Vector3(0.25, 0.2, 0.9), 3.5, true),
    rays: lightMaterial({
      vertexShader: BILLBOARD_VERTEX,
      fragmentShader: RAYS_FRAGMENT,
      behindGlass: true,
      uniforms: { uSize: { value: 12 }, uTime: { value: 0 }, uIntensity: { value: 0 } },
    }),
    stars: scatter(high ? 260 : 110, 23, [-22, 22, -11, 13, -26, -12], [0.06, 0.2]),
    starMaterial: sprites({}, {}, true),
    // in front
    pool: halo(3.0, new THREE.Vector3(0.55, 0.8, 1.0), new THREE.Vector3(0.5, 0.2, 0.95), 3.0, false),
    dust: scatter(high ? 150 : 60, 11, [-4.8, 4.8, -3, 3, -2.2, 3], [0.03, 0.09]),
    dustMaterial: sprites({ DUST: '' }, { uRise: { value: 0.09 }, uHeight: { value: 6 } }, false),
  };
}

/**
 * Everything around the main pieces: a soft blue-violet glow behind the cube with shafts of light
 * fanning out from it, a pool of light under the laptop, drifting dust and distant stars.
 */
export default function Ambience({ quality }: { quality: SceneQuality }) {
  const sceneRef = useSceneRef();
  const height = useThree((s) => s.size.height * s.viewport.dpr);
  const parts = useMemo(() => build(quality), [quality]);
  const backdropRef = useRef<ShaderMesh>(null);
  const raysRef = useRef<ShaderMesh>(null);
  const coreRef = useRef<ShaderMesh>(null);
  const poolRef = useRef<ShaderMesh>(null);
  const dustRef = useRef<ShaderPoints>(null);
  const starsRef = useRef<ShaderPoints>(null);

  useEffect(
    () => () => {
      for (const p of Object.values(parts)) p.dispose();
    },
    [parts],
  );

  useFrame(() => {
    const { time: t, intro, pulse } = sceneRef.current;
    const set = (mesh: ShaderMesh | ShaderPoints | null, intensity: number) => {
      if (!mesh) return;
      const u = mesh.material.uniforms;
      u.uIntensity.value = intensity;
      if (u.uTime) u.uTime.value = t;
      if (u.uViewport) u.uViewport.value = height;
    };
    set(backdropRef.current, intro.glow * (0.34 + pulse.flash * 0.25));
    set(raysRef.current, intro.glow * (0.42 + pulse.flash * 0.5));
    set(coreRef.current, intro.glow * (0.18 + pulse.flash * 0.5) * (0.9 + 0.1 * Math.sin(t * 1.3)));
    if (coreRef.current) coreRef.current.position.y = CUBE.center[1] + hover(t);
    set(poolRef.current, intro.laptop * 0.3);
    set(dustRef.current, intro.glow * 0.9);
    set(starsRef.current, intro.glow * 0.7);
  });

  return (
    <group>
      <mesh ref={backdropRef} geometry={parts.quad} material={parts.backdrop} position={[CUBE.center[0], CUBE.center[1], -3]} renderOrder={-2} frustumCulled={false} />
      <mesh ref={raysRef} geometry={parts.quad} material={parts.rays} position={[CUBE.center[0], CUBE.center[1], -2.6]} renderOrder={-1} frustumCulled={false} />
      <mesh ref={coreRef} geometry={parts.quad} material={parts.core} position={[CUBE.center[0], CUBE.center[1], -0.4]} renderOrder={1} frustumCulled={false} />
      <mesh
        ref={poolRef}
        geometry={parts.quad}
        material={parts.pool}
        position={[LAPTOP.position[0], PLATFORM.y + 0.05, LAPTOP.position[2] - 0.2]}
        renderOrder={1}
        frustumCulled={false}
      />
      <points ref={starsRef} geometry={parts.stars} material={parts.starMaterial} renderOrder={-3} frustumCulled={false} />
      <points ref={dustRef} geometry={parts.dust} material={parts.dustMaterial} renderOrder={6} frustumCulled={false} />
    </group>
  );
}
