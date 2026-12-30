# LegacyX-GO iOS Release & App Store Checklist

This checklist covers building, signing, verifying, and uploading `com.legacyx.go` to TestFlight and the Apple App Store from a macOS build host.

## 1. Prerequisites

- **macOS build host** with **Xcode 16+** and Command Line Tools installed.
- **Node.js 22+** and **npm 10+** (`npm ci` from the monorepo root).
- Active **Apple Developer Program** membership with:
  - 10-character **Team ID** (`APPLE_TEAM_ID`).
  - App ID registered for bundle identifier `com.legacyx.go` with **Associated Domains** enabled.
  - App Store Connect app record created for `com.legacyx.go`.
- **Never commit** Apple signing certificates (`.p12`), provisioning profiles (`.mobileprovision`), App Store Connect API keys (`.p8`), or build outputs (`builds/`).

## 2. Server Universal Links Verification (`apple-app-site-association`)

Before testing Universal Links on an iOS device, configure the production server environment (Railway):

- `APPLE_TEAM_ID=<YOUR_10_CHAR_TEAM_ID>`
- `IOS_BUNDLE_ID=com.legacyx.go` (default)

Verify the live endpoint returns HTTP `200`, `Content-Type: application/json; charset=utf-8`, **no redirects**, and includes your `<TEAM_ID>.com.legacyx.go` entry:

```bash
curl -i https://www.legacyxgo.com/.well-known/apple-app-site-association
```

Confirm:
- `applinks.details[0].appIDs` contains `<TEAM_ID>.com.legacyx.go`.
- `components` include `/room/*`, `/play`, `/play/*`, and `/replay/*`.
- `packages/client/ios/App/App/App.entitlements` declares `applinks:www.legacyxgo.com`.

## 3. Xcode Signing & Provisioning Profiles

1. Sync web assets and Capacitor iOS plugins:
   ```bash
   VITE_SIGNALING_URL=wss://www.legacyxgo.com npm run cap:sync:ios -w @legacyx/client
   ```
2. Open the Xcode project (Capacitor 8 uses Swift Package Manager via `CapApp-SPM` — no CocoaPods required):
   ```bash
   npm run ios:open -w @legacyx/client
   ```
3. In Xcode -> **App** target -> **Signing & Capabilities**:
   - Confirm **Bundle Identifier** is `com.legacyx.go`.
   - Confirm **Associated Domains** capability contains `applinks:www.legacyxgo.com`.
   - Select your **Apple Distribution** team:
     - **Automatic signing (recommended for local macOS release):** enable *Automatically manage signing* and select your Team.
     - **Manual signing:** install your Apple Distribution certificate in Keychain Access and select the App Store provisioning profile for `com.legacyx.go`, then pass `IOS_SIGNING_STYLE=manual` and `IOS_PROVISIONING_PROFILE_SPECIFIER="<Profile Name>"`.
4. Confirm version numbers in Xcode match the release (`MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` must strictly increase for every TestFlight upload).

## 4. AdMob, App Tracking Transparency (ATT), and Privacy

- `packages/client/ios/App/App/Info.plist` includes:
  - `GADApplicationIdentifier` bound to `$(ADMOB_IOS_APP_ID)` (defaults to Google's iOS test App ID `ca-app-pub-3940256099942544~1458002511` for safe local development).
  - `NSUserTrackingUsageDescription` explaining ad personalization and measurement.
  - `SKAdNetworkItems` with Google's `cstr6suwn9.skadnetwork`.
- For production App Store builds, pass your real AdMob iOS App ID via `ADMOB_IOS_APP_ID=ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY` when running `npm run ios:release`.
- In App Store Connect -> **App Privacy**, declare AdMob advertising/diagnostics data collection and Supabase account identifiers accurately.

## 5. Reproducible Build & TestFlight Upload

Run the release script from the monorepo root on macOS:

```bash
APPLE_TEAM_ID=ABCDE12345 \
ADMOB_IOS_APP_ID=ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY \
VITE_SIGNALING_URL=wss://www.legacyxgo.com \
npm run ios:release
```

To also upload the exported `.ipa` directly to App Store Connect / TestFlight using an App Store Connect API Key (`~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8`):

```bash
APPLE_TEAM_ID=ABCDE12345 \
ADMOB_IOS_APP_ID=ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY \
APPLE_API_KEY_ID=XXXXXXXXXX \
APPLE_API_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
npm run ios:release -- --upload
```

Useful flags:
- `--sync-only`: Builds `@legacyx/core` + `@legacyx/client` with `VITE_SIGNALING_URL` and runs `npx cap sync ios` (works on Linux, macOS, and Windows).
- `--dry-run`: Validates environment variables and prints exact `npm` / `xcodebuild` / `xcrun` commands without executing them.

All artifacts (`LegacyX-GO.xcarchive`, `ExportOptions.plist`, and `export/App.ipa`) are written to `builds/ios/`, which is gitignored.

## 6. Device Smoke Tests Before Submission

Verify on a physical iPhone/iPad (TestFlight build):
- [ ] App launches in **landscape-only** mode with dark `#050811` splash screen and no portrait rotation flicker.
- [ ] App connects to `wss://www.legacyxgo.com` even if `VITE_SIGNALING_URL` was omitted at build time (`capacitor://localhost` fallback).
- [ ] Tapping `https://www.legacyxgo.com/room/<id>` from Messages/Notes opens the room directly in LegacyX-GO via Universal Links.
- [ ] OAuth browser bridge returns via `com.legacyx.go://auth/callback` without Safari error sheets.
- [ ] In-app account deletion (`/delete-account`) is accessible for signed-in users (App Store Review Guideline 5.1.1(v)).

## 7. App Store Review Guideline 4.8 — Sign in with Apple Compliance

LegacyX-GO currently offers **Google OAuth** as a third-party sign-in option. Under **Apple App Store Review Guideline 4.8 (Login Services)**, any iOS app that uses a third-party or social login service (such as Google) to set up or authenticate a user's primary account **must also offer Sign in with Apple as an equivalent option** (unless the app is exempt, which consumer games are not).

Before submitting to App Store Review, complete **one** of the following:

1. **Recommended — Enable Sign in with Apple alongside Google OAuth:**
   - Enable the **Sign in with Apple** capability on `com.legacyx.go` in Apple Developer Portal and Xcode.
   - Create an Apple **Services ID** and **Sign in with Apple Key (.p8)** and configure the Apple provider in **Supabase Auth -> Providers -> Apple**.
   - Add a **Continue with Apple** button to the login screen (`Gatekeeper.svelte`) using Apple's Human Interface Guidelines styling, routing through the same native OAuth bridge (`com.legacyx.go://auth/callback`).
2. **Interim fallback for initial review:**
   - Gate the third-party Google OAuth button off on iOS builds so iOS users sign in with first-party email/password or guest mode until the Supabase Apple provider is live.
