import { payments } from "../config/shop";
export const simulate = (method: string, total: number) =>
  payments.includes(method) && Number.isFinite(total) && total > 0;
