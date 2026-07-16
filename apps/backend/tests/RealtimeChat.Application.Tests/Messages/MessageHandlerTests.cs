using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Messages.DeleteMessage;
using RealtimeChat.Application.Features.Messages.EditMessage;
using RealtimeChat.Application.Features.Messages.ListMessages;
using RealtimeChat.Application.Features.Messages.MarkMessageDelivered;
using RealtimeChat.Application.Features.Messages.MarkMessageRead;
using RealtimeChat.Application.Features.Messages.SendTextMessage;
using RealtimeChat.Application.Tests.Authentication;
using RealtimeChat.Application.Tests.Conversations;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Messages;

public sealed class MessageHandlerTests
{
    private static readonly CancellationToken CancellationToken = CancellationToken.None;

    [Fact]
    public async Task NonMemberAndLeftMemberCannotSendOrList()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var outsiderId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, memberId);
        var messages = new FakeMessageRepository(conversations);
        var conversationId = conversations.Conversations.Keys.Single();
        conversations.Memberships.Single(x => x.UserId == memberId).Leave(DateTimeOffset.UtcNow);

        foreach (var userId in new[] { memberId, outsiderId })
        {
            await Assert.ThrowsAsync<ForbiddenException>(() => new SendTextMessageHandler(
                new FakeCurrentUser(true, userId), conversations, messages, new FakeUnitOfWork())
                .HandleAsync(new(conversationId, Guid.NewGuid(), "hello", null), CancellationToken));
            await Assert.ThrowsAsync<ForbiddenException>(() => new ListMessagesHandler(
                new FakeCurrentUser(true, userId), conversations, messages)
                .HandleAsync(new(conversationId, null), CancellationToken));
        }
    }

    [Fact]
    public async Task SendNewTextTrimsContentUpdatesLastMessageAndSavesOnce()
    {
        var ownerId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, Guid.NewGuid());
        var messages = new FakeMessageRepository(conversations);
        var unitOfWork = new FakeUnitOfWork();
        var conversationId = conversations.Conversations.Keys.Single();

        var result = await Send(ownerId, conversationId, Guid.NewGuid(), "  hello  ", null,
            conversations, messages, unitOfWork);

        Assert.True(result.WasCreated);
        Assert.Equal("hello", result.Message.Text);
        Assert.Equal(result.Message.CreatedAt, conversations.Conversations[conversationId].LastMessageAt);
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task DuplicateEquivalentReturnsExistingWithoutSaveOrLastMessageChange()
    {
        var ownerId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, Guid.NewGuid());
        var messages = new FakeMessageRepository(conversations);
        var conversationId = conversations.Conversations.Keys.Single();
        var clientId = Guid.NewGuid();
        var first = await Send(ownerId, conversationId, clientId, "hello", null,
            conversations, messages, new FakeUnitOfWork());
        var lastMessageAt = conversations.Conversations[conversationId].LastMessageAt;
        var duplicateUnitOfWork = new FakeUnitOfWork();

        var duplicate = await Send(ownerId, conversationId, clientId, " hello ", null,
            conversations, messages, duplicateUnitOfWork);

        Assert.False(duplicate.WasCreated);
        Assert.Equal(first.Message.Id, duplicate.Message.Id);
        Assert.Equal(lastMessageAt, conversations.Conversations[conversationId].LastMessageAt);
        Assert.Equal(0, duplicateUnitOfWork.SaveCount);
    }

    [Fact]
    public async Task DuplicateDifferentPayloadOrConversationConflicts()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var conversations = SeedTwoGroups(ownerId, memberId);
        var messages = new FakeMessageRepository(conversations);
        var ids = conversations.Conversations.Keys.ToArray();
        var clientId = Guid.NewGuid();
        await Send(ownerId, ids[0], clientId, "first", null, conversations, messages, new FakeUnitOfWork());

        await Assert.ThrowsAsync<ConflictException>(() => Send(
            ownerId, ids[0], clientId, "different", null, conversations, messages, new FakeUnitOfWork()));
        await Assert.ThrowsAsync<ConflictException>(() => Send(
            ownerId, ids[1], clientId, "first", null, conversations, messages, new FakeUnitOfWork()));

        var unrelated = await Send(ownerId, ids[0], Guid.NewGuid(), "first", null,
            conversations, messages, new FakeUnitOfWork());
        Assert.True(unrelated.WasCreated);
    }

    [Fact]
    public async Task ReplyMustExistInSameConversationAndValidReplyHasPreview()
    {
        var ownerId = Guid.NewGuid();
        var memberId = Guid.NewGuid();
        var conversations = SeedTwoGroups(ownerId, memberId);
        var messages = new FakeMessageRepository(conversations);
        var ids = conversations.Conversations.Keys.ToArray();
        var target = await Send(ownerId, ids[0], Guid.NewGuid(), "target", null,
            conversations, messages, new FakeUnitOfWork());
        var other = await Send(ownerId, ids[1], Guid.NewGuid(), "other", null,
            conversations, messages, new FakeUnitOfWork());

        await Assert.ThrowsAsync<NotFoundException>(() => Send(
            ownerId, ids[0], Guid.NewGuid(), "reply", Guid.NewGuid(), conversations, messages, new FakeUnitOfWork()));
        await Assert.ThrowsAsync<ValidationException>(() => Send(
            ownerId, ids[0], Guid.NewGuid(), "reply", other.Message.Id, conversations, messages, new FakeUnitOfWork()));
        var reply = await Send(ownerId, ids[0], Guid.NewGuid(), "reply", target.Message.Id,
            conversations, messages, new FakeUnitOfWork());

        Assert.Equal(target.Message.Id, reply.Message.ReplyTo?.Id);
        Assert.Equal("target", reply.Message.ReplyTo?.Text);
    }

    [Fact]
    public async Task DuplicateRaceReturnsEquivalentWinnerAndConflictsForDifferentWinner()
    {
        var ownerId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, Guid.NewGuid());
        var conversationId = conversations.Conversations.Keys.Single();
        var clientId = Guid.NewGuid();
        var messages = new FakeMessageRepository(conversations);
        var winner = NewMessage(conversationId, ownerId, clientId, "hello", DateTimeOffset.UtcNow);
        messages.Messages.Add(winner);
        messages.LookupResults.Enqueue(null);
        messages.LookupResults.Enqueue(winner);
        var result = await Send(ownerId, conversationId, clientId, "hello", null, conversations, messages,
            new FakeUnitOfWork { ExceptionToThrow = new DuplicateMessageRaceException() });
        Assert.False(result.WasCreated);
        Assert.Equal(winner.Id, result.Message.Id);

        var differentMessages = new FakeMessageRepository(conversations);
        var different = NewMessage(conversationId, ownerId, clientId, "different", DateTimeOffset.UtcNow);
        differentMessages.Messages.Add(different);
        differentMessages.LookupResults.Enqueue(null);
        differentMessages.LookupResults.Enqueue(different);
        await Assert.ThrowsAsync<ConflictException>(() => Send(
            ownerId, conversationId, clientId, "hello", null, conversations, differentMessages,
            new FakeUnitOfWork { ExceptionToThrow = new DuplicateMessageRaceException() }));
    }

    [Fact]
    public async Task ListValidatesLimitAndCursorAndPaginatesWithoutDuplicates()
    {
        var ownerId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, Guid.NewGuid());
        var messages = new FakeMessageRepository(conversations);
        var conversationId = conversations.Conversations.Keys.Single();
        var timestamp = DateTimeOffset.UtcNow;
        for (var i = 0; i < 5; i++)
            messages.Messages.Add(NewMessage(conversationId, ownerId, Guid.NewGuid(), $"m{i}", timestamp));
        var handler = new ListMessagesHandler(new FakeCurrentUser(true, ownerId), conversations, messages);

        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(new(conversationId, null, 0), CancellationToken));
        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(new(conversationId, "invalid", 2), CancellationToken));
        var first = await handler.HandleAsync(new(conversationId, null, 2), CancellationToken);
        var second = await handler.HandleAsync(new(conversationId, first.NextCursor, 2), CancellationToken);

        Assert.Equal(2, first.Items.Count);
        Assert.True(first.HasMore);
        Assert.NotNull(first.NextCursor);
        Assert.Empty(first.Items.Select(x => x.Id).Intersect(second.Items.Select(x => x.Id)));
        Assert.All(first.Items.Zip(first.Items.Skip(1)), pair => Assert.True(
            pair.First.CreatedAt < pair.Second.CreatedAt
            || (pair.First.CreatedAt == pair.Second.CreatedAt && pair.First.Id.CompareTo(pair.Second.Id) < 0)));
    }

    [Fact]
    public async Task DeletedMessageAndDeletedReplyHideText()
    {
        var ownerId = Guid.NewGuid();
        var conversations = SeedGroup(ownerId, Guid.NewGuid());
        var messages = new FakeMessageRepository(conversations);
        var conversationId = conversations.Conversations.Keys.Single();
        var target = NewMessage(conversationId, ownerId, Guid.NewGuid(), "secret", DateTimeOffset.UtcNow.AddMinutes(-1));
        target.SoftDelete(DateTimeOffset.UtcNow);
        var reply = NewMessage(conversationId, ownerId, Guid.NewGuid(), "reply", DateTimeOffset.UtcNow, target.Id);
        messages.Messages.AddRange([target, reply]);

        var page = await new ListMessagesHandler(new FakeCurrentUser(true, ownerId), conversations, messages)
            .HandleAsync(new(conversationId, null), CancellationToken);

        Assert.Null(page.Items.Single(x => x.Id == target.Id).Text);
        Assert.True(page.Items.Single(x => x.Id == target.Id).IsDeleted);
        Assert.Null(page.Items.Single(x => x.Id == reply.Id).ReplyTo?.Text);
        Assert.True(page.Items.Single(x => x.Id == reply.Id).ReplyTo?.IsDeleted);
    }

    [Fact]
    public async Task SenderCanEditAndDeleteButNonSenderCannotAndDeleteIsIdempotent()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedGroup(senderId, recipientId);
        var messages = new FakeMessageRepository(conversations);
        var conversationId = conversations.Conversations.Keys.Single();
        var message = NewMessage(conversationId, senderId, Guid.NewGuid(), "original", DateTimeOffset.UtcNow.AddMinutes(-1));
        messages.Messages.Add(message);
        conversations.Conversations[conversationId].RecordMessageCreated(message.CreatedAt);
        var lastMessageAt = conversations.Conversations[conversationId].LastMessageAt;
        var unitOfWork = new FakeUnitOfWork();

        await Assert.ThrowsAsync<ForbiddenException>(() => new EditMessageHandler(
            new FakeCurrentUser(true, recipientId), conversations, messages, unitOfWork)
            .HandleAsync(conversationId, message.Id, "blocked", CancellationToken));
        var edited = await new EditMessageHandler(new FakeCurrentUser(true, senderId), conversations, messages, unitOfWork)
            .HandleAsync(conversationId, message.Id, " edited ", CancellationToken);
        Assert.Equal("edited", edited.Text);
        await Assert.ThrowsAsync<ForbiddenException>(() => new DeleteMessageHandler(
            new FakeCurrentUser(true, recipientId), conversations, messages, unitOfWork)
            .HandleAsync(conversationId, message.Id, CancellationToken));
        var delete = new DeleteMessageHandler(new FakeCurrentUser(true, senderId), conversations, messages, unitOfWork);
        await delete.HandleAsync(conversationId, message.Id, CancellationToken);
        await delete.HandleAsync(conversationId, message.Id, CancellationToken);

        Assert.NotNull(message.DeletedAt);
        Assert.Equal(lastMessageAt, conversations.Conversations[conversationId].LastMessageAt);
        Assert.Equal(2, unitOfWork.SaveCount);
        await Assert.ThrowsAsync<ValidationException>(() => new EditMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, unitOfWork)
            .HandleAsync(conversationId, message.Id, "again", CancellationToken));
    }

    [Fact]
    public async Task RouteConversationMismatchIsNotFoundForEditDeleteAndReceipt()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedTwoGroups(senderId, recipientId);
        var ids = conversations.Conversations.Keys.ToArray();
        var messages = new FakeMessageRepository(conversations);
        var message = NewMessage(ids[0], senderId, Guid.NewGuid(), "hello", DateTimeOffset.UtcNow);
        messages.Messages.Add(message);
        var receipts = new FakeMessageReceiptRepository(messages);

        await Assert.ThrowsAsync<NotFoundException>(() => new EditMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, new FakeUnitOfWork())
            .HandleAsync(ids[1], message.Id, "edit", CancellationToken));
        await Assert.ThrowsAsync<NotFoundException>(() => new DeleteMessageHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, new FakeUnitOfWork())
            .HandleAsync(ids[1], message.Id, CancellationToken));
        await Assert.ThrowsAsync<NotFoundException>(() => new MarkMessageReadHandler(
            new FakeCurrentUser(true, recipientId), conversations, messages, receipts, new FakeUnitOfWork())
            .HandleAsync(ids[1], message.Id, CancellationToken));
    }

    [Fact]
    public async Task DeliveryAndReadAreIdempotentReadImpliesDeliveryAndSenderIsRejected()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedGroup(senderId, recipientId);
        var messages = new FakeMessageRepository(conversations);
        var receiptRepository = new FakeMessageReceiptRepository(messages);
        var conversationId = conversations.Conversations.Keys.Single();
        var message = NewMessage(conversationId, senderId, Guid.NewGuid(), "hello", DateTimeOffset.UtcNow);
        messages.Messages.Add(message);
        conversations.Conversations[conversationId].RecordMessageCreated(message.CreatedAt);
        var lastMessageAt = conversations.Conversations[conversationId].LastMessageAt;
        var deliveredUow = new FakeUnitOfWork();
        var delivered = new MarkMessageDeliveredHandler(
            new FakeCurrentUser(true, recipientId), conversations, messages, receiptRepository, deliveredUow);
        await delivered.HandleAsync(conversationId, message.Id, CancellationToken);
        var firstDeliveredAt = messages.Receipts.Single().DeliveredAt;
        await delivered.HandleAsync(conversationId, message.Id, CancellationToken);
        Assert.Equal(firstDeliveredAt, messages.Receipts.Single().DeliveredAt);

        var readUow = new FakeUnitOfWork();
        var read = new MarkMessageReadHandler(
            new FakeCurrentUser(true, recipientId), conversations, messages, receiptRepository, readUow);
        await read.HandleAsync(conversationId, message.Id, CancellationToken);
        var firstReadAt = messages.Receipts.Single().ReadAt;
        await read.HandleAsync(conversationId, message.Id, CancellationToken);
        Assert.NotNull(messages.Receipts.Single().DeliveredAt);
        Assert.Equal(firstReadAt, messages.Receipts.Single().ReadAt);
        Assert.Equal(1, deliveredUow.SaveCount);
        Assert.Equal(1, readUow.SaveCount);
        Assert.Equal(lastMessageAt, conversations.Conversations[conversationId].LastMessageAt);

        await Assert.ThrowsAsync<ValidationException>(() => new MarkMessageDeliveredHandler(
            new FakeCurrentUser(true, senderId), conversations, messages, receiptRepository, new FakeUnitOfWork())
            .HandleAsync(conversationId, message.Id, CancellationToken));
    }

    [Fact]
    public async Task OutsiderCannotReceiptAndReadRaceRecoversWithoutDuplicate()
    {
        var senderId = Guid.NewGuid();
        var recipientId = Guid.NewGuid();
        var conversations = SeedGroup(senderId, recipientId);
        var messages = new FakeMessageRepository(conversations);
        var receiptRepository = new FakeMessageReceiptRepository(messages);
        var conversationId = conversations.Conversations.Keys.Single();
        var message = NewMessage(conversationId, senderId, Guid.NewGuid(), "hello", DateTimeOffset.UtcNow);
        messages.Messages.Add(message);
        await Assert.ThrowsAsync<ForbiddenException>(() => new MarkMessageReadHandler(
            new FakeCurrentUser(true, Guid.NewGuid()), conversations, messages, receiptRepository, new FakeUnitOfWork())
            .HandleAsync(conversationId, message.Id, CancellationToken));

        var winner = new MessageReceipt(message.Id, recipientId);
        winner.MarkDelivered(DateTimeOffset.UtcNow);
        messages.Receipts.Add(winner);
        var raceRepository = new RaceReceiptRepository(winner);
        var handler = new MarkMessageReadHandler(
            new FakeCurrentUser(true, recipientId), conversations, messages, raceRepository,
            new FakeUnitOfWork { ExceptionToThrow = new DuplicateReceiptRaceException() });
        await handler.HandleAsync(conversationId, message.Id, CancellationToken);
        Assert.NotNull(winner.ReadAt);
    }

    private static Task<RealtimeChat.Contracts.Messages.SendTextMessageResponse> Send(
        Guid userId, Guid conversationId, Guid clientId, string text, Guid? replyId,
        FakeConversationRepository conversations, FakeMessageRepository messages, FakeUnitOfWork unitOfWork) =>
        new SendTextMessageHandler(new FakeCurrentUser(true, userId), conversations, messages, unitOfWork)
            .HandleAsync(new(conversationId, clientId, text, replyId), CancellationToken);

    private static Message NewMessage(
        Guid conversationId, Guid senderId, Guid clientId, string text,
        DateTimeOffset createdAt, Guid? replyId = null) =>
        new(Guid.NewGuid(), conversationId, senderId, clientId, MessageType.Text, text, replyId, createdAt);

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

    private static FakeConversationRepository SeedTwoGroups(Guid ownerId, Guid memberId)
    {
        var repository = SeedGroup(ownerId, memberId);
        var conversation = new Conversation(
            Guid.NewGuid(), ConversationType.Group, "Other", ownerId, DateTimeOffset.UtcNow.AddHours(-1));
        repository.Seed(conversation,
            new(conversation.Id, ownerId, ConversationMemberRole.Owner, conversation.CreatedAt),
            new(conversation.Id, memberId, ConversationMemberRole.Member, conversation.CreatedAt));
        return repository;
    }

    private sealed class RaceReceiptRepository(MessageReceipt winner)
        : RealtimeChat.Application.Abstractions.Persistence.IMessageReceiptRepository
    {
        private int _calls;
        public Task<MessageReceipt?> GetTrackedAsync(Guid messageId, Guid userId, CancellationToken cancellationToken)
        {
            _calls++;
            return Task.FromResult<MessageReceipt?>(_calls == 1 ? null : winner);
        }
        public Task AddAsync(MessageReceipt receipt, CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
