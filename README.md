# InternRadar

A local internship and job tracker for Node.js 24. The server only listens on the loopback address. Do not expose this build to the internet.

## Start

Run `npm.cmd ci` on a new checkout. Copy .env.example to .env only if .env does not exist. Set TINYFISH_API_KEY in .env, then run `npm.cmd start`. Open http://127.0.0.1:4173 and use Ctrl+C in the server terminal to stop it. Public feeds work without a key.

## Daily use

1. For a temporary search use a guest tab. Closing it ends the session. For saved history choose Sign in, then Create account before searching. Use a separate browser profile or sign out to switch users. Each account is local to this server. Earlier browser-only data can be imported into the guest tab for export.
2. My profile accepts skills, graduation year, degree, preferred roles, location, work mode, stipend, duration and interests. Pasted resume text is examined in this browser for known skills and discarded. Review the extracted list. Optional preferences change the score only when there is evidence. Conflicts with explicit graduation restrictions are separated. Dates, pay and eligibility extraction are heuristic. Check original requirements.
3. Discover searches public feeds and, if configured, TinySearch. Targets accepts up to ten names or HTTPS employer board links. Hybrid combines both. Use a board URL for precise targeting. A company name is a web query and may yield unrelated results. Search terms and targets can be sent to TinyFish.
4. Sources controls individual feeds, LinkedIn discovery and searches scoped to a specific site. Direct feeds include Remote OK, Remotive, Himalayas, Arbeitnow and the [Simplify internship](https://github.com/SimplifyJobs/Summer2027-Internships) and [graduate](https://github.com/SimplifyJobs/New-Grad-Positions) lists. These are partial listings. Greenhouse, Lever and Ashby provide employer feeds. Directory shortcuts and indexed leads have lower assurance.
5. Check sample rechecks up to ten listings from the current view. Verify checks an individual listing. Repeated checks for a board may share a request within 15 seconds. Open means present in an employer feed or a matching public hiring page with an apply control. Unsupported pages remain unverified. TinyFetch and optional read-only TinyAgent checks can consume credits. The app never applies for you.
6. Save relevant roles. Record stages, private notes, follow-ups and deadlines in Tracker. Send to peer shares the public link, company, title and message with another local username. The recipient can save it or dismiss it in Inbox. Insights compares outcomes and previews skill changes. Export the filtered view as CSV or JSON, or use ICS for known deadlines. Exports can contain private notes.
7. First-hour alerts are opt-in and use the last submitted search. Guest checks require a running tab. Account checks run in server memory every 15 minutes for up to 24 hours, until paused or the server restarts. Leave a signed-in tab open for browser notifications. Restart monitoring after changing preferences. Monitor calls may incur charges even when signed out. No email or external subscription is created. The 60-minute filter requires an explicit source timestamp. It cannot guarantee detection on LinkedIn or delayed feeds. Public feeds cache for 15 minutes to six hours and employer boards for ten minutes.

## TinyFish paid features

- For a six-hour email digest, sign in to InternRadar, select **6-hour digest**, enter your public search topic and choose **Start paid monitor**. Then open the named monitor in the [TinyFish dashboard](https://agent.tinyfish.ai/monitor). Enable email updates and **Email every run**, confirm the recipient and save. TinyFish manages email separately. Without this setting, creating the schedule alone does not activate email delivery.
- The cloud monitor searches the previous 360 minutes for up to ten indexed results every midnight, 6 AM, noon and 6 PM IST. The baseline and manual checks do not send email. The digest uses your topic, independently of the app's ranking and first-hour notifications. The schedule continues when the app is closed. Pause it in the app or dashboard before deleting local data. Charges are $0.005 per completed check plus applicable search charges.
- An interactive search can automatically check one eligible unverified hiring page. Use the checkbox to opt out. A database reservation limits automatic attempts to one per UTC day across the workspace even after restart. Manual checks require confirmation and are separate. Standard TinyAgent costs $0.016 per step without a fixed maximum. Background searches do not start TinyAgent. The app polls an accepted run by ID and reports uncertainty if the page cannot confirm that applications remain open.

## Maintenance and testing

### Cloudflare

The hosted project is named **fishyy**. With Cloudflare Wrangler authorized, run `npm.cmd run deploy:cloudflare`. Append `-- --dry-run` to bundle without publishing, or `-- --with-tinyfish` to upload the TinyFish key as a Worker secret. The deployment also stores a generated workspace access code as a Worker secret. Find the access code in the Git-ignored `.fishyy-access` file and share it privately with your peer if needed. The hosted tracker uses its own database and accounts. Existing local records stay in the local database.

- Run `npm.cmd test` for offline tests. Run `npm.cmd run test:browser` with Edge available on Windows and port 4186 free. It uses an isolated database and live public feeds.
- Run `npm.cmd run test:live` with a configured key and port 4187 free to check all modes and sample employer-board listings. This uses live requests. Results and availability vary. A matching feed entry cannot guarantee a successful application.
- Refresh [Fullerenes](https://github.com/codebreaker77/Fullerenes) using `npm.cmd run context:index`, then `npm.cmd run context -- "rank"`. The adapter handles .mjs files and targets 600 tokens. Use `npm.cmd run context:stats` to check coverage.
- SQLite stores profiles, inbox items and applications in .radar.sqlite. Passwords are salted and hashed. Anyone with filesystem access can read the other data. Keep the database and .env private. Stop the server before backing up SQLite. Sessions expire after 24 hours or on restart.
- GitHub Actions and Dependabot configuration is included. No remote repository or deployment is required for local use.
- For the bounty, demonstrate two distinct profiles, all modes, source failures and a random sample in guest mode. Check event eligibility separately. For acceptance, both users should rate relevance, ease, speed, reliability and overall usefulness from 1 to 5. Record actual results and target at least 4/5 on average.
