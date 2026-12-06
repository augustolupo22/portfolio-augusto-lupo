// Detalle de una licencia de Playlayer para mostrar dentro de la app:
// próxima renovación de la suscripción y PCs donde está activada.
//
// La API pública de claves de Polar no da esos datos; esta función los lee con un token de la
// organización (POLAR_TOKEN, variable de entorno de Vercel con permisos license_keys:read y
// subscriptions:read). Solo responde a quien tiene la clave: primero la valida con la API pública.
const API = process.env.POLAR_API || 'https://api.polar.sh';

const polar = async (path, init = {}) => {
  const res = await fetch(API + path, {
    ...init,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(10000),
  });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { status: res.status, body };
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Usá POST.' });
  const token = process.env.POLAR_TOKEN;
  if (!token) return res.status(503).json({ ok: false, error: 'La tienda todavía no tiene activada la consulta de cuenta.' });

  const { key, organization_id: org } = req.body || {};
  if (typeof key !== 'string' || !/^[A-Za-z0-9-]{8,80}$/.test(key) || typeof org !== 'string' || !/^[0-9a-f-]{36}$/i.test(org)) {
    return res.status(400).json({ ok: false, error: 'Datos incompletos.' });
  }
  if (process.env.POLAR_ORG && org !== process.env.POLAR_ORG) return res.status(403).json({ ok: false, error: 'Esa clave no es de esta tienda.' });

  try {
    // 1) La clave existe y es de la organización (API pública, sin token)
    const v = await polar('/v1/customer-portal/license-keys/validate', { method: 'POST', body: JSON.stringify({ key, organization_id: org }) });
    // Polar responde 404 también si la clave venció, se revocó o se dio de baja
    if (v.status === 404) return res.status(404).json({ ok: false, error: 'La clave no está vigente: venció, se canceló la suscripción o se dio de baja. Renovala desde tu cuenta en la tienda.' });
    if (v.status !== 200 && v.status !== 403) return res.status(502).json({ ok: false, error: 'La tienda no respondió.' });
    const lkId = v.body && (v.body.id || (v.body.license_key && v.body.license_key.id));

    const auth = { headers: { Authorization: `Bearer ${token}` } };
    // 2) La clave con sus activaciones (PCs)
    const lk = lkId ? await polar(`/v1/license-keys/${lkId}`, auth) : { status: 404, body: null };
    if (lk.status !== 200 || !lk.body) return res.status(502).json({ ok: false, error: 'No se pudo leer la licencia en la tienda.' });
    if (lk.body.organization_id && lk.body.organization_id !== org) return res.status(403).json({ ok: false, error: 'Esa clave no es de esta tienda.' });

    // 3) La suscripción del cliente: la vigente (o la última), para la fecha de renovación
    let sub = null;
    if (lk.body.customer_id) {
      const q = new URLSearchParams({ organization_id: org, customer_id: lk.body.customer_id, limit: '20', sorting: '-started_at' });
      const s = await polar(`/v1/subscriptions/?${q}`, auth);
      const items = (s.body && s.body.items) || [];
      sub = items.find((x) => x.status === 'active' || x.status === 'trialing') || items[0] || null;
    }

    return res.status(200).json({
      ok: true,
      status: sub ? sub.status : (lk.body.status || ''),
      product: sub && sub.product ? sub.product.name : '',
      renewsAt: sub && !sub.ended_at ? sub.current_period_end : null,
      cancelAtPeriodEnd: !!(sub && sub.cancel_at_period_end),
      expiresAt: lk.body.expires_at || null,
      limit: lk.body.limit_activations || null,
      activations: (lk.body.activations || []).map((a) => ({
        id: a.id,
        label: a.label,
        host: a.meta && typeof a.meta.host === 'string' ? a.meta.host : '',
        created_at: a.created_at,
      })),
    });
  } catch {
    return res.status(502).json({ ok: false, error: 'La tienda no respondió.' });
  }
}
