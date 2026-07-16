using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Application.Features.Realtime;

namespace RealtimeChat.Application.Features.Messages;

public abstract class MessageReceiptHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages,
    IMessageReceiptRepository receipts,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null)
{
    protected async Task HandleAsync(
        Guid conversationId,
        Guid messageId,
        bool markRead,
        CancellationToken cancellationToken)
    {
        var userId = MessageSupport.GetCurrentUserId(currentUser);
        await MessageSupport.RequireActiveConversationAsync(
            conversations, conversationId, userId, cancellationToken);
        var message = await messages.GetByIdAsync(messageId, cancellationToken)
            ?? throw new NotFoundException("Message was not found.");
        if (message.ConversationId != conversationId)
            throw new NotFoundException("Message was not found in this conversation.");
        if (message.SenderId == userId)
            throw new ValidationException("A sender cannot create a receipt for their own message.");

        var receipt = await receipts.GetTrackedAsync(messageId, userId, cancellationToken);
        var changed = false;
        if (receipt is null)
        {
            receipt = new MessageReceipt(messageId, userId);
            Apply(receipt, markRead);
            await receipts.AddAsync(receipt, cancellationToken);
            try
            {
                await unitOfWork.SaveChangesAsync(cancellationToken);
                changed = true;
            }
            catch (DuplicateReceiptRaceException)
            {
                receipt = await receipts.GetTrackedAsync(messageId, userId, cancellationToken)
                    ?? throw new ConflictException("Message receipt creation conflicted.");
            }
        }

        var deliveredAt = receipt.DeliveredAt;
        var readAt = receipt.ReadAt;
        Apply(receipt, markRead);
        if (deliveredAt != receipt.DeliveredAt || readAt != receipt.ReadAt)
        {
            await unitOfWork.SaveChangesAsync(cancellationToken);
            changed = true;
        }

        if (!changed) return;
        await RealtimePublish.BestEffortAsync(async () =>
        {
            var response = await MessageSupport.GetResponseAsync(messages, messageId, cancellationToken);
            await RealtimePublish.ToConversationAsync(
                realtimePublisher,
                realtimeAudience,
                RealtimeEventNames.MessageReceiptUpdated,
                new MessageReceiptUpdatedRealtimeEvent(
                    conversationId,
                    messageId,
                    response.ReceiptSummary,
                    userId,
                    receipt.DeliveredAt,
                    receipt.ReadAt),
                conversationId,
                messageId,
                cancellationToken);
        });
    }

    private static void Apply(MessageReceipt receipt, bool markRead)
    {
        var now = DateTimeOffset.UtcNow;
        if (markRead) receipt.MarkRead(now);
        else receipt.MarkDelivered(now);
    }
}
