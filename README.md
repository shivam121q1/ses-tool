# Amazon SES Studio — Setup & Run Guide

A full-functionality **Amazon SES** email workbench with a **Visual WYSIWYG Editor**, **Raw HTML Code Editor**, dynamic `{{variable}}` Handlebars interpolation, live Desktop/Mobile preview, attachments, bulk personalized sending, Amazon SES Cloud Templates CRUD, verified identity management, and send history logs.

---

## 1. Prerequisites

Before running this project on a new machine (after downloading from Google Drive):

- **Node.js** v18 or higher (tested with Node.js v22.14.0 & npm 10.9.0) — download from [nodejs.org](https://nodejs.org/)
- *(Optional for Live Sending)* An **AWS Account** with **Amazon SES** enabled and at least one verified sender email/domain.
  - Note: You can run and test everything right away in **Simulation Mode** without any AWS credentials.

---

## 2. Install Dependencies

Open a terminal inside the project root folder (`SES Tool/`) and run the single install command:

```bash
npm run install:all
```

Or install each folder manually:

```bash
npm install
npm --prefix server install
npm --prefix client install
```

This restores `node_modules/` for the root runner, the Express + AWS SESv2 backend (`server/`), and the React + Vite frontend (`client/`).

---

## 3. Configure Amazon SES (Optional — Simulation Mode Works Out of the Box)

### Option A: Configure inside the Web UI (Recommended)
1. Start the app (see Section 4) and open it in your browser.
2. Click the **Simulation Mode** badge in the top-right header.
3. Switch to **Live Amazon SES**, pick your **AWS Region** (e.g., `us-east-1`, `ap-south-1`), and enter:
   - **AWS Access Key ID**
   - **AWS Secret Access Key**
   - **AWS Session Token** *(optional, for temporary STS credentials)*
   - **Default From Address** *(optional)*
4. Check **Save credentials to local `.env` file** if you want them persisted across restarts, then click **Save & Test Connection**.

### Option B: Dual-Mode Hosting (Platform AWS with Password + Bring Your Own Key)
When hosting this tool for others, you can support **both** workflows simultaneously:
1. **Platform AWS Mode (Password-Protected):** Users enter `APP_ACCESS_PASSWORD` to send through **your** pre-configured AWS SES credentials (your keys stay hidden on the server and cannot be viewed or overwritten).
2. **Use My Own Key / BYOK Mode (No Password Needed):** Any user can bring **their own** AWS Access Key ID, Secret Access Key, and Region — stored only for their browser session without needing the platform password or touching your AWS keys.
3. **Simulation Mode (No Password / No Keys):** Local dry-run mode for testing templates and variables.

Copy `.env.example` to `.env` in the root folder and configure:

```env
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_access_key_id
AWS_SECRET_ACCESS_KEY=your_secret_access_key
AWS_SESSION_TOKEN=
SES_DEFAULT_FROM=no-reply@yourdomain.com

# Password required to unlock "Platform AWS" mode (BYOK & Simulation remain open)
APP_ACCESS_PASSWORD=choose-a-strong-password
APP_AUTH_SECRET=optional-random-session-secret
# Lock server platform AWS credentials so users cannot view or override them
LOCK_AWS_CREDENTIALS=true

PORT=4000
```

> **Note:** Never upload your filled `.env` file publicly. Only `.env.example` should be committed or shared.

### Minimum AWS IAM Permissions for Full Functionality
Attach an IAM policy with these SESv2 permissions for the IAM user/role you connect:
- `ses:GetAccount`
- `ses:SendEmail`
- `ses:SendBulkEmail`
- `ses:ListEmailIdentities`, `ses:GetEmailIdentity`, `ses:CreateEmailIdentity`, `ses:DeleteEmailIdentity`
- `ses:ListEmailTemplates`, `ses:GetEmailTemplate`, `ses:CreateEmailTemplate`, `ses:UpdateEmailTemplate`, `ses:DeleteEmailTemplate`
- `ses:ListConfigurationSets`

---

## 4. Run the Application

### Development Mode (Hot-Reload API + Vite UI)
```bash
npm run dev
```
- **Frontend UI:** `http://localhost:5173`
- **Backend API:** `http://localhost:4000`

### Production Mode (Single Server)
```bash
npm run build
npm start
```
- Open **`http://localhost:4000`** in your browser.

### Run Backend Tests
```bash
npm test
```

---

## 5. Deploying Frontend & Backend Separately (Vercel / Netlify + Render / Railway / VPS)

This project separates **frontend config** and **backend secrets** cleanly:

### Backend Deployment (`server/` on Render / Railway / VPS)
Deploy the `server/` folder with these settings:
- **Root Directory:** `server`
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`

Set environment variables from `server/.env.example`:
- `PORT=4000`
- `CORS_ORIGIN=https://your-frontend-domain.vercel.app` *(comma-separated if multiple)*
- `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `SES_DEFAULT_FROM` *(your platform AWS SES keys — stays strictly on the backend)*
- `APP_ACCESS_PASSWORD=your-platform-password` *(protects Platform AWS mode)*
- `APP_AUTH_SECRET=long-random-secret`
- `LOCK_AWS_CREDENTIALS=true`

### Frontend Deployment (`client/`)
Deploy the `client/` folder (root directory: `client`, build command: `npm run build`, output dir: `dist`) and set the frontend variable from `client/.env.example`:
- `VITE_API_URL=https://your-backend-api.onrender.com`

> **How Keys Are Separated:**
> - Your **Platform AWS SES key + `APP_ACCESS_PASSWORD`** stay exclusively on the backend (`server/.env`) and are never sent to the frontend.
> - Users choosing **Use My Own Key (BYOK)** keep **their own** AWS keys strictly in their browser (`sessionStorage` / optional `localStorage`) — never stored on the backend server.

---

## 6. Folder Structure

```text
SES Tool/
├── package.json            # Root scripts (install:all, dev, build, start, test)
├── .env.example            # Environment variable template
├── README.md               # This setup & run guide
├── server/                 # Node.js + Express + @aws-sdk/client-sesv2 backend
│   ├── package.json
│   ├── data/               # Local saved templates & send history JSON files
│   ├── src/
│   │   ├── index.js
│   │   ├── config/store.js
│   │   ├── routes/sesRoutes.js
│   │   └── services/
│   │       ├── sesService.js
│   │       └── templateEngine.js
│   └── tests/ses.test.js
└── client/                 # React + TypeScript + Vite + Tailwind CSS frontend
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx
        ├── components/
        │   ├── ComposerView.tsx
        │   ├── RichTextEditor.tsx
        │   ├── HtmlCodeEditor.tsx
        │   ├── TemplatesView.tsx
        │   ├── IdentitiesView.tsx
        │   ├── HistoryView.tsx
        │   └── SettingsModal.tsx
        ├── lib/
        │   ├── api.ts
        │   └── templateUtils.ts
        └── types/ses.ts
```
