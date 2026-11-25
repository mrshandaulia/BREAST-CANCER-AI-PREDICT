# Backend inference dan Gemini

Backend Flask menjalankan model klasifikasi lokal dan meneruskan permintaan ringkasan/chat ke Gemini. Kunci Gemini hanya dibaca dari environment backend; jangan memasukkannya ke source code atau variabel `VITE_*`.

## Panduan rinci: perbaiki model sebelum mengaktifkan Gemini

**Tujuan tahap ini** adalah mengetahui apakah model benar-benar mengenali gambar dari pasien baru, lalu memperbaiki bagian yang terbukti bermasalah. Gemini tidak melatih atau memperbaiki model; karena itu API key Gemini tidak perlu diatur selama langkah-langkah ini.

### Sebelum mulai

Yang sudah tersedia di proyek:

- Bobot model: `backend/models/hybrid_qnn_efficientnetb0_cbam_highacc.pt`.
- Backend inferensi: `backend/app.py`.
- Delapan nama kelas yang diharapkan:

  ```text
  adenosis
  ductal_carcinoma
  fibroadenoma
  lobular_carcinoma
  mucinous_carcinoma
  papillary_carcinoma
  phyllodes_tumor
  tubular_adenoma
  ```

Yang **belum tersedia** di workspace ini adalah dataset sumber, ID pasien untuk tiap gambar, dan skrip training/evaluasi yang menghasilkan checkpoint. Jadi model belum bisa dilatih ulang hanya dengan file proyek yang sekarang. Jangan menghapus atau menimpa checkpoint lama; simpan sebagai pembanding.

### Langkah 1 — Pastikan gambar yang dipakai memang punya label tepercaya

Untuk setiap gambar, pastikan kelasnya berasal dari label dataset atau verifikasi dokter patologi, bukan tebakan dari nama file atau hasil pencarian internet. Catat juga asal gambar dan izin penggunaannya.

Gambar internet yang tidak memiliki label terverifikasi boleh dipakai untuk mencoba aplikasi, tetapi **tidak boleh dihitung sebagai bukti model benar atau salah**. Jika model tidak cocok dengan suatu gambar internet, kita belum tahu apakah model keliru atau label gambar itulah yang keliru.

### Langkah 2 — Buat daftar/manifest gambar

Buat satu file CSV, misalnya `data/manifest.csv`, dengan satu baris untuk satu gambar atau satu patch:

```csv
image_path,label,patient_id,slide_id,source
images/patient001/slide01/patch001.png,adenosis,patient001,slide01,lab_a
images/patient001/slide01/patch002.png,adenosis,patient001,slide01,lab_a
images/patient002/slide04/patch001.png,fibroadenoma,patient002,slide04,lab_a
```

`patient_id` dan `slide_id` harus konsisten: dua gambar dari pasien yang sama harus memakai ID pasien yang sama. Jangan masukkan nama atau informasi identitas pasien. Jika ID pasien tidak diketahui, jangan mengarangnya; tandai data tersebut tidak bisa dipakai untuk evaluasi terpisah-per-pasien.

### Langkah 3 — Periksa dataset sebelum training

1. Hitung berapa **pasien**, **slide**, dan **gambar** yang ada pada setiap kelas. Banyak patch belum tentu berarti banyak pasien.
2. Buka sampel gambar dari tiap kelas dan cocokkan label dengan sumber yang tepercaya.
3. Hapus dari eksperimen atau tandai file yang rusak, kosong, duplikat, salah kelas, bukan citra histopatologi, atau terlalu kecil/buram untuk dinilai.
4. Pastikan satu gambar tidak tersalin ke beberapa folder. Duplikat dapat membuat nilai evaluasi tampak lebih bagus dari kondisi nyata.
5. Simpan versi manifest dan catatan perubahan agar eksperimen bisa diulang.

Jika suatu kelas hanya berisi sedikit pasien, catat keterbatasan itu. Jangan mengatasi kekurangan pasien dengan membuat banyak patch dari pasien yang sama lalu menyebutnya banyak data independen.

