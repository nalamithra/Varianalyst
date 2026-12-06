import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  selectAdaptiveParticleCount,
  type HeroPointerState,
} from "./heroPointerStore";

interface ParticleVortexR3FProps {
  pointerState: React.MutableRefObject<HeroPointerState>;
  reducedMotion: boolean;
  isCoarsePointer: boolean;
  paused: boolean;
  onContextLost: () => void;
}

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPointerWorld;
  uniform float uForceRadius;
  uniform float uForceStrength;
  uniform vec3 uShockOrigin;
  uniform float uShockAge;
  uniform float uReducedMotion;
  uniform float uPixelRatio;

  attribute float aAngle;
  attribute float aRadius;
  attribute float aArmSpread;
  attribute float aHeight;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aTwinklePhase;
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float t = uReducedMotion > 0.5 ? 0.0 : uTime;

    // Inner particles orbit faster along spiral arms
    float angularVel = aSpeed / (0.34 + aRadius * 0.24);
    float theta = aAngle + t * angularVel;

    // Soft elliptical swirl coordinates in galaxy plane
    float x0 = cos(theta) * aRadius * 1.12;
    float z0 = sin(theta) * aRadius * 1.04;
    float y0 = aHeight * (0.45 + 0.55 * (1.0 - smoothstep(0.9, 5.2, aRadius)));

    // Subtle divergence-free curl-like drift in vertex shader
    vec3 drift = uReducedMotion > 0.5
      ? vec3(0.0)
      : vec3(
          sin(z0 * 0.85 + t * 0.42 + aArmSpread),
          cos(x0 * 0.90 - t * 0.36 + aTwinklePhase) * 0.65,
          sin(y0 * 1.40 + x0 * 0.65 + t * 0.38)
        ) * (0.09 + aRadius * 0.035);

    vec3 pos = vec3(x0, y0, z0) + drift;

    // Transform into world space (vortex tilted toward camera and framed slightly right)
    vec4 worldPos4 = modelMatrix * vec4(pos, 1.0);
    vec3 worldPos = worldPos4.xyz;

    // Cursor force field: radial repulsion + tangential swirl in XY view plane
    float proximityBoost = 0.0;
    if (uReducedMotion < 0.5 && uForceStrength > 0.001) {
      vec2 delta = worldPos.xy - uPointerWorld.xy;
      float dist = length(delta);
      if (dist < uForceRadius && dist > 0.0001) {
        float norm = 1.0 - smoothstep(0.0, uForceRadius, dist);
        float falloff = norm * norm;
        vec2 dir = delta / dist;
        vec2 tangent = vec2(-dir.y, dir.x);
        worldPos.xy += dir * (falloff * 1.15 * uForceStrength);
        worldPos.xy += tangent * (falloff * 0.85 * uForceStrength);
        worldPos.z += falloff * 0.45 * uForceStrength;
        proximityBoost = falloff;
      }
    }

    // Click / tap concentric shockwave ring pulse
    if (uReducedMotion < 0.5 && uShockAge >= 0.0 && uShockAge < 1.35) {
      vec2 sDelta = worldPos.xy - uShockOrigin.xy;
      float sDist = length(sDelta);
      float ringRadius = uShockAge * 7.2;
      float ringWidth = 0.95;
      float diff = sDist - ringRadius;
      float wave = exp(-(diff * diff) / (ringWidth * ringWidth)) * (1.0 - uShockAge / 1.35);
      if (sDist > 0.0001) {
        worldPos.xy += (sDelta / sDist) * (wave * 0.92);
        worldPos.z += wave * 0.55;
        proximityBoost = max(proximityBoost, wave * 0.8);
      }
    }

    vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
    vec4 clipPos = projectionMatrix * mvPosition;
    gl_Position = clipPos;

    // Soft radial falloff and subtle twinkle
    float edgeFade = 1.0 - smoothstep(3.2, 5.8, aRadius);
    float twinkle = uReducedMotion > 0.5
      ? 0.92
      : 0.78 + 0.22 * sin(t * 2.1 + aTwinklePhase);

    // Dim particles (~45%) behind the left editorial text column for WCAG AA contrast
    float ndcX = clipPos.x / max(abs(clipPos.w), 0.0001);
    float textDim = mix(0.45, 1.0, smoothstep(-0.62, 0.06, ndcX));

    vColor = aColor;
    vAlpha = clamp((0.36 + 0.56 * edgeFade + proximityBoost * 0.38) * twinkle * textDim, 0.04, 0.98);

    // Depth-attenuated size + slight growth near cursor force-field
    float basePt = aSize * uPixelRatio * (1.0 + proximityBoost * 0.75);
    gl_PointSize = clamp(basePt * (14.0 / max(-mvPosition.z, 2.0)), 1.0, 9.5);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float softCore = smoothstep(0.5, 0.04, dist);
    float centerGlow = smoothstep(0.24, 0.0, dist) * 0.35;
    gl_FragColor = vec4(vColor, (softCore + centerGlow) * vAlpha);
  }
