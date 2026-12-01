# Facilities Safety Desk

Team A's class project for MSAI 5563 AI Studio I. A facilities department uses it to report incidents and near misses, review them, and look up safety rules with citations. The incident reports in the app are made up. The assistant's documents are real: two public regulations, and Lipscomb's own policy documents, which a Safety manager uploads in the Source library.

Production: https://facilities-safety-desk.vercel.app

## What the app does

| Area | What it does |
| --- | --- |
| Sign-in | Email and password for approved accounts only. No public sign-up. An authenticator app option (MFA) is built but switched off in this version. |
| New report | A guided incident form with the validation rules from `docs/spec.md`. |
| Incident register | Search, filter, export to CSV, and change a report's status. |
| Safety insights | Charts and tables over the reports, plus assistant question statistics. |
| Import incidents | CSV upload with a preview, row-level errors and duplicate detection. |
| Source library | The documents the assistant may cite. Administrators upload, activate and retire versions. |
| Safety assistant | Answers from the active sources only, with the passage and citation shown. |
| Team access | Administrators create accounts, change roles, disable accounts and issue recovery links. |

## Roles

| Capability | Employee | Safety manager / admin |
| --- | --- | --- |
| Sign in, change own password | Yes | Yes |
| Submit a report and use the assistant | Yes | Yes |
| Read and export reports | Own reports only | All reports |
| Change a report's status | No | Yes |
| Import CSV, view insights and question statistics | No | Yes |
| Manage sources and accounts, view the audit log | No | Yes |

MFA is switched off. The option does not appear, and it cannot be turned on from the app. It stays off as long as the setting `AUTH_MFA_ENABLED` is not added, and the deployment guide says not to add it. Plain sign-in comes first, as discussed in class on November 5.

The server enforces these rules on every request. The role names follow the team survey and still need team agreement.

## Run it on your computer

You need Git and Node.js 24, the version this was verified on. Install Node.js 24 from nodejs.org (pick the 24 line, not the newest) and check with `node -v` that it starts with `v24`. On Windows, leave "Tools for native modules" unticked. No database install is needed; the launcher starts its own.

Type the commands in a terminal: PowerShell or Command Prompt on Windows, Terminal on a Mac. On Windows, use a normal terminal, not "Run as administrator": PostgreSQL refuses to start under an administrator account. If PowerShell says "running scripts is disabled", type `npm.cmd` instead of `npm` (for example `npm.cmd ci`), or use Command Prompt.

The first time, get a copy of the repository:

```powershell
git clone https://github.com/cecavin42/facilities-safety-desk.git
cd facilities-safety-desk
```

If you already have a copy, use it: open a new terminal in that folder and run `git fetch` first.

To run a pull request that is not merged yet, run `git checkout <its branch name>` before `npm ci`. Then, inside the folder:

```powershell
npm ci
npm run auth:local
```

The first time, `npm ci` takes about 3 to 6 minutes and `npm run auth:local` about 2 to 5 minutes, because it builds the app. Wait until the terminal shows "Ready", then open exactly http://127.0.0.1:3103 (with `localhost` the page loads but sign-in is refused).

The launcher starts its own PostgreSQL on port 54331, applies the migrations, loads 150 fictional records and two source documents, creates three fictional accounts, builds the app and starts it. Ctrl+C in that terminal stops it (answer Y if asked) and keeps the data. If you closed the window instead and the next start fails, an old copy may still hold port 3103 or 54331: restart the computer and try again.

- The generated sign-in details are in the file `review-accounts.json`, in the `.local` folder inside the repository folder. The folder is hidden in Finder and Explorer, so open a second terminal in the same folder and type `cat .local/review-accounts.json`. The entry with `"role": "admin"` is the Safety manager / admin; the two with `"role": "user"` are Employees. Copy a password without the quotation marks.
- To switch accounts, sign out with the icon next to your name at the bottom of the left menu (behind the ☰ button in a narrow window), then sign in again.
- Turn off your browser's page translation while comparing exact labels and messages.
- The local settings are in `.env.local`.
- Both are ignored by Git, along with `.test-db/`. Do not share or commit them.

## Checks

The results in the two tables are from November 5 to 16, 2026; the paragraph under the second table says which check ran when. Some scripts are not in the tables, among them `test:source-bytes` and the backlog scripts `test:backlog`, `test:backlog-ui` and `test:backlog-db`. The backlog scripts hold the tests written for problems found in reviews of the app, with guards around them; a test for a problem that is still open fails until the problem is fixed. On December 1, 2026, ten scripts that need nothing running (`test:app`, `test:assistant`, `test:claude`, `test:semantic`, `test:catalog`, `test:auth-config`, `test:client`, `test:source-bytes`, `test:backlog` and `test:backlog-ui`) passed every test except 117 in the two backlog scripts among them.

