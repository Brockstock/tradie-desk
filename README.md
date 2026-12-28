# Tradie Desk app (first version)

The phone app that sits between the Excel packs and Repair Manager:

**Excel packs → Tradie Desk app → Repair Manager**

## What it does

- **Sign in once** with Google (Gmail) or Microsoft (Outlook). That's the whole setup. After that, everything
  saves by itself into a "Tradie Desk" folder in the customer's own Google Drive or OneDrive. We hold none of their data.
- **Home screen** is laid out like a phone app:
  - A navy top with "G'day <name>" and today's date, and the **current job card** sitting over it: job name, address,
    latest diary photo, three figures (diary days, open defects, late) and two buttons: **Change job** and **Finish job**.
  - **Quick access**: five round-cornered buttons for Diary, Defects, Trips, Receipts and Calcs.
  - **Recent on this job**: the last few diary days and defects, each marked Diary or Defect.
  - A **bottom bar** on every screen: Home, Jobs, a raised gold **+**, Calcs, More. The **+** adds whatever the screen
    is about (a defect on Defects, a job on Jobs), otherwise it asks what to add.
- **The four areas**:
  - **Diary**: one entry a day per job. Date, weather and who was on site are filled in for you. Photos from the camera.
  - **Defects**: room, what's wrong, who fixes it, fix-by date, photos. Tap the status pill on a card to move it along:
    Open → Fixed → Signed off. Late items turn gold.
  - **Trips**: ute logbook. Odometer start is filled in from the last trip. Shows the business-use %.
  - **Receipts**: snap the receipt, type the amount and supplier. GST is worked out (amount ÷ 11).
- **Jobs**: one card per job. Tap a card to switch to it, the pencil to edit it. The current job has a gold outline and
  its own Finish job button; finished jobs fold away at the bottom with a Reopen button.
