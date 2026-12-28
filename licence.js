// Licence check. This repo is public, so it holds only SHA-256 hashes of the codes, never the codes.
// Real codes live in ~/tradie-kit/private/app-licence-codes.md (not in any git repo).
// shortcut: one code per sales channel, not per buyer, and the check runs on the phone (no server).
// A shared code can be passed around, like the Excel packs. Upgrade to per-buyer codes from an
// order webhook + tiny server once sales justify it.
export const CODE_HASHES = {
  c9b213f5d4489c8dc1dfaf21c8eb89e0ab253ba7dc88933610db8781244273df: "shopify",
  "6f7d205d13be00bf8fe82de847ac54001bbc13b90b836f72b14dbfaffdcbb89c": "etsy",
  "56182fc3b4b716f016515ed10aec7785a9c7268e54d2fb52b73ee8613b315995": "brock",
};

const CODE_LENGTH = 14; // "TD" + 12 characters, dashes and spaces ignored

export const normaliseCode = (input) => String(input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

async function sha256Hex(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Returns the channel name ("shopify", "etsy", ...) for a valid code, otherwise null.
export async function checkCode(input, hashes = CODE_HASHES) {
  const code = normaliseCode(input);
  if (code.length !== CODE_LENGTH || !code.startsWith("TD")) return null;
  return hashes[await sha256Hex(code)] ?? null;
}

// The licence is kept in the data file (so it follows the person to a new phone via their Drive).
export const isLicensed = (doc) => Boolean(doc?.licence?.channel);
export const withLicence = (doc, channel, today) => ({ ...doc, licence: { channel, since: today } });