These need nothing running:

| Command | What it covers | Result when last recorded |
| --- | --- | --- |
| `npm run lint` | ESLint | Pass |
| `npx tsc --noEmit` | TypeScript | Pass |
| `npm run build` | Production build | Pass |
| `npm run test:app` | Form rules, CSV, record handling | 19 of 19 |
| `npm run test:assistant` | Assistant answers, citations and the example questions | 42 of 42 |
| `npm run test:claude` | AI-written answers: settings, the request, and the checks on every answer, with a stand-in for the model | 25 of 25 |
| `npm run test:semantic` | Semantic search: settings, the provider request, the fusion with keyword search, and every case where keyword search must answer alone, with stand-ins | 27 of 27 |
| `npm run test:catalog` | Source catalog, search and frozen challenge cases | 28 of 28 |
| `npm run test:auth-config` | Sign-in configuration fails closed; a preview signs in only with its own database | 3 of 3 |
| `npm run test:client` | Browser API client | 1 of 1 |
| `npm run test:db` | Storage: migrations, concurrent writes, retries, rollback | 5 of 5 |
| `npm run eval:assistant` | 31 development questions, answered by the assistant code directly | 31 of 31 (the earlier search passed 14) |

These need `npm run auth:local` running in another terminal. Run them one at a time:

| Command | What it covers | Result when last recorded |
| --- | --- | --- |
| `npm run test:access` | Sign-in, roles, ownership, cross-site requests, audit, MFA off by default | 24 of 24 |
| `npm run test:mfa` | Authenticator enrollment, backup codes, recovery links. Needs the app started with `AUTH_MFA_ENABLED=1` | 7 of 7 |
| `npm run test:sources` | Upload, activate and retire source versions, and keep the uploaded file | 7 of 7 |
| `npm run test:claude-path` | AI-written answers through sign-in and the database, with the stand-in in place of the Claude API. Needs the app started with the two settings named at the top of `scripts/check-assistant-claude.ts` | 9 of 9 |
| `npm run test:semantic-path` | Semantic search through sign-in and the database, with stand-ins in place of the embeddings API and the Claude API. Needs the app started with the five settings named at the top of `scripts/check-assistant-embeddings.ts` | 7 of 7 |
| `npm run test:concurrency` | Simultaneous saves and status changes | Pass |
| `npm run test:restore` | Encrypted backup restored into an empty database | Pass |

The first table was last run on November 8, 2026, on Windows with Node.js 24.13. The second table was last run on November 5 on that day's code; the November 8 changes to the sign-in address, origin checks, upload route and deployment check were exercised on a hosted Vercel test project instead, as listed in `docs/DEPLOYMENT.md` under "Checked and not checked". The assistant, catalog, sign-in configuration, source and access checks were run again on November 12, 2026, after the University of Tennessee documents were retired. The AI-written answer checks were first run the same day, with a stand-in for the model. The semantic search checks were first run on November 15, 2026, with stand-ins; that day every check in the first table, `test:access`, `test:sources`, `test:claude-path` and `test:semantic-path` passed on that day's code. On November 16 semantic search was also run against the real embeddings provider, as listed in `docs/DEPLOYMENT.md`. The assistant cases were written during development, so they are not an independent accuracy estimate.

## Deploying

The Vercel project owner follows [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). It lists the settings to add in Vercel, how the deployment creates the first administrator, what happens to existing data, and how to roll back. None of it needs a terminal.

## Reviewing a pull request

By default a Vercel preview shows the sign-in page but refuses to sign in, because it shares the live database and unreviewed code must not accept live passwords. Check such a pull request on a computer as described under "Run it on your computer", or merge it and check the live site with Instant Rollback ready. With the optional setup in `docs/DEPLOYMENT.md`, "Previews that can sign in", every preview gets its own copy of the database and a test administrator, and can be opened from Deployments and clicked through the way the instructor showed.

Merge one pull request at a time and check the live site before merging the next. Vercel's free plan can only roll back one step.

## The assistant and AI models

By default the assistant uses no AI model. It matches the question to the active sources, answers from prepared, cited guidance where a guide exists, and otherwise shows the matching passages.

