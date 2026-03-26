#!/usr/bin/env node

/**
 * SpotMate Scraper & Downloader - Cloudflare Bypass Version
 * Auto scrape dan download lagu dari Spotify via spotmate.online
 * 
 * Usage:
 *   node scraper.js <spotify_url>              - Download single track
 *   node scraper.js <spotify_url> --info       - Get info only
 *   node scraper.js --batch urls.txt           - Batch download
 *   node scraper.js --api                      - Run as REST API server
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

// ========================================
// KONFIGURASI
// ========================================
const CONFIG = {
    host: 'spotmate.online',
    path: '/convert',
    outputDir: './downloads',
    csrfToken: '',
    cookie: '',
    userAgent: '',
    headers: {}
};

// User-Agent rotation untuk menghindari deteksi
const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'
];

// ========================================
// CONFIG LOADER
// ========================================
function loadConfig() {
    const envPath = path.join(__dirname, '.env');
    
    if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf-8');
        const lines = content.split('\n');
        
        for (const line of lines) {
            const [key, ...valueParts] = line.split('=');
            if (key && valueParts.length > 0) {
                const value = valueParts.join('=').trim();
                if (key.trim() === 'CSRF_TOKEN') CONFIG.csrfToken = value;
                else if (key.trim() === 'COOKIE') CONFIG.cookie = value;
            }
        }
    }
    
    // Pilih random user-agent
    CONFIG.userAgent = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
    
    updateHeaders();
}

function updateHeaders() {
    CONFIG.headers = {
        'Content-Type': 'application/json',
        'Accept': '*/*',
        'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
        'Origin': 'https://spotmate.online',
        'Referer': 'https://spotmate.online/',
        'Sec-Ch-Ua': '"Not_A Brand";v="8", "Chromium";v="120"',
        'Sec-Ch-Ua-Mobile': '?0',
        'Sec-Ch-Ua-Platform': '"Windows"',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-origin',
        'User-Agent': CONFIG.userAgent,
        'x-csrf-token': CONFIG.csrfToken,
        'Cookie': CONFIG.cookie,
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
    };
}

// ========================================
// CLOUDFLARE BYPASS - SESSION MANAGER
// ========================================
class SessionManager {
    constructor() {
        this.sessions = new Map();
        this.maxAge = 2 * 60 * 60 * 1000; // 2 jam
    }
    
    get(sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session) return null;
        
        if (Date.now() - session.created > this.maxAge) {
            this.sessions.delete(sessionId);
            return null;
        }
        
        return session;
    }
    
    set(sessionId, data) {
        this.sessions.set(sessionId, {
            ...data,
            created: Date.now()
        });
    }
    
    clear() {
        this.sessions.clear();
    }
}

const sessionManager = new SessionManager();

/**
 * Initialize session dengan mendapatkan cookie dan CSRF token baru
 */
async function initSession() {
    const sessionId = 'default';
    
    return new Promise((resolve, reject) => {
        const options = {
            hostname: CONFIG.host,
            path: '/en1',
            method: 'GET',
            headers: {
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                'User-Agent': CONFIG.userAgent,
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache'
            }
        };
        
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            
            res.on('end', () => {
                try {
                    // Extract cookies dari response headers
                    const cookies = res.headers['set-cookie'] || [];
                    const cookieString = cookies.map(c => c.split(';')[0]).join('; ');
                    
                    // Extract CSRF token dari HTML
                    const csrfMatch = data.match(/name="csrf-token"\s+content="([^"]+)"/i) ||
                                     data.match(/_csrf"\s+content="([^"]+)"/i) ||
                                     data.match(/XSRF-TOKEN=([^;]+)/i);
                    
                    const csrfToken = csrfMatch ? csrfMatch[1] : CONFIG.csrfToken;
                    
                    if (cookieString) {
                        CONFIG.cookie = cookieString;
                        CONFIG.csrfToken = csrfToken;
                        updateHeaders();
                        
                        sessionManager.set(sessionId, {
                            cookie: cookieString,
                            csrfToken: csrfToken
                        });
                        
                        resolve({ cookie: cookieString, csrfToken: csrfToken });
                    } else {
                        // Gunakan cookie lama jika tidak dapat yang baru
                        resolve({ cookie: CONFIG.cookie, csrfToken: CONFIG.csrfToken });
                    }
                } catch (e) {
                    resolve({ cookie: CONFIG.cookie, csrfToken: CONFIG.csrfToken });
                }
            });
        });
        
        req.on('error', () => {
            resolve({ cookie: CONFIG.cookie, csrfToken: CONFIG.csrfToken });
        });
        
        req.on('timeout', () => {
            req.destroy();
            resolve({ cookie: CONFIG.cookie, csrfToken: CONFIG.csrfToken });
        });
        
        req.end();
    });
}

