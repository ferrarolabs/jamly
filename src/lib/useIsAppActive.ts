import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Is someone looking at the app right now?
 *
 * Anything but `active` counts as no: iOS's `inactive` (Control Centre, a
 * call coming in) and, on the web build, a hidden tab.
 */
export function useIsAppActive(): boolean {
  // `unknown` and null are what iOS can answer while starting: not "away".
  const [isActive, setActive] = useState(
    () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) =>
      setActive(next === 'active'),
    );
    return () => subscription?.remove();
  }, []);

  return isActive;
}
