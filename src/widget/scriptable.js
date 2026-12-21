// Script des widgets iPhone, exécuté dans l'app Scriptable (https://docs.scriptable.app), pas dans l'app web.
// `npm run widget` l'assemble en dist/widget.js ; le petit script copié depuis l'app (loader.ts) le télécharge.
/* global Alert, Color, FileManager, Font, ListWidget, Request, SFSymbol, Script, Size, args, config, module */
import { darkTheme, lightTheme } from '../theme/colors';
import { widgetData } from './data';
import { loaderSource } from './source';

const dyn = (pick) => Color.dynamic(new Color(pick(lightTheme)), new Color(pick(darkTheme)));
const TEXT = dyn((t) => t.text);
const MUTED = dyn((t) => t.textMuted);
const PRIMARY = dyn((t) => t.primary);
const ACCENT = dyn((t) => t.accent);
// Grand widget « prière » : fond vert, texte clair, comme le bouton principal de l'app.
const GREEN = Color.dynamic(new Color(lightTheme.primary), new Color('#163F31'));
const ON_GREEN = new Color('#FFFFFF');
const VEIL = new Color('#FFFFFF', 0.16);
const GOLD = new Color('#E2C48A');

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

function chip(parent) {
  const c = parent.addStack();
  c.backgroundColor = VEIL;
  c.cornerRadius = 11;
  c.setPadding(4, 10, 4, 10);
  c.centerAlignContent();
  c.addSpacer();
  return c;
}

