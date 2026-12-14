// api/precios.js - Endpoint Serverless en Vercel para gestión de precios de productos Click Agro

const DEFAULT_PRICES = {
  fisica: {
    id: 'fisica',
    nombre: 'Agenda Agro 2027 – Edición Física Anillada',
    precio: 150000,
    cuotasMax: 3,
    etiqueta: 'Envío Gratuito a Domicilio',
    activo: true,
    updatedAt: null,
    updatedBy: 'sistema'
  },
  digital: {
    id: 'digital',
    nombre: 'Agenda Agro 2027 – Edición Digital Editable (PDF)',
    precio: 50000,
    cuotasMax: 2,
    etiqueta: 'Entrega Inmediata · PDF',
    activo: true,
    updatedAt: null,
    updatedBy: 'sistema'
  }
};

global.__CLICKAGRO_PRECIOS_MEMORIA__ = global.__CLICKAGRO_PRECIOS_MEMORIA__ || {
  fisica: { ...DEFAULT_PRICES.fisica },
  digital: { ...DEFAULT_PRICES.digital }
};

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://kigeuajghtzzzyfkljrs.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || 'sb_publishable_Re59yb6lwFXIIJFAFVHUkg_H2iAChlu';
const SELECT_COLUMNS = 'id,nombre,precio,cuotas_max,etiqueta,activo,updated_at,updated_by';

function mapRowToProduct(row, fallbackKey) {
  const base = DEFAULT_PRICES[fallbackKey] || DEFAULT_PRICES.digital;
  const precio = Number(row?.precio);
  const cuotas = parseInt(row?.cuotas_max ?? row?.cuotasMax, 10);
  return {
    id: row?.id || base.id,
    nombre: typeof row?.nombre === 'string' && row.nombre.trim() ? row.nombre.trim() : base.nombre,
    precio: Number.isFinite(precio) && precio > 0 ? Math.round(precio) : base.precio,
    cuotasMax: Number.isInteger(cuotas) && cuotas >= 1 && cuotas <= 24 ? cuotas : base.cuotasMax,
    etiqueta: typeof row?.etiqueta === 'string' ? row.etiqueta.trim() : base.etiqueta,
    activo: row?.activo !== undefined ? Boolean(row.activo) : true,
    updatedAt: row?.updated_at || row?.updatedAt || null,
    updatedBy: row?.updated_by || row?.updatedBy || 'sistema'
  };
}

function validateProductInput(key, input) {
  const base = DEFAULT_PRICES[key];
  if (!input || typeof input !== 'object') {
    return { valid: false, error: `Faltan datos de configuración para el producto "${key}".` };
  }

  const precio = Number(input.precio);
  if (!Number.isFinite(precio) || precio <= 0 || precio > 100000000) {
    return { valid: false, error: `El precio de "${key}" debe ser un número válido mayor a 0.` };
  }

  const cuotasMax = parseInt(input.cuotasMax ?? input.cuotas_max ?? base.cuotasMax, 10);
  if (!Number.isInteger(cuotasMax) || cuotasMax < 1 || cuotasMax > 24) {
    return { valid: false, error: `La cantidad de cuotas de "${key}" debe ser un número entero entre 1 y 24.` };
  }

  const nombre = typeof input.nombre === 'string' && input.nombre.trim()
    ? input.nombre.trim().slice(0, 120)
    : base.nombre;

  const etiqueta = typeof input.etiqueta === 'string'
    ? input.etiqueta.trim().slice(0, 80)
    : base.etiqueta;

  return {
    valid: true,
    value: {
      id: key,
      nombre,
      precio: Math.round(precio),
      cuotasMax,
      etiqueta,
      activo: input.activo !== undefined ? Boolean(input.activo) : true
    }
  };
}

