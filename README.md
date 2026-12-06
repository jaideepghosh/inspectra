<div align="center">
<img src="https://inspectra.jaideepghosh.com/logo.png" alt="Inspectra" width="200"/>

**Buyer-focused Vehicle Pre-Delivery Inspection Platform**

[Website](https://inspectra.jaideepghosh.com) · [Report a Bug](https://github.com/jaideepghosh/inspectra/issues/new?template=01-bug-report.yml) · [Request a Feature](https://github.com/jaideepghosh/inspectra/issues/new?template=02-feature-request.yml)

</div>

Inspectra is an open-source, buyer-focused **Pre-Delivery Inspection (PDI)** application for cars and motorcycles. It guides users through structured inspections, captures photographic evidence, and generates professional PDF reports.

Built with an offline-first architecture and secure authentication powered by **Auth0**, Inspectra is designed for individual buyers, dealerships, inspection agencies, marketplaces, and fleet operators.

![Inspectra Screens](https://github.com/user-attachments/assets/89ddeec0-4049-43b7-8446-56b79ab17e2b)

## Why Inspectra?

Buying or receiving a vehicle without a proper inspection can lead to hidden defects, disputes, and unexpected repair costs.

Inspectra addresses this problem through a structured, evidence-based inspection workflow that helps ensure critical components are checked and documented.

With Inspectra, you get:

- **Standardized inspections:** Structured checklists to minimize missed inspection points.
- **Verifiable evidence:** Mandatory photographs and supporting images.
- **Professional reports:** Downloadable PDF reports suitable for sharing and record keeping.
- **Secure authentication:** Auth0-powered authentication and access control.
- **Offline-first operation:** Continue inspections during intermittent connectivity.
- **Collaborative inspections:** Allow multiple authenticated inspectors to contribute to an inspection.

## Key Features

### Guided Vehicle Inspections

Follow structured, step-by-step inspection workflows covering:

- Vehicle identity and documentation
- Exterior and body condition
- Wheels and tyres
- Suspension
- Brakes
- Engine and controls
- Electrical systems
- Instruments and accessories

### Photo Evidence

Capture mandatory photographs to create verifiable inspection documentation:

- Front view
- Rear view
- Side view
- Chassis number
- Odometer

Additional photographs can be attached to individual checklist items.

### Issue Tracking

Mark checklist items as **Pass** or **Issue**, add detailed comments, and attach supporting photographs to document defects.

### Professional PDF Reports

Automatically generate downloadable PDF reports containing vehicle information, inspection results, timestamps, comments, and embedded photographic evidence.

### Offline-First Storage

New inspections are immediately saved as drafts in IndexedDB and displayed on the home page alongside saved reports. Draft changes made while offline are queued and synchronized when authentication and network connectivity become available. Saving a report removes its draft.

### Collaborative Inspections

Share an authenticated inspection link with peer inspectors.

Vehicle details, checklist updates, photographs, and completion progress synchronize through revision-based polling, while each inspector maintains independent navigation.

### Secure Authentication

Auth0 provides authentication, while authenticated backend APIs enforce user-level data isolation.

### Mobile-First Experience

A responsive interface optimized for mobile devices, including integrated camera support for capturing inspection evidence.

## Architecture Overview

Inspectra follows an offline-first architecture:

| Technology | Responsibility |
|---|---|
| React / Vite | Frontend application |
| IndexedDB | Local inspection and report storage |
| Supabase PostgreSQL | Cloud persistence |
| Tigris | Inspection photo storage |
| Auth0 | Authentication and access control |
| Vercel Serverless Functions | Authenticated backend APIs |

Local writes happen immediately. Database and photo mutations are queued when offline and flushed automatically after authentication or network recovery.

For more details, see [Architecture Documentation](docs/ARCHITECTURE.md).

## Getting Started

To run Inspectra locally, you will need:

- Node.js 18 or later
- An Auth0 application
- A Supabase PostgreSQL database
- A Tigris storage bucket and credentials
- Vercel CLI

Start by reading the [Development Guide](docs/DEVELOPMENT.md).

It covers dependency installation, environment configuration, database initialization, local development, and storage configuration.

## Testing

Inspectra includes TypeScript checks, automated tests, linting, and production build verification.

See [Testing Documentation](docs/TESTING.md) for detailed instructions.

## Contributing

Contributions are welcome!

Whether you want to fix a bug, improve the interface, introduce a feature, enhance documentation, or improve reliability, your contributions are appreciated.

Please read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes.

## Ideal Use Cases

- Car and motorcycle buyers performing pre-delivery inspections.
- Dealerships verifying vehicle condition before handover.
- Inspection agencies documenting vehicle condition.
- Marketplaces enabling trustworthy buyer reports.
- Fleet managers auditing vehicle health.

## Project Documentation

| Document | Description |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | System architecture and data flow |
| [Development](docs/DEVELOPMENT.md) | Local setup and configuration |
| [Testing](docs/TESTING.md) | Test procedures and verification |
| [Contributing](CONTRIBUTING.md) | Contribution guidelines |

## License

Inspectra is an open-source project. Refer to the repository's license file for applicable licensing terms.

---

<div align="center">

**Inspectra — Inspect with confidence.**

</div>
