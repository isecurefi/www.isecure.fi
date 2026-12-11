import { dependencies } from "./aws.mjs";
import { createWorker } from "./service.mjs";
let work;
export function queueHandler(run) {
  return async (event) => {
    const batchItemFailures = [];
    for (const item of event.Records || []) {
      try {
        await run(JSON.parse(item.body).orderId);
      } catch {
        console.error(
          JSON.stringify({
            event: "invoice_job_failed",
            code: "INVOICE_DELIVERY_ATTENTION",
            messageId: item.messageId,
          }),
        );
        batchItemFailures.push({ itemIdentifier: item.messageId });
      }
    }
    return { batchItemFailures };
  };
}
export async function handler(event) {
  work ||= queueHandler(createWorker(await dependencies()));
  return work(event);
}
