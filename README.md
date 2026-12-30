# Commit · Milestone 2 — Friends beta

The beta is designed for open Google registration and multiple friends per account. Only the intended friend should receive your single-use invitation. Sharing the site URL alone does not grant access to goals or proof. Registration is intended to be open, so the initial capacity budget for two regular users is not a guarantee of unlimited uploads.

[Hosted beta](https://commit-with-friends.vercel.app/) · [Google setup and two-phone checks](BETA.md)

The site, database, private bucket, Edge Function and scheduled job are deployed. Google sign-in is enabled. Check actual device notifications and live uploads on both phones.

## Daily focus, cheers and milestones

Today suggests one open task. Local deadlines come first, then voluntary plans and flexible goals with little time left. The reason can reflect a previous miss or the time you usually finish. Commit uses your recent completion times on the device. Pending proof and exceptions, overdue tasks and optional sessions skipped today are excluded. The planning notification sheet also shows the current suggestion. No additional push reminders are scheduled.

On Friends, **Send cheer** responds to a friend’s latest completed task for a goal. The sender’s account stores the goal ID, completion time, recipient and server timestamp. Only that recipient sees the cheer, on Today for 24 hours and in Friends for 30 days. The app refreshes when focused and every 30 seconds while visible. A sender can cheer each listed result once within that window, up to three times per friend in a rolling 24 hours. Older entries are pruned when the sender next cheers.

The optional weekly challenge rewards showing up on three distinct days from Sunday through Saturday. Insights shows six all-time badges based on recorded completions, best streak and active days. Approved proof counts on the submission date. Rest and excuses are neutral. Stakes never affect awards.

New users can start with an editable reading, walking or gym template. Signing is still required. Offline mode shows the last loaded view while the app remains open. Reconnection refreshes the account without replaying writes. Check your latest data before resubmitting after a network interruption.

## Goal modes

Every new goal defaults to **No money**. Proof, friend reviews, deadlines, exceptions and streaks still apply. These occurrences have a zero stake and never create wallet entries, even on a missed deadline. Today highlights the personal streak, daily commitments and optional weekly plans.

Choose **Virtual stake** on any goal to reserve virtual ILS per occurrence. Both modes can coexist. Today keeps the money summary while stakes are in play. Existing goals retain their terms, and edits start with the current mode. A signed change to future terms leaves already committed occurrences under their original rules.

## Signed goals and friends

Sign each new goal or replacement schedule by drawing in the confirmation dialog. The service validates the strokes and retains the timestamp only. This is a personal commitment gesture, not identity verification. No image or raw strokes are stored.

The goal menu supports pausing and resuming recurring schedules, editing future terms, ending future tasks, quitting immediately, and archiving or restoring finished goals. Only goals without occurrences or history can be deleted. Edits start tomorrow, or next Sunday if either schedule is flexible weekly. Prior tasks and reviews stay on the previous goal. Ending leaves existing tasks due. Quitting forfeits open stakes. Both require a reason and signature.

Each single-use friend invitation connects one additional friend. All connected friends see titles and progress across existing and future goals. Review details and ending explanations are restricted to assigned reviewers. Authors can also share proof with a group when checking in. Self-verified strict goals have no reviewers. The first approval resolves a request. A decline leaves it pending for the remaining reviewers until all decline or the request expires. Wallet balances and signatures are private. Friends refresh on focus and every 30 seconds while visible.

### Groups and check-ins

Friends brings together Feed, Groups, Replies and Reviews. A reusable group link lets people request access or join directly, according to the admin’s settings. Admins can set expiry and usage limits or revoke the link. Group membership alone does not create a direct friendship.

Choose which goals to share. Group posts default to progress only. Sharing evidence is a separate choice at check-in. A group selected for verification receives the proof for review. The submission fixes the audience and eligible reviewers, so later members cannot see old posts or approve older submissions. Likes and comments never settle a commitment.

Tap the heart to like a post, the count to see who liked it, or the comment button to open the full conversation. The feed previews the two most-liked comments. Private replies stay between the two participants and retain the original check-in as context.

Notifications cover join requests and outcomes, new check-ins, reactions, comments, private replies, cheers, reviews and goal endings. Check-ins shared to multiple groups alert each person once. Assigned reviewers receive a review request instead. Alerts omit message contents and proof. Open an alert for the relevant group, conversation or review. Mark all as read supports Undo.

Activity cards use the goal name and optional manually entered details. For example, distance and elapsed time produce a running pace. There is no sports sync or GPS tracking. See [beta rollout and checks](BETA.md) before publishing.


## Finalized architecture

- React, TypeScript, Vite, MUI, Inter and Lucide. Responsive installable web app on Vercel Hobby for personal, non-commercial testing. A future Capacitor app can reuse the UI and API.
- Supabase Free. Google OAuth through Supabase Auth, no passwords or email signup in Commit. Each account starts with an empty schedule, ₪500 virtual ILS, no demo history and real server time. Jerusalem timezone by default. Each user controls only their own account.
- PostgreSQL holds isolated, revisioned snapshots including the wallet ledger, plus invitation and notification records. Compare-and-swap prevents concurrent overwrites. A Supabase TypeScript Edge Function authenticates every request, runs the same scheduling and accounting rules as the local demo and returns only a limited review view to an accepted partner. Browsers cannot write balances or choose a reviewer identity. RLS and revoked client grants keep internal tables private.
- Private Supabase Storage for compressed photo evidence. No daily photo count limit. Each upload is compressed to at most 160 KiB. Ten per day for 90 days is about 141 MiB. Use a private bucket with a hard file limit and cleanup for resolved evidence. Pending evidence stays available while awaiting review. Text proof remains an option when creating goals.
- Scheduled reconciliation via Supabase Cron. Web Push with explicit permission, an in-app review queue and email fallback planned when a no-cost sender is available. No payments, paid AI, SMS, custom domain or paid infrastructure. Never auto-upgrade. Free service limits and pauses can interrupt service.
- Keep local demo data separate. Simulated AI, demo clock, role switching and wallet overrides are limited to the demo. No copying of demo goals or photos to the cloud.

## Development phases

| Phase | Scope | Exit check |
|---|---|---|
| 7 · Accounts and cloud | Google login, server clock, private database, fresh wallets, authoritative commands | Two Google accounts have separate durable data and cannot access each other's balances |
| 8 · Friends and proof | One-time link, explicit acceptance, private photo/text review, excuses and 24-hour extensions | Both users can submit and review in opposite directions. Duplicate decisions cannot settle twice |
| 9 · Automation | Scheduled settlement, deadline reminders, review and decision notifications, photo cleanup | Both phones receive test notifications with the app closed. Missed deadlines reconcile exactly once |
| 10 · Launch | HTTPS, PWA installation, permissions audit, mobile QA, free quota checks | Run the two-phone checklist in BETA.md before sending the invitation |

The sections below document the separate Phase 6 local demo. A local test pass does not establish that the hosted beta is live.

## Offline demo reference

The default and only supported virtual currency is ILS (₪). Values in fields named Cents represent integer agorot, with 100 agorot per shekel. Untagged local demo data keeps its numeric amounts and gains an ILS currency code on save. There is no foreign exchange conversion. Explicitly tagged foreign wallets are rejected until multi-currency support exists.

The offline demo does not send notifications or connect to the live project.

## Insights

Insights reads the existing saved data without changing the wallet, schedule or storage format. Choose 7, 30 (default), 90 days or all time. Days include today in the saved timezone. Open stakes and all-history streaks are independent of the range.

- Accepted proof counts on submission day. Misses count at the deadline or earlier forfeiture. Wallet entries retain their transaction dates. Raw success includes excuses in the denominator. Adjusted success divides completions by completions plus misses. An empty denominator displays a dash.
- Exception rate counts the share of resolved occurrences with at least one approved exception. Extensions are also counted by approval date. Open extensions remain unscored until resolved.
- One or more completions earn a show-up day even with misses. Pending proof holds a missed day open. Rest days and excuses preserve streaks. A missed day without a completion resets the run. Flexible goals earn a week for each full Sunday–Saturday target, assigned by the original scheduled week. Partial, excused and pending weeks preserve progress unless a session was missed. Other goals count consecutive scheduled completions. Friends see current and best counts.
- Dated financial totals use wallet entries in cents. Earlier known stakes and opening counters appear separately to avoid double counting. The seeded meditation counts in performance but has no separate release transaction.

## Run

`npm install`, then `npm run dev -- --port 5174 --strictPort`.

- `npm test`: 68 tests covering schedules, verification, wallet accounting, analytics and complete lifecycles.
- `npm run build`: TypeScript and production bundle.
- Tests use Node's TypeScript stripping (Node 22.6+).

Keep the same browser origin and port to retain local state. Main app: http://127.0.0.1:5174/. Review center: `#reviews`, also accessible from the header and Profile.

## Implemented verification

Photo and written evidence are submitted against individual funded occurrences before their effective deadline. Goal creation supports custom proof requirements and retains independently selected verification and strictness. Weekly goals expose each remaining occurrence/slot. Self-verification remains available only for goals configured for it.

Photos are saved as blobs in IndexedDB before evidence metadata is committed to localStorage. JPEG, PNG and WebP up to 8 MB and 40 megapixels are accepted after type-signature and image-decode validation. Previews and downloads load the saved local photo, including after refresh. Replaced/abandoned draft photos are cleaned up where possible; an abrupt browser crash can leave an unused blob. Photos never go to an external upload or AI service.

Simulated AI supports Accepted, Rejected, Inconclusive and Leave pending. The chosen POC verdict is explicit: it does not inspect the actual content or call any AI model. Pending AI evidence can be decided later by the Simulated AI review role.

Friend reviews use the assigned friend captured on the submission. Owner is a read-only overview; Friend: Alex and Friend: Sam see their assigned review queues. Evidence can be accepted or rejected with feedback. The engine rejects the wrong reviewer, incompatible AI/friend roles, duplicate decisions, late submissions, unfunded/resolved occurrences and self-verification bypasses. This is local role simulation, not authentication, remote accounts or invitations.

Rejected/inconclusive evidence permits a new submission before the effective deadline. History retains previous attempts, timestamps, feedback and photo references. A successful acceptance resolves one occurrence and releases its stake exactly once. Requests and submissions use stable operation references to prevent retry duplication.

## Deadlines and pending reviews

Timely completion evidence keeps its stake reserved while awaiting a decision, including after its deadline and beyond 48 hours. This preserves the original rule exempting valid completion evidence awaiting review from automatic review-window forfeiture. A later rejection/inconclusive result after the deadline forfeits the stake once. Rejection before the deadline leaves time to resubmit.

Exception requests must also arrive before the effective deadline. Pending exceptions hold funds until a friend decides or until 48 hours after that request's original deadline. Unanswered requests then expire and forfeit. Completion proof submitted before the deadline replaces a pending exception and retains its own review protection. Cancelling a goal closes pending reviews and forfeits unresolved stakes; pausing only stops future occurrences.

## Friend-approved excuses and extensions

The previously proposed defaults are now active in the local POC:

- Flexible: no predefined limit on approved exceptions.
- Balanced: two approved exceptions per goal per calendar month, in the goal's timezone. Pending requests reserve allowance. Rejection, cancellation and expiry do not consume an approval. The approval month determines the final monthly count.
- Strict: no excuses, extensions or exceptions.

An approved excuse marks only that occurrence `excused` and releases its stake without counting it completed or increasing protected-money totals. Excused stakes are shown separately in the wallet. Weekly completion segments count only completed occurrences.

An approved extension changes only that occurrence's deadline by 24 hours from its previous effective deadline; funds remain reserved. Other recurring occurrences and schedules are unchanged. If the requested new deadline has already passed, approval is blocked (rejection remains available). All approvals require the assigned friend role and are revalidated under the same serialized storage lock.

## Wallet and scheduling retained

Manual top-ups, a searchable/filterable ledger, running balances, reservations, releases and forfeitures are retained. Integer minor-unit amounts and ledger replay validate every save. A completion/excuse release transfers reserved funds to available; it is not income. Forfeiture removes the reserved stake from total funds without charging available funds twice. Newly available funds can fund unexpired waiting occurrences, with atomic weekly targets and earliest-deadline priority.

One-time/daily/specific weekdays/flexible weekly schedules, fixed/indefinite duration, timezone/DST handling, chronological catch-up, pause/resume/cancel and the demo clock remain functional. The default timezone is Asia/Jerusalem and weeks run Sunday–Saturday. Deadlines/review timeouts reconcile every 15 seconds while open, on focus/return, on reopening and before mutations. Nothing runs while the app is closed.

Fresh demos retain ₪425 available / ₪75 reserved / ₪35 at risk on Dec 28, 2026 at noon. Existing demos retain their actual clock, goals, occurrences and balances rather than resetting to defaults.

## Storage and migrations

Schema version is 4, still using `commit.engine.v2` as the stable key and Web Locks name. Version 2 states retain their labeled opening snapshot migration; version 3 states preserve their complete ledger and receive empty evidence/request collections. The original pre-verification JSON is retained under `commit.engine.v2.before-verification-v4` before the first v4 write. The earlier pre-wallet backup remains unchanged. Invalid or unsupported data is not overwritten.

Profile exports the current JSON engine state, ledger and evidence metadata. Photo bytes are in IndexedDB and are not included in that JSON; download individual saved photos when needed. There is no cloud sync or automatic cross-device photo recovery. Browser storage and Web Locks are required for writes. Failed saves do not publish unpersisted engine/wallet changes.

## Remaining scope

Real AI analysis, authentication, remote multi-user reviews, email/WhatsApp invitations, real payments, server/background execution, and goal-edit/versioning UI remain out of scope for this phase. The wallet outcome simulator remains a clearly labeled developer/demo bypass for testing only; normal use should go through configured verification.

The offline demo is separate from the hosted beta. See `VERIFICATION.md` for checks and tested accounting examples. The build passes with non-blocking MUI directive warnings and a bundle-size advisory.

## GitHub workflow

Use Node 24 and `npm ci`. Start work on a branch from the latest `main`. Push the branch and open a pull request. Review its diff and Vercel preview. The required **Verify Commit** check runs the Node tests, Deno function tests, TypeScript and the demo build on a standard Linux runner. Resolve review conversations and merge when checks pass.

Vercel previews use `VITE_LOCAL_DEMO=true` and browser-local data. Production uses only the Supabase URL and publishable client key from the production environment. The frontend deploys from `main`. Keep privileged credentials in Supabase. Never add secrets to Vite variables, issues, logs or PRs.

Database migrations and Edge Function deployments are separate release steps. For backend changes, review compatibility with the live client, deploy backward-compatible server changes first, and verify before merging the frontend. Revert frontend regressions with a new pull request. Do not replay existing migrations or assume reverting the frontend rolls back database changes.
