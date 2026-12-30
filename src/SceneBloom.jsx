import {
  Bloom,
  BrightnessContrast,
  EffectComposer,
  HueSaturation,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { COLOR_GRADE_PROFILES } from './constants';

const TONE_MAPPING_MAP = {
  ACES_FILMIC: ToneMappingMode.ACES_FILMIC,
  AGX: ToneMappingMode.AGX,
  REINHARD2: ToneMappingMode.REINHARD2,
};

export default function SceneBloom({
  themePreset = 'classic',
  colorGradingEnabled = true,
  toneMappingMode = 'auto',
}) {
  const profile = COLOR_GRADE_PROFILES[themePreset] ?? COLOR_GRADE_PROFILES.classic;
  const resolvedKey = toneMappingMode === 'auto' ? profile.toneMappingMode : toneMappingMode;
  const resolvedToneMapping = TONE_MAPPING_MAP[resolvedKey] ?? ToneMappingMode.ACES_FILMIC;

  if (!colorGradingEnabled) {
    return (
      <EffectComposer multisampling={0}>
        <Bloom
          intensity={0.6}
          luminanceThreshold={0.05}
          luminanceSmoothing={0.4}
          radius={0.7}
        />
      </EffectComposer>
    );
  }

  return (
    <EffectComposer multisampling={0}>
      <Bloom
        intensity={profile.bloomIntensity}
        luminanceThreshold={profile.bloomThreshold}
        luminanceSmoothing={0.42}
        radius={profile.bloomRadius}
      />
      <BrightnessContrast
        brightness={profile.brightness}
        contrast={profile.contrast}
      />
      <HueSaturation saturation={profile.saturation} />
      <Vignette
        eskil={false}
        offset={0.28}
        darkness={profile.vignetteDarkness}
      />
      <ToneMapping mode={resolvedToneMapping} />
    </EffectComposer>
  );
}
