# Backend text messages

Phase 2.4 adds persisted text messages, replies, cursor history, edit/soft-delete, delivery/read receipts, last-message previews, and unread counts. SignalR broadcasting and media/image storage are intentionally outside this phase.

## Endpoints

| Method | Route | Success |
| --- | --- | --- |
| `POST` | `/api/conversations/{conversationId}/messages` | `201` new, `200` idempotent |
| `GET` | `/api/conversations/{conversationId}/messages?cursor={cursor}&limit={limit}` | `200` |
| `PATCH` | `/api/conversations/{conversationId}/messages/{messageId}` | `200` |
| `DELETE` | `/api/conversations/{conversationId}/messages/{messageId}` | `204` |
| `POST` | `/api/conversations/{conversationId}/messages/{messageId}/delivered` | `204` |
| `POST` | `/api/conversations/{conversationId}/messages/{messageId}/read` | `204` |

All routes require bearer authentication and active conversation membership. Outsiders and former members receive `403`; invalid input receives `400`; missing or route-mismatched messages receive `404`; idempotency conflicts receive `409`.

## Sending and idempotency

Only `MessageType.Text` can be sent. Text is trimmed, required, and limited to 4,000 characters. Each client must generate a non-empty `clientMessageId` for a logical send.

The pair `(senderId, clientMessageId)` is unique. Repeating an equivalent payload returns the existing message with `200`, without changing `LastMessageAt`. Reusing the ID for another conversation, text, type, or reply target returns `409`. Concurrent duplicates are recovered using the existing database unique index, so an equivalent loser returns the winning message rather than HTTP 500.

A genuinely new message and its conversation `LastMessageAt` update are persisted in one save. Editing, deleting, and receipt operations do not alter `LastMessageAt`.

## Replies

`replyToMessageId` is optional but must identify a message in the same conversation. A response contains a compact reply preview. If the target is later soft-deleted, the preview retains its ID and sender but returns `text: null` and `isDeleted: true`.

## Cursor history

History uses keyset pagination, not offsets. The cursor is an opaque binary Base64Url value containing UTC `createdAt` and the message ID tie-breaker.

- Default limit: 50; accepted range: 1–100.
- Database selection is newest-first by `createdAt DESC, id DESC` using `limit + 1`.
- Items in each response are returned chronological ascending.
- `nextCursor` points at the oldest item in the current page and selects strictly older rows.
- Invalid cursors return `400`.

Sender, reply preview, and receipt aggregates are projected with a fixed query count; full history and EF entities are not returned.

## Edit and soft-delete

Only the sender may edit or delete. Edit applies the same text validation and updates `EditedAt` in UTC without changing identity, creation time, reply target, or conversation timestamp. Deleted messages cannot be edited.

Delete is idempotent and sets `DeletedAt`; it never removes the row or reply relationship. Deleted message text is always suppressed from API responses.

## Delivery and read receipts

Only an active recipient may create a receipt; senders cannot receipt their own messages. Delivered/read calls are idempotent and use the `(messageId, userId)` composite key. Marking read also ensures delivery, and `ReadAt` is never before `DeliveredAt`. Concurrent receipt inserts recover without duplicate rows or HTTP 500.

Receipt summaries count active recipients only and exclude the sender. They expose aggregate recipient/delivered/read counts, never per-user persistence entities.

## Conversation list integration

Conversation summaries now include `lastMessage` and `unreadCount`. The preview is the latest message by `createdAt, id`; soft-deleted preview text is null. Unread count includes non-deleted messages from other senders for which the current user has no read receipt. Own messages and messages deleted by their sender are excluded.

Existing conversation ordering remains `lastMessageAt DESC` with null last, followed by `createdAt DESC` and stable ID ordering.

## Manual checks

Placeholder requests are in `apps/backend/http/messages.http`.

After PostgreSQL, User Secrets, the existing schema migrations, and the API are ready:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/test-messages-smoke.ps1 `
  -BaseUrl http://localhost:5157
```

The smoke script does not run migrations or database updates and never prints passwords, tokens, or authorization headers.
