# SecureVVerify — Gateway, Authentication, RBAC & Frontend Portals

---

## 1. SecureVVerify Gateway (`SecureVVerify/backend/gateway`, Port `8003`)

The **Auth, Session & Audit Gateway** is the single authenticated control plane between the React frontend and all backend microservices (`:8000`, `:8001`, `:8002`, `:8004`).

### Authentication & Session Security (`gateway/routes/auth.py`, `dependencies.py`, `security.py`)

- **Password Storage:** Bcrypt hashed (`password_hash`); plaintexts are never stored in `gateway.db`.
- **Stateless/Stateful Hybrid Sessions:**
  - Issues an **HttpOnly** JWT cookie (`svv_access_token`, `samesite="lax"`, `path="/api/v1/gateway"`) tied to a persistent `UserSession` row (`jti`) in `gateway.db`.
  - Sliding `expires_at` (`ACCESS_TOKEN_EXPIRE_MINUTES=60`) bounded by a hard `absolute_expires_at` (`MAX_SESSION_HOURS=8`).
  - **Immediate Revocation:** Logging out (`POST /auth/logout`), changing password, or admin account disabling (`PATCH /admin/users/{id}/status`) immediately flips `is_revoked = True` in `user_sessions`, invalidating active JWTs right away.
- **Double-Submit CSRF Protection:** Issues `svv_csrf_token` cookie matched against `X-CSRF-Token` request header on state-changing routes (`POST`, `PATCH`, `PUT`, `DELETE`).
- **Bootstrap Provisioning (`gateway/bootstrap.py`):** On startup, reads `RTO_ADMIN_*` and `RTO_APPROVER_{1..3}_*` configuration (preferring hashed credentials `*_PASSWORD_HASH`) to bootstrap the admin account and fixed 3 approver slots cleanly without hardcoding credentials in source code.

### Strict Server-Side Role-Based Access Control (RBAC)

Three mutually isolated operational roles (`User.role`) are enforced server-side via `require_roles(...)`:

| Role | Intended Persona | Permitted Gateway Operations | Explicitly Restricted (`403 Forbidden`) |
| :--- | :--- | :--- | :--- |
| **`VERIFIER`** | Field / checkpoint officer | `POST /verify/ocr`, `POST /verify/manual`, `POST /verify/ocr-failure`, `GET /verifications/my-history` (own masked records only) | All `/admin/*` endpoints; all `/governance/*` endpoints (`readiness`, `proposals`, `approve`, `execute`, `audit`, `proofs`). |
| **`RTO_APPROVER`** | Independent governance signer (Slot `1`, `2`, or `3` with bound wallet address) | `GET /governance/readiness`, `GET /governance/proposals`, `GET /governance/proposals/{id}`, `GET /governance/audit`, `GET /governance/proofs/{id}`, `POST /governance/proposals/{id}/approve` (strictly for own server-bound `approver_slot`) | Executing proposals (`POST .../execute` returns `403`, enforced exclusively via `require_governance_execute = require_roles(["RTO_ADMIN"])`), provisioning approvers, submitting vehicle verifications, `/admin/*` endpoints, and choosing or overriding another slot (`extra="forbid"` rejects client-supplied `approver_slot` / `wallet_address` with `422`). |
| **`RTO_ADMIN`** | RTO administrator | Full `/admin/*` oversight, analytics, CSV/JSON export, server-proxied Person 2 CRUD (`ADMIN_API_KEY` injected server-side), user status management, `POST /admin/governance/approvers/{slot}/provision`, `GET /governance/*`, and `POST /governance/proposals/{id}/execute` (only after 2 distinct approvals) | Casting approver votes (`POST /governance/proposals/{id}/approve` returns `403`); modifying or disabling `RTO_ADMIN` accounts via user status toggle (`400`). |

### Key Governance Security Guarantees

- **Idempotency Replay Safety (`idempotency_cache`):** Verification (`POST /verify/*`) and governance write requests support `Idempotency-Key` headers stored per `user_id`.
- **Two-of-Three Enforcement:** A proposal with `0` or `1` approvals cannot be executed by `RTO_ADMIN` (`409`); duplicate approval by the same slot fails (`409`); re-executing an already `EXECUTED` proposal fails (`409`).
- **Sanitized Error Relay (`sanitize_failure_message`):** Strips upstream tokens/secrets before returning upstream `HTTPException` details to clients.

---

## 2. Frontend Application (`SecureVVerify/frontend`, Vite Port `5173`)

Built with **React 19.3**, **TypeScript ~6.0**, **Vite 8.3**, **React Router 7.18**, **Tailwind CSS 4.3**, and **Lucide React**. Vite proxies `/api/v1/gateway` to `http://127.0.0.1:8003`.

