# 🎵 SpotMate REST API Documentation

REST API untuk download lagu dari Spotify via spotmate.online

## 🚀 Quick Start

```bash
# Start server
cd /storage/emulated/0/Download/Reqable/spotmate1/
node api-server.js 3000

# Test
curl http://localhost:3000/health
```

## 📡 Endpoints

### 1. GET /health
Health check endpoint.

**Response:**
```json
{
  "success": true,
  "status": "ok",
  "timestamp": "2026-03-26T16:55:46.635Z",
  "config": {
    "hasCookie": true,
    "hasToken": true
  }
}
```

---

### 2. GET /config
Get current configuration (cookie & token status).

**Response:**
```json
{
  "success": true,
  "data": {
    "hasCookie": true,
    "hasToken": true,
    "cookiePreview": "XSRF-TOKEN=eyJpdiI6...",
    "tokenPreview": "s1ydRjn3Qr6GQnT..."
  }
}
```

---

### 3. POST /config
Update cookie and CSRF token.

**Request:**
```bash
curl -X POST http://localhost:3000/config \
  -H "Content-Type: application/json" \
  -d '{
    "csrfToken": "your_csrf_token",
    "cookie": "your_cookie_string"
  }'
```

**Response:**
```json
{
  "success": true,
  "message": "Config updated",
  "data": {
    "hasCookie": true,
    "hasToken": true
  }
}
```

---

### 4. POST /get-url
Get download URL from Spotify URL.

**Request:**
```bash
curl -X POST http://localhost:3000/get-url \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy"
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "spotifyUrl": "https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy",
    "downloadUrl": "https://rapid.dlapi.app/download/tracks/654398?api=12&expires=1774586925&format=mp3&name=U08gQVNVLm1wMw%3D%3D&signature=...",
    "title": "SO ASU",
    "format": "mp3"
  }
}
```

---

### 5. POST /download
Get download URL with metadata (similar to /get-url).

**Request:**
```bash
curl -X POST http://localhost:3000/download \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy"
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "spotifyUrl": "https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy",
    "downloadUrl": "https://rapid.dlapi.app/download/tracks/654398?api=12&expires=...&format=mp3&name=...&signature=...",
    "downloadPath": null,
    "title": "SO ASU",
    "format": "mp3"
  }
}
```

---

## 🔧 Error Responses

### 400 Bad Request
```json
{
  "success": false,
  "error": "Invalid or missing Spotify URL"
}
```

### 500 Internal Server Error
```json
{
  "success": false,
  "error": "Blocked by Cloudflare - Response: ...",
  "hint": "Cookie/Token mungkin expired. Update via POST /config"
}
```

### 404 Not Found
```json
{
  "success": false,
  "error": "Not found",
  "endpoints": {
    "GET /health": "Health check",
    "GET /config": "Get config",
    "POST /config": "Update config",
    "POST /get-url": "Get download URL",
    "POST /download": "Get download URL + metadata"
  }
}
```

---

## 📝 Cara Mendapatkan Cookie & Token

1. **Buka Browser** (Chrome/Firefox)
2. **Buka** https://spotmate.online
3. **Download 1 lagu** manual
4. **Buka DevTools** (F12) → Network tab
5. **Cari request** ke `/convert`
6. **Copy** nilai:
   - `x-csrf-token` header → jadi `csrfToken`
   - `cookie` header → jadi `cookie`
7. **Update** via `POST /config` atau edit file `.env`

---

## 🛠️ Integrasi Contoh

### Python
```python
import requests

API_URL = "http://localhost:3000"

def get_download_url(spotify_url):
    response = requests.post(
        f"{API_URL}/get-url",
        json={"url": spotify_url}
    )
    data = response.json()
    
    if data["success"]:
        return data["data"]["downloadUrl"]
    else:
        raise Exception(data["error"])

# Usage
url = get_download_url("https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy")
print(f"Download URL: {url}")
```

### JavaScript/Node.js
```javascript
const axios = require('axios');

const API_URL = 'http://localhost:3000';

async function getDownloadUrl(spotifyUrl) {
    const response = await axios.post(`${API_URL}/get-url`, {
        url: spotifyUrl
    });
    
    if (response.data.success) {
        return response.data.data.downloadUrl;
    } else {
        throw new Error(response.data.error);
    }
}

// Usage
const url = await getDownloadUrl('https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy');
console.log(`Download URL: ${url}`);
```

### PHP
```php
<?php
function getDownloadUrl($spotifyUrl) {
    $ch = curl_init('http://localhost:3000/get-url');
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
        'url' => $spotifyUrl
    ]));
    
    $response = curl_exec($ch);
    $data = json_decode($response, true);
    
    if ($data['success']) {
        return $data['data']['downloadUrl'];
    } else {
        throw new Exception($data['error']);
    }
}

// Usage
$url = getDownloadUrl('https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy');
echo "Download URL: $url\n";
?>
```

---

## ⚠️ Troubleshooting

### Error: "Blocked by Cloudflare"
- Cookie/token sudah expired
- Update via `POST /config` dengan cookie baru

### Error: "Timeout"
- Cek koneksi internet
- Server spotmate mungkin down

### Server tidak bisa start
- Pastikan port 3000 tidak digunakan
- Cek file `.env` ada di folder yang sama

---

## 📁 Struktur File

```
spotmate1/
├── api-server.js       # REST API server
├── scraper.js          # CLI scraper (original)
├── .env                # Config file
├── README.md           # Dokumentasi ini
└── downloads/          # Output folder
```

---

## 🔐 Security Notes

- ⚠️ **Jangan expose API ke public internet** tanpa authentication
- ⚠️ Cookie dan token adalah sensitive data
- ⚠️ Gunakan hanya untuk **personal use**
- ⚠️ Hormati hak cipta musik

---

## 📊 Rate Limits

Server spotmate.online memiliki limit:
- **60 requests per jam**
- Jika exceed, tunggu 1 jam atau gunakan cookie baru

---

**Made with ❤️ for Termux users**
