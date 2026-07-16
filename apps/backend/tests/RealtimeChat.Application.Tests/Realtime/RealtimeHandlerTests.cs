using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Conversations.AddGroupMember;
using RealtimeChat.Application.Features.Conversations.CreateDirectConversation;
using RealtimeChat.Application.Features.Conversations.CreateGroupConversation;
using RealtimeChat.Application.Features.Conversations.LeaveGroup;
using RealtimeChat.Application.Features.Conversations.RemoveGroupMember;
using RealtimeChat.Application.Features.Conversations.TransferGroupOwnership;
using RealtimeChat.Application.Features.Conversations.UpdateGroupTitle;
using RealtimeChat.Application.Features.Messages.DeleteMessage;
using RealtimeChat.Application.Features.Messages.EditMessage;
using RealtimeChat.Application.Features.Messages.MarkMessageDelivered;
using RealtimeChat.Application.Features.Messages.MarkMessageRead;
using RealtimeChat.Application.Features.Messages.SendTextMessage;
using RealtimeChat.Application.Tests.Authentication;
using RealtimeChat.Application.Tests.Conversations;
using RealtimeChat.Application.Tests.Messages;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Realtime;

public sealed class RealtimeHandlerTests
{
    [Fact]
    public async Task NewMessagePublishesOnceAfterSaveAndDuplicateDoesNotPublish()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedConversation(senderId, recipientId);
        var messages = new FakeMessageRepository(conversations);
        var unitOfWork = new FakeUnitOfWork();
        var publisher = new FakeRealtimePublisher
        {
            PersistenceCompleted = () => unitOfWork.SaveCount == 1,
        };
        var audience = new FakeRealtimeAudience(senderId, recipientId);
        var handler = new SendTextMessageHandler(
            new FakeCurrentUser(true, senderId),
            conversations,
            messages,
            unitOfWork,
            publisher,
            audience);
        var command = new SendTextMessageCommand(
            conversations.Conversations.Keys.Single(), Guid.NewGuid(), "hello", null);

        var created = await handler.HandleAsync(command, CancellationToken.None);
        var duplicate = await handler.HandleAsync(command, CancellationToken.None);

