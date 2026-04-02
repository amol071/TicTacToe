# Tic Tac Toe — Real-time Multiplayer

A production-quality multiplayer Tic Tac Toe game with Firebase Realtime Database and an unbeatable AI bot.

## Features

- **Play vs Friend** — real-time multiplayer via shareable link (Firebase)
- **Play vs Bot** — three AI difficulty levels (Easy / Medium / Hard minimax)
- **Session management** — late joiners see "Session In Progress", no score persistence after session ends
- **Zero build step** — pure static HTML/CSS/JS, deploys directly to GitHub Pages

---

## Setup Instructions

### 1. Create a Firebase Project

1. Go to [console.firebase.google.com](https://console.firebase.google.com/) and click **Add project**.
2. Give it a name (e.g. `tictactoe-multiplayer`) and follow the prompts.
3. Once created, click **Build → Realtime Database → Create database**.
4. Choose a region close to your users and select **Start in test mode** (you'll add real rules next).

### 2. Deploy Security Rules

1. In the Firebase Console, go to **Realtime Database → Rules**.
2. Replace the contents with the contents of `database.rules.json` from this repo.
3. Click **Publish**.

The rules allow read/write only on `sessions/{id}` paths and validate that required fields are present. No other paths are accessible.

### 3. Configure Firebase in the App

1. In the Firebase Console, go to **Project Settings → General → Your apps**.
2. Click the `</>` (Web) icon to register a web app (or use an existing one).
3. Copy the `firebaseConfig` object shown.
4. Open `js/config.js` and replace every `YOUR_…` placeholder with the real values.

```javascript
export const firebaseConfig = {
  apiKey:            "AIzaSy...",
  authDomain:        "my-project.firebaseapp.com",
  databaseURL:       "https://my-project-default-rtdb.firebaseio.com",
  projectId:         "my-project",
  storageBucket:     "my-project.appspot.com",
  messagingSenderId: "123456789",
  appId:             "1:123456789:web:abc123"
};
```

> **Note:** The Firebase web config is a *public identifier*, not a secret. It is safe and intentional to include it in client-side code. Security is enforced by the Security Rules you deployed above, not by keeping this config private.

### 4. (Recommended) Restrict the API Key

For an extra layer of defence, restrict your Firebase/Google API key so it can only be used from your GitHub Pages domain:

1. Go to [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Find the **Browser key** (auto-created by Firebase).
3. Click it → **Application restrictions → HTTP referrers**.
4. Add your GitHub Pages URL:
   ```
   https://USERNAME.github.io/*
   ```
   Also add `http://localhost/*` for local development.
5. Click **Save**.

### 5. Push to GitHub & Enable GitHub Pages

```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/USERNAME/REPO.git
git push -u origin main
```

Then in your GitHub repo:

1. Go to **Settings → Pages**.
2. Under **Source**, choose **Deploy from a branch**.
3. Select **main** branch, **/ (root)** folder.
4. Click **Save**.

Your game will be live at:
```
https://USERNAME.github.io/REPO/
```

---

## How to Play

### Play vs Friend (PvP)
1. Click **Play vs Friend** on the home screen.
2. The game creates a session and shows a shareable link.
3. Copy and send the link to your friend.
4. Once they open the link, the game starts automatically.
5. You are Player **X** (first mover); your friend is Player **O**.
6. Click **New Round** after each game to play again (only Player X can start a new round).
7. Click **Quit** to end the session and return to the menu.

### Play vs Bot (PvE)
1. Click **Play vs Bot** and choose a difficulty.
2. You play as **X** and always go first.
3. **Easy** — bot plays randomly.
4. **Medium** — bot plays optimally half the time; randomly the other half.
5. **Hard** — bot uses minimax with alpha-beta pruning and is truly unbeatable (best you can achieve is a draw).

---

## File Structure

```
/
├── index.html            Main HTML, all screens, importmap
├── style.css             Dark-theme CSS, animations, responsive layout
├── js/
│   ├── config.js         Firebase config (fill this in)
│   ├── game-engine.js    Pure game logic + minimax bot (no side-effects)
│   └── app.js            App state, Firebase sync, UI management
├── database.rules.json   Firebase Security Rules
└── README.md             This file
```

---

## Security Notes

| Concern | Mitigation |
|---|---|
| Firebase config in source code | This is intentional and safe — it's an identifier, not a credential |
| Unauthorised writes to Firebase | Security Rules only allow writes to `sessions/{id}` with required fields |
| Session squatting | Sessions have a `status` field; late joiners see "Session In Progress" |
| Score persistence | Sessions are deleted from Firebase when the game ends (via `remove()` and `onDisconnect`) |
| API key abuse | Restrict the key to your GitHub Pages domain in Google Cloud Console |

---

## Local Development

Because the app uses ES modules with an import map, you need a local HTTP server (not `file://`):

```bash
# Python 3
python3 -m http.server 8080

# Node.js (npx)
npx serve .

# VS Code: use the Live Server extension
```

Then open `http://localhost:8080`.
