# Verification notes

The uploaded archive contained 31 files and no database. The updated project retains every original path. The editor, graphics, sample banks, styles, report tools and local launcher workflow are included.

## Checks run during preparation

- Node 24 on Linux. The same API and Socket.IO test passed with SQLite and a real isolated PostgreSQL server. It checks wrong credentials, protected API routes, link/code mismatches, QR decoding, private leaderboard access, duplicate rolls, duplicate answers, timer controls, four-player scoring, disqualification, crash recovery, saved results, password rotation, logout and 24 clients submitting concurrently.
- The Chromium test passed with both the local two-listener layout and the hosted single-listener layout. It terminates HTTPS at a local test relay, uses five separate player profiles at widths of 375, 390, 414, 820 and 1360 pixels plus admin and display screens, and verifies CSV upload, registration, answers, pause/resume, reload, podium, results, CSV download and charts.
- A generated test database from the previous QUIZVERSE code was migrated to empty PostgreSQL. The importer checked 12 tables. Password verification, all five result rows, opening the old quiz and saving a new quiz with the next ID passed. Repeating the import refused the populated target.
- Startup without DATABASE_URL in production failed as intended. The included Render configuration is for one service with a separate external database.

## Running the checks yourself

Use Node 24, run npm ci including development dependencies, then npm test. For npm run test-ui install Chrome and OpenSSL on PATH, or set CHROME_PATH to a local Chromium executable. Run suites one at a time with ports 18994–18997 free. The locally generated TLS test certificate is used only for browser automation. The tests isolate normal DATABASE_URL settings.

For PostgreSQL testing set QUIZVERSE_TEST_DATABASE_URL to a **fresh disposable loopback test database** for each suite. Use a PostgreSQL URL with a username, 127.0.0.1, an explicit port and a database name beginning with qv_test_. The tests write application records and change the test password. Never use a real deployment database.

## Live acceptance checklist

Actual Render and Neon accounts, Windows scripts, WAN latency and physical mobile carriers were not tested. The 24-client test measures correctness on the test machine, not a hosting capacity guarantee.

1. Open /api/health and /login on your actual Render domain. Sign in and import the sample CSV.
2. Host a practice round. Open the full invite in a new browser over mobile data. Verify that an invalid code fails and the valid code accepts a unique roll. Join another device over Wi-Fi.
3. Start, submit answers, pause and resume. Verify the live leaderboard if enabled, final scores and CSV. Check that signing out prevents opening the admin dashboard.
4. After the practice round, manually restart the service and verify the same administrator, quiz and archived results. Keep the same Neon branch and database. Avoid deploying during a live event.
