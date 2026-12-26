import type { DynamicToolUIPart } from "ai";
import { rupees } from "./api";

type Any = Record<string, any>;

/** One plain sentence per tool call. The raw input and output stay one click away. */
function describe(name: string, i: Any, o: Any | undefined): string {
  if (o?.error) {
    const verb: Record<string, string> = { add_to_cart: "Dish not added", place_order: "Order not placed", preview_order: "Preview refused" };
    return `${verb[name] ?? "Could not finish"}: ${o.error.message}`;
  }
  switch (name) {
    case "search_restaurants": {
      const f = [i.query, i.cuisine, i.veg_only && "veg", i.jain_only && "Jain", i.max_price && `under ${rupees(i.max_price)}`,
        i.max_eta_minutes && `within ${i.max_eta_minutes} min`, i.min_spice && `spice ${i.min_spice}+`, i.max_spice != null && `spice up to ${i.max_spice}`,
        i.exclude_allergens?.length && `no ${i.exclude_allergens.join(", ")}`].filter(Boolean).join(", ");
      return `Searched ${f || "all restaurants"}${o ? `: ${o.total_restaurants} restaurants${o.exact_match ? "" : ", no exact match"}` : ""}`;
    }
    case "get_menu": return `Read the menu${o ? ` of ${o.restaurant.name}` : ""}`;
    case "add_to_cart": return `${i.quantity === 0 ? "Removed a dish" : "Updated the cart"}${o ? `: ${o.item_count} ${o.item_count === 1 ? "item" : "items"}, ${rupees(o.total)}` : ""}`;
    case "view_cart": return "Looked at the cart";
    case "preview_order": return `Prepared a preview${o ? `: ${rupees(o.cart.total)}` : ""}`;
    case "place_order": return `Placed the order${o ? ` ${o.order_id}` : ""}`;
    case "track_order": return `Checked the order${o ? `: ${o.status.toLowerCase().replaceAll("_", " ")}` : ""}`;
    case "cancel_order": return "Cancelled the order";
    default: return name;
  }
}

export function ToolTrace({ part }: { part: DynamicToolUIPart }) {
  const output = part.state === "output-available" ? (part.output as Any) : undefined;
  const running = part.state === "input-streaming" || part.state === "input-available";
  const failed = part.state === "output-error" || !!output?.error;
  return (
    <details className="text-sm text-muted">
      <summary className="cursor-pointer">
        <span className={failed ? "text-chilli" : running ? "animate-pulse" : ""}>
          {part.state === "output-error" ? `${part.toolName} failed` : describe(part.toolName, (part.input as Any) ?? {}, output)}
          {running && "…"}
        </span>
      </summary>
      <pre className="mt-1 max-h-64 overflow-auto rounded-lg border border-line bg-card p-3 text-xs">
        {part.toolName} {JSON.stringify(part.input, null, 2)}
        {"\n→ "}
        {JSON.stringify(part.state === "output-error" ? part.errorText : output, null, 2)}
      </pre>
    </details>
  );
}
