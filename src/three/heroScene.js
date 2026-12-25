import * as THREE from 'three';

/* ==========================================================================
   PhishGuard — hero "link observatory"
   A procedural, fully offline Three.js scene: dark metallic globe with a
   shader dot-matrix and atmosphere, connecting arcs with travelling packets,
   tilted orbit rings, and a shader radar disc sweeping beneath it all.
   ========================================================================== */

const TAU = Math.PI * 2;
const GLOBE_Y = 0.62;
const RADAR_Y = -1.7;
const RADAR_RADIUS = 2.8;

const PALETTE = {
  mint: '#5fe3b3',
  lime: '#c7f45d',
  blue: '#8fc7ff',
  amber: '#ffc55c',
  coral: '#ff6b5f',
  ink: '#eef5ea',
};

const GLOBE_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec2 vUv;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    vUv = uv;
    gl_Position = projectionMatrix * mv;
  }
`;

const GLOBE_FRAGMENT = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uRim;
  uniform vec3 uSpec;
  uniform vec3 uLight;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec2 vUv;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 2.7);

    vec3 l = normalize(uLight);
    float diffuse = clamp(dot(n, l), 0.0, 1.0);
    float spec = pow(clamp(dot(reflect(-l, n), v), 0.0, 1.0), 38.0);

    // Faint lat/long instrument grid from the sphere UVs.
    float lon = abs(fract(vUv.x * 18.0 + 0.5) - 0.5);
    float lat = abs(fract(vUv.y * 9.0 + 0.5) - 0.5);
    float lineLon = 1.0 - smoothstep(0.0, 0.035, lon);
    float lineLat = 1.0 - smoothstep(0.0, 0.045, lat);
    float grid = max(lineLon, lineLat);

    vec3 base = mix(uDeep, uMid, 0.22 + 0.78 * diffuse);
    vec3 col = base;
    col += uRim * grid * (0.065 + 0.2 * fresnel + 0.075 * diffuse);
    col += uRim * fresnel * 0.8;
    col += uSpec * spec * 0.8;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ATMO_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const ATMO_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    // Back-side shell: bright where it hugs the globe, fading outward.
    float facing = clamp(0.72 - dot(normalize(vNormal), normalize(vView)), 0.0, 2.0);
    float intensity = pow(facing, 4.2) * 0.5;
    gl_FragColor = vec4(uColor * intensity, 1.0);
    #include <colorspace_fragment>
  }
`;

const RADAR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RADAR_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorAlert;
  varying vec2 vUv;

  float ringLine(float r, float target, float width) {
    return 1.0 - smoothstep(0.0, width, abs(r - target));
  }

  float blipCore(vec2 p, vec2 c, float pulse) {
    float d = length(p - c);
    float core = 1.0 - smoothstep(0.014, 0.028, d);
    float halo = (1.0 - smoothstep(0.0, 0.085, d)) * 0.3;
    float ripple = 1.0 - smoothstep(0.0, 0.014, abs(d - (0.062 + pulse * 0.036)));
    return core * 1.45 + halo + ripple * 0.2;
  }

  float sweepGlint(vec2 c, float sweep) {
    float a = atan(c.y, c.x);
    float d = mod(sweep - a, 6.28318530718);
    return exp(-d * 1.9);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.y, p.x);

    float sweep = mod(uTime * 0.82, 6.28318530718);
    float delta = mod(sweep - ang, 6.28318530718);
    float trail = exp(-delta * 2.25);
    float edge = exp(-delta * 36.0);

    float rings = ringLine(r, 0.305, 0.007) * 0.46
      + ringLine(r, 0.52, 0.007) * 0.36
      + ringLine(r, 0.735, 0.008) * 0.46
      + ringLine(r, 0.95, 0.014) * 0.95;

    float innerDisc = (1.0 - smoothstep(0.0, 0.305, r)) * 0.13;

    float crossLine = (1.0 - smoothstep(0.0, 0.006, abs(p.x)))
      + (1.0 - smoothstep(0.0, 0.006, abs(p.y)));
    float crossMask = smoothstep(0.28, 0.32, r) * (1.0 - smoothstep(0.9, 0.95, r));

    float haze = (1.0 - smoothstep(0.0, 0.96, r)) * 0.03;

    vec3 col = uColorA * (rings + crossLine * crossMask * 0.17 + haze + innerDisc);
    col += mix(uColorA, uColorB, 0.45) * (trail * 0.33);
    col += uColorB * (edge * 0.9);

    float pulse = 0.5 + 0.5 * sin(uTime * 2.1);
    vec2 b1 = vec2(0.37, 0.18);
    vec2 b2 = vec2(-0.33, 0.42);
    vec2 b3 = vec2(0.08, -0.56);
    vec2 b4 = vec2(-0.52, -0.27);

    float online = blipCore(p, b1, pulse) * (0.5 + 0.55 * sweepGlint(b1, sweep));
    online += blipCore(p, b2, pulse) * (0.44 + 0.55 * sweepGlint(b2, sweep));
    online += blipCore(p, b3, pulse) * (0.44 + 0.55 * sweepGlint(b3, sweep));
    col += mix(uColorA, uColorB, 0.25) * online;

    float alertGlow = (1.0 - smoothstep(0.0, 0.12, length(p - b4))) * 0.24;
    col += uColorAlert * (blipCore(p, b4, pulse) * (0.62 + 0.55 * sweepGlint(b4, sweep)) + alertGlow);

    col *= 1.0 - smoothstep(0.972, 1.0, r);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomUnitVector(rand) {
  const z = rand() * 2 - 1;
  const phi = rand() * TAU;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return new THREE.Vector3(Math.cos(phi) * r, z, Math.sin(phi) * r);
}

