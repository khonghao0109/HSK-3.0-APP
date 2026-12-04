import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

/** Runs `again` when the screen comes back into view, not when it first shows. */
export function useRefocus(again: () => void) {
  const latest = useRef(again);
  useEffect(() => {
    latest.current = again;
  });
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current) latest.current();
      seen.current = true;
    }, []),
  );
}
