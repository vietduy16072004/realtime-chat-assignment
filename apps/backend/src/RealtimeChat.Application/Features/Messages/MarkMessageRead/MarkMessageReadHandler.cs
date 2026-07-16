using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;

namespace RealtimeChat.Application.Features.Messages.MarkMessageRead;

public sealed class MarkMessageReadHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages,
    IMessageReceiptRepository receipts,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null)
    : MessageReceiptHandler(
        currentUser, conversations, messages, receipts, unitOfWork, realtimePublisher, realtimeAudience)
{
    public Task HandleAsync(Guid conversationId, Guid messageId, CancellationToken cancellationToken) =>
        base.HandleAsync(conversationId, messageId, true, cancellationToken);
}
