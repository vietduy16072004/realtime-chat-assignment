using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Integration.GetConversation;
using RealtimeChat.Application.Features.Integration.ListConversations;
using RealtimeChat.Application.Features.Integration.ListMessages;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Integration;

public sealed class IntegrationReadHandlerTests
{
    [Fact]
    public async Task ConversationPagesHaveStableOpaqueCursorAndUtcFilter()
    {
        var id = Guid.NewGuid();
        var item = new IntegrationConversationReadModel(
            id, ConversationType.Group, "Team", DateTimeOffset.UtcNow.AddDays(-1),
            DateTimeOffset.UtcNow, [])
        {
            LastMessage = new(MessageType.Image, "caption", false, true),
        };
        var repository = new FakeIntegrationRepository
        {
            ConversationPage = new([item], true),
        };
        var handler = new ListIntegrationConversationsHandler(repository);
        var since = DateTimeOffset.UtcNow.AddHours(-24);

        var first = await handler.HandleAsync(null, 100, since, "Group", CancellationToken.None);
        Assert.True(first.HasMore);
        Assert.NotNull(first.NextCursor);
        Assert.Equal(since, repository.ReceivedUpdatedSince);
        Assert.Equal(ConversationType.Group, repository.ReceivedConversationType);
        Assert.Equal("Photo", first.Items.Single().LastMessagePreview);
        Assert.True(first.Items.Single().LastMessageIsAiGenerated);

        await handler.HandleAsync(first.NextCursor, 100, since, null, CancellationToken.None);
        Assert.Equal(id, repository.ReceivedConversationCursor?.Id);
        var explicitNonUtc = new DateTimeOffset(
            2026, 7, 16, 12, 0, 0, TimeSpan.FromHours(7));
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            null, 100, explicitNonUtc, null, CancellationToken.None));
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            null, 201, null, null, CancellationToken.None));
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            null, 100, null, "Channel", CancellationToken.None));
    }

    [Fact]
    public async Task DetailIsPrivilegedAndMissingConversationIsNotFound()
    {
        var repository = new FakeIntegrationRepository();
        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetIntegrationConversationHandler(repository).HandleAsync(
                Guid.NewGuid(), CancellationToken.None));

        repository.Conversation = new(
            Guid.NewGuid(), ConversationType.Direct, null, DateTimeOffset.UtcNow, null, []);
        var response = await new GetIntegrationConversationHandler(repository).HandleAsync(
            repository.Conversation.Id, CancellationToken.None);
        Assert.Equal("Direct", response.Type);
    }

    [Fact]
    public async Task SystemMessageRangeValidates31DaysAndPreservesStableCursor()
    {
        var message = MessageModel(DateTimeOffset.UtcNow, deleted: false);
        var repository = new FakeIntegrationRepository
        {
            MessagePage = new([message], true),
        };
        var handler = new ListIntegrationSystemMessagesHandler(repository);
        var from = DateTimeOffset.UtcNow.AddHours(-24);
        var first = await handler.HandleAsync(from, null, null, 200, CancellationToken.None);
        Assert.NotNull(first.NextCursor);
        Assert.Equal(message.Message.Id, first.Items.Single().Id);
        Assert.NotNull(first.Items.Single().Conversation);

        await handler.HandleAsync(from, null, first.NextCursor, 200, CancellationToken.None);
        Assert.Equal(message.Message.Id, repository.ReceivedMessageCursor?.Id);
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            null, null, null, 200, CancellationToken.None));
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            DateTimeOffset.UtcNow.AddDays(-32), DateTimeOffset.UtcNow,
            null, 200, CancellationToken.None));
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(-1),
            null, 200, CancellationToken.None));
    }

    [Fact]
    public async Task DeletedIntegrationMessageSuppressesTextAndMedia()
    {
        var repository = new FakeIntegrationRepository
        {
            Conversation = new(Guid.NewGuid(), ConversationType.Group, "Team", DateTimeOffset.UtcNow, null, []),
            MessagePage = new([MessageModel(DateTimeOffset.UtcNow, deleted: true)], false),
        };
        var response = await new ListIntegrationConversationMessagesHandler(repository).HandleAsync(
            repository.Conversation.Id, null, 100, null, null, CancellationToken.None);
        var item = Assert.Single(response.Items);
        Assert.True(item.IsDeleted);
        Assert.Null(item.Text);
        Assert.Null(item.Media);
    }

    private static IntegrationMessageReadModel MessageModel(DateTimeOffset createdAt, bool deleted)
    {
        var message = new MessageReadModel(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), MessageType.Image,
            Guid.NewGuid(), "sender", "sender@example.test", deleted ? null : "caption", null,
            createdAt, null, deleted ? createdAt.AddSeconds(1) : null, 0, 0, 0)
        {
            Media = deleted ? null : new(Guid.NewGuid(), "image.png", "image/png", 10, 1, 1),
        };
        return new(message, ConversationType.Group, "Team");
    }
}
