const STAGES = ['html', 'hydrated', 'assets', 'exit'];
const LOAD_ID = /^[A-Za-z0-9-]{8,64}$/;
const SIGNALS = ['webdriver', 'headless', 'both'];

type BeaconEnv = { secret?: string; measurementId?: string; deployEnv?: string };
type BeaconDeps = { env: BeaconEnv; fetchImpl?: typeof fetch; log?: (line: string) => void };

/** The browser's product and major version, e.g. HeadlessChrome/131 or Firefox/133: which tool drives a script. */
export function browserFamily(userAgent: string): string {
  // Most specific first: Edge and Opera also name Chrome, and Chrome also names Safari.
  for (const name of ['HeadlessChrome', 'Edg', 'OPR', 'Firefox', 'Chrome']) {
    const match = new RegExp(`${name}/(\\d+)`).exec(userAgent);
    if (match) return `${name}/${match[1]}`;
  }
  const safari = /Version\/(\d+).*Safari\//.exec(userAgent);
  return safari ? `Safari/${safari[1]}` : 'other';
}

export function osFamily(userAgent: string): string {
  if (/Android/.test(userAgent)) return 'Android';
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'iOS';
  if (/Windows/.test(userAgent)) return 'Windows';
  if (/Mac OS X|Macintosh/.test(userAgent)) return 'Macintosh';
  if (/CrOS/.test(userAgent)) return 'Chrome OS';
  if (/Linux/.test(userAgent)) return 'Linux';
  return 'other';
}

type Parsed =
  | { name: 'load_abandon'; params: Record<string, string | number> }
  | { name: 'automation_visit'; signal: string; params: Record<string, string> };

function parse(body: Record<string, unknown>, request: Request): Parsed | null {
  if (body.e === 'load_abandon') {
    if (typeof body.stage !== 'string' || !STAGES.includes(body.stage)) return null;
    return {
      name: 'load_abandon',
      params: {
        stage: body.stage,
        load_ms: typeof body.ms === 'number' && Number.isFinite(body.ms) ? Math.max(0, Math.round(body.ms)) : 0,
        layout: body.layout === 'mobile' ? 'mobile' : 'desktop',
        conn: typeof body.conn === 'string' ? body.conn.slice(0, 8) : '',
        // Which page was left: the weekly report counts the 3D pages apart from news and podcast pages.
        ...(typeof body.path === 'string' && body.path.startsWith('/') ? { page_path: body.path.slice(0, 200) } : {}),
        // The page load's anonymous id, also on its tracked events: a visitor who switched away (this beacon) and came
        // back to a finished load is counted once, by the load's last event.
        ...(typeof body.lid === 'string' && LOAD_ID.test(body.lid) ? { page_load_id: body.lid } : {}),
      },
    };
  }
  if (body.e === 'automation_visit') {
    if (typeof body.sig !== 'string' || !SIGNALS.includes(body.sig)) return null;
    if (typeof body.path !== 'string' || !body.path.startsWith('/')) return null;
    const userAgent = request.headers.get('user-agent') ?? '';
    const country = request.headers.get('x-vercel-ip-country') ?? '';
    return {
      name: 'automation_visit',
      signal: body.sig,
      params: {
        automation_signal: body.sig,
        page_path: body.path.slice(0, 200),
        browser: browserFamily(userAgent),
        os: osFamily(userAgent),
        ip_country: /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : '',
      },
    };
  }
  return null;
}

/**
 * Cookieless beacons from the head script (src/lib/analytics/head-script.ts), validated, logged as one structured
 * line with no identifier and, when GA_MP_API_SECRET is set (the secret src/proxy.ts uses for crawler visits; Vercel
 * Production has it), forwarded to GA4 through the Measurement Protocol:
 * - load_abandon (DATA-06): a visitor hid or left the page before it was shown. A throw-away client id each time; the
 *   page load's own id (page_load_id) when the beacon carries one.
 * - automation_visit: a browser driven by a script (navigator.webdriver or a headless user agent) opened a page. It
 *   gets no tag, so it is never a visitor; this counts it apart, with the browser and OS from its User-Agent and the
 *   country from Vercel's header. One fixed client id per signal, as for crawlers, so scripts never add "users".
 *   Forwarded from production deployments only, so test runs against local builds and previews stay out of GA.
 */
export async function handleBeacon(request: Request, { env, fetchImpl = fetch, log = console.info }: BeaconDeps) {
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 512) return new Response(null, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const event = body && typeof body === 'object' ? parse(body, request) : null;
  if (!event) return new Response(null, { status: 400 });
  log(JSON.stringify({ route: 't', e: event.name, ...event.params }));

  const forward = env.secret && env.measurementId && (event.name === 'load_abandon' || env.deployEnv === 'production');
  if (forward) {
    const url = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(env.measurementId!)}&api_secret=${encodeURIComponent(env.secret!)}`;
    const clientId =
      event.name === 'automation_visit' ? `automation.${event.signal}` : `${Date.now()}.${Math.floor(Math.random() * 1e9)}`;
    await fetchImpl(url, {
      method: 'POST',
      body: JSON.stringify({
        client_id: clientId,
        non_personalized_ads: true,
        events: [{ name: event.name, params: event.params }],
      }),
    }).catch(() => undefined);
  }
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
