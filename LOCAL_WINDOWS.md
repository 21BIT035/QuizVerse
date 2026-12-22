# QUIZVERSE 3 • Optional local Windows mode

For Render, use README.md instead. These local steps assume that NODE_ENV, DATABASE_URL, RENDER and PUBLIC_URL are unset and no .env file is present.

Students can join over mobile data, home broadband or a different Wi-Fi network. Each new participant needs both the complete invitation link and the matching eight-character code. The host runs the quiz on one Windows PC. Students only need a browser.

## First run on Windows

1. Install [Node.js 24 with npm](https://nodejs.org/). Extract the entire ZIP to a writable folder.
2. Run **Setup_Internet.bat**. It installs the locked npm dependencies and uses Windows Package Manager to install Cloudflare's tunnel client if needed. If winget is unavailable, use the [official Windows download](https://developers.cloudflare.com/tunnel/downloads/) and place the executable beside the launcher as cloudflared.exe.
3. Run **Start_Quizverse.bat**. The launcher starts the quiz server and an outbound Cloudflare Quick Tunnel. Save the password printed on first launch. Keep the computer awake, connected to the internet and the terminal open.
4. Open [host login](http://127.0.0.1:3000/login) on the host computer. Sign in as **admin** with the printed password. Settings lets you change the password. If the password is lost, stop the server, run `npm run reset-admin` in this folder and follow the prompt.
5. Create a quiz, set its title and optionally import **examples/logic-sprint.csv** for a five-question sample. Publish it and choose **Host**. Wait for the public address to be assigned. If needed, click **Try again** in Invite.
6. In **Invite**, use **Copy link**, WhatsApp or the QR image. Use **Copy code** to send the code separately. The code is excluded from the QR, link and WhatsApp message. Share the complete session URL, including the long invitation path. The root domain alone cannot open a quiz.
7. Each student opens the link, types the code, then enters a name and unique roll number. Check the roster before starting the countdown. A student who reloads the same browser can reconnect with the saved ticket. Avoid incognito mode, clearing browser data, switching devices or changing browsers after joining.
8. Stop with Ctrl+C after the event. The quiz and results stay on the host PC. Back up the data folder while the server is stopped. To upgrade from version 1, copy the old data folder with both servers stopped. Use new invites for your next round.

## Check the internet connection before class

- On a phone, switch off Wi-Fi and use mobile data. Open the shared link. A fresh browser should ask for the code. An incorrect code must leave the registration form hidden. Enter the matching code and join a practice session. Verify the name appears in the host monitor.
- In Settings, open the **public health check**. A successful response includes "ok" set to true. If the tunnel is still starting, wait a few seconds and refresh. A temporary address can take time to become reachable. Check that cloudflared is installed and allowed outbound connectivity by your network. An existing cloudflared config file can interfere with Quick Tunnels.
- If registration is closed, check the monitor. New players cannot join after countdown starts. A roll number can be registered only once per session. Use the original browser for reconnects.
- No inbound router configuration or shared IP is needed. The temporary domain changes on restart. Send a fresh invitation after a restart. Since browser storage is tied to the domain, an interrupted temporary tunnel can leave previous students unable to reclaim their tickets. In that situation, host a fresh session or use a stable domain from the outset.

## Temporary and stable hosting

The default [Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) is for testing or small demonstrations. It has no uptime guarantee and a limit of 200 simultaneous in-flight requests, which is not a student capacity estimate. The host and tunnel must remain online. Traffic passes through Cloudflare. Anyone who receives both credentials can attempt registration. The name and roll prompt does not verify a student's identity. Use approved hosting and privacy practices for student data and consequential examinations.

For a permanent domain, configure a [managed Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/) or HTTPS reverse proxy that supports WebSockets and polling. Route the entire dedicated hostname to **http://127.0.0.1:3001** only. Disable caching of dynamic routes. Keep the admin listener private. Run one Node process against persistent storage. If using a custom proxy, strip client-supplied CF-Connecting-IP and set it to the actual client address for rate limiting. Once your external tunnel and DNS are active, use these commands in Windows CMD from the project folder, replacing the sample domain.

```bat
set PUBLIC_URL=https://quiz.example.org
npm start
```

Setting PUBLIC_URL disables the automatically created temporary tunnel. The variable alone does not configure DNS or hosting. For 24-hour availability run the app and the managed tunnel on an always-on host and access the admin screen privately on that host.

## Manual startup

Install Node.js 24 and cloudflared on the host. From the extracted folder run the following in CMD.

```bat
npm ci
npm start
```

Only the first installation needs npm ci. The compiled Tailwind stylesheet is included. After changing utility classes run npm run css.

| Optional setting | Purpose |
|---|---|
| PORT | Local administrator port, default 3000 |
| STUDENT_PORT | Student tunnel target, default PORT plus one |
| PUBLIC_URL | Existing HTTPS domain with no path, for externally managed hosting |
| ADMIN_PASSWORD | Private first-launch password, 10 characters minimum and 72 UTF-8 bytes maximum |
| DB_FILE | Persistent SQLite path, default data/quizverse.sqlite |

Both listeners bind to loopback. Never route the public hostname to the administrator port. The student listener excludes admin pages, account endpoints, reports, quiz editing and administrator socket permissions. The server checks the invitation and code again at registration and requires a valid participant ticket for live play.

## Quiz and scoring rules

- A draft may have no questions. Publishing requires a non-empty question bank with total marks equal to the sum of question marks. Click **Save question** in the editor, then **Save draft** or **Publish** to persist the quiz. Unsaved edits are held in that page.
- Each **Host** action makes a new session and freezes the quiz, scoring rules and order. Shuffle applies once per session so everyone shares a synchronized question. New edits apply to future sessions. The monitor can reopen or close registration while waiting. Joining ends at countdown.
- A student can register once per session. Roll matching trims whitespace and folds case. Hosting the same quiz again creates a fresh attempt for the class. The server stores a digest of the random participant ticket.
- Each question has 1–3600 seconds. The server broadcasts absolute deadlines. A choice is final on receipt and saved immediately. The first valid response wins. Late, duplicate, out-of-round and paused submissions are rejected. Offline students can reconnect during the round. The clock continues for everyone unless the admin pauses.
- Correct awards the specified marks. Wrong deducts the specified positive penalty only if negative marking is enabled. Scores may be negative. Timeout records an unanswered question worth zero. Ending early leaves future questions unanswered. The original quiz total and pass mark stay in force.
- Rank uses descending score, then the shortest sum of server-measured response times, then earliest registration ID. A missed question uses the full time it was open. Paused time is excluded. Accuracy is correct divided by attempted. Question accuracy in analytics uses all eligible players. Disqualified participants appear in admin reports and do not receive a place.
- Public rankings include names, masked rolls, score, correct count, accuracy and status. They omit answer choices, keys, departments and violation details. For a private examination disable public display and live score feedback. Post-match review is independently controlled by **Reveal answers after completion**.
- In a public round, **Live ranks** opens standings inside the question view while the timer runs. Student results link to the winners presentation. With fewer than five eligible finishers, the presentation counts down from the last eligible place.
- Sound starts muted. Click the speaker to enable the Web Audio effects on that page. Fullscreen is offered where supported. Reduced-motion preferences skip animated reveals. The background and emblem remain available without WebGL.

## Question exchange and reporting

CSV headers are `type,title,A,B,C,D,correct,marks,penalty,seconds,explanation,image`. Use `mcq` or `image` with four distinct choices, or `boolean` with True and False. CSV correct answers are **1-based**. JSON uses an array of objects with an `options` array and a **zero-based** correct index. See both examples in `examples/`. Images use inline JPEG, PNG or WebP data URLs. Choose JSON for images and exact text round trips. CSV exports escape spreadsheet formula prefixes.

The editor resizes uploaded images to a maximum of 1400 pixels on the long side. The server accepts under 1.5 million characters per image data URL and up to 32 MiB per quiz request. Keep images small for slow connections. There is no configured quiz count limit. Database size and simultaneous traffic depend on the host and network.

Results offer search, sorting, outcome filtering, 12-row pages and participant detail. CSV includes all matching records across pages. Full report downloads the entire session as JSON, including answers and violations. Print / PDF uses the browser's print dialog for the current view. Handle individual reports and answer keys as private records.

## Integrity and persistence

The controls for copy, paste, selection, context menu, focus, visibility, fullscreen and reload are browser-side measures. Some transitions fire several events, so related focus events within one second are grouped. Warnings are the default. Auto-disqualification is optional. Review the violation log before drawing conclusions. Browsers can miss events and can also flag innocent interruptions. Fullscreen exit detection applies only once fullscreen has been entered. These controls cannot guarantee exam integrity or detect other devices.

SQLite uses foreign keys, WAL mode, transactional quiz writes and finalization, and unique response and result keys. During play the server checkpoints the timer about once per second. After an interrupted round the host resumes from the last checkpoint in **Paused** state. An interrupted countdown returns to the lobby. Reopen the monitor through Quiz sessions. A short timer discrepancy around a crash is possible. Completed results survive quiz edits and deletion. Deleting an editable quiz does not erase its archived sessions.

For a backup, stop the server and copy the entire `data` folder, including any SQLite sidecar files. Restore it with the server stopped. Keep the same folder when upgrading the source.

## Source map

| Path | Responsibility |
| --- | --- |
| `server/index.js` | Express routes, authentication, student gateway, QR generation and asset serving |
| `server/db.js` | Schema, validation, transactions and quiz storage |
| `server/arena.js` | Socket.IO roles, state transitions, scoring, recovery, rankings and results |
| `public/app.js`, `public/ui.js` | Entry point, login, sound, UI helpers and transitions |
| `public/scene.js`, `public/style.css` | Three.js emblem, particles, lights, podium, trophy, confetti and responsive design |
| `public/admin.js`, `public/editor.js`, `public/reports.js` | Administration, authoring, imports, analytics and exports |
| `public/play.js` | Player experience, timer, live controls, rankings and winners |
| `tests/` | Automated integration and browser tests |

See `TESTING.md` for verification and the physical-device checklist.
