using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Features.Conversations;
using RealtimeChat.Application.Features.Messages;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests;

public sealed class AiAssistantPresentationMappingTests
{
    [Fact]
    public void ConversationMappingPreservesAssistantMarkerForTrueAndFalseMembers()
    {
        var assistant = new ConversationMemberReadModel(
            Guid.NewGuid(), "assistant", "assistant@example.test",
            ConversationMemberRole.Member, DateTimeOffset.UtcNow)
        { IsAiAssistant = true };
        var person = new ConversationMemberReadModel(
            Guid.NewGuid(), "person", "person@example.test",
            ConversationMemberRole.Owner, DateTimeOffset.UtcNow);
        var model = new ConversationReadModel(
            Guid.NewGuid(), ConversationType.Group, "Team", DateTimeOffset.UtcNow,
            null, ConversationMemberRole.Owner, [person, assistant], null, 0);

        var result = ConversationSupport.ToDetail(model);

        Assert.True(result.ActiveMembers.Single(x => x.UserId == assistant.UserId).IsAiAssistant);
        Assert.False(result.ActiveMembers.Single(x => x.UserId == person.UserId).IsAiAssistant);
    }

    [Fact]
    public void MessageMappingPreservesAssistantMarkerForTrueAndFalseSenders()
    {
        var assistant = CreateMessage(true);
        var person = CreateMessage(false);

        Assert.True(MessageSupport.ToResponse(assistant).Sender.IsAiAssistant);
        Assert.False(MessageSupport.ToResponse(person).Sender.IsAiAssistant);
    }

    private static MessageReadModel CreateMessage(bool isAiAssistant) => new(
        Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), MessageType.Text,
        Guid.NewGuid(), "sender", "sender@example.test", "hello", null,
        DateTimeOffset.UtcNow, null, null, 1, 0, 0)
    { IsAiAssistant = isAiAssistant };
}
