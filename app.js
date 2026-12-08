const API_BASE = "https://api.todoist.com/api/v1";
const TOKEN_STORAGE_KEY = "leechblock_todoist_token";
const DISABLED_PROJECTS_KEY = "leechblock_todoist_disabled_projects";
const TODAY_FILTER_KEY = "leechblock_todoist_today_only";
const CURRENTLY_DOING_TASKS_KEY = "archimedes_currently_doing_tasks";
const QUOTES_KEY = "archimedes_focus_quotes";
const GOALS_KEY = "archimedes_focus_goals";
const ACHIEVEMENTS_KEY = "archimedes_focus_achievements";
const POMO_SESSIONS_KEY = "archimedes_pomo_sessions";

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status-banner");
const blockedBadgeEl = document.getElementById("blocked-badge");
const projectFiltersEl = document.getElementById("project-filters");
const currentlyDoingSectionEl = document.getElementById(
  "currently-doing-section",
);
const currentlyDoingCountEl = document.getElementById(
  "currently-doing-count",
);
const currentlyDoingListEl = document.getElementById("currently-doing-list");
const refreshBtn = document.getElementById("refresh-btn");
const tokenBtn = document.getElementById("token-btn");
const tokenDialog = document.getElementById("token-dialog");
const tokenForm = document.getElementById("token-form");
const tokenInput = document.getElementById("token-input");
const clearTokenBtn = document.getElementById("clear-token-btn");

// Task Creation Elements
const createTaskForm = document.getElementById("create-task-form");
const newTaskContentEl = document.getElementById("new-task-content");
const newTaskProjectEl = document.getElementById("new-task-project");
const newTaskPriorityEl = document.getElementById("new-task-priority");
const newTaskDueEl = document.getElementById("new-task-due");
const createTaskBtn = document.getElementById("create-task-btn");

// Quotes, Goals & Achievements Elements
const toggleQuoteFormBtn = document.getElementById("toggle-quote-form-btn");
const quoteForm = document.getElementById("quote-form");
const quoteInput = document.getElementById("quote-input");
const quotesListEl = document.getElementById("quotes-list");

const toggleGoalFormBtn = document.getElementById("toggle-goal-form-btn");
const goalForm = document.getElementById("goal-form");
const goalInput = document.getElementById("goal-input");
const goalsListEl = document.getElementById("goals-list");

const toggleAchFormBtn = document.getElementById("toggle-ach-form-btn");
const achForm = document.getElementById("ach-form");
const achInput = document.getElementById("ach-input");
const achievementsListEl = document.getElementById("achievements-list");

// Pomodoro Elements
const pomoTimeEl = document.getElementById("pomo-time");
const pomoLabelEl = document.getElementById("pomo-label");
const pomoSessionsEl = document.getElementById("pomo-sessions");
const pomoStartBtn = document.getElementById("pomo-start-btn");
const pomoPauseBtn = document.getElementById("pomo-pause-btn");
const pomoResetBtn = document.getElementById("pomo-reset-btn");
const pomoModeBtns = document.querySelectorAll(".pomo-mode-btn");

// Task editing
const editTaskDialog = document.getElementById("edit-task-dialog");
const editTaskForm = document.getElementById("edit-task-form");
const editTaskIdEl = document.getElementById("edit-task-id");
const editTaskOrigProjectEl = document.getElementById("edit-task-orig-project");
const editTaskContentEl = document.getElementById("edit-task-content");
const editTaskDescEl = document.getElementById("edit-task-desc");
const editTaskProjectEl = document.getElementById("edit-task-project");
const editTaskPriorityEl = document.getElementById("edit-task-priority");
const editTaskDueEl = document.getElementById("edit-task-due");

let cachedProjects = [];
let cachedTasks = [];

/* ---------------- Blocked URL & Status ---------------- */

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

/* ---------------- Local Storage Helpers ---------------- */

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function getToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() || "";
}

function getDisabledProjectIds() {
  const arr = readJson(DISABLED_PROJECTS_KEY, []);
  return new Set(Array.isArray(arr) ? arr.map(String) : []);
}

function saveDisabledProjectIds(disabledSet) {
  writeJson(DISABLED_PROJECTS_KEY, [...disabledSet]);
}

function isTodayFilterEnabled() {
  const raw = localStorage.getItem(TODAY_FILTER_KEY);
  return raw === null ? true : raw === "true";
}

function setTodayFilterEnabled(enabled) {
  localStorage.setItem(TODAY_FILTER_KEY, String(enabled));
}

