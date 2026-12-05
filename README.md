# SPECIAL EXAMINATION PORTAL

A full-stack, role-based Online Examination Portal featuring separated **Teacher Portal** and **Student Portal** workflows, using **Google Sheets exclusively as the sole database** (no SQL, MongoDB, or external database engines).

## Key Features

- **Dual Role-Based Authentication:** Separate `/teacher/login` and `/student/login` portals backed by HTTP-only signed JWT sessions and Next.js route middleware.
- **Sectioned Question Paper & Rubric Builder:**
  - Custom sections with instructions, reordering, default positive/negative marks, and per-question overrides.
  - Multi-type questions (`MCQ`, `Short Answer`, `Long Answer`, `Fill in the Blanks`, `True/False`) with Bloom's Taxonomy cognitive levels (`Remember` through `Create`), answer keys, and descriptive rubrics.
  - **Bulk Add Questions:** Import questions via CSV or multi-line paste with live preview.
- **Student Registration & Credential Management:**
  - Register students individually or via CSV upload with auto-generated unique Login IDs and Passcodes.
  - Inline teacher passcode editing/regeneration and CSV/PDF credential distribution exports.
- **Automatic Objective Evaluation & Manual Correction:**
  - Objective (`MCQ`, `True/False`, `Fill in the Blanks`) questions are auto-evaluated on submission with positive/negative mark rules (teachers can optionally cross-check them in the Grading Console).
  - Manual question-by-question teacher evaluation and remarks for descriptive answers.
  - **Exam-Level Grade Publication:** Grades are published per examination at once (not per individual student).
- **2-Round Re-evaluation System:**
  - Enabled only on examinations that are not purely objective, after grades are published.
  - **Round 1:** Evaluates student-selected decreased-mark areas only.
  - **Round 2:** Available only after Round 1 is completed and found unsatisfactory; evaluates the paper as a whole.
  - **Strict Policies:** Teachers may increase marks at their discretion but cannot decrease marks during re-evaluation, and may disqualify/cancel a candidate's paper for unjustified pleading/begging appeals.
- **Strict Lockdown Student Exam Environment:**
  - Pure `#FFFFFF` background, `#000000` text, **Times New Roman** typography, right-margin mark labels, **Clear Selection** buttons, Bloom's Taxonomy mapping table at the end of the paper, countdown auto-submit, fullscreen enforcement, tab-switch/blur detection, and disabled text selection, context menu, and copy/paste shortcuts.

## Setup Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure `.env.local`:**
   Copy `.env.example` to `.env.local` and configure:
   - `GOOGLE_SHEET_ID`
   - Either `GOOGLE_APPS_SCRIPT_URL` (deploy [`google-apps-script/Code.gs`](google-apps-script/Code.gs) as a Web App) **or** `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY`
   - `AUTH_SECRET`

3. **Initialize Tables & Initial Teacher:**
   Call `POST /api/setup/initialize` with `{ "initialTeacher": { "name": "...", "email": "...", "password": "..." } }` on an empty spreadsheet to create the 7 required tabs (`Teachers`, `Students`, `Exams`, `Sections`, `Questions`, `ExamAssignments`, `Submissions`) and bootstrap the first Teacher account.

4. **Run Development / Production Server:**
   ```bash
   npm run dev
   # or
   npm run build && npm run start
   ```
