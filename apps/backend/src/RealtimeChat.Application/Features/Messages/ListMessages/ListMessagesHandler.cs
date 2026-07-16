using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Messages;

namespace RealtimeChat.Application.Features.Messages.ListMessages;

public sealed class ListMessagesHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages)
{
    public async Task<MessagePageResponse> HandleAsync(
        ListMessagesQuery query,
        CancellationToken cancellationToken)
    {
        var userId = MessageSupport.GetCurrentUserId(currentUser);
        await MessageSupport.RequireActiveConversationAsync(
            conversations, query.ConversationId, userId, cancellationToken);
        if (query.Limit is < 1 or > 100)
            throw new ValidationException("Message limit must be between 1 and 100.");
        var cursor = string.IsNullOrWhiteSpace(query.Cursor)
            ? null
            : MessageCursorCodec.Decode(query.Cursor);
        var page = await messages.ListAsync(
            query.ConversationId, cursor, query.Limit, cancellationToken);
        var nextCursor = page.HasMore && page.Items.Count > 0
            ? MessageCursorCodec.Encode(new MessageCursor(page.Items[0].CreatedAt, page.Items[0].Id))
            : null;
        return new MessagePageResponse(
            page.Items.Select(MessageSupport.ToResponse).ToArray(), nextCursor, page.HasMore);
    }
}
