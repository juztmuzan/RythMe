# Kompatibilitas

[English](COMPATIBILITY.md) · **Bahasa Indonesia** · [Semua dokumen](README.id.md)

*Diuji* berarti sebuah rilis sudah dicoba di sana. *Seharusnya bisa* berarti mestinya berfungsi, tapi belum ada yang mencobanya untuk proyek ini.

## Windows

| Sistem | Keadaan |
|---|---|
| Windows 11, 64-bit (x64) | diuji |
| Windows 10, 64-bit (x64) | seharusnya bisa |
| Windows 11 di ARM | belum diuji; RythMe tidak punya versi ARM |
| Windows 32-bit, Windows 8.1 dan yang lebih lama | tidak didukung |
| macOS, Linux | tidak didukung |

## PC-nya

| | |
|---|---|
| Memori dan prosesor | Tidak ada batas minimum yang pasti. Dengan memori kurang dari sekitar 5,5 GB atau prosesor kurang dari 4 thread, *Otomatis* mulai di *Hemat*; lihat [Di laptop yang lambat](GUIDE.id.md#di-laptop-yang-lambat). |
| Grafis | Tanpa kartu grafis yang berfungsi RythMe tetap jalan, dalam mode *Hemat*. |
| Karaoke | Perlu kartu grafis yang bisa dipakai Chromium untuk menghitung (WebGPU); kalau tidak ada, RythMe memberi tahu. Diuji di satu PC, dengan kartu NVIDIA. Pemakaian memori naik sampai sekitar 1 GB selama beberapa detik saat modelnya dimuat, lalu umumnya 200–390 MB. |
| Layar | Jendelanya paling kecil 980 × 640. |
| Disk | Sekitar 290 MB setelah terpasang di drive NTFS, sekitar 600 MB kalau Windows tidak bisa mengompresnya. Sediakan 1 GB saat memasang. |
| Internet | Perlu untuk YouTube Music, mencari lirik, terjemahan, dan pembaruan. File dan lagu yang sudah diunduh bisa diputar tanpa internet. |

## Setelan Windows yang berpengaruh

| Setelan | Yang terjadi |
|---|---|
| Smart App Control menyala | Windows memblokir installernya; lihat [cara memasang](INSTALL.id.md#diblokir-windows-dan-tidak-ada-tombol-run-anyway). |
| PowerShell diblokir, misalnya di kantor atau sekolah | Musik tetap jalan, tapi suaranya bisa putus sebentar, memori menganggur tidak dikembalikan, dan RythMe tidak tahu kalau aplikasi lain bersuara atau memenuhi layar. |
| Firewall memblokir RythMe | Remote dari HP tidak bisa dibuka, dan HP tidak bisa mengambil foto bergerak. |

## Lainnya

- **Remote dari HP:** HP dengan browser terbaru di jaringan yang sama. Jaringan tamu biasanya memisahkan perangkat.
- **Foto bergerak:** sudah diuji di HP iQOO (Android), yang galeri dan WhatsApp-nya mengenalinya sebagai foto bergerak, dan di Google Foto. Seharusnya bisa di Samsung, vivo, OPPO, realme, OnePlus, dan Xiaomi. Huawei dan Honor memakai cara sendiri yang tidak dibuat RythMe. Di iPhone, JPG dan MOV-nya harus masuk sebagai pasangan; ini belum ada yang mencoba. WhatsApp di PC dan beberapa aplikasi lain menampilkannya sebagai foto diam.
- **File lagu:** daftar formatnya ada di [Musik di PC](FEATURES.id.md#musik-di-pc).
- **Versi lama:** RythMe yang lebih baru memakai pustaka dari semua versi sebelumnya, termasuk Lumewave. Kembali ke versi lama tidak didukung: simpan cadangan dulu.
- **YouTube Music, Spotify, dan sumber lirik** bisa berubah kapan saja dan berhenti berfungsi, apa pun PC-mu.

Berhasil atau tidak di sistem yang *seharusnya bisa* atau *belum diuji*? [Beri tahu kami](SUPPORT.id.md).
