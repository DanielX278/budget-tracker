# Budget Tracker — Persistent Google OAuth Worker (Cloudflare Workers Free)

This optional 100-line Cloudflare Worker enables **permanent Google Drive sign-in** (using OAuth 2.0 Authorization Code + PKCE + Refresh Tokens) for the Quick Capture PWA on both **iOS** and **Android**, so you never have to re-sign in after 1 hour or on refresh.

- **Cost:** \$0/month forever (Cloudflare Workers Free Tier = 100,000 requests/day).
- **Privacy:** Zero financial data ever touches this worker. It only exchanges OAuth codes/refresh tokens with Google; all Drive file reads/writes go directly from your phone to Google Drive.

## 5-Minute Setup

1. **Google Cloud Console** → [Credentials](https://console.cloud.google.com/apis/credentials):
   - Open your existing **Web application** OAuth Client ID.
   - Copy its **Client Secret**.
   - Under **Authorized redirect URIs**, add your PWA `capture.html` URL(s):
     - `https://<your-username>.github.io/<repo>/capture.html`
     - `http://localhost:5173/capture.html` (optional, for local dev)

2. **Deploy to Cloudflare Workers**:
   ```bash
   cd cloudflare-oauth-worker
   npx wrangler login
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put ALLOWED_ORIGINS   # e.g. https://<your-username>.github.io,http://localhost:5173
   npx wrangler deploy
   ```

3. **Connect the Worker URL to Budget Tracker**:
   - Copy the deployed URL printed by Wrangler (e.g. `https://budget-tracker-oauth.<subdomain>.workers.dev`).
   - Add it to your `.env` (and GitHub Pages repository Actions Variables):
     ```env
     VITE_GDRIVE_OAUTH_PROXY_URL=https://budget-tracker-oauth.<subdomain>.workers.dev
     ```
   - Rebuild/redeploy the web app. The Quick Capture PWA will automatically switch to permanent refresh-token login.
