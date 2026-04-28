import { useRef, useMemo, useEffect, useCallback } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const MAS_TO_RAD = 4.84813681e-9;

// ─── Color helpers (computed CPU-side per star, stored as color attribute) ───
// t is normalized [0,1] using p90 distance as reference (clamps to 1 beyond)
function distanceColor(t, out, i) {
  // vivid 6-stop palette: cyan → blue → cool white → warm white → gold → orange → crimson
  let r, g, b;
  if (t < 0.15) {
    const s = t / 0.15;
    r = 0.0;           g = 0.85 + 0.15 * s; b = 1.0;
  } else if (t < 0.30) {
    const s = (t - 0.15) / 0.15;
    r = 0.10 + 0.20 * s; g = 0.60 - 0.10 * s; b = 1.0;
  } else if (t < 0.45) {
    const s = (t - 0.30) / 0.15;
    r = 0.30 + 0.55 * s; g = 0.50 + 0.40 * s; b = 1.0 - 0.10 * s;
  } else if (t < 0.60) {
    const s = (t - 0.45) / 0.15;
    r = 0.85 + 0.15 * s; g = 0.90 + 0.10 * s; b = 0.90 - 0.55 * s;
  } else if (t < 0.75) {
    const s = (t - 0.60) / 0.15;
    r = 1.0; g = 1.0 - 0.35 * s; b = 0.35 - 0.30 * s;
  } else if (t < 0.90) {
    const s = (t - 0.75) / 0.15;
    r = 1.0; g = 0.65 - 0.45 * s; b = 0.05;
  } else {
    // Deep crimson red — NOT magenta (avoid blue channel bleed)
    const s = (t - 0.90) / 0.10;
    r = 1.0; g = 0.20 - 0.20 * s; b = 0.05 - 0.05 * s;
  }
  out[i * 3    ] = Math.max(0, Math.min(1, r));
  out[i * 3 + 1] = Math.max(0, Math.min(1, g));
  out[i * 3 + 2] = Math.max(0, Math.min(1, b));
}

function spectralColor(ci, out, i) {
  // Vivid spectral palette keyed to B-V index
  let r, g, b;
  if (ci < -0.15) {
    // O — hot blue-violet
    r = 0.45; g = 0.55; b = 1.0;
  } else if (ci < 0.0) {
    // B — bright blue
    const s = (ci + 0.15) / 0.15;
    r = 0.10 + 0.35 * s; g = 0.35 + 0.20 * s; b = 1.0;
  } else if (ci < 0.30) {
    // A — blue-white
    const s = ci / 0.30;
    r = 0.45 + 0.55 * s; g = 0.55 + 0.40 * s; b = 1.0 - 0.10 * s;
  } else if (ci < 0.58) {
    // F — warm white
    const s = (ci - 0.30) / 0.28;
    r = 1.0; g = 0.95 + 0.05 * s; b = 0.90 - 0.45 * s;
  } else if (ci < 0.82) {
    // G — gold (like the Sun: B-V≈0.65)
    const s = (ci - 0.58) / 0.24;
    r = 1.0; g = 1.0 - 0.10 * s; b = 0.45 - 0.40 * s;
  } else if (ci < 1.40) {
    // K — vivid orange
    const s = (ci - 0.82) / 0.58;
    r = 1.0; g = 0.90 - 0.55 * s; b = 0.05;
  } else {
    // M — vivid red
    const s = Math.min((ci - 1.40) / 0.60, 1.0);
    r = 1.0; g = 0.35 - 0.32 * s; b = 0.03;
  }
  out[i * 3    ] = Math.max(0, Math.min(1, r));
  out[i * 3 + 1] = Math.max(0, Math.min(1, g));
  out[i * 3 + 2] = Math.max(0, Math.min(1, b));
}

function computeStarPosition(data, idx, timeOffset, morph) {
  if (!data || idx == null || idx < 0 || idx >= data.count) return null;
  const ra = data.raRads[idx] + data.pmRas[idx] * timeOffset * MAS_TO_RAD;
  const dec = Math.max(
    -Math.PI / 2,
    Math.min(Math.PI / 2, data.decRads[idx] + data.pmDecs[idx] * timeOffset * MAS_TO_RAD)
  );

  const x = Math.cos(dec) * Math.cos(ra);
  const y = Math.cos(dec) * Math.sin(ra);
  const z = Math.sin(dec);

  const safeMaxDist = Math.max(data.maxDistPc, 1);
  const distNorm = Math.max(
    0,
    Math.min(1, Math.log2(data.distPcs[idx] + 1) / Math.log2(safeMaxDist + 1))
  );
  const spaceRadius = 1 + 14 * Math.pow(distNorm, 0.85);
  const radius = 1 + (spaceRadius - 1) * morph;

  return [x * radius, y * radius, z * radius];
}