// ========================================
// CORE FUNCTIONS
// ========================================

/**
 * Get download URL dari SpotMate dengan retry logic
 */
async function getDownloadUrl(spotifyUrl, retryCount = 0) {
    const maxRetries = 3;
    
    // Auto init session jika cookie kosong
    if (!CONFIG.cookie || !CONFIG.csrfToken) {
        await initSession();
    }
    
    const postData = JSON.stringify({ urls: spotifyUrl });
    
    const options = {
        hostname: CONFIG.host,
        path: CONFIG.path,
        method: 'POST',
        headers: {
            ...CONFIG.headers,
            'Content-Length': Buffer.byteLength(postData),
            'x-csrf-token': CONFIG.csrfToken
        }
    };
    
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let data = '';
            
            // Handle cookies dari response
            const newCookies = res.headers['set-cookie'];
            if (newCookies) {
                const cookieString = newCookies.map(c => c.split(';')[0]).join('; ');
                CONFIG.cookie = cookieString;
                updateHeaders();
            }
            
            res.on('data', chunk => data += chunk);
            
            res.on('end', () => {
                try {
                    // Detect HTML response (blocked by Cloudflare)
                    if (data.trim().startsWith('<!DOCTYPE') || data.trim().startsWith('<html')) {
                        if (retryCount < maxRetries) {
                            // Retry dengan session baru
                            console.log(`🔄 Cloudflare detected, retrying... (${retryCount + 1}/${maxRetries})`);
                            initSession().then(() => {
                                setTimeout(() => {
                                    getDownloadUrl(spotifyUrl, retryCount + 1)
                                        .then(resolve)
                                        .catch(reject);
                                }, 1000 * (retryCount + 1));
                            });
                            return;
                        }
                        reject(new Error('Blocked by Cloudflare. Try updating cookie manually from browser.'));
                        return;
                    }
                    
                    // Detect Cloudflare challenge page
                    if (data.includes('cf-browser-verification') || data.includes('cf_chl_opt')) {
                        if (retryCount < maxRetries) {
                            console.log(`🔄 Cloudflare challenge, retrying... (${retryCount + 1}/${maxRetries})`);
                            initSession().then(() => {
                                setTimeout(() => {
                                    getDownloadUrl(spotifyUrl, retryCount + 1)
                                        .then(resolve)
                                        .catch(reject);
                                }, 2000 * (retryCount + 1));
                            });
                            return;
                        }
                        reject(new Error('Cloudflare challenge page detected'));
                        return;
                    }
                    
                    const response = JSON.parse(data);
                    
                    if (response.error === false && response.url) {
                        resolve(response.url);
                    } else if (response.message) {
                        reject(new Error(response.message));
                    } else {
                        reject(new Error('API returned unknown response'));
                    }
                    
                } catch (e) {
                    if (e.message.includes('Blocked') || e.message.includes('challenge')) {
                        reject(e);
                        return;
                    }
                    
                    if (retryCount < maxRetries) {
                        console.log(`🔄 Parse error, retrying... (${retryCount + 1}/${maxRetries})`);
                        initSession().then(() => {
                            setTimeout(() => {
                                getDownloadUrl(spotifyUrl, retryCount + 1)
                                    .then(resolve)
                                    .catch(reject);
                            }, 1000);
                        });
                        return;
                    }
                    
                    reject(new Error(`Parse Error: ${e.message} | Response: ${data.substring(0, 200)}`));
                }
            });
        });
        
        req.on('error', (err) => {
            if (retryCount < maxRetries) {
                console.log(`🔄 Connection error, retrying... (${retryCount + 1}/${maxRetries})`);
                setTimeout(() => {
                    getDownloadUrl(spotifyUrl, retryCount + 1)
                        .then(resolve)
                        .catch(reject);
                }, 2000 * (retryCount + 1));
                return;
            }
            reject(new Error(`Request failed: ${err.message}`));
        });
        
        req.on('timeout', () => {
            req.destroy();
            if (retryCount < maxRetries) {
                console.log(`🔄 Timeout, retrying... (${retryCount + 1}/${maxRetries})`);
                setTimeout(() => {
                    getDownloadUrl(spotifyUrl, retryCount + 1)
                        .then(resolve)
                        .catch(reject);
                }, 2000 * (retryCount + 1));
                return;
            }
            reject(new Error('Request timeout'));
        });
        
        req.setTimeout(30000);
        req.write(postData);
        req.end();
    });
}

