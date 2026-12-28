import { Center, useGLTF } from '@react-three/drei';
import { useAvatarLoop } from './useAvatarLoop';
import { useSteadyCentre } from './useSteadyCentre';

export default function Model1Out() {
  const { scene, animations } = useGLTF('https://resources.id.life/twin/m1-v2.glb');
  // Idle and PullingLever in turn; a deliberate rest pose with reduced motion (useAvatarLoop).
  useAvatarLoop(animations, scene);

  // The avatar stays where it was first centred, whatever is loaded beside it later (useSteadyCentre).
  const onCentered = useSteadyCentre(scene);

  return (
    <Center scale={5.5} onCentered={onCentered}>
      <primitive visible={true} object={scene} />
    </Center>
  );
}
