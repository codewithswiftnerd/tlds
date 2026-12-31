## Owner's list: programs, prayer requests, About, group links, notes helpers, music in recordings

- **Tagline**: "Experiencing the life of God's presence and bringing healing to the nations." on the opening animation, the Home page, the sign-in page and the footer.
- **Meeting programs**: "Start now" opens a picker: Royal Feast, Healing the Nations, Prayer Meeting, or Other. The message title is optional and can be added later (pencil next to the title in the meeting, host only). Alerts, emails, reminders, the video title bar and recordings all show the program, e.g. "Live now: Royal Feast: The Power of Grace". Schedule form, message uploads and Edit recording have a Program choice. Recordings can be filtered by program. Admin can add, rename, reorder or remove programs (Admin, Site settings).
- **Notes helpers (projectionist)**: the host or a moderator can tap the notes icon next to anyone in People to let them edit Shared notes, without moderator powers. Admin can also pick standing notes helpers for every meeting (Admin, Site settings). When new notes go up, everyone in the meeting sees the latest line pop up at the top of the screen; tapping it opens the notes.
- **Background music in recordings**: the device that records now records the meeting music too, mixed under the voices (dips while someone speaks). Needs Chrome or Edge and songs played through the Drive playback key; otherwise the music still plays for everyone but is not recorded.
- **Prayer requests**: new Prayer page (menu: Prayer). Members send a request (optional phone number); only admins can read them (Prayer page, "Requests received", or Admin, Prayer requests), and mark them "Prayed for". New count on Admin, Overview.
- **About page**: shows Tree of Life Discipleship School, Kingdom Trust Foundation, our meetings and group links. Admins tap Edit to write the text; no code change needed.
- **WhatsApp and Telegram links**: set in Admin, Site settings. Shown at the bottom of Home, on About, on the sign-in page and in the desktop footer.
- Firestore rules updated (settings, prayerRequests, notes helpers, program on recordings): publish the new firestore.rules.

## Upload progress

- Uploads now go in 2 MB pieces (was 8 MB), so each piece finishes quickly on mobile data and the progress bar moves every 2 MB instead of sitting at 0%.
- Fixed: update 5's live progress listener made browsers send a CORS preflight that Google Apps Script refuses, so every upload failed with "connection dropped". Removed.

## Messages library, notes control, meeting emails

- Recordings now has two tabs: **Meetings** and **Messages**. Hosts and admins can upload teachings (one or many audio/video files, e.g. saved from Telegram) with speaker, date and description. They go to a separate "Messages" folder in Google Drive. Every member can download messages.
- Songs (meeting music) can only be opened and managed by admins and meeting moderators. Members still hear the music.
- Shared notes in meetings: only the host, moderators and admins can edit. Everyone else can read and download. (Firestore rule updated.)
- Email when a meeting starts: sent from the Apps Script's Gmail account to all members who have not turned it off (Notifications -> "Email me when a meeting starts"). Netlify variables EMAIL_RELAY_URL, EMAIL_RELAY_SECRET; script property EMAIL_SECRET.

## Minimize, Invite, and free phone notifications

- Meeting: **Minimize** button (top right) opens a small floating window (picture-in-picture) with the speaker or presenter, so members can use other apps and keep listening. Chrome on Android/desktop; elsewhere the sound keeps playing in the background.
- Meeting: **Invite** button (top right) shares the live meeting link to WhatsApp, Telegram, etc., or copies it.
- Phone push without Blaze: Netlify functions `notify` (sends the alert right after a meeting goes live, an announcement/recording/testimony is posted, or an admin message) and `meetingReminders` (every 5 minutes: "starting in 15 minutes" reminders, plus any alert the app could not send). Uses the Firebase service account (Netlify variables FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) and Firebase Cloud Messaging. Members' notification preferences are respected; dead phone tokens are cleaned up.
- Web Push key now lives in `src/config.push.js`.

## Playback from Google Drive

- Recordings and testimonies that Google Drive will not stream into the app now open in Google Drive's own player instead of showing an error, with an "Open in Google Drive" link.
- Optional playback key (`src/config.media.js`): with a Google Drive API key, recordings, testimonies and meeting music play in the app's own player with seeking, speed and background music.
- "You are offline" message when the phone has no connection.

## Easier Drive setup

- The script link now lives in `src/config.js` (pushed with the code), so Netlify environment variables are no longer needed. A Netlify `VITE_DRIVE_SCRIPT_URL`, if present, still takes priority.
- Clear error when the link is not a proper `/exec` script link.
- The Apps Script accepts the whole Drive folder link in `DRIVE_FOLDER_ID` and ignores stray spaces; `testSetup` now checks the API key and folder, and says which Google account it runs as.

## Flyers for meetings and pictures for announcements

- Schedule / edit meeting: a big "Tap to add the meeting flyer" box with a preview, Change and Remove. Weekly series share one flyer.
- Flyers show as a large picture on the Meetings page and the Home page, open full size when tapped, and appear on the join screen.
- Announcements: the plain image field is replaced by the same picture box; the picture can now be changed or removed when editing.
- Phone photos are shrunk to 1600 px before upload, so they upload fast on mobile data. Flyers are saved to Google Drive ("Meeting flyers" folder).

## Files saved to Google Drive (no Blaze plan needed)

