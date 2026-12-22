# Supabase setup (team portal)

The database lives in `supabase/migrations/`:

| File | What |
|---|---|
| `…180000_core_schema.sql` | Tables: team accounts, tags, blueprints, applications, interview slots, people (network), submissions, comments, status history, email log |
| `…180100_security.sql` | Access rules (RLS) and the functions the public apply site may call |
| `…180200_storage.sql` | File buckets: `application-files` (private: CVs, uploads), `public-images` (header images) |
| `…180300_reference_data.sql` | Programs, locations, semesters, 4 starter blueprints (the imported Tally rounds are removed again later) |
| `…200000_revoke_anon_functions.sql` | Removes Supabase's automatic public access to team-only functions |
| `…210000_email_settings.sql` | Email settings (sender, test mode, limit) |
| `…210100_email_trigger.sql` | Starts the email sender automatically (trigger + every 2 min) |
| `…090000/090100_…interview…` | Interview confirmation email, meeting links, invite guard |
| `…120000/120100_…mailbox.sql` | Incoming emails (mailbox sync), team replies, threading |
| `…180000_email_name_and_slot_rules.sql` | Same email + different name is refused; no interview slots in the past |
| `…190000_remove_external_forms.sql` | Removes external forms (Tally): every application uses our own form |
| `20261029100000_team_members.sql` | Personal team accounts, team profiles (linked to the network person), departments for the organigram |
| `20261029120000_team_profiles_without_login.sql` | Profiles without login; import of the website team |
| `20261030120000_review_workflow.sql` | Interviewers per slot, reviewers per applicant, notes with stage, scorecards (templates + per application, one sheet per member and stage) |
| `20261029220000_network_site.sql` | Network site (/network): logins for everyone in the network, directory/profile functions, welcome email when someone is accepted |
| `20261029160000_team_history_alumni_checkins.sql` | Position history, alumni, yearly "still active?" check (pg_cron daily → team-accounts `checkins`) |
| `20261030190100_participant_feedback.sql` | Feedback forms (blueprints of kind `feedback`), personal token per participant (`submissions.feedback_token`), pg_cron job `send-due-feedback` (every 5 minutes) |
| `20261030200000_feedback_rounds.sql` | Several feedbacks per application (`feedback_forms`: name, form copy, email text, send time), answers in `feedback_responses`, `email_log.feedback_id`; only accepted / confirmed participants get the link `/apply/feedback?t=<token>&f=<feedback id>` |
| `20261114100000_bank_connections.sql` | Bank access per city (Enable Banking, read-only): provider keys as Supabase secrets (see “Secrets” below), connection and transactions per city, `is_finance()` (presidents, co-presidents, Finance & Legal lead of the city), pg_cron job `bank-sync` 4× a day → edge function `bank` |
| `20261114120000_member_bank_accounts.sql` | Saved IBANs of team members for reimbursements: visible to the member and the finance people of their city |
| `20261114140000_claims.sql` (+ `…150000`, `…160000`) | Reimbursement claims: members submit with a receipt (private bucket `finance-receipts`, folder per city: `<city>/<member>/<uuid>/<file>`); finance of the city approves / asks / rejects (`claim_decide`, never their own claim) and marks paid; members delete until approved. No emails |
| `20261114170000_r2_files.sql` | Files on Cloudflare R2: keys as Supabase secrets (see “Secrets” below), `can_read_file` / `can_delete_file`; stored locations `r2:uploads/<application>/…` and `r2:receipts/<city>/<year of the payment>/<file name>` (uploader in `file_uploads`, `-2`, `-3` … when a name exists; `20261115100000_simple_receipt_paths.sql`); edge function `files` signs upload/download links and moves existing files from Supabase Storage |
| `20261115110000_remove_profile_value.sql` | “Deny” for values entered via “Other” (Settings → lists): removes the value from all profiles |
| `20261115120000_research_groups_papers.sql` (+ `…130000` rename to publications) | Research groups (managed list like companies: name, institution, aliases; `people.research_groups` = [{group, role, from, to}]) and `people.publications` = [{title, year, url}]: optional form fields, saved to the profile, shown and editable on the network site |
| `20261217120000_website_content.sql`, `…121000_…import.sql`, `…122000_…departments…sql` | Main website content: tables `website_news`, `website_publications`, `website_events`, `website_partners`, `team_members.on_website`, public read function `website_content()`; one-time import from the former files |
| `20261220100000_signup_emails_enum.sql`, `…110000_event_signups_and_alerts.sql` | Event sign-up (`event_signups`) and “Tell me when it opens” (`round_alerts`): public functions, emails, spam limits, automatic deletion. Cron jobs `send-round-alerts` and `clean-up-signups` |
| `20261224100000_connect_batches.sql` | AIM Connect batches on the city pages: partners per semester and program date (`website_batch_partners`), SS 26 and WS 26/27 as closed rounds. Upcoming, current and past follow from the program dates (`getProgramPhase()` in `src/data/applications.ts`) |
| `20261223100000_event_contacts.sql` | “Keep me posted about other OneAIM programs and events in my city” in the event sign-up: `event_contacts` (one entry per email and city, counts after the click in the confirmation email), shown in the CRM, unsubscribe link in every group email, `people.no_group_emails` for applicants who unsubscribe |

