# BuildersFrame — Firebase Integration & Deployment Guide

BuildersFrame includes a complete, dual-mode Firebase integration layered over the existing Vanilla HTML/CSS/JS + Python Tornado + SQLite stack. When Firebase credentials are not configured, BuildersFrame runs offline on SQLite with zero errors. Once you add your Firebase project settings to `.env`, all 7 Firebase services activate automatically.

## Included Firebase Services

| Service | Purpose in BuildersFrame | Files |
| --- | --- | --- |
| **Firebase Authentication** | Google Sign-In, GitHub Sign-In, Email/Password, Password Reset, and Guest (Anonymous) login bridged into BuildersFrame `HttpOnly` sessions via `POST /api/auth/firebase` | `static/firebase-client.js`, `static/login.html`, `backend/firebase_service.py` |
| **Cloud Firestore** | Real-time sync for `users/{uid}`, `public_builders/{uid}`, `users/{uid}/stack/{problemId}`, `community/{problemId}/messages`, `collaboration_posts`, `problems`, `hackathons`, and `submissions` | `firestore.rules`, `firestore.indexes.json`, `backend/firebase_service.py` |
| **Firebase Storage** | Validated student avatar uploads (<= 5 MB images) and hackathon pitch deck / prototype screenshot uploads (<= 10 MB PDF/images) | `storage.rules`, `static/firebase-client.js` |
| **Firebase AI Logic (Gemini)** | Live streaming 36-hour hackathon architecture plans inside the Research Agent drawer (`gemini-2.5-flash` via `GoogleAIBackend`) | `static/firebase-client.js`, `static/app.js` |
| **Firebase Remote Config** | Live feature flags (`ai_logic_model`, `enable_3d_lab`, `enable_flashlight_mode`, `featured_announcement`, `max_compare_challenges`) | `remote_config.json`, `static/firebase-client.js` |
| **Firebase Analytics** | Student discovery, 3D Lab, Skill Matchmaker, Stack drag-and-drop, and AI brief event tracking | `static/firebase-client.js`, `static/app.js` |
| **Firebase Hosting & App Check** | Static asset hosting config + reCAPTCHA Enterprise attestation for production AI Logic | `firebase.json`, `static/firebase-client.js` |

---

## Quick Setup (5 Minutes)

### 1. Create a Firebase Project & Web App
1. Open [Firebase Console](https://console.firebase.google.com/) and create (or select) a project.
2. Add a **Web App** (`</>`) and copy the Firebase SDK config values.
3. Enable the services you want in Firebase Console:
   - **Authentication → Sign-in method**: Enable **Google**, **GitHub** (optional), **Email/Password**, and **Anonymous**.
   - **Authentication → Settings → Authorized domains**: Confirm `localhost` is listed (without `http://` or port).
   - **Firestore Database**: Create a Cloud Firestore database.
   - **Storage**: Enable Cloud Storage.
   - **AI Logic**: Enable the **Gemini Developer API** provider (and register **App Check** for production).

### 2. Add Keys to `.env`
Copy the Firebase block from `.env.example` into your local `.env`:

```env
FIREBASE_API_KEY=AIza...
FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
FIREBASE_PROJECT_ID=your-project-id
FIREBASE_STORAGE_BUCKET=your-project-id.firebasestorage.app
FIREBASE_MESSAGING_SENDER_ID=1234567890
FIREBASE_APP_ID=1:1234567890:web:abcdef123456
FIREBASE_MEASUREMENT_ID=G-XXXXXXXXXX
FIREBASE_AI_LOGIC_MODEL=gemini-2.5-flash
```

Restart the Tornado server:

```bash
.venv/bin/python3 backend/server.py
```

Check live status at `http://localhost:8000/api/firebase/status`.

### 3. Optional: Enable Backend Firebase Admin SDK (Firestore Mirroring & Catalog Sync)
1. Install the official Python Admin SDK inside `.venv`:
   ```bash
   .venv/bin/pip install firebase-admin
   ```
2. In Firebase Console → **Project Settings → Service accounts → Generate new private key**, save the JSON outside Git (e.g., `~/.secrets/buildersframe-firebase-admin.json`).
3. Set `GOOGLE_APPLICATION_CREDENTIALS=/path/to/buildersframe-firebase-admin.json` in `.env` and restart.
4. (Optional) Sync all seeded challenges & hackathons to Cloud Firestore via `POST /api/firebase/sync-catalog` (signed in as an authorized reviewer).

### 4. Deploy Security Rules, Indexes, Remote Config & Hosting (Firebase CLI)
Once Node.js (`>= 18`) is installed, update `.firebaserc` with your project ID and deploy:

```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes,storage,remoteconfig
```
