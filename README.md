# Epson preventive maintenance

Record service visits for Epson office printers, plan 12 months of preventive maintenance, and export to Excel. It runs in the browser with nothing to install and no server.

- **Dashboard** (main page): PM completed this year, machines by model, warranty, missing details and the latest visits.
- **Record visit**: pick an asset, fill in the 6-task checklist and submit. Saved visits are listed below the form.
- **Machines**: warranty, contacts and planned PM dates. Open a planned date to call the customer, change the date, skip it or print the form.
- **Settings**: PM intervals, backups and the database file. The Excel export has the full schedule and year plan.

## Use it

Open https://yamaharazef-hub.github.io/arifpm/ and enter the database password. The site asks every time it opens or is refreshed.

The password screen stops casual access. Visits and machines already loaded are kept unencrypted in the browser storage of that device, so also lock the device itself.

To import your own Excel file (.xlsx or .csv), open the site and choose **Choose workbook** on the Record visit page. It needs a header row: No, End User, Region, Location, Model, Serial Number, Warranty Start Date, Expired Date, PIC Contact Number. The file is read inside the browser and is not uploaded.

For one offline file with the locked database inside, run `node build.mjs` and open `private/ArifPM.html`. It asks for the same password.

Records are saved in that browser on that device only. Use **Settings > Download backup** often.

## Database

`data/database.json` holds the machine list and the PM plan rules, locked with AES-256 and a password. Saved visits are not in it. This repository is public, so anyone can download the locked file: keep the password long, and never write it in this repository.

To update it, either:

- on the site, go to **Settings > Database**, choose **Add new record** (or edit a machine), then download the locked file and upload it to `data/`. Records that are not on GitHub yet are listed there, or
- put the list in `private/machines.csv` and run `node save-database.mjs`. The password is in `private/password.txt`.

A new password protects the new file only. Older versions in the Git history still open with the old password.

`private/` is git-ignored. Do not commit that folder, backups or exported Excel files: they hold customer names, phone numbers and serial numbers, and Epson printers can use the serial number as the default administrator password.

## Planning rules

- AM-C4000/5000/6000 and WF-M21000: every 3 months. Other models: every 6 months. These are starting assumptions, not Epson figures. Change them in Settings.
- Up to 8 machines and 3 customers a day, one area at a time.
- Outstation trips stay inside one working week. Weekends and Malaysian public holidays (by state, 2027 loaded) are skipped. Add later years to `MOVING` in `src/core.js`.
- Finished, overdue and hand-moved visits are never changed by a rebuild.

## Visit rules

- A visit completes the nearest planned PM for that asset. If none is due soon, it is kept as an extra visit.
- "Unable to complete" is saved as a visit, and the planned PM stays open.

## Publishing

GitHub Pages serves this branch. When a file in `src/` changes, raise the `?v=` numbers in `index.html` so browsers load the new version.

## Files

- `src/core.js`: import, warranty, visit and planning rules
- `src/app.js`: screens
- `src/lock.js`: database password lock
- `src/xlsx.js`: Excel import and export
- `test/`: run with `node --test`
