# Epson preventive maintenance

Record service visits for Epson office printers, plan 12 months of preventive maintenance, and export to Excel. It runs in the browser with nothing to install and no server.

- **Dashboard** (main page): PM completed this calendar year (using the actual completion date), with the progress fraction using loaded active assets as its denominator, plus machines by model, warranty, missing details and the latest visits.
- **Record visit**: pick an asset (use the **Filter by model** dropdown to narrow the asset list by printer model), fill in the maintenance checklist and submit. The **Technician** dropdown already shows the name of the user who signed in, so nobody has to pick themselves. A **super admin** is not a field technician, so that list never pre-picks them and never offers them as a choice: they pick the technician who did the visit. Change the choice if someone else did the visit, and an edited visit keeps the technician saved with it. Saved visits are listed below the form.
- **Machines**: warranty and contacts. Machines are **view only** for a plain technician: a super admin, a **Sub Admin**, or a technician with **Can Edit Machines** ticked can add, edit and remove machines, consumables and replacement history. Open a machine to edit its asset details, including **Sales Person** (Jimmy, Keen, Nazrul, Razef, TY or SE). The edit dialog does not contain consumable ink or maintenance-box fields; use **Add Replacement** in the consumables card to record new dates and quantities for black, cyan, magenta and yellow ink or the maintenance box, without deleting earlier history. Every quantity box starts at **1** so a single cartridge is one tap (type another number to change it), the date starts on today, and **Today / Yesterday / Last Week** shortcuts sit under the date so no calendar browsing is needed for the usual case. For any other date the dialog shows its own month grid inside the page — Monday to Sunday, big day buttons, today outlined and the chosen day filled — instead of the browser's small calendar popup. **Month and year are dropdowns**, so any date is two taps away rather than a row of arrow taps; the ‹ › arrows still step one month at a time and the dropdowns follow along. The compact multi-select lets one date apply to several consumables, with a quantity for each selected item. Each ink option has its own small **Standard Cap** checkbox; it is ink-spec metadata, not a sixth consumable, and is included in the Excel **Ink Records** sheet. Replacement rows have edit/delete icons: edit changes that record in place, while delete permanently removes only that row and keeps the other replacement history. The **Current Consumable** card shows only the latest current values. The existing consumables card shows previous replacement records only, with a fixed-height inner scroll area. Local Add Replacement, edit and single-row delete actions refresh both cards immediately. Current values and replacement history are included in the shared database. Excel keeps current values in the **Machines** sheet and lists every replacement in the **Ink Records** sheet.
- **Linked ink records**: the shared database also contains an `inkRecords` collection. Each record has its own `id`, the existing machine primary key as `machineId` (the serial number), the consumable `item`, `date`, `quantity`, and save/deletion metadata. Ink records can also carry the boolean `standardCap` ink-spec flag; Maintenance Box records do not. Permanent single-row deletions are tracked in `deletedInkRecords` tombstones so older synced copies cannot restore them. A machine can have multiple ink records with different dates, including repeated entries with the same values. Existing embedded consumable history is migrated into this collection automatically; the next **Save to Database** writes it into the locked database.
- **Settings**: PM intervals, backups and the database file. The Excel export has the full schedule and year plan.

## Use it

Open https://arerive.github.io/EpsonPM/ and enter your password. The site asks every time it opens or is refreshed. **Sign Out** in the header (beside Settings) locks it again straight away without a reload, so the next person at the device needs the password.

The password screen stops casual access. Visits and machines already loaded are kept unencrypted in the browser storage of that device, so also lock the device itself.

To import your own Excel file (.xlsx or .csv), open the site and choose **Choose workbook** on the Record visit page. It needs a header row: No, End User, Region, Location, Model, Serial Number, Warranty Start Date, Expired Date, PIC Contact Number. The file is read inside the browser and is not uploaded.

For one offline file with the locked database inside, run `node build.mjs` and open `private/ArifPM.html`. It asks for the same passwords.

**Sync Now** and **Save to Database** sit on the header title line, at the right edge: Sync Now pulls the latest shared database and syncs visits, Save to Database publishes the records on this device so every device gets them. Submitting a maintenance record publishes the database by itself — one tap, no extra step — whenever a sync token is saved on that device. Records are saved in that browser on that device first. To sync between devices, see **Sync between devices** in Settings. Use **Settings > Download backup** often as well.

## Users and page access

- **Super admin**: opens every page, adds and changes machines, manages users and saves to GitHub.
- **Technician**: opens only the pages the super admin chose. Machines are view only, and Settings shows only backup and printed forms.
- **Sub Admin**: the same pages and the same limits as a technician, plus machine editing automatically - no **Can Edit Machines** tick needed. The Machines page must be one of their pages. They are not a super admin: no user changes and no imports.
- **Technician who can edit machines**: the same as a technician, plus **Can Edit Machines** ticked in **Settings > Users and page access**. They can add, edit and remove machines, consumables and replacement history, but they are still not a super admin: no user changes and no imports. Their machine changes are marked *Not In The Database Yet* until somebody saves.

In **Settings > Users and page access** a super admin adds users, creates their passwords, chooses **Access** (Technician, Sub Admin or Super Admin), chooses their pages, ticks **Can Edit Machines** for a plain technician who must maintain the machine records, or removes them. The Machines Page must be ticked too. Changes start working after **Save to Database**.

