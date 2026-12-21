import { syncKey } from '../data/sync';
import { loaderSource } from './source';

/** Petit script à coller dans Scriptable. Lancé une fois, il ajoute un script par widget (voir scriptable.js). */
export const widgetLoader = () => loaderSource(location.origin, syncKey());
