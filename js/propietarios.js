// Propietarios de artículos por comisión: cuánto se les debe y cuánto se les ha pagado (cálculos puros).

const vivos = l => (l || []).filter(x => !x.deleted);

/**
 * Lo que se le debe a cada propietario por artículos vendidos por comisión.
 * - Venta directa: se le debe su parte (precio neto × (1 − comisión)) en proporción a lo que el cliente ya pagó.
 * - Consignación: se le debe su parte de lo que el consignatario pagó como vendido.
 * docs: préstamos (usa clase 'venta' y 'consignacion'); pagos: registros de pagos a propietarios.
 * Devuelve { [propietarioId]: { vendido, comision, debido, porCobrar, pagado, pendiente, unidades, detalle[] } }
 */
export function liquidacionPropietarios(docs, abonosDe, pagos = []) {
  const r = {};
  const de = id => (r[id] = r[id] || { vendido: 0, comision: 0, debido: 0, porCobrar: 0, pagado: 0, pendiente: 0, unidades: 0, detalle: [], pagos: [] });
  for (const p of vivos(docs)) {
    if (p.clase !== 'venta' && p.clase !== 'consignacion') continue;
    const items = p.productos || [];
    if (!items.some(it => it.modalidad === 'comision' && it.propietarioId)) continue;
    const movs = vivos(abonosDe(p.id));
    const dev = {};
    for (const a of movs) if (a.tipo === 'devolucion') for (const d of a.detalle || []) dev[d.i] = (dev[d.i] || 0) + Number(d.cantidad || 0);
    if (p.clase === 'venta') {
      const f = Number(p.subtotal) > 0 ? Number(p.total) / Number(p.subtotal) : 1;
      const devValor = movs.filter(a => a.tipo === 'devolucion').reduce((s, a) => s + Number(a.valor || 0), 0);
      const cobrado = movs.filter(a => a.tipo !== 'devolucion').reduce((s, a) => s + Number(a.valor || 0), 0);
      const neto = Number(p.total || 0) - devValor;
      const frac = neto > 0 ? Math.min(1, cobrado / neto) : 0;
      items.forEach((it, i) => {
        if (it.modalidad !== 'comision' || !it.propietarioId) return;
        const u = Number(it.cantidad || 0) - (dev[i] || 0); if (u <= 0) return;
        const valor = u * Number(it.valorUnitario || 0) * f, parte = valor * (1 - Number(it.comisionPct || 0) / 100);
        const x = de(it.propietarioId);
        x.vendido += valor; x.comision += valor - parte; x.debido += parte * frac; x.porCobrar += parte * (1 - frac); x.unidades += u;
        x.detalle.push({ fecha: p.fecha, codigo: p.codigo, prestamoId: p.id, descripcion: it.descripcion, unidades: u, valor, parte, debido: parte * frac, cobrado: frac });
      });
    } else {
      for (const a of movs) {
        if (a.tipo === 'devolucion') continue;
        for (const d of a.detalle || []) {
          const it = items[d.i]; if (!it || it.modalidad !== 'comision' || !it.propietarioId) continue;
          const u = Number(d.cantidad || 0), valor = u * Number(it.valorUnitario || 0), parte = valor * (1 - Number(it.comisionPct || 0) / 100);
          const x = de(it.propietarioId);
          x.vendido += valor; x.comision += valor - parte; x.debido += parte; x.unidades += u;
          x.detalle.push({ fecha: a.fecha, codigo: p.codigo, prestamoId: p.id, descripcion: it.descripcion, unidades: u, valor, parte, debido: parte, cobrado: 1 });
        }
      }
    }
  }
  for (const pg of vivos(pagos)) { const x = de(pg.propietarioId); x.pagado += Number(pg.valor || 0); x.pagos.push(pg); }
  const r2 = v => Math.round(v * 100) / 100;
  for (const x of Object.values(r)) {
    for (const k of ['vendido', 'comision', 'debido', 'porCobrar', 'pagado']) x[k] = r2(x[k]);
    x.pendiente = r2(x.debido - x.pagado);
    x.detalle.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    x.pagos.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  }
  return r;
}
