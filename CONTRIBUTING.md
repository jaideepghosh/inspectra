# Contributing to Inspectra

Thank you for considering contributing to Inspectra!

Inspectra is an open-source vehicle Pre-Delivery Inspection (PDI) platform designed to make vehicle inspections more structured, transparent, and reliable.

We welcome contributions from developers, designers, testers, documentation writers, and anyone interested in improving vehicle inspection workflows.

## Ways to Contribute

There are several ways to contribute:

- **Bug fixes:** Identify and resolve defects.
- **Features:** Introduce improvements to inspection workflows.
- **UI/UX improvements:** Enhance usability, accessibility, and responsive layouts.
- **Performance:** Improve application performance and synchronization.
- **Testing:** Add automated tests and improve test coverage.
- **Documentation:** Improve setup instructions, architecture documentation, and user guides.
- **Security:** Help identify and resolve security weaknesses.

## Before You Start

Familiarize yourself with the project documentation:

- [README.md](README.md) – Project overview and features.
- [Architecture](docs/ARCHITECTURE.md) – Application architecture and data flow.
- [Development Guide](docs/DEVELOPMENT.md) – Local setup and configuration.
- [Testing Guide](docs/TESTING.md) – Verification and testing procedures.

## Development Setup

### Prerequisites

- Node.js 18 or later
- npm
- Auth0 application
- Supabase PostgreSQL database
- Tigris storage bucket
- Vercel CLI

Follow the [Development Guide](docs/DEVELOPMENT.md) to configure your environment.

### Fork and Clone

1. Fork the repository on GitHub.
2. Clone your fork.

```bash
git clone https://github.com/<your-username>/inspectra.git
cd inspectra
```

3. Install dependencies.

```bash
npm install
```

4. Configure environment variables using the Development Guide.
5. Start the local development environment.

```bash
npx vercel dev
```

## Creating a Branch

Create a dedicated branch for your changes.

```bash
git checkout -b feature/your-feature-name
```

Suggested branch naming conventions:

| Type | Prefix | Example |
|---|---|---|
| New feature | `feature/` | `feature/car-inspection` |
| Bug fix | `fix/` | `fix/photo-upload` |
| Documentation | `docs/` | `docs/update-architecture` |
| Refactoring | `refactor/` | `refactor/sync-service` |
| Tests | `test/` | `test/inspection-api` |

## Code Guidelines

Please follow these principles when contributing:

### General

- Follow existing project conventions and coding patterns.
- Keep changes focused and maintainable.
- Prefer reusable components and utilities.
- Avoid unnecessary dependencies.
- Remove unused code and debugging statements.
- Use clear and descriptive names.

### Frontend

- Maintain responsive and mobile-first layouts.
- Preserve accessibility and usability.
- Support integrated camera workflows where applicable.
- Keep user-facing error messages meaningful.

### Offline-First Functionality

Offline support is a core part of Inspectra.

Changes should:

- Preserve immediate local persistence.
- Avoid making core inspection functionality unnecessarily dependent on network connectivity.
- Ensure queued mutations are handled correctly.
- Consider network recovery and synchronization failures.
- Avoid overwriting newer inspection revisions with stale data.

### Backend and Security

- Validate authenticated API requests.
- Preserve user-level data isolation.
- Never trust client-provided user identifiers for authorization.
- Keep sensitive credentials on the server.
- Never commit `.env.local` or other secrets.
- Validate inputs and handle errors appropriately.

### Documentation

Update documentation whenever changes affect:

- Application functionality.
- Environment variables.
- API behavior.
- Database schema.
- Architecture.
- Development or testing procedures.

## Testing Requirements

Before submitting a pull request, run the applicable verification commands:

```bash
npx tsc --noEmit
npx tsc -p tsconfig.api.json --noEmit
npm test -- --run
npm run build
npm run lint
```

Also test relevant application behavior, particularly:

- Inspection creation and editing.
- Mandatory photo capture.
- Offline operation.
- Synchronization after network recovery.
- Report generation.
- Authenticated API access.
- Collaborative inspection updates.

Refer to [TESTING.md](docs/TESTING.md) for detailed instructions.

## Commit Guidelines

Write descriptive commit messages explaining the purpose of your changes.

Examples:

```text
feat: add car inspection workflow
fix: handle failed photo uploads
docs: update development setup
refactor: improve inspection synchronization
test: cover collaborative inspection updates
```

## Pull Request Process

1. Ensure your branch contains the latest relevant changes from the main branch.
2. Run the required verification commands.
3. Commit your changes with descriptive messages.
4. Push your branch to your fork.
5. Open a pull request against the `main` branch.

### Pull Request Description

Include:

- A clear summary of the changes.
- The problem being addressed.
- Implementation details where relevant.
- Related issue references.
- Tests performed.
- Screenshots or recordings for UI changes.

Keep pull requests focused on a single feature or logical change wherever possible.

## Reporting Bugs

When opening a bug report, provide:

- A clear description of the problem.
- Steps to reproduce.
- Expected behavior.
- Actual behavior.
- Browser and device information.
- Relevant screenshots, logs, or error messages.

Please avoid including authentication tokens, passwords, or other sensitive information in issue reports.

## Suggesting Features

Feature requests should describe:

- The problem or user need.
- The proposed solution.
- Expected behavior.
- Potential impact on existing functionality.

## Community Guidelines

Please be respectful, constructive, and collaborative.

We encourage discussions, feedback, and alternative implementation ideas. Healthy technical discussion helps make Inspectra better.

Thank you for contributing to Inspectra!

**Inspect with confidence.**