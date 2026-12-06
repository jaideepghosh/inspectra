# Inspectra Testing Guide

This document describes how to verify Inspectra's functionality, persistence, authentication, offline behavior, and collaborative inspection workflows.

## 1. Verification Commands

Run the following commands from the project root.

### TypeScript – Frontend

```bash
npx tsc --noEmit
```

### TypeScript – API

```bash
npx tsc -p tsconfig.api.json --noEmit
```

### Automated Tests

```bash
npm test -- --run
```

### Production Build

```bash
npm run build
```

### Linting

```bash
npm run lint
```

All applicable checks should pass before submitting changes.

## 2. Local Testing Environment

Start the application using:

```bash
npx vercel dev
```

Open the local URL provided by Vercel, usually:

```text
http://localhost:3000
```

Ensure the required Auth0, Supabase, and Tigris environment variables are configured.

## 3. Inspection Workflow Testing

Verify the complete vehicle inspection workflow.

1. Open Inspectra.
2. Sign in using Auth0.
3. Start a new car or motorcycle inspection.
4. Confirm the inspection is redirected to an inspection route and appears under `DRAFTS` on the home page.
5. Enter vehicle information.
6. Navigate through the inspection sections.
7. Mark checklist items as Pass or Issue.
8. Add comments to checklist items.
9. Capture mandatory photographs.
10. Attach additional photographs to relevant checklist items.
11. Verify inspection progress and validation.
12. Complete the inspection.
13. Generate and download the PDF report.

Verify that:

- Vehicle details are saved correctly.
- Checklist selections are retained.
- Required photographs are validated.
- Additional photographs are associated with the correct checklist items.
- Comments appear in the generated report.
- The report contains the expected timestamps and photographic evidence.
- Saving the report removes the corresponding draft.

### Draft Resume and VIN Conflict Testing

Verify that unfinished inspections can be resumed safely.

1. Start an inspection and enter a VIN.
2. Return to the home page before completing the inspection.
3. Confirm the draft appears with a `CONTINUE` action.
4. Continue the draft and verify that vehicle and checklist data are retained.
5. Start another inspection and submit the same VIN.
6. Confirm the application offers `Continue Draft` and `Start New` choices.
7. Test both choices and verify that the selected draft remains active.
8. Delete a draft and confirm it is removed locally and from the cloud after synchronization.

## 4. Offline Synchronization Testing

Offline functionality is a core feature of Inspectra.

### Test Procedure

1. Sign in with Auth0.
2. Start a new inspection.
3. Edit vehicle details.
4. Update checklist items.
5. Capture photographs.
6. Open browser developer tools.
7. Set the network profile to Offline.
8. Continue modifying the inspection.
9. Verify that the application remains usable.
10. Restore network connectivity.
11. Verify that queued changes are synchronized.
12. Refresh the application.
13. Confirm that the latest inspection data is retained.

### Expected Results

- Local inspection changes are saved immediately.
- Offline operations do not unnecessarily block the inspection workflow.
- Pending mutations remain available for synchronization.
- Queued changes are flushed after network recovery.
- Refreshing the application does not discard locally persisted data.

## 5. Saved Reports Testing

Verify the report lifecycle.

1. Complete an inspection.
2. Generate the PDF report.
3. Save the report.
4. Open the `SAVED REPORTS` section.
5. View the saved report.
6. Regenerate the report.
7. Delete the report.

Verify that:

- Saved reports are displayed correctly.
- Report contents are preserved.
- Regenerated reports reflect the relevant inspection data.
- Deleted reports are removed from the saved reports list.
- Local and cloud persistence behave as expected.

## 6. Authentication and Data Isolation Testing

Verify that authenticated users can access their own inspection data.

### Test Procedure

1. Sign in using an Auth0 account.
2. Create an inspection.
3. Save the inspection.
4. Sign out.
5. Sign in using another account.
6. Verify that the first account's private records are not accessible.

Also verify:

- Unauthenticated API requests are rejected.
- Invalid or expired tokens are rejected.
- Backend operations use the verified Auth0 subject claim.
- Client-supplied user identifiers cannot bypass authorization.

## 7. Multi-Browser Synchronization Testing

