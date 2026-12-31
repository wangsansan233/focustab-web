// app.js：静隅 FocusTab Web 体验版（纯标准浏览器 API，零服务器、数据仅存本地）

const STORAGE_KEY = "focustab_web_state_v1";
const BASE_TITLE = "静隅 FocusTab · 极简专注钟与离线白噪音";

const MODE_DURATIONS = {
  focus20: 20 * 60,
  focus25: 25 * 60,
  focus45: 45 * 60,
  break5: 5 * 60
};

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function clampCustomMinutes(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 30;
  return Math.min(180, Math.max(1, n));
}

function getDefaultState() {
  return {
    theme: "dark",
    tasks: [],
    timerMode: "focus25",
    customMinutes: 30,
    timerRunning: false,
    timerEndTime: null,
    timerRemaining: 25 * 60,
    completedToday: 0,
    completedDate: getTodayKey()
  };
}

function loadState() {
  const fallback = getDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const merged = { ...fallback, ...parsed };
    if (merged.completedDate !== getTodayKey()) {
      merged.completedToday = 0;
      merged.completedDate = getTodayKey();
    }
    return merged;
  } catch (_) {
    return fallback;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (_) {}
}

let appState = loadState();
let timerTickHandle = null;
let toastHandle = null;

// ====== DOM 引用 ======
const themeToggleBtnEl = document.getElementById("theme-toggle-btn");
const themeIconEl = document.getElementById("theme-icon");
const themeLabelEl = document.getElementById("theme-label");

const clockEl = document.getElementById("clock");
const dateLineEl = document.getElementById("date-line");
const greetingEl = document.getElementById("greeting");
const completedCountEl = document.getElementById("completed-count");

const taskListEl = document.getElementById("task-list");
const taskCounterEl = document.getElementById("task-counter");
const taskFormEl = document.getElementById("task-form");
const taskInputEl = document.getElementById("task-input");
const addTaskBtnEl = document.getElementById("add-task-btn");
const taskLimitHintEl = document.getElementById("task-limit-hint");

const timerDisplayEl = document.getElementById("timer-display");
const timerToggleBtnEl = document.getElementById("timer-toggle-btn");
const timerResetBtnEl = document.getElementById("timer-reset-btn");
const modeTabEls = document.querySelectorAll(".mode-tab");
const customModeTabEl = document.getElementById("custom-mode-tab");
const customDurationFormEl = document.getElementById("custom-duration-form");
const customMinutesInputEl = document.getElementById("custom-minutes-input");
const customMinusBtnEl = document.getElementById("custom-minus-btn");
const customPlusBtnEl = document.getElementById("custom-plus-btn");

const soundBtnEls = document.querySelectorAll(".sound-btn");
const volumeSliderEl = document.getElementById("volume-slider");
const toastEl = document.getElementById("toast");

// ====== 工具函数 ======
function formatSeconds(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, "0");
  const secs = String(safe % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function getDurationForMode(mode) {
  if (mode === "custom") {
    return clampCustomMinutes(appState.customMinutes) * 60;
  }
  return MODE_DURATIONS[mode] || 25 * 60;
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastHandle);
  toastHandle = setTimeout(() => {
    toastEl.classList.remove("show");
  }, 2400);
}

