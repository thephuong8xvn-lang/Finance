// Web Push helpers (Step P3.6)
// Đăng ký service worker + subscribe PushManager bằng VAPID public key.
// Lưu/đọc subscription qua bảng notification_channels (kênh 'web_push').

export const VAPID_PUBLIC_KEY: string = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? ''

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

// VAPID public key (base64url) -> Uint8Array cho applicationServerKey.
function urlBase64ToUint8Array(base64String: string): BufferSource {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const buffer = new ArrayBuffer(raw.length)
  const out = new Uint8Array(buffer)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  return await navigator.serviceWorker.register('/sw.js')
}

// Trả về PushSubscription (JSON-serializable) hoặc null nếu user từ chối quyền.
export async function subscribeWebPush(): Promise<PushSubscriptionJSON | null> {
  if (!pushSupported()) throw new Error('Trình duyệt không hỗ trợ Web Push.')
  if (!VAPID_PUBLIC_KEY) throw new Error('Thiếu VITE_VAPID_PUBLIC_KEY trong cấu hình.')

  const reg = await registerServiceWorker()
  await navigator.serviceWorker.ready

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return null

  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    })
  }
  return sub.toJSON()
}

export async function unsubscribeWebPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) await sub.unsubscribe()
}
