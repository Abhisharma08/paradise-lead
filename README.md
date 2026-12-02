# Catalogue download form

A responsive inline form with three mandatory fields. The download button appears when all fields are valid. The server saves the lead to Google Sheets, waits for an explicit success response, then returns the PDF as a download. No runtime dependencies or external fonts.

## Run locally

Use Node.js 22.6 or newer:

```sh
cp .env.example .env
npm run dev
```

Open http://localhost:3000. Run `npm test` for validation and submission tests. Use `npm start` on a Node-capable host behind HTTPS.

## Connect the real assets

The supplied Paradise Furniture logo URL is configured in `config.mjs` and the initial HTML. `LOGO_URL` in `.env` can override it. Loading the logo requires access to Cloudinary; downloading it from this environment was blocked by DNS restrictions.

Both supplied catalogues have been combined into `assets/catalogue.pdf`: Modular Furniture (33 pages), followed by Office Seatings (69 pages), for 102 pages total. Page dimensions and content streams are preserved. Bookmarks identify each catalogue. Rebuild after replacing the source PDFs with `python3 scripts/merge_catalogues.py` (requires `pypdf`).

The local Node server serves only an explicit list of webpage assets and sends the PDF after saving a lead. The Vercel deployment serves the combined catalogue as a public static asset to avoid function response size limits; the form starts the download after a successful lead submission. The original PDFs are not copied to the Vercel build output.

## Deploy on Vercel

`vercel.json` explicitly selects the **Other** framework preset, builds static files into `dist/`, and uses `api/config.mjs` and `api/leads.mjs` as Node serverless functions. The homepage does not depend on invoking a function. `npm run build` checks the PDF signature and copies the combined catalogue into the static output. The function returns only a small download response after Google confirms the lead was saved. Vercel serves the 28 MB PDF directly, avoiding its [function response limit](https://vercel.com/docs/errors/function_response_payload_too_large).

In Vercel Project Settings, use the repository root as Root Directory. Use the repository's build settings (`npm run build`, output directory `dist`); remove older dashboard overrides or routing configuration if present. Add `GOOGLE_SHEETS_WEBHOOK_URL` and `GOOGLE_SHEETS_WEBHOOK_SECRET` under **Settings → Environment Variables** for Production (and Preview if needed), using the same values as local `.env`. The local `.env` file is not committed or deployed. Redeploy after setting these values. Do not use `npm start` as a Vercel build command.

The static homepage should load even without Google credentials. Check `/api/config` for a JSON response, then submit the form to verify Sheets saving and the static PDF download. A successful build or unit test does not by itself prove the live Vercel settings and Google permissions are correct.

## Connect Google Sheets

The script is configured for [your Google Sheet](https://docs.google.com/spreadsheets/d/1aughCUgEEjGmr56VgpEN9hWVRjq59LrwQBN2tkM-N5g/edit?gid=0), specifically tab ID `0`. A Sheet edit URL is not a submission endpoint. The Google owner must authorize and deploy the script before leads can be saved.

1. Open your Sheet and select **Extensions → Apps Script**.
2. Paste `google-apps-script/Code.gs` into the editor and save it.
3. In **Project Settings → Script properties**, add `WEBHOOK_SECRET`. Copy its value from `GOOGLE_SHEETS_WEBHOOK_SECRET` in the local `.env` file, where a random secret has already been generated. Keep it private; do not share it in chat. If starting from a fresh checkout, generate a secret using `openssl rand -hex 32` and use the same value in both places. `SHEET_ID` and `SHEET_TAB_ID` are optional overrides; the supplied destination is already the default.
4. Deploy the script using **Deploy → New deployment → Web app**. Execute as the Sheet owner and allow **Anyone** access. Authorize the required Sheets permissions. Requests still require the private secret checked by the script. Workspace administrators may restrict this deployment option.
5. Set `GOOGLE_SHEETS_WEBHOOK_URL` in `.env` to the deployed URL ending in `/exec`. Restart the server. You can also share just that deployment URL for configuration here.
6. Submit a test lead, verify the row in tab `0`, and confirm the real PDF downloads. The four columns are **Name**, **Phone Number**, **Email ID**, and **Submission Date & Time**. An empty tab gets these headers automatically; an existing tab should already have these four columns in this order. Set the Google Sheet timezone to the company's desired timezone.

The implementation follows Google's [web app deployment](https://developers.google.com/apps-script/guides/web) and [Content Service](https://developers.google.com/apps-script/guides/content) documentation. The server follows Content Service redirects and keeps the endpoint secret out of the browser. Never commit `.env`.

## Diagnose a failed submission

The current `google-apps-script/Code.gs` returns specific failure codes and identifies itself as `catalogue-v2`. Replace the entire Apps Script file with this version, then use **Deploy → Manage deployments → Edit → New version → Deploy** to update the existing `/exec` endpoint. Saving the editor alone does not update a versioned deployment. See Google's [deployment documentation](https://developers.google.com/apps-script/concepts/deployments).

Run `npm run check:sheets` in your normal Terminal. This authenticated check verifies the deployed code version, secret, spreadsheet access, destination tab, and edit permissions. It does not write a test row or download the PDF. It prints a safe diagnostic code and next action without printing credentials or visitor details. If the result is `SHEETS_OLD_DEPLOYMENT`, the configured endpoint is not serving the updated script. If it is `SHEET_TAB_NOT_FOUND`, set the script property `SHEET_TAB_ID` to the number after `gid=` in the desired tab URL. If it is `SECRET_MISMATCH`, check the property in the Apps Script project that owns the configured deployment.

An `OK` result verifies connection and permissions; submit the form once to confirm a real Sheet write and PDF download. Server errors now log these same diagnostic codes, while visitors continue to see a simple error message.

## Behavior and limits

- Phone validation requires exactly 10 digits starting with 6, 7, 8, or 9 for an Indian mobile number. Enter the number without `+91`, spaces, or punctuation. This checks format; it does not verify ownership.
- Name validation supports international names. Email validation checks format. Both the browser and server validate all three fields.
- Inputs remain available after errors. Repeated clicks are blocked while submitting. A “Download again” link handles browsers that do not automatically start a download, without creating another lead.
- Retries reuse a request ID. Apps Script caches completed IDs for up to six hours to reduce duplicate rows after connection failures. Google's cache can evict entries earlier; this is not a durable exactly-once guarantee.
- Each server instance limits a socket IP to 10 attempts per 15 minutes. Configure rate limiting at your reverse proxy when deploying behind one; the app intentionally ignores untrusted forwarding headers.
- Missing configuration or a missing catalogue returns an honest error and never simulates a saved lead. Google credentials, deployment, approved assets, and a real end-to-end submission are required before launch.
