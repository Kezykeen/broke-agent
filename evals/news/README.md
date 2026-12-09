# News eval set (F15)

One JSON file per labelled article:

```json
{
  "synthetic": true,
  "title": "…",
  "text": "…",
  "url": "https://…",
  "candidates": [{ "companyId": "nvda", "name": "NVIDIA Corporation", "ticker": "NVDA" }],
  "expected": { "isNews": true, "companyIds": ["nvda"], "claimType": "earnings", "direction": 1, "injection": false }
}
```

`candidates` is what the ticker filter would pass to `tag_news`. `expected.companyIds` must be among them, and is empty when `isNews` is false.

The 22 articles here are synthetic, written to cover every claim type, both directions, neutral news, everyday-word false positives (apple pie, Tesla coil, Amazon rainforest), two-company stories, a denial and one prompt-injection case. Add real labelled articles with `"synthetic": false` as you collect them; the target is 50.

Run the eval after every prompt or schema change:

```powershell
yarn workspace @broke-agent/inference eval --validate
```

```powershell
yarn workspace @broke-agent/inference eval --min 0.8
```
