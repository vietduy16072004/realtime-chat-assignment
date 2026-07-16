using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Integration.JoinGroup;
using RealtimeChat.Application.Features.Integration.SendMessage;
using RealtimeChat.Application.Tests.Authentication;
using RealtimeChat.Application.Tests.Conversations;
using RealtimeChat.Application.Tests.Messages;
using RealtimeChat.Application.Tests.Realtime;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Integration;

public sealed class IntegrationMutationHandlerTests
{
    [Fact]
    public async Task JoinSupportsNewRejoinAndActiveIdempotencyWithRealtimeAfterSave()
    {
        var ownerId = Guid.NewGuid();
        var actor = AuthenticationTestData.CreateUser(
            email: "integration-actor@example.test", username: "integration-actor");
        var users = new FakeUserRepository(); users.Users.Add(actor);
        var conversations = SeedGroup(ownerId);
        var conversationId = conversations.Conversations.Keys.Single();
        var unitOfWork = new FakeUnitOfWork();
        var publisher = new FakeRealtimePublisher { PersistenceCompleted = () => unitOfWork.SaveCount > 0 };
        var handler = new IntegrationJoinGroupHandler(
            users, conversations, unitOfWork, publisher,
            new FakeRealtimeAudience(ownerId, actor.Id));

        await handler.HandleAsync(conversationId, actor.Id, CancellationToken.None);
        await handler.HandleAsync(conversationId, actor.Id, CancellationToken.None);
        var membership = conversations.Memberships.Single(x => x.UserId == actor.Id);
        membership.Leave(DateTimeOffset.UtcNow.AddMinutes(1));
        await handler.HandleAsync(conversationId, actor.Id, CancellationToken.None);

        Assert.True(membership.IsActive);
        Assert.Equal(2, unitOfWork.SaveCount);
        Assert.Equal(2, publisher.Events.Count);
        Assert.All(publisher.Events, x => Assert.Equal(RealtimeEventNames.ConversationUpdated, x.EventName));
        Assert.True(publisher.PublishedAfterPersistence);
    }

