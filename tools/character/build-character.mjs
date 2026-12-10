/**
 * Builds Averon AI's 3D character: public/models/averon-ai.glb.
 *
 * An original, stylised robot companion, modelled, rigged and animated in code with three.js and
 * written out as one binary glTF. It stands in until an artist-made model replaces it; anything
 * that keeps the contract below works with the site's character code
 * (src/components/assistant/character/).
 *
 *   node tools/character/build-character.mjs
 *
 * Contract
 * - Nodes (rotations animated): Hips, Spine, Neck, Head, ShoulderL/R, ElbowL/R, HandL/R,
 *   FingersL/R, ThumbL/R; plus Halo (spun by the site). L is the character's left (+X); it faces +Z.
 * - Morph targets on EyeL and EyeR: blink, happy, wide, sad, focus, lookLeft, lookRight, lookUp,
 *   lookDown. On Mouth: the 15 Oculus visemes viseme_sil … viseme_U, plus smile and frown.
 * - Materials by name: Shell, Joint, Visor, FaceGlow (eyes, mouth), Glow (rings, halo, core).
 * - Clips: Idle, Listen, Think, Talk, Error (loops); Wave, Nod, Shake (play once).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/models/averon-ai.glb');

// GLTFExporter reads its output Blob with FileReader, which Node lacks
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onload?.({ target: this });
      this.onloadend?.({ target: this });
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buffer).toString('base64')}`;
      this.onload?.({ target: this });
      this.onloadend?.({ target: this });
    });
  }
};

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;

// ---- materials ---------------------------------------------------------------------------------

const MAT = {
  shell: new THREE.MeshPhysicalMaterial({
    name: 'Shell',
    color: 0xeef1fb,
    roughness: 0.3,
    metalness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    iridescence: 0.5,
    iridescenceIOR: 1.35,
    iridescenceThicknessRange: [140, 440],
  }),
  joint: new THREE.MeshPhysicalMaterial({ name: 'Joint', color: 0x1b2042, roughness: 0.34, metalness: 0.8, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
  visor: new THREE.MeshPhysicalMaterial({ name: 'Visor', color: 0x03050e, roughness: 0.07, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 }),
  face: new THREE.MeshStandardMaterial({ name: 'FaceGlow', color: 0x000000, emissive: 0x8ff1ff, emissiveIntensity: 2.4, roughness: 1, metalness: 0 }),
  glow: new THREE.MeshStandardMaterial({ name: 'Glow', color: 0x000000, emissive: 0x64b3fa, emissiveIntensity: 2.2, roughness: 1, metalness: 0 }),
};

// ---- helpers -----------------------------------------------------------------------------------

/** Drops UVs (nothing is textured) so pieces merge and the file stays small. */
function bare(geometry) {
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Shares vertices between triangles (some three.js shapes, e.g. RoundedBoxGeometry, come unindexed). */
function indexed(geometry) {
  if (geometry.hasAttribute('uv')) bare(geometry);
  return geometry.index ? geometry : mergeVertices(geometry, 1e-6);
}

function merged(parts) {
  return mergeGeometries(parts.map(indexed), false);
}

function place(geometry, { position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const m = new THREE.Matrix4().compose(V(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), V(...scale));
  return geometry.applyMatrix4(m);
}

function node(name, parent, position = [0, 0, 0]) {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(...position);
  parent?.add(o);
  return o;
}

function mesh(name, geometry, material, parent) {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  parent.add(m);
  return m;
}

// ---- head --------------------------------------------------------------------------------------

/** The head is a superellipsoid: a sphere squared off a little, like a helmet. */
const HEAD = { r: V(0.2, 0.205, 0.19), e1: 0.72, e2: 0.8, center: V(0, 0.19, 0) };
const spow = (a, e) => Math.sign(a) * Math.abs(a) ** e;

function headPoint(u, v, scale = 1, bulge = 1) {
  const cv = Math.cos(v);
  const sv = Math.sin(v);
  return V(
    HEAD.r.x * scale * spow(cv, HEAD.e1) * spow(Math.sin(u), HEAD.e2),
    HEAD.r.y * scale * spow(sv, HEAD.e1),
    HEAD.r.z * scale * bulge * spow(cv, HEAD.e1) * spow(Math.cos(u), HEAD.e2),
  ).add(HEAD.center);
}

function headShell() {
  const segU = 64;
  const segV = 40;
  const pos = [];
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const quad = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ].map(([a, b]) => headPoint(-Math.PI + (2 * Math.PI * a) / segU, -Math.PI / 2 + (Math.PI * b) / segV));
      for (const k of [0, 2, 1, 0, 3, 2]) pos.push(quad[k].x, quad[k].y, quad[k].z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const smooth = mergeVertices(g, 1e-6);
  smooth.computeVertexNormals();
  return smooth;
}

/** The visor: a rounded-rectangle patch on the front of the head, in (azimuth, elevation). */
const VISOR = { u0: 0, v0: -0.05, U: 0.98, V: 0.62, n: 3.2, scale: 1.018, bulge: 1.035 };

function visorBoundary(phi) {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  return [spow(c, 2 / VISOR.n), spow(s, 2 / VISOR.n)];
}

/** A point on the visor from face coordinates (-1..1 across, -1..1 up), lifted by `lift`. */
function facePoint(fx, fy, lift = 0) {
  return headPoint(VISOR.u0 + fx * VISOR.U, VISOR.v0 + fy * VISOR.V, VISOR.scale + lift, VISOR.bulge);
}

function visorPatch() {
  const rings = 14;
  const steps = 96;
  const pos = [];
  const at = (r, k) => {
    const [bx, by] = visorBoundary((2 * Math.PI * k) / steps);
    return facePoint(r * bx, r * by);
  };
  const center = facePoint(0, 0);
  for (let k = 0; k < steps; k++) {
    const a = at(1 / rings, k);
    const b = at(1 / rings, k + 1);
    pos.push(center.x, center.y, center.z, a.x, a.y, a.z, b.x, b.y, b.z);
  }
  for (let r = 1; r < rings; r++) {
    for (let k = 0; k < steps; k++) {
      const a = at(r / rings, k);
      const b = at(r / rings, k + 1);
      const c = at((r + 1) / rings, k + 1);
      const d = at((r + 1) / rings, k);
      pos.push(a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const smooth = mergeVertices(g, 1e-6);
  smooth.computeVertexNormals();
  return smooth;
}

function visorRim() {
  const points = [];
  for (let k = 0; k < 160; k++) {
    const [bx, by] = visorBoundary((2 * Math.PI * k) / 160);
    points.push(facePoint(bx * 1.005, by * 1.005, 0.006));
  }
  return bare(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 150, 0.0042, 6, true));
}

// ---- face features (eyes, mouth) with morph targets --------------------------------------------

/** Face-coordinate offsets for a feature drawn in metres on the visor around (cx, cy). */
function featureToFace(cx, cy, lx, ly) {
  return [cx + lx / (VISOR.U * HEAD.r.x), cy + ly / (VISOR.V * HEAD.r.y)];
}

/**
 * A feature as a strip between a top and a bottom edge, sampled at `n` columns across. `shape(x)`
 * gives [top, bottom] in units of the feature's half-height for x in -1..1.
 */
function stripPositions({ cx, cy, halfWidth, halfHeight, n, shape, xScale = 1, dx = 0, dy = 0 }) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const x = -1 + (2 * i) / n;
    const [top, bottom] = shape(x);
    for (const y of [top, bottom]) {
      const [fx, fy] = featureToFace(cx, cy, (x * xScale + dx) * halfWidth, (y + dy) * halfHeight);
      const p = facePoint(fx, fy, 0.014);
      out.push(p.x, p.y, p.z);
    }
  }
  return out;
}

function stripIndex(n) {
  const index = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  return index;
}

function morphedFeature(name, base, targets, n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3));
  g.setIndex(stripIndex(n));
  g.morphAttributes.position = Object.entries(targets).map(([key, positions]) => {
    const attribute = new THREE.Float32BufferAttribute(positions, 3);
    attribute.name = key;
    return attribute;
  });
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, MAT.face);
  m.name = name;
  m.updateMorphTargets();
  return m;
}

