# Auth UI spec

Surface: mintask's own sign in, sign up, forgot and reset password, email verification and user menu, replacing Clerk's hosted UI.
Mode: Operate.
People come here to get back to their day as fast as possible, so speed, clarity and password-manager friendliness matter more than expression.
This extends mintask's existing look; nothing here introduces a new visual system.
No marketing hero, no illustration, no gradient, no brand color.

Plan: `docs/auth-migration-plan.md` (Better Auth, Google on web and iPhone, email and password only in the Mac app).

## 1. Design system to reuse

- Tokens: `src/app/globals.css` (grayscale oklch, `--radius: 0.7rem`, Geist, light and `.dark`).
- Surface: `surfaceClass` from `src/lib/surface.ts` (14px radius, soft shadow, `ring-black/[0.05]`, dark `ring-white/10`).
- Components: `Button`, `Input`, `DropdownMenu` (`Content`, `Label`, `Item`, `Separator`), `Tooltip` from `src/components/ui/`.
- Icons: lucide only (`Eye`, `EyeOff`, `Loader2`, `CircleAlert`, `CircleCheck`, `MailCheck`, `LogOut`, `ArrowLeft`).
  The one exception is the Google "G" mark, an inline SVG in its official four colors (Google brand rules require it; it is not a dependency).
- Patterns copied from existing code:
  - Wordmark `text-[15px] font-semibold tracking-[-0.03em] text-foreground` (`workspace-sidebar.tsx`).
  - Title `text-[22px] font-semibold tracking-[-0.035em]`, subtitle `mt-1 text-[13px] text-muted-foreground` (`WorkspaceHeader` in `task-app.tsx`).
  - Primary action is a full pill, like "New Task" (`rounded-full`, default variant).
  - Error banner tone from the tickets "Move failed" banner (`bg-destructive/10`, 10px radius).
- Theme: pages render inside the existing `Providers` (`next-themes`, `defaultTheme="system"`, key `mintask-theme`), so light and dark come for free.
  `ClerkProvider` and `@clerk/themes` go away; nothing replaces them in the layout.
- No new primitives and no new dependencies.
  New app components (names are suggestions): `AuthShell`, `AuthCard`, `PasswordInput`, `FormAlert`, `GoogleButton`, `UserMenu`, `UserAvatar`.

## 2. Routes

| Route | Screen | Notes |
|---|---|---|
| `/sign-in` | Sign in | Replaces `src/app/sign-in/[[...sign-in]]`. Plain `page.tsx`; the catch-all is no longer needed. Reads `?redirect=`, `?reset=1`, `?verified=1`, `?error=` (Google callback). |
| `/sign-up` | Sign up, then "Check your email" in place | Replaces `src/app/sign-up/[[...sign-up]]`. |
| `/forgot-password` | Request link, then "Check your email" in place | |
| `/reset-password?token=…` | New password | Missing or rejected token shows the expired-link state. Better Auth's `?error=INVALID_TOKEN` shows the same state. |
| `/verify-email` | Verification notice, and the landing for an expired or invalid link | Successful links never land here (section 9). |

- All five share one layout (route group, for example `src/app/(auth)/layout.tsx`) that renders `AuthShell`.
- A signed-in person who opens any of these routes is redirected to `/` (except `/reset-password` and `/verify-email`, which stay reachable).
- `?redirect=` is honored only when it is a same-origin path starting with a single `/`; anything else falls back to `/`.
- Page titles: "Sign in · mintask", "Create account · mintask", "Reset password · mintask", "Choose a new password · mintask", "Verify your email · mintask".

## 3. Mac app and Google visibility