- **Forms** keep the **Save** button fixed at the bottom of the screen. Empty lists show a picture, a line and one button.
- Dates on screen read like "Thu 24 Dec" (the year shows only when it isn't this year). Excel files keep the pack's date format.
- **Calcs** (grouped Concrete / Carpentry / Walls and finishes): concrete slab/footing/piers/steps, stairs with set-out table, decking, roof
  pitch, baluster marks, paint and bricks/blocks. Answers update as you type. Works without a job. "Save to job" keeps
  the sizes and answer with the open job (tap to reopen, Delete to remove); saved calcs go on a "Calcs" sheet at the end
  of that job's Excel copy in Drive. Import skips that sheet.
- **Works with no signal.** It's an installable web app ("Add to Home Screen"). Everything saves on the phone first,
  then goes up to Drive/OneDrive when signal comes back.
- **Job folders in Google Drive** (automatic): "Tradie Desk/Jobs/<Job name> - <address>" holds an up-to-date
  "Site Diary & Defects - <job>.xlsx" and a Photos folder with readable names ("2026-12-28 Diary 1.jpg",
  "Defect 3 - Kitchen.jpg"). Updated at most every 2 minutes after saving, and straight away when a job is finished
  (folder gets "(Finished DD-MM-YYYY)") or reopened, or the app goes to the background. "Ute Logbook.xlsx" and
  "Money Out.xlsx" sit in the Tradie Desk folder. Files are found by hidden tags, so they're updated in place, never
  duplicated, and nothing is ever deleted. The data file stays the real copy; the folders are for reading.
  (Google only for now; OneDrive later.)
- **Excel in and out** (in the ☰ menu): export Site Diary & Defects, Ute Logbook and Money Out with the **same
  sheet names and columns as the Excel packs**. Import a pack file and carry on from it. Rows already in the app
  are skipped, so importing twice is safe.
- Calm colours (cream, navy, gold, teal). No red anywhere. Big buttons for gloves.

## Where it lives

- **Live app:** https://brockstock.github.io/tradie-desk/ (free GitHub Pages, from the `main` branch, root folder)
- **Privacy page:** https://brockstock.github.io/tradie-desk/privacy.html (linked on Google's sign-in screen settings)
- **Code:** https://github.com/Brockstock/tradie-desk (public, because free GitHub Pages needs a public repo)

**To put out a new version:** bump `VERSION` in `sw.js` (td-v4 → td-v5 …), commit, then `git push`. GitHub
rebuilds the site in about a minute. Phones pick it up the next time the app is opened twice.

## Try it on your Mac

1. Open Terminal and go to the app folder:

       cd ~/tradie-desk-app

2. Start it:

       python3 -m http.server 8812

3. Open **http://localhost:8812** in Chrome or Safari and tap **Try it now: Demo mode**.

Demo mode saves on that browser only. It's what you see until the sign-in IDs below are filled in.
Press Ctrl+C in Terminal to stop it.

Run the checks (the maths, the late rule, GST and the Excel column order):

    npm test

## What Brock needs to set up before Google / Microsoft sign-in works

Both are free. Each gives you an ID (not a password, safe to keep in the code) that goes into `config.js`.
You also need the web address the app will live on (for example `https://app.tradiedesk.com.au`). Sign-in only
works on `https://` or `http://localhost`.

**Google (Gmail / Google Drive)**
1. Go to console.cloud.google.com and make a project called "Tradie Desk".
2. Turn on the **Google Drive API**.
3. Set up the **OAuth consent screen** (app name Tradie Desk, your support email, logo). Add the scopes
   `drive.file`, `openid`, `email`, `profile`. `drive.file` means the app can only see files it made, so
   Google's check is the light one.
4. Make an **OAuth client ID**, type **Web application**. Under "Authorised JavaScript origins" add your app
   address (and `http://localhost:8812` for testing).
5. Copy the Client ID into `googleClientId` in `config.js`.
6. When ready for the public, press **Publish app** on the consent screen (while in "Testing" only the test
   users you list can sign in).

**Microsoft (Outlook / OneDrive)**
1. Go to portal.azure.com → **App registrations** → **New registration**. Name it **Tradie Desk** (the OneDrive
   folder gets this name: "Apps/Tradie Desk").
2. Supported account types: **Accounts in any organisational directory and personal Microsoft accounts**.
3. Redirect URI: platform **Single-page application (SPA)**, address `https://YOUR-APP-ADDRESS/auth-redirect.html`
   (and `http://localhost:8812/auth-redirect.html` for testing).
4. Under **API permissions** add Microsoft Graph delegated permissions `User.Read` and `Files.ReadWrite.AppFolder`.
5. Copy the **Application (client) ID** into `microsoftClientId` in `config.js`.

Once an ID is filled in, its sign-in button appears and Demo mode is hidden.

## How it's built (for whoever works on it next)

- Plain HTML/CSS/JS, no build step. `index.html`, `styles.css`, `app.js` (screens), `logic.js` (pure rules and the
  Excel column layouts, tested in `tests/`), `excel.js` (Excel in/out), `icons.js` (inline line icons, no icon font).
- Look and feel lives in the variables at the top of `styles.css`: one spacing scale (4/8/12/16/24/32), one corner
  scale, one shadow scale, the colours. No red anywhere (late and warnings are gold). Tap targets are 48px or more.
- `storage/` is the only place that knows where data lives. One interface (`storage/index.js`):
  `local.js` (IndexedDB on the phone), `cloud.js` (phone-first copy + sync), `google.js` (Drive, `drive.file`),
  `microsoft.js` (OneDrive app folder via MSAL). Data is one JSON file plus a Photos folder.
- `vendor/` holds local copies of SheetJS 0.20.3 (Excel) and MSAL 5.32 (Microsoft sign-in). Google's sign-in
  script has to load from Google, and only when someone taps Sign in with Google.
- `sw.js` keeps the app working offline. **Bump `VERSION` in `sw.js` whenever you change any file**, or phones
  keep the old copy.
- Column layouts come from `~/tradie-kit/build_new3.py`. If a pack's columns change, change `COLUMNS` in
  `logic.js` and the tests to match.

## Not done yet (v2)

- **Licence key**: buying on Etsy/Shopify gives a key, entered once and tied to the Google/Microsoft account.
  Needs a tiny check server.
- **Google stays signed in longer**: Google's browser sign-in lasts about an hour, then the app shows
  "Tap to reconnect Google Drive" (work keeps saving on the phone meanwhile). The same tiny server fixes this.
- **Two phones at once**: whole-file last-save-wins. Fine for one person; a crew needs per-record merging.
- **Move up to Repair Manager** button (import jobs, diary, defects).
- Today's job program, quotes → variations → invoices, who owes me, BAS quarters, rate calculator.
- Photos removed from an entry stay in storage (harmless clutter).
- Asking once whether the business is GST registered (the Money Out export sets "Yes"; change it in Excel).
