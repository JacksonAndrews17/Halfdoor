# Halfdoor online

A website and a connector, for asking Claude about a private document without installing anything. **Not online yet.**

Claude calls `ask_private_document` with a question and gets a link. The person opens it and picks a document. Two small models in their browser pick out the lines that bear on the question and find private details to hide, and the person checks the lines and sends them. Claude calls `get_private_lines` to collect them and works out the answer.

It also helps people find a model for their own computer. `ask_about_computer` gives a link to a page that shows the few facts it would send. `suggest_models` turns them, or what the person said in the chat, into two to four suggestions, with the same list and rules as the desktop version.

| Part | What it does |
|---|---|
| `page/` | The page, and the worker that runs the two models |
| `src/lines.ts`, `src/ranker.ts` | Splits a document into lines and picks the ones that matter, with ms-marco-MiniLM-L6-v2 |
| `src/choose.ts` | Picks Light or Standard for a computer and a document |
| `page/answer.ts` | The larger model that answers in the browser, when the person asks for it |
| `src/download.ts`, `page/shelf.ts` | Its download, in parts of 16 MB. Each is checked and kept at once, so a broken connection or a closed page costs little. `src/parts.ts` has the checksums |
| `src/spot.ts` | Rules for what the private-detail model misses |
| `page/computer.ts`, `src/computer.ts` | The page about the person's computer, and the exact text it can send |
| `src/server.ts` | The four tools, and the one address the page sends to |
| `src/card.ts` | The card in the chat: opens the page, and one tap to carry on |
| `src/work.ts` | What has been read of each document, time left, and when the app is suggested |
| `src/box.ts` | Makes links, and locks and unlocks text |
| `src/store.ts` | Holds locked text for 10 minutes |
| `src/details.ts` | Finds and labels private details, with the desktop version's rules |
| `HOW.md`, `PRIVACY.md` | Shown on the site as they are |
| `LISTING.md` | Answers for the connector directory |
| `bench/` | How it was measured, and the results |

How it protects people, what someone could try, and what it can't stop: [SECURITY.md](SECURITY.md).

## Run it here

```
# in the folder above
npm ci --ignore-scripts
# in this folder
npm run models && npm run build         # needs the two finding models, from the release or in build/finder
npm start                              # http://localhost:8790, with the connector at /mcp
```

## Try it in the Claude app, with nothing online

`node service/pack-local.ts <folder>`, run in the folder above, makes `Halfdoor-Online-Trial.mcpb`. Opened with the Claude app, it runs the page and the connector on that computer only.

## Put it online

Everything here is free of charge. Vercel's free plan is for non-commercial use, and it pauses a project that goes over 100 GB a month. Publishing takes the owner's go-ahead.

1. **The models.** Make a GitHub release named `finding-models-1` with `finder-light.onnx` and `finder-standard.onnx`, marked as a pre-release. `npm run models` then finds all five files and checks them.
2. **The website.** Publish those five files from `build/online-models` at `https://halfdoor.app/models/`. GitHub Pages lets other sites read them, which the page needs. They are not on Vercel, so that a busy month doesn't stop the connector.
3. **The host.** With the owner signed in (`npx vercel@latest login`), run in this folder:

   ```
   node build.ts --vercel
   cd ../build/vercel
   npx vercel@latest project add halfdoor-online
   npx vercel@latest link --project halfdoor-online --yes
   npx vercel@latest integration add upstash      # pick Redis and the free plan. The owner accepts the terms
   npx vercel@latest env add HALFDOOR_ORIGIN --environment production --value https://mcp.halfdoor.app --yes
   openssl rand -hex 32 | npx vercel@latest env add HALFDOOR_SECRET --environment production --sensitive --yes
   npx vercel@latest deploy --prebuilt --prod
   npx vercel@latest domains add mcp.halfdoor.app halfdoor-online
   ```

   Adding Upstash sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` by itself.
4. **The address.** The last command names a DNS record for `mcp`. Add it where `halfdoor.app` is registered.
5. **A limit on requests.** In the project's Firewall on Vercel, limit requests to `/mcp` and `/api/` for each internet address.
6. **Try it.** Add `https://mcp.halfdoor.app/mcp` in Claude as a custom connector and run every tool once. The directory asks whether this was done.

The exact files for Vercel have been run on one computer, with a stand-in for Upstash. These steps have not been run on Vercel yet.

## Credits

The models, the runtime and the word lists are in [CREDITS.md](../CREDITS.md).
