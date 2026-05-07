import { useRef, useMemo, useEffect, useCallback } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { getDistanceColorRGB, getSpectralColorRGB, getStarColorRGB } from './starColor';
import { buildConstellationModel } from './constellations';

// NOTE: keep identical to MAS_TO_RAD in App.jsx — both GPU vertex shader and CPU raycasting must agree
const MAS_TO_RAD = 4.84813681e-9;

// ─── Color helpers (computed CPU-side per star, stored as color attribute) ───
function distanceColor(t, out, i) {
  const [r, g, b] = getDistanceColorRGB(t);
  out[i * 3] = r;
  out[i * 3 + 1] = g;
  out[i * 3 + 2] = b;
}

function spectralColor(ci, out, i) {
  const [r, g, b] = getSpectralColorRGB(ci);
  out[i * 3] = r;
  out[i * 3 + 1] = g;
  out[i * 3 + 2] = b;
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

// Allocation-free version: writes directly into typed array at offset `off`
function fillStarPosition(data, idx, timeOffset, morph, arr, off) {
  if (!data || idx < 0 || idx >= data.count) {
    arr[off] = 0; arr[off + 1] = 0; arr[off + 2] = 0;
    return;
  }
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
  arr[off] = x * radius; arr[off + 1] = y * radius; arr[off + 2] = z * radius;
}

// Like fillStarPosition but clamps the output radius to stay inside the viewing frustum.
// Camera is at world z=760; group scale=500 → camera at 1.52 group units. Stars at
// morph>0 can reach r=15 group units (7500 world), going behind the camera when the
// constellation is in view. Clamping to 1.45 keeps everything in front while still
// following the star's angular position (and partial depth) through the morph.
const _IAU_LINE_MAX_R = 1.45;
const _IAU_LINE_MAX_R2 = _IAU_LINE_MAX_R * _IAU_LINE_MAX_R;
const LABEL_FADE_NEAR = 120;
const LABEL_FADE_FAR = 520;
const LABEL_SCALE_MIN = 0.12;
const LABEL_SCALE_MAX = 1;
function fillStarPositionClamped(data, idx, timeOffset, morph, arr, off) {
  fillStarPosition(data, idx, timeOffset, morph, arr, off);
  const x = arr[off], y = arr[off + 1], z = arr[off + 2];
  const len2 = x * x + y * y + z * z;
  if (len2 > _IAU_LINE_MAX_R2) {
    const s = _IAU_LINE_MAX_R / Math.sqrt(len2);
    arr[off] = x * s; arr[off + 1] = y * s; arr[off + 2] = z * s;
  }
}

function applyLabelCameraPresentation(label, distanceToCamera, cameraWorldPosition) {
  const visibility = THREE.MathUtils.smoothstep(distanceToCamera, LABEL_FADE_NEAR, LABEL_FADE_FAR);
  if (visibility <= 0.02) {
    label.visible = false;
    return;
  }
  label.visible = true;
  label.lookAt(cameraWorldPosition);
  label.scale.setScalar(
    THREE.MathUtils.lerp(LABEL_SCALE_MIN, LABEL_SCALE_MAX, visibility)
  );
  if (label.material) {
    if (!label.userData.labelMaterialReady) {
      label.material.transparent = true;
      label.material.side = THREE.FrontSide;
      label.material.depthWrite = false;
      label.material.needsUpdate = true;
      label.userData.labelMaterialReady = true;
    }
    label.material.opacity = visibility;
  }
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
  attribute float aTempK;
  attribute float aTwinkle;

  uniform float uTime;
  uniform float uAnimTime;
  uniform float uMaxDistPc;
  uniform float uPointScale;
  uniform float uMorph;
  uniform float uCatalogMaxDistPc;
  uniform vec3 uObserverDir;

  varying vec3  vColor;
  varying float vDist;
  varying float vMaxDist;
  varying float vMag;
  varying float vTwinkle;
  varying float vObserverDot;
  varying float vTempK;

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
    vTempK   = aTempK;
    vObserverDot = dot(normalize(movedPos), normalize(uObserverDir));
    float twinkleWave = sin(uAnimTime * (0.32 + fract(aTwinkle * 5.0) * 0.62) + aTwinkle * 6.28318);
    vTwinkle = 0.72 + 0.28 * (0.5 + 0.5 * twinkleWave);

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    float camDist = -mvPosition.z;
    float spaceBoost = mix(1.0, 1.95, pow(uMorph, 1.18));
    gl_PointSize = (aSize * uPointScale * vTwinkle * spaceBoost) / max(camDist, 1.0);
    gl_Position  = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  precision highp int;

  uniform float uMaxDistPc;
  uniform float uVisibleFromEarthOnly;
  uniform float uObserverSkyOnly;
  uniform float uMorph;
  uniform float uShimmerIntensity;
  uniform float uStarIntensity;
  uniform float uTempFilterEnabled;
  uniform float uTempMinK;
  uniform float uTempMaxK;

  varying vec3  vColor;
  varying float vDist;
  varying float vMaxDist;
  varying float vMag;
  varying float vTwinkle;
  varying float vObserverDot;
  varying float vTempK;

  void main() {
    if (vDist > vMaxDist) discard;
    if (uVisibleFromEarthOnly > 0.5 && vMag > 6.0) discard;
    if (uObserverSkyOnly > 0.5 && vObserverDot < 0.0) discard;
    if (uTempFilterEnabled > 0.5 && (vTempK < uTempMinK || vTempK > uTempMaxK)) discard;

    // Distance fade
    float fade =
      0.30 + 0.70 * (1.0 - smoothstep(uMaxDistPc * 0.82, uMaxDistPc, vDist));

    // Radial glow: intensity = (1-r)^3
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv) * 2.0;
    if (r > 1.0) discard;
    float glow = pow(1.0 - r, 3.0);

    // Soft corona
    float corona = pow(max(0.0, 1.0 - r * 1.6), 6.0);

    float twinkle = 0.85 + 0.35 * vTwinkle;
    float shimmer = mix(1.0, twinkle, clamp(uShimmerIntensity, 0.0, 1.0));
    float shimmerBoost = 1.0 + max(0.0, uShimmerIntensity - 1.0) * 0.35;
    float spaceBoost = mix(1.0, 1.7, pow(uMorph, 1.2));
    vec3 color = vColor * shimmer * shimmerBoost * uStarIntensity;
    gl_FragColor = vec4(
      color * (glow + corona * 0.5) * spaceBoost,
      (glow + corona * 0.3) * fade * shimmer * mix(1.0, 1.22, uMorph)
    );
  }
`;

// ─── Component ───────────────────────────────────────────────────────────────
export function StarField({
  data,
  colorMode,
  viewMorph,
  timeOffset,
  maxDistPc,
  visibleFromEarthOnly,
  observerSkyOnly,
  observerDirection,
  constellationModel,
  showConstellations,
  selectedStarIndex,
  selectedConstellationId,
  hoveredConstellationId,
  hoveredStarIndex,
  hoverEnabled,
  onHoverStar,
  onSelectStar,
  onSelectConstellation,
  onHoverConstellation,
  paused,
  shimmerIntensity = 1,
  starIntensity = 1,
  constellationOpacity = 1,
  suppressClickUntil = 0,
  temperatureFilterEnabled = false,
  temperatureMinK = 2400,
  temperatureMaxK = 14000,
  iauAllLineBuffer = null,
  iauSelectedLineBuffer = null,
  iauZodiacLineBuffer = null,
  iauAllLineIndexPairs = null,
  iauSelectedLineIndexPairs = null,
  iauZodiacLineIndexPairs = null,
  selectedIauConstellationId = null,
  highlightAllZodiac = false,
  onConstellationOffscreen = null,
  constellationTargetRef = null,
}) {
  const groupRef = useRef();
  const pointsRef = useRef();
  const materialRef = useRef();
  const constellationPositionAttrRef = useRef();
  const selectedConstellationPositionAttrRef = useRef();
  const constellationCompactMapRef = useRef([]); // Maps compacted index to original pairIndex
  const constellationMaterialRef = useRef();
  const selectedConstellationMaterialRef = useRef();
  const hoverRingRef = useRef();
  const observerRingRef = useRef();
  const constellationMarkerRefs = useRef([]);
  const constellationLabelRefs = useRef([]);
  const { gl, camera } = useThree();
  const pointScale = useMemo(() => 800 * (gl.getPixelRatio() || 1), [gl]);
  const morphRef = useRef(viewMorph);
  const morphTargetRef = useRef(viewMorph);
  const selectionProgressRef = useRef(0);
  const selectionTargetRef = useRef(0);
  const connectorLineRef = useRef();
  const selectedCoreRef = useRef();
  const connectorPulseRefs = useRef([]);
  const connectorPositionAttrRef = useRef();
  const lastHoverUpdateRef = useRef(0);
  const lastHoverIdxRef = useRef(null);
  const pendingHoverIdxRef = useRef(null);
  const pendingHoverSinceRef = useRef(0);
  const onSelectRef = useRef(onSelectStar);
  const onSelectConstellationRef = useRef(onSelectConstellation);
  const onHoverConstellationRef = useRef(onHoverConstellation);
  const pickLocalPosRef = useRef(new THREE.Vector3());
  const pickWorldPosRef = useRef(new THREE.Vector3());
  const pickScreenPosRef = useRef(new THREE.Vector3());
  const cameraDirectionRef = useRef(new THREE.Vector3(0, 0, 1));
  const observerDirectionRef = useRef(new THREE.Vector3(0, 0, 1));
  const observerRingQuaternionRef = useRef(new THREE.Quaternion());
  const observerRingBaseNormalRef = useRef(new THREE.Vector3(0, 0, 1));
  const hoverRingQuaternionRef = useRef(new THREE.Quaternion());
  const hoverRingBaseNormalRef = useRef(new THREE.Vector3(0, 0, 1));
  const hoverClearDeadlineRef = useRef(0);
  const cameraRightRef = useRef(new THREE.Vector3(1, 0, 0));
  const cameraUpRef = useRef(new THREE.Vector3(0, 1, 0));
  const labelWorldPosRef = useRef(new THREE.Vector3());
  const pointerDownClientRef = useRef({ x: 0, y: 0 });
  const iauAllLinesRef = useRef();
  const iauSelectedLinesRef = useRef();
  const iauZodiacLinesRef = useRef();
  const iauEclipticRingRef = useRef();
  const iauSelectedStarGlowRef = useRef();
  const iauAllLinesPosAttrRef = useRef(null);
  const iauSelectedLinesPosAttrRef = useRef(null);
  const iauZodiacLinesPosAttrRef = useRef(null);
  const iauGlowPosAttrRef = useRef(null);
  const iauGlowIndicesRef = useRef(null); // unique star indices for glow points
  const iauLabelRefs = useRef([]);
  const _edgeArrowVec = useRef(new THREE.Vector3());
  const onConstellationOffscreenRef = useRef(onConstellationOffscreen);
  const derivedConstellationModel = useMemo(
    () => constellationModel ?? buildConstellationModel(data),
    [constellationModel, data]
  );
  const constellationPairs = derivedConstellationModel.pairs;
  const constellationById = useMemo(
    () => new Map(derivedConstellationModel.constellations.map((entry) => [entry.id, entry])),
    [derivedConstellationModel]
  );
  const selectedConstellation = useMemo(
    () => (
      selectedConstellationId
        ? constellationById.get(selectedConstellationId) ?? null
        : null
    ),
    [constellationById, selectedConstellationId]
  );
  const hoveredConstellation = useMemo(
    () => (
      hoveredConstellationId
        ? constellationById.get(hoveredConstellationId) ?? null
        : null
    ),
    [constellationById, hoveredConstellationId]
  );
  const activeConstellation = selectedConstellation ?? (showConstellations ? hoveredConstellation : null);
  const iauSelectedUniqueIndexes = useMemo(() => {
    if (!iauSelectedLineIndexPairs?.length) return [];
    const seen = new Set();
    const result = [];
    for (const idx of iauSelectedLineIndexPairs) {
      if (idx != null && idx >= 0 && !seen.has(idx)) {
        seen.add(idx);
        result.push(idx);
      }
    }
    return result;
  }, [iauSelectedLineIndexPairs]);
  const connectorColor = useMemo(() => {
    const [r, g, b] = getStarColorRGB(colorMode, data, selectedStarIndex);
    return new THREE.Color(r, g, b);
  }, [colorMode, data, selectedStarIndex]);

  // Only use refs for callbacks to avoid stale closures in event handlers
  const onHoverRef = useRef(onHoverStar);
  useEffect(() => { onHoverRef.current = onHoverStar; }, [onHoverStar]);
  useEffect(() => { onSelectRef.current = onSelectStar; }, [onSelectStar]);
  useEffect(() => { onSelectConstellationRef.current = onSelectConstellation; }, [onSelectConstellation]);
  useEffect(() => { onHoverConstellationRef.current = onHoverConstellation; }, [onHoverConstellation]);
  useEffect(() => { onConstellationOffscreenRef.current = onConstellationOffscreen; }, [onConstellationOffscreen]);
  useEffect(() => { iauLabelRefs.current = []; }, [selectedIauConstellationId]);

  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => {
    const direction = Array.isArray(observerDirection) ? observerDirection : [0, 0, 1];
    observerDirectionRef.current.set(direction[0], direction[1], direction[2]).normalize();
  }, [observerDirection]);

  useEffect(() => {
    morphTargetRef.current = Math.max(0, Math.min(1, viewMorph));
  }, [viewMorph]);

  // IAU all-constellation line positions — dynamic (morph follows stars) when index pairs available
  useEffect(() => {
    if (!iauAllLinesRef.current) return;
    const geo = iauAllLinesRef.current.geometry;
    if (iauAllLineIndexPairs?.length) {
      const posArr = new Float32Array(iauAllLineIndexPairs.length * 3);
      const attr = new THREE.BufferAttribute(posArr, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      iauAllLinesPosAttrRef.current = attr;
    } else if (iauAllLineBuffer?.length) {
      const attr = new THREE.BufferAttribute(new Float32Array(iauAllLineBuffer), 3);
      geo.setAttribute('position', attr);
      iauAllLinesPosAttrRef.current = null;
    }
    if (geo.attributes.position) geo.attributes.position.needsUpdate = true;
  }, [iauAllLineIndexPairs, iauAllLineBuffer]);

  // Zodiac-only line positions
  useEffect(() => {
    if (!iauZodiacLinesRef.current) return;
    const geo = iauZodiacLinesRef.current.geometry;
    if (iauZodiacLineIndexPairs?.length) {
      const posArr = new Float32Array(iauZodiacLineIndexPairs.length * 3);
      const attr = new THREE.BufferAttribute(posArr, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      iauZodiacLinesPosAttrRef.current = attr;
    } else if (iauZodiacLineBuffer?.length) {
      const attr = new THREE.BufferAttribute(new Float32Array(iauZodiacLineBuffer), 3);
      geo.setAttribute('position', attr);
      iauZodiacLinesPosAttrRef.current = null;
    } else {
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      iauZodiacLinesPosAttrRef.current = null;
    }
    if (geo.attributes.position) geo.attributes.position.needsUpdate = true;
  }, [iauZodiacLineIndexPairs, iauZodiacLineBuffer]);

  // Selected constellation line positions + camera pan
  useEffect(() => {
    if (!iauSelectedLinesRef.current) return;
    const geo = iauSelectedLinesRef.current.geometry;
    if (iauSelectedLineIndexPairs?.length) {
      const posArr = new Float32Array(iauSelectedLineIndexPairs.length * 3);
      const attr = new THREE.BufferAttribute(posArr, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      iauSelectedLinesPosAttrRef.current = attr;
    } else if (iauSelectedLineBuffer?.length) {
      const attr = new THREE.BufferAttribute(new Float32Array(iauSelectedLineBuffer), 3);
      geo.setAttribute('position', attr);
      iauSelectedLinesPosAttrRef.current = null;
    } else {
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      iauSelectedLinesPosAttrRef.current = null;
    }
    if (geo.attributes.position) geo.attributes.position.needsUpdate = true;
  }, [iauSelectedLineIndexPairs, iauSelectedLineBuffer]);

  // Glow points: deduplicate unique star indices from selected constellation
  useEffect(() => {
    if (!iauSelectedStarGlowRef.current) return;
    const geo = iauSelectedStarGlowRef.current.geometry;
    if (iauSelectedLineIndexPairs?.length) {
      // Deduplicate star indices
      const uniqueIndices = Array.from(new Set(iauSelectedLineIndexPairs)).filter((i) => i >= 0);
      const posArr = new Float32Array(uniqueIndices.length * 3);
      const attr = new THREE.BufferAttribute(posArr, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', attr);
      iauGlowPosAttrRef.current = attr;
      iauGlowIndicesRef.current = new Int32Array(uniqueIndices);
    } else if (iauSelectedLineBuffer?.length) {
      // Fallback: use static sphere coords
      const seen = new Set();
      const pts = [];
      for (let i = 0; i < iauSelectedLineBuffer.length; i += 3) {
        const key = `${Math.round(iauSelectedLineBuffer[i] * 1000)},${Math.round(iauSelectedLineBuffer[i + 1] * 1000)},${Math.round(iauSelectedLineBuffer[i + 2] * 1000)}`;
        if (!seen.has(key)) {
          seen.add(key);
          pts.push(iauSelectedLineBuffer[i], iauSelectedLineBuffer[i + 1], iauSelectedLineBuffer[i + 2]);
        }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
      iauGlowPosAttrRef.current = null;
      iauGlowIndicesRef.current = null;
    } else {
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
      iauGlowPosAttrRef.current = null;
      iauGlowIndicesRef.current = null;
    }
    if (geo.attributes.position) geo.attributes.position.needsUpdate = true;
  }, [iauSelectedLineIndexPairs, iauSelectedLineBuffer]);

  useEffect(() => {
    selectionProgressRef.current = 0;
    selectionTargetRef.current = selectedStarIndex == null ? 0 : 1;
    if (connectorLineRef.current) {
      connectorLineRef.current.opacity = 0;
    }
  }, [selectedStarIndex]);

  const isVisibleByFilters = useCallback((idx, morphValue = morphRef.current) => {
    if (!data || idx == null || idx < 0 || idx >= data.count) return false;
    if (data.distPcs[idx] > maxDistPc) return false;
    if (visibleFromEarthOnly && data.mags[idx] > 6.0) return false;
    if (
      temperatureFilterEnabled
      && (data.tempKs[idx] < temperatureMinK || data.tempKs[idx] > temperatureMaxK)
    ) {
      return false;
    }
    if (!observerSkyOnly) return true;

    const local = computeStarPosition(data, idx, timeOffset, morphValue);
    if (!local) return false;
    const mag = Math.hypot(local[0], local[1], local[2]) || 1;
    const dot = (
      (local[0] / mag) * observerDirectionRef.current.x
      + (local[1] / mag) * observerDirectionRef.current.y
      + (local[2] / mag) * observerDirectionRef.current.z
    );
    return dot >= 0;
  }, [
    data,
    maxDistPc,
    observerSkyOnly,
    temperatureFilterEnabled,
    temperatureMaxK,
    temperatureMinK,
    timeOffset,
    visibleFromEarthOnly,
  ]);

  const getBestVisibleHit = useCallback((e) => {
    if (!data || !e.intersections || e.intersections.length === 0 || !groupRef.current) {
      return null;
    }

    const pointer = e.pointer ?? { x: 0, y: 0 };
    const local = pickLocalPosRef.current;
    const world = pickWorldPosRef.current;
    const screen = pickScreenPosRef.current;
    const outsideSphereMode = morphRef.current < 0.08 && camera.position.length() > 520;
    if (outsideSphereMode) {
      cameraDirectionRef.current.copy(camera.position).normalize();
    }
    let best = null;
    let bestScore = Number.POSITIVE_INFINITY;
    const maxPointerDistanceSq = 0.0045;

    for (let i = 0; i < e.intersections.length; i++) {
      const hit = e.intersections[i];
      const idx = hit.index;
      if (idx == null || !isVisibleByFilters(idx)) continue;

      const pickMorph = outsideSphereMode ? 0 : morphRef.current;
      const pos = computeStarPosition(data, idx, timeOffset, pickMorph);
      if (!pos) continue;
      local.set(pos[0], pos[1], pos[2]);
      if (outsideSphereMode) {
        const inv = 1 / (Math.hypot(local.x, local.y, local.z) || 1);
        const facing =
          local.x * inv * cameraDirectionRef.current.x
          + local.y * inv * cameraDirectionRef.current.y
          + local.z * inv * cameraDirectionRef.current.z;
        if (facing < 0.1) continue;
      }
      world.copy(local).applyMatrix4(groupRef.current.matrixWorld);
      screen.copy(world).project(camera);
      const dx = screen.x - pointer.x;
      const dy = screen.y - pointer.y;
      const pointerDistanceSq = dx * dx + dy * dy;
      if (pointerDistanceSq > maxPointerDistanceSq) continue;
      const rayDistanceSq = e.ray.distanceSqToPoint(world);
      const score = pointerDistanceSq * 0.85 + rayDistanceSq * 0.15;
      if (score < bestScore) {
        bestScore = score;
        best = idx;
      }
    }

    return best;
  }, [camera, data, isVisibleByFilters, timeOffset]);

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
    geo.setAttribute('aTempK',   new THREE.BufferAttribute(data.tempKs,    1));
    geo.setAttribute('aMag',     new THREE.BufferAttribute(data.mags,      1));
    const twinkles = new Float32Array(data.count);
    for (let i = 0; i < data.count; i++) {
      const seeded = Math.sin((i + 1) * 12.9898) * 43758.5453123;
      twinkles[i] = seeded - Math.floor(seeded);
    }
    geo.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 1));

    // Initial colors using percentile rank — uniform spread across full palette
    const colorsInit = new Float32Array(data.count * 3);
    for (let i = 0; i < data.count; i++)
      distanceColor(data.distRanks[i], colorsInit, i);
    geo.setAttribute('aColor', new THREE.BufferAttribute(colorsInit, 3));

    return geo;
  }, [data]);

  // Rotation ref for sphere mesh
  const rotRef = useRef(0);

  // Ecliptic ring geometry: great circle at 23.44° inclination (symbolic ecliptic)
  const eclipticPoints = useMemo(() => {
    const N = 128;
    const eps = 23.44 * (Math.PI / 180);
    const arr = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2;
      arr[i * 3 + 0] = Math.cos(t);
      arr[i * 3 + 1] = -Math.sin(t) * Math.sin(eps);
      arr[i * 3 + 2] = Math.sin(t) * Math.cos(eps);
    }
    return arr;
  }, []);

  // eslint-disable-next-line react-hooks/immutability
  useFrame((state) => {
    morphRef.current += (morphTargetRef.current - morphRef.current) * 0.12;
    if (materialRef.current) {
      materialRef.current.uniforms.uMorph.value = morphRef.current;
      materialRef.current.uniforms.uAnimTime.value = state.clock.elapsedTime;
      materialRef.current.uniforms.uObserverSkyOnly.value = observerSkyOnly ? 1 : 0;
      materialRef.current.uniforms.uObserverDir.value.copy(observerDirectionRef.current);
      materialRef.current.uniforms.uShimmerIntensity.value = shimmerIntensity;
      materialRef.current.uniforms.uStarIntensity.value = starIntensity;
      materialRef.current.uniforms.uTempFilterEnabled.value = temperatureFilterEnabled ? 1 : 0;
      materialRef.current.uniforms.uTempMinK.value = temperatureMinK;
      materialRef.current.uniforms.uTempMaxK.value = temperatureMaxK;
    }

    if (!pausedRef.current && groupRef.current && morphRef.current < 0.999) {
      rotRef.current += 0.00008 * (1 - morphRef.current);
      groupRef.current.rotation.y = rotRef.current;
    }

    const shouldDrawConstellations = showConstellations || Boolean(activeConstellation);
    if (constellationPositionAttrRef.current?.array && constellationPairs.length > 0) {
      if (!shouldDrawConstellations) {
        if (constellationMaterialRef.current) constellationMaterialRef.current.opacity = 0;
      } else {
        const arr = constellationPositionAttrRef.current.array;
        const compactMap = [];
        let ptr = 0;
        for (let i = 0; i < constellationPairs.length; i++) {
          const [a, b] = constellationPairs[i];
          if (!isVisibleByFilters(a, morphRef.current) || !isVisibleByFilters(b, morphRef.current)) {
            continue;
          }
          if (!data || a < 0 || a >= data.count || b < 0 || b >= data.count) continue;
          compactMap.push(i); // Track original pair index
          // Use clamped variant to prevent lines from shooting behind the camera at high morph.
          fillStarPositionClamped(data, a, timeOffset, morphRef.current, arr, ptr);
          fillStarPositionClamped(data, b, timeOffset, morphRef.current, arr, ptr + 3);
          ptr += 6;
        }
        constellationCompactMapRef.current = compactMap;
        while (ptr < arr.length) arr[ptr++] = 0;
        constellationPositionAttrRef.current.needsUpdate = true;
        if (constellationMaterialRef.current) {
          constellationMaterialRef.current.opacity = showConstellations
            ? (0.038 + 0.028 * (1 - morphRef.current)) * constellationOpacity
            : 0.016 * constellationOpacity;
        }
      }
    }

    if (selectedConstellationPositionAttrRef.current?.array) {
      const arr = selectedConstellationPositionAttrRef.current.array;
      if (!activeConstellation || activeConstellation.pairIndexes.length === 0) {
        arr.fill(0);
        selectedConstellationPositionAttrRef.current.needsUpdate = true;
        if (selectedConstellationMaterialRef.current) selectedConstellationMaterialRef.current.opacity = 0;
      } else {
        let ptr = 0;
        for (const pairIndex of activeConstellation.pairIndexes) {
          const [a, b] = constellationPairs[pairIndex] ?? [];
          if (a == null || b == null) continue;
          if (!isVisibleByFilters(a, morphRef.current) || !isVisibleByFilters(b, morphRef.current)) {
            continue;
          }
          const pa = computeStarPosition(data, a, timeOffset, morphRef.current);
          const pb = computeStarPosition(data, b, timeOffset, morphRef.current);
          if (!pa || !pb) continue;
          arr[ptr++] = pa[0];
          arr[ptr++] = pa[1];
          arr[ptr++] = pa[2];
          arr[ptr++] = pb[0];
          arr[ptr++] = pb[1];
          arr[ptr++] = pb[2];
        }
        while (ptr < arr.length) arr[ptr++] = 0;
        selectedConstellationPositionAttrRef.current.needsUpdate = true;
        if (selectedConstellationMaterialRef.current) {
          selectedConstellationMaterialRef.current.opacity = selectedConstellation ? 0.34 : 0.24;
        }
      }
    }

    // IAU constellation line dynamic position updates (follow stars through morph)
    const morphNow = morphRef.current;
    if (iauAllLinesPosAttrRef.current && iauAllLineIndexPairs?.length) {
      const posArr = iauAllLinesPosAttrRef.current.array;
      for (let i = 0; i < iauAllLineIndexPairs.length; i++) {
        fillStarPositionClamped(data, iauAllLineIndexPairs[i], timeOffset, morphNow, posArr, i * 3);
      }
      iauAllLinesPosAttrRef.current.needsUpdate = true;
    }
    if (iauZodiacLinesPosAttrRef.current && iauZodiacLineIndexPairs?.length) {
      const posArr = iauZodiacLinesPosAttrRef.current.array;
      for (let i = 0; i < iauZodiacLineIndexPairs.length; i++) {
        fillStarPositionClamped(data, iauZodiacLineIndexPairs[i], timeOffset, morphNow, posArr, i * 3);
      }
      iauZodiacLinesPosAttrRef.current.needsUpdate = true;
    }
    if (iauSelectedLinesPosAttrRef.current && iauSelectedLineIndexPairs?.length) {
      const posArr = iauSelectedLinesPosAttrRef.current.array;
      for (let i = 0; i < iauSelectedLineIndexPairs.length; i++) {
        fillStarPosition(data, iauSelectedLineIndexPairs[i], timeOffset, morphNow, posArr, i * 3);
      }
      iauSelectedLinesPosAttrRef.current.needsUpdate = true;
      // Compute morphed centroid in world coords for camera follow + edge arrow.
      // constellationTargetRef is a shared ref intentionally written by this child.
      if (constellationTargetRef) {
        const n = iauSelectedLineIndexPairs.length;
        let lx = 0, ly = 0, lz = 0;
        for (let i = 0; i < n; i++) {
          lx += posArr[i * 3]; ly += posArr[i * 3 + 1]; lz += posArr[i * 3 + 2];
        }
        lx /= n; ly /= n; lz /= n;
        const theta = rotRef.current;
        const wx = (lx * Math.cos(theta) + lz * Math.sin(theta)) * 500;
        const wy = ly * 500;
        const wz = (-lx * Math.sin(theta) + lz * Math.cos(theta)) * 500;
        // eslint-disable-next-line react-hooks/immutability
        constellationTargetRef.current = [wx, wy, wz];
      }
    } else if (constellationTargetRef) {
      constellationTargetRef.current = null;
    }
    if (iauGlowPosAttrRef.current && iauGlowIndicesRef.current?.length) {
      const posArr = iauGlowPosAttrRef.current.array;
      const glowIdxs = iauGlowIndicesRef.current;
      for (let i = 0; i < glowIdxs.length; i++) {
        fillStarPosition(data, glowIdxs[i], timeOffset, morphNow, posArr, i * 3);
      }
      iauGlowPosAttrRef.current.needsUpdate = true;
    }

    // IAU constellation star name labels — follow stars with morph, billboard to camera
    if (selectedIauConstellationId && iauLabelRefs.current.length) {
      cameraRightRef.current.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      cameraUpRef.current.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
      for (let i = 0; i < iauLabelRefs.current.length; i++) {
        const label = iauLabelRefs.current[i];
        if (!label) continue;
        const starIndex = iauSelectedUniqueIndexes[i];
        if (starIndex == null) { label.visible = false; continue; }
        const pos = computeStarPosition(data, starIndex, timeOffset, morphRef.current);
        if (!pos) { label.visible = false; continue; }
        const mag = Math.hypot(pos[0], pos[1], pos[2]) || 1;
        label.visible = true;
        label.position.set(
          pos[0] + cameraRightRef.current.x * 0.022 + (pos[0] / mag) * 0.016,
          pos[1] + cameraRightRef.current.y * 0.022 + (pos[1] / mag) * 0.016,
          pos[2] + cameraRightRef.current.z * 0.022 + (pos[2] / mag) * 0.016
        );
        labelWorldPosRef.current.copy(label.position);
        groupRef.current.localToWorld(labelWorldPosRef.current);
        const distanceToCamera = labelWorldPosRef.current.distanceTo(camera.position);
        applyLabelCameraPresentation(label, distanceToCamera, camera.position);
      }
    }

    // Edge arrow: project selected constellation centroid to screen, signal callback if off-screen
    if (onConstellationOffscreenRef.current && selectedIauConstellationId) {
      // Prefer morphed centroid from constellationTargetRef; fall back to sphere-mode static buffer
      let wx, wy, wz;
      if (constellationTargetRef?.current) {
        wx = constellationTargetRef.current[0];
        wy = constellationTargetRef.current[1];
        wz = constellationTargetRef.current[2];
      } else {
        const buf = iauSelectedLineBuffer;
        if (buf?.length) {
          let cx = 0, cy = 0, cz = 0;
          const n = buf.length / 3;
          for (let i = 0; i < buf.length; i += 3) {
            cx += buf[i]; cy += buf[i + 1]; cz += buf[i + 2];
          }
          cx /= n; cy /= n; cz /= n;
          const len = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1;
          cx /= len; cy /= len; cz /= len;
          const theta = rotRef.current;
          wx = (cx * Math.cos(theta) + cz * Math.sin(theta)) * 500;
          wy = cy * 500;
          wz = (-cx * Math.sin(theta) + cz * Math.cos(theta)) * 500;
        }
      }
      if (wx != null) {
        const v = _edgeArrowVec.current;
        v.set(wx, wy, wz);
        v.project(state.camera);
        // z > 1 means behind camera in Three.js NDC; flip x/y to recover direction
        const behind = v.z > 1;
        const nx = behind ? -v.x : v.x;
        const ny = behind ? -v.y : v.y;
        const onscreen = !behind && Math.abs(nx) < 0.82 && Math.abs(ny) < 0.82;
        onConstellationOffscreenRef.current(onscreen ? null : { ndcX: nx, ndcY: ny, worldX: wx, worldY: wy, worldZ: wz });
      } else {
        onConstellationOffscreenRef.current(null);
      }
    } else if (onConstellationOffscreenRef.current) {
      onConstellationOffscreenRef.current(null);
    }

    // IAU constellation line opacity
    if (iauAllLinesRef.current?.material) {
      iauAllLinesRef.current.material.opacity = showConstellations
        ? 0.055 * constellationOpacity
        : 0;
    }
    if (iauSelectedLinesRef.current?.material) {
      iauSelectedLinesRef.current.material.opacity = selectedIauConstellationId
        ? 0.75 * constellationOpacity
        : 0;
    }
    if (iauZodiacLinesRef.current?.material) {
      iauZodiacLinesRef.current.material.opacity = showConstellations
        ? (highlightAllZodiac ? 0.38 : 0.12) * constellationOpacity
        : 0;
    }
    // Ecliptic ring: animated pulse when highlighting zodiac
    if (iauEclipticRingRef.current?.material) {
      const t = state.clock.elapsedTime;
      const pulse = highlightAllZodiac ? (0.55 + 0.45 * Math.sin(t * 1.8)) : 0;
      iauEclipticRingRef.current.material.opacity = showConstellations
        ? pulse * 0.4 * constellationOpacity
        : 0;
    }
    // Star glow for selected constellation: golden pulsing points
    if (iauSelectedStarGlowRef.current?.material) {
      const t = state.clock.elapsedTime;
      const pulse = selectedIauConstellationId
        ? (0.55 + 0.45 * Math.sin(t * 2.8)) * constellationOpacity
        : 0;
      iauSelectedStarGlowRef.current.material.opacity = pulse;
      if (iauSelectedStarGlowRef.current.material.size !== undefined) {
        iauSelectedStarGlowRef.current.material.size = 10 + 4 * Math.sin(t * 2.8);
      }
    }

    if (hoverRingRef.current) {
      if (hoveredStarIndex == null || !isVisibleByFilters(hoveredStarIndex, morphRef.current)) {
        hoverRingRef.current.visible = false;
      } else {
        const hoverPosition = computeStarPosition(data, hoveredStarIndex, timeOffset, morphRef.current);
        if (!hoverPosition) {
          hoverRingRef.current.visible = false;
        } else {
          hoverRingRef.current.visible = true;
          hoverRingRef.current.position.set(hoverPosition[0], hoverPosition[1], hoverPosition[2]);
          const hoverMagnitude = Math.hypot(hoverPosition[0], hoverPosition[1], hoverPosition[2]) || 1;
          pickLocalPosRef.current.set(
            hoverPosition[0] / hoverMagnitude,
            hoverPosition[1] / hoverMagnitude,
            hoverPosition[2] / hoverMagnitude
          );
          hoverRingQuaternionRef.current.setFromUnitVectors(
            hoverRingBaseNormalRef.current,
            pickLocalPosRef.current
          );
          hoverRingRef.current.quaternion.copy(hoverRingQuaternionRef.current);
          hoverRingRef.current.scale.setScalar(1);
        }
      }
    }

    if (observerRingRef.current) {
      observerRingRef.current.visible = observerSkyOnly;
      if (observerSkyOnly) {
        observerRingQuaternionRef.current.setFromUnitVectors(
          observerRingBaseNormalRef.current,
          observerDirectionRef.current
        );
        observerRingRef.current.quaternion.copy(observerRingQuaternionRef.current);
      }
    }

    const selectedVisible = selectedStarIndex != null
      && isVisibleByFilters(selectedStarIndex, morphRef.current);

    if (!selectedVisible) {
      if (connectorLineRef.current) {
        connectorLineRef.current.opacity = 0;
      }
      if (selectedCoreRef.current) {
        selectedCoreRef.current.visible = false;
      }
      for (const pulse of connectorPulseRefs.current) {
        if (pulse) pulse.visible = false;
      }
    } else {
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
        connectorLineRef.current.opacity = 0.18 + 0.76 * p;
      }
      if (selectedCoreRef.current) {
        selectedCoreRef.current.visible = true;
        selectedCoreRef.current.position.set(
          selectedPosition[0],
          selectedPosition[1],
          selectedPosition[2]
        );
      }
      const pulseCount = connectorPulseRefs.current.length;
      if (pulseCount > 0) {
        const t = state.clock.elapsedTime;
        for (let i = 0; i < pulseCount; i++) {
          const pulse = connectorPulseRefs.current[i];
          if (!pulse) continue;
          const phase = ((t * 0.55 + i / pulseCount) % 1) * p;
          const pulseScale = 0.012 + 0.006 * (0.5 + 0.5 * Math.sin(t * 6 + i));
          pulse.visible = true;
          pulse.position.set(
            selectedPosition[0] * phase,
            selectedPosition[1] * phase,
            selectedPosition[2] * phase
          );
          pulse.scale.setScalar(pulseScale);
          pulse.material.opacity = 0.22 + 0.58 * (1 - phase);
        }
      }
    }

    if (activeConstellation) {
      cameraRightRef.current.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      cameraUpRef.current.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
      for (let i = 0; i < constellationMarkerRefs.current.length; i++) {
        const marker = constellationMarkerRefs.current[i];
        const label = constellationLabelRefs.current[i];
        const starIndex = activeConstellation.starIndexes[i];
        if (!marker || starIndex == null || !isVisibleByFilters(starIndex, morphRef.current)) {
          if (marker) marker.visible = false;
          if (label) label.visible = false;
          continue;
        }
        const markerPosition = computeStarPosition(data, starIndex, timeOffset, morphRef.current);
        if (!markerPosition) {
          marker.visible = false;
          if (label) label.visible = false;
          continue;
        }
        marker.visible = true;
        marker.position.set(markerPosition[0], markerPosition[1], markerPosition[2]);
        marker.scale.setScalar(1 + 0.18 * Math.sin(state.clock.elapsedTime * 3.3 + i));
        if (label) {
          const magnitude =
            Math.hypot(markerPosition[0], markerPosition[1], markerPosition[2]) || 1;
          label.visible = true;
          const labelX =
            markerPosition[0]
            + cameraRightRef.current.x * 0.02
            + cameraUpRef.current.x * 0.012;
          const labelY =
            markerPosition[1]
            + cameraRightRef.current.y * 0.02
            + cameraUpRef.current.y * 0.012;
          const labelZ =
            markerPosition[2]
            + cameraRightRef.current.z * 0.02
            + cameraUpRef.current.z * 0.012;
          label.position.set(
            labelX + (markerPosition[0] / magnitude) * 0.014,
            labelY + (markerPosition[1] / magnitude) * 0.014,
            labelZ + (markerPosition[2] / magnitude) * 0.014
          );
          labelWorldPosRef.current.copy(label.position);
          groupRef.current.localToWorld(labelWorldPosRef.current);
          const distanceToCamera = labelWorldPosRef.current.distanceTo(camera.position);
          applyLabelCameraPresentation(label, distanceToCamera, camera.position);
        }
      }
    }
  });

  const handlePointerMove = useCallback((e) => {
    if (!hoverEnabled) {
      if (lastHoverIdxRef.current != null) {
        lastHoverIdxRef.current = null;
        onHoverRef.current?.(null);
      }
      onHoverConstellationRef.current?.(null);
      return;
    }
    const now = performance.now();
    if (now - lastHoverUpdateRef.current < 40) return;
    lastHoverUpdateRef.current = now;
    if (!data) {
      if (lastHoverIdxRef.current != null) {
        lastHoverIdxRef.current = null;
        onHoverRef.current?.(null);
      }
      return;
    }

    const idx = getBestVisibleHit(e);
    if (idx == null) {
      onHoverConstellationRef.current?.(null);
      pendingHoverIdxRef.current = null;
      pendingHoverSinceRef.current = 0;
      if (lastHoverIdxRef.current != null) {
        if (now >= hoverClearDeadlineRef.current) {
          lastHoverIdxRef.current = null;
          onHoverRef.current?.(null);
        }
      }
      return;
    }

    if (lastHoverIdxRef.current === idx) {
      pendingHoverIdxRef.current = null;
      pendingHoverSinceRef.current = 0;
      return;
    }
    if (pendingHoverIdxRef.current !== idx) {
      pendingHoverIdxRef.current = idx;
      pendingHoverSinceRef.current = now;
      return;
    }
    if (now - pendingHoverSinceRef.current < 68) return;
    hoverClearDeadlineRef.current = now + 130;
    pendingHoverIdxRef.current = null;
    pendingHoverSinceRef.current = 0;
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
    if (!showConstellations || selectedConstellationId) {
      onHoverConstellationRef.current?.(null);
      return;
    }
    const constellationId = derivedConstellationModel.starToConstellation[idx];
    if (!constellationId) {
      onHoverConstellationRef.current?.(null);
      return;
    }
    const constellation = constellationById.get(constellationId);
    if (!constellation) {
      onHoverConstellationRef.current?.(null);
      return;
    }
    onHoverConstellationRef.current?.({
      id: constellation.id,
      label: constellation.label,
      starIndexes: constellation.starIndexes,
      pairIndexes: constellation.pairIndexes,
    });
  }, [
    constellationById,
    data,
    derivedConstellationModel.starToConstellation,
    getBestVisibleHit,
    hoverEnabled,
    selectedConstellationId,
    showConstellations,
  ]);

  const handlePointClick = useCallback((e) => {
    if (!data) return;
    if (suppressClickUntil > 0 && performance.now() < suppressClickUntil) return;
    const movedPx = Math.hypot(
      (e.nativeEvent?.clientX ?? 0) - pointerDownClientRef.current.x,
      (e.nativeEvent?.clientY ?? 0) - pointerDownClientRef.current.y
    );
    if (movedPx > 6) return;
    const idx = getBestVisibleHit(e);
    if (idx == null) return;
    const hip = Math.round(data.hipIds[idx]);
    e.stopPropagation();
    onSelectRef.current?.({
      idx,
      name: data.namesMap[hip] || (hip > 0 ? `HIP ${hip}` : `Star #${idx + 1}`),
      dist: data.distPcs[idx],
      mag: data.mags[idx],
      ci: data.cis[idx],
      hip,
      pmra: data.pmRas[idx],
      pmdec: data.pmDecs[idx],
      ra: data.raRads[idx],
      dec: data.decRads[idx],
    });
  }, [data, getBestVisibleHit, suppressClickUntil]);

  const getConstellationFromLineHit = useCallback((e) => {
    if (!derivedConstellationModel.pairToConstellation.length) {
      return null;
    }
    
    // Use raycaster to find any lineSegments hit
    const hit = e.intersections?.find((entry) => entry.object?.type === 'LineSegments');
    if (!hit || hit.index == null) {
      return null;
    }
    
    // Map the hit index from compacted geometry to original pair index
    const compactMap = constellationCompactMapRef.current;
    const originalPairIndex = compactMap[hit.index];
    
    if (originalPairIndex == null) {
      return null;
    }
    
    const constellationId = derivedConstellationModel.pairToConstellation[originalPairIndex];
    if (!constellationId) return null;
    
    const constellation = constellationById.get(constellationId);
    return constellation || null;
  }, [constellationById, derivedConstellationModel]);

  const handleConstellationPointerMove = useCallback((e) => {
    if (!showConstellations || !onHoverConstellationRef.current) return;
    const constellation = getConstellationFromLineHit(e);
    if (!constellation) {
      onHoverConstellationRef.current(null);
      return;
    }
    onHoverConstellationRef.current({
      id: constellation.id,
      label: constellation.label,
      starIndexes: constellation.starIndexes,
      pairIndexes: constellation.pairIndexes,
    });
  }, [getConstellationFromLineHit, showConstellations]);

  const handleConstellationPointerLeave = useCallback(() => {
    onHoverConstellationRef.current?.(null);
  }, []);

  const handleConstellationClick = useCallback((e) => {
    if (!onSelectConstellationRef.current) return;
    const constellation = getConstellationFromLineHit(e);
    if (!constellation) return;
    e.stopPropagation();
    onSelectConstellationRef.current({
      id: constellation.id,
      label: constellation.label,
      starIndexes: constellation.starIndexes,
      pairIndexes: constellation.pairIndexes,
    });
    onHoverConstellationRef.current?.(null);
  }, [getConstellationFromLineHit]);

  const handlePointerLeave = useCallback(() => {
    if (lastHoverIdxRef.current != null) {
      lastHoverIdxRef.current = null;
      onHoverRef.current?.(null);
    }
    onHoverConstellationRef.current?.(null);
    pendingHoverIdxRef.current = null;
    pendingHoverSinceRef.current = 0;
    hoverClearDeadlineRef.current = 0;
  }, []);

  if (!geometry) return null;

  return (
    <group ref={groupRef} scale={500}>
      <points
        ref={pointsRef}
        geometry={geometry}
        onPointerDown={(e) => {
          pointerDownClientRef.current = {
            x: e.nativeEvent?.clientX ?? 0,
            y: e.nativeEvent?.clientY ?? 0,
          };
        }}
        onPointerMove={hoverEnabled ? handlePointerMove : undefined}
        onPointerLeave={handlePointerLeave}
        onClick={handlePointClick}
      >
        <shaderMaterial
          ref={materialRef}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={{
            uTime: { value: timeOffset },
            uAnimTime: { value: 0 },
            uMaxDistPc: { value: maxDistPc },
            uPointScale: { value: pointScale },
            uVisibleFromEarthOnly: { value: visibleFromEarthOnly ? 1 : 0 },
            uObserverSkyOnly: { value: observerSkyOnly ? 1 : 0 },
            uObserverDir: {
              value: new THREE.Vector3(
                ...(Array.isArray(observerDirection)
                  ? observerDirection
                  : [observerDirection?.x ?? 0, observerDirection?.y ?? 0, observerDirection?.z ?? 1])
              ),
            },
            uMorph: { value: viewMorph },
            uShimmerIntensity: { value: shimmerIntensity },
            uStarIntensity: { value: starIntensity },
            uTempFilterEnabled: { value: temperatureFilterEnabled ? 1 : 0 },
            uTempMinK: { value: temperatureMinK },
            uTempMaxK: { value: temperatureMaxK },
            uCatalogMaxDistPc: { value: data.maxDistPc },
          }}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite={false}
          vertexColors={false}
        />
      </points>

      <mesh ref={observerRingRef} position={[0, 0, 0]} renderOrder={2} visible={false}>
        <ringGeometry args={[1.002, 1.014, 120]} />
        <meshBasicMaterial
          color="#8ec5ff"
          transparent
          opacity={0.52}
          side={THREE.DoubleSide}
        />
      </mesh>

      {constellationPairs.length > 0 && (
        <lineSegments
          renderOrder={2}
          onClick={handleConstellationClick}
          onPointerMove={showConstellations ? handleConstellationPointerMove : undefined}
          onPointerLeave={showConstellations ? handleConstellationPointerLeave : undefined}
        >
          <bufferGeometry>
            <bufferAttribute
              ref={constellationPositionAttrRef}
              attach="attributes-position"
              args={[new Float32Array(constellationPairs.length * 6), 3]}
            />
          </bufferGeometry>
          <lineBasicMaterial
            ref={constellationMaterialRef}
            color="#cddcff"
            transparent
            opacity={0}
          />
        </lineSegments>
      )}

      {constellationPairs.length > 0 && (
        <lineSegments renderOrder={3}>
          <bufferGeometry>
            <bufferAttribute
              ref={selectedConstellationPositionAttrRef}
              attach="attributes-position"
              args={[new Float32Array(constellationPairs.length * 6), 3]}
            />
          </bufferGeometry>
          <lineBasicMaterial
            ref={selectedConstellationMaterialRef}
            color="#f0d280"
            transparent
            opacity={0}
          />
        </lineSegments>
      )}

      <mesh ref={hoverRingRef} position={[0, 0, 0]} renderOrder={5} visible={false}>
        <torusGeometry args={[0.018, 0.0015, 8, 44]} />
        <meshBasicMaterial color="#d9ecff" transparent opacity={0.9} />
      </mesh>

      {/* IAU official constellation lines (all 88, dim background layer) */}
      <lineSegments ref={iauAllLinesRef} renderOrder={1} frustumCulled={false}>
        <bufferGeometry />
        <lineBasicMaterial
          color="#3355aa"
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>

      {/* IAU selected constellation highlight — gold lines, no sphereFade */}
      <lineSegments ref={iauSelectedLinesRef} renderOrder={4} frustumCulled={false}>
        <bufferGeometry />
        <lineBasicMaterial
          color="#f0c060"
          transparent
          opacity={0}
          depthWrite={false}
          depthTest={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>

      {/* IAU zodiac constellation lines — amber, distinct from regular lines */}
      <lineSegments ref={iauZodiacLinesRef} renderOrder={2} frustumCulled={false}>
        <bufferGeometry />
        <lineBasicMaterial
          color="#c87020"
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>

      {/* Ecliptic ring — symbolic zodiac orbit band at 23.44° inclination */}
      <lineLoop ref={iauEclipticRingRef} renderOrder={2} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[eclipticPoints, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          color="#c87020"
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineLoop>

      {/* Star glow points for selected constellation — pulsing gold dots */}
      <points ref={iauSelectedStarGlowRef} renderOrder={6} frustumCulled={false}>
        <bufferGeometry />
        <pointsMaterial
          color="#f0c060"
          size={12}
          sizeAttenuation={false}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* IAU selected constellation star names — white, no glow, billboard */}
      {selectedIauConstellationId && iauSelectedUniqueIndexes.map((starIndex, i) => {
        const hip = Math.round(data.hipIds[starIndex]);
        const name = data.namesMap[hip];
        if (!name) return null;
        return (
          <Text
            key={`iau-label-${selectedIauConstellationId}-${starIndex}`}
            ref={(el) => { iauLabelRefs.current[i] = el; }}
            position={[0, 0, 0]}
            fontSize={0.026}
            color="#ffffff"
            anchorX="left"
            anchorY="middle"
            renderOrder={7}
            visible={false}
            depthTest={false}
            depthWrite={false}
          >
            {name}
          </Text>
        );
      })}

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
              color={connectorColor}
              transparent
              opacity={0}
            />
          </line>
          <mesh ref={selectedCoreRef} position={[0, 0, 0]} renderOrder={5}>
            <sphereGeometry args={[0.006, 12, 12]} />
            <meshStandardMaterial
              color={connectorColor}
              emissive={connectorColor}
              emissiveIntensity={2}
              roughness={0.2}
            />
          </mesh>
          {[0, 1, 2].map((pulseIndex) => (
            <mesh
              key={`connector-pulse-${pulseIndex}`}
              ref={(el) => {
                connectorPulseRefs.current[pulseIndex] = el;
              }}
              position={[0, 0, 0]}
              renderOrder={4}
            >
              <sphereGeometry args={[0.01, 10, 10]} />
              <meshBasicMaterial
                color={connectorColor}
                transparent
                opacity={0}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          ))}
        </>
      )}

      {activeConstellation?.starIndexes.map((starIndex, markerIndex) => (
        <group key={`constellation-item-${activeConstellation.id}-${starIndex}`}>
          <mesh
            ref={(el) => {
              constellationMarkerRefs.current[markerIndex] = el;
            }}
            position={[0, 0, 0]}
            renderOrder={4}
            visible={false}
          >
            <sphereGeometry args={[0.0055, 8, 8]} />
            <meshBasicMaterial
              color="#f4dc9a"
              transparent
              opacity={0.88}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
          <Text
            ref={(el) => {
              constellationLabelRefs.current[markerIndex] = el;
            }}
            position={[0, 0, 0]}
            fontSize={0.031}
            color="#fff4cd"
            outlineColor="#0b1020"
            outlineWidth={0.0032}
            anchorX="left"
            anchorY="middle"
            renderOrder={6}
            visible={false}
          >
            {(() => {
              const hip = Math.round(data.hipIds[starIndex]);
              return data.namesMap[hip] || (hip > 0 ? `HIP ${hip}` : `Star ${starIndex + 1}`);
            })()}
          </Text>
        </group>
      ))}
    </group>
  );
}
export default StarField;
