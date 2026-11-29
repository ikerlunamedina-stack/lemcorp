// Solicitud de reabastecimiento para el almacén de un técnico (la hace el técnico desde su stock, o logística por él).
// Se guarda como una transferencia "Consignación entregada" (zona → técnico) con esta marca en "Nº de pedido".
// Sin columnas nuevas en la base: la marca basta para reconocerla. ("PEDIDO DEL TÉCNICO" = marca de las primeras pruebas.)
export const MARCA_PEDIDO_TECNICO = "SOLICITUD DE REABASTECIMIENTO";
const MARCAS = [MARCA_PEDIDO_TECNICO, "PEDIDO DEL TÉCNICO"];

export const esPedidoTecnico = (d: { numeroPedido?: string | null } | null | undefined) => !!d?.numeroPedido && MARCAS.includes(d.numeroPedido);
