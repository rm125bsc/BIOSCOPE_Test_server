# BIOSCOPE Cineplex — Firebase + GitHub Pages

## Folder Structure
```
bioscope-firebase/
├── index.html
├── css/
│   └── styles.css
├── js/
│   ├── firebase-config.js   # Paste your Firebase config here
│   ├── utils.js             # Time, buffer, poster helpers
│   ├── auth-service.js      # Firebase Authentication + role lookup
│   ├── db-service.js        # Firestore CRUD + override batch + audit log
│   └── app.js               # UI rendering & event wiring
├── firestore.rules          # Copy into Firebase Console -> Firestore -> Rules
└── README.md
```

## Setup Steps (Free Hosting on GitHub Pages + Firebase Spark Plan)
1. **Create a Firebase Project** at [console.firebase.google.com](https://console.firebase.google.com/) (Spark no-cost plan).
2. **Enable Authentication → Sign-in method → Email/Password**.
   - Create your admin and officer accounts directly in **Authentication → Users** (keeps registration invite-only).
3. **Enable Cloud Firestore** in production mode.
   - Paste the contents of `firestore.rules` into **Firestore Database → Rules** and click **Publish**.
4. **Create `users` Documents** in Firestore (Document ID = user's Auth UID):
   ```json
   {
     "name": "Cinema Admin",
     "role": "admin",
     "rankLabel": "Admin",
     "rankLevel": 99
   }
   ```
   For officers:
   ```json
   {
     "name": "Lt Col Rahman",
     "role": "user",
     "rankLabel": "Lieutenant Colonel",
     "rankLevel": 7
   }
   ```
5. **Add Your Config** in `js/firebase-config.js` (from Project Settings → Your apps → Web app).
6. **Deploy to GitHub Pages**:
   - Push the folder contents to a GitHub repository.
   - Go to **Settings → Pages → Deploy from a branch → main / (root)**.
   - Your site will be live at `https://<username>.github.io/<repo>/`.
7. **Seed Movies**: Log in as Admin, open **Admin Panel**, and click **Seed Sample Movies** (or add movies manually / with your own OMDb key).
