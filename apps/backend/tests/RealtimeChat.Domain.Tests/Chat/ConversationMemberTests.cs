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

    [Fact]
    public void RejoinRestoresMembershipAndUpdatesRoleAndUtcTimestamp()
    {
        var joinedAt = DateTimeOffset.UtcNow.AddHours(-1);
        var member = new ConversationMember(Guid.NewGuid(), Guid.NewGuid(), ConversationMemberRole.Member, joinedAt);
        member.Leave(joinedAt.AddMinutes(10));
        var rejoinedAt = new DateTimeOffset(2026, 7, 16, 10, 0, 0, TimeSpan.FromHours(7));

        member.Rejoin(ConversationMemberRole.Owner, rejoinedAt);

        Assert.True(member.IsActive);
        Assert.Null(member.LeftAt);
        Assert.Equal(ConversationMemberRole.Owner, member.Role);
        Assert.Equal(rejoinedAt.ToUniversalTime(), member.JoinedAt);
    }

    [Fact]
    public void ChangeRoleUpdatesAnActiveMembership()
    {
        var member = new ConversationMember(
            Guid.NewGuid(), Guid.NewGuid(), ConversationMemberRole.Member, DateTimeOffset.UtcNow);

        member.ChangeRole(ConversationMemberRole.Owner);

        Assert.Equal(ConversationMemberRole.Owner, member.Role);
    }

    [Fact]
    public void ChangeRoleRejectsAnInactiveMembership()
    {
        var member = new ConversationMember(
            Guid.NewGuid(), Guid.NewGuid(), ConversationMemberRole.Member, DateTimeOffset.UtcNow.AddMinutes(-1));
        member.Leave(DateTimeOffset.UtcNow);

        Assert.Throws<RealtimeChat.Domain.Common.DomainException>(
            () => member.ChangeRole(ConversationMemberRole.Owner));
    }
}
