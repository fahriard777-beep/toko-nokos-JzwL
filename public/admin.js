const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const labels = {
  nama: "Nama toko", judul: "Judul utama", deskripsi: "Deskripsi", tombol: "Teks tombol utama",
  judulProduk: "Judul daftar jualan", pengumuman: "Teks berjalan", whatsapp: "Nomor WhatsApp admin",
  warna: "Warna toko", footer: "Teks bawah",
};
const bidang = {
  produk: [["nama", "Nama"], ["harga", "Harga (Rp)", "number"], ["keterangan", "Keterangan"], ["tersedia", "Tersedia", "checkbox"]],
  langkah: [["judul", "Judul"], ["isi", "Isi"]],
  faq: [["judul", "Pertanyaan"], ["isi", "Jawaban"]],
};
let dirty = false;
let baru = false;

const input = (key, value, type = "text") => {
  const node = el("input", { name: key, type });
  if (type === "checkbox") node.checked = value;
  else node.value = value;
  if (type === "number") Object.assign(node, { min: 0, step: 1, required: true });
  if (key === "nama" || key === "judul") node.required = true;
  return node;
};

function baris(list, item) {
  const row = el("div", { className: "baris" },
    ...bidang[list].map(([key, label, type]) => el("label", {}, label, input(key, item[key] ?? "", type))),
    el("button", { type: "button", className: "hapus", textContent: "Hapus", onclick: () => {
      const nama = row.querySelector("input").value.trim();
      if (!confirm(`Hapus ${nama ? `"${nama}"` : "baris ini"}?`)) return;
      row.remove();
      ubah();
    } }),
  );
  return row;
}

function isi(data) {
  $("toko").replaceChildren(...Object.entries(data.toko).map(([k, v]) =>
    el("label", {}, labels[k], input(k, v, k === "warna" ? "color" : "text"))));
  for (const list in bidang) $(list).replaceChildren(...data[list].map((item) => baris(list, item)));
}

const ubah = () => { dirty = true; $("status").textContent = "Belum disimpan"; };
const baca = (node) => Object.fromEntries([...node.querySelectorAll("input")].map((i) =>
  [i.name, i.type === "checkbox" ? i.checked : i.type === "number" ? Number(i.value) : i.value]));

async function api(url, method = "GET", body) {
  let res, json;
  try {
    res = await fetch(url, { method, headers: body && { "content-type": "application/json" }, body: body && JSON.stringify(body) });
    json = await res.json();
  } catch {
    throw new Error("Tidak bisa terhubung ke server. Cek internet lalu coba lagi.");
  }
  if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status });
  return json;
}

async function mulai() {
  const sesi = await api("/api/sesi");
  $("login").hidden = sesi.masuk;
  $("panel").hidden = !sesi.masuk;
  baru = sesi.baru;
  $("info").textContent = baru ? "Belum ada admin. Buat password (minimal 8 karakter); yang pertama mendaftar jadi satu-satunya admin." : "";
  $("tombol").textContent = baru ? "Jadi admin" : "Masuk";
  $("password").autocomplete = baru ? "new-password" : "current-password";
  $("password").minLength = baru ? 8 : 0;
  // Jangan timpa isian yang belum disimpan setelah masuk ulang.
  if (sesi.masuk && !dirty) isi(await api("/api/toko"));
}

$("login").onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api(baru ? "/api/daftar" : "/api/login", "POST", { password: $("password").value });
    e.target.reset();
    $("pesanLogin").textContent = "";
    await mulai();
  } catch (err) {
    if (err.status === 409) await mulai();
    $("pesanLogin").textContent = err.message;
  }
};
$("panel").oninput = ubah;
// Enter in a field must not save by accident; only the button saves.
$("panel").onkeydown = (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault(); };
$("panel").onsubmit = async (e) => {
  e.preventDefault();
  const rows = (list) => [...$(list).children].map(baca);
  const kirim = { toko: baca($("toko")), produk: rows("produk"), langkah: rows("langkah"), faq: rows("faq") };
  $("isian").disabled = true; // no double saves, no typing that the reply would overwrite
  $("status").textContent = "Menyimpan...";
  try {
    isi(await api("/api/toko", "PUT", kirim));
    dirty = false;
    $("status").textContent = "Tersimpan";
  } catch (err) {
    $("status").textContent = err.message;
    if (err.status === 401) { $("login").hidden = false; $("panel").hidden = true; $("pesanLogin").textContent = err.message; }
  } finally {
    $("isian").disabled = false;
  }
};
document.querySelectorAll(".tambah").forEach((b) => (b.onclick = () => {
  const row = baris(b.dataset.list, { tersedia: true });
  $(b.dataset.list).append(row);
  row.querySelector("input").focus();
  ubah();
}));
$("keluar").onclick = async () => {
  if (dirty && !confirm("Ada perubahan yang belum disimpan. Tetap keluar?")) return;
  try {
    await api("/api/logout", "POST");
    dirty = false;
    $("status").textContent = "";
    await mulai();
  } catch (err) { $("status").textContent = err.message; }
};
// Keeps the single seat while the panel is open.
setInterval(() => { if (!$("panel").hidden) api("/api/sesi").catch(() => {}); }, 60_000);
onbeforeunload = (e) => { if (dirty) e.preventDefault(); };
const gagal = (err) => { $("login").hidden = false; $("pesanLogin").textContent = err.message; };
mulai().catch(gagal);
