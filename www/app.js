/**
 * NEET 1·4·7 Tracker — Application Logic
 * Fixed 1:4:7 Rule:
 *   - Setting ANY target on Date X (Day 1) immediately schedules:
 *       • 4th Day Revision on Date X + 3 days
 *       • 7th Day Revision on Date X + 6 days
 *   - Works for Botany, Zoology, Chemistry, Physics chapters AND Other/custom targets.
 *   - Removing a target from Plan cleanly removes its scheduled revisions.
 */

(function () {
  "use strict";

  const STORAGE_KEY = "neet_147_tracker_v1";
  const THEME_KEY = "neet_147_theme";

  /* ------------------------------------------------------------------------
     Local Date Helpers
     ------------------------------------------------------------------------ */
  const pad2 = (n) => String(n).padStart(2, "0");

  function formatDateStr(dt) {
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  }

  function getTodayStr() {
    return formatDateStr(new Date());
  }

  function parseDateStr(str) {
    const [y, m, d] = str.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(dateStr, days) {
    const dt = parseDateStr(dateStr);
    dt.setDate(dt.getDate() + days);
    return formatDateStr(dt);
  }

  function diffDays(fromStr, toStr) {
    return Math.round((parseDateStr(toStr) - parseDateStr(fromStr)) / 86400000);
  }

  function formatReadableDate(dateStr, includeYear) {
    const opts = { weekday: "short", month: "short", day: "numeric" };
    if (includeYear) opts.year = "numeric";
    return parseDateStr(dateStr).toLocaleDateString(undefined, opts);
  }

  function getRelativeDateTag(dateStr) {
    const today = getTodayStr();
    if (dateStr === today) return "Today";
    if (dateStr === addDays(today, 1)) return "Tomorrow";
    if (dateStr === addDays(today, -1)) return "Yesterday";
    return formatReadableDate(dateStr, false);
  }

  /* ------------------------------------------------------------------------
     Syllabus Index (Mapped cleanly to Botany, Zoology, Chemistry, Physics)
     ------------------------------------------------------------------------ */
  const SYLLABUS = window.NEET_SYLLABUS || [];
  const CHAPTER_MAP = new Map();
  const SUBJECT_GROUPS = {
    botany: [],
    zoology: [],
    chemistry: [],
    physics: []
  };

  SYLLABUS.forEach((subj) => {
    subj.sections.forEach((sec) => {
      const bucketKey =
        subj.id === "biology"
          ? sec.id === "zoology"
            ? "zoology"
            : "botany"
          : subj.id;

      const groupChapters = [];
      sec.chapters.forEach((ch) => {
        const enriched = {
          ...ch,
          subjectId: subj.id,
          bucketKey,
          subjectName: subj.id === "biology" ? sec.name : subj.name,
          sectionName: sec.name
        };
        CHAPTER_MAP.set(ch.id, enriched);
        groupChapters.push(enriched);
      });

      if (SUBJECT_GROUPS[bucketKey]) {
        SUBJECT_GROUPS[bucketKey].push({
          sectionName: sec.name,
          chapters: groupChapters
        });
      }
    });
  });

  /* ------------------------------------------------------------------------
     State (Backwards compatible — auto-hydrates 1:4:7 dates on all targets)
     ------------------------------------------------------------------------ */
  function createEmptyState() {
    return {
      version: 3,
      studyHours: {},
      hourGoals: {},
      dailyTargets: {},
      chapters: {}
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object") return createEmptyState();
    const dailyTargets =
      raw.dailyTargets && typeof raw.dailyTargets === "object" ? raw.dailyTargets : {};

    // Ensure every existing target has day4Due (+3d) & day7Due (+6d)
    Object.entries(dailyTargets).forEach(([dateStr, list]) => {
      if (!Array.isArray(list)) return;
      list.forEach((t) => {
        if (!t.day4Due) t.day4Due = addDays(dateStr, 3);
        if (!t.day7Due) t.day7Due = addDays(dateStr, 6);
        if (typeof t.day4Done !== "boolean") t.day4Done = false;
        if (typeof t.day7Done !== "boolean") t.day7Done = false;
        if (t.day4DoneDate === undefined) t.day4DoneDate = null;
        if (t.day7DoneDate === undefined) t.day7DoneDate = null;
      });
    });

    return {
      version: 3,
      studyHours: raw.studyHours && typeof raw.studyHours === "object" ? raw.studyHours : {},
      hourGoals: raw.hourGoals && typeof raw.hourGoals === "object" ? raw.hourGoals : {},
      dailyTargets,
      chapters: raw.chapters && typeof raw.chapters === "object" ? raw.chapters : {}
    };
  }

  let state = (() => {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      return s ? normalizeState(JSON.parse(s)) : createEmptyState();
    } catch {
      return createEmptyState();
    }
  })();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("Storage full — export a JSON backup.");
    }
  }

  /* ------------------------------------------------------------------------
     UI State & DOM References
     ------------------------------------------------------------------------ */
  let currentSection = "home";
  let homeDate = getTodayStr();
  let planDate = getTodayStr();
  let activePlanSubject = null;
  let subjectSearch = "";

  const now = new Date();
  let calYear = now.getFullYear();
  let calMonth = now.getMonth();
  let selectedCalDate = getTodayStr();

  let historyRange = "all";
  let historySearch = "";

  const els = {
    appLayout: document.getElementById("appLayout"),
    sidebarToggleBtn: document.getElementById("sidebarToggleBtn"),
    navButtons: document.querySelectorAll("[data-section]"),
    sections: {
      home: document.getElementById("section-home"),
      plan: document.getElementById("section-plan"),
      calendar: document.getElementById("section-calendar"),
      history: document.getElementById("section-history")
    },

    exportBtn: document.getElementById("exportBtn"),
    importBtn: document.getElementById("importBtn"),
    importFileInput: document.getElementById("importFileInput"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    themeIcon: document.getElementById("themeIcon"),

    // Home
    homePrevDayBtn: document.getElementById("homePrevDayBtn"),
    homeNextDayBtn: document.getElementById("homeNextDayBtn"),
    homeTodayBtn: document.getElementById("homeTodayBtn"),
    homeDatePicker: document.getElementById("homeDatePicker"),
    homeDateHeading: document.getElementById("homeDateHeading"),
    homeDecidedHours: document.getElementById("homeDecidedHours"),
    homeActualInput: document.getElementById("homeActualInput"),
    homeSaveActualBtn: document.getElementById("homeSaveActualBtn"),
    homeHoursTickRow: document.getElementById("homeHoursTickRow"),
    homeHoursCheckbox: document.getElementById("homeHoursCheckbox"),
    homeHoursTickLabel: document.getElementById("homeHoursTickLabel"),
    homeTargetsTitle: document.getElementById("homeTargetsTitle"),
    homeTargetCounter: document.getElementById("homeTargetCounter"),
    homeTargetList: document.getElementById("homeTargetList"),
    homeTargetEmpty: document.getElementById("homeTargetEmpty"),
    homeRevTitle: document.getElementById("homeRevTitle"),
    homeRevCounter: document.getElementById("homeRevCounter"),
    overdueWrap: document.getElementById("overdueWrap"),
    overdueList: document.getElementById("overdueList"),
    dueTodayList: document.getElementById("dueTodayList"),
    dueTodayEmpty: document.getElementById("dueTodayEmpty"),

    // Plan
    btnDateToday: document.getElementById("btnDateToday"),
    btnDateTomorrow: document.getElementById("btnDateTomorrow"),
    targetDatePicker: document.getElementById("targetDatePicker"),
    activeTargetDateLabel: document.getElementById("activeTargetDateLabel"),
    plannerHoursSummary: document.getElementById("plannerHoursSummary"),
    hoursQuickGrid: document.getElementById("hoursQuickGrid"),
    customTargetHoursInput: document.getElementById("customTargetHoursInput"),
    saveTargetHoursBtn: document.getElementById("saveTargetHoursBtn"),
    clearHoursBtn: document.getElementById("clearHoursBtn"),

    overallProgressText: document.getElementById("overallProgressText"),
    subjectPickerRow: document.getElementById("subjectPickerRow"),
    subjectPromptMsg: document.getElementById("subjectPromptMsg"),
    subjectChaptersPanel: document.getElementById("subjectChaptersPanel"),
    subjectSearchInput: document.getElementById("subjectSearchInput"),
    subjectChaptersList: document.getElementById("subjectChaptersList"),
    otherTargetPanel: document.getElementById("otherTargetPanel"),
    addOtherTargetForm: document.getElementById("addOtherTargetForm"),
    newOtherTargetInput: document.getElementById("newOtherTargetInput"),

    plannerTargetDateHeading: document.getElementById("plannerTargetDateHeading"),
    customTargetsCount: document.getElementById("customTargetsCount"),
    plannedTargetList: document.getElementById("plannedTargetList"),
    plannedTargetsEmpty: document.getElementById("plannedTargetsEmpty"),

    // Calendar
    prevMonthBtn: document.getElementById("prevMonthBtn"),
    nextMonthBtn: document.getElementById("nextMonthBtn"),
    calTodayBtn: document.getElementById("calTodayBtn"),
    calMonthLabel: document.getElementById("calMonthLabel"),
    streakCount: document.getElementById("streakCount"),
    calGrid: document.getElementById("calGrid"),
    selectedDayTitle: document.getElementById("selectedDayTitle"),
    selectedDayHours: document.getElementById("selectedDayHours"),
    selectedDayBody: document.getElementById("selectedDayBody"),

    // History
    histTotalDays: document.getElementById("histTotalDays"),
    histTotalHours: document.getElementById("histTotalHours"),
    histSyllabusPct: document.getElementById("histSyllabusPct"),
    histStreak: document.getElementById("histStreak"),
    bioProgressText: document.getElementById("bioProgressText"),
    bioProgressBar: document.getElementById("bioProgressBar"),
    chemProgressText: document.getElementById("chemProgressText"),
    chemProgressBar: document.getElementById("chemProgressBar"),
    phyProgressText: document.getElementById("phyProgressText"),
    phyProgressBar: document.getElementById("phyProgressBar"),
    historyRangeRow: document.getElementById("historyRangeRow"),
    historySearchInput: document.getElementById("historySearchInput"),
    historyTimeline: document.getElementById("historyTimeline"),
    historyEmpty: document.getElementById("historyEmpty"),

    backupModal: document.getElementById("backupModal"),
    backupModalTitle: document.getElementById("backupModalTitle"),
    closeBackupModalBtn: document.getElementById("closeBackupModalBtn"),
    modalExportView: document.getElementById("modalExportView"),
    modalImportView: document.getElementById("modalImportView"),
    modalShareFileBtn: document.getElementById("modalShareFileBtn"),
    modalCopyJsonBtn: document.getElementById("modalCopyJsonBtn"),
    exportJsonPreview: document.getElementById("exportJsonPreview"),
    modalPickFileBtn: document.getElementById("modalPickFileBtn"),
    importJsonTextarea: document.getElementById("importJsonTextarea"),
    modalRestoreTextBtn: document.getElementById("modalRestoreTextBtn"),

    toast: document.getElementById("toast")
  };

  /* ------------------------------------------------------------------------
     Toast & Theme
     ------------------------------------------------------------------------ */
  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  function applyTheme(t) {
    const theme = t === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", theme);
    els.themeIcon.textContent = theme === "dark" ? "☀" : "☾";
    localStorage.setItem(THEME_KEY, theme);
  }

  /* ------------------------------------------------------------------------
     Data Operations (Automatic 1:4:7 on Target Creation!)
     ------------------------------------------------------------------------ */
  function getHourGoal(dateStr) {
    const g = state.hourGoals[dateStr];
    const actual = Number(state.studyHours[dateStr] || 0);
    if (g && typeof g === "object") {
      return { target: Number(g.target || 0), achieved: Boolean(g.achieved), actual };
    }
    return { target: actual > 0 ? actual : 0, achieved: actual > 0, actual };
  }

  function setTargetHoursForDate(dateStr, hrs) {
    const prev = state.hourGoals[dateStr] || { target: 0, achieved: false };
    const actual = Number(state.studyHours[dateStr] || 0);
    state.hourGoals[dateStr] = { target: hrs, achieved: prev.achieved && actual >= hrs };
    saveState();
  }

  function setActualHoursForDate(dateStr, actualHrs) {
    const goal = getHourGoal(dateStr);
    if (actualHrs <= 0) {
      delete state.studyHours[dateStr];
      if (state.hourGoals[dateStr]) state.hourGoals[dateStr].achieved = false;
    } else {
      const rounded = Math.round(actualHrs * 10) / 10;
      state.studyHours[dateStr] = rounded;
      const targetHrs = goal.target > 0 ? goal.target : rounded;
      state.hourGoals[dateStr] = { target: targetHrs, achieved: rounded >= targetHrs };
    }
    saveState();
  }

  function toggleTargetHoursAchieved(dateStr, isAchieved) {
    const goal = getHourGoal(dateStr);
    const targetHrs = goal.target > 0 ? goal.target : 9;
    state.hourGoals[dateStr] = { target: targetHrs, achieved: isAchieved };
    if (isAchieved) {
      if (Number(state.studyHours[dateStr] || 0) < targetHrs) state.studyHours[dateStr] = targetHrs;
    } else if (Number(state.studyHours[dateStr] || 0) === targetHrs) {
      delete state.studyHours[dateStr];
    }
    saveState();
  }

  /**
   * Adding a target on `dateStr` treats `dateStr` as Day 1 and immediately
   * schedules 4th Day Revision (dateStr + 3d) and 7th Day Revision (dateStr + 6d).
   */
  function addTarget(dateStr, text, subject, chapterId) {
    if (!state.dailyTargets[dateStr]) state.dailyTargets[dateStr] = [];
    if (chapterId && state.dailyTargets[dateStr].some((t) => t.chapterId === chapterId)) {
      return false;
    }
    const day4 = addDays(dateStr, 3);
    const day7 = addDays(dateStr, 6);
    state.dailyTargets[dateStr].push({
      id: "t_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      text: text.trim(),
      subject: subject || "other",
      chapterId: chapterId || null,
      done: false,
      day4Due: day4,
      day4Done: false,
      day4DoneDate: null,
      day7Due: day7,
      day7Done: false,
      day7DoneDate: null
    });
    saveState();
    showToast(`Added! Revisions auto-set for ${formatReadableDate(day4)} (4th) & ${formatReadableDate(day7)} (7th).`);
    return true;
  }

  function removeChapterFromPlan(dateStr, chapterId) {
    const list = state.dailyTargets[dateStr] || [];
    state.dailyTargets[dateStr] = list.filter((t) => t.chapterId !== chapterId);
    if (state.dailyTargets[dateStr].length === 0) delete state.dailyTargets[dateStr];
    saveState();
  }

  function toggleTargetDone(dateStr, targetId) {
    const list = state.dailyTargets[dateStr] || [];
    const item = list.find((t) => t.id === targetId);
    if (!item) return;
    item.done = !item.done;

    // Keep syllabus completion % in sync when a syllabus chapter target is ticked done
    if (item.chapterId) {
      if (item.done) {
        state.chapters[item.chapterId] = {
          studiedDate: dateStr,
          day4Due: item.day4Due || addDays(dateStr, 3),
          day4Done: Boolean(item.day4Done),
          day4DoneDate: item.day4DoneDate || null,
          day7Due: item.day7Due || addDays(dateStr, 6),
          day7Done: Boolean(item.day7Done),
          day7DoneDate: item.day7DoneDate || null
        };
      } else if (
        state.chapters[item.chapterId] &&
        state.chapters[item.chapterId].studiedDate === dateStr
      ) {
        delete state.chapters[item.chapterId];
      }
    }
    saveState();
  }

  function deleteTarget(dateStr, targetId) {
    const list = state.dailyTargets[dateStr] || [];
    state.dailyTargets[dateStr] = list.filter((t) => t.id !== targetId);
    if (state.dailyTargets[dateStr].length === 0) delete state.dailyTargets[dateStr];
    saveState();
  }

  /**
   * Collects ALL 4th-day (+3d) and 7th-day (+6d) revisions from:
   * 1. Every planned target in `state.dailyTargets` (works immediately when target is set!)
   * 2. Any legacy chapter entries in `state.chapters` not already covered by `dailyTargets`.
   */
  function getAllRevisions() {
    const entries = [];
    const coveredChapterDates = new Set();

    // 1. All targets from dailyTargets (Day 1 = target's planned date)
    Object.entries(state.dailyTargets).forEach(([dateStr, list]) => {
      if (!Array.isArray(list)) return;
      list.forEach((t) => {
        if (t.chapterId) coveredChapterDates.add(`${t.chapterId}@${dateStr}`);
        const d4 = t.day4Due || addDays(dateStr, 3);
        const d7 = t.day7Due || addDays(dateStr, 6);

        entries.push({
          source: "target",
          sourceDate: dateStr,
          targetId: t.id,
          chapterId: t.chapterId || null,
          title: t.text,
          subject: t.subject || "other",
          stage: 4,
          tag: "4th Day",
          studiedDate: dateStr,
          dueDate: d4,
          done: Boolean(t.day4Done),
          doneDate: t.day4DoneDate || null
        });

        entries.push({
          source: "target",
          sourceDate: dateStr,
          targetId: t.id,
          chapterId: t.chapterId || null,
          title: t.text,
          subject: t.subject || "other",
          stage: 7,
          tag: "7th Day",
          studiedDate: dateStr,
          dueDate: d7,
          done: Boolean(t.day7Done),
          doneDate: t.day7DoneDate || null
        });
      });
    });

    // 2. Legacy state.chapters fallback (for older JSON backups)
    Object.entries(state.chapters).forEach(([chapterId, rec]) => {
      const ch = CHAPTER_MAP.get(chapterId);
      if (!ch || !rec || !rec.studiedDate) return;
      if (coveredChapterDates.has(`${chapterId}@${rec.studiedDate}`)) return;

      entries.push({
        source: "chapter",
        chapterId,
        title: ch.title,
        subject: ch.bucketKey,
        stage: 4,
        tag: "4th Day",
        studiedDate: rec.studiedDate,
        dueDate: rec.day4Due || addDays(rec.studiedDate, 3),
        done: Boolean(rec.day4Done),
        doneDate: rec.day4DoneDate || null
      });

      entries.push({
        source: "chapter",
        chapterId,
        title: ch.title,
        subject: ch.bucketKey,
        stage: 7,
        tag: "7th Day",
        studiedDate: rec.studiedDate,
        dueDate: rec.day7Due || addDays(rec.studiedDate, 6),
        done: Boolean(rec.day7Done),
        doneDate: rec.day7DoneDate || null
      });
    });

    return entries;
  }

  function toggleRevisionDone(entry, completedDateStr) {
    const doneDt = completedDateStr || getTodayStr();
    if (entry.source === "target") {
      const list = state.dailyTargets[entry.sourceDate] || [];
      const t = list.find((item) => item.id === entry.targetId);
      if (!t) return;
      if (entry.stage === 4) {
        t.day4Done = !t.day4Done;
        t.day4DoneDate = t.day4Done ? doneDt : null;
      } else {
        t.day7Done = !t.day7Done;
        t.day7DoneDate = t.day7Done ? doneDt : null;
      }
      // Sync chapter record if present
      if (t.chapterId && state.chapters[t.chapterId]) {
        state.chapters[t.chapterId].day4Done = t.day4Done;
        state.chapters[t.chapterId].day4DoneDate = t.day4DoneDate;
        state.chapters[t.chapterId].day7Done = t.day7Done;
        state.chapters[t.chapterId].day7DoneDate = t.day7DoneDate;
      }
    } else if (entry.source === "chapter") {
      const rec = state.chapters[entry.chapterId];
      if (!rec) return;
      if (entry.stage === 4) {
        rec.day4Done = !rec.day4Done;
        rec.day4DoneDate = rec.day4Done ? doneDt : null;
      } else {
        rec.day7Done = !rec.day7Done;
        rec.day7DoneDate = rec.day7Done ? doneDt : null;
      }
    }
    saveState();
  }

  function calculateStreak() {
    const today = getTodayStr();
    let cursor = Number(state.studyHours[today] || 0) >= 9 ? today : addDays(today, -1);
    let streak = 0;
    while (Number(state.studyHours[cursor] || 0) >= 9) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function getHoursTier(hrs) {
    if (!hrs || hrs <= 0) return "none";
    if (hrs >= 12) return "high";
    if (hrs >= 9) return "mid";
    return "low";
  }

  function subjectPillHtml(subj) {
    const key = (subj || "other").toLowerCase();
    const labelMap = {
      botany: "Botany",
      zoology: "Zoology",
      biology: "Biology",
      chemistry: "Chemistry",
      physics: "Physics",
      other: "Other",
      general: "Other"
    };
    const label = labelMap[key] || "Other";
    const cls = key === "general" ? "other" : key;
    return `<span class="pill pill-${cls}">${label}</span>`;
  }

  /* ------------------------------------------------------------------------
     1. HOME RENDERER
     ------------------------------------------------------------------------ */
  function renderHome() {
    const today = getTodayStr();
    const rel = getRelativeDateTag(homeDate);
    const goal = getHourGoal(homeDate);
    const tasks = state.dailyTargets[homeDate] || [];

    els.homeDatePicker.value = homeDate;
    els.homeTodayBtn.classList.toggle("active", homeDate === today);
    els.homeDateHeading.textContent = `${rel} · ${formatReadableDate(homeDate, true)}`;
    els.homeTargetsTitle.textContent = homeDate === today ? "Today's Targets" : `${rel}'s Targets`;
    els.homeRevTitle.textContent = homeDate === today ? "Today's Revisions" : `${rel}'s Revisions`;

    // Decided & Actual Hours card at top of Home
    els.homeDecidedHours.textContent =
      goal.target > 0 ? (goal.target === 13 ? "12h+" : `${goal.target}h`) : "Not set";
    els.homeActualInput.value = goal.actual > 0 ? String(goal.actual) : "";
    els.homeHoursCheckbox.checked = goal.achieved;
    els.homeHoursTickRow.classList.toggle("achieved", goal.achieved);
    els.homeHoursTickLabel.textContent =
      goal.target > 0
        ? goal.achieved
          ? `✓ Completed ${goal.actual}h / ${goal.target === 13 ? "12h+" : goal.target + "h"} target`
          : `Mark ${goal.target === 13 ? "12h+" : goal.target + "h"} target as completed`
        : "Mark study hours completed (defaults to 9h)";

    // Left Panel: Targets for homeDate
    const doneTasks = tasks.filter((t) => t.done).length;
    els.homeTargetCounter.textContent = `${doneTasks} / ${tasks.length}`;
    els.homeTargetList.innerHTML = "";
    els.homeTargetEmpty.hidden = tasks.length > 0;

    tasks.forEach((item) => {
      const li = document.createElement("li");
      li.className = "check-row" + (item.done ? " done" : "");

      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "yt-checkbox";
      chk.checked = Boolean(item.done);
      chk.addEventListener("change", () => {
        toggleTargetDone(homeDate, item.id);
        renderAll();
      });

      const content = document.createElement("div");
      content.className = "check-content";
      content.innerHTML = `
        <div class="check-title">${escapeHtml(item.text)}</div>
        <div class="check-meta">${subjectPillHtml(item.subject)}</div>
      `;

      li.addEventListener("click", (e) => {
        if (e.target !== chk) chk.click();
      });

      li.appendChild(chk);
      li.appendChild(content);
      els.homeTargetList.appendChild(li);
    });

    // Right Panel: Revisions for homeDate (+ Overdue if viewing Today)
    const allRev = getAllRevisions();
    const overdue =
      homeDate === today
        ? allRev
            .filter((r) => r.dueDate < today && !r.done)
            .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        : [];
    const dueOnDate = allRev
      .filter((r) => r.dueDate === homeDate)
      .sort((a, b) => Number(a.done) - Number(b.done) || a.stage - b.stage);

    const pendingCount = overdue.length + dueOnDate.filter((r) => !r.done).length;
    els.homeRevCounter.textContent = pendingCount === 0 ? "All done ✓" : `${pendingCount} due`;

    els.overdueList.innerHTML = "";
    if (overdue.length > 0) {
      els.overdueWrap.hidden = false;
      overdue.forEach((r) => els.overdueList.appendChild(createRevRow(r, true)));
    } else {
      els.overdueWrap.hidden = true;
    }

    els.dueTodayList.innerHTML = "";
    dueOnDate.forEach((r) => els.dueTodayList.appendChild(createRevRow(r, false)));
    els.dueTodayEmpty.hidden = overdue.length > 0 || dueOnDate.length > 0;
  }

  function createRevRow(entry, isOverdue) {
    const today = getTodayStr();
    const li = document.createElement("li");
    li.className = "check-row" + (entry.done ? " done" : "");

    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.className = "yt-checkbox";
    chk.checked = entry.done;
    chk.addEventListener("change", () => {
      toggleRevisionDone(entry, homeDate);
      renderAll();
    });

    const stageClass = entry.stage === 4 ? "pill-day4" : "pill-day7";
    const overdueTag = isOverdue
      ? `<span class="pill pill-overdue">${diffDays(entry.dueDate, today)}d overdue</span>`
      : "";

    const content = document.createElement("div");
    content.className = "check-content";
    content.innerHTML = `
      <div class="check-title">${escapeHtml(entry.title)}</div>
      <div class="check-meta">
        <span class="pill ${stageClass}">${entry.tag} Revision</span>
        ${subjectPillHtml(entry.subject)}
        <span>Day 1: ${formatReadableDate(entry.studiedDate)}</span>
        ${overdueTag}
      </div>
    `;

    li.addEventListener("click", (e) => {
      if (e.target !== chk) chk.click();
    });

    li.appendChild(chk);
    li.appendChild(content);
    return li;
  }

  /* ------------------------------------------------------------------------
     2. PLAN RENDERER
     ------------------------------------------------------------------------ */
  function renderPlan() {
    const today = getTodayStr();
    const tomorrow = addDays(today, 1);
    const rel = getRelativeDateTag(planDate);
    const goal = getHourGoal(planDate);

    els.btnDateToday.classList.toggle("active", planDate === today);
    els.btnDateTomorrow.classList.toggle("active", planDate === tomorrow);
    els.targetDatePicker.value = planDate;
    els.activeTargetDateLabel.textContent = `${rel} · ${formatReadableDate(planDate, true)}`;
    els.plannerTargetDateHeading.textContent = rel;

    els.plannerHoursSummary.textContent =
      goal.target > 0 ? (goal.target === 13 ? "12h+" : `${goal.target}h`) : "Not set";
    els.customTargetHoursInput.value = goal.target > 0 ? String(goal.target) : "";

    els.hoursQuickGrid.querySelectorAll(".hour-chip").forEach((chip) => {
      const val = Number(chip.dataset.hours);
      const sel =
        goal.target > 0 && ((val === 13 && goal.target > 12) || (val !== 13 && goal.target === val));
      chip.classList.toggle("selected", sel);
    });

    const totalChapters = CHAPTER_MAP.size;
    const studiedCount = Object.keys(state.chapters).filter((id) => CHAPTER_MAP.has(id)).length;
    els.overallProgressText.textContent = `${studiedCount} / ${totalChapters} studied`;

    els.subjectPickerRow.querySelectorAll(".subj-pick-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.subj === activePlanSubject);
    });

    if (!activePlanSubject) {
      els.subjectPromptMsg.hidden = false;
      els.subjectChaptersPanel.hidden = true;
      els.otherTargetPanel.hidden = true;
    } else if (activePlanSubject === "other") {
      els.subjectPromptMsg.hidden = true;
      els.subjectChaptersPanel.hidden = true;
      els.otherTargetPanel.hidden = false;
    } else {
      els.subjectPromptMsg.hidden = true;
      els.subjectChaptersPanel.hidden = false;
      els.otherTargetPanel.hidden = true;
      renderSelectedSubjectChapters();
    }

    // Right Column: Planned items for planDate (shows auto-scheduled 4th & 7th day dates!)
    const list = state.dailyTargets[planDate] || [];
    els.customTargetsCount.textContent = `${list.length} ${list.length === 1 ? "item" : "items"}`;
    els.plannedTargetList.innerHTML = "";
    els.plannedTargetsEmpty.hidden = list.length > 0;

    list.forEach((item) => {
      const li = document.createElement("li");
      li.className = "check-row" + (item.done ? " done" : "");

      const d4 = item.day4Due || addDays(planDate, 3);
      const d7 = item.day7Due || addDays(planDate, 6);

      const content = document.createElement("div");
      content.className = "check-content";
      content.innerHTML = `
        <div class="check-title">${item.done ? "✓ " : ""}${escapeHtml(item.text)}</div>
        <div class="check-meta">
          ${subjectPillHtml(item.subject)}
          <span>4th: ${formatReadableDate(d4)} · 7th: ${formatReadableDate(d7)}</span>
        </div>
      `;

      const del = document.createElement("button");
      del.type = "button";
      del.className = "del-x";
      del.textContent = "×";
      del.title = "Remove from plan";
      del.addEventListener("click", () => {
        deleteTarget(planDate, item.id);
        renderPlan();
      });

      li.appendChild(content);
      li.appendChild(del);
      els.plannedTargetList.appendChild(li);
    });
  }

  function renderSelectedSubjectChapters() {
    const groups = SUBJECT_GROUPS[activePlanSubject] || [];
    const q = subjectSearch.trim().toLowerCase();
    const plannedSet = new Set(
      (state.dailyTargets[planDate] || []).map((t) => t.chapterId).filter(Boolean)
    );

    const frag = document.createDocumentFragment();
    let count = 0;

    groups.forEach((grp) => {
      const matched = grp.chapters.filter((ch) => {
        if (!q) return true;
        return `${ch.title} ${ch.topics} class ${ch.classLevel} ${grp.sectionName}`
          .toLowerCase()
          .includes(q);
      });
      if (matched.length === 0) return;

      if (groups.length > 1) {
        const h = document.createElement("div");
        h.className = "sub-group-title";
        h.textContent = grp.sectionName;
        frag.appendChild(h);
      }

      matched.forEach((ch) => {
        count += 1;
        const isSelected = plannedSet.has(ch.id);
        const rec = state.chapters[ch.id];

        const row = document.createElement("label");
        row.className = "chap-pick-row" + (isSelected ? " selected" : "");

        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.className = "yt-checkbox";
        chk.checked = isSelected;
        chk.addEventListener("change", () => {
          if (chk.checked) {
            addTarget(planDate, ch.title, activePlanSubject, ch.id);
          } else {
            removeChapterFromPlan(planDate, ch.id);
          }
          renderPlan();
        });

        const left = document.createElement("div");
        left.className = "chap-pick-left";
        left.appendChild(chk);

        const textDiv = document.createElement("div");
        textDiv.innerHTML = `
          <div class="chap-pick-name">${escapeHtml(ch.title)}</div>
          <div class="chap-pick-meta">Class ${escapeHtml(ch.classLevel)} · ${escapeHtml(ch.unit)}${rec ? ` · Studied ${formatReadableDate(rec.studiedDate)}` : ""}</div>
        `;
        left.appendChild(textDiv);
        row.appendChild(left);
        frag.appendChild(row);
      });
    });

    els.subjectChaptersList.innerHTML = "";
    if (count === 0) {
      els.subjectChaptersList.innerHTML = `<p class="empty-msg">No matching chapters.</p>`;
    } else {
      els.subjectChaptersList.appendChild(frag);
    }
  }

  /* ------------------------------------------------------------------------
     3. CALENDAR RENDERER
     ------------------------------------------------------------------------ */
  function renderCalendar() {
    const today = getTodayStr();
    const first = new Date(calYear, calMonth, 1);
    const startW = first.getDay();
    const days = new Date(calYear, calMonth + 1, 0).getDate();

    els.streakCount.textContent = String(calculateStreak());
    els.calMonthLabel.textContent = first.toLocaleDateString(undefined, {
      month: "long",
      year: "numeric"
    });

    const revByDate = new Map();
    getAllRevisions().forEach((r) => {
      if (!revByDate.has(r.dueDate)) revByDate.set(r.dueDate, []);
      revByDate.get(r.dueDate).push(r);
    });

    const frag = document.createDocumentFragment();
    for (let i = 0; i < startW; i += 1) {
      const e = document.createElement("div");
      e.className = "cal-cell empty";
      frag.appendChild(e);
    }

    for (let d = 1; d <= days; d += 1) {
      const ds = `${calYear}-${pad2(calMonth + 1)}-${pad2(d)}`;
      const hrs = Number(state.studyHours[ds] || 0);
      const tier = getHoursTier(hrs);
      const revs = revByDate.get(ds) || [];

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-cell";
      if (tier !== "none") btn.classList.add("tier-" + tier);
      if (ds === today) btn.classList.add("today");
      if (ds === selectedCalDate) btn.classList.add("selected");

      btn.innerHTML = `
        <span class="cal-num">${d}</span>
        <div class="cal-foot">
          <span>${hrs > 0 ? hrs + "h" : ""}</span>
          <span class="cal-rev">${revs.length > 0 ? revs.length + "R" : ""}</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        selectedCalDate = ds;
        renderCalendar();
      });
      frag.appendChild(btn);
    }

    els.calGrid.innerHTML = "";
    els.calGrid.appendChild(frag);

    const goal = getHourGoal(selectedCalDate);
    els.selectedDayTitle.textContent = formatReadableDate(selectedCalDate, true);
    els.selectedDayHours.textContent =
      goal.actual > 0 && goal.target > 0
        ? `${goal.actual}h / ${goal.target}h`
        : goal.actual > 0
        ? `${goal.actual}h`
        : goal.target > 0
        ? `Target ${goal.target}h`
        : "0h";

    const tasks = state.dailyTargets[selectedCalDate] || [];
    const revs = revByDate.get(selectedCalDate) || [];

    let html = `<div><h4 class="detail-h">Targets (${tasks.filter((t) => t.done).length}/${tasks.length})</h4>`;
    html += tasks.length
      ? `<ul class="detail-ul">` + tasks.map((t) => `<li><span>${t.done ? "✓ " : "○ "}${escapeHtml(t.text)}</span>${subjectPillHtml(t.subject)}</li>`).join("") + `</ul>`
      : `<p class="empty-msg" style="padding:6px 0;text-align:left">No targets planned.</p>`;
    html += `</div>`;

    html += `<div><h4 class="detail-h">Revisions (${revs.length})</h4>`;
    html += revs.length
      ? `<ul class="detail-ul">` + revs.map((r) => `<li><span>${r.done ? "✓ " : ""}${escapeHtml(r.title)}</span><span class="pill ${r.stage === 4 ? "pill-day4" : "pill-day7"}">${r.tag}</span></li>`).join("") + `</ul>`
      : `<p class="empty-msg" style="padding:6px 0;text-align:left">No revisions due.</p>`;
    html += `</div>`;

    html += `
      <div class="cal-action-row">
        <button type="button" class="yt-btn primary" id="openOnHomeBtn">View on Home</button>
        <button type="button" class="yt-btn" id="jumpPlanDateBtn">Edit Plan</button>
      </div>
    `;
    els.selectedDayBody.innerHTML = html;

    document.getElementById("openOnHomeBtn").addEventListener("click", () => {
      homeDate = selectedCalDate;
      switchSection("home");
    });
    document.getElementById("jumpPlanDateBtn").addEventListener("click", () => {
      planDate = selectedCalDate;
      switchSection("plan");
    });
  }

  /* ------------------------------------------------------------------------
     4. HISTORY RENDERER
     ------------------------------------------------------------------------ */
  function renderHistory() {
    const today = getTodayStr();

    const counts = {
      biology: { total: 0, studied: 0 },
      chemistry: { total: 0, studied: 0 },
      physics: { total: 0, studied: 0 }
    };
    CHAPTER_MAP.forEach((ch, id) => {
      counts[ch.subjectId].total += 1;
      if (state.chapters[id]) counts[ch.subjectId].studied += 1;
    });
    const totalAll = counts.biology.total + counts.chemistry.total + counts.physics.total;
    const studiedAll = counts.biology.studied + counts.chemistry.studied + counts.physics.studied;
    const pct = (s, t) => (t ? Math.round((s / t) * 100) : 0);

    els.bioProgressText.textContent = `${counts.biology.studied}/${counts.biology.total} (${pct(counts.biology.studied, counts.biology.total)}%)`;
    els.bioProgressBar.style.width = `${pct(counts.biology.studied, counts.biology.total)}%`;
    els.chemProgressText.textContent = `${counts.chemistry.studied}/${counts.chemistry.total} (${pct(counts.chemistry.studied, counts.chemistry.total)}%)`;
    els.chemProgressBar.style.width = `${pct(counts.chemistry.studied, counts.chemistry.total)}%`;
    els.phyProgressText.textContent = `${counts.physics.studied}/${counts.physics.total} (${pct(counts.physics.studied, counts.physics.total)}%)`;
    els.phyProgressBar.style.width = `${pct(counts.physics.studied, counts.physics.total)}%`;

    const dayMap = new Map();
    function ensureDay(d) {
      if (!dayMap.has(d)) {
        dayMap.set(d, { date: d, hours: 0, targetHrs: 0, completedTargets: [], doneRevs: [] });
      }
      return dayMap.get(d);
    }

    Object.entries(state.studyHours).forEach(([d, h]) => {
      const val = Number(h || 0);
      if (val > 0) ensureDay(d).hours = val;
    });
    Object.entries(state.hourGoals).forEach(([d, g]) => {
      if (g && Number(g.target) > 0 && dayMap.has(d)) {
        dayMap.get(d).targetHrs = Number(g.target);
      }
    });
    Object.entries(state.dailyTargets).forEach(([d, list]) => {
      (list || []).forEach((t) => {
        if (t.done) ensureDay(d).completedTargets.push(t);
        if (t.day4Done && t.day4DoneDate) {
          ensureDay(t.day4DoneDate).doneRevs.push({ title: t.text, tag: "4th Day Rev ✓" });
        }
        if (t.day7Done && t.day7DoneDate) {
          ensureDay(t.day7DoneDate).doneRevs.push({ title: t.text, tag: "7th Day Rev ✓" });
        }
      });
    });

    const allDays = Array.from(dayMap.values());
    const totalHours = allDays.reduce((sum, x) => sum + x.hours, 0);
    els.histTotalDays.textContent = String(allDays.length);
    els.histTotalHours.textContent = `${Math.round(totalHours * 10) / 10}h`;
    els.histSyllabusPct.textContent = `${pct(studiedAll, totalAll)}%`;
    els.histStreak.textContent = `${calculateStreak()}d`;

    const q = historySearch.trim().toLowerCase();
    const minDate =
      historyRange === "7"
        ? addDays(today, -6)
        : historyRange === "30"
        ? addDays(today, -29)
        : null;

    const filteredDays = allDays
      .filter((day) => {
        if (minDate && day.date < minDate) return false;
        if (!q) return true;
        const hay = [
          formatReadableDate(day.date, true),
          ...day.completedTargets.map((t) => `${t.text} ${t.subject}`),
          ...day.doneRevs.map((r) => `${r.title} ${r.tag}`)
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    els.historyTimeline.innerHTML = "";
    if (filteredDays.length === 0) {
      els.historyEmpty.hidden = false;
      return;
    }
    els.historyEmpty.hidden = true;

    const frag = document.createDocumentFragment();
    filteredDays.forEach((day) => {
      const card = document.createElement("div");
      card.className = "hist-day-card";

      const tier = getHoursTier(day.hours);
      const hrsText =
        day.hours > 0
          ? day.targetHrs > 0
            ? `${day.hours}h / ${day.targetHrs}h`
            : `${day.hours}h studied`
          : "No hours logged";

      const chips = [];
      day.completedTargets.forEach((t) => {
        chips.push(`<span class="hist-chip">✓ ${escapeHtml(t.text)} ${subjectPillHtml(t.subject)}</span>`);
      });
      day.doneRevs.forEach((r) => {
        chips.push(`<span class="hist-chip">${escapeHtml(r.title)} <span class="pill pill-day4">${r.tag}</span></span>`);
      });

      card.innerHTML = `
        <div class="hist-day-head">
          <span class="hist-day-date">${formatReadableDate(day.date, true)}</span>
          <span class="hist-hrs-badge tier-${tier}">${hrsText}</span>
        </div>
        <div class="hist-items">
          ${chips.length > 0 ? chips.join("") : `<span style="font-size:0.82rem;color:var(--text-faint)">Hours logged only</span>`}
        </div>
      `;
      frag.appendChild(card);
    });

    els.historyTimeline.appendChild(frag);
  }

  /* ------------------------------------------------------------------------
     Navigation, Backup & Helpers
     ------------------------------------------------------------------------ */
  function switchSection(name) {
    if (!els.sections[name]) return;
    currentSection = name;
    els.navButtons.forEach((btn) => {
      const active = btn.dataset.section === name;
      btn.classList.toggle("active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    Object.entries(els.sections).forEach(([k, el]) => {
      el.hidden = k !== name;
    });
    renderAll();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function getBackupJsonString() {
    return JSON.stringify(
      { app: "NEET 1-4-7 Tracker", exportedAt: new Date().toISOString(), data: state },
      null,
      2
    );
  }

  function openBackupModal(mode) {
    const isExport = mode === "export";
    els.backupModalTitle.textContent = isExport ? "Export Backup" : "Import Backup";
    els.modalExportView.hidden = !isExport;
    els.modalImportView.hidden = isExport;
    if (isExport) {
      els.exportJsonPreview.value = getBackupJsonString();
    } else {
      els.importJsonTextarea.value = "";
    }
    els.backupModal.hidden = false;
  }

  function closeBackupModal() {
    els.backupModal.hidden = true;
  }

  async function shareOrDownloadBackupFile() {
    const jsonStr = getBackupJsonString();
    const filename = `neet-147-backup-${getTodayStr()}.json`;

    // 1. Native Capacitor Android Filesystem + Share
    const Cap = window.Capacitor;
    const Plugins = Cap && Cap.Plugins ? Cap.Plugins : null;
    if (Plugins && Plugins.Filesystem && Plugins.Share) {
      try {
        const writeRes = await Plugins.Filesystem.writeFile({
          path: filename,
          data: jsonStr,
          directory: "CACHE",
          encoding: "utf8"
        });
        await Plugins.Share.share({
          title: "NEET 1-4-7 Tracker Backup",
          text: "NEET Study & 1-4-7 Revision Tracker JSON Backup",
          url: writeRes.uri,
          dialogTitle: "Save or Share Backup (.json)"
        });
        showToast("Backup ready to save/share!");
        return;
      } catch (err) {
        if (err && String(err).toLowerCase().includes("cancel")) return;
      }
    }

    // 2. Web Share API with File (modern mobile browsers)
    try {
      const file = new File([jsonStr], filename, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: filename, files: [file] });
        showToast("Backup shared!");
        return;
      }
    } catch {}

    // 3. Standard browser download fallback
    try {
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Backup downloaded!");
    } catch {
      showToast("Tap 'Copy Backup Code' to save your backup.");
    }
  }

  async function copyBackupJson() {
    const jsonStr = getBackupJsonString();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(jsonStr);
      } else {
        els.exportJsonPreview.focus();
        els.exportJsonPreview.select();
        document.execCommand("copy");
      }
      showToast("Backup code copied! Paste in Notes or WhatsApp.");
    } catch {
      els.exportJsonPreview.focus();
      els.exportJsonPreview.select();
      showToast("Select and copy the code from the box.");
    }
  }

  function restoreFromJsonString(rawText) {
    try {
      const trimmed = String(rawText || "").trim();
      if (!trimmed) {
        showToast("Please choose a file or paste backup code first.");
        return;
      }
      const parsed = JSON.parse(trimmed);
      const incoming = parsed && parsed.data ? parsed.data : parsed;
      if (!incoming || typeof incoming !== "object") throw new Error("Invalid");
      state = normalizeState(incoming);
      saveState();
      renderAll();
      closeBackupModal();
      showToast("Backup restored successfully!");
    } catch {
      showToast("Invalid JSON backup — please check the file or code.");
    }
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => restoreFromJsonString(reader.result);
    reader.onerror = () => showToast("Could not read file. Try pasting the backup code.");
    reader.readAsText(file);
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderAll() {
    if (currentSection === "home") renderHome();
    if (currentSection === "plan") renderPlan();
    if (currentSection === "calendar") renderCalendar();
    if (currentSection === "history") renderHistory();
  }

  /* ------------------------------------------------------------------------
     Event Wiring
     ------------------------------------------------------------------------ */
  function bindEvents() {
    els.sidebarToggleBtn.addEventListener("click", () => {
      els.appLayout.classList.toggle("collapsed");
    });

    els.navButtons.forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.section));
    });

    els.themeToggleBtn.addEventListener("click", () => {
      applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
    });

    els.exportBtn.addEventListener("click", () => openBackupModal("export"));
    els.importBtn.addEventListener("click", () => openBackupModal("import"));
    els.closeBackupModalBtn.addEventListener("click", closeBackupModal);
    els.backupModal.addEventListener("click", (e) => {
      if (e.target === els.backupModal) closeBackupModal();
    });
    els.modalShareFileBtn.addEventListener("click", shareOrDownloadBackupFile);
    els.modalCopyJsonBtn.addEventListener("click", copyBackupJson);
    els.modalPickFileBtn.addEventListener("click", () => els.importFileInput.click());
    els.modalRestoreTextBtn.addEventListener("click", () => {
      restoreFromJsonString(els.importJsonTextarea.value);
    });
    els.importFileInput.addEventListener("change", (e) => {
      importBackup(e.target.files[0]);
      e.target.value = "";
    });

    // Home: Date switcher
    els.homePrevDayBtn.addEventListener("click", () => {
      homeDate = addDays(homeDate, -1);
      renderHome();
    });
    els.homeNextDayBtn.addEventListener("click", () => {
      homeDate = addDays(homeDate, 1);
      renderHome();
    });
    els.homeTodayBtn.addEventListener("click", () => {
      homeDate = getTodayStr();
      renderHome();
    });
    els.homeDatePicker.addEventListener("change", (e) => {
      if (!e.target.value) return;
      homeDate = e.target.value;
      renderHome();
    });

    // Home: Decided & Actual hours
    els.homeSaveActualBtn.addEventListener("click", () => {
      const val = parseFloat(els.homeActualInput.value);
      if (Number.isNaN(val) || val < 0 || val > 24) {
        showToast("Enter hours between 0 and 24.");
        return;
      }
      setActualHoursForDate(homeDate, val);
      renderHome();
      showToast(val > 0 ? `Saved ${state.studyHours[homeDate]}h actual study.` : "Cleared actual hours.");
    });
    els.homeActualInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") els.homeSaveActualBtn.click();
    });
    els.homeHoursCheckbox.addEventListener("change", (e) => {
      toggleTargetHoursAchieved(homeDate, e.target.checked);
      renderHome();
    });

    // Plan: Date
    els.btnDateToday.addEventListener("click", () => {
      planDate = getTodayStr();
      renderPlan();
    });
    els.btnDateTomorrow.addEventListener("click", () => {
      planDate = addDays(getTodayStr(), 1);
      renderPlan();
    });
    els.targetDatePicker.addEventListener("change", (e) => {
      if (!e.target.value) return;
      planDate = e.target.value;
      renderPlan();
    });

    // Plan: Hours
    els.hoursQuickGrid.addEventListener("click", (e) => {
      const btn = e.target.closest(".hour-chip");
      if (!btn) return;
      const h = Number(btn.dataset.hours);
      setTargetHoursForDate(planDate, h);
      renderPlan();
      showToast(`Target set: ${h === 13 ? "12h+" : h + "h"}`);
    });
    els.saveTargetHoursBtn.addEventListener("click", () => {
      const val = parseFloat(els.customTargetHoursInput.value);
      if (Number.isNaN(val) || val <= 0 || val > 24) {
        showToast("Enter target hours between 0.5 and 24.");
        return;
      }
      const rounded = Math.round(val * 10) / 10;
      setTargetHoursForDate(planDate, rounded);
      renderPlan();
      showToast(`Target set: ${rounded}h`);
    });
    els.clearHoursBtn.addEventListener("click", () => {
      delete state.studyHours[planDate];
      delete state.hourGoals[planDate];
      saveState();
      renderPlan();
      showToast("Cleared hours.");
    });

    // Plan: Subject Picker
    els.subjectPickerRow.addEventListener("click", (e) => {
      const btn = e.target.closest(".subj-pick-btn");
      if (!btn) return;
      const picked = btn.dataset.subj;
      activePlanSubject = activePlanSubject === picked ? null : picked;
      subjectSearch = "";
      els.subjectSearchInput.value = "";
      renderPlan();
    });

    els.subjectSearchInput.addEventListener("input", (e) => {
      subjectSearch = e.target.value;
      renderSelectedSubjectChapters();
    });

    els.addOtherTargetForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const txt = els.newOtherTargetInput.value.trim();
      if (!txt) return;
      addTarget(planDate, txt, "other", null);
      els.newOtherTargetInput.value = "";
      renderPlan();
    });

    // Calendar
    els.prevMonthBtn.addEventListener("click", () => {
      calMonth -= 1;
      if (calMonth < 0) {
        calMonth = 11;
        calYear -= 1;
      }
      renderCalendar();
    });
    els.nextMonthBtn.addEventListener("click", () => {
      calMonth += 1;
      if (calMonth > 11) {
        calMonth = 0;
        calYear -= 1;
      }
      renderCalendar();
    });
    els.calTodayBtn.addEventListener("click", () => {
      const t = new Date();
      calYear = t.getFullYear();
      calMonth = t.getMonth();
      selectedCalDate = getTodayStr();
      renderCalendar();
    });

    // History
    els.historyRangeRow.addEventListener("click", (e) => {
      const btn = e.target.closest(".yt-chip");
      if (!btn) return;
      historyRange = btn.dataset.range;
      els.historyRangeRow.querySelectorAll(".yt-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderHistory();
    });
    els.historySearchInput.addEventListener("input", (e) => {
      historySearch = e.target.value;
      renderHistory();
    });
  }

  applyTheme(localStorage.getItem(THEME_KEY) || "dark");
  bindEvents();
  renderAll();
})();