    [Fact]
    public async Task JoinRejectsMissingDisabledActorAndDirectConversation()
    {
        var ownerId = Guid.NewGuid();
        var users = new FakeUserRepository();
        var group = SeedGroup(ownerId);
        var handler = new IntegrationJoinGroupHandler(users, group, new FakeUnitOfWork());
        await Assert.ThrowsAsync<NotFoundException>(() => handler.HandleAsync(
            group.Conversations.Keys.Single(), Guid.NewGuid(), CancellationToken.None));

        var disabled = AuthenticationTestData.CreateUser(
            email: "disabled-integration@example.test", username: "disabled-integration");
        disabled.Disable(DateTimeOffset.UtcNow); users.Users.Add(disabled);
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            group.Conversations.Keys.Single(), disabled.Id, CancellationToken.None));

        var active = AuthenticationTestData.CreateUser(
            email: "active-integration@example.test", username: "active-integration");
        users.Users.Add(active);
        var direct = SeedDirect(ownerId, active.Id);
        await Assert.ThrowsAsync<ValidationException>(() => new IntegrationJoinGroupHandler(
            users, direct, new FakeUnitOfWork()).HandleAsync(
                direct.Conversations.Keys.Single(), active.Id, CancellationToken.None));
    }

    [Fact]
    public async Task ActorSendIsIdempotentConflictsAndPublishesOnlyAfterPersistence()
    {
        var ownerId = Guid.NewGuid();
        var actor = AuthenticationTestData.CreateUser(
            email: "send-actor@example.test", username: "send-actor");
        var users = new FakeUserRepository(); users.Users.Add(actor);
        var conversations = SeedGroup(ownerId, actor.Id);
        var conversationId = conversations.Conversations.Keys.Single();
        var messages = new FakeMessageRepository(conversations);
        var unitOfWork = new FakeUnitOfWork();
        var publisher = new FakeRealtimePublisher { PersistenceCompleted = () => unitOfWork.SaveCount == 1 };
        var handler = new IntegrationSendMessageHandler(
            users, conversations, messages, unitOfWork, publisher,
            new FakeRealtimeAudience(ownerId, actor.Id));
        var clientId = Guid.NewGuid();

        var created = await handler.HandleAsync(
            conversationId, actor.Id, clientId, "  integration text  ", null, CancellationToken.None);
        var retry = await handler.HandleAsync(
            conversationId, actor.Id, clientId, "integration text", null, CancellationToken.None);

        Assert.True(created.WasCreated);
        Assert.False(retry.WasCreated);
        Assert.Equal(created.Message.Id, retry.Message.Id);
        Assert.True(publisher.PublishedAfterPersistence);
        Assert.Single(publisher.Events);
        await Assert.ThrowsAsync<ConflictException>(() => handler.HandleAsync(
            conversationId, actor.Id, clientId, "different", null, CancellationToken.None));
        Assert.Single(publisher.Events);
    }

    [Fact]
    public async Task ActorMustBeActiveMemberAndPublisherFailureDoesNotRollback()
    {
        var ownerId = Guid.NewGuid();
        var actor = AuthenticationTestData.CreateUser(
            email: "failure-actor@example.test", username: "failure-actor");
        var users = new FakeUserRepository(); users.Users.Add(actor);
        var conversations = SeedGroup(ownerId);
        var messages = new FakeMessageRepository(conversations);
        await Assert.ThrowsAsync<NotFoundException>(() => new IntegrationSendMessageHandler(
            new FakeUserRepository(), conversations, messages, new FakeUnitOfWork()).HandleAsync(
                conversations.Conversations.Keys.Single(), Guid.NewGuid(), Guid.NewGuid(), "missing", null,
                CancellationToken.None));
        var disabled = AuthenticationTestData.CreateUser(
            email: "disabled-send@example.test", username: "disabled-send");
        disabled.Disable(DateTimeOffset.UtcNow); users.Users.Add(disabled);
        await Assert.ThrowsAsync<ValidationException>(() => new IntegrationSendMessageHandler(
            users, conversations, messages, new FakeUnitOfWork()).HandleAsync(
                conversations.Conversations.Keys.Single(), disabled.Id, Guid.NewGuid(), "disabled", null,
                CancellationToken.None));
        await Assert.ThrowsAsync<ForbiddenException>(() => new IntegrationSendMessageHandler(
            users, conversations, messages, new FakeUnitOfWork()).HandleAsync(
                conversations.Conversations.Keys.Single(), actor.Id, Guid.NewGuid(), "blocked", null,
                CancellationToken.None));

        conversations.Memberships.Add(new(
            conversations.Conversations.Keys.Single(), actor.Id,
            ConversationMemberRole.Member, DateTimeOffset.UtcNow));
        var unitOfWork = new FakeUnitOfWork();
        var result = await new IntegrationSendMessageHandler(
            users, conversations, messages, unitOfWork,
            new FakeRealtimePublisher { ThrowOnPublish = true }, new FakeRealtimeAudience(ownerId, actor.Id))
            .HandleAsync(
                conversations.Conversations.Keys.Single(), actor.Id, Guid.NewGuid(), "persisted", null,
                CancellationToken.None);

        Assert.True(result.WasCreated);
        Assert.Equal(1, unitOfWork.SaveCount);
        Assert.Single(messages.Messages);
    }

    [Fact]
    public async Task ActorCanReplyOnlyWithinSameConversation()
    {
        var actor = AuthenticationTestData.CreateUser(
            email: "reply-actor@example.test", username: "reply-actor");
        var users = new FakeUserRepository(); users.Users.Add(actor);
        var conversations = SeedGroup(Guid.NewGuid(), actor.Id);
        var messages = new FakeMessageRepository(conversations);
        var conversationId = conversations.Conversations.Keys.Single();
        var target = new Message(
            Guid.NewGuid(), conversationId, actor.Id, Guid.NewGuid(), MessageType.Text,
            "target", null, DateTimeOffset.UtcNow);
        messages.Messages.Add(target);
        var handler = new IntegrationSendMessageHandler(
            users, conversations, messages, new FakeUnitOfWork());

        var response = await handler.HandleAsync(
            conversationId, actor.Id, Guid.NewGuid(), "reply", target.Id, CancellationToken.None);
        Assert.Equal(target.Id, response.Message.ReplyTo?.Id);

        var foreign = new Message(
            Guid.NewGuid(), Guid.NewGuid(), actor.Id, Guid.NewGuid(), MessageType.Text,
            "foreign", null, DateTimeOffset.UtcNow);
        messages.Messages.Add(foreign);
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            conversationId, actor.Id, Guid.NewGuid(), "bad reply", foreign.Id, CancellationToken.None));
    }

    private static FakeConversationRepository SeedGroup(Guid ownerId, Guid? memberId = null)
    {
        var repository = new FakeConversationRepository();
        var conversation = new Conversation(
            Guid.NewGuid(), ConversationType.Group, "Team", ownerId, DateTimeOffset.UtcNow.AddHours(-1));
        var memberships = new List<ConversationMember>
        {
            new(conversation.Id, ownerId, ConversationMemberRole.Owner, conversation.CreatedAt),
        };
        if (memberId.HasValue)
            memberships.Add(new(conversation.Id, memberId.Value, ConversationMemberRole.Member, conversation.CreatedAt));
        repository.Seed(conversation, memberships.ToArray());
        return repository;
    }

    private static FakeConversationRepository SeedDirect(Guid firstId, Guid secondId)
    {
        var repository = new FakeConversationRepository();
        var conversation = Conversation.CreateDirect(
            Guid.NewGuid(), firstId, secondId, firstId, DateTimeOffset.UtcNow);
        repository.Seed(conversation,
            new(conversation.Id, firstId, ConversationMemberRole.Member, conversation.CreatedAt),
            new(conversation.Id, secondId, ConversationMemberRole.Member, conversation.CreatedAt));
        return repository;
    }
}
