/**
 * A class name or code such as "TypeError" or "ERR_ABORTED": never free text. The renderer filters
 * with it before sending a report, and the main process checks reports against it (router.ts).
 * No imports, so the renderer bundle takes only this.
 */
export const ERROR_WORD = /^[A-Za-z][\w.-]{0,63}$/;
