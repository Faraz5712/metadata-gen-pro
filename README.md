# MetaStock AI — World-Class Microstock Metadata Studio

> **Engineered specifically for Adobe Stock, Shutterstock, and Vecteezy contributors.**  
> Powered by Groq's ultra-fast Llama 3.2 Vision engine (500+ tokens/sec), Google Gemini Vision, and OpenAI ChatGPT (GPT-4o / GPT-4.1 / GPT-5).

---

## 🚀 Quick Launch (Windows)

Simply **double-click** the file:
```cmd
Start-MetadataGen.bat
```
This automatically starts both the local backend server and Vite frontend, and opens your browser at:
👉 **`http://localhost:5173`**

*(Alternatively, open terminal in this folder and run `npm run dev`)*

---

## ☁️ Cloud Hosting (Render)

The repository includes a `render.yaml` Blueprint for deploying both the React app and its API server as one service. In Render, create a new Blueprint and connect this GitHub repository; Render will build and deploy the `master` branch. The free service may take a short time to wake after being idle.

Before inviting users, configure Google sign-in:

1. In Google Cloud Console, create a **Web application** OAuth client. Add the deployed site URL (and `http://localhost:5173` for local development) to **Authorized JavaScript origins**. This app uses the popup credential flow, so no redirect URI is needed.
2. Set `VITE_GOOGLE_CLIENT_ID` in the frontend build environment and set the same value as `GOOGLE_CLIENT_ID` on the Node server.
3. Set `SESSION_SECRET` on the Node server to a long random value (32+ characters). The server uses it to sign an HttpOnly, SameSite session cookie.

The first Google sign-in is treated as registration; no separate registration form is needed. In production, API routes require a valid session. During local Vite development, authentication is disabled so the existing local workflow still works.

No AI key is bundled with the deployment. Users add their own Groq, Gemini, or OpenAI keys in **Settings**. Keys stay in that browser's `localStorage` and are not synced with the Google account (or isolated by Google account on a shared browser). The key manager links to each provider's official key page and includes short setup instructions. In production, server-side provider keys are disabled by default; only enable `ALLOW_SHARED_PROVIDER_KEYS=true` if you intend every signed-in user to spend that shared quota.

**Vercel hosting:** the included `vercel.mjs` proxies same-origin `/api/*` requests to the Render Express service. Deploy the included Render Blueprint first, then set `RENDER_API_URL` in the Vercel project to the service's HTTPS origin (for example, `https://your-service.onrender.com`) for Production, Preview, and Development. Also set `VITE_GOOGLE_CLIENT_ID` in Vercel for each environment. Set the same client ID as `VITE_GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_ID` in Render; the Blueprint generates `SESSION_SECRET` there. Set the Google OAuth client's authorized JavaScript origin to the Vercel site URL. The Vercel project root must be the repository root so it reads `vercel.mjs`; redeploy after configuring the variables. Render's free service may sleep when idle and take a short time to wake.

---

## 🌟 Key Features

### 1. Visual Drag & Drop Ingestion
- Drag & drop small or medium batches of `.jpg`, `.jpeg`, `.png`, `.webp`, `.eps`, `.ai` files.
- Choose whether each uploaded batch should be renamed to its metadata titles; keeping original filenames is selected by default, and exported CSVs use the matching filenames.
- Visual thumbnail cards with instant status indicators.

### 2. Multi-AI Vision Engine
- **Groq Vision (Primary)**: Uses `llama-3.2-11b-vision-preview` or `llama-3.2-90b-vision-preview` for sub-second visual analysis of subject, composition, colors, and mood.
- **Google Gemini (Optional Alternative)**: Built-in support for `gemini-1.5-flash`, `gemini-1.5-pro`, and `gemini-2.0-flash`.
- **OpenAI ChatGPT (Optional Alternative)**: Built-in support for `gpt-4o`, `gpt-4o-mini`, `gpt-4.1`, `gpt-4.1-mini`, `gpt-4-turbo`, `gpt-5` and `gpt-5-mini`. Use **Auto-Select** to let the app pick the best model available on your account.
- **Switch Anytime**: Pick the engine from the **AI Engine Provider** dropdown in the Control Hub — Groq, Gemini, or OpenAI.
- **API Key Vault**: Enter your keys directly inside the **Settings** modal in the UI. Groq, Gemini, and OpenAI keys can all be stored side by side and are kept in your local browser storage.
- **Multi-Key Pools + Auto Failover**: Add **multiple API keys per engine**. In sequential mode, keys are tried top-to-bottom; when a key hits its rate limit (429 / quota exceeded) it is marked **Limit Reached** and the next active key is used automatically. Each key's remaining requests/tokens is shown live in the key manager, and last-used settings are restored on the next launch.
- **Parallel Batch Generation**: Parallel mode processes up to one file per active API key at a time. Switch to sequential mode to use automatic key failover for each file.
- **Server-side Fallback**: Keys can also be placed in `server/.env` as `GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` (the UI key always wins).

### 3. The Adobe Stock Top 10 Priority Ranking
- Adobe Stock’s search engine weighs the **first 10 keywords** for ~80% of search ranking.
- MetaStock AI automatically detects the core literal subject and actions and places the **top 10 highest-value commercial keywords first**, highlighted with special `#1` to `#10` purple rank badges.

