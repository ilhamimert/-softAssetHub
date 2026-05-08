# İsoft Asset Hub

Broadcast yayın sektörü için geliştirilmiş dijital varlık yönetim sistemi. LAN sunucusunda çalışan, React tabanlı web arayüzü ve Node.js REST API'den oluşan tam stack uygulama.

## Özellikler

- **Varlık Yönetimi** — Yayın materyallerinin merkezi takibi
- **Gerçek Zamanlı İzleme** — WebSocket üzerinden anlık durum güncellemeleri
- **JWT Kimlik Doğrulama** — Access token (1 saat) + refresh token
- **API Dokümantasyonu** — Swagger UI (`/api/v1/docs`)
- **QR Kod** — Varlıklar için QR kod oluşturma
- **Rate Limiting** — Login, refresh ve API endpoint'leri için ayrı limitler
- **Çok Dilli** — i18next ile dil desteği
- **Koyu Tema** — Amber + Cyan aksan renkleriyle özel tasarım

## Teknik Stack

| Bileşen | Teknoloji |
|---------|-----------|
| Frontend | React 19 + TypeScript + Vite 7 |
| Stil | Tailwind CSS v4 |
| State | Zustand + TanStack Query |
| Backend | Node.js v20 + Express |
| Veritabanı | PostgreSQL |
| Kimlik Doğrulama | JWT + bcrypt |
| Deployment | PM2 + Nginx (Ubuntu LAN) |

## Kurulum

### Gereksinimler

- Node.js >= 18
- PostgreSQL
- Python 3 (deployment scripti için)

### Backend

```bash
cd backend
npm install
```

`.env` dosyası oluştur:

```env
JWT_SECRET=en_az_32_karakter_uzun_secret
JWT_REFRESH_SECRET=en_az_32_karakter_uzun_refresh_secret
DATABASE_URL=postgresql://kullanici:sifre@localhost:5432/asset_hub
ALLOWED_ORIGINS=http://localhost:3000
```

```bash
npm start
```

API: `http://localhost:5000`
Swagger: `http://localhost:5000/api/v1/docs`

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Arayüz: `http://localhost:3000`

## Deployment (LAN Sunucu)

```bash
python _deploy_ssh.py
```

SSH üzerinden sunucuya bağlanır, git pull çeker, build alır ve PM2 ile yeniden başlatır.

## API Endpointleri

| Endpoint | Açıklama |
|----------|----------|
| `GET /health` | Servis sağlık kontrolü |
| `POST /api/v1/auth/login` | Giriş |
| `POST /api/v1/auth/refresh` | Token yenile |
| `GET /api/v1/docs` | Swagger dokümantasyonu |
| `WS /monitoring/realtime` | Gerçek zamanlı izleme |

## Proje Yapısı

```
├── backend/
│   ├── src/
│   │   ├── app.js          ← Express + middleware
│   │   ├── config/         ← Veritabanı bağlantısı
│   │   └── routes/         ← API route'ları
│   ├── database/           ← SQL şemaları
│   └── server.js           ← Giriş noktası
└── frontend/
    ├── src/
    │   ├── api/            ← Axios istemcisi
    │   ├── types/          ← TypeScript arayüzleri
    │   └── main.tsx        ← Giriş noktası
    └── vite.config.ts
```