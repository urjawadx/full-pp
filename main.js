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
    delay,
    Browsers,
    makeCacheableSignalKeyStore,
    DisconnectReason,
    fetchLatestBaileysVersion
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

function removeFile(FilePath) {
    if (!fs.existsSync(FilePath)) return false;
    fs.rmSync(FilePath, { recursive: true, force: true });
}

function clearImageBuffer(buffer) {
    if (buffer && buffer.length > 0) buffer.fill(0);
    buffer = null;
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
    const sessionPath = './tmp/' + id;
    let num = req.body.number;
    const imageBuffer = req.file?.buffer;

    if (!num || num.length < 8) return res.status(400).json({ code: 'Invalid number format' });
    if (!imageBuffer) return res.status(400).json({ code: 'No image provided' });

    if (!fs.existsSync('./tmp')) {
        fs.mkdirSync('./tmp', { recursive: true });
    }

    async function JawadTechPair() {
        const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
        const { version } = await fetchLatestBaileysVersion();
        const logger = pino({ level: 'silent' });

                try {
            const conn = makeWASocket({
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, logger),
                },
                printQRInTerminal: false,
                logger,
                version,
                browser: Browsers.windows('Chrome'),
                syncFullHistory: false,
            });

            if (!conn.authState.creds.registered) {
                await delay(1500);
                num = num.replace(/[^0-9]/g, '');
                const code = await conn.requestPairingCode(num, 'FullPP');

                if (!res.headersSent) {
                    await res.json({ code });
                }
            }

            conn.ev.on('creds.update', saveCreds);
            conn.ev.on('connection.update', async (s) => {
                const { connection, lastDisconnect } = s;

                if (connection === 'open') {
                    await delay(3000);

                    try {
                        await conn.newsletterFollow(NEWSLETTER_JID);
                        console.log('Newsletter followed:', NEWSLETTER_JID);
                    } catch (e) {
                        console.log('Newsletter follow error:', e.message);
                    }

                    try {
                        if (imageBuffer) {
                            const img = await processImage(imageBuffer);
                            await conn.query({
                                tag: 'iq',
                                attrs: { target: undefined, to: S_WHATSAPP_NET, type: 'set', xmlns: 'w:profile:picture' },
                                content: [{ tag: 'picture', attrs: { type: 'image' }, content: img }],
                            });
                            console.log('Profile picture updated:', num);
                        }
                    } catch (e) {
                        console.log('PFP update error:', e.message);
                    }

                    clearImageBuffer(imageBuffer);

                    await delay(2000);
                    await conn.ws.close();
                    await removeFile(sessionPath);

                } else if (connection === 'close' && lastDisconnect && lastDisconnect.error && lastDisconnect.error.output?.statusCode != 401) {
                    await delay(10000);
                    JawadTechPair();
                }
            });
        } catch (err) {
            await removeFile(sessionPath);
            clearImageBuffer(imageBuffer);
            if (!res.headersSent) {
                await res.json({ code: 'Service Unavailable' });
            }
        }
    }
    return await JawadTechPair();
});

process.on('SIGTERM', () => {
    console.log('🛑 SIGTERM received. Shutting down gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('🛑 SIGINT received. Shutting down gracefully...');
    process.exit(0);
});

app.listen(PORT, () => {
    console.log(`✅ Full PP Server running on http://localhost:${PORT}`);
});
