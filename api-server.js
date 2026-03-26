#!/usr/bin/env node

/**
 * SpotMate REST API Server
 * Server untuk download lagu Spotify via spotmate.online
 * 
 * Usage:
 *   node api-server.js [port]
 *   
 * Example:
 *   node api-server.js 3000
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

// ========================================
// KONFIGURASI
// ========================================
let CONFIG = {
    csrfToken: '',
    cookie: ''
};

// Load .env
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
    console.log('✅ Config loaded');
    console.log(`   CSRF Token: ${CONFIG.csrfToken.substring(0, 20)}...`);
    console.log(`   Cookie: ${CONFIG.cookie.substring(0, 50)}...`);
}

// ========================================
// SPOTMATE API CLIENT
// ========================================

/**
 * Get download URL from SpotMate
 */
function getDownloadUrl(spotifyUrl) {
    return new Promise((resolve, reject) => {
        const postData = JSON.stringify({ urls: spotifyUrl });
        
        const options = {
            hostname: 'spotmate.online',
            path: '/convert',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': '*/*',
                'Accept-Language': 'en-US,en;q=0.9',
                'Origin': 'https://spotmate.online',
                'Referer': 'https://spotmate.online/',
                'Sec-Ch-Ua': '"Chromium";v="137", "Not/A)Brand";v="24"',
                'Sec-Ch-Ua-Mobile': '?1',
                'Sec-Ch-Ua-Platform': '"Android"',
                'Sec-Fetch-Dest': 'empty',
                'Sec-Fetch-Mode': 'cors',
                'Sec-Fetch-Site': 'same-origin',
                'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36',
                'x-csrf-token': CONFIG.csrfToken,
                'Cookie': CONFIG.cookie,
                'Content-Length': Buffer.byteLength(postData)
            }
        };
        
        const req = https.request(options, (res) => {
            let data = '';
            
            // Update cookies dari response
            const newCookies = res.headers['set-cookie'];
            if (newCookies) {
                const cookieString = newCookies.map(c => c.split(';')[0]).join('; ');
                if (cookieString.includes('XSRF-TOKEN') || cookieString.includes('spotmateonline_session')) {
                    CONFIG.cookie = cookieString;
                }
            }
            
            res.on('data', chunk => data += chunk);
            
            res.on('end', () => {
                try {
                    // Check if HTML (blocked)
                    if (data.trim().startsWith('<')) {
                        reject(new Error('Blocked by Cloudflare - Response: ' + data.substring(0, 200)));
                        return;
                    }
                    
                    const response = JSON.parse(data);
                    
                    if (response.error === false && response.url) {
                        resolve(response.url);
                    } else if (response.message) {
                        reject(new Error(response.message));
                    } else {
                        reject(new Error('Unknown response: ' + JSON.stringify(response)));
                    }
                } catch (e) {
                    reject(new Error(`Parse error: ${e.message} | Data: ${data.substring(0, 200)}`));
                }
            });
        });
        
        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Timeout'));
        });
        
        req.setTimeout(30000);
        req.write(postData);
        req.end();
    });
}

/**
 * Parse metadata from download URL
 */
function getMetadata(downloadUrl) {
    try {
        const url = new URL(downloadUrl);
        const nameParam = url.searchParams.get('name');
        if (nameParam) {
            try {
                const decoded = Buffer.from(nameParam, 'base64').toString('utf-8');
                return {
                    title: decoded.replace('.mp3', ''),
                    format: 'mp3'
                };
            } catch (e) {
                return {
                    title: nameParam,
                    format: 'mp3'
                };
            }
        }
    } catch (e) {}
    
    return {
        title: 'unknown',
        format: 'mp3'
    };
}

// ========================================
// HTTP SERVER
// ========================================

function createServer(port) {
    const server = http.createServer((req, res) => {
        // CORS
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Content-Type', 'application/json');
        
        if (req.method === 'OPTIONS') {
            res.writeHead(200);
            res.end();
            return;
        }
        
        const url = new URL(req.url, `http://${req.headers.host}`);
        
        // Routes
        if (url.pathname === '/health' && req.method === 'GET') {
            handleHealth(res);
        } else if (url.pathname === '/get-url' && req.method === 'POST') {
            handleGetUrl(req, res);
        } else if (url.pathname === '/download' && req.method === 'POST') {
            handleDownload(req, res);
        } else if (url.pathname === '/config' && req.method === 'GET') {
            handleGetConfig(res);
        } else if (url.pathname === '/config' && req.method === 'POST') {
            handleUpdateConfig(req, res);
        } else {
            handleNotFound(res);
        }
    });
    
    server.listen(port, () => {
        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('🚀 SpotMate API Server Running!');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`📡 Port: ${port}`);
        console.log('\n📝 Endpoints:');
        console.log('   GET  /health          - Health check');
        console.log('   GET  /config          - Get current config');
        console.log('   POST /config          - Update cookie/token');
        console.log('   POST /get-url         - Get download URL');
        console.log('   POST /download        - Get download URL + metadata');
        console.log('\n📝 Examples:');
        console.log('   curl http://localhost:' + port + '/health');
        console.log('   curl -X POST http://localhost:' + port + '/get-url \\');
        console.log('     -H "Content-Type: application/json" \\');
        console.log('     -d \'{"url":"https://open.spotify.com/track/56TRhAB4SqpRn5NdqHSAFy"}\'');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
    });
    
    return server;
}

// ========================================
// HANDLERS
// ========================================

function handleHealth(res) {
    res.writeHead(200);
    res.end(JSON.stringify({
        success: true,
        status: 'ok',
        timestamp: new Date().toISOString(),
        config: {
            hasCookie: !!CONFIG.cookie,
            hasToken: !!CONFIG.csrfToken
        }
    }));
}

function handleGetConfig(res) {
    res.writeHead(200);
    res.end(JSON.stringify({
        success: true,
        data: {
            hasCookie: !!CONFIG.cookie,
            hasToken: !!CONFIG.csrfToken,
            cookiePreview: CONFIG.cookie ? CONFIG.cookie.substring(0, 50) + '...' : null,
            tokenPreview: CONFIG.csrfToken ? CONFIG.csrfToken.substring(0, 20) + '...' : null
        }
    }));
}

function handleUpdateConfig(req, res) {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
        try {
            const { csrfToken, cookie } = JSON.parse(body);
            
            if (csrfToken) CONFIG.csrfToken = csrfToken;
            if (cookie) CONFIG.cookie = cookie;
            
            // Save to .env
            const envPath = path.join(__dirname, '.env');
            const envContent = `CSRF_TOKEN=${CONFIG.csrfToken}\n\nCOOKIE=${CONFIG.cookie}\n`;
            fs.writeFileSync(envPath, envContent);
            
            res.writeHead(200);
            res.end(JSON.stringify({
                success: true,
                message: 'Config updated',
                data: {
                    hasCookie: !!CONFIG.cookie,
                    hasToken: !!CONFIG.csrfToken
                }
            }));
        } catch (e) {
            res.writeHead(400);
            res.end(JSON.stringify({
                success: false,
                error: 'Invalid JSON: ' + e.message
            }));
        }
    });
}

function handleGetUrl(req, res) {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
        try {
            const { url } = JSON.parse(body);
            
            if (!url || !url.includes('spotify.com')) {
                res.writeHead(400);
                res.end(JSON.stringify({
                    success: false,
                    error: 'Invalid or missing Spotify URL'
                }));
                return;
            }
            
            console.log(`📥 Request: ${url}`);
            
            const downloadUrl = await getDownloadUrl(url);
            const metadata = getMetadata(downloadUrl);
            
            console.log(`✅ Success: ${downloadUrl.substring(0, 50)}...`);
            
            res.writeHead(200);
            res.end(JSON.stringify({
                success: true,
                data: {
                    spotifyUrl: url,
                    downloadUrl: downloadUrl,
                    ...metadata
                }
            }));
        } catch (error) {
            console.error(`❌ Error: ${error.message}`);
            res.writeHead(500);
            res.end(JSON.stringify({
                success: false,
                error: error.message,
                hint: 'Cookie/Token mungkin expired. Update via POST /config'
            }));
        }
    });
}

