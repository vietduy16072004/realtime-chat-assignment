using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Application.Features.Conversations.GroupSystemMessages;

namespace RealtimeChat.Application.Features.Conversations.LeaveGroup;

public sealed class LeaveGroupHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null,
    GroupSystemMessageWriter? systemMessages = null)
{
    public async Task HandleAsync(Guid conversationId, CancellationToken cancellationToken)
    {
        var userId = ConversationSupport.GetCurrentUserId(currentUser);
        await GroupAuthorization.RequireGroupAsync(conversations, conversationId, cancellationToken);
        var membership = await conversations.GetMembershipTrackedAsync(
            conversationId, userId, cancellationToken);
        if (membership is null || !membership.IsActive) return;
        if (membership.Role == ConversationMemberRole.Owner)
            throw new ForbiddenException("The owner must transfer ownership before leaving.");

        membership.Leave(DateTimeOffset.UtcNow);
        if (systemMessages is not null)
            await systemMessages.WriteAsync(
                conversationId,
                userId,
                GroupSystemMessageKind.MemberLeft,
                null,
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
            if (realtimeAudience is not null)
            {
                var active = await realtimeAudience.GetActiveConversationMemberUserIdsAsync(
                    conversationId, cancellationToken);
                if (active.Count > 0)
                {
                    var model = await conversations.GetDetailAsync(conversationId, active[0], cancellationToken);
                    if (model is not null)
                    {
                        await RealtimePublish.ToUsersAsync(
                            realtimePublisher,
                            RealtimeEventNames.ConversationUpdated,
                            new ConversationUpdatedRealtimeEvent(
                                conversationId, ConversationSupport.ToDetail(model)),
                            active,
                            conversationId,
                            cancellationToken);
                    }
                }
            }
        });
    }
}
