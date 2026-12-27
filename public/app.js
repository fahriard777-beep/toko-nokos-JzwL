const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const rupiah = (n) => "Rp" + n.toLocaleString("id-ID");
const gerak = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let data;
let saya = null; // logged-in buyer: { nama, saldo, deposits, orders }

async function api(url, body) {
  let res, json;
  try {
    res = await fetch(url, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    json = await res.json();
  } catch {
    throw new Error("Tidak bisa terhubung ke server. Coba lagi.");
  }
  if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status });
  return json;
}

async function pesan(p, tombol) {
  if (!saya) return (location.href = "/masuk");
  if (saya.saldo < p.harga) {
    alert("Saldo tidak cukup, isi saldo dulu.");
    return (location.hash = "deposit");
  }
  if (!confirm(`Beli ${p.nama} (${p.negara}) seharga ${rupiah(p.harga)} pakai saldo?`)) return;
  tombol.disabled = true;
  try {
    await api("/api/order", { nama: p.nama, negara: p.negara, kategori: p.kategori, harga: p.harga });
    await segarkan();
    location.hash = "pesanan";
  } catch (err) {
    alert(err.message);
  } finally {
    tombol.disabled = false;
  }
}

const waktu = (ms) => new Date(ms).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
const lencana = (status) => el("span", { className: `lencana ${status}`, textContent: status[0].toUpperCase() + status.slice(1) });

const salin = (teks) => el("button", { type: "button", className: "btn garis", textContent: "Salin", onclick: async (e) => {
  try {
    await navigator.clipboard.writeText(teks);
    e.target.textContent = "Tersalin";
  } catch {
    alert(teks);
  }
} });

let terakhir = "";
function tampilkanSaya() {
  const sidik = JSON.stringify(saya);
  if (sidik === terakhir) return; // do not rebuild under the buyer's finger
  terakhir = sidik;
  document.querySelectorAll(".anggota").forEach((n) => (n.hidden = !saya));
  document.querySelectorAll(".perlu").forEach((n) => (n.hidden = Boolean(saya)));
  document.querySelectorAll(".angka").forEach((n) => (n.textContent = rupiah(saya?.saldo || 0)));
  Object.assign($("pil"), { textContent: saya ? rupiah(saya.saldo) : "Masuk", href: saya ? "#deposit" : "/masuk" });
  $("namaAkun").textContent = saya?.nama || "";
  if (!saya) return;
  const kosong = (teks) => [el("p", { textContent: teks })];
  $("riwayat").replaceChildren(...(saya.deposits.length ? saya.deposits.map((d) => el("div", { className: "kartu baris-kartu" },
    el("div", {}, el("b", { textContent: rupiah(d.jumlah) }), el("small", { textContent: waktu(d.waktu) })),
    lencana(d.status))) : kosong("Belum ada deposit.")));
  $("daftarPesanan").replaceChildren(...(saya.orders.length ? saya.orders.map((o) => el("div", { className: "kartu" },
    el("div", { className: "baris-kartu" },
      el("div", {}, el("b", { textContent: `${o.produk} · ${o.negara}` }), el("small", { textContent: `${waktu(o.waktu)} · ${rupiah(o.harga)}` })),
      lencana(o.status)),
    ...(o.nomor ? [el("div", { className: "baris-kartu" }, el("b", { className: "besar", textContent: o.nomor }), salin(o.nomor))] : []),
    ...(o.otp ? [el("div", { className: "baris-kartu" }, el("b", { className: "besar otp", textContent: `OTP: ${o.otp}` }), salin(o.otp))] : []),
    ...(o.status === "menunggu" ? [el("small", { textContent: "Menunggu admin mengirim nomor." })] : []),
    ...(o.status === "diproses" ? [el("small", { textContent: "Pakai nomor di atas, kode OTP akan muncul di sini." })] : []),
    ...(o.status === "batal" ? [el("small", { textContent: "Dibatalkan, saldo sudah dikembalikan." })] : []),
  )) : kosong("Belum ada pesanan.")));
}

async function segarkan() {
  try {
    saya = await api("/api/saya");
  } catch (err) {
    if (err.status !== 401) return; // offline: keep what is shown
    saya = null;
  }
  tampilkanSaya();
}

function halaman() {
  const ids = ["beranda", "order", "deposit", "pesanan", "akun"];
  const tujuan = location.hash.slice(1);
  const id = ids.includes(tujuan) ? tujuan : "beranda";
  ids.forEach((x) => ($(x).hidden = x !== id));
  document.querySelectorAll(".bawah a").forEach((a) => a.toggleAttribute("aria-current", a.hash === `#${id}`));
  scrollTo({ top: 0, behavior: "instant" });
  if (gerak) gsap.from(`#${id}`, { y: 24, opacity: 0, duration: 0.4, clearProps: "all" });
}

let kategori = ""; // "" means all

const logo = (p) => p.foto
  ? el("img", { className: "logo-app", src: p.foto, alt: "" })
  : el("span", { className: "logo-app", textContent: p.aplikasi[0].toUpperCase() });

