import { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

export function CameraController({ viewMorph, paused, onInteractionChange }) {
  const { camera } = useThree();
  const controlsRef = useRef();
  const originRef = useRef(new THREE.Vector3(0, 0, 0));
  const transitionRef = useRef({
    active: false,
    start: new THREE.Vector3(),
    end: new THREE.Vector3(0, 0, 600),
    alpha: 1,
  });

  useEffect(() => {
    const clampedMorph = Math.max(0, Math.min(1, viewMorph));
    const end = new THREE.Vector3(0, 0, 760 + clampedMorph * 1900);
    transitionRef.current = {
      active: true,
      start: camera.position.clone(),
      end,
      alpha: 0,
    };
  }, [viewMorph, camera]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    const transition = transitionRef.current;
    if (!controls) return;

    if (transition.active) {
      transition.alpha = Math.min(1, transition.alpha + delta * (paused ? 1.6 : 2.6));
      const smooth = transition.alpha * transition.alpha * (3 - 2 * transition.alpha);
      camera.position.lerpVectors(transition.start, transition.end, smooth);
      controls.target.lerp(originRef.current, 0.22);

      if (transition.alpha >= 1) {
        transition.active = false;
      }
    }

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
