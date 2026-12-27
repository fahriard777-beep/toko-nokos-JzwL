const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const rupiah = (n) => "Rp" + n.toLocaleString("id-ID");
const gerak = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let data;

function pesan({ nama, harga }) {
  if (!data.toko.whatsapp) return alert("Nomor WhatsApp admin belum diatur.");
  const teks = `Halo, saya mau pesan ${nama} (${rupiah(harga)}).`;
  window.open(`https://wa.me/${data.toko.whatsapp}?text=${encodeURIComponent(teks)}`, "_blank", "noopener");
}

function tampilkan(cari = "") {
  const hasil = data.produk.filter((p) => p.nama.toLowerCase().includes(cari.toLowerCase().trim()));
  $("daftar").replaceChildren(...hasil.map((p) => el("article", {},
    el("h3", { textContent: p.nama }),
    ...(p.keterangan ? [el("p", { textContent: p.keterangan })] : []),
    el("strong", { textContent: rupiah(p.harga) }),
    el("button", { className: "btn", textContent: p.tersedia ? "Pesan" : "Habis", disabled: !p.tersedia, onclick: () => pesan(p) }),
  )));
  $("kosong").hidden = hasil.length > 0;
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
  gsap.utils.toArray("main h2, article, .steps li, details").forEach((node) => {
    gsap.from(node, { y: 40, opacity: 0, duration: 0.6, scrollTrigger: { trigger: node, start: "top 92%", once: true } });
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
  tampilkan();
  $("cari").oninput = (e) => tampilkan(e.target.value);
  animasi();
}).catch(() => {
  document.querySelector(".hero h1").textContent = "Toko gagal dimuat. Muat ulang halaman.";
});
