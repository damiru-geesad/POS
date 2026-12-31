# SmartPOS General Shop Point of Sale System

SmartPOS is a browser-based point of sale system for a general shop. It combines a static HTML, CSS, and JavaScript frontend with an Express API and a MySQL database. The current application supports cashier sales, product and inventory management, reports, receipts, and Admin/Cashier authentication.

> **Project status:** This is an educational project. The repository does not include the initial MySQL table definitions or an automated application test suite. Review [Known Limitations](#21-known-limitations) before using it with live business data.

## Table of Contents

1. [Project Overview](#1-project-title-and-overview)
2. [Project Objectives](#2-project-objectives)
3. [Key Features](#3-key-features)
4. [Roles and Permissions](#4-admin-and-cashier-roles-and-permissions)
5. [Technologies](#5-technologies-used)
6. [Project Structure](#6-project-folder-structure)
7. [System Requirements](#7-system-requirements)
8. [Installation and Setup](#8-installation-and-setup-instructions)
9. [MySQL Database Setup](#9-mysql-database-setup)
10. [Environment Variables](#10-environment-variables-configuration)
11. [Backend Startup](#11-backend-installation-and-startup)
12. [Frontend Startup](#12-frontend-startup-using-vs-code-live-server)
13. [Admin Account Creation](#13-admin-account-creation)
14. [First Login](#14-first-login-and-password-change)
15. [User Management](#15-user-management-and-cashier-account-creation)
16. [API Overview](#16-api-overview)
17. [Database Tables](#17-database-tables-and-relationships)
18. [Security Features](#18-security-features)
19. [Testing](#19-testing-instructions)
20. [Troubleshooting](#20-troubleshooting)
21. [Known Limitations](#21-known-limitations)
22. [Future Improvements](#22-future-improvements)
23. [Screenshots](#23-screenshots)
24. [Author and Project Information](#24-author--project-information)
25. [License](#25-license)

## 1. Project Title and Overview

SmartPOS provides a point of sale workflow for a general shop. Admin users maintain products, adjust stock, manage cashier accounts, and review reports. Cashier users use the POS to create cash sales.

The frontend is served as static files, typically with Visual Studio Code Live Server. The backend listens on port `5000` and connects to MySQL using the configuration in `backend/.env`.

## 2. Project Objectives

- Provide a simple browser-based workflow for recording shop sales.
- Keep product, stock, and sales data in MySQL.
- Separate Admin operations from Cashier POS access.
- Demonstrate frontend, API, database, and authentication integration.
- Provide business summaries and printable browser receipts.

## 3. Key Features

The following features are present in the current source:

- **Dashboard:** product and sales totals, recent transactions, top-selling products, and stock alerts.
- **Point of Sale:** product search, cart quantity controls, amount discount, cash received, stock-checked checkout, and browser receipt printing.
- **Product management:** create, update, delete, search, and filter products. A barcode input can look up a matching product.
- **Inventory:** stock overview, low/out-of-stock indicators, and stock additions or removals.
- **Sales reports:** date-range summary, daily and monthly revenue tables, and a revenue chart.
- **Transactions:** transaction history, invoice/date/status filtering, and transaction details.
- **Settings:** shop and receipt information, appearance, currency, tax-rate, and low-stock preferences saved in the current browser.
- **Authentication:** Admin and Cashier login, password change, logout, and authenticated account information.
- **User Management:** Admin-only user listing and cashier account creation.

Some visible settings are not applied to sales calculations. In particular, the configured tax rate is not used by the backend, and the selected currency is not applied consistently outside the receipt. See [Known Limitations](#21-known-limitations).

## 4. Admin and Cashier Roles and Permissions

| Capability | Admin | Cashier |
|---|---:|---:|
| Sign in, sign out, and change own password | Yes | Yes |
| View and use the POS | Yes | Yes |
| Browse products in the POS | Yes | Yes |
| Create, edit, and delete products | Yes | No |
| View product and stock-management pages | Yes | No |
| Adjust stock | Yes | No |
| View dashboard, reports, and transaction history | Yes | No |
| View and create cashier accounts | Yes | No |
| Create additional Admin accounts through the web UI | No | No |

The frontend hides Admin navigation and redirects Cashiers away from Admin pages. These are user-interface controls only; API authorization is enforced by the backend. A newly created account has `must_change_password` set and must change its password before using protected business or user-management APIs.

There is no public registration endpoint. The initial Admin is created through the interactive backend command described below.

## 5. Technologies Used

| Area | Technologies |
|---|---|
| Frontend | HTML, CSS, browser JavaScript |
| Icons and charts | Font Awesome and Chart.js loaded from CDNs |
| Backend | Node.js, Express |
| Authentication | JSON Web Tokens, HttpOnly cookies, bcrypt |
| Database | MySQL 8.0, `mysql2` |
| Configuration | `dotenv` |

The reports page requires access to its Chart.js CDN resource. Frontend API calls currently target `http://localhost:5000`; see [Known Limitations](#21-known-limitations) for deployment implications.

## 6. Project Folder Structure

The Git repository contains a `SmartPOS/` application directory. The active application package manifest is `SmartPOS/backend/package.json`; the repository-root `package.json` is separate and does not provide the backend start scripts.

```text
repository-root/
├── .gitattributes
├── .github/
│   └── workflows/static.yml
├── README.md
├── package.json
├── package-lock.json
└── SmartPOS/
    ├── README.md
    ├── assets/
    ├── database_check.sql
    ├── database/
    │   └── migrations/
    │       ├── 20261228_01_add_authentication_columns.sql
    │       ├── 20261229_01_allow_nullable_user_password.sql
    │       ├── 20261229_02_add_auth_version.sql
    │       └── 20270101_01_clear_legacy_user_passwords.sql
    ├── backend/
    │   ├── .env.example
    │   ├── .gitignore
    │   ├── auth.js
    │   ├── create-admin.js
    │   ├── db.js
    │   ├── package.json
    │   ├── package-lock.json
    │   ├── server.js
    │   ├── test-db.js
    │   └── users.js
    └── frontend/
        ├── index.html
        ├── css/style.css
        ├── js/script.js
        └── pages/
            ├── inventory.html
            ├── pos.html
            ├── products.html
            ├── reports.html
            ├── settings.html
            ├── transactions.html
            └── users.html
```

`backend/.env` is created locally from `.env.example`; it is not included in the repository and must remain untracked. `node_modules/` directories are generated during dependency installation and are not source files.

## 7. System Requirements

- Node.js and npm. The repository does not pin a Node.js engine version.
- MySQL 8.0, as specified in the existing project documentation.
- Visual Studio Code with the Live Server extension, or another static file server.
- A modern browser.
- Network access to the local MySQL server and, for CDN assets, internet access.

## 8. Installation and Setup Instructions

1. Open or clone the repository and open the `SmartPOS/` directory in Visual Studio Code.
2. Prepare the MySQL database and base tables as described in [MySQL Database Setup](#9-mysql-database-setup).
3. In a terminal, enter the backend directory:

   ```bash
   cd SmartPOS/backend
   ```

   If the terminal is already in `SmartPOS/`, use `cd backend` instead.

4. Install backend dependencies:

   ```bash
   npm install
   ```

5. Copy `backend/.env.example` to `backend/.env`, then configure the local values. Do not commit `.env`.
6. Start the backend using one of the commands in [Backend Installation and Startup](#11-backend-installation-and-startup).
7. Open `frontend/index.html` with VS Code Live Server. The default Live Server origin is normally `http://localhost:5500`; the backend must allow the exact configured origin.
8. Create the initial Admin account and follow the first-login password change flow.

## 9. MySQL Database Setup

The backend expects a database named `smartpos_db` by default. The repository does **not** include a baseline `CREATE TABLE` script. It contains a read-only inspection script (`database_check.sql`) and migrations that alter an existing `users` table; these files do not create the initial `products`, `sales`, `sale_items`, or `users` tables.

Before applying migrations:

1. Create or import the base schema from the project/course schema source used for your installation.
2. Back up any existing database.
3. Confirm that the table and column names match the backend queries.
4. For an existing installation, plan how accounts will receive password hashes and reset credentials. The authentication migrations do not hash legacy passwords.

The migration files are intended to be applied **once, in this order**, to a compatible existing schema. From the `SmartPOS/` directory, open the MySQL command-line client:

```text
mysql -u YOUR_MYSQL_USER -p
```

After entering the database password at the prompt, create/select the database and run each migration:

```sql
CREATE DATABASE IF NOT EXISTS smartpos_db;
USE smartpos_db;
SOURCE database/migrations/20261228_01_add_authentication_columns.sql;
SOURCE database/migrations/20261229_01_allow_nullable_user_password.sql;
SOURCE database/migrations/20261229_02_add_auth_version.sql;
SOURCE database/migrations/20270101_01_clear_legacy_user_passwords.sql;
```

The final migration sets any remaining values in the legacy `users.password` column to `NULL`. It does **not** convert those values to bcrypt hashes. Do not apply it until you have a credential reset/re-provisioning plan and a backup. Do not re-run the earlier migrations blindly; they are not all idempotent.

`database_check.sql` runs `DESCRIBE` and reads `INFORMATION_SCHEMA` metadata for tables and indexes. It is for schema inspection and does not create tables or modify records. The actual database schema, foreign keys, and indexes were not verified as part of this README update.

## 10. Environment Variables Configuration

From the `SmartPOS/backend/` directory, copy the provided example file:

```powershell
Copy-Item .env.example .env
```

On macOS/Linux, the equivalent is:

```bash
cp .env.example .env
```

Edit the local `.env` file and configure the variables listed in `.env.example`:

| Variable | Purpose |
|---|---|
| `DB_HOST` | MySQL server host |
| `DB_USER` | MySQL account used by the backend |
| `DB_PASSWORD` | Password for that MySQL account |
| `DB_NAME` | Database name; migrations currently refer to `smartpos_db` |
| `DB_PORT` | MySQL server port |
| `JWT_SECRET` | Signing secret; authentication requires at least 32 bytes |
| `JWT_EXPIRES_IN` | JWT lifetime; the code defaults to `15m` when unset |
| `FRONTEND_ORIGIN` | Exact browser origin allowed by the backend, including scheme and port |

Do not paste real credentials into this README, source files, issues, or screenshots. **Never commit `.env` to GitHub.** The backend `.gitignore` excludes it; keep that protection in place. Use a newly generated, private `JWT_SECRET` for each deployment.

For local development, the backend uses `http://localhost:5500` as the frontend origin when `FRONTEND_ORIGIN` is unset or set to `http://127.0.0.1:5500` outside production. If Live Server uses another origin or port, configure the exact origin in `.env`.

## 11. Backend Installation and Startup

Run these commands from `SmartPOS/backend/`:

| Command | Effect |
|---|---|
| `npm install` | Install dependencies declared by the backend package |
| `npm start` | Run `node server.js` |
| `npm run dev` | Run the server with nodemon |
| `npm run create-admin` | Run the interactive Admin account creation utility |
| `node test-db.js` | Attempt a database connection and print the connected database name |

The backend listens on port `5000`. Keep its terminal running while using the frontend.

## 12. Frontend Startup Using VS Code Live Server

1. Open the `SmartPOS/frontend/` folder in Visual Studio Code.
2. Open `index.html`.
3. Select **Go Live** in the status bar, or right-click the file and choose **Open with Live Server**.
4. Use the exact origin shown by Live Server when configuring `FRONTEND_ORIGIN`.

The frontend has no build step. Its API URLs are currently hard-coded to `http://localhost:5000`, so changing only `FRONTEND_ORIGIN` does not configure the frontend API host.

## 13. Admin Account Creation

From `SmartPOS/backend/`, run:

```bash
npm run create-admin
```

The command prompts for an Admin full name and username, then prompts for a password without echoing it. It requires an interactive terminal, requires a password of at least 12 characters, hashes it with bcrypt, and sets `must_change_password` to `true`.

The utility refuses to create another Admin if a row with the `admin` role already exists. It is not a public registration endpoint and cannot reset an existing Admin account.

## 14. First Login and Password Change

1. Sign in using the account created by the Admin utility or the credentials provided by an Admin.
2. Accounts with `must_change_password` set are prompted to change their password.
3. The change-password API requires the current password and a new password of at least 12 characters. The new password must not exceed bcrypt's 72-byte limit.
4. Business and user-management APIs reject requests until the required password change is complete.

Login sessions use an expiring JWT in an HttpOnly cookie. Logging out increments the account's authentication version to revoke existing tokens.

## 15. User Management and Cashier Account Creation

An authenticated Admin can open **User Management** and:

- View users with only ID, full name, username, role, and creation date returned by the API. The UI displays full name, username, role, and creation date.
- Create a Cashier account by entering a full name, username, and password.

Cashier creation is restricted to the Admin role. The backend validates the request, checks duplicate usernames, hashes the password with bcrypt, assigns the `cashier` role, and requires a password change at first login. The form does not display or persist the password after submission.

The feature currently supports listing users and creating Cashier accounts only. Editing, disabling, deleting, or resetting an existing account is not implemented.

## 16. API Overview

All routes are served by the backend on port `5000`. “Authenticated” means a valid SmartPOS authentication cookie. “Business access” additionally requires completion of any mandatory password change. Admin routes also require the `admin` role.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/` | Public | Backend health response |
| `POST` | `/api/auth/login` | Public; configured Origin required; rate-limited | Sign in with username and password |
| `POST` | `/api/auth/logout` | Authenticated; configured Origin required | Revoke the current session and clear its cookie |
| `GET` | `/api/auth/me` | Authenticated | Return the current user's safe account fields |
| `POST` | `/api/auth/change-password` | Authenticated; configured Origin required | Change the current user's password |
| `GET` | `/api/users` | Admin; password change complete | List users |
| `POST` | `/api/users/cashiers` | Admin; password change complete; configured Origin required | Create a Cashier |
| `GET` | `/api/pos/products` | Business access: Admin or Cashier | Return product fields used by the POS |
| `POST` | `/api/sales` | Business access: Admin or Cashier | Validate and record a cash sale; update stock transactionally |
| `GET` | `/api/sales` | Admin; password change complete | List sales; optional `search` and `date` filters |
| `GET` | `/api/reports/sales` | Admin; password change complete | Return sales summaries; optional `startDate` and `endDate` |
| `GET` | `/api/dashboard/summary` | Admin; password change complete | Return dashboard summaries; optional `lowStockThreshold` |
| `GET` | `/api/products` | Admin; password change complete | List products |
| `POST` | `/api/products` | Admin; password change complete | Create a product |
| `PUT` | `/api/products/:id` | Admin; password change complete | Update a product |
| `DELETE` | `/api/products/:id` | Admin; password change complete | Delete a product |
| `PATCH` | `/api/products/:id/stock` | Admin; password change complete | Add or remove stock |

The cashier request body for `POST /api/users/cashiers` uses `full_name`, `username`, and `password`. Sale requests include items identified by `product_code` and quantity, a discount, `payment_method`, and `cash_received`. The current POS sends `Cash` as its payment method.

The browser sends API requests with credentials. CORS allows the configured frontend origin; login, logout, password change, and cashier creation also validate the request Origin.

## 17. Database Tables and Relationships

The backend code expects these tables and columns. This list is derived from SQL queries; it is **not** a substitute for a schema file, and actual constraints/types must be checked against the database used for the installation.

| Table | Columns referenced by the backend |
|---|---|
| `products` | `id`, `product_name`, `product_code`, `barcode`, `category`, `price`, `quantity` |
| `sales` | `id`, `invoice_number`, `subtotal`, `discount`, `tax`, `total`, `payment_method`, `created_at` |
| `sale_items` | `id`, `sale_id`, `product_id`, `quantity`, `unit_price`, `subtotal` |
| `users` | `id`, `full_name`, `username`, legacy `password`, `password_hash`, `role`, `must_change_password`, `auth_version`, `created_at` |

The application joins `sale_items.sale_id` to `sales.id` and `sale_items.product_id` to `products.id`. The migrations do not define the base tables or establish these foreign keys. The code also relies on appropriate uniqueness constraints for usernames, product codes, and invoice numbers; the repository does not provide a base schema proving those indexes exist.

The legacy `users.password` column is nullable in the migrations. The final migration sets its values to `NULL`; it does not drop the column or hash legacy values.

## 18. Security Features

- Passwords for accounts created through the current authentication flows are hashed with bcrypt; password hashes are not returned by user-list APIs.
- Authentication uses signed JWTs in HttpOnly cookies and validates the user's current role and authentication version against MySQL. The default token lifetime is 15 minutes; `JWT_EXPIRES_IN` can override it.
- Cookies use `SameSite=Lax` outside production. In production they use `SameSite=None` and the `Secure` flag, so production must use HTTPS.
- Logout and successful password changes increment the authentication version to invalidate prior tokens.
- The backend enforces Admin/Cashier permissions. Frontend navigation restrictions are not the security boundary.
- Business and user-management APIs enforce mandatory first-login password changes.
- Login is limited to five attempts per IP within a 15-minute window using an in-memory counter; this limit is process-local and is not shared between server instances.
- The backend checks the configured frontend Origin for sensitive authentication actions and cashier creation.
- SQL statements use parameterized values.
- `.env` is excluded by `backend/.gitignore`; it must not be committed.

These controls do not replace HTTPS, secure database operations, backups, or deployment-specific review. The application does not include deployment/reverse-proxy configuration.

## 19. Testing Instructions

There is no automated application test suite in the repository. The backend package's `npm test` script currently prints “Error: no test specified” and exits with a failure status; it is not a test runner.

The available connection check is:

```bash
cd SmartPOS/backend
node test-db.js
```

It requests a database connection and reports the selected database name. It does not verify application workflows, schema constraints, migrations, or sales behavior.

After the schema and configuration are prepared, manually verify at least:

1. Admin and Cashier login and logout.
2. First-login password change and rejection of protected actions beforehand.
3. Admin-only product, inventory, report, transaction, and user-management access.
4. Duplicate product/user identifiers and invalid input handling.
5. Successful and failed sales, discount validation, and concurrent stock changes.
6. Report date boundaries, currency/tax settings, and printed receipt totals.

## 20. Troubleshooting

| Problem | Checks |
|---|---|
| Backend reports authentication unavailable | Set `JWT_SECRET` in `backend/.env` to a private value at least 32 bytes long, then restart the backend. |
| Database connection fails | Confirm MySQL is running and that the local `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `DB_PORT` are correct. Do not paste credential values into issues or logs. |
| `Unknown column` or missing-table errors | The repository has no base schema script. Confirm that the expected tables and columns exist before applying migrations. |
| Browser requests fail CORS checks | Set `FRONTEND_ORIGIN` to the exact Live Server origin, including scheme, hostname, and port. Restart the backend after changing `.env`. |
| Browser cannot reach the API | Confirm the backend is running on port `5000`. The frontend currently calls `http://localhost:5000` directly. |
| Existing account cannot sign in after authentication migrations | A legacy account may have a `NULL` `password_hash`; the login flow does not authenticate against the legacy `password` column. Use an approved credential re-provisioning process before clearing legacy values. |
| Admin creation says an Admin already exists | The bootstrap command deliberately refuses to create a second Admin. It does not reset existing accounts. |
| Report chart is missing | The reports page loads Chart.js from jsDelivr; check browser network access and the browser console. |

## 21. Known Limitations

- No base database schema or migration runner is included; actual foreign keys and indexes depend on the database installation.
- Authentication migrations add `password_hash` as nullable and do not convert legacy passwords. Existing accounts without hashes cannot use the current login flow.
- `20270101_01_clear_legacy_user_passwords.sql` clears legacy password values. It must not be run before planning account recovery and backing up the database.
- Tax rate is stored as a browser setting but the backend currently records tax as zero.
- Currency preferences are browser-local; POS cart, checkout, reports, and dashboard display Rs. even when USD is selected for the receipt.
- Shop settings use browser `localStorage`; they are not shared or backed up by the backend.
- The frontend API host is hard-coded to `http://localhost:5000`, and the backend port is hard-coded to `5000`.
- Product category filter choices are limited to Food, Drinks, and Electronics.
- Sales history does not retain cash received/change. Sale item names and product codes are read from the current product record, not stored as sale-time snapshots.
- User Management cannot edit, disable, delete, or reset accounts.
- The POS currently submits cash payments only. Card/payment-terminal integration, refunds, and cancellation workflows are not implemented.
- No automated application tests, backup/restore tooling, customer-management feature, or deployment configuration is included.

## 22. Future Improvements

Potential extensions, not currently implemented, include:

- Provide and maintain a baseline schema and repeatable migration tooling.
- Add automated backend and frontend tests.
- Add a controlled account reset, disable, and recovery workflow.
- Store business settings, currency, and tax policy centrally and apply them in server-validated sale calculations.
- Preserve sale-time product descriptions and tender/change details.
- Add pagination for growing transaction and user lists.
- Add customer management, refunds, and transaction cancellation with audit records.
- Add barcode hardware and receipt-printer integrations.
- Add backup/restore procedures and production deployment configuration.

## 23. Screenshots

No screenshots are currently included in the repository. Add screenshots here when available:

- **Dashboard:** screenshot placeholder
- **Point of Sale:** screenshot placeholder
- **Products and Inventory:** screenshot placeholder
- **Reports and Transactions:** screenshot placeholder
- **User Management:** screenshot placeholder

## 24. Author and Project Information

- **Project:** SmartPOS General Shop Point of Sale System
- **Purpose:** Educational project
- **Author:** Damiru Geesad
- **Project information already present in the repository:** Computer Science Undergraduate

## 25. License

There is no repository-level `LICENSE` file. `backend/package.json` declares `ISC` package metadata, but the repository does not include a license text establishing a repository-wide license. Confirm the intended license with the project author before redistribution.
