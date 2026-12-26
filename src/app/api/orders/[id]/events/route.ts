import { trackOrder } from "@/lib/commerce/orders";
import { requireUser, route } from "@/lib/http";

export const maxDuration = 300;

/** Server-sent events: one message per status change, closed once the order is finished. */
export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireUser(req);
  const { id } = await params;
  await trackOrder(user, id); // a missing order is a 404, not an empty stream
  const encoder = new TextEncoder();
  let stop = false;
  const stream = new ReadableStream({
    async start(controller) {
      let last = "";
      try {
        while (!stop && !req.signal.aborted) {
          const order = await trackOrder(user, id);
          if (order.status !== last) controller.enqueue(encoder.encode(`data: ${JSON.stringify(order)}\n\n`));
          else controller.enqueue(encoder.encode(": ping\n\n"));
          last = order.status;
          if (last === "DELIVERED" || last === "CANCELLED") break;
          await new Promise((r) => setTimeout(r, 1500));
        }
        controller.close();
      } catch {
        // The client went away; EventSource reconnects by itself if it still cares.
      }
    },
    cancel() {
      stop = true;
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
});