// ─── Shaders ──────────────────────────────────────────────────────────────────
const vertexShader = /* glsl */ `
  precision highp float;
  precision highp int;

  #define MAS_TO_RAD 4.84813681e-9

  attribute float aSize;
  attribute vec3  aColor;
  attribute float aMag;
  attribute float aPmRa;
  attribute float aPmDec;
  attribute float aRaRad;
  attribute float aDecRad;
  attribute float aDistPc;

  uniform float uTime;
  uniform float uMaxDistPc;
  uniform float uPointScale;
  uniform float uMorph;
  uniform float uCatalogMaxDistPc;

  varying vec3  vColor;
  varying float vDist;
  varying float vMaxDist;
  varying float vMag;

  void main() {
    float newRa  = aRaRad  + aPmRa  * uTime * MAS_TO_RAD;
    float newDec = clamp(aDecRad + aPmDec * uTime * MAS_TO_RAD, -1.5707963, 1.5707963);
    vec3 movedPos = vec3(
      cos(newDec) * cos(newRa),
      cos(newDec) * sin(newRa),
      sin(newDec)
    );

    float safeMaxDist = max(uCatalogMaxDistPc, 1.0);
    float distNorm = clamp(log2(aDistPc + 1.0) / log2(safeMaxDist + 1.0), 0.0, 1.0);
    float spaceRadius = mix(1.0, 15.0, pow(distNorm, 0.85));
    vec3 spherePos = movedPos;
    vec3 spacePos = movedPos * spaceRadius;
    vec3 finalPos = mix(spherePos, spacePos, uMorph);

    vColor   = aColor;
    vDist    = aDistPc;
    vMaxDist = uMaxDistPc;
    vMag     = aMag;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    float camDist = -mvPosition.z;
    gl_PointSize = aSize * uPointScale / max(camDist, 1.0);
    gl_Position  = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  precision highp int;

  uniform float uMaxDistPc;
  uniform float uVisibleFromEarthOnly;

  varying vec3  vColor;
  varying float vDist;
  varying float vMaxDist;
  varying float vMag;

  void main() {
    if (vDist > vMaxDist) discard;
    if (uVisibleFromEarthOnly > 0.5 && vMag > 6.0) discard;

    // Distance fade
    float fade = 1.0 - smoothstep(uMaxDistPc * 0.85, uMaxDistPc, vDist);

    // Radial glow: intensity = (1-r)^3
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv) * 2.0;
    if (r > 1.0) discard;
    float glow = pow(1.0 - r, 3.0);

    // Soft corona
    float corona = pow(max(0.0, 1.0 - r * 1.6), 6.0);

    gl_FragColor = vec4(vColor * (glow + corona * 0.5), (glow + corona * 0.3) * fade);
  }
`;

