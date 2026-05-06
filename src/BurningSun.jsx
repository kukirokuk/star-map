import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const sunCoreVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;

  void main() {
    vUv = uv;
    vNormalW = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const sunCoreFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalW;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.0 + vec2(19.3, 7.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv * 2.0 - 1.0;
    float radial = length(uv);
    vec2 flowUv = uv * 3.8;
    float flow = fbm(flowUv + vec2(uTime * 0.08, -uTime * 0.05));
    float cells = fbm(flowUv * 2.4 + flow * 2.2 - vec2(uTime * 0.22, uTime * 0.15));
    float plasma = clamp(0.25 + flow * 0.62 + cells * 0.48 - radial * 0.15, 0.0, 1.0);

    vec3 deep = vec3(0.90, 0.13, 0.02);
    vec3 mid = vec3(1.0, 0.42, 0.03);
    vec3 hot = vec3(1.0, 0.88, 0.38);
    vec3 color = mix(deep, mid, plasma);
    color = mix(color, hot, pow(plasma, 2.0));

    float fresnel = pow(1.0 - max(dot(normalize(vNormalW), vec3(0.0, 0.0, 1.0)), 0.0), 2.4);
    color += hot * fresnel * 0.28;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const SUN_UP = new THREE.Vector3(0, 1, 0);

export function BurningSun({ paused, sunScale = 1, sunOpacity = 1, starIntensity = 1 }) {
  const coreMeshRef = useRef();
  const coreMaterialRef = useRef();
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

  useFrame((state, delta) => {
    if (!coreMeshRef.current || !coreMaterialRef.current) {
      return;
    }
    const t = state.clock.elapsedTime;
    coreMaterialRef.current.uniforms.uTime.value = t;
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
          (0.04 + 0.74 * sunOpacity) * (0.45 + 0.55 * Math.min(1.8, Math.max(0.55, starIntensity)) / 1.8) * flameWave;
      }
    }
  });

  const starCoupling = 0.45 + 0.55 * Math.min(1.8, Math.max(0.55, starIntensity)) / 1.8;

  return (
    <group scale={sunScale}>
      <pointLight intensity={(0.35 + 2.15 * sunOpacity) * starCoupling} distance={3600} color="#ffbf4f" />
      <mesh ref={coreMeshRef}>
        <sphereGeometry args={[8.35, 56, 56]} />
        <shaderMaterial
          ref={coreMaterialRef}
          vertexShader={sunCoreVertexShader}
          fragmentShader={sunCoreFragmentShader}
          uniforms={{
            uTime: { value: 0 },
          }}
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
