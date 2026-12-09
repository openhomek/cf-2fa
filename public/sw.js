const CACHE='cf2fa-shell-BUILD_VERSION';
const ASSETS=['/','/app.js','/style.css','/manifest.webmanifest','/icon.svg'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('cf2fa-shell-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api')||url.search)return;
 if(event.request.mode==='navigate'){event.respondWith((async()=>{try{const r=await fetch(event.request);if(r.ok)return r;if(r.status<500)return r;}catch{}return (await (await caches.open(CACHE)).match('/'))||Response.error();})());return;}
 if(ASSETS.includes(url.pathname))event.respondWith((async()=>{const cached=await (await caches.open(CACHE)).match(url.pathname);return cached||fetch(event.request);})());
});
