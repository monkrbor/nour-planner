import { syncKey } from '../data/sync';

/**
 * Petit script à coller dans Scriptable. Il télécharge le vrai script (widget.js) et le garde :
 * les widgets se mettent à jour avec l'app et marchent sans réseau. Contient la clé des appareils liés, donc secret.
 */
export const widgetLoader = () => `// Nour Planner : widgets. Ne partage pas ce script, il donne accès à tes événements.
const url = ${JSON.stringify(location.origin)};
const key = ${JSON.stringify(syncKey())};
const fm = FileManager.local();
const file = fm.joinPath(fm.documentsDirectory(), "nour-planner-widget.js");
try {
  const req = new Request(url + "/widget.js");
  req.timeoutInterval = 8;
  const code = await req.loadString();
  if (req.response.statusCode === 200 && code.startsWith("/* nour-widget */")) fm.writeString(file, code);
} catch (e) {}
await importModule(file).run({ url, key });
Script.complete();
`;