## Who can do what

- **Team** = a logged-in user with a row in `team_members` (personal account). All members have the same rights: full access to everything, incl. all CVs, and they can invite and remove members.
  - Accounts are created only by invitation (Team overview → "Invite member", edge function `team-accounts`). The email (via Brevo) links to the team area's `/welcome`, where the person sets their password. "Forgot password?" works the same way.
  - Every member is linked to the network person (`people`) with the same email; same email under a different name is refused. Universities, study programs, phone and LinkedIn live on that person.
  - Only `status = 'active'` members have access. Alumni keep profile and position history (`team_member_roles`) but can't sign in.
  - Yearly check: one year after the email is added (and a year after every "yes"), team-accounts emails a link to the team area's `/checkin`; "no" makes the member alumni. One reminder after 14 days; without an answer within one month they become alumni anyway (`expire_team_checkins()`, pg_cron daily).
  - The old city logins (`team_accounts`) stop working once the first personal account has set its password, except logins marked `keep_active` (`aachen@one-aim.org`).
- **Participants** (feedback): the public page `/apply/feedback?t=<token>` only calls `get_feedback()` and `submit_feedback()`. They work for accepted / confirmed participants of that application, once per person and feedback.
- **Network members** (network site `/network`): everyone accepted after a selection (screening / interview), plus team and team alumni. Their logins (`network_accounts`) have no table access and are not team (`is_team()` is false). They only call `network_directory()`, `network_me()` and `network_update_me()`, which return the network profile fields (contact, studies, OneAIM programs/events, team history) and nothing else. Accepting someone queues a welcome email with a set-password link (`network_invites`, sent by team-accounts `network_queue`).
- **Applicants / public** have no table access at all. They can only:
  - `published_applications()`: list published rounds (also used by one-aim.org)
  - `submit_application(id, answers, consent)`: checks the form, consent and duplicates, creates/updates the person, queues the confirmation email
  - upload files into the folder of an **open** application (never read them)
  - `get_booking(token)` / `book_slot(token, slot)`: interview booking via the secret link
- Team decisions go through `decide(ids, 'invite' | 'accept' | 'reject' | 'reset')`, which checks the pipeline step, logs the history and queues the email.

## One-time setup

There are two projects, and both get the same migrations and edge functions (test first):

- **Test:** OneAIM Website, ref `wenkvkkfmclhycyxnxxu`, region West EU (Ireland), since 25 Oct 2026.
- **Live** (since the launch on 21 Dec 2026): ref `oxjoaytwkjemhoajscov`, region Frankfurt.

The live project was set up following part 4 of `launch-checklist.md`; for the test project
steps 1–3 below are done and all migrations are pushed.

1. **Create the project** on supabase.com in an EU region, strong database password (keep it in your password manager).
2. **Log in and link the CLI** (in the repo folder; you type the token/password yourself):

   ```bash
   supabase login
   ```

   ```bash
   supabase link --project-ref <your-project-ref>
   ```

   The project ref is the part of the project URL after `/project/`.
3. **Push the migrations:**

   ```bash
   supabase db push
   ```

4. **Turn off public sign-ups:** Dashboard → Authentication → Sign In / Providers → Email → disable "Allow new users to sign up". Only the team accounts may exist.
5. **(Historic) city accounts** – only needed to invite the first personal accounts: Dashboard → Authentication → Users → "Add user" → "Create new user", once per city
   (e.g. `aachen@one-aim.org`), with a strong password and "Auto confirm user" on.
6. **Mark them as team accounts:** Dashboard → SQL Editor:

   ```sql
   insert into public.team_accounts (user_id, city)
   select id, case email
     when 'munich@one-aim.org'    then 'Munich'
     when 'aachen@one-aim.org'    then 'Aachen'
     when 'frankfurt@one-aim.org' then 'Frankfurt'
   end
   from auth.users
   where email in ('munich@one-aim.org', 'aachen@one-aim.org', 'frankfurt@one-aim.org');
   ```

## Emails (Brevo)

- Queued emails (`email_log`) are sent by the edge function `supabase/functions/send-emails`,
  started right after new emails are queued (trigger) and every 2 minutes (pg_cron, retries).
- Sender, test mode, test inbox, link base URL and daily limit: team area → Settings → Emails
  (table `email_settings`). Test mode is on by default; without a test inbox nothing is sent.
- One-time setup:
  1. Brevo account; domain `one-aim.org` authenticated (DNS records at Strato); sender
     `aachen@one-aim.org` (later `applications@one-aim.org`) added in Brevo.
  2. Brevo API key stored as a function secret (you type the key yourself):

     ```bash
     supabase secrets set BREVO_API_KEY=your-key-here
     ```

  3. Deploy changes to the function with:

     ```bash
     supabase functions deploy send-emails --use-api
     ```

- Going live: set the sender to `applications@one-aim.org`, link base to `https://one-aim.org`,
  switch test mode off.

## Mailbox (incoming emails)

