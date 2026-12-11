import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import { unmarshall } from "@aws-sdk/util-dynamodb";
const sqs = new SQSClient({});
export const streamHandler = (send) => async (event) => {
  const batchItemFailures = [];
  for (const item of event.Records || []) {
    try {
      if (item.eventName !== "INSERT") continue;
      const row = unmarshall(item.dynamodb.NewImage);
      if (!row.key.startsWith("job/")) continue;
      await send(row.data.orderId);
    } catch {
      batchItemFailures.push({ itemIdentifier: item.dynamodb.SequenceNumber });
      break;
    }
  }
  return { batchItemFailures };
};
export const handler = streamHandler((orderId) =>
  sqs.send(
    new SendMessageCommand({
      QueueUrl: process.env.QUEUE_URL,
      MessageBody: JSON.stringify({ orderId }),
    }),
  ),
);
