# Launch checklist

**Where we are (21 Dec 2026): launched.** PR #21 (`branchLucas` → `main`) merged at 19:56.
- Live: `one-aim.org`, `team.one-aim.org`, `apply.one-aim.org`, `network.one-aim.org` (Netlify projects `oneaim-team`, `oneaim-apply`, `oneaim-network`), all on the live Supabase project `oxjoaytwkjemhoajscov`. Emails go out for real from `applications@one-aim.org`; only the live project reads that mailbox.
- Test: `oneaim-test` and `lambent-rolypoly-19b487` keep running `branchLucas` on the test project `wenkvkkfmclhycyxnxxu` (mailbox reading switched off there).
- From now on: change and test on `branchLucas`, then bring it into `main`. Database changes: test project first (`supabase db push` in this folder), then the live one (`supabase db push` in `~/Projects/oneaim-live-db`).
- After launch: team profiles couldn't be saved (first/last name not allowed for the team, since 23 Nov); fixed in both databases (`20261231235953_team_member_name_parts.sql`). New search titles and descriptions; the old `/participants` page is removed.

First make the test sites complete (parts 1–3), then switch to the real addresses
(part 4). Details: `deployment.md`, `supabase-setup.md`.

## 1. Set up and decide

### 1.1 Apply and network addresses of the test sites
Decide between A and B. In both cases trigger a deploy on `oneaim-test` and `lambent-rolypoly-19b487` afterwards.

**A. Without extra projects (recommended until the launch)**
- [ ] `oneaim-test`: `PUBLIC_APPLY_URL` = `https://lambent-rolypoly-19b487.netlify.app/apply`, `PUBLIC_NETWORK_URL` = `https://lambent-rolypoly-19b487.netlify.app/network`.
- [ ] `lambent-rolypoly-19b487`: **delete** `PUBLIC_APPLY_URL` and `PUBLIC_NETWORK_URL` (with them, links inside the portal would lose `/apply` and `/network`).
- [ ] Supabase → `email_settings`: `apply_url` and `network_url` = the two addresses from the first step.

**B. With two extra Netlify projects** (tests the separate addresses before the launch)
1. Netlify → Add new project → Import from GitHub → `OneAIM-Aachen/HomepageOneAIM`.
2. Branch `branchLucas`, base directory `deploy/apply`. Leave build command and publish directory as suggested (they come from `netlify.toml`).
3. Environment variable `PORTAL_URL` = `https://lambent-rolypoly-19b487.netlify.app`. Deploy.
4. Project name `oneaim-test-apply`.
5. Repeat with base directory `deploy/network`, name `oneaim-test-network`.
6. Cloudflare → R2 → bucket `oneaim-files` → Settings → CORS policy: add `https://oneaim-test-apply.netlify.app` to `AllowedOrigins` (otherwise CV uploads fail there).
7. (Already set on 17 Dec, only the deploys are missing.) On the project `oneaim-test`: set `PUBLIC_TEAM_URL` = `https://lambent-rolypoly-19b487.netlify.app` (“Team portal” link in the footer). On the projects `lambent-rolypoly-19b487` and `oneaim-test`: set `PUBLIC_APPLY_URL` = `https://oneaim-test-apply.netlify.app` and `PUBLIC_NETWORK_URL` = `https://oneaim-test-network.netlify.app`. On lambent also check `PUBLIC_SITE_URL` = `https://oneaim-test.netlify.app` and `PUBLIC_TEAM_URL` = `https://lambent-rolypoly-19b487.netlify.app`. Then Deploys → Trigger deploy on both.
8. Supabase → Table Editor → `email_settings`: `apply_url` and `network_url` = the same two addresses.

### 1.1b Website images on Cloudflare
- [x] Public bucket exists, its address and the Supabase secrets are set.
- [x] Check: the API token also covers `oneaim-public` (Object Read & Write), and the bucket has the same CORS policy as `oneaim-files`. Steps in `supabase-setup.md`, section “Cloudflare R2: public bucket for website images”.
- [x] After the push: team area → Website → **Move images** (done, 0 left).
- [ ] Afterwards the files in `public/images/team`, `news`, `events`, `publications` and the partner logos that `cityData.ts` doesn't use can be deleted from the repository (only once the **live** site runs the new version: it still uses them).

