import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { colors, maxWidth, radius, spacing, touchTarget } from '@/theme';
import { Text } from './Text';

export type ToastContent =
  | { kind: 'success'; title: string; description: string }
  | {
      kind: 'error';
      title: string;
      /** What happened. */
      problem: string;
      /** What to do about it. */
      solution: string;
    };

/** An error has two parts to read, so it gets more time. */
const DURATION_MS: Record<ToastContent['kind'], number> = {
  success: 4_000,
  error: 10_000,
};

const ICONS: Record<ToastContent['kind'], string> = { success: '✓', error: '!' };

type ToastProps = {
  id: number;
  content: ToastContent;
  /** Someone is looking: time away from the app doesn't count. */
  isAppActive: boolean;
  isScreenReaderOn: boolean;
  /** The time is over, or the x was pressed. Must not change between renders. */
  onClose: (id: number) => void;
};

/**
 * One message, and the time it has left.
 *
 * The time and "held" live in here, so a toast that replaces another (a new
 * key, see ToastProvider) always starts full and running, even under a finger.
 *
 * Nothing starts or stops the timer directly. Holding, leaving the app and the
 * screen reader are three flags, and `isRunning` is the one place they meet:
 * separate start and stop calls would undo each other when two of them happen
 * together, such as a hold cut short by leaving the app.
 */
export function Toast({ id, content, isAppActive, isScreenReaderOn, onClose }: ToastProps) {
  const [isHeld, setHeld] = useState(false);
  const duration = DURATION_MS[content.kind];
  const remainingMs = useRef(duration);
  const lineLeft = useSharedValue(1);

  // With a screen reader on, an error stays until its x is pressed: hearing it
  // takes longer than reading it.
  const waitsForClose = content.kind === 'error' && isScreenReaderOn;
  const isRunning = !isHeld && isAppActive && !waitsForClose;

  useEffect(() => {
    if (!isRunning) return;

    const startedAt = Date.now();
    // The timer alone closes the toast. The line only shows what the timer has
    // left, and is drawn again from it at every start and stop.
    const timer = setTimeout(() => onClose(id), remainingMs.current);
    lineLeft.value = remainingMs.current / duration;
    lineLeft.value = withTiming(0, {
      duration: remainingMs.current,
      easing: Easing.linear,
      // The line tells the time, it isn't decoration. With the default, "reduce
      // motion" would empty it at once.
      reduceMotion: ReduceMotion.Never,
    });

    return () => {
      clearTimeout(timer);
      remainingMs.current = Math.max(0, remainingMs.current - (Date.now() - startedAt));
      cancelAnimation(lineLeft);
      lineLeft.value = remainingMs.current / duration;
    };
  }, [duration, id, isRunning, lineLeft, onClose]);

  const lineStyle = useAnimatedStyle(() => ({ width: `${lineLeft.value * 100}%` }));
  const tone = content.kind === 'success' ? 'success' : 'danger';

  return (
    <View style={[styles.card, { borderLeftColor: colors[tone] }]} testID="toast">
      <View style={styles.row}>
        {/* The x sits next to this, not inside it: a screen reader reads a
            Pressable as one element and could never reach a button in it. */}
        <Pressable
          style={styles.body}
          onPressIn={() => setHeld(true)}
          onPressOut={() => setHeld(false)}
          // Holding is for a finger. There is nothing here for a keyboard.
          focusable={false}
        >
          <View style={styles.titleRow}>
            <Text variant="heading" tone={tone} aria-hidden>
              {ICONS[content.kind]}
            </Text>
            <Text variant="heading" numberOfLines={1} style={styles.title}>
              {content.title}
            </Text>
          </View>

          {content.kind === 'success' ? (
            <Text numberOfLines={2}>{content.description}</Text>
          ) : (
            <>
              <View>
                <Text variant="label" tone="secondary">
                  What happened
                </Text>
                <Text>{content.problem}</Text>
              </View>
              <View>
                <Text variant="label" tone="secondary">
                  What to do
                </Text>
                <Text>{content.solution}</Text>
              </View>
            </>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          onPress={() => onClose(id)}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <Text variant="heading" tone="secondary" aria-hidden>
            ×
          </Text>
        </Pressable>
      </View>

      <View style={styles.track}>
        {waitsForClose ? null : (
          <Animated.View
            testID="toast-line"
            style={[styles.line, { backgroundColor: colors[tone] }, lineStyle]}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: maxWidth.toast,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: spacing.xs,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  body: {
    flex: 1,
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingLeft: spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  title: {
    flex: 1,
  },
  close: {
    minWidth: touchTarget,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.75,
  },
  track: {
    height: spacing.xs,
  },
  line: {
    height: '100%',
  },
});