function tampilkan() {
  const cari = $("cari").value.toLowerCase().trim();
  const negara = $("negara").value;
  const aplikasi = $("aplikasi").value;
  const hasil = data.produk.filter((p) =>
    (!kategori || p.kategori === kategori) &&
    (!negara || p.negara === negara) &&
    (!aplikasi || p.aplikasi === aplikasi) &&
    `${p.nama} ${p.aplikasi} ${p.negara}`.toLowerCase().includes(cari));
  $("daftar").replaceChildren(...hasil.map((p) => el("article", {},
    logo(p),
    el("div", { className: "info" },
      el("h3", { textContent: p.nama }),
      el("small", { textContent: `${p.negara} · ${p.pengiriman}` }),
      ...(p.keterangan ? [el("small", { textContent: p.keterangan })] : []),
      el("strong", { textContent: rupiah(p.harga) })),
    el("button", { className: "btn", textContent: p.tersedia ? "Beli" : "Habis", disabled: !p.tersedia, onclick: (e) => pesan(p, e.target) }),
  )));
  $("kosong").hidden = hasil.length > 0;
}

function saringan() {
  const tombol = ["", ...data.toko.kategori.split(",").map((k) => k.trim()).filter(Boolean)].map((k) =>
    el("button", { type: "button", textContent: k || "Semua", ariaPressed: String(k === kategori), onclick: () => {
      kategori = k;
      tombol.forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === (k || "Semua"))));
      tampilkan();
    } }));
  tombol[0].setAttribute("aria-pressed", "true");
  $("kategori").replaceChildren(...tombol.slice(1).map((tab) => {
    const harga = data.produk.filter((p) => p.kategori === tab.textContent && p.tersedia).map((p) => p.harga);
    return el("a", { className: "kartu", href: "#order", onclick: () => tab.click() },
      el("b", { textContent: tab.textContent }),
      el("small", { textContent: harga.length ? `Mulai ${rupiah(Math.min(...harga))}` : "Belum tersedia" }));
  }));
  $("tab").replaceChildren(...tombol);
  for (const [id, semua] of [["negara", "Semua negara"], ["aplikasi", "Semua aplikasi"]]) {
    const pilihan = [...new Set(data.produk.map((p) => p[id]))].sort((a, b) => a.localeCompare(b));
    $(id).replaceChildren(new Option(semua, ""), ...pilihan.map((v) => new Option(v)));
    $(id).onchange = tampilkan;
  }
  $("cari").oninput = tampilkan;
}

function animasi() {
  if (!gerak) return;
  gsap.from(".nav", { y: -40, opacity: 0, duration: 0.6 });
  gsap.from(".hero > *", { y: 50, opacity: 0, duration: 0.8, stagger: 0.15, ease: "power3.out" });
  // Latar melayang terus
  gsap.utils.toArray(".latar i").forEach((bola, i) => {
    gsap.to(bola, { x: "random(-200,200)", y: "random(-160,160)", scale: "random(0.8,1.4)",
      duration: 5 + i, repeat: -1, repeatRefresh: true, yoyo: true, ease: "sine.inOut" });
  });
  gsap.to("#jalur", { xPercent: -50, duration: 30, repeat: -1, ease: "none" });
}

fetch("/api/toko").then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => {
  data = d;
  const t = d.toko;
  document.title = t.nama;
  document.documentElement.style.setProperty("--warna", t.warna);
  document.querySelectorAll("[data-t]").forEach((n) => (n.textContent = t[n.dataset.t]));
  // Dua salinan supaya teks berjalan tersambung
  if (t.pengumuman) $("jalur").append(...[0, 1].map(() => el("span", { textContent: `${t.pengumuman} • `.repeat(3) })));
  else $("jalur").parentElement.hidden = true;
  $("langkah").append(...d.langkah.map((l) => el("li", {}, el("b", { textContent: l.judul }), l.isi)));
  $("tanya").append(...d.faq.map((f) => el("details", {}, el("summary", { textContent: f.judul }), el("p", { textContent: f.isi }))));
  saringan();
  tampilkan();
  if (t.whatsapp) Object.assign($("chat"), { href: `https://wa.me/${t.whatsapp}`, hidden: false });
  $("qris").onload = () => ($("qris").hidden = false);
  $("qris").src = "/qris";
  addEventListener("hashchange", halaman);
  animasi();
  halaman();
  segarkan();
  // New balance and OTP show up without reloading.
  setInterval(() => saya && !document.hidden && segarkan(), 8000);

  $("keluarAkun").onclick = async () => {
    try {
      await api("/api/akun/keluar", {});
      location.href = "/";
    } catch (err) { alert(err.message); }
  };
  $("setor").onsubmit = async (e) => {
    e.preventDefault();
    const tombol = e.target.querySelector(".btn");
    tombol.disabled = true;
    $("pesanSetor").textContent = "Mengirim...";
    try {
      const bukti = await perkecil($("bukti").files[0], 1200);
      await api("/api/deposit", { jumlah: Number($("jumlah").value), bukti });
      e.target.reset();
      $("pesanSetor").textContent = "Terkirim. Saldo masuk setelah dikonfirmasi admin.";
      await segarkan();
    } catch (err) {
      $("pesanSetor").textContent = err.message;
    } finally {
      tombol.disabled = false;
    }
  };
}).catch(() => {
  document.querySelector(".hero h1").textContent = "Toko gagal dimuat. Muat ulang halaman.";
});

