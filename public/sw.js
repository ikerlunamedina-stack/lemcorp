// Service worker mínimo de Pirwa: solo maneja los avisos del sistema (alarma del horario).
// No guarda nada en caché ni intercepta peticiones.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// Al tocar el aviso: vuelve a la pestaña de Pirwa que ya está abierta (o abre el horario)
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const destino = (e.notification.data && e.notification.data.url) || "/horario";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((lista) => {
      const abierta = lista.find((c) => new URL(c.url).origin === self.location.origin);
      if (abierta) {
        abierta.postMessage({ tipo: "pirwa-aviso-tocado", tag: e.notification.tag });
        return abierta.focus();
      }
      return self.clients.openWindow(destino);
    }),
  );
});
