// Balances, deposits and orders. Money only moves inside commit(), one change at a
// time, and a change counts only after it is safely on disk.
import { readFile, writeFile, rename, mkdir, unlink, open } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { join } from "node:path";

const PROOF_LIMIT = 1_500_000;
export const fail = (status, message) => Object.assign(new Error(message), { status });

export function image(dataUrl) {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(typeof dataUrl === "string" ? dataUrl : "");
  if (!match) throw fail(400, "Gambar harus JPG, PNG, atau WEBP.");
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > PROOF_LIMIT) throw fail(400, "Gambar terlalu besar.");
  return { type: `image/${match[1]}`, bytes };
}

export async function openWallet(dir) {
  const file = join(dir, "transaksi.json");
  const proofs = join(dir, "bukti");
  await mkdir(proofs, { recursive: true });

  let state = { saldo: new Map(), deposits: [], orders: [] };
  try {
    const saved = JSON.parse(await readFile(file, "utf8"));
    state = { ...saved, saldo: new Map(Object.entries(saved.saldo)) };
  } catch (err) {
    // A damaged money file must stop the server, not be replaced by an empty one.
    if (err.code !== "ENOENT") throw err;
  }

  let queue = Promise.resolve();
  function commit(change) {
    const run = queue.then(async () => {
      const next = structuredClone(state);
      const result = change(next);
      const handle = await open(file + ".tmp", "w", 0o600);
      try {
        await handle.writeFile(JSON.stringify({ ...next, saldo: Object.fromEntries(next.saldo) }));
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(file + ".tmp", file);
      state = next;
      return result;
    });
    queue = run.catch(() => {});
    return run;
  }

  const id = () => randomBytes(8).toString("hex");
  const find = (list, key) => {
    const item = list.find((x) => x.id === key);
    if (!item) throw fail(404, "Data tidak ditemukan.");
    return item;
  };
  const balance = (s, nama) => s.saldo.get(nama) || 0;
  const isOpen = (order) => order.status === "menunggu" || order.status === "diproses";

  return {
    mine: (nama) => ({
      saldo: balance(state, nama),
      deposits: state.deposits.filter((d) => d.nama === nama).reverse(),
      orders: state.orders.filter((o) => o.nama === nama).reverse(),
    }),
    // Everything still waiting, plus the latest finished ones.
    all() {
      const view = (list, waiting) => [...list.filter(waiting), ...list.filter((x) => !waiting(x)).slice(-30).reverse()];
      return {
        deposits: view(state.deposits, (d) => d.status === "menunggu").map((d) => ({ ...d, saldo: balance(state, d.nama) })),
        orders: view(state.orders, isOpen),
      };
    },

    async deposit(nama, jumlah, bukti) {
      if (!Number.isInteger(jumlah) || jumlah < 1000 || jumlah > 10_000_000)
        throw fail(400, "Jumlah deposit Rp1.000 sampai Rp10.000.000.");
      const proof = image(bukti);
      const key = id();
      await writeFile(join(proofs, key), proof.bytes, { mode: 0o600 });
      try {
        return await commit((s) => {
          const waiting = s.deposits.filter((d) => d.status === "menunggu");
          if (waiting.filter((d) => d.nama === nama).length >= 3) throw fail(429, "Tunggu deposit sebelumnya dikonfirmasi dulu.");
          if (waiting.length >= 200) throw fail(503, "Antrean deposit penuh, hubungi admin.");
          const deposit = { id: key, nama, jumlah, tipe: proof.type, status: "menunggu", waktu: Date.now() };
          s.deposits.push(deposit);
          return deposit;
        });
      } catch (err) {
        await unlink(join(proofs, key)).catch(() => {});
        throw err;
      }
    },

    async proof(key) {
      const { tipe } = find(state.deposits, key);
      try {
        return { type: tipe, bytes: await readFile(join(proofs, key)) };
      } catch {
        throw fail(404, "Bukti sudah dihapus.");
      }
    },

    async decide(key, terima) {
      await commit((s) => {
        const deposit = find(s.deposits, key);
        if (deposit.status !== "menunggu") throw fail(409, "Deposit ini sudah diproses.");
        deposit.status = terima ? "diterima" : "ditolak";
        if (terima) s.saldo.set(deposit.nama, balance(s, deposit.nama) + deposit.jumlah);
      });
      await unlink(join(proofs, key)).catch(() => {});
    },

    order: (nama, produk) => commit((s) => {
      if (balance(s, nama) < produk.harga) throw fail(402, "Saldo tidak cukup, isi saldo dulu.");
      if (s.orders.filter((o) => o.nama === nama && isOpen(o)).length >= 10) throw fail(429, "Terlalu banyak pesanan yang belum selesai.");
      s.saldo.set(nama, balance(s, nama) - produk.harga);
      const order = {
        id: id(), nama, produk: produk.nama, negara: produk.negara, harga: produk.harga,
        status: "menunggu", nomor: "", otp: "", waktu: Date.now(),
      };
      s.orders.push(order);
      return order;
    }),

    // Admin: send the number, finish with the OTP, or cancel and refund.
    handle: (key, { aksi, nomor, otp }) => commit((s) => {
      const order = find(s.orders, key);
      if (!isOpen(order)) throw fail(409, "Pesanan ini sudah selesai atau dibatalkan.");
      const clean = (v) => String(v ?? "").trim().slice(0, 40);
      if (aksi === "nomor") {
        if (!clean(nomor)) throw fail(400, "Isi nomornya dulu.");
        Object.assign(order, { nomor: clean(nomor), status: "diproses" });
      } else if (aksi === "selesai") {
        if (!order.nomor) throw fail(400, "Kirim nomornya dulu.");
        if (!clean(otp)) throw fail(400, "Isi kode OTP dulu.");
        Object.assign(order, { otp: clean(otp), status: "selesai" });
      } else if (aksi === "batal") {
        order.status = "batal";
        s.saldo.set(order.nama, balance(s, order.nama) + order.harga);
      } else throw fail(400, "Aksi tidak dikenal.");
    }),
  };
}
