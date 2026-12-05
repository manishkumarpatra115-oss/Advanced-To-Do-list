(() => {
  "use strict";

  const STORAGE_KEYS = {
    TASKS: "kanban_tasks_v1",
    INITIALIZED: "kanban_initialized_v1",
    THEME: "kanban_theme_v1",
  };

  const STATUSES = ["todo", "in-progress", "completed"];
  const STATUS_LABELS = {
    todo: "To Do",
    "in-progress": "In Progress",
    completed: "Completed",
  };

  const DEFAULT_TASKS = [
    {
      id: "task-demo-1",
      title: "Plan project milestones",
      description: "Break down deliverables into small, testable weekly tasks.",
      status: "todo",
      priority: "high",
      dueDate: "",
      createdAt: Date.now() - 300000,
    },
    {
      id: "task-demo-2",
      title: "Build drag-and-drop Kanban board",
      description: "Support moving cards between To Do, In Progress, and Completed.",
      status: "in-progress",
      priority: "medium",
      dueDate: "",
      createdAt: Date.now() - 200000,
    },
    {
      id: "task-demo-3",
      title: "Persist tasks in LocalStorage",
      description: "Verify tasks remain saved after refreshing the browser.",
      status: "completed",
      priority: "low",
      dueDate: "",
      createdAt: Date.now() - 100000,
    },
  ];

  // State
  let tasks = [];
  let searchQuery = "";
  let priorityFilter = "all";
  let draggedTaskId = null;
  let lastDeletedSnapshot = null;
  let toastTimer = null;

  // DOM Elements
  const boardEl = document.getElementById("kanbanBoard");
  const searchInput = document.getElementById("searchInput");
  const priorityFilterEl = document.getElementById("priorityFilter");
  const themeToggleBtn = document.getElementById("themeToggle");
  const addTaskBtn = document.getElementById("addTaskBtn");
  const clearCompletedBtn = document.getElementById("clearCompletedBtn");

  const modalEl = document.getElementById("taskModal");
  const modalTitleEl = document.getElementById("modalTitle");
  const taskForm = document.getElementById("taskForm");
  const taskIdInput = document.getElementById("taskId");
  const taskTitleInput = document.getElementById("taskTitle");
  const taskDescInput = document.getElementById("taskDescription");
  const taskStatusSelect = document.getElementById("taskStatus");
  const taskPrioritySelect = document.getElementById("taskPriority");
  const taskDueDateInput = document.getElementById("taskDueDate");
  const titleErrorEl = document.getElementById("titleError");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const cancelModalBtn = document.getElementById("cancelModalBtn");
  const modalDeleteBtn = document.getElementById("modalDeleteBtn");

  const toastEl = document.getElementById("toast");
  const toastMessageEl = document.getElementById("toastMessage");
  const toastUndoBtn = document.getElementById("toastUndoBtn");

  const listElements = {
    todo: document.getElementById("list-todo"),
    "in-progress": document.getElementById("list-in-progress"),
    completed: document.getElementById("list-completed"),
  };

  const countElements = {
    todo: document.getElementById("count-todo"),
    "in-progress": document.getElementById("count-in-progress"),
    completed: document.getElementById("count-completed"),
  };

  function generateId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return "task-" + crypto.randomUUID();
    }
    return "task-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
  }

  function loadTasks() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.TASKS);
      const initialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);

      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item) =>
              item &&
              typeof item.id === "string" &&
              typeof item.title === "string" &&
              STATUSES.includes(item.status)
          );
        }
      }

      if (!initialized) {
        localStorage.setItem(STORAGE_KEYS.INITIALIZED, "true");
        saveTasks(DEFAULT_TASKS);
        return DEFAULT_TASKS.map((t) => ({ ...t }));
      }
    } catch (err) {
      console.error("Failed to load tasks from LocalStorage:", err);
    }
    return [];
  }

  function saveTasks(nextTasks = tasks) {
    try {
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(nextTasks));
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, "true");
    } catch (err) {
      console.error("Failed to save tasks to LocalStorage:", err);
      showToast("Could not save to LocalStorage (storage full or blocked).");
    }
  }

  function initTheme() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME);
    const prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = savedTheme || (prefersDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(STORAGE_KEYS.THEME, next);
  }

  function matchesFilters(task) {
    if (priorityFilter !== "all" && task.priority !== priorityFilter) {
      return false;
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const inTitle = task.title.toLowerCase().includes(q);
      const inDesc = (task.description || "").toLowerCase().includes(q);
      return inTitle || inDesc;
    }
    return true;
  }

  function formatDueDate(dateStr, status) {
    if (!dateStr) return null;
    const parts = dateStr.split("-");
    if (parts.length !== 3) return null;
    const due = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (Number.isNaN(due.getTime())) return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const isOverdue = status !== "completed" && due < today;

    const formatted = due.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });

    return { formatted, isOverdue };
  }

  function createSvgIcon(pathD, extra) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = pathD + (extra || "");
    return svg;
  }

  function createTaskCard(task) {
    const card = document.createElement("article");
    card.className = "task-card";
    card.draggable = true;
    card.dataset.id = task.id;
    card.setAttribute("role", "listitem");
    card.tabIndex = 0;

    // Top row: priority badge + edit/delete buttons
    const topRow = document.createElement("div");
    topRow.className = "task-card-top";

    const badge = document.createElement("span");
    const priority = ["high", "medium", "low"].includes(task.priority) ? task.priority : "medium";
    badge.className = `priority-badge priority-${priority}`;
    badge.textContent = priority;

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "card-btn edit-btn";
    editBtn.title = "Edit task";
    editBtn.setAttribute("aria-label", `Edit ${task.title}`);
    editBtn.appendChild(
      createSvgIcon(
        '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>',
        '<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>'
      )
    );
    editBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openEditModal(task.id);
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "card-btn delete-btn";
    deleteBtn.title = "Delete task";
    deleteBtn.setAttribute("aria-label", `Delete ${task.title}`);
    deleteBtn.appendChild(
      createSvgIcon(
        '<polyline points="3 6 5 6 21 6"></polyline>',
        '<path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>'
      )
    );
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteTask(task.id);
    });

    actions.append(editBtn, deleteBtn);
    topRow.append(badge, actions);

    // Title
    const titleEl = document.createElement("h3");
    titleEl.className = "task-title";
    titleEl.textContent = task.title;

    card.append(topRow, titleEl);

    // Description
    if (task.description && task.description.trim()) {
      const descEl = document.createElement("p");
      descEl.className = "task-desc";
      descEl.textContent = task.description.trim();
      card.appendChild(descEl);
    }

    // Footer: due date + quick move buttons
    const footer = document.createElement("div");
    footer.className = "task-footer";

    const dueInfo = formatDueDate(task.dueDate, task.status);
    if (dueInfo) {
      const dueSpan = document.createElement("span");
      dueSpan.className = "due-date" + (dueInfo.isOverdue ? " overdue" : "");
      dueSpan.textContent = dueInfo.isOverdue ? `Overdue · ${dueInfo.formatted}` : `Due ${dueInfo.formatted}`;
      footer.appendChild(dueSpan);
    }

    const moveControls = document.createElement("div");
    moveControls.className = "move-controls";

    const statusIdx = STATUSES.indexOf(task.status);
    if (statusIdx > 0) {
      const prevStatus = STATUSES[statusIdx - 1];
      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "move-btn";
      prevBtn.textContent = `← ${STATUS_LABELS[prevStatus]}`;
      prevBtn.title = `Move to ${STATUS_LABELS[prevStatus]}`;
      prevBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        moveTask(task.id, prevStatus);
      });
      moveControls.appendChild(prevBtn);
    }

    if (statusIdx < STATUSES.length - 1) {
      const nextStatus = STATUSES[statusIdx + 1];
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "move-btn";
      nextBtn.textContent = `${STATUS_LABELS[nextStatus]} →`;
      nextBtn.title = `Move to ${STATUS_LABELS[nextStatus]}`;
      nextBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        moveTask(task.id, nextStatus);
      });
      moveControls.appendChild(nextBtn);
    }

    footer.appendChild(moveControls);
    card.appendChild(footer);

    // Double-click to edit
    card.addEventListener("dblclick", () => openEditModal(task.id));

    // Drag events
    card.addEventListener("dragstart", (e) => {
      draggedTaskId = task.id;
      card.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", task.id);
      }
    });

    card.addEventListener("dragend", () => {
      card.classList.remove("dragging");
      draggedTaskId = null;
      clearDragOverStyles();
      renderBoard();
    });

    return card;
  }

  function renderBoard() {
    STATUSES.forEach((status) => {
      const listEl = listElements[status];
      const countEl = countElements[status];
      listEl.innerHTML = "";

      const allInCol = tasks.filter((t) => t.status === status);
      const visibleInCol = allInCol.filter(matchesFilters);

      countEl.textContent = String(allInCol.length);

      if (visibleInCol.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent =
          allInCol.length === 0
            ? `No tasks in ${STATUS_LABELS[status]}. Drag a task here or click +.`
            : "No matching tasks in this column.";
        listEl.appendChild(empty);
      } else {
        visibleInCol.forEach((task) => {
          listEl.appendChild(createTaskCard(task));
        });
      }
    });

    const hasCompleted = tasks.some((t) => t.status === "completed");
    clearCompletedBtn.disabled = !hasCompleted;
    clearCompletedBtn.style.opacity = hasCompleted ? "1" : "0.45";
    clearCompletedBtn.style.cursor = hasCompleted ? "pointer" : "default";
  }

  // CRUD Operations
  function createTask({ title, description, status, priority, dueDate }) {
    const newTask = {
      id: generateId(),
      title: title.trim(),
      description: description.trim(),
      status: STATUSES.includes(status) ? status : "todo",
      priority: ["low", "medium", "high"].includes(priority) ? priority : "medium",
      dueDate: dueDate || "",
      createdAt: Date.now(),
    };
    tasks.push(newTask);
    saveTasks();
    renderBoard();
    showToast(`Added "${newTask.title}" to ${STATUS_LABELS[newTask.status]}.`);
  }

  function updateTask(id, updates) {
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) return;
    tasks[idx] = {
      ...tasks[idx],
      ...updates,
      title: updates.title.trim(),
      description: updates.description.trim(),
    };
    saveTasks();
    renderBoard();
    showToast(`Updated "${tasks[idx].title}".`);
  }

  function deleteTask(id) {
    const target = tasks.find((t) => t.id === id);
    if (!target) return;
    lastDeletedSnapshot = tasks.map((t) => ({ ...t }));
    tasks = tasks.filter((t) => t.id !== id);
    saveTasks();
    renderBoard();
    showToast(`Deleted "${target.title}".`, true);
  }

  function clearCompletedTasks() {
    const completedCount = tasks.filter((t) => t.status === "completed").length;
    if (completedCount === 0) return;
    lastDeletedSnapshot = tasks.map((t) => ({ ...t }));
    tasks = tasks.filter((t) => t.status !== "completed");
    saveTasks();
    renderBoard();
    showToast(`Cleared ${completedCount} completed task${completedCount > 1 ? "s" : ""}.`, true);
  }

  function moveTask(id, targetStatus, beforeTaskId = null) {
    const taskIndex = tasks.findIndex((t) => t.id === id);
    if (taskIndex === -1 || !STATUSES.includes(targetStatus)) return;

    const [movedTask] = tasks.splice(taskIndex, 1);
    const previousStatus = movedTask.status;
    movedTask.status = targetStatus;

    if (beforeTaskId) {
      const insertIdx = tasks.findIndex((t) => t.id === beforeTaskId);
      if (insertIdx !== -1) {
        tasks.splice(insertIdx, 0, movedTask);
      } else {
        tasks.push(movedTask);
      }
    } else {
      tasks.push(movedTask);
    }

    saveTasks();
    renderBoard();

    if (previousStatus !== targetStatus) {
      showToast(`Moved "${movedTask.title}" to ${STATUS_LABELS[targetStatus]}.`);
    }
  }

  // Drag & Drop Helpers
  function clearDragOverStyles() {
    document.querySelectorAll(".column.drag-over").forEach((col) => {
      col.classList.remove("drag-over");
    });
  }

  function getDragAfterElement(container, y) {
    const cards = [...container.querySelectorAll(".task-card:not(.dragging)")];
    return cards.reduce(
      (closest, child) => {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
          return { offset, element: child };
        }
        return closest;
      },
      { offset: Number.NEGATIVE_INFINITY, element: null }
    ).element;
  }

  function setupDragAndDrop() {
    const columns = boardEl.querySelectorAll(".column");

    columns.forEach((column) => {
      const listEl = column.querySelector(".task-list");
      const status = column.dataset.status;

      column.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (e.dataTransfer) {
          e.dataTransfer.dropEffect = "move";
        }
        column.classList.add("drag-over");

        const draggingEl = document.querySelector(".task-card.dragging");
        if (!draggingEl) return;

        const emptyEl = listEl.querySelector(".empty-state");
        if (emptyEl) emptyEl.hidden = true;

        const afterEl = getDragAfterElement(listEl, e.clientY);
        if (afterEl == null) {
          listEl.appendChild(draggingEl);
        } else {
          listEl.insertBefore(draggingEl, afterEl);
        }
      });

      column.addEventListener("dragleave", (e) => {
        if (!column.contains(e.relatedTarget)) {
          column.classList.remove("drag-over");
          const emptyEl = listEl.querySelector(".empty-state");
          if (emptyEl && !listEl.querySelector(".task-card")) {
            emptyEl.hidden = false;
          }
        }
      });

      column.addEventListener("drop", (e) => {
        e.preventDefault();
        column.classList.remove("drag-over");

        const id =
          draggedTaskId || (e.dataTransfer ? e.dataTransfer.getData("text/plain") : "");
        if (!id) return;

        const draggingEl = listEl.querySelector(`.task-card[data-id="${CSS.escape(id)}"]`);
        let beforeTaskId = null;

        if (draggingEl) {
          let next = draggingEl.nextElementSibling;
          while (next && !next.classList.contains("task-card")) {
            next = next.nextElementSibling;
          }
          if (next && next.dataset.id) {
            beforeTaskId = next.dataset.id;
          }
        } else {
          const afterEl = getDragAfterElement(listEl, e.clientY);
          if (afterEl && afterEl.dataset.id) {
            beforeTaskId = afterEl.dataset.id;
          }
        }

        moveTask(id, status, beforeTaskId);
        draggedTaskId = null;
      });
    });
  }

  // Modal Controls
  function openCreateModal(defaultStatus = "todo") {
    taskIdInput.value = "";
    taskTitleInput.value = "";
    taskDescInput.value = "";
    taskStatusSelect.value = STATUSES.includes(defaultStatus) ? defaultStatus : "todo";
    taskPrioritySelect.value = "medium";
    taskDueDateInput.value = "";
    titleErrorEl.textContent = "";
    modalTitleEl.textContent = "Create Task";
    modalDeleteBtn.hidden = true;
    modalEl.hidden = false;
    taskTitleInput.focus();
  }

  function openEditModal(id) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    taskIdInput.value = task.id;
    taskTitleInput.value = task.title;
    taskDescInput.value = task.description || "";
    taskStatusSelect.value = task.status;
    taskPrioritySelect.value = task.priority || "medium";
    taskDueDateInput.value = task.dueDate || "";
    titleErrorEl.textContent = "";
    modalTitleEl.textContent = "Edit Task";
    modalDeleteBtn.hidden = false;
    modalEl.hidden = false;
    taskTitleInput.focus();
  }

  function closeModal() {
    modalEl.hidden = true;
    titleErrorEl.textContent = "";
  }

  // Toast Notification
  function showToast(message, allowUndo = false) {
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastMessageEl.textContent = message;
    toastUndoBtn.hidden = !allowUndo;
    toastEl.hidden = false;

    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
      if (!allowUndo) {
        lastDeletedSnapshot = null;
      }
    }, 4500);
  }

  // Event Listeners
  function bindEvents() {
    addTaskBtn.addEventListener("click", () => openCreateModal("todo"));

    document.querySelectorAll(".quick-add-btn").forEach((btn) => {
      btn.addEventListener("click", () => openCreateModal(btn.dataset.status));
    });

    clearCompletedBtn.addEventListener("click", clearCompletedTasks);
    themeToggleBtn.addEventListener("click", toggleTheme);

    searchInput.addEventListener("input", (e) => {
      searchQuery = e.target.value.trim();
      renderBoard();
    });

    priorityFilterEl.addEventListener("change", (e) => {
      priorityFilter = e.target.value;
      renderBoard();
    });

    closeModalBtn.addEventListener("click", closeModal);
    cancelModalBtn.addEventListener("click", closeModal);

    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) {
        closeModal();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modalEl.hidden) {
        closeModal();
      }
    });

    taskForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = taskTitleInput.value.trim();
      if (!title) {
        titleErrorEl.textContent = "Please enter a task title.";
        taskTitleInput.focus();
        return;
      }

      const payload = {
        title,
        description: taskDescInput.value,
        status: taskStatusSelect.value,
        priority: taskPrioritySelect.value,
        dueDate: taskDueDateInput.value,
      };

      const existingId = taskIdInput.value;
      if (existingId) {
        updateTask(existingId, payload);
      } else {
        createTask(payload);
      }
      closeModal();
    });

    modalDeleteBtn.addEventListener("click", () => {
      const existingId = taskIdInput.value;
      if (existingId) {
        closeModal();
        deleteTask(existingId);
      }
    });

    toastUndoBtn.addEventListener("click", () => {
      if (lastDeletedSnapshot) {
        tasks = lastDeletedSnapshot;
        lastDeletedSnapshot = null;
        saveTasks();
        renderBoard();
        toastEl.hidden = true;
        showToast("Restored deleted tasks.");
      }
    });
  }

  // Initialize App
  initTheme();
  tasks = loadTasks();
  setupDragAndDrop();
  bindEvents();
  renderBoard();
})();
