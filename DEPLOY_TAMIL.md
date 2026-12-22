# QUIZVERSE • Render-la free-aa deploy pannalaam

Hosting-ku **Render Free Web Service**. Data save panna **Neon Free PostgreSQL**. Indha setup-ku unga PC-la Node.js run panna vendam. Cloudflare-um thevai illai.

## 1. GitHub-la upload pannunga

1. ZIP-ai extract pannunga. `package.json`, `render.yaml`, `public`, `server` irukkura folder-ai open pannunga.
2. [GitHub](https://github.com/new) → New repository → Private → Create repository. Appuram **uploading an existing file** click pannunga. Existing repo-na **Add file → Upload files**.
3. Folder-kulla irukkura files and subfolders ellam drag pannunga. ZIP-ai upload panna vendaam. **Commit changes** click pannunga.
4. Repo first page-la `package.json` and `render.yaml` direct-aa theriyanum. Password, database URL, `.env`, `data` and `node_modules` upload panna koodadhu.

## 2. Neon database create pannunga

[Neon](https://console.neon.tech/) → Sign up → Free project create pannunga. Render service-ku pakkathula irukkura region choose pannunga. **Connect** click panni **Connection pooling OFF** pannunga. `postgresql://`-la start aagura full connection string-ai copy pannunga. Password-oda irukkura indha value private-aa vechukkonga.

**Pazhaiya data irundhaa mattum**, first deploy-ku munnaadi [MIGRATION.md](MIGRATION.md) follow pannunga. Pudhu project-na next step pogalaam.

## 3. Render-la deploy pannunga

[Render Dashboard](https://dashboard.render.com/) → **New + → Web Service** → GitHub connect panni repo select pannunga.

| Setting | Value |
|---|---|
| Name | Available-aana unique name |
| Language / Runtime | Node |
| Root Directory | Blank |
| Build Command | `npm ci --omit=dev --no-audit --no-fund` |
| Start Command | `npm start` |
| Instance Type | **Free** |
| Health Check Path | `/api/health` |
| Auto-Deploy | Off, quiz nadakkumbodhu restart aagaama irukka |

**Environment Variables** section-la indha 3 values add pannunga.

| Key | Value |
|---|---|
| NODE_ENV | `production` |
| DATABASE_URL | Neon-la copy panna full connection string |
| ADMIN_PASSWORD | Neenga create panra strong password. 16+ characters use pannunga, maximum 72 bytes. |

`PORT`, `PUBLIC_URL`, `DB_FILE` set panna vendam. **Create Web Service** click pannunga. Green **Live** status vandhadhum, dashboard top-la irukkura HTTPS URL-ai open pannunga. Example mattum — `https://your-service.onrender.com`.

## 4. Quiz start pannunga

1. Website URL kadaisila `/login` add pannunga. Username **admin**. Password first launch-la set pannadhu. Database migrate pannirundhaa pazhaiya admin password use pannunga.
2. **Create quiz** → title enter pannunga → **Import** → `examples/logic-sprint.csv` → **Publish → Host → Invite**.
3. **Copy link** use panni full student link anuppunga. **Copy code** use panni 8-character code thaniyaa anuppunga. QR scan panninaalum code enter pannanum.
4. Oru phone mobile data-la, innoru device Wi-Fi-la test pannunga. Wrong code kuduthaa entry block aaganum. Correct code, name, different roll numbers kudutha rendu perum host screen-la theriyanum.
5. **Start quiz** click pannunga. Answers, live score, leaderboard and results check pannunga. Practice quiz mudinja piragu Render restart panni login seidhu Results-la old scores irukkaa-nu check pannunga.

Free service idle-aa irundhaa first load konjam time aagum. Quiz-ku munnaadi site open pannunga. Quiz nadakkumbodhu redeploy panna vendaam. Database URL-ai change panninaa vera database connect aagum. Neon project-ai delete panna koodadhu.
