# QUIZVERSE 3 • Render Free edition

**[Start here • Tamil / Tanglish deployment guide](DEPLOY_TAMIL.md)**

This is the uploaded QUIZVERSE Internet application with the existing editor, visual assets, multiplayer arena, monitoring, QR invitations and reports. Hosted mode uses a single Node.js 24 process and PostgreSQL. Local SQLite and the original Windows tunnel launchers are still available.

## Hosting

1. Create an empty **Neon Free** PostgreSQL project near your Render region. In Connect, turn pooling off and copy the direct connection URL. If you have a previous database, follow [the migration instructions](MIGRATION.md) **before** the first launch.
2. Upload the contents of this folder to a private GitHub repository. Keep render.yaml and package.json at repository root. Never commit .env, local database files, reports, credentials or node_modules.
3. Choose **one** deployment method. On Render choose New → Blueprint and connect the repository to use render.yaml, or choose New → Web Service and enter the settings below manually. Check that the instance type is Free. Use one instance. Avoid automatic releases during live events.
4. Set the secrets in Render. On the first launch the app creates the PostgreSQL tables and initializes the administrator. The initial password is never printed in hosted mode. Subsequent deployments leave the database account alone.
5. Open the Render service URL with /login appended. Use **admin**. Create a quiz or import the example CSV, publish and host. Share the complete /join/ link or QR plus the separate eight-character code. The home page alone cannot join a session.

| Render setting | Value |
|---|---|
| Runtime | Node.js 24, selected by the bounded package.json engines range |
| Build | `npm ci --omit=dev --no-audit --no-fund` |
| Start | `npm start` |
| Health | `/api/health` |
| Plan | Free, one web service |
| NODE_ENV | production |
| DATABASE_URL | Private Neon PostgreSQL URI. Use the same database, branch and role on every deployment. |
| ADMIN_PASSWORD | Private, unique initial password. 10 characters minimum, maximum 72 UTF-8 bytes. |
| PORT and RENDER_EXTERNAL_URL | Render supplies both automatically. |
| PUBLIC_URL | Omit on Render unless configuring a custom HTTPS origin. When set, always use that origin for admin and students. |

The health endpoint checks the HTTP process. PostgreSQL is checked and initialized at startup. Log in and test a real quiz to verify full functionality. If startup fails, verify the PostgreSQL URL, database role permissions, the selected branch and administrator password length. A hosted process refuses to start without PostgreSQL. Local tunneling software, separate frontend hosting and paid disks are unnecessary on Render.

## What persists and what can interrupt a round

- PostgreSQL is authoritative for hosted accounts, login digests, quizzes, session snapshots, registration, tickets, answers, scores, rankings, invitations and violations. Passwords use bcrypt. Remote PostgreSQL connections require TLS certificate verification. No permanent data depends on Render's local disk.
- The web app, API and Socket.IO share Render's assigned port on 0.0.0.0. Browser requests are same-origin. Login cookies are HttpOnly, Secure and SameSite Strict on the hosted site. The administrator login is internet accessible in this mode. Use a strong unique password and share only student links.
- Keep one process per database. Live socket connections and presence are in memory. A new process takes ownership, pauses interrupted running questions at the last saved checkpoint and returns interrupted countdowns to the lobby. Reopen Monitor and resume. Reconnect with the original browser profile and domain. In-flight requests without a receipt may require verification. Finish sessions before deploying.
- Render Free may sleep or restart. Allow a cold start before class. Neon Free has storage and compute quotas. Avoid large images. These plans have no guarantee of unlimited capacity, uninterrupted delivery or indefinite recovery. Maintain private database backups. Render's free managed PostgreSQL expires after 30 days, so the Blueprint does not create one.
- The optional leaderboard includes names and masked rolls. Disable public standings for private sessions. Anyone with the full invitation and code may submit a name and roll. This does not verify a student's legal identity.
- For local use see [Windows instructions](LOCAL_WINDOWS.md). For automated checks and limits see [Testing](TESTING.md).

## Provider references

[Render Free](https://render.com/docs/free) · [Port configuration](https://render.com/docs/web-services#port-binding) · [WebSockets](https://render.com/docs/websocket) · [Blueprints](https://render.com/docs/blueprint-spec) · [Neon Free](https://neon.com/pricing) · [Neon connection strings](https://neon.com/docs/connect/connect-from-any-app)
