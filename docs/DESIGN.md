# ReelLM — Design Specification

| Field | Value |
|---|---|
| Version | 1.0 |
| Scope | UX, UI, content design, motion, sound and accessibility |
| Mockup | Landing page + workspace mock (canvas artifact) |
| Related | `PRD.md`, `ARCHITECTURE.md` |

---

## 1. Design principles

1. **Feed first, notebook underneath.** The default view is the reel feed; the notebook (sources, chat, guide) is one tap away.
2. **Captions carry the lesson.** A reel must be fully understandable on mute. Voice and music add energy, never meaning that captions lack.
3. **Always show where it came from.** A source chip is on every reel and every chat answer.
4. **Calm, not addictive.** No infinite autoplay across notebooks, no streak guilt, a gentle "You've finished this series" stop.
5. **Accessible by default.** Accessibility settings are part of the product, not an afterthought.
6. **One idea per reel.** If a scene needs a second idea, it becomes a second reel.

## 2. Information architecture

```
/                         Landing (signed out)
/sign-in
/notebooks                Notebook list
/notebooks/:id            Notebook home → tabs:
   ├─ Reels (default)     Vertical feed of series
   ├─ Chat                Grounded Q&A
   ├─ Sources             Upload, status, page viewer
   └─ Review (v2)         Due quiz reels
/notebooks/:id/reel/:rid  Deep link to one reel
/settings                 Accessibility, voice, music, account, delete data
/admin/metrics            Operator only
```

Mobile navigation: bottom tab bar (Reels, Chat, Sources, Review). Desktop: three-column workspace (sources/series | feed | chat), collapsing to two then one column as width shrinks.

## 3. Key user flows

### 3.1 First run
1. Landing → "Upload a PDF".
2. Sign in with Google.
3. "Name your notebook" (pre-filled from file name).
4. Upload → progress card with stages: *Reading → Finding topics → Writing first reels*.
5. As soon as 3 reels are ready, the card shows **"Start watching"**; the rest keep generating with a small progress pill in the header.

### 3.2 Watching
1. Swipe up/down (or ↑/↓, or Page Up/Down) to move between reels.
2. Tap to pause; long-press (or `Space`) to hold.
3. Right rail: Like, Save, Ask, Confusing, Mute music, Captions size.
4. End of series: summary card ("You covered: …") + next topic + "Take a quick quiz".

### 3.3 Quiz
1. Quiz reel shows question + 3–4 buttons.
2. Tap answer → immediate colour + icon + text feedback ("Correct" / "Not quite"), explanation, source chip.
3. Wrong → "This will come back in 1 day" (v2).

### 3.4 Asking
1. From reel, tap **Ask** → chat opens with "About: {reel title}" context chip.
2. Answer streams with citation chips; tapping a chip opens the page viewer with the passage highlighted.
3. If not found: "I couldn't find this in your sources. Try adding a source that covers it."

### 3.5 Errors and empty states
| State | Message | Action |
|---|---|---|
| No notebooks | "Make your first notebook" | Create |
| Upload too large | "This PDF is over 25 MB. Try splitting it." | Choose another |
| No text found | "This looks like a scanned PDF. Scanned support is coming soon." | Paste notes instead |
| Generation slow (rate limit) | "Busy right now — your reels are queued and will appear here." | None needed |
| Reel flagged | Hidden; series shows "1 reel skipped (couldn't check it against your notes)" | Regenerate (v2) |
| Offline | "You're offline. Downloaded reels still play." | Retry |

## 4. Reel anatomy

Canvas: **9:16**, designed at 1080×1920, rendered responsively (max 420 px wide on desktop, centred in a phone frame).

```
┌──────────────────────────┐
│ ▬▬ ▬▬ ▬▬ ▭▭ ▭▭  progress │  scene progress bars (top 16px)
│ Quantum Mechanics · 2/6  │  series label
│                          │
│                          │
│   PARTICLES ARE WAVES    │  on_screen text (display font)
│   until you look.        │  emphasis word in accent
│                          │
│   ┌──────────────────┐   │  equation card (KaTeX), optional
│   │    Ψ(x, t)       │   │
│   └──────────────────┘   │
│                       ♡  │  right rail (44px targets)
│ the wave function tells ⌑│  live caption (narration), current
│ you where it's LIKELY   ? │  word highlighted
│ ♫ Calm · 92 BPM          │  music chip
│ notes.pdf · p.14  Pixabay│  source chip + media credit
└──────────────────────────┘
```

### 4.1 Safe zones
- Top 8% and bottom 18%: only chips and captions; no key on-screen text.
- Right 14%: action rail.
- Key text sits in the centre 64% × 60% region.

