using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Application.Features.Conversations.GroupSystemMessages;

namespace RealtimeChat.Application.Features.Conversations.RemoveGroupMember;

public sealed class RemoveGroupMemberHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null,
    GroupSystemMessageWriter? systemMessages = null)
{
    public async Task HandleAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken)
    {
        var ownerId = ConversationSupport.GetCurrentUserId(currentUser);
        await GroupAuthorization.RequireGroupAsync(conversations, conversationId, cancellationToken);
        await GroupAuthorization.RequireOwnerAsync(conversations, conversationId, ownerId, cancellationToken);
        if (userId == ownerId) throw new ValidationException("The owner cannot remove themselves.");

        var membership = await conversations.GetMembershipTrackedAsync(conversationId, userId, cancellationToken);
        if (membership is null || !membership.IsActive) return;
        if (membership.Role == ConversationMemberRole.Owner)
            throw new ValidationException("The active owner cannot be removed.");

        membership.Leave(DateTimeOffset.UtcNow);
        if (systemMessages is not null)
            await systemMessages.WriteAsync(
                conversationId,
                ownerId,
                GroupSystemMessageKind.MemberRemoved,
                userId,
                cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);
        await RealtimePublish.BestEffortAsync(async () =>
        {
            await RealtimePublish.ToUsersAsync(
                realtimePublisher,
                RealtimeEventNames.ConversationRemoved,
                new ConversationRemovedRealtimeEvent(conversationId),
                new[] { userId },
                conversationId,
                cancellationToken);
            var model = await conversations.GetDetailAsync(conversationId, ownerId, cancellationToken)
                ?? throw new NotFoundException("Conversation was not found.");
            await RealtimePublish.ToConversationAsync(
                realtimePublisher,
                realtimeAudience,
                RealtimeEventNames.ConversationUpdated,
                new ConversationUpdatedRealtimeEvent(conversationId, ConversationSupport.ToDetail(model)),
                conversationId,
                null,
                cancellationToken);
        });
    }
}