Verify cloud persistence across browser sessions.

1. Sign in using an Auth0 account in Browser A.
2. Create an inspection.
3. Update vehicle information and checklist items.
4. Save inspection changes.
5. Open Inspectra in Browser B.
6. Sign in using the same Auth0 account.
7. Verify that the inspection is available.
8. Verify that vehicle defaults and saved reports are available there.

Expected result:

Changes persisted in one browser should be available in another authenticated browser using the same account.

## 8. Collaborative Inspection Testing

Inspectra supports collaborative inspections through authenticated sharing links.

### Test Procedure

1. Sign in using an Auth0 account.
2. Start an inspection.
3. Use `SHARE INSPECTION` to generate a sharing link.
4. Open the link in another browser.
5. Authenticate the second inspector.
6. Update different checklist sections from both browsers.
7. Update vehicle details where applicable.
8. Capture or attach inspection photographs.
9. Observe synchronization between participants.
10. Verify the combined inspection progress.

### Expected Results

- Both inspectors can access the shared inspection when authorized.
- Checklist updates synchronize between participants.
- Vehicle details and photographs synchronize.
- Combined completion progress is reflected.
- Revision-based polling retrieves updated inspection state.
- Each inspector maintains independent navigation.

## 9. API Authentication Testing

An authenticated inspection API request can be tested using cURL.

```bash
curl -i http://localhost:3000/api/inspections \
  -H "Authorization: Bearer <auth0-token>"
```

Replace `<auth0-token>` with a valid Auth0 access token.

### Expected Results

| Scenario | Expected behavior |
|---|---|
| Valid bearer token | Request is authenticated |
| Missing bearer token | `401 Unauthorized` |
| Invalid bearer token | Authentication rejected |
| Expired bearer token | Authentication rejected |

The response for valid requests depends on the API operation and application state.

## 10. Photo Storage Testing

Verify the complete photo upload and retrieval workflow.

1. Start an inspection.
2. Capture a photograph.
3. Verify that the photo is available locally.
4. Request an authenticated presigned upload URL.
5. Upload the photograph to Tigris.
6. Verify that the photo can be retrieved.
7. Reload the application.
8. Verify that the photograph remains associated with the inspection.

Check browser network requests and Tigris configuration if uploads fail.

## 11. Production Build Verification

Before releasing changes, run:

```bash
npx tsc --noEmit
npx tsc -p tsconfig.api.json --noEmit
npm test -- --run
npm run build
npm run lint
```

Review the build output and resolve relevant warnings or errors.

## 12. Regression Testing Checklist

Use this checklist when validating significant changes.

### Core Inspection

- [ ] Inspection creation
- [ ] Draft appears on the home page
- [ ] Draft continuation
- [ ] Same-VIN draft conflict handling
- [ ] Draft deletion
- [ ] Vehicle information updates
- [ ] Checklist Pass/Issue selection
- [ ] Comments and issue descriptions
- [ ] Mandatory photo validation
- [ ] Additional photo attachments
- [ ] Progress calculation
- [ ] Inspection completion

### Reports

- [ ] PDF generation
- [ ] Photo embedding
- [ ] Report download
- [ ] Report saving
- [ ] Report viewing
- [ ] Report regeneration
- [ ] Report deletion
- [ ] Draft removal after report save

### Offline and Persistence

- [ ] Immediate IndexedDB persistence
- [ ] Offline inspection editing
- [ ] Queued database mutations
- [ ] Queued photo operations
- [ ] Network recovery synchronization
- [ ] Application refresh persistence

### Authentication and Security

- [ ] Auth0 login
- [ ] Auth0 logout
- [ ] Valid API authentication
- [ ] Invalid token rejection
- [ ] User-level data isolation

### Collaboration

- [ ] Inspection sharing
- [ ] Authenticated link access
- [ ] Checklist synchronization
- [ ] Vehicle information synchronization
- [ ] Photo synchronization
- [ ] Combined progress updates
- [ ] Independent inspector navigation

---

For development environment configuration, see [DEVELOPMENT.md](DEVELOPMENT.md).

For application architecture, see [ARCHITECTURE.md](ARCHITECTURE.md).
