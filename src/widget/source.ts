/**
 * Texte d'un script Scriptable : il télécharge le vrai script (widget.js), le garde pour marcher sans réseau, puis le lance.
 * `kind` fixe le widget affiché (« priere »…) ; sans lui, c'est le mot écrit dans « Parameter » qui choisit.
 * Contient la clé des appareils liés, donc secret.
 */
export const loaderSource = (url: string, key: string, kind?: string) => `// Nour Planner : widgets. Ne partage pas ce script, il donne accès à tes événements.
const url = ${JSON.stringify(url)};
const key = ${JSON.stringify(key)};
const fm = FileManager.local();
const file = fm.joinPath(fm.documentsDirectory(), "nour-planner-widget.js");
try {
  const req = new Request(url + "/widget.js");
  req.timeoutInterval = 8;
  const code = await req.loadString();
  if (req.response.statusCode === 200 && code.startsWith("/* nour-widget */")) fm.writeString(file, code);
} catch (e) {}
await importModule(file).run({ url, key${kind ? `, kind: ${JSON.stringify(kind)}` : ''} });
Script.complete();
`;
