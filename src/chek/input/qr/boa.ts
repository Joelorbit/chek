/** A BOA receipt QR: base64 of AES-CBC ciphertext. Only an input: BOA must still confirm what is inside. */
export function isBoaQrPayload(input: string): boolean {
  const t = input.trim();
  if (t.length < 80 || t.length > 4096 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return false;
  try {
    const bytes = atob(t).length;
    return bytes % 16 === 0 && bytes >= 32;
  } catch {
    return false;
  }
}
