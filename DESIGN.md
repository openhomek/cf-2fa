# Vault design system

## Intent
A private, fast TOTP utility for one owner. The primary task is finding an account and copying its live OTP or original seed. The original seed is fully visible by default, including offline. No marketing hero, analytics, remote icon or font requests, decorative charts, or unrelated dashboard features.

Art direction: quiet utility, warm mineral paper, forest-green accent, restrained elevation, clear numeric typography, a distinct identity for this product rather than a generic SaaS template. Dark mode uses separate surface and contrast tokens. All icons are local line SVGs. The UI is Simplified Chinese.

## Foundations
- 12 / 8 / 4 columns at desktop / tablet (<=1024px) / mobile (<=720px). Cards span 4 columns; 3 / 2 / 1 cards per row. At narrow widths controls reflow rather than shrink their target size.
- CSS tokens are grouped as foundations, semantic theme aliases and component/layout aliases. Space scale follows 4px base / 8px rhythm. Font sizes 12–32px; OTP uses responsive monospace and tabular numerals. Seed wraps in full. User-generated service labels wrap/clamp with full accessible text.
- Radius scale 4 / 8 / 12 / 16 / 24 / 32 / full. Card padding and nested geometry follow the content. Surface separation uses borders and elevation 0–5, not mandatory shadows. Use elevation 1 for cards and 5 for dialogs, 3 for transient overlays. Dark surfaces rely on tonal contrast and borders.
- Native controls, visible keyboard focus, minimum 44px main targets, mobile input font >=16px, no disabled zoom. WCAG 2.2 AA is the target, not a claimed certification. Status always includes text.

## Components and states
Header: brand, actual connection state, theme. Workspace: title/count, search, group, hide-seed, sync, settings. Cards: service identity, OTP + copy, countdown, full seed + copy, secondary edit / QR / URI / delete icons. Filtered empty vs no accounts; offline read-only notice; same-grid skeleton. Login: one password, inline errors, visible processing, independent theme initialization to avoid a light/dark flash. Editor: manual input plus URI/QR import and progressively disclosed advanced settings; explicit save, cancel and inline errors. Settings: grouped backup, import and device management in a drawer. Delete and merge: native dialog with project styling and safe initial cancel focus.

## Motion
Press 110 ms; 180 ms release with overshoot (94% -> 104.5% -> 99% -> 100%). Hover 160 ms; copy glyph swap 140–180 ms, contextual success tip for 2 seconds. Panel entry 240 ms, exit 220 ms. Only first viewport entry for new account cards, no repeating scroll animations on search/sync. CSS transform/opacity and Web Animations API; no transition:all or persistent will-change. Reduced motion disables decorative movement. Skeleton uses a transform shimmer, no fixed artificial loading duration. Never cache authenticated API data in the service worker.

## Review
Check 320/390/768/1024/1440 px widths, long strings, 6/8 digits, keyboard focus, dark theme, reduced motion, error, empty, online/offline, copy success/failure and dialogs. Confirm no data loss, layout overflow or card replacement on unchanged revision. Verify after building with mock credentials first. Do not claim full visual, performance or security validation without actual evidence.

References reviewed for this implementation: [Vercel Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines), [Designing Beautiful Shadows in CSS](https://www.joshwcomeau.com/css/designing-shadows/), existing wuzf/2fa functional reference. No third-party scripts copied or installed.

## Consistent selection and dismissal
All three selects (group, algorithm, digits) use one rounded select-only combobox/listbox with native form value retained, keyboard selection, selected checkmarks, viewport-aware top-layer positioning, 160/150ms open/close, and an inline fallback for browsers without Popover API. Dropdown radius 16px, option radius 8px, 44px targets. The settings drawer is inset 12px on every screen with four rounded corners. Checkbox, number-field spinner, summary arrow and file-picker button are normalized; OS-owned file dialogs are outside CSS control. A primary pointer must begin and end on the backdrop to dismiss any modal; cancel follows the same path as Escape. Editor dismissals discard unsaved changes, never interrupt an in-flight save; confirmation and password dialogs cancel without accepting. Respect reduced-motion and preserve native modal focus restoration.
