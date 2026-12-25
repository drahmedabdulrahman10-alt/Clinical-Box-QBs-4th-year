// Ensures visitors cached on the legacy autoUpdate bundle upgrade immediately without
// getting stuck in SW waiting state, while redesigned prompt-capable clients receive
// the non-disruptive PWAUpdateBanner prompt.
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        if (!windowClients || windowClients.length === 0) {
          await self.skipWaiting();
          return;
        }
        const checks = await Promise.all(
          windowClients.map(
            (client) =>
              new Promise((resolve) => {
                let settled = false;
                const timer = setTimeout(() => {
                  if (!settled) {
                    settled = true;
                    resolve(false);
                  }
                }, 350);
                try {
                  const channel = new MessageChannel();
                  channel.port1.onmessage = (msg) => {
                    if (!settled) {
                      settled = true;
                      clearTimeout(timer);
                      resolve(Boolean(msg.data && msg.data.type === 'CB_PROMPT_CAPABLE'));
                    }
                  };
                  client.postMessage({ type: 'CB_PING_CAPABLE' }, [channel.port2]);
                } catch {
                  if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve(false);
                  }
                }
              })
          )
        );
        if (!checks.some(Boolean)) {
          await self.skipWaiting();
        }
      } catch {
        await self.skipWaiting();
      }
    })()
  );
});
