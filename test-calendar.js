const assert = require('node:assert/strict');
const {retainDays} = require('./timetable-parser');
const snapshot = (date, value = date) => ({date, trains: [value]});

// Date.UTC otherwise silently normalizes these invalid calendar dates.
assert.deepEqual(retainDays([
  snapshot('31-04-2026'), snapshot('00-05-2026'), snapshot('01-05-2026'),
  snapshot('30-04-2026'), snapshot('01-13-2025'), snapshot('01-00-2026'),
], [], '01-05-2026').map(s => s.date), ['30-04-2026', '01-05-2026']);
assert.deepEqual(retainDays([snapshot('29-02-2025'), snapshot('01-03-2025')], [], '01-03-2025').map(s => s.date), ['01-03-2025']);
assert.deepEqual(retainDays([snapshot('29-02-2024'), snapshot('01-03-2024')], [], '01-03-2024').map(s => s.date), ['29-02-2024', '01-03-2024']);
assert.deepEqual(retainDays([snapshot('24-04-2026'), snapshot('25-04-2026'), snapshot('01-05-2026', 'old'), snapshot('02-05-2026'), snapshot('03-05-2026')], [snapshot('01-05-2026', 'new')], '01-05-2026').map(s => [s.date, s.trains[0]]), [['25-04-2026', '25-04-2026'], ['01-05-2026', 'new'], ['02-05-2026', '02-05-2026']]);
assert.throws(() => retainDays([], [], '31-04-2026'), /invalid timetable reference date/);
assert.throws(() => retainDays([], [], '2026-05-01'), /invalid timetable reference date/);
console.log('calendar: 6 regression checks passed');
