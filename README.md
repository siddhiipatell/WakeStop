# WakeStop — Proximity Alarm PWA

A free, installable proximity alarm app. No app store. No fees.
Works on Android & iOS when hosted on any HTTPS server.

---

## File Structure

```
wakestop/
├── index.html      ← App shell & UI
├── style.css       ← All styles
├── app.js          ← Core logic (GPS, alarms, storage)
├── sw.js           ← Service Worker (offline + notifications)
├── manifest.json   ← PWA manifest (makes it installable)
└── icons/
    ├── icon-192.png
    └── icon-512.png
```

---

## Features

- 📍 Real GPS tracking via browser Geolocation API
- 🔔 Sound alarm + vibration + push notification on proximity
- 💾 Destinations saved to localStorage (persist across sessions)
- 📴 Offline support via Service Worker cache
- 🔒 Screen Wake Lock (keeps Android screen on while monitoring)
- 📲 Installable as home screen app (no app store needed)
- 🌍 Free geocoding via OpenStreetMap Nominatim (no API key required)

---

## Deploy for Free (choose one)

### Option A — Netlify (Recommended, easiest)
1. Go to https://app.netlify.com
2. Drag & drop the `wakestop/` folder onto the Netlify dashboard
3. Done — you get a free HTTPS URL instantly

### Option B — Vercel
```bash
npm i -g vercel
cd wakestop
vercel
```

### Option C — GitHub Pages
1. Create a new GitHub repo
2. Upload all files to the repo
3. Go to Settings → Pages → set source to `main` branch / root
4. Access at `https://yourusername.github.io/wakestop`

### Option D — Local testing (with HTTPS via ngrok)
```bash
# Serve locally
npx serve .   # or: python3 -m http.server 8080

# Expose with HTTPS (needed for GPS + SW on mobile)
npx ngrok http 8080
```

> ⚠️ HTTPS is REQUIRED for GPS, Service Workers, and Wake Lock to work.
> All the free hosting options above provide HTTPS automatically.

---

## Installing on Devices

### Android (Chrome)
- Open the URL in Chrome
- Tap the banner "Install as App" or use menu → "Add to Home Screen"
- The app icon appears on your home screen

### iOS (Safari)
- Open the URL in Safari (not Chrome — Safari is required for iOS PWA install)
- Tap the Share button (box with arrow)
- Tap "Add to Home Screen"
- Tap "Add"

---

## How to Use

1. Open the app and tap **+ ADD DESTINATION**
2. Search for any place (uses OpenStreetMap, worldwide)
3. Set your alert radius (e.g. 5 km = alarm fires 5 km before destination)
4. Choose an alert sound
5. Tap **SAVE DESTINATION**
6. Tap **▶ START MONITORING**
7. Keep the screen on while travelling — alarm fires automatically!

---

## Limitations & Notes

| Platform | Background GPS | Notes |
|----------|---------------|-------|
| Android  | ✅ Good       | Enable Wake Lock when prompted |
| iOS      | ⚠️ Screen-on  | Keep Safari open, screen on |

iOS aggressively suspends browser background processes. The workaround
is to keep the screen on at low brightness. This is a system-level
limitation of iOS Safari — not fixable without a native app.

---

## Tech Stack

- Vanilla HTML / CSS / JavaScript (zero dependencies, zero build step)
- OpenStreetMap Nominatim API (free geocoding, no API key)
- Web APIs used:
  - `navigator.geolocation` — GPS tracking
  - `navigator.wakeLock` — Keep screen on (Android)
  - `navigator.vibrate` — Haptic feedback
  - `Notification` API — Push notifications
  - `AudioContext` — Alarm sounds
  - `localStorage` — Persist destinations
  - `Service Worker` — Offline support + install prompt
  - `Web App Manifest` — Home screen installation

---

## Customisation

- **Add more sounds**: Edit the `playSound()` function in `app.js`
- **Change colours**: Edit CSS variables in `:root` in `style.css`
- **Use Google Places**: Replace `geocodeSearch()` in `app.js` with
  Google Places Autocomplete (requires API key & billing)
- **Backend sync**: Add a simple backend to sync destinations across devices

---

## License

MIT — free to use, modify, and deploy.
