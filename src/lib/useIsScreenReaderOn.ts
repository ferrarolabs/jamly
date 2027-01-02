import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Is VoiceOver or TalkBack on? Follows it being switched on and off.
 *
 * Always false on web: a browser cannot tell, and react-native-web answers
 * "yes" for everyone.
 */
export function useIsScreenReaderOn(): boolean {
  const [isOn, setOn] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    let isCurrent = true;
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', (next) => {
      // A change is newer than the answer still on its way from below.
      isCurrent = false;
      setOn(next);
    });
    void AccessibilityInfo.isScreenReaderEnabled().then((now) => {
      if (isCurrent) setOn(now);
    });

    return () => {
      isCurrent = false;
      subscription?.remove();
    };
  }, []);

  return isOn;
}
