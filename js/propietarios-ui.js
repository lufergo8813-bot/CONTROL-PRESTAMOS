// Pantalla de propietarios: artículos por comisión, lo que se les debe y los pagos que se les hacen.
import * as S from './store.js';
import * as I from './inventario.js';
import { icon, avatar } from './ui.js';
import { infoInventario } from './excel.js';
import { liquidacionPropietarios } from './propietarios.js';
import { $app, esc, q, qa, money, F, num, toast, modal, confirmar, vacio, abonosDe, persona, etiquetaCuenta } from './comun.js';
import { recibirDePropietario } from './inventario-ui.js';

const datos = () => {
  const liq = liquidacionPropietarios(S.listar('prestamos'), abonosDe, S.listar('pagos_propietarios'));
  const bodega = {};
  for (const x of Object.values(infoInventario())) {
    const p = x.producto; if (!p.propietarioId) continue;
    const b = (bodega[p.propietarioId] = bodega[p.propietarioId] || { unidades: 0, valor: 0, enConsignacion: 0, productos: [], comprados: 0 });
    if (I.esComision(p)) { b.unidades += x.disponible; b.valor += x.disponible * Number(p.precio || 0); b.enConsignacion += x.enConsignacion; if (x.disponible > 0 || x.enConsignacion > 0) b.productos.push(x); }
    else b.comprados += 1;
  }
  const ids = [...new Set([...Object.keys(liq), ...Object.keys(bodega)])];
  const vacioL = { vendido: 0, comision: 0, debido: 0, porCobrar: 0, pagado: 0, pendiente: 0, unidades: 0, detalle: [], pagos: [] };
  return ids.map(id => ({ id, nombre: persona(id).nombre, l: liq[id] || vacioL, b: bodega[id] || { unidades: 0, valor: 0, enConsignacion: 0, productos: [], comprados: 0 } }))
    .sort((a, b) => b.l.pendiente - a.l.pendiente || a.nombre.localeCompare(b.nombre));
};

export function vistaPropietarios() {
  const lista = datos(), sum = f => lista.reduce((s, x) => s + f(x), 0);
  $app.innerHTML = `<a class="volver" href="#/inventario">${icon('atras')}Inventario</a>
    <div class="cabecera"><div><h1>Propietarios</h1><p>Artículos que vendes por comisión: lo que tienes de cada propietario y lo que le debes.</p></div><button class="btn pri" id="recibir">${icon('mas')}Recibir artículos</button></div>
    <div class="mosaico" style="margin-top:0">
      <div class="tile t-rosa"><div class="et">${icon('dinero')}Les debes hoy</div><div class="val">${money(sum(x => Math.max(0, x.l.pendiente)))}</div><small>De ventas ya cobradas</small></div>
      <div class="tile t-durazno"><div class="et">Les deberás</div><div class="val">${money(sum(x => x.l.porCobrar))}</div><small>Cuando los clientes paguen</small></div>
      <div class="tile t-menta"><div class="et">Tus comisiones</div><div class="val">${money(sum(x => x.l.comision))}</div><small>Sobre lo vendido</small></div>
      <div class="tile t-lav"><div class="et">${icon('caja')}Artículos de propietarios</div><div class="val">${sum(x => x.b.unidades)} und.</div><small>${money(sum(x => x.b.valor))} a precio de venta</small></div>
    </div>
    ${lista.length ? `<div class="lista">${lista.map(x => `<button class="fila fila-btn" data-prop="${x.id}">${avatar(x.nombre)}<div class="cuerpo"><div class="t1">${esc(x.nombre)}</div>
      <div class="t2">${[x.b.unidades ? `${x.b.unidades} und. en bodega` : '', x.b.enConsignacion ? `${x.b.enConsignacion} en consignación` : '', x.l.unidades ? `${x.l.unidades} vendidos (${money(x.l.vendido)})` : '', x.b.comprados ? `${x.b.comprados} comprado(s) a esta persona` : ''].filter(Boolean).join(' · ') || 'Sin artículos'}</div></div>
      <div class="lado">${money(Math.max(0, x.l.pendiente))}<small>${x.l.pendiente > 0 ? 'le debes' : x.l.pendiente < 0 ? `pagado de más ${money(-x.l.pendiente)}` : 'al día'}</small></div></button>`).join('')}</div>`
      : `<div class="panel">${vacio('gente', 'Aquí aparecerán las personas que te dejan artículos para vender por comisión. Usa "Recibir artículos" o elige un propietario al crear un producto.')}</div>`}
    <p class="hint">Por comisión, al propietario le corresponde el precio cobrado menos tu comisión. En ventas a cuotas se le debe en proporción a lo que el cliente ya pagó; en consignación, cuando el consignatario paga lo vendido.</p>`;
  q('#recibir').onclick = () => recibirDePropietario(null, vistaPropietarios);
  $app.onclick = e => { const b = e.target.closest('[data-prop]'); if (b) verPropietario(b.dataset.prop); };
}