// ─── Component ───────────────────────────────────────────────────────────────
export function StarField({
  data,
  colorMode,
  viewMode,
  timeOffset,
  maxDistPc,
  visibleFromEarthOnly,
  selectedStarIndex,
  hoverEnabled,
  onHoverStar,
  paused,
}) {
  const groupRef = useRef();
  const pointsRef = useRef();
  const materialRef = useRef();
  const { gl } = useThree();
  const pointScale = useMemo(() => 800 * (gl.getPixelRatio() || 1), [gl]);
  const morphRef = useRef(viewMode === 'space' ? 1 : 0);
  const morphTargetRef = useRef(viewMode === 'space' ? 1 : 0);
  const selectionProgressRef = useRef(0);
  const selectionTargetRef = useRef(0);
  const connectorLineRef = useRef();
  const connectorHaloRef = useRef();
  const selectedCoreRef = useRef();
  const connectorPositionAttrRef = useRef();
  const lastHoverUpdateRef = useRef(0);
  const lastHoverIdxRef = useRef(null);

  // Only use refs for callbacks to avoid stale closures in event handlers
  const onHoverRef = useRef(onHoverStar);
  useEffect(() => { onHoverRef.current = onHoverStar; }, [onHoverStar]);

  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  useEffect(() => {
    morphTargetRef.current = viewMode === 'space' ? 1 : 0;
  }, [viewMode]);

  useEffect(() => {
    selectionProgressRef.current = 0;
    selectionTargetRef.current = selectedStarIndex == null ? 0 : 1;
    if (connectorLineRef.current) {
      connectorLineRef.current.opacity = 0;
    }
  }, [selectedStarIndex]);

  // Rebuild color attribute when mode changes
  useEffect(() => {
    if (!pointsRef.current || !data) return;
    const geo = pointsRef.current.geometry;
    const colors = new Float32Array(data.count * 3);
    if (colorMode === 'spectral') {
      for (let i = 0; i < data.count; i++)
        spectralColor(data.cis[i], colors, i);
    } else {
      // distRanks = percentile rank [0,1] → guarantees uniform color spread
      for (let i = 0; i < data.count; i++)
        distanceColor(data.distRanks[i], colors, i);
    }
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.attributes.aColor.needsUpdate = true;
  }, [colorMode, data]);

  // Geometry (positions, sizes, pm attributes)
  const geometry = useMemo(() => {
    if (!data) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('aSize',    new THREE.BufferAttribute(data.sizes,     1));
    geo.setAttribute('aPmRa',    new THREE.BufferAttribute(data.pmRas,     1));
    geo.setAttribute('aPmDec',   new THREE.BufferAttribute(data.pmDecs,    1));
    geo.setAttribute('aRaRad',   new THREE.BufferAttribute(data.raRads,    1));
    geo.setAttribute('aDecRad',  new THREE.BufferAttribute(data.decRads,   1));
    geo.setAttribute('aDistPc',  new THREE.BufferAttribute(data.distPcs,   1));
    geo.setAttribute('aMag',     new THREE.BufferAttribute(data.mags,      1));

    // Initial colors using percentile rank — uniform spread across full palette
    const colorsInit = new Float32Array(data.count * 3);
    for (let i = 0; i < data.count; i++)
      distanceColor(data.distRanks[i], colorsInit, i);
    geo.setAttribute('aColor', new THREE.BufferAttribute(colorsInit, 3));

    return geo;
  }, [data]);

  // Rotation ref for sphere mesh
  const rotRef = useRef(0);

  useFrame(() => {
    morphRef.current += (morphTargetRef.current - morphRef.current) * 0.12;
    if (materialRef.current) {
      materialRef.current.uniforms.uMorph.value = morphRef.current;
    }

    if (!pausedRef.current && groupRef.current && viewMode === 'sphere') {
      rotRef.current += 0.00008;
      groupRef.current.rotation.y = rotRef.current;
    }

    const selectedVisible = (
      selectedStarIndex != null
      && selectedStarIndex >= 0
      && selectedStarIndex < data.count
      && data.distPcs[selectedStarIndex] <= maxDistPc
      && (!visibleFromEarthOnly || data.mags[selectedStarIndex] <= 6)
    );

    if (!selectedVisible) {
      if (connectorLineRef.current) {
        connectorLineRef.current.opacity = 0;
      }
      return;
    }

    const selectedPosition = computeStarPosition(
      data,
      selectedStarIndex,
      timeOffset,
      morphRef.current
    );
    if (!selectedPosition) return;

    const target = selectionTargetRef.current;
    selectionProgressRef.current += (target - selectionProgressRef.current) * 0.12;
    const p = selectionProgressRef.current;
    if (connectorPositionAttrRef.current?.array) {
      const connector = connectorPositionAttrRef.current.array;
      connector[0] = 0;
      connector[1] = 0;
      connector[2] = 0;
      connector[3] = selectedPosition[0] * p;
      connector[4] = selectedPosition[1] * p;
      connector[5] = selectedPosition[2] * p;
      connectorPositionAttrRef.current.needsUpdate = true;
    }
    if (connectorLineRef.current) {
      connectorLineRef.current.opacity = 0.15 + 0.8 * p;
    }
    if (connectorHaloRef.current) {
      connectorHaloRef.current.position.set(
        selectedPosition[0],
        selectedPosition[1],
        selectedPosition[2]
      );
      const haloScale = 0.45 + p * 0.9;
      connectorHaloRef.current.scale.setScalar(haloScale);
    }
    if (selectedCoreRef.current) {
      selectedCoreRef.current.position.set(
        selectedPosition[0],
        selectedPosition[1],
        selectedPosition[2]
      );
    }
  });

  const handlePointerMove = useCallback((e) => {
    if (!hoverEnabled) {
      if (lastHoverIdxRef.current != null) {
        lastHoverIdxRef.current = null;
        onHoverRef.current?.(null);
      }
      return;
    }
    const now = performance.now();
    if (now - lastHoverUpdateRef.current < 50) return;
    lastHoverUpdateRef.current = now;
    if (!e.intersections || e.intersections.length === 0 || !data) {
      if (lastHoverIdxRef.current != null) {
        lastHoverIdxRef.current = null;
        onHoverRef.current?.(null);
      }
      return;
    }

    let visibleHit = null;
    for (let i = 0; i < e.intersections.length; i++) {
      const hit = e.intersections[i];
      const idx = hit.index;
      if (
        idx != null
        && data.distPcs[idx] <= maxDistPc
        && (!visibleFromEarthOnly || data.mags[idx] <= 6.0)
      ) {
        visibleHit = hit;
        break;
      }
    }

    if (!visibleHit || visibleHit.index == null) {
      if (lastHoverIdxRef.current != null) {
        lastHoverIdxRef.current = null;
        onHoverRef.current?.(null);
      }
      return;
    }

    const idx = visibleHit.index;
    if (lastHoverIdxRef.current === idx) return;
    lastHoverIdxRef.current = idx;
    const hip = Math.round(data.hipIds[idx]);
    const dist = data.distPcs[idx];
    const mag = data.mags[idx];
    const ci = data.cis[idx];
    const pmra = data.pmRas[idx];
    const pmdec = data.pmDecs[idx];
    const ra = data.raRads[idx];
    const dec = data.decRads[idx];
    const name = data.namesMap[hip] || (hip > 0 ? `HIP ${hip}` : `Star #${idx + 1}`);
    onHoverRef.current?.({ idx, name, dist, mag, ci, hip, pmra, pmdec, ra, dec });
  }, [data, maxDistPc, visibleFromEarthOnly, hoverEnabled]);

  const handlePointerLeave = useCallback(() => {
    if (lastHoverIdxRef.current != null) {
      lastHoverIdxRef.current = null;
      onHoverRef.current?.(null);
    }
  }, []);

  if (!geometry) return null;

  return (
    <group ref={groupRef} scale={500}>
      <points
        ref={pointsRef}
        geometry={geometry}
        onPointerMove={hoverEnabled ? handlePointerMove : undefined}
        onPointerLeave={handlePointerLeave}
      >
        <shaderMaterial
          ref={materialRef}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={{
            uTime: { value: timeOffset },
            uMaxDistPc: { value: maxDistPc },
            uPointScale: { value: pointScale },
            uVisibleFromEarthOnly: { value: visibleFromEarthOnly ? 1 : 0 },
            uMorph: { value: viewMode === 'space' ? 1 : 0 },
            uCatalogMaxDistPc: { value: data.maxDistPc },
          }}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite={false}
          vertexColors={false}
        />
      </points>

      {selectedStarIndex != null && (
        <>
          <line renderOrder={3}>
            <bufferGeometry>
              <bufferAttribute
                ref={connectorPositionAttrRef}
                attach="attributes-position"
                args={[new Float32Array(6), 3]}
              />
            </bufferGeometry>
            <lineBasicMaterial
              ref={connectorLineRef}
              color="#ffdc73"
              transparent
              opacity={0}
            />
          </line>
          <mesh ref={connectorHaloRef} position={[0, 0, 0]} renderOrder={4}>
            <sphereGeometry args={[0.03, 14, 14]} />
            <meshBasicMaterial color="#fff3c6" transparent opacity={0.35} />
          </mesh>
          <mesh ref={selectedCoreRef} position={[0, 0, 0]} renderOrder={5}>
            <sphereGeometry args={[0.012, 14, 14]} />
            <meshStandardMaterial
              color="#ffe8a3"
              emissive="#ffc857"
              emissiveIntensity={2}
              roughness={0.2}
            />
          </mesh>
        </>
      )}
    </group>
  );
}
