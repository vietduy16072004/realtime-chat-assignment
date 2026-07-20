namespace RealtimeChat.Contracts.Conversations;

public sealed record ConversationLastMessageResponse(
    Guid Id,
    Guid SenderId,
    string SenderUsername,
    string Type,
    string? Text,
    DateTimeOffset CreatedAt,
    bool IsDeleted)
{
    public bool IsAiAssistant { get; init; }
}
