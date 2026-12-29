import { cleanName } from './file-name.js';

describe('cleanName', () => {
  it.each([
    ['photo.png', 'photo.png'],
    ['../../etc/photo.png', 'photo.png'],
    ['C:\\fake\\photo.png', 'photo.png'],
    ['  photo.png ', 'photo.png'],
    ['pho\0to\r\n.png', 'photo.png'],
    ['photo\u202Egnp.exe', 'photognp.exe'],
    ['cafe\u0301.png', 'caf\u00e9.png'],
    ['👩‍👩‍👧 "a".png', '👩‍👩‍👧 "a".png'],
  ])('makes %j to %j', (name, clean) => {
    expect(cleanName(name)).toBe(clean);
  });

  it('counts characters and not bytes', () => {
    const name = `${'😀'.repeat(251)}.png`;
    expect(cleanName(name)).toBe(name);
    expect(cleanName(`😀${name}`)).toBeNull();
  });

  it.each(['', '  ', '\0', 'folder/'])('refuses %j', (name) => {
    expect(cleanName(name)).toBeNull();
  });
});
