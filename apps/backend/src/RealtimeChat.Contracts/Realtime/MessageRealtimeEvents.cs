using RealtimeChat.Contracts.Messages;

namespace RealtimeChat.Contracts.Realtime;

public sealed record MessageCreatedRealtimeEvent(Guid ConversationId, MessageResponse Message);
public sealed record MessageUpdatedRealtimeEvent(Guid ConversationId, MessageResponse Message);
public sealed record MessageDeletedRealtimeEvent(
    Guid ConversationId, Guid MessageId, DateTimeOffset DeletedAt, MessageResponse Message);
public sealed record MessageReceiptUpdatedRealtimeEvent(
    Guid ConversationId,
    Guid MessageId,
    MessageReceiptSummaryResponse ReceiptSummary,
    Guid ChangedByUserId,
    DateTimeOffset? DeliveredAt,
    DateTimeOffset? ReadAt);
