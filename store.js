export const defaults = {
  toko: {
    nama: "TokoNokos",
    judul: "Nomor virtual untuk terima kode OTP",
    deskripsi: "Jaga nomor pribadi Anda tetap privat. Pilih layanan, pesan, lalu terima kodenya lewat chat.",
    tombol: "Lihat harga",
    judulProduk: "Daftar harga",
    pengumuman: "Order lewat WhatsApp • Nomor hanya untuk sekali verifikasi • Dilarang untuk penipuan dan spam",
    whatsapp: "",
    warna: "#c81e1e",
    footer: "© TokoNokos",
  },
  produk: [
    ["WhatsApp", 8000], ["Telegram", 7000], ["Google / Gmail", 4000], ["Instagram", 3000],
    ["Facebook", 3000], ["TikTok", 3000], ["Shopee", 2500], ["Layanan lain", 3500],
  ].map(([nama, harga]) => ({ nama, harga, keterangan: "", tersedia: true })),
  langkah: [
    { judul: "Pilih layanan", isi: "Tekan tombol Pesan pada layanan yang Anda mau." },
    { judul: "Bayar", isi: "Admin mengirim total dan cara pembayaran di WhatsApp." },
    { judul: "Terima OTP", isi: "Pakai nomornya, admin meneruskan kode yang masuk." },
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

export function clean(input) {
  const toko = Object.fromEntries(Object.keys(defaults.toko).map((k) => [k, text(input?.toko?.[k])]));
  toko.whatsapp = toko.whatsapp.replace(/\D/g, "").replace(/^0/, "62").replace(/^8/, "628");
  if (!/^#[0-9a-f]{6}$/i.test(toko.warna)) toko.warna = defaults.toko.warna;
  const produk = list(input?.produk).map((p) => {
    const nama = text(p?.nama, 80);
    const harga = Number(p?.harga);
    if (!nama) throw new Error("Nama jualan wajib diisi.");
    if (!Number.isInteger(harga) || harga < 0 || harga > 1e9) throw new Error(`Harga "${nama}" tidak valid.`);
    return { nama, harga, keterangan: text(p.keterangan, 200), tersedia: p.tersedia !== false };
  });
  return { toko, produk, langkah: blocks(input.langkah), faq: blocks(input.faq) };
}
