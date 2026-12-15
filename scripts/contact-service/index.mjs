import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import {
  DynamoDBClient,
  TransactWriteItemsCommand,
  UpdateItemCommand,
} from "@aws-sdk/client-dynamodb";
import { contactHandler } from "./contact.mjs";

const secrets = new SecretsManagerClient({});
const db = new DynamoDBClient({});
const sns = new SNSClient({ maxAttempts: 1 });
let signingKey;
async function secret() {
  signingKey ??= (
    await secrets.send(
      new GetSecretValueCommand({ SecretId: process.env.KEY_ARN }),
    )
  ).SecretString;
  return signingKey;
}
const number = (value) => ({ N: String(value) });
export function quotas(client, table) {
  return {
    async allowChallenge(source, time) {
      try {
        await client.send(
          new UpdateItemCommand({
            TableName: table,
            Key: {
              id: { S: "challenge:" + source + ":" + Math.floor(time / 600) },
            },
            UpdateExpression: "SET #ttl = :ttl ADD requests :one",
            ConditionExpression:
              "attribute_not_exists(requests) OR requests < :limit",
            ExpressionAttributeNames: { "#ttl": "ttl" },
            ExpressionAttributeValues: {
              ":limit": number(30),
              ":one": number(1),
              ":ttl": number(time + 1200),
            },
          }),
        );
        return true;
      } catch (e) {
        if (e.name === "ConditionalCheckFailedException") return false;
        throw e;
      }
    },
    async consume(source, proof, time) {
      // Shift the five most recent send times in the same transaction that
      // consumes the proof. DynamoDB reads the pre-update values for every SET.
      try {
        await client.send(
          new TransactWriteItemsCommand({
            TransactItems: [
              {
                Put: {
                  TableName: table,
                  Item: {
                    id: { S: "used:" + proof.nonce },
                    ttl: number(proof.ttl),
                  },
                  ConditionExpression: "attribute_not_exists(id)",
                },
              },
              {
                Update: {
                  TableName: table,
                  Key: { id: { S: "contact:" + source } },
                  UpdateExpression:
                    "SET t1 = if_not_exists(t2,:zero), t2 = if_not_exists(t3,:zero), t3 = if_not_exists(t4,:zero), t4 = if_not_exists(t5,:zero), t5 = :now, #ttl = :ttl",
                  ConditionExpression:
                    "attribute_not_exists(t1) OR t1 <= :cutoff",
                  ExpressionAttributeNames: { "#ttl": "ttl" },
                  ExpressionAttributeValues: {
                    ":zero": number(0),
                    ":now": number(time),
                    ":cutoff": number(time - 3600),
                    ":ttl": number(time + 7200),
                  },
                },
              },
            ],
          }),
        );
        return "ok";
      } catch (e) {
        if (e.name === "TransactionCanceledException") {
          if (e.CancellationReasons?.[0]?.Code === "ConditionalCheckFailed")
            return "used";
          if (e.CancellationReasons?.[1]?.Code === "ConditionalCheckFailed")
            return "limit";
        }
        throw e;
      }
    },
  };
}
async function publish(values) {
  if (process.env.DELIVERY === "verify") return "verified";
  if (process.env.DELIVERY !== "enabled") throw Error();
  const result = await sns.send(
    new PublishCommand({ ...values, TopicArn: process.env.TOPIC }),
  );
  if (result.MessageId) return "sent";
  throw Error();
}
export const handler = contactHandler({
  secret,
  scope: process.env.DELIVERY === "verify" ? "contact-preview" : "contact",
  ...quotas(db, process.env.TABLE),
  publish,
});
