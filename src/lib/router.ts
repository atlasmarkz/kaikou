import { useSyncExternalStore } from 'react';
const read = () => location.hash.replace(/^#\/?/, '');
const sub = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
export const useRoute = () => useSyncExternalStore(sub, read).split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);
export const go = (path: string) => { location.hash = '/' + path; };
export const href = (path: string) => '#/' + path;