- The edge function `supabase/functions/sync-mailbox` reads the inbox of the sender account via IMAP
  every 2 minutes (pg_cron) and on "Sync now" (team area → Emails). The first sync reads the last
  90 days (`mailbox_state.sync_since`).
- Matching: replies to our emails → exact application (Message-ID); otherwise by sender address →
  person (if they have one application, that one). The team can link emails manually.
- Team replies from the portal are sent via Brevo with In-Reply-To/References, so they stay in the
  applicant's thread.
- One-time setup (you type the mailbox password yourself):

  ```bash
  supabase secrets set IMAP_USER=aachen@one-aim.org IMAP_PASSWORD=your-mailbox-password
  ```

  `IMAP_HOST` defaults to `imap.strato.de`. When switching to `applications@one-aim.org`, set
  `IMAP_USER`/`IMAP_PASSWORD` again and reset the sync in the SQL editor:
  `update public.mailbox_state set uid_validity = null, last_uid = 0;`

## Later steps

- Spam protection for the public form (e.g. Cloudflare Turnstile).

## Secrets (Enable Banking, Cloudflare R2)

Set in the Supabase dashboard: project → **Edge Functions → Secrets** (or
`supabase secrets set NAME=value` in a terminal). Never commit them or paste
them into chats. The table rows from `…170000`/`…100000` were replaced by
these secrets (`20261114180000_keys_as_secrets.sql`).

| Secret | Used by | Value |
|---|---|---|
| `R2_ACCOUNT_ID` | `files` | Cloudflare account ID (32 characters, R2 overview → Account Details) |
| `R2_ACCESS_KEY_ID` | `files` | Access Key ID of an R2 API token with “Object Read & Write” for the bucket |
| `R2_SECRET_ACCESS_KEY` | `files` | Secret Access Key of that token |
| `R2_BUCKET` | `files` | Bucket name, e.g. `oneaim-files` |
| `R2_JURISDICTION` | `files` | `eu` (bucket created with jurisdiction European Union) or `default` |
| `R2_PUBLIC_BUCKET` | `files` | Public bucket with the website's images, e.g. `oneaim-public` |
| `R2_PUBLIC_URL` | `files` | Its public address, `https://pub-….r2.dev`. The same address goes into `MEDIA_ORIGIN` in `src/data/media.ts` |
| `ENABLE_BANKING_APP_ID` | `bank` | Application ID from the Enable Banking control panel |
| `ENABLE_BANKING_PRIVATE_KEY` | `bank` | Content of the application's private key `.pem` (line breaks may be written as `\n`) |

Without the R2 secrets, uploads keep going to Supabase Storage. Without the
Enable Banking secrets, “Connect bank account” isn't available.

### Cloudflare R2 bucket

1. R2 → **Create bucket**, location **Jurisdiction: European Union (EU)**, private.
2. Bucket → **Settings → CORS policy**:

```json
[
  {
    "AllowedOrigins": ["http://localhost:4400", "https://lambent-rolypoly-19b487.netlify.app", "https://one-aim.org", "https://*.one-aim.org"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

   `https://*.one-aim.org` covers all subdomains (team., apply., www., …; tested 15 Nov 2026),
   the main domain needs its own entry. Paths don't matter (one-aim.org/… is covered).
3. R2 → **Manage API tokens → Create API token**: Object Read & Write, this bucket only.
4. Set the five `R2_…` secrets. Check: edge function `files`, action `check` (finance login),
   writes, reads and deletes a test file.
5. Existing files: action `migrate` (finance login, repeat until `remaining` is 0) copies
   them from Supabase Storage to R2, updates their locations and removes the originals.

### Enable Banking

Application in the **production** environment, redirect URLs
`http://localhost:4400/bank-callback` and
`https://lambent-rolypoly-19b487.netlify.app/bank-callback` (later the real
domain), “Activate by linking accounts” (restricted mode: only the linked
OneAIM accounts can be read). Then set the two `ENABLE_BANKING_…` secrets.

### Cloudflare R2: public bucket for website images

Everything in this bucket can be seen by anyone who has the address. CVs and receipts
never go here.

Folders: `team/<city>/`, `news/<year>/`, `events/<year>/`, `publications/`, `applications/`,
`partners/` and `partners/aim-connect/<semester>/<city>/` for the partners of the batches.

1. R2 → **Create bucket**: name `oneaim-public`, **Jurisdiction: European Union (EU)**.
2. Bucket → Settings → **Public Development URL** → Enable. Copy the address (`https://pub-….r2.dev`).
3. Bucket → Settings → **CORS policy**: the same text as for `oneaim-files`.
4. R2 → Manage API tokens → edit the existing token: add the bucket `oneaim-public` (Object Read & Write).
5. Supabase → Edge Functions → Secrets: `R2_PUBLIC_BUCKET` = `oneaim-public`, `R2_PUBLIC_URL` = the address.
6. Put the address into `MEDIA_ORIGIN` in `src/data/media.ts` and deploy the main website.
7. Team area → Website → **Move images** (copies all existing images once and sorts them into folders).

Visitors load the images from the website itself (`/media/…`), which keeps copies of them.
