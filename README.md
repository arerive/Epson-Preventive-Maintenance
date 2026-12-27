# Epson preventive maintenance

Record service visits for Epson office printers, plan 12 months of preventive maintenance, and export to Excel. It runs in the browser with nothing to install and no server.

- **Dashboard** (main page): PM completed this year, machines by model, warranty, missing details and the latest visits.
- **Record visit**: pick an asset (use the **Filter by model** dropdown to narrow the asset list by printer model), fill in the maintenance checklist and submit. Saved visits are listed below the form.
- **Machines**: warranty, contacts and planned PM dates. Open a planned date to call the customer, change the date, skip it or print the form.
- **Settings**: PM intervals, backups and the database file. The Excel export has the full schedule and year plan.

## Use it

Open https://yamaharazef-hub.github.io/arifpm/ and enter your password. The site asks every time it opens or is refreshed.

The password screen stops casual access. Visits and machines already loaded are kept unencrypted in the browser storage of that device, so also lock the device itself.

To import your own Excel file (.xlsx or .csv), open the site and choose **Choose workbook** on the Record visit page. It needs a header row: No, End User, Region, Location, Model, Serial Number, Warranty Start Date, Expired Date, PIC Contact Number. The file is read inside the browser and is not uploaded.

For one offline file with the locked database inside, run `node build.mjs` and open `private/ArifPM.html`. It asks for the same passwords.

Records are saved in that browser on that device first. To sync between devices, see **Sync between devices** in Settings. Use **Settings > Download backup** often as well.

## Users and page access

- **Super admin**: opens every page, adds and changes machines, manages users and saves to GitHub.
- **Technician**: opens only the pages the super admin chose. Machines are view only, and Settings shows only backup and printed forms.

In **Settings > Users and page access** a super admin adds users, creates their passwords, chooses their pages or removes them. Changes start working after **Save to GitHub**.

Page access controls what the site shows. It is not strong protection against a technician with programming skills: every user's password opens the same database. Give a password only to people who may see the customer list.

## Database

`data/database.json` holds the machine list, the PM plan rules, the users and the saved visits the super admin has published, locked with AES-256. This repository is public, so anyone can download the locked file: keep passwords long, and never write them in this repository.

### Sync between devices

There is no server, so sync uses the locked database file plus one small file sent by hand:

1. **Super admin → everyone:** after adding/changing machines, users or visits, the super admin uses **Save to GitHub** as below. Every device then loads the new machines, plan and visits when it next opens the site, or immediately with **Sync now** in Settings (no password re-entry).
2. **Technician → super admin:** a technician taps **Send my visits to super admin** (Record visit page or Settings) and sends the downloaded encrypted visits file to the super admin. The super admin chooses **Import technician visits** in Settings; visits merge by machine and date (the newer copy wins, deletions included). The super admin then does **Save to GitHub**, and step 1 sends those visits to every device.

The visits file is locked with a sync key kept inside the database, so only people who can open the database can read it. The first time with this version, the super admin must **Save to GitHub** once before technicians can send visits.

Each password opens a personal key, which opens the data key (`src/lock.js`). The data key changes at every save, so a removed user cannot open later versions. Older versions in the Git history still open with the passwords of that time.

To update it, either:

- on the site, sign in as super admin, make the changes in **Settings**, then download the locked file and upload it to `data/`, or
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

GitHub Pages serves this branch. When a file in `src/` changes, raise the `?v=` numbers in `index.html` so browsers load the new version.

## Files

- `src/core.js`: import, warranty, visit and planning rules
- `src/app.js`: screens
- `src/lock.js`: database password lock
- `src/xlsx.js`: Excel import and export
- `test/`: run with `node --test`
