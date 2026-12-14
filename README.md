# CYCLE HUB

CYCLE HUB is a multi-page HTML/CSS/JavaScript bicycle store project. The same source files are packaged into an Android WebView APK.

## Android APK

The Android project is in the `app/` folder. It loads the bundled website from the APK, so a separate website host is not required for the app's pages.

### Automatic build

Every push to `main` starts the **Build CYCLE HUB APK** GitHub Actions workflow.

- The APK is uploaded as a workflow artifact.
- The workflow also creates or updates the **Latest CYCLE HUB APK** prerelease on the repository's Releases page.
- You can start a build manually from **Actions → Build CYCLE HUB APK → Run workflow**.

### Download

Open the repository's **Releases** page and download `app-debug.apk`, or open the latest successful Actions run and download the `CYCLE-HUB-APK` artifact.

### Important notes

- Product data, admin login, image storage, Google Fonts and WhatsApp features still use their online services and need an internet connection.
- The first APK is a debug-signed testing build. A fresh GitHub runner may create a different debug signing key on each build, so a later APK may not install as an in-place update over an older one. For seamless in-place updates, configure a private, stable Android release signing key in GitHub Actions secrets before distributing updates.
- Never commit a signing keystore or its passwords to this repository.
