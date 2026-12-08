const API_BASE = "https://api.todoist.com/api/v1";
const TOKEN_STORAGE_KEY = "leechblock_todoist_token";
const DISABLED_PROJECTS_KEY = "leechblock_todoist_disabled_projects";
const TODAY_FILTER_KEY = "leechblock_todoist_today_only";

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status-banner");
const blockedBadgeEl = document.getElementById("blocked-badge");
const projectFiltersEl = document.getElementById("project-filters");
const refreshBtn = document.getElementById("refresh-btn");
const tokenBtn = document.getElementById("token-btn");
const tokenDialog = document.getElementById("token-dialog");
const tokenForm = document.getElementById("token-form");
const tokenInput = document.getElementById("token-input");
const clearTokenBtn = document.getElementById("clear-token-btn");

let cachedProjects = [];
let cachedTasks = [];

function showBlockedSiteContext() {
  const rawQuery = window.location.search.replace(/^\?/, "");
  if (!rawQuery) return;
  const decoded = decodeURIComponent(rawQuery);
  if (decoded === "$U" || decoded === "U") return;
  blockedBadgeEl.textContent = `Blocked: ${decoded}`;
  blockedBadgeEl.classList.remove("hidden");
}

function setStatus(message, isError = false) {
  if (!message) {
    statusEl.classList.add("hidden");
    statusEl.textContent = "";
    return;
  }
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
  statusEl.classList.remove("hidden");
}

function getToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() || "";
}

function getDisabledProjectIds() {
  try {
    const raw = localStorage.getItem(DISABLED_PROJECTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveDisabledProjectIds(disabledSet) {
  localStorage.setItem(DISABLED_PROJECTS_KEY, JSON.stringify([...disabledSet]));
}

function isTodayFilterEnabled() {
  const raw = localStorage.getItem(TODAY_FILTER_KEY);
  return raw === null ? true : raw === "true";
}

function setTodayFilterEnabled(enabled) {
  localStorage.setItem(TODAY_FILTER_KEY, String(enabled));
}

function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.results)) return payload.results;
  return [];
}

function getLocalTodayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTaskDueDateKey(task) {
  const due = task?.due;
  if (!due) return null;

  if (due.datetime) {
    const parsed = new Date(due.datetime);
    if (!Number.isNaN(parsed.getTime())) {
      return getLocalTodayKey(parsed);
    }
  }

  if (typeof due.date === "string" && due.date.length >= 10) {
    return due.date.slice(0, 10);
  }

  return null;
}

function isDueTodayOrOverdue(task) {
  const dueKey = getTaskDueDateKey(task);
  if (!dueKey) return false;
  return dueKey <= getLocalTodayKey();
}

