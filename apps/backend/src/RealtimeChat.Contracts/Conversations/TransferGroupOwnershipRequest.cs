namespace RealtimeChat.Contracts.Conversations;

public sealed class TransferGroupOwnershipRequest
{
    public Guid NewOwnerUserId { get; init; }
}
