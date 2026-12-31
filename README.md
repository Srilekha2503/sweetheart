# Friends Memory Wall

A lightweight, cozy, mobile-friendly memory wall where friends can post their name, a photo, a sweet note, or a voice message. No accounts, no dashboards, no build step.

## Files

- `index.html` — Page layout
- `styles.css` — Soft pastel styling, responsive masonry cards, custom audio player
- `app.js` — Photo compression, voice recorder, audio player, cloud sync + local preview fallback
- `config.js` — Your Supabase URL & anon key (plus wall title/subtitle)
- `setup.sql` — One-time SQL setup for Supabase

## Try It Right Away (Local Preview)

Just double-click `index.html` (or serve the folder locally). Without Supabase keys filled in, it runs in **Local preview** mode and saves your photos & voice notes in your browser using IndexedDB so they stay after refreshing.

## Make It Online & Shared (Free, ~2 Minutes)

1. Go to [supabase.com](https://supabase.com), create a free account, and start a new project.
2. Open **SQL Editor** → paste the contents of `setup.sql` → click **Run**.
3. Open **Project Settings → API** and copy:
   - **Project URL**
   - **anon / public key**
4. Paste them into `config.js`:

```js
window.MEMORY_WALL_CONFIG = {
  SUPABASE_URL: "https://YOUR_PROJECT.supabase.co",
  SUPABASE_ANON_KEY: "YOUR_ANON_KEY",
  STORAGE_BUCKET: "memories",
  TABLE_NAME: "memories",
  MAX_AUDIO_SECONDS: 120,
  WALL_TITLE: "Friends Memory Wall",
  WALL_SUBTITLE: "little photos, sweet notes & voices from our favorite people",
};
```

> **Note on HTTPS for voice recording:** Browsers only allow microphone recording on `https://` URLs (or `http://localhost`). Once deployed, voice recording works smoothly on phones and laptops.

## Deploy & Share (1 Minute)

Pick any free static host — no build command needed:

- **Netlify Drop:** Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag the `sweetheart` folder onto the page.
- **Cloudflare Pages / Vercel / GitHub Pages:** Upload this folder as a static site (root directory `.`, no build command).

Share the generated `https://` link with your friends — everyone with the link can view and add memories!
