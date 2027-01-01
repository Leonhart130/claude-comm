/**
 * The bus's bounds, as the suite counts with them. Spelled here, not imported from bin/comm.mjs: a shim of the program exports
 * nothing, and no arm would load. A212 of test/attack.mjs holds each one to what the tool that is THERE does.
 */
export const MAX_NOTE = 240   // characters kept from a --note
export const MAX_RENDER = 6   // messages rendered into one nudge
export const STOP_CHAIN = 3   // blocks a Stop continuation may add
export const MAX_REF = 400    // characters allowed in a --ref