### Langkah 4 — Pisahkan data berdasarkan pasien, sebelum membuat patch atau augmentasi

Kelompokkan berdasarkan `patient_id`, bukan dengan mengacak nama gambar satu per satu. Contoh pembagian awal (bukan angka wajib):

- sekitar 70% pasien untuk **train** — model belajar dari data ini;
- sekitar 15% pasien untuk **validation** — memilih preprocessing dan checkpoint;
- sekitar 15% pasien untuk **test** — pemeriksaan akhir, hanya dipakai setelah keputusan pengembangan selesai.

Jika ada beberapa gambar atau slide dari satu pasien, semuanya harus ada di split yang sama. Buat split sekali, simpan daftarnya, lalu gunakan split yang sama untuk perbandingan eksperimen. Usahakan tiap split mencakup kelas yang relevan; bila jumlah pasien terlalu sedikit untuk itu, jangan memaksakan persentase ini—gunakan bantuan ahli statistik/metode cross-validation berbasis pasien.

**Penting:** jangan melihat hasil test berulang kali untuk memilih model. Kalau test dipakai untuk mengubah preprocessing, augmentasi, atau parameter, data itu sudah menjadi bagian proses pengembangan dan tidak lagi menjadi test independen.

### Langkah 5 — Ukur checkpoint lama pada split yang benar

Sebelum melatih model baru, jalankan checkpoint lama pada validation/test yang dipisah-per-pasien. Simpan untuk setiap gambar: label sebenarnya, kelas prediksi, skor semua kelas, ID pasien/sumber anonim, dan status citra layak/tidak layak.

Buat setidaknya:

- **Confusion matrix**: tabel yang menunjukkan kelas mana tertukar dengan kelas mana.
- **Recall per kelas**: dari semua gambar yang benar-benar termasuk kelas itu, berapa banyak yang ditemukan model.
- **Precision per kelas**: dari semua gambar yang diprediksi sebagai kelas itu, berapa banyak yang benar.
- **F1 per kelas dan macro-F1**: ringkasan keseimbangan precision/recall antarkelas.
- **Jumlah pasien dan gambar per kelas**: metrik tanpa jumlah data pendukung dapat menyesatkan.

Mulai pemeriksaan kesalahan dengan membuka false positive dan false negative, terutama dari kelas yang sering tertukar. Minta verifikasi label bila gambar atau labelnya meragukan. Ini membantu membedakan masalah label, gambar, preprocessing, dan model.

### Langkah 6 — Cocokkan preprocessing dari training sampai aplikasi

Backend saat ini mengubah gambar langsung menjadi **256 × 256** lalu menormalisasi dengan statistik ImageNet. Cari tahu transformasi yang dipakai saat checkpoint lama dilatih. Jika informasinya tidak dapat ditemukan, preprocessing training checkpoint lama belum dapat dipastikan.

Pilih eksperimen yang spesifik, misalnya:

1. resize langsung ke 256 × 256 seperti backend sekarang;
2. resize dengan rasio/aspect gambar dipertahankan, lalu crop/padding yang ditetapkan;
3. mengambil patch jaringan dengan aturan yang sama pada semua gambar;
4. normalisasi warna H&E, jika metode dan parameter fit-nya hanya dihitung dari data train.

Uji **satu perubahan dalam satu eksperimen** dan bandingkan hasil pada validation set yang sama. Jangan menambahkan normalisasi warna hanya karena terlihat lebih bagus; normalisasi tersebut dapat mengubah informasi penting. Jika preprocessing baru dipilih, pakai transformasi yang identik di training, validation, test, dan aplikasi Flask.

### Langkah 7 — Latih model baru dengan data train saja

Setelah split dan preprocessing terkunci:

1. Latih model hanya menggunakan pasien di train split.
2. Gunakan validation split untuk memilih konfigurasi/checkpoint terbaik dan menghentikan training bila performa tidak membaik.
3. Gunakan augmentasi yang tidak mengubah arti histologi. Simpan konfigurasi augmentasi dan random seed.
4. Jika jumlah kelas sangat tidak seimbang, hitung ketimpangannya dahulu; baru bandingkan class weighting atau sampling pada train.
5. Jangan menggunakan gambar/patch dari validation atau test untuk memperbarui bobot.
6. Simpan bobot terbaik, urutan kelas, ukuran input, normalisasi, versi dataset, split pasien, dan hasil metrik bersama checkpoint.

