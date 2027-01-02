# Commit Friends Beta

[Open the hosted app](https://commit-with-friends.vercel.app/)

The [original address](https://commit-friends-raz.vercel.app/) remains active. Keep its redirect allowed during the transition. Test a full Google login from the new address before sharing invitations. Confirm the browser returns to the new address with the invitation intact.

## One-time Google setup

Create an external Google OAuth web client with email, profile and OpenID scopes. Use your site origin and the callback URL from Supabase Auth. Store the Google client ID and secret only in the Supabase provider settings. Configure the site URL and approved redirects in Supabase. Open the app in a regular browser to test sign-in.

## Two-phone checklist

- Open the site on each phone and sign in with different Google accounts. Each starts with ₪500 available, no goals and no demo data.
- On phone A, go to Profile and create a private invitation. Share that one-time link directly with B. It expires in 24 hours and can be revoked before acceptance. A regular site link only opens the app.
- On phone B, open the invite, check the inviter and accept. Check both profiles show the correct partner. Create another link for a third account. Verify profiles show each connected friend and that progress is visible to all friends. For a check-in with no group sharing, confirm unselected friends cannot see evidence, ending explanations or review actions.
- Install on both home screens. Launch the installed app, sign in if needed, then choose Profile → Enable notifications. Confirm the registration alert arrives and Profile shows Notifications enabled on each phone. Web Push needs permission and a supported device. Email fallback is unavailable.
- A creates and signs a ₪5 friend-reviewed photo goal. B should see only the submitted request under Reviews. Check approval releases ₪5 exactly once. Refresh and verify both wallets. Reverse roles and reject written proof before the deadline, then resubmit and accept.
- Request an extension and an excuse on a flexible goal. Confirm a 24-hour change and release without a completion, respectively. A strict goal must prohibit both.
- Leave a short deadline unattended with the app closed. Check settlement after the next five-minute scheduled run. Confirm a timely pending submission holds funds. Verify analytics, sign-out, and sign-in again.

## Operations

Use npm ci, npm test, and npm run build:beta. Configure .env.beta with only the project URL and publishable key from .env.example. npm run dev:beta uses the live project and requires an approved local redirect to sign in. npm run dev without Supabase variables runs the separate browser-only demo. Deploy only the compiled static output with the headers from vercel.json. Vercel builds the frontend from Git. Preview builds use the browser-only demo.

The hosted Supabase project already has the SQL schema and scheduler. Do not replay applied migrations there. For a fresh project replace YOUR_PROJECT_REF in the scheduling migration before applying it. The Edge Function uses the logged-in Google identity or a private scheduled job credential. Never put service credentials in the client. Browser sync runs every 30 seconds while visible. Scheduled jobs check due accounts every five minutes. Push delivery is best effort.

The photo budget is ten per day combined for planning only. There is no daily upload limit. Each JPEG is at most 160 KiB. Resolved evidence expires after 90 days. Pending proof is retained. Monitor project storage, egress, function usage and database size in the Supabase dashboard. Free quotas are shared across all registrations. If quotas are exhausted, service may be restricted. Do not enable paid upgrades without approval.

### iPhone Google sign-in checks

Start from the Home Screen app. The app prepares the Google URL while signed out. The Google button opens that URL directly in a script-controlled window during the tap. The original app creates the Supabase PKCE challenge and retains the verifier. The callback sends the short-lived response back via an origin-checked opener message or a same-origin BroadcastChannel. When iOS permits same-origin access to the opener, the callback writes the single-use response directly to the original tab’s session storage and verifies the write. Shared local storage provides a fallback when the opener is unavailable. The window requests closure immediately when it can queue the response. The original app consumes the record on resume and exchanges it once. When the callback and opener use different production addresses, Commit first sends a random identifier to the other exact HTTPS origin. Only the active initiating window can acknowledge its own popup before the response is sent. Keep both production addresses under the same ownership and remove the pairing before releasing either domain. A blocked popup falls back to normal navigation. Regular browser sign-in still uses the same tab.

With Chrome and playwright-core available, run `node --experimental-strip-types tests/browser/ios-login.mjs` against the deployed beta. This uses simulated provider and account responses. On a real device, test a fresh Google login, a cancelled login and a retry. Confirm Today opens without copy/paste or dismissing the browser, an invitation survives, and the session persists on relaunch. Verify notification permission separately in Profile. Never record authorization codes, session tokens or verifier values in test reports.

### Optional weekly planning

Today separates deadlines, plans, flexible weekly suggestions, completed tasks and upcoming goals. Selecting a plan covers one open occurrence. Removing it or choosing Not today never changes reservations, deadlines, progress, or friend reviews. The daily choice expires at local midnight. The original weekly obligation still applies. On the actual due date the task moves to Due today and cannot be dismissed. Suggestions compare remaining actionable slots against calendar days including today, using the actual deadline. Plans are private.

Profile → Planning reminders controls the 8 AM overview and 6 PM reminder for unfinished plans. Both default to on for subscribed devices. The morning amount covers outstanding actionable stakes due by Saturday. The existing five-minute scheduler checks local time and queues at most one of each planning alert per account per day. Delivery is best effort. Planning reminders do not change normal deadline alerts.


## Social release checklist

1. Check the remote migration history. Apply only the pending `supabase/migrations/20261230145241_social_groups.sql` on the existing beta, then publish the `commit` Edge Function before releasing the web build to Vercel. The group table is restricted to the service role. Keep privileged keys off the client.
2. Create a group as A. Have B and C use the same invite, approve their requests and revoke the link. Verify account D cannot use it. Test expiry and use limits with a replacement link.
3. Post a progress-only check-in. Confirm members can comment and see likes without gaining access to private proof. Send a private reply from B to A and confirm C cannot read it.
4. Sign a group-reviewed goal and submit a photo. Have B decline and C approve. Verify one resolution, one release for a funded occurrence, and no remaining review action. Have D join afterward and confirm older proof is inaccessible.
5. Run `npm test`, the Deno handler tests and `npm run build:beta`. The Playwright scenario in `tests/browser/social.mjs` uses simulated services. Repeat the above with signed-in phones to verify hosted links, storage and push delivery.

Group activity is stored in revisioned JSON snapshots for the small beta. Monitor snapshot size and concurrent updates as usage grows.

## Local Supabase and staging

The public Vercel address serves the live beta. Vercel previews use demo data. For isolated interactive staging, start Docker and run these commands from the repository root.

```sh
node_modules/.bin/supabase start -x realtime,imgproxy,mailpit,postgres-meta,studio,logflare,vector,supavisor
npm run test:local
npm run stage:local
```

The suite requires the CLI stack on 127.0.0.1 port 54321 with current migrations. Restart the local Commit Edge container after changing server code if the runtime is still serving an old version. The tests use disposable Supabase Auth accounts with server-set Google provider metadata, real storage, PostgREST and the local Edge handler. Only the push provider is stubbed for delivery races. Google consent and receipt on a physical device require separate checks.

Open /play on 127.0.0.1 ports 5270 (Raz), 5271 (Nir) and 5272 (Maya). Each port has its own browser session. The launch page signs in a test persona, so keep these servers on loopback and never tunnel or publish them. Paste a group invite's path and query onto the receiving persona's origin to test joining. Each server start creates a fresh set of local accounts. Stop the staging process with Ctrl+C. Local data stays in Docker until you remove it. No hosted project is used.

## Beta safety rollout

Apply `20270102180146_beta_safety.sql` after social groups, deploy the `commit` function with its existing internal authentication checks and then release the web build. The migration adds operational tables, delivery tracking and service-only membership transactions. Allow one successful scheduler run before checking the GitHub **Beta health** workflow on the default branch. Enable GitHub Actions failure notifications for the operator and verify the workflow with a manual run. No external monitoring subscription is required.

**Membership.** Close friends and groups are separate. Leaving or removing a member revokes the group link, removes their posts and interactions from that group, and excludes them from past proof audiences even after a new invite. An existing signed photo URL works until its short expiry. The next member in join order becomes admin. An empty group closes. Removing a close friend invalidates both outstanding friend invitations. Losing the last required reviewer ends an open or future commitment, including commitments that require a reviewer for exceptions. Open stakes are excused and released once. Previous outcomes are unchanged. An affected owner receives an inbox notice. Existing messages in alerts, saved copies and prior review records can persist.

**Deletion.** Profile requires typing DELETE. Database cleanup and ownership transfer are transactional. File removal and Auth cleanup run afterward. If interrupted, the scheduler retries rows in `commit_deletions`. A queued ID cannot recreate its account. Investigate a persistent queue before inviting more users. Never clear queue entries by hand to bypass failed cleanup.

**Operations.** GET `/functions/v1/commit/health` returns only a boolean and 503 if the scheduler is over 20 minutes late or a tracked incident occurred within the past hour. The workflow also checks the web shell approximately every 20 minutes. The service-only `commit_health` table holds category, last occurrence and cumulative count. Investigate recent changes in scheduled processing, deletion cleanup, push, enqueue, delivery, disconnect, server or signed-in client errors. A failed provider attempt may later succeed. Check delivery totals separately.

**Phone acceptance.** Use consenting test accounts and the installed Home Screen app. Verify notification permission, close the app, and repeat with it open. Exercise joining, accepting and rejecting a request, group check-in, proof submission, decline and approval, post like, comment, comment like, private reply, cheer and reviewer loss. Check the intended recipient, lock-screen privacy, destination after tapping and absence of duplicate deliveries on each registered device. Check that a removed reviewer cannot reopen proof. Repeat on iPhone and Android before marking physical delivery verified.

Use the SQL editor with operator access to inspect aggregate counts without printing endpoint URLs, messages or tickets.

```sql
select code, last_seen, hits from public.commit_health order by last_seen desc;
select count(*) as pending_cleanup, min(requested) as oldest from public.commit_deletions;
select case when split_part(key, ':', 1) ~ '^[a-zA-Z-]+$' then split_part(key, ':', 1) else 'review or deadline' end as category, count(*) as alerts,
       sum(cardinality(accepted)) as provider_acceptances,
       sum(cardinality(displayed)) as display_acknowledgements,
       count(*) filter (where not sent and sending_until = '-infinity') as unclaimed
from public.commit_alerts where created > now() - interval '1 day'
group by 1;
```

A successful provider response does not prove display. The new worker reports after the browser accepts the display request. Offline acknowledgements can be lost and the report cannot establish whether a person saw the alert. The in-app inbox remains available when push is disabled.
