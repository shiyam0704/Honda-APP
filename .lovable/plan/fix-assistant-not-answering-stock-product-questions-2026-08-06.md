# Fix: Assistant not answering stock/product questions

## What's actually happening

The assistant isn't failing to understand your questions — its requests never reach the AI at all.

Verified from the live preview: asking "How many products available" sent a request to the chat endpoint that came back **403 Forbidden**, so no answer was ever generated. The chat window kept a conversation id in browser storage (`883a3db2-…`) that no longer exists in the database (that chat was deleted). The server checks the conversation before doing anything and rejects the request when it can't find it. No AI Gateway calls have been recorded since 30 Jul, which matches: every recent question was blocked before the model was called.

The stock/product read tools themselves are wired up correctly and the data is there (78 products, 40 vehicle units in this company).

## Fix

1. **Self-heal a stale chat.** When the floating assistant restores a saved conversation id, verify that chat still exists for the current user and company. If it doesn't, clear it and create a fresh chat automatically before sending.
2. **Recover instead of blocking on the server.** If the chat id is unknown but the caller is a valid member of the workspace, create that conversation record and continue, rather than returning 403. Keep rejecting only genuine cross-user / cross-company access.
3. **Never fail silently.** If the endpoint still returns an error, show it in the chat as a visible message ("Couldn't reach the assistant — …") plus a toast, instead of the message just disappearing.
4. **Verify end to end.** After the fix, run real questions through the assistant — "how many products", "current stock of Activa 125", "stock by branch" — and confirm answers with the Sources footer showing the read tools that ran.

## Technical notes

- `src/components/assistant/FloatingAssistant.tsx`: validate the localStorage-restored id with a scoped lookup before use; fall back to `ensureConversation()`.
- `src/routes/api/assistant.ts`: in the conversation guard, on "not found" upsert the conversation for the authenticated user + workspace (after confirming workspace membership) instead of returning 403; keep the 403 when the row exists but belongs to another user/workspace.
- `src/components/assistant/ChatWindow.tsx`: surface `useChat`'s `onError` in the transcript, not just console.
- Same stale-id check applies to the full assistant page's active chat selection.
