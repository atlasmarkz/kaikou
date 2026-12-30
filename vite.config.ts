import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';

/** Writes sw.js with the list of built files, so the site works offline after the first visit. */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build',
  generateBundle(_, bundle) {
    const all = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
    const id = createHash('sha1').update(all.join()).digest('hex').slice(0, 10);
    // languages, extra font files and recordings are cached when first used; recordings outlive new versions
    const core = all.filter((f) => !/lang-|compare-|\.woff2$/.test(f) || /\/latin-(?!ext-|vi-)/.test(f));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='kaikou-${id}',A='kaikou-audio-3';const CORE=${JSON.stringify(['./', ...core.filter((f) => f !== 'index.html')])};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('kaikou-')&&k!==V&&k!==A)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin)return;
if(r.mode==='navigate'){e.respondWith(fetch(r).then(x=>{if(x.ok){const c=x.clone();caches.open(V).then(k=>k.put('./',c))}return x}).catch(()=>caches.match('./')));return}
e.respondWith(caches.match(r).then(h=>h||fetch(r).then(x=>{if(x.ok){const c=x.clone();caches.open(u.pathname.includes('/audio/')?A:V).then(k=>k.put(r,c))}return x})))});` });
  },
});
export default defineConfig({
  base: './',
  plugins: [react(), offline()],
  build: { target: 'es2022', rollupOptions: { output: { chunkFileNames: (c) => (c.facadeModuleId?.includes('/generated/lang/') ? 'assets/lang-[name]-[hash].js' : 'assets/[name]-[hash].js') } } },
});
