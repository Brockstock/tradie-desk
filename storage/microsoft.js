// OneDrive adapter (Outlook / Microsoft accounts). Permission asked: Files.ReadWrite.AppFolder = only the
// app's own folder ("Apps/Tradie Desk" in their OneDrive), plus User.Read for name and email.
import { NeedsSignIn } from "./cloud.js";

const SCOPES = ["User.Read", "Files.ReadWrite.AppFolder"];
const GRAPH = "https://graph.microsoft.com/v1.0";
const ROOT = `${GRAPH}/me/drive/special/approot`;
const DATA_FILE = "tradie-desk-data.json";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Couldn't load Microsoft sign-in."));
    document.head.append(s);
  });
}

export function createMicrosoftRemote(clientId) {
  let pca = null;
  let account = null;

  async function app() {
    if (pca) return pca;
    if (!window.msal) await loadScript("vendor/msal-browser.min.js");
    pca = new msal.PublicClientApplication({
      auth: {
        clientId,
        authority: "https://login.microsoftonline.com/common", // work + personal (outlook.com) accounts
        redirectUri: new URL("auth-redirect.html", location.href).href,
      },
      cache: { cacheLocation: "localStorage" },
    });
    await pca.initialize();
    account = pca.getAllAccounts()[0] || null;
    return pca;
  }

  async function token() {
    const p = await app();
    if (!account) throw new NeedsSignIn("Microsoft sign-in needed");
    try {
      return (await p.acquireTokenSilent({ scopes: SCOPES, account })).accessToken;
    } catch (err) {
      throw new NeedsSignIn(err.message);
    }
  }

  async function call(url, opts = {}) {
    const res = await fetch(url, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${await token()}` } });
    if (res.status === 401) throw new NeedsSignIn("Microsoft sign-in expired");
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`OneDrive said ${res.status}`);
    return res;
  }

  const put = (path, body, type) => call(`${ROOT}:/${path}:/content`, { method: "PUT", headers: { "Content-Type": type }, body });
  const get = (path) => call(`${ROOT}:/${path}:/content`);

  return {
    kind: "microsoft",
    label: "OneDrive",
    async signIn(interactive) {
      const p = await app();
      if (interactive) {
        try {
          await token();
        } catch {
          account = (await p.loginPopup({ scopes: SCOPES, prompt: "select_account" })).account;
        }
      }
      const me = await (await call(`${GRAPH}/me`)).json();
      await call(ROOT); // first call creates the app folder
      return { name: me.displayName || "", email: me.mail || me.userPrincipalName || "" };
    },
    async readData() {
      const res = await get(DATA_FILE);
      return res ? res.json() : null;
    },
    writeData: (doc) => put(DATA_FILE, JSON.stringify(doc), "application/json"),
    writePhoto: (id, blob) => put(`Photos/photo-${id}.jpg`, blob, "image/jpeg"),
    async readPhoto(id) {
      const res = await get(`Photos/photo-${id}.jpg`);
      return res ? res.blob() : null;
    },
    async signOut() {
      const p = await app();
      if (account) await p.clearCache({ account });
      account = null;
    },
  };
}
