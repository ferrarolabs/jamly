# Learn — a toast that says whether it worked

> For [A toast says whether what you saved worked, and how to fix it if not](https://github.com/ferrarolabs/jamly/issues/78). What was built, why it is shaped this way, and the concepts worth knowing.

## The feature in one paragraph

Save your instruments, create a band, reset the invite link or join with a code, and a message appears at the top. Green means it worked and leaves after 4 seconds. Red means it didn't, says what happened and what to do, and leaves after 10. A line along the bottom shows the time left. Hold the toast and the line stops; the x closes it; a new toast replaces the old one.

## How the code is layered

```
app/_layout.tsx                 mounts ToastProvider above every screen
└─ components/ToastProvider     holds one toast or none; useToast().show(...)
   └─ components/Toast          draws it, and owns its time
lib/useIsAppActive              is someone looking at the app?
lib/useIsScreenReaderOn         is VoiceOver or TalkBack on?

features/band/bandToasts        result → words. Plain functions
features/band/components/*      await submit() → toast.show(words(result))
```

`Toast` knows nothing about bands, and `bandToasts` knows nothing about time. So the words are tested without a screen, and the time without a band.

## Concepts worth knowing

### 1. Derive "is it running?", don't command it

The obvious code is "on press, stop the timer; on release, start it". Then leaving the app also stops it, and coming back starts it. Now hold the toast and switch app: the system cancels your touch, `onPressOut` fires, and the timer starts again while you're away.

Each event changes only its own flag, and one line decides:

```ts
const isRunning = !isHeld && isAppActive && !waitsForClose;
```

An effect that depends on `isRunning` starts the timer, and its cleanup stops it and stores what was left. The order of the events no longer matters. Takeaway: when several things control one switch, store the reasons and compute the switch.

### 2. An animation is a picture of time, not a clock

Reanimated runs the line on the UI thread, so it stays smooth when JavaScript is busy. It is tempting to close the toast when the animation ends. But with "reduce motion" on, `withTiming` jumps to its end by default, and the toast would vanish at once. So a `setTimeout` closes the toast, and the line is drawn from what the timer has left. The line also passes `ReduceMotion.Never`: it shows information, it isn't decoration.

### 3. `key` as a reset button

`<Toast key={current.id} />` gets a new id for each message. React throws the old component away with its state, so the new toast can't inherit "held" or a half-empty line. No reset code to forget.

The id is never used twice, and `close(id)` closes only the toast that asked. Otherwise an old toast whose time ends just as a new one arrives would take the new one with it.

### 4. State after an `await` is old state

Before, the hooks kept the failure in React state. Right after `await submit()`, the component still holds the values from before the call:

```ts
await update.submit(list);
update.failure; // the failure of the PREVIOUS try
```

Every submit now returns its whole result, and the toast is built from that.

### 5. Telling a screen reader

Android and the web read out a **live region**: an element whose text changes. It has to be there before the text arrives, so it is always mounted, and nearly invisible. iOS has none, and uses `AccessibilityInfo.announceForAccessibility`. The x sits next to the body and not inside it, because a `Pressable` is read as one element and a button in it can't be reached.

## Decisions

- D70 in the [decision log](../process/41-decision-log.md): when a toast, when a message in the form.
- The component calls `show`, not the hook. The page an invite link opens uses the same `useJoinBand`, and already fills the screen with the result.
- Sign-in keeps its errors in the form.

## Rejected

- **A toast library.** It would bring a queue, positions and themes we don't want.
- **Zustand.** One value with one reader: React context is enough.
- **Keeping the red line too.** The same error twice.

## What building and running it found

- Pasting a text with a stray `%` in the invite code field crashed the check without a word: `decodeURIComponent` throws on it. It now gets the same answer as any text that can't be a code.
- Jest has no native animation runtime. `__mocks__/` at the root hands every test the stand-ins that Reanimated and Worklets ship. They don't animate, so the line's movement was measured in the browser.
- The saving buttons worked again before the confirmation showed, because the app was still fetching the new list. On a slow connection a second tap on "Create band" made a second band. The button now waits for the toast. Joining keeps the old order: joining twice does no harm.
- On the web build, sliding off the toast counts when you let go. iOS and Android count it as you leave.

## Where to look

- `src/components/Toast.tsx`: the flags, the timer and the line.
- `src/features/band/bandToasts.ts` and `api/bandErrors.ts`: every word the user reads.
- `src/components/__tests__/Toast.test.tsx`: each rule on time, by requirement.
