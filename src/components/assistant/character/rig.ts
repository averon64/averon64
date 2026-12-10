/**
 * Drives the character: plays its animation clips for the current mood, layers the gestures,
 * and adds what clips can't know about. That means blinking, eyes and head following the
 * visitor's pointer, expressions, the mouth shaping each spoken sound, and the glow changing
 * colour with the mood.
 *
 * Works with any model that keeps the contract in tools/character/build-character.mjs (node,
 * morph target, material and clip names). Missing pieces are skipped, not fatal.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { dock, type Cue, type Mood } from '@/lib/assistant/signals';
import { lipSync, VISEMES, type Viseme } from '@/lib/assistant/voice/visemes';

export interface RigInput {
  mood: Mood;
  /**
   * The visitor's pointer relative to the character on screen, -1..1 (x right, y up), and how
   * many seconds since it last moved; null when there's none (touch screens).
   */
  pointer: { x: number; y: number; idle: number } | null;
  /** Reduced motion: the body holds still; only the face (eyes, mouth, colour) reacts. */
  still: boolean;
  /** `bubble`: the small launcher in the corner; `stage`: the open panel. */
  framing: 'bubble' | 'stage';
}

const BASE_CLIP: Record<Mood, string> = { idle: 'Idle', listening: 'Listen', thinking: 'Think', speaking: 'Talk', error: 'Error' };
const CUE_CLIP: Record<Cue, string> = { wave: 'Wave', nod: 'Nod', shake: 'Shake' };
/** Head-only gestures, layered on top of whatever the body is doing (the others take over the body). */
const ADDITIVE_CUES = new Set(['Nod', 'Shake']);

/**
 * The body changes pose only once a mood has lasted this long (seconds), so short beats (the
 * moment a message arrives, a quick first word) show on the face without the body flickering
 * between poses...
 */
const ENTER_DELAY: Record<Mood, number> = { idle: 0.6, listening: 0.6, thinking: 0.3, speaking: 0.15, error: 0 };
/** ...and holds each pose at least this long (seconds) before the next. */
const MIN_DWELL = 0.7;
/** Seconds a change of pose takes. It eases in and out, so limbs start and stop gently. */
const POSE_FADE = 0.9;

/** How far the head turns toward the pointer at most (radians), split between neck and head. */
const MAX_YAW = 0.32;
const MAX_PITCH = 0.16;
/** How much the head follows the pointer, by mood: while thinking it looks away, while speaking at the visitor. */
const FOLLOW: Record<Mood, number> = { idle: 1, listening: 1, thinking: 0.3, speaking: 0.6, error: 0.5 };
/** Where the head drifts on its own in some moods: thinking looks up and to the side, error down. */
const MOOD_AIM: Record<Mood, [number, number]> = { idle: [0, 0], listening: [0, 0.05], thinking: [0.35, 0.4], speaking: [0, 0], error: [-0.1, -0.35] };

/** The face's colour for each mood (eyes and mouth), and the glow's accent. */
const colors = (hex: Record<Mood, string>) => Object.fromEntries(Object.entries(hex).map(([k, v]) => [k, new THREE.Color(v)])) as Record<Mood, THREE.Color>;
const FACE_COLOR = colors({ idle: '#3fe4ff', listening: '#6ff0ff', thinking: '#a98bff', speaking: '#45dcff', error: '#ff5aa5' });
const GLOW_TINT = colors({ idle: '#64b3fa', listening: '#5fd8ff', thinking: '#9a7dff', speaking: '#6ab9ff', error: '#ff5fae' });

type Expression = Partial<Record<'happy' | 'wide' | 'sad' | 'focus' | 'smile' | 'frown' | 'lookUp' | 'lookLeft', number>>;
const EXPRESSION: Record<Mood, Expression> = {
  idle: { smile: 0.35 },
  listening: { wide: 0.3, smile: 0.25 },
  thinking: { focus: 0.5, lookUp: 0.55, lookLeft: 0.25, frown: 0.08 },
  speaking: { wide: 0.1, smile: 0.18 },
  error: { sad: 0.85, frown: 0.7 },
};

/** Exponential approach: moves `from` towards `to` at `rate` per second. */
const approach = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

