exports.getRandomBytes = (n) => new Uint8Array(require('node:crypto').randomBytes(n));
