import { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const sunCoreVertexShader = /* glsl */ `
  varying vec3 vObjPos;
  varying vec3 vNormalV;
  varying vec3 vViewPos;

  void main() {
    vObjPos = normalize(position);
    vNormalV = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const sunCoreFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  varying vec3 vObjPos;
  varying vec3 vNormalV;
  varying vec3 vViewPos;

  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash3(i + vec3(0.0, 0.0, 0.0)), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x),
        f.y
      ),
      mix(
        mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x),
        f.y
      ),
      f.z
    );
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.02 + vec3(19.3, 7.1, 11.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Seamless 3D object-space plasma convection (no UV seam or polar pinching)
    vec3 p = normalize(vObjPos) * 4.2;
    vec3 drift = vec3(uTime * 0.09, -uTime * 0.06, uTime * 0.05);
    float warp = fbm3(p + drift);
    float cells = fbm3(p * 2.15 + vec3(warp * 2.1) - drift * 1.4);
    float spots = smoothstep(0.68, 0.86, fbm3(p * 1.35 - vec3(uTime * 0.03)));
    float plasma = clamp(0.22 + warp * 0.58 + cells * 0.44 - spots * 0.28, 0.0, 1.0);

    vec3 deep = vec3(0.76, 0.10, 0.01);
    vec3 mid = vec3(1.0, 0.44, 0.04);
    vec3 hot = vec3(1.0, 0.90, 0.44);
    vec3 color = mix(deep, mid, plasma);
    color = mix(color, hot, pow(plasma, 1.9));

    // Physical limb darkening + hot Fresnel chromospheric rim
    vec3 viewDir = normalize(vViewPos);
    float ndv = max(dot(normalize(vNormalV), viewDir), 0.0);
    float limbDarkening = mix(0.58, 1.12, pow(ndv, 0.55));
    float fresnel = pow(1.0 - ndv, 2.6);
    color = color * limbDarkening + vec3(1.0, 0.72, 0.22) * fresnel * 0.55;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const sunCoronaVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const sunCoronaFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float angle = atan(p.y, p.x);
    float raysA = pow(0.5 + 0.5 * sin(angle * 7.0 + uTime * 0.22 + r * 3.0), 3.0);
    float raysB = pow(0.5 + 0.5 * sin(angle * 13.0 - uTime * 0.16 - r * 4.5), 4.0);
    float streamers = 0.65 + 0.45 * raysA + 0.30 * raysB;

    // Smooth inverse-power volumetric radial halo + crisp inner chromosphere edge
    float innerHalo = exp(-r * 4.2) * 1.15;
    float outerShafts = exp(-r * 2.15) * streamers * 0.52;
    float edgeFade = 1.0 - smoothstep(0.68, 1.0, r);
    float intensity = (innerHalo + outerShafts) * edgeFade * uOpacity;

    vec3 coreCol = vec3(1.0, 0.88, 0.52);
    vec3 rayCol = vec3(1.0, 0.48, 0.10);
    vec3 col = mix(rayCol, coreCol, clamp(exp(-r * 3.2), 0.0, 1.0));
    gl_FragColor = vec4(col * intensity, intensity);
  }
`;

const SUN_UP = new THREE.Vector3(0, 1, 0);
const SOLAR_WIND_COUNT = 160;

export function BurningSun({ paused, sunScale = 1, sunOpacity = 1, starIntensity = 1 }) {
  const coreMeshRef = useRef();
  const coreMaterialRef = useRef();
  const coronaMeshRef = useRef();
  const coronaMaterialRef = useRef();
  const windPointsRef = useRef();
  const flameRefs = useRef([]);
  const tempDirectionRef = useRef(new THREE.Vector3());
  const tempQuaternionRef = useRef(new THREE.Quaternion());
  const flameSeeds = useMemo(() => {
    const count = 34;
    return Array.from({ length: count }, (_, i) => {
      const ratio = (i + 0.5) / count;
      const theta = i * 2.3999632297;
      const y = 1 - 2 * ratio;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      return {
        baseX: Math.cos(theta) * radius,
        baseY: y,
        baseZ: Math.sin(theta) * radius,
        phase: i * 0.87,
        speed: 0.75 + (i % 7) * 0.07,
        length: 2.1 + (i % 5) * 0.28,
        width: 0.36 + (i % 4) * 0.05,
      };
    });
  }, []);

  const solarWind = useMemo(() => {
    const dirs = new Float32Array(SOLAR_WIND_COUNT * 3);
    const phases = new Float32Array(SOLAR_WIND_COUNT);
    const speeds = new Float32Array(SOLAR_WIND_COUNT);
    const positions = new Float32Array(SOLAR_WIND_COUNT * 3);
    const colors = new Float32Array(SOLAR_WIND_COUNT * 3);

    for (let i = 0; i < SOLAR_WIND_COUNT; i++) {
      // Deterministic golden-sphere distribution
      const ratio = (i + 0.5) / SOLAR_WIND_COUNT;
      const phi = Math.acos(1 - 2 * ratio);
      const theta = i * 2.399963229728653;
      const sinP = Math.sin(phi);
      const dx = Math.cos(theta) * sinP;
      const dy = Math.cos(phi);
      const dz = Math.sin(theta) * sinP;
      dirs[i * 3] = dx;
      dirs[i * 3 + 1] = dy;
      dirs[i * 3 + 2] = dz;
      phases[i] = (i * 0.6180339887) % 1;
      speeds[i] = 0.20 + (i % 9) * 0.025;
      const r = 9.0 + phases[i] * 14.0;
      positions[i * 3] = dx * r;
      positions[i * 3 + 1] = dy * r;
      positions[i * 3 + 2] = dz * r;
      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 0.66;
      colors[i * 3 + 2] = 0.22;
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(colors, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);
    return { dirs, phases, speeds, posAttr, colAttr, geometry: geo };
  }, []);

  const starCoupling = 0.45 + 0.55 * Math.min(1.8, Math.max(0.55, starIntensity)) / 1.8;
  const sunCoreUniforms = useMemo(() => ({
    uTime: { value: 0 },
  }), []);
  const sunCoronaUniforms = useMemo(() => ({
    uTime: { value: 0 },
    uOpacity: { value: 0.72 },
  }), []);

  useFrame((state, delta) => {
    if (!coreMeshRef.current || !coreMaterialRef.current) {
      return;
    }
    const t = state.clock.elapsedTime;
    const effectiveOpacity = (0.25 + 0.75 * sunOpacity) * starCoupling;
    coreMaterialRef.current.uniforms.uTime.value = t;

    if (coronaMeshRef.current && coronaMaterialRef.current) {
      coronaMeshRef.current.quaternion.copy(state.camera.quaternion);
      coronaMaterialRef.current.uniforms.uTime.value = t;
      coronaMaterialRef.current.uniforms.uOpacity.value = Math.min(1.2, sunOpacity * starCoupling * 0.72);
    }

    if (!paused) {
      coreMeshRef.current.rotation.y += delta * 0.19;
      coreMeshRef.current.rotation.x += delta * 0.06;
      for (let i = 0; i < flameSeeds.length; i++) {
        const flame = flameRefs.current[i];
        if (!flame) continue;
        const seed = flameSeeds[i];
        const tempDirection = tempDirectionRef.current;
        tempDirection.set(
          seed.baseX + 0.22 * Math.sin(t * seed.speed + seed.phase),
          seed.baseY + 0.18 * Math.sin(t * (seed.speed * 0.9) + seed.phase * 1.3),
          seed.baseZ + 0.22 * Math.sin(t * (seed.speed * 1.1) + seed.phase * 0.7)
        ).normalize();
        const radialOffset = 9.6 + Math.sin(t * (1.4 + seed.speed * 0.2) + seed.phase) * 0.55;
        flame.position.copy(tempDirection).multiplyScalar(radialOffset);
        const tempQuaternion = tempQuaternionRef.current;
        tempQuaternion.setFromUnitVectors(SUN_UP, tempDirection);
        flame.quaternion.copy(tempQuaternion);
        const stretch = 1.0 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.6 + seed.phase));
        flame.scale.set(seed.width, seed.length * stretch, seed.width);
        const flameWave = 0.5 + 0.5 * Math.sin(t * 3.1 + seed.phase);
        flame.material.opacity =
          (0.04 + 0.74 * sunOpacity) * starCoupling * flameWave;
      }

      if (windPointsRef.current && sunOpacity > 0.01) {
        const posAttr = windPointsRef.current.geometry.attributes.position;
        const colAttr = windPointsRef.current.geometry.attributes.color;
        const posArr = posAttr.array;
        const colArr = colAttr.array;
        for (let i = 0; i < SOLAR_WIND_COUNT; i++) {
          const life = (solarWind.phases[i] + t * solarWind.speeds[i]) % 1;
          const r = 8.9 + life * 17.5;
          const fade = Math.sin(life * Math.PI) * (1 - life * 0.45) * effectiveOpacity;
          posArr[i * 3] = solarWind.dirs[i * 3] * r;
          posArr[i * 3 + 1] = solarWind.dirs[i * 3 + 1] * r;
          posArr[i * 3 + 2] = solarWind.dirs[i * 3 + 2] * r;
          colArr[i * 3] = 1.0 * fade;
          colArr[i * 3 + 1] = (0.78 - life * 0.42) * fade;
          colArr[i * 3 + 2] = (0.36 - life * 0.28) * fade;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
      }
    }
  });

  useEffect(() => {
    const coreMat = coreMaterialRef.current;
    const coronaMat = coronaMaterialRef.current;
    return () => {
      coreMat?.dispose();
      coronaMat?.dispose();
      solarWind.geometry.dispose();
    };
  }, [solarWind]);

  if (sunOpacity <= 0.01) return null;

  return (
    <group scale={sunScale}>
      <pointLight intensity={(0.35 + 2.15 * sunOpacity) * starCoupling} distance={3600} color="#ffbf4f" />
      <mesh ref={coronaMeshRef} renderOrder={-1}>
        <planeGeometry args={[52, 52]} />
        <shaderMaterial
          ref={coronaMaterialRef}
          vertexShader={sunCoronaVertexShader}
          fragmentShader={sunCoronaFragmentShader}
          uniforms={sunCoronaUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <points ref={windPointsRef} geometry={solarWind.geometry} frustumCulled={false}>
        <pointsMaterial
          size={1.65}
          sizeAttenuation
          vertexColors
          transparent
          opacity={Math.min(1, 0.72 * sunOpacity * starCoupling)}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </points>
      <mesh ref={coreMeshRef}>
        <sphereGeometry args={[8.35, 56, 56]} />
        <shaderMaterial
          ref={coreMaterialRef}
          vertexShader={sunCoreVertexShader}
          fragmentShader={sunCoreFragmentShader}
          uniforms={sunCoreUniforms}
          transparent
          opacity={(0.25 + 0.75 * sunOpacity) * starCoupling}
          toneMapped={false}
        />
      </mesh>
      {flameSeeds.map((_, flameIndex) => (
        <mesh
          key={`sun-flame-${flameIndex}`}
          ref={(el) => {
            flameRefs.current[flameIndex] = el;
          }}
        >
          <coneGeometry args={[0.56, 2.8, 8, 1, true]} />
          <meshBasicMaterial
            color="#ffbe61"
            transparent
            opacity={(0.06 + 0.66 * sunOpacity) * starCoupling}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}
