# NexaPOS

<img width="1536" height="1024" alt="Designer" src="https://github.com/user-attachments/assets/335fee38-b23d-4aab-86b3-8f5f9030cef7" />


**Retail point-of-sale and store-management platform | Development sandbox**

NexaPOS is a modular POS and retail operations project being developed for independent retailers, initially informed by Royal Foodland workflows. Its intended scope includes checkout, register control, product catalog, inventory, purchasing, administration, and operational reporting. The architecture is being designed to support multiple stores and registers in the future.

> **Status (December 2026): Active development / prototype. Not production-ready.** The checkout UI and several reporting workflows work in the sandbox, and a PostgreSQL-backed product catalog is now readable from Admin. Important workflows, persistence, permissions, payment integrations, inventory accounting, and security controls are incomplete. Do not use this build for real customer payments or as an authoritative accounting system.

## Project snapshot

| Area                                          | Current state                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| React POS checkout                            | Implemented in sandbox; edge cases remain                                                              |
| Cash, Debit, Credit, Gift Card, mixed tender  | Simulated payment flows; no live terminal processing                                                   |
| Canadian cash rounding                        | Exact and manual cash scenarios tested; Quick Cash and mixed-tender edge cases still need verification |
| Transaction history and receipt printing      | Implemented; browser-local transaction records                                                         |
| Register opening, closing, denomination count | Implemented; session persistence and reconciliation require further regression testing                 |
| X report, Z finalization and Z history        | Implemented; detailed Royal Foodland-style report is in progress                                       |
| Cash-rounding summaries in reports            | Implemented in X, finalized Z, and Z history; historical records may lack fields                       |
| Admin shell and organization settings         | Implemented foundation                                                                                 |
| Product catalog database                      | PostgreSQL schema migrated; 10 demo products seeded                                                    |
| Admin product list                            | Reads PostgreSQL through Express API; search and list implemented                                      |
| Add/Edit product                              | Not implemented yet                                                                                    |
| POS product source                            | Still `src/data/products.js`, **not** PostgreSQL                                                       |
| Inventory, purchasing, permissions            | Planned; not operational                                                                               |

## Technology stack

| Layer                       | Technology                                             | Purpose                                                                           |
| --------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Frontend                    | React 19, Vite 8, JavaScript ES modules                | POS and Admin UI                                                                  |
| UI styling                  | Tailwind CSS 4, Lucide React                           | Styling and icons                                                                 |
| Backend                     | Node.js, Express, CORS, dotenv                         | Local REST API                                                                    |
| Database                    | PostgreSQL 18 in Docker Desktop / WSL2                 | Relational catalog storage                                                        |
| Data access                 | Prisma ORM / Client 7.10.1, `@prisma/adapter-pg`, `pg` | Schema, migrations, queries                                                       |
| Current browser persistence | `localStorage`                                         | Transactions, Z reports, closing drafts, register session and other sandbox state |
| Version control             | Git                                                    | Source and migration history                                                      |

Versions above reflect the development environment at the time of this README. Node.js 26.13.0 and npm 11.20.0 were used during setup; confirm compatibility before upgrading dependencies.

## Repository structure

```text
NexaPOS-Sandbox/
├── src/
│   ├── App.jsx                         # POS state, payments, register and reports
│   ├── pages/
│   │   ├── POSPage.jsx
│   │   ├── LoginPage.jsx
│   │   └── RegisterControlPage.jsx
│   ├── admin/
│   │   ├── AdminPage.jsx
│   │   ├── organization/OrganizationSettings.jsx
│   │   └── products/ProductManagement.jsx
│   ├── components/
│   │   ├── transactionHistory.jsx
│   │   ├── Header.jsx
│   │   └── Shell.jsx
│   ├── reports/ZReportHistory.jsx
│   ├── data/
│   │   ├── products.js
│   │   ├── categories.js
│   │   ├── lotteryActions.js
│   │   └── cashDenominations.js
│   ├── services/
│   │   ├── organizationService.js
│   │   └── productService.js          # Browser localStorage catalog service; not API-backed yet
│   └── config/posSettings.js
├── server/
│   ├── src/
│   │   ├── index.js                    # Express health and read-only products endpoints
│   │   └── seedProducts.js            # Demo catalog import
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/
│   ├── prisma.config.ts
│   ├── .env                             # Local secret, never commit
│   └── package.json
├── public/
├── package.json
└── README.md
```

## Getting started on Windows

### Prerequisites

- VS Code, Node.js and npm
- Docker Desktop running with Linux/WSL2 backend
- Git (optional for running; required for version control)
- An available local PostgreSQL port `5432`

### 1. Start PostgreSQL

The development database was created as a Docker container named `nexapos-db`, using a persistent volume named `nexapos-pgdata`, and bound to `127.0.0.1:5432`.

From PowerShell:

