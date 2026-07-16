using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Chat;

public sealed class ConversationMember
{
    private ConversationMember() { }

    public ConversationMember(Guid conversationId, Guid userId, ConversationMemberRole role, DateTimeOffset joinedAt)
    {
        if (conversationId == Guid.Empty || userId == Guid.Empty)
            throw new DomainException("Conversation and user ids are required.");

        ConversationId = conversationId;
        UserId = userId;
        Role = role;
        JoinedAt = joinedAt.ToUniversalTime();
    }

    public Guid ConversationId { get; private set; }
    public Guid UserId { get; private set; }
    public ConversationMemberRole Role { get; private set; }
    public DateTimeOffset JoinedAt { get; private set; }
    public DateTimeOffset? LeftAt { get; private set; }
    public bool IsActive => LeftAt is null;

    public void Leave(DateTimeOffset leftAt)
    {
        if (LeftAt.HasValue) return;
        if (leftAt < JoinedAt) throw new DomainException("A member cannot leave before joining.");
        LeftAt = leftAt.ToUniversalTime();
    }
}
