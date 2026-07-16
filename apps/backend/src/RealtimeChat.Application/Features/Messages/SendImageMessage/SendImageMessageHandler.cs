using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Contracts.Messages;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Application.Features.Messages.SendImageMessage;

public sealed class SendImageMessageHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages,
    IMediaAssetRepository assets,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null)
{
    public async Task<SendTextMessageResponse> HandleAsync(
        SendImageMessageCommand command, CancellationToken cancellationToken)
    {
        var userId = MessageSupport.GetCurrentUserId(currentUser);
        var conversation = await MessageSupport.RequireActiveConversationAsync(
            conversations, command.ConversationId, userId, cancellationToken);
        if (command.ClientMessageId == Guid.Empty || command.MediaAssetId == Guid.Empty)
            throw new ValidationException("Client message and media asset ids are required.");
        if (command.ReplyToMessageId == Guid.Empty) throw new ValidationException("Reply message id is invalid.");
        var caption = NormalizeCaption(command.Caption);

        var existing = await messages.GetBySenderAndClientMessageIdAsync(
            userId, command.ClientMessageId, cancellationToken);
        if (existing is not null) return await ResolveExistingAsync(existing, command, caption, cancellationToken);

        var asset = await assets.GetTrackedAsync(command.MediaAssetId, cancellationToken)
            ?? throw new NotFoundException("Media asset was not found.");
        if (asset.OwnerUserId != userId) throw new ForbiddenException("Media asset belongs to another user.");
        if (asset.DeletedAt.HasValue) throw new ConflictException("Media asset is deleted.");
        if (asset.AttachedAt.HasValue) throw new ConflictException("Media asset is already attached.");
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
                Guid.NewGuid(), command.ConversationId, userId, command.ClientMessageId,
                MessageType.Image, caption, command.ReplyToMessageId, now, asset.Id);
            asset.Attach(now);
            conversation.RecordMessageCreated(now);
        }
        catch (DomainException exception) { throw new ValidationException(exception.Message); }

        await messages.AddAsync(message, cancellationToken);
        try { await unitOfWork.SaveChangesAsync(cancellationToken); }
        catch (DuplicateMessageRaceException)
        {
            existing = await messages.GetBySenderAndClientMessageIdAsync(
                userId, command.ClientMessageId, cancellationToken)
                ?? throw new ConflictException("Message creation conflicted.");
            return await ResolveExistingAsync(existing, command, caption, cancellationToken);
        }
        catch (DuplicateMediaAttachmentRaceException)
        {
            throw new ConflictException("Media asset is already attached.");
        }

        var response = await MessageSupport.GetResponseAsync(messages, message.Id, cancellationToken);
        await RealtimePublish.ToConversationAsync(
            realtimePublisher, realtimeAudience, RealtimeEventNames.MessageCreated,
            new MessageCreatedRealtimeEvent(command.ConversationId, response),
            command.ConversationId, message.Id, cancellationToken);
        return new SendTextMessageResponse(response, true);
    }

    private async Task<SendTextMessageResponse> ResolveExistingAsync(
        Message existing, SendImageMessageCommand command, string? caption, CancellationToken cancellationToken)
    {
        var equivalent = existing.ConversationId == command.ConversationId
            && existing.Type == MessageType.Image
            && existing.MediaAssetId == command.MediaAssetId
            && existing.Text == caption
            && existing.ReplyToMessageId == command.ReplyToMessageId;
        if (!equivalent) throw new ConflictException("Client message id is already used by a different payload.");
        return new SendTextMessageResponse(
            await MessageSupport.GetResponseAsync(messages, existing.Id, cancellationToken), false);
    }

    private static string? NormalizeCaption(string? caption)
    {
        var normalized = caption?.Trim();
        if (string.IsNullOrWhiteSpace(normalized)) return null;
        if (normalized.Length > Message.MaxTextLength)
            throw new ValidationException($"Caption cannot exceed {Message.MaxTextLength} characters.");
        return normalized;
    }
}
