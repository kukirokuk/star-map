import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const milkyWayVertexShader = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const milkyWayFragmentShader = /* glsl */ `
  precision highp float;

  uniform float uOpacity;
  uniform float uTime;
  uniform float uNightVision;
  uniform float uHrMorph;
  uniform float uViewMorph;

  varying vec3 vWorldDir;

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
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.03 + vec3(13.7, 7.1, 21.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);

    // Exact J2000 Equatorial -> Galactic orthonormal basis
    vec3 gN = normalize(vec3(-0.867666, -0.198076, 0.455984)); // Galactic North Pole
    vec3 gC = normalize(vec3(-0.054876, -0.873437, -0.483835)); // Galactic Center (Sgr A*)
    vec3 gE = normalize(cross(gN, gC));                         // l = 90° (Cygnus region)

    float sinB = clamp(dot(dir, gN), -1.0, 1.0);
    float b = asin(sinB);
    float l = atan(dot(dir, gE), dot(dir, gC));

    // Domain-warped 3D procedural structure along galactic plane
    vec3 q = dir * 3.6;
    float warp = fbm3(q + vec3(uTime * 0.002, -uTime * 0.001, 0.0));
    float cloud = fbm3(dir * 5.8 + warp * 1.15);
    float fine = fbm3(dir * 12.5 - warp * 0.65);

    // Primary galactic band + broader halo
    float bandCore = exp(-pow(abs(b) / 0.14, 1.8));
    float bandHalo = exp(-pow(abs(b) / 0.36, 1.55));
    float bulge = pow(max(0.0, cos(l)), 4.0) * exp(-pow(abs(b) / 0.28, 1.6));

    // Great Rift dark dust lanes cutting through the luminous plane
    float dustSample = fbm3(dir * 8.2 + vec3(warp * 1.6, 2.4, -1.7));
    float dustBand = exp(-pow(abs(b + 0.015 * sin(l * 3.0)) / 0.075, 2.2));
    float rift = smoothstep(0.46, 0.78, dustSample) * dustBand * (0.55 + 0.45 * max(0.0, cos(l * 0.8)));

    // Faint ambient deep-space sky variation
    float deepSky = (cloud * 0.6 + fine * 0.4) * 0.035;

    float intensity = (
      bandCore * (0.34 + 0.52 * cloud + 0.22 * fine)
      + bandHalo * (0.10 + 0.24 * cloud)
      + bulge * (0.36 + 0.28 * cloud)
    );
    intensity = max(0.0, intensity * (1.0 - rift * 0.82) + deepSky);

    // Warm golden galactic core, cool blue-indigo spiral arms, subtle H-II rose knots
    vec3 armColor = vec3(0.18, 0.28, 0.56);
    vec3 coreColor = vec3(0.94, 0.74, 0.48);
    vec3 nebulaKnotColor = vec3(0.66, 0.26, 0.44);

    float coreMix = clamp(bulge * 1.6 + smoothstep(0.6, 1.0, cos(l)) * bandCore * 0.55, 0.0, 1.0);
    vec3 col = mix(armColor, coreColor, coreMix);

    float knotMask = smoothstep(0.62, 0.88, fine) * bandCore * (1.0 - rift * 0.6);
    col = mix(col, nebulaKnotColor, knotMask * 0.34);

    // Night-vision red-light astronomy mode conversion
    float lum = dot(col * intensity, vec3(0.299, 0.587, 0.114));
    vec3 nightCol = vec3(lum * 0.92, lum * 0.06, lum * 0.04);
    vec3 finalCol = mix(col * intensity, nightCol, step(0.5, uNightVision));

    // Smoothly fade out in H–R Diagram mode; slightly soften in 3D Space mode for depth clarity
    float modeFade = (1.0 - smoothstep(0.08, 0.72, uHrMorph)) * mix(1.0, 0.48, uViewMorph);
    float alpha = clamp(uOpacity * modeFade, 0.0, 1.5);

    gl_FragColor = vec4(finalCol * alpha * 0.52, 1.0);
  }
`;

export function MilkyWayBackdrop({
  opacity = 0.75,
  viewMorph = 0,
  hrDiagramMode = false,
  isNightVision = false,
  paused = false,
}) {
  const materialRef = useRef();
  const hrMorphRef = useRef(0);
  const viewMorphRef = useRef(viewMorph);

  const geometry = useMemo(() => new THREE.SphereGeometry(18000, 48, 32), []);
  const uniforms = useMemo(() => ({
    uOpacity: { value: opacity },
    uTime: { value: 0 },
    uNightVision: { value: isNightVision ? 1 : 0 },
    uHrMorph: { value: hrDiagramMode ? 1 : 0 },
    uViewMorph: { value: viewMorph },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  useEffect(() => {
    const mat = materialRef.current;
    return () => {
      geometry.dispose();
      mat?.dispose();
    };
  }, [geometry]);

  useFrame((state, delta) => {
    const mat = materialRef.current;
    if (!mat) return;
    const hrTarget = hrDiagramMode ? 1 : 0;
    hrMorphRef.current += (hrTarget - hrMorphRef.current) * Math.min(1, delta * 3.0);
    viewMorphRef.current += (viewMorph - viewMorphRef.current) * Math.min(1, delta * 3.0);

    mat.uniforms.uOpacity.value = opacity;
    mat.uniforms.uNightVision.value = isNightVision ? 1 : 0;
    mat.uniforms.uHrMorph.value = hrMorphRef.current;
    mat.uniforms.uViewMorph.value = viewMorphRef.current;
    if (!paused) {
      mat.uniforms.uTime.value = state.clock.elapsedTime;
    }
  });

  if (opacity <= 0.005) return null;

  return (
    <mesh geometry={geometry} renderOrder={-10} frustumCulled={false}>
      <shaderMaterial
        ref={materialRef}
        vertexShader={milkyWayVertexShader}
        fragmentShader={milkyWayFragmentShader}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        transparent
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
  );
}

export default MilkyWayBackdrop;