```powershell
# Start an existing container (do not create a second one)
docker start nexapos-db

docker ps

docker exec nexapos-db pg_isready -U nexapos_user -d nexapos
```

If setting up on a **new computer**, create a new database and volume using your own strong password. Do not reuse or commit development credentials. PostgreSQL 18's Docker volume mount location is `/var/lib/postgresql`. Do not remove the existing `nexapos-pgdata` volume casually: Git does not back it up.

### 2. Configure backend environment

Create `server/.env` locally with your own connection credentials:

```dotenv
DATABASE_URL="postgresql://nexapos_user:REPLACE_WITH_YOUR_PASSWORD@localhost:5432/nexapos?schema=public"
```

URL-encode reserved characters in the password. Keep this file out of Git and do not expose `DATABASE_URL` through Vite's `VITE_` environment variables or frontend code.

### 3. Install dependencies and apply migrations

Run in a terminal from the project root:

```powershell
cd server
npm install
npx prisma migrate deploy
npx prisma generate
```

Use `prisma migrate dev` only when intentionally developing a new migration. The existing migrations create Department, Category, Vendor, Product, and the nullable unique `legacyId` field.

**Optional demo catalog import** (for a fresh database only):

```powershell
node src/seedProducts.js
```

The seed script imports the 10 demonstration products from `src/data/products.js` and skips products already matching their `legacyId`. It does not populate real vendors, purchase costs, or inventory.

### 4. Start the backend API

From `server/`:

```powershell
node src/index.js
```

The backend listens locally at `http://localhost:3001`.

Verify in a browser:

- `http://localhost:3001/api/health` — Express health
- `http://localhost:3001/api/db-health` — database connectivity
- `http://localhost:3001/api/products` — read-only product list with department, category and vendor relations

The `/api/products` endpoint should return the 10 seeded demo products after import. It is currently **read-only**; Add/Edit API routes are not implemented.

### 5. Start the frontend

Open a **second terminal** from the repository root:

```powershell
npm install
npm run dev
```

Open the local URL Vite displays (normally `http://localhost:5173`). The backend's CORS configuration currently expects that origin. If Vite chooses another port, adjust the backend configuration intentionally rather than disabling CORS broadly.

### 6. Use the sandbox

1. Open the POS application and use its demo login flow.
2. Open a register and enter the opening cash float.
3. Add demo items, test checkout and split tender, and inspect Transaction History.
4. Use Register Control for X Report and closing-count draft.
5. Finalize a Z Report **only when intentionally closing a test business day**; finalization archives and clears active-day transactions.
6. Navigate to **Admin → Products** to view the PostgreSQL catalog. Add/Edit controls are not yet functional.

**Do not assume** the frontend and backend are fully integrated: POS checkout still uses hardcoded demo products and browser-local transaction storage.

## Features and current behavior

### POS and payment flow

- Demo product tiles, categories, product search, cart quantity adjustment, and item removal.
- Age-verification prompt for restricted products.
- Lottery and scratch sale/payout UI foundations.
- Simulated Cash, Debit, Credit and Gift Card tenders.
- Mixed tender with payment-line breakdown in history and receipts.
- Configurable demo credit surcharge calculation in `src/config/posSettings.js`; the rate is a prototype setting, **not** an assurance of legal or network compliance.
- Cash rounding to the nearest CAD $0.05 for final cash settlement, while electronic settlement retains cents.
- Tested examples: $5.74 cash settled at $5.75; $10 tender returns $4.25; $2 cash + $3.74 debit on a $5.74 sale has no cash-rounding adjustment.
- Known gaps: Quick Cash change/rounding, mixed-tender cash-final scenarios, and the manual Cash modal's remaining-due display need further verification.

**Payment safety:** Debit/Credit buttons are sandbox simulations. There is no actual payment processor authorization, terminal settlement, gift-card ledger, or PCI-compliant payment handling.

### Transactions and receipts

- Current-day transaction records in `localStorage`.
- Archived transactions included in finalized Z reports and searchable in Transaction History.
- Payment methods, amounts applied, cash tendered, change, surcharge, and cash-rounding details.
- Printable transaction detail view.
- Earlier test transactions may have incomplete or inconsistent historical rounding fields; do not silently rewrite financial history.

### Register and reports

- Opening float, register session timestamp, closing-count draft and denomination counting.
- Expected drawer based on opening float, cash applied, net cash rounding, and modeled lottery/scratch payouts.
- Counted cash and over/short variance.
- X report is a current-day snapshot; Z finalization archives a business day and clears the active transaction list.
- Z history includes opening/closing details, sales, tenders, rounding, lottery/scratch and cash reconciliation.
- Detailed Royal Foodland-style reporting is **in progress**: department sales, hourly sales, tax breakdown, operational counts, and robust paid-in/paid-out controls remain to be built.
- Known risk: a legacy `zreport` route in `App.jsx` has a separate close action. The authoritative close path should be `finalizeClosingDay()`; consolidate or remove the old route before production use.

