namespace RealtimeChat.Contracts.Messages;

public sealed record MessageResponse(
    Guid Id,
    Guid ConversationId,
    Guid ClientMessageId,
    string Type,
    MessageSenderResponse Sender,
    string? Text,
    ReplyMessagePreviewResponse? ReplyTo,
    DateTimeOffset CreatedAt,
    DateTimeOffset? EditedAt,
    DateTimeOffset? DeletedAt,
    bool IsDeleted,
    MessageReceiptSummaryResponse ReceiptSummary)
{
    public MessageMediaResponse? Media { get; init; }
}
