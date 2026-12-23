import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

function loadStreak() {
  const src = readFileSync(new URL('../js/streak.js', import.meta.url), 'utf8');
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.Streak = Streak;', ctx);
  return ctx.Streak;
}

function at(y, m, d, h = 12) {
  return new Date(y, m - 1, d, h, 0, 0, 0);
}

function cards(n, day, prefix = 'c') {
  return Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`,
    cardId: `${prefix}${i}`,
    studiedAt: at(day.y, day.m, day.d, 9 + (i % 8)).toISOString()
  }));
}

test('a local day uses the browser timezone, not UTC', () => {
  const Streak = loadStreak();
  const local = at(2026, 12, 23, 1);
  assert.equal(Streak.localDateKey(local), '2026-12-23');
  assert.equal(Streak.localDateKey(local.toISOString()), '2026-12-23');
});

test('10 different flashcards or one quiz completes the day', () => {
  const Streak = loadStreak();
  const now = at(2026, 12, 23);
  const nine = Streak.summarize({ now, studyLog: cards(9, { y: 2026, m: 12, d: 23 }) });
  assert.equal(nine.todayDone, false);
  assert.equal(nine.cardsToday, 9);
  const ten = Streak.summarize({
    now,
    studyLog: [...cards(5, { y: 2026, m: 12, d: 23 }, 'a'), ...cards(5, { y: 2026, m: 12, d: 23 }, 'b')]
  });
  assert.equal(ten.todayDone, true);
  assert.equal(ten.current, 1);
  const repeated = Streak.summarize({
    now,
    studyLog: [...cards(6, { y: 2026, m: 12, d: 23 }), ...cards(6, { y: 2026, m: 12, d: 23 })]
  });
  assert.equal(repeated.cardsToday, 6);
  assert.equal(repeated.todayDone, false);
  const quiz = Streak.summarize({
    now,
    history: [{ type: 'quiz', totalQuestions: 4, studiedAt: at(2026, 12, 23, 18).toISOString() }]
  });
  assert.equal(quiz.quizToday, true);
  assert.equal(quiz.todayDone, true);
});

test('an unfinished today keeps yesterday streak and shows a gray flame', () => {
  const Streak = loadStreak();
  const summary = Streak.summarize({
    now: at(2026, 12, 23, 8),
    studyLog: [
      ...cards(10, { y: 2026, m: 12, d: 21 }),
      ...cards(10, { y: 2026, m: 12, d: 22 }),
      ...cards(3, { y: 2026, m: 12, d: 23 })
    ]
  });
  assert.equal(summary.todayDone, false);
  assert.equal(summary.flame, 'gray');
  assert.equal(summary.current, 2);
  assert.equal(summary.cardsToday, 3);
});

test('one missed day uses the weekly freeze and keeps the streak', () => {
  const Streak = loadStreak();
  const summary = Streak.summarize({
    now: at(2026, 12, 24, 10),
    studyLog: [
      ...cards(10, { y: 2026, m: 12, d: 21 }),
      ...cards(10, { y: 2026, m: 12, d: 22 }),
      ...cards(10, { y: 2026, m: 12, d: 24 })
    ]
  });
  assert.equal(summary.current, 3);
  assert.equal(summary.frozen.includes('2026-12-23'), true);
  assert.equal(summary.freezeAvailable, false);
  assert.equal(summary.week.find(d => d.key === '2026-12-23').state, 'frozen');
});

test('a second miss in the same week breaks the streak', () => {
  const Streak = loadStreak();
  const summary = Streak.summarize({
    now: at(2026, 12, 26, 10),
    studyLog: [
      ...cards(10, { y: 2026, m: 12, d: 21 }),
      ...cards(10, { y: 2026, m: 12, d: 22 }),
      ...cards(10, { y: 2026, m: 12, d: 24 }),
      ...cards(10, { y: 2026, m: 12, d: 26 })
    ]
  });
  assert.equal(summary.frozen.includes('2026-12-23'), true);
  assert.equal(summary.current, 1);
});

test('two missed days in a row break the streak', () => {
  const Streak = loadStreak();
  const summary = Streak.summarize({
    now: at(2026, 12, 24, 10),
    history: [{ type: 'quiz', totalQuestions: 5, studiedAt: at(2026, 12, 21).toISOString() }]
  });
  assert.equal(summary.current, 0);
  assert.equal(summary.record, 1);
});

test('older flashcard sessions estimate a day when study log is missing', () => {
  const Streak = loadStreak();
  const summary = Streak.summarize({
    now: at(2026, 12, 23),
    history: [{ type: 'flashcard', totalQuestions: 10, studiedAt: at(2026, 12, 22).toISOString() }]
  });
  assert.equal(summary.current, 1);
  assert.equal(summary.flame, 'gray');
});

test('milestones are 7, 30 and 100', () => {
  const Streak = loadStreak();
  assert.equal(Streak.pendingMilestone(7, []), 7);
  assert.equal(Streak.pendingMilestone(30, [7]), 30);
  assert.equal(Streak.pendingMilestone(100, [7, 30]), 100);
  assert.equal(Streak.pendingMilestone(6, []), null);
  assert.equal(Streak.pendingMilestone(7, [7]), null);
});