const pill = (x, k = 2.4) => Math.max(0, 1 - Math.abs(x) ** k) ** (1 / k);

function eye(side) {
  // side +1: the character's left eye (+X); its outer corner is towards +x
  const spec = { cx: 0.37 * side, cy: 0.17, halfWidth: 0.024, halfHeight: 0.031, n: 20 };
  const base = stripPositions({ ...spec, shape: (x) => [pill(x), -pill(x)] });
  const variant = (shape, extra = {}) => stripPositions({ ...spec, shape, ...extra });
  const targets = {
    blink: variant((x) => [-0.24 + 0.1 * pill(x, 4), -0.24 - 0.1 * pill(x, 4)]),
    happy: variant((x) => {
      const arc = 0.42 - 0.78 * x * x;
      const t = 0.21 * pill(x, 5);
      return [arc + t, arc - t];
    }),
    wide: variant((x) => [1.2 * pill(x), -1.2 * pill(x)], { xScale: 1.12 }),
    sad: variant((x) => [0.82 * pill(x) - 0.32 * x * side - 0.08, -0.9 * pill(x) - 0.06]),
    focus: variant((x) => [0.5 * pill(x) - 0.06, -0.78 * pill(x)]),
    lookLeft: variant((x) => [pill(x), -pill(x)], { dx: 0.5 }),
    lookRight: variant((x) => [pill(x), -pill(x)], { dx: -0.5 }),
    lookUp: variant((x) => [pill(x), -0.9 * pill(x)], { dy: 0.36 }),
    lookDown: variant((x) => [0.86 * pill(x), -pill(x)], { dy: -0.3 }),
  };
  return morphedFeature(side > 0 ? 'EyeL' : 'EyeR', base, targets, spec.n);
}

