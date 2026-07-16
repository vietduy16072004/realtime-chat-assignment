using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Messages;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Application.Features.Messages.SendTextMessage;

public sealed class SendTextMessageHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages,
    IUnitOfWork unitOfWork)
{
    public async Task<SendTextMessageResponse> HandleAsync(
        SendTextMessageCommand command,
        CancellationToken cancellationToken)
    {
        var userId = MessageSupport.GetCurrentUserId(currentUser);
        var conversation = await MessageSupport.RequireActiveConversationAsync(
            conversations, command.ConversationId, userId, cancellationToken);
        if (command.ClientMessageId == Guid.Empty)
            throw new ValidationException("Client message id is required.");
        if (command.ReplyToMessageId == Guid.Empty)
            throw new ValidationException("Reply message id is invalid.");
        var text = MessageSupport.NormalizeText(command.Text);

        var existing = await messages.GetBySenderAndClientMessageIdAsync(
            userId, command.ClientMessageId, cancellationToken);
        if (existing is not null)
            return await ResolveExistingAsync(existing, command, text, cancellationToken);

        if (command.ReplyToMessageId.HasValue)
        {
            var reply = await messages.GetByIdAsync(command.ReplyToMessageId.Value, cancellationToken)
                ?? throw new NotFoundException("Reply message was not found.");
            if (reply.ConversationId != command.ConversationId)
                throw new ValidationException("Reply message must belong to the same conversation.");
        }

        var now = DateTimeOffset.UtcNow;
        Message message;
        try
        {
            message = new Message(
                Guid.NewGuid(),
                command.ConversationId,
                userId,
                command.ClientMessageId,
                MessageType.Text,
                text,
                command.ReplyToMessageId,
                now);
            conversation.RecordMessageCreated(now);
        }
        catch (DomainException exception)
        {
            throw new ValidationException(exception.Message);
        }

        await messages.AddAsync(message, cancellationToken);
        try
        {
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        catch (DuplicateMessageRaceException)
        {
            existing = await messages.GetBySenderAndClientMessageIdAsync(
                userId, command.ClientMessageId, cancellationToken)
                ?? throw new ConflictException("Message creation conflicted.");
            return await ResolveExistingAsync(existing, command, text, cancellationToken);
        }

        return new SendTextMessageResponse(
            await MessageSupport.GetResponseAsync(messages, message.Id, cancellationToken), true);
    }

    private async Task<SendTextMessageResponse> ResolveExistingAsync(
        Message existing,
        SendTextMessageCommand command,
        string normalizedText,
        CancellationToken cancellationToken)
    {
        var equivalent = existing.ConversationId == command.ConversationId
            && existing.Type == MessageType.Text
            && existing.Text == normalizedText
            && existing.ReplyToMessageId == command.ReplyToMessageId;
        if (!equivalent)
            throw new ConflictException("Client message id is already used by a different payload.");
        return new SendTextMessageResponse(
            await MessageSupport.GetResponseAsync(messages, existing.Id, cancellationToken), false);
    }
}
