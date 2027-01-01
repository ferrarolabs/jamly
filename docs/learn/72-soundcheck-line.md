# Learn — the soundcheck line

> What the PR for [issue 72](https://github.com/ferrarolabs/jamly/issues/72) built. It is a throwaway: Elia removes the line when he rethinks the app.

## The feature in one paragraph

The sign-in screen shows one more line, "Soundcheck: one, two, one, two.", under "Sign in to get to your band.". It tells you at a glance that a new version arrived. Nothing else changes.

## How the code is layered

```
app/(auth)/sign-in.tsx        the route: title, two lines of text, the form
├─ src/components/Text.tsx    the only text primitive: type scale and colours
└─ src/features/auth          SignInForm: fields, errors, the call to sign in
```

The line lives in the route, because it is composition: it has no state and no logic. The form isn't touched.

## Concepts worth knowing

### 1. Reuse the style, and "same look" stays true

```tsx
<Text tone="secondary" style={styles.subtitle}>
  Soundcheck: one, two, one, two.
</Text>
```

`tone` picks a colour from the theme and `styles.subtitle` holds the 4 px top margin. Both lines use the same two, so if the subtitle changes, this one follows. A copied style would drift.

### 2. A centred column moves from both ends

The screen's body has `flex: 1` and `justifyContent: 'center'`. A new 22 px line with its 4 px margin makes the column 26 px taller, and centring splits that: the title goes up 13 px and the form goes down 13 px. So one line of text can push a button towards the edge of a small screen, which is why the issue asks to check the button at 390 × 844.

### 3. Why the home screen can't show it

The line belongs to one route, in the `(auth)` group. A signed-in user gets another route, so no condition is needed to hide it.

## Decisions

- The text is written in the screen, with no setting, translation or component: the issue asks for it, and the line is temporary.
- No committed test. It would only repeat the text, and it would have to be removed with the line.

## Alternatives rejected

- **One `<Text>` with a line break**: the spacing between the two lines would come from the line height, not from the margin.
- **A `SoundcheckLine` component**: a file for one string, used once.

## What running it found

- In the web build at 390 × 844, signed out, the button ends at 576.5 px of 844. There is plenty of room.
- Not checked: real iOS and Android devices, and a phone with the system font made larger.

## Where to look

- `app/(auth)/sign-in.tsx`: to remove the line, delete the second `<Text tone="secondary">`, and nothing else.
