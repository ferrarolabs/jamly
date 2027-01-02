import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIsAppActive } from '@/lib/useIsAppActive';
import { useIsScreenReaderOn } from '@/lib/useIsScreenReaderOn';
import { spacing } from '@/theme';
import { Text } from './Text';
import { Toast, type ToastContent } from './Toast';

type ToastApi = {
  /** Shows this toast in place of the one on screen, if any. */
  show: (content: ToastContent) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

/** What a screen reader says, in one go. */
function spoken(content: ToastContent): string {
  return content.kind === 'success'
    ? `${content.title}. ${content.description}`
    : `${content.title}. What happened: ${content.problem} What to do: ${content.solution}`;
}

/**
 * Holds one toast or none, above every screen, so it outlives the screen that
 * asked for it: creating a band moves on at once to the invite link.
 *
 * When to use a toast, and when a message in the form:
 * docs/design/20-design-principles.md, Interaction rules.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<{ id: number; content: ToastContent } | null>(null);
  // Never reused, even after a toast has closed: the id is also the key.
  const lastId = useRef(0);
  const insets = useSafeAreaInsets();
  const isAppActive = useIsAppActive();
  const isScreenReaderOn = useIsScreenReaderOn();

  const show = useCallback((content: ToastContent) => {
    lastId.current += 1;
    setCurrent({ id: lastId.current, content });
    // iOS has no live regions.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(spoken(content));
  }, []);
  // Closes only the toast that asked. Its time can end at the very moment a new
  // one takes its place, and that one has to stay.
  const close = useCallback(
    (id: number) => setCurrent((now) => (now?.id === id ? null : now)),
    [],
  );
  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}

      <View style={[styles.layer, { paddingTop: insets.top + spacing.sm }]}>
        {current ? (
          <Toast
            key={current.id}
            id={current.id}
            content={current.content}
            isAppActive={isAppActive}
            isScreenReaderOn={isScreenReaderOn}
            onClose={close}
          />
        ) : null}
      </View>

      {/* Always mounted: a live region that arrives together with its text is
          not read out. The space makes the same message twice in a row a change. */}
      {Platform.OS === 'ios' ? null : (
        <Text accessibilityLiveRegion="polite" style={styles.announcer}>
          {current ? spoken(current.content) + (current.id % 2 ? '' : ' ') : ''}
        </Text>
      )}
    </ToastContext.Provider>
  );
}

/** `show` never changes, so it is safe in a dependency list. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast needs a ToastProvider above it');
  return api;
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    // Only the toast itself takes touches, not the strip around it.
    pointerEvents: 'box-none',
  },
  announcer: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
});
