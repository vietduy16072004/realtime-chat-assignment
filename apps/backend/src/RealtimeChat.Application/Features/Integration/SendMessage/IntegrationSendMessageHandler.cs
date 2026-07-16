using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Messages;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Contracts.Integration;
using RealtimeChat.Contracts.Messages;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Integration.SendMessage;

public sealed class IntegrationSendMessageHandler(
    IUserRepository users,
    IConversationRepository conversations,
    IMessageRepository messages,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null)
{
    public async Task<IntegrationSendMessageResponse> HandleAsync(
        Guid conversationId,
        Guid actorUserId,
        Guid clientMessageId,
        string text,
        Guid? replyToMessageId,
        CancellationToken cancellationToken)
    {
        if (actorUserId == Guid.Empty) throw new ValidationException("Actor user id is required.");
        var actor = await users.GetByIdAsync(actorUserId, cancellationToken)
            ?? throw new NotFoundException("Actor user was not found.");
        if (actor.Status != UserStatus.Active) throw new ValidationException("Actor user is not active.");
        var conversation = await MessageSupport.RequireActiveConversationAsync(
            conversations, conversationId, actorUserId, cancellationToken);
        if (clientMessageId == Guid.Empty) throw new ValidationException("Client message id is required.");
        if (replyToMessageId == Guid.Empty) throw new ValidationException("Reply message id is invalid.");
        var normalizedText = MessageSupport.NormalizeText(text);

        var existing = await messages.GetBySenderAndClientMessageIdAsync(
            actorUserId, clientMessageId, cancellationToken);
        if (existing is not null)
            return new(await ResolveExistingAsync(
                existing, conversationId, normalizedText, replyToMessageId, cancellationToken), false);

        if (replyToMessageId.HasValue)
        {
            var reply = await messages.GetByIdAsync(replyToMessageId.Value, cancellationToken)
                ?? throw new NotFoundException("Reply message was not found.");
            if (reply.ConversationId != conversationId)
                throw new ValidationException("Reply message must belong to the same conversation.");
        }

        var now = DateTimeOffset.UtcNow;
        Message message;
        try
        {
            message = new(
                Guid.NewGuid(), conversationId, actorUserId, clientMessageId,
                MessageType.Text, normalizedText, replyToMessageId, now);
            conversation.RecordMessageCreated(now);
        }
        catch (DomainException exception) { throw new ValidationException(exception.Message); }

        await messages.AddAsync(message, cancellationToken);
        try { await unitOfWork.SaveChangesAsync(cancellationToken); }
        catch (DuplicateMessageRaceException)
        {
            existing = await messages.GetBySenderAndClientMessageIdAsync(
                actorUserId, clientMessageId, cancellationToken)
                ?? throw new ConflictException("Message creation conflicted.");
            return new(await ResolveExistingAsync(
                existing, conversationId, normalizedText, replyToMessageId, cancellationToken), false);
        }

        var response = await MessageSupport.GetResponseAsync(messages, message.Id, cancellationToken);
        await RealtimePublish.ToConversationAsync(
            realtimePublisher,
            realtimeAudience,
            RealtimeEventNames.MessageCreated,
            new MessageCreatedRealtimeEvent(conversationId, response),
            conversationId,
            message.Id,
            cancellationToken);
        return new(response, true);
    }

    private async Task<MessageResponse> ResolveExistingAsync(
        Message existing,
        Guid conversationId,
        string normalizedText,
        Guid? replyToMessageId,
        CancellationToken cancellationToken)
    {
        if (existing.ConversationId != conversationId
            || existing.Type != MessageType.Text
            || existing.Text != normalizedText
            || existing.ReplyToMessageId != replyToMessageId)
            throw new ConflictException("Client message id is already used by a different payload.");
        return await MessageSupport.GetResponseAsync(messages, existing.Id, cancellationToken);
    }
}
