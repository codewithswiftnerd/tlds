# Google Drive storage setup (about 10 minutes)

Recordings, background music, testimony audio/video, meeting flyers and announcement files are now saved in **Google Drive** instead of Firebase Storage, so the app no longer needs the paid Blaze plan. Everything else (login, database, notifications) stays on the free Firebase plan.

The app sends files to a small **Google Apps Script**, which checks that the person is signed in and allowed to upload, then saves the file into a Drive folder. For testing, use your own Google account. For the church, repeat these steps with the church's account and change the link in step 6.

## 1. Make the Drive folder

1. Open [drive.google.com](https://drive.google.com) with the Google account that will own the files.
2. Click **New → New folder** and name it `TLDS LIVE Files`.
3. Open the folder. Copy the long ID at the end of the address bar:
   `https://drive.google.com/drive/folders/`**`1AbCdEfGh...`** ← this part is the folder ID.

The script creates `Recordings`, `Music`, `Testimonies`, `Announcements` and `Meeting flyers` folders inside it by itself.

## 2. Create the script

1. Go to [script.google.com](https://script.google.com) (same Google account) and click **New project**.
2. Rename it `TLDS Drive storage` (click "Untitled project" at the top).
3. Delete everything in `Code.gs`, then paste in the full contents of `google-apps-script/Code.gs` from this project. Press **Ctrl+S** to save.

## 3. Add the settings

1. Click the **gear icon (Project Settings)** on the left.
2. Scroll to **Script properties → Add script property** and add these three:

| Property | Value |
|---|---|
| `FIREBASE_API_KEY` | the `VITE_FIREBASE_API_KEY` value from your `.env` |
| `FIREBASE_PROJECT_ID` | the `VITE_FIREBASE_PROJECT_ID` value from your `.env` |
| `DRIVE_FOLDER_ID` | the folder ID from step 1 (the whole folder link also works) |

3. Click **Save script properties**.

## 4. Give it permission and test it

1. Go back to the **Editor** (the `<>` icon).
2. In the function dropdown at the top, choose **testSetup**, then click **Run**.
3. Google asks for permission. Click **Review permissions**, choose your account, then **Advanced → Go to TLDS Drive storage (unsafe) → Allow**. (It says "unsafe" only because you wrote the script yourself and Google has not reviewed it.)
4. The log at the bottom should end with **All good. Now deploy as a Web app.** Check your Drive folder: the five sub-folders are now there.

## 5. Deploy it

1. Click **Deploy → New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**. ("Anyone" is needed so the app can reach it. The script itself refuses anybody who is not signed in to TLDS with the right role.)
4. Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

To check it, open that URL in your browser. You should see `{"ok":true,"service":"TLDS Drive storage","ready":true}`.

## 6. Connect the app

1. Open `src/config.js` in VS Code.
2. Paste the Web app URL between the quotes:
   `export const DRIVE_SCRIPT_URL = 'https://script.google.com/macros/s/.../exec';`
3. Save, then push to GitHub (`git add .`, `git commit -m "Drive link"`, `git push`). Netlify rebuilds by itself.

The link is not a secret, so it is fine in the code. If a `VITE_DRIVE_SCRIPT_URL` variable exists on Netlify, it is used instead, so either delete that variable or make sure it holds the same link.

## 7. Playback key (so files play in the app's own player)

Google Drive does not always let other websites stream its files. Without this key the app falls back to Google Drive's own player, which works but has no speed control and cannot play background music in meetings. With the key, everything plays in the app's player.

1. Open [console.cloud.google.com](https://console.cloud.google.com) and pick your Firebase project at the top (the same name as `VITE_FIREBASE_PROJECT_ID` in `.env`).
2. Go to **APIs & Services -> Library**, search **Google Drive API**, open it and click **Enable**.
3. Go to **APIs & Services -> Credentials -> Create credentials -> API key**. Copy the key.
4. Click the new key to edit it:
   - **Application restrictions:** Websites -> add `https://tldschool.netlify.app/*`
   - **API restrictions:** Restrict key -> tick **Google Drive API** only
   - **Save**
5. Paste the key between the quotes in `src/config.media.js`, save, and push.

The key can only read files that are already shared as "anyone with the link", and only from your site, so it is safe in the code.

## If you change the script later

Use **Deploy → Manage deployments → pencil icon → Version: New version → Deploy**. That keeps the same URL. If you choose "New deployment" instead you get a new URL, and you must update `VITE_DRIVE_SCRIPT_URL` again.

## Moving to the church's account

Repeat steps 1–6 while signed in to the church's Google account, then update `VITE_DRIVE_SCRIPT_URL`. New uploads go to the church's Drive. Files already uploaded stay in your Drive and keep working. Move them over only if you want them in one place, because their links point to your Drive.

## Good to know

- **Space:** a free Google account has 15 GB, shared with its Gmail and Photos. Audio recordings take about 30 MB per hour; video recordings take about 450 MB per hour. Google One (100 GB) is cheap if you need more.
- **Who can upload:** recordings come from hosts, admins and meeting moderators; music and meeting flyers from hosts and admins; testimonies from any active member; announcement files from admins. These are the same rules as before.
- **Who can delete:** the person who uploaded the file, or an admin.
- **Large files** go up in 8 MB pieces. If the connection drops, the upload carries on from where it stopped.
- **Old files:** anything already saved in Firebase Storage keeps its old link, and deleting it still works.
- **If uploads say "not set up yet":** the link in `src/config.js` is empty, or the new version was not pushed and deployed yet.
- **If uploads say "not allowed":** the person's role is not allowed to upload that kind of file, or the Script properties are wrong (step 3).