/**
 * Get metadata dari download URL
 */
async function getMetadata(downloadUrl) {
    try {
        const urlObj = new URL(downloadUrl);
        const nameParam = urlObj.searchParams.get('name');
        
        if (nameParam) {
            try {
                const decoded = Buffer.from(nameParam, 'base64').toString('utf-8');
                return {
                    filename: decoded.replace('.mp3', ''),
                    format: 'mp3'
                };
            } catch (e) {
                return {
                    filename: nameParam,
                    format: 'mp3'
                };
            }
        }
    } catch (e) {}
    
    return {
        filename: 'track_' + Date.now(),
        format: 'mp3'
    };
}

/**
 * Sanitize filename
 */
function sanitizeFilename(name) {
    return name
        .replace(/[<>:"/\\|?*]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 200);
}

/**
 * Format bytes
 */
function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Download file dengan progress
 */
async function downloadFile(url, outputPath) {
    return new Promise((resolve, reject) => {
        const client = url.startsWith('https') ? https : http;
        
        client.get(url, (res) => {
            if (res.statusCode === 302 || res.statusCode === 301) {
                downloadFile(res.headers.location, outputPath).then(resolve).catch(reject);
                return;
            }
            
            const totalSize = parseInt(res.headers['content-length'] || '0', 10);
            let downloaded = 0;
            
            const file = fs.createWriteStream(outputPath);
            
            res.on('data', (chunk) => {
                downloaded += chunk.length;
                if (totalSize > 0) {
                    const percent = ((downloaded / totalSize) * 100).toFixed(1);
                    process.stdout.write(`\r⬇️  Downloading: ${percent}% (${formatBytes(downloaded)}/${formatBytes(totalSize)})`);
                }
            });
            
            res.pipe(file);
            
            file.on('finish', () => {
                file.close();
                console.log();
                resolve(outputPath);
            });
            
            res.on('error', (err) => {
                fs.unlink(outputPath, () => {});
                reject(err);
            });
        });
    });
}

/**
 * Download single track
 */
async function downloadTrack(spotifyUrl, outputDir = null) {
    outputDir = outputDir || CONFIG.outputDir;
    
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }
    
    console.log('🎵 SpotMate Scraper & Downloader');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`📎 URL: ${spotifyUrl}`);
    console.log('⏳ Getting download URL...');
    
    const downloadUrl = await getDownloadUrl(spotifyUrl);
    console.log(`✅ Download URL obtained`);
    
    const metadata = await getMetadata(downloadUrl);
    const safeFilename = sanitizeFilename(metadata.filename);
    const outputPath = path.join(outputDir, `${safeFilename}.mp3`);
    
    console.log(`📁 File: ${safeFilename}.mp3`);
    console.log('⏳ Downloading...');
    
    await downloadFile(downloadUrl, outputPath);
    
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('✅ Download Complete!');
    console.log(`📂 Saved to: ${path.resolve(outputPath)}`);
    console.log(`📊 Size: ${formatBytes(fs.statSync(outputPath).size)}`);
    
    return {
        success: true,
        path: outputPath,
        downloadUrl: downloadUrl,
        metadata: metadata
    };
}

/**
 * Batch download
 */