function getCurrentlyDoingIds() {
  const arr = readJson(CURRENTLY_DOING_TASKS_KEY, []);
  return Array.isArray(arr) ? arr.map(String) : [];
}

function saveCurrentlyDoingIds(ids) {
  writeJson(CURRENTLY_DOING_TASKS_KEY, [...new Set(ids.map(String))]);
}

function addCurrentlyDoingTask(taskId) {
  const idStr = String(taskId);
  const current = getCurrentlyDoingIds();
  if (!current.includes(idStr)) {
    current.push(idStr);
    saveCurrentlyDoingIds(current);
  }
  renderCurrentlyDoingTasks();
  renderCurrentView();
  startPomodoroAutomatically();
}

function removeCurrentlyDoingTask(taskId) {
  const idStr = String(taskId);
  const updated = getCurrentlyDoingIds().filter((id) => id !== idStr);
  saveCurrentlyDoingIds(updated);
  renderCurrentlyDoingTasks();
  renderCurrentView();
}

/* ---------------- Todoist API & Date Helpers ---------------- */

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
    throw new Error(
      "No Todoist API token set. Click 'API Token' to add yours.",
    );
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
    throw new Error(
      `Todoist API error (${res.status}): ${text || res.statusText}`,
    );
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

/* ---------------- Currently Doing Tasks Section ---------------- */

function renderCurrentlyDoingTasks() {
  const doingIds = getCurrentlyDoingIds();
  const projectMap = new Map(
    cachedProjects.map((p) => [String(p.id), p.name]),
  );
  const taskMap = new Map(cachedTasks.map((t) => [String(t.id), t]));

  const activeDoingTasks = doingIds
    .map((id) => taskMap.get(id))
    .filter(Boolean);

  currentlyDoingListEl.innerHTML = "";
  currentlyDoingCountEl.textContent = String(activeDoingTasks.length);

  if (activeDoingTasks.length === 0) {
    currentlyDoingSectionEl.classList.add("hidden");
    return;
  }

  currentlyDoingSectionEl.classList.remove("hidden");

  for (const task of activeDoingTasks) {
    const card = document.createElement("div");
    card.className = "doing-task-card";

    const top = document.createElement("div");
    top.className = "doing-task-top";

    const title = document.createElement("p");
    title.className = "doing-task-title";
    title.textContent = task.content || "(Untitled task)";

    const unpinBtn = document.createElement("button");
    unpinBtn.type = "button";
    unpinBtn.className = "unpin-doing-btn";
    unpinBtn.title = "Remove from Currently Doing";
    unpinBtn.textContent = "Remove";
    unpinBtn.addEventListener("click", () => removeCurrentlyDoingTask(task.id));

    top.append(title, unpinBtn);
    card.appendChild(top);

    const meta = document.createElement("div");
    meta.className = "doing-task-meta";

    const projTag = document.createElement("span");
    projTag.className = "doing-project-tag";
    projTag.textContent =
      projectMap.get(String(task.project_id ?? "inbox")) || "Inbox";
    meta.appendChild(projTag);

    if (task.due?.string || task.due?.date) {
      const dueSpan = document.createElement("span");
      dueSpan.textContent = task.due.string || task.due.date;
      meta.appendChild(dueSpan);
    }

    card.appendChild(meta);
    currentlyDoingListEl.appendChild(card);
  }
}

/* ---------------- Kanban Board Logic ---------------- */

