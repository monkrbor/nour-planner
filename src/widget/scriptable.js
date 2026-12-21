// Script des widgets iPhone, exécuté dans l'app Scriptable (https://docs.scriptable.app), pas dans l'app web.
// `npm run widget` l'assemble en dist/widget.js ; le petit script copié depuis l'app (loader.ts) le télécharge.
/* global Alert, Color, FileManager, Font, ListWidget, Request, Script, Size, args, config, module */
import { darkTheme, lightTheme } from '../theme/colors';
import { widgetData } from './data';

const dyn = (pick) => Color.dynamic(new Color(pick(lightTheme)), new Color(pick(darkTheme)));
const TEXT = dyn((t) => t.text);
const MUTED = dyn((t) => t.textMuted);
const PRIMARY = dyn((t) => t.primary);
const ACCENT = dyn((t) => t.accent);

function text(parent, value, size, { bold = false, color = TEXT, opacity = 1 } = {}) {
  const t = parent.addText(value);
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.textOpacity = opacity;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

// Compte à rebours tenu à jour par l'iPhone, même si le widget n'est pas relu.
function countdown(parent, at, size, color = MUTED) {
  const d = parent.addDate(at);
  d.applyRelativeStyle();
  d.font = Font.systemFont(size);
  d.textColor = color;
  d.lineLimit = 1;
  d.minimumScaleFactor = 0.7;
}

function column(parent) {
  const c = parent.addStack();
  c.layoutVertically();
  return c;
}

function row(parent) {
  const r = parent.addStack();
  r.centerAlignContent();
  return r;
}

function nextPrayerBlock(parent, d) {
  text(parent, 'Prochaine prière', 12, { color: MUTED });
  text(parent, d.next.label, 24, { bold: true, color: PRIMARY });
  text(parent, d.next.time, 20, { bold: true });
  countdown(parent, d.next.at, 12);
}

function nextEventBlock(parent, d) {
  text(parent, 'Ensuite', 12, { color: MUTED });
  if (!d.nextEvent) return void text(parent, 'Rien de prévu', 14, { color: MUTED });
  text(parent, d.nextEvent.title, 15, { bold: true });
  text(parent, [d.nextEvent.day, d.nextEvent.time].filter(Boolean).join(' · '), 13);
}

function prayerRows(parent, d) {
  for (const p of d.prayers) {
    const isNext = p.id === d.next.id && !p.past;
    const r = row(parent);
    const style = { bold: isNext, color: isNext ? PRIMARY : TEXT, opacity: p.past ? 0.6 : 1 };
    text(r, p.done ? '✓ ' : '', 13, { bold: true, color: PRIMARY });
    text(r, p.label, 13, style);
    r.addSpacer();
    text(r, p.time, 13, style);
    parent.addSpacer(3);
  }
}

function eventRows(parent, events, max, withStreak) {
  // Trop d'événements : ceux déjà passés laissent la place.
  const list = events.length > max ? [...events.filter((e) => !e.past), ...events.filter((e) => e.past)].slice(0, max) : events;
  for (const e of list) {
    const r = row(parent);
    const color = e.color ? dyn((t) => t.event[e.color].edge) : MUTED;
    text(r, e.tracked ? (e.done ? '✓' : '○') : '•', 13, { bold: true, color });
    r.addSpacer(5);
    text(r, e.title, 13, { bold: !e.past, opacity: e.past ? 0.6 : 1 });
    r.addSpacer();
    text(r, withStreak ? (e.streak > 1 ? `${e.streak} de suite` : '') : e.time, 12, { color: MUTED });
    parent.addSpacer(3);
  }
  if (events.length > list.length) text(parent, `+ ${events.length - list.length} autre(s)`, 11, { color: MUTED });
}

const WIDGETS = {
  priere(w, d, family) {
    if (family === 'small') {
      nextPrayerBlock(w, d);
      w.addSpacer();
      if (d.nextEvent) {
        text(w, d.nextEvent.title, 13, { bold: true });
        text(w, [d.nextEvent.day, d.nextEvent.time].filter(Boolean).join(' · '), 12, { color: MUTED });
      }
      return;
    }
    const r = w.addStack();
    nextPrayerBlock(column(r), d);
    r.addSpacer();
    nextEventBlock(column(r), d);
  },

  journee(w, d, family) {
    if (family === 'small') return prayerRows(w, d);
    if (family === 'medium') {
      const r = w.addStack();
      const left = column(r);
      left.size = new Size(120, 0);
      prayerRows(left, d);
      r.addSpacer(16);
      const right = column(r);
      if (d.agenda.length) eventRows(right, d.agenda, 5);
      else text(right, 'Rien de prévu', 14, { color: MUTED });
      return;
    }
    text(w, d.hijri ?? 'Ma journée', 13, { color: MUTED });
    w.addSpacer(6);
    prayerRows(w, d);
    w.addSpacer(8);
    if (d.agenda.length) eventRows(w, d.agenda, 8);
    else text(w, 'Rien de prévu', 14, { color: MUTED });
  },

  suivi(w, d, family) {
    const tracked = d.agenda.filter((e) => e.tracked);
    const prayed = d.prayers.filter((p) => p.done).length;
    text(w, "Suivi d'aujourd'hui", 12, { color: MUTED });
    text(w, `${tracked.filter((e) => e.done).length} sur ${tracked.length}`, 24, { bold: true, color: PRIMARY });
    text(w, `Prières : ${prayed} sur 5`, 13);
    w.addSpacer(6);
    if (tracked.length) eventRows(w, tracked, family === 'large' ? 9 : 2, family !== 'small');
    else text(w, family === 'small' ? 'Aucun suivi' : "Active le suivi d'un événement dans l'app", 12, { color: MUTED });
  },

  ramadan(w, d) {
    const r = d.ramadan;
    if (!r.active) {
      text(w, 'Ramadan', 12, { color: MUTED });
      text(w, r.start ? `Dans ${r.daysLeft} j` : 'Date inconnue', 24, { bold: true, color: PRIMARY });
      if (r.start) text(w, `Vers le ${r.start.toLowerCase()}`, 13);
      return;
    }
    text(w, d.hijri, 12, { color: MUTED });
    w.addSpacer(6);
    text(w, 'Fin du suhour (Fajr)', 12, { color: ACCENT });
    text(w, r.fajr, 22, { bold: true });
    w.addSpacer(4);
    text(w, 'Iftar (Maghreb)', 12, { color: ACCENT });
    text(w, r.maghrib, 22, { bold: true, color: PRIMARY });
  },
};

/** Écran verrouillé : l'iPhone impose ses couleurs. */
function lockScreen(w, d, family) {
  if (family === 'accessoryInline') return void w.addText(`${d.next.label} ${d.next.time}`);
  w.addAccessoryWidgetBackground = family === 'accessoryCircular';
  const line = (value, size, bold) => {
    const t = w.addText(value);
    t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
    t.lineLimit = 1;
    t.minimumScaleFactor = 0.6;
    return t;
  };
  if (family === 'accessoryCircular') {
    line(d.next.label, 11).centerAlignText();
    line(d.next.time, 15, true).centerAlignText();
    return;
  }
  line(`${d.next.label} ${d.next.time}`, 17, true);
  if (d.nextEvent) line(`${d.nextEvent.day ? d.nextEvent.day + ' ' : ''}${d.nextEvent.time} ${d.nextEvent.title}`, 13);
}

/** « Prière », « journée », « Suivi »… : sans accents ni majuscules. */
function kindOf(param, family) {
  const p = String(param ?? '').normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase();
  return Object.keys(WIDGETS).find((k) => p && (p.startsWith(k) || k.startsWith(p))) ?? (family === 'large' ? 'journee' : 'priere');
}

function build(d, kind, family, now, url) {
  const w = new ListWidget();
  // Ouvre l'app de l'écran d'accueil ; une adresse https ouvrirait Safari, qui a un autre stockage.
  // shortcut: `webapp://` n'est pas documenté par Apple ; si l'iPhone le refuse, passer par un raccourci (shortcuts://run-shortcut).
  w.url = `webapp://${url}/`;
  if (!family.startsWith('accessory')) w.backgroundColor = dyn((t) => t.bg);
  if (!d) {
    text(w, 'Ouvre Nour Planner avec internet, puis attends quelques minutes.', 13).lineLimit = 0;
    w.refreshAfterDate = new Date(now.getTime() + 5 * 60_000);
    return w;
  }
  if (family.startsWith('accessory')) lockScreen(w, d, family);
  else {
    WIDGETS[kind](w, d, family);
    w.addSpacer();
  }
  // Demande une relecture juste après le prochain changement, au plus tard dans 30 min (l'iPhone décide du moment exact).
  const changes = [d.next.at, d.nextEvent?.at].filter(Boolean).map((x) => x.getTime() + 60_000);
  w.refreshAfterDate = new Date(Math.min(now.getTime() + 30 * 60_000, ...changes));
  return w;
}

/** Sauvegarde de l'app, ou dernière copie gardée sur l'iPhone si le réseau manque. */
async function loadSaved(url, key) {
  const fm = FileManager.local();
  const file = fm.joinPath(fm.documentsDirectory(), 'nour-planner-data.json');
  try {
    const req = new Request(`${url}/api/data/${key}`);
    req.timeoutInterval = 8;
    const raw = await req.loadString();
    if (req.response.statusCode === 200 && Array.isArray(JSON.parse(raw).events)) {
      fm.writeString(file, raw);
      return JSON.parse(raw);
    }
  } catch {
    // Hors connexion : la copie gardée suffit.
  }
  return fm.fileExists(file) ? JSON.parse(fm.readString(file)) : null;
}

module.exports.run = async ({ url, key }) => {
  const now = new Date();
  const saved = await loadSaved(url, key);
  const d = saved && widgetData(saved, now);

  if (config.runsInWidget || config.runsInAccessoryWidget) {
    const family = config.widgetFamily ?? 'medium';
    Script.setWidget(build(d, kindOf(args.widgetParameter, family), family, now, url));
    return;
  }

  // Ouvert dans Scriptable : aperçu au choix.
  const menu = new Alert();
  menu.title = 'Nour Planner';
  menu.message = "Aperçu. Pour l'ajouter : appui long sur l'écran d'accueil, Scriptable, puis écris le nom du widget dans « Parameter ».";
  const kinds = Object.keys(WIDGETS);
  for (const k of kinds) menu.addAction(k);
  menu.addCancelAction('Fermer');
  const i = await menu.presentSheet();
  if (i < 0) return;
  const large = kinds[i] === 'journee';
  const w = build(d, kinds[i], large ? 'large' : 'medium', now, url);
  await (large ? w.presentLarge() : w.presentMedium());
};
