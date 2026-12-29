import { useEffect, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  OrthographicCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import atmosphere from "../../assets/skillroom/particle-atmosphere.svg";
import corona from "../../assets/skillroom/particle-corona.svg";
import orbitMarks from "../../assets/skillroom/particle-orbit-marks.svg";

// One world unit equals one pixel of the 940x540 design frame.
const FRAME_WIDTH = 940;
const FRAME_HEIGHT = 540;
const SPHERE_RADIUS = 194;
const SHELL_COUNT = 760;
const DUST_COUNT = 84;
const GATHERING_COUNT = 96;
const MAX_PIXEL_RATIO = 2;
// Frame shown when the user prefers reduced motion.
const STILL_TIME = 2;

/** What Claude is doing, told by the color and motion of the sphere. */
export type SphereMood = "idle" | "thinking" | "waiting" | "done" | "failed";

type MoodLook = {
  // Null keeps the violet of the design.
  tint: [r: number, g: number, b: number] | null;
  // How strongly waves run over the sphere, and how much faster time passes.
  energy: number;
};

const BLUE: [r: number, g: number, b: number] = [0.2, 0.52, 1];
const MOOD_LOOKS: Record<SphereMood, MoodLook> = {
  idle: { tint: null, energy: 0 },
  thinking: { tint: BLUE, energy: 1 },
  waiting: { tint: BLUE, energy: 0 },
  done: { tint: [0.16, 0.86, 0.5], energy: 0 },
  failed: { tint: [1, 0.24, 0.3], energy: 0 },
};
const THINKING_SPEEDUP = 2.2;
// Time constant of the fades: they look finished after about three of these.
const FADE_SECONDS = 0.5;
// The sphere swells once when a run ends.
const SWELL_SECONDS = 1.8;
// Keeps the motion continuous after the window was hidden.
const MAX_FRAME_SECONDS = 0.1;

const COMMON_GLSL = /* glsl */ `
  uniform float uTime;
  uniform float uPixelsPerUnit;
  uniform vec3 uTint;
  uniform float uTintAmount;
  uniform float uEnergy;
  uniform float uSwell;
  attribute vec4 aSeed;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vDiameter;

  const float TAU = 6.28318530718;
  const float RADIUS = ${SPHERE_RADIUS.toFixed(1)};
  // Motion in the design loops every 10 seconds.
  const float LOOP = 10.0;

  const vec3 INDIGO = vec3(0.314, 0.243, 0.514);
  const vec3 PURPLE = vec3(0.463, 0.329, 0.741);
  const vec3 VIOLET = vec3(0.655, 0.518, 0.988);
  const vec3 LILAC = vec3(0.761, 0.682, 1.0);
  const vec3 WHITE = vec3(0.949, 0.898, 1.0);
  const vec3 CYAN = vec3(0.659, 0.914, 0.937);

  mat2 rotate(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, s, -s, c);
  }

  // Keeps light and dark particles apart so the sphere stays round.
  vec3 tinted(vec3 color) {
    float light = dot(color, vec3(0.3, 0.55, 0.15));
    vec3 target = mix(uTint * (0.35 + light), vec3(1.0), smoothstep(0.7, 1.0, light) * 0.55);
    return mix(color, target, uTintAmount);
  }

  void emit(vec3 p, float diameter) {
    vColor = tinted(vColor);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    vDiameter = diameter * uPixelsPerUnit;
    // Leave a one pixel margin on each side for the antialiased edge.
    gl_PointSize = vDiameter + 2.0;
  }
`;

const SHELL_VERTEX = /* glsl */ `
  ${COMMON_GLSL}
  void main() {
    float phase = uTime / LOOP * TAU;
    vec3 p = position * (1.0 + 0.0115 * (1.0 - cos(phase)));
    p *= 1.0 + 0.012 * sin(phase + aSeed.x * TAU);
    // While thinking, waves of light run from pole to pole.
    vec3 dir = position / RADIUS;
    float wave = sin(dir.y * 7.0 + dir.x * 2.5 - uTime * 1.9);
    float crest = uEnergy * smoothstep(0.35, 1.0, wave);
    p *= 1.0 + 0.055 * uEnergy * wave + 0.09 * uSwell;
    p.xz *= rotate(uTime * 0.12 + uEnergy * 0.35 * sin(dir.y * 3.0 + phase));
    p.yz *= rotate(0.32);
    p.xy *= rotate(0.105 * sin(phase));

    vec2 n = p.xy / RADIUS;
    float facing = p.z / RADIUS;
    float front = smoothstep(-0.12, 0.12, facing);

    vec3 lit = mix(VIOLET, LILAC, smoothstep(0.15, 0.6, facing));
    lit = mix(lit, WHITE, smoothstep(0.55, 0.9, facing + aSeed.y * 0.25));
    float cool = smoothstep(0.35, 0.85, n.x * 0.85 - n.y * 0.45 + (aSeed.z - 0.5) * 0.35);
    lit = mix(lit, CYAN, cool);
    vec3 shaded = mix(INDIGO, PURPLE, step(0.76, aSeed.y));

    vColor = mix(shaded, lit, front);
    vAlpha = mix(0.6, 0.93, front) * (0.85 + 0.15 * sin(phase * 2.0 + aSeed.w * TAU));

    float size = mix(1.5, 2.8, aSeed.x) + step(0.94, aSeed.w) * 1.6;
    vColor = mix(vColor, WHITE, crest * front * 0.5);
    vAlpha = min(vAlpha + 0.3 * crest, 1.0);
    size *= 1.0 + 0.7 * crest + 0.35 * uSwell;
    emit(p, size * mix(0.85, 1.0 + 0.45 * max(facing, 0.0), front));
  }
`;

const DUST_VERTEX = /* glsl */ `
  ${COMMON_GLSL}
  void main() {
    float phase = uTime / LOOP * TAU;
    vec3 p = position;
    p.xy *= rotate(0.03 * sin(phase + aSeed.x * TAU));
    p.xy += 4.0 * vec2(sin(phase + aSeed.y * TAU), cos(phase + aSeed.z * TAU));
    vColor = aSeed.w > 0.9 ? CYAN : (aSeed.w > 0.6 ? VIOLET : PURPLE);
    vAlpha = 0.49 * (0.75 + 0.25 * sin(phase + aSeed.x * TAU));
    emit(p, mix(1.2, 2.8, aSeed.y));
  }
`;

// Particles that spiral in from the outer field and settle on the shell.
const GATHERING_VERTEX = /* glsl */ `
  ${COMMON_GLSL}
  void main() {
    float progress = fract(uTime / LOOP + aSeed.x);
    float eased = progress * progress * (3.0 - 2.0 * progress);
    float reach = mix(1.35 + aSeed.y * 0.75, 1.0, eased);
    vec3 p = position * reach;
    p.xz *= rotate((1.0 - eased) * 1.6 + uTime * 0.12);
    p.x *= mix(1.25, 1.0, eased);
    p.y *= mix(0.85, 1.0, eased);
    vColor = aSeed.z > 0.55 ? LILAC : (aSeed.z > 0.25 ? CYAN : WHITE);
    vAlpha = 0.85 * smoothstep(0.0, 0.2, progress) * (1.0 - smoothstep(0.85, 1.0, progress));
    emit(p, mix(1.3, 3.5, aSeed.w));
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vDiameter;
  void main() {
    // Most particles are only a few pixels wide, so antialias in pixel units.
    float d = length(gl_PointCoord - 0.5) * (vDiameter + 2.0);
    float coverage = clamp(vDiameter * 0.5 - d + 0.5, 0.0, 1.0);
    if (coverage <= 0.0) discard;
    gl_FragColor = vec4(vColor, vAlpha * coverage);
  }
`;

// Deterministic PRNG so the composition is the same on every launch.
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Position = [x: number, y: number, z: number];

function createGeometry(
  count: number,
  random: () => number,
  place: (index: number) => Position,
): BufferGeometry {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    positions.set(place(i), i * 3);
    seeds.set([random(), random(), random(), random()], i * 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new BufferAttribute(seeds, 4));
  return geometry;
}

function fibonacciPoint(index: number, count: number, radius: number): Position {
  const y = 1 - (2 * (index + 0.5)) / count;
  const ring = Math.sqrt(1 - y * y);
  const theta = index * Math.PI * (3 - Math.sqrt(5));
  return [
    Math.cos(theta) * ring * radius,
    y * radius,
    Math.sin(theta) * ring * radius,
  ];
}

type SphereScene = {
  setMood: (mood: SphereMood) => void;
  dispose: () => void;
};

function startScene(host: HTMLElement, initialMood: SphereMood): SphereScene {
  const renderer = new WebGLRenderer({ alpha: true, antialias: false });
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  const camera = new OrthographicCamera(
    -FRAME_WIDTH / 2,
    FRAME_WIDTH / 2,
    FRAME_HEIGHT / 2,
    -FRAME_HEIGHT / 2,
    -1000,
    1000,
  );
  let mood = initialMood;
  let look = MOOD_LOOKS[mood];
  let swellAge = SWELL_SECONDS;
  let lastFrame = performance.now();
  const uniforms = {
    uTime: { value: STILL_TIME },
    uPixelsPerUnit: { value: 1 },
    uTint: { value: new Vector3(...(look.tint ?? BLUE)) },
    uTintAmount: { value: look.tint ? 1 : 0 },
    uEnergy: { value: look.energy },
    uSwell: { value: 0 },
  };
  const targetTint = uniforms.uTint.value.clone();
  const random = createRandom(7);

  const layers: Array<[BufferGeometry, string]> = [
    [
      createGeometry(DUST_COUNT, random, () => {
        const angle = random() * Math.PI * 2;
        const reach = 1.08 + Math.pow(random(), 1.6) * 0.8;
        return [
          Math.cos(angle) * SPHERE_RADIUS * reach,
          Math.sin(angle) * SPHERE_RADIUS * Math.min(reach, 1.32),
          0,
        ];
      }),
      DUST_VERTEX,
    ],
    [
      createGeometry(SHELL_COUNT, random, (i) =>
        fibonacciPoint(
          i,
          SHELL_COUNT,
          SPHERE_RADIUS * (0.985 + random() * 0.03),
        ),
      ),
      SHELL_VERTEX,
    ],
    [
      createGeometry(GATHERING_COUNT, random, (i) =>
        fibonacciPoint(i, GATHERING_COUNT, SPHERE_RADIUS),
      ),
      GATHERING_VERTEX,
    ],
  ];

  const points = layers.map(([geometry, vertexShader], order) => {
    const material = new ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: NormalBlending,
    });
    const object = new Points(geometry, material);
    object.renderOrder = order;
    object.frustumCulled = false;
    scene.add(object);
    return object;
  });

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const render = (milliseconds: number) => {
    const still = reducedMotion.matches;
    const elapsed = Math.min(
      Math.max(milliseconds - lastFrame, 0) / 1000,
      MAX_FRAME_SECONDS,
    );
    lastFrame = milliseconds;

    const fade = still ? 1 : 1 - Math.exp(-elapsed / FADE_SECONDS);
    const { uTime, uTint, uTintAmount, uEnergy, uSwell } = uniforms;
    uTint.value.lerp(targetTint, fade);
    uTintAmount.value += ((look.tint ? 1 : 0) - uTintAmount.value) * fade;
    uEnergy.value += ((still ? 0 : look.energy) - uEnergy.value) * fade;

    // Added up rather than read from the clock, so that changing the speed
    // does not make the particles jump.
    if (still) uTime.value = STILL_TIME;
    else uTime.value += elapsed * (1 + THINKING_SPEEDUP * uEnergy.value);

    swellAge = still ? SWELL_SECONDS : swellAge + elapsed;
    const swell = Math.min(swellAge / SWELL_SECONDS, 1);
    uSwell.value = Math.sin(Math.PI * Math.sqrt(swell)) ** 2;
    renderer.render(scene, camera);
  };

  const applyMotionPreference = () => {
    renderer.setAnimationLoop(reducedMotion.matches ? null : render);
    render(performance.now());
  };

  const resize = () => {
    const { clientWidth, clientHeight } = host;
    if (clientWidth === 0 || clientHeight === 0) return;
    const pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(clientWidth, clientHeight);
    uniforms.uPixelsPerUnit.value = (clientWidth / FRAME_WIDTH) * pixelRatio;
    render(performance.now());
  };

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  reducedMotion.addEventListener("change", applyMotionPreference);
  resize();
  applyMotionPreference();

  const setMood = (next: SphereMood) => {
    if (next === mood) return;
    const ended = next === "done" || next === "failed";
    if (ended && mood !== "idle") swellAge = 0;
    mood = next;
    look = MOOD_LOOKS[next];
    if (look.tint) targetTint.set(...look.tint);
    // Coming from violet there is no earlier tint to fade from.
    if (uniforms.uTintAmount.value < 0.02) uniforms.uTint.value.copy(targetTint);
    if (reducedMotion.matches) render(performance.now());
  };

  const dispose = () => {
    observer.disconnect();
    reducedMotion.removeEventListener("change", applyMotionPreference);
    renderer.setAnimationLoop(null);
    for (const object of points) {
      object.geometry.dispose();
      object.material.dispose();
    }
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };

  return { setMood, dispose };
}

