const ITERATIONS = 100_000;

export async function verifyLoginPassword(password: string, stored?: string): Promise<boolean> {
  if (!stored || password.length > 256) return false;
  const [salt, expected] = stored.split(":");
  if (!salt || !/^[a-f0-9]{64}$/.test(expected ?? "")) return false;
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: ITERATIONS }, material, 256);
  const actual = Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join("");
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}