`;

function VortexField({
  pointerState,
  reducedMotion,
  isCoarsePointer,
  paused,
}: Omit<ParticleVortexR3FProps, "onContextLost">) {
  const { camera, size, gl } = useThree();
  const pointsRef = useRef<THREE.Points>(null);

  const particleCount = useMemo(() => selectAdaptiveParticleCount(), []);

  const { geometry, uniforms } = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const aAngle = new Float32Array(particleCount);
    const aRadius = new Float32Array(particleCount);
    const aArmSpread = new Float32Array(particleCount);
    const aHeight = new Float32Array(particleCount);
    const aSpeed = new Float32Array(particleCount);
    const aSize = new Float32Array(particleCount);
    const aTwinklePhase = new Float32Array(particleCount);
    const aColor = new Float32Array(particleCount * 3);

    const colBlue = new THREE.Color("#4FB4FF"); // ~50%
    const colViolet = new THREE.Color("#9B7BFF"); // ~30%
    const colSilver = new THREE.Color("#DCE6FF"); // ~15%
    const colMagenta = new THREE.Color("#E58BFF"); // ~5%

    // Deterministic seeded PRNG for consistent beauty across renders
    let seed = 133742;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const voidRadius = 1.05; // ~18% dark void center
    const maxRadius = 5.75;
    const armCount = 4;

    for (let i = 0; i < particleCount; i += 1) {
      // Radial density: concentrated outside empty void and falling off toward edges
      const u = rand();
      const radialSpan = Math.pow(u, 0.88);
      const radius = voidRadius + radialSpan * (maxRadius - voidRadius);

      const armIndex = i % armCount;
      const armBase = (armIndex / armCount) * Math.PI * 2;
      const spiralTwist = (radius - voidRadius) * 0.72;
      const spread = (rand() + rand() - 1.0) * (0.38 + radialSpan * 0.52);

      aAngle[i] = armBase + spiralTwist + spread;
      aRadius[i] = radius;
      aArmSpread[i] = spread;
      aHeight[i] = (rand() + rand() - 1.0) * (0.28 + radialSpan * 0.45);
      aSpeed[i] = 0.08 + rand() * 0.07;
      aTwinklePhase[i] = rand() * Math.PI * 2;

      const sizeRoll = rand();
      aSize[i] = sizeRoll > 0.94 ? 2.6 + rand() * 0.8 : 1.15 + rand() * 1.1;

      const colorRoll = rand();
      let chosen = colBlue;
      if (colorRoll > 0.95) chosen = colMagenta;
      else if (colorRoll > 0.80) chosen = colSilver;
      else if (colorRoll > 0.50) chosen = colViolet;

      aColor[i * 3] = chosen.r;
      aColor[i * 3 + 1] = chosen.g;
      aColor[i * 3 + 2] = chosen.b;

      positions[i * 3] = Math.cos(aAngle[i]) * radius;
      positions[i * 3 + 1] = aHeight[i];
      positions[i * 3 + 2] = Math.sin(aAngle[i]) * radius;
    }

    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setAttribute("aAngle", new THREE.BufferAttribute(aAngle, 1));
    geom.setAttribute("aRadius", new THREE.BufferAttribute(aRadius, 1));
    geom.setAttribute("aArmSpread", new THREE.BufferAttribute(aArmSpread, 1));
    geom.setAttribute("aHeight", new THREE.BufferAttribute(aHeight, 1));
    geom.setAttribute("aSpeed", new THREE.BufferAttribute(aSpeed, 1));
    geom.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
    geom.setAttribute("aTwinklePhase", new THREE.BufferAttribute(aTwinklePhase, 1));
    geom.setAttribute("aColor", new THREE.BufferAttribute(aColor, 3));

    const uniformMap = {
      uTime: { value: 0 },
      uPointerWorld: { value: new THREE.Vector3(1.5, 0, 0) },
      uForceRadius: { value: 1.85 },
      uForceStrength: { value: 1.0 },
      uShockOrigin: { value: new THREE.Vector3(1.5, 0, 0) },
      uShockAge: { value: 999.0 },
      uReducedMotion: { value: reducedMotion ? 1.0 : 0.0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
    };

    return { geometry: geom, uniforms: uniformMap };
  }, [particleCount, gl, reducedMotion]);

  useEffect(() => {
    uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
  }, [reducedMotion, uniforms]);

  useEffect(() => {
    uniforms.uPixelRatio.value = Math.min(gl.getPixelRatio(), 2);
  }, [size.width, size.height, gl, uniforms]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  // Smooth lerp buffers reused every frame (zero allocations)
  const targetVec = useMemo(() => new THREE.Vector3(), []);
  const rayVec = useMemo(() => new THREE.Vector3(), []);
  const smoothVec = useMemo(() => new THREE.Vector3(1.6, 0, 0), []);
  const clockSecRef = useRef(0);

  const ndcToWorldOnZ0 = (ndcX: number, ndcY: number, out: THREE.Vector3) => {
    rayVec.set(ndcX, ndcY, 0.5).unproject(camera);
    rayVec.sub(camera.position).normalize();
    const distance = -camera.position.z / (rayVec.z || -1);
    out.copy(camera.position).add(rayVec.multiplyScalar(distance));
  };

  useFrame((_state, delta) => {
    if (paused || reducedMotion) return;
    const clampedDelta = Math.min(delta, 0.05);
    clockSecRef.current += clampedDelta;
    const t = clockSecRef.current;
    uniforms.uTime.value = t;

    const pState = pointerState.current;
    const nowPerf = performance.now();
    const idleMs = nowPerf - pState.lastPointerTime;
    const useRealPointer = !isCoarsePointer && pState.hasPointer && idleMs < 2400;

    if (useRealPointer) {
      ndcToWorldOnZ0(pState.ndcX, pState.ndcY, targetVec);
      uniforms.uForceStrength.value += (1.0 - uniforms.uForceStrength.value) * 0.08;
    } else if (!isCoarsePointer) {
      // Gentle idle Lissajous virtual cursor orbiting the right-side vortex
      const vx = 0.24 + Math.sin(t * 0.42) * 0.36;
      const vy = Math.sin(t * 0.67 + 0.8) * 0.44;
      ndcToWorldOnZ0(vx, vy, targetVec);
      uniforms.uForceStrength.value += (0.55 - uniforms.uForceStrength.value) * 0.05;
    } else {
      uniforms.uForceStrength.value = 0.0;
    }

    smoothVec.lerp(targetVec, 0.12);
    uniforms.uPointerWorld.value.copy(smoothVec);

    // Shockwave timing aligned cleanly to performance.now() / 1000
    const age = nowPerf * 0.001 - pState.shockStartSec;
    if (age >= 0 && age < 1.35) {
      ndcToWorldOnZ0(pState.shockNdcX, pState.shockNdcY, targetVec);
      uniforms.uShockOrigin.value.copy(targetVec);
      uniforms.uShockAge.value = age;
    } else {
      uniforms.uShockAge.value = 999.0;
    }
  });

  // Shift vortex right on wide viewports so left headline column reads clearly
  const centerX = size.width >= 900 ? 1.85 : 0.0;

  return (
    <points
      ref={pointsRef}
      geometry={geometry}
      position={[centerX, 0.05, 0]}
      rotation={[0.64, 0, -0.18]}
    >
      <shaderMaterial
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

export default function ParticleVortexR3F({
  pointerState,
  reducedMotion,
  isCoarsePointer,
  paused,
  onContextLost,
}: ParticleVortexR3FProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      frameloop={paused || reducedMotion ? "demand" : "always"}
      camera={{ position: [0, 0, 11.8], fov: 46, near: 0.1, far: 100 }}
      gl={{
        antialias: false,
        alpha: true,
        powerPreference: "high-performance",
      }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          onContextLost();
        });
      }}
      className="!pointer-events-none !absolute !inset-0 block !h-full !w-full"
    >
      <color attach="background" args={["#03030C"]} />
      <VortexField
        pointerState={pointerState}
        reducedMotion={reducedMotion}
        isCoarsePointer={isCoarsePointer}
        paused={paused}
      />
    </Canvas>
  );
}
