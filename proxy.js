require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

// Enable trust proxy for Dokploy/Traefik
app.enable('trust proxy');

// Enable CORS
// Enable CORS
app.use(cors({
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'OPTIONS', 'HEAD', 'PUT'],
    allowedHeaders: ['Content-Type', 'Range', 'Authorization', 'X-Requested-With'],
    exposedHeaders: ['Content-Length', 'Content-Range', 'Content-Type']
}));

// Parse raw body for POST requests
app.use(express.raw({ type: '*/*', limit: '10mb' }));



// Proxy endpoint
app.all('/proxy', async (req, res) => {
    const { url, headers } = req.query;

    if (!url) {
        return res.status(400).send('Missing "url" query parameter');
    }

    try {
        // Decode custom headers
        let requestHeaders = {};
        if (headers) {
            try {
                const decoded = Buffer.from(headers, 'base64').toString('utf-8');
                requestHeaders = JSON.parse(decoded);
            } catch (e) {
                console.error('[PROXY] Error parsing headers:', e);
            }
        }

        // Add User-Agent
        if (!requestHeaders['User-Agent']) {
            requestHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
        }

        console.log(`\n[PROXY] Request: ${url.substring(0, 100)}...`);

        // Make the request
        const axiosConfig = {
            method: req.method,
            url: url,
            headers: requestHeaders,
            responseType: 'arraybuffer',
            validateStatus: () => true,
            maxRedirects: 5
        };

        if (req.method !== 'GET' && req.method !== 'HEAD' && req.body) {
            axiosConfig.data = req.body;
        }

        const response = await axios(axiosConfig);

        console.log(`[PROXY] Response: ${response.status} - ${response.headers['content-type']}`);

        // Forward status
        res.status(response.status);

        // Forward headers
        if (response.headers['content-type']) {
            res.setHeader('Content-Type', response.headers['content-type']);
        }

        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Type, Content-Length');

        // CRÍTICO: Si es un MPD, reescribir URLs relativas a absolutas
        if (response.headers['content-type']?.includes('dash+xml') || url.includes('.mpd')) {
            let mpdContent = response.data.toString('utf-8');

            // Extraer la base URL del MPD (todo hasta el último /)
            const baseUrl = url.substring(0, url.lastIndexOf('/') + 1);
            console.log(`[PROXY] Rewriting MPD - Base URL: ${baseUrl.substring(0, 60)}...`);

            // Reemplazar URLs relativas por absolutas
            // Buscar patrones como: media="archivo.mp4" o initialization="archivo.mp4"
            mpdContent = mpdContent.replace(
                /(media|initialization)="(?!http)([^"]+)"/g,
                (match, attr, relativeUrl) => {
                    const absoluteUrl = baseUrl + relativeUrl;
                    return `${attr}="${absoluteUrl}"`;
                }
            );

            res.send(mpdContent);
        } else {
            // Para otros archivos (segmentos de video), enviar tal cual
            res.send(response.data);
        }

    } catch (error) {
        console.error('[PROXY] Error:', error.message);
        res.status(500).send('Proxy Error: ' + error.message);
    }
});

app.listen(PORT, () => {
    console.log(`\n✓ Proxy server running on http://localhost:${PORT}`);
    console.log(`✓ Usage: /proxy?url=TARGET_URL&headers=BASE64_HEADERS\n`);
});
