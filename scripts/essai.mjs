// Essai complet de l'app dans un vrai navigateur (Edge ou Chrome), comme le ferait une personne.
// Lancer : npm run export, puis npx wrangler dev --port 8787, puis npm run essai (autre adresse : npm run essai -- http://…).
// Les données d'essai sont effacées du serveur à la fin. En ligne, ne lancer que les rappels (limite de 100 demandes par minute) :
// npm run essai -- https://… rappels
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const URL_APP = process.argv[2] ?? 'http://127.0.0.1:8787';
const EXE = [
  process.env.NAVIGATEUR,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => p && existsSync(p));
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36',
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const PORT = 9400 + Math.floor(Math.random() * 500);
const browser = spawn(EXE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(`${tmpdir()}/nour-`)}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let info;
for (let i = 0; i < 60 && !info; i++) {
  await wait(250);
  info = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()).catch(() => null);
}
const ws = new WebSocket(info.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const pending = new Map();
const listeners = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  } else listeners.forEach((f) => f(m));
};
const send = (method, params = {}, sessionId) =>
  new Promise((r) => {
    const id = ++n;
    pending.set(id, r);
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

/** Fonctions disponibles dans la page : toucher, écrire, lire. */
const HELPERS = `
window.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
window.els = () => [...document.querySelectorAll('[role=button],[role=tab],[role=radio],[role=checkbox]')].filter((e) => e.getClientRects().length);
window.find = (t) => els().filter((e) => e.textContent === t || (e.getAttribute('aria-label') || '').startsWith(t) || (e.textContent.startsWith(t) && t.length > 4)).pop();
window.until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { const v = f(); if (v) return v; } throw new Error('attente trop longue : ' + f); };
window.tap = async (t) => { const e = await until(() => find(t), 4000).catch(() => { throw new Error('bouton absent : ' + t); }); e.click(); await sleep(700); };
window.write = async (l, v) => { const i = document.querySelector('[aria-label="' + l + '"]'); if (!i) throw new Error('champ absent : ' + l); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); await sleep(200); };
window.text = () => document.body?.innerText ?? '';
window.events = () => JSON.parse(localStorage['nour.events.v1'] || '[]');
window.ev = (t) => events().find((e) => e.title === t);
window.times = () => Object.fromEntries(els().map((e) => /^Prière (\\S+?), /.exec(e.getAttribute('aria-label') || '') && [/^Prière (\\S+?), /.exec(e.getAttribute('aria-label'))[1], /\\d\\d:\\d\\d/.exec(e.textContent)?.[0]]).filter(Boolean));
window.add = async (title, f) => { if (find('Annuler')) await tap('Annuler'); await tap('Ajouter un événement'); await write('Titre', title); if (f) await f(); await tap('Enregistrer'); };
`;

const devices = [];
/** `main` : profil normal. Les autres sont des profils privés, où le navigateur refuse les notifications poussées. */
async function device({ ua, before = '', permission = 'granted', main = false } = {}) {
  const { browserContextId } = main ? {} : (await send('Target.createBrowserContext')).result;
  const { targetId } = (await send('Target.createTarget', { url: 'about:blank', browserContextId })).result;
  const { sessionId } = (await send('Target.attachToTarget', { targetId, flatten: true })).result;
  const c = (m, p) => send(m, p, sessionId);
  const errors = [];
  listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.javascriptDialogOpening') c('Page.handleJavaScriptDialog', { accept: true });
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  });
  await Promise.all([c('Page.enable'), c('Runtime.enable'), c('Network.enable')]);
  await c('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
  if (ua) await c('Emulation.setUserAgentOverride', { userAgent: ua });
  for (const name of ['notifications', 'geolocation', 'clipboard-read', 'clipboard-write'])
    await send('Browser.setPermission', { permission: { name }, setting: name === 'notifications' ? permission : 'granted', origin: URL_APP, browserContextId });
  await c('Emulation.setGeolocationOverride', { latitude: 43.2965, longitude: 5.3698, accuracy: 20 });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: `${before};navigator.share = undefined;${HELPERS}` });
  const js = async (code) => {
    const r = await c('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.error) throw new Error(r.error.message);
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description?.split('\n')[0]);
    return r.result.result.value;
  };
  const open = async (path = '/') => {
    await c('Page.navigate', { url: URL_APP + path });
    await wait(300);
    await js("await until(() => window.text && text().length > 40)");
    await wait(600);
  };
  devices.push(js);
  return { c, js, open, errors, focus: () => send('Target.activateTarget', { targetId }) };
}