### 4.2 Scene timing
| Part | Duration |
|---|---|
| Hook | 2–3 s |
| Each scene | 4–8 s (narration-driven) |
| Takeaway | 3 s |
| Total | 20–45 s |

### 4.3 Reel types
| Type | Visual difference |
|---|---|
| Concept | Stock background, big text, optional equation |
| Quiz | Solid tinted background, question + answer buttons, no autoplay forward until answered or skipped |
| Recap | Checklist of 3 points from the series, accent background |

## 5. Visual design system

### 5.1 Colour tokens (dark default)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0F0E13` | App background |
| `--surface` | `#1A1822` | Cards, panels |
| `--surface-2` | `#2B2837` | Inputs, chips |
| `--border` | `#3A3647` | Dividers, outlines |
| `--text` | `#F4F1FA` | Primary text (≈ 17:1 on bg) |
| `--text-muted` | `#B4AFC4` | Secondary text (≥ 7:1 on bg) |
| `--accent` | `#C6F432` | Primary actions, emphasis (text on it uses `--bg`) |
| `--success` | `#6EE7A8` | Correct answers (always with icon + text) |
| `--danger` | `#FF8FA0` | Wrong answers (always with icon + text) |
| `--reel-scrim` | `rgba(0,0,0,0.55)` | Overlay on media for caption contrast |

Light theme mirrors these (`--bg #FAFAF7`, `--text #16151B`, `--accent` darkened to `#3F5F00` for text use). Every text/background pair must pass 4.5:1 (body) or 3:1 (≥ 24 px / bold ≥ 18.66 px); checked in CI by a token contrast test.

### 5.2 Typography

| Role | Font | Size (mobile / desktop) | Weight |
|---|---|---|---|
| Reel display | Space Grotesk | 32 / 40 px | 700 |
| Reel caption | Inter | 18 / 20 px (user-scalable to 28) | 600 |
| H1 | Space Grotesk | 32 / 56 px | 700 |
| H2 | Space Grotesk | 26 / 40 px | 700 |
| Body | Inter | 16 / 17 px | 400 |
| Small | Inter | 13 / 14 px | 500 |

Line height 1.5 for body, 1.1 for display. No text below 12 px. Fonts self-hosted via `next/font` (no third-party request at runtime).

### 5.3 Spacing, shape, elevation
- 4 px base grid; common steps 8, 12, 16, 24, 32, 48.
- Radius: chips 999 px, cards 24 px, phone frame 44 px.
- Shadows only on the phone frame and modals.

### 5.4 Iconography
Inline stroke SVG icons, 20–24 px, 2 px stroke. Every icon-only button has an `aria-label`. No emoji in UI.

### 5.5 Core components

| Component | Notes |
|---|---|
| `ReelPlayer` | Layers, state machine, keyboard controls, captions |
| `Feed` | Scroll-snap, virtualised, announces "Reel 3 of 6: {title}" |
| `SourceChip` | Button → page viewer; text "{file} · p. {n}" |
| `MediaCredit` | "Video: Pixabay" / "Photo by {name} on Unsplash" (linked) |
| `QuizCard` | Radio-group semantics; feedback in a live region |
| `ProgressCard` | Stage list with status icons + text |
| `ChatMessage` | Streaming text, citation chips |
| `PageViewer` | Page text with highlighted cited passage |
| `ActionRail` | Like, Save, Ask, Confusing, Music, Caption size |
| `Toast` | Non-blocking, `role="status"`, auto-dismiss ≥ 6 s |

## 6. Motion

| Element | Motion | Duration | Reduced-motion alternative |
|---|---|---|---|
| Scene text in | Slide up 24 px + fade | 280 ms ease-out | Fade only, 150 ms |
| Emphasis word | Scale 1 → 1.06 + accent colour | 200 ms on beat | Colour only |
| Caption word highlight | Background pill moves | Per word | Underline, no movement |
| Background | Slow Ken Burns zoom on photos (1.0 → 1.08) | Scene length | Static |
| Reel change | Snap scroll | Native | Native, instant |
| Quiz feedback | Shake (wrong) / pop (correct) | 300 ms | None, icon + text only |

Rules: no flashing above 3 times per second; no parallax; `prefers-reduced-motion` honoured automatically and also settable in-app.

## 7. Sound design

- Music library moods: **Calm** (70–90 BPM), **Focus** (90–110), **Upbeat** (110–128). No lyrics (they compete with narration).
- Mix: music −18 LUFS-ish target; ducks to 25% gain under narration with 200 ms attack / 400 ms release.
- Voice: user picks from available system voices; default rate 1.0, adjustable 0.75–1.5.
- Sound effects (optional, off by default): soft tick on correct, low thud on wrong — always paired with visual feedback.
- Autoplay: muted until the first user interaction (browser policy); a clear "Tap for sound" button appears.

## 8. Accessibility specification (WCAG 2.2 AA)

