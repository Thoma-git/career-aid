/** The part of an Electron `IpcMainEvent` the sender check reads. */
export interface IpcSender {
  senderFrame: { url: string; parent: unknown } | null;
}

/**
 * The IPC router's `allow` check (spec §3): only the top frame of the app's own page may call it.
 * A frame that has gone away (null) or any sub-frame is refused, whatever its origin.
 */
export function isAllowedSender(
  isAppUrl: (url: string) => boolean,
  { senderFrame }: IpcSender,
): boolean {
  return senderFrame !== null && senderFrame.parent === null && isAppUrl(senderFrame.url);
}
