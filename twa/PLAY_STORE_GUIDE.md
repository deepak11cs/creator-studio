# Google Play Store Publishing Guide (GitHub Pages + TWA)

Creator Studio is hosted as a static PWA at `https://deepak11cs.github.io/creator-studio/`.

## 1. Google OAuth App Configuration
Google Cloud OAuth 2.0 Web Client (`463401205634-2o8qbkbept8njdhqs4h7ijdttco5bio4.apps.googleusercontent.com`) is preconfigured in `public/oauth.js`:
- Authorized JavaScript origin: `https://deepak11cs.github.io`
- Authorized redirect URI: `https://deepak11cs.github.io/creator-studio/oauth-callback.html`

## 2. Build Android App Bundle (`.aab`) with Bubblewrap
On a machine with JDK 17+ and Android SDK:

```bash
cd twa
npx @bubblewrap/cli update --manifest=https://deepak11cs.github.io/creator-studio/manifest.webmanifest
npx @bubblewrap/cli build
```

Upload `app-release-bundle.aab` to Google Play Console.

## 3. Link Play App Signing SHA-256 Fingerprint at Domain Root
Android verifies Trusted Web Activity Digital Asset Links at `https://deepak11cs.github.io/.well-known/assetlinks.json` (domain root).
1. Copy the Play App Signing SHA-256 fingerprint from Google Play Console (**Release > Setup > App signing**).
2. In Creator Studio (**Settings**), paste the fingerprint and click **Download assetlinks.json**.
3. Place that file at `.well-known/assetlinks.json` (with `.nojekyll`) inside your `deepak11cs.github.io` root repo so `https://deepak11cs.github.io/.well-known/assetlinks.json` returns HTTP 200.
