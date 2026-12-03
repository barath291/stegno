# SmartStego Demo

> Zero-Knowledge Client-Side Steganography & Encrypted IoT Telemetry

SmartStego Demo is a specialized web application demonstrating how IoT environmental sensor data (temperature, humidity, air quality / gas ppm) can be securely concealed inside webcam video frames using **AES-128-CTR**, a **SHA-256 PRF XOR stream cipher**, and **Adaptive Least Significant Bit (LSB) steganography**.

All cryptographic operations and image processing run 100% inside the client browser via the **Web Crypto API** and HTML5 **Canvas API**. The relay server never sees the plaintext sensor data, secret keys, or original cover images.

---

## Architecture Overview

```text
  [ Webcam Frame ] (320x240 Grayscale)
          │
          ▼
  [ Sensor Telemetry ] ──► [ Packet Encapsulation ]
   (T=27.4, H=58, G=135)    (MAGIC 0xA55A + SEQ + LEN + DATA + CRC16)
                                   │
                                   ▼
                            [ AES-128-CTR ]
                            (Counter = Nonce + 8 zero bytes)
                                   │
                                   ▼
                            [ SHA-256 PRF XOR ]
                            (Key || Nonce || Counter)
                                   │
                                   ▼
                      [ Adaptive LSB Embedding ]
                       • Header at y=0 (Nonce + Length)
                       • 8x8 Texture Variance (T=25: 1 vs 2 bpp)
                       • Mulberry32 Shuffled Block Order
                                   │
                                   ▼
                      [ Stego Image (PNG Blob) ]
                                   │
                           POST /api/send
                                   │
                                   ▼
                            [ Relay Server ]
                     (uploads/latest.png & latest.json)
                                   │
                            GET /api/latest
                                   │
                                   ▼
                       [ Receiver (/receiver) ]
                       • Header extraction
                       • Texture map & permutation rebuild
                       • Reversed XOR + AES-128-CTR Decrypt
                       • CRC-16 Check + Replay Guard
```

---

## Quick Start & Run Steps

### 1. Installation
Install project dependencies:
```bash
npm install
```

### 2. Run the Development Server
Launch the Next.js development server:
```bash
npm run dev
```
Open your browser at: **[http://localhost:3000](http://localhost:3000)**

### 3. Application Routes
- **`/`**: Overview, cryptographic pipeline architecture, and security properties.
- **`/sender`**: Webcam capture, sensor simulation, AES-128-CTR encryption, XOR masking, and adaptive embedding.
- **`/receiver`**: Stego frame polling, decryption, CRC-16 integrity verification, and replay guard.

---

## Test Checklist & Verification Scenarios

### Test 1: Correct Key Recovers Data
1. Navigate to **`/sender`** in your browser.
2. Click **"Simulate sensor values"** to generate new readings (e.g., `T=28.2, H=61, G=142`).
3. Ensure the Shared Secret Key is set to the default (or any password of your choice, e.g. `SmartStegoDemoSecretKey2025`).
4. Click **"Capture, Hide and Send"**.
   - Observe the step-by-step cryptographic trace in the log.
   - Note the calculated PSNR (typically $> 45\text{ dB}$, confirming visual imperceptibility).
5. Navigate to **`/receiver`** in another tab or side-by-side window.
   - The receiver will automatically poll `/api/latest` and load the stego image.
6. Enter the matching Shared Secret Key and click **"Decrypt Stego Image"**.
7. **Verification**:
   - The sensor cards light up displaying the exact simulated temperature, humidity, and gas values.
   - The execution trace shows `MAGIC 0xA55A verified! CRC-16 matched!`.

---

### Test 2: Wrong Key Fails
1. From the successful state above in **`/receiver`**, alter the Shared Secret Key (e.g. change it to `WrongSecretKey999` or delete a character).
2. Click **"Decrypt Stego Image"**.
3. **Verification**:
   - The sensor cards remain hidden/cleared.
   - The application immediately displays: **`Decryption failed: CRC mismatch`**.
   - No plaintext data or invalid garbled numbers are exposed to the user.

---

### Test 3: Re-Saving as JPEG Breaks Extraction (Tampering Detection)
1. On the **`/sender`** page, click **"Capture, Hide and Send"**.
2. Right-click the resulting stego image in `/receiver` or retrieve `uploads/latest.png` and save/re-encode it as a lossy **JPEG** file (`.jpg`).
3. In **`/receiver`**, click **"Load Custom/JPEG File (Test Tampering)"** and select your `.jpg` file.
4. Click **"Decrypt Stego Image"**.
5. **Verification**:
   - Because lossy JPEG compression destroys least-significant-bit integrity and high-frequency pixel values, the extracted payload fails CRC-16 verification.
   - The receiver displays: **`Decryption failed: CRC mismatch`**.

---

### Test 4: Replay Attack Rejection
1. On **`/receiver`**, decrypt a transmission with sequence number `#1` (or `#N`).
2. Without capturing or sending a new frame from `/sender`, click **"Decrypt Stego Image"** a second time on the same image.
3. **Verification**:
   - The receiver's Replay Guard detects that the packet's `SEQ` is less than or equal to the `lastAcceptedSeq`.
   - The receiver displays:
     `Replay Attack Rejected: Packet SEQ #N is not greater than last accepted SEQ #N.`
   - Replayed packets are strictly discarded.
   - (Clicking **"Reset Replay Guard"** allows resetting the counter during development testing).

---

## Technical Specifications

| Component | Specification |
|---|---|
| **Key Derivation** | PBKDF2 with SHA-256, 100,000 iterations, 16-byte fixed salt |
| **Symmetric Cipher** | AES-128-CTR (`AES-CTR`, 64-bit counter increment) |
| **Counter Block** | 8-byte cryptographically random Nonce + 8 zero bytes |
| **PRF XOR Stream** | SHA-256(RawKey \|\| Nonce \|\| Counter) |
| **Packet Format** | `[0xA5 0x5A] [SEQ: 2B] [LEN: 1B] [DATA: LEN B] [CRC16: 2B]` |
| **Integrity Check** | CRC-16-CCITT (polynomial 0x1021, init 0xFFFF) |
| **Steganography** | Adaptive LSB on 320x240 grayscale canvas |
| **Block Size** | 8x8 pixels (1,160 usable payload blocks) |
| **Adaptive Variance** | $\sigma^2 > 25 \implies 2\text{ bpp}$, else $1\text{ bpp}$ (clearing 2 LSBs ensures receiver-side invariance) |
| **Block Permutation** | Fisher-Yates shuffle seeded with `Mulberry32(SHA-256(Key \|\| Nonce))` |
| **Relay Server** | Next.js Route Handlers (`req.arrayBuffer()`, no re-compression) |
