// Never cache responses containing account data or evidence.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
function decisionRoute(key) {
  const id = /^decision:([a-f0-9-]{36})$/i.exec(key)?.[1]
  if (id) return 'decision/' + id
  if (typeof key === 'string' && /^[a-zA-Z0-9:_-]{1,250}$/.test(key) && key.includes(':')) return 'alert/' + key
}
self.addEventListener('push', event => {
  const payload = event.data?.json() || {}
  const route = decisionRoute(payload.key) ||
    (/review|Friends/.test(payload.message || '') ? 'reviews' : 'today')
  event.waitUntil(self.registration.showNotification('Commit', {
    body: payload.message || 'You have an update.', tag: payload.key,
    icon: '/commit-192.png', data: route
  }).then(async () => {
    // A display acknowledgement, never a read receipt or an account credential.
    if (/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(payload.server) &&
        /^[a-f0-9-]{36}$/i.test(payload.receipt)) {
      await fetch(payload.server + '/functions/v1/commit?displayed=' + payload.receipt,
        { method: 'POST', credentials: 'omit', redirect: 'error' }).catch(() => {})
    }
  }))
})
self.addEventListener('notificationclick', event => {
  const n = event.notification
  n.close()
  const route = decisionRoute(n.tag) || (n.data === 'reviews' ? 'reviews' : 'today')
  const target = new URL('/#' + route, self.location.origin)
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({type:'window', includeUncontrolled:true})
    const tab = tabs.find(t => new URL(t.url).pathname === '/' && !new URL(t.url).search)
    if (tab) {
      try {
        const opened = await tab.navigate(target.href)
        if (opened) { await opened.focus(); return }
      } catch { /* The window may have closed while switching apps. */ }
    }
    await self.clients.openWindow(target.href)
  })())
})
