(() => {
  const DATA = window.PDD_DATA;
  if (!DATA?.questions?.length) {
    document.body.innerHTML =
      '<p style="padding:2rem;font-family:sans-serif">Не загружена база вопросов. Запустите build-data.py</p>';
    return;
  }

  const STORAGE = {
    mistakes: "pdd_mistakes_v1",
    stats: "pdd_stats_v1",
    tickets: "pdd_tickets_done_v1",
  };

  const EXAM_SIZE = 20;
  const EXAM_SECONDS = 20 * 60;

  const state = {
    mode: null,
    questions: [],
    index: 0,
    answers: {},
    timerId: null,
    secondsLeft: EXAM_SECONDS,
    lastContext: null,
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];

  const views = {
    home: "#view-home",
    exam: "#view-exam",
    tickets: "#view-tickets",
    topics: "#view-topics",
    mistakes: "#view-mistakes",
    cheatsheet: "#view-cheatsheet",
    quiz: "#view-quiz",
    result: "#view-result",
  };

  function loadJson(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  function getMistakes() {
    return loadJson(STORAGE.mistakes, {});
  }

  function addMistake(q) {
    const m = getMistakes();
    m[q.id] = { at: Date.now(), ticket: q.ticket, topic: q.topic, text: q.text };
    saveJson(STORAGE.mistakes, m);
  }

  function clearMistakes() {
    saveJson(STORAGE.mistakes, {});
    renderMistakes();
    renderHomeStats();
  }

  function getStats() {
    return loadJson(STORAGE.stats, { exams: 0, passed: 0, answered: 0, correct: 0 });
  }

  function bumpStats({ examDone, passed, answered, correct }) {
    const s = getStats();
    if (examDone) s.exams += 1;
    if (passed) s.passed += 1;
    s.answered += answered;
    s.correct += correct;
    saveJson(STORAGE.stats, s);
  }

  function getTicketsDone() {
    return loadJson(STORAGE.tickets, {});
  }

  function markTicketDone(ticket) {
    const t = getTicketsDone();
    t[String(ticket)] = true;
    saveJson(STORAGE.tickets, t);
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function showView(name) {
    Object.entries(views).forEach(([key, sel]) => {
      const el = $(sel);
      if (!el) return;
      const active = key === name;
      el.hidden = !active;
      el.classList.toggle("view-active", active);
    });

    $$("#main-nav .nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === name && name !== "quiz" && name !== "result");
    });

    if (name === "mistakes") renderMistakes();
    if (name === "tickets") renderTickets();
    if (name === "topics") renderTopics();
    if (name === "home") renderHomeStats();
    if (name === "cheatsheet") renderSigns();
  }

  function questionsByTicket(ticket) {
    return DATA.questions.filter((q) => q.ticket === ticket).sort((a, b) => a.num - b.num);
  }

  function questionsByTopic(topic) {
    return DATA.questions.filter((q) => q.topic === topic);
  }

  function pickExamQuestions() {
    return shuffle(DATA.questions).slice(0, EXAM_SIZE);
  }

  function startQuiz(mode, questions, context = {}) {
    stopTimer();
    state.mode = mode;
    state.questions = questions;
    state.index = 0;
    state.answers = {};
    state.lastContext = { mode, context, questionIds: questions.map((q) => q.id) };
    state.secondsLeft = EXAM_SECONDS;

    const isExam = mode === "exam";
    $("#timer-wrap").hidden = !isExam;
    $("#quiz-mode-label").textContent = isExam
      ? "Экзамен"
      : mode === "ticket"
        ? `Билет ${context.ticket}`
        : mode === "topic"
          ? context.topic
          : mode === "mistakes"
            ? "Ошибки"
            : "Тренировка";
    $("#quiz-mode-label").classList.toggle("exam", isExam);

    if (isExam) startTimer();

    showView("quiz");
    renderQuestion();
    renderDots();
  }

  function startTimer() {
    const tick = () => {
      state.secondsLeft -= 1;
      const el = $("#quiz-timer");
      const m = Math.floor(state.secondsLeft / 60);
      const s = state.secondsLeft % 60;
      el.textContent = `${m}:${String(s).padStart(2, "0")}`;
      el.classList.toggle("warn", state.secondsLeft <= 300 && state.secondsLeft > 60);
      el.classList.toggle("danger", state.secondsLeft <= 60);
      if (state.secondsLeft <= 0) {
        stopTimer();
        finishQuiz();
      }
    };
    tick();
    state.timerId = setInterval(tick, 1000);
  }

  function stopTimer() {
    if (state.timerId) clearInterval(state.timerId);
    state.timerId = null;
  }

  function currentQuestion() {
    return state.questions[state.index];
  }

  function isTraining() {
    return state.mode !== "exam";
  }

  function renderQuestion() {
    const q = currentQuestion();
    if (!q) return finishQuiz();

    const total = state.questions.length;
    const critical = q.critical ? ' <span class="critical-mark" title="Ошибка = незачёт">★</span>' : "";
    $("#quiz-progress").textContent = `Вопрос ${state.index + 1} / ${total}`;
    $("#quiz-topic").textContent = q.topic + (q.critical ? " · опорный вопрос" : "");
    $("#quiz-question").innerHTML = q.text + critical;

    const imgEl = $("#quiz-image");
    if (q.image) {
      imgEl.hidden = false;
      imgEl.innerHTML = `<img src="${q.image}" alt="Схема к вопросу" loading="lazy" style="max-width:100%;border-radius:8px" />`;
    } else {
      imgEl.hidden = true;
      imgEl.innerHTML = "";
    }

    const list = $("#quiz-answers");
    list.innerHTML = "";
    const selected = state.answers[q.id];
    const showResult = isTraining() && selected !== undefined;

    q.answers.forEach((text, i) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "answer-btn";
      btn.dataset.index = String(i);
      if (selected === i) btn.classList.add("selected");
      if (showResult) {
        if (i === q.correct) btn.classList.add("correct");
        else if (selected === i) btn.classList.add("wrong");
      }
      btn.disabled = showResult;
      btn.innerHTML = `<span class="num">${i + 1}</span><span>${text}</span>`;
      btn.addEventListener("click", () => selectAnswer(i));
      li.appendChild(btn);
      list.appendChild(li);
    });

    const fb = $("#quiz-feedback");
    if (showResult) {
      fb.hidden = false;
      fb.className = "feedback " + (selected === q.correct ? "ok" : "bad");
      fb.innerHTML =
        selected === q.correct
          ? `Верно. ${q.explain ? `<br><br>${q.explain}` : ""}`
          : `Неверно. Правильный ответ: <strong>${q.answers[q.correct]}</strong>.<br><br>${q.explain || ""}`;
    } else {
      fb.hidden = true;
    }

    $("#quiz-next").hidden = !(isTraining() && showResult && state.index < total - 1);
    $("#quiz-finish").hidden = !(isTraining() && showResult && state.index === total - 1);
    if (isTraining() && !showResult) {
      $("#quiz-next").hidden = true;
      $("#quiz-finish").hidden = true;
    }
    if (!isTraining()) {
      $("#quiz-next").hidden = state.index >= total - 1;
      $("#quiz-finish").hidden = state.index < total - 1;
      $("#quiz-next").textContent = "Далее";
    }

    renderDots();
  }

  function selectAnswer(i) {
    const q = currentQuestion();
    if (!q || state.answers[q.id] !== undefined) return;
    state.answers[q.id] = i;
    if (i !== q.correct) addMistake(q);

    if (isTraining()) {
      renderQuestion();
    } else {
      renderDots();
      if (state.index < state.questions.length - 1) {
        setTimeout(() => {
          state.index += 1;
          renderQuestion();
        }, 180);
      } else if (Object.keys(state.answers).length === state.questions.length) {
        renderQuestion();
        setTimeout(finishQuiz, 400);
      } else {
        renderQuestion();
      }
    }
  }

  function renderDots() {
    const wrap = $("#quiz-dots");
    wrap.innerHTML = "";
    state.questions.forEach((q, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "dot";
      b.textContent = String(i + 1);
      if (i === state.index) b.classList.add("current");
      if (state.answers[q.id] !== undefined) b.classList.add("answered");
      if (isTraining() && state.answers[q.id] !== undefined && state.answers[q.id] !== q.correct) {
        b.classList.add("wrong-dot");
      }
      b.addEventListener("click", () => {
        state.index = i;
        renderQuestion();
      });
      wrap.appendChild(b);
    });
  }

  function evaluate() {
    let wrong = 0;
    let criticalFail = false;
    const wrongList = [];

    state.questions.forEach((q) => {
      const a = state.answers[q.id];
      if (a === undefined || a !== q.correct) {
        wrong += 1;
        if (q.critical) criticalFail = true;
        wrongList.push({ q, a });
      }
    });

    const unanswered = state.questions.filter((q) => state.answers[q.id] === undefined).length;
    const passed = wrong <= 2 && !criticalFail && unanswered === 0;

    return { wrong, criticalFail, passed, wrongList, unanswered };
  }

  function finishQuiz() {
    stopTimer();
    const { wrong, criticalFail, passed, wrongList, unanswered } = evaluate();
    const isExam = state.mode === "exam";

    if (state.mode === "ticket" && state.lastContext?.context?.ticket) {
      const allAnswered = state.questions.every((q) => state.answers[q.id] !== undefined);
      if (allAnswered) markTicketDone(state.lastContext.context.ticket);
    }

    let answered = 0;
    let correct = 0;
    state.questions.forEach((q) => {
      if (state.answers[q.id] !== undefined) {
        answered += 1;
        if (state.answers[q.id] === q.correct) correct += 1;
      }
    });
    bumpStats({
      examDone: isExam,
      passed: isExam && passed,
      answered,
      correct,
    });

    $("#result-icon").textContent = passed ? "✅" : "❌";
    $("#result-title").textContent = passed ? "Зачёт!" : "Незачёт";
    let summary = `Ошибок: ${wrong}`;
    if (unanswered) summary += ` · не отвечено: ${unanswered}`;
    if (criticalFail) summary += " · ошибка по опорному вопросу (★)";
    if (isExam) summary += ` · время: ${formatTime(EXAM_SECONDS - state.secondsLeft)}`;
    $("#result-summary").textContent = summary;

    const det = $("#result-details");
    det.innerHTML = "";
    if (isExam || wrongList.length) {
      wrongList.forEach(({ q, a }) => {
        const li = document.createElement("li");
        li.innerHTML = `<strong>${q.text}</strong><br>Ваш ответ: ${
          a !== undefined ? q.answers[a] : "—"
        }<br>Правильно: ${q.answers[q.correct]}`;
        det.appendChild(li);
      });
    }

    showView("result");
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function renderHomeStats() {
    const s = getStats();
    const m = Object.keys(getMistakes()).length;
    const acc = s.answered ? Math.round((s.correct / s.answered) * 100) : 0;
    $("#home-stats").innerHTML = `
      <div class="stat"><span class="stat-value">${s.exams}</span><span class="stat-label">Экзаменов</span></div>
      <div class="stat"><span class="stat-value">${s.passed}</span><span class="stat-label">Зачётов</span></div>
      <div class="stat"><span class="stat-value">${acc}%</span><span class="stat-label">Точность</span></div>
    `;
    const navMistakes = $$('#main-nav [data-view="mistakes"]')[0];
    if (navMistakes && m > 0) navMistakes.textContent = `Ошибки (${m})`;
    else if (navMistakes) navMistakes.textContent = "Ошибки";
  }

  function renderTickets() {
    const done = getTicketsDone();
    const wrap = $("#tickets-list");
    wrap.innerHTML = "";
    for (let t = 1; t <= DATA.ticketCount; t++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (done[String(t)] ? " done" : "");
      b.textContent = String(t);
      b.title = done[String(t)] ? "Проходили" : "Билет " + t;
      b.addEventListener("click", () => {
        startQuiz("ticket", questionsByTicket(t), { ticket: t });
      });
      wrap.appendChild(b);
    }
  }

  function renderTopics() {
    const wrap = $("#topics-list");
    wrap.innerHTML = "";
    DATA.topics.forEach(({ name, count }) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "topic-btn";
      b.innerHTML = `<span>${name}</span><span>${count} вопр.</span>`;
      b.addEventListener("click", () => {
        const qs = shuffle(questionsByTopic(name)).slice(0, Math.min(20, count));
        startQuiz("topic", qs.length ? qs : questionsByTopic(name), { topic: name });
      });
      wrap.appendChild(b);
    });
  }

  function renderMistakes() {
    const m = getMistakes();
    const ids = Object.keys(m);
    const empty = $("#mistakes-empty");
    const actions = $("#mistakes-actions");
    const list = $("#mistakes-list");
    empty.hidden = ids.length > 0;
    actions.hidden = ids.length === 0;
    list.innerHTML = "";
    ids.slice(0, 50).forEach((id) => {
      const item = m[id];
      const q = DATA.questions.find((x) => x.id === id);
      const li = document.createElement("li");
      li.innerHTML = `<p class="q-text">${item.text}</p><span class="muted">Билет ${item.ticket} · ${item.topic}</span>`;
      list.appendChild(li);
    });
    if (ids.length > 50) {
      const li = document.createElement("li");
      li.className = "muted";
      li.textContent = `…и ещё ${ids.length - 50}`;
      list.appendChild(li);
    }
  }

  const SIGN_HINTS = [
    ["2.1", "Главная дорога"],
    ["2.4", "Уступите дорогу"],
    ["2.5", "Движение без остановки запрещено"],
    ["3.27", "Остановка запрещена"],
    ["3.28", "Стоянка запрещена"],
    ["4.1.1", "Движение прямо"],
    ["5.1", "Полоса для МТС"],
    ["1.23", "Дети"],
    ["3.1", "Въезд запрещён"],
    ["6.4", "Место стоянки"],
  ];

  function renderSigns() {
    const g = $("#signs-grid");
    if (g.dataset.ready) return;
    g.dataset.ready = "1";
    g.innerHTML = SIGN_HINTS.map(
      ([n, t]) => `<div class="sign-item"><strong>${n}</strong>${t}</div>`
    ).join("");
  }

  function reviewMistakes() {
    const ids = new Set(Object.keys(getMistakes()));
    const qs = shuffle(DATA.questions.filter((q) => ids.has(q.id)));
    if (!qs.length) return;
    startQuiz("mistakes", qs.slice(0, Math.min(20, qs.length)));
  }

  function retryLast() {
    if (!state.lastContext) {
      startQuiz("exam", pickExamQuestions());
      return;
    }
    const qs = DATA.questions.filter((q) => state.lastContext.questionIds.includes(q.id));
    startQuiz(state.lastContext.mode, qs, state.lastContext.context);
  }

  $("#main-nav").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-btn");
    if (!btn) return;
    showView(btn.dataset.view);
  });

  document.body.addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]");
    if (!action) return;
    const a = action.dataset.action;
    if (a === "start-exam") startQuiz("exam", pickExamQuestions());
    if (a === "start-training") startQuiz("training", pickExamQuestions());
    if (a === "review-mistakes") reviewMistakes();
    if (a === "clear-mistakes") {
      if (confirm("Очистить список ошибок?")) clearMistakes();
    }
  });

  $("#quiz-exit").addEventListener("click", () => {
    if (confirm("Выйти из теста?")) {
      stopTimer();
      showView("home");
    }
  });

  $("#quiz-next").addEventListener("click", () => {
    if (state.index < state.questions.length - 1) {
      state.index += 1;
      renderQuestion();
    }
  });

  $("#quiz-finish").addEventListener("click", finishQuiz);

  $("#result-retry").addEventListener("click", retryLast);
  $("#result-mistakes").addEventListener("click", () => {
    reviewMistakes();
  });
  $("#result-home").addEventListener("click", () => showView("home"));

  document.addEventListener("keydown", (e) => {
    if (!$("#view-quiz").classList.contains("view-active")) return;
    if (e.key >= "1" && e.key <= "4") {
      const idx = Number(e.key) - 1;
      const q = currentQuestion();
      if (q && idx < q.answers.length) selectAnswer(idx);
    }
    if (e.key === "Enter") {
      if (!isTraining()) {
        if (state.index < state.questions.length - 1) {
          state.index += 1;
          renderQuestion();
        } else if (Object.keys(state.answers).length === state.questions.length) finishQuiz();
      } else if (state.answers[currentQuestion()?.id] !== undefined) {
        const next = $("#quiz-next");
        const fin = $("#quiz-finish");
        if (!next.hidden) next.click();
        else if (!fin.hidden) fin.click();
      }
    }
    if (e.key.toLowerCase() === "n" && isTraining()) {
      const q = currentQuestion();
      if (state.answers[q?.id] !== undefined) {
        const next = $("#quiz-next");
        const fin = $("#quiz-finish");
        if (!next.hidden) next.click();
        else if (!fin.hidden) fin.click();
      }
    }
  });

  renderHomeStats();
  renderTickets();
  renderTopics();
  showView("home");
})();