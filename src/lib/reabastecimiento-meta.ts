// Pedido de reabastecimiento hecho por el propio técnico desde su celular.
// Se guarda como una transferencia "Consignación entregada" (zona → técnico) con esta marca en "Nº de pedido".
// Sin columnas nuevas en la base: la marca basta para reconocerlo.
export const MARCA_PEDIDO_TECNICO = "PEDIDO DEL TÉCNICO";

export const esPedidoTecnico = (d: { numeroPedido?: string | null } | null | undefined) => d?.numeroPedido === MARCA_PEDIDO_TECNICO;
