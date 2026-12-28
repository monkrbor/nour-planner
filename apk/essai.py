import re, subprocess, time, sys
def adb(*a): return subprocess.run(['adb', *a], capture_output=True).stdout
def shot(n): open(f'out/{n}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))
def nodes():
    adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml')
    x = adb('shell', 'cat', '/sdcard/u.xml').decode('utf8', 'ignore')
    for m in re.finditer(r'<node [^>]*>', x):
        g = lambda k: re.search(rf' {k}="([^"]*)"', m[0])[1]
        yield g('text') or g('content-desc'), [int(v) for v in re.findall(r'\d+', g('bounds'))]
def tap(label, tries=12, must=True):
    for _ in range(tries):
        for t, b in nodes():
            if re.fullmatch(label, t.replace('&#39;', "'").replace('&apos;', "'")) and b[3] > b[1]:
                adb('shell', 'input', 'tap', str((b[0]+b[2])//2), str((b[1]+b[3])//2)); print('touché :', t, flush=True); time.sleep(3); return True
        time.sleep(2); adb('shell', 'input', 'swipe', '540', '1400', '540', '1300')
    print('ABSENT :', label, [t for t, _ in nodes() if t][:40], flush=True)
    if must: shot('echec'); sys.exit(1)
# Téléphone neuf : les services Google se mettent à jour puis redémarrent, et les messages envoyés pendant ce temps se perdent.
# On attend qu'ils soient connectés sans avoir redémarré depuis 60 s.
debut = stable = time.time(); pid = None
while time.time() - debut < 420:
    p = adb('shell', 'pidof', 'com.google.android.gms.persistent').strip()
    lien = b'connected=mtalk' in adb('shell', 'dumpsys', 'activity', 'service', 'com.google.android.gms/.gcm.GcmService')
    if p != pid or not lien: pid, stable = p, time.time()
    if time.time() - stable > 60: break
    time.sleep(5)
print(f'Services Google stables : {time.time() - stable > 60}, après {time.time() - debut:.0f} s', flush=True)
adb('shell', 'monkey', '-p', 'app.nourplanner', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(20); shot('1-ouverture')
tap('Plus tard'); tap('Paramètres.*'); shot('2-parametres')
tap('Activer'); shot('3-demande'); tap('Allow|Autoriser', 6, False); tap('Allow|Autoriser', 2, False); shot('4-active')
adb('shell', 'cmd', 'statusbar', 'collapse'); time.sleep(1)
tap('Tester'); shot('5-teste')
# Les notifications passent par Google : parfois lentes sur un téléphone virtuel.
for _ in range(30):
    n = adb('shell', 'dumpsys', 'notification', '--noredact').decode('utf8', 'ignore')
    found = [l.strip()[:200] for l in n.splitlines() if re.search(r'NotificationRecord.*(nourplanner|chrome)|Test de rappel|tout fonctionne', l)]
    if any('fonctionne' in l for l in found): break
    time.sleep(2)
print('\n'.join(found), flush=True)
# Traces pour comprendre un échec : versions, autorisations, connexion à Google, journal.
def trace(n, *a): open(f'out/{n}.txt', 'wb').write(adb('shell', *a))
trace('notifications', 'dumpsys', 'notification', '--noredact')
trace('google-push', 'dumpsys', 'activity', 'service', 'com.google.android.gms/.gcm.GcmService')
trace('journal', 'logcat', '-d', '-v', 'time')
for p in ('app.nourplanner', 'com.android.chrome', 'com.google.android.gms'):
    trace(f'paquet-{p}', 'dumpsys', 'package', p)
adb('shell', 'cmd', 'statusbar', 'expand-notifications'); time.sleep(3); shot('6-notification'); adb('shell', 'cmd', 'statusbar', 'collapse'); time.sleep(2)
# Suivi du jeûne : répondre « Oui » pour aujourd'hui, le compteur passe à 1.
tap('Paramètres.*', 4, False)
adb('shell', 'input', 'swipe', '540', '1800', '540', '700'); time.sleep(2)
tap('Suivi du jeûne'); shot('7-suivi'); tap('Non'); tap('Oui'); time.sleep(2); shot('8-suivi-oui')
texts = [t for t, _ in nodes() if t]
fast_ok = any(re.search(r"^1 jour jeûné", t) for t in texts) or any('1' == t for t in texts) and any('jour jeûné' in t for t in texts)
print('SUIVI DU JEÛNE :', fast_ok, [t for t in texts if 'jeûn' in t][:6], flush=True)
ok = any('nourplanner' in l for l in found) and any('fonctionne' in l for l in found)
print('NOTIFICATION AU NOM DE NOUR PLANNER :', ok); sys.exit(0 if ok and fast_ok else 1)