async function completeTask(taskId, cardEl) {
  const colEl = cardEl.closest(".column");
  const countEl = colEl?.querySelector(".column-count");
  const listEl = colEl?.querySelector(".task-list");

  const remainingIds = getCurrentlyDoingIds().filter(
    (id) => id !== String(taskId),
  );
  saveCurrentlyDoingIds(remainingIds);
  renderCurrentlyDoingTasks();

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
    await apiRequest(`/tasks/${encodeURIComponent(taskId)}/close`, {
      method: "POST",
    });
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

function populateProjectDropdown(projects) {
  const previousValue = newTaskProjectEl.value;
  newTaskProjectEl.innerHTML = "";
  const disabled = getDisabledProjectIds();

  for (const proj of projects) {
    const opt = document.createElement("option");
    opt.value = String(proj.id);
    opt.textContent = proj.name;
    newTaskProjectEl.appendChild(opt);
  }

  if (previousValue && projects.some((p) => String(p.id) === previousValue)) {
    newTaskProjectEl.value = previousValue;
  } else {
    const firstEnabled = projects.find((p) => !disabled.has(String(p.id)));
    if (firstEnabled) {
      newTaskProjectEl.value = String(firstEnabled.id);
    }
  }
}

function renderProjectFilters(projects) {
  projectFiltersEl.innerHTML = "";
  if (!Array.isArray(projects) || projects.length === 0) {
    projectFiltersEl.classList.add("hidden");
    return;
  }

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
  todayLabel.textContent = todayActive
    ? "Filter: Today & Overdue"
    : "Filter: All Active";

  todayBtn.append(todayDot, todayLabel);
  todayBtn.addEventListener("click", () => {
    setTodayFilterEnabled(!isTodayFilterEnabled());
    renderProjectFilters(cachedProjects);
    renderCurrentView();
  });
  projectFiltersEl.appendChild(todayBtn);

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

  const doingSet = new Set(getCurrentlyDoingIds());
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
      ? "No tasks due today (or overdue) in your enabled projects."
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
      const isDoingTask = doingSet.has(String(task.id));
      cardEl.className = `task-card ${priorityClass(task.priority)}${isDoingTask ? " is-doing" : ""}`;
      cardEl.title =
        "Double-click empty card space to add to Currently Doing & start Pomodoro";

      cardEl.addEventListener("dblclick", (e) => {
        if (
          e.target.closest(
            ".task-check, .task-edit-btn, .task-content, .task-desc",
          )
        ) {
          return;
        }
        addCurrentlyDoingTask(task.id);
      });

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
      contentEl.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        openEditTaskModal(task);
      });

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "icon-btn task-edit-btn";
      editBtn.title = "Edit task";
      editBtn.setAttribute("aria-label", `Edit ${task.content || "task"}`);
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openEditTaskModal(task);
      });

      topEl.append(checkbox, contentEl, editBtn);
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
  const enabledProjects = cachedProjects.filter(
    (p) => !disabled.has(String(p.id)),
  );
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

    const validTaskIds = new Set(cachedTasks.map((t) => String(t.id)));
    const prunedDoing = getCurrentlyDoingIds().filter((id) =>
      validTaskIds.has(id),
    );
    saveCurrentlyDoingIds(prunedDoing);

    populateProjectDropdown(cachedProjects);
    renderProjectFilters(cachedProjects);
    renderCurrentlyDoingTasks();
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

/* ---------------- 1. Quick Task Creation ---------------- */

createTaskForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const content = newTaskContentEl.value.trim();
  if (!content) return;

  const projectId = newTaskProjectEl.value;
  const priority = Number(newTaskPriorityEl.value) || 1;
  const dueString = newTaskDueEl.value.trim();

  createTaskBtn.disabled = true;
  createTaskBtn.textContent = "Adding...";

  try {
    const body = {
      content,
      priority,
    };
    if (projectId) body.project_id = projectId;
    if (dueString) body.due_string = dueString;

    await apiRequest("/tasks", {
      method: "POST",
      body: JSON.stringify(body),
    });

    newTaskContentEl.value = "";
    await loadBoard({ silent: true });
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    createTaskBtn.disabled = false;
    createTaskBtn.textContent = "Add Task";
  }
});

/* ---------------- Task Editing ---------------- */

function openEditTaskModal(task) {
  editTaskIdEl.value = String(task.id);
  editTaskOrigProjectEl.value = String(task.project_id ?? "");
  editTaskContentEl.value = task.content || "";
  editTaskDescEl.value = task.description || "";
  editTaskPriorityEl.value = String(task.priority || 1);
  editTaskDueEl.value = task.due?.string || task.due?.date || "";

  editTaskProjectEl.innerHTML = "";
  for (const proj of cachedProjects) {
    const opt = document.createElement("option");
    opt.value = String(proj.id);
    opt.textContent = proj.name;
    editTaskProjectEl.appendChild(opt);
  }
  editTaskProjectEl.value = String(task.project_id ?? "");

  editTaskDialog.showModal();
  editTaskContentEl.focus();
}