### Portal Routes & Access Control (`src/App.tsx`, `ProtectedRoute.tsx`)

| Route Pattern | Access | Page / Workflow |
| :--- | :--- | :--- |
| `/` | Public | `LandingPage` — Project overview, workflow summary, portal navigation |
| `/login`, `/login/verifier`, `/login/admin` | Public | `LoginPage` — Role-tabbed Verifier & RTO Admin authentication (zero API-key fields) |
| `/login/approver` | Public | `LoginPage (initialRole="RTO_APPROVER")` — Dedicated RTO Multisig Approver Portal login |
| `/register` | Public | `RegisterPage` — Field Verifier self-registration (`POST /auth/register`) |
| `/unauthorized` | Public | `UnauthorizedPage` — Role-denied fallback landing (`Access Restricted`) |
| `/verifier` | `VERIFIER` | `VerifierOverviewPage` — Stacked mobile / 4-col desktop KPI cards (`StatCard`), quick plate lookup, recent masked activity |
| `/verifier/ocr` | `VERIFIER` | `OcrVerificationPage` — Image upload / webcam capture -> Gateway OCR verification -> privacy proof card |
| `/verifier/manual` | `VERIFIER` | `ManualVerificationPage` — Normalized plate validation -> Gateway manual verification -> formal masked report |
| `/verifier/history` | `VERIFIER` | `VerificationHistoryPage` — Searchable masked audit log (`VALID` status vs `blockchain_status` in separate columns, raw plate never displayed) |
| `/verifier/settings` | `VERIFIER` | `SettingsPage` — Authenticated officer profile, password change, service health check |
| `/admin` | `RTO_ADMIN` | `AdminDashboardOverviewPage` — Separated Supabase registry totals vs Gateway verification attempt breakdown & governance readiness |
| `/admin/verifications/overview`, `/admin/pending`, `/admin/verifications` | `RTO_ADMIN` | Verification attempt drill-downs (OCR vs Manual, pending settlement, filterable activity table + detail drawer) |
| `/admin/registry` | `RTO_ADMIN` | `AdminRegistryPage` — Authoritative Supabase vehicle search, pagination, create/update modals, vehicle audit history |
| `/admin/vehicles/valid`, `/invalid`, `/revoked`, `/unregistered` | `RTO_ADMIN` | Filtered registry and outcome views (`AdminFilteredVehiclesPage`) |
| `/admin/analytics` | `RTO_ADMIN` | `AdminAnalyticsReportsPage` — Daily/weekly/monthly persisted verification trends + CSV/JSON report export |
| `/admin/audit` | `RTO_ADMIN` | `AdminAuditViewerPage` — Cryptographic audit trail showing masked plates, HMAC IDs, SHA-256 commitments, and blockchain state |
| `/admin/governance` | `RTO_ADMIN` | `AdminGovernancePage` — Governance readiness, `PERSON4_ENABLED` status banner, 3 approver slots, proposal inspection, **Execute** button (enabled only when `PERSON4_ENABLED=true`, ready with `>= 2` approvals, and unexecuted), audit table |
| `/admin/users` | `RTO_ADMIN` | `AdminUserManagementPage` — View provisioned users and enable/disable non-admin accounts (revoking active sessions) |
| `/admin/settings` | `RTO_ADMIN` | `SettingsPage` — Admin profile & password management |
| `/approver`, `/approver/proposals`, `/approver/history`, `/approver/settings` | `RTO_APPROVER` | `ApproverDashboardPage` — Server-bound `Slot #1`/`#2`/`#3` identity & bound wallet display (zero client slot switcher, zero Execute button), Proposals & Signing tab, slot-scoped Approval History tab, settings |

### Responsive & UX Polish Completed in Phase 7

- **Mobile Verifier KPI Cards:** `VerifierOverviewPage` uses `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` with `StatCard` flex spacing (`gap-3`, `min-w-0 flex-1`, `shrink-0`) so `375x812` cards never collide with icons.
- **Mobile Drawer State Hygiene:** `Sidebar` hides closed mobile drawers via `-translate-x-full invisible pointer-events-none` (restored at `lg:`) and `AppLayout` clears drawer state on route changes and `Escape`, eliminating off-canvas `Close sidebar` artifacts after viewport resizes.
- **Admin Registry Resilience:** `AdminRegistryPage` adds stale-request guarding (`requestIdRef`), `250ms` search debouncing, a `>6s` upstream latency hint, explicit `Retry` recovery actions, and separated loading/error/empty states without synthetic fallback records.
