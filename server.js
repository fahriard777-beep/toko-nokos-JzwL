import { createServer } from "node:http";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { join, extname } from "node:path";
import { defaults, clean } from "./store.js";
import { openBuyers } from "./buyers.js";
import { openWallet, image, fail } from "./wallet.js";

const PORT = process.env.PORT || 8080;
const PASSWORD = process.env.ADMIN_PASSWORD || "";
const DATA_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || join(import.meta.dirname, "data");
const FILE = join(DATA_DIR, "toko.json");
const ADMIN_FILE = join(DATA_DIR, "admin.json");
// The session ends after this long without a sign of life from the panel.
const IDLE_MS = 5 * 60 * 1000;

await mkdir(DATA_DIR, { recursive: true });
let data;
try {
  data = clean(JSON.parse(await readFile(FILE, "utf8")));
} catch (err) {
  // Only a missing file means a new shop; never overwrite a damaged one.
  if (err.code !== "ENOENT") throw err;
  data = defaults;
}

const hash = (s, salt) => scryptSync(String(s), salt, 32);
const account = (password, salt = randomBytes(16).toString("hex")) => ({ salt, hash: hash(password, salt).toString("hex") });
const matches = (password) => timingSafeEqual(hash(password, admin.salt), Buffer.from(admin.hash, "hex"));

// ADMIN_PASSWORD, when set, overrides the claimed password (recovery path).
let admin = PASSWORD ? account(PASSWORD) : null;
if (!admin) {
  try {
    admin = JSON.parse(await readFile(ADMIN_FILE, "utf8"));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}

const buyers = await openBuyers(DATA_DIR);
const wallet = await openWallet(DATA_DIR);
const QRIS_FILE = join(DATA_DIR, "qris.json");

const files = {
  "/": "public/index.html",
  "/admin": "public/admin.html",
  "/masuk": "public/masuk.html",
  "/masuk.js": "public/masuk.js",
  "/img.js": "public/img.js",
  "/kelola.js": "public/kelola.js",
  "/style.css": "public/style.css",
  "/admin.css": "public/admin.css",
  "/app.js": "public/app.js",
  "/admin.js": "public/admin.js",
  "/gsap.js": "node_modules/gsap/dist/gsap.min.js",
  "/scroll.js": "node_modules/gsap/dist/ScrollTrigger.min.js",
};
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
let session = null; // only one person can be inside: { id, expires }
const failures = new Map(); // ip -> recent wrong passwords
let saving = Promise.resolve();

const token = (req) => /(?:^|; )sesi=([a-f0-9]+)/.exec(req.headers.cookie || "")?.[1];
const occupied = () => session !== null && session.expires > Date.now();
function loggedIn(req) {
  if (!occupied() || session.id !== token(req)) return false;
  session.expires = Date.now() + IDLE_MS;
  return true;
}
function enter(req, res) {
  session = { id: randomBytes(32).toString("hex"), expires: Date.now() + IDLE_MS };
  send(res, 200, { ok: true }, { "set-cookie": cookie(req, session.id, 86400) });
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

function picture(res, { type, bytes }) {
  res.writeHead(200, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(bytes);
}

async function body(req, limit = 200_000) {
  if (!req.headers["content-type"]?.startsWith("application/json")) throw new Error("Format harus JSON");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > limit) throw new Error("Data terlalu besar");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks));
}

const buyerToken = (req) => /(?:^|; )pembeli=([a-f0-9]+)/.exec(req.headers.cookie || "")?.[1];
const cookie = (req, value, age, name = "sesi") =>
  `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}` +
  (req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "");

createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://x").pathname;
    const route = `${req.method} ${path}`;

    if (route === "GET /api/toko") return send(res, 200, data);
    if (route === "GET /api/sesi") return send(res, 200, { masuk: loggedIn(req), baru: !admin });

    // First come, first served: the first password created owns the panel.
    if (route === "POST /api/daftar") {
      const { password } = await body(req);
      if (typeof password !== "string" || password.length < 8) return send(res, 400, { error: "Password minimal 8 karakter." });
      const next = account(password);
      // Check and claim with no await in between, so only one request can win.
      if (admin) return send(res, 409, { error: "Sudah ada admin. Anda kalah cepat." });
      admin = next;
      try {
        await writeFile(ADMIN_FILE, JSON.stringify(next), { flag: "wx", mode: 0o600 });
      } catch (err) {
        admin = null;
        throw err;
      }
      return enter(req, res);
    }

    if (route === "POST /api/login") {
      if (!admin) return send(res, 409, { error: "Belum ada admin, muat ulang halaman." });
      const { password } = await body(req);
      // Counted per visitor, so a stranger guessing cannot lock the owner out.
      const ip = req.headers["x-real-ip"] || req.socket.remoteAddress;
      const recent = (failures.get(ip) || []).filter((t) => t > Date.now() - 60_000);
      if (recent.length >= 10) return send(res, 429, { error: "Terlalu banyak percobaan, tunggu 1 menit." });
      if (!matches(password)) {
        failures.set(ip, [...recent, Date.now()]);
        return send(res, 401, { error: "Password salah." });
      }
      if (occupied() && session.id !== token(req)) return send(res, 423, { error: "Panel sedang dipakai orang lain." });
      return enter(req, res);
    }

    if (route === "POST /api/logout") {
      if (loggedIn(req)) session = null;
      return send(res, 200, { ok: true }, { "set-cookie": cookie(req, "", 0) });
    }

    if (route === "GET /api/akun") return send(res, 200, { nama: buyers.name(buyerToken(req)) });
    if (route === "POST /api/akun/daftar" || route === "POST /api/akun/masuk") {
      const ip = req.headers["x-real-ip"] || req.socket.remoteAddress;
      const action = path.endsWith("daftar") ? buyers.register : buyers.login;
      const result = await action(await body(req, 2000), ip);
      const headers = result.token ? { "set-cookie": cookie(req, result.token, result.age, "pembeli") } : {};
      return send(res, result.status, result.body, headers);
    }
    if (route === "POST /api/akun/keluar") {
      buyers.leave(buyerToken(req));
      return send(res, 200, { ok: true }, { "set-cookie": cookie(req, "", 0, "pembeli") });
    }

    if (route === "GET /qris") {
      let saved;
      try {
        saved = JSON.parse(await readFile(QRIS_FILE, "utf8"));
      } catch (err) {
        if (err.code === "ENOENT") throw fail(404, "QRIS belum diunggah.");
        throw err;
      }
      return picture(res, image(saved.gambar));
    }

    // Buyer only: everything here acts on the logged-in buyer's own money.
    if (path === "/api/saya" || path === "/api/deposit" || path === "/api/order") {
      const nama = buyers.name(buyerToken(req));
      if (!nama) throw fail(401, "Silakan masuk dulu.");
      if (route === "GET /api/saya") return send(res, 200, { nama, ...wallet.mine(nama) });
      if (route === "POST /api/deposit") {
        const { jumlah, bukti } = await body(req, 2_100_000);
        await wallet.deposit(nama, jumlah, bukti);
        return send(res, 200, { ok: true });
      }
      if (route === "POST /api/order") {
        const want = await body(req, 2000);
        const produk = data.produk.find((p) => ["nama", "negara", "kategori", "harga"].every((k) => p[k] === want[k]));
        if (!produk) throw fail(409, "Harga atau produk berubah, muat ulang halaman.");
        if (!produk.tersedia) throw fail(409, "Stok sedang habis.");
        await wallet.order(nama, produk);
        return send(res, 200, { ok: true });
      }
    }

    if (path.startsWith("/api/admin/")) {
      if (!loggedIn(req)) throw fail(401, "Sesi habis, silakan masuk lagi.");
      const [, , , kind, key] = path.split("/");
      if (route === "GET /api/admin/transaksi") return send(res, 200, wallet.all());
      if (req.method === "GET" && kind === "bukti") return picture(res, await wallet.proof(key));
      if (req.method === "POST" && kind === "deposit") {
        const { terima } = await body(req, 2000);
        if (typeof terima !== "boolean") throw fail(400, "Pilihan tidak valid.");
        await wallet.decide(key, terima);
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && kind === "order") {
        await wallet.handle(key, await body(req, 2000));
        return send(res, 200, { ok: true });
      }
      if (route === "PUT /api/admin/qris") {
        const { gambar } = await body(req, 2_100_000);
        image(gambar);
        await writeFile(QRIS_FILE + ".tmp", JSON.stringify({ gambar }));
        await rename(QRIS_FILE + ".tmp", QRIS_FILE);
        return send(res, 200, { ok: true });
      }
    }

    if (route === "PUT /api/toko") {
      if (!loggedIn(req)) return send(res, 401, { error: "Sesi habis, silakan masuk lagi." });
      const next = clean(await body(req, 6_000_000));
      // One write at a time, so two saves cannot clobber the temp file.
      saving = saving.catch(() => {}).then(async () => {
        await writeFile(FILE + ".tmp", JSON.stringify(next, null, 2));
        await rename(FILE + ".tmp", FILE);
        data = next;
      });
      await saving;
      return send(res, 200, data);
    }

    const file = req.method === "GET" && Object.hasOwn(files, path) && files[path];
    if (!file) return send(res, 404, { error: "Tidak ditemukan" });
    const content = await readFile(join(import.meta.dirname, file));
    res.writeHead(200, {
      "content-type": `${types[extname(file)]}; charset=utf-8`,
      "x-content-type-options": "nosniff",
      "x-frame-options": "SAMEORIGIN",
    });
    res.end(content);
  } catch (err) {
    console.error(err);
    const internal = Boolean(err.code);
    send(res, err.status || (internal ? 500 : 400), { error: internal ? "Gagal di server." : err.message });
  }
}).listen(PORT, "0.0.0.0", () => console.log(`Toko jalan di port ${PORT}`));