async function batchDownload(urls, options = {}) {
    const {
        outputDir = CONFIG.outputDir,
        delay = 2000,
        retries = 3
    } = options;
    
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }
    
    console.log('🚀 SpotMate Batch Downloader');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`📁 Output: ${outputDir}`);
    console.log(`📊 Total: ${urls.length} tracks`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    
    const results = [];
    
    for (let i = 0; i < urls.length; i++) {
        const url = urls[i];
        const trackNum = i + 1;
        
        console.log(`\n[${trackNum}/${urls.length}] ${url}`);
        console.log('─'.repeat(40));
        
        let success = false;
        let attempt = 0;
        
        while (!success && attempt < retries) {
            attempt++;
            try {
                const result = await downloadTrack(url, outputDir);
                results.push({ url, ...result, status: 'success' });
                success = true;
            } catch (error) {
                console.log(`❌ Attempt ${attempt} failed: ${error.message}`);
                if (attempt >= retries) {
                    results.push({ url, error: error.message, status: 'failed' });
                    console.log(`⏭️  Skipping to next track...`);
                } else {
                    console.log(`🔄 Retrying in 3 seconds...`);
                    await new Promise(r => setTimeout(r, 3000));
                }
            }
        }
        
        if (i < urls.length - 1) {
            console.log(`⏳ Waiting ${delay/1000}s before next download...`);
            await new Promise(r => setTimeout(r, delay));
        }
    }
    
    const successCount = results.filter(r => r.status === 'success').length;
    const failedCount = results.filter(r => r.status === 'failed').length;
    
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📊 BATCH DOWNLOAD SUMMARY');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`✅ Success: ${successCount}`);
    console.log(`❌ Failed: ${failedCount}`);
    console.log(`📁 Total: ${results.length}`);
    console.log(`💾 Output: ${path.resolve(outputDir)}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    
    return results;
}

// ========================================
// REST API SERVER
// ========================================
async function startApiServer(port = 3000) {
    loadConfig();
    
    const server = http.createServer(async (req, res) => {
        // CORS headers
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Content-Type', 'application/json');
        
        if (req.method === 'OPTIONS') {
            res.writeHead(200);
            res.end();
            return;
        }
        
        const url = new URL(req.url, `http://${req.headers.host}`);
        
        // Health check
        if (url.pathname === '/health') {
            res.writeHead(200);
            res.end(JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }));
            return;
        }
        
        // Download endpoint
        if (url.pathname === '/download' && req.method === 'POST') {
            let body = '';
            
            req.on('data', chunk => {
                body += chunk.toString();
            });
            
            req.on('end', async () => {
                try {
                    const { url: spotifyUrl, infoOnly } = JSON.parse(body);
                    
                    if (!spotifyUrl || !spotifyUrl.includes('spotify.com')) {
                        res.writeHead(400);
                        res.end(JSON.stringify({ 
                            success: false, 
                            error: 'Invalid or missing Spotify URL' 
                        }));
                        return;
                    }
                    
                    // Info only mode
                    if (infoOnly) {
                        const downloadUrl = await getDownloadUrl(spotifyUrl);
                        const metadata = await getMetadata(downloadUrl);
                        
                        res.writeHead(200);
                        res.end(JSON.stringify({
                            success: true,
                            data: {
                                spotifyUrl,
                                downloadUrl,
                                ...metadata
                            }
                        }));
                        return;
                    }
                    
                    // Full download mode
                    const outputDir = path.join(__dirname, 'api-downloads');
                    const result = await downloadTrack(spotifyUrl, outputDir);
                    
                    res.writeHead(200);
                    res.end(JSON.stringify({
                        success: true,
                        data: result
                    }));
                    
                } catch (error) {
                    res.writeHead(500);
                    res.end(JSON.stringify({ 
                        success: false, 
                        error: error.message 
                    }));
                }
            });
            
            return;
        }
        
        // Get URL endpoint (tanpa download)
        if (url.pathname === '/get-url' && req.method === 'POST') {
            let body = '';
            
            req.on('data', chunk => {
                body += chunk.toString();
            });
            
            req.on('end', async () => {
                try {
                    const { url: spotifyUrl } = JSON.parse(body);
                    
                    if (!spotifyUrl || !spotifyUrl.includes('spotify.com')) {
                        res.writeHead(400);
                        res.end(JSON.stringify({ 
                            success: false, 
                            error: 'Invalid or missing Spotify URL' 
                        }));
                        return;
                    }
                    
                    const downloadUrl = await getDownloadUrl(spotifyUrl);
                    const metadata = await getMetadata(downloadUrl);
                    
                    res.writeHead(200);
                    res.end(JSON.stringify({
                        success: true,
                        data: {
                            spotifyUrl,
                            downloadUrl,
                            ...metadata
                        }
                    }));
                    
                } catch (error) {
                    res.writeHead(500);
                    res.end(JSON.stringify({ 
                        success: false, 
                        error: error.message 
                    }));
                }
            });
            
            return;
        }
        
        // 404
        res.writeHead(404);
        res.end(JSON.stringify({ error: 'Not found' }));
    });
    
    server.listen(port, () => {
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('🚀 SpotMate API Server Running!');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`📡 Port: ${port}`);
        console.log('\n📝 Endpoints:');
        console.log('   GET  /health           - Health check');
        console.log('   POST /download         - Download track (save to file)');
        console.log('   POST /get-url          - Get download URL only');
        console.log('\n📝 Example requests:');
        console.log('   curl -X POST http://localhost:3000/get-url \\');
        console.log('     -H "Content-Type: application/json" \\');
        console.log('     -d \'{"url":"https://open.spotify.com/track/xxxxx"}\'');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    });
}

