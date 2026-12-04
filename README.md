<div align="center">
<img src="https://inspectra.jaideepghosh.com/logo.png" alt="Inspectra" width="200"/>

[![Deploy to GitHub Pages](https://github.com/jaideepghosh/inspectra/actions/workflows/deploy.yml/badge.svg)](https://github.com/jaideepghosh/inspectra/actions/workflows/deploy.yml)
  
</div>

Buyer-focused car and motorcycle **Pre-Delivery Inspection (PDI)** tool that guides users through a structured inspection, captures photo evidence, and generates a professional PDF report.

Inspectra is designed as an **enterprise-grade open source application** with secure authentication powered by **Auth0**, making it suitable for dealerships, inspection agencies, marketplaces, and individual buyers who want reliable inspection documentation.

![Inspectra Screens](https://github.com/user-attachments/assets/89ddeec0-4049-43b7-8446-56b79ab17e2b)

# Why Inspectra?

Buying or receiving a motorcycle without proper inspection can lead to hidden defects, disputes, and unexpected repair costs. Inspectra solves this by providing a **structured, evidence-based inspection workflow** that ensures every critical component is checked and documented.

With Inspectra you get:

- **Standardized inspection workflows** to ensure no critical checks are missed.
- **Verifiable visual evidence** through mandatory photo capture.
- **Professional reports** that can be shared with sellers, buyers, or service providers.
- **Secure access control** using Auth0 authentication.
- **Enterprise-ready architecture** while remaining open source and customizable.

# What You Can Do

### Guided Inspection

Follow a structured, step-by-step motorcycle inspection covering all critical areas such as identity, exterior, tyres, suspension, brakes, engine, electrical systems, and accessories.

### Capture Photo Evidence

Capture mandatory photos such as front view, rear view, side view, chassis number, and odometer to create verifiable inspection documentation.

### Identify Issues

Mark checklist items as **Pass** or **Issue**, add detailed comments, and attach additional photos to document problems clearly.

### Generate a Professional Report

Automatically generate a **downloadable PDF report** containing inspection results, timestamps, comments, and embedded photo evidence.

# Key Features

- **Guided Inspection:** Step-by-step inspection sections (identity, exterior, wheels & tyres, suspension, brakes, engine & controls, electrical, instruments, accessories).
- **Mandatory Photo Capture:** Enforces required photos (front/rear/side, chassis number, odometer) to provide verifiable evidence.
- **Issue Tracking:** Mark items as Pass or Issue, add comments, and attach supporting photos.
- **Progress & Validation:** Visual progress indicator and validation to ensure mandatory checks and photos are completed.
- **Report Generation:** Auto-generated, downloadable PDF containing bike details, checklist results, timestamps, and embedded photos.
- **Offline-First Local Storage:** Save inspections locally during capture to avoid data loss on intermittent connections.
- **Mobile-First UI:** Optimized for phones with integrated camera support and responsive layout.
- **Export & Share:** Download, save, or share inspection reports for documentation or dispute resolution.
- **Secure Authentication:** Enterprise-ready authentication and access control using **Auth0**.
- **Privacy-Conscious:** Local-first handling of sensitive data with optional cloud sync in configured deployments.
- **Collaborative Inspections:** Share an authenticated inspection link with peer inspectors. Checklist, vehicle details, photos, and completion updates synchronize through revision-based polling while each inspector keeps independent navigation.

# Architecture

Inspectra uses an offline-first architecture:

- **IndexedDB** stores the active inspection, saved reports, vehicle defaults, and local photo blobs.
- **Supabase Postgres** stores authenticated inspection drafts, saved reports, and per-vehicle-type defaults.
- **Tigris** stores inspection photos. Photos are uploaded through authenticated Vercel presigned URL endpoints.
- **Auth0** authenticates users. Database records are isolated by the verified Auth0 `sub` claim.
- **Vercel Serverless Functions** expose the authenticated persistence APIs under `/api/*`.

Local IndexedDB writes happen immediately. Database and photo mutations are queued when offline and flushed automatically after authentication or network recovery.

# Development Setup

## Requirements

- Node.js 18 or later
- An Auth0 application
- A Supabase Postgres database
- A Tigris bucket and credentials
- Vercel CLI for testing the serverless API routes locally

Install dependencies:

```bash
npm install
```

## Environment Variables

Create `.env.local` in the project root. Use your own values and never commit this file:

```env
VITE_AUTH0_DOMAIN=your-tenant.us.auth0.com
VITE_AUTH0_CLIENT_ID=your-auth0-client-id
VITE_AUTH0_AUDIENCE=your-api-audience

AUTH0_DOMAIN=your-tenant.us.auth0.com
AUTH0_CLIENT_ID=your-auth0-client-id
AUTH0_AUDIENCE=your-api-audience

TIGRIS_STORAGE_ACCESS_KEY_ID=your-tigris-access-key
TIGRIS_STORAGE_SECRET_ACCESS_KEY=your-tigris-secret-key
TIGRIS_STORAGE_ENDPOINT=https://t3.storage.dev
TIGRIS_BUCKET_NAME=your-tigris-bucket

DATABASE_CONNECTION_STRING=your-supabase-postgres-connection-string
```

The `VITE_AUTH0_*` variables are exposed to the browser build. The separate `AUTH0_*` variables are required by the Vercel serverless handlers under `/api/*`; keep both sets configured with the same Auth0 values. Vercel Dev may not pass `VITE_*` variables from the Vite process into the API runtime automatically.

When using `vercel dev`, make sure these variables are enabled for Vercel's **Development** environment, not only Preview or Production. If the project is already linked, refresh the local Vercel environment after changing dashboard variables:

```bash
npx vercel pull --environment=development
npx vercel dev
```

The server also accepts `POSTGRES_URL` or `SUPABASE_DB_URL` as fallbacks for the database connection string. For local development and Vercel serverless functions, prefer the IPv4 Supabase shared pooler URI from the Supabase Connect dialog: session mode uses port `5432`, while transaction mode uses port `6543`. The direct `db.*.supabase.co:5432` URI may resolve to IPv6 and fail on IPv4-only networks. Copy the URI from Supabase when possible; otherwise URL-encode special characters in database credentials (`?`, `&`, `@`, `#`, `/`, `%`, and similar characters) before placing it in the URI.

## Database Initialization

Run the migration in the Supabase SQL Editor:

```text
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_collaborative_inspections.sql
```

The API also runs an idempotent schema check on serverless cold starts, so the tables can be initialized automatically when the database user has permission to create them.

# Running Locally

`npm run dev` starts the Vite frontend only. To test the frontend together with `/api/*` serverless routes, use Vercel's local runtime:

```bash
npx vercel dev
```

If the Vercel CLI is not installed:

```bash
npm install -g vercel
vercel dev
```

Open the local URL shown by Vercel, usually `http://localhost:3000`. Add that URL to Auth0's Allowed Callback URLs, Allowed Logout URLs, and Allowed Web Origins.

For the default Vercel dev port, the Auth0 application should include:

```text
http://localhost:3000
```

If testing from another device, add the corresponding network origin as well, for example `http://192.168.1.6:3000`.

The following files are deployed as API routes automatically by Vercel:

```text
api/inspections/index.ts  -> /api/inspections
api/reports/index.ts      -> /api/reports
api/photos/index.ts       -> /api/photos
api/photos/presign.ts     -> /api/photos/presign
```

The SPA rewrite only applies to navigation paths. It excludes `/api/*`, Vite development paths such as `/@vite/*` and `/src/*`, dependency paths, and requests containing file extensions, so API requests, HMR assets, source modules, and public files are not redirected to `index.html`.

## Tigris CORS

Photos are uploaded from the browser to Tigris using presigned URLs. Configure CORS on the Tigris bucket for every frontend origin that will upload or download photos. For local testing, include the exact origin used by the browser, such as `http://localhost:3000` and, when testing from another device, `http://192.168.1.6:3000`.

The bucket must allow `PUT` and `GET` requests, and should allow the `Content-Type` request header. A practical configuration is:

```json
{
  "CORSRules": [
    {
      "AllowedOrigins": [
        "http://localhost:3000",
        "http://192.168.1.6:3000",
        "https://your-production-domain.example"
      ],
      "AllowedHeaders": ["*"],
      "AllowedMethods": ["PUT", "GET", "DELETE"],
      "MaxAgeSeconds": 3000
    }
  ]
}
```

Configure this from the Tigris Dashboard or with the S3-compatible `PutBucketCors` operation. [Tigris CORS documentation](https://www.tigrisdata.com/docs/buckets/cors/)

# Testing the Sync Flow

1. Sign in with Auth0.
2. Start a car or motorcycle inspection.
3. Edit vehicle details, checklist items, and photos.
4. Confirm the app remains usable after setting the browser network profile to Offline.
5. Restore the network and verify queued changes are flushed.
6. Complete the inspection and save the generated report.
7. Open the `SAVED REPORTS` section and view, regenerate, or delete the report.
8. Sign in with the same account in another browser and verify the active inspection, defaults, and saved reports are available there.
9. From an active inspection, use `SHARE INSPECTION`, open the link in another authenticated browser, and verify that inspectors can update different checklist sections and see combined progress.

An authenticated API request can be checked with:

```bash
curl -i http://localhost:3000/api/inspections \
  -H "Authorization: Bearer <auth0-token>"
```

Requests without a valid Auth0 bearer token return `401`.

# Troubleshooting Local Authentication

If the browser shows an authentication spinner for more than 15 seconds, the app now displays an initialization error. Check the browser's network panel for requests to your Auth0 domain and verify that the exact local origin is configured in Auth0.

The PWA manifest is generated for production builds by the Vite PWA plugin. It is not requested explicitly during local development, so a missing local `manifest.webmanifest` does not block application startup.

# Verification Commands

```bash
npx tsc --noEmit
npx tsc -p tsconfig.api.json --noEmit
npm test -- --run
npm run build
npm run lint
```

# Ideal Use Cases

- Motorcycle buyers performing **pre-delivery inspections**
- Dealerships verifying vehicle condition before handover
- Inspection agencies documenting vehicle condition
- Marketplaces enabling **trustworthy buyer reports**
- Fleet managers auditing vehicle health
