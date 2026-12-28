import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { checkCode, normaliseCode, isLicensed, withLicence, CODE_HASHES } from "../licence.js";

const CODE = "TD-ABCD-EFGH-JK23"; // test-only code, not a real one
const hashes = { [createHash("sha256").update("TDABCDEFGHJK23").digest("hex")]: "test" };

test("a valid code is accepted however it is typed", async () => {
  assert.equal(await checkCode(CODE, hashes), "test");
  assert.equal(await checkCode(" td abcd efgh jk23 ", hashes), "test");
  assert.equal(await checkCode("tdabcdefghjk23", hashes), "test");
});

test("wrong, short or empty codes are refused", async () => {
  assert.equal(await checkCode("TD-ABCD-EFGH-JK24", hashes), null);
  assert.equal(await checkCode("TD-ABCD", hashes), null);
  assert.equal(await checkCode("", hashes), null);
  assert.equal(await checkCode(undefined, hashes), null);
});

test("the test code is not a real code", async () => {
  assert.equal(await checkCode(CODE), null);
  assert.equal(Object.keys(CODE_HASHES).length, 3);
});

test("licence is stored on the data file without changing the original", () => {
  const doc = { jobs: [] };
  const next = withLicence(doc, "etsy", "2026-12-28");
  assert.equal(isLicensed(doc), false);
  assert.equal(isLicensed(next), true);
  assert.deepEqual(next.licence, { channel: "etsy", since: "2026-12-28" });
  assert.equal(normaliseCode("td-ab cd"), "TDABCD");
});
