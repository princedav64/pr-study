# NEET 1·4·7 Tracker — Capacitor Android Project

100% offline Android app project built with **Capacitor 6** (HTML, CSS, vanilla JS inside `www/`) and a ready-to-run **GitHub Actions** workflow that builds both an installable **`.apk`** and a **Play Store `.aab`** automatically in the cloud — no Android Studio required.

## Project Structure

```text
├── .github/workflows/build-android.yml   # Auto-builds APK & AAB on GitHub
├── www/                                  # Offline web app files
│   ├── index.html
│   ├── style.css
│   ├── syllabus.js
│   └── app.js
├── capacitor.config.json                 # App ID, App Name, dark theme config
├── package.json                          # Capacitor 6 dependencies
└── README.md
```

## Step 1: Upload to GitHub & Download APK (No Android Studio Needed)

1. Extract this `.zip` into a folder on your PC.
2. Create a new GitHub repository (for example, `neet-147-android`).
3. Upload **all files and folders** (`package.json`, `capacitor.config.json`, `www/`, `.gitignore`, `README.md`, and `.github/workflows/build-android.yml`) to the `main` branch.
   - *Tip:* If uploading via GitHub website, make sure hidden files/folders (`.github`) are enabled in File Explorer, OR create `.github/workflows/build-android.yml` directly in GitHub using **Add file → Create new file**.
4. Open the **Actions** tab in your GitHub repo.
5. Click **Build Android APK & Play Store AAB** (it starts automatically on push, or click **Run workflow**).
6. Wait ~3–4 minutes until the green checkmark appears, scroll down to **Artifacts**, and download **`NEET-147-Tracker-APK`**.
7. Extract the downloaded artifact, transfer `app-debug.apk` to your Android phone, tap to install, and use it **100% offline**!

## Step 2: Updating the App Later

- Edit any file inside `www/` (`syllabus.js`, `style.css`, `app.js`, or `index.html`) directly on GitHub and click **Commit changes**.
- GitHub Actions will automatically build a fresh APK in ~3 minutes.

## Step 3: Publishing to Google Play Store (Future)

1. The workflow already generates `app-release.aab` under **`NEET-147-Tracker-PlayStore-AAB`**.
2. Before uploading to **Google Play Console**, you need to sign the `.aab` with your own release keystore (generated once with `keytool -genkey -v -keystore release-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias neet147`).
3. Update `version` in `package.json` and `versionCode` / `versionName` in `android/app/build.gradle` for each Play Store release.
4. Change `appId` in `capacitor.config.json` (currently `com.neettracker.study147`) to your own unique reverse-domain package name before your first Play Store upload.
