// The one storage interface the app talks to. Every backend has:
//   kind, label, signIn() -> {name,email}|null, load() -> doc|null, save(doc),
//   putPhoto(id, blob), getPhoto(id) -> blob|null, status() -> text, signOut()
// Cloud backends also have reconnect() and needsReconnect().
import { CONFIG } from "../config.js";
import { createLocalBackend } from "./local.js";
import { createCloudBackend } from "./cloud.js";
import { createGoogleRemote } from "./google.js";
import { createMicrosoftRemote } from "./microsoft.js";

const CHOICE_KEY = "td.backend";

export const available = () => ({
  google: Boolean(CONFIG.googleClientId),
  microsoft: Boolean(CONFIG.microsoftClientId),
});

export const chosenKind = () => localStorage.getItem(CHOICE_KEY);
export const forget = () => localStorage.removeItem(CHOICE_KEY);

/** The free demo: on this phone only, and it leaves the remembered sign-in choice alone. */
export const openDemoStorage = () => createLocalBackend();

export function openStorage(kind, onStatus) {
  const backend =
    kind === "google" && CONFIG.googleClientId ? createCloudBackend(createGoogleRemote(CONFIG.googleClientId), onStatus)
    : kind === "microsoft" && CONFIG.microsoftClientId ? createCloudBackend(createMicrosoftRemote(CONFIG.microsoftClientId), onStatus)
    : createLocalBackend();
  localStorage.setItem(CHOICE_KEY, backend.kind);
  return backend;
}
