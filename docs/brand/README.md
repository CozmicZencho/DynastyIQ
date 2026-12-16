# DynastyIQ Brand

| File | Use |
| --- | --- |
| `dynastyiq-logo.webp` | Full logo (crown and name), for the README and documents |
| `logo-mark.svg` | The crown alone, transparent background |
| `app-icon.svg` | App icon: the crown on a rounded near-black square. Source for every icon in `src-tauri/icons/` and the favicon |

**Colors:** gold `#FCC631` on near-black `#090A0B`. In the app these are the `--brand`, `--primary`, and `--sidebar` theme colors (`src/index.css`). When the coach has a job at a school, `--primary` and `--sidebar` take that school's colors instead (Settings > Team colors); `--brand`, and so the logo, stays gold.

**Typeface:** Montserrat Bold for the "DynastyIQ" name (bundled with the app through `@fontsource/montserrat`).

In the app, use the `LogoMark` and `Wordmark` components in `src/components/Logo.tsx`.

## Regenerating the App Icons

Render `app-icon.svg` to a 1024 × 1024 PNG, then:

```bash
npx tauri icon path/to/app-icon-1024.png
```

Delete the generated `android/` and `ios/` folders; DynastyIQ is desktop only.
