import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Adds the attributes the neon shader reads: `aAlong` (0 to 1 along the line), `aId` (which
 * line), and `aTangent` (the line's direction at each vertex; zero for a ball, which glows the
 * same seen from anywhere).
 */
function tagLine(
  geometry: THREE.BufferGeometry,
  along: (uv: THREE.Vector2) => number,
  tangent: (position: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3,
  id: number,
) {
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const count = uv.count;
  const alongs = new Float32Array(count);
  const tangents = new Float32Array(count * 3);
  const ids = new Float32Array(count).fill(id);
  const v = new THREE.Vector2();
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    alongs[i] = along(v.fromBufferAttribute(uv, i));
    tangent(p.fromBufferAttribute(position, i), t).toArray(tangents, i * 3);
  }
  geometry.setAttribute('aAlong', new THREE.BufferAttribute(alongs, 1));
  geometry.setAttribute('aTangent', new THREE.BufferAttribute(tangents, 3));
  geometry.setAttribute('aId', new THREE.BufferAttribute(ids, 1));
  return geometry;
}

/**
 * The cube's twelve edges as neon tubes, plus a ball at each corner so the glow wraps round the
 * corners without a seam. One geometry, one draw call.
 */
export function cubeEdgesGeometry(size: number, radius: number): THREE.BufferGeometry {
  const h = size / 2;
  const parts: THREE.BufferGeometry[] = [];
  let id = 0;
  for (const axis of [0, 1, 2]) {
    const direction = new THREE.Vector3().setComponent(axis, 1);
    for (const a of [-h, h]) {
      for (const b of [-h, h]) {
        const g = new THREE.CylinderGeometry(radius, radius, size, 12, 1, true); // along y
        if (axis === 0) g.rotateZ(Math.PI / 2);
        if (axis === 2) g.rotateX(Math.PI / 2);
        if (axis === 0) g.translate(0, a, b);
        else if (axis === 1) g.translate(a, 0, b);
        else g.translate(a, b, 0);
        parts.push(tagLine(g, (uv) => 1 - uv.y, (_, out) => out.copy(direction), id++));
      }
    }
  }
  for (const x of [-h, h]) {
    for (const y of [-h, h]) {
      for (const z of [-h, h]) {
        const g = new THREE.SphereGeometry(radius, 12, 8);
        g.translate(x, y, z);
        parts.push(tagLine(g, () => 0.5, (_, out) => out.set(0, 0, 0), id++));
      }
    }
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Could not build the cube edges');
  return merged;
}

/** A circle of the given radius in the XZ plane. */
class Circle extends THREE.Curve<THREE.Vector3> {
  constructor(private readonly radius: number) {
    super();
  }

  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = t * Math.PI * 2;
    return target.set(Math.cos(a) * this.radius, 0, Math.sin(a) * this.radius);
  }
}

/** An orbit ring: a closed neon tube lying in the XZ plane. */
export function ringGeometry(radius: number, tube: number, segments: number): THREE.BufferGeometry {
  return tagLine(
    new THREE.TubeGeometry(new Circle(radius), segments, tube, 10, true),
    (uv) => uv.x,
    // round the circle: perpendicular to the vertex's direction from the centre, in the ring's plane
    (p, out) => out.set(-p.z, 0, p.x).normalize(),
    0,
  );
}

/** A rounded rectangle, centred on the origin. */
export function roundedRect(width: number, height: number, radius: number): THREE.Shape {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w, h);
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h);
  s.lineTo(w - r, -h);
  s.quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, h - r);
  s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h);
  s.quadraticCurveTo(-w, h, -w, h - r);
  s.lineTo(-w, -h + r);
  s.quadraticCurveTo(-w, -h, -w + r, -h);
  return s;
}

/**
 * A thin slab with rounded corners and softly bevelled edges, `width` × `height` × `depth`
 * overall, centred on the origin with its faces towards ±z. Panels of glass, a laptop's chassis.
 */
export function roundedSlab(width: number, height: number, depth: number, radius: number, bevel: number, curveSegments = 8): THREE.BufferGeometry {
  const b = Math.min(bevel, depth / 2 - 0.0001);
  const g = new THREE.ExtrudeGeometry(roundedRect(width - 2 * b, height - 2 * b, Math.max(radius - b, 0.001)), {
    depth: Math.max(depth - 2 * b, 0.0001),
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments,
  });
  g.translate(0, 0, -(depth - 2 * b) / 2);
  return g;
}