function verPropietario(id) {
  const x = datos().find(y => y.id === id); if (!x) return;
  const { l, b } = x;
  modal(`<h2>${esc(x.nombre)}</h2>
    <div class="desglose"><div>Vendido<b>${money(l.vendido)}</b></div><div>Tu comisión<b>${money(l.comision)}</b></div><div>Le corresponde (cobrado)<b>${money(l.debido)}</b></div><div>Pagado<b>${money(l.pagado)}</b></div><div class="${l.pendiente > 0 ? 'rojo' : ''}">Le debes<b>${money(Math.max(0, l.pendiente))}</b></div>${l.porCobrar ? `<div>Pendiente de cobro a clientes<b>${money(l.porCobrar)}</b></div>` : ''}</div>
    ${l.pendiente > 0 ? `<div class="acciones"><button class="btn pri" id="pagar">${icon('dinero')}Registrar pago a ${esc(x.nombre.split(' ')[0])}</button></div>` : ''}
    <h3 style="margin:14px 0 6px">Artículos sin vender</h3>
    ${b.productos.length ? `<div class="tabla"><table><thead><tr><th>Artículo</th><th class="num">Bodega</th><th class="num">Consig.</th><th class="num">Precio</th><th class="num">Comisión</th></tr></thead><tbody>${b.productos.map(y => `<tr><td>${esc(y.producto.nombre)}${y.producto.porTalla ? `<div class="muted">${I.tallasDisponibles(y).filter(t => t.disponible > 0).map(t => `${esc(t.talla)}: ${t.disponible}`).join(' · ')}</div>` : ''}</td><td class="num">${y.disponible}</td><td class="num">${y.enConsignacion || ''}</td><td class="num">${money(y.producto.precio)}</td><td class="num">${Number(y.producto.comisionPct || 0)}%</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No tiene artículos pendientes por vender.</p>'}
    <h3 style="margin:14px 0 6px">Vendidos</h3>
    ${l.detalle.length ? `<div class="tabla"><table><thead><tr><th>Fecha</th><th>Artículo</th><th class="num">Vendido</th><th class="num">Le corresponde</th><th class="num">Cobrado</th></tr></thead><tbody>${l.detalle.map(d => `<tr><td>${F(d.fecha)}<div class="muted">${esc(d.codigo || '')}</div></td><td>${esc(d.descripcion)} × ${d.unidades}</td><td class="num">${money(d.valor)}</td><td class="num">${money(d.parte)}</td><td class="num">${Math.round(d.cobrado * 100)}%</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aún no se ha vendido nada.</p>'}
    <h3 style="margin:14px 0 6px">Pagos que le has hecho</h3>
    ${l.pagos.length ? `<div class="lista" style="box-shadow:none;padding:0">${l.pagos.map(pg => `<div class="fila"><div class="cuerpo"><div class="t1">${F(pg.fecha)} · ${money(pg.valor)}</div><div class="t2">${esc([S.obtener('cuentas', pg.cuentaId)?.nombre, pg.nota].filter(Boolean).join(' · '))}</div></div><button class="btn sm ghost" data-delpago="${pg.id}" aria-label="Borrar pago">${icon('borrar')}</button></div>`).join('')}</div>` : '<p class="muted">Sin pagos registrados.</p>'}
    <div class="acciones"><button class="btn ghost" data-cerrar>Cerrar</button></div>`, box => {
    q('#pagar', box)?.addEventListener('click', () => pagar(x));
    qa('[data-delpago]', box).forEach(btn => (btn.onclick = async () => {
      if (!await confirmar('Se borrará este pago al propietario.', 'Borrar')) return verPropietario(id);
      S.borrar('pagos_propietarios', btn.dataset.delpago); toast('Pago borrado'); vistaPropietarios(); verPropietario(id);
    }));
  }, { ancho: true });
}

function pagar(x) {
  const hoy = new Date().toISOString().slice(0, 10);
  modal(`<h2>Pago a ${esc(x.nombre)}</h2><p class="muted" style="margin-top:-6px">Le debes ${money(x.l.pendiente)} por artículos vendidos y cobrados.</p>
    <form id="fpp" novalidate><div class="f2"><div><label for="ppValor">Valor pagado</label><input id="ppValor" type="number" inputmode="decimal" min="0" step="any" value="${x.l.pendiente}"></div>
      <div><label for="ppFecha">Fecha</label><input id="ppFecha" type="date" value="${hoy}" max="${hoy}"></div></div>
      <label for="ppCuenta">¿De qué cuenta salió?</label><select id="ppCuenta"><option value="">Sin especificar</option>${S.listar('cuentas').map(c => `<option value="${c.id}">${esc(etiquetaCuenta(c))}</option>`).join('')}</select>
      <label for="ppNota">Nota</label><input id="ppNota" placeholder="Ej.: transferencia Nequi">
      <div class="acciones"><button class="btn pri">${icon('check')}Guardar pago</button><button type="button" class="btn ghost" data-cerrar>Cancelar</button></div></form>`, (box, cerrar) => {
    q('#fpp', box).onsubmit = ev => {
      ev.preventDefault();
      const valor = num(q('#ppValor', box).value);
      if (!(valor > 0)) return toast('Escribe el valor pagado', true);
      S.guardar('pagos_propietarios', { propietarioId: x.id, fecha: q('#ppFecha', box).value || hoy, valor, cuentaId: q('#ppCuenta', box).value, nota: q('#ppNota', box).value.trim() });
      cerrar(); toast('Pago registrado'); vistaPropietarios(); verPropietario(x.id);
    };
  });
}
