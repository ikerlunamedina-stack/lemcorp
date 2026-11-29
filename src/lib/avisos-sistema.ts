// Avisos del sistema operativo (la notificación que sale en la esquina de Windows o arriba en el celular).
// Sirven para la alarma del horario cuando estás en otra ventana, otro programa o con el navegador minimizado.
// Requisito: el navegador abierto con una pestaña de Pirwa (aunque esté en segundo plano). Con el navegador
// cerrado del todo haría falta un servidor de notificaciones push (no está hecho).

export type PermisoAvisos = "granted" | "denied" | "default" | "no-soportado";

export function permisoAvisos(): PermisoAvisos {
  if (typeof window === "undefined" || !("Notification" in window)) return "no-soportado";
  return Notification.permission;
}

let registro: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registra el service worker de avisos (una sola vez). En celulares es obligatorio para mostrar avisos. */
export function registrarServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  if (!registro) registro = navigator.serviceWorker.register("/sw.js").catch(() => null);
  return registro;
}

const oyentes = new Set<() => void>();
/** Para useSyncExternalStore: avisa cuando cambia el permiso (al pedirlo o al volver a la ventana). */
export function suscribirPermisoAvisos(cb: () => void): () => void {
  oyentes.add(cb);
  window.addEventListener("focus", cb);
  return () => { oyentes.delete(cb); window.removeEventListener("focus", cb); };
}

/** Pide permiso para avisos del sistema. Debe llamarse desde un clic del usuario. */
export async function pedirPermisoAvisos(): Promise<PermisoAvisos> {
  if (permisoAvisos() === "no-soportado") return "no-soportado";
  await registrarServiceWorker();
  let r: PermisoAvisos;
  try {
    r = await Notification.requestPermission();
  } catch {
    r = permisoAvisos();
  }
  oyentes.forEach((cb) => cb());
  return r;
}

/** Muestra un aviso del sistema. Devuelve true si se mostró. */
export async function mostrarAvisoSistema(a: { titulo: string; cuerpo: string; tag: string; url?: string }): Promise<boolean> {
  if (permisoAvisos() !== "granted") return false;
  const opciones: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body: a.cuerpo,
    tag: a.tag,
    icon: "/pirwa-aviso.png",
    badge: "/pirwa-aviso.png",
    requireInteraction: true, // se queda hasta que la persona lo cierre (no desaparece a los pocos segundos)
    renotify: true,
    vibrate: [300, 150, 300, 150, 600],
    data: { url: a.url ?? "/horario" },
  };
  try {
    const reg = await registrarServiceWorker();
    if (reg) {
      await reg.showNotification(a.titulo, opciones);
      return true;
    }
    const n = new Notification(a.titulo, opciones);
    n.onclick = () => { window.focus(); n.close(); };
    return true;
  } catch {
    return false;
  }
}

/** Cierra el aviso del sistema con ese tag (cuando se detiene la alarma dentro de Pirwa). */
export async function cerrarAvisoSistema(tag: string): Promise<void> {
  try {
    const reg = await registrarServiceWorker();
    const lista = reg ? await reg.getNotifications({ tag }) : [];
    lista.forEach((n) => n.close());
  } catch { /* nada que cerrar */ }
}
