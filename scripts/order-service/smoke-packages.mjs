import { createHash } from "node:crypto";
// Exercise the actual built ZIP contents with synthetic credentials and a local
// AWS protocol stub. This cannot contact AWS or send email.
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const root = fileURLToPath(new URL("../../", import.meta.url));
const requests = [];
let invalidSecret = false;
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
  const target = req.headers["x-amz-target"];
  requests.push({ target, body });
  res.setHeader("content-type", "application/x-amz-json-1.1");
  if (target?.includes("GetSecretValue"))
    res.end(
      JSON.stringify({
        SecretString:
          body.SecretId === "auth"
            ? invalidSecret
              ? "SECRET_MUST_NOT_LEAK"
              : JSON.stringify({ key: "synthetic-only-secret".repeat(4) })
            : "synthetic-turnstile",
      }),
    );
  else if (target?.includes("SendMessage"))
    res.end(
      JSON.stringify({
        MessageId: "local-message",
        MD5OfMessageBody: createHash("md5")
          .update(body.MessageBody)
          .digest("hex"),
      }),
    );
  else {
    res.statusCode = 400;
    res.end("{}");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const directory = await mkdtemp(join(tmpdir(), "isecure-order-package-test-"));
try {
  Object.assign(process.env, {
    AWS_REGION: "eu-west-1",
    AWS_ACCESS_KEY_ID: "synthetic-test",
    AWS_SECRET_ACCESS_KEY: "synthetic-test",
    AWS_EC2_METADATA_DISABLED: "true",
    AWS_ENDPOINT_URL: `http://127.0.0.1:${server.address().port}`,
    AUTH_SECRET_ARN: "auth",
    TURNSTILE_SECRET_ARN: "turnstile",
    ORDER_MODE: "test",
    WEB_ORIGIN: "https://www.example.com",
    PORTAL_URL: "https://www.example.com/oma-tilaus/",
    INVOICE_PREFIX: "TEST-WEB",
    REFERENCE_PREFIX: "990026",
    TERMS_VERSION: "terms1",
    TABLE_NAME: "synthetic-table",
    INVOICE_BUCKET: "synthetic-bucket",
    QUEUE_URL: `http://127.0.0.1:${server.address().port}/queue`,
  });
  const modules = {};
  for (const name of ["api", "worker", "relay"]) {
    const dir = join(directory, name);
    execFileSync("unzip", [
      "-q",
      `${root}.order-service-build/${name}.zip`,
      "-d",
      dir,
    ]);
    assert.ok((await readFile(join(dir, "logo.png"))).length > 100);
    modules[name] = await import(pathToFileURL(join(dir, "index.mjs")).href);
  }
  const result = await modules.api.handler({
    rawPath: "/offer",
    headers: { origin: "https://www.example.com" },
    requestContext: { http: { method: "GET" } },
  });
  assert.equal(result.statusCode, 200);
  assert.equal(JSON.parse(result.body).totalCents, 18825);
  assert.deepEqual(await modules.worker.handler({ Records: [] }), {
    batchItemFailures: [],
  });
  assert.deepEqual(
    await modules.relay.handler({
      Records: [
        {
          eventName: "INSERT",
          dynamodb: {
            SequenceNumber: "1",
            NewImage: {
              key: { S: "job/synthetic" },
              data: { M: { orderId: { S: "synthetic" } } },
            },
          },
        },
      ],
    }),
    { batchItemFailures: [] },
  );
  assert.equal(
    requests.filter((r) => r.target?.includes("GetSecretValue")).length,
    2,
  );
  assert.equal(
    requests.filter((r) => r.target?.includes("SendMessage")).length,
    1,
  );
  assert.equal(
    requests.find((r) => r.target?.includes("SendMessage")).body.MessageBody,
    '{"orderId":"synthetic"}',
  );
  invalidSecret = true;
  const logs = [],
    originalError = console.error;
  try {
    console.error = (value) => logs.push(String(value));
    const cold = await import(
      pathToFileURL(join(directory, "api", "index.mjs")).href +
        "?invalid-secret"
    );
    const failed = await cold.handler({
      requestContext: { requestId: "synthetic-request" },
    });
    assert.equal(failed.statusCode, 503);
    assert.equal(logs.length, 1);
    assert.doesNotMatch(
      JSON.stringify({ logs, failed }),
      /SECRET_MUST_NOT_LEAK/,
    );
    assert.match(logs[0], /ORDER_API_INITIALIZATION_FAILED/);
  } finally {
    console.error = originalError;
  }
  console.log(
    "PASS: all three extracted Node.js Lambda packages import and execute against local AWS protocol stub; no AWS calls or email.",
  );
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(directory, { recursive: true, force: true });
}
