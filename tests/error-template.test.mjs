import assert from "node:assert/strict";
import { test } from "node:test";
import { createJiti } from "jiti";
import { anyRouterErrors } from "./error-folding-fixtures.mjs";

const { errorTemplateKey } = await createJiti(import.meta.url).import("../extensions/error-template.ts");

test("the exact four AnyRouter failures share one template", () => {
  assert.equal(new Set(anyRouterErrors.map(errorTemplateKey)).size, 1);
});

for (const label of ["request id", "request_id", "request-id", "requestId", "trace id", "trace_id", "traceId",
  "correlation id", "correlation_id", "correlation-id", "correlationId", "X-Request-ID", "X-Trace-ID", "X-Correlation-ID"]) {
  test(`labelled metadata: ${label}`, () => {
    for (const separator of [": ", "=", '\":\"']) {
      const format = (id) => `Failed (${label}${separator}${id})`;
      assert.equal(errorTemplateKey(format("req_12345678")), errorTemplateKey(format("req_87654321")));
    }
  });
}

test("multiple metadata slots have exact stable text between them", () => {
  const a = "Timeout [trace_id=0123456789abcdef] [request_id=12345678] retry later";
  const b = "Timeout [trace_id=fedcba9876543210] [request_id=87654321] retry later";
  assert.equal(errorTemplateKey(a), errorTemplateKey(b));
  assert.notEqual(errorTemplateKey(a), errorTemplateKey(b.replace("retry later", "credentials expired")));
});

for (const [label, a, b] of [
  ["long revision", "revision=0123456789abcdef", "revision=fedcba9876543210"],
  ["bare UUID", "550e8400-e29b-41d4-a716-446655440000", "123e4567-e89b-12d3-a456-426614174000"],
  ["unknown label", "job_id=job_12345678", "job_id=job_87654321"],
  ["ambiguous request field", "request=gpt-6-astra", "request=gpt-6-other"],
  ["embedded label", "my_request_id=12345678", "my_request_id=87654321"],
  ["Unicode embedded label", "模型request_id=12345678", "模型request_id=87654321"],
  ["too short", "request_id=1234567", "request_id=7654321"],
  ["too long", `request_id=${"1".repeat(129)}`, `request_id=${"2".repeat(129)}`],
  ["ordinary word", "request_id=permissiondenied", "request_id=authenticationfailed"],
  ["path", "request_id=req_12345678/file", "request_id=req_87654321/file"],
  ["dot suffix", "request_id=req_12345678.log", "request_id=req_87654321.log"],
  ["Unicode suffix", "request_id=req_12345678字", "request_id=req_87654321字"],
  ["literal placeholder", "request_id=req_12345678", "request_id=<request-metadata-id>"],
  ["slot removed", "Failed [request_id=req_12345678]", "Failed"],
  ["label changed", "request_id=req_12345678", "trace_id=req_87654321"],
  ["whitespace changed", "request id: 12345678", "request id:  87654321"],
  ["code changed", 'request_id=12345678 {"code":"0123456789abcdef"}', 'request_id=87654321 {"code":"fedcba9876543210"}'],
  ["JSON key order", '{"request_id":"12345678","code":500}', '{"code":500,"request_id":"87654321"}'],
]) {
  test(`keeps significant text exact: ${label}`, () => {
    assert.notEqual(errorTemplateKey(a), errorTemplateKey(b));
  });
}

test("ID length boundaries and numeric IDs", () => {
  for (const length of [8, 16, 32, 36, 128]) {
    assert.equal(errorTemplateKey(`request_id=${"1".repeat(length)}`), errorTemplateKey(`request_id=${"2".repeat(length)}`));
  }
});

test("similarity cannot chain across reason changes", () => {
  const a = "Overload [request_id=12345678]";
  const b = "Overload [request_id=87654321]";
  const c = "Unauthorized [request_id=87654321]";
  assert.equal(errorTemplateKey(a), errorTemplateKey(b));
  assert.notEqual(errorTemplateKey(b), errorTemplateKey(c));
  assert.notEqual(errorTemplateKey(a), errorTemplateKey(c));
});
