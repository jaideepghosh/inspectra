# Inspectra Architecture

## Overview

Inspectra uses an **offline-first architecture** designed to provide reliable vehicle inspection workflows even when network connectivity is unavailable or intermittent.

The application combines browser-based local persistence with authenticated cloud storage and synchronization.

The architecture consists of:

- React and Vite frontend.
- IndexedDB for local persistence.
- Supabase PostgreSQL for cloud persistence.
- Tigris for inspection photo storage.
- Auth0 for authentication.
- Vercel Serverless Functions for backend APIs.

## Architecture Components

### 1. Frontend Application

The frontend provides the inspection experience, including:

- Vehicle information management.
- Guided inspection checklists.
- Mandatory and additional photo capture.
- Inspection progress and validation.
- PDF report generation.
- Saved report management.
- Collaborative inspection workflows.

The application uses Vite for development and production builds.

### 2. Local Persistence – IndexedDB

IndexedDB is the primary local persistence layer.

It stores:

- Inspection drafts.
- Saved inspection reports.
- Vehicle-type defaults.
- Local photo blobs.
- Pending mutations required for synchronization.

Local writes happen immediately, allowing users to continue working without waiting for cloud operations.

### 3. Cloud Persistence – Supabase PostgreSQL

Supabase PostgreSQL stores authenticated application data.

Persisted information includes:

- Inspection drafts.
- Saved reports.
- Per-vehicle-type defaults.
- Collaborative inspection data and revision information.

Database records are isolated using the verified Auth0 `sub` claim.

The server must derive the authenticated user identity from the validated token rather than trusting user identifiers supplied by the client.

### 4. Photo Storage – Tigris

Tigris provides object storage for inspection photographs.

Photos are uploaded directly from the browser using authenticated Vercel endpoints that generate presigned upload URLs.

The backend handles authorization and upload URL generation, while the browser performs the actual object upload.

Tigris bucket CORS must allow the frontend origins and required HTTP methods.

### 5. Authentication – Auth0

Auth0 provides user authentication.

The frontend obtains authentication tokens, which are sent to backend API endpoints using bearer authorization.

The backend validates the Auth0 token and uses its verified subject claim to isolate user data.

### 6. Backend – Vercel Serverless Functions

Vercel Serverless Functions expose authenticated persistence APIs under `/api/*`.

Current API routes:

| Source file | Endpoint | Responsibility |
|---|---|---|
| `api/inspections/index.ts` | `/api/inspections` | Inspection persistence |
| `api/drafts/index.ts` | `/api/drafts` | Draft inspection persistence |
| `api/reports/index.ts` | `/api/reports` | Report persistence |
| `api/photos/index.ts` | `/api/photos` | Photo operations |
| `api/photos/presign.ts` | `/api/photos/presign` | Presigned photo upload URLs |

The backend handles authentication, persistence, and authorized storage operations.

## Data Flow

### Local Inspection Updates

1. A user starts an inspection, which creates a draft and navigates to its inspection route.
2. Draft changes are immediately persisted to IndexedDB.
3. When authenticated and online, the draft is synchronized through `/api/drafts`.
4. When offline, draft mutations remain queued locally.
5. Queued operations are flushed after authentication or network recovery.
6. If the user enters a VIN with an existing draft, the application offers to continue it or replace the matching draft.

### Photo Upload Flow

1. The user captures a photograph.
2. The image is stored locally.
3. The frontend requests an authenticated upload URL.
4. The backend validates the user and generates a Tigris presigned URL.
5. The browser uploads the image to Tigris.
6. The inspection data is updated with the relevant photo information.

### Report Generation

1. The inspection is completed.
2. Checklist results, vehicle details, comments, timestamps, and photographs are collected.
3. A PDF report is generated.
4. The report is available for download and saving.
5. Saved report data is persisted locally and synchronized with the backend when available.
6. The associated inspection draft is removed after the report is saved.

### Collaborative Inspections

Inspectra supports collaboration through authenticated inspection links.

1. An inspector shares an inspection link.
2. Another authenticated inspector opens the link.
3. Inspection updates are synchronized between participants.
4. Revision-based polling helps participants receive updated inspection data.
5. Each inspector maintains independent navigation while contributing to shared inspection progress.

## Offline-First Synchronization

The local database is the immediate persistence layer for user interactions.

The synchronization mechanism supports:

- Immediate local writes.
- Queued database mutations.
- Queued photo operations.
- Automatic recovery after network connectivity returns.
- Synchronization after authentication becomes available.
- Revision-based collaborative updates.

The synchronization layer should preserve newer inspection changes and handle retryable failures without losing locally persisted data.

## Security Considerations

Security is enforced through multiple layers:

- Auth0-based authentication.
- Backend token validation.
- User-level database isolation.
- Authenticated presigned URL generation.
- Server-side storage credentials.
- Environment-based secret management.

Never expose Tigris credentials, database credentials, or Auth0 client secrets in browser code.

## Infrastructure and Deployment

The application uses:

- Vite for frontend builds.
- Vercel Serverless Functions for backend APIs.
- Supabase PostgreSQL for cloud persistence.
- Tigris for object storage.
- Auth0 for authentication.
- GitHub Actions for the configured deployment workflow.

The Vite SPA rewrite must exclude `/api/*`, development assets, dependency paths, and requests containing file extensions.

## Database Migrations

Database migrations are maintained under:

```text
supabase/migrations/
├── 001_initial_schema.sql
├── 002_collaborative_inspections.sql
└── 003_inspection_drafts.sql
```

The API also performs an idempotent schema check during serverless cold starts.

## Design Principles

Inspectra follows these architectural principles:

1. **Offline-first:** Core inspection workflows should remain usable without connectivity.
2. **Local persistence:** User changes should be saved immediately.
3. **Secure by default:** Authentication and authorization are enforced by the backend.
4. **Separation of concerns:** Frontend, persistence, authentication, and object storage have distinct responsibilities.
5. **Recoverable synchronization:** Temporary network failures should not result in lost inspection data.
6. **Collaborative workflows:** Multiple authenticated inspectors can contribute to shared inspection records.

---

For development and configuration instructions, see [DEVELOPMENT.md](DEVELOPMENT.md).
