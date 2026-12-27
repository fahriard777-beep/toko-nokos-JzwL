// Buyer accounts. Separate from the admin: own file, own cookie, no panel access.
import { readFile, writeFile, rename } from "node:fs/promises";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { join } from "node:path";

const derive = promisify(scrypt);
const AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ACCOUNTS = 5000;

export async function openBuyers(dir) {
  const file = join(dir, "pembeli.json");
  let users = new Map();
  try {
    users = new Map(Object.entries(JSON.parse(await readFile(file, "utf8"))));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const sessions = new Map(); // token -> { nama, expires }
  const hits = new Map(); // "kind ip" -> recent times
  let saving = Promise.resolve();

  const recent = (key, window) => (hits.get(key) || []).filter((t) => t > Date.now() - window);
  const fail = (status, error) => ({ status, body: { error } });
  const enter = (nama) => {
    const token = randomBytes(32).toString("hex");
    sessions.set(token, { nama, expires: Date.now() + AGE_MS });
    return { status: 200, body: { nama }, token, age: AGE_MS / 1000 };
  };

  return {
    name(token) {
      const s = sessions.get(token);
      return s && s.expires > Date.now() ? s.nama : null;
    },
    leave: (token) => sessions.delete(token),

    async register(input, ip) {
      const nama = String(input?.username ?? "").trim().toLowerCase();
      const password = input?.password;
      if (!/^[a-z0-9_.]{3,30}$/.test(nama)) return fail(400, "Username 3-30 huruf, angka, titik, atau garis bawah.");
      if (typeof password !== "string" || password.length < 8 || password.length > 200) return fail(400, "Password minimal 8 karakter.");
      const times = recent(`daftar ${ip}`, 3_600_000);
      if (times.length >= 5) return fail(429, "Terlalu banyak pendaftaran, coba lagi nanti.");
      hits.set(`daftar ${ip}`, [...times, Date.now()]);
      const salt = randomBytes(16).toString("hex");
      const hash = (await derive(password, salt, 32)).toString("hex");
      // Check and claim with no await in between, so a name cannot be taken twice.
      if (users.has(nama)) return fail(409, "Username sudah dipakai.");
      if (users.size >= MAX_ACCOUNTS) return fail(503, "Pendaftaran sedang ditutup.");
      users.set(nama, { salt, hash });
      saving = saving.catch(() => {}).then(async () => {
        await writeFile(file + ".tmp", JSON.stringify(Object.fromEntries(users)), { mode: 0o600 });
        await rename(file + ".tmp", file);
      });
      try {
        await saving;
      } catch (err) {
        users.delete(nama);
        throw err;
      }
      return enter(nama);
    },

    async login(input, ip) {
      const nama = String(input?.username ?? "").trim().toLowerCase();
      const password = String(input?.password ?? "").slice(0, 200);
      if (recent(`salah ${ip}`, 60_000).length >= 10) return fail(429, "Terlalu banyak percobaan, tunggu 1 menit.");
      const user = users.get(nama);
      const hash = await derive(password, user?.salt ?? "kosong", 32);
      if (!user || !timingSafeEqual(hash, Buffer.from(user.hash, "hex"))) {
        hits.set(`salah ${ip}`, [...recent(`salah ${ip}`, 60_000), Date.now()]);
        return fail(401, "Username atau password salah.");
      }
      return enter(nama);
    },
  };
}
