// 把 expo web export 的 dist/ 變成可安裝的 PWA：加入 manifest、iOS meta 與 service worker
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;
const BASE = '/skyglow/';

const manifest = {
  name: '天際 SkyGlow',
  short_name: 'SkyGlow',
  description: '預測哪裡、什麼時候能看到好看的日出與夕陽',
  lang: 'zh-Hant-TW',
  start_url: BASE,
  scope: BASE,
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#0F0E18',
  theme_color: '#1F2257',
  icons: [
    { src: BASE + 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
    { src: BASE + 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
  ],
};
writeFileSync(join(DIST, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

// 預先快取 app 殼（JS、圖示），天氣資料走網路優先
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (!/\.(map|json)$/.test(f) || f === 'manifest.webmanifest') files.push(BASE + relative(DIST, p));
  }
})(DIST);
const version = Date.now().toString(36);
const sw = `const CACHE='skyglow-${version}';
const SHELL=${JSON.stringify([BASE, ...files.filter((f) => !f.endsWith('sw.js'))])};
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET')return;
  if(u.origin===location.origin&&!u.pathname.endsWith('data.json')){
    e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).catch(()=>caches.match('${BASE}'))));
    return;
  }
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request)));
});
`;
writeFileSync(join(DIST, 'sw.js'), sw);

let html = readFileSync(join(DIST, 'index.html'), 'utf8');
html = html.replace('<html lang="en">', '<html lang="zh-Hant-TW">');
html = html.replace('content="width=device-width, initial-scale=1, shrink-to-fit=no"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"');
const head = `
<link rel="manifest" href="${BASE}manifest.webmanifest">
<link rel="apple-touch-icon" href="${BASE}apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="SkyGlow">
<meta name="description" content="${manifest.description}">
<style>html,body{background:#0F0E18}</style>
<script>if('serviceWorker' in navigator){addEventListener('load',()=>navigator.serviceWorker.register('${BASE}sw.js',{scope:'${BASE}'}))}</script>
`;
html = html.replace('</head>', head + '</head>');
writeFileSync(join(DIST, 'index.html'), html);
console.log(`PWA ready: ${files.length} files cached`);
