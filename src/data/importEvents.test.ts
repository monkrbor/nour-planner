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

describe('synchro relue du serveur', () => {
  const { parseSynced } = require('./sync');
  const ev = { id: 'a', title: 'A', startDate: '2026-12-18', timing: { type: 'fixed', time: '10:00' }, durationMin: 30, recurrence: { kind: 'none' }, reminders: [] };
  const mosque = { name: 'M', lat: 1, lng: 2, method: 'uoif', configured: true };
  it('accepte une sauvegarde valide et refuse le reste', () => {
    expect(parseSynced(JSON.stringify({ events: [ev], done: { '2026-12-18': ['a'] }, mosque, at: 5 }))?.at).toBe(5);
    expect(parseSynced(JSON.stringify({ events: [ev], done: { x: [1] }, mosque, at: 5 }))).toBeNull();
    expect(parseSynced(JSON.stringify({ events: [{ id: 1 }], done: {}, mosque, at: 5 }))).toBeNull();
    expect(parseSynced('pas du json')).toBeNull();
  });
});
