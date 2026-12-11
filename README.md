# JobEaseAI — AI Resume Tailor & ATS Optimizer

<p align="center">
  <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18.0.0-339933?logo=node.js&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Auth-Clerk-6C47FF?logo=clerk&logoColor=white" alt="Clerk authentication">
  <img src="https://img.shields.io/badge/Cloud-Supabase-3FCF8E?logo=supabase&logoColor=white" alt="Supabase cloud sync">
  <img src="https://img.shields.io/badge/AI-Groq%20%7C%20Gemini%20%7C%20OpenAI%20%7C%20Offline-6366F1" alt="AI providers">
  <img src="https://img.shields.io/badge/Tests-passing-success" alt="Tests passing">
</p>

> A developer-first resume engineering studio for tailoring resumes to job descriptions, improving ATS alignment, enforcing one-page layouts, and generating LaTeX/PDF output.

JobEaseAI separates structured resume data from presentation so a resume can be edited once, rearranged for each application, optimized against a job description, and rendered consistently in the browser or as LaTeX/PDF.

## Current release highlights

- **Clerk authentication and Supabase sync:** sign in with Clerk, manage multiple cloud resumes, synchronize the Master Profile Vault, and keep guest workspaces separate from user-scoped drafts.
- **Conflict-aware persistence:** serialized saves, optimistic version checks, dirty-state tracking, per-tab active resume state, legacy guest import, and reload-or-copy recovery when a cloud record changes elsewhere.
- **Job-specific resume tailoring** pairs a requirement from the posting with the relevant role or project, its current wording, and a suggested edit or question about the candidate's work.
- **Reproducible match scoring:** the server calculates every score using the same versioned formula; AI responses and suggestion clicks cannot supply score increases.
- **Provider waterfall:** Groq → Gemini → OpenAI → built-in offline heuristic, so core optimization remains usable without an AI key.
- **Flexible resume editor:** reorder, rename, include, or exclude sections; add custom sections; reorder entries and bullets; and edit certifications, publications, achievements, and volunteer experience.
- **Layout controls:** A4/Letter paper, Computer Modern as the default typography preset, other font choices, compact/standard/relaxed spacing, detailed spacing sliders, themes, auto-fit, bold section headings, adjustable section rules, and a live page-overflow guardrail.
- **Preview-matched PDF export:** browser printing uses the selected paper size and the preview's content padding and layout, without adding a second page margin around the resume.
- **Safer public API:** exact-origin CORS, JSON content-type enforcement, and validation that prevents secret Clerk or Supabase keys from being exposed through `/api/config`.

## Core features

### ATS matching and optimization

- Extracts hard skills, keyword gaps, and target-role concepts from a job description.
- Produces an ATS match score and actionable bullet/skill suggestions.
- Shows experience and project recommendations inline, with the source text and the reason for each change.
- Supports selective application of summary, skill, experience, and project changes.
- Falls back to the deterministic heuristic engine when cloud AI providers are unavailable.

The shared prompt includes the pasted JD, enabled resume content, and the scorer's source evidence. It asks for factual rewrites linked to specific existing bullets and quoted job requirements. The [prompt builder](services/aiEngine.js) and [suggestion validation](services/suggestionPolicy.js) define the current contract.

### Scoring and evidence-aware recommendations

The score is JobEaseAI's resume-to-job match estimate, not a score issued by an external ATS. Scoring version `ats-1.0.0` preserves the four weights: hard-skills coverage **45%**, experience depth **25%**, quantifiable impact **15%**, and domain-word coverage **15%**. The rounded score is bounded to **15–98**. Skill matching uses text boundaries, and excluded sections, URLs, and editor metadata do not contribute matches.

All providers use the same server-calculated score and skill classifications. Editing the resume form, including adding or removing skills or changing dates, schedules a fresh score without calling an AI provider. Found and missing skill lists update with the current included resume content. A server outage marks the previous score as outdated; the browser does not substitute a different scoring algorithm. Skill labels use familiar capitalization such as Python, AWS, and GCP.

