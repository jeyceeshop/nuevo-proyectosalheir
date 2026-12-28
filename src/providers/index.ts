import type { Product, Ticket } from "../types";
export interface WooCommerceProvider {
  catalog(): Promise<Product[]>;
  submit(order: Ticket): Promise<string>;
}
export interface IntcomexProvider {
  inventory(category: string): Promise<Product[]>;
}
export interface PaymentProvider {
  start(
    orderId: string,
    channel: "Yappy" | "BAC",
  ): Promise<{ redirect: string }>;
}
