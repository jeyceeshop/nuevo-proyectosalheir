import type { Staff, Activity } from "../services/permissions";
export type Fields = Record<string, string>;
export type Product = {
  id: string;
  sku: string;
  mpn: string;
  name: string;
  brand: string;
  category: string;
  sub: string;
  price: number;
  old?: number;
  stock: number;
  warehouse: string;
  inventory: string;
  short: string;
  description: string;
  specs: Fields;
  variants: string[];
  images: string[];
  warranty: string;
  related: string[];
  tags: string[];
  date: string;
  featured?: boolean;
};
export type Line = { id: string; qty: number; variant: string };
export type Totals = {
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  taxRate?: number;
  total: number;
};
export type YappyEnvironment = "sandbox" | "production";
export type YappyStatus = "pending" | "R" | "C" | "X" | "E";
export type Ticket = {
  id: string;
  date: string;
  customer: Fields;
  items: (Line & { name: string; price: number })[];
  totals: Totals;
  stage: number;
  cancelled?: boolean;
  yappy?:
    | { mode?: "directory"; alias: string; reference: string }
    | {
        mode: "button";
        environment: YappyEnvironment;
        reference: string;
        alias?: never;
      };
  yappyStatus?: YappyStatus;
  yappyOrderId?: string;
};
export type Banner = {
  title: string;
  cta: string;
  to: string;
  img: string;
  tag: string;
  active: boolean;
};

export type Message = {
  id: string;
  date: string;
  topic: string;
  text: string;
  email: string;
  closed: boolean;
};
export type ShopConfig = {
  settings: Fields;
  banners: Banner[];
  delivery: string[];
  payments: string[];
};
export type Snapshot = ShopConfig & {
  centCheckout?: boolean;
  yappyEnabled: boolean;
  yappyButton: YappyEnvironment | null;
  products: Product[];
  revision: number;
  user: Fields | null;
  isAdmin: boolean;
  adminExpiresAt: number;
  orders: Ticket[];
  quotes: Ticket[];
  requests: string[];
  couponPercent: number;
};
export type Office = {
  centavo?: boolean;
  database: "Supabase";
  staff: Staff;
  team?: Staff[];
  events?: Activity[];
  finance?: { total: number; count: number };
  users: Fields[];
  orders: Ticket[];
  quotes: Ticket[];
  inbox: Message[];
  moves: string[];
  coupons: Record<string, number>;
};