/** Mouth shapes: width, upper and lower opening (in half-widths), roundness, corner lift, line weight. */
const MOUTH_SHAPES = {
  viseme_sil: [1, 0, 0, 0, 0, 1],
  viseme_PP: [0.94, 0, 0, 0, 0, 0.6],
  viseme_FF: [0.96, 0.03, 0.09, 0.2, 0, 1],
  viseme_TH: [0.92, 0.05, 0.12, 0.3, 0, 1],
  viseme_DD: [0.96, 0.06, 0.16, 0.3, 0, 1],
  viseme_kk: [0.9, 0.08, 0.2, 0.4, 0, 1],
  viseme_CH: [0.72, 0.1, 0.18, 0.75, 0, 1],
  viseme_SS: [1.04, 0.035, 0.06, 0.1, 0, 1],
  viseme_nn: [0.95, 0.04, 0.11, 0.3, 0, 1],
  viseme_RR: [0.68, 0.08, 0.14, 0.8, 0, 1],
  viseme_aa: [0.95, 0.16, 0.5, 0.35, 0, 1],
  viseme_E: [1.06, 0.1, 0.26, 0.2, 0, 1],
  viseme_I: [1.1, 0.06, 0.14, 0.15, 0, 1],
  viseme_O: [0.6, 0.24, 0.34, 1, 0, 1],
  viseme_U: [0.45, 0.13, 0.18, 1, 0, 1],
  smile: [1.06, 0, 0.04, 0, 0.3, 1],
  frown: [0.9, 0, 0, 0, -0.22, 1],
};

function mouth() {
  const spec = { cx: 0, cy: -0.5, halfWidth: 0.036, halfHeight: 0.036, n: 28 };
  const line = 0.065;
  const shapeOf = ([, open, down, round, lift, weight]) => (x) => {
    const f = round * Math.sqrt(Math.max(0, 1 - x * x)) + (1 - round) * pill(x, 6);
    const end = pill(x, 8);
    const c = lift * x * x;
    return [c + open * f + line * weight * end, c - down * f - line * weight * end];
  };
  const positions = (params) => stripPositions({ ...spec, shape: shapeOf(params), xScale: params[0] });
  const base = positions(MOUTH_SHAPES.viseme_sil);
  const targets = Object.fromEntries(Object.entries(MOUTH_SHAPES).map(([key, params]) => [key, positions(params)]));
  return morphedFeature('Mouth', base, targets, spec.n);
}

// ---- body --------------------------------------------------------------------------------------

function lathe(profile, segments, zScale) {
  const curve = new THREE.CatmullRomCurve3(profile.map(([r, y]) => V(r, y, 0)));
  const points = curve.getPoints(36).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  const g = bare(new THREE.LatheGeometry(points, segments));
  g.scale(1, 1, zScale);
  const smooth = mergeVertices(g, 1e-6);
  smooth.computeVertexNormals();
  return smooth;
}

const ring = (radius, tube, arc = Math.PI * 2, radial = 6, tubular = 64) => bare(new THREE.TorusGeometry(radius, tube, radial, tubular, arc));
const sphere = (r, w = 24, h = 16) => bare(new THREE.SphereGeometry(r, w, h));
const capsule = (r, length, cap = 6, radial = 16) => bare(new THREE.CapsuleGeometry(r, length, cap, radial));

/** Arm lengths: shoulder to elbow, elbow to wrist. */
const UPPER = 0.235;
const FORE = 0.215;

