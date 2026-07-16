using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Tests.Chat;

public sealed class ConversationTests
{
    [Fact]
    public void GroupConversationRejectsEmptyTitle()
    {
        Assert.Throws<DomainException>(() => new Conversation(
            Guid.NewGuid(), ConversationType.Group, "  ", Guid.NewGuid(), DateTimeOffset.UtcNow));
    }
}