// Thinking and waiting share the blue one.
const GLOWS: Array<{ color: string; moods: SphereMood[] }> = [
  { color: "blue", moods: ["thinking", "waiting"] },
  { color: "green", moods: ["done"] },
  { color: "red", moods: ["failed"] },
];

export default function ParticleSphere({ mood }: { mood: SphereMood }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SphereScene | null>(null);
  const moodRef = useRef(mood);

  useEffect(() => {
    moodRef.current = mood;
    sceneRef.current?.setMood(mood);
  }, [mood]);

  useEffect(() => {
    if (!hostRef.current) return;
    try {
      const scene = startScene(hostRef.current, moodRef.current);
      sceneRef.current = scene;
      return () => {
        sceneRef.current = null;
        scene.dispose();
      };
    } catch (e) {
      // Decorative only: without WebGL the static glow below still renders.
      console.warn("particle sphere disabled", e);
    }
  }, []);

  return (
    <div className="particle-sphere" data-mood={mood} aria-hidden>
      <img className="particle-atmosphere" src={atmosphere} alt="" />
      <img className="particle-corona" src={corona} alt="" />
      <img className="particle-orbit" src={orbitMarks} alt="" />
      {/* Gradients cannot fade into each other, so each color has its own. */}
      {GLOWS.map(({ color, moods }) => (
        <div
          key={color}
          className={`particle-glow particle-glow-${color}`}
          data-active={moods.includes(mood) || undefined}
        />
      ))}
      <div ref={hostRef} className="particle-canvas" />
    </div>
  );
}