Signing in lands on the page that role works on most: **Dashboard** for a super admin and for a sub admin, **Form** for a technician (or the first page that user may open, if Form is not one of them). A link straight to one machine or visit still opens that page.

Page access controls what the site shows. It is not strong protection against a technician with programming skills: every user's password opens the same database. Give a password only to people who may see the customer list.

## Database

`data/database.json` holds the machine list, the PM plan rules, the users and the saved visits the super admin has published, locked with AES-256. This repository is public, so anyone can download the locked file: keep passwords long, and never write them in this repository.

### Sync between devices

There is no server, so sync uses files in this repo. Visits can sync **automatically, directly between each device and the repo, with no super-admin handling**:

1. **One-time token setup:** the super admin creates a fine-grained GitHub token for only this repository with **Contents: Read and write** (GitHub → Settings → Developer settings → Fine-grained tokens) and sends it once to each technician. Each person pastes it once in **Settings → Sync between devices → GitHub auto-sync token** on their device (it is stored locked with the database sync key). Anyone holding this token can read/write this repo's data files, so share it only with technicians and revoke it in GitHub if a phone is lost.
2. **Visits auto-sync:** every device merges its visits with the encrypted month files in `data/visits/` and writes back what changed — on sign-in, right after recording a visit, and with **Sync now**. Two devices writing at the same time retry against the fresh copy, so no visit is lost. The super admin's device does the same, so technician visits appear there without any upload by hand.
3. **Machines, plan and users** live in `data/database.json`. **Any signed-in user** can publish it with **Save to Database** — in the header beside **Sync Now**, or in Settings — as long as a token is saved on that device; without a token the download-and-upload fallback applies. Submitting a maintenance record does the same publish automatically (about a second later) when a token is saved, so a technician never has to press Save to Database after a visit; with no token the record stays on the device and **Send my visits to super admin** is still the hand-off. Every device loads a newer database on open or with **Sync now** (no password re-entry).

Without a token, the manual fallback still works: a technician taps **Send my visits to super admin** and sends the downloaded encrypted visits file; the super admin chooses **Import technician visits**, then **Save to Database**. Visits merge by machine and date (the newer copy wins, deletions included).

All visit files are locked with a sync key kept inside the database, so only people who can open the database can read them. The first time with this version, somebody must **Save to Database** once so the database contains a sync key.

Each password opens a personal key, which opens the data key (`src/lock.js`). A **super admin save** mints a new data key and re-wraps every user key, so a removed user cannot open later versions. Older versions in the Git history still open with the passwords of that time.

A **technician save** works differently: the app re-publishes the database with the data key that device already has open (`LOCK.republish`), which is why no super admin and no other password is needed. The catch: that save does **not** rotate the data key, so a user removed later can still open versions published before the next super admin save. Use a super admin save after removing somebody.

To update it, either:

- on the site, sign in (any user), make the changes, then **Save to Database** — directly if a sync token is saved on that device (see above), otherwise download the locked file and upload it to `data/`, or
- put the list in `private/machines.csv` and run `node save-database.mjs`. It needs the super admin password in `private/password.txt`.

`private/` is git-ignored. Do not commit that folder, backups or exported Excel files: they hold customer names, phone numbers and serial numbers, and Epson printers can use the serial number as the default administrator password.

## Planning rules

- AM-C4000/5000/6000 and WF-M21000: every 3 months. Other models: every 6 months. These are starting assumptions, not Epson figures. Change them in Settings.
- Up to 8 machines and 3 customers a day, one area at a time.
- Outstation trips stay inside one working week. Weekends and Malaysian public holidays (by state, 2027 loaded) are skipped. Add later years to `MOVING` in `src/core.js`.
- Finished, overdue and hand-moved visits are never changed by a rebuild.

## Visit rules

- A visit completes the nearest planned PM for that asset. If none is due soon, it is kept as an extra visit.
- "Unable to complete" is saved as a visit, and the planned PM stays open.
- Step 03 of Record visit is signatures: the technician signs on the device (optional), then the customer signs and gives their name (optional). Both signatures are saved with the visit, printed on the form, included in the PDF report and synced like the rest of the visit.
- On a saved visit (or a whole visit), **PDF** downloads the report form as a PDF file (`src/pdf.js`, no dependencies). **WhatsApp report** shares that PDF file to the customer: on a phone it opens the share sheet so the file can go straight to WhatsApp; on a computer it downloads the PDF and opens the customer's WhatsApp chat so the file can be attached there.

## Publishing

GitHub Pages serves this repository at https://arerive.github.io/EpsonPM/. `.github/workflows/deploy-pages.yml` publishes the repository root on every push to `main` (including a **Save to Database** from the app).

If the address shows **404**, Pages has been switched off for this repository. Turn it back on once: repository **Settings → Pages → Build and deployment → Source: GitHub Actions**, then run **Actions → Deploy site to Pages → Run workflow**. Only the repository owner can change that setting; a GitHub app token cannot.

When a file in `src/` changes, raise the `?v=` numbers in `index.html` so browsers load the new version.

## Files

- `src/core.js`: import, warranty, visit and planning rules
- `src/app.js`: screens
- `src/lock.js`: database password lock
- `src/xlsx.js`: Excel import and export
- `test/`: run with `node --test`