/** Lieu, compte à rebours, lever du soleil, date hégirienne et les 5 prières ; en grand, ce qui reste à faire. */
function prayerBoard(w, d, family) {
  const big = family === 'large'; // en moyen, tout doit tenir sur 158 points de haut
  w.backgroundColor = GREEN;
  const top = w.addStack();
  const place = text(top, d.place, 15, { color: ON_GREEN });
  place.lineLimit = big ? 2 : 1;
  top.addSpacer();
  const right = column(top);
  text(right, `${d.next.label} dans`, 13, { color: ON_GREEN }).rightAlignText();
  const timer = right.addDate(d.next.at);
  timer.applyTimerStyle();
  timer.font = Font.boldSystemFont(big ? 26 : 22);
  timer.textColor = ON_GREEN;
  timer.rightAlignText();
  w.addSpacer(big ? 8 : 4);

  const chips = w.addStack();
  const sun = chip(chips);
  const icon = sun.addImage(SFSymbol.named('sunrise.fill').image);
  icon.imageSize = new Size(15, 15);
  icon.tintColor = GOLD;
  sun.addSpacer(5);
  text(sun, d.sunrise, 13, { color: ON_GREEN });
  sun.addSpacer();
  chips.addSpacer(8);
  const date = chip(chips);
  text(date, d.hijri ?? '', 13, { color: ON_GREEN });
  date.addSpacer();
  w.addSpacer(big ? 8 : 4);

  const prayers = w.addStack();
  const iqama = d.prayers.some((p) => p.iqama != null);
  d.prayers.forEach((p, i) => {
    if (i) prayers.addSpacer();
    const isNext = p.id === d.next.id && !p.past;
    const c = column(prayers);
    c.setPadding(big ? 3 : 1, 6, big ? 3 : 1, 6);
    c.cornerRadius = 8;
    if (isNext) c.backgroundColor = VEIL;
    const style = { color: ON_GREEN, opacity: p.past && !isNext ? 0.65 : 1 };
    text(c, (p.done ? '✓ ' : '') + p.label, 12, style).centerAlignText();
    text(c, p.time, 17, { ...style, bold: true }).centerAlignText();
    if (iqama) text(c, p.iqama == null ? ' ' : `+${p.iqama}`, 13, style).centerAlignText();
  });
  if (family !== 'large') return;

  w.addSpacer(14);
  text(w, 'À prévoir', 13, { bold: true, color: GOLD });
  w.addSpacer(6);
  const todo = d.agenda.filter((e) => !e.past);
  const later = !todo.length && d.nextEvent ? [{ ...d.nextEvent, time: [d.nextEvent.day, d.nextEvent.time].filter(Boolean).join(' ') }] : [];
  if (!todo.length && !later.length) return void text(w, "Rien de prévu aujourd'hui", 14, { color: ON_GREEN, opacity: 0.8 });
  const list = [...todo, ...later];
  for (const e of list.slice(0, 6)) {
    const r = row(w);
    text(r, e.tracked ? (e.done ? '✓' : '○') : '•', 14, { bold: true, color: GOLD });
    r.addSpacer(8);
    text(r, e.title, 14, { bold: true, color: ON_GREEN });
    r.addSpacer();
    text(r, e.time, 13, { color: ON_GREEN, opacity: 0.85 });
    w.addSpacer(5);
  }
  if (list.length > 6) text(w, `+ ${list.length - 6} autre(s)`, 12, { color: ON_GREEN, opacity: 0.8 });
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
    prayerBoard(w, d, family);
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
    text(w, "Suivi d'aujourd'hui", 12, { color: MUTED });
    if (tracked.length) text(w, `${tracked.filter((e) => e.done).length} sur ${tracked.length}`, 24, { bold: true, color: PRIMARY });
    w.addSpacer(6);
    if (tracked.length) eventRows(w, tracked, family === 'large' ? 9 : 3, family !== 'small');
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

// Un script par widget, à choisir à la ligne « Script » : personne n'a à connaître les mots de « Parameter ».
const SCRIPTS = [
  { kind: 'priere', name: 'Nour Prière', glyph: 'mosque', text: 'Prochaine prière ; en grand, ce qui reste à faire' },
  { kind: 'journee', name: 'Nour Journée', glyph: 'calendar-day', text: 'Les prières et toute ta journée' },
  { kind: 'suivi', name: 'Nour Suivi', glyph: 'check-circle', text: 'Ce qui est fait et ce qui reste' },
  { kind: 'ramadan', name: 'Nour Ramadan', glyph: 'moon', text: 'Jours avant le Ramadan, suhour et iftar' },
];

/** Dossier des scripts de Scriptable (iCloud ou l'iPhone) : celui où se trouve le script lancé. */
function scriptsFolder() {
  for (const make of [() => FileManager.iCloud(), () => FileManager.local()]) {
    try {
      const fm = make();
      const dir = fm.documentsDirectory();
      if (fm.fileExists(fm.joinPath(dir, `${Script.name()}.js`))) return { fm, dir };
    } catch {
      // iCloud coupé : on essaie l'iPhone.
    }
  }
  return null;
}

/** Écrit (ou remet à jour) les scripts des widgets ; renvoie false si le dossier est introuvable. */
function installScripts(url, key) {
  const where = scriptsFolder();
  if (!where) return false;
  for (const s of SCRIPTS) {
    const head = `// Variables used by Scriptable.\n// These must be at the very top of the file. Do not edit.\n// icon-color: deep-green; icon-glyph: ${s.glyph};\n`;
    where.fm.writeString(where.fm.joinPath(where.dir, `${s.name}.js`), head + loaderSource(url, key, s.kind));
  }
  return true;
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
  if (!family.startsWith('accessory')) w.backgroundColor = dyn((t) => t.bg); // le grand widget « prière » met son vert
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

module.exports.run = async ({ url, key, kind }) => {
  const now = new Date();
  const saved = await loadSaved(url, key);
  const d = saved && widgetData(saved, now);

  if (config.runsInWidget || config.runsInAccessoryWidget) {
    const family = config.widgetFamily ?? 'medium';
    // Un mot écrit dans « Parameter » garde la priorité sur le script choisi.
    Script.setWidget(build(d, args.widgetParameter || !kind ? kindOf(args.widgetParameter, family) : kind, family, now, url));
    return;
  }

  // Ouvert dans Scriptable : le script collé ajoute les scripts des widgets, puis propose un aperçu.
  let show = kind;
  if (!show) {
    const ok = installScripts(url, key);
    const menu = new Alert();
    menu.title = ok ? 'Widgets prêts' : 'Nour Planner';
    menu.message = ok
      ? `${SCRIPTS.length} scripts sont ajoutés : ${SCRIPTS.map((s) => s.name).join(', ')}.\n\nPour mettre un widget : laisse ton doigt sur l'écran d'accueil, touche +, cherche Scriptable, ajoute-le, puis touche-le et choisis un de ces scripts à la ligne « Script ».`
      : "Scripts non ajoutés. Pour mettre un widget : à la ligne « Parameter », écris priere, journee, suivi ou ramadan.";
    for (const s of SCRIPTS) menu.addAction(`Voir ${s.name} : ${s.text}`);
    menu.addCancelAction('Fermer');
    const i = await menu.presentSheet();
    if (i < 0) return;
    show = SCRIPTS[i].kind;
  }
  const large = show === 'journee' || show === 'priere';
  const w = build(d, show, large ? 'large' : 'medium', now, url);
  await (large ? w.presentLarge() : w.presentMedium());
};