// ========================================
// CLI
// ========================================
async function main() {
    loadConfig();
    
    const args = process.argv.slice(2);
    
    if (args.length === 0) {
        console.log(`
🎵 SpotMate Scraper & Downloader
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Usage:
  node scraper.js <spotify_url>              Download single track
  node scraper.js <spotify_url> --info       Get info only (no download)
  node scraper.js --batch urls.txt           Batch download from file
  node scraper.js --api [port]               Run as REST API server

Options:
  --output <dir>    Set output directory (default: ./downloads)
  --delay <ms>      Delay between batch downloads (default: 2000)
  --retries <num>   Number of retries for failed downloads (default: 3)
  --help            Show this help message

Examples:
  node scraper.js https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy
  node scraper.js --batch spotify_urls.txt
  node scraper.js --api 3000
  node scraper.js <url> --output ./music

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        `);
        process.exit(0);
    }
    
    // API mode
    if (args[0] === '--api') {
        const port = parseInt(args[1] || '3000', 10);
        await startApiServer(port);
        return;
    }
    
    // Parse options
    const options = {
        outputDir: CONFIG.outputDir,
        delay: 2000,
        retries: 3
    };
    
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--output' && args[i + 1]) {
            options.outputDir = args[++i];
        } else if (args[i] === '--delay' && args[i + 1]) {
            options.delay = parseInt(args[++i], 10);
        } else if (args[i] === '--retries' && args[i + 1]) {
            options.retries = parseInt(args[++i], 10);
        }
    }
    
    // Batch mode
    if (args[0] === '--batch') {
        const file = args[1];
        if (!file) {
            console.log('❌ Error: Please specify URLs file');
            process.exit(1);
        }
        
        if (!fs.existsSync(file)) {
            console.log(`❌ Error: File ${file} not found`);
            process.exit(1);
        }
        
        const urls = fs.readFileSync(file, 'utf-8')
            .split('\n')
            .map(u => u.trim())
            .filter(u => u && u.includes('spotify.com'));
        
        if (urls.length === 0) {
            console.log('❌ Error: No valid Spotify URLs found');
            process.exit(1);
        }
        
        await batchDownload(urls, options);
        
    } else if (args[0] === '--help') {
        args[0] = '';
        main();
        
    } else {
        const spotifyUrl = args.find(a => a.includes('spotify.com'));
        
        if (!spotifyUrl) {
            console.log('❌ Error: No valid Spotify URL provided');
            process.exit(1);
        }
        
        if (args.includes('--info')) {
            console.log('🎵 Getting info...');
            const downloadUrl = await getDownloadUrl(spotifyUrl);
            const metadata = await getMetadata(downloadUrl);
            
            console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            console.log('📊 Track Info:');
            console.log(`   Title: ${metadata.filename}`);
            console.log(`   Format: ${metadata.format}`);
            console.log(`   Download URL: ${downloadUrl}`);
            console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        } else {
            await downloadTrack(spotifyUrl, options.outputDir);
        }
    }
}

// Export untuk module usage
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        getDownloadUrl,
        downloadTrack,
        batchDownload,
        getMetadata,
        initSession,
        startApiServer,
        CONFIG
    };
}

// Run CLI jika bukan module
if (require.main === module) {
    main().catch(err => {
        console.error('\n❌ Fatal Error:', err.message);
        console.error('\n💡 Tips:');
        console.error('   • Make sure cookie/token in .env is still valid');
        console.error('   • Check your internet connection');
        console.error('   • Try running: node scraper.js --api');
        process.exit(1);
    });
}
