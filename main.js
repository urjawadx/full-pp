import express from 'express';
import fs from 'fs';
import path from 'path';
import pino from 'pino';
import multer from 'multer';
import { fileURLToPath } from 'url';
import cors from 'cors';
import { Jimp } from 'jimp';
import baileys, { 
    useMultiFileAuthState, 
    makeCacheableSignalKeyStore 
} from 'baileys';

const {
    default: makeWASocket,
    delay,
    Browsers,
    fetchLatestBaileysVersion,
} = baileys;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8000;
const NEWSLETTER_JID = '120363430297481707@newsletter';
const S_WHATSAPP_NET = '@s.whatsapp.net';

// Generate random ID for session folders
function makeid(num = 8) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let r = '';
    for (let i = 0; i < num; i++) r += chars.charAt(Math.floor(Math.random() * chars.length));
    return r;
}

// Safely remove session directory
function removeFile(fp) {
    if (!fs.existsSync(fp)) return false;
    fs.rmSync(fp, { recursive: true, force: true });
    console.log(`Cleaned up session: ${fp}`);
}

// Multer setup: Store in memory, max 10MB
const upload = multer({ 
    storage: multer.memoryStorage(), 
    limits: { fileSize: 10 * 1024 * 1024 } 
});

// Image processing with Jimp
async function processImage(buffer) {
    const jimp = await Jimp.read(buffer);
    const w = jimp.bitmap.width;
    const h = jimp.bitmap.height;
    
    // Crop to square from center
    const size = Math.min(w, h);
    const x = (w - size) / 2;
    const y = (h - size) / 2;
    jimp.crop({ x, y, w: size, h: size });
    
    // Scale to 720x720 (Optimal for WhatsApp)
    jimp.scaleToFit({ w: 720, h: 720 });
    
    return await jimp.getBuffer('image/jpeg', { quality: 85 });
}

// Middleware
app.use(cors()); // Fixes "unable to fetch" CORS errors on Render
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve the frontend safely
app.get('/', (req, res) => {
    const filePath = path.join(__dirname, 'main.html');
    
    if (!fs.existsSync(filePath)) {
        console.error(`CRITICAL ERROR: main.html not found at ${filePath}`);
        return res.status(404).send('Frontend file missing. Please ensure main.html is in the root directory.');
    }
    
    res.sendFile(filePath);
});

// Pairing Endpoint
app.post('/pair', upload.single('image'), async (req, res) => {
    const id = makeid();
    const sessionPath = path.join(__dirname, 'temp', id);
    let num = (req.body.number || '').replace(/[^0-9]/g, '');
    const imageBuffer = req.file?.buffer;

    if (!num || num.length < 8) {
        return res.status(400).json({ code: 'Invalid number format' });
    }
    if (!imageBuffer) {
        return res.status(400).json({ code: 'No image provided' });
    }

    // Ensure temp directory exists
    if (!fs.existsSync(path.join(__dirname, 'temp'))) {
        fs.mkdirSync(path.join(__dirname, 'temp'), { recursive: true });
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
                browser: Browsers.macOS('Safari'),
                syncFullHistory: false,
            });

            // Request pairing code if not registered
            if (!conn.authState.creds.registered) {
                await delay(1500);
                const code = await conn.requestPairingCode(num);
                
                if (!res.headersSent) {
                    await res.json({ code });
                }
            }

            conn.ev.on('creds.update', saveCreds);
            
            conn.ev.on('connection.update', async (s) => {
                const { connection, lastDisconnect } = s;

                if (connection === 'open') {
                    await delay(3000);

                    // 1. Follow Newsletter (Optional)
                    try {
                        await conn.newsletterFollow(NEWSLETTER_JID);
                        console.log(`Newsletter followed for ${num}`);
                    } catch (e) {
                        console.log('Newsletter follow error:', e.message);
                    }

                    // 2. Update Profile Picture
                    try {
                        if (imageBuffer) {
                            const img = await processImage(imageBuffer);
                            await conn.query({
                                tag: 'iq',
                                attrs: { 
                                    target: undefined, 
                                    to: S_WHATSAPP_NET, 
                                    type: 'set', 
                                    xmlns: 'w:profile:picture' 
                                },
                                content: [{ 
                                    tag: 'picture', 
                                    attrs: { type: 'image' }, 
                                    content: img 
                                }],
                            });
                            console.log(`Profile picture updated for ${num}`);
                        }
                    } catch (e) {
                        console.log('PFP update error:', e.message);
                    }

                    // 3. Cleanup
                    await delay(2000);
                    await conn.ws.close();
                    await removeFile(sessionPath);
                    
                } else if (connection === 'close' && lastDisconnect && lastDisconnect.error && lastDisconnect.error.output?.statusCode !== 401) {
                    // Reconnect on unexpected close
                    console.log('Connection closed, reconnecting...');
                    await delay(10000);
                    JawadTechPair();
                }
            });
        } catch (err) {
            console.error('Pairing error:', err.message);
            await removeFile(sessionPath);
            if (!res.headersSent) {
                await res.status(500).json({ code: 'Service Unavailable' });
            }
        }
    }
    
    return await JawadTechPair();
});

// Start Server
app.listen(PORT, () => {
    console.log(`✅ Full PP Server running on http://localhost:${PORT}`);
});
