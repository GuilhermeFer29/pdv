/**
 * Browsers only have `randomUUID` in a safe address: https, or this same machine. In the store, the tablet opens the site by the number of the computer, and without this the page stays blank.
 * The random bytes exist in every address, and an UUID is 16 of them with the version (4) and the variant in their places.
 */
crypto.randomUUID ??= () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hexa = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hexa.slice(0, 8)}-${hexa.slice(8, 12)}-${hexa.slice(12, 16)}-${hexa.slice(16, 20)}-${hexa.slice(20)}`;
};
