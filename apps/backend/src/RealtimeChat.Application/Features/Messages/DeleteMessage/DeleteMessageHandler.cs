using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Common;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Features.Messages.DeleteMessage;

public sealed class DeleteMessageHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IMessageRepository messages,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null,
    IMediaAssetRepository? mediaAssets = null,
    IMediaObjectStorage? objectStorage = null,
    IMediaCleanupReporter? cleanupReporter = null)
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
        MediaAsset? mediaAsset = null;
        if (message.Type == MessageType.Image && message.MediaAssetId.HasValue && mediaAssets is not null)
            mediaAsset = await mediaAssets.GetTrackedAsync(message.MediaAssetId.Value, cancellationToken);
        try
        {
            var deletedAt = DateTimeOffset.UtcNow;
            message.SoftDelete(deletedAt);
            mediaAsset?.SoftDelete(deletedAt);
        }
        catch (DomainException exception)
        {
            throw new ValidationException(exception.Message);
        }
        await unitOfWork.SaveChangesAsync(cancellationToken);
        if (mediaAsset is not null && objectStorage is not null)
        {
            try { await objectStorage.DeleteAsync(mediaAsset.ObjectKey, CancellationToken.None); }
            catch (Exception exception)
            {
                cleanupReporter?.ReportFailure(
                    mediaAsset.Id, "image-message-delete", exception.GetType().Name);
            }
        }
        await RealtimePublish.BestEffortAsync(async () =>
        {
            var response = await MessageSupport.GetResponseAsync(messages, messageId, cancellationToken);
            await RealtimePublish.ToConversationAsync(
                realtimePublisher,
                realtimeAudience,
                RealtimeEventNames.MessageDeleted,
                new MessageDeletedRealtimeEvent(
                    conversationId,
                    messageId,
                    message.DeletedAt!.Value,
                    response),
                conversationId,
                messageId,
                cancellationToken);
        });
    }
}
