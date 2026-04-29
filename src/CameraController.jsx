import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

export function CameraController({ paused, onInteractionChange }) {
  const controlsRef = useRef();
  const originRef = useRef(new THREE.Vector3(0, 0, 0));

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.target.lerp(originRef.current, Math.min(0.2, delta * (paused ? 1.2 : 2)));

    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enabled
      enablePan={false}
      enableDamping
      dampingFactor={0.06}
      minDistance={80}
      maxDistance={25000}
      onStart={() => onInteractionChange?.(true)}
      onEnd={() => onInteractionChange?.(false)}
      makeDefault
    />
  );
}
