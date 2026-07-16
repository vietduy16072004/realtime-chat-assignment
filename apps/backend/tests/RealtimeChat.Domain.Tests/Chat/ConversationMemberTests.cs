using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Domain.Tests.Chat;

public sealed class ConversationMemberTests
{
    [Fact]
    public void LeaveIsIdempotent()
    {
        var joinedAt = DateTimeOffset.UtcNow;
        var member = new ConversationMember(Guid.NewGuid(), Guid.NewGuid(), ConversationMemberRole.Member, joinedAt);
        var firstLeave = joinedAt.AddMinutes(5);

        member.Leave(firstLeave);
        member.Leave(firstLeave.AddMinutes(5));

        Assert.False(member.IsActive);
        Assert.Equal(firstLeave, member.LeftAt);
    }
}
