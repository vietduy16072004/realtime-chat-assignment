using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Application.Features.Conversations.GroupSystemMessages;

namespace RealtimeChat.Application.Features.Conversations.TransferGroupOwnership;

public sealed class TransferGroupOwnershipHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null,
    GroupSystemMessageWriter? systemMessages = null)
{
    public async Task HandleAsync(Guid conversationId, Guid newOwnerUserId, CancellationToken cancellationToken)
    {
        var ownerId = ConversationSupport.GetCurrentUserId(currentUser);
        await GroupAuthorization.RequireGroupAsync(conversations, conversationId, cancellationToken);
        var owner = await GroupAuthorization.RequireOwnerAsync(
            conversations, conversationId, ownerId, cancellationToken);
        if (newOwnerUserId == ownerId)
            throw new ValidationException("The new owner must be a different active member.");

        var target = await conversations.GetMembershipTrackedAsync(
            conversationId, newOwnerUserId, cancellationToken);
        if (target is null || !target.IsActive)
            throw new ValidationException("The new owner must be an active group member.");

        owner.ChangeRole(ConversationMemberRole.Member);
        target.ChangeRole(ConversationMemberRole.Owner);
        if (systemMessages is not null)
            await systemMessages.WriteAsync(
                conversationId,
                ownerId,
                GroupSystemMessageKind.OwnershipTransferred,
                newOwnerUserId,
                cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);
        await RealtimePublish.BestEffortAsync(async () =>
        {
            var model = await conversations.GetDetailAsync(conversationId, ownerId, cancellationToken)
                ?? throw new NotFoundException("Conversation was not found.");
            var response = ConversationSupport.ToDetail(model);
            await RealtimePublish.ToConversationAsync(
                realtimePublisher,
                realtimeAudience,
                RealtimeEventNames.ConversationUpdated,
                new ConversationUpdatedRealtimeEvent(conversationId, response),
                conversationId,
                null,
                cancellationToken);
        });
    }
}