let ok = 0;
const ko = [];
async function test(name, f) {
  try {
    const r = await f();
    if (r === false) throw new Error('résultat inattendu');
    ok++;
    console.log(`✓ ${name}${typeof r === 'string' ? ` (${r})` : ''}`);
  } catch (e) {
    ko.push(name);
    console.log(`✗ ${name} : ${e.message}`);
  }
}

const CITY = "localStorage['nour.mosque.v1'] ??= JSON.stringify({name:'Lyon, France',lat:45.75,lng:4.85,method:'uoif',configured:true})";

async function firstRun() {
  const a = await device();
  await a.open();
  await test('Bienvenue : écran affiché', () => a.js("return text().includes('Ton agenda autour des 5 prières')"));
  await test('Ville : nom vide refusé', () => a.js("await write('Ta ville','zzzzqqqq'); await tap('Chercher'); await until(() => text().includes('Ville introuvable')); return true"));
  await a.c('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await test('Ville : message clair sans internet', () => a.js("await write('Ta ville','Lyon'); await tap('Chercher'); await until(() => text().includes('Recherche impossible')); return true"));
  await a.c('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await test('Ville : plusieurs Saint-Denis, choix du 93', () =>
    a.js("await write('Ta ville','Saint-Denis'); await tap('Chercher'); await until(() => text().includes('Laquelle est la tienne')); els().find((e) => e.textContent.includes('Seine-Saint-Denis')).click(); await sleep(500); await tap('Utiliser ces horaires'); const m = JSON.parse(localStorage['nour.mosque.v1']); return m.configured && Math.abs(m.lat - 48.93) < 0.05"));
  await test('Position GPS : ville trouvée (Marseille)', () =>
    a.js("await tap('Paramètres'); await tap('Modifier'); await tap('Utiliser ma position'); await until(() => find('Utiliser ces horaires')); await tap('Utiliser ces horaires'); const m = JSON.parse(localStorage['nour.mosque.v1']); return Math.abs(m.lat - 43.2965) < 0.01 && /Marseille/.test(m.name) && m.name"));
  return a.errors;
}

async function eventsRun() {
  const a = await device({ before: CITY });
  await a.open();
  const save = (t) => `const e = ev('${t}'); if (!e) throw new Error('pas enregistré');`;
  await test('Formulaire : titre vide refusé', () => a.js("await tap('Ajouter un événement'); await tap('Enregistrer'); const r = text().includes(\"Donne un titre\"); await tap('Annuler'); return r"));
  await test('Ajouter : juste après une prière', () => a.js(`await add('Sport'); ${save('Sport')} return e.timing.prayer === 'maghrib' && e.timing.position === 'after' && text().includes('Sport')`));
  await test('Ajouter : 15 min avant une prière', () => a.js(`await add('Prépa', async () => { await tap('Avant prière'); await tap('Asr'); await tap('15 min'); }); ${save('Prépa')} return e.timing.prayer === 'asr' && e.timing.position === 'before' && e.timing.offsetMin === 15`));
  await test('Ajouter : heure fixe, durée, couleur, deux rappels, suivi', () =>
    a.js(`await add('Lecture', async () => { await tap('Heure fixe'); await write('Heure','09:30'); await tap('Durée'); await tap('45 min'); await tap('Rappel'); await tap('30 min avant'); await tap('Couleur'); await tap('Bleu'); }); ${save('Lecture')} return e.timing.time === '09:30' && e.durationMin === 45 && e.color === 'bleu' && e.tracked && String(e.reminders) === '30,10,0'`));
  await test('Rond à cocher : là d’office, enlevé avec « Oui », remis avec « Non »', () => a.js("await add('Avec rond'); if (!ev('Avec rond').tracked || !find('Avec rond fait')) return false; await tap('Avec rond, de'); await tap('Enlever le rond à cocher'); await tap('Enregistrer'); if (ev('Avec rond').tracked || find('Avec rond fait')) return false; await tap('Avec rond, de'); await tap('Enlever le rond à cocher'); await tap('Enregistrer'); const r = !!find('Avec rond fait'); await tap('Avec rond, de'); await tap('Supprimer'); return r"));
  await test('Ajouter : en touchant une prière', () => a.js("await tap('Prière Dhuhr'); await write('Titre','Douas'); await tap('Enregistrer'); return ev('Douas').timing.prayer === 'dhuhr'"));
  await test('Ajouter : en touchant une heure vide', async () => {
    const p = await a.js("const s = [...document.querySelectorAll('div')].find((e) => e.scrollHeight > 1900 && /auto|scroll/.test(getComputedStyle(e).overflowY)); s.scrollTop = 84; await sleep(400); const r = s.getBoundingClientRect(); return { x: r.left + 200, y: r.top + 84 * 2 + 10 }");
    for (const type of ['mousePressed', 'mouseReleased']) await a.c('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 });
    await wait(800);
    return a.js("await write('Titre','Nuit'); await tap('Enregistrer'); return ev('Nuit').timing.time === '03:00'");
  });
  await test('Répéter : tous les jours', () => a.js(`await add('Coran', async () => { await tap('Répéter'); await tap('Tous les jours'); }); await tap('Jour suivant'); const r = text().includes('Coran'); await tap('Revenir à'); return r && ev('Coran').recurrence.kind === 'daily'`));
  await test('Répéter : certains jours', () => a.js("await add('Cours', async () => { await tap('Répéter'); await tap('Certains jours'); for (const d of ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim']) if (find(d).getAttribute('aria-checked') !== 'true' && ['Lun','Mer'].includes(d)) await tap(d); }); const r = ev('Cours').recurrence; return r.kind === 'weekly' && r.weekdays.includes(1) && r.weekdays.includes(3)"));
  await test('Répéter : tous les mois', () => a.js("await add('Loyer', async () => { await tap('Répéter'); await tap('Tous les mois'); }); return ev('Loyer').recurrence.kind === 'monthly'"));
  await test('Répéter : dates précises', () => a.js("await add('Match', async () => { await tap('Répéter'); await tap('Dates précises'); const l = await until(() => { const x = els().filter((e) => e.getAttribute('role') === 'checkbox' && /[0-9]/.test(e.textContent) && !/min/.test(e.textContent)); return x.length > 9 && x; }, 4000); l[3].click(); await sleep(200); }); return ev('Match').recurrence.dates.length === 2"));
  await test('Autre jour : enregistré et affiché', () => a.js(`await add('Dentiste', async () => { await write('Jour','${iso(4)}'); await tap('Heure fixe'); await write('Heure','15:00'); }); const b = find('Dentiste').getBoundingClientRect(); return ev('Dentiste').startDate === '${iso(4)}' && b.top > 0 && b.bottom < innerHeight`));
  await test('Modifier : changer le jour et le titre', () => a.js(`await tap('Dentiste'); await write('Titre','Docteur'); await write('Jour','${iso(5)}'); await tap('Enregistrer'); const r = ev('Docteur').startDate === '${iso(5)}' && text().includes('Docteur'); await tap('Revenir à'); return r`));
  await test('Série : modifier ce jour seulement', () => a.js("await tap('Coran, de'); await write('Titre','Coran long'); await tap('Enregistrer'); const r = text().includes('Coran long'); await tap('Jour suivant'); const q = !text().includes('Coran long') && text().includes('Coran'); await tap('Revenir à'); return r && q"));
  await test('Série : supprimer ce jour seulement', () => a.js("await tap('Jour suivant'); await tap('Coran, de'); await tap('Supprimer ce jour seulement'); const r = !text().includes('Coran'); await tap('Jour suivant'); const q = text().includes('Coran'); await tap('Revenir à'); return r && q"));
  await test('Série : supprimer toute la série', () => a.js("await tap('Coran long, de'); await tap('Supprimer toute la série'); return !ev('Coran') && !text().includes('Coran')"));
  await test('Supprimer un événement simple', () => a.js("await tap('Nuit, de'); await tap('Supprimer'); return !ev('Nuit')"));
  await test('Cocher et décocher un événement', () => a.js(`const done = () => JSON.stringify(JSON.parse(localStorage['nour.done.v1'] || '{}')['${iso()}'] || []); await tap('Lecture fait'); const r = done().includes(ev('Lecture').id); await tap('Lecture fait'); return r && !done().includes(ev('Lecture').id)`));
  await test('Cocher une prière', () => a.js(`await tap('Jour précédent'); await tap('Fajr faite'); const r = JSON.parse(localStorage['nour.done.v1'])['${iso(-1)}'].includes('prayer:fajr'); await tap('Revenir à'); return r`));
  await test('Prière à venir : pas de case avant l’heure', () => a.js("const m = /(Fajr|Dhuhr|Asr|Maghreb|Ichaa) dans/.exec(text()); if (!m) return false; if (m[1] === 'Fajr' && new Date().getHours() > 12) return true; return !document.querySelector('[role=checkbox][aria-label=\"' + m[1] + ' faite\"]')"));
  await test('Vue semaine : événements et cases', () => a.js("await tap('Semaine'); return text().includes('Lecture') && text().includes('Ouvrir') && /À faire|Pas fait/.test(text())"));
  await test('Vue mois, puis ouverture d’un jour', () => a.js("await tap('Mois'); const r = document.querySelectorAll('[aria-label*=\"événement\"]').length > 1; els().find((e) => /^mer/i.test(e.getAttribute('aria-label') || '')).click(); await sleep(700); return r && /Mercredi/.test(text())"));
  await test('Vue année, puis ouverture d’un mois', () => a.js("await tap('Année'); await tap('Année suivante'); const y = text().includes(String(new Date().getFullYear() + 1)); els().find((e) => /^mars/i.test(e.getAttribute('aria-label') || e.textContent)).click(); await sleep(700); const r = /Mars/.test(text()); await tap('Jour'); await tap('Revenir à'); return y && r"));
  await test('Glisser le doigt : jour suivant', async () => {
    const t = (type, x) => a.c('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 500 }] });
    await t('touchStart', 330);
    for (let x = 300; x >= 90; x -= 30) await t('touchMove', x);
    await t('touchEnd');
    await wait(900);
    return a.js("const r = text().includes(\"Revenir à aujourd'hui\"); if (r) await tap('Revenir à'); return r");
  });
  await test('Ramadan et Jumu’a ajoutés', () => a.js("await tap('Paramètres'); els().filter((e) => e.textContent === 'Ajouter')[0].click(); await sleep(600); const r = text().includes('✓ Ajoutés'); await tap('Fermer'); const d = events().find((e) => e.id === 'suhour').recurrence.dates; return r && d.length > 28 && events().some((e) => e.id === 'jumua') && 'Ramadan le ' + d[0]"));
  await test('Jeûnes surérogatoires : ajouter, puis retirer', () => a.js("await tap('Paramètres'); const b = (l) => els().find((e) => e.getAttribute('role') === 'checkbox' && e.textContent.replace('✓ ', '') === l); b('Lundi et jeudi').click(); await sleep(600); b('Jours blancs').click(); await sleep(600); const next = /Prochain jeûne : (.*)/.exec(text())?.[1]; const on = b('Jours blancs').getAttribute('aria-checked'); b('Jours blancs').click(); await sleep(600); const off = b('Jours blancs').getAttribute('aria-checked'); await tap('Fermer'); const ids = events().map((e) => e.id); return on === 'true' && off === 'false' && ids.includes('iftar-lundi-jeudi') && !ids.includes('iftar-blancs') && 'prochain : ' + next"));
  await test('Suivi du jeûne : oui, non, compteur, mois précédent', () => a.js("await tap('Paramètres'); await tap('Suivi du jeûne'); const n = () => Number(/(\\d+) jours? jeûnés? en/.exec(text())?.[1]); const r = (l) => els().find((e) => e.getAttribute('role') === 'radio' && e.textContent.endsWith(l)); const ask = text().includes(\"As-tu jeûné aujourd'hui ?\"); r('Oui').click(); await sleep(400); const one = n(); const yes = r('Oui').getAttribute('aria-checked'); r('Non').click(); await sleep(400); const zero = n(); r('Oui').click(); await tap('Mois précédent'); await sleep(400); els().find((e) => /^5 /.test(e.getAttribute('aria-label') || '')).click(); await sleep(300); r('Oui').click(); await sleep(400); const two = n(); await tap('Fermer'); if (!ask || yes !== 'true' || one !== 1 || zero !== 0) throw new Error([ask, yes, one, zero]); return two + ' jours comptés'"));
  await test('Tout est gardé après fermeture', async () => {
    const before = await a.js('return localStorage["nour.events.v1"]');
    await a.open();
    return (await a.js('return localStorage["nour.events.v1"]')) === before;
  });
  return a.errors;
}

async function syncRun() {
  const a = await device({ before: CITY });
  const b = await device({ before: CITY });
  await Promise.all([a.open(), b.open()]);
  await a.js("await add('Secret A', async () => { await tap('Heure fixe'); await write('Heure','23:50'); }); await sleep(2500)");
  await a.focus();
  const link = await a.js("await tap('Paramètres'); await tap(\"Plus d'options\"); await tap('Mon lien privé'); const l = await navigator.clipboard.readText(); await tap('Fermer'); return l");
  await test('Lien privé copié', () => /#lien=[0-9a-f-]{36}$/.test(link));
  await b.focus();
  await b.js("await add('Secret B')");
  await test('Coller un lien : mauvais texte refusé', () => b.js("await navigator.clipboard.writeText('bonjour'); await tap('Paramètres'); await tap(\"Plus d'options\"); await tap('Coller un lien'); return text().includes(\"Ce n'est pas un lien Nour Planner\")"));
  await b.js(`await navigator.clipboard.writeText(${JSON.stringify(link)}); setTimeout(() => tap('Coller un lien'), 50)`);
  await wait(4500);
  await test('Appareil 2 : reçoit l’agenda et garde le sien', () => b.js("await until(() => ev('Secret A'), 8000); return !!ev('Secret B')"));
  await a.focus();
  await a.open();
  await test('Appareil 1 : reçoit les ajouts du 2', () => a.js("await until(() => ev('Secret B'), 8000); return true"));
  await test('Partager l’app : adresse sans l’agenda', () => a.js("await tap('Paramètres'); await tap('Partager'); const l = await navigator.clipboard.readText(); await tap('Fermer'); return l === location.origin"));
  await test('Calendrier abonné : événement et alertes', () => a.js("const t = await (await fetch('/api/cal/' + localStorage['nour.device.token'] + '.ics')).text(); return t.includes('SUMMARY:Secret A') && t.includes('TRIGGER:-PT10M') && t.includes('TRIGGER:PT0S')"));
  await test('Effacer mes données : téléphone et serveur', async () => {
    const k = await a.js("const k = [localStorage['nour.sync.key'], localStorage['nour.device.token']]; await tap('Paramètres'); await tap(\"Plus d'options\"); setTimeout(() => tap('Effacer mes données'), 50); return k");
    await wait(3500);
    const [d, c] = await Promise.all([fetch(`${URL_APP}/api/data/${k[0]}`), fetch(`${URL_APP}/api/cal/${k[1]}.ics`)]);
    return d.status === 404 && c.status === 404 && (await a.js('return events().length === 0'));
  });
  return [...a.errors, ...b.errors];
}

async function phoneRun() {
  const day = await device({ before: `${CITY};{const R=Date;window.shift=0;window.Date=class extends R{constructor(...a){a.length?super(...a):super(R.now()+window.shift)}static now(){return R.now()+window.shift}}}` });
  const i = await device({ ua: UA.iphone, before: "delete window.PushManager;Object.defineProperty(navigator,'standalone',{value:false})" });
  const d = await device({ ua: UA.android, before: CITY, permission: 'denied' });
  const w = await device({ ua: UA.iphone, before: CITY });
  await Promise.all([day.open(), i.open(), d.open(), w.open()]);
  await test('iPhone dans Safari : étapes d’installation', () => i.js("return text().includes(\"Installe l'app sur ton iPhone\") && text().includes(\"Sur l'écran d'accueil\")"));
  await test('Notifications bloquées : aide proposée', () => d.js("await tap('Paramètres'); return text().includes('Notifications bloquées') && !!find('Voir comment')"));
  await test('Options iPhone cachées sur Android', () => d.js("await tap(\"Plus d'options\"); return !text().includes('Widgets iPhone') && text().includes('Mes appareils')"));
  await w.focus();
  await test('Widget : script copié avec la bonne clé', () => w.js("await tap('Paramètres'); await tap(\"Plus d'options\"); await tap('Copier le script'); const t = await navigator.clipboard.readText(); return t.includes(localStorage['nour.sync.key']) && t.includes('/widget.js')"));
  await test('Widget : le script se télécharge', async () => (await (await fetch(`${URL_APP}/widget.js`)).text()).startsWith('/* nour-widget */'));
  for (const vu of ['iphone', 'android', 'ordinateur'])
    await test(`Guide ${vu} : liens, images et étapes`, async () => {
      await d.open(`/aide?${vu}#bloquees`);
      return d.js(`const seen = (e) => e.getClientRects().length > 0; if (!document.getElementById('bloquees').open) throw new Error('tuto fermé'); document.querySelectorAll('details').forEach((x) => (x.open = true)); for (const x of document.querySelectorAll('.iphone,.android,.ordinateur')) if (seen(x) !== x.classList.contains('${vu}')) throw new Error('mauvais appareil : ' + x.textContent.slice(0, 50)); const bad = [...document.querySelectorAll('a[href^="#"]')].filter(seen).filter((l) => !seen(document.getElementById(l.hash.slice(1)))); if (bad.length) throw new Error('lien mort : ' + bad[0].hash); const im = [...document.images].filter(seen); im.forEach((x) => (x.loading = 'eager')); await until(() => im.every((x) => x.naturalWidth), 15000); if (document.documentElement.scrollWidth > innerWidth) throw new Error('déborde'); return im.length + ' images'`);
    });
  await test('Passage à minuit : le nouveau jour s’affiche', async () => {
    await day.js('shift = 86400000');
    // L'app relit la date toutes les 10 s ; un onglet caché peut attendre une minute.
    for (let i = 0; i < 40; i++) {
      await wait(2000);
      if (await day.js(`return text().includes('${new Date(Date.now() + 864e5).getDate()} ') && !text().includes("Revenir à aujourd'hui")`)) return `${2 * i + 2} s`;
    }
    return false;
  });
  return [day, i, d, w].flatMap((x) => x.errors);
}

/** Noms très longs, avec ou sans espaces, seuls ou jusqu'à quatre à la même heure : la case reste visible et se touche. */
async function longRun() {
  const names = ["Réviser le chapitre trois d'histoire avec mon cousin puis appeler la famille avant de préparer le repas du soir", 'Anticonstitutionnellement'.repeat(4)];
  const list = [];
  [15, 30, 45, 60, 90].forEach((durationMin, i) =>
    [1, 2, 3, 4].forEach((n, j) => {
      for (let k = 0; k < n; k++)
        list.push({ id: `l${i}-${n}-${k}`, title: names[(i + k) % 2], tracked: true, startDate: iso(-1 - j), timing: { type: 'fixed', time: `${String(1 + i * 4).padStart(2, '0')}:00` }, durationMin, recurrence: { kind: 'none' }, reminders: [0] });
    }));
  const a = await device({ before: `${CITY};localStorage['nour.events.v1'] ??= ${JSON.stringify(JSON.stringify(list))}` });
  await a.open();
  // Touche chaque case en son centre, là où le doigt se pose, et vérifie que le rond entier est visible.
  const check = `const bad = []; let n = 0;
    for (const box of [...document.querySelectorAll('[role=checkbox]')].filter((e) => / fait$/.test(e.getAttribute('aria-label')) && e.getClientRects().length)) {
      box.scrollIntoView({ block: 'center' }); await sleep(30); n++;
      const b = (box.firstElementChild ?? box).getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const seen = [[x, y], [x, b.top + 2], [x, b.bottom - 2], [b.left + 2, y], [b.right - 2, y]].every(([p, q]) => box.contains(document.elementFromPoint(p, q)));
      const was = box.getAttribute('aria-checked'); document.elementFromPoint(x, y)?.click(); await sleep(60);
      if (find('Annuler')) await tap('Annuler');
      if (!seen || box.getAttribute('aria-checked') === was) bad.push(Math.round(b.left) + ',' + Math.round(b.top) + ' ' + (box.closest('[aria-label*=" de "]')?.getAttribute('aria-label') ?? '').slice(-60));
    }
    if (bad.length) throw new Error(bad.length + ' cases sur ' + n + ' : ' + bad.join(' | ')); return n + ' cases';`;
  for (const n of [1, 2, 3, 4])
    await test(`Nom très long, ${n} à la même heure : la case se touche`, () => a.js(`await tap('Jour précédent'); ${check}`));
  await test('Nom très long, vue semaine : la case se touche', () => a.js(`await tap('Semaine'); ${check}`));
  return a.errors;
}

async function pushRun() {
  const a = await device({ before: CITY, main: true });
  await a.open();
  await test('Hors connexion : l’app s’ouvre et enregistre', async () => {
    await a.js('await Promise.race([navigator.serviceWorker.ready, sleep(8000)])');
    await a.open();
    await a.c('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await a.open();
    const r = await a.js("await add('Hors ligne'); return !!ev('Hors ligne')");
    await a.c('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await a.open();
    await wait(2500);
    const saved = await a.js("return (await (await fetch('/api/data/' + localStorage['nour.sync.key'])).text()).includes('Hors ligne')");
    if (r && !saved) throw new Error('pas envoyé au retour du réseau');
    return r;
  });
  await test('Notification de test : reçue par le navigateur', () =>
    a.js("await tap('Paramètres'); await until(() => find('Tester'), 15000); await tap('Tester'); await until(() => /Test envoyé|Test impossible/.test(text()), 15000); if (!text().includes('Test envoyé')) throw new Error('envoi refusé'); const reg = await navigator.serviceWorker.ready; for (let i = 0; i < 40; i++) { const l = await reg.getNotifications(); if (l.length) return l[0].body; await sleep(500); } throw new Error('envoyée mais pas reçue en 20 s')"));
  await test('Rappel programmé : envoyé à l’heure', async () => {
    const local = /127\.0\.0\.1|localhost/.test(URL_APP);
    // En ligne : au moins une minute d'avance, pour passer par un réveil du serveur avant l'heure.
    const at = await a.js(`const ahead = ${local ? 70000 : 130000};` + "await tap('Fermer'); const reg = await navigator.serviceWorker.ready; (await reg.getNotifications()).forEach((x) => x.close()); const d = new Date(Date.now() + ahead); d.setSeconds(0, 0); const h = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); await add('Rappel essai', async () => { await tap('Heure fixe'); await write('Heure', h); }); return d.getTime()");
    await wait(Math.max(0, at - Date.now()) + 1500);
    if (local) await fetch(`${URL_APP}/__scheduled?cron=*+*+*+*+*`); // en ligne, Cloudflare le fait chaque minute
    return a.js("const reg = await navigator.serviceWorker.ready; for (let i = 0; i < 60; i++) { const x = (await reg.getNotifications()).find((q) => q.title === 'Rappel essai'); if (x) return x.body; await sleep(500); } throw new Error('pas reçu')").then((b) => `${b}, ${Math.round((Date.now() - at) / 1000)} s après l'heure`);
  });
  return a.errors;
}

const errors = (await Promise.all((process.argv[3] === 'rappels' ? [pushRun()] : [firstRun(), eventsRun(), syncRun(), phoneRun(), pushRun()]).map((p) => p.catch((e) => (ko.push(e.message), console.log('✗ arrêt :', e.message), []))))).flat();
// Seul, après les autres : il occupe trop le navigateur pour tourner en même temps que les notifications.
if (process.argv[3] !== 'rappels') errors.push(...(await longRun().catch((e) => (ko.push(e.message), console.log('✗ arrêt :', e.message), []))));
console.log(`\n${ok} réussis, ${ko.length} ratés${errors.length ? `, ${errors.length} erreurs de page : ${[...new Set(errors)].slice(0, 5).join(' | ')}` : ''}`);
const clean = "const d = (p) => fetch(p, { method: 'DELETE' }); await d('/api/data/' + localStorage['nour.sync.key']); await d('/api/device/' + localStorage['nour.device.token'])";
for (const js of devices) await js(clean).catch((e) => console.log('données d’essai non effacées :', e.message));
send('Browser.close');
await wait(800);
browser.kill();
process.exit(ko.length ? 1 : 0);
