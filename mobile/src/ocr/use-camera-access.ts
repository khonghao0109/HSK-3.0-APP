/**
 * The camera permission of Tra từ bằng camera, by the rule of the mic (Q412, C1 of M7.5b Pha A): Android says why in
 * Vietnamese before the system asks, whenever Android may still ask; iOS asks at once, its own dialog carries the Q441
 * sentence. Refused for good: the screen offers the Settings. Picking a photo needs no permission (Q421).
 * https://docs.expo.dev/versions/v58.0.0/sdk/camera/
 */
import { Camera } from 'expo-camera';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

/** `why`: the app's own explanation is up. `later`: not now. `blocked`: only the Settings can turn it on. */
export type CameraAccess = 'checking' | 'why' | 'granted' | 'later' | 'blocked';

type Held = { granted: boolean; canAskAgain: boolean } | null;

/** What to do with the permission as it stands: C1's rule, `!granted && canAskAgain` says why first on Android. */
function nextStep(now: Held): CameraAccess | 'request' {
  if (now?.granted) return 'granted';
  if (now && !now.canAskAgain) return 'blocked';
  return Platform.OS === 'android' ? 'why' : 'request';
}

/** `active`: the Camera tab is shown; nothing is asked before, so opening Viết tay asks for no camera (M7.5a Pha 5). */
export function useCameraAccess(active: boolean) {
  const [access, setAccess] = useState<CameraAccess>('checking');

  const request = useCallback(async () => {
    const answer: Held = await Camera.requestCameraPermissionsAsync().catch(() => null);
    setAccess(answer?.granted ? 'granted' : answer && !answer.canAskAgain ? 'blocked' : 'later');
  }, []);

  const ask = useCallback(
    () =>
      Camera.getCameraPermissionsAsync()
        .catch(() => null)
        .then((now: Held) => {
          const next = nextStep(now);
          if (next === 'request') return request();
          setAccess(next);
        }),
    [request],
  );

  // Asked once, the first time the Camera tab shows: "Tiếp tục" also sets 'checking' while the system asks, and
  // asking again then brought the explanation back on Android (TL review N2).
  const asked = useRef(false);
  useEffect(() => {
    if (!active || asked.current) return;
    asked.current = true;
    void ask();
  }, [active, ask]);

  // Back from the Settings: a camera allowed there shows at once. A return only ever turns it on, since the system's
  // own dialog also sends Android to the background and back, and must not bring the explanation back.
  useEffect(() => {
    if (access !== 'blocked' && access !== 'later') return;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void Camera.getCameraPermissionsAsync()
        .then((now) => now.granted && setAccess('granted'))
        .catch(() => undefined);
    });
    return () => subscription.remove();
  }, [access]);

  /** The learner's answer to "why the camera": go on to the system's dialog, or not now. */
  const explained = useCallback(
    (go: boolean) => {
      // The explanation closes while the system asks: a second "Tiếp tục" cannot ask twice.
      setAccess(go ? 'checking' : 'later');
      if (go) void request();
    },
    [request],
  );

  return { access, ask, explained };
}
