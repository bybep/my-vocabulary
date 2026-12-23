/* Streak: a local day counts with 10 different flashcards or 1 completed quiz. */
const Streak = (() => {
  const CARD_GOAL = 10;
  const MILESTONES = [7, 30, 100];

  function localDateKey(value) {
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return '';
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseKey(key) {
    const [y, m, d] = String(key || '').split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  }

  function addDays(key, n) {
    const dt = parseKey(key);
    dt.setDate(dt.getDate() + n);
    return localDateKey(dt);
  }

  function weekStart(key) {
    const dt = parseKey(key);
    const day = dt.getDay();
    dt.setDate(dt.getDate() + (day === 0 ? -6 : 1 - day));
    return localDateKey(dt);
  }

  function quizOnDay(history, day) {
    return (history || []).some(h => h && h.type === 'quiz' && localDateKey(h.studiedAt) === day && (Number(h.totalQuestions) || 0) > 0);
  }

  function cardsOnDay(day, ctx) {
    const ids = new Set();
    let logged = false;
    (ctx.studyLog || []).forEach(row => {
      if (!row || !row.cardId || localDateKey(row.studiedAt) !== day) return;
      ids.add(row.cardId);
      logged = true;
    });
    if (day === ctx.todayKey) {
      (ctx.cards || []).forEach(card => {
        if (card && card.id && card.lastStudiedAt && localDateKey(card.lastStudiedAt) === day) ids.add(card.id);
      });
      if (ids.size) return ids.size;
    } else if (logged) {
      return ids.size;
    }
    let legacy = 0;
    (ctx.history || []).forEach(h => {
      if (h && h.type === 'flashcard' && localDateKey(h.studiedAt) === day) legacy += Number(h.totalQuestions) || 0;
    });
    return Math.max(ids.size, legacy);
  }

  function earliestDay(ctx, todayKey) {
    let min = '';
    const consider = value => {
      const key = localDateKey(value);
      if (key && (!min || key < min)) min = key;
    };
    (ctx.history || []).forEach(h => consider(h && h.studiedAt));
    (ctx.studyLog || []).forEach(row => consider(row && row.studiedAt));
    (ctx.cards || []).forEach(card => consider(card && card.lastStudiedAt));
    if (!min || min > todayKey) return todayKey;
    return min;
  }

  function summarize(input) {
    const now = input && input.now instanceof Date ? input.now : new Date((input && input.now) || Date.now());
    const todayKey = localDateKey(now);
    const ctx = {
      history: (input && input.history) || [],
      studyLog: (input && input.studyLog) || [],
      cards: (input && input.cards) || [],
      todayKey
    };
    const start = earliestDay(ctx, todayKey);
    const qualified = new Set();
    for (let day = start; day <= todayKey; day = addDays(day, 1)) {
      if (cardsOnDay(day, ctx) >= CARD_GOAL || quizOnDay(ctx.history, day)) qualified.add(day);
    }

    const frozen = new Set();
    const usedWeeks = new Set();
    let run = 0;
    let record = 0;
    let lastAlive = null;

    for (let day = start; day < todayKey; day = addDays(day, 1)) {
      if (qualified.has(day)) {
        run = lastAlive && addDays(lastAlive, 1) === day ? run + 1 : 1;
        lastAlive = day;
      } else if (lastAlive && addDays(lastAlive, 1) === day) {
        const week = weekStart(day);
        if (!usedWeeks.has(week)) {
          usedWeeks.add(week);
          frozen.add(day);
          lastAlive = day;
        } else {
          run = 0;
          lastAlive = null;
        }
      } else if (lastAlive) {
        run = 0;
        lastAlive = null;
      }
      if (run > record) record = run;
    }

    const todayDone = qualified.has(todayKey);
    if (todayDone) {
      run = lastAlive && addDays(lastAlive, 1) === todayKey ? run + 1 : 1;
      lastAlive = todayKey;
      if (run > record) record = run;
    }

    const week = [];
    const monday = weekStart(todayKey);
    for (let i = 0; i < 7; i++) {
      const key = addDays(monday, i);
      let state = 'missed';
      if (key > todayKey) state = 'future';
      else if (qualified.has(key)) state = 'done';
      else if (frozen.has(key)) state = 'frozen';
      else if (key === todayKey) state = 'pending';
      week.push({ key, state });
    }

    return {
      todayKey,
      current: run,
      record,
      todayDone,
      flame: todayDone ? 'hot' : 'gray',
      cardsToday: cardsOnDay(todayKey, ctx),
      cardGoal: CARD_GOAL,
      quizToday: quizOnDay(ctx.history, todayKey),
      freezeAvailable: !usedWeeks.has(monday),
      week,
      frozen: [...frozen]
    };
  }

  function pendingMilestone(current, seen) {
    const done = new Set(seen || []);
    return [...MILESTONES].reverse().find(n => current >= n && !done.has(n)) || null;
  }

  return { CARD_GOAL, MILESTONES, localDateKey, addDays, weekStart, cardsOnDay, summarize, pendingMilestone };
})();
