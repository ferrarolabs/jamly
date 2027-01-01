# Learn — the soundcheck line

> What the PR for [issue 72](https://github.com/ferrarolabs/jamly/issues/72) built. It was a throwaway, and [issue 75](https://github.com/ferrarolabs/jamly/issues/75) took it out. The note stays for what the line taught; [Taking it out](#taking-it-out) is the last part.

## The feature in one paragraph

The sign-in screen showed one more line, "Soundcheck: one, two, one, two.", under "Sign in to get to your band.". It told you at a glance that a new version had arrived. Nothing else changed. The line is now gone, and the screen is back to what it was.

## How the code is layered

```
app/(auth)/sign-in.tsx        the route: title, one line of text (two with the soundcheck), the form
├─ src/components/Text.tsx    the only text primitive: type scale and colours
└─ src/features/auth          SignInForm: fields, errors, the call to sign in
```

The line lived in the route, because it was composition: it had no state and no logic. The form was never touched.

## Concepts worth knowing

### 1. Reuse the style, and "same look" stays true

```tsx
<Text tone="secondary" style={styles.subtitle}>
  Soundcheck: one, two, one, two.
</Text>
```

`tone` picks a colour from the theme and `styles.subtitle` holds the 4 px top margin. Both lines used the same two, so a change to the subtitle would have reached this one too. A copied style would drift.

### 2. A centred column moves from both ends

The screen's body has `flex: 1` and `justifyContent: 'center'`. A new 22 px line with its 4 px margin makes the column 26 px taller, and centring splits that: the title goes up 13 px and the form goes down 13 px. So one line of text can push a button towards the edge of a small screen, which is why the issue asks to check the button at 390 × 844.

### 3. Why the home screen can't show it

The line belonged to one route, in the `(auth)` group. A signed-in user gets another route, so no condition was needed to hide it.

## Decisions

- The text is written in the screen, with no setting, translation or component: the issue asks for it, and the line is temporary.
- No committed test. It would only repeat the text, and it would have to be removed with the line.

## Alternatives rejected

- **One `<Text>` with a line break**: the spacing between the two lines would come from the line height, not from the margin.
- **A `SoundcheckLine` component**: a file for one string, used once.

## What running it found

- In the web build at 390 × 844, signed out, the button ends at 576.5 px of 844. There is plenty of room.
- Not checked: real iOS and Android devices, and a phone with the system font made larger.

## Taking it out

- **It was one deletion.** The text was written in one place, with no style, setting or test of its own, so nothing was left behind. `git diff b3cf638 -- "app/(auth)/sign-in.tsx"` prints nothing: the file is exactly what it was before the line. That is a stronger proof than reading the diff.
- **The centred column moved back.** In the web build at 390 × 844 the title went down 13 px and the form went up 13 px, the reverse of section 2.
- **No test guards against it coming back.** It would watch for a text nobody will write again.
- **Rejected: `git revert` of the change that added it.** It would also delete this note.

## Where to look

- `app/(auth)/sign-in.tsx`: the title, one `<Text tone="secondary">`, then the form.
