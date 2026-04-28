import { Bloom, EffectComposer } from '@react-three/postprocessing';

export default function SceneBloom() {
  return (
    <EffectComposer>
      <Bloom
        intensity={0.6}
        luminanceThreshold={0.05}
        luminanceSmoothing={0.4}
        radius={0.7}
      />
    </EffectComposer>
  );
}
