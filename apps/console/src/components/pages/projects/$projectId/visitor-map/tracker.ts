export function visitorTrackingSnippet(endpoint: string, projectId: string) {
  const url = new URL(endpoint + '/visitor-map/visits')
  url.searchParams.set('project', projectId)
  const destination = JSON.stringify(url.href).replace(/</g, '\\u003c')

  return `<script>
(() => {
  const endpoint = ${destination};
  const key = 'appwrite-visit:' + endpoint;
  if (window[key]) return;
  window[key] = true;

  const newVisit = () => ({
    id: Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join(''),
    at: 0
  });
  let visit;
  try { visit = JSON.parse(sessionStorage.getItem(key)); } catch {}

  const report = (visible) => {
    const now = Date.now();
    if (!visit || now - visit.at > 30 * 60 * 1000) visit = newVisit();
    visit.at = now;
    try { sessionStorage.setItem(key, JSON.stringify(visit)); } catch {}
    fetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitId: visit.id, visible })
    }).catch(() => {});
  };

  document.addEventListener('visibilitychange', () => report(!document.hidden));
  window.addEventListener('pagehide', () => report(false));
  window.addEventListener('pageshow', event => {
    if (event.persisted && !document.hidden) report(true);
  });
  setInterval(() => { if (!document.hidden) report(true); }, 15000);
  if (!document.hidden) report(true);
})();
</script>`
}
