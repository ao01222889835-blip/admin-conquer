# Admin Conquer — Backend API & Android Client

Full-stack scaffold implementing strictly separated **normal user registration/login** and **Admin Conquer password-only administrator authentication**.

## Architecture & Guarantees

| Area | Normal Users | Admin Conquer |
| --- | --- | --- |
| **Database tables** | `users`, `user_sessions` | `admin_config`, `admin_sessions`, `admin_audit_logs` |
| **API namespace** | `/api/auth/*` | `/api/admin/*` |
| **JWT signing secret** | `USER_JWT_SECRET` (`typ: "user"`, `aud: "app:user"`) | `ADMIN_JWT_SECRET` (`typ: "admin"`, `aud: "app:admin-conquer"`) |
| **Registration** | Open self-registration (`username`, `email`, `password`). Immediately `active` with `FREE` tier. Zero admin approval required. | Separate password-only admin access. No user registration mixed in. |
| **Activation code** | None | **None required** |
| **Password storage** | Salted `scrypt` hash in SQLite `users` | Salted `scrypt` hash on server only (never in the APK) |
| **Android storage** | `user_session_store` SharedPreferences | `admin_conquer_session_store` SharedPreferences |
| **Android UI** | `UserLoginScreen`, `UserRegisterScreen`, `UserHomeScreen` | Dedicated `AdminConquerLoginScreen`, `AdminConquerDashboardScreen` |

---

## 1. Backend (`/home/antigravity/backend`)

### Setup & Run

```bash
cd backend
cp .env.example .env
npm install
npm test
npm start
```

### Admin Conquer Password Configuration (Server-Side Only)

Resolution order on server boot:
1. **`ADMIN_PASSWORD_HASH`** env var (recommended for production) — pre-hashed `scrypt$...` string.
2. **`ADMIN_PASSWORD`** env var — hashed with `scrypt` immediately on startup (never stored plaintext in SQLite).
3. **Persisted hash in SQLite `admin_config` table** — updated via `PUT /api/admin/auth/password` or `npm run admin:set-password`.
4. **Initial default seed on first boot:** `20262027` (hashed immediately into SQLite; server logs a warning reminding operators to rotate it in production).

### Helper CLI Scripts

Generate a hash for `ADMIN_PASSWORD_HASH`:
```bash
npm run admin:hash-password -- "YourStrongPassword"
```

Rotate the SQLite-stored admin password and revoke all existing admin sessions:
```bash
npm run admin:set-password -- "YourStrongPassword"
```

### API Endpoints

#### Normal Users (`/api/auth/*`)
- `POST /api/auth/register` — `{ username, email, password }` → creates active `FREE` user immediately (ignores any extra fields like `role`, `accountTier`, `isAdmin`, `status`).
- `POST /api/auth/login` — `{ identifier | email | username, password }` → returns user token + profile.
- `GET /api/auth/me` — Bearer user token → returns user profile.
- `POST /api/auth/logout` — Bearer user token → revokes user session.

#### Admin Conquer (`/api/admin/*`)
- `POST /api/admin/auth/login` — `{ password }` → direct password login, **no activation code**.
- `GET /api/admin/auth/me` — Bearer admin token → returns admin session metadata & `passwordSource`.
- `POST /api/admin/auth/logout` — Bearer admin token → revokes admin session.
- `PUT /api/admin/auth/password` — Bearer admin token + `{ currentPassword, newPassword }` → updates DB password hash and revokes all prior admin sessions. (Returns HTTP `409` if overridden by `ADMIN_PASSWORD` / `ADMIN_PASSWORD_HASH` env var.)
- `GET /api/admin/users?search=` — Bearer admin token → returns user counts (`totalUsers`, `activeUsers`, `freeUsers`) and user list (never exposes `password_hash`).

---

## 2. Android App (`/home/antigravity/android`)

- Stack: **Kotlin**, **Jetpack Compose**, **Material 3**, **Navigation Compose**, **Retrofit / OkHttp**.
- **Zero secrets in the APK:** No default password, password hash, JWT secret, or activation code appears anywhere in the Android codebase or `BuildConfig`.
- Default debug backend URL: `http://10.0.2.2:3000/` (Android Emulator → host machine). Cleartext HTTP is enabled **only** in `src/debug/AndroidManifest.xml`. Release builds enforce HTTPS.

### Build with Custom Backend URL

```bash
cd android
gradle :app:assembleDebug -PAPI_BASE_URL=http://10.0.2.2:3000/
```

For production release builds:
```bash
gradle :app:assembleRelease -PAPI_BASE_URL=https://api.your-domain.com/
```

---

## 3. One-Click Cloud Deploy (Render Free Tier)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ao01222889835-blip/admin-conquer)

1. Tap **Deploy to Render** above.
2. Render creates `admin-conquer-backend` using `Dockerfile` (Node 22 + SQLite) and auto-generates distinct `USER_JWT_SECRET` and `ADMIN_JWT_SECRET` values.
3. Optional: to change the initial default admin password (`20262027`), add `ADMIN_PASSWORD_HASH` (or `ADMIN_PASSWORD`) in Render **Dashboard → Environment**.
4. Copy the live `https://...onrender.com/` URL and trigger **Actions → Build Android APK** in GitHub with that URL in `api_base_url`.
