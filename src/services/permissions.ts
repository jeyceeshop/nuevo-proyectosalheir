export const modules = {
  products: "Productos y existencias",
  inventory: "Consulta de inventario y movimientos",
  orders: "Gestión de pedidos",
  payments: "Confirmación y reversión de pagos",
  quotes: "Cotizaciones comerciales",
  customers: "Directorio de clientes",
  inbox: "Consultas, soporte y solicitudes",
  marketing: "Campañas y cupones",
  finance: "Resumen financiero",
  settings: "Configuración general",
} as const;
export type Permission = keyof typeof modules;
export type Staff = {
  id: string;
  name: string;
  department: string;
  active: boolean;
  owner: boolean;
  administrator?: boolean;
  permissions: Permission[];
  version: number;
};
export type Activity = {
  id: number;
  employee: string | null;
  actor: string;
  created: string;
  module: string;
  record: string;
  action: string;
};
export function fullAccess(person: Staff) {
  return person.active && (person.owner || person.administrator === true);
}
export function can(person: Staff, permission: Permission) {
  return (
    fullAccess(person) ||
    (person.active && person.permissions.includes(permission))
  );
}
