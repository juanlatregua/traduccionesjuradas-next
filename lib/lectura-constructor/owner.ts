import type { LoteSource } from "./store.ts";

/** A finished reading of the same files is reused only inside its own owner: never another caso's (or another
 *  session's outside that caso) lote, with its edits and its quote. Same URL = same bytes (blobs never overwrite). */
export function sameOwner(done: LoteSource, source: LoteSource): boolean {
  if (done.casoId && source.casoId) return done.casoId === source.casoId;
  if (done.sessionKey && source.sessionKey && done.sessionKey !== source.sessionKey) return false;
  return !(done.quoteId && source.quoteId && done.quoteId !== source.quoteId);
}