#### Applying a suggestion

1. Paste the job description and select **Evaluate Match & Tailor Resume**. The label directly below the button identifies the provider and model that returned the recommendations. It includes the built-in heuristic when used.
2. Find the role or project on the card. Compare the quoted job requirement with your current wording and the suggested change.
3. To change the wording, choose **Edit**, enter one resume bullet, and select **Save edit**. When a card asks for more detail, the editor opens with your current wording.
4. Choose **Confirm and apply** when the wording accurately describes your work. For a skill you have used, choose **Confirm and add skill**. The preview and match score update after the change. Remaining suggestions and pending edits stay available so you can apply them one by one.

The built-in fallback checks the bullets in each included role and project for relevant skills and terms. It can select a focused sentence from the existing text or ask a targeted question. Evaluate again after an edit or server restart to generate suggestions for the current resume.

The current scorer uses a fixed technical vocabulary and simple metric/word checks. Required/preferred weighting, experience duration, semantic relevance, and actual PDF parsing-quality scoring remain future work. Source evidence and user-entered text record what the candidate asserts; they do not independently verify employment or achievements.

### Resume studio and Master Profile Vault

- Imports PDF or plain-text resume content into a normalized JSON model.
- Stores a reusable archive of experience, projects, education, skills, and custom sections.
- Selectively imports Vault items into the active resume.
- Supports multiple tailored cloud resumes for authenticated users.
- Signed-in tabs check for cloud changes every 30 seconds while visible and when the window regains focus or reconnects. Clean drafts refresh from the cloud. Pending local edits use version checks to surface conflicts.
- Resume and Vault saves track their status together. Failed transfers retry after reconnect and during background checks. Retrying an interrupted create uses the same resume ID.
- Vault refresh waits while the Vault editor is open. Opening the Vault checks for cloud updates before rendering its contents.
- Preserves a local guest workspace when the user is signed out.
- The Vault opens as a compact section library with expandable bullets, guided Add/Edit forms, and badges comparing saved content with the active resume. A separate comparison lists resume content not yet saved to the Vault.
- Import selections survive search and section changes. Merge preserves existing bullets; filtered lists retain the original saved-item indexes.
- **Export JSON** downloads a backup of the entire Vault. **Import JSON** replaces the current Vault contents; export both copies before transferring a Vault between environments if either contains information to keep.
- Local and deployed sites must use the same Supabase project and the same Clerk user identity for automatic cross-site Vault sync. Signing in with the same account alone does not move data between different Supabase projects.

### LaTeX and PDF output

- Generates ATS-friendly LaTeX with configurable section order, titles, and inclusion.
- Escapes LaTeX-sensitive characters and supports both A4 and Letter paper.
- Compiles locally with Tectonic when the binary is available.
- Exports source for use in Overleaf or another LaTeX environment.
- Browser PDF export waits for fonts to load, then prints using the selected page layout and preview content padding. In the browser print dialog, use **Save as PDF**, 100% scale, and disable browser headers and footers for the closest match to the preview.
- Names display exactly as entered, including uppercase, lowercase, and mixed case. Built-in, custom, and continued section headings share the same size.
- The default **Computer Modern** preset uses Latin Modern Roman for body text, bold for names and entry headings, small caps for section titles, and italics for dates and technology stacks. **Section line thickness** adjusts divider rules from 0 to 2 pt, including fully hidden lines at 0 pt. The selected thickness also carries through to LaTeX output.
- Achievements and certifications can include a separate URL and editable link label. When a URL is present, the preview and LaTeX output show an underlined label after a `|` separator.

The font picker also offers Latin Modern Roman, Charter, EB Garamond, Libre Baskerville, Palatino, Times New Roman, Source Sans, Inter, Lato, and Roboto. The [shared font catalog](public/js/resumeFonts.js) maps each choice to its LaTeX package.

## Architecture