### 8.1 Perceivable
- Captions **on by default** for every reel; caption size S/M/L/XL; caption background toggle (solid / scrim).
- Full **transcript** per reel (button "Transcript") listing hook, scenes, equation in words, takeaway.
- Equations: KaTeX with MathML output for screen readers, plus a spoken-text version in narration.
- Background media is decorative (`aria-hidden`); all meaning is in text.
- Contrast guaranteed by the scrim layer regardless of the stock footage; tested with the brightest and darkest test clips.
- Colour is never the only signal (quiz uses icon + word).

### 8.2 Operable
| Key | Action |
|---|---|
| `↓` / `j` / `Page Down` | Next reel |
| `↑` / `k` / `Page Up` | Previous reel |
| `Space` | Play / pause |
| `m` | Mute music |
| `c` | Toggle captions |
| `t` | Open transcript |
| `1`–`4` | Choose quiz answer |
| `?` | Shortcut help |

- Shortcuts only active when focus is in the feed (not in text inputs) and can be turned off (WCAG 2.1.4).
- Visible focus ring: 3 px `--accent` outline + 2 px offset; never hidden by sticky UI (WCAG 2.4.11).
- Touch targets ≥ 44 × 44 px (exceeds 2.5.8's 24 px).
- Every swipe has a button alternative ("Next reel" / "Previous reel" buttons, visible on focus/hover and in a11y mode) (WCAG 2.5.7).
- Pause/stop for all moving content; no time limits on quizzes.
- Auto-advance to the next reel is **off** by default.

### 8.3 Understandable
- Plain-language UI copy, reading level about grade 8.
- Consistent placement of the action rail and source chip.
- Errors state what happened and what to do next.
- Authentication with Google — no memory test or CAPTCHA puzzle in our UI (WCAG 3.3.8).

### 8.4 Robust
- Semantic HTML first; ARIA only where needed.
- Feed is a `region` with `aria-roledescription="reel feed"`; each reel an `article` labelled by its title; current reel change announced in a polite live region.
- Tested with NVDA + Firefox, VoiceOver + Safari (iOS and macOS), TalkBack + Chrome.

### 8.5 Accessibility settings page
Captions size and style · Reduced motion · High contrast theme · Dyslexia-friendly font (Atkinson Hyperlegible) · Voice and speed · Music on/off by default · Keyboard shortcuts on/off · Auto-advance on/off.

## 9. Content design (reel writing rules)

These rules are also embedded in the script prompt.

1. **Hook** ≤ 12 words; a question, surprise or contrast ("Particles are waves — until you look.").
2. One idea per reel; 3–6 scenes.
3. On-screen text ≤ 9 words per scene; narration ≤ 40 words per scene.
4. Define a term the first time it appears.
5. Use an everyday analogy at most once per reel, and label it ("Think of it like…").
6. No invented numbers, dates, names or formulas — only what is in the cited chunk.
7. Equations copied exactly from the source, converted to KaTeX.
8. Takeaway = one sentence the student could write in their notes.
9. No slang that changes meaning; no emoji; no jokes about people or groups.
10. Quiz distractors must be plausible and drawn from the same topic; never trick questions.

### 9.1 Tone examples
| Avoid | Prefer |
|---|---|
| "This is literally insane 🤯" | "Here's the surprising part." |
| "Everyone knows that…" | "In your notes, …" |
| "Schrödinger was a genius who proved…" (not in source) | Only claims present in the cited page |

## 10. Responsive behaviour

| Width | Layout |
|---|---|
| < 640 px | Full-screen feed, bottom tabs, chat as sheet |
| 640–1023 px | Feed centred, sources drawer, chat as side sheet |
| ≥ 1024 px | Three columns: sources/series (300 px) · feed (phone frame) · chat |

Landscape phone: feed reel letterboxed with captions beside the video.

## 11. Performance budgets (design-related)

| Budget | Value |
|---|---|
| JS on first feed load | ≤ 200 KB gzipped |
| Fonts | ≤ 2 families, subset, `font-display: swap` |
| Background video rendition | ≤ 720p, ≤ 4 MB per clip on mobile |
| Music file | ≤ 1.5 MB each (128 kbps MP3/AAC) |
| CLS | ≤ 0.1 |

## 12. Design QA checklist
- [ ] Reel understandable on mute (captions + on-screen text).
- [ ] Source chip and media credit visible on every reel.
- [ ] Contrast checked on brightest and darkest test footage.
- [ ] All interactive elements reachable by Tab in logical order.
- [ ] Reduced-motion mode removes all non-essential movement.
- [ ] Screen reader announces reel changes and quiz results.
- [ ] Copy follows §9 rules.
- [ ] Works at 320 px width and 200% zoom without horizontal scroll (except reel frame).
