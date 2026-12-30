import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { METEOR_SHOWERS, raDecDegToUnitVec } from './meteorCatalog.js';

const WARP_COUNT = 180;
const METEOR_COUNT = 28;
const METEOR_SPHERE_R = 496;

function buildBasisFromNormal(normal, outU, outV) {
  const refX = Math.abs(normal.z) < 0.9 ? 0 : 1;
  const refY = 0;
  const refZ = Math.abs(normal.z) < 0.9 ? 1 : 0;
  outU.set(refX, refY, refZ).cross(normal).normalize();
  outV.copy(normal).cross(outU).normalize();
}

export function WarpStreaks({
  warpTrigger = 0,
  timeOffset = 0,
  isNightVision = false,
  reducedMotion = false,
}) {
  const groupRef = useRef();
  const linesRef = useRef();
  const matRef = useRef();
  const prevTriggerRef = useRef(warpTrigger);
  const prevTimeRef = useRef(timeOffset);
  const intensityRef = useRef(0);
  const burstAgeRef = useRef(99);
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const upRef = useRef(new THREE.Vector3());

  const warpData = useMemo(() => {
    const positions = new Float32Array(WARP_COUNT * 2 * 3);
    const colors = new Float32Array(WARP_COUNT * 2 * 3);
    const seeds = new Array(WARP_COUNT);
    for (let i = 0; i < WARP_COUNT; i++) {
      const s1 = Math.sin((i + 1) * 12.9898) * 43758.5453;
      const s2 = Math.sin((i + 1) * 78.233) * 19341.1234;
      const s3 = Math.sin((i + 1) * 39.425) * 63123.789;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);
      seeds[i] = {
        angle: r1 * Math.PI * 2,
        radius: 18 + r2 * 130,
        zOffset: r3 * 240 - 120,
        speed: 140 + r1 * 180,
      };
    }
    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(colors, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('color', colAttr);
    return { geometry, posAttr, colAttr, seeds };
  }, []);

  useEffect(() => {
    const mat = matRef.current;
    return () => {
      warpData.geometry.dispose();
      mat?.dispose();
    };
  }, [warpData]);

  useFrame((state, delta) => {
    const grp = groupRef.current;
    const mat = matRef.current;
    if (!grp || !mat) return;

    if (reducedMotion) {
      grp.visible = false;
      intensityRef.current = 0;
      burstAgeRef.current = 99;
      return;
    }

    if (warpTrigger !== prevTriggerRef.current) {
      prevTriggerRef.current = warpTrigger;
      burstAgeRef.current = 0;
    }

    const timeVel = Math.abs(timeOffset - prevTimeRef.current) / Math.max(delta, 0.008);
    prevTimeRef.current = timeOffset;
    const timeWarpTarget = Math.min(0.65, Math.max(0, (timeVel - 600) / 8000));

    let burstTarget = 0;
    if (burstAgeRef.current < 1.35) {
      burstAgeRef.current += delta;
      const u = Math.min(1, burstAgeRef.current / 1.35);
      burstTarget = Math.sin(u * Math.PI);
    }

    const target = Math.max(burstTarget, timeWarpTarget);
    intensityRef.current += (target - intensityRef.current) * Math.min(1, delta * 9);
    const intensity = intensityRef.current;

    grp.visible = intensity > 0.015;
    if (!grp.visible) return;

    const cam = state.camera;
    const fwd = forwardRef.current;
    const right = rightRef.current;
    const up = upRef.current;
    cam.getWorldDirection(fwd).normalize();
    right.set(1, 0, 0).applyQuaternion(cam.quaternion).normalize();
    up.set(0, 1, 0).applyQuaternion(cam.quaternion).normalize();

    const posAttr = linesRef.current?.geometry.attributes.position;
    const colAttr = linesRef.current?.geometry.attributes.color;
    if (!posAttr || !colAttr) return;
    const posArr = posAttr.array;
    const colArr = colAttr.array;
    const t = state.clock.elapsedTime;
    const streakLen = 18 + intensity * 125;

    for (let i = 0; i < WARP_COUNT; i++) {
      const s = warpData.seeds[i];
      const depth = ((s.zOffset - t * s.speed * (0.8 + intensity * 2.4)) % 240 + 240) % 240 - 40;
      const rx = Math.cos(s.angle) * s.radius;
      const ry = Math.sin(s.angle) * s.radius;

      const hx = cam.position.x + right.x * rx + up.x * ry + fwd.x * depth;
      const hy = cam.position.y + right.y * rx + up.y * ry + fwd.y * depth;
      const hz = cam.position.z + right.z * rx + up.z * ry + fwd.z * depth;

      const base = i * 6;
      posArr[base] = hx;
      posArr[base + 1] = hy;
      posArr[base + 2] = hz;
      posArr[base + 3] = hx + fwd.x * streakLen;
      posArr[base + 4] = hy + fwd.y * streakLen;
      posArr[base + 5] = hz + fwd.z * streakLen;

      if (isNightVision) {
        colArr[base] = 1.0 * intensity;
        colArr[base + 1] = 0.14 * intensity;
        colArr[base + 2] = 0.10 * intensity;
      } else {
        colArr[base] = 0.78 * intensity;
        colArr[base + 1] = 0.90 * intensity;
        colArr[base + 2] = 1.0 * intensity;
      }
      colArr[base + 3] = 0;
      colArr[base + 4] = 0;
      colArr[base + 5] = 0;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    mat.opacity = Math.min(0.95, intensity * 0.9);
  });

  return (
    <group ref={groupRef} visible={false} renderOrder={9}>
      <lineSegments ref={linesRef} geometry={warpData.geometry} frustumCulled={false}>
        <lineBasicMaterial
          ref={matRef}
          vertexColors
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </lineSegments>
    </group>
  );
}

export function MeteorShowerLayer({
  showMeteors = false,
  activeShowerId = 'perseids',
  viewMorph = 0,
  hrDiagramMode = false,
  isNightVision = false,
  paused = false,
}) {
  const groupRef = useRef();
  const linesRef = useRef();
  const matRef = useRef();
  const reticleRef = useRef();
  const radiantRef = useRef(new THREE.Vector3());
  const basisURef = useRef(new THREE.Vector3());
  const basisVRef = useRef(new THREE.Vector3());
  const headVecRef = useRef(new THREE.Vector3());
  const tailVecRef = useRef(new THREE.Vector3());

  const activeShower = useMemo(
    () => METEOR_SHOWERS.find((s) => s.id === activeShowerId) ?? METEOR_SHOWERS[0],
    [activeShowerId]
  );

  const baseColor = useMemo(
    () => new THREE.Color(isNightVision ? '#ff4a4a' : activeShower.color),
    [activeShower.color, isNightVision]
  );

  const radiantUnit = useMemo(
    () => raDecDegToUnitVec(activeShower.raDeg, activeShower.decDeg),
    [activeShower.decDeg, activeShower.raDeg]
  );

  const meteorData = useMemo(() => {
    const positions = new Float32Array(METEOR_COUNT * 2 * 3);
    const colors = new Float32Array(METEOR_COUNT * 2 * 3);
    const seeds = new Array(METEOR_COUNT);
    for (let i = 0; i < METEOR_COUNT; i++) {
      const a = Math.sin((i + 1) * 41.71) * 43758.5453;
      const b = Math.sin((i + 1) * 91.13) * 28471.331;
      const c = Math.sin((i + 1) * 19.37) * 51293.192;
      const r1 = a - Math.floor(a);
      const r2 = b - Math.floor(b);
      const r3 = c - Math.floor(c);
      seeds[i] = {
        az: r1 * Math.PI * 2,
        startAngle: 0.08 + r2 * 0.42,
        arcLen: 0.14 + r3 * 0.24,
        speed: 0.24 + r2 * 0.34,
        phase: r3,
        duty: 0.22 + r1 * 0.25,
      };
    }
    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(colors, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('color', colAttr);
    return { geometry, posAttr, colAttr, seeds };
  }, []);

  useEffect(() => {
    const mat = matRef.current;
    return () => {
      meteorData.geometry.dispose();
      mat?.dispose();
    };
  }, [meteorData]);

  useFrame((state) => {
    const grp = groupRef.current;
    const mat = matRef.current;
    if (!grp || !mat) return;

    const fade = (1 - Math.min(1, viewMorph * 1.45)) * (hrDiagramMode ? 0 : 1);
    const visible = showMeteors && fade > 0.04;
    grp.visible = visible;
    if (!visible) return;

    const t = paused ? 0 : state.clock.elapsedTime;
    const rad = radiantRef.current.set(radiantUnit[0], radiantUnit[1], radiantUnit[2]).normalize();
    const u = basisURef.current;
    const v = basisVRef.current;
    buildBasisFromNormal(rad, u, v);

    if (reticleRef.current) {
      reticleRef.current.position.copy(rad).multiplyScalar(METEOR_SPHERE_R);
      reticleRef.current.quaternion.copy(state.camera.quaternion);
      const pulse = 1 + 0.14 * Math.sin(t * 2.4);
      reticleRef.current.scale.set(pulse, pulse, 1);
    }

    const posAttr = linesRef.current?.geometry.attributes.position;
    const colAttr = linesRef.current?.geometry.attributes.color;
    if (!posAttr || !colAttr) return;
    const posArr = posAttr.array;
    const colArr = colAttr.array;
    const head = headVecRef.current;
    const tail = tailVecRef.current;

    for (let i = 0; i < METEOR_COUNT; i++) {
      const s = meteorData.seeds[i];
      const cycle = (t * s.speed + s.phase) % 1;
      const base = i * 6;
      if (cycle > s.duty) {
        posArr[base] = 0; posArr[base + 1] = 0; posArr[base + 2] = 0;
        posArr[base + 3] = 0; posArr[base + 4] = 0; posArr[base + 5] = 0;
        colArr[base] = 0; colArr[base + 1] = 0; colArr[base + 2] = 0;
        colArr[base + 3] = 0; colArr[base + 4] = 0; colArr[base + 5] = 0;
        continue;
      }

      const life = cycle / s.duty;
      const alpha = Math.sin(life * Math.PI) * fade;
      const cosA = Math.cos(s.az);
      const sinA = Math.sin(s.az);
      const dirX = u.x * cosA + v.x * sinA;
      const dirY = u.y * cosA + v.y * sinA;
      const dirZ = u.z * cosA + v.z * sinA;

      const thetaHead = s.startAngle + life * 0.65;
      const thetaTail = Math.max(0.02, thetaHead - s.arcLen);

      head.set(
        rad.x * Math.cos(thetaHead) + dirX * Math.sin(thetaHead),
        rad.y * Math.cos(thetaHead) + dirY * Math.sin(thetaHead),
        rad.z * Math.cos(thetaHead) + dirZ * Math.sin(thetaHead),
      ).normalize().multiplyScalar(METEOR_SPHERE_R);

      tail.set(
        rad.x * Math.cos(thetaTail) + dirX * Math.sin(thetaTail),
        rad.y * Math.cos(thetaTail) + dirY * Math.sin(thetaTail),
        rad.z * Math.cos(thetaTail) + dirZ * Math.sin(thetaTail),
      ).normalize().multiplyScalar(METEOR_SPHERE_R);

      posArr[base] = head.x;
      posArr[base + 1] = head.y;
      posArr[base + 2] = head.z;
      posArr[base + 3] = tail.x;
      posArr[base + 4] = tail.y;
      posArr[base + 5] = tail.z;

      colArr[base] = (isNightVision ? 1.0 : 0.98) * alpha;
      colArr[base + 1] = (isNightVision ? 0.35 : 0.99) * alpha;
      colArr[base + 2] = (isNightVision ? 0.30 : 1.0) * alpha;
      colArr[base + 3] = baseColor.r * alpha * 0.08;
      colArr[base + 4] = baseColor.g * alpha * 0.08;
      colArr[base + 5] = baseColor.b * alpha * 0.08;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    mat.opacity = fade * 0.95;
  });

  if (!showMeteors) return null;

  return (
    <group ref={groupRef} renderOrder={8}>
      <lineSegments ref={linesRef} geometry={meteorData.geometry} frustumCulled={false}>
        <lineBasicMaterial
          ref={matRef}
          vertexColors
          transparent
          opacity={0.9}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </lineSegments>
      <group ref={reticleRef}>
        <mesh>
          <ringGeometry args={[10, 12.2, 32]} />
          <meshBasicMaterial
            color={isNightVision ? '#ff5c5c' : activeShower.color}
            transparent
            opacity={0.75}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        <Text
          position={[0, -18, 0]}
          fontSize={10.5}
          color={isNightVision ? '#ff7c7c' : activeShower.color}
          outlineColor="#040814"
          outlineWidth={1.2}
          anchorX="center"
          anchorY="top"
          depthTest={false}
          depthWrite={false}
        >
          {`☄ ${activeShower.name} Radiant · ZHR ${activeShower.zhr}`}
        </Text>
      </group>
    </group>
  );
}