function handleDownload(req, res) {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
        try {
            const { url } = JSON.parse(body);
            
            if (!url || !url.includes('spotify.com')) {
                res.writeHead(400);
                res.end(JSON.stringify({
                    success: false,
                    error: 'Invalid or missing Spotify URL'
                }));
                return;
            }
            
            console.log(`📥 Download request: ${url}`);
            
            const downloadUrl = await getDownloadUrl(url);
            const metadata = getMetadata(downloadUrl);
            
            console.log(`✅ Success: ${downloadUrl.substring(0, 50)}...`);
            
            res.writeHead(200);
            res.end(JSON.stringify({
                success: true,
                data: {
                    spotifyUrl: url,
                    downloadUrl: downloadUrl,
                    downloadPath: null, // File tidak di-download, hanya URL
                    ...metadata
                }
            }));
        } catch (error) {
            console.error(`❌ Error: ${error.message}`);
            res.writeHead(500);
            res.end(JSON.stringify({
                success: false,
                error: error.message
            }));
        }
    });
}

function handleNotFound(res) {
    res.writeHead(404);
    res.end(JSON.stringify({
        success: false,
        error: 'Not found',
        endpoints: {
            'GET /health': 'Health check',
            'GET /config': 'Get config',
            'POST /config': 'Update config',
            'POST /get-url': 'Get download URL',
            'POST /download': 'Get download URL + metadata'
        }
    }));
}

// ========================================
// MAIN
// ========================================

const PORT = process.argv[2] ? parseInt(process.argv[2], 10) : 3000;

loadConfig();
createServer(PORT);

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n\n👋 Shutting down...');
    process.exit(0);
});