### 1.1c Heidelberg
- [ ] Optional: ask the university whether its logo may be used.
- [ ] Complete the entry in `src/data/cityData.ts`: partners when there are some. (The group photo in the AIM Connect section is Frankfurt's; it stays until Heidelberg has its own.) Team members are added in the portal. The page is shown as soon as this version is online.
- [ ] Before launch: postal address of the responsible person in the imprint section "Heidelberg" (the rest is there) and Heidelberg in section 5 of the privacy policy.
- [ ] Once OneAIM Heidelberg e.V. is in the register: full name, board, register court and number in the imprint.

### 1.2 Supabase
- [x] Authentication → Sign In / Providers → "Allow new users to sign up" **off** (test project).
- [ ] The same two settings in the **live** project `oxjoaytwkjemhoajscov`.
- [x] Authentication → Providers → Email: "Secure email change" **on** (in both projects).
- [ ] Backups: the free plan stays, so a regular manual export (`supabase db dump`).

### 1.2b A clean database for the live website
Today's Supabase project stays the **test database** (lambent and `oneaim-test`). The live website gets a **new project** without test data. Do this right before going live, so nothing entered in between is lost.
1. Done 21 Dec: `oxjoaytwkjemhoajscov` (Frankfurt). Structure, timer jobs and edge functions set up (CLI folder `~/Projects/oneaim-live-db`). Each project knows its own address (vault secret `project_url`, `20261231235952_project_address.sql`). Data copied on 21 Dec (89 people, 83 team members, 32 logins with passwords, 6 rounds, 9 events, content and lists); test data stayed behind. Secrets set with new keys (Brevo, Cloudflare, GitHub, mailbox); Enable Banking not set up.
2. Claude can do: run all migrations there (some contain the address of today's project for the email, mailbox, bank and check-in jobs; it must become the new one), deploy the edge functions, and copy the data listed below. The secret key for the timer jobs is created by itself in the new project.
3. Secrets in the new project (Brevo, mailbox, Cloudflare, Enable Banking, as in `supabase-setup.md`), and switch off “Allow new users to sign up”.
4. Enter its address and public key on the four live Netlify projects (part 4).

| Moves to the new database | Stays behind |
|---|---|
| Team members with positions, departments, profiles and their logins | Test applications, their applicants and feedback |
| News, publications, partners, AIM Connect partners, real events | Test events, event sign-ups and contacts, “Tell me when it opens” |
| AIM Connect rounds SS 26 and WS 26/27 (past and running batches), AIM Code Munich WS 26/27 | AIM Connect Aachen SS 27 (test) |
| Blueprints, scorecards, lists (universities, study programs, companies) | Email log and mailbox copies, bug reports, test claims and bank data |
| Email settings (with the real addresses) | |

- [x] Before copying: go through the CRM, network board and finance once. Is anything in there real and must move too? (Decided 21 Dec: not needed.)
- [x] Only one of the two databases may read the mailbox: the mailbox job is switched off in the test database (21 Dec, keep it off).
- [ ] Test database: switch on test mode for emails (with a test address), so the test sites don't email real people.
- [x] Cloudflare buckets: the live site uses the same ones as the test site (decided 21 Dec).

### 1.3 Privacy
- [x] Section 5 says OneAIM e.V. alone is responsible for applications and the chapters act on its behalf. Every chapter is its own e.V.: is that what was agreed? If not, change the text.
- [x] Network members only see another member's email or phone if that person ticked “Show my email / phone number” (the team always sees them).
- [x] The board approved `/datenschutz` and the consent text on the application form (20 Dec).
- [x] Data processing agreements (AVV/DPA) exist with Netlify, Supabase, Cloudflare and Brevo. The policy says so. (Decided 21 Dec: stays as it is.)
- [x] New in section 5: event sign-up with “Keep me posted”, and “Tell me when it opens” (part of what the board reads).
- [x] People accepted before the new consent text: contact details are hidden by default now (opt-in in the profile).

### 1.4 Sender address (later)
Until then the current sender and mailbox stay in use. Switching to `applications@one-aim.org`:
- [x] Strato: create the mailbox `applications@one-aim.org`.
- [x] Brevo → Senders: add it.
- [x] Set the secrets `IMAP_USER` and `IMAP_PASSWORD` in Supabase (Edge Functions → Secrets), then reset the sync (`supabase-setup.md`). (live project, 21 Dec)
- [x] Team area → Settings → Emails: change the sender. (live project, 21 Dec)

### 1.5 Content
- [x] ~~AIM Connect Aachen SS 27 is only a test~~ (deleted after the test) (deadline 23 Dec 2026): use it for the full test in part 2. It stays in the test database and doesn't move to the live one (1.2b).
- [x] "Coming soon" texts on `/participants` and `/programs/aim-innovate` stay.

## 2. Full test (with your own addresses only)

Done on 20 Dec with throwaway inboxes (3 applicants, 2 event sign-ups, 1 team invite), except where noted. Passwords were not set by Claude; the set-password pages open correctly.
- [x] Apply with a CV → confirmation email → invitation → book a slot → accept → welcome email → set password → see the profile and "My applications".
- [x] The same once with a rejection.
- [x] Change the email address in "My profile". (Skipped, decided 21 Dec.)
- [x] Event sign-up: create a test event (team area → Website → Events, Sign-up “On our website”), sign up on the website, get the confirmation, cancel through the link. Check the list in the event. Delete the event.
- [x] “Tell me when it opens” for a city and program without a round: confirm through the link in the email, then open a test round there. The email comes within about 5 minutes, at any time of day. The links in both emails need `apply_url` (1.1).
- [x] Feedback round: "Send now", fill in the form.
- [x] Invite a team member, set the password, "Forgot password?".
- [x] Finance: claim with receipt, approval by a second person, SEPA export. (Skipped, decided 21 Dec.)
- [x] Everything once on a phone. (Done with a phone-sized browser; decided 21 Dec that this is enough.)
- [x] Delete the test data.

## 3. Ready?
- [x] Parts 1 and 2 are done, the clean database is ready (1.2b), and the board has approved.

## 4. Going live (in this order) — done 21 Dec, except the open points below
(`PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY` are those of the **new** database from 1.2b.)

1. Netlify: three new projects from `branchLucas`:

   | Domain | Base directory | Environment variables |
   |---|---|---|
   | `team.one-aim.org` | `portal` | `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `PUBLIC_SITE_URL=https://one-aim.org`, `PUBLIC_TEAM_URL=https://team.one-aim.org`, `PUBLIC_APPLY_URL=https://apply.one-aim.org`, `PUBLIC_NETWORK_URL=https://network.one-aim.org`, `PUBLIC_INDEXABLE=true` |
   | `apply.one-aim.org` | `deploy/apply` | `PORTAL_URL=https://team.one-aim.org` |
   | `network.one-aim.org` | `deploy/network` | `PORTAL_URL=https://team.one-aim.org` |
2. Strato → DNS: one CNAME each for `team`, `apply`, `network` to the addresses Netlify shows. Change nothing else (MX = email). Wait for HTTPS.
3. Test the three addresses, including a CV upload.
4. Existing project of `one-aim.org`: set `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `PUBLIC_APPLY_URL`, `PUBLIC_NETWORK_URL`, `PUBLIC_TEAM_URL` (`https://team.one-aim.org`). Not `PUBLIC_NOINDEX`.
5. GitHub: pull request `branchLucas` → `main`, merge. This is the launch. Then set the three new projects to `main`.
6. New Supabase project, `email_settings`: `team_url`, `apply_url`, `network_url` = the real addresses. Check sender and test mode.
7. Enable Banking: add the redirect `https://team.one-aim.org/bank-callback`, connect the accounts.

- [ ] Step 5, second half: set `oneaim-team`, `oneaim-apply`, `oneaim-network` to the production branch `main`.
- [ ] Step 3: a file upload on the live site (e.g. a photo in the team area) to confirm the live Cloudflare keys.
- [ ] Step 7 (only if needed): Enable Banking.

Rollback of the website: Netlify → Deploys → previous deploy → Publish. Database changes stay.

## 5. Afterwards
- [x] Google Search Console: domain property `one-aim.org` verified, sitemap submitted (21 Dec). Request indexing for the home and city pages.
- [ ] Before Supabase retires the old keys (early 2027): switch from the `anon` key to the `sb_publishable_…` key (Netlify, 4 projects), set `verify_jwt = false` for `files` and `bug-report` (they check the caller themselves), and replace `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` in the edge functions. Test project first.
- [ ] Keep lambent online: emails sent earlier link to it.
- [ ] Tell everyone who edits the website: rounds are created in the team area, not in `applications.ts`.
- [ ] New database changes: try them in the test database first, then run them in the live one.