function paintRadialTexture(size, stops) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, alpha] of stops) gradient.addColorStop(offset, `rgba(255, 255, 255, ${alpha})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeDotTexture() {
  return paintRadialTexture(64, [
    [0, 1],
    [0.34, 1],
    [0.5, 0.45],
    [0.78, 0.08],
    [1, 0],
  ]);
}

function makeGlowTexture() {
  return paintRadialTexture(128, [
    [0, 1],
    [0.14, 0.86],
    [0.34, 0.42],
    [0.62, 0.13],
    [1, 0],
  ]);
}

function createGlowSprite(texture, color, opacity, scale) {
  const material = new THREE.SpriteMaterial({
    map: texture,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(scale);
  return sprite;
}

function activateFallback(wrap, error) {
  wrap.classList.add('is-fallback');
  if (error) {
    console.warn('[PhishGuard] Hero WebGL scene unavailable — showing the static illustration.', error);
  }
  window.__app = {
    ...(window.__app ?? {}),
    renderer: null,
    hero: 'fallback',
    heroReady: true,
    heroFallback: true,
  };
}

/**
 * Builds the hero scene. Returns the shared `window.__app` handle, or null when
 * WebGL is unavailable and the SVG fallback is shown instead.
 */
export function initHeroScene() {
  const wrap = document.getElementById('hero-canvas-wrap');
  const canvas = document.getElementById('hero-canvas');
  if (!wrap || !canvas) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    activateFallback(wrap, error);
    return null;
  }

  try {
    return buildScene({ wrap, canvas, renderer });
  } catch (error) {
    try {
      renderer.dispose();
    } catch {
      // Nothing else to release if the context never finished initialising.
    }
    activateFallback(wrap, error);
    return null;
  }
}

function buildScene({ wrap, canvas, renderer }) {
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 80);
  const lookAtPoint = new THREE.Vector3(0, 0.16, 0);
  const cameraBase = new THREE.Vector3(0, 2.55, 10.8);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const rand = mulberry32(0x51a7c0de);
  const dotTex = makeDotTexture();
  const glowTex = makeGlowTexture();

  // ---------- Soft background glows ----------
  const halo = createGlowSprite(glowTex, PALETTE.mint, 0.2, 8.4);
  halo.position.set(0, GLOBE_Y - 0.05, -2.6);
  halo.material.depthTest = false;
  halo.renderOrder = -4;
  scene.add(halo);

  const haloWarm = createGlowSprite(glowTex, PALETTE.coral, 0.075, 4.6);
  haloWarm.position.set(1.7, -1.2, -1.8);
  haloWarm.material.depthTest = false;
  haloWarm.renderOrder = -3;
  scene.add(haloWarm);

  // ---------- Globe: shader sphere + atmosphere shell ----------
  const globe = new THREE.Group();
  globe.position.y = GLOBE_Y;
  scene.add(globe);

  const globeMaterial = new THREE.ShaderMaterial({
    vertexShader: GLOBE_VERTEX,
    fragmentShader: GLOBE_FRAGMENT,
    uniforms: {
      uDeep: { value: new THREE.Color('#030a08') },
      uMid: { value: new THREE.Color('#143c2c') },
      uRim: { value: new THREE.Color(PALETTE.mint) },
      uSpec: { value: new THREE.Color(PALETTE.ink) },
      uLight: { value: new THREE.Vector3(0.42, 0.68, 0.6).normalize() },
    },
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(1.56, 72, 54), globeMaterial);
  globe.add(core);

  const atmosphereMaterial = new THREE.ShaderMaterial({
    vertexShader: ATMO_VERTEX,
    fragmentShader: ATMO_FRAGMENT,
    uniforms: { uColor: { value: new THREE.Color(PALETTE.mint) } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
    toneMapped: false,
  });
  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.92, 64, 48), atmosphereMaterial);
  globe.add(atmosphere);

  // ---------- Dot-matrix shell ----------
  const dotCount = 460;
  const dotPositions = new Float32Array(dotCount * 3);
  const dotColors = new Float32Array(dotCount * 3);
  const cMint = new THREE.Color(PALETTE.mint);
  const cLime = new THREE.Color(PALETTE.lime);
  const cBlue = new THREE.Color(PALETTE.blue);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < dotCount; i += 1) {
    const y = 1 - (i / (dotCount - 1)) * 2;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i + 0.4;
    const radius = 1.58;
    dotPositions[i * 3] = Math.cos(theta) * ring * radius;
    dotPositions[i * 3 + 1] = y * radius;
    dotPositions[i * 3 + 2] = Math.sin(theta) * ring * radius;

    const pick = rand();
    let color;
    if (pick < 0.58) color = cMint.clone().multiplyScalar(0.38 + rand() * 0.32);
    else if (pick < 0.82) color = cLime.clone().multiplyScalar(0.55 + rand() * 0.5);
    else if (pick < 0.94) color = cBlue.clone().multiplyScalar(0.55 + rand() * 0.35);
    else color = new THREE.Color(PALETTE.ink).multiplyScalar(0.8);
    dotColors[i * 3] = color.r;
    dotColors[i * 3 + 1] = color.g;
    dotColors[i * 3 + 2] = color.b;
  }

  const dotsGeometry = new THREE.BufferGeometry();
  dotsGeometry.setAttribute('position', new THREE.BufferAttribute(dotPositions, 3));
  dotsGeometry.setAttribute('color', new THREE.BufferAttribute(dotColors, 3));
  const dots = new THREE.Points(
    dotsGeometry,
    new THREE.PointsMaterial({
      size: 0.115,
      map: dotTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      alphaTest: 0.02,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    }),
  );
  dots.position.y = GLOBE_Y;
  scene.add(dots);

  // ---------- Connecting arcs with travelling packets ----------
  const arcsGroup = new THREE.Group();
  arcsGroup.position.y = GLOBE_Y;
  scene.add(arcsGroup);

  const arcPalette = [
    PALETTE.mint,
    PALETTE.mint,
    PALETTE.lime,
    PALETTE.lime,
    PALETTE.blue,
    PALETTE.mint,
    PALETTE.blue,
    PALETTE.lime,
    PALETTE.amber,
  ];
  const packets = [];
  const nodes = [];

  let attempts = 0;
  for (let i = 0; i < arcPalette.length; i += 1) {
    let a;
    let b;
    let separation = 0;
    do {
      a = randomUnitVector(rand);
      b = randomUnitVector(rand);
      separation = a.angleTo(b);
      attempts += 1;
    } while ((separation < 0.7 || separation > 2.05) && attempts < 500);

    const lift = Math.min(0.6, 0.18 + separation * 0.16 + rand() * 0.1);
    const sinSeparation = Math.sin(separation);
    const points = [];
    for (let step = 0; step <= 28; step += 1) {
      const t = step / 28;
      const point = a
        .clone()
        .multiplyScalar(Math.sin((1 - t) * separation) / sinSeparation)
        .add(b.clone().multiplyScalar(Math.sin(t * separation) / sinSeparation))
        .normalize();
      const radius = 1.572 + Math.pow(Math.sin(Math.PI * t), 0.9) * lift;
      points.push(point.multiplyScalar(radius));
    }

    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const color = arcPalette[i];
    const isWarm = color === PALETTE.amber;

    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 72, isWarm ? 0.0135 : 0.0105, 5, false),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: isWarm ? 0.6 : 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    arcsGroup.add(tube);

    const packetTotal = i < 5 ? 2 : 1;
    for (let p = 0; p < packetTotal; p += 1) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      arcsGroup.add(sprite);
      packets.push({
        curve,
        sprite,
        speed: 0.052 + rand() * 0.06,
        offset: rand(),
        size: 0.26 + rand() * 0.12,
      });
    }

    for (const end of [a, b]) {
      const node = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color,
          transparent: true,
          opacity: 0.7,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      node.position.copy(end).multiplyScalar(1.59);
      node.scale.setScalar(0.27);
      arcsGroup.add(node);
      nodes.push({ sprite: node, phase: rand() * TAU });
    }
  }

  // ---------- Orbit rings + orbiters ----------
  const rings = [];
  const ringDefs = [
    {
      radius: 2.0,
      tube: 0.006,
      color: PALETTE.mint,
      opacity: 0.42,
      tilt: [0.36, 0.46, 0.3],
      spin: 0.36,
      start: 0.7,
      orbiter: PALETTE.lime,
      orbiterSize: 0.062,
      ticks: 40,
    },
    {
      radius: 2.24,
      tube: 0.0055,
      color: PALETTE.blue,
      opacity: 0.3,
      tilt: [1.14, 0.12, 0.52],
      spin: -0.24,
      start: 2.4,
      orbiter: PALETTE.mint,
      orbiterSize: 0.052,
      ticks: 0,
    },
    {
      radius: 2.48,
      tube: 0.005,
      color: PALETTE.lime,
      opacity: 0.22,
      tilt: [-0.52, -0.74, -0.28],
      spin: 0.16,
      start: 4.2,
      orbiter: PALETTE.amber,
      orbiterSize: 0.05,
      ticks: 0,
    },
  ];

  for (const def of ringDefs) {
    const tilt = new THREE.Group();
    tilt.position.y = GLOBE_Y;
    tilt.rotation.set(...def.tilt);
    scene.add(tilt);

    const spin = new THREE.Group();
    tilt.add(spin);

    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(def.radius, def.tube, 6, 188),
      new THREE.MeshBasicMaterial({
        color: def.color,
        transparent: true,
        opacity: def.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    spin.add(torus);

    if (def.ticks) {
      const tickPositions = [];
      for (let i = 0; i < def.ticks; i += 1) {
        if (i % 5 === 4) continue;
        const angle = (i / def.ticks) * TAU;
        tickPositions.push(Math.cos(angle) * def.radius, Math.sin(angle) * def.radius, 0);
      }
      const tickGeometry = new THREE.BufferGeometry();
      tickGeometry.setAttribute('position', new THREE.Float32BufferAttribute(tickPositions, 3));
      spin.add(
        new THREE.Points(
          tickGeometry,
          new THREE.PointsMaterial({
            size: 0.06,
            map: dotTex,
            color: def.color,
            transparent: true,
            opacity: 0.55,
            alphaTest: 0.02,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            sizeAttenuation: true,
            toneMapped: false,
          }),
        ),
      );
    }

    const orbiter = new THREE.Group();
    orbiter.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(def.orbiterSize, 16, 12),
        new THREE.MeshBasicMaterial({ color: def.orbiter, toneMapped: false }),
      ),
      createGlowSprite(glowTex, def.orbiter, 0.75, 0.58),
    );
    orbiter.position.set(Math.cos(def.start) * def.radius, Math.sin(def.start) * def.radius, 0);
    spin.add(orbiter);

    rings.push({ spin, speed: def.spin });
  }

  // ---------- Radar disc, rim, ticks, blips ----------
  const radar = new THREE.Group();
  radar.position.y = RADAR_Y;
  scene.add(radar);

  const radarMaterial = new THREE.ShaderMaterial({
    vertexShader: RADAR_VERTEX,
    fragmentShader: RADAR_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(PALETTE.mint) },
      uColorB: { value: new THREE.Color(PALETTE.lime) },
      uColorAlert: { value: new THREE.Color(PALETTE.coral) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const radarDisc = new THREE.Mesh(new THREE.CircleGeometry(RADAR_RADIUS, 128), radarMaterial);
  radarDisc.rotation.x = -Math.PI / 2;
  radar.add(radarDisc);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(RADAR_RADIUS, 0.007, 6, 180),
    new THREE.MeshBasicMaterial({
      color: PALETTE.mint,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  rim.rotation.x = -Math.PI / 2;
  radar.add(rim);

  const tickPositions = [];
  for (let i = 0; i < 96; i += 1) {
    const angle = (i / 96) * TAU;
    const major = i % 8 === 0;
    const inner = RADAR_RADIUS + 0.06;
    const outer = inner + (major ? 0.2 : 0.085);
    tickPositions.push(Math.cos(angle) * inner, 0.002, Math.sin(angle) * inner);
    tickPositions.push(Math.cos(angle) * outer, 0.002, Math.sin(angle) * outer);
  }
  const radarTicksGeometry = new THREE.BufferGeometry();
  radarTicksGeometry.setAttribute('position', new THREE.Float32BufferAttribute(tickPositions, 3));
  radar.add(
    new THREE.LineSegments(
      radarTicksGeometry,
      new THREE.LineBasicMaterial({
        color: PALETTE.mint,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    ),
  );

  // Soft glow sprites sit on top of the shader blips. `p` is in the same
  // unit-disc coordinates as the radar shader; the disc is rotated -90° on X.
  const radarBlips = [
    { p: [-0.52, -0.27], color: PALETTE.coral, size: 0.98, opacity: 0.46, speed: 2.1, phase: 0 },
    { p: [0.37, 0.18], color: PALETTE.mint, size: 0.6, opacity: 0.26, speed: 2.1, phase: -0.9 },
    { p: [-0.33, 0.42], color: PALETTE.lime, size: 0.5, opacity: 0.2, speed: 2.1, phase: -1.6 },
  ].map((blip) => {
    const sprite = createGlowSprite(glowTex, blip.color, blip.opacity, blip.size);
    sprite.position.set(blip.p[0] * RADAR_RADIUS, 0.045, -blip.p[1] * RADAR_RADIUS);
    radar.add(sprite);
    return { ...blip, sprite };
  });

  // ---------- Dust motes ----------
  const dustCount = 240;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustColors = new Float32Array(dustCount * 3);
  const dustPalette = [
    new THREE.Color(PALETTE.mint),
    new THREE.Color(PALETTE.lime),
    new THREE.Color(PALETTE.blue),
    new THREE.Color(PALETTE.ink),
  ];
  for (let i = 0; i < dustCount; i += 1) {
    const angle = rand() * TAU;
    const radius = 2.6 + rand() * 4.6;
    const y = -2.4 + rand() * 6.4;
    dustPositions[i * 3] = Math.cos(angle) * radius;
    dustPositions[i * 3 + 1] = y;
    dustPositions[i * 3 + 2] = Math.sin(angle) * radius - 0.6;
    const color = dustPalette[Math.floor(rand() * dustPalette.length)]
      .clone()
      .multiplyScalar(0.35 + rand() * 0.55);
    dustColors[i * 3] = color.r;
    dustColors[i * 3 + 1] = color.g;
    dustColors[i * 3 + 2] = color.b;
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({
      size: 0.075,
      map: dotTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      alphaTest: 0.02,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    }),
  );
  scene.add(dust);

  // ---------- Runtime state ----------
  const pointer = { targetX: 0, targetY: 0, x: 0, y: 0 };
  let elapsed = 0;
  let rafId = 0;
  let running = false;
  let lastTime = 0;
  let inView = true;
  let disposed = false;

  function update(dt, t) {
    const ease = dt > 0 ? 1 - Math.exp(-dt * 3) : 0;
    pointer.x += (pointer.targetX - pointer.x) * ease;
    pointer.y += (pointer.targetY - pointer.y) * ease;

    camera.position.set(
      cameraBase.x + pointer.x * 0.95,
      cameraBase.y - pointer.y * 0.5,
      cameraBase.z,
    );
    camera.lookAt(lookAtPoint);

    globe.rotation.y = 0.45 + t * 0.03;
    dots.rotation.y = 0.15 + t * 0.062;
    arcsGroup.rotation.y = -0.35 + t * 0.044;

    radarMaterial.uniforms.uTime.value = t;

    for (const ring of rings) ring.spin.rotation.z = t * ring.speed;

    for (const packet of packets) {
      const u = (((packet.offset + t * packet.speed) % 1) + 1) % 1;
      packet.sprite.position.copy(packet.curve.getPointAt(u));
      const fade = Math.pow(Math.sin(Math.PI * u), 0.7);
      packet.sprite.material.opacity = fade;
      packet.sprite.scale.setScalar(packet.size * (0.72 + 0.38 * fade));
    }

    for (const node of nodes) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.4 + node.phase);
      node.sprite.material.opacity = 0.38 + 0.36 * pulse;
      node.sprite.scale.setScalar(0.22 + 0.08 * pulse);
    }

    for (const blip of radarBlips) {
      const pulse = 0.5 + 0.5 * Math.sin(t * blip.speed + blip.phase);
      blip.sprite.material.opacity = blip.opacity * (0.65 + 0.55 * pulse);
      blip.sprite.scale.setScalar(blip.size * (0.92 + 0.12 * pulse));
    }

    dust.rotation.y = t * 0.016;
    dust.position.y = Math.sin(t * 0.18) * 0.06;
    halo.material.opacity = 0.2 + Math.sin(t * 0.5) * 0.018;
    haloWarm.material.opacity = 0.075 + Math.sin(t * 0.7 + 1.2) * 0.012;
  }

  function shouldRun() {
    return !disposed && inView && !document.hidden && !reducedMotion.matches;
  }

  function renderStatic() {
    update(0, 0);
    renderer.render(scene, camera);
  }

  function resize() {
    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (!width || !height) return;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);

    camera.aspect = width / height;
    const verticalFov = THREE.MathUtils.degToRad(camera.fov);
    const fitWidth = camera.aspect < 0.9 ? 6.15 : 6.65;
    const fitHeight = 5.9;
    const neededHeight = Math.max(fitHeight, fitWidth / camera.aspect);
    cameraBase.z = neededHeight / (2 * Math.tan(verticalFov / 2));
    cameraBase.y = 2.52 + Math.max(0, cameraBase.z - 10.6) * 0.12;
    camera.position.set(cameraBase.x, cameraBase.y, cameraBase.z);
    camera.lookAt(lookAtPoint);
    camera.updateProjectionMatrix();

    if (!shouldRun()) renderStatic();
  }

  function frame(now) {
    if (!shouldRun()) {
      running = false;
      rafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;
    update(dt, elapsed);
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(frame);
  }

  function syncLoop() {
    if (shouldRun()) {
      if (!running) {
        running = true;
        lastTime = performance.now();
        rafId = requestAnimationFrame(frame);
      }
      return;
    }
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  // ---------- Events ----------
  const onPointerMove = (event) => {
    if (event.pointerType === 'touch') return;
    pointer.targetX = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth) * 2 - 1));
    pointer.targetY = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight) * 2 - 1));
  };
  const onPointerLeave = () => {
    pointer.targetX = 0;
    pointer.targetY = 0;
  };
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onPointerLeave, { passive: true });

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(wrap);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      inView = Boolean(entry?.isIntersecting);
      syncLoop();
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(wrap);

  const onVisibilityChange = () => syncLoop();
  document.addEventListener('visibilitychange', onVisibilityChange);

  const onMotionChange = () => {
    if (reducedMotion.matches) {
      elapsed = 0;
      renderStatic();
    } else {
      resize();
    }
    syncLoop();
  };
  reducedMotion.addEventListener('change', onMotionChange);

  const onContextLost = (event) => {
    event.preventDefault();
    disposed = true;
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    wrap.classList.add('is-fallback');
    if (window.__app) {
      window.__app.heroFallback = true;
      window.__app.renderer = null;
    }
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  // ---------- Boot ----------
  const initialRect = wrap.getBoundingClientRect();
  inView = initialRect.bottom > 0 && initialRect.top < window.innerHeight;

  resize();
  syncLoop();

  const app = {
    renderer,
    scene,
    camera,
    hero: {
      getElapsed: () => elapsed,
      getPointer: () => ({ x: pointer.x, y: pointer.y }),
      getPackets: () => packets.length,
    },
    heroReady: true,
    heroFallback: false,
  };
  window.__app = { ...(window.__app ?? {}), ...app };
  return app;
}
