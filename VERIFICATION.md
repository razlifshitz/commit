# Automatic Google sign-in return · 30 December 2026

The beta build and 78 unit tests passed. Thirteen isolated Chrome cases against the deployed frontend passed using simulated Google, Supabase Auth and account responses. They cover both directions between the original and current production domains, normal popup completion, a direct write to the original tab without shared storage or messages, opener-only and channel-only delivery with isolated callback storage, queued delivery, freezing the initiating page until the callback window closes, opener isolation, cancellation, retry, popup blocking and desktop redirects. Successful cases checked one PKCE exchange, removal of the pending result, one remaining window and persistence after reload.

A simulated callback from the original beta domain to the new domain reproduced both waiting messages before the paired-origin change. Both directions then passed on the deployed build. A negative test confirmed that an unrelated opener received no messages and the temporary response was removed from the address bar.

An iOS 18.5 simulator launched the installed test app with a simulated provider. The direct launch test disabled BroadcastChannel, disabled opener postMessage, isolated callback storage and verified the presence of the opener. The server confirmed one PKCE exchange. XCTest checked that Today appeared without a Done button or address bar. A separate live check on the simulator reached Google’s account entry screen. The simulator tests used no personal credentials. The owner subsequently reported success, and the live project showed one recent iPhone session. The browser-only implementation was live at the time. The exact handoff path was not instrumented.

# Friends beta verification · 28 December 2026

73 tests passed. The production beta build and Deno type check passed, with the existing Vite bundle size advisory. A local PostgreSQL test verified one-time acceptance, expiry, self-invite prevention and denied direct client access. Command tests accepted 12 photo metadata submissions per person on a single day without a count limit.

Two separate test browser contexts used simulated identities and transport. The flow covered invitation, acceptance, goal creation, JPEG compression from a test icon, submission, friend review and release. The sample JPEG was 8,298 bytes. This did not test a real cloud upload.

Live checks passed for the HTTPS login page, unauthorized request rejection (401), disabled direct client grants, and the scheduled function (200). Google provider settings reported disabled. Live sign-in, two actual accounts, device push and uploaded evidence still need the checklist in BETA.md. Email fallback is unconfigured.

# Phase 6 · Lifecycle verification

All 66 automated tests passed. The production build passed. The main JavaScript bundle is 571.25 kB minified (175.01 kB gzip). Vite reports a size advisory.

## Isolated browser run

The test demo ran on a separate browser origin. No clock advances, new goals or balance changes were applied to the original demo.

| Step | Available | Reserved | Total |
|---|---:|---:|---:|
| Fresh demo | $425 | $75 | $500 |
| Create one-time guitar practice and reload | $420 | $80 | $500 |
| Confirm practice | $425 | $75 | $500 |
| Submit reading evidence and advance one day | $375 | $100 | $475 |
| Alex accepts the prior day's proof | $385 | $90 | $475 |
| Reserve three weekly stakes | $347.95 | $127.05 | $475 |
| Cancel weekly goal | $347.95 | $90 | $437.95 |
| Add $50 | $397.95 | $90 | $487.95 |

The rollover retained the pending reading review, forfeited the missed gym stake and opened three new tasks. After approval and reload, Insights showed 3 completions and 1 miss, 75% adjusted success and $15 in newly protected stakes. A $450 weekly reservation was blocked when only $385 was available. Cancelling three $12.35 stakes produced three distinct forfeiture records.

## Regression coverage

Seven new tests exercise end-to-end persistence, overlapping daily reviews, early weekly completion, stale cancellation amounts, extensions and excuses with simulated AI resubmission, and funding or cancelling unfunded tasks. Earlier tests cover time zones, strictness, review expiry, wallet accounting and analytics. Actual photo selection was checked in Phase 4. Phase 6 browser testing used written evidence.

## Responsive checks

Today, Goals, Create, Insights, Profile and Reviews fit at 320 and 1440 CSS pixels. Mobile creation, wallet, task actions and confirmation dialogs were exercised at 390 pixels. The main dashboard was checked at 390 and 1440 pixels. No browser errors were observed. These are browser viewport checks, not physical-device tests.

The saved demo retained $370 available and $90 reserved. Verification roles and money remain simulated. Data and photos stay in this browser. Deadlines catch up when the app reopens.

# Phase 5 · Analytics

All 59 tests passed, including seven analytics tests. Production build succeeded with a bundle size warning. Browser checks covered 390 × 844 and 1440 × 1000, period selection, expanded reading performance, and reload. Neither layout showed horizontal overflow. No browser errors appeared.

The existing demo showed 1 completed and 3 missed (25% adjusted success), $370 available and $90 reserved. The earlier $40 in known missed stakes is displayed separately from the dated ledger. No demo reset or clock advance was performed.

