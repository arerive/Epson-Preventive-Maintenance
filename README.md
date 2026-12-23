# Epson preventive maintenance

Record service visits for Epson office printers, plan 12 months of preventive maintenance, and export to Excel. It runs in the browser with nothing to install and no server.

- **Record visit**: pick an asset, fill in the 6-task checklist and submit. Saved visits are listed below the form.
- **Schedule, Year plan, Machines, Settings**: planned dates, warranty, contacts, intervals and backups.

## Use it

Open https://yamaharazef-hub.github.io/arifpm/ and choose the Excel database (.xlsx or .csv). It needs a header row: No, End User, Region, Location, Model, Serial Number, Warranty Start Date, Expired Date, PIC Contact Number. The file is read inside the browser and is not uploaded.

For one offline file with the machine list inside, save the database as `private/machines.csv`, run `node build.mjs`, and open `private/ArifPM.html`.

Records are saved in that browser on that device only. Use **Settings > Download backup** often.

## Customer data

This repository is public. `private/` is git-ignored because it holds customer names, phone numbers and serial numbers. Epson printers can use the serial number as the default administrator password. Do not commit that folder, backups or exported Excel files.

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
- `src/xlsx.js`: Excel import and export
- `test/`: run with `node --test`
