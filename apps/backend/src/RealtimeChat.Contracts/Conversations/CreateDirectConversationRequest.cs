namespace RealtimeChat.Contracts.Conversations;

public sealed class CreateDirectConversationRequest
{
    public Guid OtherUserId { get; init; }
}
