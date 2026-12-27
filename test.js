import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = "http://localhost:8199";
let dir, server;
async function start() {
  server = spawn("node", ["server.js"], { env: { ...process.env, PORT: "8199", RAILWAY_VOLUME_MOUNT_PATH: dir, ADMIN_PASSWORD: "" } });
  await new Promise((ok, no) => { server.stdout.once("data", ok); server.once("exit", no); });
}
async function stop() {
  const done = new Promise((ok) => server.once("exit", ok));
  server.kill();
  await done;
}
const call = (path, method = "GET", body, cookie = "") =>
  fetch(url + path, { method, headers: { "content-type": "application/json", cookie }, body: body && JSON.stringify(body) });
const sesi = (res) => res.headers.get("set-cookie").split(";")[0];

before(async () => { dir = await mkdtemp(join(tmpdir(), "toko-")); await start(); });
after(async () => { await stop(); await rm(dir, { recursive: true }); });

test("admin, save and restart", async () => {
  assert.equal((await call("/api/toko", "PUT", {})).status, 401);
  assert.equal((await call("/api/daftar", "POST", { password: "pendek" })).status, 400);
  const tries = await Promise.all([1, 2, 3, 4].map(() => call("/api/daftar", "POST", { password: "rahasia123" })));
  assert.deepEqual(tries.map((r) => r.status).sort(), [200, 409, 409, 409]);
  const cookie = sesi(tries.find((r) => r.ok));
  assert.equal((await call("/api/login", "POST", { password: "rahasia123" })).status, 423);

  const data = await (await call("/api/toko")).json();
  data.produk.push({ nama: "Netflix", harga: 5000, tersedia: false, foto: "data:image/png;base64,iVBORw0KGgo=" });
  data.toko.whatsapp = "0812-3456-789";
  assert.equal((await call("/api/toko", "PUT", data, cookie)).status, 200);
  for (const bad of [null, {}, { ...data, produk: [{ nama: "x", harga: -1 }] }, { ...data, produk: [{ nama: "x", harga: 1, foto: "javascript:alert(1)" }] }])
    assert.equal((await call("/api/toko", "PUT", bad, cookie)).status, 400);

  await stop();
  await start();
  const saved = await (await call("/api/toko")).json();
  assert.equal(saved.produk.at(-1).nama, "Netflix");
  assert.equal(saved.toko.whatsapp, "628123456789");
  assert.equal((await call("/api/login", "POST", { password: "salah-salah" })).status, 401);
  assert.equal((await call("/api/login", "POST", { password: "rahasia123" })).status, 200);
});

test("private files are not served", async () => {
  for (const p of ["/server.js", "/data/admin.json", "/admin.json", "/..%2fserver.js"]) assert.equal((await call(p)).status, 404);
  for (const p of ["/", "/admin", "/gsap.js", "/scroll.js", "/admin.css"]) assert.equal((await call(p)).status, 200);
});

test("data saved before the catalog fields still loads", async () => {
  await stop();
  await writeFile(join(dir, "toko.json"), JSON.stringify({ toko: { nama: "Lama" }, produk: [{ nama: "WhatsApp", harga: 8000 }], langkah: [], faq: [] }));
  await start();
  const { toko, produk } = await (await call("/api/toko")).json();
  assert.equal(toko.nama, "Lama");
  assert.equal(produk[0].negara, "Indonesia");
  assert.equal(produk[0].kategori, "Nokos Indonesia");
});

test("buyers register and log in, and never reach the admin panel", async () => {
  const user = { username: "Budi", password: "rahasia123" };
  const made = await call("/api/akun/daftar", "POST", user);
  assert.equal(made.status, 200);
  const cookie = sesi(made);
  assert.equal((await (await call("/api/akun", "GET", undefined, cookie)).json()).nama, "budi");
  assert.equal((await call("/api/toko", "PUT", {}, cookie)).status, 401);
  assert.equal((await call("/api/toko", "PUT", {}, cookie.replace("pembeli", "sesi"))).status, 401);
  assert.equal((await call("/api/akun/daftar", "POST", user)).status, 409);
  await stop();
  await start();
  assert.equal((await call("/api/akun/masuk", "POST", user)).status, 200);
  assert.equal((await call("/api/akun/masuk", "POST", { ...user, password: "salah-salah" })).status, 401);
  for (const p of ["/masuk", "/masuk.js"]) assert.equal((await call(p)).status, 200);
  assert.equal((await call("/pembeli.json")).status, 404);
});

