// Lets the installed app open without the internet. It keeps a copy of the app's own files,
// never the user's data. When online it always asks for the newest version first, so an update
// shows up the next time the app is opened. The saved copy is used only when that fails.
const PREFIX = "treasurers-report-";
const CACHE = PREFIX + "1";
const PAGE = "./";
const FILES = [PAGE, "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
const PATIENCE = 4000; // Milliseconds to wait on a slow connection before using the saved copy.

const addressOf = (file) => new URL(file, self.registration.scope).href;

async function fetchAndKeep(cache, file) {
  const response = await fetch(addressOf(file), { cache: "no-cache" });
  if (response.ok) await cache.put(addressOf(file), response.clone());
  return response;
}

self.addEventListener("install", (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const responses = await Promise.all(FILES.map((file) => fetchAndKeep(cache, file)));
  if (!responses.every((r) => r.ok)) throw new Error("Some of the app's files couldn't be saved.");
  await self.skipWaiting();
})()));

self.addEventListener("activate", (event) => event.waitUntil((async () => {
  // Other apps can share this web address, so only this app's old copies are removed.
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = event.request.url.split(/[?#]/)[0];
  const file = url === addressOf("./index.html") ? PAGE : FILES.find((f) => addressOf(f) === url);
  if (!file) return;

  const opened = caches.open(CACHE);
  const fresh = opened.then((cache) => fetchAndKeep(cache, file));
  event.waitUntil(fresh.catch(() => {})); // Finish saving an update even if the saved copy is shown.
  event.respondWith((async () => {
    const saved = await (await opened).match(addressOf(file));
    if (!saved) return fresh;
    const patience = new Promise((done) => setTimeout(done, PATIENCE));
    const response = await Promise.race([fresh, patience]).catch(() => null);
    return response && response.ok ? response : saved;
  })());
});
