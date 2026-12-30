# Commit Friends Beta

[Open the hosted app](https://commit-with-friends.vercel.app/)

The [original address](https://commit-friends-raz.vercel.app/) remains active. Keep its redirect allowed during the transition. Test a full Google login from the new address before sharing invitations. Confirm the browser returns to the new address with the invitation intact.

## One-time Google setup

Create an external Google OAuth web client with email, profile and OpenID scopes. Use your site origin and the callback URL from Supabase Auth. Store the Google client ID and secret only in the Supabase provider settings. Configure the site URL and approved redirects in Supabase. Open the app in a regular browser to test sign-in.

## Two-phone checklist

- Open the site on each phone and sign in with different Google accounts. Each starts with ₪500 available, no goals and no demo data.
- On phone A, go to Profile and create a private invitation. Share that one-time link directly with B. It expires in 24 hours and can be revoked before acceptance. A regular site link only opens the app.
- On phone B, open the invite, check the inviter and accept. Check both profiles show the correct partner. Create another link for a third account. Verify profiles show each connected friend and that progress is visible to all friends. Check that unselected friends cannot see evidence, ending explanations or review actions.
- Install on both home screens. Launch the installed app, sign in if needed, then choose Profile → Enable notifications. Confirm the registration alert arrives and Profile shows Notifications enabled on each phone. Web Push needs permission and a supported device. Email fallback is unavailable.
- A creates and signs a ₪5 friend-reviewed photo goal. B should see only the submitted request under Reviews. Check approval releases ₪5 exactly once. Refresh and verify both wallets. Reverse roles and reject written proof before the deadline, then resubmit and accept.
- Request an extension and an excuse on a flexible goal. Confirm a 24-hour change and release without a completion, respectively. A strict goal must prohibit both.
- Leave a short deadline unattended with the app closed. Check settlement after the next five-minute scheduled run. Confirm a timely pending submission holds funds. Verify analytics, sign-out, and sign-in again.

## Operations

Use npm ci, npm test, and npm run build:beta. Configure .env.beta with only the project URL and publishable key from .env.example. npm run dev:beta uses the live project and requires an approved local redirect to sign in. npm run dev without Supabase variables runs the separate browser-only demo. Deploy only the compiled static output with the headers from vercel.json. Vercel builds the frontend from Git. Preview builds use the browser-only demo.

The hosted Supabase project already has the SQL schema and scheduler. Do not replay migrations there. For a fresh project replace YOUR_PROJECT_REF in the scheduling migration before applying it. The Edge Function uses the logged-in Google identity or a private scheduled job credential. Never put service credentials in the client. Browser sync runs every 30 seconds while visible. Scheduled jobs check due accounts every five minutes. Push delivery is best effort.

The photo budget is ten per day combined for planning only. There is no daily upload limit. Each JPEG is at most 160 KiB. Resolved evidence expires after 90 days. Pending proof is retained. Monitor project storage, egress, function usage and database size in the Supabase dashboard. Free quotas are shared across all registrations. If quotas are exhausted, service may be restricted. Do not enable paid upgrades without approval.

### iPhone Google sign-in checks

Start from the Home Screen app. The app prepares the Google URL while signed out. The Google button opens that URL directly in a script-controlled window during the tap. The original app creates the Supabase PKCE challenge and retains the verifier. The callback sends the short-lived response back via an origin-checked opener message or a same-origin BroadcastChannel. When iOS permits same-origin access to the opener, the callback writes the single-use response directly to the original tab’s session storage and verifies the write. Shared local storage provides a fallback when the opener is unavailable. The window requests closure immediately when it can queue the response. The original app consumes the record on resume and exchanges it once. When the callback and opener use different production addresses, Commit first sends a random identifier to the other exact HTTPS origin. Only the active initiating window can acknowledge its own popup before the response is sent. Keep both production addresses under the same ownership and remove the pairing before releasing either domain. A blocked popup falls back to normal navigation. Regular browser sign-in still uses the same tab.

With Chrome and playwright-core available, run `node --experimental-strip-types tests/browser/ios-login.mjs` against the deployed beta. This uses simulated provider and account responses. On a real device, test a fresh Google login, a cancelled login and a retry. Confirm Today opens without copy/paste or dismissing the browser, an invitation survives, and the session persists on relaunch. Verify notification permission separately in Profile. Never record authorization codes, session tokens or verifier values in test reports.

### Optional weekly planning

Today separates deadlines, plans, flexible weekly suggestions, completed tasks and upcoming goals. Selecting a plan covers one open occurrence. Removing it or choosing Not today never changes reservations, deadlines, progress, or friend reviews. The daily choice expires at local midnight. The original weekly obligation still applies. On the actual due date the task moves to Due today and cannot be dismissed. Suggestions compare remaining actionable slots against calendar days including today, using the actual deadline. Plans are private.

Profile → Planning reminders controls the 8 AM overview and 6 PM reminder for unfinished plans. Both default to on for subscribed devices. The morning amount covers outstanding actionable stakes due by Saturday. The existing five-minute scheduler checks local time and queues at most one of each planning alert per account per day. Delivery is best effort. Planning reminders do not change normal deadline alerts.
