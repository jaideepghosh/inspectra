# Inspectra Development Guide

This guide explains how to configure and run Inspectra locally.

## Prerequisites

Install or configure the following:

| Requirement | Purpose |
|---|---|
| Node.js 18 or later | JavaScript runtime |
| npm | Dependency management |
| Auth0 application | Authentication |
| Supabase PostgreSQL database | Cloud persistence |
| Tigris bucket | Photo storage |
| Vercel CLI | Local serverless API runtime |

## 1. Clone the Repository

```bash
git clone https://github.com/jaideepghosh/inspectra.git
cd inspectra
```

Install dependencies:

```bash
npm install
```

## 2. Configure Environment Variables

Create `.env.local` in the project root.

Never commit this file or expose its secrets.

```env
# Frontend Auth0 Configuration
VITE_AUTH0_DOMAIN=your-tenant.us.auth0.com
VITE_AUTH0_CLIENT_ID=your-auth0-client-id
VITE_AUTH0_AUDIENCE=your-api-audience

# Backend Auth0 Configuration
AUTH0_DOMAIN=your-tenant.us.auth0.com
AUTH0_CLIENT_ID=your-auth0-client-id
AUTH0_AUDIENCE=your-api-audience

# Tigris Storage Configuration
TIGRIS_STORAGE_ACCESS_KEY_ID=your-tigris-access-key
TIGRIS_STORAGE_SECRET_ACCESS_KEY=your-tigris-secret-key
TIGRIS_STORAGE_ENDPOINT=https://t3.storage.dev
TIGRIS_BUCKET_NAME=your-tigris-bucket

# Supabase PostgreSQL Configuration
DATABASE_CONNECTION_STRING=your-supabase-postgres-connection-string
```

### Auth0 Configuration

The `VITE_AUTH0_*` variables are exposed to the browser build.

The separate `AUTH0_*` variables are required by the Vercel serverless handlers under `/api/*`.

Keep both sets configured with the same Auth0 values.

Vercel Dev may not automatically pass `VITE_*` variables from the Vite process into the API runtime.

Make sure the variables are enabled in Vercel's **Development** environment, not only Preview or Production.

### Refresh Vercel Environment Variables

If the project is already linked to Vercel, retrieve the latest Development environment variables:

```bash
npx vercel pull --environment=development
```

Then start the local runtime:

```bash
npx vercel dev
```

### Database Connection String

The backend accepts the following environment variables for the PostgreSQL connection:

- `DATABASE_CONNECTION_STRING`
- `POSTGRES_URL`
- `SUPABASE_DB_URL`

`DATABASE_CONNECTION_STRING` is the recommended variable.

For local development and Vercel serverless functions, prefer the IPv4 Supabase shared pooler URI available from the Supabase Connect dialog.

Common connection modes:

| Connection mode | Port |
|---|---|
| Session pooler | `5432` |
| Transaction pooler | `6543` |

The direct `db.*.supabase.co:5432` connection may resolve to IPv6 and fail on IPv4-only networks.

Copy the connection URI directly from Supabase whenever possible.

If manually constructing a connection string, URL-encode special characters in database credentials, including:

```text
? & @ # / %
```

## 3. Initialize the Database

Open the Supabase SQL Editor.

Run the migrations in the following order:

```text
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_collaborative_inspections.sql
supabase/migrations/003_inspection_drafts.sql
```

The API also performs an idempotent schema check during serverless cold starts.

Automatic initialization requires the database user to have permission to create the required database objects.

## 4. Configure Auth0

In your Auth0 application, configure the local development URL under:

- Allowed Callback URLs
- Allowed Logout URLs
- Allowed Web Origins

For the default Vercel development port, add:

```text
http://localhost:3000
```

If accessing the application from another device, add its corresponding network origin.

For example:

```text
http://192.168.1.6:3000
```

Replace the example IP address with your actual development machine's network address.

## 5. Run Locally

### Frontend Only

To start the Vite frontend:

```bash
npm run dev
```

This starts the frontend only. It does not provide the Vercel `/api/*` serverless routes.

### Full Application with API Routes

To test the frontend together with the backend APIs, use Vercel's local runtime:

```bash
npx vercel dev
```

If Vercel CLI is not installed:

```bash
npm install -g vercel
vercel dev
```

Open the local URL displayed by Vercel, usually:

```text
http://localhost:3000
```

## 6. API Route Configuration

Vercel automatically deploys the following files as API routes:

| Source file | API endpoint |
|---|---|
| `api/inspections/index.ts` | `/api/inspections` |
| `api/drafts/index.ts` | `/api/drafts` |
| `api/reports/index.ts` | `/api/reports` |
| `api/photos/index.ts` | `/api/photos` |
| `api/photos/presign.ts` | `/api/photos/presign` |

The SPA rewrite applies to navigation paths and excludes:

- `/api/*`
- Vite development paths such as `/@vite/*` and `/src/*`
- Dependency paths
- Requests containing file extensions

This ensures API requests, HMR assets, source modules, and public files are not redirected to `index.html`.

## 7. Configure Tigris CORS

Inspectra uploads photographs directly from the browser to Tigris using presigned URLs.

Configure bucket CORS for every frontend origin that needs to upload or download photos.

For local development, include the exact browser origin:

```text
http://localhost:3000
```

If testing from another device, include its network origin as well.

### Example CORS Configuration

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

Replace the example origins with your actual frontend origins.

The bucket must allow:

- `PUT` for photo uploads.
- `GET` for photo downloads.
- `DELETE` if the application performs browser-originated deletion.
- The required request headers, including `Content-Type`.

Configure CORS through the Tigris Dashboard or the S3-compatible `PutBucketCors` operation.

Reference: [Tigris CORS Documentation](https://www.tigrisdata.com/docs/buckets/cors/)

## 8. Troubleshooting

### Authentication Spinner

If the browser displays an authentication spinner for more than 15 seconds, the application should display an initialization error.

Check:

1. Browser developer tools.
2. Network requests to your Auth0 domain.
3. Auth0 application configuration.
4. Allowed Callback URLs.
5. Allowed Logout URLs.
6. Allowed Web Origins.
7. Whether the correct environment variables are configured.

Ensure that the local development origin matches the Auth0 configuration exactly.

### Missing PWA Manifest

The PWA manifest is generated for production builds by the Vite PWA plugin.

It is not explicitly requested during local development.

Therefore, a missing local `manifest.webmanifest` does not prevent application startup.

### API Returns 401

Requests without a valid Auth0 bearer token return:

```text
401 Unauthorized
```

Check that:

- The user is authenticated.
- The frontend obtains a valid access token.
- The request includes the authorization header.
- The token has the expected API audience.
- The backend Auth0 configuration matches the frontend configuration.

### Photo Upload Failures

If photo uploads fail, check:

- Tigris bucket credentials.
- Bucket name and endpoint.
- Presigned URL generation.
- Bucket CORS configuration.
- Allowed frontend origins.
- Browser network and console errors.

### Database Connection Failures

Check:

- Database connection string.
- Database credentials.
- Pooler connection mode.
- Connection port.
- URL encoding of special characters.
- Network access to Supabase.

---

For testing and verification instructions, see [TESTING.md](TESTING.md).

For system design and data flow, see [ARCHITECTURE.md](ARCHITECTURE.md).