**AI-written answers (optional).** With the setting `ASSISTANT_CLAUDE_API_KEY`, a question that matches passages in the Source library is sent to Anthropic's Claude API with up to eight of those passages. Claude writes a short answer, and the app shows it, marked "AI-written", with the passages it cites. Every answer is checked first: each point must cite a passage that was sent, and each number, quoted phrase and contact detail must be in a cited passage. An answer that fails, or a call that fails, falls back to the passages. Declined questions and questions a tested guide answers never reach the model. Settings, cost and what leaves the site are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) under "AI-written answers".

To try it on a computer without a key, run `npm run claude:stub` in one terminal and start the app with `ASSISTANT_CLAUDE_API_KEY=local-stand-in-not-a-real-key` and `ASSISTANT_CLAUDE_BASE_URL=http://127.0.0.1:3997`. The stand-in copies a sentence from the first passage; it is not a model. With a real key in `.env.local`, start the app as usual.

**Semantic search (optional).** Keyword search finds a passage only when the question uses the document's words. With the setting `ASSISTANT_EMBEDDINGS_API_KEY`, every passage also gets an embedding (a list of numbers that places its meaning) from Voyage AI when it is uploaded, and each question is compared with them. The passages closest in meaning are merged with the keyword matches by rank (reciprocal rank fusion) before the usual choice of up to eight passages for Claude. Without the key, when any active passage has no embedding yet, or when the provider fails or is slow, the search is exactly the keyword search. The embeddings are stored in the app's PostgreSQL database as plain number arrays and compared in the app; the pgvector extension is not used. Settings, cost, what leaves the site and the reasons are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) under "Semantic search", and what was measured is in [docs/ASSISTANT_REVIEW.md](docs/ASSISTANT_REVIEW.md).

To try it on a computer without a key, run `npm run embeddings:stub` in one terminal and start the app with `ASSISTANT_EMBEDDINGS_API_KEY=local-stand-in-not-a-real-key`, `ASSISTANT_EMBEDDINGS_BASE_URL=http://127.0.0.1:3996` and `ASSISTANT_EMBEDDINGS_MODEL=stand-in`, then run `npm run embeddings:index`. The stand-in only hashes words; it is not a model. To measure with a real embedding model that stays on the computer, install one in Ollama and set `ASSISTANT_EMBEDDINGS_OLLAMA_MODEL` (for example `nomic-embed-text`) instead of the key.

**Local model (optional).** A local model can help interpret questions when the app runs on a computer that has Ollama and the setting `ASSISTANT_OLLAMA_MODEL`. Leave that setting off on Vercel, because the model address is local. When a Claude key is set, the local model is not used.

## Documentation

| File | Contents |
| --- | --- |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Settings, first administrator, checks after deploy, rollback |
| [docs/README.md](docs/README.md) | How the team works: roles, branch workflow, links |
| [docs/spec.md](docs/spec.md) | The specification |
| [docs/AUTH_REVIEW.md](docs/AUTH_REVIEW.md) | Sign-in and access rules in detail |
| [docs/READINESS_REVIEW.md](docs/READINESS_REVIEW.md) | MFA, recovery, source library, backup and restore |
| [docs/ASSISTANT_REVIEW.md](docs/ASSISTANT_REVIEW.md) | How the assistant answers and how it was evaluated |
| [docs/APP_REVIEW.md](docs/APP_REVIEW.md) | Form, register, import and insights workflows |
| [docs/DESIGN_REVIEW.md](docs/DESIGN_REVIEW.md) | Visual design and asset credits |
| [docs/live-test-report-2026-11-04.md](docs/live-test-report-2026-11-04.md) | Kai's manual test of the earlier production version |

The five review files were written on November 3 for separate draft pull requests. Each has a note at the top saying so.

## Not included

- University single sign-on, and email for invitations or password resets. An administrator shares an initial password or a recovery link privately.
- An automatic consistency check on uploaded source documents, which the instructor suggested on November 5. For now an upload stays a draft until an administrator has reviewed and activated it, and a file that is already a version of the same source is refused.
- MFA for users. The code is present but switched off.
- Scheduled or off-site backups. `npm run backup` is a manual tool.
- Hazardous-materials content and a staff directory, which the instructor asked about on October 29.
- Lipscomb's policy documents. They are not public, so they are not in this repository; a Safety manager uploads them in the Source library. The two bundled sources are the federal forklift standard and the Tennessee reporting rule.

## Credits

Implementation was AI-assisted (OpenAI Codex and Claude Code) at Forrest Wright's direction. The first draft of the app is by Catherine Cavin. The live test report is by Zhu Lan (Kai).