editTaskForm.addEventListener("submit", async (event) => {
  const action = event.submitter?.value || "save";
  if (action !== "save") return;

  const taskId = editTaskIdEl.value;
  const origProjectId = editTaskOrigProjectEl.value;
  const newProjectId = editTaskProjectEl.value;
  const content = editTaskContentEl.value.trim();
  if (!taskId || !content) return;

  const updateBody = {
    content,
    description: editTaskDescEl.value.trim(),
    priority: Number(editTaskPriorityEl.value) || 1,
    due_string: editTaskDueEl.value.trim() || "no date",
  };

  try {
    await apiRequest(`/tasks/${encodeURIComponent(taskId)}`, {
      method: "POST",
      body: JSON.stringify(updateBody),
    });

    if (newProjectId && newProjectId !== origProjectId) {
      await apiRequest(`/tasks/${encodeURIComponent(taskId)}/move`, {
        method: "POST",
        body: JSON.stringify({ project_id: newProjectId }),
      });
    }

    await loadBoard({ silent: true });
  } catch (err) {
    setStatus(err.message, true);
  }
});

/* ---------------- 2. Pomodoro Timer ---------------- */

let pomoSecondsLeft = 25 * 60;
let pomoCurrentMode = "Focus";
let pomoInterval = null;

function formatSeconds(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function updatePomoSessionsDisplay() {
  const count = Number(localStorage.getItem(POMO_SESSIONS_KEY) || "0");
  pomoSessionsEl.textContent = `${count} ${count === 1 ? "session" : "sessions"}`;
}

function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.55);
  } catch {
    // AudioContext blocked or unavailable
  }
}

function renderPomo() {
  pomoTimeEl.textContent = formatSeconds(pomoSecondsLeft);
  pomoLabelEl.textContent = pomoCurrentMode;
}

function stopPomo() {
  if (pomoInterval) {
    clearInterval(pomoInterval);
    pomoInterval = null;
  }
}

function startPomodoroAutomatically() {
  if (pomoInterval) return;

  if (pomoSecondsLeft <= 0) {
    const activeBtn = document.querySelector(".pomo-mode-btn.is-active");
    pomoSecondsLeft = Number(activeBtn?.dataset.minutes || 25) * 60;
    renderPomo();
  }

  pomoStartBtn.click();
}

pomoModeBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    stopPomo();
    pomoModeBtns.forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    pomoCurrentMode = btn.dataset.mode || "Focus";
    pomoSecondsLeft = Number(btn.dataset.minutes || 25) * 60;
    renderPomo();
  });
});

pomoStartBtn.addEventListener("click", () => {
  if (pomoInterval) return;
  pomoInterval = setInterval(() => {
    if (pomoSecondsLeft > 0) {
      pomoSecondsLeft -= 1;
      renderPomo();
    } else {
      stopPomo();
      playChime();
      if (pomoCurrentMode === "Focus") {
        const count =
          Number(localStorage.getItem(POMO_SESSIONS_KEY) || "0") + 1;
        localStorage.setItem(POMO_SESSIONS_KEY, String(count));
        updatePomoSessionsDisplay();
      }
    }
  }, 1000);
});

pomoPauseBtn.addEventListener("click", stopPomo);

pomoResetBtn.addEventListener("click", () => {
  stopPomo();
  const activeBtn = document.querySelector(".pomo-mode-btn.is-active");
  pomoSecondsLeft = Number(activeBtn?.dataset.minutes || 25) * 60;
  renderPomo();
});

/* ---------------- 3. Reminders & Quotes ---------------- */

const DEFAULT_QUOTES = [
  'Reminder: Ask yourself - "What should I be doing right now?"',
];

function getQuotes() {
  const stored = readJson(QUOTES_KEY, null);
  if (!Array.isArray(stored) || stored.length === 0) {
    writeJson(QUOTES_KEY, DEFAULT_QUOTES);
    return [...DEFAULT_QUOTES];
  }
  return stored;
}

function renderQuotes() {
  const quotes = getQuotes();
  quotesListEl.innerHTML = "";
  quotes.forEach((text, idx) => {
    const li = document.createElement("li");
    li.className = "helper-item";

    const span = document.createElement("span");
    span.textContent = text;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "icon-btn";
    delBtn.title = "Remove";
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => {
      const updated = getQuotes().filter((_, i) => i !== idx);
      writeJson(QUOTES_KEY, updated);
      renderQuotes();
    });

    li.append(span, delBtn);
    quotesListEl.appendChild(li);
  });
}

toggleQuoteFormBtn.addEventListener("click", () => {
  quoteForm.classList.toggle("hidden");
  if (!quoteForm.classList.contains("hidden")) quoteInput.focus();
});

quoteForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = quoteInput.value.trim();
  if (!val) return;
  const updated = [val, ...getQuotes()];
  writeJson(QUOTES_KEY, updated);
  quoteInput.value = "";
  quoteForm.classList.add("hidden");
  renderQuotes();
});

/* ---------------- 4. Goals & Milestones ---------------- */

