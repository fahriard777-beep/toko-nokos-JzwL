const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const rupiah = (n) => "Rp" + n.toLocaleString("id-ID");
const gerak = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let data;
let akun = null;

function pesan({ nama, negara, harga }) {
  if (!data.toko.whatsapp) return alert("Nomor WhatsApp admin belum diatur.");
  const teks = `Halo, saya mau pesan ${nama} - ${negara} (${rupiah(harga)}).${akun ? ` Username saya: ${akun}.` : ""}`;
  window.open(`https://wa.me/${data.toko.whatsapp}?text=${encodeURIComponent(teks)}`, "_blank", "noopener");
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
    el("button", { className: "btn", textContent: p.tersedia ? "Beli" : "Habis", disabled: !p.tersedia, onclick: () => pesan(p) }),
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
  gsap.registerPlugin(ScrollTrigger);
  gsap.from(".nav", { y: -40, opacity: 0, duration: 0.6 });
  gsap.from(".hero > *", { y: 50, opacity: 0, duration: 0.8, stagger: 0.15, ease: "power3.out" });
  // Latar melayang terus
  gsap.utils.toArray(".latar i").forEach((bola, i) => {
    gsap.to(bola, { x: "random(-200,200)", y: "random(-160,160)", scale: "random(0.8,1.4)",
      duration: 5 + i, repeat: -1, repeatRefresh: true, yoyo: true, ease: "sine.inOut" });
  });
  gsap.to("#jalur", { xPercent: -50, duration: 30, repeat: -1, ease: "none" });
  gsap.to(".latar", { yPercent: -12, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 1 } });
  gsap.utils.toArray("main h2, #daftar, .steps li, details").forEach((node) => {
    gsap.from(node, { y: 40, opacity: 0, duration: 0.6, scrollTrigger: { trigger: node, start: "top 98%", once: true } });
  });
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
  animasi();
}).catch(() => {
  document.querySelector(".hero h1").textContent = "Toko gagal dimuat. Muat ulang halaman.";
});

// Logged-in buyers see their name; clicking it logs them out.
fetch("/api/akun").then((r) => r.json()).then(({ nama }) => {
  if (!nama) return;
  akun = nama;
  Object.assign($("masuk"), { textContent: `Keluar (${nama})`, onclick: async (e) => {
    e.preventDefault();
    await fetch("/api/akun/keluar", { method: "POST" });
    location.reload();
  } });
}).catch(() => {});
