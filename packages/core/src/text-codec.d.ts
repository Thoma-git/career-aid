// TextEncoder and TextDecoder (WHATWG Encoding) are globals in Node, Electron and browsers, but the
// ES library types core compiles against don't declare them. Only what core uses is declared.
declare class TextEncoder {
  encode(input?: string): Uint8Array<ArrayBuffer>;
}

declare class TextDecoder {
  constructor(label?: string, options?: { fatal?: boolean; ignoreBOM?: boolean });
  decode(input?: Uint8Array): string;
}