/** Shared by the glow and the face; includes three's morph chunks so the eyes and mouth can change shape. */
const GLOW_VERTEX = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    #include <beginnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    vLocal = transformed;
    vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
    vNormal = normalize(normalMatrix * objectNormal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const GLOW_FRAGMENT = /* glsl */ `
  uniform vec3 uTint;
  uniform float uTime;
  uniform float uPower;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vView;
  // the site's accent gradient: cyan, periwinkle, violet, magenta (sRGB, made linear)
  vec3 accent(float t) {
    t = fract(t);
    vec3 a = vec3(0.2, 0.83, 0.98), b = vec3(0.56, 0.6, 0.98), c = vec3(0.69, 0.4, 0.98), d = vec3(0.88, 0.25, 0.97);
    vec3 col = mix(a, b, smoothstep(0.0, 0.33, t));
    col = mix(col, c, smoothstep(0.33, 0.66, t));
    col = mix(col, d, smoothstep(0.66, 0.9, t));
    return pow(mix(col, a, smoothstep(0.9, 1.0, t)), vec3(2.2));
  }
  void main() {
    float around = atan(vLocal.x, vLocal.z + 0.0001) / 6.2831853 + vLocal.y * 1.3;
    vec3 col = mix(accent(around + uTime * 0.05), uTint, 0.35);
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    col *= uPower * (0.75 + 0.45 * (1.0 - facing));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const FACE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uPower;
  uniform float uTime;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    // a faint scanline shimmer, like light on a screen
    float scan = 0.93 + 0.07 * sin(vLocal.y * 900.0 - uTime * 6.0);
    gl_FragColor = vec4(uColor * uPower * scan, 1.0);
    #include <colorspace_fragment>
  }
`;

interface MorphTarget {
  mesh: THREE.Mesh;
  index: Record<string, number>;
}

/**
 * Moves a node's children under a new child of it, so the children can be turned without touching
 * the node itself (which the animation mixer owns).
 */
function insertAim(node: THREE.Object3D | undefined, name: string): THREE.Object3D | null {
  if (!node) return null;
  const aim = new THREE.Object3D();
  aim.name = name;
  for (const child of [...node.children]) aim.add(child);
  node.add(aim);
  return aim;
}

export class CharacterRig {
  readonly root: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  /** The mood loops (Idle, Listen, Think, Talk, Error), all playing, weighted by the body's pose. */
  private poses = new Map<string, THREE.AnimationAction>();
  private poseWeights = new Map<string, number>();
  /** The weights when the pose last changed, and when: each fades from these to the new pose. */
  private fadeFrom = new Map<string, number>();
  private fadeStart = -Infinity;
  /** Gestures. Wave takes the body over for a moment; Nod and Shake are added on top of any pose. */
  private gestures = new Map<string, THREE.AnimationAction>();
  private takeover: { action: THREE.AnimationAction; until: number } | null = null;
  private takeoverWeight = 0;

  /** The pose the body holds, and the mood waiting to be shown (see ENTER_DELAY and MIN_DWELL). */
  private body: { mood: Mood; since: number } = { mood: 'idle', since: 0 };
  private wanted: { mood: Mood; since: number } = { mood: 'idle', since: 0 };

  private hips: THREE.Object3D | null;
  private neckAim: THREE.Object3D | null;
  private headAim: THREE.Object3D | null;
  private halo: THREE.Object3D | null;
  private eyes: MorphTarget[] = [];
  private mouth: MorphTarget | null = null;

  private glow: THREE.ShaderMaterial;
  private face: THREE.ShaderMaterial;
  private faceColor = FACE_COLOR.idle.clone();
  private glowTint = GLOW_TINT.idle.clone();

  private time = 0;
  /** Where the head points, -1..1 of its range, moved by a critically damped spring. */
  private aim = { x: 0, y: 0, vx: 0, vy: 0 };
  /** Where the eyes point, -1..1, relative to the head. */
  private gaze = { x: 0, y: 0 };
  private saccade = { x: 0, y: 0, next: 1.5 };
  private blink = { value: 0, next: 2.5, start: -1, double: false };
  private expression = new Map<string, number>();
  private visemes = new Map<Viseme, number>(VISEMES.map((v) => [v, 0]));
  private happyUntil = 0;
  private mood: Mood = 'idle';
  private e = new THREE.Euler();

  constructor(gltf: GLTF) {
    this.root = gltf.scene.clone(true);
    this.root.name = 'AveronAI';
    // Head tracking turns these two, never the animated Neck and Head: the animation mixer skips
    // writing a joint whose clip value hasn't changed since the last frame, so a turn applied to
    // the joint itself would be added again and again, and the head would drift on its own.
    this.neckAim = insertAim(this.root.getObjectByName('Neck'), 'NeckAim');
    this.headAim = insertAim(this.root.getObjectByName('Head'), 'HeadAim');
    this.hips = this.root.getObjectByName('Hips') ?? null;
    this.halo = this.root.getObjectByName('Halo') ?? null;

    this.mixer = new THREE.AnimationMixer(this.root);
    for (const clip of gltf.animations) {
      if (ADDITIVE_CUES.has(clip.name)) {
        // only the neck and head, as movement relative to the clip's first (resting) frame
        const additive = THREE.AnimationUtils.makeClipAdditive(clip.clone());
        additive.tracks = additive.tracks.filter((track) => /^(Neck|Head)\./.test(track.name));
        const action = this.mixer.clipAction(additive, undefined, THREE.AdditiveAnimationBlendMode);
        action.setLoop(THREE.LoopOnce, 1);
        this.gestures.set(clip.name, action);
      } else if (Object.values(CUE_CLIP).includes(clip.name)) {
        const action = this.mixer.clipAction(clip);
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        this.gestures.set(clip.name, action);
      } else {
        const action = this.mixer.clipAction(clip);
        action.play();
        action.setEffectiveWeight(clip.name === 'Idle' ? 1 : 0);
        this.poses.set(clip.name, action);
        this.poseWeights.set(clip.name, clip.name === 'Idle' ? 1 : 0);
      }
    }

    this.glow = new THREE.ShaderMaterial({
      name: 'Glow',
      vertexShader: GLOW_VERTEX,
      fragmentShader: GLOW_FRAGMENT,
      uniforms: { uTint: { value: this.glowTint }, uTime: { value: 0 }, uPower: { value: 1.05 } },
      // exact brand colours: not tone mapped
      toneMapped: false,
    });
    this.face = new THREE.ShaderMaterial({
      name: 'FaceGlow',
      vertexShader: GLOW_VERTEX,
      fragmentShader: FACE_FRAGMENT,
      uniforms: { uColor: { value: this.faceColor }, uPower: { value: 1.3 }, uTime: { value: 0 } },
      // exact brand colours: not tone mapped
      toneMapped: false,
    });

    this.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.Material;
      if (material.name === 'Glow') mesh.material = this.glow;
      else if (material.name === 'FaceGlow') mesh.material = this.face;
      if (mesh.morphTargetDictionary) {
        const target = { mesh, index: mesh.morphTargetDictionary };
        if ('blink' in target.index) this.eyes.push(target);
        else if ('viseme_aa' in target.index) this.mouth = target;
      }
      // the face sits a hair above the visor: draw it after, never hidden by it
      if (material.name === 'FaceGlow') mesh.renderOrder = 2;
    });
  }

  private setMorph(target: MorphTarget | null, name: string, value: number) {
    if (!target) return;
    const i = target.index[name];
    if (i !== undefined && target.mesh.morphTargetInfluences) target.mesh.morphTargetInfluences[i] = value;
  }

  private playGesture(cue: Cue) {
    const name = CUE_CLIP[cue];
    const action = this.gestures.get(name);
    if (!action) return;
    if (ADDITIVE_CUES.has(name)) {
      // starts and ends at no movement, so it needs no fading
      action.reset().setEffectiveWeight(1).play();
      return;
    }
    this.takeover?.action.stop();
    action.reset().play();
    action.setEffectiveWeight(0);
    this.takeover = { action, until: this.time + action.getClip().duration };
  }

  update(dt: number, input: RigInput) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const t = this.time;
    const { mood, still } = input;
    this.mood = mood;

    // gestures asked for by the conversation; with reduced motion only the face answers
    while (dock.cues.length) {
      const cue = dock.cues.shift()!;
      if (cue === 'wave') this.happyUntil = t + 2.2;
      if (!still) this.playGesture(cue);
    }

    this.updateBody(dt, mood, still);
    this.mixer.update(still ? 0 : dt);

    // a gentle hover, and the halo turning
    if (this.hips) this.hips.position.y = still ? 0 : Math.sin(t * 1.1) * 0.008;
    if (this.halo && !still) this.halo.rotateZ(dt * (mood === 'thinking' ? 1.2 : 0.4));

    this.updateAim(dt, input);
    this.updateFace(dt, mood);
    this.updateColors(dt, mood);
  }

  /** Picks the body's pose for the mood (lagging behind it, see ENTER_DELAY) and cross-fades to it. */
  private updateBody(dt: number, mood: Mood, still: boolean) {
    const t = this.time;
    if (still) {
      this.body = { mood: 'idle', since: t };
    } else {
      if (mood !== this.wanted.mood) this.wanted = { mood, since: t };
      const next = this.wanted.mood;
      const waited = t - this.wanted.since >= ENTER_DELAY[next];
      const held = t - this.body.since >= MIN_DWELL || next === 'error';
      if (next !== this.body.mood && waited && held) {
        this.body = { mood: next, since: t };
        // fade from wherever the weights are now (even mid-fade) to the new pose
        this.fadeFrom = new Map(this.poseWeights);
        this.fadeStart = t;
      }
    }

    if (this.takeover) {
      const ending = t > this.takeover.until - 0.35;
      this.takeoverWeight = approach(this.takeoverWeight, ending ? 0 : 1, 9, dt);
      this.takeover.action.setEffectiveWeight(this.takeoverWeight);
      if (ending && this.takeoverWeight < 0.01) {
        this.takeover.action.stop();
        this.takeover = null;
        this.takeoverWeight = 0;
      }
    }

    const target = BASE_CLIP[this.body.mood];
    const x = THREE.MathUtils.clamp((t - this.fadeStart) / POSE_FADE, 0, 1);
    const eased = x * x * (3 - 2 * x);
    for (const [name, action] of this.poses) {
      const goal = name === target ? 1 : 0;
      const from = this.fadeFrom.get(name) ?? goal;
      const w = still ? goal : from + (goal - from) * eased;
      this.poseWeights.set(name, w);
      action.timeScale = still ? 0 : 1;
      action.setEffectiveWeight(w * (1 - this.takeoverWeight));
    }
  }

  /** Turns the head toward the visitor's pointer (or where the mood looks), with the eyes leading. */
  private updateAim(dt: number, { pointer, mood, still, framing }: RigInput) {
    const t = this.time;
    let tx = 0;
    let ty = 0;
    if (!still) {
      if (pointer) {
        // follows a moving pointer; after a couple of seconds of stillness it relaxes toward the visitor
        const presence = pointer.idle < 2 ? 1 : Math.max(0.3, 1 - (pointer.idle - 2) / 3);
        const k = FOLLOW[mood] * presence * (framing === 'bubble' ? 0.55 : 1);
        tx = THREE.MathUtils.clamp(pointer.x, -1, 1) * k;
        ty = THREE.MathUtils.clamp(pointer.y, -1, 1) * k;
      }
      tx = THREE.MathUtils.clamp(tx + MOOD_AIM[mood][0], -1, 1);
      ty = THREE.MathUtils.clamp(ty + MOOD_AIM[mood][1], -1, 1);
    }

    // a critically damped spring: eases in and out, never overshoots or jitters
    const w = 5.5;
    const a = this.aim;
    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      a.vx += (w * w * (tx - a.x) - 2 * w * a.vx) * h;
      a.vy += (w * w * (ty - a.y) - 2 * w * a.vy) * h;
      a.x += a.vx * h;
      a.y += a.vy * h;
    }
    // set, not added: these nodes belong to no animation, so nothing can build up
    const yaw = a.x * MAX_YAW;
    const pitch = -a.y * MAX_PITCH;
    this.neckAim?.quaternion.setFromEuler(this.e.set(pitch * 0.4, yaw * 0.4, 0));
    this.headAim?.quaternion.setFromEuler(this.e.set(pitch * 0.6, yaw * 0.6, 0));

    // the eyes get there first, then settle as the head catches up; small saccades move only the eyes
    if (!still && t > this.saccade.next) {
      const settled = Math.abs(a.vx) + Math.abs(a.vy) < 0.15;
      this.saccade.x = settled ? (Math.random() - 0.5) * 0.24 : 0;
      this.saccade.y = settled ? (Math.random() - 0.5) * 0.14 : 0;
      this.saccade.next = t + 1 + Math.random() * 2.5;
    }
    const gx = THREE.MathUtils.clamp((tx - a.x) * 1.6 + tx * 0.35 + this.saccade.x, -1, 1);
    const gy = THREE.MathUtils.clamp((ty - a.y) * 1.6 + ty * 0.35 + this.saccade.y, -1, 1);
    this.gaze.x = approach(this.gaze.x, gx, 14, dt);
    this.gaze.y = approach(this.gaze.y, gy, 14, dt);
  }

  private updateFace(dt: number, mood: Mood) {
    const t = this.time;
    // blinking: every 2-6 s, sometimes twice; slower while thinking
    if (this.blink.start < 0 && t > this.blink.next) {
      this.blink.start = t;
      this.blink.double = Math.random() < 0.2;
    }
    if (this.blink.start >= 0) {
      const p = (t - this.blink.start) / 0.16;
      this.blink.value = p < 0 ? 0 : p < 0.5 ? p * 2 : Math.max(0, 2 - p * 2);
      if (p >= 1) {
        if (this.blink.double) {
          this.blink.double = false;
          this.blink.start = t + 0.08;
        } else {
          this.blink.start = -1;
          this.blink.next = t + (mood === 'thinking' ? 3.5 : 2) + Math.random() * 4;
        }
      }
    }

    // expressions ease toward the mood's; a greeting smiles wide
    const goal: Expression = { ...EXPRESSION[mood] };
    if (t < this.happyUntil) Object.assign(goal, { happy: 0.9, smile: 0.8, wide: 0 });
    for (const key of ['happy', 'wide', 'sad', 'focus', 'smile', 'frown', 'lookUp', 'lookLeft'] as const) {
      this.expression.set(key, approach(this.expression.get(key) ?? 0, goal[key] ?? 0, 5, dt));
    }
    const ex = (k: string) => this.expression.get(k) ?? 0;
    const open = 1 - this.blink.value;

    const gx = THREE.MathUtils.clamp(this.gaze.x + ex('lookLeft'), -1, 1);
    const gy = THREE.MathUtils.clamp(this.gaze.y + ex('lookUp'), -1, 1);
    for (const eye of this.eyes) {
      this.setMorph(eye, 'blink', this.blink.value);
      this.setMorph(eye, 'happy', ex('happy') * open);
      this.setMorph(eye, 'wide', ex('wide') * open);
      this.setMorph(eye, 'sad', ex('sad') * open);
      this.setMorph(eye, 'focus', ex('focus') * open);
      // the pointer to the viewer's right is the character's left
      this.setMorph(eye, 'lookLeft', Math.max(0, gx) * 0.9 * open);
      this.setMorph(eye, 'lookRight', Math.max(0, -gx) * 0.9 * open);
      this.setMorph(eye, 'lookUp', Math.max(0, gy) * 0.8 * open);
      this.setMorph(eye, 'lookDown', Math.max(0, -gy) * 0.8 * open);
    }

    // mouth: the sound being spoken, blended quickly into the next
    const { viseme } = lipSync.sample();
    let speech = 0;
    for (const v of VISEMES) {
      const goalWeight = v === viseme && v !== 'sil' ? 1 : 0;
      const w = approach(this.visemes.get(v) ?? 0, goalWeight, goalWeight ? 28 : 18, dt);
      this.visemes.set(v, w);
      speech = Math.max(speech, w);
      this.setMorph(this.mouth, `viseme_${v}`, w);
    }
    this.setMorph(this.mouth, 'smile', ex('smile') * (1 - speech * 0.6));
    this.setMorph(this.mouth, 'frown', ex('frown') * (1 - speech * 0.6));
    this.face.uniforms.uPower.value = 1.3 + speech * 0.3;
  }

  private updateColors(dt: number, mood: Mood) {
    const k = 1 - Math.exp(-4 * dt);
    this.faceColor.lerp(FACE_COLOR[mood], k);
    this.glowTint.lerp(GLOW_TINT[mood], k);
    const t = this.time;
    const pulse = mood === 'thinking' ? 0.35 * (0.5 + 0.5 * Math.sin(t * 3.2)) : mood === 'error' ? 0.2 * (0.5 + 0.5 * Math.sin(t * 5)) : 0;
    this.glow.uniforms.uPower.value = 1.05 + pulse;
    this.glow.uniforms.uTime.value = t;
    this.face.uniforms.uTime.value = t;
  }

  /** The pose the body holds right now (it lags the mood a little). */
  get bodyMood(): Mood {
    return this.body.mood;
  }

  /** For checking poses: holds a clip at `time` seconds with every procedural layer off. */
  pose(clip: string, time: number) {
    for (const [name, action] of [...this.poses, ...this.gestures]) {
      action.play();
      action.setEffectiveWeight(name === clip && !ADDITIVE_CUES.has(name) ? 1 : 0);
      action.time = name === clip ? time : 0;
      action.paused = true;
    }
    this.neckAim?.quaternion.identity();
    this.headAim?.quaternion.identity();
    this.mixer.update(0);
  }

  get currentMood(): Mood {
    return this.mood;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.glow.dispose();
    this.face.dispose();
  }
}
