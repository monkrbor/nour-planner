-- Un appareil : ses rappels (JSON triés) et son calendrier abonné. next_at = prochain rappel à envoyer.
CREATE TABLE devices (
  token TEXT PRIMARY KEY,
  sub TEXT,
  endpoint TEXT,
  reminders TEXT NOT NULL,
  next_at INTEGER,
  occurrences TEXT NOT NULL,
  seen INTEGER NOT NULL
);
CREATE INDEX devices_next ON devices (next_at);
CREATE INDEX devices_endpoint ON devices (endpoint);

-- Sauvegarde d'un agenda ; la clé aléatoire fait office de mot de passe.
CREATE TABLE saves (
  key TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  at INTEGER NOT NULL
);
