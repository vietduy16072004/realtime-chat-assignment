using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Conversations;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Contracts.Integration;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Integration.JoinGroup;

public sealed class IntegrationJoinGroupHandler(
    IUserRepository users,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null)
{
    public async Task<IntegrationConversationDetailResponse> HandleAsync(
        Guid conversationId, Guid actorUserId, CancellationToken cancellationToken)
    {
        if (actorUserId == Guid.Empty) throw new ValidationException("Actor user id is required.");
        var actor = await users.GetByIdAsync(actorUserId, cancellationToken)
            ?? throw new NotFoundException("Actor user was not found.");
        if (actor.Status != UserStatus.Active) throw new ValidationException("Actor user is not active.");
        var conversation = await conversations.GetTrackedAsync(conversationId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        if (conversation.Type != ConversationType.Group)
            throw new ValidationException("Only group conversations support integration join.");

        var membership = await conversations.GetMembershipTrackedAsync(
            conversationId, actorUserId, cancellationToken);
        var changed = false;
        if (membership is null)
        {
            await conversations.AddAsync(conversation, [new(
                conversationId, actorUserId, ConversationMemberRole.Member, DateTimeOffset.UtcNow)],
                cancellationToken);
            changed = true;
        }
        else if (!membership.IsActive)
        {
            membership.Rejoin(ConversationMemberRole.Member, DateTimeOffset.UtcNow);
            changed = true;
        }

        if (changed) await unitOfWork.SaveChangesAsync(cancellationToken);
        var model = await conversations.GetDetailAsync(conversationId, actorUserId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        var detail = ConversationSupport.ToDetail(model);
        if (changed)
        {
            await RealtimePublish.ToConversationAsync(
                realtimePublisher,
                realtimeAudience,
                RealtimeEventNames.ConversationUpdated,
                new ConversationUpdatedRealtimeEvent(conversationId, detail),
                conversationId,
                null,
                cancellationToken);
        }

        return new(
            detail.Id,
            detail.Type,
            detail.Title,
            detail.CreatedAt,
            detail.LastMessageAt,
            detail.ActiveMembers.Select(x => new IntegrationMemberResponse(
                x.UserId, x.Username, x.Email, x.Role, x.JoinedAt)).ToArray(),
            detail.ActiveMembers.Count);
    }
}
