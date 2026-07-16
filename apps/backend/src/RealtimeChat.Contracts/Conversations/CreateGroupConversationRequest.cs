namespace RealtimeChat.Contracts.Conversations;

public sealed class CreateGroupConversationRequest
{
    public string Title { get; init; } = string.Empty;
    public IReadOnlyList<Guid> MemberUserIds { get; init; } = [];
}
