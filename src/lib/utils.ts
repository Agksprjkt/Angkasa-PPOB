export { cn } from "cn"

export function formatRupiah(amount: number): string {
  return "Rp " + amount.toLocaleString("id-ID");
}