function buildArm(side, spine) {
  // side +1 = left (+X)
  const s = side;
  const tag = s > 0 ? 'L' : 'R';
  const shoulder = node(`Shoulder${tag}`, spine, [0.255 * s, 0.35, 0]);
  mesh(`ShoulderJoint${tag}`, sphere(0.05), MAT.joint, shoulder);
  mesh(`ShoulderCap${tag}`, place(sphere(0.07, 24, 16), { position: [0.012 * s, 0.016, 0], scale: [1.05, 0.78, 1] }), MAT.shell, shoulder);
  mesh(`UpperArm${tag}`, place(capsule(0.039, 0.15), { position: [0, -0.125, 0] }), MAT.shell, shoulder);

  const elbow = node(`Elbow${tag}`, shoulder, [0, -UPPER, 0]);
  mesh(`ElbowJoint${tag}`, sphere(0.036, 20, 12), MAT.joint, elbow);
  mesh(`Forearm${tag}`, place(capsule(0.035, 0.13), { position: [0, -0.105, 0] }), MAT.shell, elbow);
  mesh(`Cuff${tag}`, place(ring(0.037, 0.0032, Math.PI * 2, 5, 32), { position: [0, -0.172, 0], rotation: [Math.PI / 2, 0, 0] }), MAT.glow, elbow);

  const hand = node(`Hand${tag}`, elbow, [0, -FORE, 0]);
  // palm faces the body (-X on the left hand), fingers point down (-Y), thumb forward (+Z)
  mesh(
    `Palm${tag}`,
    merged([sphere(0.026, 16, 10), place(new RoundedBoxGeometry(0.03, 0.074, 0.068, 3, 0.012), { position: [0, -0.046, 0] })]),
    MAT.joint,
    hand,
  );
  mesh(`HandPlate${tag}`, indexed(place(new RoundedBoxGeometry(0.012, 0.058, 0.058, 3, 0.005), { position: [0.016 * s, -0.046, 0] })), MAT.shell, hand);

  const fingers = node(`Fingers${tag}`, hand, [0, -0.082, 0]);
  const lengths = [0.03, 0.036, 0.034, 0.028];
  mesh(
    `FingerSet${tag}`,
    merged([-0.024, -0.008, 0.008, 0.024].map((z, i) => place(capsule(0.0092, lengths[i], 4, 10), { position: [0, -(lengths[i] / 2 + 0.006), z] }))),
    MAT.joint,
    fingers,
  );
  const thumb = node(`Thumb${tag}`, hand, [-0.006 * s, -0.026, 0.036]);
  mesh(`ThumbTip${tag}`, place(capsule(0.0098, 0.026, 4, 10), { position: [0, -0.018, 0.006], rotation: [-0.6, 0, 0] }), MAT.joint, thumb);
  return { shoulder, elbow, hand, fingers, thumb };
}

function buildCharacter() {
  const root = node('AveronAI');
  const hips = node('Hips', root);
  const spine = node('Spine', hips, [0, 0.05, 0]);

  // torso: a lathe, flattened front to back, broad at the chest
  const torsoProfile = [
    [0.0, -0.07], [0.068, -0.066], [0.098, -0.046], [0.11, 0.0], [0.128, 0.08], [0.168, 0.18], [0.214, 0.28],
    [0.232, 0.34], [0.22, 0.39], [0.17, 0.425], [0.09, 0.445], [0.0, 0.45],
  ];
  mesh('Torso', lathe(torsoProfile, 56, 0.68), MAT.shell, spine);
  mesh('Collar', place(ring(0.1, 0.013, Math.PI * 2, 8, 48), { position: [0, 0.432, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.8, 1] }), MAT.joint, spine);
  mesh('ChestCore', place(bare(new THREE.CircleGeometry(0.022, 40)), { position: [0, 0.25, 0.159], rotation: [0.16, 0, 0] }), MAT.glow, spine);
  mesh('ChestRing', place(ring(0.036, 0.0042, Math.PI * 2, 6, 40), { position: [0, 0.25, 0.158], rotation: [0.16, 0, 0] }), MAT.glow, spine);
  mesh('HoverRing', place(ring(0.118, 0.0065), { position: [0, -0.072, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.72, 1] }), MAT.glow, spine);

  const neck = node('Neck', spine, [0, 0.43, 0]);
  mesh('NeckCore', place(bare(new THREE.CylinderGeometry(0.045, 0.055, 0.11, 32, 1)), { position: [0, 0.04, 0] }), MAT.joint, neck);
  mesh('NeckRings', merged([0.02, 0.058].map((y) => place(ring(0.05, 0.0036, Math.PI * 2, 5, 40), { position: [0, y, 0], rotation: [Math.PI / 2, 0, 0] }))), MAT.glow, neck);

  const head = node('Head', neck, [0, 0.085, 0]);
  mesh('HeadShell', headShell(), MAT.shell, head);
  mesh('Visor', visorPatch(), MAT.visor, head);
  mesh('VisorRim', visorRim(), MAT.glow, head);
  head.add(eye(1), eye(-1), mouth());
  for (const s of [1, -1]) {
    const tag = s > 0 ? 'L' : 'R';
    const x = (HEAD.r.x - 0.006) * s;
    mesh(`Ear${tag}`, place(bare(new THREE.CylinderGeometry(0.056, 0.062, 0.03, 40, 1)), { position: [x, HEAD.center.y, 0], rotation: [0, 0, Math.PI / 2] }), MAT.joint, head);
    mesh(`EarRing${tag}`, place(ring(0.045, 0.0055, Math.PI * 2, 6, 40), { position: [x + 0.017 * s, HEAD.center.y, 0], rotation: [0, Math.PI / 2, 0] }), MAT.glow, head);
  }
  const halo = node('Halo', head, [0, HEAD.center.y + 0.245, -0.02]);
  halo.rotation.set(Math.PI / 2 - 0.42, 0, 0);
  mesh('HaloArcs', merged([0, Math.PI].map((r) => place(ring(0.165, 0.0058, 2.45, 6, 48), { rotation: [0, 0, r] }))), MAT.glow, halo);

  const arms = { L: buildArm(1, spine), R: buildArm(-1, spine) };
  return { root, hips, spine, neck, head, arms };
}