- One server-side boolean, `showGoogle`, is computed once per request from the user agent (Mac app signature, per the plan's Risks) and passed as a prop from each server `page.tsx`.
- Never render Google on the client and hide it after hydration; the Mac app must not see a flash or a layout jump.
- When `showGoogle` is false, render neither the "or" divider nor the Google button nor any Google error copy.
  Nothing else changes: same card, same order, same footer link.
  The card is simply shorter, and the form reads as complete because the submit button is the last control before the footer.
- If Phase 4 shows the iPhone home-screen app losing the session through Google, the same flag also turns false for `display-mode: standalone` on iOS; no other UI change.

## 4. Shell and card (all screens)

`AuthShell` (fills the body, which is `overflow-hidden`, so the shell must scroll itself):

- Root: `flex h-full min-h-0 flex-col items-center overflow-y-auto overscroll-contain bg-background px-4`.
- Top and bottom padding respect the iPhone status bar (`viewportFit: cover`, `black-translucent`): `pt-[max(3rem,calc(env(safe-area-inset-top)+1.5rem))] pb-[max(2rem,env(safe-area-inset-bottom))]`.
- Inner column: `w-full max-w-[400px]`, `sm:my-auto` so it centers vertically on tablet and desktop but sits near the top on phones (the keyboard does not shove it around).
- Above the card: the wordmark "mintask" as a link to `/sign-in` with `mb-5 px-1 inline-block`, left-aligned with the card edge.
  It is not a heading.
- No theme toggle, no footer links, no background decoration on auth pages.

`AuthCard`: `surfaceClass` plus `p-6 sm:p-8`.

Inside the card, top to bottom:

1. Optional back link (forgot and reset screens only): ghost `Button` `h-8 -ml-2.5 mb-3 rounded-full px-2.5 text-muted-foreground hover:text-foreground` with `ArrowLeft`, "Back to sign in".
2. `h1` title, `text-[22px] font-semibold tracking-[-0.035em] text-foreground`.
3. Subtitle `mt-1 text-[13px] text-muted-foreground`.
4. Notice or error banner slot (section 5), `mt-5`.
5. Form, `mt-6 flex flex-col gap-4`.
6. Submit button, `mt-2` from the last field group.
7. Divider and Google button (web only), section 5.
8. Footer line `mt-6 text-center text-[13px] text-muted-foreground`, with its link `font-medium text-foreground underline-offset-4 hover:underline`.

Wireframe, sign in, desktop 1280px, web:

```
                    mintask
                    ┌──────────────────────────────────┐
                    │ Sign in                          │
                    │ Welcome back.                    │
                    │                                  │
                    │ Email                            │
                    │ [______________________________] │
                    │ Password                         │
                    │ [__________________________ (o)] │
                    │                 Forgot password? │
                    │ (            Sign in           ) │
                    │                                  │
                    │ ─────────────── or ───────────── │
                    │ (  G   Continue with Google    ) │
                    │                                  │
                    │   New to mintask? Create account │
                    └──────────────────────────────────┘
```

Mac app: identical, minus the divider row and the Google row.

Phone 375px: same column, card is 343px wide (16px gutters), `p-6`, top-aligned about 48px below the status bar.
At 375x667 with the keyboard open, the focused field scrolls into view inside the shell; nothing is clipped and there is no horizontal scroll.

## 5. Form parts

### Field

- Wrapper `flex flex-col gap-1.5`.
- `<label>` `text-[13px] font-medium text-foreground`, always visible, tied with `htmlFor`.
- `Input` with `h-11 px-3 sm:h-10` (44px touch height on phones, 40px from 640px up).
  Text stays `text-base` below `md` (already in `Input`), which stops iOS zoom on focus.
- No placeholders.
- Hint (when listed): `text-[12.5px] text-muted-foreground`, `id="{field}-hint"`.
- Error: `text-[12.5px] text-destructive`, `id="{field}-error"`, replaces the hint while shown.
  The input gets `aria-invalid="true"` (the existing `Input` already styles it red) and `aria-describedby` pointing at the error, or the hint when there is no error.

### PasswordInput

- `Input` inside a `relative` wrapper with `pr-11`.
- Show/hide toggle: ghost `Button` `type="button"` `size="icon-sm"` `absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md text-muted-foreground hover:text-foreground`, `max-sm:size-9`.
  `Eye` when hidden, `EyeOff` when shown; `aria-label` "Show password" or "Hide password"; `aria-pressed` mirrors the state; `aria-controls` the input.
  Toggling keeps focus on the toggle and keeps the caret position in the input.
  It stays in the tab order.
- Caps Lock hint: when a keyboard event on the field reports `getModifierState("CapsLock")`, show the hint line "Caps Lock is on." in muted text (does not replace an error; shows under it).

### Submit button

- `Button` default variant, `type="submit"`, `w-full h-11 sm:h-10 rounded-full text-sm font-medium`.
- Pending: label changes to the pending copy, a `Loader2 size-4 animate-spin` sits before it, the button gets `aria-disabled="true"` and `data-pending`, and further submits are ignored in code.
  Use `aria-disabled`, not `disabled`, so focus does not drop to `body` when the person pressed Enter on the button.
  Style pending with `data-pending:opacity-70 data-pending:cursor-default`.
- Never disable the submit button because the form is empty or invalid; validate on submit instead.
- Fields stay editable while pending.

### FormAlert (banner)

One slot per card, under the subtitle.

- Error: `role="alert"`, `flex items-start gap-2 rounded-[10px] bg-destructive/10 px-3 py-2.5 text-[13px] leading-5 text-foreground`, icon `CircleAlert size-4 mt-0.5 text-destructive`.
  Text is `text-foreground` (not red) so it passes contrast on the tint in both themes.
- Notice (success or info): `role="status"`, same box with `bg-muted`, icon `CircleCheck size-4 mt-0.5 text-muted-foreground`.
- A banner may contain one inline link, styled `font-medium underline underline-offset-4`.
- A new submit clears the banner first, so a repeated error is announced again.
- No dismiss button; the banner goes away on the next submit or navigation.

### Validation rules

- Validate on submit.
  After a field has shown an error, re-check it on each change and clear the error as soon as it is valid.
- Email is also checked on blur, but only if it is non-empty.
- Trim the email before checking and sending; never trim passwords.
- On a failed client check, focus the first invalid field.
- Field limits: name 1 to 80 characters after trimming; password 8 to 128 characters (Better Auth defaults) on sign up and reset only.
  Sign in does not check password length, so older imported passwords still work.

### Divider and Google button (web only)

- Divider: `my-5 flex items-center gap-3 text-[12px] text-muted-foreground`, two `h-px flex-1 bg-border` lines with `aria-hidden="true"`, the word "or" between them.
- Google: `Button variant="outline"` `type="button"` `w-full h-11 sm:h-10 rounded-full gap-2.5 text-sm font-medium`, Google "G" SVG at 18px with `aria-hidden="true"`, label "Continue with Google".
- Pending: the G is replaced by `Loader2`, label stays "Continue with Google", `aria-disabled="true"`; the email submit is also ignored until the redirect happens.
- If the redirect call itself fails (network), restore the button and show the network banner.

## 6. Screen: Sign in

Title "Sign in".
Subtitle "Welcome back."

| Order | Control | Details |
|---|---|---|
| 1 | Email | `type="email"` `name="email"` `autocomplete="username"` `inputmode="email"` `autocapitalize="none"` `spellcheck="false"` `autoFocus` `required` |
| 2 | Password | `PasswordInput`, `name="password"` `autocomplete="current-password"` `required` |
| 3 | Show password toggle | |
| 4 | "Forgot password?" | Link under the password field, right-aligned, `-mt-1 self-end text-[13px] text-muted-foreground hover:text-foreground underline-offset-4 hover:underline`, `py-1`. Carries the typed email to `/forgot-password` through `sessionStorage` (`mintask-auth-email`), never the URL. |
| 5 | "Sign in" | Pending copy "Signing in…". |
| 6 | "Continue with Google" | Web only. |
| 7 | Footer | "New to mintask? " + link "Create an account" to `/sign-up` (keeps `?redirect=`). |

On success: `router.replace(redirect ?? "/")`.

Errors and notices:

| Case | Where | Copy |
|---|---|---|
| Email empty | Email field | "Enter your email." |
| Email malformed | Email field | "Enter a valid email, like name@example.com." |
| Password empty | Password field | "Enter your password." |
| Wrong email or password, or no such account, or a Google-only account | Banner | "That email and password don't match. Try again or reset your password." ("reset your password" links to `/forgot-password`). Clear the password field and focus it. Keep the email. |
| Email not verified (only reachable after the password matched) | Navigate to `/verify-email` with the email in `sessionStorage`; Better Auth resends the link on sign in. | Section 10, "sign in" variant. |
| Rate limited (429) | Banner | "Too many attempts. Wait a minute, then try again." |
| Network failure | Banner | "Can't reach mintask. Check your connection and try again." |
| Server error (5xx or unknown) | Banner | "Something went wrong on our side. Try again in a moment." |
| Google cancelled or failed (`?error=` from the OAuth callback) | Banner on load | "Google sign-in didn't finish. Try again, or use your email and password." |
| Google account could not be linked (`?error=account_not_linked`) | Banner on load | "We couldn't sign you in with Google. Use your email and password instead." |
| `?reset=1` | Notice on load | "Password updated. Sign in with your new password." |
| `?verified=1` | Notice on load | "Email verified. Sign in to continue." |

After showing an on-load banner, remove the query param with `router.replace` so a refresh does not show it again.

## 7. Screen: Sign up

Title "Create your account".
Subtitle "Plan each day in its own workspace."

| Order | Control | Details |
|---|---|---|
| 1 | Name | `type="text"` `name="name"` `autocomplete="name"` `autocapitalize="words"` `autoFocus` `required` `maxLength={80}` |
| 2 | Email | Same attributes as sign in, without `autoFocus`. |
| 3 | Password | `PasswordInput`, `name="password"` `autocomplete="new-password"` `minLength={8}` `maxLength={128}`. Hint "At least 8 characters." |
| 4 | Show password toggle | |
| 5 | "Create account" | Pending copy "Creating account…". |
| 6 | "Continue with Google" | Web only. Same flow as sign in; Google creates or signs in. |
| 7 | Footer | "Already have an account? " + link "Sign in". |

Errors:

| Case | Where | Copy |
|---|---|---|
| Name empty | Name field | "Enter your name." |
| Email empty or malformed | Email field | Same as sign in. |
| Password empty or under 8 | Password field | "Use at least 8 characters." |
| Password over 128 | Password field | "Use 128 characters or fewer." |
| Email already has an account | Not shown as an error. | The screen moves to "Check your email" exactly as for a new account (no account enumeration). The server sends that address a "you already have an account" email instead of a verification link (section 12). |
| Rate limited, network, server | Banner | Same copy as sign in. |

On success, the card content swaps in place to the "Check your email" state (section 10, "sign up" variant) and focus moves to its `h1` (`tabIndex={-1}`).

## 8. Screen: Forgot password

Back link "Back to sign in".
Title "Reset your password".
Subtitle "Enter your email and we'll send you a link to choose a new password."

| Order | Control | Details |
|---|---|---|
| 1 | Email | Sign-in email attributes, `autoFocus`, prefilled from `sessionStorage` `mintask-auth-email` if present. |
| 2 | "Send reset link" | Pending copy "Sending…". |

No footer, no Google.

Errors: email empty or malformed (same field copy), rate limited, network, server (same banners).
There is never an "account not found" error.

Success: the card swaps in place to:

- Icon `MailCheck size-5 text-muted-foreground mb-4` (`aria-hidden`).
- Title "Check your email" (focused, `tabIndex={-1}`).
- Body `mt-2 text-[13px] leading-5 text-muted-foreground`, two lines:
  - "If there's a mintask account for **{email}**, we sent it a link to reset the password." (email in `font-medium text-foreground`, `break-all`).
  - "The link works once and expires in 1 hour."
- Secondary `Button variant="outline"` `w-full h-11 sm:h-10 rounded-full mt-6`: "Send another link", with the 60-second cooldown from section 10.
- Text link `mt-3 block text-center text-[13px]` "Use a different email", which returns to the form with the email selected.
- Back link at the top stays.

## 9. Screen: Reset password

Valid token:

- Back link "Back to sign in".
- Title "Choose a new password".
- Subtitle "You'll use it the next time you sign in."
- No hidden username field: the token does not reveal the email, so password managers save the new password against the site only.
- Field: New password, `PasswordInput`, `name="new-password"` `autocomplete="new-password"` `autoFocus`, hint "At least 8 characters."
  One field plus the show toggle; no confirm field.
- Submit "Update password", pending "Updating…".
- Success: `router.replace("/sign-in?reset=1")`.
  The server should sign out all other sessions on reset (Better Auth `revokeSessionsOnPasswordReset`).

Errors: password length (same copy as sign up), rate limited, network, server (banners).
If the server rejects the token on submit, switch to the expired state below.

Expired or invalid link (`?error=INVALID_TOKEN`, missing token, or rejected on submit):

- Title "This link has expired".
- Body `mt-2 text-[13px] leading-5 text-muted-foreground`: "Reset links work once and expire after 1 hour. Ask for a new one and use the latest email."
- Primary pill "Send a new link" (`Button asChild` around a link to `/forgot-password`), `mt-6 w-full h-11 sm:h-10 rounded-full`.
- Text link below "Back to sign in".
- Focus lands on the `h1`.

## 10. Screen: Verify email

One component with three variants.
The pending email comes from `sessionStorage` `mintask-auth-email`, never from the URL.

"Sign up" variant (after sign up):

- Icon `MailCheck size-5 text-muted-foreground mb-4`.
- Title "Check your email".
- Body: "We sent a link to **{email}**. Open it to finish creating your account."
- Second body line: "Don't see it? Check spam, or send it again."
- Outline pill "Resend email", pending "Sending…".
  After a send it is `disabled`, with label "Resend in {n}s", counting down from 60, then back to "Resend email".
  A `role="status"` line under it, `mt-2 text-center text-[12.5px] text-muted-foreground`: "Sent. It can take a minute to arrive."
- Footer: "Wrong email? " + link "Start over" (to `/sign-up`, clearing the stored email).
- Second footer link `mt-2`: "Back to sign in".

"Sign in" variant (unverified account signed in with the right password):

- Same as above, but title "Verify your email" and body "We sent a new link to **{email}**. Open it to sign in."
- Footer only "Back to sign in".

"Expired link" variant (Better Auth redirects here with `?error=` after a failed verification link):

- Title "This link has expired".
- Body "Verification links work once and expire after 1 hour. Enter your email and we'll send a new one."
- Email field (sign-in attributes, prefilled if stored), outline pill "Send a new link", pending "Sending…".
- After sending, the same status line, with copy "If that email needs verifying, a new link is on its way."
- Footer "Back to sign in".

No email in storage (page reloaded on a new device): the "sign up" and "sign in" variants replace "**{email}**" with "your email" and show the email field above the resend button.

Verified landing:

- The verification link signs the person in (`autoSignInAfterVerification`) and goes straight to `/` (or the stored `redirect`).
  No interstitial screen; the day view is the confirmation.
- If the link is opened where auto sign-in cannot complete, go to `/sign-in?verified=1` (notice in section 6).

Resend errors: rate limited "Too many emails sent. Wait a minute, then try again.", network and server banners as in sign in.

## 11. User menu

Replaces `UserButton` in `src/components/workspace-sidebar.tsx` (desktop sidebar and the calendar sheet) and `src/components/mobile-app.tsx` (phone header).
The existing `ThemeToggle` stays exactly where it is in both places; the menu does not duplicate it.

`UserAvatar`:

- `size-8 rounded-full overflow-hidden`, `inline-flex items-center justify-center`.
- If the user has an `image` (Google), render it `size-8 object-cover` with `alt=""` and `referrerPolicy="no-referrer"`; on load error fall back to initials.
- Initials: first letter of the first and last words of the name, uppercased, max 2; no name means the first letter of the email.
  `bg-foreground/[0.08] text-[12px] font-semibold tracking-[0.01em] text-foreground`, `dark:bg-foreground/[0.12]`.
  Grayscale only, matching the app; no per-user color.

Trigger:

- `DropdownMenuTrigger asChild` around `Button variant="ghost" size="icon" className="rounded-full p-0"` containing `UserAvatar`.
- `aria-label="Account menu"`; Tooltip "Account" on desktop only.
- Hover: `hover:ring-2 hover:ring-foreground/10`; focus-visible uses the Button's ring; open state `aria-expanded:ring-2 aria-expanded:ring-foreground/15`.
- Phone: add a 44px hit area with `relative after:absolute after:-inset-1.5 after:content-['']`.
- Loading (session not yet known on the client): `size-8 rounded-full bg-foreground/[0.06] animate-pulse motion-reduce:animate-none`, not focusable.
  Prefer passing the user from the server so this state never shows.

Content: `DropdownMenuContent` `className="w-64"` `sideOffset={6}`.

- Desktop sidebar: `align="end"` (avatar sits at the right of the sidebar header, after the theme toggle).
- Phone header: `align="start"` (avatar is the first item in the header).

Items, top to bottom:

1. `DropdownMenuLabel` `className="px-2 py-1.5"` with two lines:
   - Name `text-[13px] font-medium text-foreground truncate`.
   - Email `text-[12px] font-normal text-muted-foreground truncate`.
   When there is no name, show only the email, in the name style.
2. `DropdownMenuSeparator`.
3. `DropdownMenuItem` with `LogOut`, "Sign out".

Sign out behavior:

- `onSelect` prevents the menu from closing, the item shows `Loader2 animate-spin` in place of `LogOut` and the label "Signing out…", and it is `disabled`.
- On success: `router.replace("/sign-in")` and `router.refresh()`.
- On failure: restore the item and add a line under it inside the menu, `px-2 pb-1.5 text-[12px] text-destructive`, `role="alert"`: "Couldn't sign out. Check your connection and try again."
- No confirm dialog.

Long content: a 60-character name or email truncates with an ellipsis; the full value is in the element's `title`.

## 12. Emails (copy for the server developer)

Plain, one button, no images beyond the wordmark text, light background only.
Sender name "mintask".

| Email | Subject | Body lines | Button |
|---|---|---|---|
| Verify | "Verify your email for mintask" | "Hi {first name}," / "Open the link below to finish creating your mintask account." / "It works once and expires in 1 hour." / "If you didn't sign up, you can ignore this email." | "Verify email" |
| Already registered (sign-up with a taken email) | "You already have a mintask account" | "Someone, hopefully you, tried to create a mintask account with this email." / "You already have one. Sign in, or reset your password if you've forgotten it." / "If this wasn't you, you can ignore this email." | "Sign in" |
| Reset | "Reset your mintask password" | "Open the link below to choose a new password." / "It works once and expires in 1 hour." / "If you didn't ask for this, you can ignore this email. Your password won't change." | "Choose a new password" |

Every email also prints the raw link under the button for clients that block buttons.

## 13. Motion

- No new motion.
- The in-place swap from form to "Check your email" is instant, with focus moved to the new `h1`.
- Banners appear without animation.
- `Loader2 animate-spin` is the only animation; it is functional and stays on under reduced motion.
- Dropdown open and close use the existing Radix zoom and fade.

## 14. Dark mode and contrast

- Every surface uses tokens; no hard-coded white or black text.
- The card (`--card`, 0.995 light, 0.22 dark) on `--background` (0.955 light, 0.16 dark) carries the separation, plus `surfaceClass` ring and shadow.
- Verify 4.5:1 in both themes for:
  - `text-muted-foreground` on `bg-card` (subtitles, hints, footer, divider "or").
  - `text-destructive` on `bg-card` (field errors at 12.5px). If light fails, use `text-red-700 dark:text-red-300` for field errors only.
  - `text-foreground` on `bg-destructive/10` over `bg-card` (error banner).
  - `text-foreground` on `bg-foreground/[0.08]` (avatar initials).
- Verify 3:1 for the input border (`--input`) against the card, and the focus ring against the card. If the input border is under 3:1 in light, the label above each field still identifies it, which is acceptable; the focus ring must pass.
- Google button keeps the colored G in both themes on the outline button; no white tile behind it.

## 15. Accessibility

- Each screen has exactly one `h1` (the card title); the wordmark is a link, not a heading.
- Forms are real `<form>` elements with `noValidate` (our messages replace the browser's), and Enter submits from any field.
- Errors: field errors linked with `aria-describedby`; the banner uses `role="alert"`; notices use `role="status"`.
  On a failed submit, focus goes to the first invalid field, or to the password field for wrong credentials, or stays on the submit button for banner-only errors (the alert is announced).
- In-place state swaps move focus to the new `h1` (`tabIndex={-1}`, `outline-none`).
- Visible focus on every control via the existing `focus-visible:ring-3 ring-ring/50`.
- Links in body copy are underlined or `font-medium text-foreground`, never color alone.
- Touch targets: inputs and pill buttons 44px tall below 640px; password toggle 36px with the input's own padding around it; avatar 44px hit area on phones; the "Forgot password?" link gets `py-1` and sits alone on its row.
- `autocomplete` values exactly as listed so iCloud Keychain, 1Password and Chrome offer to fill and save.
- The page works with zoom at 200% at 1280px (single column, nothing clipped).

## 16. Acceptance checks

Screenshots at 1280x840 (Mac app size) and 375x812, each in light and dark, unless noted.

Shell and layout:

1. Every auth route at 375px and 1280px has no horizontal scroll; at 375x667 with the keyboard open, every field and the submit button can be scrolled into view.
2. At 1280px the card is 400px wide and vertically centered; at 375px it is 343px wide and starts below the status bar (in the iPhone home-screen app it does not sit under the clock).
3. Wordmark "mintask" sits left-aligned above the card and goes to `/sign-in`.
4. Card uses `surfaceClass`: 14px radius, soft shadow light, inner highlight and `ring-white/10` dark.
5. Title 22px semibold, subtitle 13px muted, matching the day view header side by side.
6. Inputs and buttons are 44px tall at 375px and 40px tall at 1280px; buttons are full pills, inputs are 10px-radius rectangles.

Sign in:

7. Tab order is Email, Password, Show password, Forgot password?, Sign in, Continue with Google, Create an account.
8. Submitting empty shows "Enter your email." and "Enter your password." under the fields, both inputs red, focus on Email.
9. Wrong password shows the banner "That email and password don't match. Try again or reset your password.", clears the password and focuses it; an unknown email shows the identical banner.
10. While signing in the button reads "Signing in…" with a spinner, a second Enter does nothing, and focus does not jump to the page body.
11. Offline submit shows "Can't reach mintask. Check your connection and try again."
12. A screen reader announces the banner when it appears (`role="alert"`).
13. 1Password or Chrome offers saved credentials on the Email field and saves new ones after sign up.
14. `/sign-in?reset=1` shows "Password updated. Sign in with your new password." and the param is gone after load.

Mac app:

15. With the Mac app user agent, no divider and no Google button render, on first paint and after hydration (no flash); the card footer follows the submit button with the normal 24px gap.
16. On the web user agent, both are present on sign in and sign up.

Sign up:

17. "Create account" with an email that already has an account shows the same "Check your email" screen as a new email, and the network response gives no visible difference to the page.
18. Password of 7 characters shows "Use at least 8 characters."; the hint "At least 8 characters." shows before any error.
19. After success, focus is on the "Check your email" heading.

Forgot and reset:

20. The email typed on sign in is prefilled on forgot password, and the URL never contains it.
21. Success shows "If there's a mintask account for {email}, we sent it a link to reset the password." for both known and unknown emails.
22. "Send another link" counts down "Resend in 60s" to "Resend in 1s" and then re-enables.
23. A used or expired reset link shows "This link has expired" with "Send a new link".
24. After updating the password the person lands on sign in with the success notice, and other signed-in sessions are signed out.

Verify email:

25. Clicking a valid verification link signs the person in and lands on the day view.
26. An expired verification link shows "This link has expired" with an email field and "Send a new link".
27. Reloading `/verify-email` in a fresh tab shows "your email" and an email field instead of a blank address.

User menu:

28. Desktop sidebar header shows theme toggle then a 32px avatar; phone header shows the avatar first, then "mintask".
29. The avatar shows the Google photo when present, else grayscale initials ("KR" style, max 2 letters).
30. The menu opens below the avatar (end-aligned in the sidebar, start-aligned on phone), 256px wide, showing name, email, a separator and "Sign out".
31. A 60-character email truncates with an ellipsis inside the menu.
32. Keyboard: Enter or Space on the avatar opens the menu, arrows reach "Sign out", Escape closes and returns focus to the avatar.
33. "Sign out" shows "Signing out…", then lands on `/sign-in`; pressing Back does not show the day view's data.
34. No Clerk branding, "Secured by Clerk", or "Development mode" text remains anywhere.

## 17. Owner decisions needed

These are marked as defaults in the spec; change them before Phase 2 if wanted.

1. "Manage account" from Clerk's menu is dropped; there is no account page yet (change name, email or password, delete account). Default: menu has only identity and Sign out.
2. Reset password has one field plus a show toggle, no confirm field.
3. Email and password first, Google second, so the web and Mac layouts are the same form with or without a tail.
4. Sign up subtitle "Plan each day in its own workspace." is new copy; confirm or replace.
