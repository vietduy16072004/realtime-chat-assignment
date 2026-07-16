using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Tests.Chat;

public sealed class ConversationTests
{
    [Fact]
    public void DirectKeyDoesNotDependOnUserOrder()
    {
        var first = Guid.Parse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        var second = Guid.Parse("11111111-1111-1111-1111-111111111111");

        var forward = Conversation.CreateDirectKey(first, second);
        var reverse = Conversation.CreateDirectKey(second, first);

        Assert.Equal(forward, reverse);
        Assert.Equal("11111111111111111111111111111111:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", forward);
    }

    [Fact]
    public void DirectConversationRejectsSameUserTwice()
    {
        var userId = Guid.NewGuid();

        Assert.Throws<DomainException>(() => Conversation.CreateDirect(
            Guid.NewGuid(), userId, userId, userId, DateTimeOffset.UtcNow));
    }

    [Fact]
    public void DirectConversationRejectsNonParticipantCreator()
    {
        Assert.Throws<DomainException>(() => Conversation.CreateDirect(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), DateTimeOffset.UtcNow));
    }

    [Fact]
    public void DirectConversationHasNoTitleAndUsesCanonicalKey()
    {
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();

        var conversation = Conversation.CreateDirect(
            Guid.NewGuid(), first, second, first, DateTimeOffset.Now);

        Assert.Equal(ConversationType.Direct, conversation.Type);
        Assert.Null(conversation.Title);
        Assert.Equal(Conversation.CreateDirectKey(first, second), conversation.DirectKey);
        Assert.Equal(TimeSpan.Zero, conversation.CreatedAt.Offset);
    }

    [Fact]
    public void GroupConversationRejectsEmptyTitle()
    {
        Assert.Throws<DomainException>(() => new Conversation(
            Guid.NewGuid(), ConversationType.Group, "  ", Guid.NewGuid(), DateTimeOffset.UtcNow));
    }

    [Fact]
    public void GroupConversationRejectsOverlongTitle()
    {
        Assert.Throws<DomainException>(() => new Conversation(
            Guid.NewGuid(), ConversationType.Group, new string('x', 201), Guid.NewGuid(), DateTimeOffset.UtcNow));
    }

    [Fact]
    public void GroupTitleUpdateTrimsValueAndUsesUtcTimestamp()
    {
        var conversation = new Conversation(
            Guid.NewGuid(), ConversationType.Group, "Initial", Guid.NewGuid(), DateTimeOffset.UtcNow);
        var updatedAt = new DateTimeOffset(2026, 7, 16, 10, 0, 0, TimeSpan.FromHours(7));

        conversation.UpdateGroupTitle("  Project team  ", updatedAt);

        Assert.Equal("Project team", conversation.Title);
        Assert.Equal(updatedAt.ToUniversalTime(), conversation.UpdatedAt);
        Assert.Null(conversation.DirectKey);
    }

    [Fact]
    public void DirectConversationRejectsTitleUpdate()
    {
        var first = Guid.NewGuid();
        var conversation = Conversation.CreateDirect(
            Guid.NewGuid(), first, Guid.NewGuid(), first, DateTimeOffset.UtcNow);

        Assert.Throws<DomainException>(() => conversation.UpdateGroupTitle("Invalid", DateTimeOffset.UtcNow));
    }

    [Fact]
    public void RecordMessageCreatedAdvancesLastMessageAtWithoutMovingBackwards()
    {
        var conversation = new Conversation(
            Guid.NewGuid(), ConversationType.Group, "Team", Guid.NewGuid(), DateTimeOffset.UtcNow.AddHours(-1));
        var first = DateTimeOffset.UtcNow.AddMinutes(-2);
        var older = first.AddMinutes(-1);

        conversation.RecordMessageCreated(first);
        conversation.RecordMessageCreated(older);

        Assert.Equal(first.ToUniversalTime(), conversation.LastMessageAt);
    }
}
