# Search results from the past

The handbook search sometimes displays results for a query the user already replaced. Open the browser preview and select Reproduce race: it types n, then node. The longer-running first response arrives last. Fix ownership of async state, not the server delay or the demo sequence.

## Runtime and preview

Entrypoint: node server.mjs. HOST defaults to 0.0.0.0 and PORT to 3000. No database or Redis is needed. The browser loads index.html, styles.css, app.mjs and search.mjs. There are eight local handbook documents in documents.mjs. Saving files restarts the app; reload the preview to load a changed module.

GET /health returns 200. GET /api/search?q=node returns {query, items, delayMs}. Each item has id, title, category, excerpt. Queries are trimmed, case-insensitive and limited to 80 characters (400 if longer). Empty queries return an empty array. The server deliberately delays single-character searches by 650 ms and all others by 80 ms, allowing real out-of-order HTTP completion.

## Controller contract

Keep the named export createSearchController({search, render}) in search.mjs. search(query) returns a Promise of item arrays. render receives {query, items, loading, error}, with error null or a message string. The returned object has async setQuery(value) and dispose(). Latest user intent owns success, failure and loading state. Empty or whitespace-only input clears immediately without making a request. dispose prevents further requests and view publication. Do not require DOM globals in this module.

Private checks import your saved controller into a separate checker and use deferred promises to order completions deterministically. The browser uses the same controller. You may use request cancellation, intent tokens or another correct strategy; do not add arbitrary sleeps.

## Investigate

```sh
curl -s 'http://localhost:3000/api/search?q=node'
node --input-type=module -e 'const base="http://localhost:3000"; await Promise.all(["n","node"].map(async q=>{const r=await fetch(base+"/api/search?q="+q); console.log(q,await r.json())}))'
```

Use browser Network tools and Request activity to compare start order, completion order and the current input. Also consider clearing the input, a rejected older request and leaving the page.
