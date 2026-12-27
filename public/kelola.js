// Admin: confirm deposits, send numbers and OTP codes.
let sidikKelola = "";

async function jalankan(url, body, tombol) {
  tombol.disabled = true;
  $("pesanKelola").textContent = "";
  try {
    await api(url, "POST", body);
  } catch (err) {
    $("pesanKelola").textContent = err.message;
    alert(err.message);
  } finally {
    tombol.disabled = false;
    sidikKelola = "";
    await muatKelola();
  }
}

const tombolAksi = (teks, onclick, garis) => el("button", { type: "button", className: garis ? "btn garis" : "btn", textContent: teks, onclick });
const judul = (utama, kecil, status) => el("div", { className: "baris-kartu" },
  el("div", {}, el("b", { textContent: utama }), el("small", { textContent: kecil })),
  el("span", { className: `lencana ${status}`, textContent: status }));
const tanggal = (ms) => new Date(ms).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

function kartuDeposit(d) {
  const kartu = el("div", { className: "kartu" }, judul(`${d.nama} · Rp${d.jumlah.toLocaleString("id-ID")}`, tanggal(d.waktu), d.status));
  if (d.status !== "menunggu") return kartu;
  const putuskan = (terima) => (e) => {
    if (!confirm(`${terima ? "TERIMA" : "TOLAK"} deposit Rp${d.jumlah.toLocaleString("id-ID")} dari ${d.nama}?${terima ? " Pastikan uangnya sudah masuk." : ""}`)) return;
    jalankan(`/api/admin/deposit/${d.id}`, { terima }, e.target);
  };
  kartu.append(
    el("a", { href: `/api/admin/bukti/${d.id}`, target: "_blank", rel: "noopener" }, el("img", { className: "bukti", alt: "Bukti transfer", src: `/api/admin/bukti/${d.id}` })),
    el("div", { className: "aksi" }, tombolAksi("Terima", putuskan(true)), tombolAksi("Tolak", putuskan(false), true)));
  return kartu;
}

function kartuOrder(o) {
  const kartu = el("div", { className: "kartu" },
    judul(`${o.nama} · ${o.produk} (${o.negara})`, `${tanggal(o.waktu)} · Rp${o.harga.toLocaleString("id-ID")}${o.nomor ? ` · ${o.nomor}` : ""}${o.otp ? ` · OTP ${o.otp}` : ""}`, o.status));
  if (o.status !== "menunggu" && o.status !== "diproses") return kartu;
  const url = `/api/admin/order/${o.id}`;
  const nomor = el("input", { id: `nomor-${o.id}`, placeholder: "Nomor untuk pembeli", value: o.nomor, inputMode: "tel", ariaLabel: "Nomor" });
  const otp = el("input", { id: `otp-${o.id}`, placeholder: "Kode OTP", inputMode: "numeric", ariaLabel: "Kode OTP" });
  kartu.append(
    el("div", { className: "aksi" }, nomor, tombolAksi("Kirim nomor", (e) => jalankan(url, { aksi: "nomor", nomor: nomor.value }, e.target))),
    el("div", { className: "aksi" }, otp, tombolAksi("Kirim OTP & selesai", (e) => jalankan(url, { aksi: "selesai", otp: otp.value }, e.target))),
    el("div", { className: "aksi" }, tombolAksi("Batalkan & kembalikan saldo", (e) => {
      if (confirm(`Batalkan pesanan ${o.nama} dan kembalikan saldonya?`)) jalankan(url, { aksi: "batal" }, e.target);
    }, true)));
  return kartu;
}

async function muatKelola() {
  if ($("panel").hidden) return;
  try {
    const t = await api("/api/admin/transaksi");
    const sidik = JSON.stringify(t);
    if (sidik === sidikKelola) return;
    sidikKelola = sidik;
    // Keep what the admin is typing when new orders arrive.
    const ketikan = [...document.querySelectorAll("#adminOrder input")].map((i) => [i.id, i.value, i === document.activeElement]);
    $("adminDeposit").replaceChildren(...(t.deposits.length ? t.deposits.map(kartuDeposit) : [el("p", { textContent: "Belum ada deposit." })]));
    $("adminOrder").replaceChildren(...(t.orders.length ? t.orders.map(kartuOrder) : [el("p", { textContent: "Belum ada pesanan." })]));
    for (const [id, value, fokus] of ketikan) {
      const i = $(id);
      if (!i || !value) continue;
      i.value = value;
      if (fokus) i.focus();
    }
  } catch (err) {
    $("pesanKelola").textContent = err.message;
    if (err.status === 401) await mulai();
  }
}

const qris = () => {
  $("lihatQris").onload = () => ($("lihatQris").hidden = false);
  $("lihatQris").src = `/qris?${Date.now()}`;
};
$("unggahQris").onchange = async (e) => {
  if (!e.target.files[0] || !confirm("Ganti gambar QRIS yang dilihat pembeli?")) return (e.target.value = "");
  try {
    await api("/api/admin/qris", "PUT", { gambar: await perkecil(e.target.files[0], 1200) });
    qris();
    $("pesanKelola").textContent = "QRIS tersimpan.";
  } catch (err) { alert(err.message); }
  e.target.value = "";
};

// Show this section whenever the panel itself is shown.
new MutationObserver(() => {
  $("kelola").hidden = $("panel").hidden;
  if (!$("panel").hidden) { sidikKelola = ""; qris(); muatKelola(); }
}).observe($("panel"), { attributes: true, attributeFilter: ["hidden"] });
setInterval(() => !document.hidden && muatKelola(), 8000);
