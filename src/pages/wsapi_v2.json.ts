import type { APIRoute } from "astro";

import pgpPolicySpec from "../data/pgp-policy.openapi.json";

import { absoluteUrl, WORDMARK_PATH } from "../lib/seo";
import { sourceSpec } from "../lib/api-docs-source";
import { CSHARP_SDK_SAMPLES, CSHARP_SDK_URL } from "../lib/csharp-sdk-samples";

export const prerender = true;

type PublishedSpec = typeof sourceSpec & {
  externalDocs: { description: string; url: string };
  tags: Array<{ name: string; description: string }>;
  "x-tagGroups": Array<{ name: string; tags: string[] }>;
};

type PublishedOperation = {
  operationId?: string;
  description?: string;
  "x-code-samples"?: Array<{
    lang?: string;
    label?: string;
    source: string;
  }>;
};

const HTTP_METHODS = new Set([
  "delete",
  "get",
  "head",
  "options",
  "patch",
  "post",
  "put",
]);

const TYPESCRIPT_SDK_URL = "https://github.com/isecurefi/isecure-ts-client";
const BANK_SIMULATOR_GUIDE_URL = "https://www.isecure.fi/en/bank-simulator/";
const actionMfaSample = pgpPolicySpec.paths["/session/action-mfa"].post[
  "x-code-samples"
].find((sample) => sample.lang === "TypeScript");
if (!actionMfaSample) throw new Error("Missing action MFA TypeScript sample");
const TYPESCRIPT_SDK_SAMPLES: Record<string, string> = {
  ...Object.fromEntries(
    Object.values(
      pgpPolicySpec.paths as Record<
        string,
        Record<
          string,
          {
            operationId: string;
            "x-code-samples": Array<{ lang: string; source: string }>;
          }
        >
      >,
    ).flatMap((methods) =>
      Object.values(methods).map((operation) => {
        const sample = operation["x-code-samples"].find(
          (item) => item.lang === "TypeScript",
        );
        if (!sample)
          throw new Error(`Missing PGP SDK sample: ${operation.operationId}`);
        return [operation.operationId, sample.source];
      }),
    ),
  ),
  InitRegister: `// register() retrieves and answers the registration challenge.
const registration = await client.register();`,
  VerifyEmail: `// After needs_email_verification; the client retains its AccessToken.
const result = await client.verifyEmail("123456");
if (result.status === "verification_accepted") {
  const next = await client.login(); // Fresh login; complete admin MFA again.
}`,
  Register: `const registration = await client.register();
console.log(registration.ApiKey);`,
  InitPasswordReset: `// TypeScript 6.1.0: requests the recovery code and retains reset-bound discovery.
const initialization = await client.initPasswordReset();
if (initialization.ResponseCode !== "00" || !initialization.Challenge) {
  throw new Error(initialization.ResponseText || "Missing reset challenge");
}
// Keep this client and initialization in memory until the user enters the code.`,
  PasswordReset: `// TypeScript 6.1.0 default profile; do not fetch an InitLogin challenge.
// Call initPasswordReset() once, then ask the user for its recovery code.
const initialization = await client.initPasswordReset();
if (initialization.ResponseCode !== "00" || !initialization.Challenge) {
  throw new Error(initialization.ResponseText || "Missing reset challenge");
}
// Application-provided prompt; do not log or persist the code or challenge.
const code = await readRecoveryCode();
const newPassword = process.env.ISECURE_NEW_PASSWORD!;
const result = await client.passwordReset(code, newPassword, initialization.Challenge);
if (result.ResponseCode !== "00") throw new Error(result.ResponseText);
client.updateProps({ Password: newPassword });
const state = await client.login(); // Complete any returned MFA challenge.`,
  VerifyPhone: `// Use the registration SMS code, not a login MFA code.
const result = await client.verifyPhone("123456");
if (result.status === "verification_accepted") {
  const next = await client.login(); // The login SMS is a different code.
}`,
  ListCerts: `const { Connections = [] } = await client.listCerts();
for (const connection of Connections) {
  console.log(connection.Bank, connection.Access, connection.Certificates);
}`,
  ConfigCerts: `const result = await client.configCerts({ Export: "disabled" });`,
  UnshareCerts: `const result = await client.unshareCerts("customer@example.com");`,
  ShareCerts: `const result = await client.shareCerts("customer@example.com");`,
  ExportCert: `const exported = await client.exportCert("3A3A59B2");`,
  EnrollCert: `// Real-bank enrollment uses credentials issued by that bank.
// For the separately enabled test-only simulator, use the caller-generated
// values shown in this operation's "Simulator enrollment in the test environment" example.
const certificate = await client.enrollCert({
  Code: process.env.BANK_ENROLLMENT_CODE!,
  Company: "EXAMPLE COMPANY OY",
  WsUserId: process.env.BANK_WS_USER_ID!,
});`,
  ImportCert: `const certificate = await client.importCert({
  Company: "EXAMPLE COMPANY OY",
  WsUserId: process.env.BANK_WS_USER_ID!,
  PrivateKey: process.env.BANK_PRIVATE_KEY_PEM!,
  Certificate: process.env.BANK_CERTIFICATE_PEM!,
});`,
  ListFiles: `const files = await client.listFiles({ Status: "ALL" });`,
  UploadFile: `const result = await client.uploadFile({
  FileContents: "<base64-encoded ISO 20022 XML>",
  FileName: "payment.xml",
  FileType: "pain.001.001.03",
  Signature: "<detached PGP signature>",
});
// Some banks return the result inline instead of creating a downloadable file.
const inlineContentBase64 = result.Content; // undefined for acknowledgement-only replies`,
  DeleteFile: `const result = await client.deleteFile(
  "pain.001.001.03",
  "file-reference",
);`,
  DownloadFile: `const file = await client.downloadFile(
  "camt.053.001.02",
  "file-reference",
);`,
  ListAccounts: `const accounts = await client.listAccounts();`,
  ListAuditEvents: `// WS API 2.12.0: available in production and the test environment.
// Integrators see their tenant; customers see only their own account.
const query = { Limit: 50 };
const first = await client.listAuditEvents(query);
console.log(first.Events);
if (first.NextToken) {
  // Fetch another page on demand, even if the previous page was empty.
  const next = await client.listAuditEvents({ ...query, NextToken: first.NextToken });
  console.log(next.Events);
}`,
  ListAccountUsage: `// Monthly totals are server-side unions; never sum daily or user counts.
const { Usage } = await client.listAccountUsage({ Month: "2026-09" });
console.log(Usage.UniqueAccounts, Usage.MissingDays, Usage.Issues);`,
  ReadWorkspaceAuthority: `// The native workspace owner generates the one-use challenge and must verify
// the signed assertion. Do not log, cache or persist it in the browser.
const { Assertion } = await client.readWorkspaceAuthority(nativeChallenge);`,
  DeleteKey: `// client.deleteKey(...) uses the unsupported legacy short-ID endpoint.
// Use deletePgpKey with a full primary fingerprint and revision;
// see the separate PGP authorization reference.`,
  ListKeys: `const keys = await client.listKeys();`,
  UploadKey: `const result = await client.uploadPgpKey(
  process.env.ISECURE_PGP_PUBLIC_KEY!,
  "authorize",
);`,
  Logout: `const result = await client.logout();`,
  InitLogin: `// login() retrieves and answers the login challenge.
const state = await client.login();`,
  Login: `const state = await client.login();
if (state.status === "authenticated") {
  console.log("Session ready");
}`,
  LoginMFA: `// After needs_mfa; the client retains Session and ChallengeName.
const state = await client.submitMfaCode("123456");
if (state.status === "needs_email_verification") {
  // Prompt for the email code, then call client.verifyEmail(code).
  // After verification, start a fresh login and complete MFA again.
} else if (state.status === "authenticated") {
  console.log("Session ready");
}`,
  SelectMFA: `// After needs_mfa_selection, choose a method offered in state.methods.
const state = await client.selectMfaType("totp");
if (state.status === "needs_mfa") {
  // Prompt for the selected factor's code, then call submitMfaCode(code).
  // The client retains the new Session and ChallengeName.
}`,
  RequestActionMfa: actionMfaSample.source,
  RetireCert: `// Retires the active certificate for client's Bank; the integrator
// owner may pass Account to retire a customer's certificate instead.
const actionCredential = client.session.accessToken;
if (!actionCredential) throw new Error("Complete Admin login first");
const result = await client.retireCert({ Account: "customer@example.com" }, {
  AccessToken: actionCredential,
  MfaType: "SOFTWARE_TOKEN_MFA",
  Code: freshAuthenticatorCode, // New established-factor code for this action.
});`,
  DeleteAccount: `// Soft-delete the customer account; audit history is retained.
// Confirmation must match the email. A recent login alone is insufficient.
const actionCredential = client.session.accessToken;
if (!actionCredential) throw new Error("Complete Admin login first");
const result = await client.deleteAccount(
  "customer@example.com",
  "customer@example.com",
  { AccessToken: actionCredential, MfaType: "SOFTWARE_TOKEN_MFA",
    Code: freshAuthenticatorCode }, // New established-factor code for this action.
);`,
  VerifyTOTP: `const state = await client.verifyTotp(
  accessToken,
  codeFromAuthenticatorApp,
);
if (state.status !== "verification_accepted") {
  throw new Error("TOTP enrollment was not confirmed");
}
// On the next login, follow the returned MFA challenge or factor selection.`,
};

