namespace RealtimeChat.Contracts.Messages;

public sealed class SendTextMessageRequest
{
    public Guid ClientMessageId { get; init; }
    public string Text { get; init; } = string.Empty;
    public Guid? ReplyToMessageId { get; init; }
}
