// Service Worker — VIET-TRADER Web Push (Step P3.6)
// Nhận push từ Edge Function dispatch-alerts và hiển thị notification.
// Payload (JSON): { title, body, url }

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch (_e) {
    data = { title: 'VIET-TRADER', body: event.data ? event.data.text() : '' }
  }
  const title = data.title || '🔔 Cảnh báo VIET-TRADER'
  const options = {
    body: data.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    data: { url: data.url || '/alerts' },
    tag: 'viet-trader-alert',
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = (event.notification.data && event.notification.data.url) || '/alerts'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Nếu đã có tab mở -> focus + điều hướng; ngược lại mở tab mới.
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus()
          if ('navigate' in client) client.navigate(targetUrl)
          return
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl)
    })
  )
})