- Recordings, background music uploads, testimony audio/video and announcement images/attachments now go to a Google Drive folder through a Google Apps Script (`google-apps-script/Code.gs`), instead of Firebase Storage.
- The script checks the Firebase login and the member's role before accepting a file; same upload and delete rules as before.
- Files upload in 8 MB pieces and carry on after a dropped connection. Clear messages when Drive is full, the script is not set up, or the account is not allowed.
- Items saved earlier in Firebase Storage keep working and can still be deleted.
- New setting: `VITE_DRIVE_SCRIPT_URL` (in `.env` and on Netlify). Setup steps: `DRIVE-SETUP.md`.

## Show password + music link fixes

- Eye button to show or hide the password on the login page, register page and change-password form (Profile).
- Music links: Google Drive and Dropbox share links are turned into direct links automatically; http links become https; extra text pasted with a link is ignored; the song title fills in from the link's file name.
- Music links: clear messages for YouTube/Spotify/Boomplay/Audiomack pages, slow links (timeout now 25 s) and permission errors, instead of always saying "not a direct audio file".
- Music links: the link check now works on iPhones (it asks the audio to load) and stops the test download afterwards.
- Cancel now clears the add-song form.

## Splash intro

- Animated intro when the app is opened: a green ball bounces out "MEET, LISTEN, GROW TOGETHER.", floods the screen green, "TLDS LIVE" writes in with the logo, then the green shrinks away to white. About 8 seconds, once per visit, tap anywhere to skip, and turned off for people who set their phone to reduce motion.

## New look (Bolt-inspired, TLDS greens)

- White top navigation bar with pill links on desktop; white top bar and pill-style bottom tabs on phones.
- Home page: big rounded hero with greeting and two main buttons, "Everything in one place" service cards, sections in rounded cards.
- Bold Plus Jakarta Sans headings, pill buttons, filled rounded inputs, rounded cards and modals everywhere.
- Login page: rounded photo panel and bigger, bolder form.
- Dark green footer with links on desktop.
- Meeting room look unchanged.

## Fixes: loading errors, vanishing announcements, stuck uploads, login photo

- **No more database indexes needed.** Meetings, testimonies and notifications are now sorted in the app
  instead of by Firestore, so these lists load even if the composite indexes were never created.
- **Error boxes say what went wrong.** "Could not load this section" now gives the reason, such as permission
  denied (rules not published), a missing index, or no connection, plus a **Try again** button.
- **Saving never spins forever.** Announcements and meetings show a clear error with the reason if the save is
  refused or the server doesn't answer within 45 seconds. Error messages stay on screen for 10 seconds.
- **Uploads no longer sit at 0%.** The Firebase SDK used to retry silently for up to 10 minutes, four times
  over. Now, if no data moves for 1 minute, the upload stops and says why (usually Storage not set up, or a
  wrong bucket name). The recording stays safe on the device.
- **Login page photo.** `public/images/login-hero.jpg` sits behind the green panel with a dark green overlay.
- **Removed old duplicate Netlify functions** (`_lib.js`, `getRoomToken.js`, `roomAdmin.js`, `_lib.cjs`).
  They were the CommonJS copies that broke the deploy. The live functions are `getRoomToken.cjs` and
  `roomAdmin.cjs` (using `netlify/lib/livekit.cjs`). The local `.netlify/` build folder is now git-ignored.
- See **FIREBASE-SETUP.md**: the Firestore and Storage rules must be published in the Firebase console.

# What changed in this update

## Before you deploy (required)
1. `firebase deploy --only firestore:rules,firestore:indexes,storage` (new rules for the feed, recording by
   moderators, host take-over, chat moderation and video posters).
2. `netlify deploy --build --prod` (the call functions changed: server-side mute and reactions).

## Recording
- Rebuilt recorder (`src/services/recorder.js`): audio-only or 720p video "speaker view" (screen share, active
  speaker camera or name card, with a title bar). Host or moderators can record.
- Saved to the device every 4 seconds (IndexedDB). A closed tab, crash or failed upload no longer loses the
  recording: a banner offers Upload / Save to device / Discard next time (`PendingRecordings.jsx`).
- WebM duration is written into the file so recordings are seekable (`webmDuration.js`).
- Upload no longer blocks leaving; it retries automatically and can fall back to "Save to device".
- Recording survives reconnects and host hand-over; REC badge only shows while the recorder is really present.
- Library: speed control, 15 s / 30 s skip, resume, lock-screen controls, share links, thumbnails, admin editing,
  "Show more" paging.

## Calls
- Automatic reconnect after a network drop; refresh rejoins without the "already in meeting" prompt.
- Host leaving hands over to a moderator; "Become host" when the host is gone; last host out ends the meeting.
- Server-side mute (single person and "mute everyone"), toasts when given or losing the floor.
- Reactions, device settings (mic/camera/speaker), flip camera, data saver, weak-network badge,
  screen share with tab audio, chat moderation and clickable links, downloadable notes, lower-hand,
  participant search, mobile-friendly control bar and menus.
- Fixed: a Leave pressed during a reconnect could be undone; modals stole focus on every re-render.

## Notifications
- Work on the free plan now: shared `feed` collection written by the app + `notifSeenAt` per member.
- Device alerts while the app is open; real push when Cloud Functions are deployed (functions rewritten to
  push-only, with dead-token cleanup and 15-minute reminders posted to the feed).

## Meetings, sign-in, app
- Weekly series, edit, cancel one or the rest of a series, copy link, Add to calendar (.ics), "In 10 min" labels,
  End button for host/admin, "who's already here" in the lobby, remembered mic/camera choice.
- Shared links survive sign-in/registration; missing profiles repair themselves instead of spinning forever;
  deactivated members see why they were signed out.
- Installable app (manifest + install prompt), Firestore on-device cache for faster loads on weak networks.
