using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;

namespace RealtimeChat.Application.Features.Messages.MarkMessageDelivered;

public sealed class MarkMessageDeliveredHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages,
    IMessageReceiptRepository receipts,
    IUnitOfWork unitOfWork)
    : MessageReceiptHandler(currentUser, conversations, messages, receipts, unitOfWork)
{
    public Task HandleAsync(Guid conversationId, Guid messageId, CancellationToken cancellationToken) =>
        base.HandleAsync(conversationId, messageId, false, cancellationToken);
}
