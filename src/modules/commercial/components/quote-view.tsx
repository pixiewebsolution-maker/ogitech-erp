import type { QuoteDetail } from "../queries";
import { fmtMoney } from "@/lib/format";
import { cn } from "@/components/ui/primitives";

/** Quotation lines and totals, shared by the client, region and Head Office views. */
export function QuoteLines({ items, q, className }: { items: QuoteDetail["items"]; q: Pick<QuoteDetail["q"], "subtotal" | "vat_amount" | "total" | "vat_rate">; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[640px] text-left text-[14.5px]">
        <thead><tr className="bg-sunken text-ink-2">
          {["#", "Description", "Qty", "Unit price", "Amount"].map((h, i) => <th key={h} scope="col" className={cn("px-6 py-3 text-sm font-medium", i >= 2 && "text-right")}>{h}</th>)}
        </tr></thead>
        <tbody>
          {items.map((l) => (
            <tr key={l.id} className="border-t border-line">
              <td className="px-6 py-3.5 text-ink-3">{l.line_no}</td>
              <td className="px-6 py-3.5"><span className="font-medium text-ink">{l.description}</span>{l.service_code && <span className="code ml-2 text-[12.5px] text-ink-3">{l.service_code}</span>}</td>
              <td className="whitespace-nowrap px-6 py-3.5 text-right">{Number(l.qty)} {l.unit}</td>
              <td className="whitespace-nowrap px-6 py-3.5 text-right">{fmtMoney(l.unit_price, true)}</td>
              <td className="whitespace-nowrap px-6 py-3.5 text-right font-medium">{fmtMoney(l.line_total, true)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-line text-[14.5px]">
          <tr><td colSpan={4} className="px-6 pt-4 text-right text-ink-2">Subtotal</td><td className="whitespace-nowrap px-6 pt-4 text-right">{fmtMoney(q.subtotal, true)}</td></tr>
          <tr><td colSpan={4} className="px-6 pt-1 text-right text-ink-2">VAT {Number(q.vat_rate) * 100}%</td><td className="whitespace-nowrap px-6 pt-1 text-right">{fmtMoney(q.vat_amount, true)}</td></tr>
          <tr><td colSpan={4} className="px-6 pb-4 pt-2 text-right font-semibold text-ink">Total</td><td className="whitespace-nowrap px-6 pb-4 pt-2 text-right text-[17px] font-bold text-ink">{fmtMoney(q.total, true)}</td></tr>
        </tfoot>
      </table>
    </div>
  );
}