Tidak ada angka epoch atau learning rate yang aman untuk ditetapkan sebelum melihat ukuran dan karakteristik dataset. Pilih nilainya lewat eksperimen terkontrol pada train/validation, bukan dengan melihat test set.

### Langkah 8 — Bandingkan model lama dan baru

Bandingkan keduanya pada **validation yang sama**. Lihat apakah perbaikan terjadi di kelas yang sebelumnya sering salah, bukan hanya kenaikan akurasi total. Periksa juga apakah satu kelas membaik dengan mengorbankan kelas lain.

Jika model baru lebih baik di validation, kunci kode, preprocessing, class mapping, dan checkpoint. Setelah itu jalankan evaluasi test satu kali. Jika hasil test buruk, jangan menyembunyikannya dengan memilih checkpoint lain berdasarkan test; kembali ke tahap pengembangan dan siapkan test independen baru untuk evaluasi akhir.

### Langkah 9 — Uji gambar dari sumber yang berbeda dengan hati-hati

Setelah test internal, cari test eksternal yang berlabel terverifikasi dan berasal dari pasien serta sumber/laboratorium yang tidak digunakan saat training. Laporkan hasil tiap sumber secara terpisah. Perbedaan warna, scanner, pembesaran, dan preparasi dapat menyebabkan penurunan performa.

Tentukan dengan dokter dan evaluator kapan aplikasi perlu menandai gambar tidak layak atau meminta peninjauan manual. Softmax tinggi **bukan** bukti prediksi pasti atau probabilitas klinis terkalibrasi. Sistem ini tetap prototipe riset sampai melalui validasi klinis dan tata kelola yang sesuai.

### Langkah 10 — Pasang model final di aplikasi

Baru setelah preprocessing/model dipilih:

1. Ekspor checkpoint final tanpa mengganti checkpoint lama.
2. Pastikan metadata memuat class mapping dan preprocessing yang benar.
3. Perbarui `backend/app.py` agar preprocessing inferensi sama persis dengan training.
4. Uji ulang beberapa gambar tetap: hasil kelas, skor, dan visualisasi Grad-CAM harus dapat direproduksi.
5. Minta dokter meninjau contoh benar dan salah, serta pastikan UI menyatakan bahwa hasil harus diverifikasi.

**Titik berhenti untuk workspace sekarang:** langkah training belum dapat dijalankan karena belum ada manifest/dataset dan skrip training. Untuk melanjutkan sampai implementasi, siapkan dataset yang berizin beserta label tepercaya dan ID pasien anonim, juga notebook/skrip training asli bila ada. Jangan mengunggah data pasien yang dapat mengidentifikasi seseorang.

### Langkah 11 — Aktifkan Gemini setelah evaluasi model selesai

Setelah keluaran model dan evaluasinya sudah disetujui, baru atur API key Gemini sesuai bagian di bawah. Gemini menerima nama kelas dan skor untuk menjelaskan peringkat keluaran model; ia tidak melatih model, tidak mengetahui proses internal model, dan tidak boleh menetapkan diagnosis.

## Batas interpretasi model saat ini

Checkpoint saat ini melaporkan akurasi uji 93,5% dan macro-F1 92,7%, tetapi metadata menyatakan `split_by_patient: false`. Karena itu, metrik tersebut belum membuktikan generalisasi pada pasien baru dan dapat terlalu optimistis. Evaluasi ulang dengan pemisahan data berdasarkan pasien dan set uji eksternal sebelum menilai kesiapan klinis.

Prediksi lokal menggunakan resize langsung ke 256 × 256 dan normalisasi ImageNet tanpa normalisasi pewarnaan. Citra dari internet dapat berbeda dari data pelatihan dalam kualitas, pewarnaan, pemotongan, pembesaran, dan sumber laboratorium. Ringkasan analisis skor menyebut kelas dengan skor tertinggi dan pembandingnya, tetapi tidak mengetahui fitur internal yang dipakai jaringan dan tidak menggantikan verifikasi patologiwan.

