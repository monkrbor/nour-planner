import { parseImport } from './importEvents';

const ev = {
  id: 'a', title: 'Muraja3a', startDate: '2026-12-07', timing: { type: 'fixed', time: '12:00' },
  durationMin: 30, recurrence: { kind: 'daily' }, reminders: [10, 0],
};

it('relit les événements et la mosquée copiés', () => {
  const mosque = { name: 'Lyon', lat: 45.7, lng: 4.8, method: 'uoif', configured: true };
  expect(parseImport(` ${JSON.stringify({ events: [ev], mosque })}\n`)).toEqual({ events: [ev], mosque });
  expect(parseImport(JSON.stringify({ events: [ev], mosque: { name: 'x' } })).mosque).toBeUndefined();
});

it('refuse un texte étranger, coupé ou un événement abîmé', () => {
  const full = JSON.stringify({ events: [ev] });
  for (const bad of ['bonjour', '', 'null', full.slice(0, -5), JSON.stringify({ events: [{ ...ev, timing: {} }] }), JSON.stringify({ events: [{ ...ev, recurrence: { kind: 'weekly' } }] })]) {
    expect(() => parseImport(bad)).toThrow();
  }
});
