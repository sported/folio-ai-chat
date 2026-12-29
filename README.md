# Folio

[Open Folio](https://folio-ai-chat-chi.vercel.app) · [Vercel project](https://vercel.com/gurprit-singhs-projects/folio-ai-chat)

Folio is a personal chat and image workspace. Sign in from any device, including an Incognito window, to use the same private history and image library. Everyone with the site login has access to this shared workspace and can use its configured providers.

## Signing in

Use the browser's sign-in prompt with the username `folio` and your private site password. The site password is separate from your AI provider keys. Use HTTPS and a trusted browser profile. Browsers can remember HTTP Basic credentials until you quit, so use a private window on a shared device and close all private windows when done. Anyone using an already unlocked profile may still see local data.

Vercel checks the login before serving pages or files. All API handlers also verify it before processing any input. A missing password blocks access. To rotate the password, replace the sensitive production variable `FOLIO_PASSWORD` in the Vercel project's environment settings and redeploy. Keep Vercel's protection on for older deployment URLs. If you need a preview deployment, set a separate preview password.

## Storage and provider setup

The current Vercel project already has a private Blob store. For a new deployment, create or connect a **private** Blob store from the Vercel project's Storage tab. Vercel provisions the connection for you. The server SDK uses the injected Blob credential or the store ID and Vercel OIDC. No database or manually created Blob token is required. Redeploy after connecting a store or changing server settings. A different store starts empty.

Set any provider keys you want to use across devices as sensitive production environment variables. The API returns only the names of configured providers to browsers. The deployment key takes priority over keys saved on this device before configuration. To override this on one device, choose **Use saved browser key** or enter a key and choose **Use browser key**. Choose **Use Vercel key** to switch back.

| Provider | Vercel variable |
| --- | --- |
| OpenAI | `OPENAI` or `OPENAI_API_KEY` |
| Anthropic Claude | `CLAUDE` |
| xAI Grok | `XAI` |
| Google Gemini | `GEMINI` |
| DeepSeek | `DEEPSEEK` |
| Mistral | `MISTRAL` |

## Getting started

1. Open **API keys** to see which providers are configured. Under **OpenAI**, select **Check Vercel key** to verify that the deployment can list OpenAI models. This check does not generate content. A restricted key may lack permission to list models. Billing and access to individual models are separate.
2. To add a browser-only key, choose a provider, paste the key and select **Save key**. Its first use checks it with the provider. Keys entered in a private window disappear when that private session ends.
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

## Personal memory

Open **Memory** in the sidebar and write one or more paragraphs in **About Me**. The profile holds 5,000 characters. Press Enter for a new line and choose **Save** (Ctrl+Enter or Command+Enter) to keep your edits. If you used the previous list, the editor shows the saved entries in order, separated by blank lines. Your existing on/off setting carries over.

- Type `/remember I use metric units` or “Remember that I speak Spanish” in chat to preview an additional paragraph. Review the profile and choose **Save**. The command stays out of the transcript and makes no AI request.
- **Enable Memory** takes effect immediately across chats and devices. Switching it off keeps the saved text. Toggling the switch never saves edits still in the text box. When enabled, the selected provider receives the saved profile with each chat message. This can add to token usage. Direct image requests do not automatically include the profile.
- To remove the profile, choose **Clear**, then **Save**. Existing messages and provider records may still contain mentions of these details. Deleting a chat leaves the profile intact.
- The deployment uses the existing private Vercel Blob store across devices and Incognito sessions. Anyone with the site login can read and change the details. Keep secrets out of memory. Refresh to see changes from another device in the editor.
- In local development without Blob, memory lives only in that browser's IndexedDB and is excluded from chat history imports.

## Working with images

- Paste an image from the clipboard with Ctrl+V or Command+V. You can also drag images into the composer or use **+**. Preview a thumbnail or remove it before sending. Send up to four pictures at once. PNG, JPEG, WebP, GIF and BMP files up to 25 MB each are resized locally to fit the request. Animated images use a single frame.
- Paste a public HTTPS image address into the message. Direct links ending in .jpg, .jpeg, .png, .webp, .gif or .bmp attach automatically. For links without a file extension, choose **Attach as image** or use **Tools → Image from URL**. Wait for the thumbnail before asking a question or describing an edit. Linked images must fit within 25 MB and 50 megapixels each. If a link opens a webpage, requires a login or blocks downloads, copy and paste the image itself.
- Ask a vision model such as Grok 4.3, GPT, Claude, Gemini or a compatible Mistral model about an image. Sending a picture without a question asks for a description. The current DeepSeek presets are text-only.
- Try “Draw a fox in a snowy forest” in a Grok 4.3 chat. Folio shows the image model in the composer, sends the prompt to Grok Imagine with the same xAI key, and keeps Grok 4.3 selected for your next turn. OpenAI and Gemini have equivalent image routes. Click the × on the image chip before sending to request a text reply instead.
- Use **Create image** or start a prompt with `/image` to force generation. Paste a reference image to edit it. If your current provider has no image model, select a compatible provider first. For less direct requests, Grok and OpenAI can also suggest a contextual image prompt for you to review. Click **Generate with** to use it.
- After describing a scene, try “Now generate the image”. Follow up with “Make it blue” or “Remove the background”. Folio shows **Using recent chat** or **Using previous image** before sending. Click the × beside that context to omit it. A new upload takes the place of the previous picture. For an unrelated subject start a new chat or explicitly request a new scene.
- Generated images are saved in **Image library**. Pasted inputs stay with their messages. Generation and editing may incur separate charges.

Model availability and usage charges depend on your provider account. A consumer chat subscription may not include API credits.

## Privacy and persistence

- Cloud saves use private Vercel Blob storage. Chat text, text attachments, and image metadata are in a shared JSON file. Uploaded pictures and generated images are separate private files served through the authenticated workspace API. Chats and images persist after closing Incognito. They are accessible to the site and storage administrators. There is no separate end-to-end encryption password.
- To bring over older IndexedDB chats and pictures, open the same browser profile on the original domain and choose **Import history** when prompted, or **Workspace settings → Import browser history**. The import skips existing IDs, leaves the browser originals in place, and excludes provider keys. Closed Incognito sessions cannot be recovered. Clearing browser data removes local copies and browser keys.
- Refresh to pick up changes from other devices. Saves check revisions to prevent stale changes overwriting newer messages. Wait for a save to finish before closing the tab. If a save fails, the page offers **Retry save**. This single-workspace design reads the text history on load and rewrites it on changes. Storage usage, requests and data transfer count against Vercel quotas.
- Deleting a chat removes its attached inputs from the cloud when no longer referenced. Generated images remain until you delete them from the library. Download important images before deleting them.
- Browser-only keys use Web Crypto AES-GCM with a fresh IV and a non-extractable device key in IndexedDB. The browser can decrypt keys automatically. Anyone with access to this browser profile can use them. Use a trusted personal device. Remove keys in **API keys** and revoke them at the provider to disable them.
- The generation function forwards requests over HTTPS to fixed provider endpoints. It uses only the selected provider key and never forwards the site login. It avoids logging raw provider errors. The workspace API handles saving the conversation separately. Provider terms and retention policies apply. The project owner may incur hosting usage.
- Attaching an image link sends the URL to Folio's download function on Vercel. The image host receives a request without your browser cookies or provider keys. Folio removes the attached link from the prompt and sends the resized image to the selected provider when you submit. Links left as text are included in the prompt.
- A chat request includes up to 99 recent messages and 245,000 characters, including attached text. Changing providers in a thread sends the text context to the newly selected provider on the next message. Only the four most recent pictures from the same provider are eligible for follow-up questions. Failed turns are skipped. A question about a generated picture can include a copy of it. Image generation and edits can include up to eight recent messages (4,500 characters of background) and a previous picture or set of references from the same provider. Large images are resized for input without changing library originals. Browser dictation, when available, uses your browser's speech service.

## Development

The project uses React, TypeScript, Vite, Vercel Routing Middleware and three Node.js functions. Use Node 24 or later. For local development, set `FOLIO_PASSWORD` in the environment or in an ignored `.env.local` file. Choose a separate local password. Never prefix it with `VITE_` or put it in client code.

```sh
npm ci
npm run dev
npm test
npm run test:ui
npm run build
```

Without a Blob connection, local Vite development uses IndexedDB. Deployed projects require a connected private store. Use a separate store for testing. Use localhost or HTTPS for Web Crypto. The UI tests start a separate server on port 3000 and use system Chromium when installed at /usr/bin/chromium. Otherwise install the Playwright browser with `npx playwright install chromium`. Local tests use synthetic credentials and simulated responses. They don't spend provider credits. To test a deployed site, set `TEST_BASE` to its trusted HTTPS origin and supply `FOLIO_TEST_PASSWORD` securely in the test environment.

For an independent GitHub import, sync code updates into that repository and configure its own Vercel project. Under **Settings → Environment Variables**, set the provider keys for **Production** and redeploy. Use one variable per provider. For OpenAI, Folio checks `OPENAI` first, then `OPENAI_API_KEY`, then the legacy names `OPENAI_KEY`, `OPEN_AI` and `OPENAO`. Never prefix a provider key with `VITE_`. A separate private Blob store starts with an empty workspace.

For updates, deploy the project root, including `vercel.json`, `proxy.js`, `server/` and `api/`, to the existing Vercel project with the Vite preset. A static upload of dist alone omits authentication and the API. The initial deployment was uploaded directly without a Git integration.

Provider icons are from LobeHub Icons. Interface icons are from Lucide. Fonts are DM Sans and Newsreader, bundled locally via Fontsource.
