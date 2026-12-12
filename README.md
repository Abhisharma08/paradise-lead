# Catalogue download form

A responsive inline form with three mandatory fields. The Get Catalogues button appears when all fields are valid. After Google Sheets confirms the lead was saved, the form reveals two download buttons: Office Seatings and Furniture Catalogue. Visitors choose either or both without submitting their details again. No automatic download, runtime dependencies, or external fonts.

## Run locally

Use Node.js 22.6 or newer:

```sh
cp .env.example .env
npm run dev
```

Open http://localhost:3000. Run `npm test` for validation and submission tests. Use `npm start` on a Node-capable host behind HTTPS.

## Connect the real assets

The supplied Paradise Furniture logo URL is configured in `config.mjs` and the initial HTML. `LOGO_URL` in `.env` can override it. Loading the logo requires access to Cloudinary; downloading it from this environment was blocked by DNS restrictions.

The two catalogue links are configured in `config.mjs`:

- Office Seatings: `/catalogues/office-seatings.pdf` (source: `public/Paradise - Office Seatings.pdf`)
- Furniture Catalogue: `/catalogues/furniture-catalogue.pdf` (source: `public/Paradise - Modular Furniture.pdf`)

The buttons use same-origin links with the HTML download attribute and attachment response headers, so clicking a button starts a PDF download rather than opening a Zoho preview. The two PDFs previously supplied by the client are copied into the deployment. The combined catalogue and merge script are retained but are not used by these buttons. Replace the source PDFs and redeploy to update the downloadable files.

## Deploy on Vercel

`vercel.json` explicitly selects the **Other** framework preset, builds static files into `dist/`, and uses `api/config.mjs` and `api/leads.mjs` as Node serverless functions. The homepage does not depend on invoking a function. `npm run build` copies the lightweight webpage assets and both original PDFs. The function returns the two same-origin download links after Google confirms the lead was saved; Vercel serves the large PDF files as static assets, outside the function response limit. Both file responses use Content-Disposition: attachment.

In Vercel Project Settings, use the repository root as Root Directory. Use the repository's build settings (`npm run build`, output directory `dist`); remove older dashboard overrides or routing configuration if present. Add `GOOGLE_SHEETS_WEBHOOK_URL` and `GOOGLE_SHEETS_WEBHOOK_SECRET` under **Settings → Environment Variables** for Production (and Preview if needed), using the same values as local `.env`. The local `.env` file is not committed or deployed. Redeploy after setting these values. Do not use `npm start` as a Vercel build command.

The static homepage should load even without Google credentials. Check `/api/config` for a JSON response, then submit the form to verify Sheets saving and both catalogue buttons. A successful build or unit test does not by itself prove the live Vercel settings and Google permissions are correct.

## Connect Google Sheets

The script is configured for [your Google Sheet](https://docs.google.com/spreadsheets/d/1aughCUgEEjGmr56VgpEN9hWVRjq59LrwQBN2tkM-N5g/edit?gid=0), specifically tab ID `0`. A Sheet edit URL is not a submission endpoint. The Google owner must authorize and deploy the script before leads can be saved.

1. Open your Sheet and select **Extensions → Apps Script**.
2. Paste `google-apps-script/Code.gs` into the editor and save it.
3. In **Project Settings → Script properties**, add `WEBHOOK_SECRET`. Copy its value from `GOOGLE_SHEETS_WEBHOOK_SECRET` in the local `.env` file, where a random secret has already been generated. Keep it private; do not share it in chat. If starting from a fresh checkout, generate a secret using `openssl rand -hex 32` and use the same value in both places. `SHEET_ID` and `SHEET_TAB_ID` are optional overrides; the supplied destination is already the default.
4. Deploy the script using **Deploy → New deployment → Web app**. Execute as the Sheet owner and allow **Anyone** access. Authorize the required Sheets permissions. Requests still require the private secret checked by the script. Workspace administrators may restrict this deployment option.
5. Set `GOOGLE_SHEETS_WEBHOOK_URL` in `.env` to the deployed URL ending in `/exec`. Restart the server. You can also share just that deployment URL for configuration here.
6. Submit a test lead, verify the row in tab `0`, and confirm both catalogue buttons download the correct PDFs. The four columns are **Name**, **Phone Number**, **Email ID**, and **Submission Date & Time**. An empty tab gets these headers automatically; an existing tab should already have these four columns in this order. Set the Google Sheet timezone to the company's desired timezone.

The implementation follows Google's [web app deployment](https://developers.google.com/apps-script/guides/web) and [Content Service](https://developers.google.com/apps-script/guides/content) documentation. The server follows Content Service redirects and keeps the endpoint secret out of the browser. Never commit `.env`.

## Diagnose a failed submission

The current `google-apps-script/Code.gs` returns specific failure codes and identifies itself as `catalogue-v2`. Replace the entire Apps Script file with this version, then use **Deploy → Manage deployments → Edit → New version → Deploy** to update the existing `/exec` endpoint. Saving the editor alone does not update a versioned deployment. See Google's [deployment documentation](https://developers.google.com/apps-script/concepts/deployments).

Run `npm run check:sheets` in your normal Terminal. This authenticated check verifies the deployed code version, secret, spreadsheet access, destination tab, and edit permissions. It does not write a test row or download the PDF. It prints a safe diagnostic code and next action without printing credentials or visitor details. If the result is `SHEETS_OLD_DEPLOYMENT`, the configured endpoint is not serving the updated script. If it is `SHEET_TAB_NOT_FOUND`, set the script property `SHEET_TAB_ID` to the number after `gid=` in the desired tab URL. If it is `SECRET_MISMATCH`, check the property in the Apps Script project that owns the configured deployment.

An `OK` result verifies connection and permissions; submit the form once to confirm a real Sheet write and the two catalogue buttons. Server errors now log these same diagnostic codes, while visitors continue to see a simple error message.

## Behavior and limits

- Phone validation requires exactly 10 digits starting with 6, 7, 8, or 9 for an Indian mobile number. Enter the number without `+91`, spaces, or punctuation. This checks format; it does not verify ownership.
- Name validation supports international names. Email validation checks format. Both the browser and server validate all three fields.
- Inputs remain available after errors. Repeated clicks are blocked while submitting. After success, the fields are hidden and both catalogue buttons remain available; using either button does not create another lead.
- Retries reuse a request ID. Apps Script caches completed IDs for up to six hours to reduce duplicate rows after connection failures. Google's cache can evict entries earlier; this is not a durable exactly-once guarantee.
- Each server instance limits a socket IP to 10 attempts per 15 minutes. Configure rate limiting at your reverse proxy when deploying behind one; the app intentionally ignores untrusted forwarding headers.
- Missing Google configuration returns an error and never simulates a saved lead. Google credentials, deployment, the two source PDFs, and a real end-to-end submission are required before launch.
