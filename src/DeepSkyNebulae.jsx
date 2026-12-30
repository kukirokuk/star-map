import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { DEEP_SKY_NEBULAE, computeNebulaLocalPosition } from './deepSkyCatalog.js';

const nebulaVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const nebulaFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uSeed;
  uniform float uOpacity;
  uniform float uNightVision;
  uniform vec3 uColorA;
  uniform vec3 uColorB;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.07 + vec2(5.2, 1.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    vec2 q = p * 2.4 + vec2(uSeed * 3.1, -uSeed * 1.7);
    float warp = fbm(q + vec2(uTime * 0.02, -uTime * 0.015));
    float density = fbm(q * 1.65 + warp * 1.45);
    float wisps = fbm(q * 3.1 - warp * 0.85);

    float falloff = exp(-r * r * 3.2) * (1.0 - smoothstep(0.62, 1.0, r));
    float alpha = falloff * (0.28 + 0.72 * density) * (0.72 + 0.38 * wisps) * uOpacity;

    vec3 col = mix(uColorB, uColorA, smoothstep(0.28, 0.78, density + 0.15 * wisps));
    // Core brightening
    col += mix(uColorA, vec3(1.0), 0.35) * exp(-r * r * 10.0) * 0.35;

    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 nightCol = vec3(lum * 0.95, lum * 0.07, lum * 0.04);
    col = mix(col, nightCol, step(0.5, uNightVision));

    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

function NebulaCloud({
  nebula,
  seed,
  viewMorph,
  hrDiagramMode,
  maxDistPc,
  catalogMaxDistPc,
  observerSkyOnly,
  observerDirection,
  isNightVision,
  paused,
  onSelectNebula,
}) {
  const groupRef = useRef();
  const spriteRef = useRef();
  const matRef = useRef();
  const morphRef = useRef(viewMorph);
  const hrMorphRef = useRef(hrDiagramMode ? 1 : 0);

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uSeed: { value: seed },
    uOpacity: { value: 0.42 },
    uNightVision: { value: isNightVision ? 1 : 0 },
    uColorA: { value: new THREE.Color(nebula.colorA) },
    uColorB: { value: new THREE.Color(nebula.colorB) },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [nebula.colorA, nebula.colorB, seed]);

  useEffect(() => {
    const mat = matRef.current;
    return () => {
      mat?.dispose();
    };
  }, []);

  useFrame((state, delta) => {
    const grp = groupRef.current;
    const spr = spriteRef.current;
    const mat = matRef.current;
    if (!grp || !spr || !mat) return;

    morphRef.current += (viewMorph - morphRef.current) * Math.min(1, delta * 3.0);
    const hrTarget = hrDiagramMode ? 1 : 0;
    hrMorphRef.current += (hrTarget - hrMorphRef.current) * Math.min(1, delta * 3.0);

    const pos = computeNebulaLocalPosition(nebula, morphRef.current, hrMorphRef.current, catalogMaxDistPc);
    grp.position.set(pos[0], pos[1], pos[2]);

    // Check distance & horizon visibility
    const inRange = nebula.id === 'm31'
      ? maxDistPc >= 5000
      : nebula.distPc <= maxDistPc * 1.1;
    let aboveHorizon = true;
    if (observerSkyOnly && Array.isArray(observerDirection) && observerDirection.length >= 3) {
      const len = Math.hypot(pos[0], pos[1], pos[2]) || 1;
      const dot = (pos[0] * observerDirection[0] + pos[1] * observerDirection[1] + pos[2] * observerDirection[2]) / len;
      aboveHorizon = dot >= 0;
    }

    const hrFade = 1 - Math.min(1, hrMorphRef.current * 2.2);
    const visible = inRange && aboveHorizon && hrFade > 0.02;
    grp.visible = visible;
    if (!visible) return;

    spr.quaternion.copy(state.camera.quaternion);
    const spaceScale = 1 + morphRef.current * 2.4;
    spr.scale.set(nebula.size * spaceScale, nebula.size * spaceScale, 1);

    mat.uniforms.uOpacity.value = (0.34 + 0.18 * morphRef.current) * hrFade;
    mat.uniforms.uNightVision.value = isNightVision ? 1 : 0;
    if (!paused) {
      mat.uniforms.uTime.value = state.clock.elapsedTime;
    }
  });

  return (
    <group ref={groupRef} renderOrder={-2}>
      <mesh
        ref={spriteRef}
        onClick={(e) => {
          if (!onSelectNebula) return;
          e.stopPropagation();
          onSelectNebula(nebula);
        }}
      >
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          ref={matRef}
          vertexShader={nebulaVertexShader}
          fragmentShader={nebulaFragmentShader}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <Text
        position={[0, -0.028, 0]}
        fontSize={0.022}
        color={isNightVision ? '#ff7c7c' : '#a9d4ff'}
        outlineColor="#040814"
        outlineWidth={0.0025}
        anchorX="center"
        anchorY="top"
        depthTest={false}
        depthWrite={false}
        renderOrder={5}
      >
        {`${nebula.catalogId} · ${nebula.name}`}
      </Text>
    </group>
  );
}

export function DeepSkyNebulae({
  showNebulae = true,
  viewMorph = 0,
  hrDiagramMode = false,
  maxDistPc = 1e5,
  catalogMaxDistPc = 1e5,
  observerSkyOnly = false,
  observerDirection = null,
  isNightVision = false,
  paused = false,
  onSelectNebula = null,
}) {
  if (!showNebulae) return null;

  return (
    <group scale={500}>
      {DEEP_SKY_NEBULAE.map((nebula, idx) => (
        <NebulaCloud
          key={nebula.id}
          nebula={nebula}
          seed={idx + 1.37}
          viewMorph={viewMorph}
          hrDiagramMode={hrDiagramMode}
          maxDistPc={maxDistPc}
          catalogMaxDistPc={catalogMaxDistPc}
          observerSkyOnly={observerSkyOnly}
          observerDirection={observerDirection}
          isNightVision={isNightVision}
          paused={paused}
          onSelectNebula={onSelectNebula}
        />
      ))}
    </group>
  );
}

export default DeepSkyNebulae;