async function querySupabase(endpoint, method = 'GET', body = null) {
  try {
    const url = `${SUPABASE_URL}/rest/v1/${endpoint}`;
    const headers = {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: method === 'POST' ? 'resolution=merge-duplicates,return=representation' : 'return=representation'
    };
    const options = { method, headers };
    if (body !== null) options.body = JSON.stringify(body);

    const resp = await fetch(url, options);
    if (!resp.ok) {
      const errText = await resp.text();
      return { ok: false, status: resp.status, error: errText };
    }
    const json = await resp.json().catch(() => null);
    return { ok: true, status: resp.status, data: json };
  } catch (err) {
    return { ok: false, status: 0, error: err.message };
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    try {
      const result = await querySupabase(`productos_precios?select=${SELECT_COLUMNS}`);
      if (result.ok && Array.isArray(result.data) && result.data.length > 0) {
        const precios = {
          fisica: { ...global.__CLICKAGRO_PRECIOS_MEMORIA__.fisica },
          digital: { ...global.__CLICKAGRO_PRECIOS_MEMORIA__.digital }
        };

        for (const row of result.data) {
          if (row.id === 'fisica') precios.fisica = mapRowToProduct(row, 'fisica');
          if (row.id === 'digital') precios.digital = mapRowToProduct(row, 'digital');
        }

        global.__CLICKAGRO_PRECIOS_MEMORIA__ = precios;

        return res.status(200).json({
          success: true,
          data: precios,
          source: 'supabase',
          error: null
        });
      }

      return res.status(200).json({
        success: true,
        data: global.__CLICKAGRO_PRECIOS_MEMORIA__,
        source: 'memory',
        supabaseReady: false,
        error: null
      });
    } catch (err) {
      console.error('Error en GET /api/precios:', err);
      return res.status(500).json({
        success: false,
        data: null,
        error: 'Error interno al consultar los precios de productos.'
      });
    }
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    try {
      const body = req.body || {};
      const updatedBy = typeof body.updatedBy === 'string' && body.updatedBy.trim()
        ? body.updatedBy.trim().slice(0, 120)
        : 'admin';

      const fisicaCheck = validateProductInput('fisica', body.fisica);
      if (!fisicaCheck.valid) {
        return res.status(400).json({ success: false, data: null, error: fisicaCheck.error });
      }

      const digitalCheck = validateProductInput('digital', body.digital);
      if (!digitalCheck.valid) {
        return res.status(400).json({ success: false, data: null, error: digitalCheck.error });
      }

      const nowIso = new Date().toISOString();
      const normalized = {
        fisica: { ...fisicaCheck.value, updatedAt: nowIso, updatedBy },
        digital: { ...digitalCheck.value, updatedAt: nowIso, updatedBy }
      };

      // Actualizar memoria serverless inmediatamente
      global.__CLICKAGRO_PRECIOS_MEMORIA__ = normalized;

      // Persistir en Supabase PostgreSQL
      const dbRows = [
        {
          id: 'fisica',
          nombre: normalized.fisica.nombre,
          precio: normalized.fisica.precio,
          cuotas_max: normalized.fisica.cuotasMax,
          etiqueta: normalized.fisica.etiqueta,
          activo: normalized.fisica.activo,
          updated_at: nowIso,
          updated_by: updatedBy
        },
        {
          id: 'digital',
          nombre: normalized.digital.nombre,
          precio: normalized.digital.precio,
          cuotas_max: normalized.digital.cuotasMax,
          etiqueta: normalized.digital.etiqueta,
          activo: normalized.digital.activo,
          updated_at: nowIso,
          updated_by: updatedBy
        }
      ];

      const dbResult = await querySupabase('productos_precios?on_conflict=id', 'POST', dbRows);
      const syncedToSupabase = Boolean(dbResult.ok);

      return res.status(200).json({
        success: true,
        data: normalized,
        syncedToSupabase,
        message: syncedToSupabase
          ? 'Precios actualizados y sincronizados en Supabase Cloud.'
          : 'Precios actualizados en memoria del servidor (ejecutá supabase-schema.sql para persistencia en Supabase).',
        error: null
      });
    } catch (err) {
      console.error('Error en POST /api/precios:', err);
      return res.status(500).json({
        success: false,
        data: null,
        error: 'Error interno al guardar los precios de productos.'
      });
    }
  }

  return res.status(405).json({
    success: false,
    data: null,
    error: 'Método no permitido. Use GET, POST o PUT.'
  });
}
