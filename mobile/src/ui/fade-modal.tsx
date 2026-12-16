import { Modal, type ModalProps } from 'react-native';

import { useReducedMotion } from './use-reduced-motion';

/** Every dialog appears the same way, and at once with "reduce motion", which RN's Modal does not read by itself (MB-34). */
export function FadeModal(props: Omit<ModalProps, 'transparent' | 'animationType'>) {
  const still = useReducedMotion() !== false;
  return <Modal {...props} transparent animationType={still ? 'none' : 'fade'} />;
}
