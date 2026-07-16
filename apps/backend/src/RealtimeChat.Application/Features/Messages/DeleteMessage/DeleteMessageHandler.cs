using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Application.Features.Messages.DeleteMessage;

public sealed class DeleteMessageHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages,
    IUnitOfWork unitOfWork)
{
    public async Task HandleAsync(
        Guid conversationId,
        Guid messageId,
        CancellationToken cancellationToken)
    {
        var userId = MessageSupport.GetCurrentUserId(currentUser);
        await MessageSupport.RequireActiveConversationAsync(
            conversations, conversationId, userId, cancellationToken);
        var message = await messages.GetTrackedAsync(messageId, cancellationToken)
            ?? throw new NotFoundException("Message was not found.");
        if (message.ConversationId != conversationId)
            throw new NotFoundException("Message was not found in this conversation.");
        if (message.SenderId != userId)
            throw new ForbiddenException("Only the sender can delete a message.");
        if (message.DeletedAt.HasValue) return;
        try
        {
            message.SoftDelete(DateTimeOffset.UtcNow);
        }
        catch (DomainException exception)
        {
            throw new ValidationException(exception.Message);
        }
        await unitOfWork.SaveChangesAsync(cancellationToken);
    }
}
