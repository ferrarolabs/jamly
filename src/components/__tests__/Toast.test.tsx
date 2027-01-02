/**
 * How long a toast stays, and what changes that (issue 78).
 *
 * The line itself is checked in the browser: jest's stand-in for Reanimated
 * doesn't animate.
 */

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, type AppStateStatus } from 'react-native';

import { touchTarget } from '@/theme';
import type { ToastContent } from '../Toast';
import { ToastProvider, useToast } from '../ToastProvider';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const success: ToastContent = { kind: 'success', title: 'Link reset', description: 'Gone.' };
const other: ToastContent = { kind: 'success', title: 'Band created', description: 'Send it.' };
const error: ToastContent = {
  kind: 'error',
  title: 'Link not reset',
  problem: "Can't reach Jamly.",
  solution: 'Check your connection, then try again.',
};

let show: (content: ToastContent) => void;
let setAppState: (next: AppStateStatus) => void;
let setScreenReader: (on: boolean) => void;
let isScreenReaderOn: boolean;

function Screen() {
  const toast = useToast();
  useEffect(() => {
    show = toast.show;
  }, [toast]);
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  isScreenReaderOn = false;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    setAppState = listener as typeof setAppState;
    return { remove: jest.fn() };
  });
  jest
    .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
    .mockImplementation(async () => isScreenReaderOn);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((
    _type: string,
    listener: (on: boolean) => void,
  ) => {
    setScreenReader = listener;
    return { remove: jest.fn() };
  }) as unknown as typeof AccessibilityInfo.addEventListener);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(jest.fn());
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function open(content: ToastContent) {
  await render(
    <ToastProvider>
      <Screen />
    </ToastProvider>,
  );
  await act(async () => show(content));
}

const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));
const press = (content: ToastContent) => fireEvent(screen.getByText(content.title), 'pressIn');
const release = (content: ToastContent) =>
  fireEvent(screen.getByText(content.title), 'pressOut');
const isShown = (content: ToastContent) => screen.queryByText(content.title) !== null;

describe('Toast', () => {
  it.each([
    ['a success', success, 4_000],
    ['an error', error, 10_000],
  ])('R6: %s stays its time and no longer', async (_name, content, duration) => {
    await open(content);

    await wait(duration - 100);
    expect(isShown(content)).toBe(true);
    await wait(100);
    expect(isShown(content)).toBe(false);
  });

  it('R2: an error says what happened and what to do, under headings', async () => {
    await open(error);

    expect(screen.getByText('What happened')).toBeTruthy();
    expect(screen.getByText("Can't reach Jamly.")).toBeTruthy();
    expect(screen.getByText('What to do')).toBeTruthy();
    expect(screen.getByText('Check your connection, then try again.')).toBeTruthy();
  });

  it('R7: waits while held, then goes on from where it stopped', async () => {
    await open(success);

    await wait(3_000);
    await press(success);
    await wait(20_000);
    expect(isShown(success)).toBe(true);

    await release(success);
    await wait(900);
    expect(isShown(success)).toBe(true);
    await wait(100);
    expect(isShown(success)).toBe(false);
  });

  it('R7: a short tap dismisses nothing', async () => {
    await open(success);

    await fireEvent.press(screen.getByText(success.title));
    expect(isShown(success)).toBe(true);
  });

  it('R15: a touch the system cancels counts as lifted', async () => {
    await open(success);

    await press(success);
    await wait(1_000);
    await release(success);
    await wait(4_000);
    expect(isShown(success)).toBe(false);
  });

  it('R8: the x closes it at once, and is big enough to hit', async () => {
    await open(error);
    const close = screen.getByRole('button', { name: 'Dismiss' });

    expect(StyleSheet.flatten(close.props.style)).toMatchObject({
      minWidth: touchTarget,
      minHeight: touchTarget,
    });
    await fireEvent.press(close);
    expect(isShown(error)).toBe(false);
  });

  it('R9: a new toast replaces the old one and gets its own full time', async () => {
    await open(success);

    await wait(3_000);
    await act(async () => show(other));
    expect(isShown(success)).toBe(false);

    await wait(3_000);
    expect(isShown(other)).toBe(true);
    await wait(1_000);
    expect(isShown(other)).toBe(false);
  });

  it('R9: a toast shown at the moment the old one ends stays, and leaves', async () => {
    await open(success);

    // Both orders, each inside one render.
    await act(async () => {
      show(other);
      jest.advanceTimersByTime(4_000);
    });
    expect(isShown(other)).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(4_000);
      show(success);
    });
    expect(isShown(success)).toBe(true);
    await wait(4_000);
    expect(isShown(success)).toBe(false);
  });

  it('R16: a toast that replaces a held one starts running', async () => {
    await open(success);

    await press(success);
    await act(async () => show(other));
    await wait(3_900);
    expect(isShown(other)).toBe(true);
    await wait(100);
    expect(isShown(other)).toBe(false);
  });

  it("R18: time away from the app doesn't count", async () => {
    await open(success);

    await wait(1_000);
    await act(async () => setAppState('inactive'));
    await act(async () => setAppState('background'));
    await wait(20_000);
    await act(async () => setAppState('active'));
    expect(isShown(success)).toBe(true);

    await wait(2_900);
    expect(isShown(success)).toBe(true);
    await wait(100);
    expect(isShown(success)).toBe(false);
  });

  it.each(['the touch ends first', 'the app leaves first'])(
    'R18: leaving while holding, when %s',
    async (order) => {
      await open(success);
      await wait(1_000);
      await press(success);

      const leave = () => act(async () => setAppState('background'));
      if (order === 'the app leaves first') await leave();
      await release(success);
      if (order === 'the touch ends first') await leave();

      await wait(20_000);
      await act(async () => setAppState('active'));
      await wait(2_900);
      expect(isShown(success)).toBe(true);
      await wait(100);
      expect(isShown(success)).toBe(false);
    },
  );

  it('R18: coming back while still holding keeps waiting', async () => {
    await open(success);
    await press(success);

    await act(async () => setAppState('background'));
    await act(async () => setAppState('active'));
    await wait(20_000);
    expect(isShown(success)).toBe(true);
  });

  it('R19: with a screen reader on, an error has no line and waits for its x', async () => {
    isScreenReaderOn = true;
    await open(error);

    expect(screen.queryByTestId('toast-line')).toBeNull();
    await wait(60_000);
    expect(isShown(error)).toBe(true);
  });

  it('R19: a success keeps its 4 s with a screen reader on', async () => {
    isScreenReaderOn = true;
    await open(success);

    await wait(4_000);
    expect(isShown(success)).toBe(false);
  });

  it('R19: follows a screen reader turned on and off halfway', async () => {
    await open(error);

    await wait(5_000);
    await act(async () => setScreenReader(true));
    await wait(60_000);
    expect(isShown(error)).toBe(true);

    await act(async () => setScreenReader(false));
    expect(screen.getByTestId('toast-line')).toBeTruthy();
    await wait(4_900);
    expect(isShown(error)).toBe(true);
    await wait(100);
    expect(isShown(error)).toBe(false);
  });

  it('R13: says the whole message once on iOS', async () => {
    await open(error);

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Link not reset. What happened: Can't reach Jamly. What to do: Check your connection, then try again.",
    );
  });
});
