// Shrinks a photo in the browser before upload.
async function perkecil(file, sisi) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const skala = Math.min(1, sisi / Math.max(img.width, img.height));
    const kanvas = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * skala), height: Math.round(img.height * skala) });
    const gambar = kanvas.getContext("2d");
    gambar.fillStyle = "#fff";
    gambar.fillRect(0, 0, kanvas.width, kanvas.height);
    gambar.drawImage(img, 0, 0, kanvas.width, kanvas.height);
    return kanvas.toDataURL("image/jpeg", 0.85);
  } catch {
    throw new Error("Foto tidak bisa dibaca. Pakai file JPG atau PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
