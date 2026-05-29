# Game Topup Shop

Proyek ini adalah aplikasi top-up game sederhana dengan backend Python dan frontend statis.

## Siap deploy ke Render
File yang sudah ditambahkan:
- `Procfile`: `web: python server.py`
- `requirements.txt`: hanya catatan bahwa tidak ada dependensi eksternal
- `server.py`: sekarang menggunakan `PORT` dari environment dan bind ke `0.0.0.0`

## Langkah deploy ke Render
1. Push project ke GitHub:
   ```powershell
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<username>/<repo>.git
   git push -u origin main
   ```

2. Buka https://render.com dan login.
3. Klik `New` → `Web Service`.
4. Pilih repository GitHub kamu.
5. Pilih branch `main`.
6. Konfigurasi:
   - `Environment`: Python
   - `Build Command`: kosong atau `pip install -r requirements.txt`
   - `Start Command`: `python server.py`
7. Klik `Create Web Service`.

Render akan melakukan build dan memberi URL publik setelah selesai deploy.

## Jalankan lokal
1. Pastikan Python terpasang.
2. Jalankan server:
   ```powershell
   python server.py
   ```
3. Buka browser di:
   ```text
   http://localhost:8000
   ```

## Halaman penting
- Halaman utama: `public/index.html`
- Halaman admin: `public/admin-login.html`
- API utama: `http://localhost:8000/api/games`

## Catatan
- Password admin default jika belum diubah: `admin123`
- Jika menggunakan Render, aplikasi akan berjalan di port yang ditentukan Render secara otomatis.
