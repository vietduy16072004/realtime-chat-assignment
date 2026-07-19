using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Features.Conversations.GroupSystemMessages;
using RealtimeChat.Application.Features.Conversations.UpdateGroupTitle;
using RealtimeChat.Application.Tests.Authentication;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Conversations;

public sealed class GroupSystemMessageWriterTests
{
    [Fact]
    public async Task WritesPersistentSystemMessagesForGroupManagementChangesIncludingRename()
    {
        var actor = AuthenticationTestData.CreateUser(
            email: "owner@example.test", username: "group-owner");
        var target = AuthenticationTestData.CreateUser(
            email: "member@example.test", username: "group-member");
        var users = new FakeUserRepository();
        users.Users.AddRange([actor, target]);
        var conversations = new FakeConversationRepository();
        var conversation = new Conversation(
            Guid.NewGuid(),
            ConversationType.Group,
            "Project team",
            actor.Id,
            DateTimeOffset.UtcNow.AddMinutes(-1));
        conversations.Seed(
            conversation,
            new(conversation.Id, actor.Id, ConversationMemberRole.Owner, conversation.CreatedAt),
            new(conversation.Id, target.Id, ConversationMemberRole.Member, conversation.CreatedAt));
        var messages = new RecordingMessageRepository();
        var writer = new GroupSystemMessageWriter(conversations, users, messages);

        await writer.WriteAsync(
            conversation.Id, actor.Id, GroupSystemMessageKind.MemberAdded, target.Id, CancellationToken.None);
        await writer.WriteAsync(
            conversation.Id, actor.Id, GroupSystemMessageKind.MemberRemoved, target.Id, CancellationToken.None);
        await writer.WriteAsync(
            conversation.Id,
            actor.Id,
            GroupSystemMessageKind.OwnershipTransferred,
            target.Id,
            CancellationToken.None);
        await writer.WriteAsync(
            conversation.Id, target.Id, GroupSystemMessageKind.MemberLeft, null, CancellationToken.None);
        await new UpdateGroupTitleHandler(
            new FakeCurrentUser(true, actor.Id),
            conversations,
            new FakeUnitOfWork(),
            systemMessages: writer)
            .HandleAsync(conversation.Id, " Launch team ", CancellationToken.None);

        Assert.Equal(
            [
                "group-owner added group-member to the group.",
                "group-owner removed group-member from the group.",
                "group-owner transferred group ownership to group-member.",
                "group-member left the group.",
                "group-owner renamed the group to Launch team.",
            ],
            messages.Messages.Select(message => message.Text));
        Assert.All(messages.Messages, message =>
        {
            Assert.Equal(conversation.Id, message.ConversationId);
            Assert.Equal(MessageType.System, message.Type);
            Assert.Null(message.MediaAssetId);
            Assert.NotEqual(Guid.Empty, message.ClientMessageId);
        });
        Assert.NotNull(conversation.LastMessageAt);
        Assert.Equal("Launch team", conversation.Title);
    }

    private sealed class RecordingMessageRepository : IMessageRepository
    {
        public List<Message> Messages { get; } = [];

        public Task<Message?> GetBySenderAndClientMessageIdAsync(
            Guid senderId, Guid clientMessageId, CancellationToken cancellationToken) =>
            Task.FromResult<Message?>(null);

        public Task<Message?> GetByIdAsync(Guid messageId, CancellationToken cancellationToken) =>
            Task.FromResult<Message?>(Messages.SingleOrDefault(message => message.Id == messageId));

        public Task<Message?> GetTrackedAsync(Guid messageId, CancellationToken cancellationToken) =>
            GetByIdAsync(messageId, cancellationToken);

        public Task<MessageReadModel?> GetResponseAsync(
            Guid messageId, CancellationToken cancellationToken) =>
            Task.FromResult<MessageReadModel?>(null);

        public Task<MessagePageReadModel> ListAsync(
            Guid conversationId,
            MessageCursor? cursor,
            int limit,
            CancellationToken cancellationToken) =>
            Task.FromResult(new MessagePageReadModel([], false));

        public Task AddAsync(Message message, CancellationToken cancellationToken)
        {
            Messages.Add(message);
            return Task.CompletedTask;
        }
    }
}
