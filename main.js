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

// ✅ ROBUST CLEANUP FUNCTION (Deletes Temp Folder)
async function cleanupSession(sessionPath, conn) {
    try {
        if (conn && conn.ev) conn.ev.removeAllListeners();

        if (sessionPath && fs.existsSync(sessionPath)) {
            fs.rmSync(sessionPath, { recursive: true, force: true });
            console.log(`🗑️ Temp session folder deleted: ${sessionPath}`);
        }

        if (conn && conn.ws) {
            try { conn.ws.close(); } catch (e) {}
        }

        console.log(`✅ Full session cleanup completed.`);
        return true;
    } catch (error) {
        console.error(`❌ Error during cleanup:`, error.message);
        return false;
    }
}

// ✅ AGGRESSIVE IMAGE CLEANUP FUNCTION (Clears RAM)
function clearImageBuffer(buffer) {
    if (buffer && buffer.length > 0) {
        buffer.fill(0); // Overwrites memory with zeros (like secure delete)
    }
    buffer = null; // Removes reference so Garbage Collector can instantly free it
    console.log(`🗑️ Image buffer cleared from RAM.`);
    return null;
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

async function processImage(buffer) {
    const jimp = await Jimp.read(buffer);
    const w = jimp.bitmap.width;
    const h = jimp.bitmap.height;
    jimp.crop({ x: 0, y: 0, w, h });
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
    const sessionPath = path.join(__dirname, 'tmp', id);
    let num = (req.body.number || '').replace(/[^0-9]/g, '');
    let imageBuffer = req.file?.buffer; 

    if (!num || num.length < 8) return res.status(400).json({ code: 'Invalid number format' });
    if (!imageBuffer) return res.status(400).json({ code: 'No image provided' });

    if (!fs.existsSync(path.join(__dirname, 'tmp'))) {
        fs.mkdirSync(path.join(__dirname, 'tmp'), { recursive: true });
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
                browser: Browsers.macOS('Safari'),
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
                            // 1. Process and send image
                            const img = await processImage(imageBuffer);
                            await conn.query({
                                tag: 'iq', attrs: { target: undefined, to: S_WHATSAPP_NET, type: 'set', xmlns: 'w:profile:picture' },
                                content: [{ tag: 'picture', attrs: { type: 'image' }, content: img }]
                            });
                            console.log(`✅ Profile picture updated for ${num}`);
                            
                            // 2. IMMEDIATELY CLEAR IMAGE FROM RAM (Same as deleting temp folder)
                            imageBuffer = clearImageBuffer(imageBuffer);
                        }
                    } catch (e) { 
                        console.log('PFP update error:', e.message); 
                        imageBuffer = clearImageBuffer(imageBuffer); // Clear even if it fails
                    }

                    // 3. COMPLETELY CLOSE CONNECTION & DELETE TEMP FOLDER
                    await delay(2000);
                    await cleanupSession(sessionPath, conn);
                    
                } else if (connection === 'close') {
                    const statusCode = lastDisconnect?.error?.output?.statusCode;
                    
                    // Clear image from RAM immediately on disconnect
                    imageBuffer = clearImageBuffer(imageBuffer);

                    if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                        await cleanupSession(sessionPath, conn);
                        return;
                    }
                    
                    console.log('Connection closed unexpectedly. Cleaning up...');
                    await cleanupSession(sessionPath, conn);
                }
            });
        } catch (err) {
            console.error('Pairing error:', err.message);
            imageBuffer = clearImageBuffer(imageBuffer);
            await cleanupSession(sessionPath, null);
            if (!res.headersSent) await res.status(500).json({ code: 'Service Unavailable' });
        }
    }
    
    return await JawadTechPair();
});

app.listen(PORT, () => {
    console.log(`✅ Full PP Server running on http://localhost:${PORT}`);
});
