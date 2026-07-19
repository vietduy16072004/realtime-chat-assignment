using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Features.Conversations.GroupSystemMessages;

public enum GroupSystemMessageKind
{
    MemberAdded,
    MemberRemoved,
    OwnershipTransferred,
    MemberLeft,
    MemberJoined,
    GroupRenamed,
}

public sealed class GroupSystemMessageWriter(
    IConversationRepository conversations,
    IUserRepository users,
    IMessageRepository messages)
{
    public async Task<Message> WriteAsync(
        Guid conversationId,
        Guid actorUserId,
        GroupSystemMessageKind kind,
        Guid? targetUserId,
        CancellationToken cancellationToken,
        string? newTitle = null)
    {
        var conversation = await conversations.GetTrackedAsync(conversationId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        var actor = await users.GetByIdAsync(actorUserId, cancellationToken)
            ?? throw new NotFoundException("The acting user was not found.");
        var target = targetUserId.HasValue
            ? await users.GetByIdAsync(targetUserId.Value, cancellationToken)
            : null;
        if (targetUserId.HasValue && target is null)
            throw new NotFoundException("The affected user was not found.");

        var text = kind switch
        {
            GroupSystemMessageKind.MemberAdded => $"{actor.Username} added {target!.Username} to the group.",
            GroupSystemMessageKind.MemberRemoved => $"{actor.Username} removed {target!.Username} from the group.",
            GroupSystemMessageKind.OwnershipTransferred =>
                $"{actor.Username} transferred group ownership to {target!.Username}.",
            GroupSystemMessageKind.MemberLeft => $"{actor.Username} left the group.",
            GroupSystemMessageKind.MemberJoined => $"{actor.Username} joined the group.",
            GroupSystemMessageKind.GroupRenamed when !string.IsNullOrWhiteSpace(newTitle) =>
                $"{actor.Username} renamed the group to {newTitle}.",
            _ => throw new InvalidOperationException("The group system-message kind is invalid."),
        };
        var now = DateTimeOffset.UtcNow;
        var message = new Message(
            Guid.NewGuid(),
            conversationId,
            actorUserId,
            Guid.NewGuid(),
            MessageType.System,
            text,
            null,
            now);
        conversation.RecordMessageCreated(now);
        await messages.AddAsync(message, cancellationToken);
        return message;
    }
}
