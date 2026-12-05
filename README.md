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

The project includes a `render.yaml` Blueprint for deploying both the React app and its API server as one service. In Render, create a new Blueprint and connect the GitHub repository containing this project. The free service may take a short time to wake after being idle. This local workspace must first be pushed to a GitHub repository; it is not currently connected to one.

No AI key is bundled with the deployment. After opening the hosted app, add your own Groq, Gemini, or OpenAI key in **Settings**. Keys entered there are kept in your browser and sent to the server only when you use the related feature.

### Updating an existing live deployment
- Local edits do not change the hosted app automatically. After the Render Blueprint is connected to GitHub, commit and push code changes to the deployment branch; `render.yaml` enables Render auto-deploy, which rebuilds and restarts the service.
- Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` once in Render's environment settings. Keep `.env` out of GitHub. If those values change, update them in Render and redeploy.
- Code deployment does not apply database changes. If a change requires a Supabase schema update, apply the corresponding SQL in the Supabase SQL Editor separately, following the migration instructions for that change.
- After making a local change, run `npm run build` before pushing. Check the Render deploy log and the hosted app after the deploy completes.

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
- **Download All ZIP** also embeds each generated JPEG's Title, Tags, and 5-star Rating in Windows File Explorer Properties > Details; an embedding failure is reported instead of silently including an untagged JPEG.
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

### 9. Friend Circle + Remote Screen Support
- Sign up or sign in with email/password and choose a unique username. The account profile identifies each signed-in user; email addresses are not shown to other users.
- Find users by username, send/accept friend requests, and exchange persisted direct messages with accepted friends. Supabase Row Level Security restricts each conversation to its two participants.
- Share private files with an accepted friend through a non-public Supabase Storage bucket. Each file is limited to 20 MB, and downloads use short-lived signed URLs. Storage usage is subject to Supabase's free-tier quota.
- Create a one-time support code and share it out of band with one signed-in viewer. The host chooses when to share and can end the session; the viewer can only see the selected screen.
- Support signaling runs over a WebSocket and WebRTC uses a public STUN service. Direct connections may fail on restrictive networks; no TURN relay is included. WebRTC can reveal network addresses to the peer and STUN provider.
- This feature does not provide remote input or unattended device access. Only accept friend requests and download files from people you trust.
- Support sessions are temporary and expire after 15 minutes. A viewer code is a bearer invitation; only share it with the intended person.

#### Friend Circle account setup
1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in its SQL Editor. If the project was already configured for Friend Circle, run the updated SQL again to add friend requests, chat, and private file storage.
2. Copy `.env.example` to `.env` in the project root and fill in the Supabase Project URL and publishable/anon key. These two values are public client configuration; do not put a service-role key in the app.
3. In Supabase Auth, set the Site URL and allowed redirect URLs for local development and the deployed HTTPS site. Email confirmation can be enabled for sign-up.
4. When deploying the Render Blueprint, set the same `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment values when prompted. The server verifies access tokens and reads each user's profile through Supabase RLS.
5. Supabase stores account profiles, friend requests, messages, and uploaded files. Its free tier has usage/storage limits; this is intended for a small group, not unlimited hosting.
6. Use your own email account to create the Supabase/Render accounts. Never share its password or send it in chat.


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
