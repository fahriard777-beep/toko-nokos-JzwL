export const defaults = {
  toko: {
    nama: "TokoNokos",
    judul: "Nomor virtual untuk terima kode OTP",
    deskripsi: "Jaga nomor pribadi Anda tetap privat. Isi saldo, pilih layanan, lalu nomor dan kode OTP muncul di menu Pesanan.",
    tombol: "Order Sekarang",
    judulProduk: "Daftar harga",
    pengumuman: "Bayar pakai saldo • Nomor hanya untuk sekali verifikasi • Dilarang untuk penipuan dan spam",
    whatsapp: "",
    pembayaran: "Scan QRIS, lalu unggah bukti transfer.",
    warna: "#c81e1e",
    kategori: "Nokos Indonesia, Nokos Luar Negeri, Centang Biru",
    footer: "© TokoNokos",
  },
  produk: [
    ["WhatsApp", 3000], ["Shopee", 2000], ["Telegram", 5000], ["Google / Gmail", 4000],
    ["Instagram", 3000], ["Facebook", 3000], ["TikTok", 3000],
  ].map(([nama, harga]) => ({
    nama, aplikasi: nama, negara: "Indonesia", kategori: "Nokos Indonesia",
    harga, pengiriman: "Proses admin", keterangan: "", foto: "", tersedia: true,
  })),
  langkah: [
    { judul: "Isi saldo", isi: "Daftar, lalu deposit dan unggah bukti transfer. Saldo masuk setelah dikonfirmasi admin." },
    { judul: "Order", isi: "Pilih layanan dan tekan Beli. Harga dipotong dari saldo." },
    { judul: "Terima OTP", isi: "Nomor dan kode OTP muncul di menu Pesanan." },
  ],
  faq: [
    { judul: "Apa itu nokos?", isi: "Nomor kosong atau nomor virtual untuk menerima SMS verifikasi." },
    { judul: "Kalau OTP tidak masuk?", isi: "Hubungi admin untuk ganti nomor atau pengembalian dana." },
    { judul: "Ada larangan pemakaian?", isi: "Ada. Nomor tidak boleh dipakai untuk penipuan, spam, atau mengambil alih akun orang lain." },
  ],
};

const text = (v, max = 500) => String(v ?? "").trim().slice(0, max);
const list = (v) => {
  if (!Array.isArray(v) || v.length > 200) throw new Error("Daftar tidak valid (maksimal 200).");
  return v;
};
const blocks = (v) => list(v).map((x) => ({ judul: text(x?.judul, 120), isi: text(x?.isi, 1000) })).filter((x) => x.judul);

export const categories = (toko) => toko.kategori.split(",").map((k) => k.trim()).filter(Boolean);

// Only small inline pictures, so a saved value can never be a link or a script.
const photo = (v, nama) => {
  if (!v) return "";
  if (typeof v !== "string" || v.length > 80_000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v))
    throw new Error(`Foto "${nama}" tidak valid.`);
  return v;
};

// Also used on load, so data saved before a field existed gets its default.
export function clean(input) {
  const toko = Object.fromEntries(Object.entries(defaults.toko).map(([k, v]) => [k, text(input?.toko?.[k] ?? v)]));
  toko.whatsapp = toko.whatsapp.replace(/\D/g, "").replace(/^0/, "62").replace(/^8/, "628");
  if (!/^#[0-9a-f]{6}$/i.test(toko.warna)) toko.warna = defaults.toko.warna;
  const produk = list(input?.produk).map((p) => {
    const nama = text(p?.nama, 80);
    const harga = Number(p?.harga);
    if (!nama) throw new Error("Nama jualan wajib diisi.");
    if (!Number.isInteger(harga) || harga < 0 || harga > 1e9) throw new Error(`Harga "${nama}" tidak valid.`);
    return {
      nama,
      aplikasi: text(p.aplikasi, 80) || nama,
      negara: text(p.negara, 60) || "Indonesia",
      kategori: text(p.kategori, 60) || categories(toko)[0] || "",
      harga,
      pengiriman: text(p.pengiriman, 60) || "Proses admin",
      keterangan: text(p.keterangan, 200),
      foto: photo(p.foto, nama),
      tersedia: p.tersedia !== false,
    };
  });
  return { toko, produk, langkah: blocks(input.langkah), faq: blocks(input.faq) };
}
