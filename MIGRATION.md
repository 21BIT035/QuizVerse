# Existing QUIZVERSE records • one-time import

**Skip this for a fresh installation.** The supplied project ZIP did not contain a SQLite database. If you have already used QUIZVERSE on Windows, look in the old application's data folder. Do this before the first hosted deployment.

1. Finish any live round. Stop the local app and back up its **entire** data directory including any SQLite journal, WAL and SHM files. Work from a copy. Never upload the database to GitHub.
2. Create a new empty Neon database. Use its **direct** connection string. Do not migrate into an active service or an existing deployment. The importer refuses populated QUIZVERSE tables, including a previously initialized admin account.
3. Install Node 24 and npm locally. Extract the new ZIP. In CMD, open the folder containing package.json and run `npm ci`.
4. In that folder, use Notepad to create a private file named `.env` (Save as type **All files**). Put only `DATABASE_URL=` followed by the complete Neon connection string on a single line. Never upload that file.
5. Use the full path to your copied database in CMD.

```bat
npm run migrate -- "D:\Backup\data\quizverse.sqlite"
```

6. Check the verified row counts and wait for **Migration committed**. The source is opened read-only. All inserts are checked and committed in one transaction. The original logins, password hashes, quizzes, question images/options, frozen session snapshots, invites, participants, responses, results and incidents are preserved. The tool resets ID counters for later inserts. A version 1 database without invitations gets links on demand. On failure, inspect the message and source backup before retrying.
7. Remove the local .env after migration. Set the **same DATABASE_URL** on Render. Sign in with the old administrator password. ADMIN_PASSWORD initializes a missing account only. Check counts and prior results. Keep the original backup. Browser cookies and player tickets do not transfer between domains. Issue new invitations for future rounds.

If you already launched a fresh service before migrating, preserve that database. Import into a different empty database, verify the records, then point the stopped service at the migrated database. The importer never merges independent histories. For ongoing PostgreSQL backups, use your provider's supported export tools or pg_dump, store copies privately and test restoration. A results CSV is not a complete database backup.
