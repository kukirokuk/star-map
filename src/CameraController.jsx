import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

export function CameraController({
  paused,
  onInteractionChange,
  onCameraPoseChange,
  requestedPose,
  constellationTargetRef,
}) {
  const controlsRef = useRef();
  const originRef = useRef(new THREE.Vector3(0, 0, 0));
  const lerpTargetRef = useRef(new THREE.Vector3(0, 0, 0));
  const poseCacheRef = useRef({
    x: Number.NaN,
    y: Number.NaN,
    z: Number.NaN,
    tx: Number.NaN,
    ty: Number.NaN,
    tz: Number.NaN,
  });
  const requestedPoseRef = useRef(null);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (
      requestedPose
      && requestedPose !== requestedPoseRef.current
      && Array.isArray(requestedPose.position)
      && Array.isArray(requestedPose.target)
      && requestedPose.position.length === 3
      && requestedPose.target.length === 3
    ) {
      controls.object.position.set(
        requestedPose.position[0],
        requestedPose.position[1],
        requestedPose.position[2]
      );
      controls.target.set(
        requestedPose.target[0],
        requestedPose.target[1],
        requestedPose.target[2]
      );
      requestedPoseRef.current = requestedPose;
    }

    const ct = constellationTargetRef?.current;
    if (ct) {
      lerpTargetRef.current.set(ct[0], ct[1], ct[2]);
    } else {
      lerpTargetRef.current.copy(originRef.current);
    }
    controls.target.lerp(lerpTargetRef.current, Math.min(0.2, delta * (paused ? 1.2 : 2)));

    controls.update();

    if (onCameraPoseChange) {
      const next = {
        x: controls.object.position.x,
        y: controls.object.position.y,
        z: controls.object.position.z,
        tx: controls.target.x,
        ty: controls.target.y,
        tz: controls.target.z,
      };
      const prev = poseCacheRef.current;
      const deltaPos = Math.hypot(
        next.x - prev.x,
        next.y - prev.y,
        next.z - prev.z,
        next.tx - prev.tx,
        next.ty - prev.ty,
        next.tz - prev.tz
      );
      if (!Number.isFinite(deltaPos) || deltaPos > 0.04) {
        poseCacheRef.current = next;
        onCameraPoseChange({
          position: [next.x, next.y, next.z],
          target: [next.tx, next.ty, next.tz],
        });
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enabled
      enablePan={false}
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.85}
      zoomSpeed={0.9}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }}
      minDistance={80}
      maxDistance={25000}
      minPolarAngle={0.08}
      maxPolarAngle={Math.PI - 0.08}
      onStart={() => onInteractionChange?.(true)}
      onEnd={() => {
        onInteractionChange?.(false);
        if (onCameraPoseChange && controlsRef.current) {
          onCameraPoseChange({
            position: [
              controlsRef.current.object.position.x,
              controlsRef.current.object.position.y,
              controlsRef.current.object.position.z,
            ],
            target: [
              controlsRef.current.target.x,
              controlsRef.current.target.y,
              controlsRef.current.target.z,
            ],
          });
        }
      }}
      makeDefault
    />
  );
}
