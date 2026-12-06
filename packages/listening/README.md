# @broke-agent/listening (Alex)

Collectors, dedupe, ticker filter, clustering, validity scoring, news score and triggers. Writes `claim_clusters` and `news_scores` (I6).
Needs `FINNHUB_API_KEY`, `NEYNAR_API_KEY`, `SEC_USER_AGENT`.

`src/mentions.ts` is ported from lanesra-inference `mentions.py`: one pass over every alias, Unicode word boundaries, overlapping matches collapsed to the longest, and stricter rules for aliases that are everyday words. Cashtags (`$NVDA`) and token symbols (`NVDAc`) are added as aliases.