// ponytail: upstream JSON-escapes some descriptions and code samples twice, so
// the web renderer shows literal "\\n". Decode one level where that happened.
function unescapeDoubleEncoded(value: unknown): unknown {
  if (typeof value === "string") {
    return value.includes("\\n")
      ? value.replace(/\\([nt"\\])/g, (_, c) =>
          c === "n" ? "\n" : c === "t" ? "\t" : c,
        )
      : value;
  }
  if (Array.isArray(value)) return value.map(unescapeDoubleEncoded);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, unescapeDoubleEncoded(v)]),
    );
  }
  return value;
}

export const GET: APIRoute = () => {
  const publishedSpec = unescapeDoubleEncoded(
    structuredClone(sourceSpec),
  ) as PublishedSpec;
  publishedSpec.info.termsOfService = "https://www.isecure.fi/ws-api-terms/";
  publishedSpec.info.contact.email = "support@isecure.fi";
  publishedSpec.info["x-logo"].url = absoluteUrl(WORDMARK_PATH);
  const baseDescription = publishedSpec.info.description.replace(
    "Browser-compatible TypeScript SDK is available on GitHub [dforsber/isecure-ts-client](https://github.com/dforsber/isecure-ts-client).",
    `The [official ISECure TypeScript SDK](${TYPESCRIPT_SDK_URL}) supports Node.js and modern browser bundlers. Install it with \`npm install isecure-ts-client\`.`,
  );
  const sdkDescription = `Client SDKs:

- [TypeScript SDK 6.1.0 (GA)](${TYPESCRIPT_SDK_URL}): supports Node.js and modern browser bundlers. Install with \`npm install isecure-ts-client\`.
- [Python SDK 2.0.0](https://github.com/isecurefi/isecure-py-client/releases/tag/v2.0.0) supports Python 3.10–3.14. Install the wheel from GitHub Releases. Use Admin for manual setup and Data for automated file exchange. Stronger password authentication remains the default. Legacy authentication requires explicit selection.
- [C# / .NET 10 SDK 1.0.0 (Beta)](${CSHARP_SDK_URL}/releases/tag/v1.0.0): install the NuGet package asset from the GitHub release. Registration, SMS/TOTP authentication, password reset, certificate enrollment and discovery, and signed file exchange are supported. Stronger password authentication is the default, with explicit legacy selection. NuGet.org publication is separate. See [coverage](${CSHARP_SDK_URL}/blob/main/docs/preview-scope.md) for remaining limits; the separate Processing API is outside this SDK.
- [Rust SDK (Beta)](https://github.com/isecurefi/isecure-rust-client): transport-neutral Rust client for File Exchange. See its README for source installation and current API coverage; no crates.io release is published.
- [PHP SDK 3.0.0 and legacy CLI](https://github.com/isecurefi/wscli-php/releases/tag/v3.0.0): the PasswordProfile helper defaults to the stronger profile with explicit legacy selection. Existing CLI and raw generated-client authentication remain legacy; follow the migration guide.

C# operation samples assume a configured \`ISECureClient\` and application-supplied inputs. Authentication samples use \`AuthResult.Status\` to determine the next step; only \`Authenticated\` permits protected operations. Authentication refusals return \`Failed\`; transport/protocol errors and protected-operation refusals throw typed SDK exceptions. See the [C# authentication guide](${CSHARP_SDK_URL}/blob/main/docs/authentication.md) and [error handling](${CSHARP_SDK_URL}/blob/main/docs/errors.md).`;
  // Keep SDK discovery beside the existing SDK links, before the first example.
  publishedSpec.info.description = `${baseDescription.replace("\n\n~~~ts", `\n\n${sdkDescription}\n\n~~~ts`)}

The test-only bank identifier \`simulator\` is available at \`https://ws-api.test.isecure.fi/v2\`. See the [Bank Simulator guide](${BANK_SIMULATOR_GUIDE_URL}) for enrollment, initial statement download, and signed file upload examples.

## Related API references

- [PGP authorization guide](https://www.isecure.fi/apis/pgp-policy/): per-bank signature counts, required signers, key deletion and irreversible locking. Available on production V2 and Test; SDK 6.1.0 works without separate activation.

- [Processing API documentation](https://www.isecure.fi/apis/processing/): prepare, validate, approve and download payment files before local signing and File Exchange upload.
- [Bank Simulator API documentation](https://www.isecure.fi/apis/bank-simulator/): configure synthetic banks and accounts, define scenarios, start runs and inspect results. Its control API is separate from the fixed File Exchange simulator example.

Processing uses its separate production endpoint at https://processing-api.isecure.fi; its former test endpoint is retired. Consult each linked reference for its own environment, enabled operations and current profiles. Use the registration, initial login, MFA and account-management operations documented here for all three APIs. Processing and Bank Simulator then exchange the completed login for a separate [Processing session](https://www.isecure.fi/apis/processing/#operation/processing_session.exchange), with their own subscription and permission checks. File uploads and downloads continue through this File Exchange API.`;
  publishedSpec.externalDocs = {
    description: "Official ISECure TypeScript SDK",
    url: TYPESCRIPT_SDK_URL,
  };

  publishedSpec.tags = [
    {
      name: "Session",
      description:
        "Login, logout, SMS MFA, and authenticator-app TOTP workflows.",
    },
    {
      name: "Files",
      description:
        "List, upload, download, and remove bank files through the WS Channel.",
    },
    {
      name: "Providers",
      description:
        "Maventa and Vipps MobilePay connection setup with your own authorized provider credentials. No bank certificate is issued. Read-only invoices and reports; no shared ISECure partner credentials.",
    },
    {
      name: "Account",
      description:
        "Registration, verification, password recovery, and account setup.",
    },
    {
      name: "Certs",
      description:
        "Enroll, import, export, configure, and share bank certificates.",
    },
    {
      name: "Pgp",
      description:
        "Register public keys for upload authorization or certificate export. Configure per-bank signature counts, required signers, bank blocking and irreversible locking.",
    },
    {
      name: "Audit",
      description:
        "Read sanitized account-management evidence, newest first. Integrators see their tenant; customers see only their own account. Available in production and the test environment.",
    },
    {
      name: "Usage",
      description:
        "Read daily and monthly distinct bank accounts observed in supported CAMT files.",
    },
    {
      name: "Integrator",
      description:
        "Manage the customer accounts associated with an integrator API key.",
    },
  ];
  publishedSpec["x-tagGroups"] = [
    { name: "Authentication & sessions", tags: ["Session"] },
    { name: "Bank file exchange", tags: ["Files"] },
    { name: "Maventa & Vipps MobilePay", tags: ["Providers"] },
    {
      name: "Account administration",
      tags: ["Account", "Certs", "Pgp"],
    },
    { name: "Integrator accounts", tags: ["Integrator"] },
    { name: "Audit history", tags: ["Audit"] },
    { name: "Account usage", tags: ["Usage"] },
    { name: "Data models", tags: ["Schemas"] },
  ];

  for (const pathItem of Object.values(publishedSpec.paths)) {
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(method) || typeof operation !== "object") continue;

      const publishedOperation = operation as PublishedOperation;
      const operationId = publishedOperation.operationId;
      if (operationId === "ListAuditEvents") {
        publishedOperation.description = `Availability: deployed to production at https://ws-api.isecure.fi/v2 and the test environment at https://ws-api.test.isecure.fi/v2.\n\n${publishedOperation.description ?? ""}`;
      }
      const example = operationId
        ? TYPESCRIPT_SDK_SAMPLES[operationId]
        : undefined;
      if (!operationId || !example) continue;

      const existingSamples = (
        publishedOperation["x-code-samples"] ?? []
      ).filter(
        (sample) =>
          sample.source.trim().length > 0 &&
          sample.lang?.toLowerCase() !== "typescript",
      );
      publishedOperation["x-code-samples"] = [
        {
          lang: "TypeScript",
          label: "Official TypeScript SDK",
          source: `// client is a configured WSChannel instance; see Introduction.\n${example}`,
        },
        ...existingSamples,
      ];
      const csharpExample = CSHARP_SDK_SAMPLES[operationId];
      if (csharpExample) {
        publishedOperation["x-code-samples"].push({
          lang: "csharp",
          label: "C# SDK (Beta)",
          source: `// client is a configured ISECureClient; see the C# quickstart in Introduction.\nusing ISECure;\nusing ISECure.Authentication;\n\n${csharpExample}`,
        });
      }
    }
  }

  Object.assign(publishedSpec.definitions.AccountDescriptor.example, {
    Email: "user@example.com",
    Name: "Example User",
    Phone: "+358401234567",
  });
  Object.assign(publishedSpec.definitions.RegisterReq.example, {
    ApiKey: "example-integrator-api-key",
    ChResp: "example-challenge-response",
    Company: "Example Company Oy",
    Encrypted: "example-encrypted-password",
    Name: "Example User",
    Phone: "+358401234567",
  });

  for (const definition of [
    publishedSpec.definitions.LoginMFAResp,
    publishedSpec.definitions.LoginResp,
  ]) {
    const replacements = {
      AccessToken: "example-access-token",
      ApiKey: "example-integrator-api-key",
      IdToken: "example-id-token",
      SecretCode: "EXAMPLESECRET",
    };
    const example = definition.example as Record<string, unknown>;
    // Preserve the upstream response state; sanitizing must not add tokens.
    for (const [key, value] of Object.entries(replacements)) {
      if (Object.hasOwn(example, key)) example[key] = value;
    }
  }
  // ponytail: upstream typo, stray ")" after "`admin` mode"; drop when fixed there.
  for (const property of Object.values(
    publishedSpec.definitions.LoginResp.properties,
  )) {
    property.description = property.description.replace(
      "i.e. `admin` mode)",
      "i.e. `admin` mode",
    );
  }
  publishedSpec.definitions.RegisterResp.example.ApiKey =
    "example-integrator-api-key";
  publishedSpec.definitions.VerifyEmailReq.example.AccessToken =
    "example-access-token";
  publishedSpec.definitions.VerifyTOTPReq.example.AccessToken =
    "example-access-token";

  return new Response(`${JSON.stringify(publishedSpec, null, 2)}\n`, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'inline; filename="isecure-ws-channel-v2.json"',
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
};