// ---- posing ------------------------------------------------------------------------------------

/**
 * A pose: hips/spine/neck/head rotations in degrees, and per arm the wrist target (metres, in the
 * Spine's frame), where the elbow points, the palm's facing, the fingers' direction (defaults to
 * the forearm's), and finger and thumb curl in degrees. `R` defaults to a mirror of `L`.
 */
const mirrorVec = ([x, y, z]) => [-x, y, z];

function mirrorArm(arm) {
  return { ...arm, hand: mirrorVec(arm.hand), pole: mirrorVec(arm.pole), palm: mirrorVec(arm.palm), point: arm.point ? mirrorVec(arm.point) : null };
}

function fullPose(pose) {
  return {
    hips: pose.hips ?? [0, 0, 0],
    spine: pose.spine ?? [0, 0, 0],
    neck: pose.neck ?? [0, 0, 0],
    head: pose.head ?? [0, 0, 0],
    L: { point: null, fingers: 12, thumb: 8, ...pose.L },
    R: { point: null, fingers: 12, thumb: 8, ...(pose.R ?? mirrorArm(pose.L)) },
  };
}

const euler = ([x, y, z]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG, 'YXZ'));

/** Points the arm's wrist at `target` with the elbow towards `pole`, then orients the hand. */
function solveArm(rig, side, arm, spine) {
  const { shoulder, elbow, hand, fingers, thumb } = rig;
  const s = side;
  shoulder.quaternion.identity();
  elbow.quaternion.identity();
  hand.quaternion.identity();
  shoulder.updateWorldMatrix(true, true);

  const S = shoulder.getWorldPosition(V());
  const T = V(...arm.hand).applyMatrix4(spine.matrixWorld);
  const spineQ = spine.getWorldQuaternion(new THREE.Quaternion());
  const pole = V(...arm.pole).applyQuaternion(spineQ).normalize();

  const toT = T.clone().sub(S);
  const d = THREE.MathUtils.clamp(toT.length(), 0.08, UPPER + FORE - 1e-4);
  const dir = toT.normalize();
  const cosA = (UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bend = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  const E = S.clone().add(dir.clone().multiplyScalar(cosA * UPPER)).add(bend.clone().multiplyScalar(sinA * UPPER));
  const W = S.clone().add(dir.clone().multiplyScalar(d));

  // shoulder: swing the upper arm onto S→E
  const parentQ = shoulder.parent.getWorldQuaternion(new THREE.Quaternion());
  const restUpper = V(0, -1, 0).applyQuaternion(parentQ);
  const upperDir = E.clone().sub(S).normalize();
  const shoulderWorld = new THREE.Quaternion().setFromUnitVectors(restUpper, upperDir).multiply(parentQ);
  shoulder.quaternion.copy(parentQ.clone().invert().multiply(shoulderWorld));
  shoulder.updateWorldMatrix(false, true);

  // elbow: a hinge about the axis across the arm's plane, so it never flips
  const foreDir = W.clone().sub(E).normalize();
  const hingeWorld = upperDir.clone().cross(foreDir);
  const angle = upperDir.angleTo(foreDir);
  if (hingeWorld.lengthSq() < 1e-10) hingeWorld.copy(upperDir).cross(bend);
  hingeWorld.normalize();
  const hingeLocal = hingeWorld.clone().applyQuaternion(shoulderWorld.clone().invert());
  elbow.quaternion.setFromAxisAngle(hingeLocal, angle);
  elbow.updateWorldMatrix(false, true);

  // hand: fingers along `point` (default: the forearm), palm facing `palm`
  const fingerDir = arm.point ? V(...arm.point).applyQuaternion(spineQ).normalize() : foreDir.clone();
  const palm = V(...arm.palm).applyQuaternion(spineQ);
  const palmN = palm.sub(fingerDir.clone().multiplyScalar(palm.dot(fingerDir))).normalize();
  const yAxis = fingerDir.clone().negate();
  const xAxis = palmN.clone().multiplyScalar(-s);
  const zAxis = xAxis.clone().cross(yAxis).normalize();
  const handWorld = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
  const elbowWorld = elbow.getWorldQuaternion(new THREE.Quaternion());
  hand.quaternion.copy(elbowWorld.invert().multiply(handWorld));

  fingers.quaternion.setFromEuler(new THREE.Euler(0, 0, -arm.fingers * DEG * s));
  thumb.quaternion.setFromEuler(new THREE.Euler(0, 0, -arm.thumb * DEG * s));
}

function applyPose(c, pose) {
  c.hips.quaternion.copy(euler(pose.hips));
  c.spine.quaternion.copy(euler(pose.spine));
  c.neck.quaternion.copy(euler(pose.neck));
  c.head.quaternion.copy(euler(pose.head));
  c.root.updateWorldMatrix(true, true);
  solveArm(c.arms.L, 1, pose.L, c.spine);
  solveArm(c.arms.R, -1, pose.R, c.spine);
}

// ---- interpolation -----------------------------------------------------------------------------

/** Uniform Catmull-Rom on numbers: smooth through every key. */
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function lerpTree(a, b, c, d, t) {
  if (typeof b === 'number') return cr(a, b, c, d, t);
  if (b === null) return null;
  if (Array.isArray(b)) return b.map((_, i) => cr(a[i], b[i], c[i], d[i], t));
  const out = {};
  for (const key of Object.keys(b)) {
    const pick = (o) => (o[key] === null || o[key] === undefined ? b[key] : o[key]);
    out[key] = lerpTree(pick(a), b[key], pick(c), pick(d), t);
  }
  return out;
}

/** The pose at time `t` of a clip whose keys are [time, pose]; loops wrap, one-shots hold their ends. */
function sample(keys, t, loop) {
  const poses = keys.map(([, p]) => p);
  const times = keys.map(([time]) => time);
  let i = times.findIndex((time, k) => k < times.length - 1 && t >= time && t <= times[k + 1]);
  if (i < 0) i = times.length - 2;
  const at = (k) => {
    if (loop) {
      const n = poses.length - 1; // last key repeats the first
      return poses[((k % n) + n) % n];
    }
    return poses[THREE.MathUtils.clamp(k, 0, poses.length - 1)];
  };
  const local = (t - times[i]) / Math.max(1e-6, times[i + 1] - times[i]);
  return lerpTree(at(i - 1), at(i), at(i + 1), at(i + 2), local);
}

const JOINTS = ['Hips', 'Spine', 'Neck', 'Head', 'ShoulderL', 'ElbowL', 'HandL', 'FingersL', 'ThumbL', 'ShoulderR', 'ElbowR', 'HandR', 'FingersR', 'ThumbR'];

function bakeClip(c, name, duration, keys, loop, fps = 20) {
  const full = keys.map(([t, p]) => [t, fullPose(p)]);
  const frames = Math.round(duration * fps);
  const times = [];
  const values = Object.fromEntries(JOINTS.map((j) => [j, []]));
  const previous = {};
  for (let f = 0; f <= frames; f++) {
    const t = (f / frames) * duration;
    applyPose(c, sample(full, t, loop));
    times.push(t);
    for (const j of JOINTS) {
      const q = c.root.getObjectByName(j).quaternion.clone();
      if (previous[j] && previous[j].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      previous[j] = q;
      values[j].push(q.x, q.y, q.z, q.w);
    }
  }
  const tracks = JOINTS.map((j) => reduceTrack(`${j}.quaternion`, times, values[j]));
  return new THREE.AnimationClip(name, duration, tracks);
}

/**
 * Drops keyframes that linear interpolation between their neighbours already reproduces (to
 * within `tolerance` per quaternion component). The first and last keys always stay.
 */
function reduceTrack(name, times, values, tolerance = 0.0015) {
  const at = (i) => values.slice(i * 4, i * 4 + 4);
  const keep = [0];
  let anchor = 0;
  for (let i = 1; i < times.length - 1; i++) {
    // can every key between the anchor and i+1 be interpolated from those two?
    const a = at(anchor);
    const b = at(i + 1);
    let fits = true;
    for (let k = anchor + 1; k <= i && fits; k++) {
      const t = (times[k] - times[anchor]) / (times[i + 1] - times[anchor]);
      const q = at(k);
      for (let c = 0; c < 4; c++) if (Math.abs(a[c] + (b[c] - a[c]) * t - q[c]) > tolerance) fits = false;
    }
    if (!fits) {
      keep.push(i);
      anchor = i;
    }
  }
  keep.push(times.length - 1);
  return new THREE.QuaternionKeyframeTrack(name, keep.map((i) => times[i]), keep.flatMap((i) => at(i)));
}

// ---- the clips ---------------------------------------------------------------------------------

/** Arms at rest: hanging, a little out from the body, palms in. */
const ARM_REST = { hand: [0.3, -0.085, 0.035], pole: [0.5, 0, -1], palm: [-1, 0, 0.2], fingers: 14, thumb: 6 };

const CLIPS = {
  Idle: {
    duration: 4,
    loop: true,
    keys: [
      [0, { spine: [0, 0, 0], neck: [0, 0, 0], L: ARM_REST }],
      [1, { spine: [0.8, 0.6, 0], neck: [-0.6, -0.8, 0.4], L: { ...ARM_REST, hand: [0.3, -0.08, 0.04] }, R: mirrorArm({ ...ARM_REST, hand: [0.3, -0.083, 0.03] }) }],
      [2, { spine: [1.5, 0, 0], neck: [-1.2, 0, 0], L: { ...ARM_REST, hand: [0.302, -0.076, 0.04] } }],
      [3, { spine: [0.8, -0.6, 0], neck: [-0.6, 0.8, -0.4], L: { ...ARM_REST, hand: [0.3, -0.083, 0.03] }, R: mirrorArm({ ...ARM_REST, hand: [0.3, -0.08, 0.04] }) }],
      [4, { spine: [0, 0, 0], neck: [0, 0, 0], L: ARM_REST }],
    ],
  },
  Listen: {
    duration: 3,
    loop: true,
    keys: [
      [0, { spine: [5, 0, 0], neck: [3, 0, -7], head: [2, 0, -4], L: { hand: [0.05, 0.06, 0.19], pole: [1, -0.4, -0.5], palm: [-1, 0.3, 0.3], fingers: 30, thumb: 18 } }],
      [1.5, { spine: [6, 0, 0], neck: [5, 0, -8], head: [3, 0, -5], L: { hand: [0.05, 0.07, 0.2], pole: [1, -0.4, -0.5], palm: [-1, 0.3, 0.3], fingers: 32, thumb: 18 } }],
      [3, { spine: [5, 0, 0], neck: [3, 0, -7], head: [2, 0, -4], L: { hand: [0.05, 0.06, 0.19], pole: [1, -0.4, -0.5], palm: [-1, 0.3, 0.3], fingers: 30, thumb: 18 } }],
    ],
  },
  Think: {
    duration: 4,
    loop: true,
    keys: (() => {
      const left = { hand: [0.02, 0.16, 0.17], pole: [1, -0.5, -0.4], palm: [-0.3, 1, 0.2], fingers: 35, thumb: 20 };
      const right = (lift) => ({ hand: [-0.03, 0.435 + lift, 0.2], pole: [-0.6, -1, 0.1], palm: [0.5, 0, 1], point: [0.15, 1, -0.3], fingers: 60, thumb: 35 });
      return [
        [0, { spine: [2, 4, 0], neck: [-5, 9, 7], head: [-4, 5, 5], L: left, R: right(0) }],
        [2, { spine: [2.5, 5, 0], neck: [-7, 12, 9], head: [-5, 7, 6], L: left, R: right(0.008) }],
        [4, { spine: [2, 4, 0], neck: [-5, 9, 7], head: [-4, 5, 5], L: left, R: right(0) }],
      ];
    })(),
  },
  Talk: {
    duration: 6,
    loop: true,
    keys: (() => {
      const open = (x, y, z, palmUp = 0.6) => ({ hand: [x, y, z], pole: [1, -0.6, -0.6], palm: [-0.6, palmUp, 0.5], fingers: 10, thumb: 4 });
      return [
        [0, { spine: [2, 0, 0], neck: [1, 0, 0], L: open(0.2, 0.13, 0.17), R: mirrorArm(open(0.18, 0.1, 0.16)) }],
        [1.2, { spine: [3, -4, 0], neck: [3, 3, 2], L: open(0.24, 0.2, 0.15, 0.9), R: mirrorArm(open(0.14, 0.08, 0.18)) }],
        [2.4, { spine: [2, 2, 0], neck: [-1, -2, -2], L: open(0.18, 0.1, 0.17), R: mirrorArm(open(0.24, 0.21, 0.15, 0.9)) }],
        [3.6, { spine: [3, 0, 0], neck: [3, 1, 0], L: open(0.22, 0.17, 0.2, 0.8), R: mirrorArm(open(0.22, 0.17, 0.2, 0.8)) }],
        [4.8, { spine: [2, 3, 0], neck: [0, -3, 2], L: open(0.16, 0.08, 0.16), R: mirrorArm(open(0.2, 0.15, 0.17)) }],
        [6, { spine: [2, 0, 0], neck: [1, 0, 0], L: open(0.2, 0.13, 0.17), R: mirrorArm(open(0.18, 0.1, 0.16)) }],
      ];
    })(),
  },
  Error: {
    duration: 3.2,
    loop: true,
    keys: (() => {
      const shrug = (y) => ({ hand: [0.27, y, 0.15], pole: [1, -1, -0.3], palm: [0, 1, 0.3], fingers: 8, thumb: 2 });
      return [
        [0, { spine: [4, 0, 0], neck: [6, 0, 10], head: [3, 0, 6], L: shrug(0.1) }],
        [1.6, { spine: [3, 0, 0], neck: [5, 0, 13], head: [3, 0, 8], L: shrug(0.125) }],
        [3.2, { spine: [4, 0, 0], neck: [6, 0, 10], head: [3, 0, 6], L: shrug(0.1) }],
      ];
    })(),
  },
  Wave: {
    duration: 2.6,
    loop: false,
    keys: (() => {
      const up = (twist) => ({ hand: [-0.33, 0.62, 0.1], pole: [-1, -1, 0], palm: [0.15 * twist, 0, 1], point: [-0.25 * twist, 1, 0], fingers: 4, thumb: 2 });
      return [
        [0, { L: ARM_REST }],
        [0.45, { spine: [0, 3, -2], neck: [0, 4, 3], L: ARM_REST, R: up(0) }],
        [0.75, { spine: [0, 3, -2], neck: [0, 4, 3], L: ARM_REST, R: up(1) }],
        [1.05, { spine: [0, 3, -2], neck: [0, 4, 4], L: ARM_REST, R: up(-1) }],
        [1.35, { spine: [0, 3, -2], neck: [0, 4, 3], L: ARM_REST, R: up(1) }],
        [1.65, { spine: [0, 3, -2], neck: [0, 4, 4], L: ARM_REST, R: up(-0.6) }],
        [2.6, { L: ARM_REST }],
      ];
    })(),
  },
  Nod: {
    duration: 1.2,
    loop: false,
    keys: [
      [0, { L: ARM_REST }],
      [0.25, { neck: [8, 0, 0], head: [5, 0, 0], L: ARM_REST }],
      [0.5, { neck: [-2, 0, 0], head: [-1, 0, 0], L: ARM_REST }],
      [0.75, { neck: [6, 0, 0], head: [4, 0, 0], L: ARM_REST }],
      [1.2, { L: ARM_REST }],
    ],
  },
  Shake: {
    duration: 1.4,
    loop: false,
    keys: [
      [0, { L: ARM_REST }],
      [0.25, { neck: [2, 12, 0], head: [0, 6, 0], L: ARM_REST }],
      [0.55, { neck: [2, -12, 0], head: [0, -6, 0], L: ARM_REST }],
      [0.85, { neck: [2, 8, 0], head: [0, 4, 0], L: ARM_REST }],
      [1.1, { neck: [2, -4, 0], head: [0, -2, 0], L: ARM_REST }],
      [1.4, { L: ARM_REST }],
    ],
  },
};

// ---- build -------------------------------------------------------------------------------------

const character = buildCharacter();
const clips = Object.entries(CLIPS).map(([name, { duration, keys, loop }]) => bakeClip(character, name, duration, keys, loop));
// leave the model in its rest pose (arms down); clips carry everything else
applyPose(character, fullPose({ L: ARM_REST }));
// some generated shapes carry slightly unnormalised normals after scaling
character.root.traverse((o) => {
  const normal = o.isMesh ? o.geometry.getAttribute('normal') : null;
  if (!normal) return;
  const n = V();
  for (let i = 0; i < normal.count; i++) {
    n.fromBufferAttribute(normal, i);
    // the pointed tips of the eye and mouth strips are degenerate triangles with no normal
    if (n.lengthSq() < 1e-12) n.set(0, 0, 1);
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
});

const exporter = new GLTFExporter();
const glb = await exporter.parseAsync(character.root, { binary: true, animations: clips, onlyVisible: true });
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.from(glb));

let triangles = 0;
let vertices = 0;
character.root.traverse((o) => {
  if (!o.isMesh) return;
  vertices += o.geometry.attributes.position.count;
  triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
});
console.log(`Wrote ${path.relative(process.cwd(), OUT)}: ${(glb.byteLength / 1024).toFixed(0)} KB, ${vertices} vertices, ${Math.round(triangles)} triangles, ${clips.length} clips`);