// ====== 时钟与问候 ======
function updateClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  clockEl.textContent = `${hh}:${mm}`;

  const weekDays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  dateLineEl.textContent = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekDays[now.getDay()]}`;

  const hour = now.getHours();
  if (hour < 6) {
    greetingEl.textContent = "夜深人静，收尾后早点休息。";
  } else if (hour < 12) {
    greetingEl.textContent = "上午好。挑一件最重要的事，开启第一轮深度专注。";
  } else if (hour < 18) {
    greetingEl.textContent = "下午好。关掉杂音，把注意力留给当下这一小步。";
  } else {
    greetingEl.textContent = "晚上好。伴着白噪音，安安静静收完今天的尾。";
  }
}

// ====== 主题 ======
function renderTheme() {
  const isPaper = appState.theme === "paper";
  if (isPaper) {
    document.documentElement.setAttribute("data-theme", "paper");
    themeIconEl.textContent = "☀️";
    themeLabelEl.textContent = "磨砂纸张";
  } else {
    document.documentElement.removeAttribute("data-theme");
    themeIconEl.textContent = "🌙";
    themeLabelEl.textContent = "深蓝夜色";
  }
}

function toggleTheme() {
  appState.theme = appState.theme === "paper" ? "dark" : "paper";
  saveState();
  renderTheme();
  showToast(appState.theme === "paper" ? "已切换为浅色磨砂纸张主题" : "已切换为深蓝夜色主题");
}

// ====== 今日核心 3 件事 ======
function renderTasks() {
  const tasks = Array.isArray(appState.tasks) ? appState.tasks : [];
  const doneCount = tasks.filter((t) => t.done).length;
  taskCounterEl.textContent = `${doneCount} / ${tasks.length || 3}`;

  const isFull = tasks.length >= 3;
  taskInputEl.disabled = isFull;
  addTaskBtnEl.disabled = isFull;
  taskLimitHintEl.hidden = !isFull;

  taskListEl.innerHTML = "";
  if (tasks.length === 0) {
    const empty = document.createElement("li");
    empty.className = "task-empty";
    empty.textContent = "还没有写下任务。\n填 1~3 件今天最想完成的小事，点右侧专注钟立刻开始。";
    empty.style.whiteSpace = "pre-line";
    taskListEl.appendChild(empty);
    return;
  }

  tasks.forEach((task) => {
    const li = document.createElement("li");
    li.className = `task-item${task.done ? " done" : ""}`;

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "task-check";
    checkBtn.textContent = "✓";
    checkBtn.setAttribute("aria-label", task.done ? "取消完成" : "标记完成");
    checkBtn.addEventListener("click", () => toggleTask(task.id));

    const span = document.createElement("span");
    span.className = "task-text";
    span.textContent = task.text;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "task-delete";
    delBtn.textContent = "✕";
    delBtn.setAttribute("aria-label", "删除任务");
    delBtn.addEventListener("click", () => deleteTask(task.id));

    li.append(checkBtn, span, delBtn);
    taskListEl.appendChild(li);
  });
}

function addTask(rawText) {
  const text = rawText.trim();
  if (!text) return;
  if (appState.tasks.length >= 3) {
    showToast("最多保留 3 件核心任务，专注更重要");
    return;
  }
  appState.tasks.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    done: false
  });
  saveState();
  taskInputEl.value = "";
  renderTasks();
}

function toggleTask(id) {
  appState.tasks = appState.tasks.map((t) =>
    t.id === id ? { ...t, done: !t.done } : t
  );
  saveState();
  renderTasks();
}

function deleteTask(id) {
  appState.tasks = appState.tasks.filter((t) => t.id !== id);
  saveState();
  renderTasks();
}

// ====== 番茄钟 ======
function getCurrentRemainingSeconds() {
  if (appState.timerRunning && typeof appState.timerEndTime === "number") {
    return Math.max(0, Math.ceil((appState.timerEndTime - Date.now()) / 1000));
  }
  return Math.max(0, Number(appState.timerRemaining) || getDurationForMode(appState.timerMode));
}

function finishTimer() {
  const wasBreak = appState.timerMode === "break5";
  const today = getTodayKey();
  if (appState.completedDate !== today) {
    appState.completedToday = 0;
    appState.completedDate = today;
  }
  if (!wasBreak) {
    appState.completedToday += 1;
  }
  appState.timerRunning = false;
  appState.timerEndTime = null;
  appState.timerRemaining = getDurationForMode(appState.timerMode);
  saveState();

  playCompletionChime();
  renderTimer();
  showToast(wasBreak ? "休息结束，准备进入下一轮 ✨" : "太棒了，完成 1 轮深度专注 ✨");
}

function renderTimer() {
  const today = getTodayKey();
  const count = appState.completedDate === today ? (appState.completedToday || 0) : 0;
  completedCountEl.textContent = String(count);

  const customMins = clampCustomMinutes(appState.customMinutes);
  customModeTabEl.textContent = `自定${customMins}分`;
  if (document.activeElement !== customMinutesInputEl) {
    customMinutesInputEl.value = String(customMins);
  }
  customDurationFormEl.hidden = appState.timerMode !== "custom";

  modeTabEls.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === appState.timerMode);
  });

  const remaining = getCurrentRemainingSeconds();
  const formatted = formatSeconds(remaining);
  timerDisplayEl.textContent = formatted;
  timerToggleBtnEl.textContent = appState.timerRunning ? "暂停" : "开始专注";

  if (appState.timerRunning) {
    const label = appState.timerMode === "break5" ? "休息中" : "专注中";
    document.title = `${formatted} · ${label} · 静隅`;
  } else {
    document.title = BASE_TITLE;
  }
}

function startTimerTicker() {
  clearInterval(timerTickHandle);
  timerTickHandle = setInterval(() => {
    if (!appState.timerRunning) return;
    const remaining = getCurrentRemainingSeconds();
    if (remaining <= 0) {
      finishTimer();
    } else {
      renderTimer();
    }
  }, 400);
}

function toggleTimer() {
  if (appState.timerRunning) {
    appState.timerRemaining = getCurrentRemainingSeconds();
    appState.timerRunning = false;
    appState.timerEndTime = null;
    saveState();
    renderTimer();
  } else {
    const remaining = getCurrentRemainingSeconds() || getDurationForMode(appState.timerMode);
    appState.timerRunning = true;
    appState.timerRemaining = remaining;
    appState.timerEndTime = Date.now() + remaining * 1000;
    saveState();
    renderTimer();
    showToast(appState.timerMode === "break5" ? "开始短暂休息 5 分钟" : "专注开始，心无旁骛");
  }
}

function resetTimer() {
  appState.timerRunning = false;
  appState.timerEndTime = null;
  appState.timerRemaining = getDurationForMode(appState.timerMode);
  saveState();
  renderTimer();
}

function switchMode(mode) {
  appState.timerMode = mode;
  appState.timerRunning = false;
  appState.timerEndTime = null;
  appState.timerRemaining = getDurationForMode(mode);
  saveState();
  renderTimer();
}

function applyCustomMinutes(rawMinutes) {
  const mins = clampCustomMinutes(rawMinutes);
  appState.customMinutes = mins;
  appState.timerMode = "custom";
  appState.timerRunning = false;
  appState.timerEndTime = null;
  appState.timerRemaining = mins * 60;
  saveState();
  renderTimer();
  showToast(`已将自定义专注时长设为 ${mins} 分钟`);
}

// ====== Web Audio 纯代码离线白噪音引擎 ======
const soundEngine = {
  ctx: null,
  activeType: null,
  nodes: [],
  masterGain: null,

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  },

  createNoiseBuffer(type) {
    const sampleRate = this.ctx.sampleRate;
    const bufferSize = sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);

    if (type === "brown") {
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 3.2;
      }
    } else {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  },

  stop() {
    this.nodes.forEach((node) => {
      try {
        if (typeof node.stop === "function") node.stop();
        node.disconnect();
      } catch (_) {}
    });
    this.nodes = [];
    this.masterGain = null;
    this.activeType = null;
    soundBtnEls.forEach((btn) => btn.classList.remove("active"));
  },

  toggle(type) {
    if (this.activeType === type) {
      this.stop();
      return;
    }
    this.stop();
    this.ensureContext();

    const masterGain = this.ctx.createGain();
    const vol = Number(volumeSliderEl.value) / 100;
    masterGain.gain.value = vol * 0.45;
    masterGain.connect(this.ctx.destination);
    this.masterGain = masterGain;

    const source = this.ctx.createBufferSource();
    source.loop = true;

    const filter = this.ctx.createBiquadFilter();

    if (type === "rain") {
      source.buffer = this.createNoiseBuffer("pink");
      filter.type = "lowpass";
      filter.frequency.value = 1100;
      source.connect(filter);
      filter.connect(masterGain);
      this.nodes.push(source, filter, masterGain);
    } else if (type === "ocean") {
      source.buffer = this.createNoiseBuffer("brown");
      filter.type = "lowpass";
      filter.frequency.value = 340;

      const waveGain = this.ctx.createGain();
      waveGain.gain.value = 0.65;
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.12;
      lfoGain.gain.value = 0.35;
      lfo.connect(lfoGain);
      lfoGain.connect(waveGain.gain);
      lfo.start();

      source.connect(filter);
      filter.connect(waveGain);
      waveGain.connect(masterGain);
      this.nodes.push(source, filter, waveGain, lfo, lfoGain, masterGain);
    } else {
      source.buffer = this.createNoiseBuffer("pink");
      filter.type = "lowpass";
      filter.frequency.value = 460;
      source.connect(filter);
      filter.connect(masterGain);
      this.nodes.push(source, filter, masterGain);
    }

    source.start();
    this.activeType = type;

    soundBtnEls.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.sound === type);
    });
  },

  setVolume(percent) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime((percent / 100) * 0.45, this.ctx.currentTime, 0.05);
    }
  }
};

function playCompletionChime() {
  try {
    soundEngine.ensureContext();
    const ctx = soundEngine.ctx;
    const now = ctx.currentTime;
    [528, 792].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(idx === 0 ? 0.18 : 0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.85);
    });
  } catch (_) {}
}

// ====== 事件绑定与初始化 ======
themeToggleBtnEl.addEventListener("click", toggleTheme);

taskFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  addTask(taskInputEl.value);
});

modeTabEls.forEach((btn) => {
  btn.addEventListener("click", () => switchMode(btn.dataset.mode));
});

customDurationFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  applyCustomMinutes(customMinutesInputEl.value);
});

customMinusBtnEl.addEventListener("click", () => {
  applyCustomMinutes(clampCustomMinutes(Number(customMinutesInputEl.value) - 5));
});

customPlusBtnEl.addEventListener("click", () => {
  applyCustomMinutes(clampCustomMinutes(Number(customMinutesInputEl.value) + 5));
});

timerToggleBtnEl.addEventListener("click", toggleTimer);
timerResetBtnEl.addEventListener("click", resetTimer);

soundBtnEls.forEach((btn) => {
  btn.addEventListener("click", () => soundEngine.toggle(btn.dataset.sound));
});

volumeSliderEl.addEventListener("input", (e) => {
  soundEngine.setVolume(Number(e.target.value));
});

function init() {
  updateClock();
  setInterval(updateClock, 1000 * 15);
  renderTheme();
  renderTasks();
  if (appState.timerRunning && getCurrentRemainingSeconds() <= 0) {
    finishTimer();
  } else {
    renderTimer();
  }
  startTimerTicker();
}

init();
