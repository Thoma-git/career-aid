// Web Crypto (`crypto.subtle`) is a global in Node, Electron and browsers, but the ES library types
// core compiles against don't declare it. Only what core uses is declared.
declare const crypto: {
  readonly subtle: {
    digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer>;
  };
};