Grad-CAM backend memakai keluaran blok terakhir EfficientNet (`model.features[-1]`), seperti notebook Kaggle, lalu normalisasi min-max dan OpenCV `COLORMAP_JET`. Overlay alpha 0,45 memakai gambar yang sudah di-denormalisasi dari input model, sama seperti notebook; heatmap dan overlay kemudian disesuaikan ke ukuran file gambar untuk ditampilkan. Prediksi default memakai TTA (gambar asli, flip horizontal, flip vertikal, dan rotasi 90 derajat) untuk memilih kelas target dan menghitung skor seperti notebook; kirim field `tta=false` hanya bila ingin mematikannya. Backend memerlukan `opencv-python-headless` (pasang dependensi dari `backend/requirements.txt`).

## Mengaktifkan Gemini setelah model siap

Integrasi endpoint tersedia untuk ringkasan hasil dan chatbot. Buat API key di [Google AI Studio](https://aistudio.google.com/app/apikey), lalu simpan di `backend/.env` (file ini diabaikan Git):

```powershell
GEMINI_API_KEY=API_KEY_ANDA
GEMINI_MODEL=gemini-3.8-flash
```

Mulai ulang backend setelah mengubah konfigurasi:

```powershell
.\.venv\Scripts\python.exe .\app.py
```

Backend memuat `backend/.env` secara otomatis; variabel environment yang sudah disetel tetap memiliki prioritas. Default model adalah `gemini-3.8-flash`; ubah `GEMINI_MODEL` hanya ke model Gemini API yang mendukung `generateContent`. Biarkan Vite berjalan seperti biasa: proxy `/api` meneruskan permintaan ke Flask pada `127.0.0.1:5000`. Periksa `http://127.0.0.1:5000/api/gemini/status` untuk memastikan konfigurasi/model yang sedang dipakai.

Saat frontend dan backend dipasang pada domain berbeda, atur `VITE_API_BASE_URL` ke alamat backend yang dapat dijangkau browser, tanpa akhiran garis miring, sebelum menjalankan build frontend. Contoh: `VITE_API_BASE_URL=https://api.contoh.com`. Atur `FRONTEND_ORIGINS` di lingkungan backend ke origin website frontend, misalnya `https://contoh.com,https://www.contoh.com`, lalu mulai ulang backend. Tanpa `VITE_API_BASE_URL`, frontend tetap memakai `/api` pada origin website; ini cocok untuk proxy development Vite atau reverse proxy produksi. Jangan pernah menyimpan `GEMINI_API_KEY` dalam variabel `VITE_*` atau mengirimnya ke browser—kunci hanya boleh berada di `backend/.env`/environment server.

Ringkasan hasil dibuat oleh Gemini (target 220–320 kata) dari kelas keluaran model, skor seluruh kelas, perbandingan dengan runner-up, selisih skor, serta metrik evaluasi checkpoint yang tersedia. Prompt meminta uraian terarah mengenai dasar peringkat, batas makna skor, dan poin telaah dokter; model dilarang mengarang ciri morfologi karena citra tidak dikirim ke Gemini. Error Gemini HTTP 429/503 ditangani dengan pesan khusus; 500/502/503 dicoba ulang maksimal dua kali dengan jeda bertahap. Chatbot diarahkan untuk menjawab dengan konteks klinis yang relevan, menyebutkan keterbatasan/data yang belum tersedia, serta tidak memberi keputusan terapi individual. Jawaban terstruktur ditampilkan dengan judul dan daftar agar mudah ditelaah.

Ringkasan dan chatbot mengirim teks/label/skor yang relevan ke Gemini; citra histopatologi tidak dikirim. Hindari memasukkan identitas pasien dalam pesan. Jawaban Gemini tetap perlu ditelaah dokter dan bukan pengganti interpretasi preparat atau pedoman klinis.
