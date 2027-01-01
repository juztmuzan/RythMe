# Privasi

[English](PRIVACY.md) · **Bahasa Indonesia** · [Semua dokumen](README.id.md)

RythMe tidak punya server, akun, iklan, atau pelacak sendiri. Pembuatnya tidak menerima apa pun tentang kamu: tidak ada angka pemakaian dan tidak ada laporan kerusakan.

## Yang disimpan di PC-mu

| Apa | Di mana |
|---|---|
| lagu disukai, playlist, riwayat dengar, statistik, pengaturan, profil, dan lirik buatanmu | `%APPDATA%\RythMe\library.json`, dengan salinan di `library.bak.json` |
| sampul, salinan lagu yang sudah diubah formatnya, hasil pengukuran | folder yang sama; dibuat lagi kalau tidak ada |
| stiker poster buatanmu, masing-masing dengan foto asalnya | `%APPDATA%\RythMe\stickers`, sampai stikernya kamu hapus |
| lagu yang kamu unduh | `Music\RythMe`, atau folder pilihanmu |
| model karaoke, dan lagu tanpa vokalnya | `%APPDATA%\RythMe\karaoke`; lagunya paling banyak 2 GB, sampai kamu hapus di Pengaturan |

**Foto dan video di belakang poster atau kartu lirik** hanya dibaca selama kamu membuatnya. Orang di dalamnya dicari dan dipotong di PC ini, dengan model yang sudah ada di dalam RythMe; tidak ada gambar yang dikirim ke mana pun untuk itu.

**Karaoke** memisahkan vokal di PC ini. Lagunya tidak dikirim ke mana pun untuk itu.

Berkas ini tidak dienkripsi. Cadangan yang kamu simpan juga berisi riwayat dengarmu, jadi hati-hati memberikannya ke orang lain. Cara mencadangkan, memulihkan, dan menghapusnya ada di [panduan](GUIDE.id.md#datamu), dan daftar semua berkasnya di [Architecture](ARCHITECTURE.md#saved-data) (bahasa Inggris).

**Tidak mau dicatat?** Di **Pengaturan → Riwayat dan privasi** kamu bisa mematikan penyimpanan riwayat dengar dan pencarian. Yang sudah tersimpan tetap ada sampai kamu hapus.

**Menghapus semuanya:** copot RythMe, lalu hapus `%APPDATA%\RythMe` dan, kalau tidak dibutuhkan lagi, lagu yang sudah diunduh.

## Layanan yang dihubungi

YouTube dihubungi setiap kali RythMe berjalan, karena pemutarnya dimuat di awal dan Beranda menampilkan rekomendasi YouTube Music. Sekali sehari Beranda juga menanyakan lagu yang cocok dengan lima lagu yang kamu putar, dan playlist dari dua genre; mix-nya sendiri dibuat di PC ini. Sekali sehari GitHub ditanya apakah ada yt-dlp yang lebih baru, yaitu program pengunduh lagunya, dan npm apakah ada youtubei.js yang lebih baru, yaitu modul yang membaca YouTube Music. youtubei.js yang baru dicoba dengan beberapa pencarian tetap di YouTube. Yang lain hanya dihubungi saat fiturnya kamu pakai.

| Layanan | Untuk | Yang diterimanya |
|---|---|---|
| YouTube dan YouTube Music | pemutar, rekomendasi, pencarian, video lagu, unduhan, info lagu, sampul | pencarian, lagu yang kamu putar atau unduh, dan tautan atau judul dari daftar yang kamu impor |
| Spotify | tautan playlist, sampul | tautannya |
| Google (saran pencarian) | saran, hanya saat YouTube Music tidak memberinya | yang kamu ketik di kolom pencarian |
| Apple Music, pencarian iTunes | tautan playlist, mengenali lagu untuk lirik | tautannya, atau judul dan artis |
| [Sumber lirik](FEATURES.id.md#lirik) | lirik | judul, artis, album, dan durasi |
| Deezer | data dan sampul lagu yang kamu unduh, serta isi *Lihat info* | judul dan artis |
| MyMemory | terjemahan | baris liriknya |
| GitHub (AutoEq) | koreksi headphone | model yang kamu pilih |
| GitHub (yt-dlp, FFmpeg), gyan.dev (FFmpeg), npm (youtubei.js) | versi yang lebih baru, sekali sehari dan saat kamu memilih *Cek pembaruan* | tidak ada tentang kamu atau musikmu |
| GitHub (RythMe) | RythMe versi baru, sekali sehari dan saat kamu memilih *Cek pembaruan* | tidak ada tentang kamu atau musikmu |
| npm | versi terbaru bagian lainnya, saat kamu memilih *Cek pembaruan* di Pengaturan → Modul | tidak ada tentang kamu atau musikmu |
| GitHub (Ultimate Vocal Remover) | model karaoke, sekali, setelah kamu setuju | tidak ada tentang kamu atau musikmu |

**HP-mu** terhubung langsung ke PC-mu lewat jaringanmu sendiri: [remote dari HP](GUIDE.id.md#hp-sebagai-remote) selama menyala, dan *Kirim foto bergerak ke HP* selama jendelanya terbuka. Tidak ada yang lewat layanan lain.

Seperti situs web mana pun, masing-masing juga melihat alamat internetmu. Beberapa tombol, misalnya yang mencari teks lagu di web, membuka halaman di browsermu; data yang diterima situs itu di luar kendali RythMe.
