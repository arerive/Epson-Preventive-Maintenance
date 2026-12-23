# Epson preventive maintenance form

This is a GitHub Pages ready, form-only site. It does not contain any rows from `Database Epson.xlsx`.

## Deploy

1. Create a GitHub repository and add the files in this folder, including `.github/workflows/pages.yml`, on the `main` branch.
2. In repository **Settings → Pages → Build and deployment**, select **GitHub Actions**.
3. Push to `main`. The workflow publishes `index.html`; its run shows the site URL.
4. Each user chooses their own `Database Epson.xlsx` in the form. The workbook is read in that user's browser and is not sent to GitHub.

## Current data flow

- The form uses the first worksheet's asset fields to offer an asset picker.
- Maintenance visits are stored in local browser storage on the device that entered them.
- Users can export their own visit rows as CSV for Excel.
- There is no shared online asset database or central submission log in this package. GitHub Pages serves static files; it does not provide a secure write endpoint for form submissions.

To centralize data, connect the form to an approved authenticated backend and use an access-controlled database. Do not commit customer records, PIC phone numbers, access tokens, or backend secrets to this repository.
