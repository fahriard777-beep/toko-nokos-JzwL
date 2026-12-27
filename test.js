import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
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
  data.produk.push({ nama: "Netflix", harga: 5000, tersedia: false });
  data.toko.whatsapp = "0812-3456-789";
  assert.equal((await call("/api/toko", "PUT", data, cookie)).status, 200);
  for (const bad of [null, {}, { ...data, produk: [{ nama: "x", harga: -1 }] }])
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
