<div align="center">

# **Full PP**

**High-quality WhatsApp profile pictures. Without the crop.**

<br/>

> ⚠️ **Disclaimer:** This project is for educational purposes only. Not affiliated with WhatsApp. I am not responsible for anything. This project is created strictly for educational and research purposes only. Any misuse of this tool for unauthorized activities, spamming, or violating WhatsApp's Terms of Service is entirely the user's responsibility. Use it at your own risk.

<br/>

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/urjawadx/full-pp)

</div>

---

### 📖 About

Full PP is a free, privacy-focused web tool designed to help users set high-resolution WhatsApp profile pictures without the usual cropping or compression issues. By leveraging the power of the Baileys library, it allows users to pair their devices securely via an 8-digit code and update their profile picture in seconds. 

All processing is done in-memory, meaning your data is never stored on our servers.

---

### ✨ Features

- 🖼️ **Full Resolution:** Images are automatically cropped and scaled to 720×720 for optimal WhatsApp quality.
- 🔒 **Zero Data Storage:** Your phone number, images, and session files are held in memory only and permanently deleted after pairing.
- ⚡ **Instant Pairing:** Get an 8-digit pairing code in seconds. No QR codes or second devices required.
- 📱 **Mobile-First:** Fully responsive design that works smoothly on any device or browser.
- 🆓 **100% Free:** No hidden charges, subscriptions, or premium tiers.

---

### 🔄 How it Works

1. **Enter your number:** Provide your WhatsApp number including the country code.
2. **Upload your picture:** Select any JPG, PNG, or WEBP image (up to 10 MB).
3. **Generate code:** Click the button to receive your secure 8-digit pairing code.
4. **Link in WhatsApp:** Open WhatsApp, go to **Linked Devices → Link with Phone Number**, and enter the code. Your picture updates automatically!

---

### ℹ️ About Baileys

This project uses [Baileys](https://github.com/WhiskeySockets/Baileys), an open-source TypeScript library that implements the WhatsApp Web API. It powers the secure multi-device pairing and messaging functionality used in this tool. You can learn more about Baileys from its official repository.

---

### 🛠️ Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **WhatsApp API:** [Baileys](https://github.com/WhiskeySockets/Baileys)
- **Image Processing:** Jimp
- **File Uploads:** Multer
- **Logging:** Pino

---

### 📦 Local Installation

Follow these steps to run Full PP on your own machine:

**1. Clone the repository:**
```bash
git clone https://github.com/urjawadx/full-pp.git
```

**2. Navigate to the project folder:**
```bash
cd full-pp
```

**3. Install the required dependencies:**
```bash
npm install
```

**4. Start the server:**
```bash
node main.js
```