        Assert.True(created.WasCreated);
        Assert.False(duplicate.WasCreated);
        Assert.True(publisher.PublishedAfterPersistence);
        var published = Assert.Single(publisher.Events);
        Assert.Equal(RealtimeEventNames.MessageCreated, published.EventName);
        Assert.Equal(created.Message.Id, published.MessageId);
    }

    [Fact]
    public async Task PublisherFailureDoesNotFailPersistedMessageCommand()
    {
        var senderId = Guid.NewGuid();
        var conversations = SeedConversation(senderId, Guid.NewGuid());
        var messages = new FakeMessageRepository(conversations);
        var unitOfWork = new FakeUnitOfWork();
        var publisher = new FakeRealtimePublisher { ThrowOnPublish = true };

        var result = await new SendTextMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, unitOfWork,
            publisher, new FakeRealtimeAudience(senderId))
            .HandleAsync(new(
                conversations.Conversations.Keys.Single(), Guid.NewGuid(), "persisted", null),
                CancellationToken.None);

        Assert.True(result.WasCreated);
        Assert.Equal(1, unitOfWork.SaveCount);
        Assert.Single(messages.Messages);
    }

    [Fact]
    public async Task EditAndFirstDeletePublishButRepeatedDeleteDoesNot()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedConversation(senderId, recipientId);
        var conversationId = conversations.Conversations.Keys.Single();
        var messages = new FakeMessageRepository(conversations);
        var message = new Message(
            Guid.NewGuid(), conversationId, senderId, Guid.NewGuid(), MessageType.Text,
            "original", null, DateTimeOffset.UtcNow.AddMinutes(-1));
        messages.Messages.Add(message);
        var publisher = new FakeRealtimePublisher();
        var audience = new FakeRealtimeAudience(senderId, recipientId);

        await new EditMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, new FakeUnitOfWork(),
            publisher, audience).HandleAsync(
                conversationId, message.Id, "edited", CancellationToken.None);
        var delete = new DeleteMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, new FakeUnitOfWork(),
            publisher, audience);
        await delete.HandleAsync(conversationId, message.Id, CancellationToken.None);
        await delete.HandleAsync(conversationId, message.Id, CancellationToken.None);

        Assert.Equal(
            [RealtimeEventNames.MessageUpdated, RealtimeEventNames.MessageDeleted],
            publisher.Events.Select(x => x.EventName));
        var deleted = Assert.IsType<MessageDeletedRealtimeEvent>(publisher.Events[1].Payload);
        Assert.Null(deleted.Message.Text);
    }

    [Fact]
    public async Task FirstDeliveredPublishesButRepeatedDeliveredAndSelfReceiptDoNot()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedConversation(senderId, recipientId);
        var conversationId = conversations.Conversations.Keys.Single();
        var messages = new FakeMessageRepository(conversations);
        var message = new Message(
            Guid.NewGuid(), conversationId, senderId, Guid.NewGuid(), MessageType.Text,
            "hello", null, DateTimeOffset.UtcNow);
        messages.Messages.Add(message);
        var receipts = new FakeMessageReceiptRepository(messages);
        var publisher = new FakeRealtimePublisher();
        var delivered = new MarkMessageDeliveredHandler(
            new FakeCurrentUser(true, recipientId), conversations, messages, receipts,
            new FakeUnitOfWork(), publisher, new FakeRealtimeAudience(senderId, recipientId));

        await delivered.HandleAsync(conversationId, message.Id, CancellationToken.None);
        await delivered.HandleAsync(conversationId, message.Id, CancellationToken.None);
        await Assert.ThrowsAsync<RealtimeChat.Application.Common.Exceptions.ValidationException>(() =>
            new MarkMessageDeliveredHandler(
                new FakeCurrentUser(true, senderId), conversations, messages, receipts,
                new FakeUnitOfWork(), publisher, new FakeRealtimeAudience(senderId, recipientId))
                .HandleAsync(conversationId, message.Id, CancellationToken.None));

        var published = Assert.Single(publisher.Events);
        Assert.Equal(RealtimeEventNames.MessageReceiptUpdated, published.EventName);
    }

    [Fact]
    public async Task FirstReadPublishesButRepeatedReadDoesNot()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedConversation(senderId, recipientId);
        var conversationId = conversations.Conversations.Keys.Single();
        var messages = new FakeMessageRepository(conversations);
        var message = new Message(
            Guid.NewGuid(), conversationId, senderId, Guid.NewGuid(), MessageType.Text,
            "hello", null, DateTimeOffset.UtcNow);
        messages.Messages.Add(message);
        var publisher = new FakeRealtimePublisher();
        var handler = new MarkMessageReadHandler(
            new FakeCurrentUser(true, recipientId), conversations, messages,
            new FakeMessageReceiptRepository(messages), new FakeUnitOfWork(), publisher,
            new FakeRealtimeAudience(senderId, recipientId));

        await handler.HandleAsync(conversationId, message.Id, CancellationToken.None);
        await handler.HandleAsync(conversationId, message.Id, CancellationToken.None);

        var published = Assert.Single(publisher.Events);
        Assert.Equal(RealtimeEventNames.MessageReceiptUpdated, published.EventName);
        var payload = Assert.IsType<MessageReceiptUpdatedRealtimeEvent>(published.Payload);
        Assert.Equal(recipientId, payload.ChangedByUserId);
        Assert.NotNull(payload.ReadAt);
    }

    [Fact]
    public async Task ConflictingAndRaceLoserMessagesDoNotPublishDuplicateEvents()
    {
        var senderId = Guid.NewGuid();
        var conversations = SeedConversation(senderId, Guid.NewGuid());
        var conversationId = conversations.Conversations.Keys.Single();
        var clientMessageId = Guid.NewGuid();
        var messages = new FakeMessageRepository(conversations);
        var publisher = new FakeRealtimePublisher();
        var handler = new SendTextMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, new FakeUnitOfWork(),
            publisher, new FakeRealtimeAudience(senderId));

        await handler.HandleAsync(
            new(conversationId, clientMessageId, "original", null), CancellationToken.None);
        await Assert.ThrowsAsync<ConflictException>(() => handler.HandleAsync(
            new(conversationId, clientMessageId, "different", null), CancellationToken.None));
        Assert.Single(publisher.Events);

        var raceMessages = new FakeMessageRepository(conversations);
        var winner = new Message(
            Guid.NewGuid(), conversationId, senderId, Guid.NewGuid(), MessageType.Text,
            "race", null, DateTimeOffset.UtcNow);
        raceMessages.Messages.Add(winner);
        raceMessages.LookupResults.Enqueue(null);
        raceMessages.LookupResults.Enqueue(winner);
        var racePublisher = new FakeRealtimePublisher();
        var raceResult = await new SendTextMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, raceMessages,
            new FakeUnitOfWork { ExceptionToThrow = new DuplicateMessageRaceException() },
            racePublisher, new FakeRealtimeAudience(senderId)).HandleAsync(
                new(conversationId, winner.ClientMessageId, "race", null), CancellationToken.None);

        Assert.False(raceResult.WasCreated);
        Assert.Empty(racePublisher.Events);
    }

    [Fact]
    public async Task ConversationCreationPublishesOnlyForNewConversations()
    {
        var creatorId = Guid.NewGuid();
        var target = AuthenticationTestData.CreateUser();
        var groupMember = AuthenticationTestData.CreateUser(
            email: "realtime-group@example.test", username: "realtime-group");
        var users = new FakeUserRepository();
        users.Users.AddRange([target, groupMember]);
        var conversations = new FakeConversationRepository();
        var publisher = new FakeRealtimePublisher();

        var direct = new CreateDirectConversationHandler(
            new FakeCurrentUser(true, creatorId), users, conversations, new FakeUnitOfWork(), publisher);
        await direct.HandleAsync(new(target.Id), CancellationToken.None);
        await direct.HandleAsync(new(target.Id), CancellationToken.None);
        await new CreateGroupConversationHandler(
            new FakeCurrentUser(true, creatorId), users, conversations, new FakeUnitOfWork(), publisher)
            .HandleAsync(new("Realtime", new[] { groupMember.Id }), CancellationToken.None);

        Assert.Equal(2, publisher.Events.Count);
        Assert.All(publisher.Events, x => Assert.Equal(RealtimeEventNames.ConversationCreated, x.EventName));
    }

    [Fact]
    public async Task GroupMutationsPublishUpdatesAndRemovalWithoutIdempotentDuplicates()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var addedUser = AuthenticationTestData.CreateUser(
            email: "added-realtime@example.test", username: "added-realtime");
        var users = new FakeUserRepository();
        users.Users.Add(addedUser);
        var conversations = SeedGroup(ownerId, memberId);
        var conversationId = conversations.Conversations.Keys.Single();
        var publisher = new FakeRealtimePublisher();
        var audience = new FakeRealtimeAudience(ownerId, memberId, addedUser.Id);

        await new UpdateGroupTitleHandler(
            new FakeCurrentUser(true, ownerId), conversations, new FakeUnitOfWork(), publisher, audience)
            .HandleAsync(conversationId, "Updated", CancellationToken.None);
        var add = new AddGroupMemberHandler(
            new FakeCurrentUser(true, ownerId), users, conversations, new FakeUnitOfWork(), publisher, audience);
        await add.HandleAsync(conversationId, addedUser.Id, CancellationToken.None);
        await add.HandleAsync(conversationId, addedUser.Id, CancellationToken.None);
        await new TransferGroupOwnershipHandler(
            new FakeCurrentUser(true, ownerId), conversations, new FakeUnitOfWork(), publisher, audience)
            .HandleAsync(conversationId, memberId, CancellationToken.None);
        await new RemoveGroupMemberHandler(
            new FakeCurrentUser(true, memberId), conversations, new FakeUnitOfWork(), publisher, audience)
            .HandleAsync(conversationId, addedUser.Id, CancellationToken.None);

        Assert.Equal(5, publisher.Events.Count);
        Assert.Equal(4, publisher.Events.Count(x => x.EventName == RealtimeEventNames.ConversationUpdated));
        var removed = Assert.Single(
            publisher.Events, x => x.EventName == RealtimeEventNames.ConversationRemoved);
        Assert.Equal(new[] { addedUser.Id }, removed.UserIds);
    }

    [Fact]
    public async Task LeavingGroupPublishesRemovedToLeaverAndUpdatedToRemainingMembers()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, memberId);
        var conversationId = conversations.Conversations.Keys.Single();
        var publisher = new FakeRealtimePublisher();

        await new LeaveGroupHandler(
            new FakeCurrentUser(true, memberId), conversations, new FakeUnitOfWork(), publisher,
            new FakeRealtimeAudience(ownerId)).HandleAsync(conversationId, CancellationToken.None);

        Assert.Equal(
            [RealtimeEventNames.ConversationRemoved, RealtimeEventNames.ConversationUpdated],
            publisher.Events.Select(x => x.EventName));
        Assert.Equal(new[] { memberId }, publisher.Events[0].UserIds);
        Assert.Equal(new[] { ownerId }, publisher.Events[1].UserIds);
    }

    private static FakeConversationRepository SeedConversation(Guid firstId, Guid secondId)
    {
        var repository = new FakeConversationRepository();
        var conversation = Conversation.CreateDirect(
            Guid.NewGuid(), firstId, secondId, firstId, DateTimeOffset.UtcNow.AddHours(-1));
        repository.Seed(conversation,
            new(conversation.Id, firstId, ConversationMemberRole.Member, conversation.CreatedAt),
            new(conversation.Id, secondId, ConversationMemberRole.Member, conversation.CreatedAt));
        return repository;
    }

    private static FakeConversationRepository SeedGroup(Guid ownerId, Guid memberId)
    {
        var repository = new FakeConversationRepository();
        var conversation = new Conversation(
            Guid.NewGuid(), ConversationType.Group, "Team", ownerId, DateTimeOffset.UtcNow.AddHours(-1));
        repository.Seed(conversation,
            new(conversation.Id, ownerId, ConversationMemberRole.Owner, conversation.CreatedAt),
            new(conversation.Id, memberId, ConversationMemberRole.Member, conversation.CreatedAt));
        return repository;
    }
}
