# Arif PM

Preventive maintenance planner for Epson office printers. It reads the machine database, plans 12 months of visits, and records a PM report for each machine. It runs in a browser, offline, with nothing to install.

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

## Files

- `src/core.js`: import, warranty and planning rules
- `src/app.js`: screens
- `src/xlsx.js`: Excel import and export
- `test/`: run with `node --test`

Fonts: Barlow, SIL Open Font License (`fonts/OFL.txt`).
