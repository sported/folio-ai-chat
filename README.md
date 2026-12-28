# Folio

[Open Folio](https://folio-ai-chat-chi.vercel.app) · [Vercel project](https://vercel.com/gurprit-singhs-projects/folio-ai-chat)

Folio is a personal, browser-local chat and image workspace. Bookmark the production URL above. Alternate deployment URLs, other devices and other browser profiles have independent storage.

## Signing in

Use the browser's sign-in prompt with the username `folio` and your private site password. The site password is separate from your AI provider keys. Use HTTPS and a trusted browser profile. Browsers can remember HTTP Basic credentials until you quit, so use a private window on a shared device and close all private windows when done. Anyone using an already unlocked profile may still see local data.

Vercel checks the login before serving pages or files. Both API handlers also verify it before processing any input. A missing password blocks access. To rotate the password, replace the sensitive production variable `FOLIO_PASSWORD` in the Vercel project's environment settings and redeploy. Keep Vercel's protection on for older deployment URLs. If you need a preview deployment, set a separate preview password.

## Getting started

1. Open **API keys**. Choose a provider and follow **Get API key** if you need a key. Enable API billing with the provider as needed.
2. Paste the key into the app and select **Save key**. Saving a key stores it locally. Its first use checks it with the provider.
3. Pick a model from the upper left. Use **Custom model ID** to enter another compatible model. Send with Enter and add a line with Shift+Enter. Use **+** to attach a text or code file up to 100 KB, or paste images directly into the composer.
4. Ask for an image directly or select **Create image**. Choose an image model and send a description. Select a generated image in **Image library** to download it, open its chat or delete the image. Click the image mode chip in the composer to return to text chat.
5. Press Ctrl+K or Command+K to search chats. Use the menu next to a conversation to rename or delete it. Deleting a chat keeps its saved images.

| Provider | Chat API | Image API |
| --- | --- | --- |
| OpenAI | Responses | Images |
| Anthropic Claude | Messages | — |
| xAI Grok | Responses | Images |
| Google Gemini | streamGenerateContent | generateContent |
| DeepSeek | Chat Completions | — |
| Mistral | Chat Completions | — |

## Working with images

- Paste an image from the clipboard with Ctrl+V or Command+V. You can also drag images into the composer or use **+**. Preview a thumbnail or remove it before sending. Send up to four pictures at once. PNG, JPEG, WebP, GIF and BMP files up to 25 MB each are resized locally to fit the request. Animated images use a single frame.
- Paste a public HTTPS image address into the message. Direct links ending in .jpg, .jpeg, .png, .webp, .gif or .bmp attach automatically. For links without a file extension, choose **Attach as image** or use **Tools → Image from URL**. Wait for the thumbnail before asking a question or describing an edit. Linked images must fit within 25 MB and 50 megapixels each. If a link opens a webpage, requires a login or blocks downloads, copy and paste the image itself.
- Ask a vision model such as Grok 4.3, GPT, Claude, Gemini or a compatible Mistral model about an image. Sending a picture without a question asks for a description. The current DeepSeek presets are text-only.
- Try “Draw a fox in a snowy forest” in a Grok 4.3 chat. Folio shows the image model in the composer, sends the prompt to Grok Imagine with the same xAI key, and keeps Grok 4.3 selected for your next turn. OpenAI and Gemini have equivalent image routes. Click the × on the image chip before sending to request a text reply instead.
- Use **Create image** or start a prompt with `/image` to force generation. Paste a reference image to edit it. If your current provider has no image model, select a compatible provider first. For less direct requests, Grok and OpenAI can also suggest a contextual image prompt for you to review. Click **Generate with** to use it.
- Generated images are saved in **Image library**. Pasted inputs stay with their messages. Generation and editing may incur separate charges.

Model availability and usage charges depend on your provider account. A consumer chat subscription may not include API credits.

## Privacy and persistence

- IndexedDB stores chats, attachments and generated image blobs on this device. No account, Supabase project or shared database is required. Clearing site data, private browsing or browser eviction can remove saved data. Download important images.
- Keys use Web Crypto AES-GCM with a fresh IV and a non-extractable device key in IndexedDB. The browser can decrypt keys automatically. Anyone with access to this browser profile can use them. Use a trusted personal device. Remove keys in **API keys** and revoke them at the provider to disable them.
- The generation function forwards requests over HTTPS to fixed provider endpoints. It uses only the selected provider key and never forwards the site login. It doesn't save keys, prompts or results, and avoids logging raw provider errors. Provider terms and retention policies apply. The project owner may incur hosting usage.
- Attaching an image link sends the URL to Folio's download function on Vercel. The image host receives a request without your browser cookies or provider keys. Folio removes the attached link from the prompt and sends the resized image to the selected provider when you submit. Links left as text are included in the prompt.
- A chat request includes up to 99 recent messages and 245,000 characters, including attached text. Changing providers in a thread sends the text context to the newly selected provider on the next message. Only the four most recent pictures from the same provider are eligible for follow-up questions. Failed turns and image generation turns are skipped. Requests for generation or editing send the prompt and any attached reference images. Browser dictation, when available, uses your browser's speech service.

## Development

The project uses React, TypeScript, Vite, Vercel Routing Middleware and two Node.js functions. Use Node 24 or later. For local development, set `FOLIO_PASSWORD` in the environment or in an ignored `.env.local` file. Choose a separate local password. Never prefix it with `VITE_` or put it in client code.

```sh
npm ci
npm run dev
npm test
npm run test:ui
npm run build
```

The Vite development server runs the same handlers as Vercel. Use localhost or HTTPS for Web Crypto. The UI tests start a separate server on port 3000 and use system Chromium when installed at /usr/bin/chromium. Otherwise install the Playwright browser with `npx playwright install chromium`. Local tests use synthetic credentials and simulated responses. They don't spend provider credits. To test a deployed site, set `TEST_BASE` to its trusted HTTPS origin and supply `FOLIO_TEST_PASSWORD` securely in the test environment.

For updates, deploy the project root, including `vercel.json`, `proxy.js`, `server/` and `api/`, to the existing Vercel project with the Vite preset. A static upload of dist alone omits authentication and the API. The initial deployment was uploaded directly without a Git integration.

Provider icons are from LobeHub Icons. Interface icons are from Lucide. Fonts are DM Sans and Newsreader, bundled locally via Fontsource.
