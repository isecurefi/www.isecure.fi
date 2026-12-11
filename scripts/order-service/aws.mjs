import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from "@aws-sdk/client-secrets-manager";
import { invoicePdf } from "../order-preview/documents.mjs";
import { conflict } from "./service.mjs";

export function database(client, table) {
  return {
    get: async (key) =>
      (
        await client.send(
          new GetCommand({
            TableName: table,
            Key: { key },
            ConsistentRead: true,
          }),
        )
      ).Item || null,
    transact: async (items) => {
      try {
        await client.send(
          new TransactWriteCommand({
            TransactItems: items.map((item) => ({
              Put: {
                TableName: table,
                Item: item,
                ConditionExpression:
                  item.version === 1
                    ? "attribute_not_exists(#key)"
                    : "#version = :version",
                ExpressionAttributeNames:
                  item.version === 1
                    ? { "#key": "key" }
                    : { "#version": "version" },
                ...(item.version === 1
                  ? {}
                  : {
                      ExpressionAttributeValues: {
                        ":version": item.version - 1,
                      },
                    }),
              },
            })),
          }),
        );
      } catch (e) {
        if (
          e.name === "TransactionCanceledException" &&
          e.CancellationReasons?.some(
            (r) => r.Code === "ConditionalCheckFailed",
          )
        )
          throw conflict();
        throw e;
      }
    },
    list: async (owner) => {
      const items = [];
      let cursor;
      do {
        const page = await client.send(
          new QueryCommand({
            TableName: table,
            IndexName: "ByOwner",
            KeyConditionExpression: "#owner = :owner",
            ExpressionAttributeNames: { "#owner": "owner" },
            ExpressionAttributeValues: { ":owner": owner },
            ExclusiveStartKey: cursor,
          }),
        );
        items.push(...(page.Items || []).map((item) => item.data));
        cursor = page.LastEvaluatedKey;
      } while (cursor);
      return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
  };
}
export async function dependencies({ authentication = false } = {}) {
  const config = {
    mode: process.env.ORDER_MODE,
    origin: process.env.WEB_ORIGIN,
    portalUrl: process.env.PORTAL_URL,
    invoicePrefix: process.env.INVOICE_PREFIX,
    referencePrefix: process.env.REFERENCE_PREFIX,
    offerVersion: "simulator-2026-v1",
    termsVersion: process.env.TERMS_VERSION,
  };
  if (authentication) {
    const response = await new SecretsManagerClient({}).send(
      new GetSecretValueCommand({ SecretId: process.env.AUTH_SECRET_ARN }),
    );
    config.authSecret = JSON.parse(response.SecretString).key;
  }
  const db = database(
    DynamoDBDocumentClient.from(new DynamoDBClient({})),
    process.env.TABLE_NAME,
  );
  const s3 = new S3Client({});
  const mail = mailDelivery({
    ses: new SESv2Client({ maxAttempts: 1 }),
    config,
    env: process.env,
  });
  return {
    config,
    db,
    mail,
    render: (order) =>
      invoicePdf(order, new URL("./logo.png", import.meta.url)),
    putPdf: async (key, bytes) => {
      try {
        await s3.send(
          new PutObjectCommand({
            Bucket: process.env.INVOICE_BUCKET,
            Key: key,
            Body: bytes,
            ContentType: "application/pdf",
            ServerSideEncryption: "AES256",
            IfNoneMatch: "*",
          }),
        );
        return bytes;
      } catch (e) {
        if (e.$metadata?.httpStatusCode !== 412) throw e;
        return Buffer.from(
          await (
            await s3.send(
              new GetObjectCommand({
                Bucket: process.env.INVOICE_BUCKET,
                Key: key,
              }),
            )
          ).Body.transformToByteArray(),
        );
      }
    },
    sign: (key) =>
      getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket: process.env.INVOICE_BUCKET,
          Key: key,
          ResponseContentDisposition:
            'attachment; filename="ISECure-lasku.pdf"',
          ResponseCacheControl: "private, no-store",
        }),
        { expiresIn: 300 },
      ),
  };
}

export function mailDelivery({ ses, config, env }) {
  // SES does not support idempotency; SDK automatic retries can duplicate delivery.
  return async ({ to, subject, text, attachment }) => {
    if (config.mode !== "live") {
      const allowed = (env.TEST_RECIPIENTS || "")
        .split(",")
        .map((s) => s.trim().toLowerCase());
      if (to.some((address) => !allowed.includes(address.toLowerCase())))
        throw new Error("TEST_RECIPIENT_NOT_ALLOWED");
    }
    const result = await ses.send(
      new SendEmailCommand({
        FromEmailAddress: env.SENDER_EMAIL,
        ReplyToAddresses: [env.REPLY_EMAIL],
        Destination: {
          ToAddresses: to,
          ...(attachment &&
          env.ORDER_OPERATIONS_EMAIL &&
          !to.includes(env.ORDER_OPERATIONS_EMAIL)
            ? { BccAddresses: [env.ORDER_OPERATIONS_EMAIL] }
            : {}),
        },
        ConfigurationSetName: env.SES_CONFIGURATION_SET,
        Content: {
          Simple: {
            Subject: { Data: subject, Charset: "UTF-8" },
            Body: { Text: { Data: text, Charset: "UTF-8" } },
            ...(attachment
              ? {
                  Attachments: [
                    {
                      RawContent: attachment.bytes,
                      FileName: attachment.name,
                      ContentType: "application/pdf",
                      ContentDisposition: "ATTACHMENT",
                      ContentTransferEncoding: "BASE64",
                    },
                  ],
                }
              : {}),
          },
        },
      }),
    );
    return { id: result.MessageId };
  };
}
