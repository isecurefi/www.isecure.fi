const methods = new Set([
  "delete",
  "get",
  "head",
  "options",
  "patch",
  "post",
  "put",
  "trace",
]);

export interface ApiOperation {
  method: string;
  path: string;
  operationId: string;
  tag: string;
  summary: string;
}

interface Operation {
  operationId: string;
  tags?: string[];
  summary?: string;
}

// Use the same public operation IDs as Scalar and the legacy anchor redirects.
// Exclude path-level metadata, request examples and credentials.
export function apiOperations(
  paths: Record<string, Record<string, unknown>>,
): ApiOperation[] {
  return Object.entries(paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([method]) => methods.has(method))
      .map(([method, value]) => {
        const operation = value as Operation;
        if (!operation.operationId)
          throw new Error(`Missing operation ID for ${method} ${path}`);
        return {
          method,
          path,
          operationId: operation.operationId,
          tag: operation.tags?.[0] ?? "Other",
          summary: operation.summary || operation.operationId,
        };
      }),
  );
}
