const $ = (id) => document.getElementById(id);
const form = $("akun");
const tombol = form.querySelector(".btn");
let daftar = false;

$("ganti").onclick = () => {
  daftar = !daftar;
  form.querySelector("h1").textContent = daftar ? "Daftar Pembeli" : "Login Pembeli";
  tombol.textContent = daftar ? "Daftar" : "Masuk";
  $("ganti").textContent = daftar ? "Sudah punya akun? Masuk" : "Belum punya akun? Daftar";
  $("password").autocomplete = daftar ? "new-password" : "current-password";
  $("password").minLength = daftar ? 8 : 0;
  $("pesan").textContent = "";
};

form.onsubmit = async (e) => {
  e.preventDefault();
  tombol.disabled = true;
  $("pesan").textContent = "";
  try {
    const res = await fetch(daftar ? "/api/akun/daftar" : "/api/akun/masuk", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: $("username").value, password: $("password").value }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    location.href = "/";
  } catch (err) {
    // A TypeError or SyntaxError means no usable answer from the server.
    $("pesan").textContent = err.name === "Error" ? err.message : "Tidak bisa terhubung ke server. Coba lagi.";
    tombol.disabled = false;
  }
};