test("deposit, admin approval, order with balance, OTP and refund", async () => {
  await stop();
  await start();
  const boss = sesi(await call("/api/login", "POST", { password: "rahasia123" }));
  const buyer = sesi(await call("/api/akun/daftar", "POST", { username: "constructor", password: "rahasia123" }));
  const mine = async () => (await call("/api/saya", "GET", undefined, buyer)).json();
  const admin = async () => (await call("/api/admin/transaksi", "GET", undefined, boss)).json();
  const item = (await (await call("/api/toko")).json()).produk[0];
  const buy = (extra) => call("/api/order", "POST", { ...item, ...extra }, buyer);
  const bukti = "data:image/png;base64,iVBORw0KGgo=";

  assert.equal((await call("/api/saya")).status, 401);
  assert.equal((await call("/api/admin/transaksi", "GET", undefined, buyer)).status, 401);
  assert.equal((await buy()).status, 402);
  for (const jumlah of [-5000, 0, 1.5, "9000", 1e9])
    assert.equal((await call("/api/deposit", "POST", { jumlah, bukti }, buyer)).status, 400);
  assert.equal((await call("/api/deposit", "POST", { jumlah: 10000, bukti: "data:text/html;base64,AAAA" }, buyer)).status, 400);

  assert.equal((await call("/api/deposit", "POST", { jumlah: item.harga, bukti }, buyer)).status, 200);
  assert.equal((await mine()).saldo, 0);
  const [dep] = (await admin()).deposits;
  assert.equal((await call(`/api/admin/bukti/${dep.id}`, "GET", undefined, buyer)).status, 401);
  assert.equal((await call(`/api/admin/bukti/${dep.id}`, "GET", undefined, boss)).status, 200);
  assert.equal((await call(`/api/admin/deposit/${dep.id}`, "POST", { terima: true }, buyer)).status, 401);
  const twice = await Promise.all([1, 2, 3].map(() => call(`/api/admin/deposit/${dep.id}`, "POST", { terima: true }, boss)));
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409, 409]);
  assert.equal((await mine()).saldo, item.harga);

  assert.equal((await buy({ harga: 1 })).status, 409);
  const race = await Promise.all([1, 2, 3, 4].map(() => buy()));
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 402, 402, 402]);
  assert.equal((await mine()).saldo, 0);

  const [order] = (await admin()).orders;
  const act = (body) => call(`/api/admin/order/${order.id}`, "POST", body, boss);
  assert.equal((await act({ aksi: "selesai", otp: "1" })).status, 400);
  assert.equal((await act({ aksi: "batal" })).status, 200);
  assert.equal((await act({ aksi: "batal" })).status, 409);
  assert.equal((await mine()).saldo, item.harga);

  assert.equal((await buy()).status, 200);
  const next = (await admin()).orders[0];
  for (const body of [{ aksi: "nomor", nomor: "628111" }, { aksi: "selesai", otp: "552277" }])
    assert.equal((await call(`/api/admin/order/${next.id}`, "POST", body, boss)).status, 200);
  assert.equal((await call(`/api/admin/order/${next.id}`, "POST", { aksi: "batal" }, boss)).status, 409);

  await stop();
  await start();
  const again = sesi(await call("/api/akun/masuk", "POST", { username: "constructor", password: "rahasia123" }));
  const saved = await (await call("/api/saya", "GET", undefined, again)).json();
  assert.equal(saved.saldo, 0);
  assert.equal(saved.orders[0].otp, "552277");
  for (const p of ["/transaksi.json", "/bukti/x", "/qris.json"]) assert.equal((await call(p)).status, 404);
});