```text
Browser (vanilla HTML/CSS/JavaScript)
  ├─ Resume editor, live preview, Vault, ATS review
  ├─ ClerkJS authentication
  ├─ Supabase client + Clerk session token
  │    └─ resumes / user_profiles protected by RLS and optimistic versions
  └─ Node HTTP API
       ├─ /api/config and /api/health
       ├─ /api/upload-resume and /api/parse-text → services/pdfParser.js
       ├─ /api/analyze-match and /api/auto-optimize → services/aiEngine.js
       ├─ /api/score → services/atsScorer.js
       ├─ /api/skill-suggestion and /api/review-changes → services/suggestionPolicy.js
       └─ /api/export-latex and /api/compile → services/latexGenerator.js
```

The normal runtime is the native Node.js server in `server.js`. The optional FastAPI prototype under `python_backend/` is separate and is not used by the current browser application.

## Quick start

### Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer
- [Git](https://git-scm.com/)
- Optional: Tectonic for local PDF compilation (the repository setup includes Windows support)

### 1. Clone and install

```bash
git clone https://github.com/sumitc27/JobEaseAI.git
cd JobEaseAI
npm install
```

On Windows PowerShell systems that block `npm.ps1`, use `npm.cmd` in the commands below; changing the machine execution policy is not required.

### 2. Configure the environment

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

PowerShell equivalent:

```powershell
Copy-Item .env.example .env
```

Minimum configuration for authentication and cross-device sync:

```env
PORT=3000
APP_ORIGIN=http://localhost:3000
CLERK_PUBLISHABLE_KEY=pk_test_your_key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

AI keys are optional. Configure one or more of `GROQ_API_KEY`, `GEMINI_API_KEY`, and `OPENAI_API_KEY`; the application tries them in that order before using its offline heuristic engine.

Never expose a Clerk secret key, a Supabase secret/service-role key, or an AI provider key to browser code.

### 3. Configure Clerk and Supabase

1. Select the Clerk application and environment matching the website's `CLERK_PUBLISHABLE_KEY`. Use the development instance for a `pk_test_` key and the production instance for a `pk_live_` key.
2. Open the [Clerk Supabase integration setup](https://dashboard.clerk.com/setup/supabase), select **Activate Supabase integration**, and copy the Clerk domain displayed there.
3. Open the Supabase project matching `SUPABASE_URL`. Under **Authentication > Sign In / Providers > Third-party**, select **Add provider > Clerk**, enter the copied domain, and save.
4. Run the SQL files in order in that project's SQL editor.

   | Order | Migration | Purpose |
   | --- | --- | --- |
   | 1 | [001_clerk_sync.sql](migrations/001_clerk_sync.sql) | Tables, Clerk ownership, optimistic versions, timestamps, grants, and RLS |
   | 2 | [002_default_resume_font.sql](migrations/002_default_resume_font.sql) | Default font for new cloud records |
   | 3 | [003_repair_cloud_access.sql](migrations/003_repair_cloud_access.sql) | Authenticated schema/table access and enforced ownership for both tables |

5. Add the website origin to the matching Clerk instance. For local development, use `http://localhost:3000` and the same value for `APP_ORIGIN`.
6. Sign out of JobEaseAI, reload the page, and sign in again to obtain a fresh token. Confirm that the resume list loads, a resume saves, and Vault changes upload.

The integration adds `"role": "authenticated"` to Clerk session tokens. Supabase verifies the token, and the ownership policies compare its `sub` claim with each row's `user_id`. Follow the [Clerk integration guide](https://clerk.com/docs/guides/development/integrations/databases/supabase) for the dashboard configuration.

Guest workspaces use browser storage. Clerk and Supabase configuration enables account sign-in and cloud synchronization.

### Resolve cloud access errors

| Message | Resolution |
| --- | --- |
| Clerk session is missing the Supabase authenticated role | Activate the integration in the Clerk instance matching the website's key, register its domain in Supabase, and sign out and in again. Follow the manual claims procedure below if needed. |
| Permission denied for table `resumes` or `user_profiles`, or schema `public` | Run [003_repair_cloud_access.sql](migrations/003_repair_cloud_access.sql) in the project matching `SUPABASE_URL`, then reload and retry. |
| Owner column uses a legacy UUID schema | Follow migration 001's account-mapping instructions for existing rows before applying the Clerk schema. |
| Resume or Master Profile changed on another device | Resolve **Sync Conflict** by loading the cloud copy or using the available resume-copy recovery action. |
| Version baseline is missing | Load the cloud resume or Vault before saving it. |

If the integration is already active and the role error persists, open **Clerk > Sessions > Customize session token**. Merge this property into the existing JSON in the **Claims** editor and save.

```json
{
  "role": "authenticated"
}
```

Sign out of JobEaseAI, reload, and sign in again. The app retries a cached token once using `skipCache` before reporting **Cloud Setup Required**. Dashboard changes must target the same Clerk environment and Supabase project as the running website. The [Supabase Clerk guide](https://supabase.com/docs/guides/auth/third-party/clerk#manually-configuring-your-clerk-instance) and [Clerk session-token guide](https://clerk.com/docs/guides/sessions/customize-session-tokens) describe the manual claim configuration.

The SQL migrations and Clerk token configuration address separate parts of access. Apply the SQL from an authorized Supabase SQL editor session and track execution in each environment. The [deployment verification document](DEPLOYMENT_CHECK.md) includes the live acceptance checks.

### 4. Start the development server

```bash
npm run dev
```

Windows PowerShell fallback:

```powershell
npm.cmd run dev
```

Open [http://localhost:3000](http://localhost:3000). The development command watches server files and restarts automatically.

For a non-watching run, use `npm start` (or `npm.cmd start` on affected PowerShell installations).

### 5. Verify the project

```bash
npm test
node --check server.js
node --check public/js/app.js
node --check public/js/supabaseAuth.js
```

The suite includes **78 baseline verification checks and 39 regression tests**, covering provider consistency, factual proposal validation, inline editing, live score refresh, stale proposals, preview/application agreement, HTTP endpoints, Vault comparison and selection, print layout, section rules, and achievement links. No live AI provider credentials are needed to run the tests. The print tests check generated styles and settings; inspect an actual browser PDF separately for visual layout and page count.

## Cloud-sync behavior

- Guest data remains browser-local until a signed-in user explicitly imports it.
- Authenticated drafts are scoped by Clerk user and cloud resume ID.
- Resume and Vault updates use optimistic versions to detect concurrent edits.
- A conflict can be resolved by loading the cloud copy or saving the local draft as a separate copy.
- The app attempts to flush pending edits before sign-out, navigation, workspace switching, and page unload.

The sync indicator covers both resume and Vault saves. Temporary transfer failures retry on reconnect and during background checks. Configuration errors display **Cloud Setup Required**. Concurrent edits display **Sync Conflict**.

Visible tabs check for remote updates every 30 seconds and on window focus. Vault refresh waits while its editor is open. Pending suggestion drafts survive an applied recommendation.

For the detailed data model, security boundary, migration notes, and test matrix, see [`master.md`](master.md).

## Docker deployment

Build the image:

```bash
docker build -t jobease-ai .
```

Run the container with an environment file:

```bash
docker run -d --env-file .env -p 3000:3000 --name jobease-container jobease-ai
```

Then open `http://localhost:3000`. Set `APP_ORIGIN` to the exact public origin when deploying outside local development, and add that origin in Clerk.

## Security notes

- Only publishable Clerk and Supabase keys may be returned by `/api/config`.
- Browser access to Supabase depends on the RLS policies in the tracked migration.
- Production deployments should use HTTPS and an exact `APP_ORIGIN`.
- Clerk account deletion cleanup is not automated yet; a verified deletion webhook is still needed to remove orphaned Supabase rows.

## License

This project is licensed under the MIT License, as declared in `package.json`.
