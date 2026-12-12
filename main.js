import express from 'express';
import fs from 'fs';
import path from 'path';
import pino from 'pino';
import multer from 'multer';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { Jimp } from 'jimp';
import {
    default as makeWASocket,
    useMultiFileAuthState,
    makeCacheableSignalKeyStore,
    fetchLatestBaileysVersion,
    delay,
    Browsers,
    DisconnectReason
} from '@whiskeysockets/baileys';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8000;
const NEWSLETTER_JID = '120363430297481707@newsletter';
const S_WHATSAPP_NET = '@s.whatsapp.net';

function makeid(num = 8) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let r = '';
    for (let i = 0; i < num; i++) r += chars.charAt(Math.floor(Math.random() * chars.length));
    return r;
}

// ✅ ROBUST CLEANUP FUNCTION (Based on JAWAD-MD Bot Logic)
async function cleanupSession(sessionPath, conn) {
    try {
        // 1. Remove ALL event listeners to prevent memory leaks and ghost connections
        if (conn && conn.ev) {
            conn.ev.removeAllListeners();
        }

        // 2. Delete the session folder completely so user can re-pair fresh
        if (sessionPath && fs.existsSync(sessionPath)) {
            fs.rmSync(sessionPath, { recursive: true, force: true });
        }

        // 3. Properly close the WebSocket connection
        if (conn && conn.ws) {
            try {
                conn.ws.close();
            } catch (e) {
                // Ignore errors if socket is already closed
            }
        }

        console.log(`✅ Cleanup completed for session: ${sessionPath}`);
        return true;
    } catch (error) {
        console.error(`❌ Error during cleanup for ${sessionPath}:`, error.message);
        return false;
    }
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

async function processImage(buffer) {
    const jimp = await Jimp.read(buffer);
    const w = jimp.bitmap.width;
    const h = jimp.bitmap.height;
    // No-op crop (keeps entire image, no cropping)
    jimp.crop({ x: 0, y: 0, w, h });
    // Scale to max 720x720 while KEEPING aspect ratio
    jimp.scaleToFit({ w: 720, h: 720 });
    return await jimp.getBuffer('image/jpeg', { quality: 80 });
}

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => {
    const filePath = path.join(__dirname, 'main.html');
    if (!fs.existsSync(filePath)) {
        console.error(`CRITICAL ERROR: main.html not found at ${filePath}`);
        return res.status(404).send('Frontend file missing.');
    }
    res.sendFile(filePath);
});

app.post('/pair', upload.single('image'), async (req, res) => {
    const id = makeid();
    const sessionPath = path.join(__dirname, 'temp', id);
    let num = (req.body.number || '').replace(/[^0-9]/g, '');
    const imageBuffer = req.file?.buffer;

    if (!num || num.length < 8) return res.status(400).json({ code: 'Invalid number format' });
    if (!imageBuffer) return res.status(400).json({ code: 'No image provided' });

    if (!fs.existsSync(path.join(__dirname, 'temp'))) {
        fs.mkdirSync(path.join(__dirname, 'temp'), { recursive: true });
    }

    async function JawadTechPair() {
        const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
        const { version } = await fetchLatestBaileysVersion();
        const logger = pino({ level: 'silent' });

        try {
            const conn = makeWASocket({
                auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
                printQRInTerminal: false,
                logger,
                version,
                browser: Browsers.windows('Chrome') 
                syncFullHistory: false,
            });

            if (!conn.authState.creds.registered) {
                await delay(1500);
                const code = await conn.requestPairingCode(num);
                if (!res.headersSent) await res.json({ code });
            }

            conn.ev.on('creds.update', saveCreds);
            
            conn.ev.on('connection.update', async (s) => {
                const { connection, lastDisconnect } = s;

                if (connection === 'open') {
                    await delay(3000);
                    try { await conn.newsletterFollow(NEWSLETTER_JID); } catch (e) {}

                    try {
                        if (imageBuffer) {
                            const img = await processImage(imageBuffer);
                            await conn.query({
                                tag: 'iq', attrs: { target: undefined, to: S_WHATSAPP_NET, type: 'set', xmlns: 'w:profile:picture' },
                                content: [{ tag: 'picture', attrs: { type: 'image' }, content: img }]
                            });
                            console.log(`Profile picture updated for ${num}`);
                        }
                    } catch (e) { console.log('PFP update error:', e.message); }

                    // ✅ COMPLETELY CLOSE CONNECTION AFTER SUCCESS
                    await delay(2000);
                    await cleanupSession(sessionPath, conn);
                    
                } else if (connection === 'close') {
                    const statusCode = lastDisconnect?.error?.output?.statusCode;
                    
                    // If logged out or session invalid, clean up immediately
                    if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                        await cleanupSession(sessionPath, conn);
                        return;
                    }
                    
                    // For other disconnects, clean up so user can retry
                    console.log('Connection closed unexpectedly. Cleaning up session...');
                    await cleanupSession(sessionPath, conn);
                }
            });
        } catch (err) {
            console.error('Pairing error:', err.message);
            await cleanupSession(sessionPath, null);
            if (!res.headersSent) await res.status(500).json({ code: 'Service Unavailable' });
        }
    }
    
    return await JawadTechPair();
});

app.listen(PORT, () => {
    console.log(`✅ Full PP Server running on http://localhost:${PORT}`);
});
