# Phone notifications setup (free, no Blaze)

Members get a phone alert when a meeting goes live, 15 minutes before a scheduled meeting, and for new
announcements, recordings, testimonies and admin messages, even when TLDS LIVE is closed.

## 1. Web Push key (public)
Firebase console -> your project -> gear -> **Project settings -> Cloud Messaging**.
- Check **Firebase Cloud Messaging API (V1)** says **Enabled**.
- Under **Web configuration -> Web Push certificates**, click **Generate key pair**, then copy the key.
- Paste it between the quotes in `src/config.push.js`. Do not also add it on Netlify.

## 2. Service account (secret, Netlify only)
Firebase console -> gear -> **Project settings -> Service accounts -> Generate new private key**. A .json file downloads.
Open it in Notepad. In Netlify -> Site configuration -> Environment variables, add:
- `FIREBASE_CLIENT_EMAIL` = the value of `"client_email"` (without the quotes)
- `FIREBASE_PRIVATE_KEY` = the value of `"private_key"`: everything from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----\n`, without the outer quotes. Tick **Contains secret values**.
Never put this file in the project folder or on GitHub. Keep it somewhere private or delete it.

## 3. Publish
Push to GitHub and wait for **Published**. In Netlify -> **Logs -> Functions** you should see `notify` and `meetingReminders` (scheduled).

## 4. Each member turns alerts on once
In the app: **More -> Notifications -> Turn on**, then **Allow**. iPhone: first add TLDS LIVE to the Home Screen
(Share -> Add to Home Screen, iOS 16.4 or newer) and open it from there.
