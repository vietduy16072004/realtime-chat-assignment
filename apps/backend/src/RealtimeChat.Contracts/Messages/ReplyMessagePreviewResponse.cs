namespace RealtimeChat.Contracts.Messages;

public sealed record ReplyMessagePreviewResponse(
    Guid Id,
    Guid SenderId,
    string SenderUsername,
    string? Text,
    bool IsDeleted)
{
    public string Type { get; init; } = "Text";
}
