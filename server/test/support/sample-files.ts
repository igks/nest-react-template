function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, Buffer.from(type), data, Buffer.alloc(4)]);
}

const pngStart = Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  chunk('IHDR', Buffer.from('00000001000000010802000000', 'hex')),
]);
const pngEnd = Buffer.concat([
  chunk('IDAT', Buffer.from('789c6360000000020001', 'hex')),
  chunk('IEND', Buffer.alloc(0)),
]);

export const samples = {
  jpeg: Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex'),
  png: Buffer.concat([pngStart, pngEnd]),
  animatedPng: Buffer.concat([
    pngStart,
    chunk('acTL', Buffer.alloc(8)),
    pngEnd,
  ]),
  webp: Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from('1a000000', 'hex'),
    Buffer.from('WEBPVP8L'),
    Buffer.alloc(18),
  ]),
  pdf: Buffer.from('%PDF-1.4\n%%EOF\n'),
};
