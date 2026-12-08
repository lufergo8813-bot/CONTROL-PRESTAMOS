// TRM oficial (Superintendencia Financiera) desde datos abiertos del Gobierno de Colombia.
const URL_TRM = 'https://www.datos.gov.co/resource/32sa-8pi3.json';
const cache = {};

/** TRM vigente en una fecha (AAAA-MM-DD). Lanza error si no hay internet o el servicio no responde. */
export async function trmDe(fecha) {
  if (cache[fecha]) return cache[fecha];
  const q = new URLSearchParams({ $where: `vigenciadesde <= '${fecha}T00:00:00.000'`, $order: 'vigenciadesde DESC', $limit: '1' });
  const r = await fetch(`${URL_TRM}?${q}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('El servicio de la TRM no respondió');
  const j = await r.json();
  const v = Number(j?.[0]?.valor);
  if (!(v > 0)) throw new Error('No se encontró la TRM de esa fecha');
  return (cache[fecha] = v);
}
