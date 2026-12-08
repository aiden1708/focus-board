# Focus Board — Todoist Redirect for LeechBlock NG

A lightweight, dark-and-crimson Kanban-style Todoist dashboard designed to replace the default blocking screen in **LeechBlock NG**. Whenever you visit a blocked distraction site, your browser opens your active Todoist tasks instead.

## Features

- **Todoist API v1 Integration:** Fetches your projects and active tasks directly from the browser using your personal Todoist API token (stored locally in `localStorage`).
- **Project Toggle Pills:** Enable or disable individual Todoist projects with a single click—your visibility preferences persist across sessions.
- **Smart Today & Overdue Filter:** Switch between **Today & Overdue** tasks (properly handling both one-time and recurring Todoist tasks) and **All Active** tasks.
- **Optimistic Task Completion:** Check off tasks directly from the board with instant card removal and silent background syncing.
- **Blocked URL Awareness:** Displays the blocked URL when LeechBlock NG passes `?$U` in the redirect query string.
- **Zero Build Step:** Pure vanilla HTML, CSS, and JavaScript—no Node.js, bundlers, or external dependencies required.

---

## Project Structure

```text
todoist-blocker/
├── index.html   # Semantic layout and API token modal
├── style.css    # Dark & crimson Todoist-inspired board theme
├── app.js       # Todoist API v1 client, filters, and optimistic UI logic
└── README.md    # Project documentation
```

---

## Quick Start

### 1. Clone the Repository

```bash
git clone https://github.com/<your-username>/todoist-blocker.git
cd todoist-blocker
```

### 2. Serve Locally

Modern browsers block extensions from redirecting to `file:///` paths, so serve the folder over `localhost`:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Open `[http://127.0.0.1:8765/index.html](http://127.0.0.1:8765/index.html)` in your browser, click **API Token**, and paste your personal token from **Todoist → Settings → Integrations → Developer**.

---

## Auto-Start on Linux (`systemd` User Service)

To start the local server automatically when your user session logs in:

1. Create `~/.config/systemd/user/todoist-blocker.service`:

   ```ini
   [Unit]
   Description=Local HTTP Server for LeechBlock Todoist Board
   After=network.target

   [Service]
   Type=simple
   WorkingDirectory=/path/to/todoist-blocker
   ExecStart=/usr/bin/python3 -m http.server 8765 --bind 127.0.0.1
   Restart=on-failure
   RestartSec=3

   [Install]
   WantedBy=default.target
   ```

2. Enable and start the service:

   ```bash
   systemctl --user daemon-reload
   systemctl --user enable --now todoist-blocker.service
   ```

---

## LeechBlock NG Configuration

1. Open **LeechBlock NG Options** and select your target **Block Set**.
2. Under **How to Block**, enter:
   ```text
   http://127.0.0.1:8765/index.html?$U
   ```
3. *(Optional)* If your block list uses broad wildcards like `*`, add `+127.0.0.1` to **What to Block** so LeechBlock does not block your local board.
4. Click **Save Options**.

---

## Privacy & Security

- Your Todoist API token is never hardcoded in source files or transmitted anywhere other than `[https://api.todoist.com/api/v1](https://api.todoist.com/api/v1)`.
- All preferences (API token, enabled projects, and date filter state) remain inside your browser's `localStorage`.

## License

MIT
