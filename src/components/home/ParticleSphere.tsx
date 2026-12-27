import { useEffect, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  OrthographicCamera,
  Points,
  Scene,
  ShaderMaterial,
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

const COMMON_GLSL = /* glsl */ `
  uniform float uTime;
  uniform float uPixelsPerUnit;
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

  void emit(vec3 p, float diameter) {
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
    p.xz *= rotate(uTime * 0.12);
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

function startScene(host: HTMLElement): () => void {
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
  const uniforms = { uTime: { value: 0 }, uPixelsPerUnit: { value: 1 } };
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
    uniforms.uTime.value = reducedMotion.matches
      ? STILL_TIME
      : milliseconds / 1000;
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

  return () => {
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
}

export default function ParticleSphere() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    try {
      return startScene(hostRef.current);
    } catch (e) {
      // Decorative only: without WebGL the static glow below still renders.
      console.warn("particle sphere disabled", e);
    }
  }, []);

  return (
    <div className="particle-sphere" aria-hidden>
      <img className="particle-atmosphere" src={atmosphere} alt="" />
      <img className="particle-corona" src={corona} alt="" />
      <img className="particle-orbit" src={orbitMarks} alt="" />
      <div ref={hostRef} className="particle-canvas" />
    </div>
  );
}
