// Tipos compartidos de las pantallas de stock (Centros de Distribución).
export interface AlmacenResumen {
  id: string; nombre: string; codigo: string | null; tipo: string; padreId: string | null; esContrata: boolean;
  obra: { id: string; nombre: string }; padre: { id: string; nombre: string } | null; persona: { nombre: string } | null;
  items: number; unidades: number;
}