# Phase 4 verification

Verified December 28, 2026.

## Automated checks

`npm test`: 52 passed, 0 failed (17 scheduling/engine, 15 wallet, 20 verification tests).

Verification tests cover timely/past-deadline submissions; pending completion protection past 48 hours; acceptance after the deadline; wrong-reviewer rejection; self-verification restrictions; AI acceptance/rejection/inconclusive/resubmission; photo metadata validation and JSON persistence; duplicate operations; approved excuses without success/protected-money inflation; occurrence-only 24-hour extensions; 48-hour exception expiry; stale extension rejection; Strict restrictions; rejected requests; completion superseding pending excuses; Balanced quotas and pending quota reservations; calendar-month reset; Flexible repeated requests; cancellation closing reviews; weekly per-slot completion; post-deadline self-completion prevention; v3 migration preserving the ledger.

Existing financial tests include the 200-step mixed-operation invariant test. Ledger replay and cached balances remained consistent.

`npm run build`: TypeScript and Vite passed. Non-blocking MUI `use client` warnings and a 561.67 kB JavaScript bundle advisory remain.

## Browser verification (isolated origin, port 5177)

- Started from $425 available / $75 reserved / $500 total, with no submissions.
- Uploaded an internally generated 32px PNG test fixture through the actual file chooser. Type validation, image decode, IndexedDB save, preview and saved-photo download link worked.
- Submitted the gym photo with explicit Pending simulated-AI outcome. Refresh retained the submission, pending-review count and photo preview.
- Switched from read-only Owner to Simulated AI and accepted it: gym stake released once, available $450 / reserved $50 / total $500 / protected $265.
- Submitted written reading proof to Alex. Switched to Friend: Alex, rejected it with feedback, and saw that feedback on the goal card without a release.
- Requested and approved a reading extension: deadline moved from Dec 28 at 23:00 to Dec 29 at 23:00, keeping $10 reserved and total unchanged.
- Requested and approved an excuse for that occurrence: available became $460 / reserved $40 / total $500; protected stayed $265; the card was labeled EXCUSED — NOT COMPLETED.
- Submitted the future one-time project's text evidence and had Alex accept it: available $500 / reserved $0 / total $500 / protected $305. The $10 excuse did not count toward protected money. Refresh retained outcomes and history.
- Owner review history showed the photo acceptance, text rejection, friend acceptance, approved extension and approved excuse. Evidence and request histories remained distinct.
- Review history widths checked at 390px and 1440px; document width equaled viewport width. Screenshots saved. Browser error log was empty.

The file chooser was slow but completed successfully. No external upload or AI service was called. The fixture is a test image, not a real gym photo or a recovered original design asset.

## Main-instance preservation

Port 5174 migrated the saved Phase 3 data to v4 without injecting test submissions or resetting balances. Existing main-instance figures remained $370 available / $90 reserved / $460 total, with its already-advanced Dec 29 demo clock. Fresh seed defaults are unchanged. The pre-verification JSON backup is written before the first v4 commit. The main review center had no fabricated review records.

Main review center also passed the 390px width check with no browser errors. The test tab/server were closed; the main preview remains available.

## Limits

Friend roles are local simulations, not remote authenticated users. AI verdicts are explicitly selected simulation outcomes, not content analysis. Completion evidence pending review is deliberately exempt from the exception-review timeout. Pending exception requests expire after 48 hours from their effective deadline; an already-passed requested extension cannot be approved. Photo bytes stay in IndexedDB and are not embedded in JSON exports. Real invitations, cloud sync, advanced calculated analytics and real payments remain out of scope.

## 2026-12-30 · Multi-friend reviews and notifications

The four-profile test used real Chrome Web Push subscriptions, Google push delivery, the Commit service worker, the Deno function, PostgREST and a temporary PostgreSQL 17 database with the project migrations. Google identities and photo storage were simulated, and the scheduled job was invoked directly. No test data was added to the hosted accounts.

- Three accepted invites connected one owner to two reviewers and an observer. Each profile received its own test notification. Forced expiry of one subscription exercised browser renewal.
- Both selected reviewers received a review alert and could open the submitted photo. The observer could see progress but could neither retrieve the photo nor decide. Repeating the scheduled check did not duplicate the review alerts.
- One decline kept the request pending. The other approval released ₪25 once and triggered the owner's decision notification. Both reviewers received a goal-ending notification. The observer received neither the alert nor the explanation.
- Two declines allowed resubmission. Concurrent approval attempts on the new submission settled once. Extension, excuse, restored balance and a 30-minute reminder passed.
- All 78 automated tests, beta build and Deno check passed. Confirmed the tested build at both hosted URLs and anonymous request rejection. The live scheduler responded successfully. No production device was subscribed at verification time, so actual phone delivery remains unverified.