### 4. Trademark & Rejection Shield
- Automatic rejection protection: Filters out trademarked brand names (e.g., Apple, Nike, Tesla, Photoshop, Midjourney) and banned spam keywords (e.g., "4K", "8K", "best", "wallpaper") that cause instant stock rejections.

### 5. In-File IPTC / EXIF Ingestion (For JPEGs)
- One-click **"Embed IPTC & Download"**: Injects the Title, Description, and Keywords directly into the JPEG file headers (`XPTitle`, `XPKeywords`, `ImageDescription`).
- When uploaded to Adobe Stock or Shutterstock, the metadata **auto-populates with zero typing required!**

### 6. 1-Click Platform CSV Exporters
- **Adobe Stock CSV**: Formatted to official schema (`Filename, Title, Keywords, Category, Releases`).
- **Shutterstock CSV**: Formatted to official schema (`Filename, Description, Keywords, Categories, Illustration`).
- **Vecteezy CSV**: Formatted to official schema (`Filename, Title, Description, Keywords, License`).
- **Magnific CSV**: Formatted for Magnific (`Filename, Title, Tags, Prompt`).
- **CSV-only ZIP**: Download separate Adobe Stock and Magnific CSVs without including the image files.

### 7. Adobe Stock Tracker + Cross-Site Duplicate Finder
- Track any Adobe Stock contributor, keyword, or single asset, plus Shutterstock, Magnific/Freepik and **Europosters** catalogs.
- **Europosters tracker**: browse the public Europosters / Art Lab catalog by artist name or artist URL (`/marketplace/artist-v…`), **contributor/profile URL** (`/search/?q=210954549`) or an 8+ digit Adobe contributor ID, exact product ID/URL (`…-v182616`), or keyword. Profile searches load the contributor's **real Adobe Stock catalog** — the same catalog behind Europosters Art Lab — because Europosters itself blocks automated reads (Cloudflare). Product IDs are matched strictly, and because Europosters publishes **no** download/sales/purchase/view counters or prices, those fields are shown honestly as "not published" instead of being invented (Adobe download/view figures are labelled as such).
- **Cross-Site Duplicate Finder**: For any tracked asset (or the whole visible page) the app searches other stock sites, downloads their thumbnails, computes a **perceptual dHash** of each image, and reports exact/near duplicates with a confidence level and direct link.
- **Live sites**: Freepik, Magnific, Vecteezy, **Europosters**, Shutterstock, Dreamstime, Depositphotos, Alamy, iStock, and 123RF. Freepik/Magnific/Vecteezy are queried directly; the rest — including Cloudflare-protected sites like Europosters — are reached through Bing's cached image index, so no API key is needed (Shutterstock's own API key gives richer results when present).
- Use **Only cross-posted** to instantly isolate the images that exist on other marketplaces.
- **Bookmarks**: save any contributor (Adobe, Shutterstock, Europosters …) with the bookmark button; saved profiles persist in `localStorage` and reload with one click.

### 8. AI Prompt Studio (Text-to-Image Recreation)
- Every asset card has an **AI Prompt** button that opens the Prompt Studio pre-loaded with the asset's real title, keywords, media type and **preview thumbnail**.
- The preview is fetched server-side (allow-listed stock CDNs only) and analysed by the vision model, so the prompt reproduces the **actual image** rather than guessing from keywords.
- Also works as a standalone tab: **drop any image** (JPG/PNG/WebP) to get a prompt.
- Returns a dense main prompt, negative prompt, plus ready-to-paste **Midjourney**, **DALL·E 3** and **Stable Diffusion** variants, colour palette, keywords, camera/lighting notes and accuracy tips. Brand names, logos and readable text are excluded automatically.
- Uses the same engine/key pool as metadata generation (Groq, Gemini or OpenAI); Groq's available vision model is resolved dynamically per key.


---

## 📁 Project Structure

```
Metadata Gen/
├── Start-MetadataGen.bat       # 1-Click Windows desktop launcher
├── package.json                # Root package & dev runners
├── README.md                   # Documentation & guide
├── server/                     # Local Node.js Express engine
│   ├── index.js                # API routes (/api/generate, /api/prompt/*, /api/tracker/*, /api/embed-iptc, /api/export-csv)
│   ├── package.json            # Server dependencies
│   └── services/
│       ├── groqService.js      # Groq Vision & Text client
│       ├── geminiService.js    # Gemini Vision client
│       ├── openaiService.js    # OpenAI ChatGPT Vision client (GPT-4o / GPT-5)
│       ├── iptcService.js      # Binary IPTC/EXIF injector (piexifjs)
│       ├── metadataService.js  # Microstock rules, blacklist & ranking
│       ├── trackerService.js   # Adobe/Shutterstock/Magnific portfolio tracker
│       ├── europostersService.js # Europosters catalog + Adobe-profile fallback
│       ├── promptService.js    # AI text-to-image prompt generation (vision)
│       ├── crossSiteService.js # Perceptual-hash cross-site duplicate finder
│       └── csvService.js       # RFC-compliant CSV builders
└── client/                     # High-performance React + Vite frontend
    ├── index.html              # HTML with Google Fonts (Outfit & JetBrains Mono)
    ├── package.json            # Frontend dependencies
    ├── vite.config.js          # Vite config with backend proxy
    └── src/
        ├── App.jsx             # Main interactive studio dashboard
        ├── PromptStudio.jsx    # AI Prompt Studio (image/asset → prompt)
        ├── index.css           # Glassmorphism cyber design system
        └── main.jsx            # React root mount
```