### Administration and catalog

- Existing Admin shell: Dashboard, Organization, POS Layouts, Products, Users & Security, Payments, Devices, Tax & Compliance, Reports, Receipts & Documents, Inventory, System Settings.
- Organization Settings foundation is connected.
- Admin Products table loads from `GET /api/products` and supports searching; missing purchase cost displays **Not Set**.
- Database models include Department, Category, Vendor and Product with name, SKU, barcode, cost, price, tax flags, deposit, age restriction, active state and inventory-tracking flag.
- Seeded demo records have no real SKU, barcode, vendor, purchase cost, or stock quantities.
- `legacyId` maps database products back to the original numeric demo IDs (1–10).
- Add/Edit, department/category/vendor maintenance and inventory operations are not implemented.

## Database and data ownership

**PostgreSQL currently holds the product catalog only.** The browser still holds operational POS records. The local `productService.js` is a separate localStorage-oriented service and is not the PostgreSQL API. Avoid creating a second, conflicting source of truth when adding writes.

Current database models:

- `Department`
- `Category` (belongs to Department)
- `Vendor`
- `Product` (belongs to Department; optional Category and Vendor; optional unique `legacyId`)

Prisma migrations:

- `20261226155055_initial_product_catalog`
- `20261226160429_add_product_legacy_id`

PostgreSQL Decimal values may be serialized as strings in JSON (for example, `"4.99"`). Convert deliberately at the API/UI boundary and use decimal-safe or integer-cent arithmetic for monetary operations.

### Backup and recovery

Git preserves code and schema migrations, **not** PostgreSQL rows, Docker volumes, or browser localStorage. Establish regular database backups and test restoration before treating this as real store data.

Example development backup from PowerShell (save in a private folder outside the repository):

```powershell
docker exec nexapos-db pg_dump -U nexapos_user -d nexapos -Fc -f /tmp/nexapos.backup
docker cp nexapos-db:/tmp/nexapos.backup "$HOME\Documents\nexapos.backup"
```

Also export or otherwise preserve browser-local transaction data separately before browser resets or machine migrations. Do not commit transaction exports containing customer or business-sensitive data.

## Development roadmap

### Next milestone: Product CRUD

1. Add validated `POST /api/products` and `PUT /api/products/:id` endpoints.
2. Add read endpoints for departments, categories and vendors.
3. Build Admin Add/Edit Item form, including cost, price, barcode, SKU, tax, deposit, vendor, restrictions and active status.
4. Handle duplicate SKU/barcode errors and enforce department/category consistency.
5. Add regression tests before switching the POS catalog to API data.

### Following milestones

1. **Catalog integration:** POS reads active, store-available products from the API; preserve existing cart/receipt compatibility and legacy IDs.
2. **Inventory:** store-specific balances, receiving, adjustments, movements, reorder points and audit trail.
3. **Purchasing:** vendors, purchase orders and receiving workflows.
4. **Reporting:** department and hourly sales, detailed tax and tender reconciliation, finalized/archived Z consistency.
5. **Users and security:** real authentication, roles, permission checks, approval workflows and audit logs.
6. **Retail operations:** refunds, returns, discounts, void controls, paid in/out, and device integrations.
7. **Platform readiness:** multi-store design, offline synchronization, automated tests, backups, observability, deployment and compliance review.

### Known technical debt / risks

- Browser refresh can reset in-progress cart and payment state; register session persistence has been added but needs more testing.
- Register and transaction data are not yet persisted in PostgreSQL.
- Cash payouts and refund behavior are incomplete; current expected-drawer logic is not a complete cash ledger.
- Cash rounding and split-tender flows need systematic automated tests, including negative rounding, over-tender, cash-first/card-last and card-first/cash-last.
- Seed categories currently duplicate department names; proper hierarchy is pending.
- No actual inventory decrement or stock movement ledger exists.
- API has development-only CORS and lacks authentication, authorization, rate limiting and production validation.
- npm previously reported four high-severity dependency advisories; review `npm audit` and remediate deliberately without blindly using `--force`.
- The app is currently under a OneDrive-synced development folder. Take care with concurrent edits and database backups; do not place active PostgreSQL data files directly in OneDrive.

## Git and release notes

Initial local source checkpoint:

- Commit: `f9ebee9`
- Branch at checkpoint: `master`
- Message: `feat: initial NexaPOS POS, Admin and PostgreSQL foundation`

No remote push or database backup is implied by this commit. Commit schema and migration files; never commit `.env`, dependencies, generated Prisma clients, secrets, or database dumps.

## Project direction

NexaPOS aims to become a configurable retail operations product rather than a single-store custom checkout screen. The immediate priority is a reliable, database-backed item catalog and inventory foundation while retaining the tested Royal Foodland-inspired POS workflows. Features marked planned or partially implemented should not be represented as production capabilities.