function getGoals() {
  return readJson(GOALS_KEY, []);
}

function renderGoals() {
  const goals = getGoals();
  goalsListEl.innerHTML = "";

  if (goals.length === 0) {
    const empty = document.createElement("li");
    empty.className = "helper-item";
    empty.style.color = "var(--text-muted)";
    empty.textContent = "No active goals set. Click + Add to define one.";
    goalsListEl.appendChild(empty);
    return;
  }

  goals.forEach((goal) => {
    const li = document.createElement("li");
    li.className = `helper-item ${goal.done ? "is-done" : ""}`;

    const main = document.createElement("div");
    main.className = "helper-item-main";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "task-check";
    cb.checked = Boolean(goal.done);
    cb.addEventListener("change", () => {
      const updated = getGoals().map((g) =>
        g.id === goal.id ? { ...g, done: cb.checked } : g,
      );
      writeJson(GOALS_KEY, updated);
      renderGoals();
    });

    const text = document.createElement("span");
    text.className = "helper-item-text";
    text.textContent = goal.text;

    main.append(cb, text);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "2px";

    const promoteBtn = document.createElement("button");
    promoteBtn.type = "button";
    promoteBtn.className = "icon-btn";
    promoteBtn.title = "Move to Previous Achievements";
    promoteBtn.textContent = "★";
    promoteBtn.addEventListener("click", () => {
      addAchievement(goal.text);
      writeJson(
        GOALS_KEY,
        getGoals().filter((g) => g.id !== goal.id),
      );
      renderGoals();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "icon-btn";
    delBtn.title = "Delete";
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => {
      writeJson(
        GOALS_KEY,
        getGoals().filter((g) => g.id !== goal.id),
      );
      renderGoals();
    });

    actions.append(promoteBtn, delBtn);
    li.append(main, actions);
    goalsListEl.appendChild(li);
  });
}

toggleGoalFormBtn.addEventListener("click", () => {
  goalForm.classList.toggle("hidden");
  if (!goalForm.classList.contains("hidden")) goalInput.focus();
});

goalForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = goalInput.value.trim();
  if (!val) return;
  const updated = [
    { id: String(Date.now()), text: val, done: false },
    ...getGoals(),
  ];
  writeJson(GOALS_KEY, updated);
  goalInput.value = "";
  goalForm.classList.add("hidden");
  renderGoals();
});

/* ---------------- 5. Previous Achievements ---------------- */

function getAchievements() {
  return readJson(ACHIEVEMENTS_KEY, []);
}

function addAchievement(text) {
  const dateStr = new Date().toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const updated = [
    { id: String(Date.now()), text, date: dateStr },
    ...getAchievements(),
  ];
  writeJson(ACHIEVEMENTS_KEY, updated);
  renderAchievements();
}

function renderAchievements() {
  const items = getAchievements();
  achievementsListEl.innerHTML = "";

  if (items.length === 0) {
    const empty = document.createElement("li");
    empty.className = "helper-item";
    empty.style.color = "var(--text-muted)";
    empty.textContent = "Log your wins here or click ★ on a completed goal.";
    achievementsListEl.appendChild(empty);
    return;
  }

  items.forEach((item) => {
    const li = document.createElement("li");
    li.className = "helper-item";

    const info = document.createElement("div");
    info.style.flex = "1";

    const title = document.createElement("div");
    title.textContent = `🏆 ${item.text}`;

    const meta = document.createElement("span");
    meta.className = "item-meta";
    meta.textContent = item.date;

    info.append(title, meta);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "icon-btn";
    delBtn.title = "Remove";
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => {
      writeJson(
        ACHIEVEMENTS_KEY,
        getAchievements().filter((a) => a.id !== item.id),
      );
      renderAchievements();
    });

    li.append(info, delBtn);
    achievementsListEl.appendChild(li);
  });
}

toggleAchFormBtn.addEventListener("click", () => {
  achForm.classList.toggle("hidden");
  if (!achForm.classList.contains("hidden")) achInput.focus();
});

achForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = achInput.value.trim();
  if (!val) return;
  addAchievement(val);
  achInput.value = "";
  achForm.classList.add("hidden");
});

/* ---------------- Navbar & Initialization ---------------- */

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
renderQuotes();
renderGoals();
renderAchievements();
updatePomoSessionsDisplay();
renderPomo();

if (getToken()) {
  loadBoard();
} else {
  setStatus("Add your Todoist API token to display your board.");
  tokenDialog.showModal();
}
