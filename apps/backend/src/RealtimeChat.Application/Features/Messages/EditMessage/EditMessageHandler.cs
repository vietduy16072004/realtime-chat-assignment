using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Messages;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Application.Features.Messages.EditMessage;

public sealed class EditMessageHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null)
{
    public async Task<MessageResponse> HandleAsync(
        Guid conversationId,
        Guid messageId,
        string text,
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
            throw new ForbiddenException("Only the sender can edit a message.");
        try
        {
            message.EditText(text, DateTimeOffset.UtcNow);
        }
        catch (DomainException exception)
        {
            throw new ValidationException(exception.Message);
        }
        await unitOfWork.SaveChangesAsync(cancellationToken);
        var response = await MessageSupport.GetResponseAsync(messages, messageId, cancellationToken);
        await RealtimePublish.ToConversationAsync(
            realtimePublisher,
            realtimeAudience,
            RealtimeEventNames.MessageUpdated,
            new MessageUpdatedRealtimeEvent(conversationId, response),
            conversationId,
            messageId,
            cancellationToken);
        return response;
    }
}
