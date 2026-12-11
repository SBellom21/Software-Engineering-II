---
name: neumorphic-mobile-ui
description: Use when creating or restyling any screen or component in apps/mobile-public (Expo + React Native + react-native-web). Defines the visual language (youthful dating-app feel + soft neumorphism), tokens, component recipes and accessibility limits.
---

# Neumorphic mobile UI — Arriendos Bogotá

Read AGENTS.md first; its "Frontend rules" always win over this file.

## 1. Intent (decide nothing outside this)
- User: young adults in Bogotá looking for or offering a rental. Core job: decide fast, with trust.
- Feel: playful and warm like a dating app (swipe, match, "It's a match!"), but soft and tactile.
- Visual language: soft neumorphism (surfaces extruded from the same background) + ONE vivid
  accent for actions and moments of joy (like, match, primary button).
- Never: flat grey forms, full-width desktop layouts, harsh black shadows, more than one accent
  per screen, emojis as icons.

## 2. Stack constraints
- Expo SDK 52, React Native 0.76, react-native-web 0.19. The demo runs in the browser, but code
  must not use web-only APIs, CSS files, Tailwind, className or DOM elements.
- Styles only with StyleSheet + tokens from src/theme.ts. No hardcoded colors, sizes or shadows
  inside screens.
- No new dependencies without asking (gradients, custom fonts and animation libs included).

## 3. Tokens (src/theme.ts must expose exactly these names)
```ts
colors: {
  bg: '#E9EDF5',          // page AND surface color: neumorphism needs them equal
  surface: '#E9EDF5',
  text: '#1F2937',        // 11:1 on bg
  textMuted: '#4B5563',   // 6.5:1 on bg
  primary: '#E11D48',     // rose: like, match, primary CTA. White text = 4.7:1
  primaryPressed: '#BE123C',
  onPrimary: '#FFFFFF',   // text and icons on primary/secondary fills
  secondary: '#7C3AED',   // violet: links, selected tabs, scores. White text = 5.7:1
  success: '#047857', danger: '#B91C1C',
  shadowDark: 'rgba(163,177,198,0.65)',
  shadowLight: 'rgba(255,255,255,0.95)',
  focus: '#7C3AED',
}
radius: { sm: 12, md: 18, lg: 28, pill: 999 }
space:  { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 }
font:   { title: 28, h2: 22, body: 16, small: 14; weights: 400 / 600 / 800 }
depth:  { raised: 6, pressed: 2 }   // shadow offset/blur scale
maxContentWidth: 480
```
Check any new color pair for contrast >= 4.5:1 (text) or 3:1 (borders, icons, focus rings).

## 4. Neumorphism recipe in React Native
React Native supports one shadow per view, so a neumorphic surface is two nested views:
- Outer view: light shadow (offset -depth,-depth, color shadowLight).
- Inner view: dark shadow (offset +depth,+depth, color shadowDark), same background and radius.
- Put it in ONE shared component (`src/components/NeuSurface.tsx`) with variants
  `raised | pressed | flat`; screens never write shadows themselves.
- Pressed/inset state (inputs, pressed buttons, selected toggles): `pressed` variant = smaller
  depth plus a 1px inner border `shadowDark`. Do not fake inset shadows with images.
- Android has no colored shadows: use `elevation` 2–4 + 1px border `shadowDark` as fallback.
- Shadows are decoration, never the only signal (see section 6).

## 5. Component recipes
- **Screen**: bg color, content centered, maxWidth 480, padding lg, scrolls with keyboard.
- **Button primary**: solid `primary`, white bold text, radius pill, raised; pressed = `primaryPressed`
  + pressed depth. Loading shows a spinner and blocks double submit. Min height 48.
- **Button secondary**: NeuSurface raised, text `secondary`, radius pill.
- **Input**: NeuSurface pressed (sunken), radius md, label above (600), hint below (textMuted,
  small), error below (danger, small) with an icon or prefix, not color alone. Focus = 2px `focus`
  border. Password has show/hide toggle.
- **Choice cards** (role selection, questionnaire options): NeuSurface raised with a large simple
  icon or illustration and a short title; selected = pressed variant + 2px `secondary` border +
  check mark.
- **Property card** (feed/swipe): radius lg, raised, photo on top, price bold, neighborhood,
  score as a pill badge (`secondary`), verified badge. Like = round raised button with `primary`
  heart; pass = round raised button with muted X. Both with labels for screen readers.
- **Match moment**: the only place allowed a celebratory layout: big title, `primary` accent,
  two avatars/cards overlapping, one primary CTA ("Ir al chat").
- **Toggles, sliders, progress**: track sunken (pressed), thumb raised; active part in `secondary`.

## 6. Accessibility limits (neumorphism fails here by default)
- Every interactive element must be recognizable WITHOUT its shadow: use accent color, border,
  icon or label. Low-contrast "ghost" buttons are forbidden.
- Text contrast >= 4.5:1; focus ring always visible on web (keyboard navigation).
- accessibilityRole and accessibilityLabel on every touchable; touch targets >= 44x44.
- States (error, selected, disabled) never only by color: add text or icon.
- Respect reduced motion: animations are short (<= 250 ms) and optional.

## 7. Copy and tone
- Spanish, tú, short and friendly ("¡Es un match!", "Cuéntanos de ti"), never childish.
- Errors explain how to fix ("Usa el formato DD/MM/AAAA"), not just "inválido".
- Never reveal a rejection to the tenant (business rule BR13): no "rechazado" in tenant UI.

## 8. Before finishing a UI task
- tokens only, no hardcoded styles in screens; shadows only via NeuSurface;
- one accent per screen; contrast checked; labels on touchables;
- `npx expo export --platform web` compiles; list what the user must check in the browser
  (wide window, narrow window, keyboard navigation).