async function apiRequest(path, options = {}) {
  const token = getToken();
  if (!token) {
    throw new Error("No Todoist API token set. Click 'API Token' to add yours.");
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Todoist API error (${res.status}): ${text || res.statusText}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

function priorityClass(priority) {
  if (priority === 4) return "p1";
  if (priority === 3) return "p2";
  if (priority === 2) return "p3";
  return "p4";
}

async function completeTask(taskId, cardEl) {
  const colEl = cardEl.closest(".column");
  const countEl = colEl?.querySelector(".column-count");
  const listEl = colEl?.querySelector(".task-list");

  cardEl.style.transition = "opacity 0.16s ease, transform 0.16s ease";
  cardEl.style.opacity = "0";
  cardEl.style.transform = "translateX(8px)";

  setTimeout(() => {
    cardEl.remove();
    if (countEl && listEl) {
      const remaining = listEl.querySelectorAll(".task-card").length;
      countEl.textContent = String(remaining);
      if (remaining === 0) {
        colEl.remove();
      }
    }
  }, 160);

  try {
    await apiRequest(`/tasks/${encodeURIComponent(taskId)}/close`, { method: "POST" });
    await loadBoard({ silent: true });
  } catch (err) {
    setStatus(err.message, true);
    await loadBoard({ silent: true });
  }
}

function setRefreshing(isRefreshing) {
  refreshBtn.disabled = isRefreshing;
  refreshBtn.textContent = isRefreshing ? "Syncing..." : "Refresh";
}

function toggleProject(projectId) {
  const idStr = String(projectId);
  const disabled = getDisabledProjectIds();
  if (disabled.has(idStr)) {
    disabled.delete(idStr);
  } else {
    disabled.add(idStr);
  }
  saveDisabledProjectIds(disabled);
  renderProjectFilters(cachedProjects);
  renderCurrentView();
}

function renderProjectFilters(projects) {
  projectFiltersEl.innerHTML = "";
  if (!Array.isArray(projects) || projects.length === 0) {
    projectFiltersEl.classList.add("hidden");
    return;
  }

  // Date filter toggle pill
  const todayActive = isTodayFilterEnabled();
  const todayBtn = document.createElement("button");
  todayBtn.type = "button";
  todayBtn.className = `project-pill ${todayActive ? "is-enabled" : ""}`;
  todayBtn.setAttribute("aria-pressed", String(todayActive));
  todayBtn.title = "Toggle between Today/Overdue tasks and all active tasks";

  const todayDot = document.createElement("span");
  todayDot.className = "project-pill-dot";
  todayDot.setAttribute("aria-hidden", "true");

  const todayLabel = document.createElement("span");
  todayLabel.textContent = todayActive ? "Filter: Today & Overdue" : "Filter: All Active";

  todayBtn.append(todayDot, todayLabel);
  todayBtn.addEventListener("click", () => {
    setTodayFilterEnabled(!isTodayFilterEnabled());
    renderProjectFilters(cachedProjects);
    renderCurrentView();
  });
  projectFiltersEl.appendChild(todayBtn);

  // Project toggle pills
  const disabled = getDisabledProjectIds();

  for (const proj of projects) {
    const idStr = String(proj.id);
    const isEnabled = !disabled.has(idStr);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `project-pill ${isEnabled ? "is-enabled" : ""}`;
    btn.setAttribute("aria-pressed", String(isEnabled));
    btn.title = isEnabled ? `Hide ${proj.name}` : `Show ${proj.name}`;

    const dot = document.createElement("span");
    dot.className = "project-pill-dot";
    dot.setAttribute("aria-hidden", "true");

    const label = document.createElement("span");
    label.textContent = proj.name;

    btn.append(dot, label);
    btn.addEventListener("click", () => toggleProject(idStr));
    projectFiltersEl.appendChild(btn);
  }

  projectFiltersEl.classList.remove("hidden");
}

function renderBoard(projects, tasks) {
  boardEl.innerHTML = "";

  const projectMap = new Map();
  for (const p of projects) {
    projectMap.set(String(p.id), p.name);
  }

  const columns = new Map();
  for (const task of tasks) {
    const projKey = String(task.project_id ?? "inbox");
    const projName = projectMap.get(projKey) || "Inbox";
    if (!columns.has(projName)) {
      columns.set(projName, []);
    }
    columns.get(projName).push(task);
  }

  if (columns.size === 0) {
    const msg = isTodayFilterEnabled()
      ? "No tasks due today (or overdue) in your enabled projects. Click 'Filter: Today & Overdue' to view all tasks."
      : "No active tasks found in your enabled projects.";
    setStatus(msg);
    return;
  }

  setStatus("");

  for (const [colName, colTasks] of columns.entries()) {
    colTasks.sort((a, b) => (b.priority || 1) - (a.priority || 1));

    const colEl = document.createElement("div");
    colEl.className = "column";

    const headerEl = document.createElement("div");
    headerEl.className = "column-header";

    const titleEl = document.createElement("h2");
    titleEl.className = "column-title";
    titleEl.textContent = colName;

    const countEl = document.createElement("span");
    countEl.className = "column-count";
    countEl.textContent = String(colTasks.length);

    headerEl.append(titleEl, countEl);

    const listEl = document.createElement("div");
    listEl.className = "task-list";

    for (const task of colTasks) {
      const cardEl = document.createElement("article");
      cardEl.className = `task-card ${priorityClass(task.priority)}`;

      const topEl = document.createElement("div");
      topEl.className = "task-top";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "task-check";
      checkbox.title = "Complete task";
      checkbox.addEventListener("change", () => completeTask(task.id, cardEl));

      const contentEl = document.createElement("p");
      contentEl.className = "task-content";
      contentEl.textContent = task.content || "(Untitled task)";

      topEl.append(checkbox, contentEl);
      cardEl.appendChild(topEl);

      if (task.description) {
        const descEl = document.createElement("p");
        descEl.className = "task-desc";
        descEl.textContent = task.description;
        cardEl.appendChild(descEl);
      }

      const metaEl = document.createElement("div");
      metaEl.className = "task-meta";

      if (task.due?.string || task.due?.date) {
        const dueEl = document.createElement("span");
        dueEl.className = "due-pill";
        dueEl.textContent = task.due.string || task.due.date;
        metaEl.appendChild(dueEl);
      }

      if (Array.isArray(task.labels) && task.labels.length > 0) {
        const labelsEl = document.createElement("span");
        labelsEl.textContent = task.labels.map((l) => `#${l}`).join(" ");
        metaEl.appendChild(labelsEl);
      }

      if (metaEl.childNodes.length > 0) {
        cardEl.appendChild(metaEl);
      }

      listEl.appendChild(cardEl);
    }

    colEl.append(headerEl, listEl);
    boardEl.appendChild(colEl);
  }
}

function renderCurrentView() {
  const disabled = getDisabledProjectIds();
  const todayOnly = isTodayFilterEnabled();
  const enabledProjects = cachedProjects.filter((p) => !disabled.has(String(p.id)));
  const filteredTasks = cachedTasks.filter((t) => {
    if (disabled.has(String(t.project_id))) return false;
    if (todayOnly && !isDueTodayOrOverdue(t)) return false;
    return true;
  });
  renderBoard(enabledProjects, filteredTasks);
}

async function loadBoard({ silent = false } = {}) {
  const hasExistingBoard = boardEl.children.length > 0;
  setRefreshing(true);

  if (!silent && !hasExistingBoard) {
    setStatus("Loading Todoist tasks...");
  }

  try {
    const [projectsRaw, tasksRaw] = await Promise.all([
      apiRequest("/projects"),
      apiRequest("/tasks"),
    ]);
    cachedProjects = unwrapList(projectsRaw);
    cachedTasks = unwrapList(tasksRaw);

    renderProjectFilters(cachedProjects);
    renderCurrentView();
  } catch (err) {
    if (!hasExistingBoard) {
      boardEl.innerHTML = "";
    }
    setStatus(err.message, true);
  } finally {
    setRefreshing(false);
  }
}

refreshBtn.addEventListener("click", () => loadBoard());

tokenBtn.addEventListener("click", () => {
  tokenInput.value = getToken();
  tokenDialog.showModal();
});

clearTokenBtn.addEventListener("click", () => {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  tokenInput.value = "";
  setStatus("Token cleared.");
});

tokenForm.addEventListener("submit", (event) => {
  const action = event.submitter?.value || "save";
  if (action === "save") {
    const val = tokenInput.value.trim();
    if (val) {
      localStorage.setItem(TOKEN_STORAGE_KEY, val);
    }
    loadBoard();
  }
});

showBlockedSiteContext();
if (getToken()) {
  loadBoard();
} else {
  setStatus("Add your Todoist API token to display your board.");
  tokenDialog.showModal();
}
