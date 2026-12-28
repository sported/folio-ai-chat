# Folio

[Open Folio](https://folio-ai-chat-chi.vercel.app) · [Vercel project](https://vercel.com/gurprit-singhs-projects/folio-ai-chat)

Folio is a personal, browser-local chat and image workspace. Bookmark the production URL above. Alternate deployment URLs, other devices and other browser profiles have independent storage.

## Getting started

1. Open **API keys**. Choose a provider and follow **Get API key** if you need a key. Enable API billing with the provider as needed.
2. Paste the key into the app and select **Save key**. Saving a key stores it locally. Its first use checks it with the provider.
3. Pick a model from the upper left. Use **Custom model ID** to enter another compatible model. Send with Enter and add a line with Shift+Enter. Use the plus button for one plain-text or code attachment up to 100 KB.
4. Click **Create image** or open **Tools** in an existing chat. Choose an image model and send a description. Select a generated image in **Image library** to download it, open its chat or delete the image. Click the image mode chip in the composer to return to text chat.
5. Press Ctrl+K or Command+K to search chats. Use the menu next to a conversation to rename or delete it. Deleting a chat keeps its saved images.

| Provider | Chat API | Image API |
| --- | --- | --- |
| OpenAI | Responses | Images |
| Anthropic Claude | Messages | — |
| xAI Grok | Responses | Images |
| Google Gemini | streamGenerateContent | generateContent |
| DeepSeek | Chat Completions | — |
| Mistral | Chat Completions | — |

Model availability and usage charges depend on your provider account. A consumer chat subscription may not include API credits.

## Privacy and persistence

- IndexedDB stores chats, attachments and generated image blobs on this device. No account, Supabase project or shared database is required. Clearing site data, private browsing or browser eviction can remove saved data. Download important images.
- Keys use Web Crypto AES-GCM with a fresh IV and a non-extractable device key in IndexedDB. The browser can decrypt keys automatically. Anyone with access to this browser profile can use them. Use a trusted personal device. Remove keys in **API keys** and revoke them at the provider to disable them.
- The same-origin Vercel function forwards requests over HTTPS to fixed provider endpoints. It uses only the selected key. It doesn't save keys, prompts or results, and avoids logging raw provider errors. Provider terms and retention policies apply. The app is publicly accessible and the project owner may incur hosting usage.
- A chat request includes up to 99 recent messages and 245,000 characters, including attached text. Changing providers in a thread sends that context to the newly selected provider on the next message. Failed turns and image turns are skipped. Image requests only send the current prompt. Browser dictation, when available, uses your browser's speech service.

## Development

The project uses React, TypeScript, Vite and one Vercel Node.js function. Use Node 24 or later. No environment variables are needed.

```sh
npm ci
npm run dev
npm test
npm run test:ui
npm run build
```

The Vite development server runs the same handler as Vercel. Use localhost or HTTPS for Web Crypto. The UI tests use system Chromium when installed at /usr/bin/chromium. Otherwise install the Playwright browser with `npx playwright install chromium`. Tests use synthetic credentials and simulated responses. They don't spend provider credits. Set TEST_BASE to run the browser suite against a deployed URL.

For updates, deploy the project root, including api/generate.js, to the existing Vercel project with the Vite preset. A static upload of dist alone omits the API. The initial deployment was uploaded directly without a Git integration.

Provider icons are from LobeHub Icons. Interface icons are from Lucide. Fonts are DM Sans and Newsreader, bundled locally via Fontsource.
