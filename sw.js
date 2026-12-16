const CACHE_NAME = 'collatz-conjecture-v9-googol';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=9',
  './app.js?v=9',
  './worker.js?v=9',
  './manifest.json'
];

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function generateExactCollatzIconPng(size) {
  if (typeof OffscreenCanvas === 'undefined') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
      <rect x="24" y="24" width="464" height="464" rx="110" fill="#192338" stroke="#3b82f6" stroke-width="24"/>
      <line x1="256" y1="135" x2="155" y2="290" stroke="#60a5fa" stroke-width="18"/>
      <line x1="256" y1="135" x2="357" y2="290" stroke="#34d399" stroke-width="18"/>
      <line x1="155" y1="290" x2="357" y2="290" stroke="#cbd5e1" stroke-width="14"/>
      <circle cx="256" cy="135" r="64" fill="#3b82f6"/>
      <text x="256" y="160" font-family="sans-serif" font-weight="800" font-size="72" fill="#ffffff" text-anchor="middle">1</text>
      <circle cx="155" cy="290" r="38" fill="#f59e0b"/>
      <circle cx="357" cy="290" r="38" fill="#10b981"/>
      <text x="256" y="405" font-family="sans-serif" font-weight="800" font-size="38" fill="#ffffff" text-anchor="middle">Collatz Conjecture</text>
    </svg>`;
    return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
  }

  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const s = size / 512;

  ctx.fillStyle = '#09111e';
  ctx.fillRect(0, 0, size, size);

  drawRoundRect(ctx, 28 * s, 28 * s, 456 * s, 456 * s, 108 * s);
  ctx.fillStyle = '#1b263b';
  ctx.fill();
  ctx.lineWidth = 22 * s;
  ctx.strokeStyle = '#3b82f6';
  ctx.stroke();

  const topX = 256 * s, topY = 136 * s;
  const leftX = 156 * s, leftY = 290 * s;
  const rightX = 356 * s, rightY = 290 * s;

  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(topX, topY);
  ctx.lineTo(leftX, leftY);
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 18 * s;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(topX, topY);
  ctx.lineTo(rightX, rightY);
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 18 * s;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(leftX, leftY);
  ctx.lineTo(rightX, rightY);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 14 * s;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(leftX, leftY, 38 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(rightX, rightY, 38 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#10b981';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(topX, topY, 64 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#3b82f6';
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(74 * s)}px sans-serif`;
  ctx.fillText('1', topX, topY + 3 * s);

  ctx.font = `800 ${Math.round(37 * s)}px sans-serif`;
  ctx.fillText('Collatz Conjecture', 256 * s, 404 * s);

  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Response(blob, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=31536000'
    }
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url)));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  if (url.pathname.endsWith('/icon-192.png') || url.pathname.endsWith('/icon-512.png')) {
    const size = url.pathname.endsWith('/icon-512.png') ? 512 : 192;
    event.respondWith(
      (async () => {
        try {
          const direct = await fetch(event.request);
          if (direct && direct.ok) return direct;
        } catch (e) {}
        try {
          const subPath = size === 512 ? './icons/icon-512.png' : './icons/icon-192.png';
          const subRes = await fetch(subPath);
          if (subRes && subRes.ok) return subRes;
        } catch (e) {}
        return generateExactCollatzIconPng(size);
      })()
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((networkRes) => {
        if (networkRes && networkRes.ok && url.origin === self.location.origin) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkRes;
      })
      .catch(() => caches.match(event.request).then((c) => c || caches.match('./index.html')))
  );
});
